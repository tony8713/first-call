export function signalLab(dataset) {
  const names = ['All sensors', 'Coordinates only', 'Initial weights', 'Shuffled labels', 'Nearest by coordinates']
  const { rows, trialsPerConditionPerFactory: n } = dataset
  const total = rows.length * n
  const pct = x => (100 * x / total).toFixed(2)

  function measure(i) {
    const sorted = rows.map((r, id) => ({ id, a: r[i], b: r[i + 5], d: r[i] - r[i + 5] })).sort((x, y) => y.d - x.d)
    const a = sorted.reduce((s, r) => s + r.a, 0)
    const b = sorted.reduce((s, r) => s + r.b, 0)
    const lost = sorted.filter(r => r.d > 0).length
    const tied = sorted.filter(r => !r.d).length
    const bars = sorted.map((r, k) => 'M' + k + ' 0v' + r.d).join('')
    const html = `
      <h3>${pct(a)}% → ${pct(b)}%</h3>
      <p>${names[i]} · usual hint → reversed hint</p>
      <p>${a.toLocaleString('en-US')} → ${b.toLocaleString('en-US')} correct out of 49,152</p>
      <p>${lost} factories declined · ${tied} tied · ${512 - lost - tied} improved</p>
      <p class="scale">Accuracy loss in percentage points</p>
      <div class="plot">
        <div class="axis vertical"><span>+100</span><span>+50</span><span>0</span><span>−50</span><span>−100</span></div>
        <svg viewBox="0 -96 512 192" preserveAspectRatio="none" role="img" aria-label="512 factories ranked by loss from ${(sorted[0].d * 100 / n).toFixed(2)} to ${(sorted[511].d * 100 / n).toFixed(2)} points. Negative values mean improvement.">
          <path d="M0 -48h512M0 48h512" stroke="#526074"/>
          <path d="${bars}" transform="translate(.5 0) scale(1 -1)" stroke="#e6fc85" stroke-width="1.1"/>
          <path d="M0 0h512" stroke="white"/>
          <path id="marker" d="M1 -96v192" stroke="#ff936b" stroke-width="3" opacity="0"/>
        </svg>
      </div>
      <div class="axis horizontal"><span>1 · largest loss</span><span>512 · smallest loss</span></div>`
    return { html, sorted, a, b }
  }

  return { names, measure, pct, n }
}
