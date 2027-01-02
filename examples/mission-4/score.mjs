import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const [, , option = '--summary', ...extra] = process.argv
if (extra.length || !['--summary', '--sample', '--full'].includes(option)) {
  throw new Error('Choose --summary, --sample or --full.')
}
const raw = readFileSync(new URL('endings.json', import.meta.url))
assert.equal(createHash('sha256').update(raw).digest('hex'), 'b04d18742e3dcf28284c3818ba6c786c3f153b9c2645e89c3b1cacf76e8cdef1', 'Unexpected endings.json')
const pairs = JSON.parse(raw)
assert.equal(pairs.length, 4000)
const groups = { bothPassed: [], bothFailed: [], gains: [], losses: [] }
const transitions = new Map()
for (const [index, [before, after]] of pairs.entries()) {
  const first = before === 'landed'
  const second = after === 'landed'
  const outcome = first ? (second ? 'bothPassed' : 'losses') : (second ? 'gains' : 'bothFailed')
  groups[outcome].push(index)
  if (!transitions.has(before)) transitions.set(before, new Map())
  const row = transitions.get(before)
  row.set(after, (row.get(after) ?? 0) + 1)
}

if (option === '--summary') {
  const { bothPassed, bothFailed, gains, losses } = groups
  const results = {
    pairs: pairs.length,
    beforePassed: bothPassed.length + losses.length,
    afterPassed: bothPassed.length + gains.length,
    bothPassed: bothPassed.length,
    bothFailed: bothFailed.length,
    gains: gains.length,
    losses: losses.length,
    net: gains.length - losses.length,
    lossIndices: losses,
    transitions: Object.fromEntries(Array.from(transitions, ([key, row]) => [key, Object.fromEntries(row)]))
  }
  console.log(JSON.stringify(results, null, 2))
} else {
  const ids = option === '--sample'
    ? Object.values(groups).flatMap(group => group.slice(0, 3))
    : Array.from(pairs.keys())
  const rows = side => ids.map(index => ({
    id: 'case' + index,
    group: 'exam',
    passed: pairs[index][side] === 'landed'
  }))
  const gate = { minCoverageBps: 10000, maxLosses: { exam: 0 } }
  console.log(JSON.stringify({ before: rows(0), after: rows(1), gate }))
}
