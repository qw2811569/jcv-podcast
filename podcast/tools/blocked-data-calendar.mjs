#!/usr/bin/env node
// Reuse the canonical calendar and conference parser; no parallel date policy.
import fs from 'node:fs'
import { parseResearchMainlineTradingCalendar, isResearchMainlineTradingDay } from './lib/research-mainline-strategy.mjs'
import { readArchivedHolidaySchedule } from './lib/twse-holiday-calendar.mjs'
import { confirmedDualMarketClosure } from './lib/market-closure.mjs'
import { parseMopsConferenceHtml, parseTrackingUniverse } from './lib/editorial-intake.mjs'

const [mode, file, arg] = process.argv.slice(2)
// The official table is for another year (or that year is not published): the
// mirror then looks for the same-year original. Any other failure stays a crash.
const OTHER_YEAR_EXIT = 3
const OTHER_YEAR = new Set(['CALENDAR_YEAR_NOT_COVERED', 'CALENDAR_YEAR_NOT_PUBLISHED'])
if (mode === 'calendar-profile') {
  const calendar = parseResearchMainlineTradingCalendar(fs.readFileSync(file))
  if (calendar.years.length !== 1) throw Error(`calendar-profile 只收單一年度，這份是 ${calendar.years.join('、')}`)
  const dates = []
  for (let d = new Date(`${calendar.year}-01-01T00:00:00Z`); d.getUTCFullYear() === calendar.year; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10)
    if (confirmedDualMarketClosure(iso) || !isResearchMainlineTradingDay(calendar, iso)) dates.push(iso)
  }
  console.log(JSON.stringify({ year: calendar.year, non_trading_dates: dates, canonical_sha256: calendar.sha256,
    source_endpoint: calendar.sources[0],
    canonical_modules: ['podcast/tools/lib/research-mainline-strategy.mjs', 'podcast/tools/lib/market-closure.mjs'] }, null, 2))
} else if (mode === 'calendar' || mode === 'archived-calendar') {
  try {
    const archived = mode === 'archived-calendar' ? readArchivedHolidaySchedule(Number(arg.slice(0, 4))) : null
    if (mode === 'archived-calendar' && !archived) throw Error(`缺 ${arg.slice(0, 4)} 年封存的 TWSE 休市表原件，不得外推`)
    const calendar = parseResearchMainlineTradingCalendar(archived ? archived.bytes : fs.readFileSync(file))
    console.log(JSON.stringify({ is_trading_day: !confirmedDualMarketClosure(arg) && isResearchMainlineTradingDay(calendar, arg),
      closure: confirmedDualMarketClosure(arg), calendar_sha256: calendar.sha256, date: arg }))
  } catch (error) {
    if (!OTHER_YEAR.has(error.code)) throw error
    console.error(error.message)
    process.exitCode = OTHER_YEAR_EXIT
  }
} else if (mode === 'conferences') {
  console.log(JSON.stringify(parseMopsConferenceHtml(fs.readFileSync(file, 'utf8'), { market: arg })))
} else if (mode === 'tracking') {
  console.log(JSON.stringify(parseTrackingUniverse(fs.readFileSync(file, 'utf8'))))
} else throw Error('calendar FILE YYYY-MM-DD | archived-calendar - YYYY-MM-DD | conferences FILE sii|otc | tracking FILE')
