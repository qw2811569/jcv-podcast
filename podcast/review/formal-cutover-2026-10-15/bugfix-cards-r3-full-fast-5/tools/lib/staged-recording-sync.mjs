import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { acquireGuard, releaseGuard } from '../cowork-session-guard.mjs'
import { withProductionLock } from './production-lock.mjs'
import { recordingProjection, syncRecordingNotion } from './notion-recording-delivery.mjs'
import { resyncRecordingNotion, recordingPageVersion } from './notion-recording-resync.mjs'
const sha = x => crypto.createHash('sha256').update(x).digest('hex')
const encode = x => JSON.stringify(x, null, 2) + '\n'
const fail = reason => { throw Error(`NOTION_RESYNC_${reason}`) }
// Credentials sign the actual old/new version, never merely an episode number.
export const resyncSubject = request => sha(JSON.stringify({ schema_version: request.schema_version, episode: request.episode,
  page_id: request.page_id, expected_receipt_sha256: request.expected_receipt_sha256,
  expected_projection_sha256: request.expected_projection_sha256, old_sources: request.old_sources, new_sources: request.new_sources }))
function safeFile(root, relative) {
  if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.split(path.sep).includes('..')) fail('UNSAFE_PATH')
  let current = root
  for (const part of relative.split(path.sep)) {
    if (!part || part === '.') fail('UNSAFE_PATH')
    current = path.join(current, part)
    const stat = fs.lstatSync(current, { throwIfNoEntry: false })
    if (stat?.isSymbolicLink()) fail('SYMLINK_PATH')
  }
  return current
}
function bytes(root, relative) {
  const file = safeFile(root, relative)
  if (!fs.statSync(file).isFile()) fail('REGULAR_FILE_REQUIRED')
  return fs.readFileSync(file, 'utf8')
}
function evidence(root, ref) {
  if (!ref || !/^[a-f0-9]{64}$/u.test(ref.sha256 ?? '')) fail('EVIDENCE_REQUIRED')
  const raw = bytes(root, ref.path)
  if (sha(raw) !== ref.sha256) fail('EVIDENCE_SHA_MISMATCH')
  return raw
}
function durable(file, raw, exclusive = false) {
  const temp = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`
  const fd = fs.openSync(temp, 'wx', 0o600)
  try { fs.writeFileSync(fd, raw); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  if (exclusive) {
    // Publish only a complete inode; link is atomic and never replaces history.
    fs.linkSync(temp, file)
    fs.unlinkSync(temp)
  } else fs.renameSync(temp, file)
  const dir = fs.openSync(path.dirname(file), 'r')
  try { fs.fsyncSync(dir) } finally { fs.closeSync(dir) }
}
function notRecorded(root, episode) {
  const entry = JSON.parse(bytes(root, 'episode-registry.json')).episodes?.[episode]
  if (!entry || !['planned', 'in_production'].includes(entry.status)) fail('RECORDED_OR_PUBLISHED')
  for (const marker of ['recording-binding.json', 'cowork/recording-completed.json']) {
    if (fs.lstatSync(path.join(root, episode, marker), { throwIfNoEntry: false })) fail('RECORDED_OR_PUBLISHED')
  }
}
function credential(root, ref, kind, episode, subject) {
  const raw = evidence(root, ref), record = JSON.parse(raw)
  if (record.schema_version !== `notion-recording-resync-${kind}/v1` || record.episode !== episode || record.subject_sha256 !== subject) fail('CREDENTIAL_VERSION_MISMATCH')
  const time = kind === 'review' ? record.reviewed_at : record.authorized_at
  if (typeof time !== 'string' || !Number.isFinite(Date.parse(time))) fail('CREDENTIAL_TIME_REQUIRED')
  if (kind === 'review' ? record.verdict !== 'ACCEPT' || !['codex', 'claude'].includes(record.reviewer) || typeof record.reason !== 'string' || record.reason.trim().length < 4
    : record.authorized_by !== 'owner' || record.explicit_authorization !== true || typeof record.instruction !== 'string' || record.instruction.trim().length < 4) fail('CREDENTIAL_REJECTED')
  return { raw, evidence_raw: evidence(root, record.evidence) }
}
export async function runStagedRecordingSync({ podcastDir, episode, resyncRequestPath = null, openClient }) {
  if (!/^ep[1-9][0-9]*$/u.test(episode ?? '')) fail('EPISODE_INVALID')
  const root = fs.realpathSync(podcastDir)
  const locked = await withProductionLock(root, async () => {
    notRecorded(root, episode)
    const guard = acquireGuard({ podcastDirArg: root, episodeArg: episode, actor: 'code' })
    let client
    try {
      const receiptRelative = `${episode}/cowork/staged-notion-sync.json`
      const receiptPath = safeFile(root, receiptRelative)
      const initialReceiptRaw = fs.existsSync(receiptPath) ? bytes(root, receiptRelative) : null
      const prior = initialReceiptRaw === null ? null : JSON.parse(initialReceiptRaw)
      const scriptPath = `${episode}/cowork/staged/broadcast-script.md`, titlePath = `${episode}/cowork/staged/title-and-description.md`
      const script = bytes(root, scriptPath), title = bytes(root, titlePath)
      const projection = recordingProjection(script, title)
      const sourceVersion = { script_sha256: sha(script), title_sha256: sha(title) }
      if (projection.episode !== episode) fail('EPISODE_MISMATCH')
      const checkSources = () => {
        notRecorded(root, episode)
        if (bytes(root, scriptPath) !== script || bytes(root, titlePath) !== title) fail('SOURCE_DRIFT')
        if (bytes(root, `${episode}/cowork/.session-lock/owner`) !== guard.token) fail('SESSION_GUARD_CHANGED')
      }
      const save = async state => { checkSources(); durable(receiptPath, encode(state)) }
      if (!resyncRequestPath) {
        if (prior && (prior.projection_sha256 !== projection.sha256 || (prior.source_version && JSON.stringify(prior.source_version) !== JSON.stringify(sourceVersion)))) throw Error('NOTION_SOURCE_CHANGED_REVIEW_REQUIRED')
        client = await openClient()
        return await syncRecordingNotion({ client, episode, projection, prior, sourceVersion, save })
      }
      const resolvedRequest = path.resolve(resyncRequestPath)
      const requestRelative = path.relative(root, path.join(fs.realpathSync(path.dirname(resolvedRequest)), path.basename(resolvedRequest)))
      const requestRaw = bytes(root, requestRelative), request = JSON.parse(requestRaw)
      const subject = resyncSubject(request)
      if (request.schema_version !== 'notion-recording-resync/v1' || request.episode !== episode || !prior ||
        request.page_id !== prior.page_id || !/^[a-f0-9]{64}$/u.test(request.expected_receipt_sha256 ?? '') ||
        !/^[a-f0-9]{64}$/u.test(request.expected_projection_sha256 ?? '') ||
        request.new_sources?.script_sha256 !== sourceVersion.script_sha256 || request.new_sources?.title_sha256 !== sourceVersion.title_sha256 ||
        request.new_sources?.projection_sha256 !== projection.sha256) fail('REQUEST_VERSION_MISMATCH')
      const oldScript = evidence(root, request.old_sources?.script), oldTitle = evidence(root, request.old_sources?.title)
      const oldProjection = recordingProjection(oldScript, oldTitle)
      if (oldProjection.episode !== episode || oldProjection.sha256 !== request.expected_projection_sha256) fail('OLD_SOURCE_MISMATCH')
      const review = credential(root, request.review, 'review', episode, subject)
      const authorization = credential(root, request.authorization, 'authorization', episode, subject)
      const historyRelative = `${episode}/cowork/notion-resync-history/${subject}`
      const historyDir = safeFile(root, historyRelative)
      const snapshotPath = safeFile(root, `${historyRelative}/snapshot.json`)
      const transactionPath = safeFile(root, `${historyRelative}/transaction.json`)
      let snapshot = fs.existsSync(snapshotPath) ? JSON.parse(bytes(root, `${historyRelative}/snapshot.json`)) : null
      let transaction = fs.existsSync(transactionPath) ? JSON.parse(bytes(root, `${historyRelative}/transaction.json`)) : null
      if (transaction && !snapshot) fail('HISTORY_MISSING')
      const oldReceiptRaw = snapshot?.receipt_raw ?? initialReceiptRaw
      if (sha(oldReceiptRaw) !== request.expected_receipt_sha256) fail('OLD_RECEIPT_SHA_MISMATCH')
      const oldReceipt = JSON.parse(oldReceiptRaw)
      if (oldReceipt.episode !== episode || oldReceipt.page_id !== request.page_id || oldReceipt.projection_sha256 !== oldProjection.sha256 ||
        (oldReceipt.source_version && (oldReceipt.source_version.script_sha256 !== sha(oldScript) || oldReceipt.source_version.title_sha256 !== sha(oldTitle)))) fail('OLD_RECEIPT_MISMATCH')
      if (snapshot && (snapshot.request_raw !== requestRaw || snapshot.old_sources.script !== oldScript || snapshot.old_sources.title !== oldTitle ||
        snapshot.review.raw !== review.raw || snapshot.authorization.raw !== authorization.raw)) fail('HISTORY_DRIFT')
      const finalReceipt = receipt => ({ ...receipt, source_version: sourceVersion, resync_history: historyRelative, resync_subject_sha256: subject })
      if (initialReceiptRaw !== oldReceiptRaw && (!transaction?.receipt || initialReceiptRaw !== encode(finalReceipt(transaction.receipt)))) fail('CURRENT_RECEIPT_DRIFT')
      const checkLocal = () => {
        checkSources()
        if (bytes(root, requestRelative) !== requestRaw || evidence(root, request.old_sources.script) !== oldScript || evidence(root, request.old_sources.title) !== oldTitle ||
          JSON.stringify(credential(root, request.review, 'review', episode, subject)) !== JSON.stringify(review) ||
          JSON.stringify(credential(root, request.authorization, 'authorization', episode, subject)) !== JSON.stringify(authorization) ||
          bytes(root, receiptRelative) !== initialReceiptRaw) fail('LOCAL_EVIDENCE_DRIFT')
      }
      checkLocal()
      client = await openClient()
      const result = await resyncRecordingNotion({ client, prior: oldReceipt, oldProjection, projection, transaction, checkLocal,
        archive: async live => {
          const value = { schema_version: 'notion-recording-resync-history/v1', receipt_raw: oldReceiptRaw, page: live.page, blocks: live.blocks,
            old_sources: { script: oldScript, title: oldTitle }, new_sources: { script, title }, request_raw: requestRaw,
            review, authorization, archived_at: new Date().toISOString() }
          if (snapshot) {
            if (JSON.stringify(recordingPageVersion(snapshot, oldReceipt)) !== JSON.stringify(recordingPageVersion(live, oldReceipt))) fail('ARCHIVE_DRIFT')
          } else {
            fs.mkdirSync(historyDir, { recursive: true, mode: 0o700 })
            // Persist newly created history directory entries as well as the file.
            for (let dir = historyDir; dir.startsWith(root); dir = path.dirname(dir)) {
              const fd = fs.openSync(dir, 'r')
              try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
              if (dir === root) break
            }
            durable(snapshotPath, encode(value), true); snapshot = value
          }
        },
        persist: async value => { checkLocal(); durable(transactionPath, encode(value)); transaction = structuredClone(value) },
      })
      checkLocal()
      const final = finalReceipt(result)
      await save(final)
      return final
    } finally {
      client?.close()
      releaseGuard({ podcastDirArg: root, episodeArg: episode, token: guard.token })
    }
  })
  if (locked.busy) fail('PRODUCTION_BUSY')
  return locked.value
}
