function mount({ measure, n }) {
  const get = id => document.getElementById(id)
  const policy = get('policy')
  const rank = get('rank')
  let sorted

  function show() {
    const k = rank.valueAsNumber
    const { id, a, b, d } = sorted[k - 1]
    get('position').textContent = k
    get('marker').setAttribute('transform', `translate(${k - 1})`)
    get('marker').setAttribute('opacity', '1')
    get('detail').textContent = `Factory ${id} · ${a}/96 → ${b}/96 correct · ${(Math.abs(d) * 100 / n).toFixed(2)} pp ${d < 0 ? 'gain' : d ? 'loss' : 'change'}`
  }

  function update() {
    const i = policy.selectedIndex
    const result = measure(i)
    sorted = result.sorted
    get('chart').innerHTML = result.html
    document.querySelectorAll('tbody tr').forEach((tr, j) => tr.classList.toggle('active', i === j))
    show()
  }

  policy.parentElement.hidden = get('inspect').hidden = false
  policy.onchange = update
  rank.oninput = show
  update()
}
