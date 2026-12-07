const batchSize = 50
let nextRequestAt = 0

export function normalizeRecords(records) {
  if (!Array.isArray(records)) throw new Error('Se esperaba una lista de posiciones GPS.')
  const points = []
  for (const record of records) {
    if (typeof record?.coordinate !== 'string' || typeof record.createdAt !== 'string') continue
    const parts = record.coordinate.split(',').map(part => part.trim())
    const [latitude, longitude] = parts.map(Number)
    const time = Date.parse(record.createdAt)
    if (parts.length !== 2 || parts.includes('') || !Number.isFinite(time)) continue
    if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) continue
    points.push({ latLng: [latitude, longitude], time })
  }
  points.sort((a, b) => a.time - b.time)
  return { points, discarded: records.length - points.length }
}

function matchUrl(points) {
  const coordinates = points.map(({ latLng: [lat, lng] }) => `${lng.toFixed(6)},${lat.toFixed(6)}`)
  const timestamps = points.map(({ time }) => Math.floor(time / 1000))
  const url = new URL(`https://routing.openstreetmap.de/routed-car/match/v1/driving/${coordinates.join(';')}`)
  url.search = new URLSearchParams({
    geometries: 'geojson',
    overview: 'full',
    gaps: 'ignore',
    radiuses: points.map(() => 18).join(';'),
  })
  if (timestamps.every(time => time >= 0)) url.searchParams.set('timestamps', timestamps.join(';'))
  return url
}

function segmentsFromMatch(points, result) {
  if (result.code !== 'Ok' || result.tracepoints?.length !== points.length || !Array.isArray(result.matchings)) {
    return [{ kind: 'direct', path: points.map(point => point.latLng) }]
  }

  const spanByMatch = new Map()
  result.tracepoints.forEach((tracepoint, index) => {
    if (!tracepoint) return
    const matchIndex = tracepoint.matchings_index
    const span = spanByMatch.get(matchIndex) ?? { start: index, end: index }
    span.end = index
    spanByMatch.set(matchIndex, span)
  })

  const segments = []
  let previousIndex = 0
  let previousLocation = points[0].latLng
  for (const [matchIndex, { start, end }] of spanByMatch) {
    const coordinates = result.matchings[matchIndex]?.geometry?.coordinates
    if (!Array.isArray(coordinates) || coordinates.length < 2 || end <= start || start < previousIndex) continue
    if (!coordinates.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite))) continue
    const path = coordinates.map(([lng, lat]) => [lat, lng])
    if (start > previousIndex) {
      const intermediate = points.slice(previousIndex + 1, start).map(point => point.latLng)
      segments.push({ kind: 'direct', path: [previousLocation, ...intermediate, path[0]] })
    }
    segments.push({ kind: 'street', path })
    previousIndex = end
    previousLocation = path.at(-1)
  }

  if (previousIndex < points.length - 1) {
    const remainder = points.slice(previousIndex + 1).map(point => point.latLng)
    segments.push({ kind: 'direct', path: [previousLocation, ...remainder] })
  }
  return segments
}

export async function reconstructTrace(points, request = fetch) {
  const segments = []
  for (let start = 0; start < points.length - 1; start += batchSize - 1) {
    const batch = points.slice(start, start + batchSize)
    try {
      const delay = nextRequestAt - Date.now()
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay))
      nextRequestAt = Date.now() + 1100
      const response = await request(matchUrl(batch), { signal: AbortSignal.timeout(9000) })
      if (!response.ok && response.status !== 400) throw new Error('OSRM no está disponible.')
      const result = await response.json()
      segments.push(...segmentsFromMatch(batch, result))
    } catch {
      segments.push({ kind: 'direct', path: points.slice(start).map(point => point.latLng) })
      break
    }
  }
  return segments
}
