import { apiFetch, apiRequest } from '../../services/api.js'

const BASE = '/api/v1/admin/monitoring'

/** Mes de León (UTC-6), no el mes del navegador del administrador. */
export function currentMonth() {
  return new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString().slice(0, 7)
}

export function monthBounds(month) {
  if (!/^\d{4}-\d{2}$/.test(month ?? '')) return { from: '', to: '' }
  const [year, value] = month.split('-').map(Number)
  const last = new Date(Date.UTC(year, value, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` }
}

export function monthLabel(month) {
  if (!/^\d{4}-\d{2}$/.test(month ?? '')) return 'Mes no válido'
  return new Intl.DateTimeFormat('es-MX', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T12:00:00.000Z`))
}

function query(params) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

export function getSummary(month, token) {
  return apiRequest(`${BASE}/summary${query({ month })}`, { token })
}

export function getTestRuns({ cursor, limit = 10 }, token) {
  return apiRequest(`${BASE}/tests/runs${query({ cursor, limit })}`, { token })
}

export function getTestRun(id, token) {
  return apiRequest(`${BASE}/tests/runs/${encodeURIComponent(id)}`, { token })
}

export function getTestSuites(token) {
  return apiRequest(`${BASE}/tests/suites`, { token })
}

export function runTestSuite(suite, token) {
  return apiRequest(`${BASE}/tests/run`, {
    method: 'POST',
    token,
    body: JSON.stringify({ suite }),
  })
}

export function getLogbook({ month, from, to, module, type, status, inSli, includeExcluded, scope, requestId, cursor, limit = 50 }, token) {
  return apiRequest(
    `${BASE}/logbook${query({
      month,
      from,
      to,
      module,
      type,
      status: status === 'success' || status === 'error' ? status : undefined,
      inSli: inSli ? 'true' : undefined,
      includeExcluded: includeExcluded ? 'true' : undefined,
      scope,
      requestId,
      cursor,
      limit,
    })}`,
    { token },
  )
}

export async function downloadRequestsCsv(month, token) {
  const response = await apiFetch(`${BASE}/export/requests.csv${query({ month })}`, {
    token,
    accept: 'text/csv',
  })
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = `solicitudes-${month}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

export async function downloadActivityCsv(month, token) {
  const response = await apiFetch(`${BASE}/export/activity.csv${query({ month })}`, {
    token,
    accept: 'text/csv',
  })
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = `actividad-${month}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

/** Tablero por módulo y día. Público: la página de estado no pide sesión. */
export function getStatusBoard({ days = 90, source = 'all' } = {}) {
  return apiRequest(`/api/v1/status/board${query({ days, source })}`)
}

/** Límites de intervalo del SLA. Públicos, para validar antes de pedir. */
export function getScheduleLimits() {
  return apiRequest('/api/v1/status/schedule/limits')
}

export function getSchedule(token) {
  return apiRequest(`${BASE}/schedule`, { token })
}

export function updateSchedule(task, { intervalMinutes, enabled }, token) {
  return apiRequest(`${BASE}/schedule/${encodeURIComponent(task)}`, {
    method: 'PUT',
    token,
    body: JSON.stringify({ intervalMinutes, enabled }),
  })
}

export const VERDICTS = {
  ok: { label: 'Operativo', tone: 'success', short: 'cumplió' },
  degradado: { label: 'Degradado', tone: 'warning', short: 'fuera de umbral' },
  fallo: { label: 'Con fallos', tone: 'danger', short: 'falló' },
  'sin-dato': { label: 'Sin datos', tone: 'neutral', short: 'sin mediciones' },
}

export function verdictOf(verdict) {
  return VERDICTS[verdict] ?? VERDICTS['sin-dato']
}

/** Día `YYYY-MM-DD` ya en hora de León; se muestra sin volver a desplazarlo. */
export function formatDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '')) return 'Fecha no disponible'
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00.000Z`))
}

/**
 * Frase para el tooltip de un día. Dice qué se midió y cómo salió, para que el
 * veredicto no dependa solo del color de la barra.
 */
export function describeDay(day) {
  const parts = []
  if (day.tests.total > 0) {
    parts.push(`${day.tests.total - day.tests.failed}/${day.tests.total} pruebas pasaron`)
  }
  if (day.requests.total > 0) {
    parts.push(`${day.requests.total} peticiones, ${day.requests.notGood} fuera de umbral`)
  }
  if (day.probes.total > 0) {
    parts.push(`${day.probes.total} sondeos, ${day.probes.down} caídos`)
  }
  const detail = parts.length > 0 ? parts.join(' · ') : 'sin mediciones ese día'
  return `${formatDay(day.day)}: ${verdictOf(day.verdict).label} — ${detail}`
}

export function formatDuration(ms) {
  return ms === null || ms === undefined ? 'sin dato' : `${Math.round(ms)} ms`
}

/** La bitácora ya entrega la fecha convertida a UTC-6; se muestra sin volver a desplazarla. */
export function formatLocal(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Fecha no disponible'
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: 'UTC',
  }).format(date)
}

/** Las corridas de pruebas llegan en UTC; se desplazan a UTC-6 antes de mostrarlas. */
export function formatUtc6(iso) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Fecha no disponible'
  const local = new Date(date.getTime() - 6 * 60 * 60 * 1000)
  return new Intl.DateTimeFormat('es-MX', {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: 'UTC',
  }).format(local)
}

/**
 * "Quién" en una sola frase: rol y un fragmento del identificador de sesión.
 * Nunca hay nombre ni correo — la base de monitoreo no los guarda.
 */
export function describeActor({ actorRole, actorId }) {
  const rol = ROLE_LABELS[actorRole] ?? actorRole ?? null
  const corto = actorId ? `${actorId.slice(0, 8)}…` : null
  if (rol && corto) return `${rol} · ${corto}`
  if (rol) return rol
  if (corto) return corto
  return 'sin sesión'
}

const ROLE_LABELS = {
  seeker: 'buscador',
  host: 'anfitrión',
  admin: 'administrador',
}

export const EVENT_TYPES = [
  ['request', 'Petición API'],
  ['business', 'Operación de negocio'],
  ['probe', 'Sondeo /ready'],
  ['test', 'Prueba automática'],
  ['incident', 'Incidente'],
  ['backup', 'Respaldo'],
]
