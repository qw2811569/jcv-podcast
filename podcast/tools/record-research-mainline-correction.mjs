#!/usr/bin/env node
// Back up the index before --write. Issuance source refs must already resolve
// under podcast/. Keep the ruling file and the output in the private workspace.
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual, parseArgs } from 'node:util'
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
recorded_at 取執行當下時間，寫入時會更新結算時間和 SHA。
中斷後若已存在 pending-index.json，核對備份與輸入後在同一 --write 指令加 --resume，保留原時間。不得搶鎖。
正式 index、裁決和收據不可提交到公開 repo。退版須成套還原相同時點的 index 和收據目錄，另留原件。
若同時刪改 index 和全部對應收據，需靠獨立備份查驗。`

const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n')

export function recordMainlineCorrection(argv, podcastDir = path.resolve(import.meta.dirname, '..')) {
  const { values } = parseArgs({ args: argv, options: {
    episode: { type: 'string' }, status: { type: 'string' }, issuance: { type: 'string' },
    'ruling-file': { type: 'string' }, 'dry-run': { type: 'boolean' }, write: { type: 'boolean' }, resume: { type: 'boolean' },
  } })
  if (!values.episode || !values.issuance || !values['ruling-file'] || values.status !== 'CLOSED_CASH'
    || (values.resume && !values.write) || Boolean(values.write) === Boolean(values['dry-run'])) throw Error(usage)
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
  const dir = path.join(root, paths.dir)
  const pending = path.join(dir, 'pending-index.json')
  function readPending() {
    if (fs.realpathSync(pending) !== pending || !fs.statSync(pending).isFile()) throw Error('invalid pending index')
    return JSON.parse(fs.readFileSync(pending))
  }
  const now = values.resume ? new Date(readPending().owner_corrections.at(-1).recorded_at) : new Date(Date.now())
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
  if (!values.resume) checkProposedMainlineIndex(root, episode, updated, bundle)
  if (!values.write) return row
  withMainlineSettlementLock(indexFile, () => {
    const current = () => {
      if (!readIndex().equals(before)) throw Error('stale index，請核對原件')
    }
    current()
    const mode = fs.statSync(indexFile).mode & 0o777
    if (values.resume) {
      if (!isDeepStrictEqual(readPending(), updated)) throw Error('pending index 與帳本或本次輸入不符')
      checkProposedMainlineIndex(root, episode, updated)
      current()
      fs.renameSync(pending, indexFile)
      return
    }
    const parent = path.dirname(dir)
    if (!fs.existsSync(parent)) fs.mkdirSync(parent, { mode: 0o700 })
    if (fs.realpathSync(parent) !== parent || fs.existsSync(dir)) throw Error('更正目錄已存在，檢查 --resume')
    // Prepare outside the numbered history. Only this invocation owns staging.
    const staging = fs.mkdtempSync(path.join(path.dirname(indexFile), '.owner-correction-'))
    let published = false
    try {
      const staged = new Map()
      for (const [rel, raw] of bundle) {
        const file = path.join(staging, path.basename(rel))
        fs.writeFileSync(file, raw, { flag: 'wx', mode: 0o600 })
        staged.set(rel, fs.readFileSync(file))
      }
      const candidate = path.join(staging, path.basename(pending))
      fs.writeFileSync(candidate, json(updated), { flag: 'wx', mode: 0o600 })
      fs.chmodSync(candidate, mode)
      checkProposedMainlineIndex(root, episode, updated, staged)
      current()
      fs.renameSync(staging, dir)
      published = true
      current()
      fs.renameSync(pending, indexFile)
    } catch (error) {
      if (published) throw Error(error.message + '；保留 pending-index.json，核對後以 --resume 續作')
      throw error
    } finally {
      if (!published) fs.rmSync(staging, { recursive: true, force: true })
    }
  })
  return row
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    if (process.argv[2] === '--help') console.log(usage)
    else console.log(JSON.stringify(recordMainlineCorrection(process.argv.slice(2)), null, 2))
  } catch (error) { console.error('BLOCK:', error.message); process.exitCode = 1 }
}
