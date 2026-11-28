# Reporte técnico de pruebas automáticas, bitácora y evaluación SLI/SLO

Anexo al reporte mensual de RoomLink. Estado verificado el **2026-11-27**. Último commit local: `b84545a`. No se hizo push.

Este documento describe:

1. qué pruebas automáticas están implementadas y ejecutadas;
2. qué registros dejan esas pruebas y el funcionamiento normal de la app;
3. cómo esos registros se usan para calcular los SLI y decidir si se cumple el SLO.

Fuentes de verdad: `docs/SLA.pdf` para fórmulas, metas y reglas de medición; `docs/plan-monitoreo.md` para el diseño. Si hay diferencia, manda el SLA. El detalle caso por caso está en `docs/matriz-pruebas.md` y el estado del requisito en `docs/checklist-monitoreo.md`.

---

## 1. Reglas que no se cambiaron

- El mes se calcula en **UTC-6**; los datos se guardan en UTC.
- Un SLI se calcula con enteros: `floor(good*1000/total)/10` y se muestra con un decimal, truncado.
- Cumple si `good*100 >= slo*total`.
- Transacción buena: `status < 500` y duración `<=` al umbral del SLI. Un `4xx` también es buena porque el sistema rechazó algo inválido como debía.
- Si un SLI tiene menos de 30 transacciones en el mes, se usa el acumulado de los 3 meses más recientes y el panel lo marca como “ventana de 3 meses”.
- Si no hay medición, el valor es **sin dato**. Nunca se inventa `0 %` ni `100 %`.
- Se excluyen del registro: `OPTIONS`, `/health`, `/ready`, `/uploads` y el SSE `/messages/rooms/:roomId/events`.
- No se guardan correos, tokens, contraseñas, cuerpos de petición, IP ni URLs con ids. La bitácora usa patrón de ruta, status, duración, rol y `request_id`.
- Registrar nunca bloquea una petición: el escritor es asíncrono y cualquier fallo se reporta como JSON en stdout.
- La base principal `roomlink` no tiene tablas `mon_*`. Todo vive en `roomlink_monitor`, con usuario propio y pool máximo de 2 conexiones. `/ready` no depende de la base de monitoreo.

---

## 2. Pruebas automáticas implementadas

### 2.1 Inventario de suites ejecutadas

| Suite | Comando | Resultado verificado | Qué cubre | Uso para el SLA |
|---|---|---|---|---|
| Backend unitarias | `npm --prefix backend run test:unit` | **35 archivos / 270 pruebas** | Reglas de negocio de los 15 módulos, seguridad, wiring, bitácora, cálculo, export y retención | F3: SLI de regla `1.5` a `15.3` |
| Monitor | `npm --prefix backend run test:monitor` | **21/21** | 12 tablas, 67 SLI, privacidad, exclusiones, escritor por lotes y tolerancia a fallos | F1/F2/F3/F5/F6 |
| Funcional | `npm --prefix backend run test:functional` | **8/8** | Login, test de convivencia, crear y publicar anuncio, postular, decidir y cerrar | F3/F4/F6; 42 pasos legibles con `request_id` |
| Disponibilidad | `npm --prefix backend run test:availability` | **5/5** | `/health`, `/ready` con base activa y caída, login real y consulta de anuncio en Explorar | F2: `T.1` y `T.2` |
| Regresión smoke | `npm --prefix backend run test:smoke` | **12/12** | Flujo completo con repositorios en memoria, sin secretos en los payloads | F3, plataforma |
| Web | `npm --prefix web run test` | **25/25** | Formateo, SSE, CSV, bitácora y hora UTC-6 del panel | F3/F6 |
| Móvil unitarias | `npm --prefix frontend run test` | **21/21** | Reglas móviles, mapa, URLs de API y 12 llamadas sin sesión | F3 |
| E2E móvil | Playwright móvil | **8/8** contra app real | Flujos HU-01 a HU-08 con backend y Expo web reales | Evidencia de apoyo; datos QA borrados |
| E2E roles web/Expo | `qa-roles.spec.mjs` | **8/19** contra app real | Firmas, dashboard por rol, bitácora, SMTP, PWA, chat y permisos | Evidencia de apoyo; 11 fallos documentados, specs no adaptados |
| Integración MySQL | `database.integration.test.ts` | **No ejecutada** | Restricciones reales de la base | T-24 sigue `BLOCKED`: la prueba llama a `migrate()` y escribiría en `roomlink` |
| Ensayo de carga y benchmark | T-34 / T-35 | **No ejecutados** | p95 del feed y de afinidad | Requieren entorno aislado; siguen `BLOCKED` |

