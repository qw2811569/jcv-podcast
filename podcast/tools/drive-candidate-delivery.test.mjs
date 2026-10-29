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
  ?? fileURLToPath(new URL('../review/drive-writing/ep67/20261028T130300Z', import.meta.url))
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

test('T23 F3 originals reach candidate unchanged and managed Notion reads back the historical spoken projection', async t => {
  const f = setup(t)
  const result = await deliverDriveCandidate(f.args)
  assert.equal(result.status, 'DELIVERED')
  for (const row of f.receipt.files) {
    assert.deepEqual(fs.readFileSync(path.join(result.candidate_path, row.name)), fs.readFileSync(row.path))
    assert.equal(result.sources[row.name].sha256, row.sha256)
  }
  const projection = JSON.parse(fs.readFileSync(path.join(fixture, 'notion-delivery-state.json')))
  assert.deepEqual(f.blocks.map(b => b.type === 'divider' ? null : b[b.type].rich_text.map(x => x.text.content).join('')), projection.paragraphs)
  assert.equal(result.notion.status, 'DELIVERED')
  assert.equal(f.opens(), 1)
})


test('T24 same receipt returns durable acknowledgement without opening a second client', async t => {
  const f = setup(t)
  const first = await deliverDriveCandidate(f.args), count = f.mutations.length
  assert.deepEqual(await deliverDriveCandidate(f.args), first)
  assert.equal(f.mutations.length, count); assert.equal(f.opens(), 1)
})

test('T24 overlapping writers share the existing production lock', async t => {
  const f = setup(t)
  let resume, opened
  const waiting = new Promise(resolve => { opened = resolve })
  const gate = new Promise(resolve => { resume = resolve })
  const run = deliverDriveCandidate({ ...f.args, openClient: async () => { opened(); await gate; return f.client } })
  await waiting
  try { assert.equal((await deliverDriveCandidate(f.args)).status, 'BUSY') } finally { resume() }
  assert.equal((await run).status, 'DELIVERED')
  assert.equal(f.mutations.filter(x => x === 'API_post_page').length, 1)
})

test('T24 append response lost: restart reads back original blocks and never appends them twice', async t => {
  const f = setup(t), call = f.client.call.bind(f.client)
  let lost = false
  f.client.call = async (name,args) => { const value = await call(name,args); if (name === 'API_patch_block_children' && !lost) { lost = true; throw Error('LOST_APPEND_RESPONSE') }; return value }
  await assert.rejects(deliverDriveCandidate(f.args), /LOST_APPEND_RESPONSE/)
  assert.equal((await deliverDriveCandidate(f.args)).status, 'DELIVERED')
  assert.equal(f.mutations.filter(x => x === 'API_patch_block_children').length, 1)
})

test('T24 create response lost: durable intent stops replay instead of creating another page', async t => {
  const f = setup(t), call = f.client.call.bind(f.client)
  f.client.call = async (name,args) => { const value = await call(name,args); if (name === 'API_post_page') throw Error('LOST_CREATE_RESPONSE'); return value }
  await assert.rejects(deliverDriveCandidate(f.args), /LOST_CREATE_RESPONSE/)
  await assert.rejects(deliverDriveCandidate(f.args), /CREATE_UNCERTAIN/)
  assert.equal(f.mutations.filter(x => x === 'API_post_page').length, 1)
})


test('T25 only an exact latest selection and immutable receipt/bytes can open the external writer', async t => {
  const faults = [
    ['older-complete', f => { f.selection.selection_reason = 'OLDER_COMPLETE_NEWER_INCOMPLETE'; f.selection.latest_seen_revision = 10 }],
    ['missing-selection', f => { delete f.args.selection }],
    ['selected-revision', f => { f.selection.selected_revision = 1 }],
    ['wrong-episode', f => { f.receipt.episode = 'ep69' }],
    ['wrong-identity', f => { f.identity.episode = 'ep69' }],
    ['recorded', f => { f.identity.entry.status = 'recorded' }],
    ['published', f => { f.identity.entry.status = 'published' }],
    ['binding-marker', f => { f.identity.binding = { kind: 'regular', value: {} } }],
    ['completed-marker', f => { f.identity.completed = { kind: 'regular', value: {} } }],
    ['hash-drift', f => fs.appendFileSync(f.receipt.files[0].path, '\nDRIFT')],
    ['duplicate-role', f => { f.receipt.files.push(f.receipt.files[0]) }],
    ['symlink-source', f => { const p=f.receipt.files[0].path; fs.renameSync(p,p+'.real'); fs.symlinkSync(p+'.real',p) }],
    ['selection-receipt', f => { f.selection.revisions[0].receipt += '.foreign' }],
  ]
  for (const [name, fault] of faults) await t.test(name, async st => {
    const f = setup(st); fault(f)
    await assert.rejects(deliverDriveCandidate(f.args), /CANDIDATE_/)
    assert.equal(f.opens(), 0); assert.equal(f.mutations.length, 0)
    assert.ok(fs.existsSync(f.receipt.files[0].path), 'received originals preserved')
  })
})

