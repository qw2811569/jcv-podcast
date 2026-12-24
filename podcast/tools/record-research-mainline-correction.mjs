#!/usr/bin/env node
// Back up the index before --write. Keep the ruling file and private inputs in
// the private workspace (never commit real picks/rulings/index to the public repo).
// Supports:
//   - CLOSED_CASH (sync `recordMainlineCorrection` retained for JP-68 tests)
//   - CLOSED_POSITIONS (async `recordMainlineCorrectionAsync`, collects official
//     open/close/ex-div evidence into the same correction folder and pins hashes)
//   - v4 issuance paired with an older episode's policy (e.g. EP84 v3) ONLY via
//     this correction path (`allowCrossPolicyCorrection: true`).
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { buildSettlement, withMainlineSettlementLock } from './settle-research-mainline.mjs'
import { checkProposedMainlineIndex } from './check-research-mainline-strategy.mjs'
import { collectLockedScan, readMainlineScanCalls } from './collect-reveal-scan.mjs'
import { mainlineDailyFromScan } from './lib/reveal-daily-contract.mjs'
import { loadResearchMainlinePriceEvidenceResolver } from './lib/research-mainline-price-evidence.mjs'
import {
  loadResearchMainlineCalendarForIssuance,
  loadResearchMainlinePolicyLineage,
  expectedResearchMainlinePolicyEntry,
} from './lib/research-mainline-lineage.mjs'
import { confirmedDualMarketClosure } from './lib/market-closure.mjs'
import {
  CANONICAL_RESEARCH_MAINLINE_INDEX as INDEX,
  RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
  correctionPaths,
  effectiveMainlineEntries,
  isResearchMainlineTradingDay,
  normalizeResearchMainlineEpisode,
  researchMainlineSha256Bytes as sha,
  researchMainlineWeekFriday,
  researchMainlineWeekday,
  validateResearchMainlineIndex,
  validateResearchMainlineIssuance,
} from './lib/research-mainline-strategy.mjs'

const usage = `record-research-mainline-correction.mjs --episode epNN --status (CLOSED_CASH | CLOSED_POSITIONS) --issuance <path> --ruling-file <path> [--received-review <path>] [--picks-file <path>] (--dry-run | --write)
先備份帳本，先預覽再寫入。輸入路徑相對於工作目錄。
裁決檔 JSON 欄位為 ruling（沿用 amendment_authority.ruling）、issuance_produced_at（含時區）、issued_at_simulated（boolean）。
v4 名單補登（如 EP84 配 v3 規則）僅允許走本改判工具；收到時間必須早於進場日 09:00 Asia/Taipei。
若發出去的名單與收到的那一輪不同，同時傳入 --received-review 與 --picks-file，兩邊雜湊都會留存。
CLOSED_POSITIONS 須已到出場日 14:00 Asia/Taipei，並會把官方開收盤／除權息證據存進同一改判資料夾。
中斷後若已存在 pending-index.json，核對備份與輸入後在同一 --write 指令加 --resume，保留原時間。不得搶鎖。`

const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n')

function parseOptions(argv) {
  const { values } = parseArgs({ args: argv, options: {
    episode: { type: 'string' },
    status: { type: 'string' },
    issuance: { type: 'string' },
    'ruling-file': { type: 'string' },
    'received-review': { type: 'string' },
    'picks-file': { type: 'string' },
    'reveal-episode': { type: 'string' },
    'dry-run': { type: 'boolean' },
    write: { type: 'boolean' },
    resume: { type: 'boolean' },
  } })
  if (
    !values.episode
    || !values.issuance
    || !values['ruling-file']
    || !['CLOSED_CASH', 'CLOSED_POSITIONS'].includes(values.status)
    || (values.resume && !values.write)
    || Boolean(values.write) === Boolean(values['dry-run'])
    || Boolean(values['received-review']) !== Boolean(values['picks-file'])
  ) throw Error(usage)
  return values
}

function readIndexBytes(indexFile) {
  if (fs.realpathSync(indexFile) !== indexFile) throw Error('index symlink')
  return fs.readFileSync(indexFile)
}

function requireExitWindow(now, exitDate) {
  const earliest = new Date(`${exitDate}T14:00:00+08:00`)
  if (now.getTime() < earliest.getTime()) {
    throw Error(`尚未到出場日 ${exitDate}(${researchMainlineWeekday(exitDate)}) 14:00 Asia/Taipei，禁止補登收盤結算`)
  }
}

