import { useState } from 'react'
import Button from '../../components/Button/Button.jsx'
import Card from '../../components/Card/Card.jsx'
import Notice from '../../components/Notice/Notice.jsx'
import { downloadRequestsCsv, monthLabel } from './monitoring.js'
import styles from './Monitoring.module.css'

/**
 * Exporte del mes.
 *
 * Antes esta pestaña mostraba tarjetas con disponibilidad, SLO cumplidos y
 * transacciones. Esas cifras salen de `mon_slo_compliance`, que solo se llena
 * con el cierre mensual (`monitor:monthly`), así que durante el mes en curso
 * aparecían casi todas en "sin dato" y confundían más de lo que informaban.
 * El estado al día se ve en la página pública; aquí queda lo que sí sirve
 * siempre: bajarse los datos crudos.
 */
export default function SummaryTab({ month, token }) {
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function download() {
    setDownloading(true)
    setError('')
    setDone(false)
    try {
      await downloadRequestsCsv(month, token)
      setDone(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo exportar el CSV.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className={styles.stack}>
      <Card className={styles.exportCard}>
        <div>
          <h2 className={styles.sectionTitle}>Exporte de {monthLabel(month)}</h2>
          <p className={styles.cardNote}>
            CSV con fecha, patrón de ruta, estatus, duración, rol e indicador de cada petición
            registrada. Sin correos, tokens ni URLs con identificadores.
          </p>
        </div>
        <Button loading={downloading} onClick={download} variant="secondary">
          Descargar solicitudes (CSV)
        </Button>
      </Card>

      {error ? (
        <Notice role="alert" tone="error" title="No se pudo exportar">
          {error}
        </Notice>
      ) : null}
      {done && !error ? (
        <Notice role="status" tone="success" title="Exporte generado">
          Se descargó el CSV de {monthLabel(month)}.
        </Notice>
      ) : null}

      <Notice tone="info" title="¿Dónde veo el estado al día?">
        La disponibilidad y la funcionalidad por módulo, con su histórico diario, están en la{' '}
        <a href="/estado">página pública de estado</a>. El detalle de cada corrida está en{' '}
        <strong>Pruebas</strong> y cada evento en <strong>Bitácora</strong>.
      </Notice>
    </div>
  )
}
