// Linux, single user/host/pool. No credential discovery and no transport retries.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import https from 'node:https'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { assertResearchFinMindAllowed, ResearchFinMindBlockedError } from './finmind-research-calendar.mjs'
import { FINMIND_MAINTENANCE, inFinMindMaintenance } from './finmind-maintenance.mjs'

export const APPROVAL = 'consensus.md:R13:B_trial'
// Each owner ruling extends the trial once; a later extension needs a new reviewed ruling here.
export const RENEW_APPROVALS = new Set(['consensus.md:R18'])
const HOUR = 3600000
const SEVEN_DAYS = 7 * 24 * HOUR
const DATASETS = new Set(['TaiwanStockPrice', 'TaiwanStockPriceAdj', 'TaiwanStockPER', 'TaiwanStockMonthRevenue',
  'TaiwanStockBalanceSheet', 'TaiwanStockFinancialStatements', 'TaiwanStockCashFlowsStatement', 'TaiwanStockShareholding',
  'TaiwanStockInstitutionalInvestorsBuySell', 'TaiwanStockMarginPurchaseShortSale', 'TaiwanStockHoldingSharesPer',
  'TaiwanStockTradingDate', 'TaiwanStockInfo', 'TaiwanStockDividend', 'TaiwanStockDividendResult'])
const hash = value => crypto.createHash('sha256').update(value).digest('hex')
const digest = value => hash(JSON.stringify(value))
const boot = () => fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim()
const mono = () => Number(fs.readFileSync('/proc/uptime', 'utf8').split(' ')[0]) * 1000
const stamp = ms => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms))
function timestamp(ms) {
  const p = Object.fromEntries(stamp(ms).map(p => [p.type, p.value]))
  return `${p.year}-${p.month}-${p.day}(${p.weekday}) ${p.hour}:${p.minute}:${p.second} Asia/Taipei`
}
function deny(reason) { throw new ResearchFinMindBlockedError(reason) }
function requireThat(value, reason) { if (!value) deny(reason) }
const identity = file => { const s = fs.lstatSync(file); requireThat(s.isFile() && !s.isSymbolicLink(), 'STATE_FILE_INVALID'); return `${s.dev}:${s.ino}` }
const syncDir = dir => { const fd = fs.openSync(dir, 'r'); try { fs.fsyncSync(fd) } finally { fs.closeSync(fd) } }
function writeAll(fd, data) {
  const buffer = Buffer.from(data)
  let offset = 0
  while (offset < buffer.length) { const n = fs.writeSync(fd, buffer, offset, buffer.length - offset); requireThat(n > 0, 'SHORT_WRITE'); offset += n }
  fs.fsyncSync(fd)
}
const defaultRoot = () => path.join(os.homedir(), '.local/state/jcv-finmind-research')
export function stateRoot(root) { return path.resolve(root || process.env.JCV_FINMIND_RESEARCH_STATE || defaultRoot()) }
function files(root) { return { config: path.join(root, 'config.json'), lock: path.join(root, 'lock'), ledger: path.join(root, 'ledger.jsonl') } }
function readConfig(root) {
  const p = files(root), c = JSON.parse(fs.readFileSync(p.config, 'utf8'))
  requireThat(c.version === 1 && c.approval === APPROVAL && Number.isInteger(c.cap) && c.cap >= 1 && c.cap <= 2000 &&
    c.uid === process.getuid() && c.host === os.hostname() && typeof c.pool === 'string' && /^[a-zA-Z0-9._:-]{1,80}$/.test(c.pool) &&
    Number.isInteger(c.httpTimeoutMs) && c.httpTimeoutMs >= 50 && c.httpTimeoutMs <= 45000 &&
    Number.isInteger(c.lockTimeoutMs) && c.lockTimeoutMs >= 50 && c.lockTimeoutMs <= 45000 &&
    Array.isArray(c.entries) && c.entries.length > 0 && c.entries.every(e => typeof e.entry === 'string' && e.entry.length <= 300 && typeof e.sourcePath === 'string' && path.isAbsolute(e.sourcePath) && /^[a-f0-9]{64}$/.test(e.sourceSha256)) &&
    c.state === 'PROPOSED_NOT_ACTIVE' && c.activation === null && c.expiry === null &&
    c.lockIdentity === identity(p.lock) && c.ledgerIdentity === identity(p.ledger), 'CONFIG_OR_INODE_INVALID')
  if (root !== defaultRoot()) {
    const receiver = new URL(c.testReceiver)
    requireThat(receiver.protocol === 'http:' && receiver.hostname === '127.0.0.1' && !receiver.username && !receiver.password && receiver.pathname === '/' && !receiver.search && !receiver.hash, 'CUSTOM_STATE_REQUIRES_LOOPBACK_TEST_RECEIVER')
  } else requireThat(c.testReceiver === null, 'LIVE_STATE_FORBIDS_TEST_RECEIVER')
  return c
}