function resolveRevealEpisode(root, sourceEpisode, entryDate, explicitReveal) {
  if (explicitReveal) return normalizeResearchMainlineEpisode(explicitReveal)
  const friday = researchMainlineWeekFriday(entryDate)
  const regPath = path.join(root, 'episode-registry.json')
  if (fs.existsSync(regPath)) {
    const reg = JSON.parse(fs.readFileSync(regPath, 'utf8'))
    const matches = Object.entries(reg.episodes ?? {})
      .filter(([, row]) => row?.slot_type === 'fri' && row?.air_date === friday)
    if (matches.length === 1) return normalizeResearchMainlineEpisode(matches[0][0])
  }
  return sourceEpisode
}

function deriveCorrectionLock({ sourceEpisode, revealEpisode, issuance, issuanceRef, calendar }) {
  const { entry_date: start, exit_date: end } = issuance.execution
  const codes = issuance.calls.filter(call => call.kind === 'STOCK').map(call => String(call.stock_id))
  const day = new Date(`${start}T00:00:00Z`)
  while (true) {
    day.setUTCDate(day.getUTCDate() - 1)
    const iso = day.toISOString().slice(0, 10)
    if (calendar && !calendar.years.includes(day.getUTCFullYear())) {
      if (confirmedDualMarketClosure(issuance.selection_date)?.last_complete_session !== iso) {
        throw Error('mainline 改判缺跨年基準交易日原件')
      }
      break
    }
    if (!calendar || isResearchMainlineTradingDay(calendar, iso)) break
  }
  return {
    episode: revealEpisode.toUpperCase(),
    mainline_issuance_ref: issuanceRef,
    scoring_population: { source_episode: sourceEpisode.toUpperCase(), codes },
    evaluation_window: { start, end },
    price_window: {
      start_rule: 'previous_trading_session(evaluation_window.start)',
      start_expected: day.toISOString().slice(0, 10),
      end,
    },
  }
}

function validateCrossPolicyIfV4(root, index, entry, issuance) {
  if (issuance.contract_version !== RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4) return { calendar: null }
  const lineage = loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: index.active_policy_ref })
  const effective = expectedResearchMainlinePolicyEntry(lineage, {
    episode: entry.episode,
    selection_date: entry.selection_date,
  })
  const calendar = loadResearchMainlineCalendarForIssuance({ podcastDir: root, issuance })
  validateResearchMainlineIssuance(issuance, {
    policy: effective.policy,
    calendar,
    allowCrossPolicyCorrection: true,
  })
  return { calendar, policy: effective.policy }
}

function commitBundle({ root, indexFile, before, episode, paths, dir, pending, updated, bundle, values, row }) {
  if (!values.resume) checkProposedMainlineIndex(root, episode, updated, bundle)
  if (!values.write) return row
  withMainlineSettlementLock(indexFile, () => {
    const current = () => {
      if (!readIndexBytes(indexFile).equals(before)) throw Error('stale index，請核對原件')
    }
    current()
    const mode = fs.statSync(indexFile).mode & 0o777
    const readPending = () => {
      if (fs.realpathSync(pending) !== pending || !fs.statSync(pending).isFile()) throw Error('invalid pending index')
      return JSON.parse(fs.readFileSync(pending))
    }
    if (values.resume) {
      if (!isDeepStrictEqual(readPending(), updated)) throw Error('pending index 與帳本或本次輸入不符')
      checkProposedMainlineIndex(root, episode, updated)
      current()
      fs.renameSync(pending, indexFile)
      return
    }
    const parent = path.dirname(dir)
    if (!fs.existsSync(parent)) fs.mkdirSync(parent, { mode: 0o700 })
    if (fs.realpathSync(parent) !== parent || fs.existsSync(dir)) throw Error('更正目錄已存在，檢查 --resume')
    const staging = fs.mkdtempSync(path.join(path.dirname(indexFile), '.owner-correction-'))
    let published = false
    try {
      const staged = new Map()
      for (const [rel, raw] of bundle) {
        const file = path.join(staging, path.basename(rel))
        fs.writeFileSync(file, raw, { flag: 'wx', mode: 0o600 })
        staged.set(rel, fs.readFileSync(file))
      }
      const candidate = path.join(staging, path.basename(pending))
      fs.writeFileSync(candidate, json(updated), { flag: 'wx', mode: 0o600 })
      fs.chmodSync(candidate, mode)
      checkProposedMainlineIndex(root, episode, updated, staged)
      current()
      fs.renameSync(staging, dir)
      published = true
      current()
      fs.renameSync(pending, indexFile)
    } catch (error) {
      if (published) throw Error(error.message + '；保留 pending-index.json，核對後以 --resume 續作')
      throw error
    } finally {
      if (!published) fs.rmSync(staging, { recursive: true, force: true })
    }
  })
  return row
}

