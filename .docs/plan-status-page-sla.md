# Plan — Desplegar el monitoreo aparte, con pruebas programadas y vista de estado

> Plan paralelo. No toca `.docs/current_plan.md` (diseño responsivo móvil, en curso)
> ni los 9 archivos del árbol de trabajo sin commitear. Verificado: el merge de hoy
> (PR #251/#252) **no choca** con ninguno de ellos.

## [CORRECCIÓN AL DIAGNÓSTICO ANTERIOR]

La primera auditoría de esta sesión fue hecha sobre un `main` local en `0665262`
(27-nov 15:18), anterior al merge del PR #251 (`feature/omar` → develop, 15:57) y
del #252 (→ `main`, 16:02). Con eso, tres conclusiones que di quedaron mal:

| Dije | Realidad en `origin/main` |
|---|---|
| Las pruebas de Omar son `qa-roles.spec.mjs` (Playwright) | **No.** Las que vienen de su rama son suites **Vitest**: `backend/tests/functional/`, `backend/tests/availability/` y `backend/tests/unit/monitoring*.unit.test.ts`. `qa-roles.spec.mjs` es la suite de QA del equipo, de otra rama. |
| No verifican disponibilidad | **Sí la verifican.** Hay una suite dedicada `disponibilidad` (`test:availability`) que sondea `/health` y `/ready` con la base arriba y caída, más `scripts/probe-ready.mjs` que sondea producción e ingesta el resultado, programado en `.github/workflows/monitoring.yml` con `cron: */5`. |
| No dejan log | **Sí lo dejan.** Base aislada `roomlink_monitor` con 12 tablas (`mon_request_log`, `mon_probe`, `mon_test_run`, `mon_test_result`, `mon_activity_log`, `mon_error`, `mon_backup_log`, …), escritura por lotes que nunca bloquea la API, retención de 90 días, export CSV mensual y pestaña **Bitácora** en el panel. |
| Falta atribución por módulo | **Ya existe.** Los títulos llevan `[SLI x.y]` y `moduleFromSli` los mapea a `M1`…`M15` (y `T.x` → `PLAT`). Los títulos además traen ` :: ` con descripción, datos, esperado y obtenido para mostrarse en lenguaje llano. |

Lo que Omar entregó ya cubre el requisito del profesor casi completo: implementación
funcional y usable (panel en `/admin/monitoreo` con Resumen, SLIs, Pruebas y Bitácora),
pruebas automáticas de disponibilidad y funcionalidad por módulo, y los registros en log.

**Las suites que el panel puede ejecutar** (`TEST_SUITES` en `testRunner.ts`, comandos
fijos, sin shell, timeout de 3 min): `funcional`, `disponibilidad`, `monitor`,
`backend:unit`, `backend:smoke`. Son Vitest en memoria, así que corren en segundos:
por eso **sí caben cada 5 minutos**, a diferencia de la suite Playwright.

## [OBJETIVO ACTUAL]

Desplegar ese monitoreo **aparte de la app**, en su propia VM, para que siga en pie y
muestre el fallo cuando producción se caiga; agregarle un programador que lance las
suites y los sondeos en el intervalo que se configure desde el panel (mínimo y máximo
derivados del SLA); y agregar una vista estilo página de estado de GitHub, con una fila
por módulo y barras verde/rojo por día.

## [LO QUE FALTA — EL DELTA REAL]

1. **Todo vive en la VM de producción.** El panel es una ruta de `web/`, servida por el
   mismo proceso Node de la app, y `roomlink_monitor` es una base dentro del **mismo
   contenedor MySQL** de prod (`infra/mysql/init-monitor.sql`). Si cae la VM, cae el
   panel y se va la historia. Es justo lo que no sirve.
2. **El panel autentica contra `roomlink`.** `monitoring-admin.routes.ts` usa
   `createAuthMiddleware(authService)` + `requireAdmin`, y ese `authService` consulta la
   base principal **en prod**. Si prod está caída, no hay login y el panel queda
   inaccesible exactamente cuando hace falta. Es el bloqueo más importante.
3. **No hay programador configurable.** El panel ejecuta suites **a demanda**. Lo único
   programado es el `cron: */5` fijo del workflow, y solo para el sondeo de `/ready`.
   No se puede configurar el intervalo desde ningún lado.
4. **No hay vista estilo GitHub Status.** El panel es de tarjetas y tablas por mes
   (`SummaryTab`, `SlisTab`, `TestsTab`, `LogbookTab`). Falta la fila por módulo con la
   barra de días.

## [ARQUITECTURA/DISEÑO]

### Infraestructura: una segunda VM, independiente de prod
Nueva VM `vm-roomlink-status` en su propio resource group y con su propio FQDN.

| SKU | Specs | Costo mensual todo incluido |
|---|---|---|
| **B2pts_v2 (elegida)** | 2 vCPU ARM / 1 GiB | VM $6.72 + disco E4 $2.64 + IP $3.65 = **$13.01** |
| B2pls_v2 | 2 vCPU ARM / 4 GiB | $33.15 |
| B2ps_v2 | 2 vCPU ARM / 8 GiB | $60.02 |

Se elige la misma SKU que prod: $13 por el mes de la presentación sobre $97.63
disponibles, dejando ~$84 de colchón. 1 GiB alcanza porque aquí solo corren Node,
MySQL y suites Vitest en memoria — no hay Chromium ni builds de Expo. Prod ya demuestra
que MySQL + Node caben en esa SKU con 2 GB de swap, que se replica en el cloud-init.

NSG: 80/443 público, 22 solo para el origen de despliegue, **3306 solo desde la IP
pública de prod** y con TLS exigido.

### Mover `roomlink_monitor` a la VM de estado: sin cambios de código
`backend/src/monitoring/db.ts` arma `monitorPool` con `config.monitor.{host,port,user,password,database}`,
y `init-monitor.sql` crea el usuario como `'roomlink_monitor'@'%'`, no restringido a
localhost. Entonces basta **repuntar `MONITOR_DB_*` en `/opt/roomlink/.env` de prod** a
la VM de estado. El escritor ya es por lotes, con 3 reintentos, fuera del camino de la
petición, y con la garantía de no romper la API si la base de monitoreo no responde
(`emitMonitorEvent` por stdout). Así:
- Prod sigue registrando F1 aunque la VM de estado esté caída (pierde ese lote, no más).
- La historia sobrevive a la caída de prod, que es el requisito.

Migración: `mysqldump` de `roomlink_monitor` en prod → restore en la VM de estado →
repuntar el `.env` → reiniciar `roomlink.service`.

### El servicio aparte, y cómo deja de depender del login de prod
Servicio Node propio en la VM de estado (`roomlink-status.service`, puerto 3100, Caddy
con HTTPS automático) que monta **solo** el módulo `monitoring-admin` y sirve el build
del panel. Dos superficies:

- **Pública, sin autenticación**: la vista de estado (resumen por módulo y barras de 90
  días). Es lo que es una página de estado; no expone datos personales, solo veredictos
  por día y latencias agregadas.
- **Protegida con `MONITOR_ADMIN_TOKEN`**, no con sesión: configuración de intervalos,
  ejecutar suites, bitácora detallada y export CSV. Se reemplaza el guard de
  `monitoring-admin.routes.ts` por un middleware de token **solo en este servicio**
  (la variable ya existe para `scripts/export-monthly.mjs`). Con eso el panel no
  consulta `roomlink` para nada y funciona con prod caída.
  El token se pega una vez en el panel y queda en `sessionStorage`.

En prod se **retira** la ruta del panel para que no queden dos copias; prod conserva
solo el endpoint de ingesta por token y su `requestLogger`.

### Programador con intervalo configurable
Tabla nueva `mon_schedule_config` en `roomlink_monitor` (una fila por tarea: capa,
intervalo en minutos, activa, última corrida). Un `roomlink-scheduler.service` en la VM
de estado lee la tabla y dispara:

| Tarea | Qué corre | Mín | Default | Máx |
|---|---|---|---|---|
| Disponibilidad | `scripts/probe-ready.mjs` contra prod | **1 min** | 5 min | 60 min |
| Funcionalidad | suites `funcional`, `disponibilidad`, `monitor` vía el `ProcessTestRunExecutor` ya existente | **5 min** | 5 min | 60 min |

Justificación de los límites, del propio SLA: el mínimo de 1 min es el de la fuente
**F2** ("un servicio gratuito de monitoreo consulta `GET /ready` cada minuto") y es el
que Omar ya documentó en `scripts/README.md` para cumplir los 60 sondeos por hora de
**T.1**; el máximo de 60 min mantiene la detección con margen dentro de las 4 h de
primera respuesta de un **P0** (§9). El mínimo de 5 min de la capa de funcionalidad es
el piso del `schedule:` de Actions, que se conserva como respaldo gratuito; en la VM el
cron propio no tiene ese piso, pero se mantiene 5 min para no encadenar corridas.

La validación del rango va en el servicio, no solo en la UI, y se cubre con unitarias.

`.github/workflows/monitoring.yml` se mantiene tal cual: respaldo gratuito e
independiente si la VM de estado se cae, como ya anota su comentario.

### Vista estilo página de estado de GitHub
Pestaña nueva en el panel, y raíz pública del sitio:
- Banner global: "Todos los sistemas operativos" / "Incidencia en N módulos".
- Una fila por módulo **M1–M15** más `PLAT`, con nombre legible, estado actual y barra
  de **90 días**: un segmento por día, verde si todas las corridas y sondeos de ese día
  cumplieron, ámbar si hubo degradación de tiempo contra el SLO, rojo si hubo fallo,
  gris si no hay dato. Tooltip con el detalle del día.
- Al abrir un módulo: sus SLIs con umbral, el % del mes contra el SLO (truncado a 1
  decimal, §8) y las últimas corridas con duración y, si falló, esperado vs obtenido —
  que ya vienen en el `TestCaseOutcome` de Omar.

Los datos ya existen: `mon_test_result` trae `module`, `sliId`, `result` y `durationMs`;
`mon_probe` trae `status` y `latencyMs`. Solo falta una consulta de agregación por día y
módulo, y su endpoint.

### Opciones de diseño evaluadas
- **(A) Segunda VM + repuntar `MONITOR_DB_*` — elegida.** Cumple el requisito de
  independencia, cuesta $13 por el mes, y no exige cambios de código para mover la base
  porque el pool ya está parametrizado. El trabajo se concentra en el guard por token,
  el programador y la vista.
- **(B) Dejar todo en prod y publicar solo una copia estática del estado en Pages.**
  Más barato ($0), pero la copia se congela cuando prod cae: no hay sondeo, no hay
  configuración y no hay diagnóstico. Descartada por el requisito.
- **(C) Runner en GitHub Actions + Pages, sin VM.** Fue el plan anterior de esta sesión.
  Descartada ahora que hay presupuesto: el cron de Actions no baja de 5 min ni es
  puntual, y configurar el intervalo desde el panel exige un backend igual.
- **(D) VM de 4 GiB (B2pls_v2) para poder correr también la suite Playwright.** $33/mes.
  Descartada: las suites de Omar son Vitest y no la necesitan; si más adelante se quiere
  `qa-roles.spec.mjs` programada, se redimensiona la VM sin rehacer nada.

## [PASOS DE IMPLEMENTACIÓN (Checklist)]

- [x] Actualizar el `main` local al merge de hoy sin perder los 9 archivos sin commitear
      (verificado: no hay solapamiento) y correr la línea base de pruebas de Omar.
- [x] Terraform: módulo `infra/terraform/status/` con RG, vnet, NSG, IP, FQDN y VM
      `vm-roomlink-status` (B2pts_v2), cloud-init con swap 2 GB, Node 22, Docker,
      Caddy y MySQL 8.4 inicializado con `init-monitor.sql`.
- [ ] Migrar `roomlink_monitor`: dump en prod, restore en la VM de estado, TLS y regla
      NSG para la IP de prod, repuntar `MONITOR_DB_*` en `/opt/roomlink/.env`,
      reiniciar y verificar que F1 sigue registrando.
- [x] Guard por token: middleware `MONITOR_ADMIN_TOKEN` para `monitoring-admin` en el
      servicio de estado, con unitarias (token ausente, inválido, válido) y sin tocar
      el guard de sesión que usa prod.
- [x] Entry point `backend/src/status-server.ts`: monta solo `monitoring-admin` y la
      vista pública; no abre pool contra `roomlink`.
- [x] `mon_schedule_config` (migración Drizzle en `drizzle-monitor/`) + servicio de
      configuración con validación de rangos y unitarias.
- [x] `roomlink-scheduler.service`: lee la tabla, dispara sondeo y suites, respeta
      `activa`, no encadena corridas solapadas, registra cada disparo en la bitácora.
- [x] Endpoint de agregación `GET /status/daily?days=90` → por módulo y día, con
      veredicto ok/degradado/fallo/sin-dato; unitarias del cálculo.
- [x] Vista de estado (pública) con banner, 16 filas, barra de 90 días y detalle por
      módulo, reusando los componentes y el CSS de `web/src/pages/Monitoring/`.
- [x] Panel de configuración: intervalo por capa con los límites, activar/desactivar,
      y el botón de corrida inmediata que ya existe.
- [ ] Retirar la ruta del panel del despliegue de prod (queda solo ingesta).
- [x] Workflow `status-release.yml`: build y despliegue por SSH a la VM de estado,
      con su propio `concurrency`, separado de `roomlink-production`.
- [x] `qa-test-gate` completo y documentación en `docs/plan-monitoreo.md`,
      `docs/monitoreo-demo.md` y `scripts/README.md`.

### Los dos pasos que quedan, y por qué

- **La VM ya está levantada y sirviendo** (2026-11-28). Falta **migrar
  `roomlink_monitor`** y repuntar `MONITOR_DB_*` en producción: eso cambia
  configuración de producción, así que se hace con el equipo delante. El
  procedimiento está en `docs/observabilidad-estado.md`.
- **Retirar la ruta del panel de producción** se deja para *después* de que la
  VM de estado esté sirviendo. Hacerlo antes dejaría al equipo sin panel en el
  intervalo entre un despliegue y el otro.

## [CRITERIOS DE ACEPTACIÓN]

1. Con `vm-roomlink-prod` **apagada**, la página de estado sigue cargando, el sondeo
   marca `down`, las filas afectadas se ponen en rojo y el panel protegido sigue
   accesible con el token. Se verifica apagando y reencendiendo la VM.
2. Las 16 filas (M1–M15 + PLAT) muestran barra de 90 días con verde/ámbar/rojo/gris y
   el detalle de un día lista corridas con duración y esperado vs obtenido.
3. Cambiar el intervalo en el panel cambia la cadencia real de las corridas siguientes;
   se rechazan valores fuera de 1–60 (disponibilidad) y 5–60 (funcionalidad), tanto en
   la UI como en el servicio.
4. Las suites de Omar corren programadas y cada corrida deja su registro en
   `mon_test_run` / `mon_test_result` con módulo y SLI, visible en la Bitácora.
5. Prod sigue registrando F1 contra la base remota, y una caída de la VM de estado
   **no** degrada la API de prod (se verifica deteniendo la VM de estado y midiendo
   `/ready` y una ruta de negocio).
6. Las suites de Omar siguen pasando sin cambios de lógica; la línea base de antes y
   después coincide.
7. Gasto de Azure: ~$13 por el mes, con el colchón del crédito intacto por encima de $80.
8. Matriz de `qa-test-gate` reportada: unitarias (guard por token, validación de
   rangos, agregación diaria), integración (base remota, programador), estática y humo.

## [RIESGOS Y DEPENDENCIAS]

- **MySQL expuesto entre VMs**: se mitiga con NSG por IP de origen y TLS exigido. Si se
  prefiere, se puede cambiar por un túnel SSH persistente; se decide al implementar.
- **La IP pública de prod puede cambiar** si se recrea la VM: la regla NSG queda
  documentada en el Terraform y en `DEPLOY.md`.
- Crear el RG y la VM consume crédito desde el minuto uno: conviene levantarla cerca de
  la presentación y apagarla después (una VM detenida y desasignada no cobra cómputo,
  solo disco e IP, ~$6/mes).
- La cuenta `gh` activa (`bhask4ra`) recibió **403** en `repos/.../actions/permissions`,
  así que puede no ser admin del repo; configurar secretos del nuevo workflow puede
  requerir al dueño `IDGS-902-23002072`.
