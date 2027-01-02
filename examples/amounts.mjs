import assert from 'node:assert/strict'
import { networks, preview } from '../check.mjs'

const amounts = ['50000', '50000.0', '5e4', '"50000"', '"50001"']
const prices = new Map([['"50000"', '0.05'], ['"50001"', '0.050001']])

function verdict(left, right) {
  if (!prices.has(left) || !prices.has(right)) return 'invalid'
  if (left !== right) return 'conflict'
  return left === '"50000"' ? 'within_limit' : 'over_limit'
}

function wire(network, literal) {
  const row = { scheme: 'exact', network, asset: networks[network] }
  const text = JSON.stringify({ x402Version: 2, accepts: [{ ...row, amount: 'AMOUNT' }] })
  return text.replace('"AMOUNT"', literal)
}

const cases = []
for (const network of Object.keys(networks)) {
  for (const left of amounts) {
    for (const right of amounts) {
      const bodyText = wire(network, left)
      const headerText = wire(network, right)
      assert(bodyText.includes('"amount":' + left + '}'))
      assert(headerText.includes('"amount":' + right + '}'))
      const paymentRequired = Buffer.from(headerText).toString('base64')
      const input = { network, limitUsdc: '0.05', bodyText, paymentRequired }
      const status = verdict(left, right)
      const amountUsdc = left === right ? prices.get(left) ?? null : null
      const expected = { status, amountUsdc, spendingAuthorized: false }
      const result = preview({ network, limitUsdc: input.limitUsdc, quote: JSON.parse(bodyText), paymentRequired })
      assert.equal(result.status, status)
      assert.equal(result.amountUsdc ?? null, amountUsdc)
      assert.equal(result.spendingAuthorized, false)
      cases.push({ input, expected })
    }
  }
}
console.log(JSON.stringify({ schema: 'first-call/amounts-v1', cases }, null, 2))
