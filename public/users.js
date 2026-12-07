import { loadSession, panelFetch, panelUrl, showAccount, showStatus } from './panel.js'

const labels = { ADMINISTRADOR: 'Administrador', OFICINA: 'Oficina', CHOFER: 'Chofer' }
const filter = document.querySelector('#filter-name')
const create = document.querySelector('#create-user')
const table = document.querySelector('#users-table')
const rows = document.querySelector('#users-list')
const status = document.querySelector('#users-status')
const dialog = document.querySelector('#user-dialog')
const dialogTitle = document.querySelector('#dialog-title')
const dialogUser = document.querySelector('#dialog-user')
const dialogStatus = document.querySelector('#dialog-status')
const form = document.querySelector('#user-form')
const save = document.querySelector('#save-user')
const cancel = document.querySelector('#cancel-dialog')
let session
let users = []
let operation

function actionButton(text, onClick) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'fit'
  button.textContent = text
  button.addEventListener('click', onClick)
  return button
}

function renderUsers() {
  const query = filter.value.trim().toLocaleLowerCase('es')
  const visible = users.filter(user => [user.nombre, user.username].some(value => value?.toLocaleLowerCase('es').includes(query)))
  const items = document.createDocumentFragment()
  for (const user of visible) {
    const row = document.createElement('tr')
    row.insertCell().textContent = user.nombre ?? user.username
    row.insertCell().textContent = user.username
    row.insertCell().textContent = user.roles.map(role => labels[role] ?? role).join(', ') || 'Sin rol'
    const actions = document.createElement('div')
    actions.className = 'row-actions'
    const routes = document.createElement('a')
    routes.className = 'table-link'
    routes.href = panelUrl('/rutas', { userId: user.id })
    routes.textContent = 'Ver rutas'
    actions.append(routes, actionButton('Cambiar contraseña', () => openDialog('password', user)))
    if (session.role === 'ADMINISTRADOR') {
      actions.append(actionButton('Cambiar nombre', () => openDialog('nombre', user)),
        actionButton('Cambiar rol', () => openDialog('role', user)))
    }
    row.insertCell().append(actions)
    items.append(row)
  }
  rows.replaceChildren(items)
  table.hidden = visible.length === 0
  showStatus(status, visible.length ? '' : 'No hay usuarios con este filtro.')
}

function openDialog(type, user = null) {
  operation = { type, user }
  form.reset()
  dialogTitle.textContent = { create: 'Crear usuario', nombre: 'Cambiar nombre', password: 'Cambiar contraseña', role: 'Cambiar rol' }[type]
  dialogUser.textContent = user?.nombre ?? user?.username ?? ''
  dialogUser.hidden = !user
  showStatus(dialogStatus, '')
  for (const field of form.querySelectorAll('[data-field]')) {
    const name = field.dataset.field
    const active = type === 'create' || type === name
    field.hidden = !active
    form.elements[name].disabled = !active
    form.elements[name].required = active
  }
  if (type === 'nombre') form.elements.nombre.value = user.nombre ?? user.username
  if (type === 'role') form.elements.role.value = user.roles[0] ?? ''
  dialog.showModal()
}

async function loadUsers() {
  users = await panelFetch('/api/users')
  renderUsers()
}

form.addEventListener('submit', async event => {
  event.preventDefault()
  save.disabled = cancel.disabled = true
  showStatus(dialogStatus, '')
  const { type, user } = operation
  const body = Object.fromEntries(new FormData(form))
  try {
    if (type === 'create') {
      await panelFetch('/api/users', { method: 'POST', body })
    } else {
      await panelFetch(`/api/users/${encodeURIComponent(user.id)}/${type}`, { method: 'PUT', body })
    }
  } catch (error) {
    showStatus(dialogStatus, error.message, true)
    return
  } finally {
    save.disabled = cancel.disabled = false
  }

  form.reset()
  dialog.close()
  if (user?.id === session.id && (type === 'password' || (type === 'role' && body.role !== session.role))) {
    await panelFetch('/api/session', { method: 'DELETE' }).catch(() => {})
    window.location.replace('/login')
    return
  }
  if (user?.id === session.id && type === 'nombre') {
    session.nombre = body.nombre.trim()
    showAccount(session)
  }
  try {
    await loadUsers()
    showStatus(status, { create: 'Usuario creado.', nombre: 'Nombre actualizado.', password: 'Contraseña actualizada.', role: 'Rol actualizado.' }[type])
  } catch (error) {
    showStatus(status, error.message, true)
  }
})

dialog.addEventListener('cancel', event => { if (save.disabled) event.preventDefault() })
dialog.addEventListener('close', () => form.reset())
cancel.addEventListener('click', () => dialog.close())
create.addEventListener('click', () => openDialog('create'))
filter.addEventListener('input', renderUsers)

async function initialize() {
  try {
    session = await loadSession()
    create.hidden = session.role !== 'ADMINISTRADOR'
    if (session.role === 'OFICINA') {
      document.querySelector('#users-title').textContent = 'Choferes'
      document.querySelector('#users-description').textContent = 'Consultá las rutas de choferes y actualizá sus contraseñas.'
    }
    await loadUsers()
    filter.disabled = false
  } catch (error) {
    showStatus(status, error.message, true)
  }
}

initialize()
