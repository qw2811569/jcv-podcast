import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { createRequire } from 'node:module'
// Keep historical/Friday portable consumers independent of IMAP schema/Ajv.
// Node 24 require(esm) preserves the synchronous checker API; load only on use.
const require = createRequire(import.meta.url)
const helper = name => (...args) => require('../prepare-industry-map.mjs')[name](...args)
const contained = helper('contained'), read = helper('read'), write = helper('write')
const validPacket = helper('validPacket'), dateLabel = helper('dateLabel')
const protectEpisode = helper('protectEpisode'), withIndustryMapLock = helper('withIndustryMapLock')

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const present = (root, relative) => Boolean(fs.lstatSync(contained(root, relative), { throwIfNoEntry: false }))
const fail = reason => { throw Error(`IMAP_BINDING_${reason}`) }

export function industryMapEnabled(contract) {
  return Number(contract.episode) >= 63 && contract.slotType === 'wed'
    && dateLabel(contract.registry.air_date).endsWith('(Wed)')
}

export function deferIndustryMap({ podcastDir, episode, expectedDate, reason }) {
  dateLabel(expectedDate)
  return withIndustryMapLock(podcastDir, root => {
    protectEpisode(root, episode, 'freeze')
    // A refused/corrupt existing edition or consumed state needs repair, never a downgrade.
    for (const name of ['industry-map-packet.json', 'industry-map-consumed.json', 'brief.research.json', 'brief.writing.json']) {
      if (read(root, `${episode}/cowork/${name}`)) return
    }
    if (read(root, `${episode}/cowork/industry-map-deferred.json`)) return
    write(root, `${episode}/cowork/industry-map-deferred.json`, json({
      schema: 'imap.deferred/v1', episode, marketTradeDate: expectedDate,
      marketTradeDateLabel: dateLabel(expectedDate), reason,
      rankingClaims: 'deferred', cacheFallback: false,
    }), true)
  })
}

// Read-only checks validate the edition. A writer sets the durable marker under
// the importer lock before opening packet bytes for actual consumption.
export function resolveIndustryMapBinding({ podcastDir, contract, consume = false }) {
  if (!industryMapEnabled(contract)) return null
  return withIndustryMapLock(podcastDir, root => {
    const episode = contract.episodeArg, date = contract.registry.air_date
    const packetPath = `${episode}/cowork/industry-map-packet.json`
    const consumedPath = `${episode}/cowork/industry-map-consumed.json`
    const deferredPath = `${episode}/cowork/industry-map-deferred.json`
    const markerBytes = read(root, consumedPath), marker = markerBytes ? JSON.parse(markerBytes) : null
    const existingBriefs = ['research', 'writing'].map(phase => read(root, `${episode}/cowork/brief.${phase}.json`))
    if (existingBriefs.some(Boolean) && !marker) fail('CONSUMED_MARKER_MISSING')
    let binding, receipt
    if (marker?.state === 'deferred' || (!present(root, packetPath) && !marker)) {
      const bytes = read(root, deferredPath)
      if (!bytes) fail('FREEZE_OR_DEFERRAL_MISSING')
      receipt = JSON.parse(bytes)
      if (receipt.schema !== 'imap.deferred/v1' || receipt.episode !== episode || receipt.marketTradeDate !== date
        || receipt.marketTradeDateLabel !== dateLabel(date) || receipt.rankingClaims !== 'deferred' || receipt.cacheFallback !== false) fail('DEFERRAL_INVALID')
      if (present(root, packetPath)) fail('DEFERRED_EDITION_CHANGED')
      binding = { state: 'deferred', episode, marketTradeDate: date, packetPath, packetSha256: null,
        receiptPath: deferredPath, receiptSha256: hash(bytes), requiredScenarios: [] }
    } else {
      // Freeze receipts are append-only. Once consumed, only the marker's exact
      // receipt is legal, including when new reuse receipts have been emitted.
      const directory = 'data/industry-map/receipts'
      const paths = marker ? [marker.receiptPath] : fs.readdirSync(`${root}/${directory}`).sort()
        .filter(name => name.startsWith(`${episode}-freeze-`) && name.endsWith('.json')).map(name => `${directory}/${name}`)
      for (const candidatePath of paths) {
        if (typeof candidatePath !== 'string' || !candidatePath.startsWith(`${directory}/${episode}-freeze-`)) fail('RECEIPT_PATH')
        const bytes = read(root, candidatePath)
        if (!bytes) fail('RECEIPT_MISSING')
        let candidate
        try {
          candidate = JSON.parse(bytes)
        } catch (error) {
          if (marker) throw error
          continue
        }
        if (candidate.schema === 'imap.consumer-receipt/v1' && candidate.episode === episode && candidate.mode === 'freeze'
          && candidate.expectedMarketTradeDate === date && candidate.marketTradeDate === date
          && candidate.plan?.report === 'ready' && candidate.plan?.action === 'freeze-new'
          && candidate.candidate?.status === 'ok' && Object.values(candidate.candidate?.checks ?? {}).length === 4
          && Object.values(candidate.candidate.checks).every(value => value === true)
          && candidate.candidate.packetSha256 === candidate.packetSha256 && candidate.candidate.releaseId === candidate.releaseId
          && candidate.candidate.marketTradeDate === date) {
          receipt = candidate
          binding = { state: 'ready', episode, marketTradeDate: date, packetPath, packetSha256: candidate.packetSha256,
            receiptPath: candidatePath, receiptSha256: hash(bytes), requiredScenarios: candidate.requiredScenarios ?? [] }
          break
        }
      }
      if (!binding) fail('FREEZE_RECEIPT_INVALID')
    }
    const expectedMarker = { schema: 'imap.consumed/v1', ...binding }
    if (marker && !isDeepStrictEqual(marker, expectedMarker)) fail('CONSUMED_SHA_DRIFT')
    // Existing research/writing editions must be identical even before a new
    // phase is built; never rebind a writing brief from a later research receipt.
    for (const bytes of existingBriefs.filter(Boolean)) {
      const brief = JSON.parse(bytes)
      if (!isDeepStrictEqual(brief.industry_map, binding)) fail('BRIEF_EDITION_DRIFT')
    }
    const sourceFreeze = read(root, `${episode}/cowork/source-freeze.json`)
    if (sourceFreeze && existingBriefs[0]) {
      const refs = JSON.parse(existingBriefs[0]).required_inputs.filter(input => ['industry_map_packet', 'industry_map_freeze_receipt'].includes(input.role))
      if (!isDeepStrictEqual(JSON.parse(sourceFreeze).input_refs, refs)) fail('SOURCE_FREEZE_REFS_DRIFT')
    }
    if (consume && !marker) write(root, consumedPath, json(expectedMarker), true)
    if (binding.state === 'ready') {
      const bytes = read(root, packetPath)
      if (!bytes || hash(bytes) !== binding.packetSha256) fail('PACKET_SHA_DRIFT')
      const packet = JSON.parse(bytes)
      if (!validPacket(packet) || packet.marketTradeDate !== date || packet.releaseId !== receipt.releaseId
        || packet.coverage.directions !== 20 || packet.coverage.repriced !== 20 || packet.coverage.notRepriced.length
        || packet.directions.length !== 20 || packet.directions.some(d => d.close.date !== date)
        || packet.judgment.sha256 !== receipt.judgmentSha256 || packet.rubric.sha256 !== receipt.rubricSha256
        || !binding.requiredScenarios.every(s => packet.directions.some(d => d.representative.code === s.code && d.scenarios.some(x => x.id === s.id && x.adopted)))) fail('PACKET_INVALID')
    }
    return binding
  })
}