Las corridas unitarias, funcionales y de disponibilidad usan repositorios en memoria y `checkDatabase` inyectado. Por eso pueden ejecutarse sin escribir en `roomlink`. En la corrida E2E autorizada se crearon solo filas QA y al terminar se borraron: la base quedó en 18 usuarios, 3 anuncios, 18 roles y 1 zona.

### 2.2 Pruebas que alimentan los SLI de regla

Los SLI `x.5` se calculan con la **última corrida completa del mes**. La etiqueta `[SLI x.y]` en el nombre de la prueba permite al calculador asociar cada resultado con su indicador.

| SLI | Prueba principal | ID en la matriz |
|---|---|---|
| 1.5 | `auth.service.unit.test.ts` | T-01 |
| 2.6 | `profile.extended.unit.test.ts`, `profile-visibility.unit.test.ts` | T-04, T-05 |
| 3.3 | `compatibility.unit.test.ts`, `web/compatibility.test.js` | T-06, T-26 |
| 4.2 | `domain.unit.test.ts`, `rooms-feed.unit.test.ts` | T-08, T-10 |
| 5.3 | `search.unit.test.ts` | T-07 |
| 6.3 | `geolocation.unit.test.ts` | T-09 |
| 7.6 | `rooms-feed.unit.test.ts`, `web/rooms.test.js` | T-10, T-27 |
| 8.3 | `rooms-costs.unit.test.ts` | T-11 |
| 9.5 | `applications-cancel.unit.test.ts` | T-12 |
| 10.5 | `messaging.service.unit.test.ts` | T-13 |
| 11.4 | `connections.service.unit.test.ts` | T-14 |
| 12.4 | `agreements.unit.test.ts` | T-15 |
| 13.5 | `moderation.service.unit.test.ts`, `sanctions.unit.test.ts` | T-16, T-17 |
| 14.4 | `notifications.unit.test.ts` | T-18 |
| 15.3 | `analytics.unit.test.ts`, `activity-log.unit.test.ts`, `web/activityLog.test.js` | T-19, T-20, T-30 |

### 2.3 Pruebas específicas de monitoreo

| ID | Qué verifica | Evidencia |
|---|---|---|
| T-36 | El constructor del registro produce patrón de ruta sin ids y asocia `sli_id` | `routePattern.ts`, `messageBuilder.ts` |
| T-37 | El saneamiento elimina correos, tokens, contraseñas, cuerpos, IP y URLs con ids | `monitoring.unit.test.ts`, `test-record-bridge.unit.test.ts` |
| T-38 | El escritor agrupa en lotes, reintenta, descarta lo más antiguo y avisa por stdout JSON | `monitoring.unit.test.ts` |
| T-39 | La ingesta acepta sondeos/resultados con token y rechaza peticiones sin token | `monitoring-ingest.unit.test.ts` |
| T-40 | El panel responde solo para administradores y degrada si falla la base de monitoreo | `monitoring-admin.unit.test.ts` |
| T-41 | Exclusiones fijas y `is_good`: 4xx dentro del umbral cuenta como buena | `monitoring.unit.test.ts` |
| T-42 | Flujos funcionales legibles: 8/8 con 42 pasos y mismo `request_id` | `functional-flows.test.ts` |
| T-43 | Disponibilidad automática: 5/5 con 5 sondeos y login + feed reales | `availability.test.ts` |
| T-44 | Bitácora trazable: mensaje de negocio, `request_id` y tipos en español | `monitoring.unit.test.ts`, `db:monitor:check` |

---

## 3. Logs y registros generados

Hay dos tipos de salida: **registros persistentes** en `roomlink_monitor` y **logs operativos** en stdout. Ninguno contiene datos sensibles.

### 3.1 Tablas de registro

