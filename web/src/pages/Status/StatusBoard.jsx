import { useEffect, useState } from 'react'
import Notice from '../../components/Notice/Notice.jsx'
import { asyncEffect } from '../../hooks/asyncEffect.js'
import {
  describeDay,
  formatDay,
  getStatusBoard,
  verdictOf,
} from '../Monitoring/monitoring.js'
import styles from './StatusBoard.module.css'

const SUFFIX = {
  ok: 'Ok',
  degradado: 'Degradado',
  fallo: 'Fallo',
  'sin-dato': 'SinDato',
}

/** Glifo del estado: el encode que no depende del color. */
const GLYPH = {
  ok: '✓',
  degradado: '!',
  fallo: '×',
  'sin-dato': '–',
}

const BANNER = {
  ok: 'Todos los módulos operativos',
  degradado: 'Algún módulo respondió fuera del umbral del SLA',
  fallo: 'Hay módulos con fallos',
  'sin-dato': 'Todavía sin mediciones',
}

const RANGES = [
  [30, '30 días'],
  [90, '90 días'],
]

function Legend() {
  return (
    <ul className={styles.legend}>
      {['ok', 'degradado', 'fallo', 'sin-dato'].map((verdict) => (
        <li className={styles.legendItem} key={verdict}>
          <span className={`${styles.swatch} ${styles[`day${SUFFIX[verdict]}`]}`} />
          {verdictOf(verdict).label}
        </li>
      ))}
    </ul>
  )
}

function ModuleRow({ module, onPick }) {
  const state = verdictOf(module.current)
  return (
    <div className={styles.row}>
      <div className={styles.rowHead}>
        <span className={styles.rowName}>{module.label}</span>
        <span className={styles.rowSlis}>
          {module.sliIds.length} indicador{module.sliIds.length === 1 ? '' : 'es'} del SLA
        </span>
      </div>
      <div
        aria-label={`Estado diario de ${module.label}`}
        className={styles.bar}
        role="group"
      >
        {module.days.map((day) => (
          <button
            aria-label={describeDay(day)}
            className={`${styles.day} ${styles[`day${SUFFIX[day.verdict]}`]}`}
            key={day.day}
            onClick={() => onPick({ module, day })}
            title={describeDay(day)}
            type="button"
          />
        ))}
      </div>
      <span className={`${styles.rowState} ${styles[`state${SUFFIX[module.current]}`]}`}>
        <span aria-hidden="true">{GLYPH[module.current]}</span>
        {state.label}
      </span>
    </div>
  )
}