test('T25 identity is read again before every external mutation', async t => {
  const f=setup(t), call=f.client.call.bind(f.client)
  f.client.call=async (name,args) => { const v=await call(name,args); if (name==='API_post_search') f.identity.entry.status='recorded'; return v }
  await assert.rejects(deliverDriveCandidate(f.args), /CANDIDATE_/)
  assert.equal(f.mutations.length,0)
})

test('T25 durable acknowledgement does not hide later source drift', async t => {
  const f=setup(t); await deliverDriveCandidate(f.args)
  fs.appendFileSync(f.receipt.files[0].path,'DRIFT')
  const count=f.mutations.length
  await assert.rejects(deliverDriveCandidate(f.args), /CANDIDATE_/)
  assert.equal(f.mutations.length,count)
})

test('T26 explicitly selected two readable files deliver with missing self-review warning', async t => {
  const f=setup(t); f.receipt.files.pop(); f.receipt.complete=false
  fs.writeFileSync(f.receiptPath,JSON.stringify(f.receipt))
  const result=await deliverDriveCandidate(f.args)
  assert.equal(result.status,'DELIVERED'); assert.equal(result.complete,false)
  assert.ok(result.warnings.includes('MISSING_CANDIDATE_REVIEW'))
  assert.equal(fs.existsSync(path.join(result.candidate_path,'candidate-review.md')),false)
})


test('CLI requires a release-pinned runtime contract and cannot invoke Notion on this development host', async t => {
  const { spawnSync } = await import('node:child_process')
  const f=setup(t), cli=new URL('./run-drive-candidate-delivery.mjs',import.meta.url)
  const args=['--receipt',f.receiptPath,'--candidate-root',f.args.candidateRoot,'--episode','ep67','--revision','2','--selection',path.join(f.root,'selection.json')]
  fs.writeFileSync(path.join(f.root,'selection.json'),JSON.stringify(f.selection))
  const absent=spawnSync(process.execPath,[cli.pathname,...args],{encoding:'utf8'})
  assert.equal(absent.status,2)
  assert.equal(JSON.parse(absent.stdout).reason,'FORMAL_RUNTIME_CONTRACT_REQUIRED')
  const contract=path.join(f.root,'runtime-contract.json')
  fs.writeFileSync(contract,JSON.stringify({ schema:'drive-candidate-runtime/v1',podcast_dir:f.args.podcastDir,
    candidate_root:f.args.candidateRoot,identity:{'instance/name':'jcv-dev','instance/id':'6713727124463636319','project/project-id':'jcv-dev-joyce-20260605'} }))
  const wrongHost=spawnSync(process.execPath,[cli.pathname,...args,'--runtime-contract',contract],{encoding:'utf8'})
  assert.equal(wrongHost.status,2)
  assert.equal(JSON.parse(wrongHost.stdout).reason,'FORMAL_HOST_REQUIRED')
  assert.deepEqual(fs.readdirSync(f.args.candidateRoot),[])
  assert.deepEqual(fs.readdirSync(f.args.podcastDir),[])
})

