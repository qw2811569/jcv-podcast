#!/usr/bin/env node
// 完整候選稿落地後由 drive-receive 觸發。定時入口檢查憑證並提醒，不覆蓋收稿檢查結果。
// READY 只表示收件與預檢項目齊，不代表可錄。
import { sha256 } from './lib/sha256.mjs'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

import { resolvePinnedPython } from './lib/pinned-python.mjs'
import { TLS_CERT_HINT, TLS_CHECK_FAILED, readTlsCertMarkers, tlsCertHint } from './lib/tls-alert-hint.mjs'
import { sendOpsAlert } from './send-ops-alert.mjs'
import { isOfficialNoDataResponse } from './lib/market-fetch.mjs'
import { ambiguousPriorFridayMessage, resolvePriorFriday } from './lib/previous-friday.mjs'
import { recordingNotionWriter, readLocalConfiguration } from './lib/workspace-roots.mjs'
import { notifyLaneResult, settleSecondaries } from './lib/production-notify.mjs'

const DEFAULT_PODCAST_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MIN_FREE_BYTES = 5 * 1024 ** 3 // 圖卡 job 的 WAITING_DISK_SPACE 門檻（2026-09-30 EP59 卡過）
export const CANDIDATE_DUE = '18:30' // 與 lane-health-watch 的「三稿候選收件」截止同一時點，不另造

const taipeiDate = (now) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(now)
const weekdayOf = (iso) => new Date(`${iso}T12:00:00+08:00`).getUTCDay()
const addDays = (iso, days) => {
  const d = new Date(`${iso}T12:00:00+08:00`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null } }

// 今天是週三／週五就看今天，否則看明天；都不是就 NOT_DUE。
export function targetAirDate(now) {
  const today = taipeiDate(now)
  for (const candidate of [today, addDays(today, 1)]) {
    if ([3, 5].includes(weekdayOf(candidate))) return candidate
  }
  return null
}

export function resolveTarget(podcastDir, airDate) {
  const registry = readJson(path.join(podcastDir, 'episode-registry.json'))
  const episodes = Object.entries(registry?.episodes ?? {})
  const exact = episodes.find(([, entry]) => entry?.air_date === airDate)
  if (exact) return { episodeArg: exact[0], slotType: exact[1].slot_type, planned: false }
  const max = Math.max(0, ...episodes.map(([key]) => Number(key.slice(2))).filter(Number.isFinite))
  return { episodeArg: `ep${max + 1}`, slotType: weekdayOf(airDate) === 5 ? 'fri' : 'wed', planned: true }
}

function previousAirDate(podcastDir, airDate) {
  const registry = readJson(path.join(podcastDir, 'episode-registry.json'))
  return Object.values(registry?.episodes ?? {})
    .map((entry) => entry?.air_date)
    .filter((date) => typeof date === 'string' && date < airDate)
    .sort()
    .at(-1) ?? null
}

function previousFriday(podcastDir, airDate, target) {
  const registry = readJson(path.join(podcastDir, 'episode-registry.json'))
  if (!registry?.episodes) return { prior: null, ambiguous: null }
  return resolvePriorFriday(registry.episodes, { airDate, episode: Number(target.episodeArg.slice(2)) })
}

// 只有確定不存在才算沒有；不可進入、路徑中段是檔案、捷徑繞圈都不算。
const absent = file => { try { return !fs.lstatSync(file, { throwIfNoEntry: false }) } catch { return false } }
// Host-local receipt paths only; automatic lookup stays in the receiver's fixed data root.
function original(file, roots) {
  if (typeof file !== 'string' || !path.isAbsolute(file)) throw Error('PREFLIGHT_ABSOLUTE_PATH_REQUIRED')
  const resolved = fs.realpathSync(file)
  if (!roots.some(root => {
    const relative = path.relative(fs.realpathSync(root), resolved)
    return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
  })) throw Error('PREFLIGHT_OUTSIDE_APPROVED_ROOT')
  const stat = fs.statSync(resolved)
  if (!stat.isFile() || stat.size > 1024 * 1024) throw Error('PREFLIGHT_REGULAR_SMALL_ORIGINAL_REQUIRED')
  return fs.readFileSync(resolved)
}

