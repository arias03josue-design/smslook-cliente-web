import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { loadEnvFile } from 'node:process'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { assetTypes, handleRequest, normalizeGpsBaseUrl } from './handler.js'

const envFile = new URL('./.env', import.meta.url)
if (existsSync(envFile)) loadEnvFile(fileURLToPath(envFile))
const gpsUrl = normalizeGpsBaseUrl(process.env.GPS_API_URL).href
const configuredOrigin = process.env.GPS_WEB_ORIGIN?.trim()
const webUrl = configuredOrigin ? new URL(configuredOrigin) : null
if (webUrl && (!['http:', 'https:'].includes(webUrl.protocol) || webUrl.username || webUrl.password ||
    webUrl.pathname !== '/' || webUrl.search || webUrl.hash)) {
  throw new Error('GPS_WEB_ORIGIN debe ser el origen público del visor, por ejemplo https://visor.ejemplo.com.')
}

const assets = new Map(await Promise.all(
  Object.keys(assetTypes).map(async file => [file, await readFile(new URL(`./public/${file}`, import.meta.url), 'utf8')]),
))

const server = createServer(async (request, response) => {
  try {
    const origin = webUrl?.origin ?? new URL(`http://${request.headers.host ?? 'localhost'}`).origin
    const url = new URL(request.url, origin)
    if (url.origin !== origin) throw new Error('Origen de solicitud inválido.')
    const options = { method: request.method, headers: new Headers(request.headers) }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      options.body = Readable.toWeb(request)
      options.duplex = 'half'
    }
    const result = await handleRequest(new Request(url, options), assets, { gpsUrl })
    response.writeHead(result.status, Object.fromEntries(result.headers))
    response.end(await result.text())
  } catch {
    response.writeHead(400)
    response.end()
  }
})

const host = process.env.GPS_WEB_HOST || '127.0.0.1'
const port = Number(process.env.PORT ?? 3000)
server.listen(port, host, () => {
  console.log(`Visor GPS disponible en http://${host}:${server.address().port}`)
  console.log(`API GPS configurada: ${gpsUrl}`)
})
