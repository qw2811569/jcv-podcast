import { sha256 as sha } from './sha256.mjs'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { withProductionLock } from './production-lock.mjs'
import { classifyRecordingState } from './recording-state.mjs'
import { diagnoseDriveCandidate } from './drive-candidate-diagnostics.mjs'
import { emitRoundSkipAlert } from './input-tolerance.mjs'
import { isValidIsoDate } from './calendar-date.mjs'

function taipeiToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const get = type => parts.find(p => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

const names = ['broadcast-script.md', 'title-and-description.md', 'candidate-review.md']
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
// transfers between hosts; tests inject only external identity and diagnostics.
export async function deliverDriveCandidate({ receipt, receiptPath, selection, episode, revision,
  podcastDir, candidateRoot, readIdentity, today = null, save = async () => {}, diagnose = diagnoseDriveCandidate, notify = null }) {
  if (!/^ep[1-9]\d*$/u.test(episode ?? '') || !Number.isSafeInteger(revision) || revision < 0) fail('IDENTITY_INVALID')
  if (receipt?.episode !== episode || receipt.revision !== revision || !Array.isArray(receipt.files)) fail('RECEIPT_IDENTITY')
  const selected = selection?.revisions?.filter(r => r.revision === revision)
  if (selected?.length !== 1 || selected[0].receipt !== receiptPath) fail('SELECTION_RECEIPT_MISMATCH')
  if (selection.revisions.some(row => !Number.isSafeInteger(row.revision) || row.revision < 0
    || typeof row.complete !== 'boolean' || row.revision > selection.latest_seen_revision)
    || new Set(selection.revisions.map(row => row.revision)).size !== selection.revisions.length
    || !selection.revisions.some(row => row.revision === selection.latest_seen_revision)) fail('SELECTION_RECEIPT_MISMATCH')
  const partial = selected[0].complete === false && receipt.complete === false
  const complete = selection.revisions.filter(row => row.complete === true)
  const maximum = complete.length ? Math.max(...complete.map(row => row.revision)) : null
  const reason = selection.selection_reason
  if (selection.episode !== episode || !Number.isSafeInteger(selection.latest_seen_revision)
    || selection.latest_seen_revision < revision
    || selection.latest_complete_revision !== maximum || selection.selected_revision !== maximum
    || (selection.warnings ?? []).some(w => /AMBIGUOUS|WRONG_PARENT|NOT_ANCHORED/u.test(w))
    || (maximum === null ? reason !== 'NO_UNAMBIGUOUS_COMPLETE_REVISION'
      : reason !== (maximum === selection.latest_seen_revision ? 'LATEST_COMPLETE' : 'OLDER_COMPLETE_NEWER_INCOMPLETE'))
    || (partial && maximum !== null && revision <= maximum)
    || (!partial && (selected[0].complete !== true || revision !== maximum))) fail('LATEST_COMPLETE_REQUIRED')
  safe(receiptPath); safe(podcastDir); safe(candidateRoot)
  if (!isDeepStrictEqual(JSON.parse(bytes(receiptPath)), receipt)) fail('RECEIPT_DRIFT')
  const receiptRaw = bytes(receiptPath)
  const root = fs.realpathSync(podcastDir), target = safe(path.join(candidateRoot, episode, 'r'+revision))
  if (inside(path.join(root, episode), candidateRoot) || candidateRoot === root
    || inside(candidateRoot, receiptPath) || inside(target, receiptPath)) fail('CANDIDATE_ROOT_OVERLAP')
  const originals = new Map(), sources = {}
  for (const row of receipt.files) {
    if (!names.includes(row.name) || originals.has(row.name) || !/^[a-f0-9]{64}$/u.test(row.sha256 ?? '')
      || !Number.isSafeInteger(row.bytes) || row.bytes < 0 || !/^[A-Za-z0-9_-]+$/u.test(row.driveId ?? '')) fail('RECEIPT_FILE_INVALID')
    if (partial && (path.dirname(row.path) !== path.dirname(receiptPath)
      || (receipt.warnings ?? []).some(w => /CROSS_REVISION|PARENT|AMBIGUOUS/u.test(w)))) fail('PARTIAL_REVISION_MISMATCH')
    const raw = bytes(row.path)
    if (raw.length !== row.bytes || sha(raw) !== row.sha256) fail('SOURCE_DRIFT')
    originals.set(row.name, raw)
    sources[row.name] = { sha256: row.sha256, bytes: row.bytes, driveId: row.driveId }
  }
  if (!originals.has(names[0]) || !originals.has(names[1])) fail('READABLE_PAIR_REQUIRED')
  const signature = sha(JSON.stringify([episode, revision, sources]))
  const identity = await readIdentity()
  const recordingState = classifyRecordingState({ ...identity, episode })
  if (recordingState.state === 'PUBLISHED') {
    const entry = identity?.entry
    const epNum = Number(episode.slice(2))
    const effectiveToday = today ?? taipeiToday()
    if (identity?.episode !== episode || !isValidIsoDate(effectiveToday) || !isValidIsoDate(entry?.air_date)
      || entry.air_date !== effectiveToday
      || (entry?.episode !== undefined && entry.episode !== epNum)) fail('IDENTITY_OR_RECORDING_CHANGED')
    const statePath = safe(path.join(target, 'delivery-state.json'))
    if (!fs.existsSync(statePath)) fail('IDENTITY_OR_RECORDING_CHANGED')
    const replayed = await withProductionLock(root, async () => {
      if (!isDeepStrictEqual(await readIdentity(), identity)) fail('IDENTITY_OR_RECORDING_CHANGED')
      if (!bytes(receiptPath).equals(receiptRaw)) fail('RECEIPT_DRIFT')
      for (const row of receipt.files) {
        if (!bytes(row.path).equals(originals.get(row.name))) fail('SOURCE_DRIFT')
      }
      if (!fs.existsSync(statePath)) fail('IDENTITY_OR_RECORDING_CHANGED')
      const prior = JSON.parse(bytes(statePath))
      const expectedComplete = originals.size === 3 && receipt.complete === true
      const legacyNotionPath = safe(path.join(candidateRoot, episode, 'notion-delivery-state.json'))
      if (prior?.notion || fs.existsSync(legacyNotionPath)) fail('LEGACY_NOTION_STATE_PRESENT')
      if (prior?.status !== 'DELIVERED' || prior.episode !== episode || prior.revision !== revision
        || prior.signature !== signature || Boolean(prior.complete) !== expectedComplete) fail('ACK_SOURCE_MISMATCH')
      for (const [name, raw] of originals) {
        const file = safe(path.join(target, name))
        if (!fs.existsSync(file) || !bytes(file).equals(raw)) fail('CANDIDATE_BYTES_DRIFT')
      }
      return { ...prior, status: 'PUBLISHED_ALREADY_DELIVERED' }
    })
    return replayed.busy ? { status: 'BUSY' } : replayed.value
  }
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
    const upgrading = prior?.status === 'DELIVERED' && prior.complete === false
      && originals.size === 3 && receipt.complete === true
      && Object.entries(prior.sources ?? {}).every(([name, row]) => isDeepStrictEqual(row, sources[name]))
    if (prior && ((!upgrading && prior.signature !== signature) || prior.episode !== episode || prior.revision !== revision)) fail('ACK_SOURCE_MISMATCH')
    if (prior?.complete === true && receipt.complete !== true) fail('COMPLETE_REVISION_REGRESSED')
    const episodeRoot = safe(path.join(candidateRoot, episode))
    for (const entry of fs.readdirSync(episodeRoot, { withFileTypes: true })) {
      const match = /^r(0|[1-9]\d*)$/u.exec(entry.name)
      if (!match || Number(match[1]) <= revision) continue
      const newerStatePath = safe(path.join(episodeRoot, entry.name, 'delivery-state.json'))
      if (fs.existsSync(newerStatePath)) {
        const newer = JSON.parse(bytes(newerStatePath))
        if (newer.status === 'DELIVERED' && newer.complete !== false) fail('STALE_REVISION')
      }
    }
    // An old page-writing checkpoint cannot be treated as a receive-only acknowledgement.
    const legacyNotionPath = safe(path.join(candidateRoot, episode, 'notion-delivery-state.json'))
    if (prior?.notion || fs.existsSync(legacyNotionPath)) fail('LEGACY_NOTION_STATE_PRESENT')
    await check(true)
    // 已交付、但「稿件解不出來」的摘要當時沒記成（例如 spool 寫不進去）：留在這個檔，下一輪再試。
    // 不寫進 delivery-state.json，因為錄音綁定會核它的 SHA。
    const unsentAlertPath = safe(path.join(target, 'skip-alert-unsent.json'))
    const alertUndecodable = async (files) => {
      const sent = await emitRoundSkipAlert({
        podcastDir: root,
        pathLabel: 'drive-receive candidate-delivery',
        episode: `${episode} r${revision}`, // 帶修訂輪：不同輪的同名壞稿不是同一件事，不能互相去重
        skippedCount: files.length,
        totalCount: 2, // 診斷要讀的兩份稿件：broadcast-script.md、title-and-description.md
        items: files.map((name) => ({ item: name, reason: 'INVALID_UTF8' })),
        ...(notify ? { notify } : {}),
      })
      try {
        if (sent.ok) fs.rmSync(unsentAlertPath, { force: true })
        else fs.writeFileSync(unsentAlertPath, `${JSON.stringify(files)}\n`, { mode: 0o600 })
      } catch (error) {
        console.error(JSON.stringify({ status: 'OPS_ALERT_RETRY_RECORD_ERROR', error: error?.code ?? 'WRITE_ERROR' }))
      }
    }
    if (prior?.status === 'DELIVERED' && !upgrading) {
      if (fs.existsSync(unsentAlertPath)) {
        let files = names.slice(0, 2)
        try { files = JSON.parse(bytes(unsentAlertPath)).filter((name) => names.includes(name)) } catch { /* 紀錄壞掉就兩份都列 */ }
        if (files.length) await alertUndecodable(files)
      }
      return prior
    }
    let state = prior ?? { status: 'PENDING', episode, revision, signature }
    const persist = async next => { await check(true); durable(statePath, next); state = next; await save(next) }
    const sourceVersion = { episode, revision, script_sha256: sources[names[0]].sha256, title_sha256: sources[names[1]].sha256 }
    let diagnostics
    // C-P3-05：只有「稿件本身解不出 UTF-8」算跳過診斷；其他診斷錯誤照原版只記 ERROR、不另發通知。
    const undecodable = []
    const decode = (name) => {
      try { return new TextDecoder('utf-8', { fatal: true }).decode(originals.get(name)) }
      catch (error) { undecodable.push(name); return error }
    }
    try {
      // 兩份各自解碼，都壞就兩份都報，不要停在第一份。
      const [script, titleText] = [decode(names[0]), decode(names[1])]
      if (undecodable.length) {
        const first = script instanceof Error ? script : titleText
        throw Object.assign(first, { message: `${undecodable.join('、')}：${first.message}` })
      }
      diagnostics = await diagnose({ receipt, script, titleText, podcastDir: root })
    } catch (error) {
      diagnostics = { source_version: sourceVersion, notion_version: { status: 'UNKNOWN', native_verified: false }, warnings: [], checks: [{ name: 'candidate-diagnostics', status: 'ERROR',
        reason: error.message, error: { name: error.name, code: error.code ?? null, message: error.message } }] }
    }
    if (!isDeepStrictEqual(diagnostics?.source_version, sourceVersion)) {
      diagnostics = { source_version: sourceVersion, notion_version: { status: 'UNKNOWN', native_verified: false }, warnings: [], checks: [{ name: 'candidate-diagnostics', status: 'ERROR',
        reason: 'DIAGNOSTICS_VERSION_MISMATCH', reported_source_version: diagnostics?.source_version ?? null }] }
    }
    const warnings = [...(receipt.warnings ?? [])]
    if (undecodable.length > 0) {
      warnings.push('CANDIDATE_DIAGNOSTICS_ERROR')
      await alertUndecodable(undecodable)
    }
    if (!originals.has(names[2])) warnings.push('MISSING_CANDIDATE_REVIEW')
    await check(true)
    const receiptRel = `receipt-${sha(receiptRaw)}.json`
    const preservedReceipt = path.join(target, receiptRel)
    if (fs.existsSync(preservedReceipt)) {
      if (!bytes(preservedReceipt).equals(receiptRaw)) fail('RECEIPT_DRIFT')
    } else fs.writeFileSync(preservedReceipt, receiptRaw, { flag: 'wx', mode: 0o600 })
    const result = { status: 'DELIVERED', episode, revision, signature, candidate_path: target, sources, diagnostics,
      complete: originals.size === 3 && receipt.complete === true, readable: true, warnings,
      received_receipt: { rel: receiptRel, sha256: sha(receiptRaw), bytes: receiptRaw.length },
      recording_handoff: { status: 'CANDIDATE_ONLY', state_path: statePath,
        next_gate: 'check-drive-candidate-handoff.mjs' } }
    await persist(result)
    return result
  })
  return locked.busy ? { status: 'BUSY' } : locked.value
}
