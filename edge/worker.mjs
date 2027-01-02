import { mcp } from './mcp.mjs'
import check from '../netlify/functions/check.mjs'
import offer from '../offer.json' with { type: 'json' }

const goals = {
  first_request: 'Try the first public read in the docs and identify any blocker.',
  verify_price: 'Compare the published price with the network, mint and amount in an unsigned x402 quote.',
  header_body: 'Check agreement between the x402 payment header and the response body.'
}
const close = Date.parse(offer.requests_close_utc)
const payUntil = Date.parse('2027-01-02T07:30:00Z')
const terms = '1 USDC on Base after acceptance'
const receiver = '0x8C28Cf33d9Fd3D0293f963b1cd27e3FF422B425c'
const orderKey = /^fc_[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const common = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }
const respond = (value, status = 200) => Response.json(value, { status, headers: common })
const error = (detail, status = 400) => respond({ error: detail, spendingAuthorized: false }, status)
const own = (object, name) => Object.prototype.hasOwnProperty.call(object, name)
const format = millisecond => new Date(millisecond).toISOString()
const cutoff = now => now >= close
const intake = (env, now) => !cutoff(now) && !!env.DB && !!env.SELLER_TOKEN

async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}

function instructions(env, now) {
  return {
    name: 'First Call', seller: offer.seller,
    check: 'POST /api/check with a public quote. Free. GET /api/check for the fields.',
    mcp: 'https://first-call-api-tony.worker.beacon.host/mcp',
    examples: 'https://first-call-tony.beacon.host/solana.json',
    sampleReport: 'https://first-call-tony.beacon.host/report.json',
    order: {
      open: intake(env, now), price: terms, requestBy: offer.requests_close_utc,
      payBefore: format(payUntil), scope: offer.scope, excluded: offer.excluded,
      create: 'POST /api/order with JSON. Replace the example docs and choose one goal. Only an authorized API operator may request a review. Send public data only.',
      header: 'Use Authorization: Bearer fc_<new lowercase UUID v4> once per review. Keep this random key private and reuse it for status, acceptance and receipts. Never use wallet secrets.',
      example: { docs: 'https://example.org/docs', goal: 'verify_price', authorized: true, terms },
      goals, status: 'GET /api/order with the same key. Review is manual. Check back in 15 minutes. Never prepay.',
      cancel: 'POST /api/order/cancel before acceptance. Declined or cancelled requests cost nothing.',
      accept: 'After reading the delivered report, POST /api/order/accept only if you accept it. With separate payment permission, pay once on Base. Do not send funds after the payment cutoff.',
      receipt: 'POST /api/order/receipt with JSON containing tx, your public Base transaction hash. Confirmation is manual and requires a finalized receipt. Never retry a transfer.',
      storage: 'Only the public docs URL, selected goal, request timestamps, key digest, report, status and optional public transaction hash are stored by the app. Quote checks are not stored.',
      alternatives: offer.order
    },
    spendingAuthorized: false
  }
}

function publicDocs(input) {
  if (typeof input !== 'string' || input.length > 324 || !/^https:\/\/[a-zA-Z0-9.-]+(?:\/[a-zA-Z0-9.\/_~-]*)?$/.test(input)) return false
  try {
    const url = new URL(input)
    const labels = url.hostname.split('.')
    return labels.length > 1 && /^[a-z]{2,24}$/.test(labels.at(-1)) &&
      !['invalid', 'example', 'test', 'local', 'localhost', 'internal', 'onion', 'home', 'lan'].includes(labels.at(-1)) &&
      !/(^|\.)example\.(org|net|com)$/.test(url.hostname) &&
      labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label) && !label.startsWith('xn--')) &&
      !/\/{2}|(?:^|\/)\.{1,2}(?:\/|$)/.test(input.slice(8))
  } catch {
    return false
  }
}

