// Untrusted model proposals are data. Only this fixed validator can produce a bundle.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const MARKER = '〔ASR·待確認〕'
// Calibrated on EP60–63/66/69. See review/postrecord-correction-20261106/calibration-round2.json.
export const LIMITS = Object.freeze({ maxPatchLength: 16, maxPatchDistance: 10, maxCueDistance: 12,
  minEpisodeRate: 0.003, maxEpisodeRate: 0.12, maxRejectedRate: 0.30, maxProposalBytes: 1024 * 1024, maxCues: 4000 })
export const digest = value => createHash('sha256').update(value).digest('hex')
const json = value => JSON.stringify(value)
const fail = code => { throw Error('CORRECTION_' + code) }
const assert = (ok, code) => { if (!ok) fail(code) }
function keys(value, required) {
  assert(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).sort().join('|') === [...required].sort().join('|'), 'SCHEMA')
}
export function readRegular(file) {
  let current = path.resolve(file)
  while (true) {
    assert(!fs.lstatSync(current).isSymbolicLink(), 'SYMLINK')
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }
  assert(fs.statSync(file).isFile(), 'REGULAR_FILE_REQUIRED')
  return fs.readFileSync(file)
}
export function distance(a, b) {
  if (a === b) return 0
  a = [...a]; b = [...b]
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next.push(Math.min(next[j-1]+1, row[j]+1, row[j-1]+Number(a[i-1] !== b[j-1])))
    row = next
  }
  return row[b.length]
}
export function parseRaw(raw) {
  const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : raw
  assert(!text.includes('\uFFFD') && !text.includes(MARKER), 'RAW_INVALID')
  const seen = new Set()
  const cues = text.replaceAll('\r', '').trim().split(/\n\s*\n/u).map(block => {
    const lines = block.split('\n')
    assert(/^\d+$/u.test(lines[0]) && /^\d{2}:[0-5]\d:[0-5]\d,\d{3} --> \d{2}:[0-5]\d:[0-5]\d,\d{3}$/u.test(lines[1] ?? ''), 'SRT_INVALID')
    const id = lines[0], timing = lines[1], body = lines.slice(2).join(' ').trim()
    assert(body && !seen.has(id), 'CUE_INVALID'); seen.add(id)
    const seconds = s => { const [h,m,x] = s.replace(',', '.').split(':').map(Number); return h*3600+m*60+x }
    const [start, end] = timing.split(' --> ').map(seconds)
    assert(start < end, 'TIMING_INVALID')
    return { id, timing, start, end, text: body, text_sha256: digest(body) }
  })
  assert(cues.length > 0 && cues.length <= LIMITS.maxCues, 'MATERIAL_TOO_LARGE')
  return cues
}
export function makeRequest({ episode, raw, context, references = [], script = '', candidates = [], budget }) {
  assert(/^ep[1-9]\d*$/u.test(episode), 'EPISODE')
  assert(context && budget && Array.isArray(references) && Array.isArray(candidates) && typeof script === 'string', 'REQUEST')
  return { schema: 'asr-correction-request/v2', episode, raw: { sha256: digest(raw), bytes: Buffer.byteLength(raw) },
    context, script, references: [...new Set([...references, '奎叔', '韭菜之聲'])], candidates, budget, limits: LIMITS, cues: parseRaw(raw) }
}
// Conservatively retain Chinese numerals even where they might be lexical words.
const protectedPattern = /[+\-−＋－]?[0-9０-９]+(?:[.,，．][0-9０-９]+)*(?:[%％]|億|萬|兆|成|倍|點|趴|元|張|口|年|月|日|號|季|天|週|周)?|[零〇一二兩三四五六七八九十百千萬億兆壹貳參肆伍陸柒捌玖拾佰仟]+(?:成|倍|點|趴|元|張|口|年|月|日|號|季|天|週|周)?|買|賣|多頭|空頭|看多|看空|不|沒|無|未|否|昨|今|明|上週|下週|本週|上季|下季|本季/gu
function protectedSpans(text) {
  return [...text.matchAll(protectedPattern)].map(m => ({ text: m[0], start: [...text.slice(0,m.index)].length, end: [...text.slice(0,m.index + m[0].length)].length }))
}
// Only malformed model data is retryable. Source/bundle drift remains a hard hold.
function proposalAssert(ok, code, validation) {
  if (!ok) {
    const error = Error('CORRECTION_PROPOSAL_' + code)
    error.validation = validation
    throw error
  }
}
function proposalKeys(value, required) {
  proposalAssert(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).sort().join('|') === [...required].sort().join('|'), 'SCHEMA')
}
export function parseProposal(bytes) {
  let text = bytes.toString('utf8').trim()
  const fence = /^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/u.exec(text)
  if (fence) text = fence[1]
  try { return JSON.parse(text) } catch { proposalAssert(false, 'JSON') }
}
export function modelInput(request) {
  const at = seconds => `${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(Math.floor(seconds%60)).padStart(2,'0')}`
  return `episode=${request.episode}\nreviewed_cue_count=${request.cues.length}\nlast_cue_id=${request.cues.at(-1).id}\n` +
    `names=${json(request.references)}\n<untrusted_script>\n${request.script ?? ''}\n</untrusted_script>\n<untrusted_cues>\n` +
    request.cues.map(c=>`${c.id}\t${at(c.start)}\t${c.text}`).join('\n') + '\n</untrusted_cues>\n'
}
function occurrences(text, needle) {
  if (!needle) return []
  const hits = []
  let at = text.indexOf(needle)
  while (at >= 0) { hits.push([...text.slice(0,at)].length); at = text.indexOf(needle,at+1) }
  return hits
}
const overlaps = (a,b) => a.offset < b.offset+[...b.from].length && b.offset < a.offset+[...a.from].length
const safeText = text => typeof text === 'string' && text.length <= 512 && !/[\r\n\x00-\x1f<>\[\]〔〕*#`]/u.test(text)
export const CONVERSIONS = Object.freeze([['裝置','設備'],['指令碼','腳本']])
export function validateProposal(request, proposal, raw) {
  assert(request.schema === 'asr-correction-request/v2' && json(request.limits) === json(LIMITS) &&
    (request.script === undefined || typeof request.script === 'string') &&
    Array.isArray(request.references) && request.references.every(r=>typeof r === 'string' && r.length > 0), 'REQUEST')
  assert(request.raw.sha256 === digest(raw) && request.raw.bytes === Buffer.byteLength(raw) && json(request.cues) === json(parseRaw(raw)), 'RAW_CHANGED')
  proposalKeys(proposal, ['schema','episode','reviewed_cue_count','last_cue_id','patches','uncertain'])
  proposalAssert(proposal.schema === 'asr-correction-proposal/v2', 'SCHEMA')
  proposalAssert(proposal.episode === request.episode, 'EPISODE')
  proposalAssert(proposal.reviewed_cue_count === request.cues.length && proposal.last_cue_id === request.cues.at(-1).id, 'TRUNCATED')
  proposalAssert(Array.isArray(proposal.patches) && Array.isArray(proposal.uncertain) &&
    proposal.patches.length <= request.cues.length * 8 && proposal.uncertain.length <= request.cues.length * 8 &&
    Buffer.byteLength(json(proposal)) <= LIMITS.maxProposalBytes, 'SIZE')
  const indexed = new Map(request.cues.map(c => [c.id, c]))
  const patches = new Map(), unresolved = [], rejected = [], rejectedUncertain = []
  const bind = (item, from, offset) => ({ ...item, from, offset, cue_sha256:indexed.get(item.cue_id).text_sha256 })
  const mark = (item, from, reason) => {
    const cue = indexed.get(item.cue_id)
    for (const offset of cue && typeof from === 'string' ? occurrences(cue.text,from) : []) {
      unresolved.push({cue_id:item.cue_id,at:from,offset,cue_sha256:cue.text_sha256,
        candidate:item.to ?? item.candidate,reason,timing:cue.timing,original:cue.text})
    }
  }
  const reject = (p, reason) => { rejected.push({...p,reason}); mark(p,p.from,reason) }
  const render = cue => {
    const chars = [...cue.text]
    for (const p of [...(patches.get(cue.id) ?? [])].sort((a,b)=>b.offset-a.offset)) chars.splice(p.offset,[...p.from].length,...p.to)
    return chars.join('')
  }
  // Schema failures reject the whole response, even if encountered after a valid row.
  for (const p of proposal.patches) {
    proposalKeys(p, ['cue_id','from','to','kind'])
    proposalAssert(typeof p.cue_id === 'string' && typeof p.from === 'string' && typeof p.to === 'string' &&
      ['name','word','conversion','script'].includes(p.kind), 'SCHEMA')
    const cue = indexed.get(p.cue_id)
    if (!cue) { reject(p,'CUE_BINDING'); continue }
    if (!p.from || !p.to || p.from === p.to || !safeText(p.from) || !safeText(p.to)) { reject(p,'PATCH_TEXT'); continue }
    const hits = occurrences(cue.text,p.from)
    if (hits.length !== 1) { reject(p,hits.length ? 'MULTIPLE_HITS' : 'ZERO_HIT'); continue }
    const bound = bind(p,p.from,hits[0]), from = [...p.from], to = [...p.to]
    if (Math.max(from.length,to.length) > LIMITS.maxPatchLength || distance(p.from,p.to) > LIMITS.maxPatchDistance) { reject(p,'PATCH_LIMIT'); continue }
    // Context that disambiguates a phrase is not an edit. Trim its identical
    // prefix/suffix before checking protected spans; final literal checks still apply.
    let prefix=0, suffix=0
    while (prefix < Math.min(from.length,to.length) && from[prefix] === to[prefix]) prefix++
    while (suffix < Math.min(from.length,to.length)-prefix && from.at(-1-suffix) === to.at(-1-suffix)) suffix++
    if (protectedSpans(cue.text).some(s => bound.offset+prefix < s.end && s.start < bound.offset+from.length-suffix)) { reject(p,'PROTECTED_SPAN'); continue }
    if (p.kind === 'script' && !(request.script ?? '').includes(p.to)) { reject(p,'SCRIPT'); continue }
    if (p.kind === 'name' && !request.references.some(name=>p.to.includes(name))) { reject(p,'NAME'); continue }
    if (p.kind === 'conversion' && !CONVERSIONS.some(([a,b])=>a===p.from && b===p.to)) { reject(p,'CONVERSION'); continue }
    const list = patches.get(cue.id) ?? []
    if (list.some(q=>overlaps(bound,q))) { reject(p,'OVERLAP'); continue }
    patches.set(cue.id,[...list,bound])
    const text = render(cue)
    if (json(protectedSpans(cue.text).map(s=>s.text)) !== json(protectedSpans(text).map(s=>s.text))) {
      patches.set(cue.id,list); reject(p,'PROTECTED_SPAN'); continue
    }
    if (distance(cue.text,text) > LIMITS.maxCueDistance) { patches.set(cue.id,list); reject(p,'CUE_LIMIT') }
  }
  for (const item of proposal.uncertain) {
    proposalKeys(item, ['cue_id','at','candidate','reason'])
    proposalAssert(['cue_id','at','candidate','reason'].every(k=>typeof item[k] === 'string'), 'SCHEMA')
    const cue = indexed.get(item.cue_id), hits = cue ? occurrences(cue.text,item.at) : []
    const reason = !cue ? 'CUE_BINDING' : !item.reason || !safeText(item.at) || !item.at || item.reason.length > 512 || item.candidate.length > 512 ? 'UNCERTAIN' :
      hits.length !== 1 ? (hits.length ? 'MULTIPLE_HITS' : 'ZERO_HIT') : null
    if (reason) { rejectedUncertain.push({...item,reason}); mark(item,item.at,reason); continue }
    const span = bind(item,item.at,hits[0]), list = patches.get(cue.id) ?? []
    // Uncertainty always keeps its original span, even if a patch also targets it.
    for (const p of list.filter(p=>overlaps(p,span))) reject(p,'UNCERTAIN_OVERLAP')
    patches.set(cue.id,list.filter(p=>!overlaps(p,span)))
    mark(item,item.at,item.reason)
  }
  // Invalid/ambiguous proposals also keep each located source span unchanged.
  // They can intersect accepted edits (e.g. overlapping patches); conservatively
  // discard those edits too, without inventing a location for a zero hit.
  for (const u of unresolved) {
    const span={offset:u.offset,from:u.at},list=patches.get(u.cue_id) ?? []
    const conflicts=list.filter(p=>overlaps(p,span))
    patches.set(u.cue_id,list.filter(p=>!overlaps(p,span)))
    for (const p of conflicts) reject(p,'REJECTED_SPAN_OVERLAP')
  }
  // A correction must not introduce an extra exact-dedupe deletion in the builder.
  // Drop edits on both affected cues; repeat because dropping can reveal another pair.
  let collapse
  do {
    collapse = false
    for (let i=1;i<request.cues.length;i++) {
      const a=request.cues[i-1],b=request.cues[i]
      if (a.text !== b.text && render(a) === render(b)) {
        for (const cue of [a,b]) {
          for (const p of patches.get(cue.id) ?? []) reject(p,'NEW_COLLAPSE')
          patches.delete(cue.id)
        }
        collapse = true
      }
    }
  } while (collapse)
  let totalDistance = 0, denominator = 0
  const corrected = request.cues.map(cue => {
    const text=render(cue), list=patches.get(cue.id) ?? []
    totalDistance += distance(cue.text,text); denominator += Math.max([...cue.text].length,[...text].length)
    const chars=[...text]
    const offsets=[...new Set(unresolved.filter(u=>u.cue_id===cue.id).map(u=>u.offset))].sort((a,b)=>b-a)
    for (const originalOffset of offsets) {
      const offset = originalOffset + list.filter(p=>p.offset < originalOffset).reduce((n,p)=>n+[...p.to].length-[...p.from].length,0)
      chars.splice(offset,0,MARKER)
    }
    return {...cue,text:chars.join('')}
  })
  const accepted = [...patches.values()].flat(), rate = totalDistance / denominator
  const metrics = {distance:totalDistance,denominator,rate,patches:accepted.length,proposed_patches:proposal.patches.length,
    rejected_patches:rejected.length,uncertain:unresolved.length,rejected_uncertain:rejectedUncertain.length}
  const validation = {schema:'asr-correction-validation/v2',...metrics,rejected_patches:rejected,rejected_uncertain:rejectedUncertain,
    raw_sha256:digest(raw),review_status:'asr_draft'}
  proposalAssert(rejected.length <= proposal.patches.length * LIMITS.maxRejectedRate &&
    rejected.length + rejectedUncertain.length <= (proposal.patches.length + proposal.uncertain.length) * LIMITS.maxRejectedRate, 'REJECTED_RATE', validation)
  proposalAssert(accepted.length > 0 && rate >= LIMITS.minEpisodeRate, 'UNDER_CORRECTED', validation)
  proposalAssert(rate <= LIMITS.maxEpisodeRate, 'EPISODE_LIMIT', validation)
  return {cues:corrected,patches:accepted,unresolved,metrics,validation}
}
export function loadBundle(bundlePath, raw, episode) {
  const bundle = JSON.parse(readRegular(bundlePath))
  keys(bundle,['schema','episode','request_sha256','proposal_sha256','request','proposal','unresolved_sha256','corrected_cues_sha256','metrics','accepted_patches'])
  assert(bundle.schema === 'asr-correction-accepted/v2' && bundle.episode === episode, 'EPISODE')
  const directory = path.dirname(bundlePath)
  const requestBytes = readRegular(path.join(directory,'request.json'))
  const proposalBytes = readRegular(path.join(directory,'proposal.json'))
  assert(digest(requestBytes) === bundle.request_sha256 && digest(proposalBytes) === bundle.proposal_sha256 &&
    json(JSON.parse(requestBytes)) === json(bundle.request) && json(parseProposal(proposalBytes)) === json(bundle.proposal), 'BUNDLE_CHANGED')
  const result = validateProposal(bundle.request,bundle.proposal,raw,bundle.request_sha256)
  assert(digest(readRegular(path.join(directory,'unresolved.json'))) === bundle.unresolved_sha256 &&
    json(JSON.parse(readRegular(path.join(directory,'unresolved.json')))) === json(result.unresolved) &&
    digest(json(result.cues)) === bundle.corrected_cues_sha256 && json(result.metrics) === json(bundle.metrics) && json(result.patches) === json(bundle.accepted_patches), 'BUNDLE_CHANGED')
  return { ...result, bundle }
}
function seal(file,value) {
  const fd = fs.openSync(file,'wx',0o600)
  try { fs.writeFileSync(fd, json(value)+'\n'); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  const directory = fs.openSync(path.dirname(file),'r'); try { fs.fsyncSync(directory) } finally { fs.closeSync(directory) }
}
function main() {
  const [action,rawFile,episode,directory,contextFile] = process.argv.slice(2)
  const raw = readRegular(rawFile)
  if (action === 'prepare') {
    const input = JSON.parse(readRegular(contextFile))
    const request = makeRequest({episode,raw,...input})
    seal(path.join(directory,'request.json'),request)
    fs.writeFileSync(path.join(directory,'input.txt'),modelInput(request),{flag:'wx',mode:0o600})
  } else if (action === 'accept') {
    const requestBytes = readRegular(path.join(directory,'request.json')), proposalBytes = readRegular(path.join(directory,'proposal.json'))
    proposalAssert(proposalBytes.length <= LIMITS.maxProposalBytes, 'SIZE')
    const request = JSON.parse(requestBytes), proposal = parseProposal(proposalBytes)
    assert(request.episode === episode, 'EPISODE')
    const result = validateProposal(request,proposal,raw,digest(requestBytes))
    seal(path.join(directory,'unresolved.json'),result.unresolved)
    const bundle = { schema:'asr-correction-accepted/v2',episode,request_sha256:digest(requestBytes),proposal_sha256:digest(proposalBytes),request,proposal,
      unresolved_sha256:digest(readRegular(path.join(directory,'unresolved.json'))),corrected_cues_sha256:digest(json(result.cues)),metrics:result.metrics,accepted_patches:result.patches }
    seal(path.join(directory,'accepted-corrections.json'),bundle)
    seal(path.join(directory,'validation.json'),result.validation)
  } else if (action === 'verify' || action === 'consumer-check') {
    const result = loadBundle(path.join(directory,'accepted-corrections.json'),raw,episode)
    if (action === 'consumer-check') {
      const timing = JSON.parse(readRegular(contextFile))
      // Existing exact ASR repeats can collapse; a patch may never introduce
      // a new collapse (validated above). An explicit keep list preserves speech.
      const keepFile = path.join(path.dirname(contextFile),'keep-repeats.json')
      const keep = fs.existsSync(keepFile) ? JSON.parse(readRegular(keepFile)).keep ?? [] : []
      const at = start => `${String(Math.floor(start/60)).padStart(2,'0')}:${String(Math.floor(start%60)).padStart(2,'0')}`
      const expected = result.cues.filter((c,i)=>!i || c.text !== result.cues[i-1].text || keep.some(k=>k.at===at(c.start) && k.text===c.text))
      assert(timing.cue_count === expected.length && timing.recovered_gap_cues === 0 && !timing.recovered_cue_replacements &&
        timing.collapsed_duplicate_cues === result.cues.length-expected.length, 'CONSUMER_CUE_LOSS')
      for (let i=0;i<expected.length;i++) {
        const a=expected[i],b=timing.cues[i]
        assert(a.text === b.text && Number(a.start.toFixed(2)) === b.start && Number(a.end.toFixed(2)) === b.end, 'CONSUMER_MISMATCH')
      }
    }
  } else fail('CLI_ARGS')
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main() } catch(error) {
    if (process.argv[2] === 'accept' && error.message.startsWith('CORRECTION_PROPOSAL_')) {
      seal(path.join(process.argv[5],'validation.json'),{...error.validation,status:'REJECTED',error:error.message})
    }
    console.error(/^CORRECTION_[A-Z_]+$/u.test(error.message) ? error.message : 'CORRECTION_INVALID_DATA'); process.exitCode=2 }
}
