import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { validateClosureManifest, appendClosureBundle, readClosureBundle } from './closure-witness.mjs'
import { confirmedDualMarketClosure } from './market-closure.mjs'

const home = path.dirname(fileURLToPath(import.meta.url))
const id = process.argv[2]
const root = path.join(home, `fixture-${id}`)
fs.mkdirSync(root)
const sha = b => createHash('sha256').update(b).digest('hex')
const audit = JSON.parse(fs.readFileSync('/home/chenkuichen/app/jcv-podcast/podcast/review/system-completion-2026-10-23/cloud/closure-authority-audit.json'))
const snap = dir => {
  const result = {}
  function walk(p, prefix = '') {
    for (const name of fs.readdirSync(p).sort()) {
      const f = path.join(p, name), rel = prefix + name, s = fs.lstatSync(f)
      if (s.isSymbolicLink()) result[rel] = { symlink: fs.readlinkSync(f) }
      else if (s.isDirectory()) walk(f, rel + '/')
      else result[rel] = { bytes: s.size, sha256: sha(fs.readFileSync(f)), inode: s.ino }
    }
  }
  walk(dir)
  return result
}
const report = { id, root, calls: [] }
function call(label, expected, fn, scope = root) {
  const before = snap(scope)
  let actual
  try { actual = { returned: fn() } } catch (e) { actual = { threw: e.message } }
  const after = snap(scope)
  report.calls.push({ label, expected, actual, mutation: JSON.stringify(before) !== JSON.stringify(after), inputs: before, after })
  return actual.returned
}
const sourcesDir = id === '3' ? path.join(home, 'outside-3') : path.join(root, 'sources')
fs.mkdirSync(sourcesDir)
if (id === '3') fs.symlinkSync(sourcesDir, path.join(root, 'sources'))
const sources = ['twse', 'tpex'].map(market => {
  const original = audit.originals.find(o => o.id === (market === 'twse' ? 'twse_pdf' : 'tpex_detail'))
  const raw = Buffer.from(original.raw_base64, 'base64')
  if (sha(raw) !== original.body_sha256) throw Error('AUDIT_RAW_HASH_MISMATCH')
  const text = Buffer.from(market === 'twse' ? audit.twse_pdf_extraction.text : JSON.parse(raw).data.content)
  fs.writeFileSync(path.join(sourcesDir, market + '.raw'), raw)
  fs.writeFileSync(path.join(sourcesDir, market + '.txt'), text)
  return { issuer: market === 'twse' ? 'Taiwan Stock Exchange' : 'Taipei Exchange', market,
    source_type: market === 'twse' ? 'TWSE_CLOSURE_PDF' : 'TPEX_CLOSURE_JSON', affected_date: '2026-10-23', scope: 'FULL_DAY',
    published_at: '2026-10-22T20:10:00+08:00', retrieved_at: '2026-10-23T05:12:45Z', url: original.url,
    id: market === 'twse' ? '8a8216d6a0fa351b01a1638507a10203' : '23117',
    raw_path: `sources/${market}.raw`, raw_bytes: raw.length, raw_sha256: sha(raw),
    text_path: `sources/${market}.txt`, text_bytes: text.length, text_sha256: sha(text) }
})
const manifest = { schema_version: 'trading-calendar-closure-source-bundle/v2', affected_date: '2026-10-23', full_day: true,
  annual_sha256: id === '1' ? '0'.repeat(64) : '7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117', previous_generation: null, sources }
function save() {
  const bytes = Buffer.from(JSON.stringify(manifest))
  fs.writeFileSync(path.join(root, 'manifest.json'), bytes)
  return { root, manifestPath: 'manifest.json', expectedSha256: sha(bytes) }
}
let args = save()
if (id === '1') {
  call('official text + arbitrary annual hex, no annual raw', 'reject unverified annual reference (not proof of annual binding)', () => validateClosureManifest(args))
  const contradiction = Buffer.from('2026年10月23日照常開市。「10/23全日休市」公告已撤銷，當日正常交易；不得判定休市。')
  for (const source of sources) {
    fs.writeFileSync(path.join(root, source.text_path), contradiction)
    source.text_bytes = contradiction.length
    source.text_sha256 = sha(contradiction)
  }
  args = save()
  call('unchanged audited raw + contradictory independently hashed text', 'reject raw/text disconnect and explicit open-market contradiction, zero writes', () => validateClosureManifest(args))
} else if (id === '2') {
  const made = call('setup official bundle', 'WRITTEN (fixture only)', () => appendClosureBundle(args))
  const consume = () => {
    const bundle = readClosureBundle({ root, bundlePath: made.path, expectedGeneration: made.generation })
    return { read: bundle, closure: confirmedDualMarketClosure('2026-10-23', bundle) }
  }
  fs.appendFileSync(path.join(root, sources[0].raw_path), 'DRIFT')
  fs.appendFileSync(path.join(root, sources[1].text_path), 'DRIFT')
  call('existing bundle after raw/text drift', 'reject source hash mismatch, never confirm closure', consume)
  for (const s of sources) for (const key of ['raw_path', 'text_path']) fs.unlinkSync(path.join(root, s[key]))
  call('existing bundle after all raw/text deleted', 'reject missing sources, never confirm closure', consume)
  const thin = { schema_version: manifest.schema_version, affected_date: manifest.affected_date, full_day: true, sources: [{ market: 'twse' }, { market: 'tpex' }] }
  const bytes = Buffer.from(JSON.stringify(thin)), generation = sha(bytes)
  fs.writeFileSync(path.join(root, 'thin.json'), bytes)
  call('thin self-hashed bundle, no annual/raw/text/descriptors', 'reject incomplete source evidence', () => {
    const read = readClosureBundle({ root, bundlePath: 'thin.json', expectedGeneration: generation })
    return { read, closure: confirmedDualMarketClosure('2026-10-23', read), direct: confirmedDualMarketClosure('2026-10-23', { ...thin, generation }) }
  })
} else if (id === '3') {
  report.outsideInputs = snap(sourcesDir)
  call('ancestor symlink sources -> sibling outside fixture root', 'SOURCE_PATH_ESCAPE or symlink rejection before writes', () => appendClosureBundle(args))
  report.outsideAfter = snap(sourcesDir)
  report.outsideMutation = JSON.stringify(report.outsideInputs) !== JSON.stringify(report.outsideAfter)
} else throw Error('INVALID_PROBE')
fs.writeFileSync(path.join(home, `receipt-${id}.json`), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify({ id, calls: report.calls.map(c => ({ label: c.label, expected: c.expected, actual: c.actual.threw ?? { status: c.actual.returned?.status, generation: c.actual.returned?.generation, closure: c.actual.returned?.closure }, mutation: c.mutation })), receipt: path.join(home, `receipt-${id}.json`) }))
