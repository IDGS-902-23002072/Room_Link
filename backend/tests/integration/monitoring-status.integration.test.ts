import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeMonitorDatabase, monitorPool } from "../../src/monitoring/db.js";
import { DrizzleMonitoringStatusRepository } from "../../src/modules/monitoring-status/monitoring-status.repository.js";
import { leonDay } from "../../src/monitoring/statusBoard.js";

/**
 * Integración contra `roomlink_monitor` real. Comprueba lo que un fake no
 * puede: que el SQL del tablero sea válido en MySQL 8.4, que `CONVERT_TZ` con
 * desplazamiento numérico agrupe por el día de León sin tablas de zonas
 * cargadas, y que el upsert de la configuración funcione de verdad.
 */
const repository = new DrizzleMonitoringStatusRepository();
const run = (statement: string, values: (string | number | Date | null)[] = []) =>
  monitorPool.execute(statement, values);

const runId = randomUUID();
const TASK = "disponibilidad";

describe("Monitoreo de estado contra MySQL", () => {
  beforeAll(async () => {
    await run(
      `INSERT INTO mon_test_run (id, started_at, finished_at, suite, complete, total_tests, passed_tests, failed_tests, source, message)
       VALUES (?, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6), 'funcional', 1, 2, 1, 1, 'test', 'corrida de integracion')`,
      [runId],
    );
    await run(
      `INSERT INTO mon_test_result (run_id, occurred_at, sli_id, module, test_name, result, duration_ms, source, message)
       VALUES (?, CURRENT_TIMESTAMP(6), '9.1', 'M9', 'prueba de integracion ok', 'passed', 12, 'test', 'ok'),
              (?, CURRENT_TIMESTAMP(6), '9.1', 'M9', 'prueba de integracion falla', 'failed', 15, 'test', 'falla')`,
      [runId, runId],
    );
    await run(
      `INSERT INTO mon_probe (checked_at, status, http_status, latency_ms, source, message)
       VALUES (CURRENT_TIMESTAMP(6), 'up', 200, 120, 'test', 'sondeo de integracion'),
              (CURRENT_TIMESTAMP(6), 'down', 503, 5000, 'test', 'sondeo de integracion caido')`,
    );
    await run(
      `INSERT INTO mon_request_log (occurred_at, method, route_pattern, status, duration_ms, sli_id, is_good, source, request_id, message)
       VALUES (CURRENT_TIMESTAMP(6), 'GET', '/api/v1/applications/me', 200, 90, '9.4', 1, 'test', ?, ''),
              (CURRENT_TIMESTAMP(6), 'GET', '/api/v1/applications/me', 200, 9000, '9.4', 0, 'test', ?, '')`,
      [runId, runId],
    );
  });

  afterAll(async () => {
    await run("DELETE FROM mon_test_result WHERE run_id = ?", [runId]);
    await run("DELETE FROM mon_test_run WHERE id = ?", [runId]);
    await run("DELETE FROM mon_probe WHERE message LIKE 'sondeo de integracion%'");
    await run(
      "DELETE FROM mon_request_log WHERE source = 'test' AND request_id = ?",
      [runId],
    );
    await run("DELETE FROM mon_schedule_config WHERE task = ?", [TASK]);
    await closeMonitorDatabase();
  });

  const since = () => new Date(Date.now() - 2 * 86_400_000);

  it("agrupa los resultados de pruebas por día y módulo", async () => {
    const rows = await repository.getDailyTests(since(), "all");
    const m9 = rows.find((row) => row.module === "M9" && row.day === leonDay(new Date()));
    expect(m9).toBeDefined();
    expect(Number(m9?.total)).toBeGreaterThanOrEqual(2);
    expect(Number(m9?.failed)).toBeGreaterThanOrEqual(1);
  });

  it("deriva el módulo del sli_id en las peticiones", async () => {
    const rows = await repository.getDailyRequests(since(), "all");
    const m9 = rows.find((row) => row.module === "M9" && row.day === leonDay(new Date()));
    expect(m9).toBeDefined();
    expect(Number(m9?.notGood)).toBeGreaterThanOrEqual(1);
  });

  it("cuenta los sondeos caídos del monitoreo activo", async () => {
    await run(
      `INSERT INTO mon_probe (checked_at, status, http_status, latency_ms, source, message)
       VALUES (CURRENT_TIMESTAMP(6), 'down', 503, 5000, 'synthetic', 'sondeo de integracion caido activo')`,
    );
    const rows = await repository.getDailyProbes(since(), "all");
    const hoy = rows.find((row) => row.day === leonDay(new Date()));
    expect(hoy).toBeDefined();
    expect(Number(hoy?.down)).toBeGreaterThanOrEqual(1);
  });

  it("el día agrupado es el de León (UTC-6), no el de UTC", async () => {
    const rows = await repository.getDailyProbes(since(), "all");
    for (const row of rows) {
      expect(row.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    // Las filas se insertaron con CURRENT_TIMESTAMP, así que el día local de
    // León tiene que aparecer en el resultado.
    expect(rows.map((row) => row.day)).toContain(leonDay(new Date()));
  });

  it("los sondeos de la suite (source=test) nunca cuentan como caída, en ningún modo", async () => {
    // La suite de disponibilidad registra caídas a propósito para comprobar
    // que quedan en la bitácora. Si contaran, la plataforma estaría siempre en
    // rojo. Se compara antes y después para no depender del orden de las demás
    // pruebas de este archivo.
    const hoy = leonDay(new Date());
    const caidasDe = async (modo: "all" | "real") =>
      Number((await repository.getDailyProbes(since(), modo)).find((r) => r.day === hoy)?.down ?? 0);

    const antes = { all: await caidasDe("all"), real: await caidasDe("real") };
    await run(
      `INSERT INTO mon_probe (checked_at, status, http_status, latency_ms, source, message)
       VALUES (CURRENT_TIMESTAMP(6), 'down', 503, 1, 'test', 'sondeo de integracion fixture de suite')`,
    );
    expect(await caidasDe("all")).toBe(antes.all);
    expect(await caidasDe("real")).toBe(antes.real);
  });

  it("source=real deja solo el sondeo activo (synthetic), que es la señal del SLA", async () => {
    await run(
      `INSERT INTO mon_probe (checked_at, status, http_status, latency_ms, source, message)
       VALUES (CURRENT_TIMESTAMP(6), 'up', 200, 110, 'synthetic', 'sondeo de integracion activo')`,
    );
    const hoy = leonDay(new Date());
    const reales = await repository.getDailyProbes(since(), "real");
    expect(Number(reales.find((row) => row.day === hoy)?.total ?? 0)).toBeGreaterThanOrEqual(1);
  });

  it("source=real deja solo el tráfico de usuarios en las peticiones", async () => {
    const connection = await monitorPool.getConnection();
    try {
      await connection.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      await connection.beginTransaction();
      const repo = new DrizzleMonitoringStatusRepository(connection);
      const at = new Date();
      const day = leonDay(at);
      const start = new Date(at.getTime() - 86_400_000);
      const total = async (source: "all" | "real") => {
        const rows = await repo.getDailyRequests(start, source);
        return Number(rows.find((row) => row.module === "M9" && row.day === day)?.total ?? 0);
      };
      const insert = (source: "real" | "test" | "synthetic") => connection.execute(
        `INSERT INTO mon_request_log (occurred_at, method, route_pattern, status, duration_ms, sli_id, is_good, source, message)
         VALUES (?, 'GET', '/api/v1/applications/me', 200, 90, '9.4', 1, ?, '')`,
        [at, source],
      );

      const allBefore = await total("all");
      const realBefore = await total("real");
      await insert("real");
      expect(await total("real")).toBe(realBefore + 1);
      await insert("test");
      await insert("synthetic");
      expect(await total("all")).toBe(allBefore + 3);
      expect(await total("real")).toBe(realBefore + 1);
    } finally {
      try {
        await connection.rollback();
      } finally {
        connection.release();
      }
    }
  });

  it("guarda y relee la configuración del programador", async () => {
    await repository.upsertSchedule(TASK, { intervalMinutes: 7, enabled: true });
    let rows = await repository.getSchedule();
    expect(rows.find((row) => row.task === TASK)).toMatchObject({
      intervalMinutes: 7,
      enabled: 1,
    });

    await repository.upsertSchedule(TASK, { intervalMinutes: 30, enabled: false });
    rows = await repository.getSchedule();
    expect(rows.find((row) => row.task === TASK)).toMatchObject({
      intervalMinutes: 30,
      enabled: 0,
    });
  });

  it("registra la última corrida aunque la tarea no tuviera fila", async () => {
    await run("DELETE FROM mon_schedule_config WHERE task = ?", [TASK]);
    const at = new Date();
    await repository.markScheduleRun(TASK, "ok", "sondeo de integracion", at);
    const rows = await repository.getSchedule();
    const row = rows.find((entry) => entry.task === TASK);
    expect(row?.lastStatus).toBe("ok");
    expect(row?.lastMessage).toBe("sondeo de integracion");
    expect(row?.lastRunAt).toBeInstanceOf(Date);
  });

  it("recorta el estado y el mensaje al tamaño de la columna", async () => {
    await repository.markScheduleRun(TASK, "x".repeat(40), "y".repeat(900), new Date());
    const rows = await repository.getSchedule();
    const row = rows.find((entry) => entry.task === TASK);
    expect(row?.lastStatus?.length).toBeLessThanOrEqual(16);
    expect(row?.lastMessage?.length).toBeLessThanOrEqual(500);
  });
});
