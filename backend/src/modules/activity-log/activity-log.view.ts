import type { ActivityLogEntry } from "../../domain/index.js";
import { describeDomainEvent } from "../../monitoring/messageBuilder.js";
import type { DomainEvent } from "../notifications/event-bus.js";

export interface ActivityLogDTO {
  id: number | null;
  userId: string | null;
  /** Correo del actor, resuelto desde `auth_users`; null si no hay actor o no se encontró. */
  userEmail: string | null;
  /** Tipo de evento tal como se guardó. Se conserva para poder rastrearlo. */
  action: string;
  /** Qué se hizo, en palabras: "Inicio de sesión" en vez de LoginSucceededEvent. */
  operation: string;
  /** Módulo al que pertenece la operación: autenticación, mensajería, … */
  module: string;
  /** Explicación de lo que ocurrió y cómo terminó. */
  message: string;
  /** `success`, `rejected` o `failed`. */
  result: string;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  createdAt: string;
}

/**
 * La bitácora guarda `action = event.type` y `metadata = payload`, así que la
 * fila se puede volver a leer como el evento que la originó y describirla con
 * el mismo diccionario que usa el monitoreo. De ahí salen módulo, operación y
 * mensaje, sin duplicar textos ni tocar la base.
 */
const describe = (entry: ActivityLogEntry) =>
  describeDomainEvent({
    type: entry.action,
    payload: entry.metadata ?? {},
  } as DomainEvent);

export class ActivityLogView {
  static toDTO(entry: ActivityLogEntry, userEmail: string | null = null): ActivityLogDTO {
    const descrito = describe(entry);
    return {
      id: entry.id,
      userId: entry.userId,
      userEmail,
      action: entry.action,
      operation: descrito.action,
      module: descrito.module,
      message: descrito.message,
      result: descrito.result,
      metadata: entry.metadata,
      ipAddress: entry.ipAddress,
      createdAt: entry.createdAt.toISOString(),
    };
  }

  static toList(
    items: ActivityLogEntry[],
    emails: Map<string, string> = new Map(),
  ): ActivityLogDTO[] {
    return items.map((e) =>
      ActivityLogView.toDTO(e, e.userId ? emails.get(e.userId) ?? null : null),
    );
  }
}