// Synchronous helper retained intact for existing JP-68 CLOSED_CASH tests.
export function recordMainlineCorrection(argv, podcastDir = path.resolve(import.meta.dirname, '..')) {
  const values = parseOptions(argv)
  if (values.status !== 'CLOSED_CASH') {
    throw Error('CLOSED_POSITIONS 請改用 CLI 或 recordMainlineCorrectionAsync')
  }
  const root = fs.realpathSync(podcastDir)
  const episode = normalizeResearchMainlineEpisode(values.episode)
  const indexFile = path.join(root, INDEX)
  const before = readIndexBytes(indexFile)
  const index = validateResearchMainlineIndex(JSON.parse(before))
  const entry = effectiveMainlineEntries(index).find(item => item.episode === episode)
  if (!entry?.settlement_ref) throw Error('找不到已結算的週次')
  const issuanceBytes = fs.readFileSync(values.issuance)
  const issuance = JSON.parse(issuanceBytes)
  if (issuance.calls?.length !== 1 || issuance.calls[0]?.kind !== 'CASH') throw Error('需要一筆 CASH 名單')
  validateCrossPolicyIfV4(root, index, entry, issuance)
  const { ruling, issuance_produced_at, issued_at_simulated } = JSON.parse(fs.readFileSync(values['ruling-file']))
  const paths = correctionPaths(index.owner_corrections?.length ?? 0)
  const dir = path.join(root, paths.dir)
  const pending = path.join(dir, 'pending-index.json')
  const readPendingNow = () => {
    if (fs.realpathSync(pending) !== pending || !fs.statSync(pending).isFile()) throw Error('invalid pending index')
    return JSON.parse(fs.readFileSync(pending))
  }
  const now = values.resume ? new Date(readPendingNow().owner_corrections.at(-1).recorded_at) : new Date(Date.now())
  const issuanceRef = { path: paths.issuance, sha256: sha(issuanceBytes) }
  const settlement = buildSettlement({ issuance, issuanceRef, now, priceEvidence: null })
  settlement.reason = '依本人改判追加空手結算，實際產出時間見更正紀錄。'
  const bytes = json(settlement)
  const extraRefs = {}
  const bundle = new Map([[paths.issuance, issuanceBytes], [paths.settlement, bytes]])
  if (values['picks-file']) {
    const publishedBytes = fs.readFileSync(values['picks-file'])
    const receivedBytes = fs.readFileSync(values['received-review'])
    const receivedRel = path.relative(root, fs.realpathSync(values['received-review'])).split(path.sep).join('/')
    if (!receivedRel || receivedRel.startsWith('..') || path.isAbsolute(receivedRel)) {
      throw Error('--received-review 必須位於 podcast 目錄內')
    }
    extraRefs.published_picks_ref = { path: paths.publishedPicks, sha256: sha(publishedBytes) }
    extraRefs.received_review_ref = { path: receivedRel, sha256: sha(receivedBytes) }
    bundle.set(paths.publishedPicks, publishedBytes)
  }
  const row = {
    episode, sequence: entry.sequence, replaces_settlement_ref: entry.settlement_ref,
    issuance_ref: issuanceRef, settlement_ref: { path: paths.settlement, sha256: sha(bytes) },
    status: values.status, ruling, recorded_at: now.toISOString(), issuance_produced_at, issued_at_simulated,
    ...extraRefs,
  }
  const updated = validateResearchMainlineIndex({
    ...index, owner_corrections: [...(index.owner_corrections ?? []), row],
  }, { previous: index })
  const original = index.entries.find(item => item.episode === episode)
  bundle.set(paths.receipt, json({ original, correction: row }))
  return commitBundle({ root, indexFile, before, episode, paths, dir, pending, updated, bundle, values, row })
}

