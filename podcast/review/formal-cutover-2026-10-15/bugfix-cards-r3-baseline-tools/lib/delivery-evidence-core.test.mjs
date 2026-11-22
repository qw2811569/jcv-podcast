import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { evaluateDeliveryEvidence } from './delivery-evidence-core.mjs'
import { SUPPORT, COPIES } from './delivery-proposal-files.mjs'

const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex')
const clone = value => JSON.parse(JSON.stringify(value))

function fixture(ep = 'ep62') {
  const events = [], fingerprints = new Map(), inputs = { source: 'synthetic', [`${ep}/cowork/review.md`]: 'self-review' }
  const proposal = Object.fromEntries([...SUPPORT, ...Object.keys(COPIES)].map(name => {
    const source = `${ep}/proposal/${name}`, after = digest(name)
    fingerprints.set(`${ep}/${name}`, after); fingerprints.set(source, after)
    return [name, { source, after, before: 'existing' }]
  }))
  const snapshot = Object.fromEntries(Object.values(COPIES).map(name => {
    const file = `${ep}/snapshot/${name}`, sha = digest(file)
    fingerprints.set(file, sha); return [file, sha]
  }))
  fingerprints.set(`${ep}/context.json`, digest('context'))
  const accepted = { proposal, snapshot, subject: '', review_mode: 'post-writing-mutual-review',
    reviews: [`${ep}/review-a.md`, `${ep}/review-b.md`],
    voice_candidates: { path: `${ep}/voice.json`, sha256: digest('voice') },
    reviewer_context: { path: `${ep}/context.json`, sha256: digest('context') },
    review_roles: { author: 'claude-code', claude: 'same-model-second-read', codex: 'cross-model-independent-review' },
    model_steps: ['claude-review', 'codex-review', 'claude-final-review'].map((label, i) => ({ label, code: 0,
      started_at: `2026-10-01T00:0${i}:00Z`, finished_at: `2026-10-01T00:0${i}:30Z` })) }
  const state = { schema_version: 'podcast-delivery/v1', episode: ep, accepted }
  const ctx = { ep, root: 'memory-only-root', events, fingerprints, inputs, state, accepted,
    exists: true, signed: true, projection: { status: 'READY', issues: [] },
    registry: { slot_type: 'wed', air_date: '2026-09-30' } }
  const record = (label, args) => events.push([label, clone(args)])
  ctx.ports = {
    fs: { existsSync(file) { record('exists', [file]); return ctx.exists } },
    safeFile(root, relative) { record('safe', [root, relative]); if (relative === ctx.badPath) throw Error('SYNTHETIC_PATH'); return `${root}/${relative}` },
    json(file) { record('json', [file]); if (ctx.jsonError) throw Error('SYNTHETIC_JSON'); return clone(state) },
    deliveryInputs(root, episode) { record('inputs', [root, episode]); return clone(inputs) },
    digest(value) { record('digest', [value]); return digest(value) },
    scriptSnapshotPath(value) { record('script', [value ?? null]); return Object.keys(value ?? {}).find(p => p.endsWith('/snapshot/broadcast-script.md')) },
    signed(...args) { record('signed', args.map(x => x ?? null)); return ctx.signed },
    loadEpisodeContract(args) { record('contract', [args]); if (ctx.contractError) throw Error('SYNTHETIC_CONTRACT'); return { registry: ctx.registry, episodeArg: ctx.ep } },
    fingerprint(root, relative) { record('fingerprint', [root, relative ?? null]); return fingerprints.get(relative) ?? null },
    marketProjection(args) { record('projection', [args]); if (ctx.projectionError) throw Error('SYNTHETIC_PROJECTION'); return ctx.projection },
  }
  ctx.rehash = () => {
    const consumed = { ...inputs }; delete consumed[`${ep}/cowork/review.md`]
    state.input_sha256 = digest(consumed)
    accepted.subject = digest({ inputs: consumed, proposal: accepted.proposal })
    state.accepted_sha256 = digest(accepted)
  }
  ctx.rehash()
  return ctx
}

