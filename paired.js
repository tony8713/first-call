const el = id => document.getElementById(id)
const input = el('input')
const sample = [
  ['address',true,true],['cancel',false,true],['delivery',true,true],
  ['invoice',[false,false],true],['tracking',true,true],
  ['dispute',false,false],['refund',true,false],['tax',true,true]
]
const rows = side => sample.map(([id,before,after],i) => ({
  id,group:i<5?'common':'rare',passed:side==='before'?before:after
}))
const validLabel = (v,n) => typeof v==='string' && v.length<=n &&
  /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(v) &&
  !/^(prototype$|constructor$|sk[-_]|pk_(?:live|test)|rk_live_|glpat-|hf_|npm_|gh[pousr]_|github_pat_|xox[baprs]-|AKIA|ASIA|AIza|eyJ|bearer|password|secret|api[-_]?key|token|[a-f0-9]{32,})/i.test(v)
const exact = (obj,keys) => obj && typeof obj==='object' && !Array.isArray(obj) &&
  Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k))
const bool = v => typeof v==='boolean'
const integer = (v,min,max) => Number.isInteger(v) && v>=min && v<=max
const counts = () => ({matched:0,beforePassed:0,afterPassed:0,bothPassed:0,bothFailed:0,gains:0,losses:0,net:0})
function compare(data) {
  if (!exact(data,['before','after']) && !exact(data,['before','after','gate'])) return
  const labels = new Set(), ids = new Set()
  for (const log of [data.before,data.after]) {
    if (!Array.isArray(log) || !integer(log.length,1,12)) return
    for (const row of log) {
      if (!exact(row,['id','group','passed'])) return
      const {id,group,passed:p} = row
      if (!validLabel(id,40) || !validLabel(group,24)) return
      if (!bool(p) && !(Array.isArray(p) && integer(p.length,2,16) && p.every(bool))) return
      ids.add(id)
      labels.add(group)
    }
  }
  if (ids.size>12) return
  const g = data.gate
  if (Object.hasOwn(data,'gate') && (!exact(g,['minCoverageBps','maxLosses']) ||
    !integer(g.minCoverageBps,1,10000) || !exact(g.maxLosses,[...labels]) ||
    !Object.values(g.maxLosses).every(v=>integer(v,0,5000)))) return
  const groups = [...labels].sort().map(group=>({group,...counts(),gainedIds:[],lostIds:[],
    maxLosses:g?.maxLosses[group]??null,verdict:'unscored'}))
  const totals = counts()
  const repeats = {both:0,one:0,neither:0}
  const excluded = {duplicate:[],missingBefore:[],missingAfter:[],groupConflict:[],unstable:[]}
  const groupCoverage = new Map(groups.map(({group})=>[group,{seen:0,excludedBoth:0}]))
  const pairs = []
  for (const id of [...ids].sort()) {
    const [a,b] = [data.before,data.after].map(log=>log.filter(r=>r.id===id))
    const reason = a.length>1 || b.length>1 ? 'duplicate' : !a.length ? 'missingBefore' :
      !b.length ? 'missingAfter' : a[0].group!==b[0].group ? 'groupConflict' :
      [a[0],b[0]].some(({passed:p})=>Array.isArray(p)&&p.some(v=>v!==p[0])) ? 'unstable' : null
    for (const label of new Set([...a,...b].map(row=>row.group))) {
      const stats = groupCoverage.get(label)
      stats.seen++
      if (reason && a.length && b.length) stats.excludedBoth++
    }
    if (reason) {
      excluded[reason].push(id)
      continue
    }
    const values = [a[0].passed,b[0].passed]
    repeats[['neither','one','both'][values.filter(Array.isArray).length]]++
    const [before,after] = values.map(v=>bool(v)?v:v[0])
    pairs.push({id,before,after})
    const group = groups.find(r=>r.group===a[0].group)
    const key = before ? after?'bothPassed':'losses' : after?'gains':'bothFailed'
    for (const c of [totals,group]) {
      c.matched++
      c.beforePassed+=Number(before)
      c.afterPassed+=Number(after)
      c[key]++
      c.net+=after-before
    }
    if (before!==after) group[after?'gainedIds':'lostIds'].push(id)
  }
  const coverage = {uniqueIds:ids.size,matched:totals.matched,bps:Math.floor(10000*totals.matched/ids.size)}
  const failedGroups = []
  for (const row of groups) {
    if (!row.matched) row.verdict='no_evidence'
    else if (g) row.verdict=row.losses>row.maxLosses?'fail':'pass'
    if (g && row.verdict!=='pass') failedGroups.push(row.group)
  }
  const coveragePassed = g ? coverage.bps>=g.minCoverageBps : null
  const gate = {verdict:!g?'unscored':coveragePassed&&!failedGroups.length?'pass':'fail',
    minCoverageBps:g?.minCoverageBps??null,failedGroups,coveragePassed}
  return {pairs,groupCoverage,report:{schema:'first-call/paired/v1',spendingAuthorized:false,coverage,excluded,totals,groups,gate,repeats}}
}
function add(parent,tag,value,cls='') {
  const node = document.createElement(tag)
  node.textContent=value
  node.className=cls
  parent.append(node)
  return node
}
function render({pairs,groupCoverage,report},source) {
  const {totals:t,coverage:c,gate,groups} = report
  el('source').textContent=source
  el('gate').textContent='GATE / '+gate.verdict.toUpperCase()
  el('gate').className=gate.verdict
  el('score').textContent=t.matched?t.beforePassed+' → '+t.afterPassed+' passes':'No matched cases'
  el('tracks').replaceChildren()
  if (pairs.length) for (const side of ['Before','After']) {
    const track=add(el('tracks'),'div','','track')
    add(track,'strong',side)
    for (const pair of pairs) {
      const pass=pair[side.toLowerCase()]
      const cell=add(track,'span',pass?'✓':'×',pass?'pass':side==='After'&&pair.before?'loss':'')
      cell.title=pair.id+(pass?' passed':' failed')
      cell.setAttribute('role','img')
      cell.setAttribute('aria-label',cell.title)
    }
    add(track,'b',t[side.toLowerCase()+'Passed'])
  }
  el('movement').textContent='Gained '+t.gains+' · Lost '+t.losses+' · Net '+(t.net>0?'+':'')+t.net
  el('coverage').textContent=c.matched+' of '+c.uniqueIds+' IDs matched · '+c.bps/100+'% coverage'+
    (gate.minCoverageBps?' · '+gate.minCoverageBps/100+'% required':'')
  el('groups').replaceChildren()
  for (const group of groups) {
    const tr=add(el('groups'),'tr','')
    const th=add(tr,'th',group.group)
    th.scope='row'
    add(th,'small',group.verdict.replace('_',' '),group.verdict)
    for (const list of [group.lostIds,group.gainedIds]) add(tr,'td',list.join(', ')||'0')
    add(tr,'td',group.maxLosses??'Off')
    const {seen,excludedBoth} = groupCoverage.get(group.group)
    const scored = group.matched
    const bps = Math.floor(10000*scored/seen)
    const detail = add(el('groups'),'tr','','breakdown')
    add(detail,'td',seen+' seen · '+scored+' scored ('+bps/100+'%) · '+
      (seen-scored)+' excluded ('+excludedBoth+' in both logs)').colSpan=4
  }
  el('report').textContent=JSON.stringify(report,null,2)
}
let pending
function reset() {
  pending?.abort()
  pending=null
  el('send').disabled=false
  el('feedback').textContent=''
}
function load(limit) {
  reset()
  const data={before:rows('before'),after:rows('after').reverse(),gate:{minCoverageBps:8000,maxLosses:{common:1,rare:limit}}}
  input.value=JSON.stringify(data,null,2)
  render(compare(data),'LOCAL SAMPLE')
  el('status').textContent=limit?'Gate passes with one rare loss allowed. Refund still fails.':'Gate fails because refund exceeds the rare group’s zero loss limit.'
}
el('strict').onclick=()=>load(0)
el('relax').onclick=()=>load(1)
el('missing').onclick=()=>{
  reset()
  const after=rows('after').filter(row=>row.id!=='dispute')
  after.find(row=>row.id==='tax').passed=[true,false]
  const data={before:rows('before'),after,gate:{minCoverageBps:7500,maxLosses:{common:1,rare:1}}}
  input.value=JSON.stringify(data,null,2)
  render(compare(data),'LOCAL SAMPLE')
  el('status').textContent='The gate passes at 75% coverage, but only 1 of 3 rare cases scored. Refund regressed, dispute is missing after, and tax has mixed results.'
}
input.oninput=()=>{
  reset()
  el('status').textContent='Showing the previous result. Editor changes are unsent.'
}
function same(a,b) {
  if (a===b) return true
  if (!a || !b || typeof a!=='object' || typeof b!=='object') return false
  if (Array.isArray(a)) return Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>same(v,b[i]))
  return exact(b,Object.keys(a))&&Object.keys(a).every(k=>same(a[k],b[k]))
}
el('send').onclick=async()=>{
  const feedback=el('feedback')
  let data,result
  try {
    if (input.value.length<=819200 && new TextEncoder().encode(input.value).length<=819200) {
      data=JSON.parse(input.value)
      result=compare(data)
    }
  } catch {}
  if (!result) {
    feedback.textContent='Nothing sent. Check the public labels, JSON fields, limits and gate settings.'
    return
  }
  const request=new AbortController()
  pending=request
  const timeout=setTimeout(()=>request.abort(),15000)
  el('send').disabled=true
  feedback.textContent='Checking public JSON…'
  try {
    const body=JSON.stringify(data)
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body))
    const inputSha256=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
    const response=await fetch('https://first-call-api-tony.worker.beacon.host/v1/paired-preview',{
      method:'POST',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
      signal:request.signal,headers:{'Content-Type':'application/json'},body
    })
    if (!response.ok || !same({...result.report,inputSha256},await response.json())) throw new Error()
    if (pending!==request) return
    result.report.inputSha256=inputSha256
    render(result,'FREE PREVIEW')
    el('status').textContent='Free check complete. Gate '+result.report.gate.verdict+'.'
    feedback.textContent='Report updated above. Gate '+result.report.gate.verdict+'.'
  } catch {
    if (pending===request) feedback.textContent='Could not verify the preview. Previous result retained.'
  } finally {
    clearTimeout(timeout)
    if (pending===request) {
      pending=null
      el('send').disabled=false
    }
  }
}
load(0)
