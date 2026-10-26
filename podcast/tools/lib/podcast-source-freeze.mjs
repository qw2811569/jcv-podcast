// 研究來源凍結（podcast-source-freeze/v1）的共用實作。
//
// freezeResearchSources 是由 run-podcast-author-job.mjs 原 closure 逐行抽出的同一段寫入邏輯：
// 主筆 job 在 model 消費研究 brief 前呼叫，語意、錯誤字串、收據欄位與 rollback 責任都不變；
// 錯誤類別、safeFile／fingerprint 與 step 記錄由 caller 注入，這裡不新增主筆權限或另一種 proof。
//
// inspectSourceFreeze 是唯讀消費端：web normal staging 只能讀「已有效」的凍結，缺件回
// WAITING_SOURCE_FREEZE，絕不為了出 packet 先凍結正在製作的研究原料。
import fs from 'node:fs'
import path from 'node:path'

import { resolveIndustryMapBinding } from './industry-map-binding.mjs'
import { freezeBoundMethods, readActiveBoundMethodSnapshots } from './bound-method-snapshots.mjs'
import { SHA, hash, regularWithin } from './bound-method-snapshots-read.mjs'

export const SOURCE_FREEZE_SCHEMA = 'podcast-source-freeze/v1'
export const METHOD_SNAPSHOT_FIRST_EPISODE = 58
export const IMAP_FREEZE_ROLES = Object.freeze(['industry_map_packet', 'industry_map_freeze_receipt'])

export const sourceFreezeRelative = episode => `${episode}/cowork/source-freeze.json`
const researchBriefRelative = episode => `${episode}/cowork/brief.research.json`

// sourceFreezeFile 由 caller 在原位置（取 guard 後、任何 model 呼叫前）以自己的 safeFile 解析一次，
// 失敗前 rollback 也由 caller 對同一路徑負責；這裡不重解析，避免改變原檢查時點。
export function freezeResearchSources({
  root, episode: ep, entry, windowId, attempt, expectedSha = null,
  sourceFreezeFile, safeFile, fingerprint, record, fail = message => new Error(message), nativeWriter = null,
}) {
  let existing = null
  try { existing = JSON.parse(fs.readFileSync(sourceFreezeFile, 'utf8')) } catch (error) {
    if (error.code !== 'ENOENT') throw fail(`AUTHOR_SOURCE_FREEZE_INVALID ${error.message}`)
  }
  const briefSha = fingerprint(root, researchBriefRelative(ep))
  if (!briefSha) throw fail('AUTHOR_SOURCE_FREEZE_MISSING_RESEARCH_BRIEF')
  if (expectedSha && briefSha !== expectedSha) throw fail('AUTHOR_CONTEXT_PRESPAWN_DRIFT')
  // EP58+ preserves the exact method/ruling bytes before a model reads the
  // brief. Root method docs can evolve for the next episode, but the version
  // that shaped this one must remain recoverable even if it was uncommitted.
  if (Number(ep.slice(2)) >= METHOD_SNAPSHOT_FIRST_EPISODE) {
    let methodSnapshot
    try { methodSnapshot = freezeBoundMethods({ podcastDir: root, episode: ep, briefSha256: briefSha }) }
    catch (error) { throw fail(`AUTHOR_METHOD_SNAPSHOT_BLOCKED ${error.message}`) }
    if (methodSnapshot.changed) record('method-snapshots', methodSnapshot)
  }
  const industryMap = resolveIndustryMapBinding({ podcastDir: root, contract: { episode: ep.slice(2), episodeArg: ep, slotType: entry.slot_type, registry: entry } })
  const imapRefs = industryMap ? JSON.parse(fs.readFileSync(safeFile(root, researchBriefRelative(ep)))).required_inputs.filter(input => IMAP_FREEZE_ROLES.includes(input.role)) : null
  if (existing) {
    if (imapRefs && JSON.stringify(existing.input_refs) !== JSON.stringify(imapRefs)) throw fail('AUTHOR_IMAP_SOURCE_FREEZE_DRIFT')
    if (existing.schema_version !== SOURCE_FREEZE_SCHEMA || existing.episode !== ep || existing.brief_research_sha256 !== briefSha) {
      throw fail('AUTHOR_SOURCE_FREEZE_DRIFT')
    }
    return false
  }
  if (nativeWriter !== null && (nativeWriter?.schema !== 'podcast-native-writer-freeze/v1' ||
      typeof nativeWriter.request_id !== 'string' || !['normal', 'future-prepare'].includes(nativeWriter.mode) ||
      typeof nativeWriter.observed_at !== 'string' || !Number.isFinite(Date.parse(nativeWriter.observed_at)))) {
    throw fail('AUTHOR_NATIVE_FREEZE_PROVENANCE_INVALID')
  }
  const receipt = {
    schema_version: SOURCE_FREEZE_SCHEMA, episode: ep, air_date: entry.air_date,
    ...(imapRefs ? { input_refs: imapRefs } : {}),
    brief_research_sha256: briefSha, created_at: new Date().toISOString(),
    created_by: nativeWriter ? 'podcast-native-writer' : 'claude-code-author', window: windowId, attempt,
    ...(nativeWriter ? { native_writer: { request_id: nativeWriter.request_id, mode: nativeWriter.mode,
      observed_at: nativeWriter.observed_at, air_date: entry.air_date } } : {}),
    note: '主筆開始消費研究 brief 後，盤後 producer 不得自動重抓或覆寫本集研究原料。',
  }
  atomic(sourceFreezeFile, receipt)
  try {
    if (fingerprint(root, researchBriefRelative(ep)) !== briefSha) {
      throw fail('AUTHOR_CONTEXT_PRESPAWN_DRIFT')
    }
    record('source-freeze', { path: sourceFreezeRelative(ep), brief_research_sha256: briefSha })
  } catch (error) {
    fs.unlinkSync(sourceFreezeFile)
    throw error
  }
  return true
}

