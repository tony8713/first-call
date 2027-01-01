const forbidden = new Set(['__proto__', 'prototype', 'constructor'])
const credential = /^(?:sk[-_]|pk_(?:live|test)_|rk_live_|gh[pousr]_|github_pat_|xox[baprs]-|glpat-|AIza|AKIA|ASIA|hf_|npm_|eyJ[A-Za-z0-9_-]{12}|(?:bearer|password|secret|api[-_]?key|access[-_]?token)[-_])/i

function check(ok) {
  if (!ok) throw new TypeError('Invalid paired evaluation')
}

function label(value, max) {
  check(typeof value === 'string' && value.length <= max &&
    /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(value) &&
    !forbidden.has(value) && !credential.test(value))
}

function record(value) {
  check(value !== null && typeof value === 'object' && !Array.isArray(value))
  const proto = Object.getPrototypeOf(value)
  check(proto === Object.prototype || proto === null)
  return Reflect.ownKeys(value).length
}

function fields(value, keys) {
  check(record(value) === keys.length)
  for (const key of keys) check(Object.hasOwn(value, key))
}

function list(value, min, max) {
  check(Array.isArray(value) && value.length >= min && value.length <= max)
  check(Reflect.ownKeys(value).length === value.length + 1)
}

function limit(value, min, max) {
  check(Number.isInteger(value) && value >= min && value <= max)
}

function outcome(value) {
  if (typeof value === 'boolean') return value
  list(value, 2, 16)
  let stable = true
  for (let i = 0; i < value.length; i++) {
    check(typeof value[i] === 'boolean')
    if (value[i] !== value[0]) stable = false
  }
  return stable ? value[0] : null
}

function cause(pair) {
  if (pair.duplicate) return 'duplicate'
  if (!pair.before) return 'missingBefore'
  if (!pair.after) return 'missingAfter'
  if (pair.groups.size > 1) return 'groupConflict'
  if (pair.unstable) return 'unstable'
}

function coverage(doc) {
  const gated = Object.hasOwn(doc, 'gate')
  fields(doc, gated ? ['before', 'after', 'gate'] : ['before', 'after'])
  const cases = new Map()
  const names = new Set()
  for (const side of ['before', 'after']) {
    list(doc[side], 1, 5000)
    for (const row of doc[side]) {
      fields(row, ['id', 'group', 'passed'])
      const { id, group, passed } = row
      label(id, 40)
      label(group, 24)
      names.add(group)
      check(names.size <= 32)
      const pair = cases.get(id) ?? { groups: new Set() }
      if (pair[side]) pair.duplicate = true
      pair[side] = true
      pair.groups.add(group)
      if (outcome(passed) === null) pair.unstable = true
      cases.set(id, pair)
    }
  }

  if (gated) {
    fields(doc.gate, ['minCoverageBps', 'maxLosses'])
    const { minCoverageBps, maxLosses } = doc.gate
    limit(minCoverageBps, 1, 10000)
    fields(maxLosses, [...names])
    for (const name of names) limit(maxLosses[name], 0, 5000)
  }

  const groups = new Map()
  for (const group of [...names].sort()) {
    groups.set(group, { group, seen: 0, scored: 0, excluded: 0, excludedInBothLogs: 0,
      byCause: { duplicate: 0, missingBefore: 0, missingAfter: 0, groupConflict: 0, unstable: 0 } })
  }
  for (const pair of cases.values()) {
    const reason = cause(pair)
    for (const name of pair.groups) {
      const stats = groups.get(name)
      stats.seen++
      if (!reason) stats.scored++
      else {
        stats.excluded++
        stats.byCause[reason]++
        if (pair.before && pair.after) stats.excludedInBothLogs++
      }
    }
  }
  for (const stats of groups.values()) {
    stats.coverageBps = Math.floor(10000 * stats.scored / stats.seen)
  }
  return { groups: [...groups.values()] }
}

try {
  const chunks = []
  let size = 0
  for await (const chunk of process.stdin) {
    size += chunk.length
    check(size <= 800 * 1024)
    chunks.push(chunk)
  }
  const input = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
  console.log(JSON.stringify(coverage(JSON.parse(input)), null, 2))
} catch {
  console.error('Invalid paired v1 input (maximum 800 KiB)')
  process.exitCode = 1
}
