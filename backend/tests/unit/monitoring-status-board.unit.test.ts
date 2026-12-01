import { describe, expect, it } from "vitest";
import {
  STATUS_MODULES,
  buildStatusBoard,
  leonDay,
  type StatusBoardInput,
} from "../../src/monitoring/statusBoard.js";

const now = new Date("2026-11-27T20:00:00.000Z"); // 14:00 local en León
const today = leonDay(now);
const yesterday = leonDay(new Date(now.getTime() - 86_400_000));

const board = (overrides: Partial<StatusBoardInput> = {}) =>
  buildStatusBoard({ tests: [], requests: [], probes: [], days: 7, now, ...overrides });

const rowOf = (input: ReturnType<typeof board>, key: string) => {
  const row = input.modules.find((module) => module.key === key);
  if (!row) throw new Error(`falta la fila ${key}`);
  return row;
};

const dayOf = (input: ReturnType<typeof board>, key: string, day: string) => {
  const found = rowOf(input, key).days.find((entry) => entry.day === day);
  if (!found) throw new Error(`falta el día ${day}`);
  return found;
};

describe("Módulos del tablero", () => {
  it("salen del catálogo de SLIs: los 15 del SLA más plataforma", () => {
    expect(STATUS_MODULES).toHaveLength(16);
    expect(STATUS_MODULES.map((module) => module.key).slice(0, 3)).toEqual(["M1", "M2", "M3"]);
    expect(STATUS_MODULES.at(-1)?.key).toBe("PLAT");
  });

  it("cada módulo conserva la etiqueta del catálogo y sus SLIs", () => {
    expect(rowOf(board(), "M1").label).toBe("M1 · Autenticación");
    expect(rowOf(board(), "M1").sliIds).toContain("1.1");
    expect(rowOf(board(), "PLAT").label).toBe("Plataforma completa");
    expect(rowOf(board(), "PLAT").sliIds).toContain("T.1");
  });

  it("ordena M1…M15 numéricamente, no alfabéticamente", () => {
    const keys = STATUS_MODULES.map((module) => module.key);
    expect(keys.indexOf("M2")).toBeLessThan(keys.indexOf("M10"));
  });
});

describe("Veredicto de cada día", () => {
  it("sin señal el día queda en gris", () => {
    expect(dayOf(board(), "M4", today).verdict).toBe("sin-dato");
    expect(board().overall).toBe("sin-dato");
  });

  it("pruebas en verde dan ok", () => {
    const result = board({ tests: [{ day: today, module: "M4", total: 3, failed: 0 }] });
    expect(dayOf(result, "M4", today).verdict).toBe("ok");
    expect(rowOf(result, "M4").current).toBe("ok");
  });

  it("una prueba fallida pinta el día en rojo", () => {
    const result = board({ tests: [{ day: today, module: "M9", total: 4, failed: 1 }] });
    expect(dayOf(result, "M9", today).verdict).toBe("fallo");
    expect(result.overall).toBe("fallo");
  });

  it("peticiones fuera del umbral sin fallos dan degradado", () => {
    const result = board({
      tests: [{ day: today, module: "M5", total: 2, failed: 0 }],
      requests: [{ day: today, module: "M5", total: 100, notGood: 7 }],
    });
    expect(dayOf(result, "M5", today).verdict).toBe("degradado");
  });

  it("un fallo manda sobre una degradación el mismo día", () => {
    const result = board({
      tests: [{ day: today, module: "M5", total: 2, failed: 1 }],
      requests: [{ day: today, module: "M5", total: 100, notGood: 7 }],
    });
    expect(dayOf(result, "M5", today).verdict).toBe("fallo");
  });

  it("solo peticiones buenas, sin pruebas, también da ok", () => {
    const result = board({ requests: [{ day: today, module: "M7", total: 40, notGood: 0 }] });
    expect(dayOf(result, "M7", today).verdict).toBe("ok");
  });
});

describe("Sondeos de disponibilidad", () => {
  it("un sondeo caído pinta en rojo la fila de plataforma", () => {
    const result = board({ probes: [{ day: today, total: 288, down: 3 }] });
    expect(dayOf(result, "PLAT", today).verdict).toBe("fallo");
  });

  it("sondeos todos arriba dan ok en plataforma", () => {
    const result = board({ probes: [{ day: today, total: 288, down: 0 }] });
    expect(dayOf(result, "PLAT", today).verdict).toBe("ok");
  });

  it("no arrastra a los 15 módulos: cada fila muestra su propia evidencia", () => {
    const result = board({ probes: [{ day: today, total: 288, down: 10 }] });
    expect(dayOf(result, "M1", today).verdict).toBe("sin-dato");
    expect(dayOf(result, "PLAT", today).verdict).toBe("fallo");
  });
});

describe("Ventana de días", () => {
  it("devuelve tantas columnas como días se piden, la última es hoy", () => {
    const result = buildStatusBoard({ tests: [], requests: [], probes: [], days: 90, now });
    expect(rowOf(result, "M1").days).toHaveLength(90);
    expect(result.to).toBe(today);
    expect(rowOf(result, "M1").days.at(-1)?.day).toBe(today);
  });

  it("descarta agregados fuera de la ventana", () => {
    const old = leonDay(new Date(now.getTime() - 30 * 86_400_000));
    const result = board({ tests: [{ day: old, module: "M1", total: 5, failed: 5 }], days: 7 });
    expect(rowOf(result, "M1").current).toBe("sin-dato");
  });

  it("el estado actual toma el último día con señal, no el día en curso vacío", () => {
    const result = board({ tests: [{ day: yesterday, module: "M3", total: 2, failed: 0 }] });
    expect(dayOf(result, "M3", today).verdict).toBe("sin-dato");
    expect(rowOf(result, "M3").current).toBe("ok");
  });

  it("el estado global es el peor de las filas", () => {
    const result = board({
      tests: [
        { day: today, module: "M1", total: 2, failed: 0 },
        { day: today, module: "M2", total: 2, failed: 1 },
      ],
    });
    expect(result.overall).toBe("fallo");
  });
});

describe("Días en la zona del SLA (UTC-6)", () => {
  it("las 23:00 local siguen siendo el mismo día aunque en UTC ya sea el siguiente", () => {
    expect(leonDay(new Date("2026-11-28T05:00:00.000Z"))).toBe("2026-11-27");
  });

  it("las 00:00 local abren el día nuevo", () => {
    expect(leonDay(new Date("2026-11-28T06:00:00.000Z"))).toBe("2026-11-28");
  });
});
