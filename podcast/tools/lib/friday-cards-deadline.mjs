import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { sendOpsAlert, OPS_STATE_REL } from '../send-ops-alert.mjs'

export const FRIDAY_CARD_ROLES = Object.freeze(['friday_carousel', 'weekly_taiwan_watch', 'weekly_event_review'])
const DONE = new Set(['CARDS_VERIFIED', 'ALREADY_VERIFIED'])
const SEMANTICS = 'transport_accepted_not_read'
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'))
const dateParts = now => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric',
  month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value]))

export function fridayDeadlineTarget(podcastDir, now = new Date()) {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw Error('FRIDAY_DEADLINE_INVALID_TIME')
  const p = dateParts(now), date = `${p.year}-${p.month}-${p.day}`
  if (p.weekday !== 'Fri' || date < '2026-10-23') return null
  const registry = read(path.join(podcastDir, 'episode-registry.json'))
  // 當日集數獨立於 active pointer、錄音事實與 author transaction。
  const matches = Object.entries(registry.episodes ?? {}).filter(([, e]) => e.air_date === date && e.slot_type === 'fri')
  if (matches.length !== 1 || !/^ep[1-9]\d*$/u.test(matches[0][0])) throw Error('FRIDAY_DEADLINE_TARGET_INVALID')
  return { episode: matches[0][0], air_date: date, display_date: `${date}(${p.weekday})`, minute: Number(p.hour) * 60 + Number(p.minute) }
}

function verified(snapshot, target) {
  return snapshot?.episode === target.episode && snapshot.air_date === target.air_date && DONE.has(snapshot.status) && snapshot.formal === true &&
    Array.isArray(snapshot.groups) && snapshot.groups.length === FRIDAY_CARD_ROLES.length &&
    FRIDAY_CARD_ROLES.every(role => {
      const hits = snapshot.groups.filter(g => g.role === role)
      return hits.length === 1 && hits[0].formal === true && hits[0].verified === true && (DONE.has(hits[0].status) || (role === 'friday_carousel' && hits[0].status === 'RESEARCH_CARD_SCOPE_VERIFIED')) &&
        Array.isArray(hits[0].missing) && hits[0].missing.length === 0
    })
}
const short = (value, max) => { const text = String(value ?? ''); return text.length > max ? `${text.slice(0, max)}…` : text }
function details(snapshot, target) {
  if (snapshot?.episode !== target.episode || snapshot?.air_date !== target.air_date) return ['缺件：當集圖卡 status 不可驗；步驟：唯讀核對三組當版 gate；owner：Code（圖卡）']
  return FRIDAY_CARD_ROLES.map(role => {
    const g = Array.isArray(snapshot.groups) ? snapshot.groups.find(x => x.role === role) : null
    const missing = Array.isArray(g?.missing) && g.missing.length ? g.missing.slice(0, 3).map(x => short(x, 120)).join('、') + (g.missing.length > 3 ? `（另${g.missing.length - 3}項，見status原件）` : '') : '正式 verified 證據未齊'
    return `${role}｜${short(g?.status ?? 'STATUS_UNAVAILABLE', 64)}｜缺件：${missing}；步驟：${short(g?.step ?? '核對當版三組來源與 gate', 140)}；owner：${short(g?.owner ?? 'Code（圖卡）', 80)}`
  })
}
function claim(dir, run) {
  const lock = path.join(dir, 'deadline.lock')
  const fd = fs.openSync(lock, fs.constants.O_CREAT | fs.constants.O_RDWR | fs.constants.O_NOFOLLOW, 0o600)
  if (!fs.fstatSync(fd).isFile()) { fs.closeSync(fd); throw Error('FRIDAY_DEADLINE_LOCK_INVALID') }
  const darwin = process.platform === 'darwin'
  const result = run(darwin ? '/usr/bin/lockf' : '/usr/bin/flock', darwin ? ['-s', '-t', '0', '9'] : ['-n', '9'],
    { stdio: ['ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', 'ignore', fd] })
  if (result.status === 0) return fd
  fs.closeSync(fd)
  if (result.status === (darwin ? 75 : 1)) return null
  throw Error('FRIDAY_DEADLINE_LOCK_FAILED')
}