const cases = [
  ['valid R059 READY', () => {}, true],
  ['projection NOT_APPLICABLE', c => { c.projection.status = 'NOT_APPLICABLE' }, true],
  ['missing receipt lazy null', c => { c.exists = false; c.ports.marketProjection = null }, null],
  ['EP54 cutoff', () => {}, null, 'ep54'],
  ['numeric ep exists throw outside try', () => {}, 'throw', 55],
  ['numeric ep missing short circuits', c => { c.exists = false }, null, 55],
  ['NaN ep keeps original comparisons', () => {}, true, 'epNaN'],
  ['initial path throw outside try', c => { c.badPath = `data/delivery-jobs/${c.ep}/latest.json` }, 'throw'],
  ['JSON error is caught', c => { c.jsonError = true }, /SYNTHETIC_JSON/],
  ['schema drift', c => { c.state.schema_version = 'invalid' }, /缺當版採用收據/],
  ['accepted checksum drift', () => {}, /採用收據內容改動/, 'ep62', c => { c.state.accepted_sha256 = 'bad' }],
  ['input checksum drift', () => {}, /來源或提案/, 'ep62', c => { c.state.input_sha256 = 'bad' }],
  ['subject drift', c => { c.accepted.subject = 'bad' }, /來源或提案/, 'ep62', c => { c.accepted.subject = 'bad'; c.state.accepted_sha256 = digest(c.accepted) }],
  ['review mode', c => { c.accepted.review_mode = 'pre-writing' }, /缺同版雙方接受原文/],
  ['unsigned review', c => { c.signed = false }, /缺同版雙方接受原文/],
  ['missing voice EP59', c => { delete c.accepted.voice_candidates }, /缺同版雙方接受原文/, 'ep59'],
  ['EP55 no voice or context', c => { delete c.accepted.voice_candidates; delete c.accepted.reviewer_context; delete c.accepted.snapshot }, true, 'ep55'],
  ['candidate path evaluated before review mode', c => { c.accepted.review_mode = 'bad'; c.badPath = c.accepted.voice_candidates.path }, /SYNTHETIC_PATH/],
  ['local author role mismatch', c => { c.accepted.review_roles.author = 'cowork' }, /週五主筆/],
  ['historic cowork role skips local role check', c => { c.registry.air_date = '2026-09-01'; delete c.accepted.review_roles }, true],
  ['contract exception caught', c => { c.contractError = true }, /SYNTHETIC_CONTRACT/],
  ['wrong steps count', c => { c.accepted.model_steps.pop() }, /缺三階段/],
  ['wrong step labels', c => { c.accepted.model_steps.reverse() }, /缺三階段/],
  ['nonzero step exit', c => { c.accepted.model_steps[1].code = 2 }, /互審執行時序/],
  ['invalid timestamp', c => { c.accepted.model_steps[0].started_at = 'invalid' }, /互審執行時序/],
  ['step overlaps previous', c => { c.accepted.model_steps[1].started_at = '2026-10-01T00:00:00Z' }, /互審執行時序/],
  ['step ends before start', c => { c.accepted.model_steps[1].finished_at = '2026-09-30T00:00:00Z' }, /互審執行時序/],
  ['proposal file set drift', c => { delete c.accepted.proposal['rundown.md'] }, /採用檔案集合漂移/],
  ['canonical changed', c => { c.fingerprints.set(`${c.ep}/draft.md`, 'bad') }, /成品或採用原件改動/],
  ['proposal source changed', c => { c.fingerprints.set(c.accepted.proposal['draft.md'].source, 'bad') }, /成品或採用原件改動/],
  ['revision diff changed', c => { c.accepted.review_scope = { diff: `${c.ep}/diff.md`, diff_sha256: 'expected' } }, /修訂差異審查/],
  ['context missing EP58', c => { delete c.accepted.reviewer_context }, /缺互審讀入契約/, 'ep58'],
  ['context changed', c => { c.accepted.reviewer_context.sha256 = 'bad' }, /互審讀入契約被改動/],
  ['snapshot missing EP58', c => { delete c.accepted.snapshot }, /缺當輪互審快照/, 'ep58'],
  ['snapshot changed', c => { c.accepted.snapshot[`${c.ep}/snapshot/research-pack.md`] = 'bad' }, /當輪互審快照被改動/],
  ['exact memo adopted', c => { const p = c.accepted.proposal['research-claude.md']; p.before = null; c.accepted.claude_memo = p.source }, true],
  ['memo replaced', c => { c.accepted.proposal['research-claude.md'].before = null; c.accepted.claude_memo = 'missing' }, /Claude原文被代寫/],
  ['R059 blocked last', c => { c.projection = { status: 'BLOCKED', issues: ['synthetic-only'] } }, /第一段市場投影 BLOCKED：synthetic-only/],
  ['projection exception caught', c => { c.projectionError = true }, /SYNTHETIC_PROJECTION/],
  ['null projection original issue text', c => { c.ports.marketProjection = null }, /marketProjection is not a function/],
]

function capture(fn) {
  try { return { result: fn() } } catch (error) { return { thrown: { name: error.name, message: error.message } } }
}

// A source-pinned donor may be supplied by a static-import external driver.
// The normal standalone suite needs no review artifacts or generated imports.
export function registerCoreTests(reference) {
  for (const [name, mutate, expected, ep = 'ep62', afterHash] of cases) test(name, () => {
    const build = () => { const c = fixture(ep); mutate(c); c.rehash(); afterHash?.(c); return c }
    const current = build(), got = capture(() => evaluateDeliveryEvidence(current.root, current.ep, current.ports))
    if (reference) {
      const old = build(), original = capture(() => reference(old.root, old.ep, old.ports))
      assert.deepEqual(got, original, 'original value/throw/issue string')
      assert.deepEqual(current.events, old.events, 'full port evaluation sequence')
    }
    if (expected === 'throw') assert.ok(got.thrown)
    else if (expected === null) assert.equal(got.result, null)
    else if (expected === true) {
      assert.equal(got.result.ok, true)
      assert.equal(current.events.filter(e => e[0] === 'contract').length, 2)
      assert.equal(current.events.at(-1)[0], 'projection')
    } else { assert.equal(got.result.ok, false); assert.match(got.result.issues[0], expected) }
  })
}

if (process.env.A05_TEST_DRIVER !== 'external') registerCoreTests()
