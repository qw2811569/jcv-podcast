import crypto from 'node:crypto'
import { buildRevealScanContract, sealTradingCalendar } from '../collect-reveal-scan.mjs'
const hash = value => crypto.createHash('sha256').update(value).digest('hex')
export function outcome(issuance) {
  const lock = issuance.outcome_lock, codes = lock.scoring_population.codes
  const dates = ['2026-10-08', '2026-10-09', '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16']
  const observations = dates.map(date => ({ date, status: date === '2026-10-09' ? 'CLOSED' : 'COMPLETE', twse_source_sha256: hash(date + 'twse'), tpex_source_sha256: hash(date + 'tpex') }))
  const calendar = sealTradingCalendar({ contract_version: 'dual-market-session-calendar-v1', fetch_policy: 'force_refresh', observations })
  const marketDays = Object.fromEntries(dates.map(date => [date, { status: date === '2026-10-09' ? 'CLOSED' : 'COMPLETE', ...Object.fromEntries(['twse', 'tpex'].map(m => [m, { raw_sha256: hash(date + m), url: m === 'twse' ? `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${date.replaceAll('-', '')}&type=ALLBUT0999&response=json` : `https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${date.replaceAll('-', '/')}&id=&response=json`, quotes: Object.fromEntries(codes.filter(c => issuance.outcome_calls.find(x => x.code === c).market === (m === 'twse' ? '上市' : '上櫃')).map(c => [c, { name: issuance.outcome_calls.find(x => x.code === c).name, close: date === '2026-10-08' ? 100 : c === '2449' ? 106 : c === '6488' ? 96 : 100 }])) }])) }]))
  return buildRevealScanContract({ episodeArg: String(lock.episode).toLowerCase(), lock, sourceCalls: issuance.outcome_calls, calendar, marketDays,
    benchmark: { name: '發行量加權股價報酬指數', start_date: '2026-10-08', end_date: '2026-10-16', start_value: 100, end_value: 101, return_pct: 1, source_urls: ['20261008', '20261016'].map(d => `https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${d}&type=IND&response=json`), raw_sha256: [hash('index-start'), hash('index-end')] },
    corporateActions: [], corporateActionSources: [{ source_id: 'twse_corporate_actions', dataset: 'TWSE TWT49U/TWT49UDetail', url: 'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate=20261008&endDate=20261016&response=json', raw_sha256: hash('twse-actions') }, { source_id: 'tpex_corporate_actions', dataset: 'TPEx tpex_exright_prepost', url: 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost', raw_sha256: hash('tpex-actions') }],
    exclusionChecks: { twse_reduction_resume_rows: 0, twse_par_value_resume_rows: 0, tpex_target_suspension_rows: 0, sources: [ ['TWSE TWTAUU', 'https://www.twse.com.tw/exchangeReport/TWTAUU?startDate=20251016&endDate=20261016&response=json'], ['TWSE TWTB8U', 'https://www.twse.com.tw/exchangeReport/TWTB8U?startDate=20251016&endDate=20261016&response=json'], ['TPEx tpex_spendi_history', 'https://www.tpex.org.tw/openapi/v1/tpex_spendi_history'] ].map(([dataset, url]) => ({ dataset, url, raw_sha256: hash(dataset) })) } })
}

