#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { loadEpisodeContract } from './lib/episode-contract.mjs'
import { sweepStaleTemps } from './lib/stale-temp.mjs'
import { resolveTrackingUniverseSource, WORKSPACE_TRACKING_SOURCE_PATH } from './sync-tracking-universe.mjs'
import { freezeRaw, postcloseTransportKind } from './lib/market-fetch.mjs'
import { recordPostcloseStepResult } from './lib/postclose-step-result.mjs'
import { TWSE_FLOW_ESTIMATE_WARNING_SUFFIX } from './lib/twse-flow-estimate-basis.mjs'
import {
  assertLateStartWindow,
  buildLateStartIntake,
  buildPostcloseDelta,
  buildPrecloseIntake,
  dateLabel,
  eventIntersects,
  lateStartRecordingSessionCandidates,
  parseMopsConferenceHtml,
  parseTrackingUniverse,
  postcloseConferenceWindowStart,
  resolveLateStartMarketBaseline,
  sha256Bytes,
} from './lib/editorial-intake.mjs'

const THIS_FILE = fileURLToPath(import.meta.url)
const PODCAST_DIR = path.resolve(path.dirname(THIS_FILE), '..')
const MOPS_URL = 'https://mopsov.twse.com.tw/mops/web/ajax_t100sb02_1'
const MOPS_REFERER = 'https://mopsov.twse.com.tw/mops/web/t100sb02_1'

function usage() {
  return [
    '用法：node tools/collect-editorial-intake.mjs --episode ep<N>|auto --phase preclose|postclose|late-start',
    '      --week YYYY-MM-DD --baseline YYYY-MM-DD [--podcast-dir path]',
    '',
    'preclose 於收盤前建立廣泛候選底；postclose 只寫相對 preclose 的 delta；',
    'late-start 給已錯過收盤前窗的集數，於 air date 15:01（Asia/Taipei）後建立錄音優先候選底，',
    '不等當日收盤表，並明示事前性、delta 與 air-date market session 的缺口。',
  ].join('\n')
}

function parseArgs(argv) {
  const options = { podcastDir: PODCAST_DIR }
  const valueFlags = new Set(['--episode', '--phase', '--week', '--baseline', '--podcast-dir'])
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (!valueFlags.has(flag) || !argv[index + 1]) throw new Error(usage())
    const value = argv[++index]
    if (flag === '--episode') options.episodeArg = value
    if (flag === '--phase') options.phase = value
    if (flag === '--week') options.week = value
    if (flag === '--baseline') options.baseline = value
    if (flag === '--podcast-dir') options.podcastDir = path.resolve(value)
  }
  if (!options.episodeArg || !['preclose', 'postclose', 'late-start'].includes(options.phase)) throw new Error(usage())
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(String(options.week ?? ''))) throw new Error(`--week 不合法\n${usage()}`)
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(String(options.baseline ?? ''))) throw new Error(`--baseline 不合法\n${usage()}`)
  return options
}

