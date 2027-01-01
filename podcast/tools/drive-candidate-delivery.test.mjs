import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { deliverDriveCandidate } from './lib/drive-candidate-delivery.mjs'
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
// F3 real originals, external identity/Notion adapters only; no self-module mocks.
const fixture = process.env.P3_DRIVE_CANDIDATE_FIXTURE_ROOT
  ?? fileURLToPath(new URL('./fixtures/drive-candidate/ep67', import.meta.url))
function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p3-07-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const podcastDir = path.join(root, 'podcast'), input = path.join(root, 'received'), candidateRoot = path.join(root, 'candidates')
  fs.mkdirSync(podcastDir); fs.mkdirSync(input); fs.mkdirSync(candidateRoot)
  const receipt = { schema: 'drive-candidate-receive/v1', episode: 'ep67', revision: 2, complete: true, files: [], warnings: [] }
  for (const row of JSON.parse(fs.readFileSync(path.join(fixture, 'receipt.json'))).files) {
    const raw = fs.readFileSync(path.join(fixture, row.name)); assert.equal(sha(raw), row.sha256)
    const file = path.join(input, row.name); fs.writeFileSync(file, raw)
    receipt.files.push({ ...row, path: file })
  }
  const receiptPath = path.join(input, 'receipt.json'); fs.writeFileSync(receiptPath, JSON.stringify(receipt))
  const selection = { episode: 'ep67', selection_reason: 'LATEST_COMPLETE', selected_revision: 2,
    latest_seen_revision: 2, latest_complete_revision: 2, revisions: [{ revision: 2, receipt: receiptPath, complete: true }] }
  const identity = { episode: 'ep67', entry: { air_date: '2026-10-28', status: 'in_production' } }
  const blocks = [], mutations = [], states = []
  let page = null, opens = 0
  const client = {
    close() {},
    async call(name, args) {
      if (name === 'API_post_search') return { results: page ? [page] : [], has_more: false }
      if (name === 'API_retrieve_a_database') return { properties: { Name: { type: 'title' } } }
      if (name === 'API_post_page') { mutations.push(name); page = { id: 'page-67', url: 'https://notion.so/page-67', properties: Object.fromEntries(Object.entries(args.properties).map(([k,v]) => [k,{ ...v, type: 'title', title: v.title.map(r => ({ type: 'text', ...r })) }])), parent: args.parent }; return page }
      if (name === 'API_retrieve_a_page') return page
      if (name === 'API_get_block_children') return { results: structuredClone(blocks), has_more: false }
      if (name === 'API_patch_block_children') {
        mutations.push(name)
        const at = args.after ? blocks.findIndex(b => b.id === args.after) + 1 : blocks.length
        blocks.splice(at, 0, ...args.children.map(b => ({ ...b, id: crypto.randomUUID(), has_children: false })))
        return {}
      }
      if (name === 'API_delete_a_block') { mutations.push(name); blocks.splice(blocks.findIndex(b => b.id === args.block_id), 1); return {} }
      if (name === 'API_patch_page') { mutations.push(name); Object.assign(page.properties, Object.fromEntries(Object.entries(args.properties).map(([k,v]) => [k,{ ...v, type: 'title', title: v.title.map(r => ({ type: 'text', ...r })) }]))); return {} }
      throw Error('UNEXPECTED_EXTERNAL_API '+name)
    },
  }
  const args = { receipt, receiptPath, selection, episode: 'ep67', revision: 2, podcastDir, candidateRoot,
    readIdentity: async () => structuredClone(identity), openClient: async () => { opens++; return client }, save: async s => states.push(structuredClone(s)) }
  return { root, input, receipt, receiptPath, selection, identity, args, client, mutations, blocks, states, opens: () => opens }
}