| Fuente SLA | Tabla | Qué guarda | Para qué sirve |
|---|---|---|---|
| F1 | `mon_request_log` | `occurred_at`, método, `route_pattern`, status, `duration_ms`, rol, `request_id`, `sli_id`, `is_good`, `source`, mensaje | Transacciones reales: alimenta `T.3` y los SLI de transacción |
| F1 | `mon_error` | Módulo, código, mensaje, status, `request_id`, `source` | Errores 5xx y excepciones |
| F6 | `mon_activity_log` | Módulo, acción en español, resultado, mensaje, status, duración, `request_id`, `sli_id`, `source` | Bitácora de negocio legible y trazable |
| F2 | `mon_probe` | `checked_at`, estado `up`/`down`, `http_status`, latencia, mensaje, `request_id`, `source` | Disponibilidad `T.1` y racha `T.2` |
| F5 | `mon_backup_log` | Fecha de respaldo, estado, tamaño, duración, mensaje | Días con respaldo exitoso `T.4` |
| F3 | `mon_test_run` | Inicio, fin, suite, `complete`, totales, commit, `source`, mensaje | Corrida completa del mes |
| F3 | `mon_test_result` | `sli_id`, nombre de prueba, resultado, datos, esperado, obtenido, duración, `source` | SLI de regla `x.5` |
| F4 | `mon_case_event` | `sli_id`, caso, inicio, fin, `elapsed_ms`, `on_time` | Casos a tiempo `10.4`, `13.4`, `14.3` |
| F6 | `mon_incident` | Issue de GitHub, prioridad, apertura, primera respuesta, restauración, cierre y plazo | Incidentes respondidos a tiempo `T.5` |
| F1/F5 | `mon_exclusion` | Tipo, valor y motivo de exclusión | Excluir cuentas de prueba y rutas acordadas |
| F1/F5 | `mon_sli_catalog` | 67 SLI con umbral, SLO, método y patrón de ruta | Catálogo único; sin ruta se marca “sin dato” |
| F5 | `mon_slo_compliance` | Foto mensual: total, buenos, valor, SLO, `compliant`, ventana de 3 meses | Resultado calculado que ve el panel |
| F6 | `mon_v_logbook` | Vista unificada con tipo, `operation`, mensaje, `request_id`, `source` y `excluded` | Bitácora que muestra el panel de administración |

### 3.2 Bitácora visible en el panel

La vista `mon_v_logbook` une peticiones, actividades de negocio, sondeos y resultados de prueba. El panel muestra el **mensaje** y la **solicitud** (`request_id`); para eventos sin identificador muestra `—`. El mensaje está acotado y nunca incluye correos, tokens, IP ni URLs con ids.

Tipos que se ven:

| Tipo en el panel | Significado |
|---|---|
| Operación de negocio | «Inicio de sesión», «Creación de anuncio», «Publicación de anuncio», «Envío de postulación», «Decisión de postulación», «Cierre de anuncio», conexiones |
| Petición API | Petición saneada, con el mismo `request_id` que su operación |
| Sondeo /ready | Comprobaciones de `/health` y `/ready` |
| Prueba automática | Resumen de cada caso de prueba |

Por defecto la pestaña Bitácora muestra **solo operaciones de negocio reales**, incluidas las que vienen de suites marcadas como excluidas del SLA. No muestra resúmenes de prueba, peticiones del panel ni datos de demo, aunque esas filas siguen existiendo en la base y contando donde corresponde.

Cada registro lleva `source`:

- `real`: tráfico real de usuarios. Es el único que cuenta para los SLI F1.
- `test`: pasos y resultados de suites. Quedan fuera del cálculo del SLA.
- `synthetic`: datos de la demo. También quedan fuera del cálculo real.

### 3.3 Logs operativos en stdout

El escritor y el ejecutor de suites emiten JSON con `origin: "monitoring"`. Sirven para operar el sistema, no para medir el SLA. Contienen conteos y eventos, nunca datos de la petición.

Eventos observados:

```json
{"origin":"monitoring","event":"batch_written","count":4}
{"origin":"monitoring","event":"queue_discarded","kind":"request","dropped":1}
{"origin":"monitoring","event":"monitor_retry","kind":"request","attempt":1,"waitMs":100}
{"origin":"monitoring","event":"monitor_write_failed","count":4,"message":"roomlink_monitor no disponible"}
{"origin":"monitoring","event":"request_log_failed","message":"error desconocido"}
{"origin":"monitoring","event":"test_run_executed","suite":"funcional","exitCode":0,"totalTests":8,"passedTests":8,"failedTests":0}
{"origin":"monitoring","event":"monitor_step_finished","step":"calculate_slo","period":"2026-11","records":67}
```

