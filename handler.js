const defaultGpsUrl = 'https://api-gps-desa.duckdns.org'
const cookieName = 'gps_session'
const bodyLimit = 4096
const responseHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
}

export const assetTypes = {
  'login.html': 'text/html; charset=utf-8',
  'index.html': 'text/html; charset=utf-8',
  'users.html': 'text/html; charset=utf-8',
  'routes.html': 'text/html; charset=utf-8',
  'vehicles.html': 'text/html; charset=utf-8',
  'settings.html': 'text/html; charset=utf-8',
  'styles.css': 'text/css; charset=utf-8',
  'app.js': 'text/javascript; charset=utf-8',
  'login.js': 'text/javascript; charset=utf-8',
  'panel.js': 'text/javascript; charset=utf-8',
  'users.js': 'text/javascript; charset=utf-8',
  'routes.js': 'text/javascript; charset=utf-8',
  'vehicles.js': 'text/javascript; charset=utf-8',
  'settings.js': 'text/javascript; charset=utf-8',
  'route.js': 'text/javascript; charset=utf-8',
}

const panelPages = new Map([['/rutas', 'routes.html'], ['/usuarios', 'users.html'], ['/recorrido', 'index.html'], ['/vehiculos', 'vehicles.html'], ['/configuracion', 'settings.html']])
const apiReads = new Map([['/api/users', '/panel/users'], ['/api/routes', '/panel/routes'], ['/api/coordinates', '/panel/coordinates'], ['/api/vehicles', '/panel/vehicles'], ['/api/settings/message-interval', '/settings/message-interval'], ['/api/settings/message-phone', '/settings/message-phone']])
const panelEndpoints = new Set(apiReads.values())

