#!/usr/bin/env node
// Switch canonical research-mainline index active_policy_ref between v3 and v4.
// Touches ONLY active_policy_ref; preserves entries, reviews, and owner_corrections
// byte-for-byte unchanged. Only checks episodes already recorded on the index, so
// future Fridays (e.g. EP86) and delegated Claude app Fridays do not block switching.
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  CANONICAL_RESEARCH_MAINLINE_INDEX,
  RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4,
  RESEARCH_MAINLINE_POLICY_PATH_PATTERN,
  researchMainlineSha256Bytes,
  validateResearchMainlineIndex,
  validateResearchMainlinePolicy,
} from './lib/research-mainline-strategy.mjs'
import { loadMainlineCorrections, loadResearchMainlinePolicyLineage } from './lib/research-mainline-lineage.mjs'
import { checkProposedMainlineIndex } from './check-research-mainline-strategy.mjs'
import { withMainlineSettlementLock } from './settle-research-mainline.mjs'

const DEFAULT_POLICY_BY_TARGET = Object.freeze({
  v3: 'data/strategy-evaluation/research-mainline-shadow-policy-v3.json',
  v4: 'data/strategy-evaluation/research-mainline-shadow-policy-v4.json',
})

const USAGE = `Usage:
  node podcast/tools/switch-research-mainline-policy.mjs --to (v3 | v4) (--dry-run | --write) [--podcast-dir <dir>]

只更新 canonical index 的 active_policy_ref，舊列一個 byte 不變。
只檢查帳上已有的集（不受未來週五或交給 Claude app 的週五影響）；重跑同一目標回 ALREADY_ACTIVE。
退回 v3（--to v3）只有在帳上尚無任何 v4 發行或改判紀錄時才准許。
若換檔中斷留下 .process-settlement-lock：先確認無 settle／writer-picks 程序在跑、核對 index SHA 與備份一致後，再手動移除該鎖資料夾，重跑 --dry-run 再 --write。`

function readRegular(root, rel, label) {
  if (typeof rel !== 'string' || !rel || path.isAbsolute(rel) || rel.includes('\\') || rel.split('/').includes('..')) {
    throw new Error(`${label} path 不合法：${rel}`)
  }
  const target = path.resolve(root, rel)
  if (!fs.existsSync(target) || fs.lstatSync(target).isSymbolicLink() || fs.realpathSync(target) !== target || !fs.statSync(target).isFile()) {
    throw new Error(`${label} 不是安全一般檔案：${rel}`)
  }
  return { file: target, raw: fs.readFileSync(target) }
}

const ACTIVE_POLICY_REF_RE = /"active_policy_ref"\s*:\s*\{[^{}]*\}/u

function replaceActivePolicyRefBytes(rawBytes, newRef) {
  const text = rawBytes.toString('utf8')
  const updatedText = text.replace(
    ACTIVE_POLICY_REF_RE,
    () => {
      const indentMatch = text.match(/\n([ \t]+)"active_policy_ref"/u)
      const indent = indentMatch ? indentMatch[1] : '  '
      const innerIndent = indent + '  '
      return `"active_policy_ref": {\n${innerIndent}"path": ${JSON.stringify(newRef.path)},\n${innerIndent}"version": ${JSON.stringify(newRef.version)},\n${innerIndent}"sha256": ${JSON.stringify(newRef.sha256)}\n${indent}}`
    },
  )
  if (updatedText === text) {
    return Buffer.from(JSON.stringify({ ...JSON.parse(text), active_policy_ref: newRef }, null, 2) + '\n', 'utf8')
  }
  return Buffer.from(updatedText, 'utf8')
}

function stripActivePolicyRef(rawBytes) {
  return rawBytes.toString('utf8').replace(ACTIVE_POLICY_REF_RE, '"active_policy_ref": <REPLACED>')
}

