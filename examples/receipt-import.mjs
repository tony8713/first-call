import { isUtf8 } from 'node:buffer'

const base = 'eip155:8453'
const usdc = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'

function requireValid(ok) {
  if (!ok) throw new Error()
}

function parse(bytes) {
  requireValid(isUtf8(bytes))
  const text = bytes.toString()
  const value = JSON.parse(text)
  const memberCount = s => s.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length
  requireValid(memberCount(text) === memberCount(JSON.stringify(value)))
  return value
}

function fields(value, names) {
  requireValid(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name)))
  return value
}

function hex(value, size = 40) {
  requireValid(typeof value === 'string' && value.length === size + 2 &&
    /^0x[a-fA-F0-9]+$/.test(value) && !/^0x0+$/.test(value))
  return value.toLowerCase()
}

function response(header) {
  requireValid(typeof header === 'string' && header.length <= 2048)
  const bytes = Buffer.from(header, 'base64')
  requireValid(bytes.toString('base64') === header)
  const receipt = parse(bytes)
  const names = ['success', 'transaction', 'network']
  for (const optional of ['payer', 'amount']) {
    if (Object.hasOwn(receipt, optional)) names.push(optional)
  }
  return fields(receipt, names)
}

function decimal(amount) {
  requireValid(typeof amount === 'string' && /^[1-9][0-9]{0,17}$/.test(amount))
  const digits = amount.padStart(7, '0')
  return (digits.slice(0, -6) + '.' + digits.slice(-6)).replace(/0+$/, '').replace(/\.$/, '')
}

async function readInput() {
  const chunks = []
  let size = 0
  for await (const chunk of process.stdin) {
    size += chunk.length
    requireValid(size <= 32768)
    chunks.push(chunk)
  }
  return parse(Buffer.concat(chunks))
}

let stage = 'input'
try {
  requireValid(process.argv.length === 2)
  const items = await readInput()
  requireValid(Array.isArray(items) && items.length >= 1 && items.length <= 8)
  const ids = new Set()
  let recipient
  const invoices = items.map((item, i) => {
    stage = 'item ' + (i + 1)
    const { id, accepted, paymentResponse } = fields(item, ['id', 'accepted', 'paymentResponse'])
    requireValid(typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,31}$/.test(id) && !ids.has(id))
    ids.add(id)
    stage += ' accepted terms'
    const terms = fields(accepted, ['scheme', 'network', 'asset', 'payTo', 'amount'])
    requireValid(terms.scheme === 'exact' && terms.network === base && hex(terms.asset) === usdc)
    const payTo = hex(terms.payTo)
    recipient ??= payTo
    requireValid(recipient === payTo)
    const amountUsdc = decimal(terms.amount)
    stage = 'item ' + (i + 1) + ' PAYMENT-RESPONSE'
    const receipt = response(paymentResponse)
    requireValid(receipt.success === true && receipt.network === base)
    if (Object.hasOwn(receipt, 'amount')) requireValid(receipt.amount === terms.amount)
    const invoice = { id, tx: hex(receipt.transaction, 64), amountUsdc }
    if (Object.hasOwn(receipt, 'payer')) {
      invoice.from = hex(receipt.payer)
      requireValid(invoice.from !== recipient)
    }
    return invoice
  })
  console.log(JSON.stringify({ recipient, invoices }, null, 2))
} catch {
  console.error('Invalid ' + stage + '. Check the input format in README.md.')
  process.exitCode = 1
}
