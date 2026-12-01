import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Button from '../../components/Button/Button.jsx'
import Field from '../../components/Field/Field.jsx'
import PageHeader from '../../components/PageHeader/PageHeader.jsx'
import { useAuth } from '../../hooks/useAuth.js'
import LogbookTab from './LogbookTab.jsx'
import ScheduleTab from './ScheduleTab.jsx'
import SummaryTab from './SummaryTab.jsx'
import TestsTab from './TestsTab.jsx'
import { currentMonth } from './monitoring.js'
import styles from './Monitoring.module.css'

const STATUS_TABS = [
  ['summary', 'Resumen'],
  ['tests', 'Pruebas'],
  ['logbook', 'Bitácora'],
  ['schedule', 'Programación'],
]

const ADMIN_TABS = STATUS_TABS.filter(([id]) => id === 'summary' || id === 'logbook')

export default function Monitoring({ tokenOverride, statusPanel = false }) {
  const tabs = statusPanel ? STATUS_TABS : ADMIN_TABS
  const { session } = useAuth()
  const [month, setMonth] = useState(currentMonth)
  // La pestaña vive en la URL para poder enlazar o guardar una vista concreta
  // (?tab=logbook, ?tab=tests). Un valor desconocido cae en el resumen.
  const [searchParams, setSearchParams] = useSearchParams()
  const pedida = searchParams.get('tab')
  const tab = tabs.some(([id]) => id === pedida) ? pedida : 'summary'

  function setTab(id) {
    const siguiente = new URLSearchParams(searchParams)
    siguiente.set('tab', id)
    setSearchParams(siguiente, { replace: true })
  }

  const [reload, setReload] = useState(0)
  const tabRefs = useRef([])

  function move(index, event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? tabs.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length
    setTab(tabs[next][0])
    tabRefs.current[next]?.focus()
  }

  const token = tokenOverride ?? session?.token ?? ''

  return (
    <section className={styles.page}>
      <PageHeader
        actions={
          <>
            <Field className={styles.monthField} htmlFor="monitor-month" label="Mes (UTC-6)">
              <input
                id="monitor-month"
                onChange={(event) => setMonth(event.target.value || currentMonth())}
                type="month"
                value={month}
              />
            </Field>
            <Button onClick={() => setReload((value) => value + 1)} variant="secondary">
              Actualizar
            </Button>
          </>
        }
        description={statusPanel ? "Exportación mensual, pruebas automáticas, bitácora y programación." : "Consulta la bitácora y descarga los registros del mes."}
        eyebrow="ROOMLINK · ADMINISTRACIÓN"
        title="Monitoreo"
      />

      <div aria-label="Secciones de monitoreo" className={styles.tabs} role="tablist">
        {tabs.map(([id, label], index) => (
          <button
            aria-controls={`monitor-panel-${id}`}
            aria-selected={tab === id}
            className={styles.tab}
            id={`monitor-tab-${id}`}
            key={id}
            onClick={() => setTab(id)}
            onKeyDown={(event) => move(index, event)}
            ref={(element) => { tabRefs.current[index] = element }}
            role="tab"
            tabIndex={tab === id ? 0 : -1}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      <div
        aria-labelledby={`monitor-tab-${tab}`}
        className={styles.panel}
        id={`monitor-panel-${tab}`}
        role="tabpanel"
      >
        {tab === 'summary' ? <SummaryTab statusPanel={statusPanel} key={`${month}-${reload}`} month={month} token={token} /> : null}
        {tab === 'tests' ? <TestsTab key={reload} token={token} /> : null}
        {tab === 'logbook' ? <LogbookTab key={`${month}-${reload}`} month={month} token={token} /> : null}
        {tab === 'schedule' ? <ScheduleTab key={reload} token={token} /> : null}
      </div>
    </section>
  )
}
