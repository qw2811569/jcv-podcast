import { refreshVerifiedClosureBundle } from './closure-witness.mjs'

// 錄音日與交易日分開。此筆只允許已由上市、上櫃兩市場官方公告核對的休市日；
// 不用「當日 API 沒資料」推斷休市，避免把資料源故障當成零交易。
// TWSE: https://www.twse.com.tw/holidaySchedule/holidaySchedule?response=html
// TPEx: https://www.tpex.org.tw/storage/eb_data/11509/11503027221.html
// 2026-10-09 TPEx: https://www.tpex.org.tw/storage/eb_data/11411/114007545811-1.pdf
// 2026-10-23 TWSE: https://www.twse.com.tw/staticFiles/news/news/tsecnews/8a8216d6a0fa351b01a1638507940202.pdf
// 2026-10-23 TPEx: https://www.tpex.org.tw/www/zh-tw/news/detail?id=23117
const CLOSED_AIR_DATES = Object.freeze({
  '2026-09-25': Object.freeze({ last_complete_session: '2026-09-24', reason: '中秋節' }),
  '2026-09-28': Object.freeze({ last_complete_session: '2026-09-24', reason: '教師節' }),
  '2026-10-09': Object.freeze({ last_complete_session: '2026-10-08', reason: '國慶日補假' }),
  '2026-10-23': Object.freeze({ last_complete_session: '2026-10-22', reason: '薔琵颱風全日休市' }),
})

export function confirmedDualMarketClosure(airDate, sourceBundle = null) {
  if (sourceBundle !== null) {
    const fresh = refreshVerifiedClosureBundle(sourceBundle)
    if (fresh.affected_date !== airDate) throw Error('CLOSURE_SOURCE_BUNDLE_INVALID')
    return closureFromBundle(fresh)
  }
  return CLOSED_AIR_DATES[airDate] ?? null
}

function closureFromBundle(bundle) {
  return Object.freeze({ last_complete_session: null, reason: '官方臨時全日休市', source_generation: bundle.generation })
}

export function consumeVerifiedClosure(airDate, snapshot, expectedRef) {
  if (expectedRef === undefined) throw Error('CLOSURE_EXPECTED_REF_REQUIRED')
  const fresh = refreshVerifiedClosureBundle(snapshot, expectedRef)
  if (fresh.affected_date !== airDate) throw Error('CLOSURE_SOURCE_BUNDLE_INVALID')
  return closureFromBundle(fresh)
}

export const CLOSED_AIR_DATE_RECHECK = '2026-09-25 上市與上櫃中秋節休市；行情截至 2026-09-24，不存在 2026-09-25 收盤或當日法人資料。'

export function requiredClosureRecheck(airDate) {
  const closure = confirmedDualMarketClosure(airDate)
  if (!closure) return null
  if (airDate === '2026-09-25') return CLOSED_AIR_DATE_RECHECK
  return `${airDate} 上市與上櫃${closure.reason}休市；行情截至 ${closure.last_complete_session}，不存在 ${airDate} 收盤或當日法人資料。`
}
