import assert from 'node:assert/strict'
import { networks, preview } from '../check.mjs'

const network = 'eip155:8453'

function capture(id, observedAt, body, header = body) {
  const quote = amount => ({
    x402Version: 2,
    accepts: [{ scheme: 'exact', network, asset: networks[network], amount }]
  })
  return {
    body: { id, observedAt, quote: quote(body) },
    header: { id, observedAt, paymentRequired: Buffer.from(JSON.stringify(quote(header))).toString('base64') }
  }
}

const early = capture('a', '2027-01-01T10:00:00Z', '49900')
const later = capture('b', '2027-01-01T10:00:01Z', '50100')
const inconsistent = capture('c', '2027-01-01T10:00:01Z', '49900', '50100')

function replay(body, header, limitUsdc = '0.05') {
  if (body.id !== header.id) return { status: 'separate_responses', spendingAuthorized: false }
  return preview({ network, limitUsdc, quote: body.quote, paymentRequired: header.paymentRequired })
}

const rows = [
  [early, early, '0.05', 'within_limit', '0.0499'],
  [later, later, '0.05', 'over_limit', '0.0501'],
  [inconsistent, inconsistent, '0.05', 'conflict', null],
  [inconsistent, inconsistent, '0.06', 'conflict', null],
  [early, later, '0.05', 'separate_responses', null],
  [later, inconsistent, '0.05', 'separate_responses', null]
]

const results = rows.map(([{ body }, { header }, limit, expected, price]) => {
  const { status, amountUsdc, spendingAuthorized } = replay(body, header, limit)
  assert.equal(status, expected)
  assert.equal(amountUsdc ?? null, price)
  assert.equal(spendingAuthorized, false)
  return { body: body.id, header: header.id, at: [body.observedAt, header.observedAt], limit, status, price, spendingAuthorized }
})

console.log(JSON.stringify(results, null, 2))
