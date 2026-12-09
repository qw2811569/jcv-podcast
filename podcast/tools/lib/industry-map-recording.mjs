import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { industryMapEnabled } from './industry-map-binding.mjs'

// Historical/Friday recording consumers do not load IMAP schema/Ajv.
const require = createRequire(import.meta.url)
const helpers = () => require('../prepare-industry-map.mjs')
const releasePattern = /^[0-9]{8}-[0-9]{4}-[0-9a-f]{8}$/u
const hash = value => createHash('sha256').update(value).digest('hex')

export function inspectIndustryMapRecording({ podcastDir, contract, reader = null, now = new Date() }) {
  if (!industryMapEnabled(contract)) return []
  const { read, write, contained, fetch, dateLabel, createProducerReader } = helpers()
  const root = fs.realpathSync(podcastDir), episode = contract.episodeArg
  const frozen = read(root, `${episode}/cowork/industry-map-packet.json`)
  if (!frozen) return [] // Deferred editions contain no IMAP ranking source.
  try {
    const packet = JSON.parse(frozen), id = packet.releaseId
    if (!releasePattern.test(id ?? '') || id.length !== 22) throw Error('IMAP_FROZEN_INVALID')
    const registry = read(root, 'episode-registry.json')
    const recorded = ['recorded', 'published'].includes(contract.registry.status)
      || ['recorded', 'published'].includes(registry ? JSON.parse(registry).episodes?.[episode]?.status : null)
      || ['recording-binding.json', 'cowork/recording-completed.json'].some(file =>
        fs.lstatSync(contained(root, `${episode}/${file}`), { throwIfNoEntry: false }))
    const latchPath = `${episode}/cowork/industry-map-invalidated.json`
    const latchBytes = read(root, latchPath)
    let mismatch = latchBytes ? JSON.parse(latchBytes) : null
    if (mismatch && (mismatch.releaseId !== id || mismatch.packetSha256 !== hash(frozen))) throw Error('IMAP_MISMATCH_RECEIPT_DRIFT')
    if (!mismatch) {
      // JP-24: this host's producer release, read-only (the SSH reader's GCP host is retired).
      const remote = reader ?? createProducerReader()
      const readRemote = command => JSON.parse(fetch(remote, command))
      const status = readRemote('status')
      if (status.schema !== 'imap.status/v1') throw Error('IMAP_MISMATCH_STATUS_UNKNOWN')
      const release = readRemote(`release ${id}`)
      if (release.schema !== 'imap.public-release/v1' || release.releaseId !== id) throw Error('IMAP_MISMATCH_RELEASE_UNKNOWN')
      const sources = [{ source: 'status', value: status }, { source: `release ${id}`, value: release }]
      // Full manifests retain the comparison even when the current status changes.
      const fullId = status.earlyComparison?.fullReleaseId
      if (fullId && fullId !== id) {
        if (!releasePattern.test(fullId) || fullId.length !== 22) throw Error('IMAP_MISMATCH_RELEASE_UNKNOWN')
        const full = readRemote(`release ${fullId}`)
        if (full.schema !== 'imap.public-release/v1' || full.releaseId !== fullId) throw Error('IMAP_MISMATCH_RELEASE_UNKNOWN')
        sources.push({ source: `release ${fullId}`, value: full })
      }
      const affected = sources.filter(({ value }) => value.earlyComparison?.earlyReleaseId === id
        && (value.earlyComparison.state === 'earlyMismatch' || value.earlyMismatch === true))
      if (!affected.length) {
        // Never assign a bare current mismatch to an unrelated frozen release.
        if (status.earlyMismatch === true && !status.earlyComparison?.earlyReleaseId) throw Error('IMAP_MISMATCH_RELEASE_UNIDENTIFIED')
        return []
      }
      mismatch = { schema: 'imap.ranking-invalidation/v1', episode, releaseId: id,
        packetSha256: hash(frozen), marketTradeDateLabel: dateLabel(packet.marketTradeDate),
        observedAt: now.toISOString(), reason: 'earlyMismatch', newRevisionRequired: true,
        evidence: affected.map(({ source, value }) => ({ source, sha256: hash(JSON.stringify(value)), comparison: value.earlyComparison })) }
      if (!recorded) write(root, latchPath, Buffer.from(JSON.stringify(mismatch, null, 2) + '\n'), true)
    }
    const message = `IMAP_EARLY_MISMATCH ${id}：受影響的 IMAP 排名主張禁止錄音；保留凍結副本，須開新 revision 核對／移除受影響主張並重審。`
    if (!recorded) return [message]
    const file = contained(root, `${episode}/recording-corrections.md`)
    const key = `IMAP_EARLY_MISMATCH:${id}:${hash(frozen)}`
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
    if (!old.includes(key)) {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.appendFileSync(file, `${old && !old.endsWith('\n') ? '\n' : ''}\n- ${dateLabel(now.toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' }))} ${key}：P4 對帳否定本集凍結早版的 IMAP 排名；已錄／已發布事實保留，要求新 revision 更正／下集回收。\n`, { mode: 0o600 })
    }
    return [`IMAP_CORRECTION_REQUIRED ${id}：已錄／已發布；更正列已保留於 ${episode}/recording-corrections.md，要求新 revision，不覆寫凍結副本。`]
  } catch (error) {
    return [`IMAP_MISMATCH_CHECK_BLOCKED：無法驗證凍結版 IMAP 排名是否遭否定（${error.message}）；不得宣稱該排名可錄。`]
  }
}
