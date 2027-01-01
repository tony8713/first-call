import { stdin, argv } from 'node:process'
import { preview } from './check.mjs'
import solanaExample from './examples/solana.json' with { type: 'json' }
import baseExample from './examples/base.json' with { type: 'json' }
import firstCallOrder from './offer.json' with { type: 'json' }

const help = [
  'First Call | x402 v2 price preview',
  'node first-call.mjs sample [solana|base]',
  'node first-call.mjs check < request.json',
  'node first-call.mjs offer',
  '',
  'Request fields: network, limitUsdc as text, quote and/or paymentRequired.',
  'Use only public pricing data. Never paste signed payment proofs, keys or account data.',
  'No network access or signing. A price within the limit grants no spending authority.'
].join('\n')

async function readInput() {
  const parts = []
  let length = 0
  for await (const part of stdin) {
    length += part.length
    if (length > 98304) throw new Error()
    parts.push(part)
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts)))
}

async function run(args) {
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
      console.log(JSON.stringify({ status: 'invalid', spendingAuthorized: false,
        detail: 'Expected UTF-8 JSON on stdin, at most 96 KiB.' }))
      process.exitCode = 2
      return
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