export function normalizeGpsBaseUrl(value = defaultGpsUrl) {
  const configured = value.trim() || defaultGpsUrl
  const url = new URL(configured.includes('://') ? configured : `https://${configured}`)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('GPS_API_URL debe ser una URL HTTP o HTTPS, sin credenciales, parámetros ni fragmento.')
  }
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/`
  return url
}

function json(status, payload, headers = {}) {
  return Response.json(payload, { status, headers: { ...responseHeaders, ...headers } })
}

function noContent(headers = {}) {
  return new Response(null, { status: 204, headers: { ...responseHeaders, ...headers } })
}

function readToken(request) {
  const cookie = request.headers.get('Cookie')?.split(';').find(value => value.trim().startsWith(`${cookieName}=`))
  const token = cookie?.trim().slice(cookieName.length + 1)
  return /^[A-Za-z0-9_-]{1,3500}$/.test(token ?? '') ? token : null
}

function sessionCookie(url, token = '', maxAge = 0) {
  const secure = url.protocol === 'https:' ? '; Secure' : ''
  return { 'Set-Cookie': `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}` }
}

function redirect(location, headers = {}) {
  return new Response(null, { status: 303, headers: { ...responseHeaders, ...headers, Location: location } })
}

function panelRole(profile) {
  const roles = profile?.roles
  return Array.isArray(roles) && roles.length === 1 && ['ADMINISTRADOR', 'OFICINA'].includes(roles[0])
    ? roles[0]
    : null
}

function requestGps(baseUrl, path, requestUpstream, { method = 'GET', token, body } = {}) {
  const headers = { Accept: 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  return requestUpstream(new URL(path.slice(1), baseUrl), {
    method, headers, body, redirect: 'error', signal: AbortSignal.timeout(15000),
  })
}

async function readJson(request) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json' || !request.body) return null
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > bodyLimit) {
        await reader.cancel()
        return null
      }
      text += decoder.decode(value, { stream: true })
    }
    const value = JSON.parse(text + decoder.decode())
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }
}

async function profileFor(token, gps) {
  if (!token) return null
  const response = await gps('/auth/me', { token })
  if (response.status === 401 || response.status === 403) return null
  if (!response.ok) throw new Error('No se pudo validar la sesión')
  return response.json()
}

async function startSession(request, url, gps) {
  const input = await readJson(request)
  const username = typeof input?.username === 'string' ? input.username.trim() : ''
  const password = input?.password
  if (!username || username.length > 64 || typeof password !== 'string' || !password || password.length > 128) {
    return json(400, { error: 'Ingresá tu usuario y contraseña.' })
  }

  const response = await gps('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) })
  if (response.status === 401) return json(401, { error: 'El usuario o la contraseña son incorrectos.' })
  if (response.status === 429) return json(429, { error: 'Hubo muchos intentos. Esperá un momento y volvé a intentar.' })
  if (!response.ok) throw new Error('No se pudo iniciar sesión')
  const { accessToken, expiresIn } = await response.json()
  if (typeof accessToken !== 'string' || !/^[A-Za-z0-9_-]{1,3500}$/.test(accessToken) || !Number.isSafeInteger(expiresIn) || expiresIn < 1) {
    throw new Error('Respuesta de autenticación inválida')
  }
  const profile = await profileFor(accessToken, gps)
  if (!panelRole(profile)) return json(403, { error: 'Tu cuenta no tiene acceso al panel GPS.' }, sessionCookie(url))
  return noContent(sessionCookie(url, accessToken, Math.min(expiresIn, 3600)))
}

async function proxyPanel(request, url, token, gps) {
  const { method } = request
  const { pathname, search } = url
  let path = method === 'GET' ? apiReads.get(pathname) : undefined
  if (method === 'POST' && (pathname === '/api/users' || pathname === '/api/vehicles')) path = pathname.replace('/api/', '/panel/')
  if (method === 'PUT' && (pathname === '/api/routes' || pathname === '/api/routes/name')) path = pathname.replace('/api/', '/panel/')
  if (['GET', 'PUT', 'DELETE'].includes(method) && /^\/api\/vehicles\/[0-9a-f-]{36}$/i.test(pathname)) {
    path = pathname.replace('/api/', '/panel/')
  }
  if (method === 'PUT' && /^\/api\/users\/[0-9a-f-]{36}\/(role|password|nombre)$/i.test(pathname)) path = pathname.replace('/api/', '/panel/')
  if (method === 'PUT' && (pathname === '/api/settings/message-interval' || pathname === '/api/settings/message-phone')) path = apiReads.get(pathname)
  if (!path) return json(404, { error: 'Operación desconocida.' })
  if (!token) return json(401, { error: 'Iniciá sesión para continuar.' })

  let body
  if (method === 'POST' || method === 'PUT') {
    const payload = await readJson(request)
    if (!payload) return json(400, { error: 'Los datos enviados no son válidos.' })
    if (method === 'PUT' && pathname === '/api/routes' && payload.status !== 'Completado') {
      return json(400, { error: 'Desde el panel web solo se pueden finalizar rutas.' })
    }
    body = JSON.stringify(payload)
  }
  const response = await gps(path + (method === 'GET' ? search : ''), { method, token, body })
  if (response.status === 204) return noContent()
  if (response.status === 401) return json(401, { error: 'Tu sesión venció. Volvé a ingresar.' }, sessionCookie(url))
  const problem = response.ok ? null : await response.json().catch(() => null)
  if (method === 'GET' && path === '/settings/message-phone' && response.status === 404 &&
      problem?.type === 'urn:smslook:message-phone-not-configured') {
    return json(200, null)
  }
  if (response.status === 404 && panelEndpoints.has(path)) {
    return json(404, { error: `La API GPS configurada respondió 404 para ${path}. Verificá la URL base y que la API tenga desplegada la versión del panel.` })
  }
  if (!response.ok) {
    const details = Object.values(problem?.errors ?? {}).flat().filter(value => typeof value === 'string')
    const fallback = response.status === 403
      ? 'Tu rol no permite esta operación.'
      : response.status === 404 ? 'El recurso solicitado no está disponible.' : 'No se pudo completar la operación.'
    const error = response.status < 500 ? details[0] ?? problem?.detail ?? problem?.title ?? fallback : fallback
    return json(response.status < 500 ? response.status : 502, { error })
  }
  return json(response.status, await response.json())
}

export async function handleRequest(request, assets, { gpsUrl, requestUpstream = fetch } = {}) {
  const url = new URL(request.url)
  const { pathname } = url
  const { method } = request
  const token = readToken(request)
  const gps = (path, options) => requestGps(normalizeGpsBaseUrl(gpsUrl), path, requestUpstream, options)

  if (method !== 'GET') {
    const origin = request.headers.get('Origin')
    const site = request.headers.get('Sec-Fetch-Site')
    if ((origin && origin !== url.origin) || (site && site !== 'same-origin' && site !== 'none')) {
      return json(403, { error: 'La solicitud debe iniciarse en el panel GPS.' })
    }
  }

  try {
    if (pathname === '/api/session') {
      if (method === 'POST') return await startSession(request, url, gps)
      if (method === 'DELETE') return noContent(sessionCookie(url))
      if (method === 'GET') {
        const profile = await profileFor(token, gps)
        const role = panelRole(profile)
        if (!profile) return json(401, { error: 'Iniciá sesión para continuar.' }, sessionCookie(url))
        if (!role) return json(403, { error: 'Tu cuenta no tiene acceso al panel GPS.' }, sessionCookie(url))
        return json(200, { id: profile.id, username: profile.username, nombre: profile.nombre ?? profile.username, role })
      }
      return json(405, { error: 'Método no permitido.' }, { Allow: 'GET, POST, DELETE' })
    }
    if (pathname.startsWith('/api/')) return await proxyPanel(request, url, token, gps)
    if (method !== 'GET') return json(405, { error: 'Método no permitido.' }, { Allow: 'GET' })
    if (pathname === '/favicon.ico') return noContent()

    let file = pathname.slice(1)
    if (pathname === '/' || pathname === '/login') {
      if (panelRole(await profileFor(token, gps))) return redirect('/rutas')
      file = 'login.html'
    } else if (panelPages.has(pathname)) {
      if (!panelRole(await profileFor(token, gps))) return redirect('/login', sessionCookie(url))
      file = panelPages.get(pathname)
    } else if (file.endsWith('.html')) {
      return json(404, { error: 'Página no encontrada.' })
    }

    if (!assets.has(file)) return json(404, { error: 'Página no encontrada.' })
    return new Response(assets.get(file), { headers: { ...responseHeaders, 'Content-Type': assetTypes[file] } })
  } catch {
    return json(502, { error: 'No se pudo conectar con la API GPS. Volvé a intentar.' })
  }
}
