import { describe, expect, it } from "vitest";
import { createStatusApp } from "../../src/status-app.js";
import { MONITOR_ADMIN_TOKEN_HEADER } from "../../src/modules/monitoring-admin/index.js";
import { BatchedMonitorWriter, type MonitorSink } from "../../src/monitoring/writer.js";
import { FakeMonitoringAdminRepo } from "../helpers/monitoring-admin-repo.js";
import type {
  BoardSource,
  DailyProbeRow,
  DailyRequestRow,
  DailyTestRow,
  MonitoringStatusRepository,
  ScheduleRow,
  ScheduleUpdate,
} from "../../src/modules/monitoring-status/monitoring-status.ports.js";

const TOKEN = "token-de-estado-para-pruebas";

class NullSink implements MonitorSink {
  insert = async (): Promise<void> => undefined;
}

class FakeStatusRepo implements MonitoringStatusRepository {
  rows: ScheduleRow[] = [];
  getSchedule = async (): Promise<ScheduleRow[]> => this.rows;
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
  markScheduleRun = async (): Promise<void> => undefined;
  getDailyTests = async (_since: Date, _source: BoardSource): Promise<DailyTestRow[]> => [];
  getDailyRequests = async (): Promise<DailyRequestRow[]> => [];
  getDailyProbes = async (): Promise<DailyProbeRow[]> => [];
}

const build = (overrides: { checkMonitor?: () => Promise<void> } = {}) => {
  const statusRepo = new FakeStatusRepo();
  const app = createStatusApp({
    monitoringAdminRepo: new FakeMonitoringAdminRepo(),
    monitoringStatusRepo: statusRepo,
    monitorWriter: new BatchedMonitorWriter(new NullSink()),
    adminToken: TOKEN,
    ingestToken: "token-de-ingesta",
    publicDir: null,
    checkMonitor: overrides.checkMonitor ?? (async () => undefined),
  });
  return { app, statusRepo };
};

const withToken = { [MONITOR_ADMIN_TOKEN_HEADER]: TOKEN };

describe("Servicio de estado · salud propia", () => {
  it("/health responde por el servicio de estado, no por producción", async () => {
    const { app } = build();
    const response = await app.request("/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", service: "room-link-status" });
  });

  it("/ready depende solo de la base de monitoreo", async () => {
    const { app } = build();
    expect((await app.request("/ready")).status).toBe(200);
  });

  it("/ready avisa 503 si la base de monitoreo no responde", async () => {
    const { app } = build({
      checkMonitor: async () => {
        throw new Error("monitor caido");
      },
    });
    const response = await app.request("/ready");
    expect(response.status).toBe(503);
    expect((await response.json()).database).toBe("disconnected");
  });
});

describe("Servicio de estado · vista pública", () => {
  it("el tablero se sirve sin token: una página de estado no pide iniciar sesión", async () => {
    const { app } = build();
    const response = await app.request("/api/v1/status/board");
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.modules).toHaveLength(16);
    expect(body.modules[0].key).toBe("M1");
  });

  it("publica el catálogo de SLIs con sus umbrales", async () => {
    const { app } = build();
    const body = await (await app.request("/api/v1/status/catalog")).json();
    expect(body.items.length).toBeGreaterThan(60);
    expect(body.items[0]).toHaveProperty("thresholdMs");
  });

  it("publica los límites de intervalo para que la UI valide antes de pedir", async () => {
    const { app } = build();
    const body = await (await app.request("/api/v1/status/schedule/limits")).json();
    expect(body.items).toEqual([
      expect.objectContaining({ task: "disponibilidad", minInterval: 1, maxInterval: 60 }),
      expect.objectContaining({ task: "funcionalidad", minInterval: 5, maxInterval: 60 }),
    ]);
  });

  it("aplica las cabeceras de seguridad transversales", async () => {
    const { app } = build();
    const response = await app.request("/api/v1/status/board");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
  });
});

describe("Servicio de estado · panel público de demostración", () => {
  it("sin token se lee la configuración", async () => {
    const { app } = build();
    expect((await app.request("/api/v1/admin/monitoring/schedule")).status).toBe(200);
  });

  it("con token se lee la configuración", async () => {
    const { app } = build();
    const response = await app.request("/api/v1/admin/monitoring/schedule", {
      headers: withToken,
    });
    expect(response.status).toBe(200);
    expect((await response.json()).tasks).toHaveLength(2);
  });

  it("guarda un intervalo válido y lo devuelve", async () => {
    const { app, statusRepo } = build();
    const response = await app.request("/api/v1/admin/monitoring/schedule/funcionalidad", {
      method: "PUT",
      headers: { ...withToken, "content-type": "application/json" },
      body: JSON.stringify({ intervalMinutes: 10 }),
    });
    expect(response.status).toBe(200);
    expect(statusRepo.rows[0]).toMatchObject({ task: "funcionalidad", intervalMinutes: 10 });
    const tasks = (await response.json()).tasks as { task: string; intervalMinutes: number }[];
    expect(tasks.find((task) => task.task === "funcionalidad")?.intervalMinutes).toBe(10);
  });

  it("rechaza por HTTP un intervalo fuera del rango del SLA", async () => {
    const { app, statusRepo } = build();
    const response = await app.request("/api/v1/admin/monitoring/schedule/disponibilidad", {
      method: "PUT",
      headers: { ...withToken, "content-type": "application/json" },
      body: JSON.stringify({ intervalMinutes: 999 }),
    });
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("SCHEDULE_INTERVAL_TOO_LARGE");
    expect(statusRepo.rows).toHaveLength(0);
  });

  it("sin token permite programar funcionalidad", async () => {
    const { app, statusRepo } = build();
    const response = await app.request("/api/v1/admin/monitoring/schedule/funcionalidad", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ intervalMinutes: 10 }),
    });
    expect(response.status).toBe(200);
    expect(statusRepo.rows).toHaveLength(1);
  });

  it("el panel de Omar se consulta sin token", async () => {
    const { app } = build();
    expect((await app.request("/api/v1/admin/monitoring/summary")).status).toBe(200);
    expect(
      (await app.request("/api/v1/admin/monitoring/summary", { headers: withToken })).status,
    ).toBe(200);
  });

  it("la ingesta sigue usando su propio token de servicio", async () => {
    const { app } = build();
    const response = await app.request("/api/v1/admin/monitoring/ingest/probe", {
      method: "POST",
      headers: { "content-type": "application/json", "x-monitor-token": "token-de-ingesta" },
      body: JSON.stringify({
        status: "up",
        httpStatus: 200,
        latencyMs: 120,
        checkedAt: new Date().toISOString(),
      }),
    });
    // 202: la ingesta encola y no espera a la base.
    expect(response.status).toBe(202);
  });

  it("la ingesta rechaza el token del panel: son credenciales distintas", async () => {
    const { app } = build();
    const response = await app.request("/api/v1/admin/monitoring/ingest/probe", {
      method: "POST",
      headers: { "content-type": "application/json", "x-monitor-token": TOKEN },
      body: JSON.stringify({ status: "up" }),
    });
    expect(response.status).toBe(401);
  });
});
