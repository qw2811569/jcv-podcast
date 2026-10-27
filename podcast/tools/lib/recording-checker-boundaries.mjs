// Trusted ports only. No ambient filesystem, child runner or fallback.
import path from 'node:path'
import { isNativeReadContextError } from './podcast-native-read-context.mjs'

export function createRecordingCheckerBoundary({ fs, spawnSync, process }) {
function conciseDiagnostic(result) {
  const text = [result.stderr, result.stdout]
    .filter(Boolean)
    .join('\n')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const preferred = text.find((line) => /BLOCK|❌|錯誤|失敗|缺/u.test(line)) ?? text.at(-1)
  return String(preferred ?? result.error?.message ?? 'checker 無診斷').slice(0, 500)
}

function runNodeTool(command, { podcastDir, timeoutMs = 30_000 } = {}) {
  const [script, ...args] = command
  if (!fs.existsSync(script)) {
    return { ok: false, exitCode: null, diagnostic: `缺 checker ${path.relative(podcastDir, script)}` }
  }
  const child = spawnSync(process.execPath, [script, ...args], {
    cwd: podcastDir,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 8 * 1024 * 1024,
  })
  return {
    ok: child.status === 0,
    exitCode: child.status,
    diagnostic: conciseDiagnostic(child),
  }
}
  return Object.freeze({ runNodeTool })
}

export function createWednesdayCheckerBoundary({ regularFile, spawnSync, process, fail }) {
function check(root, name, args) {
  const script = regularFile(root, `tools/${name}`)
  const child = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', timeout: 30_000, maxBuffer: 8 * 1024 * 1024 })
  if (child.error || child.status !== 0) {
    fail(`${name} 未通過（${child.error?.code ?? child.status}）：${String(child.stderr || child.stdout || child.error?.message).trim().slice(-1500)}`)
  }
}
  return Object.freeze({ check })
}

export function createIndustryInputBoundary({ fs, spawnSync, process, readJson, REQUIRED_INPUT_ROLES, expectedInputPath }) {
function verifyDynamicInputs(podcastDir, contract, entry, issues) {
  const refs = new Map(entry.input_refs.map((ref) => [ref.role, ref]))
  const missingRoles = REQUIRED_INPUT_ROLES.filter((role) => !refs.has(role))
  if (missingRoles.length) issues.push(`本週 input_refs 未齊：${missingRoles.join('、')}`)
  const expectedPaths = Object.fromEntries(REQUIRED_INPUT_ROLES.map((role) => [role, expectedInputPath(contract.episodeArg, role)]))
  for (const [role, ref] of refs) {
    if (expectedPaths[role] && ref.path !== expectedPaths[role]) {
      issues.push(`${role}.path 必須是 ${expectedPaths[role]}，不可借別集 artifact`)
    }
  }
  const parseRole = (role) => {
    const ref = refs.get(role)
    if (!ref) return null
    try { return readJson(path.join(podcastDir, ref.path), ref.path) } catch (error) { if (isNativeReadContextError(error)) throw error; issues.push(error.message); return null }
  }
  const recordingPack = parseRole('recording_market_pack')
  const marketPack = parseRole('market_pack')
  const sectorBoard = parseRole('sector_board')
  for (const [role, pack] of [['recording_market_pack', recordingPack], ['market_pack', marketPack]]) {
    if (!pack) continue
    if (pack.schema_version !== 'market-pack/v1') issues.push(`${role}.schema_version 必須是 market-pack/v1`)
    if (pack.episode !== contract.episode) issues.push(`${role}.episode 必須是 ${contract.episode}`)
    if (entry.momentum.as_of !== null && pack.as_of !== entry.momentum.as_of) {
      issues.push(`${role}.as_of=${String(pack.as_of)}，必須等於 momentum.as_of=${entry.momentum.as_of}`)
    }
  }
  if (recordingPack && entry.momentum.as_of !== null
    && recordingPack.extensions?.recording_freshness?.price_as_of !== entry.momentum.as_of) {
    issues.push('recording_market_pack recording_freshness.price_as_of 必須等於 momentum.as_of')
  }
  if (sectorBoard) {
    if (sectorBoard.schema_version !== 'sector-board/v1') issues.push('sector_board.schema_version 必須是 sector-board/v1')
    if (sectorBoard.episode !== contract.episode) issues.push(`sector_board.episode 必須是 ${contract.episode}`)
    if (entry.momentum.as_of !== null && sectorBoard.window?.as_of !== entry.momentum.as_of) {
      issues.push(`sector_board.window.as_of=${String(sectorBoard.window?.as_of)}，必須等於 momentum.as_of=${entry.momentum.as_of}`)
    }
  }
  const runChecker = (label, toolName, args) => {
    const checker = path.join(podcastDir, 'tools', toolName)
    if (!fs.existsSync(checker)) {
      issues.push(`${label} canonical checker 不存在：tools/${toolName}`)
      return
    }
    const child = spawnSync(process.execPath, [checker, ...args], {
      cwd: podcastDir,
      encoding: 'utf8',
      timeout: 120_000,
    })
    if (child.status !== 0) {
      const detail = `${child.stdout ?? ''}\n${child.stderr ?? ''}`.trim().slice(-600)
      issues.push(`${label} canonical checker 未通過（exit ${String(child.status)}）${detail ? `：${detail}` : ''}`)
    }
  }
  const recordingRef = refs.get('recording_market_pack')
  if (recordingRef) runChecker('recording_market_pack', 'check-market-pack.mjs', [
    '--pack', path.join(podcastDir, recordingRef.path), '--profile', 'recording',
  ])
  const marketRef = refs.get('market_pack')
  if (marketRef) runChecker('market_pack', 'check-market-pack.mjs', [
    '--pack', path.join(podcastDir, marketRef.path),
  ])
  const sectorRef = refs.get('sector_board')
  if (sectorRef && marketRef) runChecker('sector_board', 'check-sector-board.mjs', [
    '--scan', path.join(podcastDir, sectorRef.path),
    '--market-pack', path.join(podcastDir, marketRef.path),
  ])
}
  return Object.freeze({ verifyDynamicInputs })
}