function taipeiTimestamp(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now).filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}+08:00`
}

function sha256File(file) {
  return sha256Bytes(fs.readFileSync(file))
}

function relativePosix(root, file) {
  const rel = path.relative(root, file)
  if (!rel || path.isAbsolute(rel) || rel === '..' || rel.startsWith(`..${path.sep}`)) {
    throw new Error(`source snapshot 跳出 podcast repo：${file}`)
  }
  return rel.split(path.sep).join('/')
}

function receipt(root, file, extra = {}) {
  return { path: relativePosix(root, file), sha256: sha256File(file), ...extra }
}

function runNode(podcastDir, args, { allow = [0] } = {}) {
  const child = spawnSync(process.execPath, args, {
    cwd: podcastDir,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  process.stdout.write(child.stdout ?? '')
  process.stderr.write(child.stderr ?? '')
  if (child.error || !allow.includes(child.status)) {
    if (args[0] === 'tools/collect-market-pack.mjs' || args[0] === 'tools/check-market-pack.mjs') {
      recordPostcloseStepResult({ sources: ['MARKET'] })
      console.error('POSTCLOSE_SOURCE MARKET')
    } else if (args[0] === 'tools/collect-sector-board.mjs' || args[0] === 'tools/check-sector-board.mjs') {
      recordPostcloseStepResult({ sources: ['SECTOR'] })
      console.error('POSTCLOSE_SOURCE SECTOR')
    }
    if (args[0] === 'tools/check-market-pack.mjs' || args[0] === 'tools/check-sector-board.mjs') {
      let kind = 'CHECK_FAILED'
      const audit = args.indexOf('--audit-out')
      if (audit !== -1 && fs.existsSync(args[audit + 1])) {
        const { status } = JSON.parse(fs.readFileSync(args[audit + 1], 'utf8'))
        if (['DATA_CONFLICT', 'DATA_CONFLICT_HARD'].includes(status)) kind = 'DATA_CONFLICT'
      }
      recordPostcloseStepResult({ failures: [{ emitter: 'POSTCLOSE_FAILURE', code: kind }] })
      console.error(`POSTCLOSE_FAILURE ${kind}`)
    }
    throw new Error(`${path.basename(args[0])} exit ${String(child.status)}${child.error ? `：${child.error.message}` : ''}`)
  }
  return child.status
}

// check-market-pack 對分層 as-of 仍回 exit 0，所以 receipt 不能用 exit code
// 猜 provenance。這個標籤必須從已通過 checker 的 pack payload 本身投影。
function baseMarketPackReceiptValidation(pack, { passLabel, airDate }) {
  const layered = pack?.extensions?.recording_freshness?.is_fallback === true
  const airDateExcluded = airDate !== null
    && pack?.extensions?.recording_freshness?.price_as_of < airDate
  if (airDateExcluded && layered) return 'REVIEW_REQUIRED_FROZEN_AS_OF_AND_LAYERED_INSTITUTIONAL_AS_OF'
  if (airDateExcluded) return 'REVIEW_REQUIRED_FROZEN_AS_OF'
  if (layered) return 'REVIEW_REQUIRED_LAYERED_AS_OF'
  return passLabel
}

// JP-104：checker 判出的 TWSE 估算口徑警示也要投影到 receipt 標籤，
// 不能只靠 exit 0 讓下游以為 TWSE 法人金額兩源都在容忍內。
export function marketPackReceiptValidation(pack, { passLabel, airDate = null, checkAudit = null }) {
  const base = baseMarketPackReceiptValidation(pack, { passLabel, airDate })
  return checkAudit?.flow_estimate_warnings?.length ? `${base}${TWSE_FLOW_ESTIMATE_WARNING_SUFFIX}` : base
}

// 跑 recording checker 並讀回它的機讀判定。audit 必須是這一份 pack 的、而且是放行狀態；
// 沒有警示時刪掉 audit，正常路徑的 sources 目錄與 receipt 跟以前完全一樣。
function checkRecordingMarketPack(podcastDir, packDraft, auditPath) {
  runNode(podcastDir, [
    'tools/check-market-pack.mjs',
    '--pack', packDraft,
    '--profile', 'recording',
    '--audit-out', auditPath,
  ])
  const audit = JSON.parse(fs.readFileSync(auditPath, 'utf8'))
  if (audit?.schema_version !== 'market-pack-check-audit/v1' || audit.passed !== true) {
    throw new Error(`check-market-pack audit 不是放行狀態：${String(audit?.status)}`)
  }
  if (audit.pack?.sha256 !== sha256File(packDraft)) {
    throw new Error('check-market-pack audit 的 pack SHA 與本輪 pack 不符')
  }
  if (!Array.isArray(audit.flow_estimate_warnings)) {
    throw new Error('check-market-pack audit 缺 flow_estimate_warnings')
  }
  if (!audit.flow_estimate_warnings.length) {
    fs.unlinkSync(auditPath)
    return { audit, auditPath: null }
  }
  return { audit, auditPath }
}

// receipt 內只放稿件／下游判斷需要的欄位；完整證據（raw SHA、價格區間、重算值）在 check_audit 原件。
export function marketPackCheckReceiptFields(checkAudit, checkAuditReceipt) {
  if (!checkAudit?.flow_estimate_warnings?.length) return {}
  return {
    twse_flow_dual_source_consistent: false,
    flow_estimate_warnings: checkAudit.flow_estimate_warnings.map((warning) => ({
      code: warning.code,
      date: warning.date,
      market: warning.market,
      actor_leg: warning.actor_leg,
      bfi_ntd: warning.bfi_ntd,
      t86_vwap_ntd: warning.t86_vwap_ntd,
      diff_ntd: warning.diff_ntd,
      tolerance_ntd: warning.tolerance_ntd,
      adopted_source: warning.adopted_source,
      adopted_ntd: warning.adopted_ntd,
    })),
    check_audit: checkAuditReceipt,
  }
}

function monthKeys(startDate, endDate) {
  const output = []
  let cursor = new Date(`${startDate.slice(0, 7)}-01T00:00:00Z`)
  const end = new Date(`${endDate.slice(0, 7)}-01T00:00:00Z`)
  while (cursor <= end) {
    output.push({ year: cursor.getUTCFullYear(), month: cursor.getUTCMonth() + 1 })
    cursor.setUTCMonth(cursor.getUTCMonth() + 1)
  }
  return output
}

function isEmptyMopsMonth(html) {
  // 官網空月份沒有表格，且 </body></html> 會出現在 div01 的結尾之前。
  const page = html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>/giu, '')
  if (/<(?:tr|td)\b/iu.test(page) || !/<title>\s*公開資訊觀測站\s*<\/title>/iu.test(page)) return false
  const content = page.match(/<div\b[^>]*\sid=["']div01["'][^>]*>([\s\S]*?)<\/div>/iu)?.[1]
  return /<font\b[^>]*\scolor=["']red["'][^>]*>\s*查無資料\s*<\/font>/iu.test(content ?? '')
    && /^公開資訊觀測站\s*查無資料$/u.test(page.replace(/<[^>]+>/gu, '').trim())
}

async function fetchMopsMonth({ market, year, month }) {
  const body = new URLSearchParams({
    encodeURIComponent: '1',
    step: '1',
    firstin: 'ture',
    off: '1',
    TYPEK: market,
    year: String(year - 1911),
    month: String(month).padStart(2, '0'),
    co_id: '',
  })
  let lastError
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch(MOPS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Referer: MOPS_REFERER,
          'User-Agent': 'Mozilla/5.0 (jiucai-podcast-editorial-intake; official-data)',
        },
        body,
        signal: AbortSignal.timeout(90_000),
      })
      if (!response.ok) throw Object.assign(new Error(`MOPS ${market} ${year}-${month} HTTP ${response.status}`),
        { status: response.status })
      const html = await response.text()
      if (!/<table\b[^>]*id=["']myTable["']/iu.test(html)) {
        if (isEmptyMopsMonth(html)) return { html, events: [] }
        throw new Error(`MOPS ${market} ${year}-${month} 沒有 myTable，可能回錯頁`)
      }
      return { html, events: parseMopsConferenceHtml(html, { market }) }
    } catch (error) {
      lastError = error
      if (process.env.JCV_POSTCLOSE_ATTEMPT) break
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1_500))
    }
  }
  if (process.env.JCV_POSTCLOSE_ATTEMPT) {
    recordPostcloseStepResult({ sources: ['MOPS'] })
    console.error('POSTCLOSE_SOURCE MOPS')
  }
  throw lastError
}

async function collectMopsSnapshots({ stageDir, podcastDir, weekStart, airDate }) {
  const allEvents = []
  const snapshots = []
  for (const { year, month } of monthKeys(weekStart, airDate)) {
    for (const market of ['sii', 'otc']) {
      const key = `${market}-${year}${String(month).padStart(2, '0')}`
      const result = await fetchMopsMonth({ market, year, month })
      const htmlFile = path.join(stageDir, `mops-conferences-${key}.html`)
      const jsonFile = path.join(stageDir, `mops-conferences-${key}.json`)
      const htmlSha256 = sha256Bytes(result.html)
      const payload = {
        source: 'MOPS t100sb02_1',
        endpoint: MOPS_URL,
        market,
        year,
        month,
        fetched_at: taipeiTimestamp(),
        html_sha256: htmlSha256,
        raw_sha256: freezeRaw({ market, year, month, html_sha256: htmlSha256, events: result.events }),
        events: result.events,
      }
      fs.writeFileSync(htmlFile, result.html, { mode: 0o600 })
      fs.writeFileSync(jsonFile, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
      snapshots.push({ file: jsonFile, market, year_month: `${year}-${String(month).padStart(2, '0')}` })
      allEvents.push(...result.events)
      await new Promise((resolve) => setTimeout(resolve, 1_200))
    }
  }
  return {
    events: allEvents,
    receipts: snapshots.map((snapshot) => receipt(podcastDir, snapshot.file, {
      market: snapshot.market,
      year_month: snapshot.year_month,
    })),
  }
}

function preferredTranscript(podcastDir, episodeArg) {
  const dir = path.join(podcastDir, episodeArg)
  if (!fs.existsSync(dir)) return null
  const names = fs.readdirSync(dir)
  const candidates = [
    ...names.filter((name) => /逐字稿-標註版\.md$/u.test(name)),
    ...names.filter((name) => /^ep\d+-逐字稿\.md$/iu.test(name)),
    ...names.filter((name) => /逐字稿.*\.md$/u.test(name)),
    ...names.filter((name) => /逐字稿.*\.txt$/u.test(name)),
  ]
  const selected = candidates[0]
  return selected ? path.join(dir, selected) : null
}

// 寫稿背景參考：最近兩集＋最近一集同集型（週五集就是上一個週五）。只挑已上架的集數、依集號排序——拿的是逐字稿，
// 沒上架就沒有實錄，所以上一個週五還沒標 published 時會往前拿更早那集，role 照實標 previous_same_format。
// 這是跟「上一個週五」resolver 不同的契約，登記在 previous-friday-inventory.json 的 own_rule_lookups（R17 codebase-memory 盤點）。
export function priorContextReceipts({ podcastDir, contract }) {
  const registry = JSON.parse(fs.readFileSync(contract.sources.episodeRegistry.path, 'utf8'))
  const entries = Object.entries(registry.episodes)
    .filter(([episodeArg, value]) => (
      value.status === 'published' && Number(value.episode) < contract.episode && episodeArg !== contract.episodeArg
    ))
    .sort((a, b) => Number(b[1].episode) - Number(a[1].episode))
  const selected = []
  for (const [episodeArg] of entries.slice(0, 2)) selected.push({ episodeArg, role: 'previous_episode' })
  const sameSlot = entries.find(([, value]) => value.slot_type === contract.slotType)
  if (sameSlot) selected.push({ episodeArg: sameSlot[0], role: 'previous_same_format' })
  const seen = new Set()
  return selected.flatMap(({ episodeArg, role }) => {
    const file = preferredTranscript(podcastDir, episodeArg)
    if (!file || seen.has(file)) return []
    seen.add(file)
    return [{ role, episode: episodeArg.toUpperCase(), ...receipt(podcastDir, file) }]
  })
}

function trackingUniversePath(podcastDir) {
  return resolveTrackingUniverseSource(podcastDir)
}

function stageDirectory(episodeDir, phase) {
  const tmpRoot = path.join(episodeDir, '.editorial-intake-staging')
  fs.mkdirSync(tmpRoot, { recursive: true })
  return fs.mkdtempSync(path.join(tmpRoot, `${phase}-`))
}

function moveStage(stageDir, finalDir) {
  if (fs.existsSync(finalDir)) throw new Error(`source snapshot 已存在，不覆寫：${finalDir}`)
  fs.mkdirSync(path.dirname(finalDir), { recursive: true })
  fs.renameSync(stageDir, finalDir)
}

function rewriteReceiptPaths(receipts, stageDir, finalDir, podcastDir) {
  return receipts.map((item) => {
    const oldAbsolute = path.join(podcastDir, item.path)
    const finalAbsolute = path.join(finalDir, path.relative(stageDir, oldAbsolute))
    return { ...item, path: relativePosix(podcastDir, finalAbsolute) }
  })
}

function writeAtomicJson(file, payload) {
  if (fs.existsSync(file)) throw new Error(`canonical artifact 已存在，不覆寫：${file}`)
  const temporary = `${file}.tmp-${process.pid}`
  fs.writeFileSync(temporary, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
  fs.renameSync(temporary, file)
}

function preparedPrefix(output) {
  return `${path.basename(output)}.prepared-`
}

function preparedPath(output, stageDir) {
  return path.join(path.dirname(output), `${preparedPrefix(output)}${path.basename(stageDir)}`)
}

function stagedReceipt(root, stagedFile, finalFile, extra = {}) {
  return {
    ...receipt(root, stagedFile, extra),
    path: relativePosix(root, finalFile),
  }
}

export function prepareSnapshotCommit({ output, stageDir, payload }) {
  const prepared = preparedPath(output, stageDir)
  writeAtomicJson(prepared, payload)
  return prepared
}

function sameInode(left, right) {
  const a = fs.statSync(left)
  const b = fs.statSync(right)
  return a.dev === b.dev && a.ino === b.ino
}

export function publishPreparedCommit({ prepared, output }) {
  try {
    fs.linkSync(prepared, output)
  } catch (error) {
    if (error.code !== 'EEXIST' || !sameInode(prepared, output)) throw error
  }
  fs.unlinkSync(prepared)
  return output
}

export function recoverPreparedCommit(options) {
  const { episodeDir, phase, output } = options
  const episode = fs.lstatSync(episodeDir, { throwIfNoEntry: false })
  if (episode && !episode.isDirectory()) throw new Error(`集目錄不接受 symlink 或非目錄：${episodeDir}`)
  const result = resumePreparedCommit(options)
  // PLAYBOOK 也可直接執行，未必持有 post-close 的 producer.lock。
  const cutoff = Date.now() - 24 * 3600_000
  sweepStaleTemps([{
    dir: path.join(episodeDir, '.editorial-intake-staging'),
    pattern: new RegExp(`^${phase}-[A-Za-z0-9]{6}$`), directory: true,
    eligible: (file, stat) => stat.mtimeMs < cutoff && !fs.lstatSync(preparedPath(output, file), { throwIfNoEntry: false }),
  }])
  return result
}

function resumePreparedCommit({ episodeDir, phase, output, finalSources }) {
  const prefix = preparedPrefix(output)
  const preparedNames = fs.existsSync(episodeDir)
    ? fs.readdirSync(episodeDir).filter((name) => name.startsWith(prefix))
    : []

  if (fs.existsSync(output)) {
    if (!fs.existsSync(finalSources)) {
      throw new Error(`${phase} canonical artifact 已存在，但 source snapshot 缺失：${finalSources}`)
    }
    if (preparedNames.length > 1) {
      throw new Error(`${phase} 已完成卻殘留多個 prepared commit：${preparedNames.join('、')}`)
    }
    if (preparedNames.length === 1) {
      const prepared = path.join(episodeDir, preparedNames[0])
      if (!sameInode(prepared, output)) {
        throw new Error(`${phase} canonical 與殘留 prepared commit 不是同一筆 transaction`)
      }
      fs.unlinkSync(prepared)
      return 'recovered'
    }
    return 'complete'
  }
  if (preparedNames.length > 1) {
    throw new Error(`${phase} 有多個 prepared commit，拒絕猜測：${preparedNames.join('、')}`)
  }
  if (preparedNames.length === 0) {
    if (fs.existsSync(finalSources)) {
      throw new Error(`${phase} source snapshot 已存在，但 canonical artifact／prepared commit 缺失：${finalSources}`)
    }
    return 'clean'
  }

  const preparedName = preparedNames[0]
  const prepared = path.join(episodeDir, preparedName)
  const stageName = preparedName.slice(prefix.length)
  const stageDir = path.join(episodeDir, '.editorial-intake-staging', stageName)
  let payload
  try {
    payload = JSON.parse(fs.readFileSync(prepared, 'utf8'))
  } catch (error) {
    throw new Error(`${phase} prepared commit JSON 無法解析：${error.message}`)
  }
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(`${phase} prepared commit 根節點必須是 object`)
  }

  const stageExists = fs.existsSync(stageDir)
  const finalExists = fs.existsSync(finalSources)
  if (stageExists && finalExists) {
    throw new Error(`${phase} stage 與 final source snapshot 同時存在，拒絕猜測 transaction 狀態`)
  }
  if (!stageExists && !finalExists) {
    throw new Error(`${phase} prepared commit 找不到對應 stage 或 final source snapshot`)
  }
  if (stageExists) moveStage(stageDir, finalSources)
  publishPreparedCommit({ prepared, output })
  return 'recovered'
}

export function commitPreparedSnapshot({ output, finalSources, stageDir, payload }) {
  const prepared = prepareSnapshotCommit({ output, stageDir, payload })
  try {
    moveStage(stageDir, finalSources)
  } catch (error) {
    if (fs.existsSync(prepared)) fs.unlinkSync(prepared)
    throw error
  }
  publishPreparedCommit({ prepared, output })
  return output
}

async function collectPreclose({ podcastDir, contract, week, baseline }) {
  const episodeDir = path.join(podcastDir, contract.episodeArg)
  const output = path.join(episodeDir, 'editorial-intake.preclose.json')
  const finalSources = path.join(episodeDir, 'editorial-intake-sources', 'preclose')
  fs.mkdirSync(episodeDir, { recursive: true })
  const existing = recoverPreparedCommit({ episodeDir, phase: 'preclose', output, finalSources })
  if (existing === 'complete') {
    console.log(`ALREADY_EXISTS ${relativePosix(podcastDir, output)}`)
    return output
  }
  if (existing === 'recovered') {
    console.log(`RECOVERED_PRE_CLOSE_INTAKE ${relativePosix(podcastDir, output)}`)
    return output
  }
  const stage = stageDirectory(episodeDir, 'preclose')
  runNode(podcastDir, [
    'tools/collect-market-pack.mjs',
    '--episode', contract.episodeArg,
    '--week', week,
    '--baseline', baseline,
    '--recording',
    '--provisional',
    '--out', stage,
  ])
  const packDraft = path.join(stage, 'recording-market-pack.draft.json')
  if (!fs.existsSync(packDraft)) throw new Error('preclose collector 沒有寫 provisional market pack')
  const pack = JSON.parse(fs.readFileSync(packDraft, 'utf8'))
  const packSnapshot = path.join(stage, 'market-pack.provisional.json')
  fs.renameSync(packDraft, packSnapshot)

  runNode(podcastDir, [
    'tools/collect-sector-board.mjs',
    '--episode', contract.episodeArg,
    '--baseline', pack.baseline_date,
    '--end', pack.as_of,
    '--market-pack', packSnapshot,
    '--out', stage,
  ])
  const boardDraft = path.join(stage, 'sector-board.draft.json')
  runNode(podcastDir, [
    'tools/check-sector-board.mjs',
    '--scan', boardDraft,
    '--market-pack', packSnapshot,
  ])
  const boardSnapshot = path.join(stage, 'sector-board.preclose.json')
  fs.renameSync(boardDraft, boardSnapshot)

  const mops = await collectMopsSnapshots({
    stageDir: stage,
    podcastDir,
    weekStart: week,
    airDate: contract.registry.air_date,
  })
  const trackingPath = trackingUniversePath(podcastDir)
  if (!fs.existsSync(trackingPath)) throw new Error(`找不到 tracking universe：${trackingPath}`)
  const trackingRaw = fs.readFileSync(trackingPath, 'utf8')
  const trackingSnapshot = path.join(stage, 'tracking-universe.snapshot.md')
  fs.writeFileSync(trackingSnapshot, trackingRaw, { mode: 0o600 })

  const stageMopsReceipts = mops.receipts
  const finalPack = path.join(finalSources, path.basename(packSnapshot))
  const finalBoard = path.join(finalSources, path.basename(boardSnapshot))
  const finalTracking = path.join(finalSources, path.basename(trackingSnapshot))
  const payload = buildPrecloseIntake({
    episode: contract.episodeArg.toUpperCase(),
    airDate: contract.registry.air_date,
    slotType: contract.slotType,
    capturedAt: taipeiTimestamp(),
    weekStart: week,
    marketPack: pack,
    marketPackReceipt: stagedReceipt(podcastDir, packSnapshot, finalPack, { validation: 'PROVISIONAL_PRE_CLOSE' }),
    sectorBoard: JSON.parse(fs.readFileSync(boardSnapshot, 'utf8')),
    sectorBoardReceipt: stagedReceipt(podcastDir, boardSnapshot, finalBoard, { validation: 'PASS_FULL_MARKET' }),
    conferenceEvents: mops.events,
    conferenceReceipts: rewriteReceiptPaths(stageMopsReceipts, stage, finalSources, podcastDir),
    trackingStocks: parseTrackingUniverse(trackingRaw),
    trackingReceipt: stagedReceipt(podcastDir, trackingSnapshot, finalTracking, {
      canonical_source: WORKSPACE_TRACKING_SOURCE_PATH,
    }),
    priorContext: priorContextReceipts({ podcastDir, contract }),
  })
  commitPreparedSnapshot({ output, finalSources, stageDir: stage, payload })
  console.log(`PRE_CLOSE_INTAKE_READY ${relativePosix(podcastDir, output)} candidates=${payload.coverage.candidate_union_count}`)
  return output
}

async function collectPostclose({ podcastDir, contract, week, baseline }) {
  const episodeDir = path.join(podcastDir, contract.episodeArg)
  const preclosePath = path.join(episodeDir, 'editorial-intake.preclose.json')
  const output = path.join(episodeDir, 'editorial-intake.postclose-delta.json')
  if (!fs.existsSync(preclosePath)) throw new Error('缺 editorial-intake.preclose.json；不得用盤後資料冒充盤前候選底')
  const finalSources = path.join(episodeDir, 'editorial-intake-sources', 'postclose')
  const existing = recoverPreparedCommit({ episodeDir, phase: 'postclose', output, finalSources })
  if (existing === 'complete') {
    console.log(`ALREADY_EXISTS ${relativePosix(podcastDir, output)}`)
    return output
  }
  if (existing === 'recovered') {
    console.log(`RECOVERED_POST_CLOSE_DELTA ${relativePosix(podcastDir, output)}`)
    return output
  }
  const preclose = JSON.parse(fs.readFileSync(preclosePath, 'utf8'))
  const stage = stageDirectory(episodeDir, 'postclose')
  runNode(podcastDir, [
    'tools/collect-market-pack.mjs',
    '--episode', contract.episodeArg,
    '--week', week,
    '--baseline', baseline,
    '--recording',
    '--out', stage,
  ])
  const packDraft = path.join(stage, 'recording-market-pack.draft.json')
  const packCheck = checkRecordingMarketPack(podcastDir, packDraft, path.join(stage, 'market-pack.postclose.check-audit.json'))
  const pack = JSON.parse(fs.readFileSync(packDraft, 'utf8'))
  const packSnapshot = path.join(stage, 'market-pack.postclose.json')
  fs.renameSync(packDraft, packSnapshot)

  runNode(podcastDir, [
    'tools/collect-sector-board.mjs',
    '--episode', contract.episodeArg,
    '--baseline', pack.baseline_date,
    '--end', pack.as_of,
    '--market-pack', packSnapshot,
    '--out', stage,
  ])
  const boardDraft = path.join(stage, 'sector-board.draft.json')
  runNode(podcastDir, [
    'tools/check-sector-board.mjs',
    '--scan', boardDraft,
    '--market-pack', packSnapshot,
  ])
  const boardSnapshot = path.join(stage, 'sector-board.postclose.json')
  fs.renameSync(boardDraft, boardSnapshot)
  const conferenceWeekStart = postcloseConferenceWindowStart(preclose, week)
  const mops = await collectMopsSnapshots({
    stageDir: stage,
    podcastDir,
    weekStart: conferenceWeekStart,
    airDate: contract.registry.air_date,
  })

  const stageMopsReceipts = mops.receipts
  const finalPack = path.join(finalSources, path.basename(packSnapshot))
  const finalBoard = path.join(finalSources, path.basename(boardSnapshot))
  const currentEvents = mops.events.filter((event) => eventIntersects(event, conferenceWeekStart, contract.registry.air_date))
  const payload = buildPostcloseDelta({
    preclose,
    precloseReceipt: receipt(podcastDir, preclosePath),
    builtAt: taipeiTimestamp(),
    currentMarketPack: pack,
    currentMarketPackReceipt: stagedReceipt(podcastDir, packSnapshot, finalPack, {
      validation: marketPackReceiptValidation(pack, {
        passLabel: 'PASS',
        airDate: contract.registry.air_date,
        checkAudit: packCheck.audit,
      }),
      ...marketPackCheckReceiptFields(
        packCheck.audit,
        packCheck.auditPath && stagedReceipt(
          podcastDir,
          packCheck.auditPath,
          path.join(finalSources, path.basename(packCheck.auditPath)),
        ),
      ),
    }),
    currentSectorBoard: JSON.parse(fs.readFileSync(boardSnapshot, 'utf8')),
    currentSectorBoardReceipt: stagedReceipt(podcastDir, boardSnapshot, finalBoard, { validation: 'PASS_FULL_MARKET' }),
    currentConferenceEvents: currentEvents,
    currentConferenceReceipts: rewriteReceiptPaths(stageMopsReceipts, stage, finalSources, podcastDir),
  })
  commitPreparedSnapshot({ output, finalSources, stageDir: stage, payload })
  console.log(`POST_CLOSE_DELTA_READY ${relativePosix(podcastDir, output)} rechecks=${payload.required_rechecks.length}`)
  return output
}

async function collectLateStart({ podcastDir, contract, week, baseline }) {
  const episodeDir = path.join(podcastDir, contract.episodeArg)
  const airDate = contract.registry.air_date
  const preclosePath = path.join(episodeDir, 'editorial-intake.preclose.json')
  const postclosePath = path.join(episodeDir, 'editorial-intake.postclose-delta.json')
  const output = path.join(episodeDir, 'editorial-intake.late-start.json')
  const finalSources = path.join(episodeDir, 'editorial-intake-sources', 'late-start')

  // 有盤前底就不准改走 late-start：那是把已存在的事前候選母體換成含後見之明的一份，
  // 再宣稱同一件事。要當日 delta 請跑 --phase postclose。
  if (fs.existsSync(preclosePath)) {
    throw new Error(`已有 ${relativePosix(podcastDir, preclosePath)}；late-start 只給錯過收盤前窗的集數，要當日 delta 請跑 --phase postclose`)
  }
  if (fs.existsSync(postclosePath)) {
    throw new Error(`已有 ${relativePosix(podcastDir, postclosePath)}；postclose delta 只能建立在 preclose 之上，與 late-start 互斥`)
  }
  // 先卡窗再抓資料：15:01 前就該直接退，不必先跑幾分鐘 MOPS 才發現不能用。
  // build 時會用真 captured_at 再驗一次，這裡只是省掉白工。
  assertLateStartWindow({ airDate, capturedAt: taipeiTimestamp() })

  fs.mkdirSync(episodeDir, { recursive: true })
  const existing = recoverPreparedCommit({ episodeDir, phase: 'late-start', output, finalSources })
  if (existing === 'complete') {
    console.log(`ALREADY_EXISTS ${relativePosix(podcastDir, output)}`)
    return output
  }
  if (existing === 'recovered') {
    console.log(`RECOVERED_LATE_START_INTAKE ${relativePosix(podcastDir, output)}`)
    return output
  }

  const stage = stageDirectory(episodeDir, 'late-start')
  // 15:01 不等當日 TPEx highlight／TWSE T86 等非同步定稿表。
  // 只請求 air_date 之前的本週日曆日；collector 會排除休市日，
  // 所以 previous session 來自真實 completed sessions，不是對 air_date 減一天。
  const recordingSessions = lateStartRecordingSessionCandidates(week, airDate)
  const recordingBaseline = resolveLateStartMarketBaseline(recordingSessions, airDate, baseline)
  runNode(podcastDir, [
    'tools/collect-market-pack.mjs',
    '--episode', contract.episodeArg,
    '--sessions', recordingSessions.join(','),
    '--baseline', recordingBaseline,
    '--recording',
    '--out', stage,
  ])
  const packDraft = path.join(stage, 'recording-market-pack.draft.json')
  if (!fs.existsSync(packDraft)) throw new Error('late-start collector 沒有寫 market pack')
  const packCheck = checkRecordingMarketPack(podcastDir, packDraft, path.join(stage, 'market-pack.late-start.check-audit.json'))
  const pack = JSON.parse(fs.readFileSync(packDraft, 'utf8'))
  const packSnapshot = path.join(stage, 'market-pack.late-start.json')
  fs.renameSync(packDraft, packSnapshot)

  runNode(podcastDir, [
    'tools/collect-sector-board.mjs',
    '--episode', contract.episodeArg,
    '--baseline', pack.baseline_date,
    '--end', pack.as_of,
    '--market-pack', packSnapshot,
    '--out', stage,
  ])
  const boardDraft = path.join(stage, 'sector-board.draft.json')
  runNode(podcastDir, [
    'tools/check-sector-board.mjs',
    '--scan', boardDraft,
    '--market-pack', packSnapshot,
  ])
  const boardSnapshot = path.join(stage, 'sector-board.late-start.json')
  fs.renameSync(boardDraft, boardSnapshot)

  const mops = await collectMopsSnapshots({
    stageDir: stage,
    podcastDir,
    weekStart: week,
    airDate,
  })
  const trackingPath = trackingUniversePath(podcastDir)
  if (!fs.existsSync(trackingPath)) throw new Error(`找不到 tracking universe：${trackingPath}`)
  const trackingRaw = fs.readFileSync(trackingPath, 'utf8')
  const trackingSnapshot = path.join(stage, 'tracking-universe.snapshot.md')
  fs.writeFileSync(trackingSnapshot, trackingRaw, { mode: 0o600 })

  const finalPack = path.join(finalSources, path.basename(packSnapshot))
  const finalBoard = path.join(finalSources, path.basename(boardSnapshot))
  const finalTracking = path.join(finalSources, path.basename(trackingSnapshot))
  const payload = buildLateStartIntake({
    episode: contract.episodeArg.toUpperCase(),
    airDate,
    slotType: contract.slotType,
    capturedAt: taipeiTimestamp(),
    weekStart: week,
    marketPack: pack,
    marketPackReceipt: stagedReceipt(podcastDir, packSnapshot, finalPack, {
      // 這個標籤來自 pack payload，不是 exit code。check-market-pack 的分層 as-of
      // 只印在 stdout 而仍然 exit 0，用 exit code 推導永遠推不出 REVIEW_REQUIRED。
      validation: marketPackReceiptValidation(pack, { passLabel: 'PASS_FULL_SESSION', airDate, checkAudit: packCheck.audit }),
      ...marketPackCheckReceiptFields(
        packCheck.audit,
        packCheck.auditPath && stagedReceipt(
          podcastDir,
          packCheck.auditPath,
          path.join(finalSources, path.basename(packCheck.auditPath)),
        ),
      ),
    }),
    sectorBoard: JSON.parse(fs.readFileSync(boardSnapshot, 'utf8')),
    sectorBoardReceipt: stagedReceipt(podcastDir, boardSnapshot, finalBoard, { validation: 'PASS_FULL_MARKET' }),
    conferenceEvents: mops.events,
    conferenceReceipts: rewriteReceiptPaths(mops.receipts, stage, finalSources, podcastDir),
    trackingStocks: parseTrackingUniverse(trackingRaw),
    trackingReceipt: stagedReceipt(podcastDir, trackingSnapshot, finalTracking, {
      canonical_source: WORKSPACE_TRACKING_SOURCE_PATH,
    }),
    priorContext: priorContextReceipts({ podcastDir, contract }),
  })
  commitPreparedSnapshot({ output, finalSources, stageDir: stage, payload })
  console.log(
    `LATE_START_INTAKE_READY ${relativePosix(podcastDir, output)}`
    + ` candidates=${payload.coverage.candidate_union_count}`
    + ` gaps=${payload.gap_labels.map((label) => label.id).join(',')}`,
  )
  return output
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv)
  dateLabel(options.week)
  dateLabel(options.baseline)
  const contract = loadEpisodeContract({
    podcastDir: options.podcastDir,
    episodeArg: options.episodeArg,
  })
  if (options.phase === 'preclose') return collectPreclose({ ...options, contract })
  if (options.phase === 'late-start') return collectLateStart({ ...options, contract })
  return collectPostclose({ ...options, contract })
}

if (process.argv[1] === THIS_FILE) {
  recordPostcloseStepResult({})
  main().catch((error) => {
    const kind = postcloseTransportKind(error)
    if (kind) {
      recordPostcloseStepResult({ failures: [{ emitter: 'POSTCLOSE_FAILURE', code: kind }] })
      console.error(`POSTCLOSE_FAILURE ${kind}`)
    }
    console.error(`EDITORIAL_INTAKE_BLOCKED ${error.message}`)
    process.exit(1)
  })
}
