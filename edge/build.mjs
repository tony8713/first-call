import { readFile, mkdir, writeFile } from 'node:fs/promises'

const source = path => readFile(new URL(path, import.meta.url), 'utf8')
const files = [
  ['index.js', (await source('./worker.mjs'))
    .replace("from './mcp.mjs'", "from './mcp.js'")
    .replace("from '../netlify/functions/check.mjs'", "from './handler.js'")
    .replace("from '../offer.json' with { type: 'json' }", "from './offer.js'")],
  ['handler.js', (await source('../netlify/functions/check.mjs'))
    .replace("from '../../check.mjs'", "from './check.js'")
    .replace("from '../../offer.json' with { type: 'json' }", "from './offer.js'")],
  ['mcp.js', (await source('./mcp.mjs'))
    .replace("from '../check.mjs'", "from './check.js'")
    .replace("import sample from '../examples/price-tests.json' with { type: 'json' }",
      'const sample = ' + JSON.stringify(JSON.parse(await source('../examples/price-tests.json'))))],
  ['check.js', await source('../check.mjs')],
  ['offer.js', 'export default ' + JSON.stringify(JSON.parse(await source('../offer.json'))) + '\n']
]

const output = new URL('../dist/edge/', import.meta.url)
await mkdir(output, { recursive: true })
for (const [name, contents] of files) {
  if (contents.includes("from '..") || contents.includes(" with { type: 'json' }")) throw new Error('Unresolved import in ' + name)
  await writeFile(new URL(name, output), contents)
}
