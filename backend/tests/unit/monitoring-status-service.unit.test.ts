import { describe, expect, it } from "vitest";
import { AppError } from "../../src/shared/AppError.js";
import { MonitoringStatusService } from "../../src/modules/monitoring-status/monitoring-status.service.js";
import { leonDay } from "../../src/monitoring/statusBoard.js";
import type {
  BoardSource,
  DailyProbeRow,
  DailyRequestRow,
  DailyTestRow,
  MonitoringStatusRepository,
  ScheduleRow,
  ScheduleUpdate,
} from "../../src/modules/monitoring-status/monitoring-status.ports.js";

class FakeStatusRepo implements MonitoringStatusRepository {
  upserts: { task: string; update: ScheduleUpdate }[] = [];
  asked: { since: Date; source: BoardSource }[] = [];
  failAll = false;

  constructor(
    private rows: ScheduleRow[] = [],
    private tests: DailyTestRow[] = [],
    private requests: DailyRequestRow[] = [],
    private probes: DailyProbeRow[] = [],
  ) {}

  getSchedule = async (): Promise<ScheduleRow[]> => {
    if (this.failAll) throw new Error("monitor caido");
    return this.rows;
  };

  upsertSchedule = async (task: string, update: ScheduleUpdate): Promise<void> => {
    if (this.failAll) throw new Error("monitor caido");
    this.upserts.push({ task, update });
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

  markScheduleRun = async (): Promise<void> => undefined;

  getDailyTests = async (since: Date, source: BoardSource): Promise<DailyTestRow[]> => {
    this.asked.push({ since, source });
    return this.tests;
  };

  getDailyRequests = async (): Promise<DailyRequestRow[]> => this.requests;
  getDailyProbes = async (): Promise<DailyProbeRow[]> => this.probes;
}

const service = (repo: MonitoringStatusRepository) => new MonitoringStatusService(repo);

describe("Configuración del programador", () => {
  it("devuelve las dos tareas con su default aunque no haya filas", async () => {
    const result = await service(new FakeStatusRepo()).schedule();
    expect(result.tasks.map((task) => task.task)).toEqual(["disponibilidad", "funcionalidad"]);
    expect(result.tasks[0]?.intervalMinutes).toBe(5);
    expect(result.tasks[0]?.minInterval).toBe(1);
    expect(result.tasks[1]?.minInterval).toBe(5);
    expect(result.tasks.map((task) => task.maxInterval)).toEqual([60, 60]);
    expect(result.tasks.every((task) => task.enabled)).toBe(true);
  });

  it("expone la justificación del SLA de cada límite", async () => {
    const result = await service(new FakeStatusRepo()).schedule();
    expect(result.tasks[0]?.rationale).toContain("F2");
    expect(result.tasks[1]?.rationale).toContain("P0");
  });

  it("refleja lo guardado y la última corrida", async () => {
    const repo = new FakeStatusRepo([
      {
        task: "disponibilidad",
        intervalMinutes: 10,
        enabled: 0,
        lastRunAt: new Date("2026-11-28T19:00:00.000Z"),
        lastStatus: "ok",
        lastMessage: "produccion respondio /ready en 120 ms",
      },
    ]);
    const result = await service(repo).schedule();
    const task = result.tasks.find((entry) => entry.task === "disponibilidad");
    expect(task?.intervalMinutes).toBe(10);
    expect(task?.enabled).toBe(false);
    expect(task?.lastRunAt).toBe("2026-11-28T19:00:00.000Z");
    expect(task?.lastStatus).toBe("ok");
  });

  it("guarda un intervalo válido", async () => {
    const repo = new FakeStatusRepo();
    await service(repo).updateSchedule("funcionalidad", { intervalMinutes: 10 });
    expect(repo.upserts).toEqual([
      { task: "funcionalidad", update: { intervalMinutes: 10, enabled: true } },
    ]);
  });

  it("rechaza un intervalo bajo el mínimo del SLA", async () => {
    await expect(
      service(new FakeStatusRepo()).updateSchedule("funcionalidad", { intervalMinutes: 2 }),
    ).rejects.toMatchObject({ code: "SCHEDULE_INTERVAL_TOO_SMALL", status: 400 });
  });

  it("rechaza un intervalo sobre el máximo del SLA", async () => {
    await expect(
      service(new FakeStatusRepo()).updateSchedule("disponibilidad", { intervalMinutes: 120 }),
    ).rejects.toMatchObject({ code: "SCHEDULE_INTERVAL_TOO_LARGE", status: 400 });
  });

  it("no guarda nada cuando el intervalo es inválido", async () => {
    const repo = new FakeStatusRepo();
    await expect(
      service(repo).updateSchedule("disponibilidad", { intervalMinutes: 0 }),
    ).rejects.toBeInstanceOf(AppError);
    expect(repo.upserts).toHaveLength(0);
  });

  it("rechaza una tarea desconocida", async () => {
    await expect(
      service(new FakeStatusRepo()).updateSchedule("otra", { intervalMinutes: 5 }),
    ).rejects.toMatchObject({ code: "SCHEDULE_TASK_UNKNOWN" });
  });

  it("rechaza un cuerpo que no es objeto", async () => {
    for (const body of ["5", 5, null, [1]]) {
      await expect(
        service(new FakeStatusRepo()).updateSchedule("disponibilidad", body),
      ).rejects.toMatchObject({ code: "BODY_INVALID" });
    }
  });

  it("rechaza enabled que no sea booleano", async () => {
    await expect(
      service(new FakeStatusRepo()).updateSchedule("disponibilidad", {
        intervalMinutes: 1,
        enabled: "si",
      }),
    ).rejects.toMatchObject({ code: "SCHEDULE_ENABLED_INVALID" });
  });

  it("permite desactivar una tarea", async () => {
    const repo = new FakeStatusRepo();
    await service(repo).updateSchedule("funcionalidad", {
      intervalMinutes: 5,
      enabled: false,
    });
    expect(repo.upserts[0]?.update.enabled).toBe(false);
  });

  it("el sondeo se puede programar cada 5 o cada 10 minutos", async () => {
    const repo = new FakeStatusRepo();
    await service(repo).updateSchedule("disponibilidad", { intervalMinutes: 5 });
    await service(repo).updateSchedule("disponibilidad", { intervalMinutes: 10 });
    expect(repo.upserts.map((u) => u.update.intervalMinutes)).toEqual([5, 10]);
  });

  it("un fallo de la base se traduce en 503, no en 500", async () => {
    const repo = new FakeStatusRepo();
    repo.failAll = true;
    await expect(service(repo).schedule()).rejects.toMatchObject({
      code: "MONITOR_DB_UNAVAILABLE",
      status: 503,
    });
  });
});

describe("Tablero de estado", () => {
  it("devuelve 90 días por defecto", async () => {
    const result = await service(new FakeStatusRepo()).board({});
    expect(result.days).toBe(90);
    expect(result.modules).toHaveLength(16);
  });

  it("acepta una ventana más corta", async () => {
    const result = await service(new FakeStatusRepo()).board({ days: "30" });
    expect(result.days).toBe(30);
  });

  it("un days fuera de rango o basura cae al default", async () => {
    for (const days of ["0", "91", "abc", "-5", "1.5"]) {
      expect((await service(new FakeStatusRepo()).board({ days })).days).toBe(90);
    }
  });

  it("la fuente por defecto es all e informa cuál usó", async () => {
    const repo = new FakeStatusRepo();
    const result = await service(repo).board({});
    expect(result.source).toBe("all");
    expect(repo.asked[0]?.source).toBe("all");
  });

  it("source=real se pasa al repositorio", async () => {
    const repo = new FakeStatusRepo();
    const result = await service(repo).board({ source: "real" });
    expect(result.source).toBe("real");
    expect(repo.asked[0]?.source).toBe("real");
  });

  it("un source desconocido no se propaga: cae a all", async () => {
    const repo = new FakeStatusRepo();
    await service(repo).board({ source: "'; DROP TABLE mon_probe; --" });
    expect(repo.asked[0]?.source).toBe("all");
  });

  it("arma el veredicto con lo que entrega el repositorio", async () => {
    // El día se calcula de la fecha actual: `board` usa el reloj real, así que
    // una fecha fija dejaría la prueba verde hoy y roja mañana.
    const hoy = leonDay(new Date());
    const repo = new FakeStatusRepo([], [{ day: hoy, module: "M9", total: 4, failed: 1 }], [], []);
    const result = await service(repo).board({ days: "2" });
    const row = result.modules.find((module) => module.key === "M9");
    expect(row?.current).toBe("fallo");
    expect(result.overall).toBe("fallo");
  });
});
