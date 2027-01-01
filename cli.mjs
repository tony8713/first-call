import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { stdin, argv } from 'node:process'
import { preview } from './check.mjs'
import solanaExample from './examples/solana.json' with { type: 'json' }
import baseExample from './examples/base.json' with { type: 'json' }
import firstCallOrder from './offer.json' with { type: 'json' }

const help = [
  'First Call | x402 v2 price preview',
  'node first-call.mjs sample [solana|base]',
  'node first-call.mjs check < request.json',
  'node first-call.mjs compare price-tests.json < results.json',
  'node first-call.mjs offer',
  '',
  'Request fields: network, limitUsdc as text, quote and/or paymentRequired.',
  'Use only public pricing data. Never paste signed payment proofs, keys or account data.',
  'No network access or signing. A price within the limit grants no spending authority.'
].join('\n')

async function readInput(stream = stdin) {
  const parts = []
  let length = 0
  for await (const part of stream) {
    length += part.length
    if (length > 98304) throw new Error()
    parts.push(part)
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts)))
}

const knownSuites = new Set([
  '6caa21a667f29dab742b803073407e366058e899e1cfaaad3b56d62bb944c4c9',
  '023fc27394909a8cedd23dbd6a9839abaa00a06f3c148ac039606dcf6b7f94b4'
])

async function compare(file) {
  let suite
  try {
    if (!(await stat(file)).isFile()) throw new Error()
    suite = await readInput(createReadStream(file, { end: 98304 }))
    const hash = createHash('sha256').update(JSON.stringify(suite)).digest('hex')
    if (!knownSuites.has(hash)) throw new Error()
  } catch {
    return invalid('Use the unchanged sample or full v1 JSON file. Keep its original field order.')
  }
  let results
  try {
    results = await readInput()
    const ids = new Set(suite.cases.map(row => row.id))
    if (!results || typeof results !== 'object' || Array.isArray(results) ||
        Object.keys(results).some(id => !ids.has(id))) throw new Error()
  } catch {
    return invalid('Pass a JSON object keyed by case ID on stdin, at most 96 KiB.')
  }
  const differences = []
  for (const { id, expected } of suite.cases) {
    const observed = results[id]
    if (!observed || typeof observed !== 'object' || Array.isArray(observed)) {
      differences.push({ id, fields: ['missing_result'] })
      continue
    }
    const fields = Object.keys(expected).filter(key => (observed[key] ?? null) !== expected[key])
    if (fields.length) differences.push({ id, fields })
  }
  process.exitCode = differences.length ? 1 : 0
  console.log(JSON.stringify({
    status: differences.length ? 'mismatch' : 'matched', edition: suite.edition,
    total: suite.count, matched: suite.count - differences.length, differences, spendingAuthorized: false
  }))
}

function invalid(detail) {
  console.log(JSON.stringify({ status: 'invalid', spendingAuthorized: false, detail }))
  process.exitCode = 2
}

async function run(args) {
  if (args[0] === 'compare' && args.length === 2) return compare(args[1])
  if (args.length === 1 && args[0] === 'offer') {
    const open = Date.now() < Date.parse(firstCallOrder.requests_close_utc)
    console.log(JSON.stringify({ ...firstCallOrder, intake: open ? 'check_availability' : 'closed' }, null, 2))
    return
  }
  if (args.length === 0 || (args.length === 1 && args[0] === '--help')) {
    console.log(help)
    return
  }
  let request
  if (args[0] === 'sample' && (args.length === 1 || (args.length === 2 && ['base', 'solana'].includes(args[1])))) {
    request = args[1] === 'base' ? baseExample : solanaExample
  } else if (args[0] === 'check' && args.length === 1) {
    try {
      request = await readInput()
    } catch {
      return invalid('Expected UTF-8 JSON on stdin, at most 96 KiB.')
    }
  } else {
    console.error(help)
    process.exitCode = 2
    return
  }
  const result = preview(request)
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = result.status === 'within_limit' ? 0 : result.status === 'invalid' ? 2 : 1
}

await run(argv.slice(2))
