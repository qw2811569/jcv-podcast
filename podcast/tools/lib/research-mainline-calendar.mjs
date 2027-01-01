// Canonical trading-day resolution for research-mainline weekly windows.
// Accounts for both the official TWSE holiday calendar and temporary dual-market closures.
import { addCalendarDays } from './calendar-date.mjs'
import { confirmedDualMarketClosure } from './market-closure.mjs'
import {
  isResearchMainlineTradingDay,
  researchMainlineWeekFriday,
  researchMainlineWeekMonday,
  validateResearchMainlineDate,
} from './research-mainline-strategy.mjs'

/**
 * Return the trading days (YYYY-MM-DD) in the Monday–Friday week after selectionDate.
 * @param {{ selectionDate: string, getCalendarForYear: (year: number) => any }} options
 * @returns {string[]}
 */
export function resolveNextWeekTradingDays({ selectionDate, getCalendarForYear }) {
  validateResearchMainlineDate(selectionDate, 'selectionDate')
  const nextMonday = addCalendarDays(researchMainlineWeekMonday(selectionDate), 7)
  /** @type {string[]} */
  const days = []
  for (let offset = 0; offset < 5; offset += 1) {
    const day = addCalendarDays(nextMonday, offset)
    const cal = getCalendarForYear(Number(day.slice(0, 4)))
    if (isResearchMainlineTradingDay(cal, day) && !confirmedDualMarketClosure(day)) {
      days.push(day)
    }
  }
  return days
}

/**
 * Return the last trading day (YYYY-MM-DD) in the Monday–Friday week containing weekDate.
 * @param {{ weekDate: string, getCalendarForYear: (year: number) => any }} options
 * @returns {string}
 */
export function resolveLastTradingDayInWeek({ weekDate, getCalendarForYear }) {
  validateResearchMainlineDate(weekDate, 'weekDate')
  const monday = researchMainlineWeekMonday(weekDate)
  for (let offset = 4; offset >= 0; offset -= 1) {
    const day = addCalendarDays(monday, offset)
    const cal = getCalendarForYear(Number(day.slice(0, 4)))
    if (isResearchMainlineTradingDay(cal, day) && !confirmedDualMarketClosure(day)) {
      return day
    }
  }
  const friday = researchMainlineWeekFriday(weekDate)
  throw new Error(`${monday}–${friday} 整週休市，找不到最後交易日`)
}