function DayDetail({ picked, onClose }) {
  const { module, day } = picked
  return (
    <section className={styles.detail}>
      <h2 className={styles.detailTitle}>
        {module.label} · {formatDay(day.day)}
      </h2>
      <table className={styles.table}>
        <caption className="sr-only">
          Mediciones de {module.label} el {formatDay(day.day)}
        </caption>
        <thead>
          <tr>
            <th scope="col">Fuente</th>
            <th scope="col">Total</th>
            <th scope="col">Fuera de lo esperado</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Pruebas automáticas (F3)</td>
            <td>{day.tests.total}</td>
            <td>{day.tests.failed} fallidas</td>
          </tr>
          <tr>
            <td>Peticiones reales (F1)</td>
            <td>{day.requests.total}</td>
            <td>{day.requests.notGood} fuera de umbral</td>
          </tr>
          {module.key === 'PLAT' ? (
            <tr>
              <td>Sondeos de /ready (F2)</td>
              <td>{day.probes.total}</td>
              <td>{day.probes.down} caídos</td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <p className={styles.footnote}>
        Veredicto del día: <strong>{verdictOf(day.verdict).label}</strong>. Indicadores:{' '}
        {module.sliIds.join(', ')}.
      </p>
      <button onClick={onClose} type="button">
        Cerrar detalle
      </button>
    </section>
  )
}

/**
 * Página pública de estado. No pide sesión a propósito: cuando lo que está
 * caído es el inicio de sesión, una página de estado con login no sirve.
 */
export default function StatusBoard() {
  const [board, setBoard] = useState(null)
  const [days, setDays] = useState(90)
  const [source, setSource] = useState('all')
  const [picked, setPicked] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(
    () =>
      asyncEffect(async (isActive) => {
        setLoading(true)
        try {
          const data = await getStatusBoard({ days, source })
          if (isActive()) {
            setBoard(data)
            setError('')
          }
        } catch (cause) {
          if (isActive()) {
            setBoard(null)
            setError(cause instanceof Error ? cause.message : 'No se pudo cargar el estado.')
          }
        } finally {
          if (isActive()) setLoading(false)
        }
      }),
    [days, source],
  )

  const overall = verdictOf(board?.overall ?? 'sin-dato')
  const missingModules = board?.modules.filter((item) => item.current === 'sin-dato').length ?? 0
  const banner = board?.overall === 'ok' && missingModules > 0
    ? `Sin fallos en los módulos medidos · ${missingModules} sin datos`
    : BANNER[board?.overall ?? 'sin-dato']

  return (
    <main className={styles.page}>
      <header>
        <p className="eyebrow">ROOMLINK · ESTADO DEL SERVICIO</p>
        <h1 className={styles.bannerTitle}>Estado de los módulos</h1>
        <p className={styles.footnote}>
          Disponibilidad y funcionalidad por módulo del SLA, medidas con pruebas automáticas y
          sondeos. Días en hora de León (UTC-6). Esta página se publica aparte de la aplicación,
          así que sigue en pie cuando el servicio no responde.
        </p>
      </header>

      {error ? (
        <Notice role="alert" title="No se pudo consultar el monitoreo" tone="error">
          {error}
        </Notice>
      ) : null}

      {board ? (
        <div
          className={`${styles.banner} ${styles[`banner${SUFFIX[board.overall]}`] ?? ''}`}
          role="status"
        >
          <span
            aria-hidden="true"
            className={`${styles.bannerIcon} ${styles[`day${SUFFIX[board.overall]}`]}`}
          >
            {GLYPH[board.overall]}
          </span>
          <div>
            <p className={styles.bannerTitle}>{banner ?? overall.label}</p>
            <p className={styles.bannerNote}>
              {board.modules.length} módulos · ventana de {board.days} días ·{' '}
              {board.source === 'real' ? 'solo tráfico real' : 'incluye datos de demostración'}
            </p>
          </div>
        </div>
      ) : null}

      <div className={styles.controls}>
        <label>
          Ventana{' '}
          <select onChange={(event) => setDays(Number(event.target.value))} value={days}>
            {RANGES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            checked={source === 'real'}
            onChange={(event) => setSource(event.target.checked ? 'real' : 'all')}
            type="checkbox"
          />{' '}
          Solo tráfico real (excluye la demostración)
        </label>
        <Legend />
      </div>

      {loading && !board ? (
        <p className={styles.loading} role="status">
          Cargando el estado de los módulos…
        </p>
      ) : null}

      {board ? (
        <>
          <div className={styles.rows}>
            {board.modules.map((module) => (
              <ModuleRow key={module.key} module={module} onPick={setPicked} />
            ))}
          </div>
          <div className={styles.range}>
            <span>{formatDay(board.from)}</span>
            <span>{formatDay(board.to)}</span>
          </div>
        </>
      ) : null}

      {picked ? <DayDetail onClose={() => setPicked(null)} picked={picked} /> : null}

      <p className={styles.footnote}>
        Verde: todas las mediciones del día cumplieron. Ámbar con rayas: respondió pero fuera del
        umbral del indicador. Rojo: una prueba falló o un sondeo encontró el servicio caído. Gris:
        sin mediciones. Cada barra indica el día y el detalle al pasar el cursor o con el teclado.
      </p>
    </main>
  )
}