// sendOpsAlert 的 action/exit 不能證明送出，必須讀到同 payload 的原 Telegram 接受紀錄。
function acceptedReceipt(podcastDir, message, sent, now) {
  const key = crypto.createHash('sha256').update(`${message.title}\n${message.body}`).digest('hex').slice(0, 16)
  if (!['notified', 'deduped'].includes(sent?.action) || sent.key !== key) return null
  try {
    const record = read(path.join(podcastDir, OPS_STATE_REL, `${key}.json`))
    const at = Date.parse(record.at), age = now.getTime() - at
    return record.key === `ops-alert:${key}` && record.channel === 'telegram' && record.outcome === 'sent' &&
      record.title === message.title && record.semantics === SEMANTICS && Number.isFinite(age) && age >= 0 && age < 60 * 60_000
      ? { key: record.key, channel: record.channel, outcome: record.outcome, at: record.at, semantics: record.semantics } : null
  } catch { return null }
}

function priorAccepted(podcastDir, prior, title) {
  const receipt = prior?.telegram_receipt
  if (prior?.outcome !== 'sent' || prior.title !== title || receipt?.channel !== 'telegram' || receipt.outcome !== 'sent' ||
    receipt.semantics !== SEMANTICS || !/^ops-alert:[a-f0-9]{16}$/u.test(receipt.key ?? '') || !Number.isFinite(Date.parse(receipt.at))) return false
  if (prior.message?.title !== title || typeof prior.message.body !== 'string') return false
  const payloadKey = crypto.createHash('sha256').update(`${title}\n${prior.message.body}`).digest('hex').slice(0, 16)
  if (receipt.key !== `ops-alert:${payloadKey}`) return false
  try {
    const original = read(path.join(podcastDir, OPS_STATE_REL, `${receipt.key.slice('ops-alert:'.length)}.json`))
    return original.key === receipt.key && original.title === title && original.outcome === 'sent' && original.channel === 'telegram' &&
      original.at === receipt.at && original.semantics === SEMANTICS
  } catch { return false }
}

