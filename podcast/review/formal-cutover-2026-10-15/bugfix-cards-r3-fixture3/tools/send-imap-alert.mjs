#!/usr/bin/env node
// IMAP-R016：P3 持有憑證，IMAP 只交 eventId 與純文字；不改 Podcast 原通知帳本。
// 一次認領只呼叫一次 transport。ack 不確定也不自動重試，避免 timeout 後重複送。
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readTelegramChannelConfig } from './lib/telegram-channel-config.mjs'
import { readTelegramCredentials, telegramTransport } from './lib/telegram-transport.mjs'
import { requestImapAlert } from './lib/imap-alert-client.mjs'

export const PREFIX = '【產業地圖】'
export const MAX_TEXT_LENGTH = 3900 - PREFIX.length - 1
export const IMAP_STATE_REL = path.join('data', 'imap-alerts')
const THIS_FILE = fileURLToPath(import.meta.url)
const PODCAST_DIR = path.resolve(path.dirname(THIS_FILE), '..')
const HOUR_MS = 60 * 60_000
const DAY_MS = 24 * HOUR_MS
const SAFE_TRANSPORT_ERRORS = /^(?:TELEGRAM_CREDENTIALS_MISSING|TIMEOUT|NETWORK_ERROR|HTTP_\d{3}_OK_(?:true|false))$/u
const KEY = /^[a-f0-9]{64}$/u
const fail = error => ({ status: 'error', error })
const digest = value => crypto.createHash('sha256').update(value).digest('hex')
const stateError = () => Object.assign(Error('STATE_INVALID'), { code: 'IMAP_STATE_INVALID' })

function inputError(eventId, text) {
  if (typeof eventId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_:.-]{0,159}$/u.test(eventId)) return 'EVENT_ID_INVALID'
  if (typeof text !== 'string' || !text.trim() || !text.isWellFormed() || text.length > MAX_TEXT_LENGTH || /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text)) return 'TEXT_INVALID'
  return null
}

function channel(podcastDir, env, credentialsRequired) {
  if (env.PODCAST_DISABLE_TELEGRAM_ALERT === '1' || env.PODCAST_DISABLE_IMAP_ALERT === '1') return { result: { status: 'disabled' } }
  const config = readTelegramChannelConfig(podcastDir)
  if (config.state === 'invalid') return { result: fail('CONFIG_INVALID') }
  if (config.state !== 'enabled') return { result: { status: 'disabled' } }
  if (!credentialsRequired) return {}
  try {
    // 固定沿用 P3 env_file；不准 caller 用環境變數換 bot／收件人。
    const credentials = readTelegramCredentials({ env: {}, envFile: config.envFile })
    return credentials ? { credentials } : { result: fail('CREDENTIALS_UNAVAILABLE') }
  } catch { return { result: fail('CREDENTIALS_UNAVAILABLE') } }
}

export function checkImapAlert({ podcastDir = PODCAST_DIR, env = process.env } = {}) {
  const config = channel(podcastDir, env, true)
  return { ...(config.result ?? { status: 'ready' }), available: Boolean(config.credentials),
    semantics: 'configuration_only_no_network', hourly_limit: 6, daily_limit: 30, max_text_length: MAX_TEXT_LENGTH }
}

function assertDirectory(dir, optional = false) {
  let stat
  try { stat = fs.lstatSync(dir) } catch (error) {
    if (optional && error.code === 'ENOENT') return false
    throw stateError()
  }
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw stateError()
  return true
}

function readLedger(dir) {
  assertDirectory(path.dirname(dir))
  if (!assertDirectory(dir, true)) return []
  let fd
  try { fd = fs.openSync(path.join(dir, 'events.jsonl'), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW) } catch (error) {
    if (error.code === 'ENOENT') return []
    throw stateError()
  }
  let text
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.size > 64 * 1024 * 1024) throw stateError()
    text = fs.readFileSync(fd, 'utf8')
  } finally { fs.closeSync(fd) }
  if (!text) return []
  if (!text.endsWith('\n')) throw stateError()
  const records = []
  const phases = new Map()
  for (const line of text.slice(0, -1).split('\n')) {
    let row
    try { row = JSON.parse(line) } catch { throw stateError() }
    if (row?.schema !== 'imap-alert/v1' || !KEY.test(row.event_key ?? '') || !KEY.test(row.text_sha256 ?? '') ||
        !['claimed', 'sent', 'error', 'rate_limited'].includes(row.status) || typeof row.at !== 'string' ||
        !Number.isFinite(Date.parse(row.at)) || new Date(row.at).toISOString() !== row.at) throw stateError()
    const prior = phases.get(row.event_key)
    if (row.status === 'claimed') {
      if (prior) throw stateError()
      phases.set(row.event_key, 'claimed')
    } else if (row.status !== 'rate_limited') {
      if (prior !== 'claimed') throw stateError()
      phases.set(row.event_key, row.status)
    }
    records.push(row)
  }
  return records
}

