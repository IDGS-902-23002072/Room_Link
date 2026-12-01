import { SLI_CATALOG } from "./sliCatalog.js";

/**
 * Tablero de estado por módulo y día, al estilo de una página de estado.
 *
 * Lógica pura: recibe agregados ya calculados por la base y decide el veredicto
 * de cada día. No consulta nada, así que se prueba sin MySQL.
 */

export type DayVerdict = "ok" | "degradado" | "fallo" | "sin-dato";

export interface StatusModule {
  key: string;
  label: string;
  sliIds: readonly string[];
}

/** Clave corta del módulo, igual a la que guarda `mon_test_result.module`. */
const moduleKey = (sliId: string): string =>
  sliId.startsWith("T.") ? "PLAT" : `M${sliId.split(".")[0]}`;

/**
 * Los módulos salen del catálogo de SLIs, que a su vez sale del SLA. Así no hay
 * una segunda lista de módulos que se pueda desincronizar.
 */
const buildModules = (): readonly StatusModule[] => {
  const byKey = new Map<string, { label: string; sliIds: string[] }>();
  for (const sli of SLI_CATALOG) {
    const key = moduleKey(sli.id);
    const existing = byKey.get(key);
    if (existing) {
      existing.sliIds.push(sli.id);
      continue;
    }
    byKey.set(key, { label: sli.module, sliIds: [sli.id] });
  }
  const order = (key: string): number =>
    key === "PLAT" ? Number.MAX_SAFE_INTEGER : Number(key.slice(1));
  return [...byKey.entries()]
    .map(([key, value]) => ({ key, label: value.label, sliIds: value.sliIds }))
    .sort((a, b) => order(a.key) - order(b.key));
};

export const STATUS_MODULES: readonly StatusModule[] = buildModules();

/** Resultados de pruebas agrupados por día y módulo (fuente F3). */
export interface DailyTestAggregate {
  day: string;
  module: string;
  total: number;
  failed: number;
}

/** Peticiones reales agrupadas por día y módulo (fuente F1). */
export interface DailyRequestAggregate {
  day: string;
  module: string;
  total: number;
  /** Peticiones que no fueron "tx buena": 5xx o fuera del umbral del SLI. */
  notGood: number;
}

/** Sondeos de disponibilidad agrupados por día (fuente F2). */
export interface DailyProbeAggregate {
  day: string;
  total: number;
  down: number;
}

export interface ModuleDay {
  day: string;
  verdict: DayVerdict;
  tests: { total: number; failed: number };
  requests: { total: number; notGood: number };
  probes: { total: number; down: number };
}

export interface ModuleRow {
  key: string;
  label: string;
  sliIds: readonly string[];
  current: DayVerdict;
  days: readonly ModuleDay[];
}

export interface StatusBoard {
  generatedAt: string;
  from: string;
  to: string;
  days: number;
  overall: DayVerdict;
  modules: readonly ModuleRow[];
}

export interface StatusBoardInput {
  tests: readonly DailyTestAggregate[];
  requests: readonly DailyRequestAggregate[];
  probes: readonly DailyProbeAggregate[];
  days: number;
  now: Date;
}

/** `YYYY-MM-DD` en hora local de León (UTC-6), la zona que fija el SLA §5. */
const LEON_OFFSET_MS = 6 * 60 * 60 * 1000;

export const leonDay = (instant: Date): string =>
  new Date(instant.getTime() - LEON_OFFSET_MS).toISOString().slice(0, 10);

const dayList = (now: Date, days: number): string[] => {
  const result: string[] = [];
  for (let back = days - 1; back >= 0; back -= 1) {
    result.push(leonDay(new Date(now.getTime() - back * 86_400_000)));
  }
  return result;
};

/**
 * Veredicto de un día:
 * - `fallo` si una prueba falló o un sondeo reportó caída;
 * - `degradado` si no hubo fallos pero hubo peticiones fuera del umbral del SLI
 *   (la definición de "tx buena" del SLA §8);
 * - `ok` si hubo evidencia y toda cumplió;
 * - `sin-dato` si ese día no dejó ninguna señal.
 *
 * Los sondeos solo pesan en la fila de plataforma: marcar los 15 módulos en
 * rojo por un sondeo sería inferir algo que ese módulo no midió.
 */
export const dayVerdict = (day: ModuleDay, isPlatform: boolean): DayVerdict => {
  const probeFailed = isPlatform && day.probes.down > 0;
  if (day.tests.failed > 0 || probeFailed) return "fallo";
  const evidence =
    day.tests.total > 0 || day.requests.total > 0 || (isPlatform && day.probes.total > 0);
  if (!evidence) return "sin-dato";
  if (day.requests.notGood > 0) return "degradado";
  return "ok";
};

const emptyDay = (day: string): ModuleDay => ({
  day,
  verdict: "sin-dato",
  tests: { total: 0, failed: 0 },
  requests: { total: 0, notGood: 0 },
  probes: { total: 0, down: 0 },
});

const WORST: readonly DayVerdict[] = ["fallo", "degradado", "ok", "sin-dato"];

const worstOf = (verdicts: readonly DayVerdict[]): DayVerdict =>
  WORST.find((candidate) => verdicts.includes(candidate)) ?? "sin-dato";

/** Arma el tablero completo: una fila por módulo y un día por columna. */
export const buildStatusBoard = (input: StatusBoardInput): StatusBoard => {
  const days = dayList(input.now, input.days);
  const dayIndex = new Set(days);

  const testsBy = new Map<string, DailyTestAggregate>();
  for (const row of input.tests) {
    if (dayIndex.has(row.day)) testsBy.set(`${row.module}|${row.day}`, row);
  }
  const requestsBy = new Map<string, DailyRequestAggregate>();
  for (const row of input.requests) {
    if (dayIndex.has(row.day)) requestsBy.set(`${row.module}|${row.day}`, row);
  }
  const probesBy = new Map<string, DailyProbeAggregate>();
  for (const row of input.probes) {
    if (dayIndex.has(row.day)) probesBy.set(row.day, row);
  }

  const modules = STATUS_MODULES.map((module) => {
    const isPlatform = module.key === "PLAT";
    const rows = days.map((day) => {
      const base = emptyDay(day);
      const tests = testsBy.get(`${module.key}|${day}`);
      if (tests) base.tests = { total: tests.total, failed: tests.failed };
      const requests = requestsBy.get(`${module.key}|${day}`);
      if (requests) base.requests = { total: requests.total, notGood: requests.notGood };
      if (isPlatform) {
        const probes = probesBy.get(day);
        if (probes) base.probes = { total: probes.total, down: probes.down };
      }
      base.verdict = dayVerdict(base, isPlatform);
      return base;
    });
    // El estado actual es el del día más reciente con señal, no el de hoy a
    // secas: un día que todavía no tiene corridas no debe mostrarse en gris.
    const latest = [...rows].reverse().find((row) => row.verdict !== "sin-dato");
    return {
      key: module.key,
      label: module.label,
      sliIds: module.sliIds,
      current: latest?.verdict ?? "sin-dato",
      days: rows,
    };
  });

  return {
    generatedAt: input.now.toISOString(),
    from: days[0] ?? leonDay(input.now),
    to: days[days.length - 1] ?? leonDay(input.now),
    days: days.length,
    overall: worstOf(modules.map((module) => module.current)),
    modules,
  };
};
