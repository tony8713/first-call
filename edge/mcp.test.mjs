import assert from 'node:assert/strict'
import { test } from 'node:test'
import service, { createService } from './worker.mjs'
import sample from '../examples/price-tests.json' with { type: 'json' }

const origin = 'https://first-call-api-tony.worker.beacon.host'
const current = '2026-07-28'
const legacy = '2025-11-25'
const route = '/mcp'
const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }
const env = new Proxy({}, { get() { throw new Error('MCP must work without environment bindings.') } })
const run = (path, init) => service.fetch(new Request(origin + path, init), env)

async function rpc(method, params = {}, options = {}) {
  const modern = options.modern
  const body = { jsonrpc: '2.0', method, params }
  if (!options.notice) body.id = options.id ?? 7
  const outgoing = { ...headers }
  if (modern) {
    body.params = { ...params, _meta: {
      'io.modelcontextprotocol/protocolVersion': current,
      'io.modelcontextprotocol/clientCapabilities': {}
    } }
    outgoing['MCP-Protocol-Version'] = current
    outgoing['Mcp-Method'] = method
    if (params.name) outgoing['Mcp-Name'] = params.name
  }
  const response = await (options.run ?? run)(route, { method: 'POST', headers: { ...outgoing, ...options.extra }, body: JSON.stringify(body) })
  assert.equal(response.status, options.status ?? 200)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  if (response.status === 202 || response.status === 403) return response.text()
  const payload = await response.json()
  if (payload.jsonrpc) assert.equal(payload.id, body.id)
  return payload
}

test('the public catalog points to the same server as both MCP handshakes', async () => {
  const catalog = await run('/.well-known/ai-catalog.json')
  assert.equal(catalog.headers.get('Content-Type'), 'application/ai-catalog+json')
  const descriptor = await catalog.json()
  assert.deepEqual(await (await run('/.well-known/ard.json')).json(), descriptor)
  const [entry, api] = descriptor.entries
  assert.equal(entry.identifier, 'urn:air:first-call-api-tony.worker.beacon.host:mcp:first-call')
  assert.equal(api.identifier, 'urn:air:first-call-api-tony.worker.beacon.host:api:price-tests')
  assert.equal(api.type, 'application/openapi+json')
  assert.equal(api.url, origin + '/openapi.json')
  assert.equal(entry.url, origin + '/mcp/server-card')
  const response = await run('/mcp/server-card')
  assert.equal(response.headers.get('Content-Type'), entry.type)
  const card = await response.json()
  assert.deepEqual(await (await run('/.well-known/mcp/server-card.json')).json(), card)
  assert.equal(card.remotes[0].url, origin + route)
  assert.equal(card.remotes[0].type, 'streamable-http')
  const discover = (await rpc('server/discover', {}, { modern: true, id: 'catalog' })).result
  assert.equal(discover.resultType, 'complete')
  assert.equal(discover.cacheScope, 'public')
  assert.ok(discover.ttlMs > 0)
  assert.deepEqual(discover.supportedVersions, card.remotes[0].supportedProtocolVersions)
  for (const protocolVersion of discover.supportedVersions.slice(1)) {
    const init = (await rpc('initialize', { protocolVersion, capabilities: {}, clientInfo: { name: 'tests', version: '1' } })).result
    assert.equal(init.protocolVersion, protocolVersion)
    assert.deepEqual(init.serverInfo, discover._meta['io.modelcontextprotocol/serverInfo'])
    assert.deepEqual(init.capabilities, { tools: {} })
  }
  assert.equal((await rpc('initialize', { protocolVersion: 'unknown' })).result.protocolVersion, legacy)
  assert.equal(await rpc('notifications/initialized', {}, { notice: true, status: 202 }), '')
  assert.deepEqual((await rpc('ping')).result, {})
})

test('both MCP versions reproduce the eight public outcomes with no purchase path', async () => {
  for (const modern of [true, false]) {
    const list = (await rpc('tools/list', {}, { modern })).result
    assert.deepEqual(list.tools.map(tool => tool.name), ['preview_x402_usdc', 'x402_test_cases'])
    assert.ok(list.tools.every(tool => tool.annotations.readOnlyHint && !tool.annotations.openWorldHint))
    assert.equal(list.cacheScope, modern ? 'public' : undefined)
    const read = await rpc('tools/call', { name: 'x402_test_cases', arguments: {} }, { modern, id: 0 })
    const info = read.result.structuredContent
    assert.deepEqual(JSON.parse(read.result.content[0].text), info)
    assert.deepEqual(info.sample, sample)
    assert.equal(info.spendingAuthorized, false)
    assert.equal(info.optionalDownload.priceUsdc, '0.25')
    assert.equal(info.optionalDownload.quote, origin + '/v1/price-tests')
    assert.equal(info.optionalDownload.sha256, '023fc27394909a8cedd23dbd6a9839abaa00a06f3c148ac039606dcf6b7f94b4')
    for (const row of sample.cases) {
      const result = (await rpc('tools/call', { name: 'preview_x402_usdc', arguments: row.input }, { modern })).result
      const value = result.structuredContent
      assert.deepEqual(JSON.parse(result.content[0].text), value)
      assert.equal(result.isError, row.expected.status === 'invalid')
      assert.equal(result.cacheScope, undefined)
      for (const [field, expected] of Object.entries(row.expected)) assert.equal(value[field] ?? null, expected, row.id)
      assert.equal(value.spendingAuthorized, false)
    }
  }
})