// flock(1) locks the inherited open-file-description, shared with this process.
// The helper exits BEFORE HTTP; our FD retains the lock until close or death.
async function locked(root, action) {
  let fd
  try {
    const c = readConfig(root), p = files(root)
    fd = fs.openSync(p.lock, fs.constants.O_RDWR | fs.constants.O_NOFOLLOW)
    const s = fs.fstatSync(fd)
    requireThat(`${s.dev}:${s.ino}` === c.lockIdentity, 'LOCK_INODE_CHANGED')
    await new Promise((resolve, reject) => {
      const child = spawn('/usr/bin/flock', ['-x', '-w', String(c.lockTimeoutMs / 1000), '3'], { stdio: ['ignore', 'ignore', 'ignore', fd] })
      const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new ResearchFinMindBlockedError('LOCK_TIMEOUT')) }, c.lockTimeoutMs + 1000)
      child.once('error', () => { clearTimeout(timer); reject(new ResearchFinMindBlockedError('FLOCK_UNAVAILABLE')) })
      child.once('exit', code => { clearTimeout(timer); code === 0 ? resolve() : reject(new ResearchFinMindBlockedError('LOCK_TIMEOUT')) })
    })
    requireThat(digest(readConfig(root)) === digest(c), 'CONFIG_CHANGED_WHILE_WAITING')
    return await action(c, p)
  } catch (error) {
    if (error instanceof ResearchFinMindBlockedError) throw error
    deny('STATE_UNTRUSTED') // Never print a raw I/O, URL, HTTP or credential error.
  } finally { if (fd !== undefined) fs.closeSync(fd) }
}
function readLedger(c, p) {
  const raw = fs.readFileSync(p.ledger, 'utf8')
  requireThat(raw.length > 0 && raw.endsWith('\n'), 'LEDGER_MISSING_OR_PARTIAL')
  const rows = raw.slice(0, -1).split('\n').map(line => JSON.parse(line))
  let previous = '', last = -1
  const state = { active: null, paused: false, attempts: new Map(), boot: null, last: null, anchors: new Map(), renewals: new Set() }
  for (let i = 0; i < rows.length; i++) {
    const { sha256, ...r } = rows[i]
    requireThat(r.seq === i && r.previous === previous && sha256 === digest(r) && Number.isSafeInteger(r.at) && r.at >= last &&
      Number.isFinite(r.monotonic) && typeof r.boot === 'string', 'LEDGER_CORRUPT')
    if (i === 0) requireThat(r.type === 'init' && r.configDigest === digest(c), 'CONFIG_DRIFT')
    else if (r.type === 'activate') {
      requireThat(!state.active && r.approval === APPROVAL && r.expiry > r.at && r.expiry <= r.at + SEVEN_DAYS, 'ACTIVATION_CORRUPT')
      state.active = { at: r.at, expiry: r.expiry, boot: r.boot, monotonic: r.monotonic }; state.boot = r.boot
    } else if (r.type === 'renew') {
      const a = state.active
      requireThat(renewable(state, r.boot, r.at) && RENEW_APPROVALS.has(r.approval) && !state.renewals.has(r.approval) &&
        r.previousExpiry === a.expiry && extends7(a.expiry, r.expiry) && r.configDigest === digest(c), 'RENEWAL_CORRUPT')
      state.renewals.add(r.approval); a.expiry = r.expiry
    } else if (r.type === 'debit') {
      requireThat(/^[a-f0-9]{64}$/.test(r.attempt) && !state.attempts.has(r.attempt) &&
        c.entries.some(e => e.entry === r.entry && e.sourceSha256 === r.sourceSha256), 'DEBIT_CORRUPT')
      state.attempts.set(r.attempt, { ...r, result: null })
    } else if (r.type === 'result' || r.type === 'unknown' || r.type === 'not_sent') {
      const a = state.attempts.get(r.attempt)
      requireThat(a && !a.result && (r.type === 'unknown' || (r.type === 'not_sent'
        ? r.reason === FINMIND_MAINTENANCE && !r.pause
        : Number.isInteger(r.httpStatus))), 'RESULT_CORRUPT')
      a.result = r.type
      if (r.type === 'unknown' || r.pause) state.paused = true
    } else if (r.type === 'pause') state.paused = true
    else if (r.type === 'resume') { state.paused = false; state.boot = r.boot }
    else if (!['checkpoint', 'refusal'].includes(r.type)) deny('LEDGER_EVENT_INVALID')
    if (!state.anchors.has(r.boot)) state.anchors.set(r.boot, r)
    previous = sha256; last = r.at; state.last = r
  }
  return { rows, state }
}
// Renew only an ACTIVE trial: activated, not expired, not paused, not awaiting reboot review.
const renewable = (state, currentBoot, at) => Boolean(state.active) && at < state.active.expiry && !state.paused && state.boot === currentBoot
const extends7 = (current, next) => Number.isSafeInteger(next) && next > current && next <= current + SEVEN_DAYS
function nowChecked(state, { allowBoot = false } = {}) {
  const at = Date.now(), monotonic = mono(), currentBoot = boot(), last = state.last
  const anchor = state.anchors?.get(currentBoot)
  requireThat(Number.isSafeInteger(at) && (!last || at >= last.at), 'CLOCK_ROLLBACK')
  if (last?.boot === currentBoot) requireThat(monotonic >= last.monotonic, 'MONOTONIC_ROLLBACK')
  if (anchor) requireThat(Math.abs((at - anchor.at) - (monotonic - anchor.monotonic)) <= 5000, 'CLOCK_DISCONTINUITY')
  if (!allowBoot) requireThat(!state.boot || state.boot === currentBoot, 'REBOOT_REVIEW_REQUIRED')
  return { at, monotonic, boot: currentBoot, time: timestamp(at) }
}
function append(p, log, event, time) {
  const r = { seq: log.rows.length, previous: log.rows.at(-1)?.sha256 || '', ...time, ...event }
  const row = { ...r, sha256: digest(r) }
  const fd = fs.openSync(p.ledger, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_NOFOLLOW)
  try { writeAll(fd, `${JSON.stringify(row)}\n`) } finally { fs.closeSync(fd) }
  log.rows.push(row); log.state.last = row
  if (log.state.anchors && !log.state.anchors.has(row.boot)) log.state.anchors.set(row.boot, row)
}
function recover(p, log, time) {
  for (const a of log.state.attempts.values()) if (!a.result) {
    append(p, log, { type: 'unknown', attempt: a.attempt, reason: 'UNRESOLVED_DEBIT', pause: true }, time)
    a.result = 'unknown'; log.state.paused = true
  }
}
function operatorEvent(input, reasonClass) {
  requireThat(typeof input.operator === 'string' && input.operator.trim() && typeof input.reason === 'string' && input.reason.trim(), 'OPERATOR_AND_REASON_REQUIRED')
  // Free text may contain credentials. Keep auditable digests, never raw text.
  return { operatorDigest: hash(input.operator), reasonDigest: hash(input.reason), reasonClass }
}
export async function gateCommand(command, input = {}, options = {}) {
  const root = stateRoot(options.stateDir)
  if (command === 'init') {
    const entries = input.entries
    requireThat(Array.isArray(entries) && entries.length > 0, 'APPROVED_ENTRIES_REQUIRED')
    const parent = path.dirname(root)
    fs.mkdirSync(parent, { recursive: true, mode: 0o700 })
    // Never reinitialize an existing directory, even if a state file was lost.
    fs.mkdirSync(root, { mode: 0o700 })
    const p = files(root)
    for (const file of [p.lock, p.ledger]) { const fd = fs.openSync(file, 'wx', 0o600); fs.fsyncSync(fd); fs.closeSync(fd) }
    const c = { version: 1, uid: process.getuid(), host: os.hostname(), pool: input.pool, approval: APPROVAL,
      cap: input.cap ?? 2000, httpTimeoutMs: input.httpTimeoutMs ?? 30000, lockTimeoutMs: input.lockTimeoutMs ?? 10000,
      entries, testReceiver: input.testReceiver ?? null, state: 'PROPOSED_NOT_ACTIVE', activation: null, expiry: null, lockIdentity: identity(p.lock), ledgerIdentity: identity(p.ledger) }
    const fd = fs.openSync(p.config, 'wx', 0o600)
    try { writeAll(fd, `${JSON.stringify(c)}\n`) } finally { fs.closeSync(fd) }
    readConfig(root)
    const log = { rows: [], state: { last: null } }
    append(p, log, { type: 'init', configDigest: digest(c) }, nowChecked(log.state))
    syncDir(root); syncDir(parent)
    return { ok: true, state: 'PROPOSED_NOT_ACTIVE', cap: c.cap }
  }
  return locked(root, async (c, p) => {
    const log = readLedger(c, p), time = nowChecked(log.state, { allowBoot: command !== 'send' })
    recover(p, log, time)
    if (command === 'send') {
      try { return await sendLocked(c, p, log, input, options.signal) }
      catch (error) {
        if (error instanceof ResearchFinMindBlockedError) {
          const reason = /^RESEARCH_FINMIND_BLOCKED: ([A-Z][A-Z0-9_]+)/.exec(error.message)?.[1] || 'RECORDING_OR_REGISTRY_GATE'
          append(p, log, { type: 'refusal', reason }, nowChecked(log.state))
        }
        throw error
      }
    }
    if (command === 'activate') {
      const operator = operatorEvent(input, 'R13_ACTIVATION_APPROVAL'), expiry = Date.parse(input.expiry)
      requireThat(!log.state.active && input.approval === APPROVAL && Number.isSafeInteger(expiry) && expiry > time.at && expiry <= time.at + SEVEN_DAYS, 'ACTIVATION_INVALID')
      append(p, log, { type: 'activate', approval: APPROVAL, expiry, ...operator }, time)
    } else if (command === 'renew') {
      // Only the expiry moves; cap, pool, entries and config bytes stay as initialized.
      const operator = operatorEvent(input, 'RENEWAL_APPROVAL'), expiry = Date.parse(input.expiry), a = log.state.active
      requireThat(renewable(log.state, time.boot, time.at) && RENEW_APPROVALS.has(input.approval) && !log.state.renewals.has(input.approval) &&
        extends7(a.expiry, expiry), 'RENEWAL_INVALID')
      append(p, log, { type: 'renew', approval: input.approval, previousExpiry: a.expiry, expiry, configDigest: digest(c), ...operator }, time)
    } else if (command === 'pause' || command === 'resume') {
      const operator = operatorEvent(input, command === 'pause' ? 'MANUAL_PAUSE' : 'MANUAL_REVIEW_RESUME')
      if (command === 'resume') requireThat(log.state.active && time.at < log.state.active.expiry, 'ACTIVATION_EXPIRED_OR_MISSING')
      append(p, log, { type: command, ...operator }, time)
    } else requireThat(command === 'status' || command === 'export', 'COMMAND_INVALID')
    const final = readLedger(c, p)
    const active = final.state.active
    if (command === 'export') return { ok: true, records: final.rows }
    // A read checkpoints time too; idle clock rollback cannot silently reset cap.
    append(p, final, { type: 'checkpoint' }, time)
    return { ok: true, state: !active ? 'PROPOSED_NOT_ACTIVE' : time.at >= active.expiry ? 'EXPIRED' : final.state.paused ? 'PAUSED' : final.state.boot !== time.boot ? 'REBOOT_REVIEW_REQUIRED' : 'ACTIVE',
      activation: active?.at ?? null, expiry: active?.expiry ?? null, cap: c.cap, approval: c.approval,
      rollingDebits: [...final.state.attempts.values()].filter(a => recent(a, time)).length,
      unknown: [...final.state.attempts.values()].filter(a => a.result === 'unknown').length }
  })
}
const recent = (a, time) => a.result !== 'not_sent' &&
  (a.at > time.at - HOUR || (a.boot === time.boot && time.monotonic - a.monotonic < HOUR))
