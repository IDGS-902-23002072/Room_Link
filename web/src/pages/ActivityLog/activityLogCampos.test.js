import assert from 'node:assert/strict'
import test from 'node:test'

import { describeAction, resultTone, toCsv } from './activityLog.js'

const SALTO = '\r\n'

test('la operación legible del servidor manda sobre el mapa local', () => {
  // El servidor describe con el mismo diccionario del monitoreo; el mapa de
  // aquí es solo respaldo y antes no cubría los eventos de sesión.
  assert.equal(describeAction('LoginSucceededEvent', 'Inicio de sesión'), 'Inicio de sesión')
})

test('sin descripción del servidor usa el respaldo local', () => {
  assert.equal(describeAction('MessageSentEvent'), 'Mensaje enviado')
  assert.equal(describeAction('MessageSentEvent', '   '), 'Mensaje enviado')
})

test('los eventos de sesión ya no se muestran con su nombre técnico', () => {
  assert.equal(describeAction('LoginSucceededEvent'), 'Inicio de sesión')
  assert.equal(describeAction('LoginFailedEvent'), 'Inicio de sesión fallido')
})

test('un evento desconocido se muestra tal cual en lugar de ocultarse', () => {
  assert.equal(describeAction('EventoNuevo'), 'EventoNuevo')
})

test('el resultado tiene un tono propio, no solo texto', () => {
  assert.equal(resultTone('success'), 'success')
  assert.equal(resultTone('rejected'), 'warning')
  assert.equal(resultTone('failed'), 'danger')
  assert.equal(resultTone(undefined), 'neutral')
})

test('el CSV lleva módulo, operación legible, resultado y mensaje', () => {
  const csv = toCsv([
    {
      createdAt: '2026-12-01T02:47:00.000Z',
      action: 'LoginSucceededEvent',
      operation: 'Inicio de sesión',
      module: 'autenticación',
      result: 'success',
      message: 'El usuario inició sesión correctamente.',
      userId: 'a3f1c2d4',
      ipAddress: null,
      metadata: {},
    },
  ])
  const [header, row] = csv.split(SALTO)
  for (const columna of ['Módulo', 'Operación', 'Resultado', 'Mensaje', 'Quién', 'Evento']) {
    assert.ok(header.includes(columna), `falta la columna ${columna}`)
  }
  assert.ok(row.includes('"autenticación"'))
  assert.ok(row.includes('"Inicio de sesión"'))
  assert.ok(row.includes('"success"'))
  // El tipo técnico se conserva para poder rastrear la fila.
  assert.ok(row.includes('"LoginSucceededEvent"'))
})

test('el CSV incluye el correo del actor junto al id', () => {
  const csv = toCsv([
    {
      createdAt: '2026-12-01T02:47:00.000Z',
      action: 'MessageSentEvent',
      userId: 'u-1',
      userEmail: 'ana@roomlink.test',
      ipAddress: null,
      metadata: {},
    },
  ])
  const [header, row] = csv.split(SALTO)
  assert.ok(header.includes('Correo'), 'falta la columna Correo')
  assert.ok(row.includes('"u-1"'))
  assert.ok(row.includes('"ana@roomlink.test"'))
})

test('una fila sin los campos nuevos no rompe el CSV', () => {
  const csv = toCsv([
    {
      createdAt: '2026-12-01T02:47:00.000Z',
      action: 'MessageSentEvent',
      userId: null,
      ipAddress: null,
      metadata: {},
    },
  ])
  const row = csv.split(SALTO)[1]
  // Cae al respaldo local y deja vacías las columnas que el servidor no mandó.
  assert.ok(row.includes('"Mensaje enviado"'))
})
