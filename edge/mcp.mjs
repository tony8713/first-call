import { networks, preview } from '../check.mjs'
import sample from '../examples/price-tests.json' with { type: 'json' }

const domain = 'https://first-call-api-tony.worker.beacon.host'
const endpoint = domain + '/mcp'
const handout = domain + '/v1/price-tests'
const current = '2026-07-28'
const legacy = ['2025-11-25', '2025-06-18', '2025-03-26']
const supported = [current, ...legacy]
const namespace = 'io.modelcontextprotocol/'
const identity = { name: 'first-call', title: 'First Call', version: '1.0.0' }
const capabilities = { tools: {} }
const description = 'Preview x402 v2 USDC prices on Base and Solana and replay eight free tests. No wallet access.'
const instructions = 'Public price data only. No secrets or signatures. Results describe prices and never authorize spending.'
const urn = 'urn:air:' + new URL(domain).hostname
const catalog = {
  specVersion: '1.0',
  host: { identifier: domain, displayName: identity.title, documentationUrl: domain + '/' },
  entries: [{
    type: 'application/mcp-server-card+json', identifier: urn + ':mcp:first-call',
    url: endpoint + '/server-card', displayName: identity.title, description,
    capabilities: ['preview_x402_usdc', 'x402_test_cases'],
    tags: ['x402', 'usdc', 'mcp', 'base', 'solana']
  }, {
    type: 'application/openapi+json', identifier: urn + ':api:price-tests',
    url: domain + '/openapi.json', displayName: 'First Call checkout tests',
    description: 'Eight free examples or 64 offline USDC price tests for 0.25 USDC on Base via x402 v2. Separate purchase approval required.',
    tags: ['x402', 'usdc', 'testing', 'base', 'solana']
  }]
}
const card = {
  $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
  name: 'host.beacon.worker.first-call-api-tony/first-call',
  title: identity.title, version: identity.version, description, websiteUrl: domain + '/',
  repository: { url: 'https://github.com/tony8713/first-call', source: 'github' },
  remotes: [{ type: 'streamable-http', url: endpoint, supportedProtocolVersions: supported }],
  _meta: { 'com.pulsemcp/remotes': [{ url: endpoint, authentication: 'open', cost: 'free' }] }
}
const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const discovery = {
  name: 'preview_discovery',
  title: 'Check one route for agent visibility',
  description: 'Model price, protocol and authentication hints for one public OpenAPI operation. Inspect routes[0] for warnings, causes and fixes. Remove secrets and private examples. No URL fetching or payment.',
  inputSchema: {
    type: 'object', additionalProperties: false, required: ['document'],
    properties: {
      document: {
        type: 'object', required: ['openapi', 'info', 'paths'],
        properties: {
          openapi: { type: 'string', pattern: '^3[.][01][.][0-9]+$' },
          info: { type: 'object', required: ['title', 'version'], properties: {
            title: { type: 'string' }, version: { type: 'string' }
          } },
          paths: { type: 'object', description: 'Include exactly one inline operation with its pricing and applicable security declarations.' }
        }
      }
    }
  },
  annotations
}
const label = {
  type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$',
  not: { enum: ['prototype', 'constructor'] }
}
const groupLabel = { ...label, maxLength: 24 }
const logSchema = {
  type: 'array', minItems: 1, maxItems: 12, items: {
    type: 'object', additionalProperties: false, required: ['id', 'group', 'passed'],
    properties: {
      id: label, group: groupLabel,
      passed: { oneOf: [{ type: 'boolean' }, { type: 'array', minItems: 2, maxItems: 16, items: { type: 'boolean' } }] }
    }
  }
}
const paired = {
  name: 'preview_paired',
  title: 'Compare two public AI eval logs',
  description: 'Free comparison by ID, up to 12 rows per side and 12 unique IDs total. Use a boolean or 2 to 16 repeated outcomes. Mixed repeats exclude the ID. Optional gate checks coverage and loss limits for every group. No secrets, payment or release authorization.',
  inputSchema: {
    type: 'object', additionalProperties: false, required: ['before', 'after'],
    properties: {
      before: logSchema, after: logSchema,
      gate: {
        type: 'object', additionalProperties: false, required: ['minCoverageBps', 'maxLosses'],
        properties: {
          minCoverageBps: { type: 'integer', minimum: 1, maximum: 10000 },
          maxLosses: {
            type: 'object', minProperties: 1, maxProperties: 24, propertyNames: groupLabel,
            additionalProperties: { type: 'integer', minimum: 0, maximum: 5000 }
          }
        }
      }
    }
  },
  annotations
}
const hex = size => ({ type: 'string', pattern: '^0x(?!0{' + size + '}$)[0-9a-f]{' + size + '}$' })
const invoice = {
  name: 'preview_invoice',
  title: 'Check one public Base USDC receipt free',
  description: 'Compare one invoice with finalized Base USDC transfers. Uses an external network. Public transaction hashes may go to PublicNode. Use synthetic IDs. No private data, keys, signatures or payment. A match cannot prove revenue. Identical inputs can share finalized results for up to 6 hours, which may reveal prior use. Check evidenceAgeSeconds at lookup and track duplicates across batches yourself.',
  inputSchema: {
    type: 'object', additionalProperties: false, required: ['recipient', 'invoices'],
    properties: {
      recipient: hex(40),
      invoices: { type: 'array', minItems: 1, maxItems: 1, items: {
        type: 'object', additionalProperties: false, required: ['id', 'tx', 'amountUsdc'],
        properties: {
          id: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$' },
          tx: hex(64), from: hex(40),
          amountUsdc: { type: 'string', pattern: '^(?!0([.]0+)?$)(0|[1-9][0-9]{0,11})([.][0-9]{1,6})?$' }
        }
      } }
    }
  },
  annotations: { ...annotations, openWorldHint: true }
}

