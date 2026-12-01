# Observabilidad: la página de estado desplegada aparte

> Los cambios de acceso público y sondeo fijo a un minuto de este documento
> están preparados localmente. Requieren publicar el nuevo build en la VM de
> estado; la versión anterior aún pide token.

> **En línea desde el 2026-11-28.**
>
> | | |
> |---|---|
> | Página pública | <https://roomlink-status-o8o8pn.canadacentral.cloudapp.azure.com/estado> |
> | Panel de pruebas | <https://roomlink-status-o8o8pn.canadacentral.cloudapp.azure.com/estado/panel> |
> | VM | `vm-roomlink-status` en `rg-roomlink-status` · IP `20.63.100.72` |
> | Acceso | `ssh -i ~/.ssh/roomlink_status azureuser@roomlink-status-o8o8pn.canadacentral.cloudapp.azure.com` |
> | Secretos | `infra/terraform/status/terraform.tfvars` (ignorado por git) y el estado de Terraform junto a él |
>
> El panel de esta VM de demostración se abre sin sesión. La ingesta conserva
> `MONITOR_INGEST_TOKEN` para impedir que terceros falsifiquen resultados.

Este documento cubre el despliegue del monitoreo **fuera de la VM de la
aplicación**, el programador que lanza las pruebas y la página de estado por
módulo. El diseño del monitoreo en sí (bases, fuentes F1–F6, catálogo de SLI,
bitácora) está en [plan-monitoreo.md](plan-monitoreo.md) y
[sli-catalog.md](sli-catalog.md).

## Por qué va en otra VM

Antes, el panel era una ruta de `web/` servida por el mismo proceso Node de la
app, y `roomlink_monitor` era una base dentro del **mismo contenedor MySQL** de
producción. Con eso, una caída de `vm-roomlink-prod` se llevaba el panel y la
historia: justo lo que se necesita mirar cuando algo falla.

Había además un bloqueo menos visible: `monitoring-admin.routes.ts` protegía el
panel con sesión de administrador, y esa sesión se valida contra `roomlink`. Con
la base principal caída no hay login, así que el panel quedaba inaccesible
exactamente en el peor momento.

## Las dos VM

| | `vm-roomlink-prod` | `vm-roomlink-status` |
|---|---|---|
| Qué corre | API, sitio web y APK de RoomLink | Página de estado, panel de monitoreo, ingesta y programador |
| Base | `roomlink` (MySQL local) | `roomlink_monitor` (MySQL local a esta VM) |
| Terraform | `infra/terraform/` | `infra/terraform/status/` (estado y ciclo de vida propios) |
| Despliegue | `release.yml` | `status-release.yml` |
| Unidad systemd | `roomlink` | `roomlink-status` |
| Puerto interno | 3000 | 3100 |

Producción **escribe** su bitácora de peticiones (F1) en la base de la VM de
estado. No hizo falta cambiar código: `backend/src/monitoring/db.ts` ya arma el
pool con `config.monitor.*`, y el usuario de `init-monitor.sql` es
`'roomlink_monitor'@'%'`. Basta repuntar las variables de producción.

El escritor es por lotes, con reintentos y fuera del camino de la petición, así
que si la VM de estado no responde, producción pierde ese lote y sigue
sirviendo con normalidad. Al revés también: la VM de estado no abre ninguna
conexión contra `roomlink`.

## Las dos superficies del servicio de estado

- **`/estado` — pública, sin autenticación.** Una fila por módulo del SLA
  (M1–M15 más Plataforma completa) con barras por día. Va sin login a
  propósito: una página de estado que pide iniciar sesión deja de servir cuando
  lo caído es el inicio de sesión.
- **`/estado/panel` - público durante las pruebas.** El panel de monitoreo
  completo (Resumen, Pruebas, Bitácora y Programación). No consulta
  `roomlink`. Cualquier visitante puede ejecutar las suites y cambiar la
  programación; volver a activar el guard antes de usarlo fuera de la demostración.

La ingesta (`/api/v1/admin/monitoring/ingest/*`) conserva su propio
`MONITOR_INGEST_TOKEN`.

## Veredicto de cada día

| Estado | Cuándo | Cómo se ve |
|---|---|---|
| Operativo | Hubo mediciones y todas cumplieron | Barra verde |
| Degradado | Sin fallos, pero hubo peticiones fuera del umbral del SLI (la definición de "tx buena" del SLA §8) | Barra ámbar con rayas a 45° |
| Con fallos | Falló una prueba, o un sondeo encontró el servicio caído | Barra roja |
| Sin datos | Ese día no dejó señal | Barra gris |

Los sondeos pesan solo en la fila **Plataforma completa**: marcar los 15 módulos
en rojo por un sondeo sería inferir algo que ese módulo no midió.

