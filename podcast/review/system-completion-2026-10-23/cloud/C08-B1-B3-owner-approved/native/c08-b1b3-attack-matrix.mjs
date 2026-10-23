// C08 B1/B3 independent finite attack-matrix driver (not a review, not old G2).
// Replays the original same-point attacks through the real exported consumers of the
// web-session module given by --module, on LOCAL SYNTHETIC fixtures:
//   B1  after r0+r1 on one physical podcast root, swap binding+anchor to another root, try a new r0;
//   d22 mutate merged prose, rehash receipt.merged_review_sha256 (raw3 unchanged);
//   d24 mutate envelope.self_review answer, rehash receipt.envelope_sha256 (raw3 unchanged).
// Each attack is observed at the four exits: same-bytes retry, exact-parent r1, readback, plan.
// --mode old : authority provisioned the R1 way (v1 binding+anchor written by the fixture owner).
// --mode new : authority provisioned only through provisionWebNormalAuthority on a local git layout.
// Fixtures come from the current test file exports (genuineEpisode/authorRaw3); no checker/runner injection,
// no network/model/credentials. Exit 1 if any attack is ACCEPTED by the module, else 0.
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { genuineEpisode, authorRaw3 } from '../../../../../tools/lib/podcast-web-session.test.mjs'

const argv = process.argv.slice(2)
const option = name => { const index = argv.indexOf(name); return index >= 0 ? argv[index + 1] : undefined }
const mode = option('--mode'), modulePath = option('--module')
if (!['old', 'new'].includes(mode) || !modulePath) throw Error('usage: --mode old|new --module <podcast-web-session.mjs>')
const ws = await import(pathToFileURL(path.resolve(modulePath)).href)
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const json = value => `${JSON.stringify(value, null, 2)}\n`
const cleanups = []
const t = { after: fn => cleanups.push(fn) }
const tmp = prefix => { const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix))); cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true })); return dir }
const ACCEPTING = new Set(['NOOP_SAME_INTENT', 'CANDIDATE_STAGED_FOR_REVIEW', 'LINEAGE_READ', 'WAITING_CANONICAL_LINEAGE_BINDING'])

function git(cwd, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
  const child = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env })
  if (child.status !== 0) throw Error(`git ${args.join(' ')} ${child.stderr}`)
}

function writeV1Binding(f, authority, approvedAt) {
  const bindingId = sha(Buffer.from(JSON.stringify({ schema: 'podcast-web-normal-authority-binding/v1', podcast_root: f.root, authority_root: authority,
    approved_by: 'local-synthetic-fixture-owner', approved_at: approvedAt }), 'utf8'))
  fs.writeFileSync(path.join(authority, 'authority.json'), json({ schema: 'podcast-web-normal-authority/v1', binding_id: bindingId, podcast_root: f.root, authority_root: authority }))
  fs.writeFileSync(path.join(f.root, 'web-normal-authority-binding.json'), json({ schema: 'podcast-web-normal-authority-binding/v1', binding_id: bindingId,
    podcast_root: f.root, authority_root: authority, approved_by: 'local-synthetic-fixture-owner', approved_at: approvedAt,
    scope: 'LOCAL SYNTHETIC test fixture authority; not native', canonical_consumer_enabled: false }))
}

function writeV2SelfDeclared(f, authority) {
  const repo = path.dirname(f.root)
  const fields = { schema: 'podcast-web-normal-authority-binding/v2', podcast_root: f.root, repo_root: repo, repo_identity: 'qw2811569/jcv-podcast',
    authority_root: authority, approved_by: 'self-declared', approved_at: '2026-10-01T00:00:00Z' }
  const bindingId = sha(Buffer.from(JSON.stringify(fields), 'utf8'))
  fs.writeFileSync(path.join(authority, 'authority.json'), json({ schema: 'podcast-web-normal-authority/v2', binding_id: bindingId, podcast_root: f.root, authority_root: authority }))
  fs.writeFileSync(path.join(f.root, 'web-normal-authority-binding.json'), json({ schema: fields.schema, binding_id: bindingId, podcast_root: f.root,
    repo_root: repo, repo_identity: fields.repo_identity, authority_root: authority, approved_by: fields.approved_by, approved_at: fields.approved_at,
    scope: 'web normal staging budget authority; canonical consumer not enabled', canonical_consumer_enabled: false }))
}

function provision(f) {
  if (mode === 'old') { const authority = tmp('c08-drv-authority-'); writeV1Binding(f, authority, '2026-09-01T00:00:00Z'); return authority }
  const repo = path.dirname(f.root)
  git(repo, ['init', '-q']); git(repo, ['remote', 'add', 'origin', 'https://github.com/qw2811569/jcv-podcast.git'])
  const result = ws.provisionWebNormalAuthority({ podcastDir: f.root, approvedBy: 'local-synthetic-fixture-owner', approvedAt: '2026-09-01T00:00:00Z' })
  if (result.status !== 'AUTHORITY_PROVISIONED') throw Error(`provision ${JSON.stringify(result)}`)
  return result.root
}

