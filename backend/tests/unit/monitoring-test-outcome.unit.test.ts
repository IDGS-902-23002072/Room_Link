import { describe, expect, it } from "vitest";
import { MonitoringIngestService } from "../../src/modules/monitoring/monitoring.service.js";
import { toExecutionOutcome } from "../../src/monitoring/testRunner.js";
import { BatchedMonitorWriter, type MonitorRecord, type MonitorSink } from "../../src/monitoring/writer.js";

/**
 * Contrato entre el ejecutor de suites y la ingesta.
 *
 * Regresión: el ejecutor emitía `complete: 1` mientras la ingesta valida
 * `run.complete === true`. Como `1 === true` es falso, toda corrida lanzada
 * desde el panel se guardaba como parcial aunque los conteos llegaran enteros,
 * y la pestaña Pruebas la mostraba como "incompleta" junto al número completo.
 */

const report = (extra: Record<string, unknown> = {}) => ({
  numTotalTests: 3,
  numPassedTests: 3,
  numFailedTests: 0,
  testResults: [
    {
      assertionResults: [
        {
          fullName: "F1 · [SLI 1.1] registra una petición",
          title: "[SLI 1.1] registra una petición :: se pidió el alta :: datos de prueba",
          status: "passed",
          duration: 12,
        },
      ],
    },
  ],
  ...extra,
});

const startedAt = new Date("2026-11-28T10:00:00.000Z");
const finishedAt = new Date("2026-11-28T10:00:05.000Z");

class CapturingSink implements MonitorSink {
  readonly records: MonitorRecord[] = [];
  insert = async (records: MonitorRecord[]): Promise<void> => {
    this.records.push(...records);
  };
}

describe("Reporte de Vitest convertido a corrida", () => {
  it("marca la corrida como completa con un booleano, no con 1", () => {
    const outcome = toExecutionOutcome(report(), "funcional", startedAt, finishedAt);
    expect(outcome.run.complete).toBe(true);
    // El tipo importa: la ingesta compara con `===`.
    expect(typeof outcome.run.complete).toBe("boolean");
  });

  it("conserva los conteos del reporte", () => {
    const outcome = toExecutionOutcome(report(), "funcional", startedAt, finishedAt);
    expect(outcome.run).toMatchObject({ totalTests: 3, passedTests: 3, failedTests: 0 });
    expect(outcome.run.suite).toBe("funcional");
  });

  it("atribuye el módulo a partir de la etiqueta del SLI", () => {
    const outcome = toExecutionOutcome(report(), "funcional", startedAt, finishedAt);
    expect(outcome.results[0]).toMatchObject({ sliId: "1.1", module: "M1", result: "passed" });
  });

  it("rechaza un reporte sin conteos en lugar de inventarlos", () => {
    expect(() =>
      toExecutionOutcome({ testResults: [] }, "funcional", startedAt, finishedAt),
    ).toThrow();
  });
});

describe("La ingesta acepta la corrida del ejecutor", () => {
  it("la guarda como completa, que es lo que lee el panel", async () => {
    const sink = new CapturingSink();
    const writer = new BatchedMonitorWriter(sink);
    const ingest = new MonitoringIngestService(writer, "token-de-ingesta");

    const outcome = toExecutionOutcome(report(), "funcional", startedAt, finishedAt);
    const accepted = ingest.ingestTestRun(outcome);
    expect(accepted.accepted).toBe(true);

    await writer.close();
    const run = sink.records.find((record) => record.kind === "testRun");
    expect(run).toBeDefined();
    if (run?.kind === "testRun") {
      expect(run.value.complete).toBe(1);
      expect(run.value.message).toContain("completa");
      expect(run.value.message).not.toContain("parcial");
    }
  });
});
