import { loadSession, panelFetch, panelUrl, showStatus } from './panel.js'

const filterUser = document.querySelector('#filter-user')
const filterRoute = document.querySelector('#filter-route')
const table = document.querySelector('#route-table')
const rows = document.querySelector('#route-list')
const status = document.querySelector('#routes-status')
const dateFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' })
const start = document.querySelector('#start-route')
const dialog = document.querySelector('#route-dialog')
const startForm = document.querySelector('#route-start-form')
const formStatus = document.querySelector('#route-form-status')
const save = document.querySelector('#route-save')
const cancel = document.querySelector('#route-cancel')
const nameDialog = document.querySelector('#route-name-dialog')
const nameForm = document.querySelector('#route-name-form')
const nameStatus = document.querySelector('#route-name-status')
const nameSave = document.querySelector('#route-name-save')
const nameCancel = document.querySelector('#route-name-cancel')
let routes = []
let editingRoute

function renderRoutes() {
  const query = filterRoute.value.trim().toLocaleLowerCase('es')
  const visible = routes.filter(route => (!filterUser.value || filterUser.value === route.userId) &&
    [route.routeName, route.routeId].some(value => value?.toLocaleLowerCase('es').includes(query)))
  const items = document.createDocumentFragment()
  for (const route of visible) {
    const row = document.createElement('tr')
    const time = Date.parse(route.updatedAt)
    for (const value of [route.routeName ?? route.routeId, route.routeId, route.nombre ?? route.username, route.chapa ?? '—', route.status,
      Number.isFinite(time) ? dateFormat.format(time) : '—', route.pointCount]) {
      row.insertCell().textContent = value
    }
    const link = document.createElement('a')
    link.className = 'table-link'
    link.href = panelUrl('/recorrido', { userId: route.userId, routeId: route.routeId })
    link.textContent = 'Ver recorrido'
    const actions = document.createElement('div')
    actions.className = 'row-actions'
    actions.append(link)
    if (route.isRegistered) {
      const rename = document.createElement('button')
      rename.type = 'button'
      rename.className = 'fit'
      rename.textContent = 'Cambiar nombre'
      rename.addEventListener('click', () => {
        editingRoute = route
        nameForm.elements.routeName.value = route.routeName ?? route.routeId
        showStatus(nameStatus, '')
        nameDialog.showModal()
      })
      actions.append(rename)
    }
    if (route.status === 'En progreso') {
      const close = document.createElement('button')
      close.type = 'button'
      close.className = 'fit'
      close.textContent = 'Finalizar'
      close.addEventListener('click', () => finishRoute(route, close))
      actions.append(close)
    }
    row.insertCell().append(actions)
    items.append(row)
  }
  rows.replaceChildren(items)
  table.hidden = visible.length === 0
  showStatus(status, visible.length ? '' : 'No hay rutas con estos filtros.')
}

async function loadRoutes(selected = filterUser.value) {
  routes = await panelFetch('/api/routes')
  const drivers = new Map(routes.map(({ userId, nombre, username }) => [userId, nombre ?? username]))
  if (selected && !drivers.has(selected)) drivers.set(selected, 'Chofer seleccionado')
  filterUser.replaceChildren(new Option('Todos los choferes', ''))
  for (const [id, nombre] of [...drivers].sort((a, b) => a[1].localeCompare(b[1], 'es'))) {
    filterUser.add(new Option(nombre, id))
  }
  if (selected) filterUser.value = selected
  renderRoutes()
}

async function finishRoute(route, button) {
  if (!window.confirm('¿Finalizar la ruta ' + (route.routeName ?? route.routeId) + '?')) return
  button.disabled = true
  try {
    await panelFetch('/api/routes', { method: 'PUT', body: {
      routeId: route.routeId, userId: route.userId, status: 'Completado',
    } })
    await loadRoutes()
    showStatus(status, 'Ruta finalizada.')
  } catch (error) {
    showStatus(status, error.message, true)
    button.disabled = false
  }
}

start.addEventListener('click', async () => {
  start.disabled = true
  try {
    const [users, vehicles, currentRoutes] = await Promise.all([
      panelFetch('/api/users'), panelFetch('/api/vehicles'), panelFetch('/api/routes'),
    ])
    const drivers = users.filter(user => user.roles.includes('CHOFER'))
    const occupied = new Set(currentRoutes.filter(route => route.status === 'En progreso').map(route => route.vehicleId))
    const available = vehicles.filter(vehicle => !occupied.has(vehicle.id))
    startForm.reset()
    const driverSelect = startForm.elements.userId
    const vehicleSelect = startForm.elements.vehicleId
    driverSelect.replaceChildren(new Option('Seleccioná un chofer', ''),
      ...drivers.map(driver => {
        const nombre = driver.nombre && driver.nombre !== driver.username
          ? driver.nombre + ' (' + driver.username + ')'
          : driver.username
        return new Option(nombre, driver.id)
      }))
    if (drivers.some(driver => driver.id === filterUser.value)) driverSelect.value = filterUser.value
    vehicleSelect.replaceChildren(new Option('Seleccioná un vehículo', ''),
      ...available.map(vehicle => new Option(vehicle.chapa + ' · ' + vehicle.marca + ' ' + vehicle.modelo, vehicle.id)))
    save.disabled = !drivers.length || !available.length
    showStatus(formStatus, !drivers.length ? 'No hay choferes registrados.' : !available.length ? 'No hay vehículos disponibles.' : '')
    dialog.showModal()
  } catch (error) {
    showStatus(status, error.message, true)
  } finally {
    start.disabled = false
  }
})

startForm.addEventListener('submit', async event => {
  event.preventDefault()
  save.disabled = cancel.disabled = true
  const body = Object.fromEntries(new FormData(startForm))
  try {
    await panelFetch('/api/routes', { method: 'PUT', body: { ...body, status: 'Activo' } })
  } catch (error) {
    showStatus(formStatus, error.message, true)
    return
  } finally {
    save.disabled = cancel.disabled = false
  }
  dialog.close()
  try {
    await loadRoutes()
    showStatus(status, 'Ruta en progreso.')
  } catch (error) {
    showStatus(status, error.message, true)
  }
})

dialog.addEventListener('cancel', event => { if (cancel.disabled) event.preventDefault() })
cancel.addEventListener('click', () => dialog.close())

nameForm.addEventListener('submit', async event => {
  event.preventDefault()
  nameSave.disabled = nameCancel.disabled = true
  const { userId, routeId } = editingRoute
  const routeName = nameForm.elements.routeName.value
  try {
    await panelFetch('/api/routes/name', { method: 'PUT', body: { userId, routeId, routeName } })
  } catch (error) {
    showStatus(nameStatus, error.message, true)
    return
  } finally {
    nameSave.disabled = nameCancel.disabled = false
  }
  nameDialog.close()
  try {
    await loadRoutes()
    showStatus(status, 'Nombre de ruta actualizado.')
  } catch (error) {
    showStatus(status, error.message, true)
  }
})

nameDialog.addEventListener('cancel', event => { if (nameSave.disabled) event.preventDefault() })
nameCancel.addEventListener('click', () => nameDialog.close())

async function initialize() {
  try {
    await Promise.all([loadSession(), loadRoutes(new URLSearchParams(location.search).get('userId') ?? '')])
    filterUser.disabled = filterRoute.disabled = start.disabled = false
  } catch (error) {
    showStatus(status, error.message, true)
  }
}

filterUser.addEventListener('change', renderRoutes)
filterRoute.addEventListener('input', renderRoutes)
initialize()