async function previewInvoice(args, check) {
  const unresolved = {
    status: 'unresolved', detail: 'Finalized evidence unavailable. Wait 60 seconds before retrying.',
    retryAfterSeconds: 60, spendingAuthorized: false
  }
  try {
    const response = await check(args)
    if (response.status >= 400 && response.status < 500 && response.status !== 429) {
      return noSpend('Provide a public recipient and exactly one invoice with a synthetic ID.')
    }
    if (response.status !== 200) return unresolved
    const report = await response.json()
    if (report.schema !== 'first-call/invoices-v1' || report.spendingAuthorized !== false ||
        report.count !== 1 || report.items?.length !== 1 || report.recipient !== args.recipient ||
        report.items[0].tx !== args.invoices[0].tx || report.items[0].id !== args.invoices[0].id) return unresolved
    const guide = domain + '/v1/invoice-report/info'
    const age = response.headers.get('X-First-Call-Evidence-Age')
    return {
      ...report, evidence: response.headers.get('X-First-Call-Evidence'), guide, quoteTerms: guide,
      evidenceAgeSeconds: /^[0-9]{1,5}$/.test(age) && Number(age) <= 21600 ? Number(age) : null,
      note: 'A transfer alone does not prove a sale or revenue.'
    }
  } catch {
    return unresolved
  }
}

const tools = [
  {
    name: 'preview_x402_usdc',
    title: 'Check a public USDC quote',
    description: 'Compare a public x402 v2 quote, PAYMENT-REQUIRED or both from one HTTP response with a buyer-specified USDC limit. No URL fetching, purchase or authorization.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['network', 'limitUsdc'],
      properties: {
        network: { type: 'string', enum: Object.keys(networks), description: 'Requested mainnet CAIP-2 identifier.' },
        limitUsdc: { type: 'string', description: 'Decimal text with up to six fractional digits, such as 0.05.' },
        quote: {
          type: 'object', required: ['x402Version', 'accepts'],
          properties: {
            x402Version: { type: 'integer', const: 2 },
            accepts: { type: 'array', items: { type: 'object' }, minItems: 1, maxItems: 64 }
          },
          description: 'Public v2 response body. Use positive atomic amounts as strings.'
        },
        paymentRequired: { type: 'string', maxLength: 65536, description: 'Public base64 PAYMENT-REQUIRED value only.' }
      }
    },
    annotations
  },
  {
    name: 'x402_test_cases',
    title: 'Get free checkout tests',
    description: 'Return eight synthetic USDC quotes and expected display outcomes for Base and Solana. Includes separate purchase information for the full dataset. Free call, no wallet or order.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations
  }
]
const object = input => !!input && typeof input === 'object' && !Array.isArray(input)
const noSpend = detail => ({ status: 'invalid', detail, spendingAuthorized: false })
const fixtures = {
  sample,
  optionalDownload: {
    count: 64, includesFreeCases: 8, priceUsdc: '0.25', network: 'eip155:8453',
    terms: handout + '/info', coverage: 'https://first-call-tony.beacon.host/coverage.json',
    quote: handout, method: 'GET', payment: 'Separate x402 v2 exact purchase with wallet owner approval only.',
    sha256: '023fc27394909a8cedd23dbd6a9839abaa00a06f3c148ac039606dcf6b7f94b4'
  },
  spendingAuthorized: false
}

