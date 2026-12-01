import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createRequestLogger } from "../../src/monitoring/requestLogger.js";
import {
  BatchedMonitorWriter,
  type MonitorRecord,
  type MonitorSink,
} from "../../src/monitoring/writer.js";
import type { AuthVariables } from "../../src/modules/auth/index.js";

/**
 * Quién hizo cada operación.
 *
 * Regresión: `requestLogger` escribía `actorId: null` fijo, así que la bitácora
 * nunca decía quién había actuado — 0 de 21.010 filas tenían actor en la base
 * desplegada. El id es el de la sesión, nunca un nombre ni un correo: la base
 * de monitoreo sigue sin datos personales.
 */

class CapturingSink implements MonitorSink {
  readonly records: MonitorRecord[] = [];
  insert = async (records: MonitorRecord[]): Promise<void> => {
    this.records.push(...records);
  };
}

const userId = randomUUID();
// Un id con forma real: `toRoutePattern` solo normaliza segmentos que parecen
// identificadores, así que con "abc" la ruta no coincidiría con el catálogo.
const listingId = randomUUID();

const build = (auth?: AuthVariables["auth"]) => {
  const sink = new CapturingSink();
  const writer = new BatchedMonitorWriter(sink);
  const app = new Hono<{ Variables: AuthVariables }>();
  app.use("*", async (context, next) => {
    if (auth) context.set("auth", auth);
    await next();
  });
  app.use("*", createRequestLogger(writer));
  app.patch("/api/v1/rooms/:id/publish", (context) => context.json({ ok: true }));
  app.get("/api/v1/rooms/feed", (context) => context.json({ items: [] }));
  return { app, writer, sink };
};

const actividadDe = (sink: CapturingSink) =>
  sink.records.find((record) => record.kind === "activity");

describe("La bitácora registra quién hizo la operación", () => {
  it("guarda el id de sesión de quien publicó el anuncio", async () => {
    const { app, writer, sink } = build({
      userId,
      roles: ["host"],
      sessionId: randomUUID(),
    } as AuthVariables["auth"]);

    await app.request(`/api/v1/rooms/${listingId}/publish`, { method: "PATCH" });
    await writer.close();

    const actividad = actividadDe(sink);
    expect(actividad).toBeDefined();
    if (actividad?.kind === "activity") {
      expect(actividad.value.actorId).toBe(userId);
      expect(actividad.value.module).toBe("habitaciones");
      expect(actividad.value.action).toBe("Publicación de anuncio");
    }
  });

  it("el rol queda en la petición, para leer 'quién' junto al id", async () => {
    const { app, writer, sink } = build({
      userId,
      roles: ["host"],
      sessionId: randomUUID(),
    } as AuthVariables["auth"]);

    await app.request(`/api/v1/rooms/${listingId}/publish`, { method: "PATCH" });
    await writer.close();

    const peticion = sink.records.find((record) => record.kind === "request");
    expect(peticion).toBeDefined();
    if (peticion?.kind === "request") {
      expect(peticion.value.role).toBe("host");
      expect(peticion.value.requestId).toBe(actividadDe(sink)?.value.requestId);
    }
  });

  it("sin sesión el actor queda vacío en lugar de inventarse", async () => {
    const { app, writer, sink } = build();
    await app.request("/api/v1/rooms/feed");
    await writer.close();

    const actividad = actividadDe(sink);
    expect(actividad).toBeDefined();
    if (actividad?.kind === "activity") {
      expect(actividad.value.actorId).toBeNull();
    }
  });

  it("no guarda correo ni nombre, solo el identificador", async () => {
    const { app, writer, sink } = build({
      userId,
      roles: ["seeker"],
      sessionId: randomUUID(),
    } as AuthVariables["auth"]);

    await app.request("/api/v1/rooms/feed");
    await writer.close();

    const serializado = JSON.stringify(sink.records);
    expect(serializado).not.toMatch(/@/);
    expect(serializado).toContain(userId);
  });
});