// inspect 必須唯讀，正常入口用另一個 process 執行 --check；不與長產製同步呼叫。
// stateDir 只供隔離重播；正式呼叫使用預設 data/friday-cards-deadline。
export async function runFridayCardsDeadline({ podcastDir, now = new Date(), inspect, transport, env = process.env,
  stateDir = path.join(podcastDir, 'data/friday-cards-deadline'), sendAlert = sendOpsAlert, lockRun = spawnSync } = {}) {
  const target = fridayDeadlineTarget(podcastDir, now)
  if (!target || target.minute < 1260 || target.minute > 1430) return { status: 'NOT_DUE', alerts: [] }
  fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 })
  const fd = claim(stateDir, lockRun)
  if (fd === null) return { status: 'ALERT_BUSY', episode: target.episode, alerts: [] }
  try {
    const outboxOnly = target.minute > 1330
    let snapshot = null
    if (!outboxOnly) {
      try { snapshot = await inspect({ podcastDir, episode: target.episode, now }) } catch { /* status不可驗仍須告警，不印原始exception */ }
    }
    const complete = verified(snapshot, target)
    const alerts = []
    for (const hour of [21, 22].filter(h => target.minute >= h * 60)) {
      const key = `${target.episode}-${target.air_date}-${hour}`
      const file = path.join(stateDir, `${key}.json`)
      let prior = null, corruptOriginal = null
      try { prior = read(file) } catch (error) {
        if (error.code !== 'ENOENT') {
          // A damaged durable event is evidence of an earlier checkpoint. Keep
          // its exact bytes before replacing state and report that loss even
          // during the drain window, when new deadline events are prohibited.
          const bytes = fs.readFileSync(file)
          const fingerprint = crypto.createHash('sha256').update(bytes).digest('hex')
          const archived = path.join(stateDir, `${key}.corrupt-${fingerprint}.json`)
          try { fs.writeFileSync(archived, bytes, { flag: 'wx', mode: 0o600 }) }
          catch (saved) { if (saved.code !== 'EEXIST' || !fs.readFileSync(archived).equals(bytes)) throw saved }
          corruptOriginal = { path: path.relative(podcastDir, archived), sha256: fingerprint, bytes: bytes.length }
        }
      }
      const title = `韭菜之聲 ${target.episode.toUpperCase()} 圖卡 ${hour}:00${hour === 22 ? ' 最終缺件' : ' 未完成預警'}`
      if (prior?.key === key && priorAccepted(podcastDir, prior, title)) { alerts.push({ key, outcome: 'sent', action: 'deduped', telegram_receipt: prior.telegram_receipt, semantics: SEMANTICS }); continue }
      const pendingMessage = prior?.key === key && prior.outcome === 'failed' && prior.message?.title === title && typeof prior.message.body === 'string' ? prior.message : null
      if (!pendingMessage && !corruptOriginal && (outboxOnly || complete)) continue
      const recoveryBody = corruptOriginal ? [
        `${target.display_date} ${hour}:00 Asia/Taipei｜原待補送內容損毀，無法還原原缺件清單。`,
        `步驟：deadline outbox recovery；owner：Code（圖卡）；原件：${corruptOriginal.path}；SHA256：${corruptOriginal.sha256}`,
        '這則只回報待補送原件損毀，不表示原告警已送達或圖卡已完成。',
      ].join('\n') : null
      const body = pendingMessage?.body ?? recoveryBody ?? [`${target.display_date} ${hour}:00 Asia/Taipei｜三組圖卡尚未全部正式 verified`,
        ...details(snapshot, target), hour === 21 ? '下一步：各 owner 依原件補齊並驗收，22:00 截止。' : '下一步：期限已到，保留缺件與原件；不放寬逐數字、雙審或1080/240實看 gate。'].join('\n')
      let sent
      try { sent = await sendAlert({ podcastDir, title, body, env, now, transport }) } catch { sent = { action: 'send_failed' } }
      const receipt = acceptedReceipt(podcastDir, { title, body }, sent, now)
      const outcome = receipt ? 'sent' : 'failed'
      const record = { key, title, message: { title, body },
        ...(corruptOriginal ? { recovery: 'corrupt-outbox', corrupt_original: corruptOriginal } : prior?.recovery === 'corrupt-outbox' ? { recovery: prior.recovery, corrupt_original: prior.corrupt_original } : {}), episode: target.episode, air_date: target.air_date, display_date: target.display_date, checkpoint: `${hour}:00`,
        outcome, pending: outcome !== 'sent', telegram_receipt: receipt, transport_action: ['notified', 'deduped', 'send_failed', 'claimed_elsewhere', 'disabled', 'no_channel', 'config_invalid'].includes(sent?.action) ? sent.action : 'send_failed', action: outcome === 'sent' ? sent.action : 'send_failed', semantics: SEMANTICS, at: now.toISOString(),
        attempts: (Number.isSafeInteger(prior?.attempts) ? prior.attempts : 0) + 1 }
      const tmp = `${file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(record, null, 2) + '\n', { mode: 0o600 })
      fs.renameSync(tmp, file)
      alerts.push(record)
    }
    return { status: outboxOnly ? (alerts.length ? 'ALERT_OUTBOX_DRAIN' : 'NOT_DUE') : complete ? 'CARDS_VERIFIED' : 'CARDS_INCOMPLETE', episode: target.episode, formal: complete, alerts }
  } finally { fs.closeSync(fd) }
}
