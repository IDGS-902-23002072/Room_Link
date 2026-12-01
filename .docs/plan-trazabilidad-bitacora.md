# Plan — Trazabilidad de actor en bitácora de actividad y export de monitoreo

## [OBJETIVO ACTUAL]
Que la bitácora (`/admin/bitacora`) y el export de trazabilidad de monitoreo registren **quién** hizo cada acción (id + correo), cubran los eventos hoy ausentes (contestar test, publicar habitación) y queden ordenados de forma trazable.

## [ARQUITECTURA/DISEÑO]
- **Actor en origen (SOLID: el emisor sabe quién actúa).** El `ActivityLogConsumer` ya extrae el actor de `payload.actorId`. En lugar de que el consumer adivine nombres de campo por evento (frágil), cada evento de dominio incluye `actorId` canónico en su payload. Alternativa descartada: ampliar la lista de campos que inspecciona el consumer (`requesterId|senderId|reviewerId|…`) — acopla el consumer a cada módulo y rompe en silencio ante un campo nuevo.
  - `ConnectionRequestedEvent` → `actorId = requesterId`
  - `ConnectionAcceptedEvent` → `actorId = addresseeId` (quien acepta)
  - `ApplicationStatusChanged` → `actorId = reviewerId` (host que decide)
  - `ListingModeratedEvent` → `actorId = reviewerId`
  - `MessageSentEvent` → `actorId = senderId`
- **Eventos faltantes** (no emiten nada al bus de dominio hoy):
  - Crear postulación (`applications.apply`) → nuevo `ApplicationCreatedEvent` con `actorId = applicantId`.
  - Guardar respuestas del test (`compatibility.saveAnswers`) → nuevo evento `CompatibilityAnswersSavedEvent` con `actorId = userId`.
  - Publicar habitación (`rooms.publish`) → nuevo `RoomPublishedEvent` con `actorId = ownerId`.
- **Correo en la bitácora.** `ActivityLogView`/servicio resuelven el correo por `userId` (join a `auth_users`) y lo exponen como `userEmail` en el DTO. El CSV client-side (`activityLog.js` `toCsv`) y la tabla agregan la columna "Correo". Sin romper filas con `userId` nulo (actor = "Sistema").
- **Export de monitoreo (trazabilidad).** El `/export/requests.csv` actual lee de `mon_request_log` (solo HTTP), que **no** tiene módulo/mensaje/actor. La tabla completa es `mon_activity_log` (module, action, result, message, request_id, sli_id, **actor_id**). → El export de trazabilidad pasa a basarse en `mon_activity_log`, agrega columnas `module`, `message`, `actor_id`, `actor_email` (join), orden `occurred_at` ascendente. **DECISIÓN A CONFIRMAR** (abajo).
- **Verificación.** `tsc` aparte (verde en vitest no es typecheck); unit tests fail-first para el actor por evento y para el `toCsv` con correo; smoke del endpoint de export. Deploy lo hace el usuario (hook bloquea commit/push).

## [PASOS DE IMPLEMENTACIÓN (Checklist)]
- [ ] Agregar `actorId` al payload de los 5 eventos existentes (connections x2, applications-decide, moderation, messaging).
- [ ] Emitir los 3 eventos faltantes (ApplicationCreated, CompatibilityAnswersSaved, RoomPublished) con su `actorId`.
- [ ] Exponer `userEmail` en `ActivityLogDTO` (join `auth_users`) y agregar columna en tabla + `toCsv`.
- [ ] Completar el export de trazabilidad de monitoreo (fuente `mon_activity_log`, columnas quién/módulo/mensaje, orden ascendente).
- [ ] Unit tests fail-first (actor por evento, toCsv con correo, export con nuevas columnas) + `tsc`.
- [ ] Resumen de cambios para que el usuario commitee y despliegue.

## [CRITERIOS DE ACEPTACIÓN]
- En `/admin/bitacora` y su CSV, Moderación de Anuncio, Mensajería, Postulación (crear y decidir) y Solicitud de conexión muestran actor = id + correo.
- Contestar el test y publicar una habitación generan una entrada en la bitácora con su actor.
- El CSV de trazabilidad de monitoreo incluye quién (id + correo), módulo y mensaje, ordenado cronológicamente ascendente.
- `tsc` y unit tests en verde.

## [DECISIÓN ABIERTA]
El export de monitoreo hoy sale de `mon_request_log` (HTTP puro). Para tener quién/módulo/mensaje hay que basarlo en `mon_activity_log`. Confirmar: ¿reemplazo la fuente del export por `mon_activity_log` (recomendado: es la tabla de trazabilidad real), o preferís conservar las filas HTTP y solo enriquecerlas con un join?
