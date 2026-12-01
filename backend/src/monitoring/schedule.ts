/**
 * Reglas del programador de monitoreo.
 *
 * Lógica pura y sin dependencias: el servicio, el programador y el panel la
 * comparten, y así los límites del SLA se validan en un solo lugar.
 */

export type ScheduleTaskId = "disponibilidad" | "funcionalidad";

export interface ScheduleTaskDefinition {
  id: ScheduleTaskId;
  label: string;
  description: string;
  /** Minutos. */
  minInterval: number;
  defaultInterval: number;
  maxInterval: number;
  /** Por qué el SLA fija ese mínimo y ese máximo. Se muestra en el panel. */
  rationale: string;
}

/**
 * Mínimos y máximos derivados del SLA del proyecto:
 *
 * - Disponibilidad = 1 min, el de la fuente **F2** ("un servicio
 *   gratuito de monitoreo consulta `GET /ready` cada minuto"), que es también
 *   lo que exige T.1 con sus 60 sondeos por hora. Bajar de ahí suma carga sin
 *   aportar nada al indicador.
 * - Mínimo de funcionalidad = 5 min: una corrida de las tres suites tarda
 *   ~10 s, pero 5 min evita encadenar corridas y coincide con el piso del
 *   `schedule:` de GitHub Actions, que queda como respaldo gratuito.
 * - Máximo de funcionalidad = 60 min, para que la detección quepa con margen dentro de
 *   las 4 h de primera respuesta de un incidente **P0** (§9 del SLA).
 */
export const SCHEDULE_TASKS: readonly ScheduleTaskDefinition[] = [
  {
    id: "disponibilidad",
    label: "Disponibilidad · sondeo de /ready",
    description:
      "Sondea /ready en producción y guarda el resultado en mon_probe. No autentica ni escribe en roomlink.",
    minInterval: 1,
    defaultInterval: 5,
    maxInterval: 60,
    rationale:
      "El SLA mide la disponibilidad con la fuente F2, que consulta /ready cada minuto (60 sondeos por hora para T.1): ese es el piso. El techo de 60 min mantiene la detección dentro de las 4 h de primera respuesta de un P0.",
  },
  {
    id: "funcionalidad",
    label: "Funcionalidad · suites de monitoreo",
    description:
      "Corre las suites funcional, disponibilidad y monitor, y registra cada prueba con su SLI y su módulo.",
    minInterval: 5,
    defaultInterval: 5,
    maxInterval: 60,
    rationale:
      "Las tres suites tardan ~10 s, pero el piso de 5 min evita corridas encadenadas y coincide con el mínimo del cron de GitHub Actions, que queda como respaldo. El techo de 60 min responde al mismo P0 del SLA.",
  },
];

const BY_ID = new Map<string, ScheduleTaskDefinition>(
  SCHEDULE_TASKS.map((task) => [task.id, task]),
);

export const findScheduleTask = (task: string): ScheduleTaskDefinition | null =>
  BY_ID.get(task) ?? null;

export const isScheduleTaskId = (task: string): task is ScheduleTaskId => BY_ID.has(task);

export type IntervalValidation =
  | { valid: true; minutes: number }
  | { valid: false; code: string; error: string };

/**
 * Valida el intervalo contra los límites de la tarea. Rechaza no enteros y
 * valores fuera de rango con un mensaje que nombra el límite incumplido.
 */
export const validateInterval = (task: string, minutes: unknown): IntervalValidation => {
  const definition = findScheduleTask(task);
  if (!definition) {
    return {
      valid: false,
      code: "SCHEDULE_TASK_UNKNOWN",
      error: `Tarea de monitoreo desconocida: ${String(task)}.`,
    };
  }
  if (typeof minutes !== "number" || !Number.isInteger(minutes)) {
    return {
      valid: false,
      code: "SCHEDULE_INTERVAL_INVALID",
      error: "El intervalo debe ser un número entero de minutos.",
    };
  }
  if (minutes < definition.minInterval) {
    return {
      valid: false,
      code: "SCHEDULE_INTERVAL_TOO_SMALL",
      error: `El intervalo mínimo de ${definition.label} es ${definition.minInterval} min.`,
    };
  }
  if (minutes > definition.maxInterval) {
    return {
      valid: false,
      code: "SCHEDULE_INTERVAL_TOO_LARGE",
      error: `El intervalo máximo de ${definition.label} es ${definition.maxInterval} min.`,
    };
  }
  return { valid: true, minutes };
};

export interface ScheduleState {
  task: string;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt: Date | null;
}

/**
 * Decide si una tarea toca ahora. Una tarea deshabilitada nunca toca; una que
 * nunca corrió toca de inmediato. El resto compara contra `lastRunAt`.
 */
export const isDue = (state: ScheduleState, now: Date): boolean => {
  if (!state.enabled) return false;
  if (state.lastRunAt === null) return true;
  const elapsedMs = now.getTime() - state.lastRunAt.getTime();
  // Un `lastRunAt` en el futuro (reloj movido) no debe congelar la tarea.
  if (elapsedMs < 0) return true;
  return elapsedMs >= state.intervalMinutes * 60_000;
};