// Break caught: a CLI that only rejects arguments never reaches the real
// consumer, and a CLI that trusts development identity can open the writer.
async function cliFixture(t) {
  const f = setup(t)
  fs.writeFileSync(path.join(f.args.podcastDir, 'episode-registry.json'), JSON.stringify({
    active_episode: 'ep67', episodes: { ep67: f.identity.entry },
  }))
  const selectionPath = path.join(f.root, 'selection.json')
  fs.writeFileSync(selectionPath, JSON.stringify(f.selection))
  const contractPath = path.join(f.root, 'runtime-contract.json')
  const identity = { 'instance/name': 'jcv-dev', 'instance/id': '6713727124463636319', 'project/project-id': 'jcv-dev-joyce-20260605' }
  fs.writeFileSync(contractPath, JSON.stringify({ schema: 'drive-candidate-runtime/v1',
    podcast_dir: f.args.podcastDir, candidate_root: f.args.candidateRoot, identity }))
  const argv = ['--receipt', f.receiptPath, '--candidate-root', f.args.candidateRoot,
    '--episode', 'ep67', '--revision', '2', '--selection', selectionPath, '--runtime-contract', contractPath]
  return { ...f, argv, identity, selectionPath, contractPath }
}

test('CLI on the pinned formal identity delivers exact received bytes through the real consumer', async t => {
  const { runDriveCandidateCli } = await import('./run-drive-candidate-delivery.mjs')
  const f = await cliFixture(t)
  const result = await runDriveCandidateCli({ argv: f.argv, readHostIdentity: async () => f.identity, openClient: async () => f.client })
  assert.equal(result.status, 'DELIVERED')
  for (const row of f.receipt.files) assert.deepEqual(fs.readFileSync(path.join(result.candidate_path, row.name)), fs.readFileSync(row.path))
  assert.equal(result.notion.status, 'DELIVERED')
  assert.equal(f.mutations.filter(x => x === 'API_post_page').length, 1)
})

test('CLI rejects stale selection, recorded identity and mismatched runtime before writer or local writes', async t => {
  const { runDriveCandidateCli } = await import('./run-drive-candidate-delivery.mjs')
  for (const kind of ['older', 'recorded', 'marker', 'root', 'host', 'registry']) await t.test(kind, async st => {
    const f = await cliFixture(st)
    if (kind === 'older') { f.selection.selection_reason = 'OLDER_COMPLETE_NEWER_INCOMPLETE'; fs.writeFileSync(f.selectionPath, JSON.stringify(f.selection)) }
    if (kind === 'recorded') fs.writeFileSync(path.join(f.args.podcastDir, 'episode-registry.json'), JSON.stringify({ active_episode: 'ep67', episodes: { ep67: { ...f.identity.entry, status: 'recorded' } } }))
    if (kind === 'marker') { const dir = path.join(f.args.podcastDir, 'ep67', 'cowork'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'recording-completed.json'), '{}') }
    if (kind === 'root') { const c = JSON.parse(fs.readFileSync(f.contractPath)); c.candidate_root += '-foreign'; fs.writeFileSync(f.contractPath, JSON.stringify(c)) }
    if (kind === 'host') f.identity['instance/name'] = 'jcv-code-dev'
    if (kind === 'registry') fs.writeFileSync(path.join(f.args.podcastDir, 'episode-registry.json'), JSON.stringify({ active_episode: 'ep69', episodes: { ep67: { air_date: '2026-10-28', status: 'in_production' } } }))
    await assert.rejects(runDriveCandidateCli({ argv: f.argv, readHostIdentity: async () => f.identity, openClient: async () => f.client }), /CANDIDATE_|FORMAL_/)
    assert.equal(f.mutations.length, 0)
    assert.deepEqual(fs.readdirSync(f.args.candidateRoot), [])
  })
})

test('CLI observes selection drift before opening the external writer', async t => {
  const { runDriveCandidateCli } = await import('./run-drive-candidate-delivery.mjs')
  const f = await cliFixture(t)
  let reads = 0
  await assert.rejects(runDriveCandidateCli({ argv: f.argv, readHostIdentity: async () => {
    if (++reads === 2) fs.appendFileSync(f.selectionPath, ' ')
    return f.identity
  }, openClient: async () => f.client }), /CANDIDATE_SELECTION_DRIFT/)
  assert.equal(f.mutations.length, 0)
})


test('CLI keeps self-review optional and returns the durable result without another external write', async t => {
  const { runDriveCandidateCli } = await import('./run-drive-candidate-delivery.mjs')
  const f = await cliFixture(t)
  f.receipt.files.pop(); f.receipt.complete = false
  fs.writeFileSync(f.receiptPath, JSON.stringify(f.receipt))
  const args = { argv: f.argv, readHostIdentity: async () => f.identity, openClient: async () => f.client }
  const result = await runDriveCandidateCli(args), writes = f.mutations.length
  assert.equal(result.status, 'DELIVERED'); assert.equal(result.complete, false)
  assert.ok(result.warnings.includes('MISSING_CANDIDATE_REVIEW'))
  assert.deepEqual(await runDriveCandidateCli({ ...args, openClient: async () => assert.fail('duplicate client opened') }), result)
  assert.equal(f.mutations.length, writes)
})