function inputOverride(file, episode, setting, notes) {
  if (!file) return null
  if (typeof file === 'string' && path.isAbsolute(file)) {
    const candidate = setting === 'candidateStatePath'
    const parent = path.dirname(file)
    const directoryEpisode = path.basename(candidate ? path.dirname(parent) : parent)
    let inputEpisode = /^ep[1-9]\d*$/u.test(directoryEpisode) ? directoryEpisode : null
    if (!inputEpisode) {
      try {
        const roots = [candidate ? path.resolve(file, '../../..') : parent]
        inputEpisode = JSON.parse(original(file, roots)).episode
      } catch { /* Keep invalid overrides for the existing validation to reject. */ }
    }
    if (/^ep[1-9]\d*$/u.test(inputEpisode ?? '') && inputEpisode !== episode) {
      notes.push(`${setting}：config 指別集已忽略（${inputEpisode} → ${episode}），改查當集原件。`)
      return null
    }
  }
  return file
}

function latestCandidateState(podcastDir, episode) {
  // run-drive-receive-tick passes this fixed root from the production runtime contract.
  const root = path.join(podcastDir, 'data/drive-candidates')
  const parent = path.join(root, episode)
  if (!fs.existsSync(parent)) return null
  const rounds = fs.readdirSync(parent).filter(name => /^r(0|[1-9]\d*)$/u.test(name))
    .sort((a, b) => Number(b.slice(1)) - Number(a.slice(1)))
  for (const round of rounds) {
    const file = path.join(parent, round, 'delivery-state.json')
    if (!fs.existsSync(file)) continue
    const state = JSON.parse(original(file, [root]))
    // JP-3: newer partial rounds preserve the complete one. Unknown completeness
    // still supersedes it conservatively, then fails the full validation below.
    if (state.status === 'DELIVERED' && state.complete !== false) return file
  }
  return null
}

function holdingsQuestion(podcastDir, target, airDate) {
  const since = previousAirDate(podcastDir, airDate)
  return `${target.episodeArg}（${airDate}）持倉確認：${since ? `${since} 上一集之後` : '上一集之後'}到現在有沒有新的買賣？有的話給代號、買或賣、日期；沒有就回「沒有新交易」。`
}

