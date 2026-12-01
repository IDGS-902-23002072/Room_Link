import type { DomainEvent } from "../modules/notifications/event-bus.js";
import type { EventSource } from "./routePattern.js";

export type LogResult = "success" | "rejected" | "failed";

export interface DescribedEvent {
  module: string;
  action: string;
  result: LogResult;
  message: string;
  detail: Record<string, unknown>;
  actorId: string | null;
  source: EventSource;
}

/** Operaciones legibles para la bitácora; nunca el nombre técnico del evento. */
const ACTION_BY_EVENT: Record<string, string> = {
  UserRegisteredEvent: "Registro de cuenta",
  LoginSucceededEvent: "Inicio de sesión",
  LoginFailedEvent: "Inicio de sesión rechazado",
  ConnectionRequestedEvent: "Solicitud de conexión",
  ConnectionAcceptedEvent: "Conexión aceptada",
  ApplicationStatusChanged: "Decisión de postulación",
  ListingModeratedEvent: "Moderación de anuncio",
  SanctionIssuedEvent: "Sanción aplicada",
  MessageSentEvent: "Mensaje enviado",
  ApplicationCreatedEvent: "Nueva postulación",
  CompatibilityAnswersSavedEvent: "Test de compatibilidad",
  RoomPublishedEvent: "Publicación de anuncio",
};

const MODULE_BY_EVENT: Record<string, string> = {
  UserRegisteredEvent: "autenticación",
  LoginSucceededEvent: "autenticación",
  LoginFailedEvent: "autenticación",
  ConnectionRequestedEvent: "conexiones",
  ConnectionAcceptedEvent: "conexiones",
  ApplicationStatusChanged: "postulaciones",
  ListingModeratedEvent: "moderación",
  SanctionIssuedEvent: "sanciones",
  MessageSentEvent: "mensajería",
  ApplicationCreatedEvent: "postulaciones",
  CompatibilityAnswersSavedEvent: "compatibilidad",
  RoomPublishedEvent: "anuncios",
};

/** Solo claves inocuas: nunca correo, token, IP, userAgent ni cuerpo de mensaje. */
const SAFE_KEYS = new Set([
  "reason",
  "type",
  "status",
  "result",
  "listingId",
  "roomId",
  "applicationId",
  "connectionId",
  "agreementId",
  "reportId",
  "sanctionId",
  "category",
  "score",
  "version",
  "provider",
]);

export function sanitizeDetail(payload: Record<string, unknown>): Record<string, unknown> {
  const detail: Record<string, unknown> = {};
  for (const key of SAFE_KEYS) {
    const value = payload[key];
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      detail[key] = value;
    }
  }
  return detail;
}

