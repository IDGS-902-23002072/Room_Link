import { describe, expect, it } from "vitest";
import { describeDomainEvent, describeRequest } from "../../src/monitoring/messageBuilder.js";
import { SLI_CATALOG } from "../../src/monitoring/sliCatalog.js";

/**
 * Trazabilidad de la bitácora: cada fila tiene que decir qué se hizo, en qué
 * módulo y con qué resultado, en castellano y sin tecnicismos.
 *
 * El síntoma que se corrige: las rutas sin descripción caían a un genérico con
 * la línea HTTP cruda ("POST /api/v1/messages/rooms/:id/messages") y módulo
 * "sistema", de modo que la bitácora no explicaba nada.
 */

/** Una descripción es genérica si repite el método y la ruta como acción. */
const esGenerica = (accion: string): boolean =>
  /^(GET|POST|PUT|PATCH|DELETE) \//.test(accion);

describe("Cada operación dice qué se hizo y en qué módulo", () => {
  const importantes: Array<[string, string, string, string]> = [
    ["PATCH", "/api/v1/rooms/:id/publish", "habitaciones", "Publicación de anuncio"],
    ["PUT", "/api/v1/compatibility/:userId", "compatibilidad", "Test de convivencia"],
    ["POST", "/api/v1/messages/rooms/:roomId/messages", "mensajería", "Envío de mensaje"],
    ["PATCH", "/api/v1/connections/:id", "conexiones", "Respuesta a solicitud de conexión"],
    ["POST", "/api/v1/agreements/:id/accept", "acuerdos", "Firma de acuerdo"],
    ["POST", "/api/v1/sanctions", "moderación", "Emisión de sanción"],
    ["GET", "/api/v1/notifications", "notificaciones", "Centro de notificaciones"],
    ["GET", "/api/v1/search/listings", "búsqueda", "Búsqueda de habitaciones"],
    ["GET", "/api/v1/geolocation/search", "geolocalización", "Búsqueda de dirección"],
  ];

  for (const [method, route, modulo, accion] of importantes) {
    it(`${method} ${route} se describe como "${accion}"`, () => {
      const descrito = describeRequest(method, route, 200);
      expect(descrito.module).toBe(modulo);
      expect(descrito.action).toBe(accion);
      expect(esGenerica(descrito.action)).toBe(false);
      // El mensaje explica el resultado, no repite la ruta.
      expect(descrito.message).not.toContain("/api/v1/");
      expect(descrito.message.length).toBeGreaterThan(20);
    });
  }

  it("ninguna ruta del catálogo de SLI queda sin descripción", () => {
    const sinDescribir = SLI_CATALOG.filter((sli) => sli.routePattern)
      .map((sli) => sli.routePattern as string)
      .filter((ruta) => ruta.startsWith("`") || ruta.startsWith("/api/v1/"))
      .filter((ruta) => !ruta.includes("*"))
      .map((ruta) => ruta.replace(/`/g, ""))
      // Se prueba con el método más probable de cada ruta; basta con que
      // alguno de los verbos la describa para que el módulo salga bien.
      .filter((ruta) =>
        ["GET", "POST", "PUT", "PATCH", "DELETE"].every((method) =>
          esGenerica(describeRequest(method, ruta, 200).action),
        ),
      );
    expect(sinDescribir).toEqual([]);
  });

  it("el módulo nunca queda en 'sistema' para una ruta conocida", () => {
    for (const [method, route] of importantes) {
      expect(describeRequest(method, route, 200).module).not.toBe("sistema");
    }
  });
});

describe("El resultado se explica en palabras", () => {
  it("un rechazo dice por qué, no solo el número", () => {
    const descrito = describeRequest("POST", "/api/v1/messages/rooms/:id/messages", 403);
    expect(descrito.result).toBe("rejected");
    expect(descrito.message).toContain("no tiene permiso");
  });

  it("un error del servidor se distingue de un rechazo", () => {
    const descrito = describeRequest("POST", "/api/v1/sanctions", 500);
    expect(descrito.result).toBe("failed");
    expect(descrito.message).toContain("error interno");
  });

  it("el éxito describe lo que quedó hecho", () => {
    const descrito = describeRequest("PATCH", "/api/v1/rooms/:id/publish", 200);
    expect(descrito.result).toBe("success");
    expect(descrito.message.toLowerCase()).toContain("anuncio");
  });
});

describe("Los eventos de negocio conservan al actor", () => {
  for (const [type, module] of [
    ["ConnectionRequestedEvent", "conexiones"],
    ["ConnectionAcceptedEvent", "conexiones"],
    ["ApplicationStatusChanged", "postulaciones"],
    ["ApplicationCreatedEvent", "postulaciones"],
    ["ListingModeratedEvent", "moderación"],
    ["MessageSentEvent", "mensajería"],
    ["CompatibilityAnswersSavedEvent", "compatibilidad"],
    ["RoomPublishedEvent", "anuncios"],
  ] as Array<[string, string]>) {
    it(`${type} se atribuye al actor`, () => {
      const row = describeDomainEvent({ type, aggregateId: "item-1", payload: { actorId: "usuario-1" } }, "real");
      expect(row.actorId).toBe("usuario-1");
      expect(row.module).toBe(module);
      expect(JSON.stringify(row)).not.toContain("@roomlink.test");
    });
  }
});
