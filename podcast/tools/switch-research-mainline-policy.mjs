#!/usr/bin/env node
// Switch canonical research-mainline index active_policy_ref from v3 to v4.
// Touches ONLY active_policy_ref; preserves entries, reviews, and owner_corrections
// unchanged. Runs full checker before and after switching under the settlement lock.
import fs from 'node:fs'
import path from 'node:path'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  CANONICAL_RESEARCH_MAINLINE_INDEX,
  RESEARCH_MAINLINE_POLICY_PATH_PATTERN,
  researchMainlineSha256Bytes,
  validateResearchMainlineIndex,
  validateResearchMainlinePolicy,
} from './lib/research-mainline-strategy.mjs'
import { loadResearchMainlinePolicyLineage } from './lib/research-mainline-lineage.mjs'
import {
  checkAllResearchMainlineStrategyState,
  checkProposedMainlineIndex,
} from './check-research-mainline-strategy.mjs'
import { withMainlineSettlementLock } from './settle-research-mainline.mjs'

const DEFAULT_POLICY_BY_TARGET = Object.freeze({
  v4: 'data/strategy-evaluation/research-mainline-shadow-policy-v4.json',
})

const USAGE = `Usage:
  node podcast/tools/switch-research-mainline-policy.mjs --to v4 (--dry-run | --write) [--podcast-dir <dir>]

只更新 canonical index 的 active_policy_ref，舊列一個 byte 不變。
切換前與切換後都會跑完整 checker，使用既有結算鎖與原子寫入；重跑同一目標回 ALREADY_ACTIVE，不出錯。`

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

function replaceActivePolicyRefBytes(rawBytes, newRef) {
  const text = rawBytes.toString('utf8')
  const updatedText = text.replace(
    /("active_policy_ref"\s*:\s*\{[^{}]*\})/u,
    (match) => {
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

function checkAllProposed(root, candidateIndex) {
  const registry = JSON.parse(readRegular(root, 'episode-registry.json', 'episode-registry.json').raw.toString('utf8'))
  const pilotPath = path.join(root, 'ep50', 'research-mainline-shadow-issuance.json')
  const episodes = Object.entries(registry.episodes ?? {})
    .filter(([episode, state]) => {
      const ep = episode.toLowerCase()
      const num = Number(ep.slice(2))
      if (ep === 'ep50') return fs.existsSync(pilotPath)
      return num >= 52 && state?.slot_type === 'fri'
    })
    .map(([ep]) => ep.toLowerCase())
    .sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)))
  const targets = episodes.length ? episodes : ['ep50']
  for (const ep of targets) {
    checkProposedMainlineIndex(root, ep, candidateIndex)
  }
}

export function switchResearchMainlinePolicy({
  podcastDir = path.resolve(import.meta.dirname, '..'),
  to = 'v4',
  write = false,
  checkBefore = checkAllResearchMainlineStrategyState,
  checkAfter = checkAllResearchMainlineStrategyState,
} = {}) {
  const targetRel = DEFAULT_POLICY_BY_TARGET[to]
  if (!targetRel) throw new Error(`不支援的目標版本：${to}（目前僅支援 v4）`)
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

  // Always run full checker before touching anything.
  const beforeCheck = checkBefore(root)

  if (isDeepStrictEqual(index.active_policy_ref, targetRef)) {
    return {
      status: 'ALREADY_ACTIVE',
      from: index.active_policy_ref,
      to: targetRef,
      written: false,
      checked_episodes: beforeCheck.checked_episodes ?? [],
    }
  }

  const lineage = loadResearchMainlinePolicyLineage({ podcastDir: root, activeRef: targetRef })
  const containsCurrent = lineage.some(row => isDeepStrictEqual(row.ref, index.active_policy_ref))
  if (!containsCurrent) {
    throw new Error(`目標 ${targetRef.version} 的 parent 鏈不包含目前 active_policy_ref=${index.active_policy_ref.version}；拒絕跳版或分叉切換`)
  }

  const updatedRaw = replaceActivePolicyRefBytes(indexLoaded.raw, targetRef)
  const updatedIndex = validateResearchMainlineIndex(JSON.parse(updatedRaw.toString('utf8')), { previous: index })
  if (!isDeepStrictEqual(updatedIndex.entries, index.entries)
    || !isDeepStrictEqual(updatedIndex.reviews, index.reviews)
    || !isDeepStrictEqual(updatedIndex.owner_corrections, index.owner_corrections)) {
    throw new Error('切換後 entries/reviews/owner_corrections 發生未授權變動')
  }
  checkAllProposed(root, updatedIndex)

  if (!write) {
    return {
      status: 'PREVIEW',
      from: index.active_policy_ref,
      to: targetRef,
      written: false,
      index_before_sha256: researchMainlineSha256Bytes(indexLoaded.raw),
      index_after_sha256: researchMainlineSha256Bytes(updatedRaw),
    }
  }

  const mode = fs.statSync(indexLoaded.file).mode & 0o777
  let afterCheck = null
  withMainlineSettlementLock(indexLoaded.file, () => {
    const currentRaw = fs.readFileSync(indexLoaded.file)
    if (!currentRaw.equals(indexLoaded.raw)) throw new Error('stale index；請重新預覽再寫入')
    const tmp = `${indexLoaded.file}.${process.pid}.tmp`
    let replaced = false
    try {
      fs.writeFileSync(tmp, updatedRaw, { flag: 'wx', mode })
      fs.renameSync(tmp, indexLoaded.file)
      replaced = true
      afterCheck = checkAfter(root)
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
    status: 'SWITCHED',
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
