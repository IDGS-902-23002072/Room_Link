import { AppError } from "../../shared/AppError.js";
import { SCHEDULE_TASKS, validateInterval } from "../../monitoring/schedule.js";
import {
  buildStatusBoard,
  type StatusBoard as DailyStatusBoard,
} from "../../monitoring/statusBoard.js";
import type {
  BoardSource,
  MonitoringStatusRepository,
} from "./monitoring-status.ports.js";

export interface ScheduleTaskView {
  task: string;
  label: string;
  description: string;
  rationale: string;
  minInterval: number;
  maxInterval: number;
  defaultInterval: number;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastMessage: string | null;
}

export interface ScheduleResponse {
  tasks: ScheduleTaskView[];
}

/** El tablero más la fuente con la que se calculó, para que la UI lo diga. */
export type StatusBoardResponse = DailyStatusBoard & { source: BoardSource };

type Query = Record<string, string | undefined>;

const MAX_DAYS = 90;

export class MonitoringStatusService {
  constructor(private readonly repository: MonitoringStatusRepository) {}

  /** Cualquier fallo de la base de monitoreo se vuelve un 503 controlado. */
  private async read<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        "La base de monitoreo no responde.",
        503,
        "MONITOR_DB_UNAVAILABLE",
      );
    }
  }

  /**
   * Estado del programador. Las tareas que todavía no tienen fila se muestran
   * con su default, así el panel nunca aparece vacío antes del primer guardado.
   */
  schedule = async (): Promise<ScheduleResponse> => {
    const rows = await this.read(() => this.repository.getSchedule());
    const byTask = new Map(rows.map((row) => [row.task, row]));
    return {
      tasks: SCHEDULE_TASKS.map((definition) => {
        const row = byTask.get(definition.id);
        return {
          task: definition.id,
          label: definition.label,
          description: definition.description,
          rationale: definition.rationale,
          minInterval: definition.minInterval,
          maxInterval: definition.maxInterval,
          defaultInterval: definition.defaultInterval,
          intervalMinutes: row?.intervalMinutes ?? definition.defaultInterval,
          enabled: row ? row.enabled === 1 : true,
          lastRunAt: row?.lastRunAt?.toISOString() ?? null,
          lastStatus: row?.lastStatus ?? null,
          lastMessage: row?.lastMessage ?? null,
        };
      }),
    };
  };

  /**
   * Guarda el intervalo de una tarea. La validación corre aquí y no solo en la
   * UI: un `PUT` directo tampoco puede dejar al programador fuera del rango
   * que fija el SLA.
   */
  updateSchedule = async (task: string, body: unknown): Promise<ScheduleResponse> => {
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      throw new AppError("El cuerpo debe ser un objeto JSON.", 400, "BODY_INVALID");
    }
    const payload = body as Record<string, unknown>;
    const validation = validateInterval(task, payload.intervalMinutes);
    if (!validation.valid) {
      throw new AppError(validation.error, 400, validation.code);
    }
    const rawEnabled = payload.enabled;
    if (rawEnabled !== undefined && typeof rawEnabled !== "boolean") {
      throw new AppError("`enabled` debe ser booleano.", 400, "SCHEDULE_ENABLED_INVALID");
    }
    const enabled: boolean = rawEnabled === undefined ? true : rawEnabled;
    await this.read(() =>
      this.repository.upsertSchedule(task, {
        intervalMinutes: validation.minutes,
        enabled,
      }),
    );
    return this.schedule();
  };

  /** Tablero por módulo y día para la vista pública de estado. */
  board = async (query: Query): Promise<StatusBoardResponse> => {
    const requested = Number(query.days ?? String(MAX_DAYS));
    const days =
      Number.isInteger(requested) && requested >= 1 && requested <= MAX_DAYS
        ? requested
        : MAX_DAYS;
    const source: BoardSource = query.source === "real" ? "real" : "all";
    const now = new Date();
    // Un día extra de margen: la ventana se recorta después por día local.
    const since = new Date(now.getTime() - (days + 1) * 86_400_000);
    const [tests, requests, probes] = await this.read(() =>
      Promise.all([
        this.repository.getDailyTests(since, source),
        this.repository.getDailyRequests(since, source),
        this.repository.getDailyProbes(since, source),
      ]),
    );
    return { ...buildStatusBoard({ tests, requests, probes, days, now }), source };
  };
}
