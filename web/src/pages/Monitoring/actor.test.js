import assert from 'node:assert/strict'
import test from 'node:test'
import { describeActor } from './monitoring.js'

test('muestra rol e identificador corto, nunca el id completo', () => {
  const texto = describeActor({
    actorRole: 'host',
    actorId: 'a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  })
  assert.equal(texto, 'anfitrión · a3f1c2d4…')
  assert.ok(!texto.includes('0e1f2a3b4c5d'))
})

test('traduce los tres roles de la plataforma', () => {
  assert.match(describeActor({ actorRole: 'seeker', actorId: null }), /buscador/)
  assert.match(describeActor({ actorRole: 'host', actorId: null }), /anfitrión/)
  assert.match(describeActor({ actorRole: 'admin', actorId: null }), /administrador/)
})

test('sin rol ni identificador lo dice en palabras', () => {
  assert.equal(describeActor({ actorRole: null, actorId: null }), 'sin sesión')
  assert.equal(describeActor({}), 'sin sesión')
})

test('con identificador pero sin rol muestra el identificador', () => {
  assert.equal(describeActor({ actorRole: null, actorId: 'b7e2aa10-1111' }), 'b7e2aa10…')
})

test('un rol desconocido se muestra tal cual en lugar de ocultarse', () => {
  assert.match(describeActor({ actorRole: 'suite test', actorId: null }), /suite test/)
})

test('nunca deja escapar un correo', () => {
  const texto = describeActor({ actorRole: 'host', actorId: 'c1d2e3f4-aaaa-bbbb-cccc-dddddddddddd' })
  assert.ok(!texto.includes('@'))
})