// B1: Only check episodes already recorded in the ledger, so future Fridays
// (e.g. EP86 before 2027-01-01) and app-delegated Fridays never block switching.
function checkIndexedEpisodes(root, candidateIndex) {
  validateResearchMainlineIndex(candidateIndex)
  loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: candidateIndex.active_policy_ref })
  loadMainlineCorrections(root, candidateIndex)
  const episodes = [...new Set(candidateIndex.entries.map(e => e.episode.toLowerCase()))]
  for (const ep of episodes) {
    checkProposedMainlineIndex(root, ep, candidateIndex)
  }
  return { checked_episodes: episodes }
}

function hasAnyV4Issuance(root, index) {
  const refs = [
    ...index.entries.map(e => e.issuance_ref).filter(Boolean),
    ...(index.owner_corrections ?? []).map(c => c.issuance_ref).filter(Boolean),
  ]
  for (const ref of refs) {
    const raw = readRegular(root, ref.path, 'issuance').raw
    const iss = JSON.parse(raw.toString('utf8'))
    if (iss?.contract_version === RESEARCH_MAINLINE_ISSUANCE_CONTRACT_V4) return ref.path
  }
  return null
}

function withLockAndGuidance(indexFile, fn) {
  try {
    return withMainlineSettlementLock(indexFile, fn)
  } catch (error) {
    if (error?.code === 'EEXIST' || /lock|鎖/iu.test(String(error?.message ?? ''))) {
      const lockDir = path.join(path.dirname(indexFile), '.process-settlement-lock')
      throw new Error(
        `結算鎖被占用（${lockDir}）：請先確認沒有 settle-research-mainline 或 writer-picks 程序在執行，`
        + `核對 index SHA 與備份一致後，再手動移除該鎖資料夾，重跑 --dry-run 再 --write。原始錯誤：${error.message}`,
      )
    }
    throw error
  }
}

