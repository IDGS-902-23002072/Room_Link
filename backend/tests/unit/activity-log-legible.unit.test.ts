import { describe, expect, it } from "vitest";
import { ActivityLogView } from "../../src/modules/activity-log/activity-log.view.js";
import type { ActivityLogEntry } from "../../src/domain/index.js";

/**
 * La bitácora de la aplicación guarda `action = event.type`, así que la
 * pantalla mostraba "LoginSucceededEvent" y no decía en qué módulo había
 * ocurrido. Ahora cada fila se describe con el mismo diccionario del
 * monitoreo: operación en palabras, módulo y explicación.
 */

const entrada = (action: string, metadata: Record<string, unknown> = {}): ActivityLogEntry =>
  ({
    id: 1,
    userId: "a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
    action,
    metadata,
    ipAddress: null,
    createdAt: new Date("2026-12-01T02:47:00.000Z"),
  }) as ActivityLogEntry;

describe("Bitácora de la aplicación en lenguaje llano", () => {
  const casos: Array<[string, string, string]> = [
    ["LoginSucceededEvent", "autenticación", "Inicio de sesión"],
    ["UserRegisteredEvent", "autenticación", "Registro de cuenta"],
    ["MessageSentEvent", "mensajería", "Envío de mensaje"],
    ["ConnectionAcceptedEvent", "conexiones", "Conexión aceptada"],
    ["ListingModeratedEvent", "moderación", "Moderación de anuncio"],
    ["SanctionIssuedEvent", "sanciones", "Sanción emitida"],
  ];

  for (const [evento, modulo] of casos) {
    it(`${evento} se muestra como operación del módulo ${modulo}`, () => {
      const dto = ActivityLogView.toDTO(entrada(evento));
      expect(dto.module).toBe(modulo);
      // La operación ya no es el nombre técnico del evento.
      expect(dto.operation).not.toBe(evento);
      expect(dto.operation.length).toBeGreaterThan(3);
      // El mensaje explica qué pasó.
      expect(dto.message.length).toBeGreaterThan(20);
      expect(dto.message).not.toContain("Event");
    });
  }

  it("conserva el tipo de evento original para poder rastrearlo", () => {
    const dto = ActivityLogView.toDTO(entrada("LoginSucceededEvent"));
    expect(dto.action).toBe("LoginSucceededEvent");
  });

  it("conserva quién hizo la operación", () => {
    const dto = ActivityLogView.toDTO(entrada("MessageSentEvent"));
    expect(dto.userId).toBe("a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d");
  });

  it("un evento desconocido no rompe la pantalla ni inventa un módulo", () => {
    const dto = ActivityLogView.toDTO(entrada("EventoQueNadieConoce"));
    expect(dto.module).toBe("sistema");
    expect(dto.result).toBe("success");
    expect(dto.message).toContain("sistema");
  });

  it("un login fallido se distingue de uno correcto", () => {
    const fallido = ActivityLogView.toDTO(
      entrada("LoginFailedEvent", { reason: "invalid_password" }),
    );
    const correcto = ActivityLogView.toDTO(entrada("LoginSucceededEvent"));
    expect(fallido.message).not.toBe(correcto.message);
    expect(fallido.module).toBe("autenticación");
  });

  it("la lista describe todas las filas, no solo la primera", () => {
    const lista = ActivityLogView.toList([
      entrada("LoginSucceededEvent"),
      entrada("MessageSentEvent"),
    ]);
    expect(lista.map((fila) => fila.module)).toEqual(["autenticación", "mensajería"]);
  });
});
