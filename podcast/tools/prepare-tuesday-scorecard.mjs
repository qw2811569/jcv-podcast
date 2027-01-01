#!/usr/bin/env node
// U1 只產可投遞資料；不讀 brief、不出圖、不碰既有 CARD_READY 或投遞狀態。
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { acquireScorecardLock, resolveWindow, scorecardCodeFiles, scorecardDataFiles } from './run-weekly-scorecard.mjs'
import { NO_TRADING_WEEK_COPY, SCORECARD_NO_TRADING_WEEK } from './lib/scorecard-window.mjs'
import { parseValueArgs, podcastDir } from './lib/episode-artifacts.mjs'
import { resolveWorkspaceRoot } from './lib/workspace-roots.mjs'
import { assertDisclosureEvidence, parseDisclosureLedger, resolveMarkers } from './lib/disclosure-ledger.mjs'
import { restoreOfficialDocument } from './lib/official-capital-events.mjs'

export const tuesdayCodes = Object.freeze(['3037', '3711', '8046', '3189', '3231', '6669', '2356', '2376', '8086'])
const suffixes = ['data.json', 'data.csv', 'cumulative-scan.json', 'weekly-scan.json', 'cumulative-events.json', 'weekly-events.json', 'capital-events.json']
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const json = file => JSON.parse(regular(file))
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0

function regular(file) {
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size === 0) throw new Error(`缺一般檔案：${file}`)
  return fs.readFileSync(file)
}

function directory(dir) {
  let current = path.parse(dir).root
  for (const part of dir.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part)
    if (!fs.existsSync(current)) fs.mkdirSync(current)
    const stat = fs.lstatSync(current)
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`不接受 symlink 或非目錄：${current}`)
  }
}

function assertRoster(rows, label) {
  const codes = rows.map(row => row.code)
  const missing = tuesdayCodes.filter(code => !codes.includes(code))
  const extra = codes.filter(code => !tuesdayCodes.includes(code))
  if (codes.length !== 9 || missing.length || extra.length || new Set(codes).size !== 9) {
    throw new Error(`${label} 必須是指定九檔；缺=${missing.join(',') || '無'}；多=${extra.join(',') || '無'}`)
  }
}

function liveRoster(file) {
  return regular(file).toString('utf8').split(/\r?\n/)
    .filter(line => /^\|\s*\d+\s*\|\s*\d{4}\s*\|/.test(line))
    .map(line => {
      const cells = line.split('|').slice(1, -1).map(cell => cell.trim())
      if (cells.length !== 10) throw new Error('權威九檔表格欄位不完整')
      return { code: cells[1], name: cells[2], added_date: cells[9] }
    })
}

function assertPriorBasis(prior, roster) {
  assertRoster(prior.rows ?? [], '前窗起算資料')
  const missing = []
  for (const member of roster) {
    const row = prior.rows.find(item => item.code === member.code)
    if (!positive(row.start_open_raw) || !row.start_date || row.start_date <= member.added_date ||
        row.added_date !== member.added_date || row.name !== member.name || !positive(row.end_close_raw)) {
      missing.push(member.code)
    }
  }
  if (missing.length) throw new Error(`${missing.join(',')} 前窗起算價／日期／來源不足或與權威名單不一致`)
}

function assertInputs(inputs) {
  for (const ref of inputs) if (sha(regular(ref.path)) !== ref.sha256) throw new Error(`來源漂移：${ref.path}`)
}

