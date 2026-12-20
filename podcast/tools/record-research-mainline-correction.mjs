#!/usr/bin/env node
// Back up the index before --write. Issuance source refs must already resolve
// under podcast/. Keep the ruling file and the output in the private workspace.
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { buildSettlement, withMainlineSettlementLock } from './settle-research-mainline.mjs'
import { checkProposedMainlineIndex } from './check-research-mainline-strategy.mjs'
import {
  CANONICAL_RESEARCH_MAINLINE_INDEX as INDEX, correctionPaths, effectiveMainlineEntries,
  normalizeResearchMainlineEpisode, researchMainlineSha256Bytes as sha, validateResearchMainlineIndex,
} from './lib/research-mainline-strategy.mjs'

const usage = `record-research-mainline-correction.mjs --episode epNN --status CLOSED_CASH --issuance <path> --ruling-file <path> (--dry-run | --write)
先備份帳本，先預覽再寫入。兩個輸入路徑相對於工作目錄，名單來源須已放在 podcast/ 的原引用路徑。
裁決檔 JSON 欄位為 ruling（沿用 amendment_authority.ruling）、issuance_produced_at（含時區）、issued_at_simulated（boolean）。
recorded_at 取執行當下時間，寫入時會更新結算時間和 SHA。`

const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n')

export function recordMainlineCorrection(argv, podcastDir = path.resolve(import.meta.dirname, '..')) {
  const { values } = parseArgs({ args: argv, options: {
    episode: { type: 'string' }, status: { type: 'string' }, issuance: { type: 'string' },
    'ruling-file': { type: 'string' }, 'dry-run': { type: 'boolean' }, write: { type: 'boolean' },
  } })
  if (!values.episode || !values.issuance || !values['ruling-file'] || values.status !== 'CLOSED_CASH'
    || Boolean(values.write) === Boolean(values['dry-run'])) throw Error(usage)
  const root = fs.realpathSync(podcastDir)
  const episode = normalizeResearchMainlineEpisode(values.episode)
  const indexFile = path.join(root, INDEX)
  const readIndex = () => {
    if (fs.realpathSync(indexFile) !== indexFile) throw Error('index symlink')
    return fs.readFileSync(indexFile)
  }
  const before = readIndex()
  const index = validateResearchMainlineIndex(JSON.parse(before))
  const entry = effectiveMainlineEntries(index).find(item => item.episode === episode)
  if (!entry?.settlement_ref) throw Error('找不到已結算的週次')
  const issuanceBytes = fs.readFileSync(values.issuance)
  const issuance = JSON.parse(issuanceBytes)
  if (issuance.calls?.length !== 1 || issuance.calls[0]?.kind !== 'CASH') throw Error('需要一筆 CASH 名單')
  const { ruling, issuance_produced_at, issued_at_simulated } = JSON.parse(fs.readFileSync(values['ruling-file']))
  const paths = correctionPaths(index.owner_corrections?.length ?? 0)
  const now = new Date(Date.now())
  const issuanceRef = { path: paths.issuance, sha256: sha(issuanceBytes) }
  const settlement = buildSettlement({ issuance, issuanceRef, now, priceEvidence: null })
  settlement.reason = '依本人改判追加空手結算，實際產出時間見更正紀錄。'
  const bytes = json(settlement)
  const row = {
    episode, sequence: entry.sequence, replaces_settlement_ref: entry.settlement_ref,
    issuance_ref: issuanceRef, settlement_ref: { path: paths.settlement, sha256: sha(bytes) },
    status: values.status, ruling, recorded_at: now.toISOString(), issuance_produced_at, issued_at_simulated,
  }
  const updated = validateResearchMainlineIndex({
    ...index, owner_corrections: [...(index.owner_corrections ?? []), row],
  }, { previous: index })
  const original = index.entries.find(item => item.episode === episode)
  const bundle = new Map([[paths.issuance, issuanceBytes], [paths.settlement, bytes],
    [paths.receipt, json({ original, correction: row })]])
  checkProposedMainlineIndex(root, episode, updated, bundle)
  if (values.write) {
    withMainlineSettlementLock(indexFile, () => {
      const current = () => {
        if (!readIndex().equals(before)) throw Error('stale index，請核對原件')
      }
      current()
      const dir = path.join(root, paths.dir)
      const parent = path.dirname(dir)
      if (!fs.existsSync(parent)) fs.mkdirSync(parent, { mode: 0o700 })
      if (fs.realpathSync(parent) !== parent) throw Error('correction directory symlink')
      // Reserve one ordinal. Interrupted writes remain visible and block reuse.
      fs.mkdirSync(dir, { mode: 0o700 })
      for (const [rel, raw] of bundle) fs.writeFileSync(path.join(root, rel), raw, { flag: 'wx', mode: 0o600 })
      const temporary = indexFile + '.' + randomUUID() + '.tmp'
      fs.writeFileSync(temporary, json(updated), { flag: 'wx', mode: 0o600 })
      checkProposedMainlineIndex(root, episode, updated)
      current()
      fs.renameSync(temporary, indexFile)
    })
  }
  return row
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    if (process.argv[2] === '--help') console.log(usage)
    else console.log(JSON.stringify(recordMainlineCorrection(process.argv.slice(2)), null, 2))
  } catch (error) { console.error('BLOCK:', error.message); process.exitCode = 1 }
}
