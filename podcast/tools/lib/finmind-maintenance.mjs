// Calendar policy only. Recording-day and quota policy belong to the research gate.
export const FINMIND_MAINTENANCE = 'FINMIND_MAINTENANCE'
export const FINMIND_MAINTENANCE_EXIT = 75
const MAINTENANCE_MESSAGE = `${FINMIND_MAINTENANCE}：FinMind 維護中（台北週日 00:00 至 07:00），未送出這次請求。`
const taipei = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Taipei', weekday: 'short', hour: '2-digit', hourCycle: 'h23',
})

export function inFinMindMaintenance(now = new Date()) {
  const parts = taipei.formatToParts(now)
  return parts.find(p => p.type === 'weekday').value === 'Sun' &&
    Number(parts.find(p => p.type === 'hour').value) < 7
}

export class FinMindMaintenanceError extends Error {
  constructor() {
    super(MAINTENANCE_MESSAGE)
    this.code = FINMIND_MAINTENANCE
  }
}

export function assertFinMindAvailable(now) {
  if (inFinMindMaintenance(now)) throw new FinMindMaintenanceError()
}

// Only use this for an identified FinMind child command; 75 alone is not a receipt.
export function childFinMindMaintenance(status, stderr) {
  return status === FINMIND_MAINTENANCE_EXIT &&
    String(stderr ?? '').split('\n').some(line => line.startsWith(FINMIND_MAINTENANCE + '：'))
}
