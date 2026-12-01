import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import {
  DrizzleMonitoringStatusRepository,
  type ScheduleRepository,
} from "../modules/monitoring-status/index.js";
import { MonitoringIngestService } from "../modules/monitoring/monitoring.service.js";
import { config } from "../config.js";
import { SCHEDULE_TASKS, isDue, type ScheduleTaskId, type ScheduleState } from "./schedule.js";
import { DrizzleMonitorSink } from "./sink.js";
import { ProcessTestRunExecutor, type TestRunExecutor } from "./testRunner.js";
import { BatchedMonitorWriter, emitMonitorEvent } from "./writer.js";

/** Resultado de una tarea: lo que se guarda en `mon_schedule_config`. */
export interface TaskOutcome {
  status: "ok" | "fallo";
  message: string;
}

/** Lo que el programador hizo en un tick. Se usa en las pruebas y en el log. */
export interface TickReport {
  at: string;
  ran: { task: string; status: string; message: string }[];
  skipped: string[];
}

export interface SchedulerDependencies {
  repository?: ScheduleRepository;
  /** Sondea producción y deja el registro. */
  runProbe?: () => Promise<TaskOutcome>;
  /** Corre las suites de monitoreo y deja los resultados. */
  runSuites?: () => Promise<TaskOutcome>;
  now?: () => Date;
  /** Cada cuánto se revisa la tabla. El intervalo real lo fija cada tarea. */
  tickMs?: number;
}

export interface SchedulerHandle {
  tick(): Promise<TickReport>;
  stop(): void;
}

/** Suites que corre la tarea de funcionalidad, en orden. */
export const SCHEDULED_SUITES = ["funcional", "disponibilidad", "monitor"] as const;

/**
 * Sondeo de producción. No autentica y no escribe en `roomlink`: solo pide
 * `/ready` y guarda el veredicto, igual que `scripts/probe-ready.mjs`, pero
 * sin dar el salto por HTTP porque la base de monitoreo es local a este proceso.
 */
export const createProbeRunner = (
  ingest: MonitoringIngestService,
  baseUrl = process.env.ROOMLINK_BASE_URL ?? "http://127.0.0.1:3000",
) => async (): Promise<TaskOutcome> => {
  const requestId = randomUUID();
  const startedAt = performance.now();
  let httpStatus: number | null = null;
  let status: "up" | "down" = "down";
  try {
    const response = await fetch(new URL("/ready", baseUrl), {
      signal: AbortSignal.timeout(5_000),
      headers: { "x-request-id": requestId },
    });
    httpStatus = response.status;
    status = response.status === 200 ? "up" : "down";
    await response.arrayBuffer();
  } catch {
    status = "down";
  }
  const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
  const accepted = ingest.ingestProbe({
    status,
    httpStatus,
    latencyMs,
    requestId,
    checkedAt: new Date().toISOString(),
  });
  if (!accepted.accepted) {
    return { status: "fallo", message: `el sondeo no se pudo guardar (${accepted.code})` };
  }
  return {
    status: status === "up" ? "ok" : "fallo",
    message:
      status === "up"
        ? `produccion respondio /ready en ${latencyMs} ms`
        : `produccion no respondio /ready (status ${httpStatus ?? "sin respuesta"})`,
  };
};

/**
 * Corre las suites de monitoreo y manda sus resultados a la ingesta. Una suite
 * que falla no detiene a las demás: el tablero necesita la señal de todas.
 */
export const createSuiteRunner = (
  ingest: MonitoringIngestService,
  executor: TestRunExecutor,
) => async (): Promise<TaskOutcome> => {
  const parts: string[] = [];
  let failed = 0;
  for (const suite of SCHEDULED_SUITES) {
    try {
      const outcome = await executor.run(suite);
      const accepted = ingest.ingestTestRun(outcome);
      if (!accepted.accepted) {
        failed += 1;
        parts.push(`${suite}: no se guardo (${accepted.code})`);
        continue;
      }
      if (outcome.run.failedTests > 0) failed += 1;
      parts.push(`${suite}: ${outcome.run.passedTests}/${outcome.run.totalTests}`);
    } catch (error) {
      failed += 1;
      parts.push(`${suite}: ${error instanceof Error ? error.message.slice(0, 80) : "error"}`);
    }
  }
  return {
    status: failed === 0 ? "ok" : "fallo",
    message: parts.join(" · ").slice(0, 500),
  };
};