test('complete candidate preserves all three raw files, diagnostics, and zero Notion calls', async t => {
  const f = setup(t)
  const result = await deliverDriveCandidate({ ...f.args, openClient: async () => assert.fail('Notion client opened') })
  assert.equal(result.status, 'DELIVERED')
  assert.equal(result.complete, true)
  assert.deepEqual(result.recording_handoff, { status: 'CANDIDATE_ONLY',
    state_path: path.join(result.candidate_path, 'delivery-state.json'),
    next_gate: 'check-drive-candidate-handoff.mjs' })
  assert.equal(result.notion, undefined)
  assert.equal(result.diagnostics.source_version.revision, 2)
  assert.equal(result.diagnostics.checks.find(c => c.name === 'receipt-source-version').status, 'PASS')
  for (const row of f.receipt.files) {
    assert.deepEqual(fs.readFileSync(path.join(result.candidate_path, row.name)), fs.readFileSync(row.path))
    assert.equal(result.sources[row.name].sha256, row.sha256)
  }
  assert.equal(f.opens(), 0)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(result.candidate_path, 'delivery-state.json'))), result)
})

test('same receipt is idempotent and source drift stays blocked', async t => {
  const f = setup(t)
  const first = await deliverDriveCandidate(f.args)
  assert.deepEqual(await deliverDriveCandidate(f.args), first)
  assert.equal(f.opens(), 0)
  fs.appendFileSync(f.receipt.files[0].path, 'DRIFT')
  await assert.rejects(deliverDriveCandidate(f.args), /CANDIDATE_SOURCE_DRIFT/)
})

test('two readable originals are saved with an explicit incomplete warning', async t => {
  const f = setup(t)
  f.receipt.files.pop(); f.receipt.complete = false
  fs.writeFileSync(f.receiptPath, JSON.stringify(f.receipt))
  const result = await deliverDriveCandidate(f.args)
  assert.equal(result.status, 'DELIVERED')
  assert.equal(result.complete, false)
  assert.ok(result.warnings.includes('MISSING_CANDIDATE_REVIEW'))
  assert.equal(fs.existsSync(path.join(result.candidate_path, 'candidate-review.md')), false)
  assert.equal(f.opens(), 0)
})

test('largest complete r2 is readable while later r3 remains partial', async t => {
  const f = setup(t)
  f.selection.selection_reason = 'OLDER_COMPLETE_NEWER_INCOMPLETE'
  f.selection.latest_seen_revision = 3
  f.selection.revisions.push({ revision: 3, receipt: path.join(f.root, 'received-r3', 'receipt.json'),
    complete: false, missing: ['candidate-review.md'] })
  const result = await deliverDriveCandidate(f.args)
  assert.equal(result.status, 'DELIVERED')
  assert.equal(result.revision, 2)
  assert.equal(result.complete, true)
  assert.equal(f.opens(), 0)
})

test('selection, episode, recorded state, and immutable originals reject foreign delivery', async t => {
  const faults = [
    ['forged-newer-complete', f => { f.selection.selection_reason = 'OLDER_COMPLETE_NEWER_INCOMPLETE'; f.selection.latest_seen_revision = 3; f.selection.revisions.push({ revision: 3, complete: true }) }],
    ['selected-marked-partial', f => { f.selection.revisions[0].complete = false }],
    ['wrong-episode', f => { f.receipt.episode = 'ep69' }],
    ['recorded', f => { f.identity.entry.status = 'recorded' }],
    ['published', f => { f.identity.entry.status = 'published' }],
    ['binding', f => { f.identity.binding = { kind: 'regular', value: {} } }],
    ['source-drift', f => fs.appendFileSync(f.receipt.files[0].path, 'DRIFT')],
    ['duplicate-role', f => { f.receipt.files.push(f.receipt.files[0]) }],
  ]
  for (const [name, fault] of faults) await t.test(name, async st => {
    const f = setup(st); fault(f)
    await assert.rejects(deliverDriveCandidate(f.args), /CANDIDATE_/)
    assert.equal(f.opens(), 0)
    assert.deepEqual(fs.readdirSync(f.args.candidateRoot), [])
  })
})

test('unexpected diagnostics error is recorded without suppressing received drafts', async t => {
  const f = setup(t)
  const result = await deliverDriveCandidate({ ...f.args, diagnose: () => { throw Error('checker unavailable') } })
  assert.equal(result.status, 'DELIVERED')
  assert.equal(result.diagnostics.checks[0].status, 'ERROR')
  assert.equal(result.diagnostics.checks[0].reason, 'checker unavailable')
})