async function jsonBody(request, max, invoice) {
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
      request.headers.has('Content-Encoding') || !request.body || Number(request.headers.get('Content-Length')) > max) return null
  const reader = request.body.getReader()
  const all = new Uint8Array(max)
  let offset = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (offset + value.length > max) {
        await reader.cancel()
        return null
      }
      all.set(value, offset)
      offset += value.length
    }
    const source = new TextDecoder('utf-8', { fatal: true }).decode(all.subarray(0, offset))
    const parsed = JSON.parse(source)
    if (invoice && parsed?.method === 'tools/call' && parsed.params?.name === 'preview_invoice') {
      const fields = text => text.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length
      if (fields(source) !== fields(JSON.stringify(parsed))) return null
    }
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function statusOf(row, now) {
  const status = now >= payUntil && ['requested', 'confirmed', 'delivered', 'accepted'].includes(row.status) ? 'expired' : row.status
  const result = {
    status, docs: row.docs, goal: row.goal, created: format(row.created), updated: format(row.changed),
    terms, report: row.report ? JSON.parse(row.report) : null, tx: row.tx,
    spendingAuthorized: false, payBefore: format(payUntil)
  }
  if (status === 'accepted') {
    result.payment = { ...offer.pricing, recipient: receiver, name: 'shot.eth',
      notice: 'Pay once only with separate owner permission. Verify the network and address independently. If already paid, submit the transaction hash instead.' }
  }
  return result
}

async function buyer(request, env, path, key, now) {
  if (!orderKey.test(key)) return error('Use a new random fc_ UUID key for each review. GET / for details.', 401)
  const id = await digest(key)
  const find = () => env.DB.prepare('SELECT * FROM reviews WHERE id=?').bind(id).first()
  if (path === '/api/order' && request.method === 'POST') {
    const body = await jsonBody(request, 1024)
    if (!body || Object.keys(body).length !== 4 || !publicDocs(body.docs) || body.authorized !== true ||
        typeof body.goal !== 'string' || !own(goals, body.goal) || body.terms !== terms) {
      return error('Use your public HTTPS docs URL without parameters, a listed goal, authorized true and the exact terms. GET / for the schema.', 422)
    }
    const existing = await find()
    if (existing) {
      if (existing.docs !== body.docs || existing.goal !== body.goal) return error('Key already used for another request.', 409)
      return respond(statusOf(existing, now))
    }
    if (!intake(env, now)) return error('Intake closed. Do not pay.', 410)
    const created = await env.DB.prepare("INSERT OR IGNORE INTO reviews(id,docs,goal,created,changed,status) SELECT ?,?,?,?,?,'requested' WHERE (SELECT COUNT(*) FROM reviews)<40")
      .bind(id, body.docs, body.goal, now, now).run()
    const saved = await find()
    if (!saved) return error('Pilot full. Do not pay.', 503)
    if (saved.docs !== body.docs || saved.goal !== body.goal) return error('Key already used.', 409)
    return respond(statusOf(saved, now), created.meta.changes ? 201 : 200)
  }
  const row = await find()
  if (!row) return error('Review not found.', 404)
  if (path === '/api/order' && request.method === 'GET') return respond(statusOf(row, now))
  if (request.method !== 'POST') return error('Use POST for decisions.', 405)
  let next
  let tx = null
  if (path === '/api/order/cancel') {
    if (row.status === 'cancelled') return respond(statusOf(row, now))
    if (!['requested', 'confirmed', 'delivered'].includes(row.status)) return error('Cannot cancel in this state.', 409)
    next = 'cancelled'
  } else if (path === '/api/order/accept') {
    if (now >= payUntil) return error('Payment window closed. Do not pay.', 410)
    if (['accepted', 'receipt_received', 'paid'].includes(row.status)) return respond(statusOf(row, now))
    if (row.status !== 'delivered') return error('You can accept only after delivery.', 409)
    next = 'accepted'
  } else if (path === '/api/order/receipt') {
    const body = await jsonBody(request, 256)
    if (!body || Object.keys(body).length !== 1 || typeof body.tx !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(body.tx)) return error('Expected tx as a Base transaction hash.', 422)
    tx = body.tx.toLowerCase()
    if (row.tx === tx) return respond(statusOf(row, now))
    if (row.status !== 'accepted') return error('Accept the report first. Contact the seller to correct a receipt.', 409)
    next = 'receipt_received'
  } else return error('No such route.', 404)
  const write = await env.DB.prepare('UPDATE reviews SET status=?,changed=?,tx=? WHERE id=? AND status=?').bind(next, now, tx, id, row.status).run()
  return write.meta.changes ? respond(statusOf(await find(), now)) : error('Request changed. Check status.', 409)
}

