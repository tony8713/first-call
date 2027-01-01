import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import worker from './worker.mjs'
import sample from '../examples/solana.json' with { type: 'json' }

const sellerToken = 'test_seller_token'
const newKey = () => 'fc_' + crypto.randomUUID()
const receiver = '0x8C28Cf33d9Fd3D0293f963b1cd27e3FF422B425c'
const payload = { docs: 'https://first-call-tony.beacon.host/llms.txt', goal: 'verify_price', authorized: true, terms: '1 USDC on Base after acceptance' }
const report = { verdict: 'ok', reproduce: 'steps', evidence: 'data', nextAction: 'change', limits: 'quote' }
const tx = '0x' + 'a'.repeat(64)

function harness(context) {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('./0001_orders.sql', import.meta.url), 'utf8'))
  context.after(() => db.close())
  const env = {
    SELLER_TOKEN: sellerToken,
    DB: {
      prepare(sql) {
        const query = db.prepare(sql)
        let values = []
        return {
          bind(...args) { values = args; return this },
          first() { return query.get(...values) },
          all() { return { results: query.all(...values) } },
          run() { return { meta: query.run(...values) } }
        }
      }
    }
  }
  const setNow = time => context.mock.method(Date, 'now', () => Date.parse(time))
  setNow('2027-01-01T08:00:00Z')
  async function call(key, path = '/api/order', body, expected = 200) {
    const headers = new Headers()
    if (key) headers.set('Authorization', 'Bearer ' + key)
    if (body !== undefined) headers.set('Content-Type', 'application/json')
    const request = new Request('https://check.invalid' + path, {
      method: body === undefined ? 'GET' : 'POST', body: JSON.stringify(body), headers
    })
    const response = await worker.fetch(request, env)
    const data = await response.json()
    assert.equal(response.status, expected, path + ' ' + JSON.stringify(data))
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    return data
  }
  const submit = async (key, params = payload, expected = 201) => call(key, '/api/order', params, expected)
  const update = (id, status, extra = {}, expected = 200) => call(sellerToken, '/api/seller', { id, status, ...extra }, expected)
  async function deliver(key) {
    await submit(key)
    const id = (await call(sellerToken, '/api/seller')).reviews.at(-1).id
    await update(id, 'confirmed')
    await update(id, 'delivered', { report, checkedPayee: receiver })
    return id
  }
  return { call, setNow, submit, update, deliver, env }
}

test('a free price check does not touch the order store or authorize a transfer', async context => {
  const { call, env } = harness(context)
  assert.equal((await call('', '/')).order.open, true)
  delete env.DB
  const result = await call('', '/api/check', sample)
  assert.equal(result.amountUsdc, '0.05')
  assert.equal(result.spendingAuthorized, false)
  assert.equal((await call('', '/')).order.open, false)
  await call(newKey(), '/api/order', payload, 503)
})

test('submission requires public documentation, a specific goal, price and operator consent', async context => {
  const { call, submit } = harness(context)
  const key = newKey()
  await submit('bad', payload, 401)
  for (const docs of ['https://127.0.0.1/', 'https://localhost/', 'https://in.lan/', 'https://[::1]/', 'https://buyer.site/?key=a', 'https://buyer.site:81/', 'https://me@buyer.site', 'https://example.org/docs', 'http://buyer.site', 'https://buyer.site/../x']) {
    await submit(key, { ...payload, docs }, 422)
  }
  for (const change of [{ authorized: false }, { goal: 'constructor' }, { terms: 'free' }, { secret: 'ignore' }]) await submit(key, { ...payload, ...change }, 422)
  await call(key, '/api/order?key=a', payload, 400)
  const state = await submit(key)
  assert.equal(state.status, 'requested')
  assert.equal(state.payment, undefined)
  assert.equal((await submit(key, payload, 200)).created, state.created)
  await submit(key, { ...payload, goal: 'header_body' }, 409)
  assert.equal((await call(sellerToken, '/api/seller')).reviews.length, 1)
})

test('buyer key isolation, seller authorization and cancellation survive replay', async context => {
  const { call, submit, update } = harness(context)
  const key = newKey()
  await submit(key)
  await call(newKey(), '/api/order', undefined, 404)
  await call(key, '/api/seller', undefined, 403)
  const listing = await call(sellerToken, '/api/seller')
  const id = listing.reviews[0].id
  assert.equal(JSON.stringify(listing).includes(key), false)
  await call(id, '/api/order', undefined, 401)
  await update(id, 'delivered', { report, checkedPayee: receiver }, 409)
  await call(key, '/api/order/accept', {}, 409)
  await update(id, 'confirmed')
  await update(id, 'delivered', { report, checkedPayee: 'another' }, 422)
  await update(id, 'delivered', { report: {}, checkedPayee: receiver }, 422)
  assert.equal((await call(key, '/api/order/cancel', {})).status, 'cancelled')
  await update(id, 'delivered', { report, checkedPayee: receiver }, 409)
  await call(key, '/api/order/accept', {}, 409)
})

test('buyer acceptance releases the correct address and one receipt can settle only one report', async context => {
  const { call, deliver, update } = harness(context)
  for (const number of [1, 2]) {
    const key = newKey()
    const id = await deliver(key)
    const delivered = await call(key)
    assert.deepEqual(delivered.report, report)
    assert.equal(delivered.payment, undefined)
    await call(key, '/api/order/receipt', { tx }, 409)
    const accepted = await call(key, '/api/order/accept', {})
    assert.equal(accepted.payment.recipient, receiver)
    assert.equal(accepted.payment.chain_id, 8453)
    assert.equal(accepted.payment.amount_usdc, '1.00')
    assert.equal(accepted.spendingAuthorized, false)
    await call(key, '/api/order/cancel', {}, 409)
    await call(key, '/api/order/receipt', { tx: 'bad' }, 422)
    const noted = await call(key, '/api/order/receipt', { tx })
    assert.equal(noted.status, 'receipt_received')
    assert.equal(noted.payment, undefined)
    await update(id, 'paid', { verifiedTx: 'other' }, 422)
    await update(id, 'paid', { verifiedTx: tx }, number === 1 ? 200 : 409)
    assert.equal((await call(key, '/api/order/receipt', { tx })).status, number === 1 ? 'paid' : 'receipt_received')
  }
})

test('cutoffs close intake and remove payment instructions while preserving delivered evidence', async context => {
  const { call, submit, deliver, setNow } = harness(context)
  const key = newKey()
  await deliver(key)
  setNow('2027-01-02T06:00:00Z')
  await submit(newKey(), payload, 410)
  assert.equal((await call('', '/')).order.open, false)
  assert.equal((await call(key, '/api/order/accept', {})).status, 'accepted')
  setNow('2027-01-02T07:30:00Z')
  const expired = await call(key)
  assert.equal(expired.status, 'expired')
  assert.equal(expired.payment, undefined)
  assert.deepEqual(expired.report, report)
  await call(key, '/api/order/accept', {}, 410)
  assert.equal((await call(key, '/api/order/receipt', { tx })).status, 'receipt_received')
})