test('legacy Notion checkpoint stops receive-only replay without page mutation', async t => {
  const f = setup(t)
  fs.mkdirSync(path.join(f.args.candidateRoot, 'ep67'))
  fs.writeFileSync(path.join(f.args.candidateRoot, 'ep67', 'notion-delivery-state.json'), '{}')
  await assert.rejects(deliverDriveCandidate(f.args), /CANDIDATE_LEGACY_NOTION_STATE_PRESENT/)
  assert.equal(f.opens(), 0)
})

test('CLI requires pinned contract and formal host before receiving', async t => {
  const { spawnSync } = await import('node:child_process')
  const os = await import('node:os')
  const { runDriveCandidateCli } = await import('./run-drive-candidate-delivery.mjs')
  const f = setup(t), cli = new URL('./run-drive-candidate-delivery.mjs', import.meta.url)
  const argv = ['--receipt', f.receiptPath, '--candidate-root', f.args.candidateRoot,
    '--episode', 'ep67', '--revision', '2', '--selection', path.join(f.root, 'selection.json')]
  fs.writeFileSync(path.join(f.root, 'selection.json'), JSON.stringify(f.selection))
  const absent = spawnSync(process.execPath, [cli.pathname, ...argv], { encoding: 'utf8' })
  assert.equal(absent.status, 2)
  assert.equal(JSON.parse(absent.stdout).reason, 'FORMAL_RUNTIME_CONTRACT_REQUIRED')
  const contract = path.join(f.root, 'runtime-contract.json')
  const legacyContract = path.join(f.root, 'legacy-contract.json')
  fs.writeFileSync(legacyContract, JSON.stringify({ schema: 'drive-candidate-runtime/v1', podcast_dir: f.args.podcastDir,
    candidate_root: f.args.candidateRoot, identity: { 'instance/name': 'jcv-dev', 'instance/id': '6713727124463636319',
      'project/project-id': 'jcv-dev-joyce-20260605' } }))
  const legacy = spawnSync(process.execPath, [cli.pathname, ...argv, '--runtime-contract', legacyContract], { encoding: 'utf8' })
  assert.equal(legacy.status, 2)
  assert.equal(JSON.parse(legacy.stdout).reason, 'FORMAL_RUNTIME_CONTRACT_INVALID')
  fs.writeFileSync(contract, JSON.stringify({ schema: 'drive-candidate-runtime/v1', podcast_dir: f.args.podcastDir,
    candidate_root: f.args.candidateRoot, identity: { host: 'Mac-mini' } }))
  if (os.default.hostname().split('.')[0] !== 'Mac-mini') {
    const wrongHost = spawnSync(process.execPath, [cli.pathname, ...argv, '--runtime-contract', contract], { encoding: 'utf8' })
    assert.equal(wrongHost.status, 2)
    assert.equal(JSON.parse(wrongHost.stdout).reason, 'FORMAL_HOST_REQUIRED')
  }
  await assert.rejects(
    () => runDriveCandidateCli({
      argv: [...argv, '--runtime-contract', contract],
      readHostIdentity: async () => ({ host: 'jcv-dev' }),
      openClient: async () => assert.fail('Notion client opened'),
    }),
    /FORMAL_HOST_REQUIRED/,
  )
  assert.deepEqual(fs.readdirSync(f.args.candidateRoot), [])
})

