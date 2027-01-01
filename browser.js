const byId = key => document.getElementById(key)
const write = (key, value) => { byId(key).textContent = value }
const statuses = {
  within_limit: 'Within limit',
  over_limit: 'Over limit',
  ambiguous: 'Ambiguous price',
  no_exact_usdc: 'No USDC match',
  conflict: 'Quote mismatch',
  invalid: 'Cannot read quote',
  empty: 'Waiting for a quote'
}

let report
let isExample = false
function render() {
  const network = byId('chain').value
  const text = byId('quote').value.trim()
  const header = byId('encoded').value.trim()
  const input = { network, limitUsdc: byId('limit').value.trim() }
  try {
    if (text) input.quote = JSON.parse(text)
    if (header) input.paymentRequired = header
    report = text || header ? preview(input) : { status: 'empty', detail: 'Paste a public quote or select an example.' }
  } catch {
    report = { status: 'invalid', spendingAuthorized: false, detail: 'The quote body must be valid JSON.' }
  }
  const hasPrice = report.amountUsdc !== undefined
  const matching = report.status === 'within_limit'
  write('amount', report.amountUsdc || '···')
  write('unit', hasPrice ? 'USDC' : '')
  write('state', isExample ? 'EXAMPLE' : 'LOCAL')
  const positions = Object.entries(report.indices || {}).filter(([, index]) => index !== null)
  write('position', positions.map(([key, index]) => key + '[' + index + ']').join(' · ') || 'None')
  write('atomic', report.amountAtomic || 'Unavailable')
  write('precision', hasPrice ? report.decimals : 'Unavailable')
  write('comparison', report.status === 'conflict' ? 'Disagree' : report.comparedHeaderAndBody ? 'Price fields agree' : 'Unchecked')
  write('verdict', statuses[report.status])
  write('message', matching && report.optionCount > 1 ?
    'Matched the mint first. Only the amount in that same option belongs to USDC.' : report.detail)
  write('network', network === 'eip155:8453' ? 'Base' : 'Solana')
  write('asset', networks[network])
  byId('verdict').dataset.tone = matching ? 'pass' : report.status === 'empty' ? 'idle' : 'stop'
  byId('download').disabled = !text && !header
}
function sample(data) {
  byId('chain').value = data.network
  byId('limit').value = data.limitUsdc
  byId('quote').value = JSON.stringify(data.quote, null, 2)
  byId('encoded').value = ''
  byId('extra').open = false
  isExample = true
  render()
}
for (const id of ['chain', 'limit', 'quote', 'encoded']) {
  byId(id).addEventListener('input', () => { isExample = false; render() })
}
byId('solana-example').onclick = () => sample(solanaExample)
byId('base-example').onclick = () => sample(baseExample)
byId('clear').onclick = () => {
  byId('quote').value = ''
  byId('encoded').value = ''
  isExample = false
  render()
  byId('quote').focus()
}
byId('download').onclick = () => {
  const data = JSON.stringify({ ...report, example: isExample }, null, 2) + '\n'
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
  link.href = url
  link.download = 'first-call.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1200)
}
if (Date.now() >= Date.parse(firstCallOrder.requests_close_utc)) {
  write('jump', 'Field reports ↓')
  write('terms', 'This pilot has closed. Read the three example reports for the evidence and suggested fixes.')
  write('close', 'No new orders or prepayments.')
  byId('book').href = firstCallOrder.order.github
  write('book', 'Read reports ↗')
}
sample(solanaExample)
