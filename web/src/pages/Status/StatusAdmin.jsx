import { useState } from 'react'
import Button from '../../components/Button/Button.jsx'
import Card from '../../components/Card/Card.jsx'
import Field from '../../components/Field/Field.jsx'
import Notice from '../../components/Notice/Notice.jsx'
import Monitoring from '../Monitoring/Monitoring.jsx'
import styles from './StatusBoard.module.css'

const STORAGE_KEY = 'roomlink.monitor.token'

/** Solo en sessionStorage: se va al cerrar la pestaña y nunca toca el disco. */
function readToken() {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

function writeToken(value) {
  try {
    if (value) window.sessionStorage.setItem(STORAGE_KEY, value)
    else window.sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Un navegador sin almacenamiento solo pierde la comodidad de recordarlo.
  }
}

/**
 * Panel de monitoreo del despliegue de estado.
 *
 * Abre con el token de monitoreo en vez de una sesión de administrador: la
 * base `roomlink` vive en la otra VM y puede estar caída, que es justo cuando
 * hace falta entrar aquí. Sin token el guard responde 401, así que el campo no
 * se puede omitir.
 */
export default function StatusAdmin() {
  const [token, setToken] = useState(readToken)
  const [draft, setDraft] = useState('')

  function submit(event) {
    event.preventDefault()
    const value = draft.trim()
    if (!value) return
    writeToken(value)
    setToken(value)
    setDraft('')
  }

  function signOut() {
    writeToken('')
    setToken('')
  }

  if (!token) {
    return (
      <main className={styles.page}>
        <header>
          <p className="eyebrow">ROOMLINK · ESTADO DEL SERVICIO</p>
          <h1 className={styles.bannerTitle}>Panel de monitoreo</h1>
        </header>
        <Card className={styles.detail}>
          <form onSubmit={submit}>
            <Field
              htmlFor="monitor-token"
              hint="Es el token de monitoreo del despliegue de estado, no tu contraseña de RoomLink. Queda solo en esta pestaña."
              label="Token de monitoreo"
            >
              <input
                autoComplete="off"
                id="monitor-token"
                onChange={(event) => setDraft(event.target.value)}
                type="password"
                value={draft}
              />
            </Field>
            <Button disabled={!draft.trim()} type="submit">
              Entrar al panel
            </Button>
          </form>
        </Card>
        <Notice tone="info" title="¿Por qué un token y no tu cuenta?">
          Este panel se despliega aparte de la aplicación. Si pidiera iniciar sesión, dejaría de
          abrirse justo cuando la aplicación está caída. Para ver el estado sin token, usa la{' '}
          <a href="/estado">página pública de estado</a>.
        </Notice>
      </main>
    )
  }

  return (
    <main className={styles.page}>
      <div className={styles.controls}>
        <a href="/estado">← Página pública de estado</a>
        <Button className={styles.signOut} onClick={signOut} variant="secondary">
          Olvidar token
        </Button>
      </div>
      <Monitoring statusPanel tokenOverride={token} />
    </main>
  )
}
