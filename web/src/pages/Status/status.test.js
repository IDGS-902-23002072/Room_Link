import assert from 'node:assert/strict'
import test from 'node:test'
import { describeDay, formatDay, verdictOf } from '../Monitoring/monitoring.js'

const day = (overrides = {}) => ({
  day: '2026-11-27',
  verdict: 'ok',
  tests: { total: 0, failed: 0 },
  requests: { total: 0, notGood: 0 },
  probes: { total: 0, down: 0 },
  ...overrides,
})

test('cada veredicto tiene etiqueta de texto, no solo color', () => {
  assert.equal(verdictOf('ok').label, 'Operativo')
  assert.equal(verdictOf('degradado').label, 'Degradado')
  assert.equal(verdictOf('fallo').label, 'Con fallos')
  assert.equal(verdictOf('sin-dato').label, 'Sin datos')
})

test('un veredicto desconocido cae en sin datos en lugar de romper', () => {
  assert.equal(verdictOf('otra-cosa').label, 'Sin datos')
  assert.equal(verdictOf(undefined).label, 'Sin datos')
})

test('el día se muestra en la zona del SLA sin volver a desplazarlo', () => {
  assert.match(formatDay('2026-11-27'), /27 de noviembre de 2026/)
})

test('un día mal formado no rompe la página', () => {
  assert.equal(formatDay('no-fecha'), 'Fecha no disponible')
  assert.equal(formatDay(undefined), 'Fecha no disponible')
})

test('el tooltip explica qué se midió y cómo salió', () => {
  const text = describeDay(
    day({ verdict: 'fallo', tests: { total: 8, failed: 2 } }),
  )
  assert.match(text, /27 de noviembre de 2026/)
  assert.match(text, /Con fallos/)
  assert.match(text, /6\/8 pruebas pasaron/)
})

test('el tooltip suma las tres fuentes cuando hay datos de todas', () => {
  const text = describeDay(
    day({
      tests: { total: 4, failed: 0 },
      requests: { total: 120, notGood: 3 },
      probes: { total: 288, down: 1 },
    }),
  )
  assert.match(text, /4\/4 pruebas pasaron/)
  assert.match(text, /120 peticiones, 3 fuera de umbral/)
  assert.match(text, /288 sondeos, 1 caídos/)
})

test('un día sin mediciones lo dice en palabras', () => {
  assert.match(describeDay(day({ verdict: 'sin-dato' })), /sin mediciones ese día/)
})
