// Deterministic near-miss calls [id, options, rule] for commandForProducer, built from the artifact-path
// character families (Unicode properties over the BMP, Node 24.13.1, Unicode 17.0). Copied verbatim into lib.
import { NEAR_MISS_FAMILY_CHARS as F } from './recording-artifact-path.near-miss.mjs'
export const PRODUCER_IDS = ['revealScan', 'revealDaily', 'verdicts']
export const BASE_OPTIONS = { episodeArg: 'ep62', episodeDir: '/srv/podcast/ep62', podcastDir: '/srv/podcast' }
const GENERAL = [...new Set(Object.entries(F).filter(([family]) => family !== 'lookalike').flatMap(([, chars]) => chars))].sort()
const ALL = [...new Set([...GENERAL, ...F.lookalike])].sort()
// Same mapping rules as the lookalike family: NFKC, NFKD without marks, case, NFKC plus case, low byte.
const FOLDS = new Map(F.lookalike.map((c) => {
  const k = c.normalize('NFKC'), code = c.charCodeAt(0)
  return [c, [k, c.normalize('NFKD').replace(/\p{M}/gu, ''), c.toLowerCase(), c.toUpperCase(), k.toLowerCase(), k.toUpperCase(), String.fromCharCode(code > 0xff ? code & 0xff : code & 0x7f)]]
}))
const lookalikes = (t) => { const targets = new Set([t, t.toLowerCase(), t.toUpperCase()]); return F.lookalike.filter((c) => FOLDS.get(c).some((f) => targets.has(f))) }
const TOOL_WORDS = ['collect-reveal-scan', 'check-reveal-daily', 'compute-verdicts', 'check-scoring-population', 'reveal-scan-contract', 'reveal-daily', 'verdicts.computed', 'scoring-population']
export function nearMissCalls() {
  const out = []
  const seen = new Set(PRODUCER_IDS)
  const addId = (id, rule) => { if (!seen.has(id)) { seen.add(id); out.push([id, BASE_OPTIONS, rule]) } }
  for (const id of PRODUCER_IDS) {
    const at = (i, s, skip) => id.slice(0, i) + s + id.slice(i + skip)
    for (let i = 0; i < id.length; i++) for (const ch of GENERAL) addId(at(i, ch, 1), 'id-substitute')
    for (let i = 0; i <= id.length; i++) for (const ch of GENERAL) addId(at(i, ch, 0), 'id-insert')
    for (let i = 0; i < id.length; i++) for (const ch of lookalikes(id[i])) addId(at(i, ch, 1), 'id-lookalike')
    for (let i = 0; i < id.length; i++) addId(at(i, '', 1), 'id-delete')
    for (let i = 0; i + 1 < id.length; i++) addId(at(i, id[i + 1] + id[i], 2), 'id-swap')
    const snake = id.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()), kebab = snake.replace(/_/g, '-')
    for (const v of [id.toUpperCase(), id.toLowerCase(), id[0].toUpperCase() + id.slice(1), snake, kebab, snake.toUpperCase(), kebab.replace(/-/g, ' '), id + 's', id.slice(0, -1), id + id,
      ` ${id}`, `${id} `, `${id}\n`, `\t${id}`, `${id}.mjs`, `${id}()`, `'${id}'`, `"${id}"`, `${id}:`, `:${id}`, ...PRODUCER_IDS.filter((o) => o !== id).flatMap((o) => [id + o, o + id, `${id},${o}`])]) addId(v, 'id-whole')
  }
  for (const word of TOOL_WORDS) for (const v of [word, `${word}.mjs`, `${word}.json`]) addId(v, 'id-tool-name')
  const optionSets = []
  for (const ch of ALL) {
    for (const podcastDir of [`/srv/podcast${ch}`, `/srv/${ch}podcast`, `${ch}/srv/podcast`]) optionSets.push([{ ...BASE_OPTIONS, podcastDir }, 'podcastDir-char'])
    for (const episodeArg of [`ep62${ch}`, `${ch}ep62`, `ep${ch}62`]) optionSets.push([{ ...BASE_OPTIONS, episodeArg }, 'episodeArg-char'])
  }
  for (const podcastDir of ['', '.', '..', '/', '//', '/srv/podcast/', '/srv//podcast', '/srv/./podcast', '/srv/x/../podcast', '/srv/podcast/..', 'podcast', './podcast', '../podcast', 'tools', '/srv/podcast/tools',
    'C:\\podcast', '\\\\server\\share', '~/podcast', '/srv/pod cast', '/srv/\u97ed\u83dc\u4e4b\u8072', '/srv/podcast%2Ftools', 'file:///srv/podcast', '/srv/podcast\\tools', '/srv/podcast/.'])
    optionSets.push([{ ...BASE_OPTIONS, podcastDir }, 'podcastDir-shape'])
  for (const episodeArg of ['', 'EP62', 'ep062', 'ep62/', '/ep62', '../ep62', 'ep62/..', 'a//b', '.', '..', 'ep62/scoring-population.json', 'ep 62', '--check', '--verify', '-', 'ep\u97ed', 'ep62\\x'])
    optionSets.push([{ ...BASE_OPTIONS, episodeArg }, 'episodeArg-shape'])
  for (const episodeDir of [undefined, '', '/elsewhere', '/srv/podcast/ep99', 'ep62']) optionSets.push([{ ...BASE_OPTIONS, episodeDir }, 'episodeDir'])
  for (const id of PRODUCER_IDS) for (const [options, rule] of optionSets) out.push([id, options, rule])
  return out
}
// Streams a near-miss digest: SHA-256 over one JSON line per call result. Copied verbatim into lib.
import crypto from 'node:crypto'
import { callResult } from './recording-producer-command.args.mjs'
export function nearMissDigest(fn, calls) {
  const hash = crypto.createHash('sha256'), counts = {}
  for (const [id, options, rule] of calls) {
    const result = callResult(fn, id, options)
    const kind = 'value' in result ? 'value' : result.throws
    const key = `${rule.split('-')[0]}:${kind}`
    counts[key] = (counts[key] || 0) + 1
    hash.update(JSON.stringify(result) + '\n')
  }
  return { sha256: hash.digest('hex'), counts }
}
