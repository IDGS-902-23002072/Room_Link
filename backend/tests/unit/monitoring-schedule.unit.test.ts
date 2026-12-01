import { describe, expect, it } from "vitest";
import {
  SCHEDULE_TASKS,
  findScheduleTask,
  isDue,
  isScheduleTaskId,
  validateInterval,
} from "../../src/monitoring/schedule.js";

describe("Límites de intervalo derivados del SLA", () => {
  it("disponibilidad admite desde 1 minuto, el ritmo de la fuente F2", () => {
    expect(validateInterval("disponibilidad", 1)).toEqual({ valid: true, minutes: 1 });
  });

  it("funcionalidad no baja de 5 minutos", () => {
    const result = validateInterval("funcionalidad", 4);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.code).toBe("SCHEDULE_INTERVAL_TOO_SMALL");
      expect(result.error).toContain("5 min");
    }
  });

  it("ninguna tarea pasa de su máximo", () => {
    for (const task of SCHEDULE_TASKS) {
      const result = validateInterval(task.id, 61);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.code).toBe("SCHEDULE_INTERVAL_TOO_LARGE");
    }
  });

  it("disponibilidad admite desde 1 minuto y por defecto va cada 5", () => {
    expect(validateInterval("disponibilidad", 1).valid).toBe(true);
    expect(validateInterval("disponibilidad", 5).valid).toBe(true);
    expect(validateInterval("disponibilidad", 10).valid).toBe(true);
    expect(findScheduleTask("disponibilidad")?.defaultInterval).toBe(5);
  });

  it("acepta los extremos exactos de cada tarea", () => {
    for (const task of SCHEDULE_TASKS) {
      expect(validateInterval(task.id, task.minInterval).valid).toBe(true);
      expect(validateInterval(task.id, task.maxInterval).valid).toBe(true);
      expect(validateInterval(task.id, task.defaultInterval).valid).toBe(true);
    }
  });

  it("rechaza decimales, negativos, cero y valores que no son número", () => {
    for (const value of [2.5, -1, 0, "5", null, undefined, Number.NaN]) {
      expect(validateInterval("disponibilidad", value).valid).toBe(false);
    }
  });

  it("rechaza una tarea desconocida antes de mirar el intervalo", () => {
    const result = validateInterval("borrar-todo", 5);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.code).toBe("SCHEDULE_TASK_UNKNOWN");
  });

  it("el default de cada tarea cae dentro de su propio rango", () => {
    for (const task of SCHEDULE_TASKS) {
      expect(task.defaultInterval).toBeGreaterThanOrEqual(task.minInterval);
      expect(task.defaultInterval).toBeLessThanOrEqual(task.maxInterval);
    }
  });

  it("identifica las tareas del catálogo y descarta el resto", () => {
    expect(isScheduleTaskId("disponibilidad")).toBe(true);
    expect(isScheduleTaskId("funcionalidad")).toBe(true);
    expect(isScheduleTaskId("otra")).toBe(false);
    expect(findScheduleTask("otra")).toBeNull();
  });
});

describe("Cuándo toca correr una tarea", () => {
  const now = new Date("2026-11-27T20:00:00.000Z");

  it("una tarea que nunca corrió toca de inmediato", () => {
    expect(
      isDue({ task: "disponibilidad", intervalMinutes: 5, enabled: true, lastRunAt: null }, now),
    ).toBe(true);
  });

  it("no toca antes de cumplirse el intervalo", () => {
    const lastRunAt = new Date(now.getTime() - 4 * 60_000);
    expect(isDue({ task: "disponibilidad", intervalMinutes: 5, enabled: true, lastRunAt }, now)).toBe(
      false,
    );
  });

  it("toca justo al cumplirse el intervalo", () => {
    const lastRunAt = new Date(now.getTime() - 5 * 60_000);
    expect(isDue({ task: "disponibilidad", intervalMinutes: 5, enabled: true, lastRunAt }, now)).toBe(
      true,
    );
  });

  it("una tarea deshabilitada nunca toca, aunque esté vencida", () => {
    const lastRunAt = new Date(now.getTime() - 120 * 60_000);
    expect(
      isDue({ task: "funcionalidad", intervalMinutes: 5, enabled: false, lastRunAt }, now),
    ).toBe(false);
  });

  it("un lastRunAt en el futuro no congela la tarea", () => {
    const lastRunAt = new Date(now.getTime() + 60 * 60_000);
    expect(isDue({ task: "disponibilidad", intervalMinutes: 5, enabled: true, lastRunAt }, now)).toBe(
      true,
    );
  });
});