function inputsFor(root, universe, previous) {
  const paths = new Set([
    universe, previous, path.join(root, 'episode-registry.json'), path.join(root, 'holdings-disclosure-ledger.json'),
    ...[...scorecardCodeFiles.filter(name => !['gen-weekly-scorecard.mjs', 'lib/card-font-paths.mjs'].includes(name)), 'prepare-tuesday-scorecard.mjs']
      .map(name => path.join(root, 'tools', name)),
    ...scorecardDataFiles.map(name => path.join(root, name)),
  ])
  const events = parseDisclosureLedger(json(path.join(root, 'holdings-disclosure-ledger.json')))
  assertDisclosureEvidence(events, relative => {
    const file = path.resolve(root, relative)
    if (!file.startsWith(`${root}${path.sep}`)) throw new Error('揭露見證超出 podcast')
    paths.add(file)
    return regular(file).toString('utf8')
  })
  return { events, inputs: [...paths].map(file => ({ path: file, sha256: sha(regular(file)) })) }
}

function assertData(data, context, prior, roster, inputs, events) {
  const { contract, end, weekStart, previousFile, previousSha } = context
  if (data.episode !== contract.episodeArg.toUpperCase() || data.schema_version !== 2 ||
      data.window?.week_start !== weekStart || data.window?.end !== end || data.window?.completeness !== 'full') {
    throw new Error('資料不是本集完整連續週二窗')
  }
  if (data.previous_scorecard?.path !== path.relative(path.dirname(contract.sources.episodeRegistry.path), previousFile) ||
      data.previous_scorecard?.pinned_end !== weekStart) throw new Error('collector 前窗來源不連續')
  assertRoster(data.rows ?? [], '本窗資料')
  if (!same(data.universe?.codes, data.rows.map(row => row.code)) || data.universe?.count !== 9) throw new Error('九檔母體宣告不一致')
  const markers = resolveMarkers(events, end)
  const officialDocs = new Map()
  for (const doc of data.official_price_documents ?? []) {
    if (officialDocs.has(doc.id)) throw new Error(`官方行情原件 id 重複：${doc.id}`)
    officialDocs.set(doc.id, { doc, body: JSON.parse(restoreOfficialDocument(doc)) })
  }
  const quote = (row, date) => {
    const market = row.official_crosscheck?.market?.toLowerCase()
    const entry = officialDocs.get(`${market}_prices_${date}`)
    const expectedUrl = market === 'twse'
      ? `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${date.replaceAll('-', '')}&type=ALLBUT0999&response=json`
      : `https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${encodeURIComponent(date.replaceAll('-', '/'))}&response=json`
    if (!entry || entry.doc.url !== expectedUrl || entry.doc.query?.date !== date) throw new Error(`${row.code} 官方行情來源缺件或漂移：${date}`)
    const table = entry.body.tables?.find(item => String(item.title ?? '').includes(market === 'twse' ? '每日收盤行情' : '上櫃股票行情'))
    const found = table?.data?.filter(item => String(item[0]).trim() === row.code) ?? []
    if (found.length !== 1 || String(found[0][1]).trim() !== row.name) throw new Error(`${row.code} 官方行情缺列或重複：${date}`)
    const numeric = value => typeof value === 'number' ? value : Number(String(value ?? '').replaceAll(',', ''))
    return { open: numeric(found[0][market === 'twse' ? 5 : 4]), close: numeric(found[0][market === 'twse' ? 8 : 2]) }
  }
  for (const row of data.rows) {
    const member = roster.find(item => item.code === row.code)
    const before = prior.rows.find(item => item.code === row.code)
    const basis = row.entry_basis
    if (row.name !== member.name || row.added_date !== member.added_date ||
        row.start_date !== before.start_date || row.start_open_raw !== before.start_open_raw ||
        basis?.kind !== 'tracking_first_open' || basis.date !== row.start_date || basis.price !== row.start_open_raw ||
        basis.added_date !== member.added_date || basis.official_field !== 'open' ||
        basis.official_document_id !== `${row.official_crosscheck?.market?.toLowerCase()}_prices_${row.start_date}` ||
        basis.universe_sha256 !== inputs[0].sha256) throw new Error(`${row.code} 起算價或來源不一致`)
    if (row.week_start_date !== weekStart || row.end_date !== end || row.week_start_close_raw !== before.end_close_raw) throw new Error(`${row.code} 前窗截止行情與本窗不連續`)
    const startQuote = quote(row, row.start_date)
    const weekQuote = quote(row, weekStart)
    const endQuote = quote(row, end)
    for (const [actual, expected] of [[row.start_open_raw, startQuote.open], [row.week_start_close_raw, weekQuote.close], [row.end_close_raw, endQuote.close]]) {
      if (!positive(actual) || Math.abs(actual - expected) > 0.0001 || !positive(expected)) throw new Error(`${row.code} 行情與封存官方原件不一致`)
    }
    if (row.cumulative?.close_start !== row.start_open_raw || row.cumulative?.close_end !== row.end_close_raw ||
        row.weekly?.close_start !== row.week_start_close_raw || row.weekly?.close_end !== row.end_close_raw) throw new Error(`${row.code} 報酬端點與行情不一致`)
    for (const section of [row.weekly, row.cumulative]) {
      if (![section.published_return_pct, section.display_return_pct, section.cash_dividend_per_share, section.stock_dividend_ratio].every(Number.isFinite)) throw new Error(`${row.code} 報酬／權息資料缺件`)
    }
    if (row.discipline_marker !== (markers.get(row.code) ?? '追蹤')) throw new Error(`${row.code} 持倉／下車與揭露帳不一致`)
    if (!Array.isArray(row.source_trace) || !row.source_trace.length) throw new Error(`${row.code} 缺資料來源`)
    if (basis.prior_snapshot && !same(basis.prior_snapshot, { path: previousFile, sha256: previousSha })) throw new Error(`${row.code} 起算來源漂移`)
  }
}