// 與 author job 的 atomic() 同一寫法：同目錄 temp + rename，0600。
function atomic(file, value) {
  const temp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(temp, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  fs.renameSync(temp, file)
}

// 唯讀：驗既有凍結仍綁同一份 research brief bytes（含 EP58+ 方法快照與 IMAP refs），
// 回傳可 readback 的 SHA／bytes。任何寫入、補凍結、修復都不在這裡。
export function inspectSourceFreeze({ podcastDir, episode, entry }) {
  const root = path.resolve(podcastDir)
  if (!/^ep[1-9][0-9]*$/u.test(String(episode ?? ''))) return { status: 'SOURCE_FREEZE_INVALID', errors: [`episode ${String(episode)}`] }
  let freezeFile
  try { freezeFile = regularWithin(root, sourceFreezeRelative(episode)) } catch (error) {
    if (error.code === 'ENOENT') return { status: 'WAITING_SOURCE_FREEZE', errors: [`${sourceFreezeRelative(episode)} 尚未由主筆 job 凍結`] }
    return { status: 'SOURCE_FREEZE_INVALID', errors: [error.message] }
  }
  let briefFile
  try { briefFile = regularWithin(root, researchBriefRelative(episode)) } catch (error) {
    return { status: 'SOURCE_FREEZE_INVALID', errors: [`research brief：${error.message}`] }
  }
  const freezeBytes = fs.readFileSync(freezeFile)
  const briefBytes = fs.readFileSync(briefFile)
  const briefSha = hash(briefBytes)
  let freeze
  try { freeze = JSON.parse(freezeBytes) } catch (error) { return { status: 'SOURCE_FREEZE_INVALID', errors: [error.message] } }
  const errors = []
  if (freeze?.schema_version !== SOURCE_FREEZE_SCHEMA) errors.push('schema_version 不符')
  if (freeze?.episode !== episode) errors.push('episode 不符')
  if (!SHA.test(freeze?.brief_research_sha256 ?? '') || freeze.brief_research_sha256 !== briefSha) errors.push('brief_research_sha256 與現行 research brief 不符')
  if (freeze?.air_date !== undefined && freeze.air_date !== entry?.air_date) errors.push('air_date 不符')
  let industryMap = null
  try {
    industryMap = resolveIndustryMapBinding({ podcastDir: root, contract: { episode: episode.slice(2), episodeArg: episode, slotType: entry?.slot_type, registry: entry } })
  } catch (error) { errors.push(`industry map binding：${error.message}`) }
  if (industryMap) {
    const imapRefs = JSON.parse(briefBytes).required_inputs.filter(input => IMAP_FREEZE_ROLES.includes(input.role))
    if (JSON.stringify(freeze?.input_refs) !== JSON.stringify(imapRefs)) errors.push('IMAP input_refs 漂移')
  }
  if (errors.length) return { status: 'SOURCE_FREEZE_DRIFT', errors }
  let methodManifest = null
  if (Number(episode.slice(2)) >= METHOD_SNAPSHOT_FIRST_EPISODE) {
    try { methodManifest = readActiveBoundMethodSnapshots({ podcastDir: root, episode }) }
    catch (error) { return { status: 'METHOD_SNAPSHOT_BLOCKED', errors: [error.message] } }
  }
  const manifestRelative = `${episode}/cowork/method-snapshots/manifest.json`
  return {
    status: 'SOURCE_FREEZE_VALID', errors: [],
    freeze: { path: sourceFreezeRelative(episode), sha256: hash(freezeBytes), bytes: freezeBytes.length },
    research_brief: { path: researchBriefRelative(episode), sha256: briefSha, bytes: briefBytes.length },
    method_manifest: methodManifest ? (() => {
      const bytes = fs.readFileSync(regularWithin(root, manifestRelative))
      return { path: manifestRelative, sha256: hash(bytes), bytes: bytes.length,
        inputs: methodManifest.inputs.map(({ role, snapshot_path, sha256, bytes: size }) => ({ role, path: snapshot_path, sha256, bytes: size })) }
    })() : null,
  }
}