function resolveActor(event: DomainEvent): string | null {
  for (const key of ["adminId", "actorId", "userId"]) {
    const value = event.payload[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return null;
}

function failureReason(payload: Record<string, unknown>): string {
  switch (payload.reason) {
    case "invalid_password":
      return "porque la contraseña no coincide con la registrada para la cuenta";
    case "user_not_found":
      return "porque no encontró una cuenta con esos datos";
    case "locked":
      return "porque la cuenta quedó bloqueada después de varios intentos fallidos";
    case "inactive":
      return "porque la cuenta no está activa";
    default:
      return "porque las credenciales no pudieron validarse";
  }
}

function applicationMessage(payload: Record<string, unknown>): { message: string; result: LogResult } {
  switch (payload.status) {
    case "accepted":
      return {
        message:
          "Se aceptó una postulación a una habitación. El anfitrión tomó la decisión y el solicitante quedó notificado.",
        result: "success",
      };
    case "rejected":
      return {
        message:
          "Se rechazó una postulación a una habitación. El anfitrión tomó la decisión y la solicitud no continúa.",
        result: "rejected",
      };
    case "waitlisted":
      return {
        message:
          "Se movió una postulación a lista de espera. La solicitud sigue registrada sin una decisión definitiva.",
        result: "success",
      };
    default:
      return {
        message: "Se actualizó el estado de una postulación a una habitación.",
        result: "success",
      };
  }
}

interface RequestOperation {
  module: string;
  action: string;
  verb: string;
  success: string;
}

/**
 * Operaciones principales de negocio. La clave es método + patrón de ruta ya
 * saneado (sin identificadores). Nunca se guarda la URL original ni el cuerpo.
 */
const REQUEST_OPERATIONS: Record<string, RequestOperation> = {
  "POST /api/v1/auth/register": {
    module: "autenticación",
    action: "Registro de cuenta",
    verb: "crear la cuenta",
    success:
      "Se creó una cuenta nueva. El sistema validó los datos y ya se puede iniciar sesión.",
  },
  "POST /api/v1/auth/login": {
    module: "autenticación",
    action: "Inicio de sesión",
    verb: "iniciar sesión",
    success:
      "La persona inició sesión correctamente. El sistema validó sus credenciales y abrió una sesión.",
  },
  "GET /api/v1/auth/me": {
    module: "autenticación",
    action: "Consulta de sesión",
    verb: "consultar la sesión",
    success: "Se consultaron los datos de la sesión activa.",
  },
  "POST /api/v1/profiles": {
    module: "perfil",
    action: "Creación de perfil",
    verb: "guardar el perfil",
    success: "Se guardó el perfil personal con los datos enviados.",
  },
  "PUT /api/v1/profiles/:id": {
    module: "perfil",
    action: "Actualización de perfil",
    verb: "actualizar el perfil",
    success: "Se actualizó el perfil personal.",
  },
  "POST /api/v1/profiles/:id/photos": {
    module: "perfil",
    action: "Foto de perfil",
    verb: "guardar la foto",
    success: "Se guardó una foto en el perfil.",
  },
  "DELETE /api/v1/profiles/:id/photos/:id": {
    module: "perfil",
    action: "Borrado de foto",
    verb: "eliminar la foto",
    success: "Se eliminó una foto del perfil.",
  },
  "PUT /api/v1/compatibility/:id": {
    module: "compatibilidad",
    action: "Test de convivencia",
    verb: "guardar el test de convivencia",
    success:
      "Se guardaron las siete respuestas del test de convivencia y se calculó el resumen de afinidad.",
  },
  "GET /api/v1/compatibility/:id": {
    module: "compatibilidad",
    action: "Consulta del test",
    verb: "consultar el test de convivencia",
    success: "Se consultó el test de convivencia guardado.",
  },
  "GET /api/v1/compatibility/:id/feed": {
    module: "afinidades",
    action: "Feed de afinidad",
    verb: "consultar el feed de afinidad",
    success: "Se consultó el listado de perfiles recomendados por afinidad.",
  },
  "GET /api/v1/compatibility/:id/candidates/:id": {
    module: "afinidades",
    action: "Perfil candidato",
    verb: "consultar el perfil candidato",
    success: "Se consultó el detalle de un perfil candidato.",
  },
  "POST /api/v1/compatibility/:id/connections": {
    module: "conexiones",
    action: "Solicitud de conexión desde afinidad",
    verb: "enviar la solicitud de conexión",
    success:
      "Se envió una solicitud de conexión. Quedó pendiente de la respuesta del otro usuario.",
  },
  "POST /api/v1/rooms": {
    module: "habitaciones",
    action: "Creación de anuncio",
    verb: "crear el anuncio",
    success:
      "Se creó un anuncio de habitación en borrador. Todavía no está publicado.",
  },
  "GET /api/v1/rooms": {
    module: "habitaciones",
    action: "Listado de habitaciones",
    verb: "consultar las habitaciones",
    success: "Se consultó el listado de habitaciones disponibles.",
  },
  "GET /api/v1/rooms/feed": {
    module: "habitaciones",
    action: "Feed de habitaciones",
    verb: "consultar el feed de habitaciones",
    success: "Se consultó el feed de habitaciones disponibles.",
  },
  "GET /api/v1/rooms/:id": {
    module: "habitaciones",
    action: "Detalle de habitación",
    verb: "consultar la habitación",
    success: "Se consultó el detalle de una habitación.",
  },
  "PATCH /api/v1/rooms/:id/publish": {
    module: "habitaciones",
    action: "Publicación de anuncio",
    verb: "publicar el anuncio",
    success:
      "Se publicó el anuncio. La habitación ya es visible para quienes buscan alojamiento.",
  },
  "PATCH /api/v1/rooms/:id/close": {
    module: "habitaciones",
    action: "Cierre de anuncio",
    verb: "cerrar el anuncio",
    success:
      "Se cerró la publicación. El anuncio sale del listado sin borrar la información.",
  },
  "PATCH /api/v1/rooms/:id": {
    module: "habitaciones",
    action: "Edición de anuncio",
    verb: "actualizar el anuncio",
    success: "Se actualizaron los datos del anuncio.",
  },
  "GET /api/v1/rooms/:id/rules": {
    module: "reglas y costos",
    action: "Consulta de reglas",
    verb: "consultar las reglas",
    success: "Se consultaron las reglas de convivencia del anuncio.",
  },
  "PUT /api/v1/rooms/:id/rules": {
    module: "reglas y costos",
    action: "Guardado de reglas",
    verb: "guardar las reglas",
    success: "Se guardaron las reglas de convivencia del anuncio.",
  },
  "GET /api/v1/rooms/:id/costs": {
    module: "reglas y costos",
    action: "Consulta de costos",
    verb: "consultar los costos",
    success: "Se consultaron los costos del anuncio.",
  },
  "PUT /api/v1/rooms/:id/costs": {
    module: "reglas y costos",
    action: "Guardado de costos",
    verb: "guardar los costos",
    success: "Se guardaron los costos del anuncio.",
  },
  "POST /api/v1/applications": {
    module: "postulaciones",
    action: "Envío de postulación",
    verb: "enviar la postulación",
    success:
      "Se envió una postulación a una habitación. Quedó pendiente de la decisión del anfitrión.",
  },
  "GET /api/v1/applications/listing/:id": {
    module: "postulaciones",
    action: "Postulaciones del anuncio",
    verb: "consultar las postulaciones recibidas",
    success: "Se consultaron las postulaciones recibidas en un anuncio.",
  },
  "PATCH /api/v1/applications/:id/decide": {
    module: "postulaciones",
    action: "Decisión de postulación",
    verb: "resolver la postulación",
    success:
      "El anfitrión respondió la postulación. La decisión quedó registrada y notificada.",
  },
  "GET /api/v1/applications/me": {
    module: "postulaciones",
    action: "Mis postulaciones",
    verb: "consultar mis postulaciones",
    success: "Se consultaron las postulaciones enviadas por el usuario.",
  },

  // --- Mensajería (M10) ---
  "POST /api/v1/messages/rooms": {
    module: "mensajería",
    action: "Apertura de sala de chat",
    verb: "abrir la sala de chat",
    success:
      "Se abrió una sala de chat entre dos personas. El sistema comprobó que tuvieran una conexión o una postulación aceptada.",
  },
  "POST /api/v1/messages/rooms/:id/messages": {
    module: "mensajería",
    action: "Envío de mensaje",
    verb: "enviar el mensaje",
    success: "Se envió un mensaje en la sala. Quedó registrado y se avisó al destinatario.",
  },
  "GET /api/v1/messages/rooms/:id/messages": {
    module: "mensajería",
    action: "Historial de la sala",
    verb: "consultar el historial",
    success: "Se consultó el historial de mensajes de la sala.",
  },
  "GET /api/v1/messages": {
    module: "mensajería",
    action: "Bandeja de mensajes",
    verb: "abrir la bandeja",
    success: "Se consultó la bandeja de conversaciones de la persona.",
  },
  "PATCH /api/v1/messages/rooms/:id/read": {
    module: "mensajería",
    action: "Marcado de leído",
    verb: "marcar los mensajes como leídos",
    success: "Se marcaron como leídos los mensajes recibidos en la sala.",
  },

  // --- Conexiones (M11) ---
  "GET /api/v1/connections": {
    module: "conexiones",
    action: "Consulta de solicitudes",
    verb: "consultar las solicitudes de conexión",
    success: "Se consultaron las solicitudes de conexión enviadas y recibidas.",
  },
  "PATCH /api/v1/connections/:id": {
    module: "conexiones",
    action: "Respuesta a solicitud de conexión",
    verb: "responder la solicitud de conexión",
    success:
      "Se respondió una solicitud de conexión. La decisión quedó registrada y, si fue aceptada, habilitó el chat.",
  },
  "DELETE /api/v1/connections/:id": {
    module: "conexiones",
    action: "Cancelación de solicitud",
    verb: "cancelar la solicitud de conexión",
    success: "Quien envió la solicitud la canceló antes de recibir respuesta.",
  },

  // --- Acuerdos de convivencia (M12) ---
  "POST /api/v1/agreements": {
    module: "acuerdos",
    action: "Creación de acuerdo",
    verb: "crear el acuerdo de convivencia",
    success:
      "Se creó un acuerdo de convivencia con las reglas y los costos vigentes. El contenido quedó fijado en esa versión.",
  },
  "POST /api/v1/agreements/:id/accept": {
    module: "acuerdos",
    action: "Firma de acuerdo",
    verb: "firmar el acuerdo",
    success: "Una de las partes firmó el acuerdo. La firma quedó registrada con su fecha.",
  },
  "POST /api/v1/agreements/:id/versions": {
    module: "acuerdos",
    action: "Nueva versión del acuerdo",
    verb: "crear una versión nueva del acuerdo",
    success: "Se creó una versión nueva del acuerdo; la anterior se conserva como historial.",
  },
  "GET /api/v1/agreements/by-user/:id": {
    module: "acuerdos",
    action: "Acuerdos de la persona",
    verb: "consultar los acuerdos",
    success: "Se consultaron los acuerdos en los que participa la persona.",
  },

  // --- Moderación y sanciones (M13) ---
  "POST /api/v1/moderation/reports/listings/:id": {
    module: "moderación",
    action: "Denuncia de anuncio",
    verb: "denunciar el anuncio",
    success: "Se denunció un anuncio. Quedó en la cola de revisión de los administradores.",
  },
  "POST /api/v1/moderation/reports/users/:id": {
    module: "moderación",
    action: "Denuncia de usuario",
    verb: "denunciar al usuario",
    success: "Se denunció a un usuario. La denuncia quedó pendiente de revisión.",
  },
  "POST /api/v1/moderation/reports/messages/:id": {
    module: "moderación",
    action: "Denuncia de mensaje",
    verb: "denunciar el mensaje",
    success: "Se denunció un mensaje de una sala en la que participa quien denuncia.",
  },
  "GET /api/v1/moderation/admin/reports": {
    module: "moderación",
    action: "Cola de denuncias",
    verb: "consultar las denuncias",
    success: "Un administrador consultó la cola de denuncias pendientes.",
  },
  "PATCH /api/v1/moderation/admin/reports/:id": {
    module: "moderación",
    action: "Resolución de denuncia",
    verb: "resolver la denuncia",
    success: "Un administrador resolvió una denuncia y la decisión quedó registrada.",
  },
  "PATCH /api/v1/moderation/admin/queue/:id": {
    module: "moderación",
    action: "Revisión de anuncio",
    verb: "revisar el anuncio",
    success:
      "Un administrador revisó un anuncio y decidió aprobarlo, rechazarlo o retirarlo. Se avisó al anfitrión.",
  },
  "POST /api/v1/sanctions": {
    module: "moderación",
    action: "Emisión de sanción",
    verb: "emitir la sanción",
    success:
      "Un administrador emitió una sanción. Si bloquea la sesión, la persona deja de poder entrar hasta que caduque.",
  },
  "DELETE /api/v1/sanctions/:id": {
    module: "moderación",
    action: "Revocación de sanción",
    verb: "revocar la sanción",
    success: "Un administrador revocó una sanción vigente.",
  },

  // --- Notificaciones (M14) ---
  "GET /api/v1/notifications": {
    module: "notificaciones",
    action: "Centro de notificaciones",
    verb: "consultar las notificaciones",
    success: "Se consultaron las notificaciones de la persona y su conteo sin leer.",
  },
  "PATCH /api/v1/notifications/:id/read": {
    module: "notificaciones",
    action: "Notificación leída",
    verb: "marcar la notificación como leída",
    success: "Se marcó una notificación como leída.",
  },
  "POST /api/v1/notifications/mark-all-read": {
    module: "notificaciones",
    action: "Todas las notificaciones leídas",
    verb: "marcar todas como leídas",
    success: "Se marcaron como leídas todas las notificaciones pendientes.",
  },
  "PUT /api/v1/notifications/preferences": {
    module: "notificaciones",
    action: "Preferencias de aviso",
    verb: "guardar las preferencias de aviso",
    success:
      "Se guardaron las preferencias de notificación por tipo, en la aplicación y por correo.",
  },

  // --- Búsqueda (M5) ---
  "GET /api/v1/search/profiles": {
    module: "búsqueda",
    action: "Búsqueda de roomies",
    verb: "buscar perfiles",
    success: "Se buscaron perfiles de roomies con los filtros indicados.",
  },
  "GET /api/v1/search/listings": {
    module: "búsqueda",
    action: "Búsqueda de habitaciones",
    verb: "buscar habitaciones",
    success: "Se buscaron habitaciones publicadas con los filtros indicados.",
  },
  "GET /api/v1/search/count": {
    module: "búsqueda",
    action: "Conteo de resultados",
    verb: "contar los resultados",
    success: "Se contaron los resultados que arrojan los filtros aplicados.",
  },

  // --- Geolocalización (M6) ---
  "GET /api/v1/geolocation/search": {
    module: "geolocalización",
    action: "Búsqueda de dirección",
    verb: "ubicar la dirección",
    success: "Se ubicó una dirección en el mapa a partir del texto escrito.",
  },
  "GET /api/v1/geolocation/rooms/:id/nearby": {
    module: "geolocalización",
    action: "Lugares cercanos",
    verb: "consultar los lugares cercanos",
    success: "Se consultaron los lugares cercanos a una habitación.",
  },

  // --- Administración (M15) ---
  "GET /api/v1/admin/analytics": {
    module: "métricas",
    action: "Tablero de métricas",
    verb: "consultar el tablero de métricas",
    success: "Un administrador consultó el tablero de métricas del periodo.",
  },
  "GET /api/v1/admin/activity-log": {
    module: "métricas",
    action: "Bitácora de actividad",
    verb: "consultar la bitácora de actividad",
    success: "Un administrador consultó la bitácora de actividad de la aplicación.",
  },
};

const normalizedRoute = (route: string): string =>
  route.replace(/`/g, "").replace(/:[A-Za-z0-9_]+/g, ":id");

const rejectionReason = (status: number): string => {
  if (status === 400) return "los datos enviados no son válidos";
  if (status === 401) return "la sesión no es válida o no se envió";
  if (status === 403) return "la cuenta no tiene permiso para esta operación";
  if (status === 404) return "no se encontró el recurso solicitado";
  if (status === 409) return "la operación entra en conflicto con el estado actual";
  if (status === 413) return "el archivo o cuerpo enviado es demasiado grande";
  if (status === 422) return "faltan datos obligatorios";
  return "la aplicación rechazó la petición";
};

/** Convierte una petición HTTP en una explicación corta para la bitácora. */
export function describeRequest(
  method: string,
  routePattern: string,
  status: number,
  moduleFallback = "sistema",
): DescribedEvent {
  const key = `${method.toUpperCase()} ${normalizedRoute(routePattern)}`;
  const operation = REQUEST_OPERATIONS[key];
  const result: LogResult = status >= 500 ? "failed" : status >= 400 ? "rejected" : "success";

  if (!operation) {
    const verb = `atender la petición ${method.toUpperCase()} ${normalizedRoute(routePattern)}`;
    return {
      module: moduleFallback,
      action: `${method.toUpperCase()} ${normalizedRoute(routePattern)}`,
      result,
      message:
        result === "success"
          ? `La aplicación atendió la petición ${method.toUpperCase()} ${normalizedRoute(routePattern)} y respondió correctamente.`
          : result === "rejected"
            ? `No se pudo ${verb} porque ${rejectionReason(status)}.`
            : `No se pudo ${verb} porque el servidor tuvo un error interno.`,
      detail: { status, route: normalizedRoute(routePattern) },
      actorId: null,
      source: "real",
    };
  }

  const message =
    result === "success"
      ? operation.success
      : result === "rejected"
        ? `No se pudo ${operation.verb} porque ${rejectionReason(status)}.`
        : `No se pudo ${operation.verb} porque el servidor tuvo un error interno.`;

  return {
    module: operation.module,
    action: operation.action,
    result,
    message,
    detail: { status, route: normalizedRoute(routePattern) },
    actorId: null,
    source: "real",
  };
}

/** Explica un sondeo de disponibilidad sin guardar IPs ni datos de la petición. */
export function describeProbe(
  target: "/health" | "/ready",
  status: "up" | "down",
  httpStatus: number,
): string {
  const action = target === "/health" ? "atender las peticiones" : "conectarse a la base principal";
  return status === "up"
    ? `El sondeo de ${target} fue correcto (HTTP ${httpStatus}): la aplicación puede ${action}.`
    : `El sondeo de ${target} falló (HTTP ${httpStatus}): la aplicación no pudo ${action} en este momento.`;
}

/** Convierte un evento de dominio en un registro legible para la bitácora. */
export function describeDomainEvent(
  event: DomainEvent,
  source: EventSource = "real",
): DescribedEvent {
  const module = MODULE_BY_EVENT[event.type] ?? "sistema";
  const common = {
    module,
    action: ACTION_BY_EVENT[event.type] ?? event.type,
    detail: sanitizeDetail(event.payload),
    actorId: resolveActor(event),
    source,
  };

  switch (event.type) {
    case "UserRegisteredEvent":
      return {
        ...common,
        result: "success",
        message: event.payload.provider === "google"
          ? "El usuario se registró correctamente con su cuenta de Google. El sistema creó la cuenta y la vinculó al proveedor."
          : "El usuario se registró correctamente. El sistema validó los datos y creó la cuenta; ya puede iniciar sesión.",
      };
    case "LoginSucceededEvent":
      return {
        ...common,
        result: "success",
        message:
          "El usuario inició sesión correctamente. El sistema validó sus credenciales y generó una sesión activa.",
      };
    case "LoginFailedEvent":
      return {
        ...common,
        result: "rejected",
        message: `Se rechazó el inicio de sesión ${failureReason(event.payload)}. No se creó ninguna sesión.`,
      };
    case "ConnectionRequestedEvent":
      return {
        ...common,
        result: "success",
        message:
          "Se envió una solicitud de conexión correctamente. La solicitud quedó pendiente de la respuesta del otro usuario.",
      };
    case "ConnectionAcceptedEvent":
      return {
        ...common,
        result: "success",
        message:
          "Se aceptó una solicitud de conexión. Ambos usuarios quedaron vinculados y el chat habilitado.",
      };
    case "ApplicationStatusChanged": {
      const described = applicationMessage(event.payload);
      return { ...common, ...described };
    }
    case "ListingModeratedEvent":
      return {
        ...common,
        result: event.payload.status === "rejected" || event.payload.status === "removed" ? "rejected" : "success",
        message:
          "Se moderó una habitación correctamente. El administrador registró una decisión y el anuncio quedó actualizado.",
      };
    case "SanctionIssuedEvent":
      return {
        ...common,
        result: "success",
        message:
          "El administrador aplicó una sanción correctamente. La cuenta afectada quedó sujeta a la sanción registrada.",
      };
    case "MessageSentEvent":
      return {
        ...common,
        result: "success",
        message:
          "Se envió un mensaje en el chat correctamente. El sistema lo guardó en la conversación y avisó a los participantes.",
      };
    case "ApplicationCreatedEvent":
      return {
        ...common,
        result: "success",
        message:
          "Se registró una nueva postulación a un anuncio. El sistema la guardó en estado pendiente para que el anfitrión la revise.",
      };
    case "CompatibilityAnswersSavedEvent":
      return {
        ...common,
        result: "success",
        message:
          "Se guardaron las respuestas del test de compatibilidad. El sistema actualizó el perfil de afinidad del usuario.",
      };
    case "RoomPublishedEvent":
      return {
        ...common,
        result: "success",
        message:
          "Se publicó un anuncio de habitación. El sistema cambió el borrador a publicado y lo hizo visible en la búsqueda.",
      };
    default:
      return {
        ...common,
        result: "success",
        message: `Se registró una operación del módulo ${module}. El sistema guardó el evento ${event.type} sin detalles adicionales.`,
      };
  }
}
