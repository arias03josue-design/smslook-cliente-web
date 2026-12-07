import { loadSession, panelFetch, showStatus } from './panel.js'

const intervalPath = '/api/settings/message-interval'
const phonePath = '/api/settings/message-phone'
const form = document.querySelector('#message-settings-form')
const minutes = document.querySelector('#message-minutes')
const save = document.querySelector('#save-message-minutes')
const status = document.querySelector('#message-settings-status')
const phoneForm = document.querySelector('#message-phone-form')
const phone = document.querySelector('#message-phone')
const savePhone = document.querySelector('#save-message-phone')
const phoneStatus = document.querySelector('#message-phone-status')

form.addEventListener('submit', async event => {
  event.preventDefault()
  const value = minutes.valueAsNumber
  save.disabled = minutes.disabled = true
  showStatus(status, '')
  try {
    await panelFetch(intervalPath, { method: 'PUT', body: { minutes: value } })
    showStatus(status, 'Intervalo guardado.')
  } catch (error) {
    showStatus(status, error.message, true)
  } finally {
    save.disabled = minutes.disabled = false
  }
})

phoneForm.addEventListener('submit', async event => {
  event.preventDefault()
  if (savePhone.hidden || savePhone.disabled) return
  const phoneNumber = phone.value.trim()
  savePhone.disabled = phone.disabled = true
  showStatus(phoneStatus, '')
  try {
    await panelFetch(phonePath, { method: 'PUT', body: { phoneNumber } })
    try {
      phone.value = await panelFetch(phonePath)
      showStatus(phoneStatus, 'Teléfono guardado.')
    } catch (error) {
      showStatus(phoneStatus, 'Teléfono guardado. ' + error.message, true)
    }
  } catch (error) {
    showStatus(phoneStatus, error.message, true)
  } finally {
    savePhone.disabled = phone.disabled = false
  }
})

async function loadInterval(canEdit) {
  try {
    minutes.value = await panelFetch(intervalPath)
    minutes.disabled = !canEdit
    save.hidden = !canEdit
    showStatus(status, canEdit ? '' : 'Administración puede modificar el intervalo.')
  } catch (error) {
    showStatus(status, error.message, true)
  }
}

async function loadPhone(canEdit) {
  try {
    const value = await panelFetch(phonePath)
    phone.value = value ?? ''
    phone.disabled = false
    phone.readOnly = !canEdit
    savePhone.hidden = !canEdit
    showStatus(phoneStatus, value === null ? 'Todavía no hay un teléfono configurado.' : '')
  } catch (error) {
    showStatus(phoneStatus, error.message, true)
  }
}

async function initialize() {
  try {
    const session = await loadSession()
    const canEdit = session.role === 'ADMINISTRADOR'
    await Promise.all([loadInterval(canEdit), loadPhone(canEdit)])
  } catch (error) {
    showStatus(status, error.message, true)
    showStatus(phoneStatus, error.message, true)
  }
}

initialize()