El color nunca es el único canal. El validador de paleta de la guía de
visualización marcó que `--warning` (#7d5a15) y `--danger` (#983d46) quedan a
ΔE 11.5 en visión normal y 4.8 en deuteranopia, o sea que se confunden. En vez
de inventar colores fuera del sistema de diseño, cada estado lleva etiqueta de
texto en la fila, glifo, tooltip con el detalle del día, y el degradado se
distingue además por textura. El detalle de un día abre una tabla con las tres
fuentes, que es la alternativa textual al gráfico.

Los días se cortan en **hora de León (UTC-6)**, la zona que fija el SLA §5.

## El programador

Vive en el proceso `roomlink-status` y revisa `mon_schedule_config` cada 5 s.

| Tarea | Qué corre | Mínimo | Default | Máximo |
|---|---|---|---|---|
| `disponibilidad` | `GET /ready` contra producción → `mon_probe` | **1 min** | 1 min | 1 min |
| `funcionalidad` | suites `funcional`, `disponibilidad` y `monitor` → `mon_test_run` / `mon_test_result` | **5 min** | 5 min | 60 min |

De dónde salen los límites, todos del SLA:

- **Mínimo de 1 min** en disponibilidad: es el ritmo de la fuente **F2** del
  SLA ("un servicio gratuito de monitoreo consulta `GET /ready` cada minuto") y
  lo que exige **T.1** con sus 60 sondeos por hora. Bajar de ahí suma carga sin
  aportar al indicador.
- **Mínimo de 5 min** en funcionalidad: las tres suites tardan ~10 s, pero 5 min
  evita encadenar corridas y coincide con el piso del `schedule:` de GitHub
  Actions, que sigue activo como respaldo gratuito en `monitoring.yml`.
- **Máximo de 60 min** en funcionalidad: mantiene la detección con margen dentro de las
  4 h de primera respuesta de un incidente **P0** (SLA §9).

El rango se valida en el servicio, no solo en la interfaz: un `PUT` directo a
`/api/v1/admin/monitoring/schedule/:task` tampoco puede dejar al programador
fuera de rango. Una tarea en curso se salta en el tick siguiente, así que no se
apilan corridas en una VM de 1 GiB.

El sondeo de disponibilidad permanece activo cada minuto por exigencia de F2/T.1;
la pestaña muestra ese valor como solo lectura. La frecuencia de las suites
funcionales sí se puede modificar o desactivar. Una suite lenta no detiene el
reloj del sondeo.

Se configura en **`/estado/panel` → pestaña Programación**.

## Costo

La VM de estado es una `Standard_B2pts_v2` (2 vCPU ARM, 1 GiB), la misma SKU que
producción. Alcanza porque aquí solo corren Node, MySQL y suites Vitest en
memoria: no hay Chromium ni builds de Expo.

Las 750 h/mes gratis de Azure for Students ya las consume la VM de producción,
así que esta segunda sí se cobra: ~**13 USD/mes** (cómputo 6.72 + disco 2.64 +
IP 3.65). Detenerla y desasignarla al terminar la demostración baja el gasto a
disco e IP (~6 USD/mes); destruir el grupo de recursos lo deja en cero.

## Levantar la VM de estado

```bash
cd infra/terraform/status
export TF_VAR_admin_ssh_public_key="$(cat ~/.ssh/roomlink_status.pub)"
export TF_VAR_prod_public_ip="$(az network public-ip show -g rg-roomlink-prod -n pip-roomlink-prod --query ipAddress -o tsv)"
export TF_VAR_mysql_root_password='...'
export TF_VAR_mysql_monitor_password='...'
export TF_VAR_monitor_ingest_token='...'
export TF_VAR_monitor_admin_token='...'
terraform init
terraform apply
```

`terraform output` entrega la URL pública, la del panel y el valor de
`MONITOR_DB_HOST` que necesita producción.

> La regla NSG abre MySQL (3306) **solo** a la IP pública de producción y el
> usuario exige TLS. Si se recrea la VM de producción, su IP cambia y hay que
> actualizar `prod_public_ip`.

## Mover `roomlink_monitor` y repuntar producción

1. Volcar la base en producción y restaurarla en la VM de estado:
   ```bash
   sudo docker exec roomlink-mysql mysqldump -uroot -p"$ROOT" \
     --databases roomlink_monitor > roomlink_monitor.sql
   scp roomlink_monitor.sql azureuser@<fqdn-estado>:/tmp/
   ssh azureuser@<fqdn-estado> \
     'sudo docker exec -i roomlink-monitor-mysql mysql -uroot -p"$ROOT" < /tmp/roomlink_monitor.sql'
   ```
2. En `/opt/roomlink/.env` de producción, apuntar el monitoreo a la otra VM:
   ```
   MONITOR_DB_HOST=<fqdn-de-la-vm-de-estado>
   MONITOR_DB_PORT=3306
   MONITOR_DB_SSL=true
   ```
3. `sudo systemctl restart roomlink` y comprobar que la bitácora sigue
   creciendo (`mon_request_log`) desde el panel.
4. Apuntar también los scripts y el workflow de respaldo:
   `MONITOR_INGEST_URL=https://<fqdn-de-la-vm-de-estado>/api/v1/admin/monitoring/ingest`
   (variable `MONITOR_INGEST_URL` del repositorio, que usa `monitoring.yml`).

## Desplegar

`status-release.yml` se dispara al tocar el monitoreo en `main`, o a mano desde
Actions. Necesita estos valores en el repositorio:

| Nombre | Tipo | Contenido |
|---|---|---|
| `STATUS_VM_HOST` | variable | FQDN de la VM de estado |
| `STATUS_VM_USER` | secreto | usuario SSH |
| `STATUS_VM_SSH_KEY` | secreto | clave privada de despliegue |
| `STATUS_VM_KNOWN_HOSTS` | secreto | clave pública verificada del servidor |

El despliegue es atómico, con `previous/` para volver atrás, y verifica
`/health` y que el tablero devuelva los 16 módulos antes de dar por buena la
publicación. Usa el bloqueo `roomlink-status`, separado de
`roomlink-production`: publicar la página de estado no debe esperar a un
despliegue de la app ni al revés.

## Cambios del panel (2026-11-28)

- **Se quitó la pestaña Indicadores.** Sus cifras salen de `mon_slo_compliance`,
  que solo se llena con el cierre mensual (`monitor:monthly`), así que durante
  el mes en curso casi todo aparecía como "sin dato". El cumplimiento mensual
  se sigue calculando con `npm run monitor:slo`; el estado al día está en la
  página pública.
- **Resumen quedó reducido al exporte CSV**, por la misma razón: las tarjetas de
  disponibilidad, SLO cumplidos y transacciones dependían de esa foto mensual.
  Lo que sí sirve siempre —bajarse los datos crudos— se conservó.
- El panel quedó entonces en cuatro pestañas: **Resumen** (exporte),
  **Pruebas**, **Bitácora** y **Programación**.

## Trazabilidad de la bitácora (2026-11-30)

Sobre la retroalimentación de que la bitácora no decía qué se hizo, quién lo
hizo ni en qué módulo, se corrigieron cuatro cosas:

1. **Quién.** `requestLogger` escribía `actorId: null` fijo: 0 de 21.010 filas
   tenían actor. Ahora guarda el id de sesión. Además, `testRecordBridge`
   descartaba el actor al sanear los registros que emiten las suites; se
   conserva, validado con un patrón acotado (letras, dígitos, guion y guion
   bajo, hasta 36 caracteres), que acepta tanto un UUID de producción como los
   ids etiquetados de las corridas y rechaza correos, URLs y texto libre.
2. **Se expone.** La vista `mon_v_logbook` no tenía la columna. La migración
   `0004_bitacora_actor` la recrea con `actor_id` y `actor_role`; el rol sale de
   la petición que originó la fila, y en las filas de prueba dice qué suite fue.
   El panel muestra **rol · identificador corto** — nunca nombre ni correo.
3. **Qué y en qué módulo.** `messageBuilder` describía 27 rutas; el resto caía a
   un genérico con la línea HTTP cruda y módulo `sistema`. Se agregaron las
   operaciones de mensajería, conexiones, acuerdos, moderación y sanciones,
   notificaciones, búsqueda, geolocalización y administración.
4. **Orden entendible.** La columna Solicitud ahora es un enlace: abre la traza
   de esa operación y muestra sus pasos **del primero al último**, en vez del
   orden inverso del listado general. En la API es `?requestId=<id>`.

Lo que se veía antes y lo que se ve ahora:

```
antes   sistema  POST /api/v1/messages/rooms/:id/messages   (sin actor)
ahora   mensajería  Envío de mensaje    anfitrión · a3f1c2d4…
```

> La causa de "no creaba logs de publicar una habitación" era otra: producción
> nunca escribió nada porque `roomlink_monitor` no existía en esa VM. La
> operación siempre estuvo cubierta en el código.

## Bitácora de la aplicación en lenguaje llano (2026-12-01)

Hay **dos** bitácoras y conviene no confundirlas:

| | Bitácora de monitoreo | Bitácora de la aplicación |
|---|---|---|
| Base | `roomlink_monitor` (VM de estado) | `roomlink` (producción) |
| Pantalla | `/estado/panel` → Bitácora | `/admin/bitacora` |
| Contenido | sondeos, pruebas y peticiones | operaciones reales, en vivo |

La de la aplicación guarda `action = event.type`, así que mostraba
`LoginSucceededEvent` y no decía en qué módulo había ocurrido. Peor: el
frontend tenía su **propio** diccionario de etiquetas, duplicado y sin los
eventos de sesión, que son los más frecuentes.

Ahora `ActivityLogView` describe cada fila con `describeDomainEvent`, el mismo
diccionario que usa el monitoreo, y la respuesta trae cuatro campos nuevos:

- `operation` — qué se hizo: "Inicio de sesión" en vez de `LoginSucceededEvent`
- `module` — autenticación, mensajería, conexiones, moderación, sanciones…
- `message` — explicación de lo que ocurrió
- `result` — `success`, `rejected` o `failed`, con su tono en la pantalla

Se conserva `action` con el tipo original para poder rastrearlo, y el mapa del
frontend queda solo como respaldo para respuestas viejas.

> Este cambio vive en la aplicación, así que **solo surte efecto al desplegar a
> producción**. En la VM de estado esa pantalla pide sesión y no se usa.