function previewDiscovery(args, analyze) {
  const invalid = noSpend('Provide one public OpenAPI 3.0 or 3.1 document with exactly one inline operation.')
  if (!Object.hasOwn(args, 'document') || Object.keys(args).length !== 1 || !object(args.document)) return invalid
  try {
    const report = analyze(args.document)
    if (report?.schema !== 'first-call/discovery/v1' || report.operations !== 1 ||
        !Array.isArray(report.routes) || report.routes.length !== 1 || !object(report.routes[0]) ||
        report.spendingAuthorized !== false) return invalid
    const { schema, engine, operations, paid, visible, warnings, routes } = report
    return {
      schema, engine, operations, paid, visible, warnings, routes, spendingAuthorized: false,
      sample: domain + '/v1/discovery-report/sample',
      guide: 'https://first-call-tony.beacon.host/discovery.html'
    }
  } catch {
    return invalid
  }
}

function previewPaired(args, compare) {
  const invalid = noSpend('Use two public eval logs with 1 to 12 rows each and at most 12 unique IDs total. Check labels, outcomes and group limits.')
  const { before, after } = args
  if (Object.keys(args).some(key => !['before', 'after', 'gate'].includes(key)) ||
      ![before, after].every(log => Array.isArray(log) && log.length >= 1 && log.length <= 12)) return invalid
  const rows = [...before, ...after]
  if (!rows.every(row => object(row) && typeof row.id === 'string')) return invalid
  const ids = new Set(rows.map(row => row.id))
  if (ids.size > 12) return invalid
  try {
    const report = compare(args)
    if (!object(report) || report.status === 'invalid') return invalid
    const { schema, spendingAuthorized, coverage, excluded, totals, groups, gate, repeats } = report
    if (schema !== 'first-call/paired/v1' || spendingAuthorized !== false ||
        coverage?.uniqueIds !== ids.size || !Number.isInteger(coverage.matched) ||
        coverage.matched < 0 || coverage.matched > ids.size || totals?.matched !== coverage.matched ||
        !object(excluded) || !object(gate) || !object(repeats) ||
        !Array.isArray(groups) || !groups.length || groups.length > rows.length) return invalid
    return {
      schema, spendingAuthorized, coverage, excluded, totals, groups, gate, repeats,
      sample: domain + '/v1/paired-report/sample',
      guide: 'https://first-call-tony.beacon.host/paired.html'
    }
  } catch {
    return invalid
  }
}

function runTool(name, args, analyze, compare) {
  if (!object(args)) return noSpend('Arguments must be a JSON object.')
  if (name === paired.name) return previewPaired(args, compare)
  if (name === discovery.name) return previewDiscovery(args, analyze)
  if (name === 'preview_x402_usdc') return preview(args)
  return Object.keys(args).length ? noSpend('Use empty arguments for the sample.') : fixtures
}

