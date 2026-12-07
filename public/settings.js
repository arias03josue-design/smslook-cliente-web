import { loadSession, panelFetch, showStatus } from './panel.js'

const path = '/api/settings/message-interval'
const form = document.querySelector('#message-settings-form')
const minutes = document.querySelector('#message-minutes')
const save = document.querySelector('#save-message-minutes')
const status = document.querySelector('#message-settings-status')

form.addEventListener('submit', async event => {
  event.preventDefault()
  const value = minutes.valueAsNumber
  save.disabled = minutes.disabled = true
  showStatus(status, '')
  try {
    await panelFetch(path, { method: 'PUT', body: { minutes: value } })
    showStatus(status, 'Intervalo guardado.')
  } catch (error) {
    showStatus(status, error.message, true)
  } finally {
    save.disabled = minutes.disabled = false
  }
})

async function initialize() {
  try {
    const [session, interval] = await Promise.all([loadSession(), panelFetch(path)])
    minutes.value = interval
    const canEdit = session.role === 'ADMINISTRADOR'
    minutes.disabled = !canEdit
    save.hidden = !canEdit
    showStatus(status, canEdit ? '' : 'Administración puede modificar el intervalo.')
  } catch (error) {
    showStatus(status, error.message, true)
  }
}

initialize()
