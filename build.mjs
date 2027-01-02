import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { signalLab } from './build-signal.mjs'

const source = name => readFile(new URL(name, import.meta.url), 'utf8')
const root = new URL('./dist/', import.meta.url)
await mkdir(root, { recursive: true })
const digest = (text, encoding = 'hex') => createHash('sha256').update(text).digest(encoding)
const raw = await source('check.mjs')
const datasets = {
  solanaExample: JSON.parse(await source('examples/solana.json')),
  baseExample: JSON.parse(await source('examples/base.json'))
}
const definitions = Object.entries(datasets).map(([key, value]) => 'const ' + key + ' = ' + JSON.stringify(value)).join('\n')
const common = raw.replace(/^export /gm, '') + '\n' + definitions + '\n'
const cli = (await source('cli.mjs')).replace(/^import .* from '\.\/.*\n/gm, '')
const command = common + 'const firstCallOrder = ' + JSON.stringify(JSON.parse(await source('offer.json'))) + '\n' + cli
const script = '"use strict"\n' + common + await source('browser.js')
const css = await source('style.css')
if (/<\/script/i.test(script) || /<\/style/i.test(css) || /^import /m.test(script) || command.includes("from './")) {
  throw new Error('Unexpected content in standalone assets')
}
const page = (await source('page.html')).replace('@JS_HASH@', digest(script, 'base64'))
  .replace('@CSS_HASH@', digest(css, 'base64')).replace('@CSS@', () => css).replace('@SCRIPT@', () => script)
const freeTests = JSON.parse(await source('examples/price-tests.json'))
if (freeTests.edition !== 'sample' || freeTests.cases.length !== 8) throw new Error('Expected the eight public examples')
const coverage = JSON.parse(await source('examples/coverage.json'))
const scenarios = coverage.groups.flatMap(group => [...group.free, ...group.additional])
const sampleIds = coverage.networks.flatMap(network =>
  coverage.groups.flatMap(group => group.free.map(id => network + '.' + id)))
if (coverage.networks.join() !== 'base,solana' || scenarios.length !== 32 || new Set(scenarios).size !== 32 ||
    scenarios.some(id => !/^[a-z0-9-]+$/.test(id)) || sampleIds.length !== freeTests.count ||
    freeTests.cases.some(item => !sampleIds.includes(item.id)) ||
    coverage.sampleCount !== 8 || coverage.totalCount !== 64 || coverage.additionalCount !== 56) {
  throw new Error('Coverage must describe the same eight examples and 56 additional cases')
}
const html = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const counts = coverage.groups.map(({ topic, free, additional }) => {
  const pair = '<td>' + free.length + '</td><td>' + additional.length + '</td>'
  return '<tr><th scope="row">' + html(topic) + '</th>' + pair + pair + '</tr>'
}).join('\n')
const caseList = coverage.groups.map(({ topic, free, additional }) => {
  const items = [...free, ...additional].map(name => {
    const ids = coverage.networks.map(chain => '<code>' + chain + '.' + name + '</code>').join('')
    const badge = free.includes(name) ? '<small class="free">Free</small>' : '<small>Extra</small>'
    return '<li>' + ids + badge + '</li>'
  })
  return '<div class="inventory"><h3>' + html(topic) + '</h3><ul>' + items.join('') + '</ul></div>'
}).join('\n')
const fixtureScript = '"use strict"\n' + raw.replace(/^export /gm, '') + '\nconst samples = ' +
  JSON.stringify(freeTests) + '\n' + await source('fixtures.js')
const fixtureStyle = css + '\n' + await source('fixtures.css')
if (/<\/script/i.test(fixtureScript) || /<\/style/i.test(fixtureStyle)) throw new Error('Unexpected markup')
const casePage = (await source('fixtures.html')).replace('@JS_HASH@', digest(fixtureScript, 'base64'))
  .replace('@COVERAGE_ROWS@', () => counts).replace('@CASE_LIST@', () => caseList)
  .replace('@WORKED_EXAMPLE@', () => html(JSON.stringify(coverage.workedExample, null, 2)))
  .replace('@CSS_HASH@', digest(fixtureStyle, 'base64')).replace('@CSS@', () => fixtureStyle).replace('@SCRIPT@', () => fixtureScript)
const discoveryScript = '"use strict"\n' + await source('discovery.js')
const discoveryStyle = css + '\n' + await source('discovery.css')
if (/<\/script/i.test(discoveryScript) || /<\/style/i.test(discoveryStyle)) throw new Error('Unexpected markup')
const discoveryPage = (await source('discovery.html')).replace('@JS_HASH@', digest(discoveryScript, 'base64'))
  .replace('@CSS_HASH@', digest(discoveryStyle, 'base64')).replace('@CSS@', () => discoveryStyle).replace('@SCRIPT@', () => discoveryScript)
const pairedScript = '"use strict"\n' + await source('paired.js')
const pairedStyle = css + '\n' + await source('paired.css')
if (/<\/script/i.test(pairedScript) || /<\/style/i.test(pairedStyle)) throw new Error('Unexpected markup')
const pairedPage = (await source('paired.html')).replace('@JS_HASH@', digest(pairedScript, 'base64'))
  .replace('@CSS_HASH@', digest(pairedStyle, 'base64')).replace('@CSS@', () => pairedStyle).replace('@SCRIPT@', () => pairedScript)
const signalResults = await source('signal-results.json')
const dataset = JSON.parse(signalResults)
const policies = ['candidate', 'stable', 'frozen', 'shuffled', 'nearest']
const columns = ['usual', 'shifted'].flatMap(condition => policies.map(policy => condition + '_' + policy))
if (dataset.seed !== 3690391961 || dataset.calibrationPerFactory !== 48 ||
    dataset.trialsPerConditionPerFactory !== 96 || dataset.columns.join() !== columns.join() ||
    dataset.rows.length !== 512 || dataset.rows.some(row => row.length !== columns.length ||
      row.some(value => !Number.isInteger(value) || value < 0 || value > 96))) {
  throw new Error('Unexpected Signal Lab results')
}
const signalStyle = css + '\n' + await source('signal.css')
const signalScript = '"use strict"\n' + (await source('build-signal.mjs')).replace(/^export /gm, '') +
  await source('signal.js') + '\nmount(signalLab(' + JSON.stringify(dataset) + '))'
if (/<\/script/i.test(signalScript) || /<\/style/i.test(signalStyle)) throw new Error('Unexpected markup')
const { names, measure, pct } = signalLab(dataset)
const signalParts = {
  CSS: signalStyle,
  SCRIPT: signalScript,
  CSS_HASH: digest(signalStyle, 'base64'),
  JS_HASH: digest(signalScript, 'base64'),
  API: 'https://first-call-api-tony.worker.beacon.host/v1/signal-lab',
  DATA: encodeURIComponent(signalResults).replaceAll('%2C', ','),
  CHART: measure(0).html,
  OPTIONS: names.map(name => '<option>' + name + '</option>').join(''),
  TABLE: names.map((name, i) => {
    const { a, b } = measure(i)
    return `<tr${i ? '' : ' class="active"'}><th scope="row">${name}</th><td>${pct(a)}%</td><td>${pct(b)}%</td><td>${pct(a - b)}</td></tr>`
  }).join('')
}
const signalPage = (await source('signal.html')).replace(/@([A-Z_]+)@/g, (_, key) => signalParts[key])
if (Buffer.byteLength(signalPage) > 95000) throw new Error('Signal Lab page too large')
const files = {
  'signal.html': signalPage,
  'signal-results.json': signalResults,
  'paired.html': pairedPage,
  'discovery.html': discoveryPage,
  'fixtures.html': casePage,
  'coverage.json': JSON.stringify(coverage),
  'price-tests.json': JSON.stringify(freeTests),
  'index.html': page,
  'First-Call.html': page,
  'first-call.mjs': command,
  'offer.json': await source('offer.json'),
  'solana.json': await source('examples/solana.json'),
  'base.json': await source('examples/base.json')
}
const list = []
for (const [name, contents] of Object.entries(files)) {
  await writeFile(new URL(name, root), contents)
  list.push(digest(contents) + '  ' + name)
}
await writeFile(new URL('SHA256SUMS', root), list.join('\n') + '\n')
await writeFile(new URL('_headers', root), await source('headers.txt'))