function decision(records, key, now) {
  if (records.some(row => Date.parse(row.at) > now.getTime())) return fail('CLOCK_ROLLBACK')
  const prior = records.findLast(row => row.event_key === key && row.status !== 'rate_limited')
  if (prior) return { status: 'deduped', event_key: key, prior_status: prior.status, semantics: 'no_new_send' }
  // 包含失敗／中斷的認領，限制的是 API 嘗試，避免失敗風暴。
  const attempts = records.filter(row => row.status === 'claimed').map(row => Date.parse(row.at))
  let retryAt = 0
  for (const [window, limit] of [[HOUR_MS, 6], [DAY_MS, 30]]) {
    const recent = attempts.filter(at => now.getTime() - at < window).sort((a, b) => a - b)
    if (recent.length >= limit) retryAt = Math.max(retryAt, recent[recent.length - limit] + window)
  }
  return retryAt ? { status: 'rate_limited', event_key: key, retry_after_seconds: Math.ceil((retryAt - now.getTime()) / 1000) } : null
}

// 沿用 send-ops-alert 的 OS FD lock：flock／lockf，程序崩潰由 kernel 釋放，不刪鎖檔、不按年齡搶鎖。
function claim(dir) {
  const fd = fs.openSync(path.join(dir, 'sender.lock'), fs.constants.O_CREAT | fs.constants.O_RDWR | fs.constants.O_NOFOLLOW, 0o600)
  try {
    if (!fs.fstatSync(fd).isFile()) throw stateError()
    const mac = process.platform === 'darwin'
    const r = spawnSync(mac ? '/usr/bin/lockf' : '/usr/bin/flock', mac ? ['-s', '-t', '0', '9'] : ['-n', '9'],
      { stdio: ['ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', fd] })
    if (r.status === 0) return fd
    fs.closeSync(fd)
    if (r.status === (mac ? 75 : 1)) return null
    throw stateError()
  } catch (error) {
    try { fs.closeSync(fd) } catch {}
    throw error
  }
}