const csvCell = value => `"${String(value ?? '').replaceAll('"', '""')}"`
export function tuesdayCsv(data) {
  const headers = ['contract_version', 'full_json_file', 'omitted_json_sections', 'episode', 'week_start_date', 'end_date',
    'code', 'name', 'start_date', 'start_open_raw', 'entry_basis_kind', 'week_start_close_raw', 'end_close_raw',
    'cumulative_published_return_pct', 'weekly_published_return_pct', 'status', 'status_label', 'discipline_marker', 'source_memberships', 'row_json']
  const rows = data.rows.map(row => [data.feed_contract.version, data.feed_contract.json_file, data.feed_contract.csv_omits.join('|'), data.episode,
    data.window.week_start, data.window.end, row.code, row.name, row.start_date, row.start_open_raw, row.entry_basis.kind,
    row.week_start_close_raw, row.end_close_raw, row.cumulative.display_return_pct.toFixed(2), row.weekly.display_return_pct.toFixed(2),
    row.status, row.status_label, row.discipline_marker, row.source_memberships.join('|'), JSON.stringify(row)])
  return `${[headers, ...rows].map(row => row.map(csvCell).join(',')).join('\n')}\n`
}

function executeDefault(root, script, args) {
  return execFileSync(process.execPath, [path.join(root, 'tools', script), ...args], {
    cwd: root, encoding: 'utf8', timeout: 240_000, maxBuffer: 4 * 1024 * 1024,
  })
}

