# Plan activo — Diseño responsivo móvil y menú de módulos

## [OBJETIVO ACTUAL]
En la app Expo (`frontend/Room_Link`), corregir headers y botones que se cortan en pantallas angostas, y agregar un menú hamburguesa con panel lateral para llegar a todos los módulos, como el sidebar de `web/`.

## [ARQUITECTURA/DISEÑO]
- **Header común `BarraSuperior`** (`src/components/navegacion/`): ☰ · marca (encoge) · campana. Reemplaza las barras duplicadas de las 5 pestañas. Así hay una sola fuente de verdad (SRP) y se corrige una vez en lugar de cinco.
- **Panel `MenuModulos`**: `Modal` de React Native con animación de entrada desde la izquierda, márgenes seguros y scroll. No agrega dependencias nativas, así que no hace falta recompilar el APK de desarrollo. Cierra con el fondo, con atrás de Android y al navegar.
- **Datos aparte (`modulos.ts`)**: función pura `seccionesMenu(roles)` con las secciones Accesos rápidos / Descubrir / Mi espacio / Administración (solo admin). Se puede probar con vitest y el panel solo la renderiza (abierto a extensión: agregar un módulo = agregar una línea).
- **Opciones evaluadas**: (A) panel lateral desde ☰, elegido por el usuario y paralelo al sidebar web. (B) 6.ª pestaña "Más": descartada porque la barra inferior de Android admite como máximo 5. (C) drawer de `@react-navigation/drawer`: descartado porque suma dependencias nativas (reanimated/gesture-handler) y rompe la estructura de pestañas nativas actual.
- **Responsividad**: en filas con texto + botones, `flexShrink: 1`/`minWidth: 0` en el texto, `flexWrap` en grupos de botones y títulos con tamaño según el ancho, sin anchos fijos. Se verifica en el emulador con `wm size`/`wm density` simulando ~360 dp.

## [PASOS DE IMPLEMENTACIÓN (Checklist)]
- [ ] Debug build + Metro contra API de producción; el usuario inicia sesión en el emulador.
- [ ] Recorrer las pestañas y los módulos a ancho normal y angosto; listar los cortes con capturas.
- [ ] `modulos.ts` + test unitario (filtro por rol, rutas existentes en `src/app`).
- [ ] `MenuModulos` (panel) + `BarraSuperior` (header).
- [ ] Usar `BarraSuperior` en las 5 pestañas.
- [ ] Corregir los cortes de headers y botones encontrados.
- [ ] Lint + tsc + vitest; verificar en el emulador a ancho normal y angosto.

## [CRITERIOS DE ACEPTACIÓN]
- A ~360 dp de ancho ningún header, título ni botón de las pestañas y módulos principales queda cortado o desbordado.
- ☰ visible en las 5 pestañas. El panel lista los módulos según el rol (admin ve Administración), navega y se cierra con fondo, con atrás o al elegir una opción, e incluye Cerrar sesión.
- `npx expo lint`, `npx tsc --noEmit` y `npm --prefix frontend test` en verde.
- Sin dependencias nativas nuevas.
