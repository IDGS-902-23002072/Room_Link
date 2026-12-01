import { describe, expect, it, vi } from "vitest";
import { createScheduler, type TaskOutcome } from "../../src/monitoring/scheduler.js";
import type {
  ScheduleRepository,
  ScheduleRow,
  ScheduleUpdate,
} from "../../src/modules/monitoring-status/monitoring-status.ports.js";

class FakeScheduleRepo implements ScheduleRepository {
  marks: { task: string; status: string; message: string; at: Date }[] = [];
  failRead = false;

  constructor(private rows: ScheduleRow[] = []) {}

  getSchedule = async (): Promise<ScheduleRow[]> => {
    if (this.failRead) throw new Error("monitor caido");
    return this.rows;
  };

  upsertSchedule = async (task: string, update: ScheduleUpdate): Promise<void> => {
    this.rows = [
      ...this.rows.filter((row) => row.task !== task),
      {
        task,
        intervalMinutes: update.intervalMinutes,
        enabled: update.enabled ? 1 : 0,
        lastRunAt: null,
        lastStatus: null,
        lastMessage: null,
      },
    ];
  };

  markScheduleRun = async (
    task: string,
    status: string,
    message: string,
    at: Date,
  ): Promise<void> => {
    this.marks.push({ task, status, message, at });
  };
}

const row = (overrides: Partial<ScheduleRow> & { task: string }): ScheduleRow => ({
  intervalMinutes: 5,
  enabled: 1,
  lastRunAt: null,
  lastStatus: null,
  lastMessage: null,
  ...overrides,
});

const ok = (message: string) => async (): Promise<TaskOutcome> => ({ status: "ok", message });

const scheduler = (
  repository: ScheduleRepository,
  overrides: {
    now?: Date;
    runProbe?: () => Promise<TaskOutcome>;
    runSuites?: () => Promise<TaskOutcome>;
  } = {},
) =>
  createScheduler({
    repository,
    now: () => overrides.now ?? new Date("2026-11-28T20:00:00.000Z"),
    runProbe: overrides.runProbe ?? ok("sondeo ok"),
    runSuites: overrides.runSuites ?? ok("suites ok"),
    // Un tick muy largo: en las pruebas se llama `tick()` a mano.
    tickMs: 3_600_000,
  });

describe("Programador de monitoreo", () => {
  it("sin filas guardadas corre las dos tareas con su default", async () => {
    const repo = new FakeScheduleRepo();
    const handle = scheduler(repo);
    const report = await handle.tick();
    handle.stop();
    expect(report.ran.map((entry) => entry.task)).toEqual(["disponibilidad", "funcionalidad"]);
  });

  it("no corre una tarea cuyo intervalo no se cumplió", async () => {
    const now = new Date("2026-11-28T20:00:00.000Z");
    const repo = new FakeScheduleRepo([
      row({ task: "disponibilidad", intervalMinutes: 10, lastRunAt: new Date(now.getTime() - 60_000) }),
      row({ task: "funcionalidad", intervalMinutes: 10, lastRunAt: new Date(now.getTime() - 60_000) }),
    ]);
    const handle = scheduler(repo, { now });
    const report = await handle.tick();
    handle.stop();
    expect(report.ran.map((entry) => entry.task)).toEqual(["disponibilidad"]);
    expect(report.skipped).toEqual(["funcionalidad"]);
  });

  it("mantiene el sondeo del SLA aun si una configuración previa lo desactivó", async () => {
    const repo = new FakeScheduleRepo([
      row({ task: "disponibilidad", enabled: 0 }),
      row({ task: "funcionalidad", enabled: 1 }),
    ]);
    const handle = scheduler(repo);
    const report = await handle.tick();
    handle.stop();
    expect(report.ran.map((entry) => entry.task)).toEqual(["disponibilidad", "funcionalidad"]);
  });

  it("marca en-curso antes de correr y el resultado al terminar", async () => {
    const repo = new FakeScheduleRepo([row({ task: "disponibilidad", enabled: 1 })]);
    const handle = scheduler(repo, { runSuites: ok("suites ok") });
    await handle.tick();
    handle.stop();
    const disponibilidad = repo.marks.filter((mark) => mark.task === "disponibilidad");
    expect(disponibilidad[0]?.status).toBe("en-curso");
    expect(disponibilidad.at(-1)?.status).toBe("ok");
    expect(disponibilidad.at(-1)?.message).toBe("sondeo ok");
  });

  it("una tarea que lanza excepción queda como fallo y no tumba el tick", async () => {
    const repo = new FakeScheduleRepo();
    const handle = scheduler(repo, {
      runProbe: async () => {
        throw new Error("produccion no responde");
      },
    });
    const report = await handle.tick();
    handle.stop();
    const probe = report.ran.find((entry) => entry.task === "disponibilidad");
    expect(probe?.status).toBe("fallo");
    expect(probe?.message).toContain("produccion no responde");
    // La otra tarea sigue corriendo igual.
    expect(report.ran.find((entry) => entry.task === "funcionalidad")?.status).toBe("ok");
  });

  it("si la base de monitoreo no responde, el tick no corre nada y no revienta", async () => {
    const repo = new FakeScheduleRepo();
    repo.failRead = true;
    const runProbe = vi.fn(ok("no deberia correr"));
    const handle = scheduler(repo, { runProbe });
    const report = await handle.tick();
    handle.stop();
    expect(report.ran).toHaveLength(0);
    expect(runProbe).not.toHaveBeenCalled();
  });

  it("no encadena corridas: una tarea en vuelo se salta en el tick siguiente", async () => {
    const repo = new FakeScheduleRepo([row({ task: "disponibilidad" })]);
    let release: () => void = () => undefined;
    const slowProbe = (): Promise<TaskOutcome> =>
      new Promise((resolve) => {
        release = () => resolve({ status: "ok", message: "tarde pero llego" });
      });
    const handle = scheduler(repo, { runProbe: slowProbe, runSuites: ok("suites ok") });
    const first = handle.tick();
    // El segundo tick entra mientras el primero sigue esperando el sondeo.
    await new Promise((resolve) => setTimeout(resolve, 10));
    const second = await handle.tick();
    expect(second.skipped).toContain("disponibilidad");
    release();
    await first;
    handle.stop();
  });

  it("sondea de nuevo aunque la suite funcional anterior siga corriendo", async () => {
    const repo = new FakeScheduleRepo();
    let release: () => void = () => undefined;
    const runProbe = vi.fn(ok("sondeo ok"));
    const handle = scheduler(repo, {
      runProbe,
      runSuites: () => new Promise<TaskOutcome>((resolve) => {
        release = () => resolve({ status: "ok", message: "suite terminada" });
      }),
    });
    const first = handle.tick();
    await new Promise((resolve) => setTimeout(resolve, 10));
    const second = handle.tick();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(runProbe).toHaveBeenCalledTimes(2);
    release();
    await Promise.all([first, second]);
    handle.stop();
  });

  it("stop deja de programar ticks nuevos", async () => {
    const repo = new FakeScheduleRepo();
    const handle = scheduler(repo);
    handle.stop();
    // Tras stop, un tick manual sigue siendo posible pero no hay temporizador.
    await expect(handle.tick()).resolves.toBeTruthy();
  });
});