function headerName(raw) {
  const encoded = /^=\?base64\?([A-Za-z0-9+/]+=*)\?=$/.exec(raw)
  if (!encoded) return raw
  try {
    const bytes = Uint8Array.from(atob(encoded[1]), value => value.charCodeAt(0))
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

export async function mcp(request, readBody, analyze, compare, checkInvoice) {
  const receipts = typeof checkInvoice === 'function'
  const serverInfo = receipts ? { ...identity, version: '1.1.0' } : identity
  const enabled = typeof analyze === 'function'
  const pairing = typeof compare === 'function'
  const available = [...tools]
  if (enabled) available.push(discovery)
  if (pairing) available.push(paired)
  if (receipts) available.push(invoice)
  const guidance = receipts
    ? 'Public data only. Public receipt hashes may go to PublicNode. No secrets, keys, signatures or payment. Results never authorize spending or releases.'
    : pairing
      ? 'Use only public data, including public eval logs. No secrets or signatures. Results never authorize spending or releases.'
      : enabled
        ? 'Use public price data and public single-operation OpenAPI documents only. No secrets or signatures. Results never authorize spending.'
        : instructions
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }
  const path = new URL(request.url).pathname
  const isRpc = path === '/mcp'
  const reply = (value, status = 200, type = 'application/json') =>
    Response.json(value, { status, headers: { ...headers, 'Content-Type': type } })
  const origin = request.headers.get('Origin')
  if (origin !== null && origin !== domain && origin !== 'https://first-call-tony.beacon.host') {
    return new Response(null, { status: 403, headers })
  }
  const allow = isRpc ? 'POST' : 'GET'
  if (request.method !== allow) return new Response(null, { status: 405, headers: { ...headers, Allow: allow } })
  if (!isRpc) {
    const summary = description +
      (enabled ? ' Check agent visibility for one public OpenAPI operation.' : '') +
      (pairing ? ' Compare paired AI eval logs for free.' : '') +
      (receipts ? ' Check one public Base USDC receipt free via PublicNode.' : '')
    const [entry, api] = catalog.entries
    const listing = enabled || pairing || receipts ? { ...entry, description: summary, capabilities: available.map(tool => tool.name) } : entry
    if (path === '/mcp/server-card' || path === '/.well-known/mcp/server-card.json') return reply(enabled || pairing || receipts ? { ...card, version: serverInfo.version, description: summary } : card, 200, 'application/mcp-server-card+json')
    return reply({ ...catalog, entries: [listing, api] }, 200, 'application/ai-catalog+json')
  }
  if (['Authorization', 'Payment-Signature', 'X-Payment'].some(key => request.headers.has(key))) {
    return reply(noSpend(guidance), 400)
  }
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
      request.headers.has('Content-Encoding')) return reply(noSpend('Use uncompressed JSON.'), 415)
  const max = 98304
  if (Number(request.headers.get('Content-Length')) > max) return reply(noSpend('Maximum request size is 96 KiB.'), 413)
  const body = await readBody(request, max)
  const validId = Number.isSafeInteger(body?.id) || (typeof body?.id === 'string' && body.id.length <= 128)
  const id = validId ? body.id : null
  const fail = (code, message, status = 400, data) =>
    reply({ jsonrpc: '2.0', id, error: { code, message, data } }, status)
  if (!body) return fail(-32700, 'Expected a single UTF-8 JSON object.')
  const { method, params = {} } = body
  if (body.jsonrpc !== '2.0' || typeof method !== 'string' || !method || !object(params) ||
      (!validId && (Object.hasOwn(body, 'id') || !method.startsWith('notifications/')))) {
    return fail(-32600, 'Invalid JSON-RPC request.')
  }
  const version = request.headers.get('MCP-Protocol-Version')
  const declared = params._meta?.[namespace + 'protocolVersion']
  const modern = declared !== undefined || version === current
  const requested = declared ?? version
  const mirror = request.headers.get('Mcp-Method')
  const name = request.headers.get('Mcp-Name')
  const expected = method === 'resources/read' ? params.uri : params.name
  const named = ['tools/call', 'resources/read', 'prompts/get'].includes(method)
  const mismatch = (modern && (version !== declared || !version)) ||
    ((modern || mirror !== null) && mirror !== method) ||
    ((modern && named || name !== null) && (!named || typeof expected !== 'string' || headerName(name) !== expected))
  if (mismatch) return fail(-32020, 'Missing or mismatched MCP header.')
  if (requested !== null && (modern ? requested !== current : !legacy.includes(requested))) {
    return fail(-32022, 'Unsupported protocol version', 400, {
      supported, requested: typeof requested === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : 'unknown'
    })
  }
  if (modern && !object(params._meta?.[namespace + 'clientCapabilities'])) {
    return fail(-32602, 'Missing client capabilities.')
  }
  if (!validId) return new Response(null, { status: 202, headers })
  const done = result => reply({ jsonrpc: '2.0', id, result: modern ? {
    resultType: 'complete', ...result, _meta: { [namespace + 'serverInfo']: serverInfo }
  } : result })
  if (method === 'initialize' && !modern) {
    const protocolVersion = legacy.includes(params.protocolVersion) ? params.protocolVersion : legacy[0]
    return done({ protocolVersion, capabilities, serverInfo, instructions: guidance })
  }
  const cache = modern ? { cacheScope: 'public', ttlMs: receipts ? 0 : 300000 } : {}
  if (method === 'server/discover' && modern) return done({ supportedVersions: supported, capabilities, instructions: guidance, ...cache })
  if (method === 'ping') return done({})
  if (method === 'tools/list') return done({ tools: available, ...cache })
  if (method !== 'tools/call') return fail(-32601, 'Method not found', modern ? 404 : 200)
  if (receipts && params.name === invoice.name &&
      ['Proxy-Authorization', 'X-API-Key', 'Cookie', 'X-Auth-Token', 'X-Access-Token', 'Api-Key'].some(key => request.headers.has(key))) {
    return reply(noSpend(guidance), 400)
  }
  if (!available.some(item => item.name === params.name)) return fail(-32602, 'Unknown tool.', 200)
  const args = Object.hasOwn(params, 'arguments') ? params.arguments : {}
  const result = params.name === invoice.name
    ? object(args) && Object.keys(params).every(key => ['name', 'arguments', '_meta'].includes(key))
      ? await previewInvoice(args, checkInvoice)
      : noSpend('Use only public invoice arguments.')
    : runTool(params.name, args, analyze, compare)
  return done({ content: [{ type: 'text', text: JSON.stringify(result) }],
    structuredContent: result, isError: result.status === 'invalid' || result.status === 'unresolved' })
}