function checkPolicy(c, log, time) {
  const s = log.state
  requireThat(s.active && time.at >= s.active.at && time.at < s.active.expiry, 'ACTIVATION_EXPIRED_OR_MISSING')
  requireThat(!s.paused, 'DURABLE_PAUSE')
  assertResearchFinMindAllowed(new Date(time.at))
  requireThat([...s.attempts.values()].filter(a => recent(a, time)).length < c.cap, 'ROLLING_CAP')
}
async function sendLocked(c, p, log, input, signal) {
  const { entry, sourceSha256, runId, attemptId, retry = 0 } = input
  requireThat(c.entries.some(e => e.entry === entry && e.sourceSha256 === sourceSha256) &&
    typeof runId === 'string' && runId.length > 0 && typeof attemptId === 'string' && attemptId.length > 0 &&
    Number.isSafeInteger(retry) && retry >= 0 && retry <= 100, 'REQUEST_IDENTITY_UNAPPROVED')
  const approved = c.entries.find(e => e.entry === entry && e.sourceSha256 === sourceSha256)
  requireThat(identity(approved.sourcePath) && hash(fs.readFileSync(approved.sourcePath)) === sourceSha256, 'APPROVED_SOURCE_DRIFT')
  const attempt = hash(`${runId}\0${attemptId}`)
  requireThat(!log.state.attempts.has(attempt), 'ATTEMPT_ALREADY_SPENT')
  const url = new URL(input.url)
  requireThat(url.protocol === 'https:' && (!url.port || url.port === '443') && !url.username && !url.password &&
    ['api.finmindtrade.com', 'api.web.finmindtrade.com'].includes(url.hostname.toLowerCase().replace(/\.+$/, '')) &&
    ['/api/v4/data', '/v4/data'].includes(url.pathname), 'ENDPOINT_UNAPPROVED')
  requireThat(!input.method || ['GET', 'POST'].includes(input.method), 'METHOD_UNAPPROVED')
  requireThat(input.timeoutMs === undefined || (Number.isInteger(input.timeoutMs) && input.timeoutMs >= 50 && input.timeoutMs <= 45000), 'TIMEOUT_INVALID')
  requireThat(!input.bodyBase64 || (typeof input.bodyBase64 === 'string' && input.bodyBase64.length <= 1048576 && Buffer.from(input.bodyBase64, 'base64').toString('base64') === input.bodyBase64), 'BODY_INVALID')
  let time = nowChecked(log.state)
  requireThat(!signal?.aborted, 'CALLER_ABORTED')
  checkPolicy(c, log, time)
  const dataset = url.searchParams.get('dataset')
  const descriptor = input.descriptor || JSON.stringify(Object.fromEntries(['dataset', 'data_id', 'start_date', 'end_date'].map(key => [key, url.searchParams.get(key)])))
  append(p, log, { type: 'debit', attempt, run: hash(runId), entry, sourceSha256, retry,
    endpoint: 'FinMind.v4.data', dataset: DATASETS.has(dataset) ? dataset : 'UNRECOGNIZED', descriptorDigest: hash(String(descriptor)) }, time)
  let maintenanceBeforeSend = false
  function checkCalendar(clock = new Date(time.at)) {
    try { assertResearchFinMindAllowed(clock) }
    catch (error) {
      // Preserve a concurrent recording-day refusal, while still accounting for
      // this guaranteed non-send as a maintenance-window cancellation.
      maintenanceBeforeSend = inFinMindMaintenance(clock)
      throw error
    }
  }
  try {
    // Recheck date/registry/expiry after durable debit, immediately before send.
    // The cap already includes this debit; do not run cap check twice.
    time = nowChecked(log.state)
    requireThat(time.at < log.state.active.expiry, 'ACTIVATION_EXPIRED_OR_MISSING')
    checkCalendar()
    requireThat(digest(readConfig(path.dirname(p.config))) === digest(c), 'CONFIG_DRIFT')
    requireThat(!signal?.aborted, 'CALLER_ABORTED')
    requireThat(hash(fs.readFileSync(approved.sourcePath)) === sourceSha256, 'APPROVED_SOURCE_DRIFT')
    time = nowChecked(log.state)
    requireThat(time.at < log.state.active.expiry, 'ACTIVATION_EXPIRED_OR_MISSING')
    checkCalendar()
    const destination = c.testReceiver ? new URL(url.pathname + url.search, c.testReceiver) : url
    // The registry read itself can straddle midnight. After all file reads,
    // sample again without blocking on the registry on the allowed path.
    const sendClock = new Date()
    if (inFinMindMaintenance(sendClock)) checkCalendar(sendClock)
    const result = await requestOnce(destination, input, Math.min(c.httpTimeoutMs, input.timeoutMs ?? c.httpTimeoutMs), signal)
    time = nowChecked(log.state)
    let providerStatus
    try { providerStatus = JSON.parse(Buffer.from(result.bodyBase64, 'base64').toString('utf8')).status } catch { /* HTTP status still classified */ }
    const pause = [402, 429].includes(result.status) || [402, 429].includes(Number(providerStatus))
    append(p, log, { type: 'result', attempt, httpStatus: result.status, pause }, time)
    if (pause) deny('DURABLE_PAUSE')
    if (result.status >= 300 && result.status < 400) deny('REDIRECT_FORBIDDEN')
    return { ok: true, ...result }
  } catch (error) {
    // A committed result (including 402) needs no second attempt outcome.
    if (maintenanceBeforeSend) {
      // A midnight crossing during fsync is proven unsent, not an unknown outcome.
      // Keep the original intent and identity; only exclude it from the rolling cap.
      append(p, log, { type: 'not_sent', attempt, reason: FINMIND_MAINTENANCE }, nowChecked(log.state))
    } else if (!log.rows.some(r => r.attempt === attempt && r.type === 'result')) {
      append(p, log, { type: 'unknown', attempt, reason: 'SEND_OUTCOME_UNTRUSTED', pause: true }, nowChecked(log.state))
    }
    if (error instanceof ResearchFinMindBlockedError) throw error
    deny('UNKNOWN_OUTCOME_PAUSED')
  }
}
function requestOnce(url, input, timeoutMs, signal) {
  return new Promise((resolve, reject) => {
    let req, timer
    const fail = () => { clearTimeout(timer); reject(new Error('HTTP_UNKNOWN')); req?.destroy() }
    try {
      req = (url.protocol === 'https:' ? https : http).request(url, { method: input.method || 'GET', headers: input.headers || {}, agent: false, signal }, response => {
        const chunks = []; let size = 0
        response.on('data', chunk => { size += chunk.length; if (size > 32 * 1024 * 1024) fail(); else chunks.push(chunk) })
        response.on('error', fail); response.on('aborted', fail)
        response.on('end', () => { clearTimeout(timer); resolve({ status: response.statusCode, headers: response.headers, bodyBase64: Buffer.concat(chunks).toString('base64') }) })
      })
      timer = setTimeout(fail, timeoutMs)
      req.on('error', fail)
      req.end(input.bodyBase64 ? Buffer.from(input.bodyBase64, 'base64') : undefined)
    } catch { fail() }
  })
}