test('modern request metadata, order boundaries and origin checks fail closed', async () => {
  const name = 'x402_test_cases'
  for (const extra of [{ 'Mcp-Method': 'ping' }, { 'Mcp-Name': 'other' }, { 'MCP-Protocol-Version': legacy }]) {
    const bad = await rpc('tools/call', { name }, { modern: true, extra, status: 400 })
    assert.equal(bad.error?.code, -32020)
  }
  const encoded = '=?base64?' + btoa(name) + '?='
  assert.equal((await rpc('tools/call', { name }, { modern: true, extra: { 'Mcp-Name': encoded } })).result.isError, false)
  assert.equal((await rpc('tools/list', {}, { extra: { 'MCP-Protocol-Version': '2099-01-01' }, status: 400 })).error?.code, -32022)
  assert.equal((await rpc('order', {}, { modern: true, status: 404 })).error?.code, -32601)
  assert.equal((await rpc('tools/call', { name: 'pay' })).error?.code, -32602)
  for (const tool of [name, 'preview_x402_usdc']) {
    const value = (await rpc('tools/call', { name: tool, arguments: { secret: 'never-echo-this' } })).result
    assert.equal(value.isError, true)
    assert.equal(value.structuredContent.spendingAuthorized, false)
    assert.doesNotMatch(JSON.stringify(value), /never-echo-this/)
  }
  for (const key of ['Authorization', 'X-Payment', 'Payment-Signature']) {
    const invalid = await rpc('tools/list', {}, { extra: { [key]: 'untrusted' }, status: 400 })
    assert.equal(invalid.spendingAuthorized, false)
  }
  assert.equal(await rpc('tools/list', {}, { extra: { Origin: 'https://example.org' }, status: 403 }), '')
  assert.equal((await run(route)).status, 405)
  assert.equal((await run('/mcp?token=fake')).status, 400)
  assert.equal((await run(route, { method: 'POST', body: '{}' })).status, 415)
  const long = JSON.stringify({ jsonrpc: '2.0', method: 'ping', params: { note: 'x'.repeat(99000) }, id: 3 })
  const tooBig = await run(route, { method: 'POST', headers, body: long })
  assert.equal(tooBig.status, 400)
  assert.equal((await tooBig.json()).error?.code, -32700)
  const declared = await run(route, { method: 'POST', headers: { ...headers, 'Content-Length': String(long.length) }, body: long })
  assert.equal(declared.status, 413)
  const malformed = await run(route, { method: 'POST', headers, body: '{' })
  assert.equal((await malformed.json()).error?.code, -32700)
})

const withAnalyzer = analyze => (path, init) =>
  createService(analyze).fetch(new Request(origin + path, init), env)
const name = 'preview_discovery'
const document = {
  openapi: '3.1.0', info: { title: 'News', version: '1' }, paths: { '/news': { get: {} } }
}
const report = {
  schema: 'first-call/discovery/v1', operations: 1, paid: 0, visible: 0, warnings: ['L2_NO_PAID_ROUTES'],
  routes: [{ path: '/news', method: 'GET', priceHint: null, protocols: [], fixes: [] }],
  spendingAuthorized: false
}

test('single-route visibility is advertised and callable only with a local analyzer', async () => {
  let received
  const enabled = withAnalyzer(input => {
    received = input
    return report
  })
  for (const modern of [true, false]) {
    const options = { modern, run: enabled }
    const listed = (await rpc('tools/list', {}, options)).result.tools
    assert.deepEqual(listed.slice(0, -1), (await rpc('tools/list', {}, { modern })).result.tools)
    assert.equal(listed.at(-1).name, name)
    assert.deepEqual(listed.at(-1).inputSchema.required, ['document'])
    const params = { name, arguments: { document } }
    const { result } = await rpc('tools/call', params, options)
    assert.deepEqual(received, document)
    assert.equal(result.isError, false)
    assert.deepEqual(result.structuredContent, {
      ...report, sample: origin + '/v1/discovery-report/sample',
      guide: 'https://first-call-tony.beacon.host/discovery.html'
    })
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent)
    assert.equal((await rpc('tools/call', params, { modern })).error.code, -32602)
  }
  for (const host of [enabled, run]) {
    const catalog = await (await host('/.well-known/ai-catalog.json')).json()
    assert.equal(catalog.entries[0].capabilities.includes(name), host === enabled)
    const card = await (await host('/mcp/server-card')).json()
    assert.equal(card.description.includes('OpenAPI'), host === enabled)
  }
})

