# Plan activo — Accesibilidad funcional del frontend móvil

## [OBJETIVO ACTUAL]
Corregir las regresiones de validación de `feature/test` y garantizar que todos los módulos Expo accesibles por cada rol tengan una ruta visible y funcional, sin regresar el diseño actual.

## [ARQUITECTURA/DISEÑO]
- **Validación por responsabilidad.** La seguridad contra SQL permanece en el backend mediante consultas parametrizadas. El cliente solo rechaza caracteres de control inválidos y aplica reglas específicas por campo (por ejemplo, teléfono). Alternativa descartada: filtrar comillas y patrones SQL en un `TextInput` global, porque rompe contenido legítimo y duplica una responsabilidad del servidor.
- **Navegación declarativa existente.** Se conserva Expo Router y la barra de pestañas actual. Las pantallas secundarias se conectan mediante enlaces/acciones visibles desde módulos relacionados, sin crear un segundo sistema de navegación.
- **Acceso por rol.** Las rutas administrativas y de anfitrión se muestran solo cuando la sesión tiene el rol correspondiente; las rutas generales deben tener al menos un punto de entrada desde tabs, perfil o una pantalla relacionada.
- **Verificación.** Se exige TypeScript, unit tests con fail-first para las reglas nuevas/corregidas, export Expo y E2E móvil contra el stack QA cuando el entorno esté disponible.

## [PASOS DE IMPLEMENTACIÓN (Checklist)]
- [ ] Corregir `EntradaValidada` y alinear teléfono con el contrato existente.
- [ ] Agregar pruebas unitarias para texto legítimo, controles, teléfono y adaptación de fotografías.
- [ ] Inventariar rutas en `src/app` y construir el mapa ruta → entrada visible → rol.
- [ ] Corregir módulos inaccesibles y enlaces rotos, priorizando mensajes, solicitudes, roomies, acuerdos y administración.
- [ ] Ejecutar typecheck, unit, lint, export Expo y E2E aplicable.
- [ ] Actualizar estado de sesión y documentar pendientes reales.

## [CRITERIOS DE ACEPTACIÓN]
- Correos, nombres, búsquedas y mensajes con apóstrofes/comillas se pueden escribir.
- Cada ruta funcional tiene una entrada visible para el rol autorizado o está documentada como ruta interna con navegación contextual.
- Chats/Mensajes son accesibles desde la navegación principal y desde los flujos relacionados.
- Las pruebas nuevas fallan ante dos roturas representativas y pasan con la corrección.
- TypeScript, unit tests y export Expo terminan en verde; cualquier bloqueo de integración/E2E queda explícito.
- El árbol queda sin commit ni push.