test('T33/T36 candidate delivery persists real warning-only diagnostics of the exact Notion reading version', async t => {
  const { diagnoseDriveCandidate } = await import('./lib/drive-candidate-diagnostics.mjs')
  const f = setup(t)
  const result = await deliverDriveCandidate({ ...f.args, diagnose: diagnoseDriveCandidate })
  assert.equal(result.status, 'DELIVERED')
  assert.ok(result.diagnostics, '07 must invoke its diagnose seam and persist the result; candidate delivery alone is not diagnostics delivery')
  assert.deepEqual(result.diagnostics.source_version, {
    episode: 'ep67', revision: 2,
    script_sha256: result.notion.source_version.script_sha256,
    title_sha256: result.notion.source_version.title_sha256,
  })
  assert.equal(result.diagnostics.checks.find(c => c.name === 'receipt-source-version').status, 'PASS')
  assert.equal(result.diagnostics.checks.find(c => c.name === 'writing-structure').status, 'NOT_RUN')
  const before = f.mutations.length
  const replay = await deliverDriveCandidate({ ...f.args, diagnose: diagnoseDriveCandidate })
  assert.deepEqual(replay.diagnostics, result.diagnostics)
  assert.equal(f.mutations.length, before)
})

// Missing default wiring would silently deliver a receipt without diagnostics.
test('integration default consumer and CLI attach same-version warning diagnostics durably', async t => {
  const { runDriveCandidateCli } = await import('./run-drive-candidate-delivery.mjs')
  const f = await cliFixture(t)
  const result = await runDriveCandidateCli({ argv: f.argv, readHostIdentity: async () => f.identity, openClient: async () => f.client })
  assert.equal(result.diagnostics?.checks.find(c => c.name === 'receipt-source-version').status, 'PASS')
  assert.equal(result.diagnostics.source_version.revision, 2)
  assert.equal(result.diagnostics.source_version.script_sha256, result.sources['broadcast-script.md'].sha256)
  assert.equal(result.notion.revision, 2)
  assert.ok(result.diagnostics.warnings.length > 0, 'mechanical warnings do not prevent delivery')
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(result.candidate_path, 'delivery-state.json'))), result)
})

test('integration unexpected checker error is explicit ERROR and does not prevent delivery', async t => {
  const f = setup(t)
  const result = await deliverDriveCandidate({ ...f.args, diagnose: () => { throw Error('checker unavailable') } })
  assert.equal(result.status, 'DELIVERED')
  assert.equal(result.diagnostics.checks[0].status, 'ERROR')
  assert.equal(result.diagnostics.checks[0].reason, 'checker unavailable')
  assert.equal(result.diagnostics.source_version.script_sha256, result.notion.source_version.script_sha256)
})

test('integration diagnostic source mismatch records ERROR without blocking valid delivery', async t => {
  const f = setup(t)
  const result = await deliverDriveCandidate({ ...f.args, diagnose: () => ({ source_version: { episode: 'ep69' }, checks: [], warnings: [] }) })
  assert.equal(result.status, 'DELIVERED')
  assert.equal(result.diagnostics.checks[0].status, 'ERROR')
  assert.equal(result.diagnostics.checks[0].reason, 'DIAGNOSTICS_VERSION_MISMATCH')
  assert.deepEqual(result.diagnostics.checks[0].reported_source_version, { episode: 'ep69' })
  assert.equal(result.diagnostics.source_version.script_sha256, result.notion.source_version.script_sha256)
})

