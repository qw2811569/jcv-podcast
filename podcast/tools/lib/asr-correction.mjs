// Untrusted model proposals are data. Only this fixed validator can produce a bundle.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const MARKER = '〔ASR·待確認〕'
// Calibrated on EP60–63/66/69. See review/postrecord-correction-20261106/calibration.json.
export const LIMITS = Object.freeze({ maxPatchLength: 16, maxPatchDistance: 10, maxCueDistance: 12,
  maxEpisodeRate: 0.08, maxProposalBytes: 1024 * 1024, maxCues: 4000 })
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
export function makeRequest({ episode, raw, context, references = [], candidates = [], budget }) {
  assert(/^ep[1-9]\d*$/u.test(episode), 'EPISODE')
  assert(context && budget && Array.isArray(references) && Array.isArray(candidates), 'REQUEST')
  return { schema: 'asr-correction-request/v1', episode, raw: { sha256: digest(raw), bytes: Buffer.byteLength(raw) },
    context, references, candidates, budget, limits: LIMITS, cues: parseRaw(raw) }
}
// Conservatively retain Chinese numerals even where they might be lexical words.
const protectedPattern = /[+\-−＋－]?[0-9０-９]+(?:[.,，．][0-9０-９]+)*(?:[%％]|億|萬|兆|成|倍|點|趴|元|張|口|年|月|日|號|季|天|週|周)?|[零〇一二兩三四五六七八九十百千萬億兆壹貳參肆伍陸柒捌玖拾佰仟]+(?:成|倍|點|趴|元|張|口|年|月|日|號|季|天|週|周)?|買|賣|多頭|空頭|看多|看空|不|沒|無|未|否|昨|今|明|上週|下週|本週|上季|下季|本季/gu
function protectedSpans(text) {
  return [...text.matchAll(protectedPattern)].map(m => ({ text: m[0], start: [...text.slice(0,m.index)].length, end: [...text.slice(0,m.index + m[0].length)].length }))
}
function string(value, max = 512) { assert(typeof value === 'string' && value.length <= max, 'SCHEMA') }
export function validateProposal(request, proposal, raw, requestSha) {
  assert(request.schema === 'asr-correction-request/v1' && json(request.limits) === json(LIMITS), 'REQUEST')
  assert(request.raw.sha256 === digest(raw) && request.raw.bytes === Buffer.byteLength(raw) && json(request.cues) === json(parseRaw(raw)), 'RAW_CHANGED')
  keys(proposal, ['schema','episode','request_sha256','reviewed_cue_count','last_cue_id','patches','uncertain'])
  assert(proposal.schema === 'asr-correction-proposal/v1' && proposal.episode === request.episode, 'EPISODE')
  assert(proposal.request_sha256 === requestSha, 'REQUEST_SHA')
  assert(proposal.reviewed_cue_count === request.cues.length && proposal.last_cue_id === request.cues.at(-1).id, 'TRUNCATED')
  assert(Array.isArray(proposal.patches) && Array.isArray(proposal.uncertain) &&
    proposal.patches.length <= request.cues.length * 8 && proposal.uncertain.length <= request.cues.length && Buffer.byteLength(json(proposal)) <= LIMITS.maxProposalBytes, 'SIZE')
  const indexed = new Map(request.cues.map(c => [c.id, c]))
  const patches = new Map(), uncertain = new Map()
  for (const p of proposal.patches) {
    keys(p, ['cue_id','cue_sha256','offset','from','to','evidence'])
    const cue = indexed.get(p.cue_id)
    assert(cue && cue.text_sha256 === p.cue_sha256, 'CUE_BINDING')
    string(p.from); string(p.to)
    assert(p.from && p.to && p.from !== p.to && !/[\r\n\x00-\x1f<>\[\]〔〕*#`]/u.test(p.from + p.to), 'PATCH_TEXT')
    const chars = [...cue.text], from = [...p.from], to = [...p.to]
    assert(Number.isInteger(p.offset) && p.offset >= 0 && chars.slice(p.offset, p.offset + from.length).join('') === p.from, 'ZERO_HIT')
    assert(Math.max(from.length,to.length) <= LIMITS.maxPatchLength && distance(p.from,p.to) <= LIMITS.maxPatchDistance, 'PATCH_LIMIT')
    assert(!protectedSpans(cue.text).some(s => p.offset < s.end && s.start < p.offset+from.length), 'PROTECTED_SPAN')
    assert(Array.isArray(p.evidence) && p.evidence.length > 0 && p.evidence.length <= 8, 'EVIDENCE')
    // Historical tables are candidates only. A proposal needs independent vocabulary
    // or the corrected word verbatim elsewhere in this episode's raw ASR.
    assert(p.evidence.every(id => {
      const reference = request.references.find(r => r.id === id && ['page_names','company_names','prompt_names'].includes(r.kind))
      if (reference) return typeof reference.text === 'string' && reference.text.includes(p.to)
      const other = indexed.get(id?.startsWith('cue:') ? id.slice(4) : '')
      return other && other.id !== cue.id && other.text.includes(p.to)
    }), 'EVIDENCE')
    const list = patches.get(cue.id) ?? []
    assert(!list.some(q => p.offset < q.offset+[...q.from].length && q.offset < p.offset+from.length), 'OVERLAP')
    list.push(p); patches.set(cue.id,list)
  }
  for (const item of proposal.uncertain) {
    keys(item, ['cue_id','cue_sha256','offset','candidate','reason'])
    const cue = indexed.get(item.cue_id)
    assert(cue && cue.text_sha256 === item.cue_sha256 && Number.isInteger(item.offset) && item.offset >= 0 && item.offset <= [...cue.text].length && !uncertain.has(cue.id), 'UNCERTAIN')
    string(item.candidate); string(item.reason)
    assert(item.reason.length > 0, 'UNCERTAIN')
    assert(!(patches.get(cue.id) ?? []).some(p => p.offset < item.offset && item.offset < p.offset+[...p.from].length), 'OVERLAP')
    uncertain.set(cue.id,item)
  }
  let totalDistance = 0, denominator = 0
  const corrected = request.cues.map(cue => {
    let chars = [...cue.text]
    for (const p of [...(patches.get(cue.id) ?? [])].sort((a,b) => b.offset-a.offset)) chars.splice(p.offset,[...p.from].length,...p.to)
    const text = chars.join(''), d = distance(cue.text,text)
    assert(json(protectedSpans(cue.text).map(s=>s.text)) === json(protectedSpans(text).map(s=>s.text)), 'PROTECTED_SPAN')
    assert(d <= LIMITS.maxCueDistance, 'CUE_LIMIT')
    totalDistance += d; denominator += Math.max([...cue.text].length,chars.length)
    let marked = text
    if (uncertain.has(cue.id)) {
      // Keep the original coordinate stable through earlier accepted patches.
      const item = uncertain.get(cue.id)
      const offset = item.offset + (patches.get(cue.id) ?? []).filter(p=>p.offset < item.offset)
        .reduce((n,p)=>n+[...p.to].length-[...p.from].length,0)
      marked = [...text].slice(0,offset).join('') + MARKER + [...text].slice(offset).join('')
    }
    return { ...cue, text: marked }
  })
  const rate = totalDistance / denominator
  assert(rate <= LIMITS.maxEpisodeRate, 'EPISODE_LIMIT')
  // Correction must not create a new exact-dedupe deletion in the true builder.
  assert(!corrected.some((c,i)=>i && c.text === corrected[i-1].text && request.cues[i].text !== request.cues[i-1].text), 'NEW_COLLAPSE')
  return { cues: corrected, unresolved: proposal.uncertain.map(u=>({ ...u, timing:indexed.get(u.cue_id).timing, original:indexed.get(u.cue_id).text })),
    metrics: { distance:totalDistance, denominator, rate, patches:proposal.patches.length, uncertain:proposal.uncertain.length } }
}
export function loadBundle(bundlePath, raw, episode) {
  const bundle = JSON.parse(readRegular(bundlePath))
  keys(bundle,['schema','episode','request_sha256','proposal_sha256','request','proposal','unresolved_sha256','corrected_cues_sha256','metrics'])
  assert(bundle.schema === 'asr-correction-accepted/v1' && bundle.episode === episode, 'EPISODE')
  const directory = path.dirname(bundlePath)
  const requestBytes = readRegular(path.join(directory,'request.json'))
  const proposalBytes = readRegular(path.join(directory,'proposal.json'))
  assert(digest(requestBytes) === bundle.request_sha256 && digest(proposalBytes) === bundle.proposal_sha256 &&
    json(JSON.parse(requestBytes)) === json(bundle.request) && json(JSON.parse(proposalBytes)) === json(bundle.proposal), 'BUNDLE_CHANGED')
  const result = validateProposal(bundle.request,bundle.proposal,raw,bundle.request_sha256)
  assert(digest(readRegular(path.join(directory,'unresolved.json'))) === bundle.unresolved_sha256 &&
    json(JSON.parse(readRegular(path.join(directory,'unresolved.json')))) === json(result.unresolved) &&
    digest(json(result.cues)) === bundle.corrected_cues_sha256 && json(result.metrics) === json(bundle.metrics), 'BUNDLE_CHANGED')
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
    seal(path.join(directory,'request.json'),makeRequest({episode,raw,...input}))
  } else if (action === 'accept') {
    const requestBytes = readRegular(path.join(directory,'request.json')), proposalBytes = readRegular(path.join(directory,'proposal.json'))
    assert(proposalBytes.length <= LIMITS.maxProposalBytes, 'SIZE')
    const request = JSON.parse(requestBytes), proposal = JSON.parse(proposalBytes)
    assert(request.episode === episode, 'EPISODE')
    const result = validateProposal(request,proposal,raw,digest(requestBytes))
    seal(path.join(directory,'unresolved.json'),result.unresolved)
    const bundle = { schema:'asr-correction-accepted/v1',episode,request_sha256:digest(requestBytes),proposal_sha256:digest(proposalBytes),request,proposal,
      unresolved_sha256:digest(readRegular(path.join(directory,'unresolved.json'))),corrected_cues_sha256:digest(json(result.cues)),metrics:result.metrics }
    seal(path.join(directory,'accepted-corrections.json'),bundle)
    seal(path.join(directory,'validation.json'),{ schema:'asr-correction-validation/v1',...result.metrics,raw_sha256:digest(raw),review_status:'asr_draft' })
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
  try { main() } catch(error) { console.error(/^CORRECTION_[A-Z_]+$/u.test(error.message) ? error.message : 'CORRECTION_INVALID_DATA'); process.exitCode=2 }
}
