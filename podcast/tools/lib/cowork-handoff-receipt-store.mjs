// Cowork 交接收據（.tmp/post-close/cowork-handoff-latest.json）的零依賴共用底層：
// 鎖、content-addressed 歷史存檔、symlink/regular-file 檢查與 producer writer。
// reconcile（cowork-handoff-receipt.mjs）與 post-close/handoff.mjs 共用本檔。

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const HANDOFF_RECEIPT_RELATIVE = '.tmp/post-close/cowork-handoff-latest.json'
export const RAW_WITNESS_RELATIVE = '.tmp/post-close/latest.json'
export const RECEIPT_LOCK_DIRNAME = '.cowork-handoff-receipt.lock'
export const HISTORY_DIRNAME = 'cowork-handoff-history'
export const HISTORY_OBJECTS_DIRNAME = 'objects'
export const HISTORY_INDEX_BASENAME = 'index.jsonl'
export const DELIVERY_STATE_DRIFT = 'DRIFT_REVALIDATION_REQUIRED'
export const DELIVERY_STATE_NO_DRIFT = 'OBSERVED_NO_LOCAL_DRIFT'
export const DELIVERY_STATE_NOT_RECONCILED = 'NOT_RECONCILED'

// 40 × 50ms ≈ 2s。與原 Python writer 一致：等不到鎖回 75，不看 mtime、不搶鎖。
export const PRODUCER_LOCK_ATTEMPTS = 40
export const PRODUCER_LOCK_SLEEP_MS = 50
export const PRODUCER_BUSY_EXIT = 75
export const PRODUCER_REFUSE_EXIT = 2

const USAGE = 'usage: cowork-handoff-receipt-store.mjs <target> <episode> <prepare_rc> <check_rc> <run_id>'
const SLEEP_BUFFER = new Int32Array(new SharedArrayBuffer(4))
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

export class CoworkReceiptError extends Error {
  /** @param {string} message @param {number} [exitCode] @param {'error'|'refused'|'busy'|'io'} [kind] */
  constructor(message, exitCode = 1, kind = 'error') {
    super(message)
    this.name = 'CoworkReceiptError'
    this.exitCode = exitCode
    this.kind = kind
  }
}

/** @param {string} message @param {number} [exitCode] @param {'error'|'refused'|'busy'|'io'} [kind] @returns {never} */
export function fail(message, exitCode = 1, kind = 'error') {
  throw new CoworkReceiptError(message, exitCode, kind)
}

/** @param {unknown} error */
const errCode = (error) => (error && typeof error === 'object' && 'code' in error ? /** @type {{ code?: unknown }} */ (error).code : undefined)
/** @param {unknown} error */
const errMessage = (error) => (error instanceof Error ? error.message : String(error))

/** @param {Buffer | string} value */
export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex')
/** @param {string} podcastDir */
export const receiptPathFor = (podcastDir) => path.join(path.resolve(podcastDir), ...HANDOFF_RECEIPT_RELATIVE.split('/'))
/** @param {string} directory */
export const historyDirFor = (directory) => path.join(directory, HISTORY_DIRNAME)

/** @param {string} root @param {string} target @param {string} label */
export function assertNoSymlinkWithin(root, target, label) {
  const relative = path.relative(root, target)
  if (relative === '') return
  if (relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    fail(`${label} 不在 podcast root 內，拒絕動作：${target}`, 1, 'refused')
  }
  let current = root
  for (const part of relative.split(path.sep)) {
    current = path.join(current, part)
    try {
      if (fs.lstatSync(current).isSymbolicLink()) fail(`${label} 路徑含 symlink，拒絕動作：${current}`, 1, 'refused')
    } catch (error) {
      if (error instanceof CoworkReceiptError) throw error
      if (errCode(error) === 'ENOENT') return
      fail(`${label} 無法確認路徑：${errMessage(error)}`, 1, 'io')
    }
  }
}