function nextRevision(f, script = '新版口播正文。') {
  const input = path.join(f.root, 'received-r3'); fs.mkdirSync(input)
  const receipt = structuredClone(f.receipt); receipt.revision = 3
  for (const row of receipt.files) {
    const raw = row.name === 'broadcast-script.md' ? Buffer.from(script)
      : row.name === 'title-and-description.md' ? Buffer.from('## 推薦標題\nEP.67｜新版標題\n## 節目描述\n新版描述。') : fs.readFileSync(row.path)
    row.path = path.join(input, row.name); fs.writeFileSync(row.path, raw)
    row.bytes = raw.length; row.sha256 = sha(raw)
  }
  const receiptPath = path.join(input, 'receipt.json'); fs.writeFileSync(receiptPath, JSON.stringify(receipt))
  return { ...f.args, revision: 3, receipt, receiptPath,
    selection: { episode: 'ep67', selection_reason: 'LATEST_COMPLETE', selected_revision: 3,
      latest_seen_revision: 3, latest_complete_revision: 3, revisions: [{ revision: 3, receipt: receiptPath, complete: true }] } }
}

// Per-revision state alone loses the page/managed IDs at the next received r.
test('integration successive received revisions update one managed page and preserve opaque tail', async t => {
  const f = setup(t), first = await deliverDriveCandidate(f.args)
  const tail = [{ id: 'owner-tail', type: 'paragraph', has_children: false,
    paragraph: { rich_text: [{ type: 'text', text: { content: '本人補充。' } }] } },
    { id: 'card', type: 'image', has_children: false, image: { type: 'external', external: { url: 'https://example.test/card.png' } } }]
  f.blocks.push(...structuredClone(tail))
  const args = nextRevision(f, '新版口播正文。\n<!-- 以下為來源對照，不念 -->\n私人來源備查。')
  const second = await deliverDriveCandidate(args)
  assert.equal(second.notion.page_id, first.notion.page_id)
  assert.equal(second.notion.revision, 3)
  assert.equal(f.mutations.filter(n => n === 'API_post_page').length, 1)
  assert.deepEqual(f.blocks.slice(0, -2).map(b => b.type === 'divider' ? null : b[b.type].rich_text[0].text.content), ['新版描述。', null, '新版口播正文。'])
  assert.deepEqual(f.blocks.slice(-2), tail)
  assert.equal(second.diagnostics.source_version.script_sha256, second.notion.source_version.script_sha256)
  const writes = f.mutations.length
  assert.deepEqual(await deliverDriveCandidate(args), second)
  assert.equal(f.mutations.length, writes)
  await assert.rejects(deliverDriveCandidate(f.args), /CANDIDATE_STALE_REVISION/)
  assert.equal(f.mutations.length, writes)
})

test('integration revision owner drift conflicts without overwriting the page', async t => {
  const f = setup(t); await deliverDriveCandidate(f.args)
  f.blocks[0].paragraph.rich_text[0].text.content = '本人改稿。'
  const writes = f.mutations.length
  await assert.rejects(deliverDriveCandidate(nextRevision(f)), /CONFLICT_OWNER_EDIT/)
  assert.equal(f.mutations.length, writes)
  assert.equal(f.blocks[0].paragraph.rich_text[0].text.content, '本人改稿。')
})

test('integration lost revision append resumes durable shared intent without replay', async t => {
  const f = setup(t); await deliverDriveCandidate(f.args)
  const args = nextRevision(f), call = f.client.call.bind(f.client)
  let lost = false
  f.client.call = async (name, a) => { const result = await call(name, a); if (name === 'API_patch_block_children' && !lost) { lost = true; throw Error('LOST_REVISION_APPEND') }; return result }
  await assert.rejects(deliverDriveCandidate(args), /LOST_REVISION_APPEND/)
  const appends = f.mutations.filter(n => n === 'API_patch_block_children').length
  assert.equal((await deliverDriveCandidate(args)).status, 'DELIVERED')
  assert.equal(f.mutations.filter(n => n === 'API_patch_block_children').length, appends)
})

// Exercise the Python producer's actual receipt schema at the Node boundary.
test('integration real discover and receive feed managed delivery and same-version diagnostics', async t => {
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
  const result = await deliverDriveCandidate({ ...f.args, receiptPath, receipt, selection })
  assert.equal(result.status, 'DELIVERED')
  assert.equal(result.notion.revision, 2)
  assert.equal(result.diagnostics.checks.find(c => c.name === 'receipt-source-version').status, 'PASS')
  assert.equal(result.diagnostics.source_version.script_sha256, result.notion.source_version.script_sha256)
  for (const row of receipt.files) assert.deepEqual(fs.readFileSync(path.join(result.candidate_path, row.name)), fs.readFileSync(path.join(fixture, row.name)))
})
