import { useEffect, useState } from 'react'
import Badge from '../../components/Badge/Badge.jsx'
import Button from '../../components/Button/Button.jsx'
import Card from '../../components/Card/Card.jsx'
import Field from '../../components/Field/Field.jsx'
import Notice from '../../components/Notice/Notice.jsx'
import { asyncEffect } from '../../hooks/asyncEffect.js'
import { formatUtc6, getSchedule, updateSchedule } from './monitoring.js'
import styles from './Monitoring.module.css'

const STATUS_TONE = {
  ok: { tone: 'success', label: 'Última corrida correcta' },
  fallo: { tone: 'danger', label: 'Última corrida con fallos' },
  'en-curso': { tone: 'neutral', label: 'Corrida en curso' },
}

function TaskCard({ task, onSave, saving }) {
  const fixed = task.task === 'disponibilidad'
  // El estado arranca de la tarea y se resincroniza por `key` en el padre, no
  // con un efecto: así no hay un render en cascada al guardar.
  const [minutes, setMinutes] = useState(String(task.intervalMinutes))
  const [enabled, setEnabled] = useState(task.enabled)
  const [localError, setLocalError] = useState('')

  const dirty = Number(minutes) !== task.intervalMinutes || enabled !== task.enabled
  const status = task.lastStatus ? STATUS_TONE[task.lastStatus] : null

  function submit(event) {
    event.preventDefault()
    const value = Number(minutes)
    // Se valida aquí y también en el servidor: la UI avisa pronto, el servicio
    // es el que de verdad no deja salir del rango del SLA.
    if (!Number.isInteger(value) || value < task.minInterval || value > task.maxInterval) {
      setLocalError(
        `El intervalo debe ser un entero entre ${task.minInterval} y ${task.maxInterval} minutos.`,
      )
      return
    }
    setLocalError('')
    onSave(task.task, { intervalMinutes: value, enabled })
  }

  return (
    <Card className={styles.card}>
      <form onSubmit={submit}>
        <p className={styles.cardLabel}>{task.label}</p>
        <p className={styles.cardNote}>{task.description}</p>

        <Field
          htmlFor={`interval-${task.task}`}
          hint={fixed ? task.rationale : `Entre ${task.minInterval} y ${task.maxInterval} minutos. ${task.rationale}`}
          label="Cada cuántos minutos"
        >
          <input
            id={`interval-${task.task}`}
            disabled={fixed}
            max={task.maxInterval}
            min={task.minInterval}
            onChange={(event) => setMinutes(event.target.value)}
            step={1}
            type="number"
            value={minutes}
          />
        </Field>

        {fixed ? <p className={styles.cardNote}>Sondeo obligatorio del SLA: cada minuto.</p> : <label>
          <input
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            type="checkbox"
          />{' '}
          Programada
        </label>}

        {localError ? (
          <Notice role="alert" tone="error" title="Intervalo fuera de rango">
            {localError}
          </Notice>
        ) : null}

        <p className={styles.cardNote}>
          {task.lastRunAt ? `Última corrida: ${formatUtc6(task.lastRunAt)}` : 'Todavía sin correr'}
          {task.lastMessage ? ` — ${task.lastMessage}` : ''}
        </p>
        {status ? <Badge tone={status.tone}>{status.label}</Badge> : null}

        {!fixed ? <Button disabled={!dirty || saving} type="submit">
          {saving ? 'Guardando…' : 'Guardar intervalo'}
        </Button> : null}
      </form>
    </Card>
  )
}

/**
 * Configuración del programador: cada cuánto se lanzan los sondeos y las
 * suites. Los límites vienen del SLA y los impone el servicio.
 */
export default function ScheduleTab({ token }) {
  const [tasks, setTasks] = useState([])
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(
    () =>
      asyncEffect(async (isActive) => {
        setLoading(true)
        try {
          const data = await getSchedule(token)
          if (isActive()) {
            setTasks(data.tasks)
            setError('')
          }
        } catch (cause) {
          if (isActive()) {
            setError(cause instanceof Error ? cause.message : 'No se pudo cargar la configuración.')
          }
        } finally {
          if (isActive()) setLoading(false)
        }
      }),
    [token],
  )

  async function save(task, update) {
    setSaving(true)
    setSaved('')
    try {
      const data = await updateSchedule(task, update, token)
      setTasks(data.tasks)
      setError('')
      setSaved(`Intervalo de ${task} guardado en ${update.intervalMinutes} min.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar el intervalo.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <p className={styles.loading} role="status">
        Cargando la configuración del programador…
      </p>
    )
  }

  return (
    <div className={styles.cards}>
      {error ? (
        <Notice role="alert" tone="error" title="No se pudo guardar">
          {error}
        </Notice>
      ) : null}
      {saved ? (
        <Notice role="status" tone="success" title="Configuración guardada">
          {saved} El cambio aplica a partir de la revisión siguiente del programador.
        </Notice>
      ) : null}
      {tasks.map((task) => (
        <TaskCard
          key={`${task.task}-${task.intervalMinutes}-${task.enabled}`}
          onSave={save}
          saving={saving}
          task={task}
        />
      ))}
    </div>
  )
}
