import { dateLabel } from '../prepare-industry-map.mjs'
import { createHash } from 'node:crypto'
export function syntheticImapPacket(date = '2026-10-14', id = '20261014-1610-01234567') {
  return { schema: 'imap.packet/v1', releaseId: id, marketTradeDate: date,
    marketTradeDateLabel: dateLabel(date), evaluationDate: date,
    judgment: { bundleId: 'synthetic-test', sha256: 'a'.repeat(64), approvedAt: date },
    rubric: { version: 'synthetic', sha256: 'b'.repeat(64) }, baselineRef: null,
    coverage: { directions: 20, repriced: 20, notRepriced: [] },
    directions: Array.from({ length: 20 }, (_, i) => ({ directionId: i + 1,
      direction: `synthetic-${i}`, status: 'scored', representative: { code: String(1000 + i), name: 'synthetic' },
      close: { value: '10', date }, scores: { total: 10, rank: i + 1,
        breakdown: { 轉: 0, 缺: 0, 漲: 0, 財: 10, valuation: 0, catalyst: 0 } },
      seat: 'none', seatExclusions: [], valuation: { method: 'none', quality: null, comparable: false,
        window: null, fairValue: null, upsidePct: null, bandPct: null, valuationScore: 0, thresholds: [] },
      majorGaps: [], factorGaps: [], expiry: { expired: [], epsWindowStale: false },
      headline: 'synthetic fixture', scenarios: [], rankingSensitivity: [], diff: { reasons: [], before: null },
      sources: [], internalSourceCount: 0 })) }
}

export function syntheticImapReader(packet = syntheticImapPacket(), statusOverride = {}) {
  const raw = Buffer.from(JSON.stringify(packet) + '\n')
  const sha256 = createHash('sha256').update(raw).digest('hex')
  const objects = {
    latest: { releaseId: packet.releaseId, packetSha256: sha256, marketTradeDate: packet.marketTradeDate, status: 'normal', statusReleaseId: packet.releaseId },
    [`release ${packet.releaseId}`]: { schema: 'imap.public-release/v1', releaseId: packet.releaseId, marketTradeDate: packet.marketTradeDate, judgment: packet.judgment, rubric: packet.rubric, coverage: packet.coverage, files: { 'packet.json': { bytes: raw.length, sha256 } } },
    status: { schema: 'imap.status/v1', activeReleaseId: packet.releaseId, status: 'normal', reasonCode: 'OK', consecutiveFailures: 0, ...statusOverride },
  }
  return command => ({ status: 0, stdout: command.startsWith('packet ') ? raw : Buffer.from(JSON.stringify(objects[command])) })
}
