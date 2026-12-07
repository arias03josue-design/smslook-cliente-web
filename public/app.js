import { normalizeRecords, reconstructTrace } from './route.js'
import { loadSession, panelFetch, panelUrl } from './panel.js'

const form = document.querySelector('#query-form')
const submit = form.querySelector('button[type="submit"]')
const status = document.querySelector('#status')
const fitButton = document.querySelector('#fit-map')
const list = document.querySelector('#point-list')
const count = document.querySelector('#point-count')
const empty = document.querySelector('#records-empty')
const startLegend = document.querySelector('#start-legend')
const sampledLegend = document.querySelector('#sampled-legend')
const latestLegend = document.querySelector('#latest-legend')
const finishLegend = document.querySelector('#finish-legend')
const streetLegend = document.querySelector('#street-legend')
const directLegend = document.querySelector('#direct-legend')
const mapElement = document.querySelector('#map')
const leaflet = window.L
const localTime = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'short', timeStyle: 'medium',
})
const initialCenter = [-25.25, -57.54]
const colors = { start: '#14724a', sampled: '#f9fff9', latest: '#254eb3', finish: '#a53545' }
const params = new URLSearchParams(location.search)
const userId = params.get('userId')
const routeId = params.get('routeId')

const map = leaflet?.map(mapElement, { scrollWheelZoom: false, zoomControl: false })
const paths = map && leaflet.featureGroup().addTo(map)
const markers = map && leaflet.featureGroup().addTo(map)
if (map) {
  map.setView(initialCenter, 12)
  map.createPane('routeOutline').style.zIndex = '380'
  map.createPane('routeStroke').style.zIndex = '390'
  leaflet.control.zoom({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(map)
  leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map)
  map.attributionControl.addAttribution('<a href="https://routing.openstreetmap.de/about.html">OSRM / FOSSGIS</a>')
} else {
  mapElement.textContent = 'No se pudo cargar el mapa. Revisá tu conexión y recargá la página.'
}

function setStatus(message, error = false) {
  status.textContent = message
  status.classList.toggle('error', error)
}

function fitMap() {
  if (!map) return
  const bounds = markers.getBounds().extend(paths.getBounds())
  if (bounds.isValid()) map.fitBounds(bounds, { padding: [35, 35], maxZoom: 17 })
}

function updateVehicle(route, vehicle) {
  const plate = vehicle?.chapa || route?.chapa
  document.querySelector('#route-vehicle').textContent = plate || 'Chapa no informada'
  const model = document.querySelector('#route-vehicle-model')
  model.textContent = [vehicle?.marca, vehicle?.modelo, vehicle?.año].filter(Boolean).join(' ')
  model.hidden = !model.textContent
}

function updateRouteDetails(route, finished) {
  const name = route?.routeName || routeId
  document.querySelector('#route-title').textContent = name
  const identifier = document.querySelector('#route-identifier')
  identifier.textContent = 'ID de ruta: ' + routeId
  identifier.hidden = name === routeId
  document.querySelector('#route-driver').textContent = route?.nombre || route?.username || 'No informado'
  const account = document.querySelector('#route-account')
  account.textContent = route?.username ? `Usuario: ${route.username}` : ''
  account.hidden = !route?.nombre || route.nombre === route.username || !route.username
  document.querySelector('#route-state').textContent = finished ? 'Finalizada' : route?.status || 'Sin estado registrado'
  updateVehicle(route)
}

function renderPoints(points, finished = false) {
  paths?.clearLayers()
  markers?.clearLayers()
  list.replaceChildren()
  list.hidden = points.length === 0
  empty.hidden = points.length > 0
  count.hidden = points.length === 0
  count.textContent = points.length
  fitButton.hidden = !map || points.length === 0
  startLegend.hidden = points.length < 2
  sampledLegend.hidden = points.length < 3
  latestLegend.hidden = points.length === 0 || finished
  finishLegend.hidden = points.length === 0 || !finished
  streetLegend.hidden = directLegend.hidden = true

  const items = document.createDocumentFragment()
  points.forEach(({ latLng, time }, index) => {
    let kind = 'sampled'
    let label = `Punto ${index + 1}`
    if (index === points.length - 1) {
      kind = finished ? 'finish' : 'latest'
      label = finished ? 'Fin' : 'Último punto registrado'
    } else if (index === 0) {
      kind = 'start'
      label = 'Inicio'
    }

    const timestamp = localTime.format(time)
    const position = latLng.map(value => value.toFixed(6)).join(', ')
    const item = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.disabled = !map
    const dot = document.createElement('span')
    dot.className = `dot ${kind}`
    const details = document.createElement('span')
    const title = document.createElement('strong')
    title.textContent = label
    const date = document.createElement('time')
    date.dateTime = new Date(time).toISOString()
    date.textContent = timestamp
    details.append(title, date)
    button.append(dot, details)
    item.append(button)
    items.append(item)

    if (!map) return
    const popup = document.createElement('div')
    const popupTitle = document.createElement('strong')
    popupTitle.textContent = label
    popup.append(popupTitle, document.createElement('br'), `${timestamp} · ${position}`)
    const marker = leaflet.circleMarker(latLng, {
      radius: kind === 'sampled' ? 5 : 8,
      color: kind === 'sampled' ? '#246c51' : '#fff',
      fillColor: colors[kind],
      fillOpacity: 1,
      weight: 2,
    }).addTo(markers).bindPopup(popup)
    button.addEventListener('click', () => {
      map.panTo(latLng)
      marker.openPopup()
    })
  })
  list.append(items)
  fitMap()
}

function renderSegments(segments) {
  const styles = getComputedStyle(mapElement)
  const streetColor = styles.getPropertyValue('--route-street').trim()
  const directColor = styles.getPropertyValue('--route-direct').trim()
  for (const { kind, path } of segments) {
    const isStreet = kind === 'street'
    const legend = isStreet ? streetLegend : directLegend
    legend.hidden = false
    const weight = isStreet ? 7 : 5
    const stroke = { opacity: 1, interactive: false, dashArray: isStreet ? null : '8 10' }

    leaflet.polyline(path, {
      ...stroke, pane: 'routeOutline', color: '#fff', weight: weight + 4,
    }).addTo(paths)
    leaflet.polyline(path, {
      ...stroke, pane: 'routeStroke', color: isStreet ? streetColor : directColor, weight,
    }).addTo(paths)
  }
  fitMap()
}

async function loadRecords() {
  if (!userId || !routeId) {
    setStatus('Elegí un recorrido desde el listado de rutas.', true)
    submit.disabled = true
    return
  }
  submit.disabled = true
  renderPoints([])
  setStatus('Consultando las posiciones GPS…')
  let vehicleDetails
  try {
    const [records, routes] = await Promise.all([
      panelFetch(panelUrl('/api/coordinates', { userId, routeId })),
      panelFetch(panelUrl('/api/routes', { userId, routeId })),
    ])
    const route = routes.find(item => item.routeId === routeId && item.userId?.toLowerCase() === userId.toLowerCase())
    const finished = route?.status === 'Finalizada' || route?.status === 'Completado'
    updateRouteDetails(route, finished)
    if (route?.vehicleId) {
      vehicleDetails = panelFetch(`/api/vehicles/${encodeURIComponent(route.vehicleId)}`)
        .then(vehicle => updateVehicle(route, vehicle))
        .catch(() => {})
    }
    const { points, discarded } = normalizeRecords(records)
    renderPoints(points, finished)
    const suffix = discarded ? ` Se omitieron ${discarded} registros inválidos.` : ''
    if (points.length === 0) {
      setStatus('No se encontraron puntos válidos para esta ruta.' + suffix)
      return
    }
    if (!map || points.length === 1) {
      setStatus(`${points.length} ${points.length === 1 ? 'punto registrado' : 'puntos registrados'}.` + suffix)
      return
    }

    setStatus('Ajustando los puntos a calles y caminos…')
    const segments = await reconstructTrace(points)
    renderSegments(segments)
    const hasStreet = segments.some(segment => segment.kind === 'street')
    const hasDirect = segments.some(segment => segment.kind === 'direct')
    let result = 'Trayecto estimado a partir de los puntos GPS.'
    if (hasDirect) result = 'Los tramos sin ajuste a calles se muestran con línea discontinua.'
    if (!hasStreet) result = 'No se pudo ajustar el trayecto. Se muestran conexiones directas entre los puntos.'
    setStatus(result + suffix)
  } catch (error) {
    setStatus(error.message, true)
  } finally {
    await vehicleDetails
    submit.disabled = false
  }
}

form.addEventListener('submit', event => {
  event.preventDefault()
  loadRecords()
})

fitButton.addEventListener('click', fitMap)
if (routeId) document.querySelector('#route-title').textContent = `Ruta ${routeId}`
loadSession().catch(error => { document.querySelector('#account').textContent = error.message })
loadRecords()