function appInputs(podcastDir, target, airDate, candidateDue, config, ownerAsks, codeIssues, notes) {
  const app = { candidate: 'UNKNOWN', canonical: 'UNVERIFIED', owner_dependency: 'UNKNOWN', canonical_gate: 'NOT_RUN' }
  // 帶集號與播出日：停播日會推算出同一個集號，不帶日期會讓下一次真缺稿被通知去重壓掉。
  const tag = `${target.episodeArg}（${airDate}）`
  // Missing canonical files cannot tell us whether the app conversation already confirmed a fact.
  const ownerOverride = inputOverride(config.ownerDependencyPath, target.episodeArg, 'ownerDependencyPath', notes)
  const ownerPath = ownerOverride ?? path.join(podcastDir, target.episodeArg, 'owner-dependency.json')
  try {
    const roots = [path.dirname(ownerPath)]
    const raw = original(ownerPath, roots), receipt = JSON.parse(raw)
    if (receipt.schema !== 'recording-owner-dependency/v1' || receipt.episode !== target.episodeArg
      || receipt.air_date !== airDate || !['CONFIRMED', 'MISSING'].includes(receipt.status)
      || !/^[a-f0-9]{64}$/u.test(receipt.source?.sha256 ?? '')
      || sha256(original(receipt.source?.path, roots)) !== receipt.source.sha256
      || (receipt.status === 'MISSING' && (typeof receipt.question !== 'string' || !receipt.question.trim()))) throw Error('PREFLIGHT_OWNER_RECEIPT_INVALID')
    app.owner_dependency = receipt.status
    app.owner_evidence = { path: ownerPath, sha256: sha256(raw), source: { path: receipt.source.path, sha256: receipt.source.sha256 } }
    if (receipt.status === 'MISSING') ownerAsks.push(receipt.question.trim())
  } catch {
    // 這張收據沒有正式產生者：本人獨知的事由 Claude app 在對話直接問（method/app-writing-rules.md）。
    // 沒有收據只留資訊、不轉問本人；收據在卻驗不過，或 config 明指卻讀不到，仍交 Code。
    if (!ownerOverride && absent(ownerPath)) {
      notes.push('沒有本人依賴收據：現行流程由 Claude app 在對話直接問本人，程式無從核對，維持 UNKNOWN、不擋也不轉問。')
    } else codeIssues.push(`${tag} Claude app 本人依賴 UNKNOWN：缺同集、同播出日且綁原件 SHA 的確認收據；由 Code／Claude 核既有對話，不因缺 holdings-source.md 重問本人。`)
  }
  try {
    const statePath = inputOverride(config.candidateStatePath, target.episodeArg, 'candidateStatePath', notes)
      ?? latestCandidateState(podcastDir, target.episodeArg)
    if (statePath === null && !candidateDue) {
      app.candidate = 'NOT_RECEIVED'
      notes.push(`還沒收到稿，候選稿尚未齊全；${airDate} ${CANDIDATE_DUE}（台北）前屬正常，不代表備妥。`)
      return app
    }
    if (statePath === null) throw Error('PREFLIGHT_CANDIDATE_NOT_RECEIVED')
    const roots = [path.resolve(statePath, '../../..')]
    const raw = original(statePath, roots), state = JSON.parse(raw)
    if (state.status !== 'DELIVERED' || state.episode !== target.episodeArg || !Number.isSafeInteger(state.revision)
      || state.revision < 0 || ![true, false].includes(state.complete)
      || path.basename(statePath) !== 'delivery-state.json'
      || state.candidate_path !== path.dirname(statePath)
      || path.basename(state.candidate_path) !== `r${state.revision}`
      || path.basename(path.dirname(state.candidate_path)) !== target.episodeArg) throw Error('PREFLIGHT_CANDIDATE_INVALID')
    const parent = path.dirname(state.candidate_path)
    let newerRevision = null
    const newerIncomplete = []
    for (const name of fs.readdirSync(parent)) {
      const newer = /^r(0|[1-9]\d*)$/u.exec(name)
      if (newer && Number(newer[1]) > state.revision) {
        const file = path.join(parent, name, 'delivery-state.json')
        const next = fs.existsSync(file) ? JSON.parse(original(file, roots)) : null
        // Match drive-receive: a newer partial round does not supersede a complete one.
        if (next?.status === 'DELIVERED' && next.complete !== false) newerRevision = Math.max(newerRevision ?? 0, Number(newer[1]))
        else newerIncomplete.push(Number(newer[1]))
      }
    }
    let same = true
    const expected = [['broadcast-script.md', 'draft.md'], ['title-and-description.md', 'title-and-description.md']]
    if (state.complete || state.sources?.['candidate-review.md']) expected.push(['candidate-review.md', null])
    for (const [name, canonical] of expected) {
      const bytes = original(path.join(state.candidate_path, name), roots), row = state.sources?.[name]
      if (sha256(bytes) !== row?.sha256 || bytes.length !== row.bytes) throw Error('PREFLIGHT_CANDIDATE_DRIFT')
      // 收件端對空白稿只記警告、仍算完整；這裡不能讓它變成 READY。非 UTF-8 一併擋。
      if (!new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim()) throw Error('PREFLIGHT_CANDIDATE_EMPTY')
      if (canonical === null) continue
      const file = path.join(podcastDir, target.episodeArg, canonical)
      if (!fs.existsSync(file) || !original(file, [podcastDir]).equals(bytes)) same = false
    }
    if (!original(statePath, roots).equals(raw)) throw Error('PREFLIGHT_CANDIDATE_DRIFT')
    if (newerRevision !== null) {
      app.candidate = 'STALE_CANDIDATE'
      app.revision = state.revision
      app.newer_revision = newerRevision
      codeIssues.push(`${tag} Claude app 候選 r${state.revision} 已收件，但已有較新 DELIVERED r${newerRevision}：舊輪不可代替目前候選；由 Code 核對同版交接，不代表可錄。`)
      return app
    }
    app.candidate = state.complete === true ? 'CANDIDATE_ONLY' : 'PARTIAL_CANDIDATE'
    app.revision = state.revision
    app.canonical = same ? 'PRESENT_UNVERIFIED' : 'NOT_ADOPTED'
    // app 流程不由程式採用 canonical（R074），所以 NOT_ADOPTED 是常態，只留資訊；同版交接／錄前 gate 另驗。
    notes.push(`Claude app ${app.candidate} r${state.revision}；canonical ${app.canonical}，未執行錄前 gate，不代表可錄。`)
    if (newerIncomplete.length) {
      app.newer_incomplete = newerIncomplete.sort((a, b) => a - b)
      notes.push(`另有較新但不完整的輪次 ${app.newer_incomplete.map(n => `r${n}`).join('、')}，未採用；目前以 r${state.revision} 為準。`)
    }
    if (!state.complete) codeIssues.push(`${tag} Claude app 候選 r${state.revision} 只收到部分稿件，三稿未齊；由 Code 核收件，不視為本人未提供交易。`)
  } catch (error) {
    // 原因要進訊息：缺稿變成空白稿是新狀況，文字相同會被通知去重；也讓收到的人知道該查哪裡。
    const reason = /^PREFLIGHT_[A-Z_]+$/u.test(error.message) ? error.message
      : error.code === 'ENOENT' ? 'PREFLIGHT_ORIGINAL_MISSING' : 'PREFLIGHT_ORIGINAL_UNREADABLE'
    codeIssues.push(`${tag} Claude app 候選 UNKNOWN（${reason}）：缺有效本機候選原件／收據；由 Code 核收件，不視為本人未提供交易。`)
  }
  return app
}