/** @param {string} root @param {string} target @param {string} label @returns {Buffer | null} */
export function readRegularFile(root, target, label) {
  assertNoSymlinkWithin(root, target, label)
  try {
    if (!fs.lstatSync(target).isFile()) fail(`${label} 必須是 regular file：${target}`, 1, 'refused')
  } catch (error) {
    if (error instanceof CoworkReceiptError) throw error
    if (errCode(error) === 'ENOENT') return null
    fail(`${label} 無法讀取：${errMessage(error)}`, 1, 'io')
  }
  return fs.readFileSync(target)
}

/** @template T @param {string} directory @param {() => T} action @param {{ attempts: number, sleepMs: number, onBusy: (lockDir: string) => never, onLockError: (error: unknown, lockDir: string) => never }} opts @returns {T} */
function withReceiptLockCore(directory, action, { attempts, sleepMs, onBusy, onLockError }) {
  const lockDir = path.join(directory, RECEIPT_LOCK_DIRNAME)
  const maxAttempts = Math.max(1, attempts)
  let acquired = false
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      fs.mkdirSync(lockDir, { recursive: false })
      acquired = true
      break
    } catch (error) {
      if (errCode(error) === 'EEXIST') {
        if (attempt === maxAttempts - 1) break
        if (sleepMs > 0) Atomics.wait(SLEEP_BUFFER, 0, 0, sleepMs)
        continue
      }
      onLockError(error, lockDir)
    }
  }
  if (!acquired) onBusy(lockDir)
  try { return action() } finally {
    try { fs.rmdirSync(lockDir) } catch { /* best effort：留著只會擋下一次，不會弄髒收據 */ }
  }
}

/** @template T @param {string} directory @param {() => T} action @returns {T} */
export function withReceiptWriterLock(directory, action) {
  return withReceiptLockCore(directory, action, {
    attempts: 1,
    sleepMs: 0,
    onBusy: (lockDir) => fail(`另一個收據 writer 正在進行（未寫入任何東西）：${lockDir}`, 1, 'busy'),
    onLockError: (error) => fail(`無法建立收據 writer lock：${errMessage(error)}`, 1, 'io'),
  })
}

