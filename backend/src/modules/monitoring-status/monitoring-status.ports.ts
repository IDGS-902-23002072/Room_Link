/**
 * Contratos del monitoreo de estado: el programador y el tablero por día.
 *
 * Van en su propio puerto y no en `MonitoringAdminRepository` a propósito: el
 * panel de Omar lee el mes en curso, esto escribe configuración y agrega por
 * día. Son responsabilidades distintas, así que cada una tiene su interfaz y
 * nadie depende de métodos que no usa.
 */

export interface ScheduleRow {
  task: string;
  intervalMinutes: number;
  enabled: number;
  lastRunAt: Date | null;
  lastStatus: string | null;
  lastMessage: string | null;
}

export interface ScheduleUpdate {
  intervalMinutes: number;
  enabled: boolean;
}

/** `real` descarta las filas sembradas para la demo; `all` las incluye. */
export type BoardSource = "real" | "all";

export interface DailyTestRow {
  day: string;
  module: string;
  total: number;
  failed: number;
}

export interface DailyRequestRow {
  day: string;
  module: string;
  total: number;
  notGood: number;
}

export interface DailyProbeRow {
  day: string;
  total: number;
  down: number;
}

/** Lectura y escritura de la configuración del programador. */
export interface ScheduleRepository {
  getSchedule(): Promise<ScheduleRow[]>;
  upsertSchedule(task: string, update: ScheduleUpdate): Promise<void>;
  markScheduleRun(task: string, status: string, message: string, at: Date): Promise<void>;
}

/** Agregados por día y módulo para el tablero. Solo lectura. */
export interface StatusBoardRepository {
  getDailyTests(since: Date, source: BoardSource): Promise<DailyTestRow[]>;
  getDailyRequests(since: Date, source: BoardSource): Promise<DailyRequestRow[]>;
  getDailyProbes(since: Date, source: BoardSource): Promise<DailyProbeRow[]>;
}

export interface MonitoringStatusRepository extends ScheduleRepository, StatusBoardRepository {}