test('pinned formal CLI receives exact candidate and rejects non-Mac-mini hosts without invoking Notion', async t => {
  const { runDriveCandidateCli } = await import('./run-drive-candidate-delivery.mjs')
  const f = setup(t)
  fs.writeFileSync(path.join(f.args.podcastDir, 'episode-registry.json'), JSON.stringify({
    active_episode: 'ep67', episodes: { ep67: f.identity.entry },
  }))
  const selectionPath = path.join(f.root, 'selection.json')
  fs.writeFileSync(selectionPath, JSON.stringify(f.selection))
  const contractPath = path.join(f.root, 'runtime-contract.json')
  const identity = { host: 'Mac-mini' }
  fs.writeFileSync(contractPath, JSON.stringify({ schema: 'drive-candidate-runtime/v1',
    podcast_dir: f.args.podcastDir, candidate_root: f.args.candidateRoot, identity }))
  const argv = ['--receipt', f.receiptPath, '--candidate-root', f.args.candidateRoot,
    '--episode', 'ep67', '--revision', '2', '--selection', selectionPath, '--runtime-contract', contractPath]
  for (const rejected of [{ host: 'jcv-dev' }, { host: 'jcv-code-dev' }, { host: 'linux-ci' }, { 'instance/name': 'jcv-dev' }]) {
    await assert.rejects(
      () => runDriveCandidateCli({ argv, readHostIdentity: async () => rejected,
        openClient: async () => assert.fail('Notion client opened') }),
      /FORMAL_HOST_REQUIRED/,
    )
  }
  await assert.rejects(
    () => runDriveCandidateCli({ argv, readHostIdentity: async () => { throw new Error('metadata unavailable') },
      openClient: async () => assert.fail('Notion client opened') }),
    /FORMAL_HOST_REQUIRED/,
  )
  assert.deepEqual(fs.readdirSync(f.args.candidateRoot), [])
  const result = await runDriveCandidateCli({ argv, readHostIdentity: async () => identity,
    openClient: async () => assert.fail('Notion client opened') })
  assert.equal(result.status, 'DELIVERED')
  assert.equal(result.notion, undefined)
  assert.equal(result.diagnostics.source_version.script_sha256, result.sources['broadcast-script.md'].sha256)
  assert.equal(f.opens(), 0)
})

function nextRevision(f) {
  const input = path.join(f.root, 'received-r3'); fs.mkdirSync(input)
  const receipt = structuredClone(f.receipt); receipt.revision = 3
  for (const row of receipt.files) {
    const raw = row.name === 'broadcast-script.md' ? Buffer.from('r3 口播正文。') : fs.readFileSync(row.path)
    row.path = path.join(input, row.name); fs.writeFileSync(row.path, raw)
    row.bytes = raw.length; row.sha256 = sha(raw)
  }
  const receiptPath = path.join(input, 'receipt.json'); fs.writeFileSync(receiptPath, JSON.stringify(receipt))
  return { ...f.args, revision: 3, receipt, receiptPath,
    selection: { episode: 'ep67', selection_reason: 'LATEST_COMPLETE', selected_revision: 3,
      latest_seen_revision: 3, latest_complete_revision: 3,
      revisions: [{ revision: 3, receipt: receiptPath, complete: true }] } }
}

test('late complete r3 replaces the candidate head and old r2 cannot replay as latest', async t => {
  const f = setup(t)
  const r2 = await deliverDriveCandidate(f.args)
  const r3args = nextRevision(f)
  const r3 = await deliverDriveCandidate(r3args)
  assert.equal(r3.revision, 3)
  assert.equal(r3.complete, true)
  assert.deepEqual(fs.readFileSync(path.join(r3.candidate_path, 'broadcast-script.md')), Buffer.from('r3 口播正文。'))
  assert.notEqual(r3.sources['broadcast-script.md'].sha256, r2.sources['broadcast-script.md'].sha256)
  assert.deepEqual(await deliverDriveCandidate(r3args), r3)
  await assert.rejects(deliverDriveCandidate(f.args), /CANDIDATE_STALE_REVISION/)
  assert.equal(f.opens(), 0)
})