export async function prepareTuesdayScorecard({ root = podcastDir, workspaceRoot = resolveWorkspaceRoot(root), outDir,
  episodeArg = 'auto', now = () => new Date(), execute = executeDefault } = {}) {
  if (!outDir || !path.isAbsolute(outDir)) throw new Error('--out-dir 必須明給絕對路徑')
  root = path.resolve(root)
  outDir = path.resolve(outDir)
  for (const forbidden of [root, path.join(workspaceRoot, 'docs/podcast')]) {
    if (outDir === forbidden || outDir.startsWith(`${forbidden}${path.sep}`)) throw new Error('資料輸出不得寫入 podcast 原件或權威池目錄')
  }
  const context = resolveWindow(root, episodeArg, now(), { productionMode: 'tuesday-data' })
  const { contract, status: windowStatus, nominalTuesday, end, weekStart, closure, previousFile, previousSha } = context
  const universe = path.join(workspaceRoot, 'docs/podcast/tracking-universe.md')
  const roster = liveRoster(universe)
  assertRoster(roster, '權威名單')
  const prior = json(previousFile)
  assertPriorBasis(prior, roster)
  const { inputs, events } = inputsFor(root, universe, previousFile)
  if (inputs.find(ref => ref.path === previousFile)?.sha256 !== previousSha ||
      inputs.find(ref => ref.path === contract.sources.episodeRegistry.path)?.sha256 !== contract.sources.episodeRegistry.sha256) throw new Error('解析期間來源漂移')
  const prefix = `weekly-scorecard-${end}`
  const names = suffixes.map(suffix => `${prefix}-${suffix}`)
  const batch = path.join(outDir, nominalTuesday)
  const receiptName = 'tuesday-scorecard-ready.json'
  const verify = dir => execute(root, 'verify-weekly-scorecard.mjs', ['--episode', contract.episodeArg, '--end', end, '--artifact-dir', dir, '--data-only'])
  directory(outDir)
  const fd = acquireScorecardLock(path.join(outDir, '.tuesday-scorecard.lock'))
  let stage
  try {
    if (windowStatus === SCORECARD_NO_TRADING_WEEK) {
      if (fs.existsSync(batch)) {
        directory(batch)
        const receipt = json(path.join(batch, receiptName))
        if (receipt.status !== SCORECARD_NO_TRADING_WEEK || receipt.episode !== contract.episodeArg ||
            !same(receipt.window, { nominal_tuesday: nominalTuesday, week_start: weekStart, end }) ||
            !same(receipt.inputs, inputs) || !same(receipt.outputs, [])) {
          throw new Error('既有批次來源漂移；保留原件待複核')
        }
        assertInputs(inputs)
        return { ...receipt, directory: batch, disposition: 'EXISTING_VERIFIED' }
      }
      stage = fs.mkdtempSync(path.join(outDir, `.pending-${nominalTuesday}-`))
      const receipt = {
        schema_version: 'tuesday-scorecard-ready/v1',
        status: SCORECARD_NO_TRADING_WEEK,
        episode: contract.episodeArg,
        reason: NO_TRADING_WEEK_COPY,
        closure_basis: {
          nominal_tuesday: nominalTuesday,
          last_complete_session: end,
          reason: closure?.reason ?? null,
        },
        window: { nominal_tuesday: nominalTuesday, week_start: weekStart, end },
        generated_at: now().toISOString(),
        inputs,
        delivery: 'not_attempted',
        render: 'not_required',
        outputs: [],
      }
      fs.writeFileSync(path.join(stage, receiptName), `${JSON.stringify(receipt, null, 2)}\n`, { flag: 'wx' })
      assertInputs(inputs)
      resolveWindow(root, episodeArg, now(), { productionMode: 'tuesday-data' })
      const held = fs.fstatSync(fd)
      const linked = fs.lstatSync(path.join(outDir, '.tuesday-scorecard.lock'))
      if (!linked.isFile() || linked.isSymbolicLink() || held.ino !== linked.ino || held.dev !== linked.dev) throw new Error('資料鎖來源漂移，停止升格')
      if (fs.existsSync(batch)) throw new Error('既有批次出現，保留原件')
      fs.renameSync(stage, batch)
      stage = null
      return { ...receipt, directory: batch }
    }
    if (fs.existsSync(batch)) {
      directory(batch)
      const receipt = json(path.join(batch, receiptName))
      if (receipt.status !== 'TUESDAY_DATA_READY' || receipt.episode !== contract.episodeArg ||
          (receipt.window?.nominal_tuesday != null ? receipt.window.nominal_tuesday !== nominalTuesday : receipt.window?.end !== end) ||
          receipt.window?.week_start !== weekStart || receipt.window?.end !== end || !same(receipt.inputs, inputs)) throw new Error('既有批次來源漂移；保留原件待複核')
      if (!same(receipt.outputs?.map(ref => ref.name), names)) throw new Error('既有批次檔案清單不完整')
      for (const ref of receipt.outputs) if (sha(regular(path.join(batch, ref.name))) !== ref.sha256) throw new Error(`既有批次 SHA 漂移：${ref.name}`)
      const data = json(path.join(batch, names[0]))
      assertData(data, context, prior, roster, inputs, events)
      if (regular(path.join(batch, names[1])).toString('utf8') !== tuesdayCsv(data)) throw new Error('CSV 與 JSON 契約不一致')
      await verify(batch)
      assertInputs(inputs)
      return { ...receipt, directory: batch, disposition: 'EXISTING_VERIFIED' }
    }
    stage = fs.mkdtempSync(path.join(outDir, `.pending-${nominalTuesday}-`))
    await execute(root, 'collect-weekly-scorecard.mjs', ['--episode', contract.episodeArg, '--week-start', weekStart, '--end', end, '--out-dir', stage])
    assertInputs(inputs)
    const data = json(path.join(stage, names[0]))
    assertData(data, context, prior, roster, inputs, events)
    for (const row of data.rows) row.entry_basis.prior_snapshot = { path: previousFile, sha256: previousSha }
    data.feed_contract = {
      version: 'tuesday-scorecard-data/v1', json_file: names[0], json_role: 'complete_original', csv_role: 'nine_row_summary_with_full_row_json',
      csv_omits: Object.keys(data).filter(key => !['rows', 'episode', 'window'].includes(key)).concat('feed_contract'),
      basis: 'tracking_first_open_total_return_not_personal_trade_pnl',
      time_zone: 'Asia/Taipei', available_from: `${nominalTuesday}T13:30:00+08:00`, deadline_exclusive: `${nominalTuesday}T18:30:00+08:00`,
      inputs,
    }
    fs.writeFileSync(path.join(stage, names[0]), `${JSON.stringify(data, null, 2)}\n`)
    fs.writeFileSync(path.join(stage, names[1]), tuesdayCsv(data))
    await verify(stage)
    assertInputs(inputs)
    resolveWindow(root, episodeArg, now(), { productionMode: 'tuesday-data' })
    const receipt = {
      schema_version: 'tuesday-scorecard-ready/v1', status: 'TUESDAY_DATA_READY', episode: contract.episodeArg,
      window: { ...(nominalTuesday !== end ? { nominal_tuesday: nominalTuesday } : {}), week_start: weekStart, end }, generated_at: now().toISOString(), inputs,
      delivery: 'not_attempted', render: 'not_required',
      outputs: names.map(name => ({ name, sha256: sha(regular(path.join(stage, name))) })),
    }
    fs.writeFileSync(path.join(stage, receiptName), `${JSON.stringify(receipt, null, 2)}\n`, { flag: 'wx' })
    assertInputs(inputs)
    resolveWindow(root, episodeArg, now(), { productionMode: 'tuesday-data' })
    const held = fs.fstatSync(fd)
    const linked = fs.lstatSync(path.join(outDir, '.tuesday-scorecard.lock'))
    if (!linked.isFile() || linked.isSymbolicLink() || held.ino !== linked.ino || held.dev !== linked.dev) throw new Error('資料鎖來源漂移，停止升格')
    // 在同一 filesystem 原子升格整個目錄；有鎖且目標已存在就拒絕，不改已交 bytes。
    if (fs.existsSync(batch)) throw new Error('既有批次出現，保留原件')
    fs.renameSync(stage, batch)
    stage = null
    return { ...receipt, directory: batch }
  } finally {
    // 失敗的 pending 原料保留供查核；不清理 lock 或既有批次。
    fs.closeSync(fd)
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const cli = parseValueArgs(process.argv.slice(2), ['--episode', '--out-dir'])
    console.log(JSON.stringify(await prepareTuesdayScorecard({ episodeArg: cli.episode ?? 'auto', outDir: cli['out-dir'] }), null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