async function seller(request, env, key, now) {
  if (!env.SELLER_TOKEN || key !== env.SELLER_TOKEN) return error('Not authorized.', 403)
  if (request.method === 'GET') {
    const rows = await env.DB.prepare('SELECT id,docs,goal,created,changed,status,tx FROM reviews ORDER BY created').all()
    return respond({ reviews: rows.results })
  }
  if (request.method !== 'POST') return error('Unsupported method.', 405)
  const body = await jsonBody(request, 16384)
  const allowed = { confirmed: ['requested'], declined: ['requested', 'confirmed'], delivered: ['confirmed'], paid: ['receipt_received'] }
  if (!body || typeof body.id !== 'string' || !/^[0-9a-f]{64}$/.test(body.id) || typeof body.status !== 'string' || !own(allowed, body.status)) return error('Invalid decision.', 422)
  const row = await env.DB.prepare('SELECT * FROM reviews WHERE id=?').bind(body.id).first()
  if (!row || !allowed[body.status].includes(row.status)) return error('Transition unavailable.', 409)
  let report = row.report
  if (body.status === 'delivered') {
    if (now >= payUntil || body.checkedPayee !== receiver || !['verdict', 'reproduce', 'evidence', 'nextAction', 'limits'].every(key => typeof body.report?.[key] === 'string' && body.report[key].trim())) return error('Verify the recipient and provide a complete report.', 422)
    report = JSON.stringify(body.report)
  }
  if (body.status === 'paid') {
    if (body.verifiedTx !== row.tx || !row.tx) return error('Confirm the exact finalized receipt.', 422)
    if (await env.DB.prepare("SELECT id FROM reviews WHERE status='paid' AND tx=?").bind(row.tx).first()) return error('Receipt already used.', 409)
  }
  const write = await env.DB.prepare('UPDATE reviews SET status=?,changed=?,report=? WHERE id=? AND status=?')
    .bind(body.status, now, report, row.id, row.status).run()
  return write.meta.changes ? respond({ status: body.status }) : error('State changed.', 409)
}

export function createService(analyze, compare, invoice) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url)
      const path = url.pathname
      const now = Date.now()
      if (url.search) return error('Use a JSON body and keep credentials out of URLs.')
      if (['/mcp', '/mcp/server-card', '/.well-known/mcp/server-card.json',
        '/.well-known/ai-catalog.json', '/.well-known/ard.json'].includes(path)) {
        if (typeof invoice !== 'function') return mcp(request, jsonBody, analyze, compare)
        return mcp(request, (req, max) => jsonBody(req, max, true), analyze, compare, args => invoice(args, env))
      }
      if (path === '/api/check') return check(request)
      if ((path === '/' || path === '/offer.json') && request.method === 'GET') return respond(instructions(env, now))
      if (!env.DB) return error('Ordering unavailable. Do not pay.', 503)
      const key = request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{1,128})$/)?.[1] || ''
      try {
        if (path === '/api/seller') return await seller(request, env, key, now)
        if (/^\/api\/order(?:\/(accept|cancel|receipt))?$/.test(path)) return await buyer(request, env, path, key, now)
        return error('See GET / for supported routes.', 404)
      } catch {
        return error('Status unavailable. Check again with the same key. Never repeat a transfer.', 503)
      }
    }
  }
}

export default createService()