export function inspectRecordingPreflight({ podcastDir = DEFAULT_PODCAST_DIR, now = new Date(), freeBytes = null,
  received = /** @type {ReturnType<typeof receivedDraft> | null} */ (null) } = {}) {
  const airDate = received?.airDate ?? targetAirDate(now)
  if (!airDate) return { status: 'NOT_DUE', checked_at: now.toISOString() }
  const target = received ? { episodeArg: received.episode, slotType: received.slotType, planned: false }
    : resolveTarget(podcastDir, airDate)
  const ownerAsks = []
  const codeIssues = []
  const notes = []
  let writer, config
  try { writer = recordingNotionWriter(podcastDir); config = readLocalConfiguration(podcastDir) }
  catch { writer = 'legacy'; config = {} }
  const candidateDueAt = `${airDate}T${CANDIDATE_DUE}:00+08:00`
  if (writer === 'claude-app' && !readJson(path.join(podcastDir, 'episode-registry.json'))?.episodes) {
    codeIssues.push(`episode-registry.json 讀不到或格式不對：無法判定 ${airDate} 是哪一集`)
  }
  const inputs = { ...config.recordingPreflight }
  if (received) inputs.candidateStatePath = received.statePath
  const app = writer === 'claude-app' ? appInputs(podcastDir, target, airDate, now >= new Date(candidateDueAt), inputs, ownerAsks, codeIssues, notes) : null

  // 1. 本人要回答的：這段期間有沒有新交易（build-cowork-brief 的 holdings_source 必備輸入）。
  const holdings = path.join(podcastDir, target.episodeArg, 'holdings-source.md')
  // 檔案存在不等於確認過：空檔或只有標題，一樣要問本人。
  const holdingsText = writer !== 'claude-app' && fs.existsSync(holdings) ? fs.readFileSync(holdings, 'utf8').replace(/^#.*$/gmu, '').trim() : ''
  if (writer !== 'claude-app' && Array.from(holdingsText.replace(/\s/gu, '')).length < 20) {
    ownerAsks.push(holdingsQuestion(podcastDir, target, airDate))
  }

  // 2. 盤後原料 cache 裡殘留的「查無資料」檔：新版讀到會自動重抓，這裡只列出來讓人知道。
  const cacheDir = path.join(podcastDir, '.cache/official')
  const recent = new Set([0, 1, 2, 3, 4, 5, 6, 7].map((days) => addDays(airDate, -days).replace(/-/gu, '')))
  const poisoned = fs.existsSync(cacheDir)
    ? fs.readdirSync(cacheDir).filter((name) => name.endsWith('.json') && [...recent].some((day) => name.includes(day)))
      .filter((name) => isOfficialNoDataResponse(readJson(path.join(cacheDir, name))))
    : []
  if (poisoned.length) notes.push(`官方 cache 有 ${poisoned.length} 份查無資料檔（平日的讀到會重抓，週末的照用）：${poisoned.slice(0, 5).join('、')}`)

  // 3. 週五：上一個週五預告、事件日在本集之後的事件——只能登記延後／待公布。
  if (writer !== 'claude-app' && target.slotType === 'fri') {
    const resolution = previousFriday(podcastDir, airDate, target)
    if (resolution.ambiguous) codeIssues.push(ambiguousPriorFridayMessage(resolution.ambiguous))
    const prior = resolution.prior?.episodeArg ?? null
    const registerFile = prior ? path.join(podcastDir, prior, 'event-forward-register.json') : null
    const register = registerFile ? readJson(registerFile) : null
    if (registerFile && !Array.isArray(register?.events)) {
      codeIssues.push(`${prior}/event-forward-register.json 讀不到或格式不對：下午事件開獎會卡住`)
    }
    const future = (register?.events ?? []).filter((event) => typeof event?.date === 'string' && event.date > airDate)
    if (future.length) notes.push(`${prior} 預告的 ${future.map((event) => `${event.event_id}（${event.date}）`).join('、')} 在本集之後：稿裡講「還沒到開獎日」，review 登記延後／待公布`)
  }

  // 4. 磁碟：圖卡 job 低於 5 GiB 就不叫模型。
  let free = freeBytes
  if (free === null) {
    try { const stat = fs.statfsSync(podcastDir); free = stat.bavail * stat.bsize } catch { free = null }
  }
  if (free !== null && free < MIN_FREE_BYTES) {
    codeIssues.push(`磁碟剩 ${(free / 1024 ** 3).toFixed(1)} GiB，低於 5 GiB：圖卡 job 會停在 WAITING_DISK_SPACE`)
  }

  const status = ownerAsks.length ? 'OWNER_INPUT_REQUIRED' : codeIssues.length ? 'CODE_ACTION_REQUIRED'
    : app?.candidate === 'NOT_RECEIVED' ? 'NOT_DUE' : 'READY'
  return {
    status,
    ...(status === 'NOT_DUE' ? { reason: 'CANDIDATE_NOT_DUE' } : {}),
    ...(app ? { candidate_due_at: candidateDueAt } : {}),
    episode: target.episodeArg,
    air_date: airDate,
    planned_episode: target.planned,
    writer,
    ...(app ? { app } : {}),
    owner_asks: ownerAsks,
    code_issues: codeIssues,
    notes,
    checked_at: now.toISOString(),
  }
}

// Read the received originals, not a serialization of the receipt or a diagnostic hash.
function receivedDraft(podcastDir, episode, revision, digest) {
  if (!/^ep[1-9]\d*$/u.test(episode) || !/^r(0|[1-9]\d*)$/u.test(revision)
    || !/^[a-f0-9]{64}$/u.test(digest)) throw Error('PREFLIGHT_ARGUMENTS_INVALID')
  const registry = readJson(path.join(podcastDir, 'episode-registry.json'))
  const entry = registry?.episodes?.[episode]
  if (registry?.active_episode !== episode || !/^\d{4}-\d{2}-\d{2}$/u.test(entry?.air_date)
    || recordingNotionWriter(podcastDir) !== 'claude-app') throw Error('PREFLIGHT_TARGET_INVALID')
  const root = path.join(podcastDir, 'data/drive-received', episode, revision)
  const raw = original(path.join(root, 'receipt.json'), [root])
  const receipt = JSON.parse(raw)
  const scripts = receipt.files.filter(row => row.name === 'broadcast-script.md')
  const statePath = path.join(podcastDir, 'data/drive-candidates', episode, revision, 'delivery-state.json')
  const state = JSON.parse(original(statePath, [path.dirname(statePath)]))
  if (receipt.episode !== episode || receipt.revision !== Number(revision.slice(1)) || receipt.complete !== true
    || scripts.length !== 1 || scripts[0].sha256 !== digest
    || state.episode !== episode || state.revision !== receipt.revision || state.complete !== true
    || state.status !== 'DELIVERED' || state.candidate_path !== path.dirname(statePath)
    || state.sources?.['broadcast-script.md']?.sha256 !== digest
    || sha256(original(path.join(root, 'broadcast-script.md'), [root])) !== digest
    || sha256(original(path.join(state.candidate_path, 'broadcast-script.md'), [state.candidate_path])) !== digest) {
    throw Error('PREFLIGHT_RECEIPT_MISMATCH')
  }
  return { episode, airDate: entry.air_date, slotType: entry.slot_type, statePath,
    checked: { episode, revision, script_sha256: digest, receipt_sha256: sha256(raw) } }
}

export async function runRecordingPreflight({ podcastDir = DEFAULT_PODCAST_DIR, now = new Date(), freeBytes = null,
  notify = /** @type {typeof notifyLaneResult | null} */ (notifyLaneResult), log = console.log,
  received = /** @type {ReturnType<typeof receivedDraft> | null} */ (null), reminder = false } = {}) {
  const result = inspectRecordingPreflight({ podcastDir, now, freeBytes, received })
  if (received) {
    if (result.writer !== 'claude-app' || result.app.candidate === 'STALE_CANDIDATE' || result.status === 'NOT_DUE') {
      throw Error('PREFLIGHT_TARGET_CHANGED')
    }
    result.checked_draft = { ...received.checked, checked_at: result.checked_at }
  }
  if (!received) log(JSON.stringify(result, null, 2))
  if (result.status === 'NOT_DUE') return 0
  if (!reminder || result.writer !== 'claude-app') {
    const dir = path.join(podcastDir, 'data/recording-preflight', result.episode)
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
    const temporary = path.join(dir, crypto.randomUUID() + '.tmp')
    fs.writeFileSync(temporary, JSON.stringify(result, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    fs.renameSync(temporary, path.join(dir, 'latest.json'))
  }
  if (notify) {
    const sent = await notify({ podcastDir, lane: 'preflight', result })
    if (!received) log(`notify: ${sent.action}`)
  }
  if (received) {
    await settleSecondaries()
    log(JSON.stringify({ status: result.status }))
  }
  return result.status === 'READY' ? 0 : 1
}

// Run once per timer even when the draft is not due or has already been checked.
/**
 * @typedef {ReturnType<typeof import('./lib/telegram-transport.mjs').telegramTransport>} TlsTransport
 * @param {{ podcastDir: string, now: Date, notify: typeof notifyLaneResult | null,
 *   log: (line: string) => void, env: NodeJS.ProcessEnv, runTls: typeof spawnSync,
 *   tlsTransport: TlsTransport | null }} options
 * @returns {Promise<number>}
 */
async function checkScheduledTls({ podcastDir, now, notify, log, env, runTls, tlsTransport }) {
  /** @type {{ stdout?: string, status?: number | null, signal?: string | null,
   *   error?: NodeJS.ErrnoException | { code: string } }} */
  let result
  /** @type {string[] | undefined} */
  let markers
  try {
    markers = readTlsCertMarkers()
    const python = resolvePinnedPython({ podcastDir, env, notify: false })
    const script = fileURLToPath(new URL('./check-pinned-python-tls.py', import.meta.url))
    result = runTls(python, ['-I', '-B', script, 'formal-root'], {
      encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL', env: { PATH: '/usr/bin:/bin' },
    })
  } catch (error) {
    result = { error: markers ? /** @type {NodeJS.ErrnoException} */ (error) : { code: 'TLS_CONFIG' } }
  }
  const lines = String(result.stdout ?? '').split(/\r?\n/u)
  const failed = lines.filter(line => line.includes('｜不通｜'))
  const certs = failed.filter(line => tlsCertHint(line, markers)).map(line => line.split('｜')[0]).sort()
  if (!certs.length) {
    if (result.error?.code === 'ETIMEDOUT' || (result.status === 1 && failed.length)) {
      log(`TLS 連不上：${failed.join('；') || '逾時'}`)
      return 0
    }
    if (result.status === 0 && lines.some(line => line.includes('｜通｜ok')) && !failed.length) return 0
  }
  // A reported certificate error means the probe ran. A launch/config error did not.
  const exitCode = certs.length ? 0 : 1
  const title = certs.length ? TLS_CERT_HINT : TLS_CHECK_FAILED
  const reason = result.error?.code ?? result.signal ?? `exit=${result.status ?? 'unknown'}`
  const body = certs.length ? certs.join('、') : (failed.join('；') || reason)
  log(`TLS ${title} ${body}`)
  if (!notify) return exitCode
  try {
    const sent = await sendOpsAlert({ podcastDir, title, body, env, now, transport: tlsTransport,
      once: true, dedupBody: `${taipeiDate(now)} ${body}` })
    log(`TLS notify: ${sent.action}`)
  } catch {
    log('TLS notify: send_failed')
  }
  return exitCode
}

export async function runRecordingPreflightCli({ argv = process.argv.slice(2), podcastDir = DEFAULT_PODCAST_DIR,
  notify = /** @type {typeof notifyLaneResult | null} */ (notifyLaneResult), now = new Date(), log = console.log,
  env = process.env, runTls = spawnSync, tlsTransport = /** @type {TlsTransport | null} */ (null) } = {}) {
  if (argv.includes('--no-notify')) {
    notify = null
    argv = argv.filter(arg => arg !== '--no-notify')
  }
  if (argv[0] === '--received') {
    const received = receivedDraft(podcastDir, argv[1], argv[2], argv[3])
    // The receive tick only needs a status. Never copy personal questions into its log.
    return runRecordingPreflight({ podcastDir, now, notify, received, log })
  }
  const tlsExit = await checkScheduledTls({ podcastDir, now, notify, log, env, runTls, tlsTransport })
  // Timers must neither recheck a received draft nor overwrite its evidence.
  const airDate = targetAirDate(now)
  let delivered = null
  const episode = airDate && resolveTarget(podcastDir, airDate).episodeArg
  try {
    if (episode && recordingNotionWriter(podcastDir) === 'claude-app') delivered = latestCandidateState(podcastDir, episode)
  } catch { /* Let the existing inspection report a damaged candidate. */ }
  if (delivered) {
    const revision = path.basename(path.dirname(delivered))
    const result = readJson(path.join(podcastDir, 'data/recording-preflight', episode, 'latest.json'))
    const checked = result?.checked_draft
    const digest = readJson(delivered)?.sources?.['broadcast-script.md']?.sha256
    const done = result?.episode === episode && checked?.episode === episode && checked.revision === revision
      && /^[a-f0-9]{64}$/u.test(digest) && checked.script_sha256 === digest
      && /^[a-f0-9]{64}$/u.test(checked.receipt_sha256) && checked.checked_at && checked.checked_at === result.checked_at
      && ['READY', 'CODE_ACTION_REQUIRED', 'OWNER_INPUT_REQUIRED'].includes(result.status)
    const message = done ? `${episode} ${revision} 錄前檢查已有結果（${result.status}）`
      : `${episode} ${revision} 收到了但錄前檢查還沒有結果`
    log(JSON.stringify({ episode, status: 'REMINDER', message }))
    return tlsExit
  }
  const reminderExit = await runRecordingPreflight({ podcastDir, now, notify, log, reminder: true })
  return reminderExit || tlsExit
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await runRecordingPreflightCli()
}
