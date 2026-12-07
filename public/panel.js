export async function panelFetch(path, { method = 'GET', body } = {}) {
  const options = { method }
  if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' }
    options.body = JSON.stringify(body)
  }
  const response = await fetch(path, options)
  if (response.status === 204) return null
  const payload = await response.json().catch(() => null)
  if (response.status === 401) window.location.replace('/login')
  if (!response.ok) throw new Error(payload?.error ?? 'No se pudo completar la operación.')
  return payload
}

export function showStatus(element, message, isError = false) {
  element.textContent = message
  element.classList.toggle('error', isError)
  element.hidden = !message
}

export function panelUrl(path, query) {
  return `${path}?${new URLSearchParams(query)}`
}

export function showAccount(session) {
  const role = session.role === 'OFICINA' ? 'Oficina' : 'Administrador'
  document.querySelector('#account').textContent = (session.nombre ?? session.username) + ' · ' + role
}

export function loadSession() {
  const account = document.querySelector('#account')
  const logout = document.querySelector('#logout')
  logout.addEventListener('click', async () => {
    logout.disabled = true
    try {
      await panelFetch('/api/session', { method: 'DELETE' })
      window.location.replace('/login')
    } catch {
      logout.disabled = false
      account.textContent = 'No se pudo cerrar la sesión. Volvé a intentar.'
    }
  })
  return panelFetch('/api/session').then(session => {
    showAccount(session)
    return session
  })
}