export function switchResearchMainlinePolicy({
  podcastDir = path.resolve(import.meta.dirname, '..'),
  to = 'v4',
  write = false,
  checkBefore = null,
  checkAfter = null,
} = {}) {
  const targetRel = DEFAULT_POLICY_BY_TARGET[to]
  if (!targetRel) throw new Error(`不支援的目標版本：${to}（僅支援 v3 或 v4）`)
  if (!RESEARCH_MAINLINE_POLICY_PATH_PATTERN.test(targetRel)) throw new Error('目標 policy 路徑不合法')
  const root = fs.realpathSync(podcastDir)
  const indexLoaded = readRegular(root, CANONICAL_RESEARCH_MAINLINE_INDEX, 'index')
  const index = validateResearchMainlineIndex(JSON.parse(indexLoaded.raw.toString('utf8')))
  const policyLoaded = readRegular(root, targetRel, 'target policy')
  const policy = validateResearchMainlinePolicy(JSON.parse(policyLoaded.raw.toString('utf8')))
  const targetRef = {
    path: targetRel,
    version: policy.policy_version,
    sha256: researchMainlineSha256Bytes(policyLoaded.raw),
  }

  const runBefore = checkBefore ?? ((dir) => checkIndexedEpisodes(dir, index))
  const beforeCheck = runBefore(root)

  if (isDeepStrictEqual(index.active_policy_ref, targetRef)) {
    return {
      status: 'ALREADY_ACTIVE',
      from: index.active_policy_ref,
      to: targetRef,
      written: false,
      checked_episodes: beforeCheck.checked_episodes ?? [],
    }
  }

  const targetLineage = loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: targetRef })
  const currentLineage = loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: index.active_policy_ref })
  const isUpgrade = targetLineage.some(row => isDeepStrictEqual(row.ref, index.active_policy_ref))
  const isRollback = !isUpgrade && currentLineage.some(row => isDeepStrictEqual(row.ref, targetRef))
  if (!isUpgrade && !isRollback) {
    throw new Error(`目標 ${targetRef.version} 與目前 ${index.active_policy_ref.version} 不在同一條 parent 鏈；拒絕跳版或分叉切換`)
  }
  if (isRollback) {
    const v4Path = hasAnyV4Issuance(root, index)
    if (v4Path) {
      throw new Error(`帳上已有 v4 發行或改判紀錄（${v4Path}），有 v4 紀錄後不能退回 ${targetRef.version}，只能往前修`)
    }
  }

  const updatedRaw = replaceActivePolicyRefBytes(indexLoaded.raw, targetRef)
  if (stripActivePolicyRef(updatedRaw) !== stripActivePolicyRef(indexLoaded.raw)) {
    throw new Error('切換結果在 active_policy_ref 以外的位元組發生變動，已中止')
  }
  const updatedIndex = validateResearchMainlineIndex(JSON.parse(updatedRaw.toString('utf8')), { previous: index })
  if (!isDeepStrictEqual(updatedIndex.entries, index.entries)
    || !isDeepStrictEqual(updatedIndex.reviews, index.reviews)
    || !isDeepStrictEqual(updatedIndex.owner_corrections, index.owner_corrections)) {
    throw new Error('切換後 entries/reviews/owner_corrections 發生未授權變動')
  }
  checkIndexedEpisodes(root, updatedIndex)

  if (!write) {
    return {
      status: 'PREVIEW',
      direction: isRollback ? 'ROLLBACK' : 'UPGRADE',
      from: index.active_policy_ref,
      to: targetRef,
      written: false,
      index_before_sha256: researchMainlineSha256Bytes(indexLoaded.raw),
      index_after_sha256: researchMainlineSha256Bytes(updatedRaw),
      checked_episodes: beforeCheck.checked_episodes ?? [],
    }
  }

  const mode = fs.statSync(indexLoaded.file).mode & 0o777
  let afterCheck = null
  withLockAndGuidance(indexLoaded.file, () => {
    const currentRaw = fs.readFileSync(indexLoaded.file)
    if (!currentRaw.equals(indexLoaded.raw)) throw new Error('stale index；請重新預覽再寫入')
    const tmp = `${indexLoaded.file}.${process.pid}.tmp`
    let replaced = false
    try {
      fs.writeFileSync(tmp, updatedRaw, { flag: 'wx', mode })
      fs.renameSync(tmp, indexLoaded.file)
      replaced = true
      const runAfter = checkAfter ?? ((dir) => checkIndexedEpisodes(dir, updatedIndex))
      afterCheck = runAfter(root)
    } catch (error) {
      if (replaced) {
        const rollbackTmp = `${indexLoaded.file}.${process.pid}.rollback.tmp`
        fs.writeFileSync(rollbackTmp, indexLoaded.raw, { flag: 'wx', mode })
        fs.renameSync(rollbackTmp, indexLoaded.file)
      }
      throw error
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
    }
  })

  return {
    status: isRollback ? 'ROLLED_BACK' : 'SWITCHED',
    direction: isRollback ? 'ROLLBACK' : 'UPGRADE',
    from: index.active_policy_ref,
    to: targetRef,
    written: true,
    index_before_sha256: researchMainlineSha256Bytes(indexLoaded.raw),
    index_after_sha256: researchMainlineSha256Bytes(updatedRaw),
    checked_episodes: afterCheck?.checked_episodes ?? [],
  }
}

export function main(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    strict: true,
    options: {
      to: { type: 'string' },
      'dry-run': { type: 'boolean' },
      write: { type: 'boolean' },
      'podcast-dir': { type: 'string' },
      help: { type: 'boolean' },
    },
  })
  if (values.help) {
    console.log(USAGE)
    return 0
  }
  if (!values.to || Boolean(values.write) === Boolean(values['dry-run'])) {
    console.error(USAGE)
    return 2
  }
  const result = switchResearchMainlinePolicy({
    podcastDir: values['podcast-dir'] ? path.resolve(values['podcast-dir']) : path.resolve(import.meta.dirname, '..'),
    to: values.to,
    write: Boolean(values.write),
  })
  console.log(JSON.stringify(result, null, 2))
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main()
  } catch (error) {
    console.error(`BLOCK: ${error.message}`)
    process.exitCode = 1
  }
}