export async function recordMainlineCorrectionAsync(
  argv,
  podcastDir = path.resolve(import.meta.dirname, '..'),
  {
    now: injectedNow = null,
    fetcher = undefined,
    collectScan = collectLockedScan,
    buildDaily = mainlineDailyFromScan,
  } = {},
) {
  const values = parseOptions(argv)
  if (values.status === 'CLOSED_CASH') {
    return recordMainlineCorrection(argv, podcastDir)
  }
  const root = fs.realpathSync(podcastDir)
  const episode = normalizeResearchMainlineEpisode(values.episode)
  const indexFile = path.join(root, INDEX)
  const before = readIndexBytes(indexFile)
  const index = validateResearchMainlineIndex(JSON.parse(before))
  const entry = effectiveMainlineEntries(index).find(item => item.episode === episode)
  if (!entry?.settlement_ref) throw Error('找不到已結算的週次')
  const issuanceBytes = fs.readFileSync(values.issuance)
  const issuance = JSON.parse(issuanceBytes)
  const stockCalls = (issuance.calls ?? []).filter(call => call?.kind === 'STOCK')
  if (stockCalls.length < 1 || stockCalls.length > 2 || issuance.calls.length !== stockCalls.length) {
    throw Error('CLOSED_POSITIONS 需要 1 到 2 筆 STOCK 名單，不得混用 CASH')
  }
  const { calendar } = validateCrossPolicyIfV4(root, index, entry, issuance)
  const { ruling, issuance_produced_at, issued_at_simulated } = JSON.parse(fs.readFileSync(values['ruling-file']))
  const paths = correctionPaths(index.owner_corrections?.length ?? 0)
  const dir = path.join(root, paths.dir)
  const pending = path.join(dir, 'pending-index.json')
  const readPendingNow = () => {
    if (fs.realpathSync(pending) !== pending || !fs.statSync(pending).isFile()) throw Error('invalid pending index')
    return JSON.parse(fs.readFileSync(pending))
  }
  const now = values.resume
    ? new Date(readPendingNow().owner_corrections.at(-1).recorded_at)
    : (injectedNow instanceof Date ? injectedNow : new Date(injectedNow ?? Date.now()))
  const exitDate = issuance.execution.exit_date ?? researchMainlineWeekFriday(issuance.execution.entry_date)
  requireExitWindow(now, exitDate)

  const issuanceRef = { path: paths.issuance, sha256: sha(issuanceBytes) }
  const bundle = new Map([[paths.issuance, issuanceBytes]])
  const revealEpisode = resolveRevealEpisode(root, episode, issuance.execution.entry_date, values['reveal-episode'])
  const lock = deriveCorrectionLock({
    sourceEpisode: episode,
    revealEpisode,
    issuance,
    issuanceRef,
    calendar,
  })
  const lockBytes = json(lock)
  bundle.set(paths.lock, lockBytes)
  const sourceCalls = readMainlineScanCalls(root, lock, { preview: bundle })
  const scan = await collectScan({
    podcastDir: root,
    episodeArg: revealEpisode,
    lock,
    sourceCalls,
    ...(fetcher ? { fetcher } : {}),
    mainline: true,
  })
  const scanBytes = json(scan)
  bundle.set(paths.scan, scanBytes)
  const daily = buildDaily({ podcastDir: root, episodeArg: revealEpisode, scan })
  daily.lock_sha256 = sha(lockBytes)
  daily.scan_sha256 = sha(scanBytes)
  const dailyBytes = json(daily)
  bundle.set(paths.daily, dailyBytes)

  const dailyRef = { path: paths.daily, sha256: sha(dailyBytes) }
  const resolver = loadResearchMainlinePriceEvidenceResolver({
    podcastDir: root,
    artifactRef: dailyRef,
    preview: bundle,
  })
  const rowsByStockId = new Map((resolver.scan.rows ?? []).map(item => [String(item?.id ?? ''), item]))
  const priceEvidence = {
    episode: revealEpisode,
    artifactRef: dailyRef,
    resolver,
    scanPath: paths.scan,
    scanSha256: resolver.scanSha256,
    rowsByStockId,
  }

  const settlement = buildSettlement({ issuance, issuanceRef, now, priceEvidence })
  const settlementBytes = json(settlement)
  bundle.set(paths.settlement, settlementBytes)

  const extraRefs = {}
  if (values['picks-file']) {
    const publishedBytes = fs.readFileSync(values['picks-file'])
    const receivedBytes = fs.readFileSync(values['received-review'])
    const receivedRel = path.relative(root, fs.realpathSync(values['received-review'])).split(path.sep).join('/')
    if (!receivedRel || receivedRel.startsWith('..') || path.isAbsolute(receivedRel)) {
      throw Error('--received-review 必須位於 podcast 目錄內')
    }
    extraRefs.published_picks_ref = { path: paths.publishedPicks, sha256: sha(publishedBytes) }
    extraRefs.received_review_ref = { path: receivedRel, sha256: sha(receivedBytes) }
    bundle.set(paths.publishedPicks, publishedBytes)
  }

  const row = {
    episode,
    sequence: entry.sequence,
    replaces_settlement_ref: entry.settlement_ref,
    issuance_ref: issuanceRef,
    settlement_ref: { path: paths.settlement, sha256: sha(settlementBytes) },
    status: values.status,
    ruling,
    recorded_at: now.toISOString(),
    issuance_produced_at,
    issued_at_simulated,
    ...extraRefs,
  }
  const updated = validateResearchMainlineIndex({
    ...index,
    owner_corrections: [...(index.owner_corrections ?? []), row],
  }, { previous: index })
  const original = index.entries.find(item => item.episode === episode)
  bundle.set(paths.receipt, json({ original, correction: row }))
  return commitBundle({ root, indexFile, before, episode, paths, dir, pending, updated, bundle, values, row })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    if (process.argv[2] === '--help') console.log(usage)
    else console.log(JSON.stringify(await recordMainlineCorrectionAsync(process.argv.slice(2)), null, 2))
  } catch (error) { console.error('BLOCK:', error.message); process.exitCode = 1 }
}
