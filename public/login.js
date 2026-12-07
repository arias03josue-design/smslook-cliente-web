const form = document.querySelector('#login-form')
const button = form.querySelector('button[type="submit"]')
const status = document.querySelector('#login-status')

form.addEventListener('submit', async event => {
  event.preventDefault()
  const credentials = Object.fromEntries(new FormData(form))
  button.disabled = true
  button.textContent = 'Ingresando…'
  status.hidden = true

  try {
    const response = await fetch(form.action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    })
    if (response.ok) {
      window.location.replace('/rutas')
      return
    }
    const payload = await response.json().catch(() => null)
    status.textContent = payload?.error ?? 'No se pudo iniciar sesión. Volvé a intentar.'
  } catch {
    status.textContent = 'No se pudo conectar con el panel. Volvé a intentar.'
  }

  status.hidden = false
  button.disabled = false
  button.textContent = 'Ingresar'
})
