import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

export const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
}
const TOOLS = path.resolve(import.meta.dirname, '..')
export function projectionFixture(t, { episode = 63, airDate = '2026-10-14', asOf = airDate, baseline = '2026-10-08', sessions = ['2026-10-12', '2026-10-13', '2026-10-14'], fallback = false, trend = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wednesday-projection-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'tools/lib'), { recursive: true })
  for (const name of fs.readdirSync(path.join(TOOLS, 'lib')).filter(name => /\.(?:mjs|json)$/u.test(name) && !name.endsWith('.test.mjs'))) {
    fs.copyFileSync(path.join(TOOLS, 'lib', name), path.join(root, 'tools/lib', name))
  }
  for (const name of ['check-market-pack.mjs', 'check-sector-board.mjs', 'market-pack.schema.json', 'episode-types.json']) fs.copyFileSync(path.join(TOOLS, name), path.join(root, 'tools', name))
  fs.mkdirSync(path.join(root, 'data'), { recursive: true })
  fs.copyFileSync(path.resolve(TOOLS, '../data/official-empty-means-zero-fields.json'), path.join(root, 'data/official-empty-means-zero-fields.json'))
  fs.symlinkSync(path.resolve(TOOLS, '../../node_modules'), path.join(root, 'node_modules'))
  const episodeArg = `ep${episode}`
  const contract = { episode, episodeArg, slotType: 'wed', registry: { air_date: airDate, status: 'in_production' }, type: JSON.parse(fs.readFileSync(path.join(TOOLS, 'episode-types.json'))).types.wed }
  writeJson(path.join(root, 'episode-registry.json'), { schema_version: 1, active_episode: episodeArg, episodes: { [episodeArg]: { episode, air_date: airDate, weekday: 'wed', slot_type: 'wed', previous_published_episode: `ep${episode - 1}`, status: 'in_production', exception: null } } })
  const raw = value => {
    const bytes = Buffer.from(JSON.stringify(value)), hash = sha(bytes)
    const file = path.join(root, 'data/raw', `${hash}.json`)
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, bytes)
    return hash
  }
  const actors = ['dealer_proprietary', 'dealer_hedge', 'investment_trust', 'foreign_ex_dealer', 'foreign_dealer', 'three_major_total']
  const names = ['自營商(自行買賣)', '自營商(避險)', '投信', '外資及陸資(不含外資自營商)', '外資自營商', '合計']
  const pack = { schema_version: 'market-pack/v1', episode, baseline_date: baseline, session_dates: sessions, as_of: asOf, fetched_at: `${asOf} 16:00:00`, rows: [], source_evidence: [], validation: { overall: 'PENDING_CHECKER', date_coverage: 'fixture', index_crosscheck: 'pending', breadth_reconciliation: 'pending', flow_identities: 'pending', flow_crosscheck: 'pending', errors: [] }, extensions: {} }
  for (const date of sessions) for (const [i, market] of ['twse', 'tpex'].entries()) {
    const missingFlows = fallback && date === asOf
    const flows = Object.fromEntries(actors.map(actor => [actor, { buy_ntd: missingFlows ? 0 : actor === 'three_major_total' ? 4000 : 1000, sell_ntd: missingFlows ? 0 : actor === 'three_major_total' ? 2000 : 500, net_ntd: missingFlows ? 0 : actor === 'three_major_total' ? 2000 : 500, data_status: missingFlows ? 'not_published' : 'published' }]))
    const row = { date, market, index_id: i === 0 ? 'TAIEX' : 'TPEX_WEIGHTED', index_basis: 'price_index', index_close: (i === 0 ? 25000 : 250) - (trend ? (sessions.length - 1 - sessions.indexOf(date)) * (i === 0 ? 10 : 1) : 0), index_change_pts: i === 0 ? 10 : 1, turnover_ntd: 1000000, turnover_scope: i === 0 ? 'all_twse_securities' : 'tpex_listed_stocks', breadth: { scope: 'ordinary_share', universe_count: 6, advancing: 3, declining: 2, unchanged: 1, no_comparison: 0, not_traded: 0, limit_up: 1, limit_down: 1, unmatched_master_codes: [], limit_scope: 'same_as_breadth', master_reconciliation_method: 'not_available' }, institutional_flows: flows }
    pack.rows.push(row)
    for (const role of missingFlows ? ['index_primary', 'index_cross'] : ['index_primary', 'index_cross', 'flow_primary', 'flow_cross']) {
      let payload = { date, market, role, ...(role === 'index_cross' ? { index_close: row.index_close } : {}) }
      if (role === 'index_primary') {
        payload = i === 0
          ? { date, market, role, tables: [{ title: '價格指數(臺灣證券交易所)', fields: ['指數', '收盤指數', '漲跌(+/-)', '漲跌點數'], data: [['發行量加權股價指數', String(row.index_close), '+', String(row.index_change_pts)]] }] }
          : { date, market, role, tables: [{ fields: ['收市指數', '指數漲跌'], data: [[String(row.index_close), String(row.index_change_pts)]] }] }
      }
      let endpoint = `${market} ${role}`
      if (role === 'flow_primary') {
        endpoint = i === 0 ? 'TWSE BFI82U' : 'TPEx insti/summary'
        const data = actors.map((actor, index) => [i === 0 ? names[index] : names[index].replace('不含外資自營商', '不含自營商').replace(/^合計$/, '三大法人合計'), flows[actor].buy_ntd, flows[actor].sell_ntd, flows[actor].net_ntd])
        const fields = ['單位名稱', '買進金額', '賣出金額', i === 0 ? '買賣差額' : '買賣超(元)']
        payload = i === 0 ? { date, fields, data } : { date, tables: [{ title: '三大法人買賣金額彙總表', fields, data }] }
      }
      if (role === 'flow_cross') payload = { date, market, method: i === 0 ? 'fixture_vwap' : 'detail_shares_x_daily_security_vwap', coverage: { matched_rows: 1, unmatched_rows: 0 }, vwap_legs: { 'foreign_ex_dealer.buy': 1000 }, input_raw_sha256: {} }
      pack.source_evidence.push({ source_id: `${date}-${market}-${role}`, role, market, metric_paths: ['rows'], endpoint, returned_date: date, raw_sha256: raw(payload), fetched_at: `${asOf} 16:00:00` })
    }
  }
  if (fallback) pack.extensions.recording_freshness = { price_as_of: asOf, institutional_as_of: sessions.at(-2), is_fallback: true, fallback_reason: 'fixture T86 not published' }
  const rows = Array.from({ length: 12 }, (_, index) => ({ security: { stock_id: String(2000 + index), name: index === 0 ? '強股' : index === 11 ? '弱股' : `代表${index}`, market: index < 6 ? 'twse' : 'tpex', security_type: 'ordinary' }, measures: { start_close: 100, end_close: 110 - index, published_return_pct: 10 - index, debug_raw_return_pct: 10 - index, return_basis: 'total_return', corporate_actions: [], return_status: 'ok', turnover_ntd: 100000000, eligible: true }, memberships: { leader_topic_id: '其他' } }))
  const board = { schema_version: 'sector-board/v1', episode, window: { baseline_date: baseline, session_dates: sessions, as_of: asOf, kind: 'multi_day' }, scan_contract: { candidate_source: 'official_full_market', catch_all_group_ids: ['其他'], debug_raw_metric: 'debug_raw_return_pct' }, universe: Object.fromEntries(['twse', 'tpex'].map(market => [market, { endpoint_count: 6, scanned_count: 6, return_eligible_count: 6, liquidity_eligible_count: 6, expected_codes: rows.filter(row => row.security.market === market).map(row => row.security.stock_id) }])), taxonomy: {}, source_evidence: [], board: { strong_row_ids: rows.slice(0, 7).map(row => row.security.stock_id), weak_row_ids: rows.slice(-3).map(row => row.security.stock_id), leader_topic_ids: [] }, rows }
  for (const market of ['twse', 'tpex']) for (const [role, date, field] of [['quotes_baseline', baseline, 'start_close'], ['quotes_end', asOf, 'end_close']]) {
    const fields = market === 'twse' ? ['證券代號', '證券名稱', '收盤價', '成交金額'] : ['代號', '名稱', '收盤', '成交金額(元)']
    const data = rows.filter(row => row.security.market === market).map(row => [row.security.stock_id, row.security.name, row.measures[field], row.measures.turnover_ntd])
    board.source_evidence.push({ source_id: `${market}-${role}`, role, market, returned_date: date, raw_sha256: raw({ date, tables: [{ fields, data }] }) })
  }
  const marketFile = path.join(root, episodeArg, fallback ? 'recording-market-pack.json' : 'market-pack.json'), boardFile = path.join(root, episodeArg, 'sector-board.json')
  writeJson(marketFile, pack); writeJson(boardFile, board)
  const script = `## 第一段｜大盤週報＋本週族群榜\n大盤週報和本週族群榜算到十月十四日收盤。加權收25000點，櫃買收250點。\n接著是本週族群榜。\n強股本週漲10%，弱股本週跌1%。\n## 第二段｜每週對帳單與追蹤名單\n每週對帳單先對帳。\n## 第三段｜持倉動作\n今天沒有交易。\n`
  return { root, contract, pack, board, marketFile, boardFile, script }
}