test('actual discover receipt feeds the receive-only consumer and same-version diagnostics', async t => {
  const { spawnSync } = await import('node:child_process')
  const f = setup(t)
  const discovered = spawnSync('python3', ['-c', `
import importlib.util, json, sys
from pathlib import Path
spec = importlib.util.spec_from_file_location('discover_test_helpers', sys.argv[1])
helpers = importlib.util.module_from_spec(spec); spec.loader.exec_module(helpers)
drive = helpers.FakeDrive(); drive.revision(2)
root = Path(sys.argv[2])
print(json.dumps(helpers.m.discover('ep67', root/'discovered', root/'discovery-state', drive)))
`, fileURLToPath(new URL('./discover-drive-deliveries.test.py', import.meta.url)), f.root],
  { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
  assert.equal(discovered.status, 0, discovered.stderr)
  const selection = JSON.parse(discovered.stdout)
  assert.equal(selection.selection_reason, 'LATEST_COMPLETE')
  const receiptPath = selection.ready_receipts[0], receipt = JSON.parse(fs.readFileSync(receiptPath))
  const result = await deliverDriveCandidate({ ...f.args, receiptPath, receipt, selection,
    openClient: async () => assert.fail('Notion client opened') })
  assert.equal(result.status, 'DELIVERED')
  assert.equal(result.complete, true)
  assert.equal(result.notion, undefined)
  assert.equal(result.diagnostics.checks.find(c => c.name === 'receipt-source-version').status, 'PASS')
  assert.equal(result.diagnostics.source_version.script_sha256, result.sources['broadcast-script.md'].sha256)
  for (const row of receipt.files) assert.deepEqual(fs.readFileSync(path.join(result.candidate_path, row.name)), fs.readFileSync(path.join(fixture, row.name)))
})

test('T26 an unselected readable pair is partial, then the same revision can gain its review', async t => {
  const f = setup(t), review = f.receipt.files.pop()
  f.receipt.complete = false
  f.selection.selected_revision = f.selection.latest_complete_revision = null
  f.selection.selection_reason = 'NO_UNAMBIGUOUS_COMPLETE_REVISION'
  Object.assign(f.selection.revisions[0], { complete: false, missing: ['candidate-review.md'] })
  fs.writeFileSync(f.receiptPath, JSON.stringify(f.receipt))
  const partial = await deliverDriveCandidate(f.args)
  assert.equal(partial.complete, false)
  assert.equal(partial.readable, true)
  assert.equal(partial.recording_handoff.status, 'CANDIDATE_ONLY')
  assert.ok(partial.warnings.includes('MISSING_CANDIDATE_REVIEW'))
  assert.equal(f.selection.selected_revision, null)
  assert.deepEqual(fs.readFileSync(path.join(partial.candidate_path, partial.received_receipt.rel)), fs.readFileSync(f.receiptPath))
  assert.deepEqual(await deliverDriveCandidate(f.args), partial)
  f.receipt.files.push(review); f.receipt.complete = true
  Object.assign(f.selection, { selected_revision: 2, latest_complete_revision: 2, selection_reason: 'LATEST_COMPLETE' })
  Object.assign(f.selection.revisions[0], { complete: true, missing: [] })
  fs.writeFileSync(f.receiptPath, JSON.stringify(f.receipt))
  const complete = await deliverDriveCandidate(f.args)
  assert.equal(complete.complete, true)
  assert.deepEqual(complete.sources['broadcast-script.md'], partial.sources['broadcast-script.md'])
  assert.deepEqual(fs.readFileSync(path.join(partial.candidate_path, partial.received_receipt.rel)),
    Buffer.from(JSON.stringify({ ...f.receipt, files: f.receipt.files.slice(0, 2), complete: false })))
})

test('T26 newer partial stays readable without replacing the older complete revision', async t => {
  const f = setup(t), complete = await deliverDriveCandidate(f.args), newer = nextRevision(f)
  newer.receipt.files.pop(); newer.receipt.complete = false
  newer.selection = structuredClone(f.selection)
  Object.assign(newer.selection, { latest_seen_revision: 3, selection_reason: 'OLDER_COMPLETE_NEWER_INCOMPLETE' })
  newer.selection.revisions.push({ revision: 3, receipt: newer.receiptPath, complete: false, missing: ['candidate-review.md'] })
  fs.writeFileSync(newer.receiptPath, JSON.stringify(newer.receipt))
  assert.equal((await deliverDriveCandidate(newer)).complete, false)
  assert.deepEqual(await deliverDriveCandidate({ ...f.args, selection: newer.selection }), complete)
  for (const fault of ['wrong-version', 'recorded', 'cross-revision', 'ambiguous']) await t.test(fault, async st => {
    const bad = setup(st)
    bad.receipt.files.pop(); bad.receipt.complete = false
    Object.assign(bad.selection, { selected_revision: null, latest_complete_revision: null, selection_reason: 'NO_UNAMBIGUOUS_COMPLETE_REVISION' })
    bad.selection.revisions[0].complete = false
    if (fault === 'wrong-version') bad.receipt.revision++
    if (fault === 'recorded') bad.identity.entry.status = 'recorded'
    if (fault === 'cross-revision') bad.receipt.files[0].path = newer.receipt.files[0].path
    if (fault === 'ambiguous') bad.selection.warnings = ['REVISION_FOLDER_AMBIGUOUS_OR_WRONG_PARENT:r3']
    fs.writeFileSync(bad.receiptPath, JSON.stringify(bad.receipt))
    await assert.rejects(deliverDriveCandidate(bad.args), /CANDIDATE_/)
  })
})


test('old partial cannot be delivered directly when a larger complete revision exists', async t => {
  const f = setup(t)
  await deliverDriveCandidate(f.args)
  f.receipt.revision = 1
  f.receipt.complete = false
  f.receipt.files.pop()
  fs.writeFileSync(f.receiptPath, JSON.stringify(f.receipt))
  f.selection.revisions.push({ revision: 1, receipt: f.receiptPath, complete: false })
  await assert.rejects(deliverDriveCandidate({ ...f.args, revision: 1 }), /CANDIDATE_LATEST_COMPLETE_REQUIRED/)
  assert.equal(fs.existsSync(path.join(f.args.candidateRoot, 'ep67', 'r1')), false)
})

test('newer delivered state without complete still blocks direct replay of an older revision', async t => {
  const f = setup(t)
  const old = await deliverDriveCandidate(f.args), newer = await deliverDriveCandidate(nextRevision(f))
  const file = path.join(newer.candidate_path, 'delivery-state.json')
  delete newer.complete
  fs.writeFileSync(file, JSON.stringify(newer))
  await assert.rejects(deliverDriveCandidate(f.args), /CANDIDATE_STALE_REVISION/)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(old.candidate_path, 'delivery-state.json'))), old)
})

