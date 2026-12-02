import type { RowDataPacket } from "mysql2";
import { monitorPool } from "../../monitoring/db.js";
import type {
  BoardSource,
  DailyProbeRow,
  DailyRequestRow,
  DailyTestRow,
  MonitoringStatusRepository,
  ScheduleRow,
  ScheduleUpdate,
} from "./monitoring-status.ports.js";

/**
 * Día en la zona del SLA (León, UTC-6). Se usa el desplazamiento numérico y no
 * un nombre de zona: `CONVERT_TZ` con nombres exige las tablas de zonas
 * cargadas en MySQL, que no están garantizadas en la VM.
 */
const dayExpr = (column: string): string =>
  `DATE_FORMAT(CONVERT_TZ(${column}, '+00:00', '-06:00'), '%Y-%m-%d')`;

/** Clave de módulo a partir del SLI: `T.x` es plataforma, el resto `M<n>`. */
const MODULE_EXPR =
  "CASE WHEN sli_id LIKE 'T.%' THEN 'PLAT' ELSE CONCAT('M', SUBSTRING_INDEX(sli_id, '.', 1)) END";

type SqlValue = string | number | Date | null;

/** Siempre contra `roomlink_monitor`, con parámetros enlazados. */
export class DrizzleMonitoringStatusRepository implements MonitoringStatusRepository {
  constructor(private readonly db: Pick<typeof monitorPool, "execute"> = monitorPool) {}

  private async rows<T>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    const [result] = await this.db.execute(sql, params);
    return result as T[] & RowDataPacket[];
  }

  /**
   * El `source` significa cosas distintas en cada tabla, así que el filtro no
   * puede ser uno solo:
   *
   * - **Pruebas**: todas son `test` por naturaleza; `synthetic` marca el mes
   *   sembrado para la demo, que `real` descarta (SLA §8).
   * - **Peticiones**: la señal del SLA es `real`, la actividad de usuarios de
   *   verdad; el resto es tráfico de pruebas o de la demo.
   * - **Sondeos**: la señal es `synthetic`, que en monitoreo significa sondeo
   *   activo, no "inventado"; es lo que escribe la ingesta. Las filas `test`
   *   las produce la suite de disponibilidad, que registra caídas a propósito
   *   para comprobar que quedan en la bitácora: nunca son una caída real, así
   *   que se excluyen en los dos modos.
   */
  private testsFilter = (source: BoardSource): string =>
    source === "real" ? " AND source <> 'synthetic'" : "";

  private requestsFilter = (source: BoardSource): string =>
    source === "real" ? " AND source = 'real'" : "";

  private probesFilter = (source: BoardSource): string =>
    source === "real" ? " AND source = 'synthetic'" : " AND source <> 'test'";

  getSchedule = async (): Promise<ScheduleRow[]> =>
    this.rows<ScheduleRow>(
      `SELECT task, interval_minutes AS intervalMinutes, enabled,
              last_run_at AS lastRunAt, last_status AS lastStatus, last_message AS lastMessage
         FROM mon_schedule_config ORDER BY task`,
    );

  upsertSchedule = async (task: string, update: ScheduleUpdate): Promise<void> => {
    await this.rows(
      `INSERT INTO mon_schedule_config (task, interval_minutes, enabled, updated_at)
            VALUES (?, ?, ?, CURRENT_TIMESTAMP(6))
       ON DUPLICATE KEY UPDATE interval_minutes = VALUES(interval_minutes),
                               enabled = VALUES(enabled),
                               updated_at = CURRENT_TIMESTAMP(6)`,
      [task, update.intervalMinutes, update.enabled ? 1 : 0],
    );
  };

  markScheduleRun = async (
    task: string,
    status: string,
    message: string,
    at: Date,
  ): Promise<void> => {
    await this.rows(
      `INSERT INTO mon_schedule_config (task, interval_minutes, enabled, last_run_at, last_status, last_message)
            VALUES (?, ?, 1, ?, ?, ?)
       ON DUPLICATE KEY UPDATE last_run_at = VALUES(last_run_at),
                               last_status = VALUES(last_status),
                               last_message = VALUES(last_message)`,
      [task, task === "disponibilidad" ? 1 : 5, at, status.slice(0, 16), message.slice(0, 500)],
    );
  };

  getDailyTests = async (since: Date, source: BoardSource): Promise<DailyTestRow[]> =>
    this.rows<DailyTestRow>(
      `SELECT ${dayExpr("occurred_at")} AS day, module,
              CAST(COUNT(*) AS SIGNED) AS total,
              CAST(SUM(result = 'failed') AS SIGNED) AS failed
         FROM mon_test_result
        WHERE occurred_at >= ?${this.testsFilter(source)}
        GROUP BY day, module`,
      [since],
    );

  getDailyRequests = async (since: Date, source: BoardSource): Promise<DailyRequestRow[]> =>
    this.rows<DailyRequestRow>(
      `SELECT ${dayExpr("occurred_at")} AS day, ${MODULE_EXPR} AS module,
              CAST(COUNT(*) AS SIGNED) AS total,
              CAST(SUM(is_good = 0) AS SIGNED) AS notGood
         FROM mon_request_log
        WHERE occurred_at >= ? AND sli_id IS NOT NULL${this.requestsFilter(source)}
        GROUP BY day, module`,
      [since],
    );

  getDailyProbes = async (since: Date, source: BoardSource): Promise<DailyProbeRow[]> =>
    this.rows<DailyProbeRow>(
      `SELECT ${dayExpr("checked_at")} AS day,
              CAST(COUNT(*) AS SIGNED) AS total,
              CAST(SUM(status <> 'up') AS SIGNED) AS down
         FROM mon_probe
        WHERE checked_at >= ?${this.probesFilter(source)}
        GROUP BY day`,
      [since],
    );
}
