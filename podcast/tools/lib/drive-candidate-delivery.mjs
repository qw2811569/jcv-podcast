import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { withProductionLock } from './production-lock.mjs'
import { classifyRecordingState } from './recording-state.mjs'
import { syncDriveCandidateNotion } from './drive-candidate-notion.mjs'
import { diagnoseDriveCandidate } from './drive-candidate-diagnostics.mjs'

const names = ['broadcast-script.md', 'title-and-description.md', 'candidate-review.md']
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const fail = reason => { throw Error('CANDIDATE_'+reason) }
const inside = (root, file) => file === root || file.startsWith(root+path.sep)
function safe(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file) || file.split(path.sep).includes('..')) fail('UNSAFE_PATH')
  const resolved = path.resolve(file)
  for (let p = resolved; ; p = path.dirname(p)) {
    if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink()) fail('SYMLINK_PATH')
    if (p === path.dirname(p)) break
  }
  return resolved
}
function bytes(file) {
  safe(file)
  if (!fs.statSync(file).isFile()) fail('REGULAR_FILE_REQUIRED')
  return fs.readFileSync(file)
}
function durable(file, value) {
  safe(file)
  const temp = file+'.'+crypto.randomUUID()+'.pending'
  const fd = fs.openSync(temp, 'wx', 0o600)
  try { fs.writeFileSync(fd, JSON.stringify(value)+'\n'); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  fs.renameSync(temp, file)
  const dir = fs.openSync(path.dirname(file), 'r')
  try { fs.fsyncSync(dir) } finally { fs.closeSync(dir) }
}
// The caller pins the host/execution root. This module never authenticates or
// transfers between hosts; tests inject only external identity and Notion I/O.
export async function deliverDriveCandidate({ receipt, receiptPath, selection, episode, revision,
  podcastDir, candidateRoot, readIdentity, openClient, save = async () => {}, diagnose = diagnoseDriveCandidate }) {
  if (!/^ep[1-9]\d*$/u.test(episode ?? '') || !Number.isSafeInteger(revision) || revision < 0) fail('IDENTITY_INVALID')
  if (receipt?.episode !== episode || receipt.revision !== revision || !Array.isArray(receipt.files)) fail('RECEIPT_IDENTITY')
  if (selection?.episode !== episode || selection.selection_reason !== 'LATEST_COMPLETE'
    || selection.selected_revision !== revision || selection.latest_seen_revision !== revision
    || selection.latest_complete_revision !== revision) fail('LATEST_COMPLETE_REQUIRED')
  safe(receiptPath); safe(podcastDir); safe(candidateRoot)
  const selected = selection.revisions?.filter(r => r.revision === revision)
  if (selected?.length !== 1 || selected[0].receipt !== receiptPath) fail('SELECTION_RECEIPT_MISMATCH')
  if (!isDeepStrictEqual(JSON.parse(bytes(receiptPath)), receipt)) fail('RECEIPT_DRIFT')
  const receiptRaw = bytes(receiptPath)
  const root = fs.realpathSync(podcastDir), target = safe(path.join(candidateRoot, episode, 'r'+revision))
  if (inside(path.join(root, episode), candidateRoot) || candidateRoot === root
    || inside(candidateRoot, receiptPath) || inside(target, receiptPath)) fail('CANDIDATE_ROOT_OVERLAP')
  const originals = new Map(), sources = {}
  for (const row of receipt.files) {
    if (!names.includes(row.name) || originals.has(row.name) || !/^[a-f0-9]{64}$/u.test(row.sha256 ?? '')
      || !Number.isSafeInteger(row.bytes) || row.bytes < 0 || !/^[A-Za-z0-9_-]+$/u.test(row.driveId ?? '')) fail('RECEIPT_FILE_INVALID')
    const raw = bytes(row.path)
    if (raw.length !== row.bytes || sha(raw) !== row.sha256) fail('SOURCE_DRIFT')
    originals.set(row.name, raw)
    sources[row.name] = { sha256: row.sha256, bytes: row.bytes, driveId: row.driveId }
  }
  if (!originals.has(names[0]) || !originals.has(names[1])) fail('READABLE_PAIR_REQUIRED')
  const signature = sha(JSON.stringify([episode, revision, sources]))
  const identity = await readIdentity()
  const verifyIdentity = current => {
    if (current?.episode !== episode || classifyRecordingState({ ...current, episode }).state !== 'NOT_RECORDED'
      || !isDeepStrictEqual(current, identity)) fail('IDENTITY_OR_RECORDING_CHANGED')
  }
  verifyIdentity(identity)
  const check = async (copied = false) => {
    verifyIdentity(await readIdentity())
    if (!bytes(receiptPath).equals(receiptRaw)) fail('RECEIPT_DRIFT')
    for (const row of receipt.files) {
      if (!bytes(row.path).equals(originals.get(row.name))) fail('SOURCE_DRIFT')
      if (copied && !bytes(path.join(target, row.name)).equals(originals.get(row.name))) fail('CANDIDATE_BYTES_DRIFT')
    }
  }
  const locked = await withProductionLock(root, async () => {
    await check()
    safe(target); fs.mkdirSync(target, { recursive: true, mode: 0o700 })
    for (const [name, raw] of originals) {
      const file = safe(path.join(target, name))
      if (fs.existsSync(file)) { if (!bytes(file).equals(raw)) fail('IMMUTABLE_ORIGINAL_CHANGED') }
      else {
        const fd = fs.openSync(file, 'wx', 0o600)
        try { fs.writeFileSync(fd, raw); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
      }
    }
    const statePath = safe(path.join(target, 'delivery-state.json'))
    const prior = fs.existsSync(statePath) ? JSON.parse(bytes(statePath)) : null
    if (prior && (prior.signature !== signature || prior.episode !== episode || prior.revision !== revision)) fail('ACK_SOURCE_MISMATCH')
    // Keep one durable page checkpoint across immutable received revisions.
    const notionPath = safe(path.join(candidateRoot, episode, 'notion-delivery-state.json'))
    const notionPrior = fs.existsSync(notionPath) ? JSON.parse(bytes(notionPath)) : prior?.notion ?? null
    if (notionPrior && (notionPrior.episode !== episode
      || (notionPrior.revision_intent?.revision ?? notionPrior.revision) > revision)) fail('STALE_REVISION')
    await check(true)
    if (prior?.status === 'DELIVERED') return prior
    let state = prior ?? { status: 'PENDING', episode, revision, signature }
    const persist = async next => { await check(true); durable(statePath, next); state = next; await save(next) }
    const script = new TextDecoder('utf-8', { fatal: true }).decode(originals.get(names[0]))
    const titleText = new TextDecoder('utf-8', { fatal: true }).decode(originals.get(names[1]))
    const sourceVersion = { episode, revision, script_sha256: sources[names[0]].sha256, title_sha256: sources[names[1]].sha256 }
    let diagnostics
    try { diagnostics = await diagnose({ receipt, script, titleText, podcastDir: root }) }
    catch (error) {
      diagnostics = { source_version: sourceVersion, warnings: [], checks: [{ name: 'candidate-diagnostics', status: 'ERROR',
        reason: error.message, error: { name: error.name, code: error.code ?? null, message: error.message } }] }
    }
    if (!isDeepStrictEqual(diagnostics?.source_version, sourceVersion)) {
      diagnostics = { source_version: sourceVersion, warnings: [], checks: [{ name: 'candidate-diagnostics', status: 'ERROR',
        reason: 'DIAGNOSTICS_VERSION_MISMATCH', reported_source_version: diagnostics?.source_version ?? null }] }
    }
    const warnings = [...(receipt.warnings ?? [])]
    if (!originals.has(names[2])) warnings.push('MISSING_CANDIDATE_REVIEW')
    await check(true)
    const client = await openClient()
    // Revalidate immediately before each Notion request, including every mutation.
    // Underlying sync persists intent before create and reads back after append.
    const guarded = { call: async (name, args) => { await check(true); return client.call(name, args) } }
    try {
      const notion = await syncDriveCandidateNotion({ client: guarded, episode, revision, script, titleText, prior: notionPrior,
        save: async notion => {
          await check(true)
          durable(notionPath, notion)
          await persist({ ...state, notion })
        } })
      const result = { status: 'DELIVERED', episode, revision, signature, candidate_path: target, sources, notion, diagnostics,
        complete: originals.size === 3 && receipt.complete === true, warnings }
      await persist(result)
      return result
    } finally { await client.close() }
  })
  return locked.busy ? { status: 'BUSY' } : locked.value
}
