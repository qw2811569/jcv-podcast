#!/usr/bin/env node
// Reuse the canonical calendar and conference parser; no parallel date policy.
import fs from 'node:fs'
import { parseResearchMainlineTradingCalendar, isResearchMainlineTradingDay } from './lib/research-mainline-strategy.mjs'
import { confirmedDualMarketClosure } from './lib/market-closure.mjs'
import { parseMopsConferenceHtml, parseTrackingUniverse } from './lib/editorial-intake.mjs'

const [mode, file, arg] = process.argv.slice(2)
if (mode === 'calendar') {
  const calendar = parseResearchMainlineTradingCalendar(fs.readFileSync(file))
  console.log(JSON.stringify({ is_trading_day: !confirmedDualMarketClosure(arg) && isResearchMainlineTradingDay(calendar, arg),
    closure: confirmedDualMarketClosure(arg), calendar_sha256: calendar.sha256, date: arg }))
} else if (mode === 'conferences') {
  console.log(JSON.stringify(parseMopsConferenceHtml(fs.readFileSync(file, 'utf8'), { market: arg })))
} else if (mode === 'tracking') {
  console.log(JSON.stringify(parseTrackingUniverse(fs.readFileSync(file, 'utf8'))))
} else throw Error('calendar FILE YYYY-MM-DD | conferences FILE sii|otc | tracking FILE')