/** @param {unknown} value @returns {string} */
function toPythonJson(value) {
  if (Array.isArray(value)) return `[${value.map(toPythonJson).join(', ')}]`
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => `${JSON.stringify(k)}: ${toPythonJson(v)}`).join(', ')}}`
  }
  return JSON.stringify(value)
}

/** @param {string} root @param {string} indexPath @param {string} sha256Hex @returns {{ archived_at: string, sha256: string, bytes: number, path: string, archived_by: string } | null} */
function lastIndexPointerForSha(root, indexPath, sha256Hex) {
  const existing = readRegularFile(root, indexPath, 'history index')
  if (existing === null) return null
  const lines = existing.toString('utf8').split('\n').filter((line) => line.trim().length > 0)
  if (lines.length === 0) return null
  try {
    const parsed = JSON.parse(lines[lines.length - 1])
    if (
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      && parsed.sha256 === sha256Hex
      && typeof parsed.archived_at === 'string'
      && typeof parsed.bytes === 'number'
      && typeof parsed.path === 'string'
      && typeof parsed.archived_by === 'string'
    ) {
      return {
        archived_at: parsed.archived_at,
        sha256: parsed.sha256,
        bytes: parsed.bytes,
        path: parsed.path,
        archived_by: parsed.archived_by,
      }
    }
    return null
  } catch {
    return null
  }
}

/** @param {{ root: string, directory: string, bytes: Buffer, sha256Hex: string, now: Date, archivedBy: string, episode: string | null | undefined, runId: string | null | undefined, serializeIndexLine: (entry: Record<string, unknown>) => string }} params */
function archiveReceiptBytesCore({ root, directory, bytes, sha256Hex, now, archivedBy, episode, runId, serializeIndexLine }) {
  const historyDir = historyDirFor(directory)
  const objectsDir = path.join(historyDir, HISTORY_OBJECTS_DIRNAME)
  const objectPath = path.join(objectsDir, `${sha256Hex}.json`)
  const indexPath = path.join(historyDir, HISTORY_INDEX_BASENAME)
  for (const [target, label] of /** @type {Array<[string, string]>} */ ([
    [historyDir, 'history 目錄'], [objectsDir, 'history objects 目錄'],
    [objectPath, 'history object'], [indexPath, 'history index'],
  ])) assertNoSymlinkWithin(root, target, label)
  fs.mkdirSync(objectsDir, { recursive: true })

  const existing = readRegularFile(root, objectPath, 'history object')
  if (existing === null) {
    const temporary = `${objectPath}.tmp-${process.pid}-${crypto.randomUUID()}`
    fs.writeFileSync(temporary, bytes, { flag: 'wx' })
    try { fs.renameSync(temporary, objectPath) } catch (error) {
      try { fs.unlinkSync(temporary) } catch { /* best effort */ }
      fail(`history object 寫入失敗，收據未動：${errMessage(error)}`, 1, 'io')
    }
  } else if (sha256(existing) !== sha256Hex) {
    fail(`history object 內容與檔名 hash 不符，拒絕動作（archive 已被外力改過）：${objectPath}`, 1, 'refused')
  }

  const existingPointer = lastIndexPointerForSha(root, indexPath, sha256Hex)
  if (existingPointer !== null) return existingPointer

  const pointer = {
    archived_at: now.toISOString(),
    sha256: sha256Hex,
    bytes: bytes.length,
    path: path.relative(root, objectPath).split(path.sep).join('/'),
    archived_by: archivedBy,
  }
  fs.appendFileSync(indexPath, `${serializeIndexLine({ ...pointer, episode: episode ?? null, run_id: runId ?? null })}\n`, 'utf8')
  return pointer
}

/** @param {{ root: string, directory: string, bytes: Buffer, sha256Hex: string, now: Date, archivedBy: string, episode: string | null | undefined, runId: string | null | undefined }} params */
export function archiveReceiptBytes(params) {
  return archiveReceiptBytesCore({ ...params, serializeIndexLine: (entry) => JSON.stringify(entry) })
}

/**
 * Producer writer（取代 write-cowork-handoff-receipt.py）。絕不拋例外到呼叫端：
 * 回傳 0 成功、75 鎖忙、2 拒絕、1 其他 IO／未預期錯誤。
 * @param {{ targetPath: string, episode: string, prepareExitCode: number, checkExitCode: number, runId: string, now?: Date | null, lockAttempts?: number, lockSleepMs?: number, onErrorLine?: (line: string) => void }} params
 * @returns {number}
 */
export function writeProducerCoworkHandoffReceipt({
  targetPath, episode, prepareExitCode, checkExitCode, runId,
  now = null, lockAttempts = PRODUCER_LOCK_ATTEMPTS, lockSleepMs = PRODUCER_LOCK_SLEEP_MS,
  onErrorLine = (line) => { process.stderr.write(`${line}\n`) },
}) {
  try {
    if (!Number.isInteger(prepareExitCode) || !Number.isInteger(checkExitCode)) {
      fail('prepare_rc 與 check_rc 必須是整數', PRODUCER_REFUSE_EXIT, 'refused')
    }
    const target = path.resolve(targetPath)
    const directory = path.dirname(target)
    const root = path.dirname(path.dirname(directory))
    fs.mkdirSync(directory, { recursive: true })
    assertNoSymlinkWithin(root, target, 'cowork 交接收據')

    withReceiptLockCore(directory, () => {
      const raw = readRegularFile(root, target, 'cowork 交接收據')
      /** @type {unknown[]} */ let history = []
      if (raw !== null) {
        /** @type {unknown} */ let prior = null
        try { prior = JSON.parse(UTF8_DECODER.decode(raw)) } catch { prior = null }
        const priorObj = prior !== null && typeof prior === 'object' && !Array.isArray(prior)
          ? /** @type {Record<string, any>} */ (prior) : null
        if (priorObj && Array.isArray(priorObj.history)) history = [...priorObj.history]
        history.push(archiveReceiptBytesCore({
          root, directory, bytes: raw, sha256Hex: sha256(raw), now: now ?? new Date(),
          archivedBy: `producer:${runId}`,
          episode: typeof priorObj?.episode === 'string' || priorObj?.episode === null ? priorObj.episode : null,
          runId: typeof priorObj?.run_id === 'string' || priorObj?.run_id === null ? priorObj.run_id : null,
          serializeIndexLine: toPythonJson,
        }))
      }
      const historyRelative = path.relative(root, historyDirFor(directory)).split(path.sep).join('/')
      const receipt = {
        schema_version: 'post-close-cowork-handoff/v1',
        episode,
        run_id: runId,
        checked_at: (now ?? new Date()).toISOString(),
        status: prepareExitCode === 0 && checkExitCode === 0 ? 'RESEARCH_INPUT_READY' : 'BLOCKED',
        status_scope: 'research-input-handoff-only',
        prepare_exit_code: prepareExitCode,
        check_exit_code: checkExitCode,
        current_delivery_state: DELIVERY_STATE_NOT_RECONCILED,
        current_observed_at: null,
        brief_path: `${episode}/cowork/brief.research.json`,
        cowork_execution_verified: false,
        history_archive: {
          dir: historyRelative,
          index: `${historyRelative}/${HISTORY_INDEX_BASENAME}`,
          note: 'history[] 只是指標；被取代那一份的原始 bytes 在 dir/objects/<sha256>.json',
        },
        history,
      }
      const temporary = path.join(directory, `${path.basename(target)}.tmp-${process.pid}-${crypto.randomUUID()}`)
      fs.writeFileSync(temporary, `${JSON.stringify(receipt, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' })
      try { fs.renameSync(temporary, target) } catch (error) {
        try { fs.unlinkSync(temporary) } catch { /* best effort */ }
        throw error
      }
    }, {
      attempts: lockAttempts,
      sleepMs: lockSleepMs,
      onBusy: (lockDir) => fail(
        `COWORK_HANDOFF_RECEIPT_BUSY 另一個收據 writer 持有 ${lockDir}；本輪未寫入任何東西，也未搶鎖（不看 mtime、不判 PID 過期）`,
        PRODUCER_BUSY_EXIT, 'busy',
      ),
      onLockError: (error) => fail(`無法建立收據 writer lock：${errMessage(error)}`, PRODUCER_REFUSE_EXIT, 'refused'),
    })
    return 0
  } catch (error) {
    if (error instanceof CoworkReceiptError && error.kind === 'busy') {
      onErrorLine(error.message)
      return PRODUCER_BUSY_EXIT
    }
    if (error instanceof CoworkReceiptError && error.kind === 'refused') {
      onErrorLine(`COWORK_HANDOFF_RECEIPT_REFUSED ${error.message}`)
      return PRODUCER_REFUSE_EXIT
    }
    onErrorLine(error instanceof Error ? (error.stack || error.message) : String(error))
    return 1
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.length !== 5) {
    process.stderr.write(`COWORK_HANDOFF_RECEIPT_REFUSED ${USAGE}\n`)
    process.exitCode = PRODUCER_REFUSE_EXIT
  } else {
    const [targetPath, episode, prepareRaw, checkRaw, runId] = args
    process.exitCode = writeProducerCoworkHandoffReceipt({
      targetPath, episode,
      prepareExitCode: /^-?\d+$/u.test(prepareRaw) ? Number(prepareRaw) : NaN,
      checkExitCode: /^-?\d+$/u.test(checkRaw) ? Number(checkRaw) : NaN,
      runId,
    })
  }
}