Si la cola se llena se descarta lo más antiguo y se contabiliza. Si la base de monitoreo falla, se reintenta con espera creciente y al final se descarta el lote con aviso JSON; la respuesta de la API ya terminó y no cambia.

### 3.4 Evidencia real generada

En la corrida local del 2026-11-27:

- `monitor`: 21/21 pruebas.
- `funcional`: 8/8 pruebas y 42 pasos legibles con `request_id`.
- `disponibilidad`: 5/5 pruebas y 5 sondeos con `request_id`.
- E2E móvil: 8/8.
- E2E roles: 8/19, con 11 fallos documentados (selectores/navegación, Mailpit no disponible, service worker PWA no servido en Vite dev y un paso de Expo desactualizado).

En la demo cargada para el panel:

| Tabla / vista | Filas observadas |
|---|---:|
| `mon_request_log` | 1 720 |
| `mon_probe` | 1 860 |
| `mon_backup_log` | 31 |
| `mon_test_result` | 15 |
| `mon_case_event` | 120 |
| `mon_incident` | 6 |
| `mon_slo_compliance` (`2026-10`) | 67 |
| `mon_slo_compliance` (`2026-11`) | 67 |
| `mon_v_logbook` (octubre) | 3 662 |

Además, una consulta a `information_schema.TABLES` devolvió **0 tablas `mon_*` en `roomlink`**.

---

## 4. Cómo se usan para evaluar los niveles de servicio

### 4.1 Flujo completo

1. **Durante la petición.** `requestLogger.ts` mide la duración, convierte la URL en patrón, obtiene el rol, busca el `sli_id` en el catálogo y calcula `is_good` con la regla del SLA. Encola la petición y su actividad con el mismo `request_id`. No hay `await` de escritura dentro de la petición.
2. **Escritor asíncrono.** `BatchedMonitorWriter` agrupa hasta 100 registros o cada 2 segundos. `DrizzleMonitorSink` escribe en `roomlink_monitor` por grupos, con reintentos. El pool es de máximo 2 conexiones.
3. **Pruebas.** Las suites ejecutadas desde el panel pasan por una allowlist, sin shell y con timeout. El proceso hijo emite líneas marcadas `monitor_record`; el padre las sanea, fuerza `source='test'` y las encola. Así la bitácora muestra operaciones reales del paso, pero el SLA no las cuenta.
4. **Cierre del mes.** `npm --prefix backend run monitor:slo -- --period=YYYY-MM` lee las tablas del periodo, aplica exclusiones, ventana de 3 meses y truncado, y guarda 67 filas en `mon_slo_compliance`.
5. **Revisión.** El panel de administración muestra resumen, indicadores, pruebas y bitácora. El CSV mensual y una consulta SQL directa permiten repetir el cálculo. El reporte mensual se entrega al cliente según la sección 12 del SLA.

### 4.2 Mapa fuente → indicador

| Fuente | Indicadores que evalúa | Cómo se calcula |
|---|---|---|
| F1 `mon_request_log` | `T.3` y los SLI de transacción | Buenos = status `<500` y duración `<=` umbral; se excluyen `source<>real`, cuentas de prueba y rutas excluidas |
| F2 `mon_probe` | `T.1`, `T.2` | `T.1`: sondeos `up` entre totales del mes. `T.2`: racha más larga de sondeos fallidos consecutivos, en minutos, frente a 12 h |
| F3 `mon_test_run` + `mon_test_result` | `1.5`, `2.6`, `3.3`, `4.2`, `5.3`, `6.3`, `7.6`, `8.3`, `9.5`, `10.5`, `11.4`, `12.4`, `13.5`, `14.4`, `15.3` | Solo la última corrida **completa** del mes; pruebas aprobadas entre total de pruebas |
| F4 `mon_case_event` | `10.4`, `13.4`, `14.3` | Casos con `elapsed_ms <= umbral` entre casos del mes, con ventana de 3 meses si hay menos de 30 |
| F5 `mon_backup_log` | `T.4` | Días con respaldo exitoso entre días del mes |
| F6 `mon_incident` | `T.5` | Incidentes con primera respuesta dentro del plazo de su prioridad, según sección 9 del SLA |
| F6 reporte enviado | `T.6` | Evidencia de entrega del reporte mensual; no hay ruta HTTP que lo mida automáticamente |