test('receipt-carried Notion evidence cannot read or enter delivery diagnostics', async t => {
  const f = setup(t), raw = Buffer.from('synthetic private operator evidence')
  const file = path.join(f.root, 'private-readback.json')
  fs.writeFileSync(file, raw)
  f.receipt.notion_version_evidence = { kind: 'OWNER_READBACK',
    declaration: { page_id: 'synthetic-page', declared_by: 'untrusted receipt', declared_at: '2026-10-31T20:00:00+08:00',
      source_version: { episode: 'ep67', revision: 2, script_sha256: f.receipt.files[0].sha256,
        title_sha256: f.receipt.files[1].sha256 } }, readback: { path: file, sha256: sha(raw), bytes: raw.length } }
  fs.writeFileSync(f.receiptPath, JSON.stringify(f.receipt))
  const result = await deliverDriveCandidate(f.args)
  assert.equal(result.diagnostics.notion_version.status, 'UNKNOWN')
  assert.equal(result.diagnostics.checks.find(c => c.name === 'notion-reading-version').status, 'NOT_RUN')
  assert.equal(JSON.stringify(result).includes(file), false)
})

test('JP-124 C1-C10: published idempotent replay stays quiet only on air_date===today; all mismatches reject', async t => {
  // C1 & C9: deliver r2, flip to published on air_date, replay returns PUBLISHED_ALREADY_DELIVERED with identical bytes
  {
    const f = setup(t)
    const first = await deliverDriveCandidate(f.args)
    const statePath = path.join(first.candidate_path, 'delivery-state.json')
    const stateBefore = fs.readFileSync(statePath)
    const scriptBefore = fs.readFileSync(path.join(first.candidate_path, 'broadcast-script.md'))
    f.identity.entry.status = 'published'
    f.identity.entry.episode = 67
    const replay = await deliverDriveCandidate({ ...f.args, today: f.identity.entry.air_date })
    assert.equal(replay.status, 'PUBLISHED_ALREADY_DELIVERED')
    assert.deepEqual(fs.readFileSync(statePath), stateBefore)
    assert.deepEqual(fs.readFileSync(path.join(first.candidate_path, 'broadcast-script.md')), scriptBefore)
  }

  // C10: Blocker #1 - next Friday (2027-01-08) reading a published prior episode (2027-01-01) MUST stop
  {
    const { runDriveCandidateCli } = await import('./run-drive-candidate-delivery.mjs')
    const f = setup(t)
    f.identity.entry.air_date = '2027-01-01'
    await deliverDriveCandidate(f.args)
    f.identity.entry.status = 'published'
    await assert.rejects(
      deliverDriveCandidate({ ...f.args, today: '2027-01-08' }),
      /CANDIDATE_IDENTITY_OR_RECORDING_CHANGED/,
    )
    // Also verify CLI --today path rejects with CANDIDATE_IDENTITY_OR_RECORDING_CHANGED
    fs.writeFileSync(path.join(f.args.podcastDir, 'episode-registry.json'), JSON.stringify({
      active_episode: 'ep67',
      episodes: { ep67: { episode: 67, air_date: '2027-01-01', slot_type: 'fri', status: 'published' } },
    }))
    const selectionPath = path.join(f.root, 'selection.json')
    fs.writeFileSync(selectionPath, JSON.stringify(f.selection))
    const contractPath = path.join(f.root, 'runtime-contract.json')
    const identity = { host: 'Mac-mini' }
    fs.writeFileSync(contractPath, JSON.stringify({ schema: 'drive-candidate-runtime/v1',
      podcast_dir: f.args.podcastDir, candidate_root: f.args.candidateRoot, identity }))
    const argv = ['--receipt', f.receiptPath, '--candidate-root', f.args.candidateRoot,
      '--episode', 'ep67', '--revision', '2', '--today', '2027-01-08',
      '--selection', selectionPath, '--runtime-contract', contractPath]
    await assert.rejects(
      () => runDriveCandidateCli({ argv, readHostIdentity: async () => identity }),
      /CANDIDATE_IDENTITY_OR_RECORDING_CHANGED/,
    )
    // Same-day CLI --today 2027-01-01 succeeds quietly
    const ok = await runDriveCandidateCli({
      argv: ['--receipt', f.receiptPath, '--candidate-root', f.args.candidateRoot,
        '--episode', 'ep67', '--revision', '2', '--today', '2027-01-01',
        '--selection', selectionPath, '--runtime-contract', contractPath],
      readHostIdentity: async () => identity,
    })
    assert.equal(ok.status, 'PUBLISHED_ALREADY_DELIVERED')
    // Missing entry.episode via CLI MUST reject
    fs.writeFileSync(path.join(f.args.podcastDir, 'episode-registry.json'), JSON.stringify({
      active_episode: 'ep67',
      episodes: { ep67: { air_date: '2027-01-01', slot_type: 'fri', status: 'published' } },
    }))
    await assert.rejects(
      () => runDriveCandidateCli({
        argv: ['--receipt', f.receiptPath, '--candidate-root', f.args.candidateRoot,
          '--episode', 'ep67', '--revision', '2', '--today', '2027-01-01',
          '--selection', selectionPath, '--runtime-contract', contractPath],
        readHostIdentity: async () => identity,
      }),
      /CANDIDATE_IDENTITY_OR_RECORDING_CHANGED/,
    )
    // Invalid --today rejects
    await assert.rejects(
      () => runDriveCandidateCli({
        argv: ['--receipt', f.receiptPath, '--candidate-root', f.args.candidateRoot,
          '--episode', 'ep67', '--revision', '2', '--today', '2027-02-30',
          '--selection', selectionPath, '--runtime-contract', contractPath],
        readHostIdentity: async () => identity,
      }),
      /CANDIDATE_ARGUMENTS_INVALID/,
    )
  }

  // C2: published with no prior DELIVERED state still rejects with zero writes
  {
    const f = setup(t)
    f.identity.entry.status = 'published'
    f.identity.entry.episode = 67
    await assert.rejects(
      deliverDriveCandidate({ ...f.args, today: f.identity.entry.air_date }),
      /CANDIDATE_IDENTITY_OR_RECORDING_CHANGED/,
    )
    assert.deepEqual(fs.readdirSync(f.args.candidateRoot), [])
  }

  // C3: published with prior r2 rejects new r3
  {
    const f = setup(t)
    await deliverDriveCandidate(f.args)
    const r3 = nextRevision(f)
    f.identity.entry.status = 'published'
    f.identity.entry.episode = 67
    await assert.rejects(
      deliverDriveCandidate({ ...r3, today: f.identity.entry.air_date }),
      /CANDIDATE_IDENTITY_OR_RECORDING_CHANGED/,
    )
  }

  // C4: published with source drift rejects
  {
    const f = setup(t)
    await deliverDriveCandidate(f.args)
    f.identity.entry.status = 'published'
    f.identity.entry.episode = 67
    const drifted = Buffer.concat([fs.readFileSync(f.receipt.files[0].path), Buffer.from('DRIFT')])
    fs.writeFileSync(f.receipt.files[0].path, drifted)
    f.receipt.files[0].bytes = drifted.length
    f.receipt.files[0].sha256 = sha(drifted)
    fs.writeFileSync(f.receiptPath, JSON.stringify(f.receipt))
    await assert.rejects(
      deliverDriveCandidate({ ...f.args, today: f.identity.entry.air_date }),
      /CANDIDATE_ACK_SOURCE_MISMATCH/,
    )
  }

  // C5: published cannot upgrade prior 2-file partial to 3-file complete
  {
    const f = setup(t)
    const review = f.receipt.files.pop()
    f.receipt.complete = false
    f.selection.selected_revision = f.selection.latest_complete_revision = null
    f.selection.selection_reason = 'NO_UNAMBIGUOUS_COMPLETE_REVISION'
    f.selection.revisions[0].complete = false
    fs.writeFileSync(f.receiptPath, JSON.stringify(f.receipt))
    await deliverDriveCandidate(f.args)
    f.receipt.files.push(review)
    f.receipt.complete = true
    f.selection.selected_revision = f.selection.latest_complete_revision = 2
    f.selection.selection_reason = 'LATEST_COMPLETE'
    f.selection.revisions[0].complete = true
    fs.writeFileSync(f.receiptPath, JSON.stringify(f.receipt))
    f.identity.entry.status = 'published'
    f.identity.entry.episode = 67
    await assert.rejects(
      deliverDriveCandidate({ ...f.args, today: f.identity.entry.air_date }),
      /CANDIDATE_ACK_SOURCE_MISMATCH/,
    )
  }

  // C6: published with wrong entry episode or invalid air_date rejects
  {
    const f = setup(t)
    await deliverDriveCandidate(f.args)
    f.identity.entry.status = 'published'
    f.identity.entry.episode = 99
    await assert.rejects(
      deliverDriveCandidate({ ...f.args, today: f.identity.entry.air_date }),
      /CANDIDATE_IDENTITY_OR_RECORDING_CHANGED/,
    )
    delete f.identity.entry.episode
    await assert.rejects(
      deliverDriveCandidate({ ...f.args, today: f.identity.entry.air_date }),
      /CANDIDATE_IDENTITY_OR_RECORDING_CHANGED/,
    )
    f.identity.entry.episode = 67
    f.identity.entry.air_date = '2026-02-30'
    await assert.rejects(
      deliverDriveCandidate({ ...f.args, today: '2026-02-30' }),
      /CANDIDATE_IDENTITY_OR_RECORDING_CHANGED/,
    )
  }

  // C7: corrupt / missing registry via CLI rejects
  {
    const { runDriveCandidateCli } = await import('./run-drive-candidate-delivery.mjs')
    const f = setup(t)
    await deliverDriveCandidate(f.args)
    fs.writeFileSync(path.join(f.args.podcastDir, 'episode-registry.json'), '{broken')
    const selectionPath = path.join(f.root, 'selection.json')
    fs.writeFileSync(selectionPath, JSON.stringify(f.selection))
    const contractPath = path.join(f.root, 'runtime-contract.json')
    const identity = { host: 'Mac-mini' }
    fs.writeFileSync(contractPath, JSON.stringify({ schema: 'drive-candidate-runtime/v1',
      podcast_dir: f.args.podcastDir, candidate_root: f.args.candidateRoot, identity }))
    const argv = ['--receipt', f.receiptPath, '--candidate-root', f.args.candidateRoot,
      '--episode', 'ep67', '--revision', '2', '--today', f.identity.entry.air_date,
      '--selection', selectionPath, '--runtime-contract', contractPath]
    await assert.rejects(() => runDriveCandidateCli({ argv, readHostIdentity: async () => identity }))
  }

  // C8: recorded state still rejects even when previously delivered
  {
    const f = setup(t)
    await deliverDriveCandidate(f.args)
    f.identity.entry.status = 'recorded'
    fs.appendFileSync(f.receipt.files[0].path, 'DRIFT')
    await assert.rejects(
      deliverDriveCandidate({ ...f.args, today: f.identity.entry.air_date }),
      /CANDIDATE_/,
    )
  }
})