test('invalid arguments and unsafe or multi-operation results fail closed', async () => {
  async function reject(args, analyze) {
    const { result } = await rpc('tools/call', { name, arguments: args }, { run: withAnalyzer(analyze) })
    assert.equal(result.isError, true)
    assert.equal(result.structuredContent.spendingAuthorized, false)
    assert.doesNotMatch(JSON.stringify(result), /private|\/news|https:/)
  }
  let calls = 0
  for (const args of [{}, { document: [] }, { document: 'https://example.org' }, { document, payment: 'private' }]) {
    await reject(args, () => { calls++; return report })
  }
  assert.equal(calls, 0)
  await reject({ document }, () => { throw new Error('private') })
  for (const bad of [null, {}, { ...report, operations: 2 }, { ...report, routes: report.routes.concat(report.routes) },
    { ...report, spendingAuthorized: true }]) await reject({ document }, () => bad)
})

const pairedName = 'preview_paired'
const withComparison = (compare, analyze) => (path, init) =>
  createService(analyze, compare).fetch(new Request(origin + path, init), env)
const row = { id: 'a', group: 'rare', passed: true }
const logs = {
  before: [row], after: [{ ...row, passed: [false, false] }],
  gate: { minCoverageBps: 8000, maxLosses: { rare: 0 } }
}
const counts = { matched: 1, beforePassed: 1, afterPassed: 0, bothPassed: 0, bothFailed: 0, gains: 0, losses: 1, net: -1 }
const comparison = {
  schema: 'first-call/paired/v1', spendingAuthorized: false,
  coverage: { uniqueIds: 1, matched: 1, bps: 10000 },
  excluded: { duplicate: [], missingBefore: [], missingAfter: [], groupConflict: [], unstable: [] },
  totals: counts,
  groups: [{ group: 'rare', ...counts, gainedIds: [], lostIds: ['a'], maxLosses: 0, verdict: 'fail' }],
  gate: { verdict: 'fail', minCoverageBps: 8000, failedGroups: ['rare'], coveragePassed: true },
  repeats: { both: 0, one: 1, neither: 0 }
}
const pairedCall = (args, options) => rpc('tools/call', { name: pairedName, arguments: args }, options)

test('paired previews accept direct arguments on both protocols only with a comparison engine', async () => {
  for (const analyze of [undefined, () => report]) {
    let received
    const enabled = withComparison(doc => {
      received = doc
      return { ...comparison, raw: 'private' }
    }, analyze)
    const disabled = withComparison(true, analyze)
    for (const modern of [true, false]) {
      const options = { modern, run: enabled }
      const listed = (await rpc('tools/list', {}, options)).result.tools
      const base = (await rpc('tools/list', {}, { modern, run: disabled })).result.tools
      assert.deepEqual(listed.slice(0, -1), base)
      assert.equal(listed.at(-1).name, pairedName)
      const schema = listed.at(-1).inputSchema
      assert.deepEqual(schema.required, ['before', 'after'])
      assert.equal(schema.properties.after.maxItems, 12)
      assert.equal(schema.properties.before.items.properties.passed.oneOf[1].maxItems, 16)
      received = null
      const { result } = await pairedCall(logs, options)
      assert.deepEqual(received, logs)
      assert.equal(result.isError, false)
      assert.deepEqual(result.structuredContent, {
        ...comparison, sample: origin + '/v1/paired-report/sample',
        guide: 'https://first-call-tony.beacon.host/paired.html'
      })
      assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent)
      assert.equal((await pairedCall(logs, { modern, run: disabled })).error.code, -32602)
    }
    for (const host of [enabled, disabled]) {
      const catalog = await (await host('/.well-known/ai-catalog.json')).json()
      assert.equal(catalog.entries[0].capabilities.includes(pairedName), host === enabled)
      const card = await (await host('/mcp/server-card')).json()
      assert.equal(card.description.includes('paired'), host === enabled)
    }
  }
})