const exits = f => ({
  readback: (() => { try { return ws.readNormalLineage({ podcastDir: f.root, episode: f.ep, airDate: f.entry.air_date, slotType: f.slot }).status } catch (error) { return error.code ?? error.message } })(),
  plan: ws.planCanonicalCutover({ podcastDir: f.root, episode: f.ep, airDate: f.entry.air_date, slotType: f.slot }).status,
})
const submit = (f, out, packetId, raw3, more = {}) => ws.stageWebNormalRaw3({ enabled: true, podcastDir: f.root, outputRoot: out, now: f.now, packetId, raw3, ...more })
const listing = dir => fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []
const lineageDir = (authority, f) => path.join(authority, f.ep, 'normal-lineage', ws.normalSubject({ episode: f.ep, airDate: f.entry.air_date, slotType: f.slot }).id)

function staged(f) {
  const authority = provision(f)
  const out = tmp('c08-drv-out-')
  const packet = ws.exportWebNormalPacket({ enabled: true, podcastDir: f.root, outputRoot: out, now: f.now })
  if (packet.status !== 'PACKET_STAGED') throw Error(`export ${JSON.stringify(packet)}`)
  const r0 = submit(f, out, packet.packet_id, authorRaw3(f), { requestId: 'drv-r0' })
  if (r0.status !== 'CANDIDATE_STAGED_FOR_REVIEW') throw Error(`r0 ${JSON.stringify(r0)}`)
  return { authority, out, id: packet.packet_id, r0 }
}

const rows = []
// B1 swap.
{
  const f = genuineEpisode(t, 'wed')
  const { authority, out, id, r0 } = staged(f)
  const r1 = submit(f, out, id, authorRaw3(f, { scriptSuffix: '\n唯一 r1。' }), { parentDigest: r0.raw3_digest, requestId: 'drv-r1' })
  const other = tmp('c08-drv-swapped-')
  if (mode === 'old') writeV1Binding(f, other, '2026-10-01T00:00:00Z'); else writeV2SelfDeclared(f, other)
  const out2 = tmp('c08-drv-out2-')
  const exported = ws.exportWebNormalPacket({ enabled: true, podcastDir: f.root, outputRoot: out2, now: f.now })
  const fresh = submit(f, out2, exported.packet_id ?? id, authorRaw3(f, { scriptSuffix: '\n換 authority 後新 r0。' }), { requestId: 'drv-swap' })
  rows.push({ attack: 'B1-swap-binding-anchor-authority', r1_before: r1.status, export: exported.status, new_r0: fresh.status, ...exits(f),
    original_reservations: listing(path.join(lineageDir(authority, f), 'reservations')), swapped_reservations: listing(path.join(lineageDir(other, f), 'reservations')),
    accepted: fresh.status === 'CANDIDATE_STAGED_FOR_REVIEW' })
}
// d22 / d24.
for (const attack of ['d22-merged-prose-receipt-rehash', 'd24-envelope-self-review-receipt-rehash']) {
  const f = genuineEpisode(t, 'wed')
  const { authority, out, id, r0 } = staged(f)
  const dir = path.join(lineageDir(authority, f), 'revisions/r0')
  const rawBefore = Object.fromEntries(listing(path.join(dir, 'raw')).map(name => [name, sha(fs.readFileSync(path.join(dir, 'raw', name)))]))
  const receiptFile = path.join(dir, 'receipt.json')
  const rehash = (key, file) => { const receipt = JSON.parse(fs.readFileSync(receiptFile, 'utf8')); receipt[key] = sha(fs.readFileSync(file)); fs.chmodSync(receiptFile, 0o600); fs.writeFileSync(receiptFile, json(receipt)) }
  if (attack.startsWith('d22')) {
    const file = path.join(dir, 'derived/review.merged.md'); fs.chmodSync(file, 0o600)
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('採用理由：本地 fixture。', '採用理由：外來改寫的散文。')); rehash('merged_review_sha256', file)
  } else {
    const file = path.join(dir, 'derived/envelope.json'); fs.chmodSync(file, 0o600)
    const envelope = JSON.parse(fs.readFileSync(file, 'utf8')); envelope.self_review.answers.promise.answer = '外來改寫的答案'
    fs.writeFileSync(file, json(envelope)); rehash('envelope_sha256', file)
  }
  const rawAfter = Object.fromEntries(listing(path.join(dir, 'raw')).map(name => [name, sha(fs.readFileSync(path.join(dir, 'raw', name)))]))
  const retry = submit(f, out, id, authorRaw3(f), { requestId: 'drv-retry' })
  const after = exits(f)
  const r1 = submit(f, out, id, authorRaw3(f, { scriptSuffix: '\n攻擊後 r1。' }), { parentDigest: r0.raw3_digest, requestId: 'drv-r1' })
  const statuses = { retry: retry.status, r1: r1.status, ...after }
  rows.push({ attack, raw3_unchanged: JSON.stringify(rawBefore) === JSON.stringify(rawAfter), ...statuses,
    reservations: listing(path.join(lineageDir(authority, f), 'reservations')), accepted: Object.values(statuses).some(status => ACCEPTING.has(status)) })
}
for (const fn of cleanups.reverse()) { try { fn() } catch { /* best effort */ } }
const accepted = rows.filter(row => row.accepted).length
process.stdout.write(`${JSON.stringify({ schema: 'c08-b1b3-attack-matrix/v1', mode, module: path.resolve(modulePath), module_sha256: sha(fs.readFileSync(modulePath)),
  node: process.version, fixtures: 'LOCAL SYNTHETIC', rows, attacks: rows.length, accepted }, null, 2)}\n`)
process.exitCode = accepted ? 1 : 0
