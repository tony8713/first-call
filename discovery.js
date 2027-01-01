const el = id => document.getElementById(id)
const spec = el('spec')
const endpoint = 'https://first-call-api-tony.worker.beacon.host/v1/discovery-preview'
let result
let pending

function reset() {
  pending?.abort()
  pending = null
  result = null
  el('run').disabled = false
  el('download').disabled = true
  el('status').textContent = ''
  for (const id of ['before', 'after']) el(id).setAttribute('aria-pressed', 'false')
  el('route').textContent = 'YOUR ROUTE'
  el('state').textContent = 'UNSENT'
  el('amount').textContent = 'Awaiting preview'
  el('verdict').hidden = true
  el('message').textContent = 'Review your JSON before sending.'
  for (const id of ['auth', 'protocols', 'cause']) el(id).textContent = 'Pending'
  el('warnings').textContent = ''
}

function show(route, warnings = []) {
  el('route').textContent = route.method + ' ' + route.path
  el('state').textContent = result ? 'API RESULT' : 'EXAMPLE'
  el('amount').textContent = route.priceHint || 'No price'
  el('verdict').hidden = false
  el('verdict').textContent = route.priceHint ? 'Price visible' : 'No display hint'
  el('verdict').dataset.tone = route.priceHint ? 'pass' : 'stop'
  el('message').textContent = route.fixes.join(' ') || 'No fixes suggested for this operation.'
  el('auth').textContent = route.authHint || 'Unspecified'
  el('protocols').textContent = route.protocols.join(', ') || 'None shown'
  el('cause').textContent = route.causes.join(', ') || 'None'
  el('warnings').textContent = [...warnings, ...route.warnings].join(' · ')
  el('download').disabled = !result
}

function example(fixed) {
  reset()
  el(fixed ? 'after' : 'before').setAttribute('aria-pressed', 'true')
  const currency = fixed ? 'USD' : 'USDC'
  spec.value = `{
  "openapi": "3.1.0",
  "info": {"title": "News", "version": "1"},
  "paths": {"/news": {"get": {
    "x-payment-info": {
      "price": {"mode": "fixed",
        "amount": "0.01", "currency": "${currency}"},
      "protocols": [{"x402": {}}]
    },
    "responses": {"200": {"description": "News"}}
  }}}
}`
  show({
    method: 'GET', path: '/news', authHint: 'paid',
    priceHint: fixed ? '0.01 USD' : null, protocols: fixed ? ['x402'] : [],
    causes: fixed ? [] : ['DISPLAY_CURRENCY'],
    warnings: fixed ? [] : ['L2_PRICE_MISSING_ON_PAID', 'L2_PROTOCOLS_MISSING_ON_PAID'],
    fixes: [fixed ? 'USD reveals the price and x402. The route still requires payment. The display field does not change settlement.'
      : 'USDC hides both hints here. For a dollar price, use USD in price.currency and keep USDC settlement in protocol metadata. Try the USD fix.']
  })
  el('status').textContent = 'Local example. Nothing sent.'
}
el('before').onclick = () => example(false)
el('after').onclick = () => example(true)
spec.oninput = reset
el('clear').onclick = () => {
  reset()
  spec.value = ''
  spec.focus()
}
el('run').onclick = async () => {
  reset()
  const body = spec.value
  const status = el('status')
  if (new Blob([body]).size > 800 * 1024) {
    status.textContent = 'Reduce the document to 800 KiB or less.'
    return
  }
  try {
    const doc = JSON.parse(body, (key, value) => {
      if (typeof value === 'string' && (
        /^\s*(?:Bearer\s+[A-Za-z0-9_.-]{12,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|sk-(?:proj-)?[A-Za-z0-9_-]{24,})/i.test(value) ||
        (value.length > 7 && /^(?:private_?key|access_?token|payment-signature|x-payment|client_?secret|cookie|password|authorization|api_?key)$/i.test(key))
      )) throw Error('credentials')
      return value
    })
    const count = Object.values(doc.paths).flatMap(item => Object.keys(item))
      .filter(key => /^(get|post|put|delete|patch|head|options|trace)$/i.test(key)).length
    if (count !== 1) throw Error()
  } catch (error) {
    status.textContent = error.message === 'credentials'
      ? 'Possible credential detected. Remove it before sending. Nothing sent.'
      : 'Use valid OpenAPI JSON with one method on one path.'
    return
  }
  const request = pending = new AbortController()
  el('run').disabled = true
  status.textContent = 'Checking your route…'
  const timer = setTimeout(() => request.abort(), 20000)
  try {
    const response = await fetch(endpoint, {
      method: 'POST', body, headers: { 'Content-Type': 'application/json' },
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: request.signal
    })
    if (pending !== request) return
    if (response.status === 400 || response.status === 413) {
      status.textContent = 'Check the OpenAPI version, info, inline operation and price metadata.'
      return
    }
    if (!response.ok) throw Error()
    const data = await response.json()
    if (pending !== request) return
    if (data.schema !== 'first-call/discovery/v1' || data.spendingAuthorized !== false ||
        data.operations !== 1 || data.routes.length !== 1) throw Error()
    result = data
    show(data.routes[0], data.warnings)
    status.textContent = 'Preview ready. Save the result as JSON.'
  } catch {
    if (pending === request) {
      reset()
      status.textContent = 'Preview unavailable. Try again later or explore the local examples.'
    }
  } finally {
    clearTimeout(timer)
    if (pending === request) {
      pending = null
      el('run').disabled = false
    }
  }
}
el('download').onclick = () => {
  if (!result) return
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }))
  link.download = 'first-call-discovery.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
el('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(el('curl').textContent)
    el('copy').textContent = 'Copied'
  } catch {
    window.getSelection().selectAllChildren(el('curl'))
    el('copy').textContent = 'Copy selection'
  }
}
example(false)
