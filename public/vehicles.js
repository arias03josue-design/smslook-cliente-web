import { loadSession, panelFetch, showStatus } from './panel.js'

const status = document.querySelector('#vehicle-status')
const add = document.querySelector('#add-vehicle')
const table = document.querySelector('#vehicle-table')
const rows = document.querySelector('#vehicle-list')
const actions = document.querySelector('#vehicle-actions')
const dialog = document.querySelector('#vehicle-dialog')
const title = document.querySelector('#vehicle-dialog-title')
const form = document.querySelector('#vehicle-form')
const formStatus = document.querySelector('#vehicle-form-status')
const save = document.querySelector('#save-vehicle')
const cancel = document.querySelector('#cancel-vehicle')

let canEdit = false
let editingId = null

form.elements['año'].max = new Date().getUTCFullYear() + 1

function action(label, callback) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'fit'
  button.textContent = label
  button.addEventListener('click', callback)
  return button
}

async function loadVehicles() {
  const vehicles = await panelFetch('/api/vehicles')
  const items = document.createDocumentFragment()
  for (const vehicle of vehicles) {
    const row = document.createElement('tr')
    for (const key of ['chapa', 'marca', 'modelo', 'año']) row.insertCell().textContent = vehicle[key]
    if (canEdit) {
      const controls = document.createElement('div')
      controls.className = 'row-actions'
      controls.append(action('Editar', () => openDialog(vehicle)),
        action('Eliminar', event => deleteVehicle(vehicle, event.currentTarget)))
      row.insertCell().append(controls)
    }
    items.append(row)
  }
  rows.replaceChildren(items)
  table.hidden = vehicles.length === 0
  showStatus(status, vehicles.length ? '' : 'Todavía no hay vehículos registrados.')
}

function openDialog(vehicle) {
  form.reset()
  editingId = vehicle?.id ?? null
  title.textContent = vehicle ? 'Editar vehículo' : 'Agregar vehículo'
  if (vehicle) {
    for (const key of ['chapa', 'marca', 'modelo', 'año']) form.elements[key].value = vehicle[key]
  }
  showStatus(formStatus, '')
  dialog.showModal()
}

async function deleteVehicle(vehicle, button) {
  if (!window.confirm('¿Eliminar el vehículo ' + vehicle.chapa + '?')) return
  button.disabled = true
  try {
    await panelFetch('/api/vehicles/' + encodeURIComponent(vehicle.id), { method: 'DELETE' })
    await loadVehicles()
    showStatus(status, 'Vehículo eliminado.')
  } catch (error) {
    showStatus(status, error.message, true)
    button.disabled = false
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault()
  save.disabled = cancel.disabled = true
  const body = Object.fromEntries(new FormData(form))
  body['año'] = Number(body['año'])
  const url = editingId ? '/api/vehicles/' + encodeURIComponent(editingId) : '/api/vehicles'
  try {
    await panelFetch(url, { method: editingId ? 'PUT' : 'POST', body })
  } catch (error) {
    showStatus(formStatus, error.message, true)
    return
  } finally {
    save.disabled = cancel.disabled = false
  }
  dialog.close()
  try {
    await loadVehicles()
    showStatus(status, 'Vehículo guardado.')
  } catch (error) {
    showStatus(status, error.message, true)
  }
})

dialog.addEventListener('cancel', event => { if (save.disabled) event.preventDefault() })
cancel.addEventListener('click', () => dialog.close())
add.addEventListener('click', () => openDialog())

async function initialize() {
  try {
    canEdit = (await loadSession()).role === 'ADMINISTRADOR'
    add.hidden = actions.hidden = !canEdit
    await loadVehicles()
  } catch (error) {
    showStatus(status, error.message, true)
  }
}

initialize()
