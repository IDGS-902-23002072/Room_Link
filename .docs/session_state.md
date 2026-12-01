# Estado de sesión

## [QUÉ SE LLEVA (Done)]

### Alcance original de César (base previa)
- Kanban oficial del dueño verificado con 180 elementos: [Room_Link - Kanban #4](https://github.com/users/IDGS-902-23002072/projects/4).
- Backend de autenticación, mensajería y moderación de publicaciones implementado con puertos, repositorios y rutas.
- Frontend Expo web/móvil inicializado con las nueve vistas del alcance de César.
- Gate unitario y gate de integración MySQL ya habían quedado verdes para esos tres módulos.

### Deuda técnica cerrada (F0–F1)
- Merge conflict en `backend/src/app.ts` resuelto (ambos imports conservados).
- RNF-01.2 aplicada en los cuatro módulos ajenos (`profile`, `rooms`, `applications`, `compatibility`): todas las rutas privadas exigen sesión y derivan el `userId` del principal, no del body/URL. Nuevo helper `requireSelfOrAdmin(paramName)` en `auth.middleware.ts`.
- Nuevos scripts `test:smoke` y `test:regression` en `backend/package.json`.
- `docs/api.md` creado y mantenido como mapa de rutas públicas / privadas / admin / self.

### Módulos nuevos construidos (F2–F8)
- **Connections** (`/api/v1/connections`): dominio `Connection` + repo + flujo accept/reject/cancel con transiciones validadas; emite `ConnectionAcceptedEvent`.
- **Notifications** (`/api/v1/notifications`): dominio `Notification` + preferencias; nuevo `InProcessEventBus` (outbox persistente + listeners in-process con try/catch aislado); `NotificationsEventConsumer` traduce `UserRegisteredEvent`, `ConnectionAcceptedEvent`, `ListingModeratedEvent`, `MessageSentEvent` y `SanctionIssuedEvent` en notificaciones respetando `inApp`. `MessagingService.sendMessage` ahora emite `MessageSentEvent`.
- **Moderación extendida** (`/reports/users/:userId`, `/reports/messages/:messageId`, `/admin/reports`, `/admin/reports/:id`): reutiliza `mod_reports` con `targetType`; validación de membresía en room para denuncias de mensajes; resolver con 409 contra doble resolución.
- **Sanctions** (`/api/v1/sanctions`, admin-only): dominio con `isActive`/`blocksSession`; emite `SanctionIssuedEvent`; integra con `AuthService.authenticate` vía puerto `SessionGuard` → `423 ACCOUNT_SANCTIONED` cuando hay sanción vigente.
- **Activity log** (`/api/v1/admin/activity-log`): consumer universal del bus persiste cada evento con `action = event.type`, `metadata = payload`; `AuthService` ahora emite `LoginSucceededEvent` y `LoginFailedEvent` (con `reason`).
- **Agreements** (`/api/v1/agreements`): dominio con `rulesSnapshot` inmutable; `AgreementPolicies` inyectable para host/applicant; `accept` idempotente; eventos `AgreementCreatedEvent` / `AgreementAcceptedEvent`.
- **Analytics** (`/api/v1/admin/analytics`): dominio `DailyMetrics` + puertos `IAnalyticsRepository` e `IAnalyticsSource` (7 contadores/promedios en paralelo); recompute idempotente por `metricDate` con UPSERT; endpoint `GET /` por rango.

### Hardening transversal (F9)
- Middleware raíz inyecta `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy` restringido en toda respuesta (RNF-05.1).
- `tests/unit/hardening.unit.test.ts` recorre respuestas de login, `/me`, `/notifications`, `/health` y 401 anónimo rechazando recursivamente claves prohibidas y cualquier `*Hash`.

### Suite de regresión (F10–F11)
- `tests/helpers/in-memory-repos.ts`: 13 fakes + source + factory reutilizables.
- `tests/smoke/regression.test.ts`: flujo end-to-end de 11 pasos encadenados sobre fakes in-memory, con guard recursivo contra claves sensibles en cada payload.
- Fix de wiring en `app.ts`: `sanctionsService` y los consumers comparten `resolvedBus` (antes había dos publishers distintos).
- Workflow `.github/workflows/regression.yml` nuevo: triggers `pull_request: [main]`, `push: [main]`, `workflow_dispatch`; service MySQL 8.4; pipeline `typecheck → db:check → db:migrate:bun → test:unit:bun → vitest integration → vitest smoke`; `npm audit` informativo; coverage artifact.
- Documentada la branch protection rule en `backend/README.md` sección 7.

### Integración completa en `develop` (PRs recientes + `integracion/roberto`)
- **`integracion/roberto` (y PR #242 / `feature/roberto`)**: integrados los módulos completos de Roberto Vargas bajo la arquitectura endurecida con sesión/autorización:
  - **Perfil extendido (HU-02)**: galería de fotos (tope 6, soporte de URL y carga `multipart/form-data` en `/uploads/photos`, reordenamiento por `order` o `photoIds`), privacidad de contacto (`ContactPrivacy`), solicitud de verificación de identidad, redes sociales y preferencias de notificación por tipo.
  - **Search (HU-05)**: módulo `/api/v1/search` (`profiles`, `listings`, `count`) con `DrizzleSearchRepository` y validación de rangos.
  - **Agreements (HU-12)**: módulo `/api/v1/agreements` con agregado `Agreement`, snapshot inmutable de reglas y costos, firma digital con validación de participantes y versionado.
- **`feature/omar` (PR #241 y PR #238) + `feature/4-feed-habitaciones` (PR #240)**:
  - **Rooms Feed (HU-04)**: endpoint público `GET /api/v1/rooms/feed` con búsqueda por texto (`q`), rango de renta (`minRent`, `maxRent`), `excludeHostId` y paginación (`page`, `pageSize`).
  - **Analytics administrativo dual (`/api/v1/admin/analytics`)**: soporta tanto el corte diario (`GET /?from=&to=` y `POST /recompute?date=`) como el dashboard administrativo web (`GET /?start=&end=` con `kpis`, `monthlyUsers` y `monthlyListings`).
  - **CORS y configuración**: habilitados orígenes de desarrollo web Vite (`http://localhost:5173`, `http://127.0.0.1:5173`) además de Expo (`8081`), `railway.json` y script de seed/benchmark de compatibilidad (`db:seed:compatibility`, `db:benchmark:compatibility`).
  - **Frontend móvil y Web**: integrados el rediseño del feed de habitaciones, galería de fotos de perfil y portal web React (cuestionario, recomendaciones y dashboard de métricas).
- **`feature/cesar`**: integrado ajuste de versión de Bun en `CONTRIBUTING.md`.

### Unificación 100% del Frontend en `frontend/Room_Link` (2026-11-18)
- **Fase 1 (Auth + Rewire):** sesión (`src/auth/sesion.ts`, `api-auth.ts`, `SesionContext.tsx`, `ui.tsx`), pantallas `app/(auth)/` (login, registro, recuperar), gating en `app/_layout.tsx`, shim web de mapas (`PantallaUbicacion.web.tsx`) y rewire de todos los `api.ts` al token `Bearer` de sesión real.
- **Fase 3 (Chat HU-10 y Moderación HU-13):** portados `modulos/chats/` (bandeja, sala, historial, envío, lectura, contexto y reporte) y `modulos/moderacion/` (cola, denuncias e historial admin en `/moderacion` + reporte de anuncios en `FichaHabitacion`).
- **Fase 4 (Notificaciones HU-14 + Sistema Android):** implementado `modulos/notificaciones/` (`/notificaciones`, listado, lectura, marcar todas y preferencias In-App/Email) junto con `permisosSistema.ts` y permisos Android `POST_NOTIFICATIONS` en `app.json` (solicitud runtime en Android 13+, canal nativo, disparo de alertas a nivel sistema y sincronización en segundo plano).
- **Módulos restantes con UI móvil:** `modulos/acuerdos/` (`/acuerdos` — HU-12), `modulos/conexiones/` (`/conexiones` — gestión de solicitudes entrantes/salientes) y `modulos/sanciones/` (`/sanciones` — panel admin).
- **Cierre de unificación:** eliminada la app duplicada `frontend/src` y `frontend/App.js`, apuntando scripts, tests unitarios (`frontend/tests/modules.unit.test.js`), E2E (`mobile-auth.e2e.mjs`) y CI (`regression.yml`) a `frontend/Room_Link`.

### Métricas de calidad al cierre
- `npm run typecheck` / `bun run typecheck` → limpio (0 errores).
- `npm run db:check` / `bun run db:check` → limpio (`Everything's fine`).
- `npm run test:unit` / `bun run test:unit:bun` → **154/154** (18 suites unitarias).
- `npm run test:smoke` → **12/12** (flujo end-to-end in-memory cubriendo los 13 módulos del backend).
- `DB_PORT=3307 npm run test:integration` → **4/4** contra MySQL 8.4 real.
- `web` (`npm test`) → **4/4** tests pasando.
- `frontend` (`vitest run`) → **3/3** tests unitarios pasando (mensajería, moderación y permisos Android `POST_NOTIFICATIONS`).
- `frontend/Room_Link` (`npx expo export --platform web`) → **24/24** rutas estáticas exportadas.
- `frontend` E2E (`node --test tests/e2e/mobile-auth.e2e.mjs` con Puppeteer + Chrome real) → **1/1** flujo E2E cross-origin pasando (login → tabs → Chats HU-10 → Perfil → Centro de Notificaciones HU-14 → Conexiones → Acuerdos HU-12).

## [QUÉ FALTA (Pending)]

- **Integration tests por módulo nuevo**: cada uno tiene smoke in-memory; falta un test de integración dedicado contra MySQL para `connections`, `notifications`, `sanctions`, `activity-log`, `agreements`, `analytics`, y la cobertura extendida de moderación. Marcado en el plan como follow-up.
- **Branch protection**: la regla descrita en `backend/README.md §7` debe activarla manualmente un admin del repositorio.
- **Credenciales reales** de Google OAuth y de SMTP: los puertos siguen stubbeados.
- **Revisión visual en dispositivo/emulador** del frontend sigue abierta.
- **Vulnerabilidades npm aceptadas**: sin fix limpio todavía (ver notas previas).
- **QA formal**: ninguna issue de Kanban se marca cerrada hasta que QA verifique en build de preview (regla del DoD).
- **Etiquetas `[SLI x.y]` en las suites programadas**: de las 34 pruebas de
  `funcional`, `disponibilidad` y `monitor`, solo 11 llevan etiqueta de SLI. Las
  otras 23 caen en `sin-sli` y no alimentan ninguna fila del tablero, así que
  hoy solo se iluminan M1, M3, M7, M9 y plataforma. En producción el resto de
  las filas se llena con el tráfico real (F1); para la demostración conviene
  etiquetar más pruebas.
- ~~Repuntar el monitoreo de producción~~ **hecho el 2026-12-01**: se desplegó
  el build actual a producción y su bitácora ya escribe en la base de la VM de
  estado. Verificado: 11 peticiones `source=real` con módulo y operación
  legible, y los `monitor_write_failed` constantes se detuvieron.
- **Secretos del repositorio para `status-release.yml`**: faltan `STATUS_VM_HOST`
  (variable) y `STATUS_VM_USER`, `STATUS_VM_SSH_KEY`, `STATUS_VM_KNOWN_HOSTS`
  (secretos). Hasta entonces el despliegue de la VM de estado es manual.
- **Gasto nuevo**: ~13 USD/mes mientras `vm-roomlink-status` siga encendida.
  Detenerla y desasignarla al terminar la presentación la baja a ~6 USD/mes.

## [QUÉ SE HIZO HOY (Today's Diff)]

### 2026-12-01 · Bitácora legible y despliegue a producción

- **Bitácora de la aplicación** (`/admin/bitacora`): `ActivityLogView` ahora
  describe cada fila con `describeDomainEvent`, el mismo diccionario del
  monitoreo. La respuesta trae `operation`, `module`, `message` y `result`; se
  conserva `action` con el tipo de evento para rastrearlo. El frontend tenía un
  diccionario duplicado al que le faltaban los eventos de sesión, que son los
  más frecuentes: por eso mostraba `LoginSucceededEvent`.
- **Trazabilidad de la bitácora de monitoreo**: se pobló `actor_id` (estaba fijo
  en null), se expuso en la vista con `actor_role` (migración `0004`), se
  describieron las rutas de 8 módulos que caían a texto genérico, y la columna
  Solicitud abre la traza de una operación en orden.
- **Despliegue a producción**: build actual publicado. Con eso entró el soporte
  `MONITOR_DB_SSL`, el fix de la raíz del backend (el botón "ejecutar suite"
  fallaba en todo despliegue) y el `.notNull()` de `mon_request_log.message`.
- **Nota de entorno**: `scripts/deploy-azure-release.sh` está con finales CRLF
  en el repo; al enviarlo por `ssh 'bash -s'` hay que pasarlo por
  `tr -d ''` o bash aborta en `set -euo pipefail`.

### 2026-11-28 · Monitoreo desplegado aparte, con programador y página de estado

Sobre el monitoreo que Omar integró en el PR #251 (base `roomlink_monitor`,
ingesta, SLI/SLO, bitácora y panel), se agregó lo que faltaba para que viva
**fuera de la VM de la aplicación** y lance las pruebas solo:

- **Guard por token** (`monitoring-admin.guard.ts`): el mapa de rutas del panel
  ahora recibe el guard inyectado. La app lo monta con sesión de admin; el
  servicio de estado con `MONITOR_ADMIN_TOKEN`, sin consultar `roomlink`. Era el
  bloqueo central: el panel autenticaba contra la base que puede estar caída.
- **Servicio de estado** (`status-app.ts`, `status-server.ts`, puerto 3100):
  monta la vista pública, el panel por token y la ingesta. No abre pool contra
  `roomlink`.
- **Módulo `monitoring-status`** (puertos, repositorio, servicio, controlador y
  rutas), separado del de Omar para no engordar su interfaz ni sus fakes.
- **Programador** (`monitoring/scheduler.ts`): sondea producción y corre las
  suites `funcional`, `disponibilidad` y `monitor` en el intervalo configurado.
  Tabla nueva `mon_schedule_config` (migración `0003`).
- **Límites del SLA** (`monitoring/schedule.ts`): disponibilidad 1–60 min
  (mínimo por la fuente F2 y T.1), funcionalidad 5–60 min. Validados en el
  servicio, no solo en la interfaz.
- **Tablero por módulo y día** (`monitoring/statusBoard.ts`) y página pública
  `/estado`, estilo página de estado, con las 16 filas (M1–M15 + plataforma).
  Panel por token en `/estado/panel` y pestaña **Programación**.
- **Infraestructura**: `infra/terraform/status/` (RG, VM B2pts_v2, MySQL, Caddy,
  NSG que abre 3306 solo a la IP de producción), `scripts/deploy-status-release.sh`
  y `.github/workflows/status-release.yml`.
- **`MONITOR_DB_SSL`** en el pool de monitoreo: ahora cruza la red entre VMs.

**Desplegado y en línea el 2026-11-28**: `vm-roomlink-status` creada con
Terraform (9 recursos en `rg-roomlink-status`, nada tocado de producción),
servicio publicado por SSH con HTTPS de Let's Encrypt, y el programador ya
corriendo: sondeo a producción en 124 ms y suites `funcional 8/8 ·
disponibilidad 5/5 · monitor 21/21` cada 5 minutos.
Página: <https://roomlink-status-o8o8pn.canadacentral.cloudapp.azure.com/estado>.
Los secretos quedaron en `infra/terraform/status/terraform.tfvars`, ignorado por
git, y la clave SSH en `~/.ssh/roomlink_status`.

Dos defectos preexistentes corregidos en el camino:

- `testRunner.ts` calculaba la raíz del backend subiendo dos niveles fijos. En
  el build eso apunta a `backend/dist`, que no tiene `package.json`, así que
  **ejecutar una suite desde el panel fallaba en cualquier despliegue**
  ("no entregó un reporte JSON válido"). Ahora busca el ancestro con
  `package.json`. Cubierto por `monitoring-backend-dir.unit.test.ts`.
- `schema.ts` declaraba `mon_request_log.message` sin `.notNull()`, en contra de
  lo que tiene la base; la siguiente migración generada habría quitado la
  restricción. Corregido en la declaración.

### 2026-11-21 · Despliegue en Azure
- Producción en línea: API + sitio web `web/` (Vite) en https://roomlink-prod-xdg80v.canadacentral.cloudapp.azure.com; la app Expo ya no se publica como web.
- APK Android compilado en local y servido en `/descargas/roomlink.apk` (nunca pasa por GitHub). Procedimiento en `infra/terraform/DEPLOY.md`.
- MySQL de producción: `log_bin_trust_function_creators=1` e `innodb_buffer_pool_size=128M` con `SET PERSIST`; las 7 migraciones aplicadas.
- VM redimensionada a `Standard_B2pts_v2` (free tier de estudiantes).
- Pendiente: commitear los cambios del workflow/backend/deploy; llevar los ajustes de MySQL al `custom_data` de Terraform (recrea la VM).


- 12 fases del plan de backend-sin-deuda ejecutadas en orden: F0 baseline, F1 blindaje auth, F2 connections, F3 notifications, F4 moderación extendida, F5 sanctions, F6 activity log, F7 agreements, F8 analytics, F9 hardening DTOs + security headers, F10 smoke end-to-end, F11 workflow de regresión, F12 docs y cierre.
- 6 módulos nuevos añadidos al monolito modular con el mismo patrón ya establecido (service/controller/routes/view/index + repositorio Drizzle).
- 2 nuevos puertos transversales: `SessionGuard` (auth consulta sanciones sin acoplarse) y `AgreementPolicies` (acuerdos consulta rooms/applications sin acoplarse).
- Un nuevo bus de eventos in-process (`InProcessEventBus`) sobre el outbox existente; 5 consumers suscritos.
- 61 tests nuevos (unit + smoke).

## [ESPERAS EXTERNAS ABIERTAS]

- Admin del repositorio: activar branch protection sobre `main` requiriendo `Backend · regression gate`.
- Credenciales de Google OAuth y SMTP reales.
- Revisión visual del frontend en emulador/dispositivo.

## [NOTA DE ENTORNO: MySQL]

- El `:3306` del host lo atiende **MariaDB 11.8**; las migraciones del proyecto **no** funcionan sobre MariaDB. El MySQL 8 correcto es el contenedor Docker en **`:3307`**. Para backend y pruebas de integración desde el host: `DB_PORT=3307`. Ver `docs/database.md`.
