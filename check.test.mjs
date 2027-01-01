import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from './check.mjs'
import check from './netlify/functions/check.mjs'
import priceTests from './examples/price-tests.json' with { type: 'json' }
import base from './examples/base.json' with { type: 'json' }
import solana from './examples/solana.json' with { type: 'json' }

const header = value => Buffer.from(JSON.stringify(value)).toString('base64')
const options = (...accepts) => ({ x402Version: 2, accepts })
const first = base.quote.accepts[0]
const withBase = (...changes) => ({ ...base, quote: options(...changes.map(fields => ({ ...first, ...fields }))) })
const cli = (args, input) => spawnSync(process.execPath, ['cli.mjs', ...args], { input, encoding: 'utf8' })

test('the USDC amount stays paired with its mint when the seller reorders choices', () => {
  const reversed = structuredClone(solana)
  reversed.quote.accepts.reverse()
  for (const [body, index] of [[solana, 1], [reversed, 0]]) {
    const result = preview({ ...body, paymentRequired: header(reversed.quote) })
    assert.equal(result.status, 'within_limit')
    assert.equal(result.selectedIndex, index)
    assert.equal(result.amountUsdc, '0.05')
    assert.equal(result.asset, solana.quote.accepts[1].asset)
    assert.equal(result.comparedHeaderAndBody, true)
    assert.equal(result.spendingAuthorized, false)
  }
})

test('row indices follow each source after validation and network-specific comparison', () => {
  const [other, selected] = solana.quote.accepts
  const input = { ...solana, paymentRequired: header(options(selected, other)) }
  assert.deepEqual(preview(input).indices, { body: 1, header: 0 })
  assert.deepEqual(preview({ ...input, quote: options(selected, other), paymentRequired: header(solana.quote) }).indices,
    { body: 0, header: 1 })
  assert.deepEqual(preview(solana).indices, { body: 1, header: null })
  assert.deepEqual(preview({ ...base, limitUsdc: '0' }).indices, { body: 0, header: null })
  assert.deepEqual(preview({ network: solana.network, limitUsdc: '0.01', paymentRequired: input.paymentRequired }).indices,
    { body: null, header: 0 })
  for (const amount of ['050000', '5e4', 50000]) {
    const result = preview({ ...input, paymentRequired: header(options({ ...selected, amount }, other)) })
    assert.equal(result.status, 'invalid')
    assert.equal(result.indices, undefined)
    assert.equal(result.amountUsdc, undefined)
  }
  const mixed = withBase({ payTo: first.asset })
  const lower = withBase({ payTo: first.asset.toLowerCase() })
  const compared = preview({ ...mixed, paymentRequired: header(lower.quote) })
  assert.equal(compared.status, 'within_limit')
  assert.deepEqual(compared.indices, { body: 0, header: 0 })
  const mismatched = { ...solana, quote: options({ ...selected, payTo: selected.asset }),
    paymentRequired: header(options({ ...selected, payTo: selected.asset.toLowerCase() })) }
  for (const [quote, expected] of [[mismatched, 'conflict'], [withBase({}, {}), 'ambiguous'],
    [withBase({ scheme: 'upto' }), 'no_exact_usdc']]) {
    const rejected = preview(quote)
    assert.equal(rejected.status, expected)
    assert.equal(rejected.indices, undefined)
  }
})

test('both mainnets require their exact native asset and case rules', () => {
  const upper = withBase({ asset: first.asset.toLowerCase() })
  assert.equal(preview(upper).amountUsdc, '0.005')
  const other = structuredClone(solana)
  other.quote.accepts[1].asset = other.quote.accepts[1].asset.toLowerCase()
  for (const request of [other, withBase({ network: 'eip155:1' }), withBase({ scheme: 'upto' }),
    withBase({ asset: 'USDC' }), withBase({ asset: '0x0000000000000000000000000000000000000001' })]) {
    assert.equal(preview(request).status, 'no_exact_usdc')
    assert.equal(preview(request).amountUsdc, undefined)
  }
})

test('one atomic unit beyond the limit cannot disappear through rounding', () => {
  const request = withBase({ amount: '9007199254740993' })
  assert.equal(preview({ ...request, limitUsdc: '9007199254.740992' }).status, 'over_limit')
  const result = preview({ ...request, limitUsdc: '9007199254.740993' })
  assert.equal(result.status, 'within_limit')
  assert.equal(result.amountUsdc, '9007199254.740993')
  assert.equal(preview(withBase({ amount: '1' })).amountUsdc, '0.000001')
  assert.equal(preview({ ...base, limitUsdc: '0' }).status, 'over_limit')
})

test('header-only input and any disagreement in the compared fields', () => {
  const { network, limitUsdc } = base
  const paymentRequired = header(base.quote)
  const result = preview({ network, limitUsdc, paymentRequired })
  assert.equal(result.source, 'paymentRequired')
  assert.equal(result.amountAtomic, '5000')
  for (const fields of [{ amount: '5001' }, { network: 'eip155:1' }, { asset: 'DAI' },
    { scheme: 'upto' }, { payTo: 'receiver' }]) {
    const conflict = preview({ ...withBase(fields), paymentRequired })
    assert.equal(conflict.status, 'conflict')
    assert.equal(conflict.amountAtomic, undefined)
  }
  const payee = withBase({ payTo: '0x1111111111111111111111111111111111111111' })
  assert.equal(preview({ ...payee, paymentRequired: header(payee.quote) }).payeeFieldCompared, true)
})

test('two different prices, or identical duplicates, require clarification', () => {
  assert.equal(preview(withBase({}, { amount: '1' })).status, 'ambiguous')
  assert.equal(preview(withBase({}, {})).status, 'ambiguous')
  assert.equal(preview(withBase({}, { asset: 'another' })).status, 'within_limit')
})

