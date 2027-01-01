export const networks = Object.freeze({
  'eip155:8453': '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp': 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
})

const record = value => !!value && typeof value === 'object' && !Array.isArray(value)
const fail = message => { throw new Error(message) }
const base = 'eip155:8453'

function decodeHeader(value) {
  if (typeof value !== 'string' || value.length > 65536 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    fail('Use the base64 value of PAYMENT-REQUIRED, without its name.')
  }
  try {
    const bytes = Uint8Array.from(atob(value), character => character.charCodeAt(0))
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    fail('Could not decode the public PAYMENT-REQUIRED value as UTF-8 JSON.')
  }
}

function assetKey(network, value) {
  return network === base ? value.toLowerCase() : value
}

function choices(quote) {
  if (!record(quote) || quote.x402Version !== 2 || !Array.isArray(quote.accepts) ||
      !quote.accepts.length || quote.accepts.length > 64) {
    fail('Use an x402 v2 quote with 1 to 64 options in accepts.')
  }
  return quote.accepts.map((offer, index) => {
    if (!record(offer) || !['scheme', 'network', 'asset'].every(field =>
      typeof offer[field] === 'string' && /^[!-~]{1,160}$/.test(offer[field]))) {
      fail('Missing or malformed scheme, network or asset at accepts[' + index + '].')
    }
    const { scheme, network, asset, amount, payTo } = offer
    if (typeof amount !== 'string' || !/^[1-9][0-9]{0,77}$/.test(amount) ||
        BigInt(amount) >= 2n ** 256n || (network.startsWith('solana:') && BigInt(amount) >= 2n ** 64n) ||
        Object.hasOwn(offer, 'maxAmountRequired')) {
      fail('Use a positive v2 amount in atomic units as a string at accepts[' + index + '].')
    }
    if (Object.hasOwn(offer, 'payTo') && (typeof payTo !== 'string' || !/^[!-~]{1,192}$/.test(payTo))) {
      fail('Invalid payTo at accepts[' + index + '].')
    }
    const token = assetKey(network, asset)
    const recipient = payTo === undefined ? null : assetKey(network, payTo)
    return { index, scheme, network, token, amount, recipient,
      fingerprint: JSON.stringify([scheme, network, token, amount, recipient]) }
  })
}

function budget(value) {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,71})(\.[0-9]{1,6})?$/.test(value)) {
    fail('Enter a USDC limit as decimal text with at most six fractional places.')
  }
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole) * 1000000n + BigInt(fraction.padEnd(6, '0'))
}

function display(units) {
  const fraction = (units % 1000000n).toString().padStart(6, '0').replace(/0+$/, '').padEnd(2, '0')
  return (units / 1000000n).toString() + '.' + fraction
}

function evaluate(input) {
  if (!record(input) || Object.keys(input).some(field =>
    !['network', 'limitUsdc', 'quote', 'paymentRequired'].includes(field))) {
    fail('Use only network, limitUsdc, quote and optional paymentRequired fields.')
  }
  const { network, limitUsdc } = input
  if (typeof network !== 'string' || !Object.hasOwn(networks, network)) {
    fail('Select Base or Solana mainnet by its CAIP-2 identifier.')
  }
  const limit = budget(limitUsdc)
  const body = Object.hasOwn(input, 'quote') ? choices(input.quote) : null
  const header = Object.hasOwn(input, 'paymentRequired') ? choices(decodeHeader(input.paymentRequired)) : null
  if (!body && !header) fail('Provide a quote body or a public PAYMENT-REQUIRED header value.')
  const list = body || header
  const source = body ? 'quote' : 'paymentRequired'
  const checked = { network, asset: networks[network], limitUsdc: display(limit),
    source, optionCount: list.length, comparedHeaderAndBody: !!(header && body) }
  if (header && body) {
    const keys = entries => JSON.stringify(entries.map(item => item.fingerprint).sort())
    if (keys(header) !== keys(body)) {
      return { ...checked, status: 'conflict', detail: 'Header and body disagree about at least one option.' }
    }
  }
  const matches = list.filter(item => item.scheme === 'exact' && item.network === network &&
    item.token === assetKey(network, networks[network]))
  if (matches.length === 0) {
    return { ...checked, status: 'no_exact_usdc', detail: 'No exact native USDC option for this network.' }
  }
  if (matches.length !== 1) {
    return { ...checked, status: 'ambiguous', detail: 'Multiple matching USDC options. Ask the seller which one applies.' }
  }
  const selected = matches[0]
  const indices = {
    body: body ? selected.index : null,
    header: header ? header.find(row => row.fingerprint === selected.fingerprint).index : null
  }
  const units = BigInt(selected.amount)
  return { ...checked, indices, selectedIndex: selected.index, amountAtomic: selected.amount,
    amountUsdc: display(units), decimals: 6, payeeFieldCompared: !!(header && body && selected.recipient),
    status: units <= limit ? 'within_limit' : 'over_limit',
    detail: units <= limit ? 'Quoted USDC amount fits the stated limit.' : 'Quoted USDC amount exceeds the stated limit.' }
}

export function preview(input) {
  const meta = { schema: 'first-call/1', spendingAuthorized: false, purpose: 'Price display only' }
  try {
    return { ...meta, ...evaluate(input) }
  } catch (error) {
    return { ...meta, status: 'invalid', detail: error.message }
  }
}
