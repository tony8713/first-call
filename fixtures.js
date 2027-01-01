const get = id => document.getElementById(id)
const names = {
  'second-mint': 'USDC listed second',
  'one-over': 'One micro above limit',
  'same-multiset': 'Choices reversed',
  'price-drift': 'Header price changed'
}
const rows = []
let selection = 0
function selectCase(index) {
  selection = index
  const { input, why, expected } = samples.cases[index]
  rows.forEach((button, item) => button.setAttribute('aria-pressed', String(item === index)))
  get('chain').textContent = input.network === 'eip155:8453' ? 'BASE' : 'SOLANA'
  get('price').textContent = expected.amountUsdc || 'No price'
  get('currency').hidden = !expected.amountUsdc
  get('expected').textContent = expected.status.replaceAll('_', ' ')
  get('reason').textContent = why
  get('raw').textContent = JSON.stringify(input, null, 2)
  get('raw').scrollTop = 0
  get('copy').textContent = 'Copy input'
}
for (const [index, item] of samples.cases.entries()) {
  const button = document.createElement('button')
  button.type = 'button'
  const network = document.createElement('small')
  const label = document.createElement('span')
  const state = document.createElement('b')
  network.textContent = item.id.split('.')[0].toUpperCase()
  label.textContent = names[item.id.split('.')[1]]
  state.textContent = '→'
  button.append(network, label, state)
  button.onclick = () => selectCase(index)
  rows.push(button)
  get('cases').append(button)
}
get('copy').onclick = async () => {
  const chosen = selection
  try {
    await navigator.clipboard.writeText(get('raw').textContent)
    if (chosen === selection) get('copy').textContent = 'Copied'
  } catch {
    const range = document.createRange()
    range.selectNodeContents(get('raw'))
    window.getSelection().removeAllRanges()
    window.getSelection().addRange(range)
    get('copy').textContent = 'Select & copy'
  }
}
get('run').onclick = () => {
  let passed = 0
  samples.cases.forEach(({ input, expected }, index) => {
    const actual = preview(input)
    const ok = Object.keys(expected).every(key => (actual[key] ?? null) === expected[key])
    rows[index].lastElementChild.textContent = ok ? 'Pass' : 'Fail'
    if (ok) passed += 1
  })
  get('result').textContent = passed + ' of ' + rows.length + ' matched the expected output in First Call.'
}
get('downloadSample').onclick = () => {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(samples)], {type: 'application/json'}))
  link.download = 'first-call-sample.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1500)
}
selectCase(0)
