import path from 'node:path'
import { fileURLToPath } from 'node:url'
// 只決定新 Friday 收料時窗；來源有效性仍由原 collector/preview checker 決定。
export function fridayCardsRetryPolicy(now = new Date()) {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) throw Error('FRIDAY_RETRY_INVALID_TIME')
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit',
    day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value]))
  const date = `${p.year}-${p.month}-${p.day}`
  const minute = Number(p.hour) * 60 + Number(p.minute)
  return { date, display_date: `${date}(${p.weekday})`, retryPreview: date >= '2026-10-23' && p.weekday === 'Fri' && minute >= 930 && minute <= 1320 }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(fridayCardsRetryPolicy(process.argv[2] ? new Date(process.argv[2]) : new Date()).retryPreview ? 'retry' : 'skip') }
  catch { console.error('FRIDAY_RETRY_POLICY_INVALID'); process.exitCode = 2 }
}