function syncDirectory(dir) {
  const fd = fs.openSync(dir, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
}

function append(dir, row) {
  const fd = fs.openSync(path.join(dir, 'events.jsonl'), fs.constants.O_CREAT | fs.constants.O_APPEND | fs.constants.O_WRONLY | fs.constants.O_NOFOLLOW, 0o600)
  try {
    if (!fs.fstatSync(fd).isFile()) throw stateError()
    fs.writeFileSync(fd, JSON.stringify(row) + '\n')
    fs.fsyncSync(fd)
  } finally { fs.closeSync(fd) }
  syncDirectory(dir)
}

export async function sendImapAlert({ podcastDir = PODCAST_DIR, eventId, text, dryRun = false, env = process.env,
  now = new Date(), transport = null } = {}) {
  const invalid = inputError(eventId, text)
  if (invalid) return fail(invalid)
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return fail('TIME_INVALID')
  const eventKey = digest(eventId)
  const dir = path.join(podcastDir, IMAP_STATE_REL)
  let fd = null
  try {
    if (dryRun) {
      // 完全唯讀；沒有 creds 或通道停用也可驗輸入，通道可用性另用 --check。
      const result = decision(readLedger(dir), eventKey, now)
      return { ...(result ?? { status: 'dry_run', event_key: eventKey }), dry_run: true }
    }
    const config = channel(podcastDir, env, true)
    if (config.result) return config.result
    if ([config.credentials.token, config.credentials.chat].some(value => text.includes(value))) return fail('TEXT_CONTAINS_CREDENTIAL')
    assertDirectory(path.dirname(dir))
    if (!assertDirectory(dir, true)) {
      fs.mkdirSync(dir, { mode: 0o700 })
      syncDirectory(path.dirname(dir))
    }
    fd = claim(dir)
    if (fd === null) return fail('BUSY')
    const result = decision(readLedger(dir), eventKey, now)
    const row = { schema: 'imap-alert/v1', event_key: eventKey, text_sha256: digest(text), at: now.toISOString() }
    if (result) {
      if (result.status === 'rate_limited') append(dir, { ...row, status: 'rate_limited', retry_after_seconds: result.retry_after_seconds })
      return result
    }
    const send = transport ?? telegramTransport({ credentials: config.credentials })
    append(dir, { ...row, status: 'claimed' })
    let outcome
    try { outcome = await send({ title: PREFIX, body: text }) } catch { outcome = { outcome: 'failed', error: 'TRANSPORT_THREW' } }
    const sent = outcome?.outcome === 'sent'
    const error = sent ? null : outcome?.error === 'TRANSPORT_THREW' ? 'TRANSPORT_THREW'
      : typeof outcome?.error === 'string' && SAFE_TRANSPORT_ERRORS.test(outcome.error) ? outcome.error : 'TRANSPORT_ERROR'
    const record = { ...row, status: sent ? 'sent' : 'error', error, semantics: 'transport_accepted_not_read' }
    append(dir, record)
    return { status: record.status, event_key: eventKey, error, semantics: record.semantics }
  } catch { return fail('STATE_INVALID') } finally { if (fd !== null) fs.closeSync(fd) }
}

const exitCode = result => result.status === 'error' ? 2 : result.status === 'disabled' ? 3 : result.status === 'rate_limited' ? 4 : 0
const MAX_INPUT_BYTES = MAX_TEXT_LENGTH * 4
function decode(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length > MAX_INPUT_BYTES) throw Error('INPUT_INVALID')
  return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
}
function readTextFile(file) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK)
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.size > MAX_INPUT_BYTES) throw Error('INPUT_INVALID')
    // 不以 fstat 大小作唯一上限：讀取期間檔案可能變大。
    const buffer = Buffer.alloc(MAX_INPUT_BYTES + 1)
    let size = 0
    while (size < buffer.length) {
      const read = fs.readSync(fd, buffer, size, buffer.length - size, null)
      if (!read) break
      size += read
    }
    return decode(buffer.subarray(0, size))
  } finally { fs.closeSync(fd) }
}
async function readStdin(stream) {
  const chunks = []
  let size = 0
  for await (const chunk of stream) {
    const bytes = Buffer.from(chunk)
    size += bytes.length
    if (size > MAX_INPUT_BYTES) throw Error('INPUT_INVALID')
    chunks.push(bytes)
  }
  return Buffer.concat(chunks)
}

// CLI 無 credentials／root／env-file／recipient override。測試依賴注入只在 import API。
export async function runImapAlertCli(argv, options = {}) {
  let result
  try {
    const args = {}
    for (let i = 0; i < argv.length; i++) {
      const flag = argv[i]
      if (!['--event-id', '--text-file', '--stdin', '--dry-run', '--check', '--socket'].includes(flag) || flag in args) throw Error('ARGUMENT_INVALID')
      if (['--event-id', '--text-file', '--socket'].includes(flag)) {
        if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw Error('ARGUMENT_INVALID')
        args[flag] = argv[++i]
      } else args[flag] = true
    }
    if (args['--check']) {
      if (Object.keys(args).some(key => !['--check', '--socket'].includes(key))) throw Error('ARGUMENT_INVALID')
      result = args['--socket'] ? await requestImapAlert({ socketFile: args['--socket'], payload: { action: 'check' } }) : checkImapAlert(options)
    } else {
      if (!args['--event-id'] || Boolean(args['--text-file']) === Boolean(args['--stdin'])) throw Error('ARGUMENT_INVALID')
      let text
      try { text = args['--text-file'] ? readTextFile(args['--text-file']) : decode(options.stdin ?? await readStdin(process.stdin)) }
      catch { return { result: fail('INPUT_UNREADABLE'), exitCode: 2 } }
      const invalid = inputError(args['--event-id'], text)
      if (invalid) result = fail(invalid)
      else result = args['--socket'] ? await requestImapAlert({ socketFile: args['--socket'],
        payload: { action: args['--dry-run'] ? 'dry_run' : 'send', event_id: args['--event-id'], text } })
        : await sendImapAlert({ ...options, eventId: args['--event-id'], text, dryRun: Boolean(args['--dry-run']) })
    }
  } catch { result = fail('ARGUMENT_INVALID') }
  return { result, exitCode: exitCode(result) }
}

const invokedDirectly = (() => { try { return Boolean(process.argv[1]) && fs.realpathSync(process.argv[1]) === THIS_FILE } catch { return false } })()
if (invokedDirectly) {
  const { result, exitCode } = await runImapAlertCli(process.argv.slice(2))
  console.log(JSON.stringify(result))
  process.exitCode = exitCode
}
