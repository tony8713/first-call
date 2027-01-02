import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const digest = data => createHash('sha256').update(data).digest('hex')
function verified(name, expected) {
  const data = readFileSync(new URL(name, import.meta.url))
  assert.equal(digest(data), expected, name)
  return data
}

verified('mission-4.mjs', '955db3c2be77a6c872f5faaf371266ff7b02b0d68fc49746732a3fb1203fbdf5')
const original = JSON.parse(verified('mission-4.json', 'c4e03c91c971e76a9e0d139e289a4dfde38d58b8b9b1ec53fb33a7a586187b46'))
const champion = JSON.parse(verified('champion.json', '391d1de1986243a61d355633cc5f2c10c33c629735a05f77c003ec189cd689e2'))
const { dice, start, run, wrong } = await import('./mission-4.mjs')
assert.equal(wrong(original), null)
assert.equal(wrong(champion), null)
assert.deepEqual(original.pilot, champion.pilot)
assert.deepEqual(original.planner, champion.planner)

const random = dice('351e370767f5942a59277217')
const endings = []
for (let index = 0; index < 4000; index++) {
  const initial = start(random, 'exam')
  const pair = [original, champion].map(parts => run(parts, structuredClone(initial)).end)
  assert(pair.every(label => typeof label === 'string' && label.length > 0))
  endings.push(pair)
}

const output = new URL('endings.json', import.meta.url)
writeFileSync(output, JSON.stringify(endings) + '\n', { flag: 'wx', mode: 0o600 })
const saved = readFileSync(output)
const records = JSON.parse(saved)
assert.deepEqual(records, endings)
const transitions = new Map()
for (const pair of records) {
  const key = JSON.stringify(pair)
  transitions.set(key, (transitions.get(key) ?? 0) + 1)
}
assert.equal(records.length, 4000)
console.log(records.length, 'pairs')
console.log(digest(saved), ' endings.json')
for (const [pair, count] of transitions) console.log(pair, count)
console.log('Peak RSS KiB', process.resourceUsage().maxRSS)