### 4.3 Ejemplo con la foto de la demo

Estos valores son de **demo con datos sintéticos y de prueba**. Sirven para verificar el cálculo; **no son cumplimiento de producción**.

| SLI | Valor | Meta | Estado | Observación |
|---|---:|---:|---|---|
| T.1 | 99.5 % | ≥ 95 % | cumple | 1 852 sondeos buenos de 1 860 |
| T.2 | 8 min | ≤ 12 h | cumple | racha más larga de fallos consecutivos |
| T.3 | sin dato | ≥ 95 % | sin dato | las transacciones de la demo son `synthetic` |
| T.4 | 100 % | ≥ 90 % | cumple | días con respaldo en la demo |
| T.5 | 83.3 % | ≥ 90 % | no cumple | 5 de 6 incidentes dentro de plazo |
| 15.3 | 0 % | ≥ 90 % | no cumple | collar de pruebas incompleto en la corrida demo |
| 1.5, 3.3, 10.4 | 100 % | ≥ 90 % | cumple | SLI de regla y caso en la corrida demo |

En noviembre, `mon_slo_compliance` quedó con 67 filas: 28 cumplen, 3 no cumplen y 36 están **sin dato**. Ese resultado es correcto: el panel no inventa valores cuando no hay medición real.

### 4.4 Cómo se comprueba la medición

```bash
npm --prefix backend run db:monitor:check
npm --prefix backend run monitor:slo -- --period=2026-11
npm --prefix backend run monitor:export -- --period=2026-11
```

Luego se comparan en `roomlink_monitor.mon_slo_compliance`: `total_tx`, `good_tx`, `sli_value`, `slo_value`, `compliant` y `used_3m_window`. El CSV usa BOM y el mismo encabezado. La retención de 90 días corre primero en modo seco y solo borra meses que ya tienen foto y CSV válido.

---

## 5. Límites y pendientes para la evaluación real

- **F2 no está completo en producción:** falta el cron que consulte `/ready` cada minuto y guarde 60 sondeos por hora. GitHub Actions queda como respaldo cada 5 minutos, pero no cumple la frecuencia del SLA. Por eso `T.1` y `T.2` solo están demostrados con sondeos de prueba y de demo.
- **`T.3` sigue “sin dato”:** no hay tráfico real registrado con `source='real'`. Las peticiones de pruebas, del panel y de la demo quedan fuera.
- **CSV HTTP real bloqueado:** no se creó sesión admin en `roomlink`. La cobertura del script existe, pero la descarga real contra la API queda documentada como `BLOCKED`.
- **T-24, T-34 y T-35 no ejecutados:** la primera por el `migrate()` que escribiría en la base principal; las otras dos por falta de entorno aislado con carga y 10 000 candidatos.
- **E2E de roles 8/19:** los fallos se documentaron tal cual; no se adaptaron los specs ni se levantaron Mailpit o el service worker PWA.
- **`T.6` no tiene marcador automático:** este documento sirve como evidencia cuando se envíe al representante del cliente; la entrega en plazo debe registrarse fuera del backend.

---

## 6. Conclusión

Las pruebas automáticas cubren las reglas de negocio, los flujos críticos, la disponibilidad de la app, la bitácora y el propio cálculo SLI/SLO. Los logs generados permiten reconstruir cada paso con `request_id`, separar tráfico real de pruebas y demo, y repetir el cálculo mensual desde SQL o CSV.

La cadena completa está implementada: petición → registro saneado → tablas en `roomlink_monitor` → foto mensual en `mon_slo_compliance` → panel y CSV. Lo que falta no es código de medición, sino evidencia de producción: sondeo real cada minuto, tráfico real registrado, descarga HTTP del CSV y la ejecución de los ensayos pendientes. Mientras eso no exista, los SLI afectados deben seguir en **sin dato**.