test('duplicate rows must agree before the preview can select a price', () => {
  const [other, usdc] = solana.quote.accepts
  const duplicate = header(options(usdc, other, usdc))
  for (const [body, expected] of [
    [options(other, usdc), 'conflict'],
    [options(other, usdc, usdc), 'ambiguous'],
    [options(other, usdc, other), 'conflict']
  ]) {
    const result = preview({ ...solana, quote: body, paymentRequired: duplicate })
    assert.equal(result.status, expected)
    assert.equal(result.comparedHeaderAndBody, true)
    assert.equal(result.selectedIndex, undefined)
    assert.equal(result.amountAtomic, undefined)
    assert.equal(result.amountUsdc, undefined)
    assert.equal(result.spendingAuthorized, false)
  }
})

test('malformed options, headers, networks and nondecimal budgets stop the preview', () => {
  for (const problem of [null, {}, [], { ...base, network: 'constructor' }, { ...base, network: '__proto__' },
    { ...base, signed: 'unexpected' }, { ...base, quote: options() }, { ...base, quote: options(null) },
    { ...base, quote: options(...Array(65).fill(first)) }, { ...base, quote: { ...base.quote, x402Version: 1 } },
    withBase({ maxAmountRequired: '1' }), withBase({ payTo: '' }), withBase({ scheme: null }),
    withBase({ amount: (2n ** 256n).toString() }), { ...solana, quote: options({ ...solana.quote.accepts[1], amount: (2n ** 64n).toString() }) },
    ...['', 'junk', '{}', null, header({})].map(paymentRequired => ({ ...base, paymentRequired })),
    ...[0, 0.1, '1e-2', '.1', '1.', '0.0000001', '00', '-0', '1,2', null].map(limitUsdc => ({ ...base, limitUsdc })),
    ...['0', 1, '-1', '01', '+5', '1.0', '3e4', '', null].map(amount => withBase({ amount }))]) {
    assert.equal(preview(problem).status, 'invalid')
    assert.equal(preview(problem).spendingAuthorized, false)
  }
})

test('command exit status matches the result without printing invalid input', () => {
  const pass = cli(['check'], JSON.stringify(base))
  assert.equal(pass.status, 0)
  assert.deepEqual(JSON.parse(pass.stdout), preview(base))
  const stop = cli(['check'], JSON.stringify({ ...base, limitUsdc: '0' }))
  assert.equal(stop.status, 1)
  const bad = cli(['check'], 'invalid text ' + 'q'.repeat(99000))
  assert.equal(bad.status, 2)
  assert.doesNotMatch(bad.stdout + bad.stderr, /invalid text/)
})

test('compare checks all eight rows and reports only IDs and field names', () => {
  const run = results => cli(['compare', 'examples/price-tests.json'], JSON.stringify(results))
  const results = Object.fromEntries(priceTests.cases.map(({ id, input }) => [id, preview(input)]))
  const pass = run(results)
  assert.equal(pass.status, 0)
  assert.deepEqual(JSON.parse(pass.stdout), {
    status: 'matched', edition: 'sample', total: 8, matched: 8, differences: [], spendingAuthorized: false
  })
  results['base.second-mint'].selectedIndex = 0
  results['base.price-drift'].amountUsdc = 'sensitive-note'
  delete results['solana.one-over']
  delete results['solana.same-multiset'].spendingAuthorized
  const stop = run(results)
  assert.equal(stop.status, 1)
  assert.deepEqual(JSON.parse(stop.stdout), {
    status: 'mismatch', edition: 'sample', total: 8, matched: 4,
    differences: [
      { id: 'base.second-mint', fields: ['selectedIndex'] },
      { id: 'base.price-drift', fields: ['amountUsdc'] },
      { id: 'solana.one-over', fields: ['missing_result'] },
      { id: 'solana.same-multiset', fields: ['spendingAuthorized'] }
    ], spendingAuthorized: false
  })
  const temp = mkdtempSync(join(tmpdir(), 'first-call-'))
  try {
    const altered = structuredClone(priceTests)
    altered.cases[0].expected.selectedIndex = 0
    const path = join(temp, 'cases.json')
    writeFileSync(path, JSON.stringify(altered))
    const rejected = cli(['compare', path], JSON.stringify(results))
    assert.equal(rejected.status, 2)
    assert.equal(JSON.parse(rejected.stdout).status, 'invalid')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
  for (const bad of [run({ ...results, 'unknown-key': {} }), run([]), run(null),
    cli(['compare', 'examples/base.json'], '{}'), cli(['compare', 'examples/price-tests.json'], 'x'.repeat(99000))]) {
    assert.equal(bad.status, 2)
    assert.equal(JSON.parse(bad.stdout).spendingAuthorized, false)
    assert.doesNotMatch(bad.stdout + bad.stderr, /unknown-key|sensitive-note/)
  }
})

test('HTTP endpoint works with JSON only and caps both streamed and declared sizes', async () => {
  const url = 'https://example.org/api/check'
  const send = (body, extra = {}) => check(new Request(url, { method: 'POST', body,
    headers: { 'Content-Type': 'application/json', ...extra } }))
  const result = await send(JSON.stringify(solana))
  assert.equal(result.status, 200)
  assert.equal(result.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await result.json(), preview(solana))
  assert.equal((await send('[]')).status, 422)
  assert.equal((await send('{')).status, 400)
  assert.equal((await send('{}', { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await send('x'.repeat(98305))).status, 413)
  assert.equal((await send('{}', { 'Content-Length': '98305' })).status, 413)
  assert.equal((await check(new Request(url, { method: 'DELETE' }))).status, 405)
  assert.equal((await (await check(new Request(url))).json()).costUsdc, '0')
})
