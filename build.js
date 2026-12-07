import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { assetTypes } from './handler.js'

const manifest = '.openai/hosting.json'
const output = 'dist'
const assets = await Promise.all(
  Object.keys(assetTypes).map(async file => [file, await readFile(`public/${file}`, 'utf8')]),
)
const worker = `${await readFile('handler.js', 'utf8')}
const assets = new Map(${JSON.stringify(assets)});
export default {
  fetch(request, env) {
    return handleRequest(request, assets, { gpsUrl: env?.GPS_API_URL });
  },
};
`
await mkdir(`${output}/server`, { recursive: true })
await mkdir(`${output}/.openai`, { recursive: true })
await copyFile(manifest, `${output}/${manifest}`)
await writeFile(`${output}/server/index.js`, worker)