// 合法 preclose／delta 隔離原件：沿用 check-editorial-intake 的正向 schema fixture。
export function seedProjectionIntake({ root, contract, pack, board }) {
  const episodeArg = contract.episodeArg, episodeLabel = episodeArg.toUpperCase()
  const sourceReceipt = (root, relative, value) => {
    const file = path.join(root, relative)
    if (typeof value === 'string') { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, value) }
    else writeJson(file, value)
    return { path: relative, sha256: sha(fs.readFileSync(file)) }
  }
  const preSourceRoot = `${episodeArg}/editorial-intake-sources/preclose`
  const postSourceRoot = `${episodeArg}/editorial-intake-sources/postclose`

  const preSources = {
    market: sourceReceipt(root, `${preSourceRoot}/market-pack.provisional.json`, { as_of: '2026-10-13' }),
    sector: sourceReceipt(root, `${preSourceRoot}/sector-board.preclose.json`, { rows: 1900 }),
    sii: sourceReceipt(root, `${preSourceRoot}/mops-conferences-sii-202610.json`, { market: 'sii' }),
    otc: sourceReceipt(root, `${preSourceRoot}/mops-conferences-otc-202610.json`, { market: 'otc' }),
    tracking: sourceReceipt(root, `${preSourceRoot}/tracking-universe.snapshot.md`, '| 3037 | 欣興 |\n'),
  }
  const preclose = {
    schema_version: 'editorial-intake/preclose-v1',
    episode: episodeLabel,
    phase: 'preclose',
    air_date: '2026-10-14(Wed)',
    slot_type: 'wed',
    captured_at: '2026-10-14T09:10:00+08:00',
    market_close_deadline: '2026-10-14T13:30:00+08:00',
    data_cutoff: {
      market_as_of: '2026-10-13(Tue)',
      completed_sessions: [
        '2026-10-12(Mon)', '2026-10-13(Tue)',
      ],
      close_dependent_fields: ['2026-10-14 closing prices'],
    },
    source_receipts: [
      { id: 'provisional_market_pack', role: 'market_context', ...preSources.market },
      { id: 'preclose_sector_board', role: 'full_market_candidate_scan', ...preSources.sector },
      { id: 'mops_conferences_1', role: 'investor_conference_roster_and_decks', market: 'sii', ...preSources.sii },
      { id: 'mops_conferences_2', role: 'investor_conference_roster_and_decks', market: 'otc', ...preSources.otc },
      { id: 'tracking_universe', role: 'standing_watchlist', ...preSources.tracking },
    ],
    prior_context: [],
    market_candidates: { top: [], bottom: [], eligible_count: 1900 },
    investor_conferences: [],
    tracking_universe: [{ stock_id: '3037', name: '欣興' }],
    candidate_union: [{ stock_id: '3037', name: '欣興', origins: ['tracking_universe'], snapshot: {} }],
    coverage: {
      twse_ordinary_count: 1100,
      tpex_ordinary_count: 800,
      eligible_market_candidates: 1900,
      ranked_top_count: 0,
      ranked_bottom_count: 0,
      investor_conference_count: 0,
      tracking_stock_count: 1,
      candidate_union_count: 1,
      mops_markets: [],
    },
  }
  const preclosePath = path.join(root, episodeArg, 'editorial-intake.preclose.json')
  writeJson(preclosePath, preclose)

  const postSources = {
    market: sourceReceipt(root, `${postSourceRoot}/market-pack.postclose.json`, pack),
    sector: sourceReceipt(root, `${postSourceRoot}/sector-board.postclose.json`, board),
    sii: sourceReceipt(root, `${postSourceRoot}/mops-conferences-sii-202610.json`, { market: 'sii' }),
    otc: sourceReceipt(root, `${postSourceRoot}/mops-conferences-otc-202610.json`, { market: 'otc' }),
  }
  const postclose = {
    schema_version: 'editorial-intake/postclose-delta-v1',
    episode: episodeLabel,
    phase: 'postclose_delta',
    air_date: '2026-10-14(Wed)',
    built_at: '2026-10-14T15:40:00+08:00',
    preclose: {
      path: `${episodeArg}/editorial-intake.preclose.json`,
      sha256: sha(fs.readFileSync(preclosePath)),
    },
    current_source_receipts: [
      { id: 'current_market_pack', role: 'closing_market_delta', ...postSources.market },
      { id: 'current_sector_board', role: 'closing_candidate_delta', ...postSources.sector },
      { id: 'mops_conferences_1', role: 'closing_conference_and_deck_delta', market: 'sii', ...postSources.sii },
      { id: 'mops_conferences_2', role: 'closing_conference_and_deck_delta', market: 'otc', ...postSources.otc },
    ],
    market_delta: {
      before_as_of: '2026-10-13(Tue)',
      after_as_of: '2026-10-14(Wed)',
      new_sessions: ['2026-10-14(Wed)'],
      rows: pack.rows.filter(row => row.date === pack.as_of).map(row => ({
        date: '2026-10-14(Wed)', market: row.market, index_close: row.index_close,
        index_change_pts: row.index_change_pts, turnover_ntd: row.turnover_ntd,
        advancing: row.breadth.advancing, declining: row.breadth.declining,
        institutional_net_ntd: row.institutional_flows.three_major_total.net_ntd,
      })),
    },
    candidate_delta: {
      top_entered: [], top_exited: [], bottom_entered: [], bottom_exited: [], changed_returns: [],
    },
    conference_delta: {
      mops_ir_as_of: '2026-10-14T15:40:00+08:00',
      mainline_relevance: {
        basis: 'preclose_cross_signal_candidates',
        source: {
          path: `${episodeArg}/editorial-intake.preclose.json`,
          sha256: sha(fs.readFileSync(preclosePath)),
        },
        stock_ids: [],
      },
      pending_after_snapshot: [],
      added_events: [],
      removed_events: [],
      presentation_added: [],
    },
    required_rechecks: ['MOPS_IR_AFTER_SNAPSHOT_MANUAL_RECHECK：snapshot frozen as-of 2026-10-14T15:40:00+08:00。'],
  }
  const postclosePath = path.join(root, episodeArg, 'editorial-intake.postclose-delta.json')
  writeJson(postclosePath, postclose)

  return { preclosePath, postclosePath }
}