/**
 * Programador del monitoreo. Revisa `mon_schedule_config` cada tick y lanza
 * las tareas vencidas. No encadena corridas: una tarea en curso se salta hasta
 * que termine, para no apilar suites en una VM de 1 GiB.
 */
export const createScheduler = (dependencies: SchedulerDependencies = {}): SchedulerHandle => {
  const repository = dependencies.repository ?? new DrizzleMonitoringStatusRepository();
  const now = dependencies.now ?? (() => new Date());
  const tickMs = dependencies.tickMs ?? 5_000;

  const writer = new BatchedMonitorWriter(new DrizzleMonitorSink());
  const ingest = new MonitoringIngestService(writer, config.monitor.ingestToken);
  const runProbe = dependencies.runProbe ?? createProbeRunner(ingest);
  const runSuites =
    dependencies.runSuites ?? createSuiteRunner(ingest, new ProcessTestRunExecutor());

  const runners: Record<ScheduleTaskId, () => Promise<TaskOutcome>> = {
    disponibilidad: runProbe,
    funcionalidad: runSuites,
  };

  const inFlight = new Set<string>();
  let timer: NodeJS.Timeout | null = null;

  const tick = async (): Promise<TickReport> => {
    const at = now();
    const report: TickReport = { at: at.toISOString(), ran: [], skipped: [] };
    let rows: Awaited<ReturnType<ScheduleRepository["getSchedule"]>>;
    try {
      rows = await repository.getSchedule();
    } catch (error) {
      emitMonitorEvent({
        event: "scheduler_read_failed",
        message: error instanceof Error ? error.message.slice(0, 200) : "error desconocido",
      });
      return report;
    }
    const byTask = new Map(rows.map((row) => [row.task, row]));

    const executions: Promise<void>[] = [];
    for (const definition of SCHEDULE_TASKS) {
      const row = byTask.get(definition.id);
      const state: ScheduleState = {
        task: definition.id,
        // F2 del SLA es obligatorio cada minuto, incluso si una versión previa
        // dejó una configuración de disponibilidad más lenta o desactivada.
        intervalMinutes: definition.id === "disponibilidad"
          ? 1
          : row?.intervalMinutes ?? definition.defaultInterval,
        enabled: definition.id === "disponibilidad" ? true : row ? row.enabled === 1 : true,
        lastRunAt: row?.lastRunAt ?? null,
      };
      if (inFlight.has(definition.id) || !isDue(state, at)) {
        report.skipped.push(definition.id);
        continue;
      }
      inFlight.add(definition.id);
      // Las suites pueden tardar minutos; el sondeo no debe esperar por ellas.
      executions.push((async () => {
        try {
          await repository.markScheduleRun(definition.id, "en-curso", "corrida en curso", at)
            .catch(() => undefined);
          let outcome: TaskOutcome;
          try {
            outcome = await runners[definition.id]();
          } catch (error) {
            outcome = {
              status: "fallo",
              message: error instanceof Error ? error.message.slice(0, 200) : "error desconocido",
            };
          }
          // La cadencia se mide entre inicios, no desde el fin de la suite.
          await repository.markScheduleRun(definition.id, outcome.status, outcome.message, at)
            .catch(() => undefined);
          emitMonitorEvent({ event: "scheduler_task_done", task: definition.id, status: outcome.status });
          report.ran.push({ task: definition.id, status: outcome.status, message: outcome.message });
        } finally {
          inFlight.delete(definition.id);
        }
      })());
    }
    await Promise.all(executions);
    return report;
  };

  // El reloj sigue corriendo aunque una suite continúe en ejecución.
  timer = setInterval(() => { void tick().catch(() => undefined); }, tickMs);
  timer.unref?.();

  return {
    tick,
    stop: () => {
      if (timer) clearInterval(timer);
      timer = null;
      void writer.flush().catch(() => undefined);
    },
  };
};

export const startScheduler = (dependencies: SchedulerDependencies = {}): SchedulerHandle =>
  createScheduler(dependencies);