test('paired preview bounds and signature checks run before comparison', async () => {
  let calls = 0
  const run = withComparison(() => { calls++; return comparison })
  const rows = Array.from({ length: 12 }, (_, i) => ({ ...row, id: String(i) }))
  for (const args of [{ document: logs }, { ...logs, secret: 'private' }, { ...logs, before: [] },
    { ...logs, before: Array(13).fill(row) }, { ...logs, after: Array(13).fill(row) },
    { before: rows, after: [row] }]) {
    const { result } = await pairedCall(args, { run })
    assert.equal(result.isError, true)
    assert.equal(result.structuredContent.status, 'invalid')
    assert.equal(result.structuredContent.spendingAuthorized, false)
    assert.doesNotMatch(JSON.stringify(result), /private/)
  }
  for (const modern of [true, false]) {
    for (const key of ['Payment-Signature', 'X-Payment', 'Authorization']) {
      const error = await pairedCall(logs, { modern, run, extra: { [key]: 'private' }, status: 400 })
      assert.equal(error.status, 'invalid')
      assert.equal(error.spendingAuthorized, false)
      assert.doesNotMatch(JSON.stringify(error), /private/)
    }
  }
  assert.equal(calls, 0)
  await pairedCall({ before: rows, after: rows }, { run })
  assert.equal(calls, 1)
})

test('paired preview hides engine errors and rejects unsafe reports', async () => {
  for (const compare of [() => { throw new Error('private') }, () => null,
    () => ({ ...comparison, status: 'invalid' }), () => ({ ...comparison, schema: 'private' }), () => ({ ...comparison, spendingAuthorized: true }),
    () => ({ ...comparison, coverage: { uniqueIds: 13, matched: 1 } })]) {
    const { result } = await pairedCall(logs, { run: withComparison(compare) })
    assert.equal(result.isError, true)
    assert.equal(result.structuredContent.status, 'invalid')
    assert.equal(result.structuredContent.spendingAuthorized, false)
    assert.doesNotMatch(JSON.stringify(result), /private|rare|passed/)
  }
})

test('the optional receipt preview stays read-only and distinguishes missing evidence from failure', async () => {
  const params = {
    name: 'preview_invoice',
    arguments: {
      recipient: '0x' + '1'.repeat(40),
      invoices: [{ id: 'public', tx: '0x' + '2'.repeat(64), amountUsdc: '0.05' }]
    }
  }
  const { recipient, invoices } = params.arguments
  const invoice = invoices[0]
  const data = {
    schema: 'first-call/invoices-v1', recipient, count: 1, matchedUsdc: '0.050000',
    items: [{ id: invoice.id, tx: invoice.tx, outcome: 'matched' }], spendingAuthorized: false
  }
  let next = () => Response.json(data, { headers: { 'X-First-Call-Evidence': 'cached', 'X-First-Call-Evidence-Age': '1840' } })
  let calls = 0
  const service = createService(undefined, undefined, (args, bindings) => {
    assert.deepEqual(args, params.arguments)
    assert.equal(bindings, env)
    calls++
    return next()
  })
  const host = (path, init) => service.fetch(new Request(origin + path, init), env)
  assert.equal((await rpc('tools/call', params)).error.code, -32602)
  for (const modern of [true, false]) {
    const options = { run: host, modern }
    const { tools } = (await rpc('tools/list', {}, options)).result
    const tool = tools.find(item => item.name === params.name)
    assert.equal(tool.annotations.readOnlyHint, true)
    assert.equal(tool.annotations.openWorldHint, true)
    assert.equal(tool.inputSchema.properties.invoices.maxItems, 1)
    assert.match(tool.description, /PublicNode/)
    const reply = (await rpc('tools/call', params, options)).result
    assert.equal(reply.isError, false)
    assert.equal(reply.structuredContent.evidence, 'cached')
    assert.equal(reply.structuredContent.evidenceAgeSeconds, 1840)
    assert.equal(reply.structuredContent.matchedUsdc, data.matchedUsdc)
    assert.equal(reply.structuredContent.spendingAuthorized, false)
    const invalid = await rpc('tools/call', params, { ...options, extra: { 'X-API-Key': 'private' }, status: 400 })
    assert.equal(invalid.status, 'invalid')
  }
  assert.equal(calls, 2)
  for (const respond of [
    () => new Response('private', { status: 503 }),
    () => Response.json({ ...data, recipient: 'private' }),
    () => Response.json({ ...data, spendingAuthorized: true }),
    () => { throw new Error('private') }
  ]) {
    next = respond
    const { result } = await rpc('tools/call', params, { run: host })
    assert.equal(result.isError, true)
    assert.equal(result.structuredContent.status, 'unresolved')
    assert.equal(result.structuredContent.retryAfterSeconds, 60)
    assert.equal(result.structuredContent.spendingAuthorized, false)
    assert.doesNotMatch(JSON.stringify(result), /private|matchedUsdc/)
  }
  assert.equal(calls, 6)
})
