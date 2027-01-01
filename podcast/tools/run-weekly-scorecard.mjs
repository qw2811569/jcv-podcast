#!/usr/bin/env node
import { resolveWorkspaceRoot } from './lib/workspace-roots.mjs'
// 週二獨立出卡；研究、稿件與整集 release 的狀態不影響這條確定性產線。
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { loadEpisodeContract } from './lib/episode-contract.mjs'
import { cardDateLabel, podcastDir, playwrightLaunchOptions } from './lib/episode-artifacts.mjs'
import { sweepStaleTemps } from './lib/stale-temp.mjs'
import { NO_TRADING_WEEK_COPY, resolveScorecardWindow, SCORECARD_NO_TRADING_WEEK } from './lib/scorecard-window.mjs'

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const dataSuffixes = ['data.csv', 'cumulative-scan.json', 'weekly-scan.json', 'cumulative-events.json', 'weekly-events.json', 'capital-events.json', 'data.json']
export const scorecardCodeFiles = [
  'run-weekly-scorecard.mjs', 'collect-weekly-scorecard.mjs', 'verify-weekly-scorecard.mjs', 'gen-weekly-scorecard.mjs', 'episode-types.json',
  'lib/workspace-roots.mjs', 'lib/episode-contract.mjs', 'lib/scorecard-render.mjs', 'lib/correction-display-decisions.mjs',
  'lib/episode-artifacts.mjs', 'lib/disclosure-ledger.mjs', 'lib/scorecard-sources.mjs', 'lib/card-font-paths.mjs',
  'lib/weekly-scorecard-dividend.mjs', 'lib/official-capital-events.mjs', 'lib/input-tolerance.mjs', 'lib/telegram-transport.mjs', 'lib/strict-number.mjs',
  'lib/calendar-date.mjs', 'lib/sha256.mjs', 'lib/market-closure.mjs', 'lib/emergency-closures.mjs',
  'lib/emergency-closures.json', 'lib/scorecard-window.mjs', 'lib/market-fetch.mjs',
  'lib/official-vm-transport.mjs', 'lib/postclose-step-result.mjs', 'lib/tpex-corporate-actions.mjs', 'lib/stale-temp.mjs',
]
export const scorecardDataFiles = ['data/official-empty-means-zero-fields.json']

function regular(file) {
  const stat = fs.lstatSync(file)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size === 0) throw new Error(`缺完整一般檔案：${file}`)
  return fs.readFileSync(file)
}

function safeDirectory(dir, root) {
  const relative = path.relative(root, dir)
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`目錄超出 podcast：${dir}`)
  let cursor = root
  for (const part of relative.split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part)
    if (fs.existsSync(cursor) && (!fs.lstatSync(cursor).isDirectory() || fs.lstatSync(cursor).isSymbolicLink())) {
      throw new Error(`目錄不接受 symlink／一般檔案：${cursor}`)
    }
  }
  fs.mkdirSync(dir, { recursive: true })
}

function atomicJson(file, value) {
  const temporary = `${file}.${randomUUID()}.tmp`
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' })
  fs.renameSync(temporary, file)
}

const escapeHtml = (value) => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
function failureStatus(error) {
  return error.message.startsWith('BUSY：') ? 'BUSY' : error.code === 'REVIEW_REQUIRED_SOURCE_CHANGED' ? error.code : 'BLOCKED'
}
function needsReview(message) {
  const error = new Error(message)
  error.code = 'REVIEW_REQUIRED_SOURCE_CHANGED'
  throw error
}
function writeCardPreview(root, receipt = null, attempt = null) {
  if (!receipt) {
    const previous = path.join(root, '.tmp', 'weekly-scorecard', 'last-success.json')
    if (fs.existsSync(previous)) receipt = JSON.parse(regular(previous))
  }
  const status = attempt?.status ?? receipt?.status ?? 'CARD_READY'
  const message = status === SCORECARD_NO_TRADING_WEEK
    ? `${NO_TRADING_WEEK_COPY}；最近一次交付保留在下方。`
    : status === 'CARD_READY' ? '本輪圖卡已備妥，待社群上架。' : status === 'REVIEW_REQUIRED_SOURCE_CHANGED'
    ? '資料或程式已更新，現有圖卡保留待複核。' : '本輪尚未完成，最近一次交付保留在下方。'
  if (receipt?.status === SCORECARD_NO_TRADING_WEEK) {
    const previous = path.join(root, '.tmp', 'weekly-scorecard', 'last-success.json')
    receipt = fs.existsSync(previous) ? JSON.parse(regular(previous)) : null
  }
  let card = '<p>目前還沒有已驗收的圖卡。</p>'
  if (receipt && /^ep[1-9]\d*$/u.test(receipt.episode)) {
    const { episode, window } = receipt
    const label = `${cardDateLabel(window.week_start)} → ${cardDateLabel(window.end)}`
    const link = `${episode}/每週對帳單/${episode.toUpperCase()}-每週對帳單-${window.end}.jpg`
    card = `<h2>最近交付 · ${episode.toUpperCase()}</h2><p>${escapeHtml(label)}</p><a href="${escapeHtml(link)}">開啟／下載完整圖片</a><br><small>追蹤清單報酬，個人持倉以最新揭露為準。</small><img src="${escapeHtml(link)}" width="1080" height="1920" alt="${episode.toUpperCase()} 每週對帳單，${escapeHtml(label)}">`
  }
  const when = attempt?.at ? new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'full', timeStyle: 'short' }).format(new Date(attempt.at)) : ''
  const target = path.join(root, '每週對帳單.html')
  const temp = `${target}.${randomUUID()}.tmp`
  fs.writeFileSync(temp, `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>每週對帳單</title><style>body{margin:24px auto;padding:0 18px;max-width:540px;background:#f8f7f5;color:#17161c;font:16px/1.6 system-ui}h1{font-size:24px;margin-bottom:4px}h2{font-size:20px}a{color:#5c3b2b}img{display:block;width:100%;height:auto;margin-top:20px}small{color:#6a6c72}.status{padding:12px;border-left:3px solid #b46240;background:#fff}</style><h1>每週對帳單</h1><p class="status">${message}<br><small>${escapeHtml(when)}</small></p>${card}</html>\n`, { flag: 'wx' })
  fs.renameSync(temp, target)
}

// OS 檔案描述元鎖：程序結束自動釋放，檔案留著也不會鎖住下一輪。
// 不使用 PID 過期判斷或 unlink 搶鎖。Mac 使用系統 lockf，Linux 使用 flock。
export function acquireScorecardLock(file) {
  if (fs.existsSync(file) && (!fs.lstatSync(file).isFile() || fs.lstatSync(file).isSymbolicLink())) throw new Error('鎖路徑不是一般檔案')
  const fd = fs.openSync(file, 'a', 0o600)
  const command = process.platform === 'darwin' ? '/usr/bin/lockf' : '/usr/bin/flock'
  const args = process.platform === 'darwin' ? ['-s', '-t', '0', '3'] : ['-n', '3']
  try {
    execFileSync(command, args, { stdio: ['ignore', 'pipe', 'pipe', fd] })
    assertLockStillLinked(fd, file)
    return fd
  } catch (error) {
    fs.closeSync(fd)
    if ([1, 75].includes(error.status)) throw new Error('BUSY：每週對帳單已有執行中的程序；本輪未改資料')
    throw new Error(`系統檔案鎖未能取得：${error.message}`)
  }
}

function assertLockStillLinked(fd, file) {
  const held = fs.fstatSync(fd)
  const current = fs.lstatSync(file)
  if (!held.isFile() || !current.isFile() || current.isSymbolicLink() || held.dev !== current.dev || held.ino !== current.ino) throw new Error('執行中鎖檔被替換，停止交付；請勿清除執行中的鎖檔')
}

/**
 * @param {string} root
 * @param {string} [episodeArg]
 * @param {Date} [now]
 * @param {{ enforceProductionDate?: boolean, productionMode?: string, closureFor?: (...args: any[]) => any }} [options]
 */
export function resolveWindow(root, episodeArg = 'auto', now = new Date(), { enforceProductionDate = true, productionMode = 'card', closureFor } = {}) {
  if (!['card', 'tuesday-data'].includes(productionMode)) throw new Error('未知的對帳單產製模式')
  const contract = loadEpisodeContract({ podcastDir: root, episodeArg })
  const registry = json(path.join(root, 'episode-registry.json'))
  if (enforceProductionDate && registry.active_episode !== contract.episodeArg) throw new Error('只准產 active episode；歷史卡維持原件')
  if (contract.slotType !== 'wed' || (enforceProductionDate && !['planned', 'in_production'].includes(contract.registry.status))) {
    throw new Error('每週對帳單只處理待製作的週三集')
  }
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(now)
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', hour: '2-digit', hourCycle: 'h23' }).format(now))
  const minute = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Taipei', minute: '2-digit' }).format(now))
  const win = resolveScorecardWindow({
    root,
    episodeArg: contract.episodeArg,
    registry,
    ...(closureFor ? { closureFor } : {}),
  })
  const { nominalTuesday, end, weekStart } = win
  if (enforceProductionDate && productionMode === 'tuesday-data' &&
      (today !== nominalTuesday || new Date(`${nominalTuesday}T12:00:00+08:00`).getUTCDay() !== 2 || hour * 60 + minute < 13 * 60 + 30 || hour * 60 + minute >= 18 * 60 + 30)) {
    throw new Error('週二資料只准在當日 13:30 收盤後、18:30 前產製完成')
  }
  if (enforceProductionDate && productionMode === 'card' && (![nominalTuesday, contract.registry.air_date].includes(today) || (today === nominalTuesday && hour * 60 + minute < 18 * 60 + 30))) {
    throw new Error(`尚未到週二 18:30 或已超出本集產製日：${cardDateLabel(today)}`)
  }
  return {
    contract,
    status: win.status,
    nominalTuesday,
    end,
    weekStart,
    closure: win.closure,
    closureBasisDate: win.closureBasisDate,
    reason: win.reason,
    strictSevenDays: win.strictSevenDays,
    previousFile: win.previous.file,
    previousSha: win.previous.sha256,
  }
}

export async function inspectJpeg(file) {
  const bytes = regular(file)
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Error('成品不是 JPEG')
  const { chromium } = await import('playwright')
  const browser = await chromium.launch(playwrightLaunchOptions(chromium))
  try {
    const page = await browser.newPage()
    const result = await page.evaluate(async (url) => {
      const img = new Image()
      img.src = url
      await img.decode()
      return { width: img.naturalWidth, height: img.naturalHeight }
    }, `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`)
    if (result.width !== 1080 || result.height !== 1920) throw new Error(`JPG 尺寸錯誤：${result.width}×${result.height}`)
    return result
  } finally { await browser.close() }
}

function executeDefault(root, script, args) {
  const result = execFileSync(process.execPath, [path.join(root, 'tools', script), ...args], {
    cwd: root, encoding: 'utf8', timeout: 240_000, maxBuffer: 4 * 1024 * 1024,
  })
  if (result) process.stdout.write(result)
}

/** @param {{ root?: string, episodeArg?: string, mode?: string, now?: Date, execute?: (...args: any[]) => any, inspect?: (...args: any[]) => any, closureFor?: (...args: any[]) => any }} [options] */
export async function runWeeklyScorecard({ root = podcastDir, episodeArg = 'auto', mode = 'check', now = new Date(), execute = executeDefault, inspect = inspectJpeg, closureFor } = {}) {
  if (!['check', 'prepare'].includes(mode)) throw new Error('mode 只接受 check／prepare')
  const { contract, status: windowStatus, nominalTuesday, end, weekStart, closure, reason, previousFile, previousSha } = resolveWindow(root, episodeArg, now, { enforceProductionDate: mode === 'prepare', closureFor })
  const ep = contract.episodeArg
  const epDir = path.join(root, ep)
  const prefix = `weekly-scorecard-${end}`
  const imageName = `${ep.toUpperCase()}-每週對帳單-${end}.jpg`
  const htmlName = imageName.replace(/\.jpg$/, '.html')
  const cardDir = path.join(epDir, '每週對帳單')
  const receiptFile = path.join(epDir, 'weekly-scorecard-delivery.json')
  const operationDir = path.join(root, '.tmp', 'weekly-scorecard')
  const bindingFiles = [
    path.join(resolveWorkspaceRoot(root), 'docs/podcast/tracking-universe.md'),
    path.join(root, 'holdings-disclosure-ledger.json'),
    previousFile,
    ...scorecardCodeFiles.map((name) => path.join(root, 'tools', name)),
    ...scorecardDataFiles.map((name) => path.join(root, name)),
  ]
  const correction = path.join(epDir, 'correction-display-decisions.json')
  if (fs.existsSync(correction)) bindingFiles.push(correction)
  const inputRefs = bindingFiles.map((file) => ({ path: path.relative(root, file), sha256: sha(regular(file)) }))
  const verifyNoTrading = () => {
    const receipt = JSON.parse(regular(receiptFile))
    if (
      receipt.status !== SCORECARD_NO_TRADING_WEEK ||
      receipt.episode !== ep ||
      receipt.window?.nominal_tuesday !== nominalTuesday ||
      receipt.window?.week_start !== weekStart ||
      receipt.window?.end !== end
    ) {
      throw new Error('無交易週交付收據身分不符')
    }
    if (JSON.stringify(receipt.inputs) !== JSON.stringify(inputRefs)) {
      needsReview('對帳單來源已變，現有無交易週收據保留待複核')
    }
    return { ...receipt, disposition: 'EXISTING_VERIFIED' }
  }
  const exactWindow = (dir) => {
    const data = JSON.parse(regular(path.join(dir, `${prefix}-data.json`)))
    if (
      data.episode !== ep.toUpperCase() ||
      data.window?.week_start !== weekStart ||
      data.window?.end !== end ||
      data.window?.completeness !== 'full' ||
      (data.window?.expected_full_end != null && data.window.expected_full_end !== end)
    ) throw new Error('對帳單不是本集完整週二到週二窗')
    return data
  }
  const verifyPublished = async ({ allowMissingImage = false } = {}) => {
    const receipt = JSON.parse(regular(receiptFile))
    if (
      receipt.status !== 'CARD_READY' ||
      receipt.episode !== ep ||
      receipt.window?.end !== end ||
      receipt.window?.week_start !== weekStart ||
      (receipt.window?.nominal_tuesday != null && receipt.window.nominal_tuesday !== nominalTuesday)
    ) throw new Error('交付收據身分不符')
    if (JSON.stringify(receipt.inputs) !== JSON.stringify(inputRefs)) needsReview('對帳單來源已變，現有卡保留待複核；禁止自動覆寫已交付版本')
    const expectedPaths = [...dataSuffixes.map((s) => `${ep}/${prefix}-${s}`), `${ep}/每週對帳單/${htmlName}`, `${ep}/每週對帳單/${imageName}`]
    if (JSON.stringify(receipt.outputs?.map((ref) => ref.path)) !== JSON.stringify(expectedPaths)) throw new Error('交付清單不完整')
    for (const ref of receipt.outputs) {
      if (allowMissingImage && ref.path.endsWith(`/${imageName}`) && !fs.existsSync(path.join(root, ref.path))) continue
      if (sha(regular(path.join(root, ref.path))) !== ref.sha256) throw new Error(`成品 SHA 已變：${ref.path}`)
    }
    exactWindow(epDir)
    await execute(root, 'verify-weekly-scorecard.mjs', ['--episode', ep, '--end', end])
    if (!allowMissingImage) await inspect(path.join(cardDir, imageName))
    return { ...receipt, disposition: 'EXISTING_VERIFIED' }
  }
  if (mode === 'check') return windowStatus === SCORECARD_NO_TRADING_WEEK ? verifyNoTrading() : verifyPublished()
  safeDirectory(epDir, root)
  safeDirectory(operationDir, root)
  const lock = path.join(operationDir, `${ep}.lock`)
  const lockFd = acquireScorecardLock(lock)
  let stage
  let scratch
  let completed = false
  let repairImage = false
  try {
    const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
    sweepStaleTemps([
      { dir: operationDir, pattern: new RegExp(`^latest[.]json[.]${uuid}[.]tmp$`) },
      { dir: root, pattern: new RegExp(`^每週對帳單[.]html[.]${uuid}[.]tmp$`) },
      { dir: path.join(epDir, '.weekly-scorecard-staging'), pattern: /^run-[A-Za-z0-9]{6}$/, directory: true },
    ])
    if (windowStatus === SCORECARD_NO_TRADING_WEEK) {
      if (fs.existsSync(receiptFile)) {
        const verified = verifyNoTrading()
        atomicJson(path.join(operationDir, 'latest.json'), verified)
        writeCardPreview(root, null, { status: SCORECARD_NO_TRADING_WEEK, at: new Date().toISOString() })
        return verified
      }
      assertLockStillLinked(lockFd, lock)
      const receipt = {
        schema_version: 'weekly-scorecard-delivery/v1',
        status: SCORECARD_NO_TRADING_WEEK,
        episode: ep,
        reason: reason ?? NO_TRADING_WEEK_COPY,
        closure_basis: {
          nominal_tuesday: nominalTuesday,
          last_complete_session: end,
          reason: closure?.reason ?? null,
        },
        window: {
          nominal_tuesday: nominalTuesday,
          week_start: weekStart,
          end,
          label: NO_TRADING_WEEK_COPY,
        },
        generated_at: new Date().toISOString(),
        published: false,
        inputs: inputRefs,
        outputs: [],
      }
      atomicJson(receiptFile, receipt)
      atomicJson(path.join(operationDir, 'latest.json'), receipt)
      writeCardPreview(root, null, { status: SCORECARD_NO_TRADING_WEEK, at: new Date().toISOString() })
      completed = true
      return receipt
    }
    if (fs.existsSync(receiptFile)) {
      repairImage = !fs.existsSync(path.join(cardDir, imageName))
      const verified = await verifyPublished({ allowMissingImage: repairImage })
      if (!repairImage) {
        atomicJson(path.join(operationDir, 'latest.json'), verified)
        atomicJson(path.join(operationDir, 'last-success.json'), verified)
        writeCardPreview(root, verified, { status: 'CARD_READY', at: new Date().toISOString() })
        return verified
      }
      if (verified.published !== false) throw new Error('已發布圖卡缺件，需具名審查後補件')
    }
    safeDirectory(path.join(epDir, '.weekly-scorecard-staging'), root)
    stage = path.join(epDir, '.weekly-scorecard-staging', `batch-${end}`)
    const existing = fs.existsSync(path.join(epDir, `${prefix}-data.json`))
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(now)
    if (today === contract.registry.air_date && !existing) throw new Error('週三僅補畫既有完整 raw；缺原料交由當日盤後 producer，避免兩條收集線同時寫入')
    if (fs.existsSync(stage)) {
      safeDirectory(stage, root)
      const frozen = JSON.parse(regular(path.join(stage, 'raw-ready.json')))
      if (JSON.stringify(frozen.inputs) !== JSON.stringify(inputRefs)) throw new Error('待補交批次的來源已變；保留原件供審查')
      for (const ref of frozen.files) if (sha(regular(path.join(stage, ref.name))) !== ref.sha256) throw new Error('待補交 raw SHA 漂移')
      exactWindow(stage)
    } else {
      scratch = fs.mkdtempSync(path.join(epDir, '.weekly-scorecard-staging', 'run-'))
      if (existing) {
        exactWindow(epDir)
        for (const suffix of dataSuffixes) fs.writeFileSync(path.join(scratch, `${prefix}-${suffix}`), regular(path.join(epDir, `${prefix}-${suffix}`)), { flag: 'wx' })
      } else {
        if (fs.existsSync(path.join(epDir, 'cowork', 'brief.research.json')) || fs.existsSync(path.join(epDir, 'cowork', 'staged'))) {
          throw new Error('Cowork 已收到原料而對帳單缺件，禁止在消費中新增或換掉 raw')
        }
        await execute(root, 'collect-weekly-scorecard.mjs', ['--episode', ep, '--week-start', weekStart, '--end', end, '--out-dir', scratch])
        exactWindow(scratch)
      }
      await execute(root, 'verify-weekly-scorecard.mjs', ['--episode', ep, '--end', end, '--artifact-dir', scratch, '--data-only'])
      atomicJson(path.join(scratch, 'raw-ready.json'), { inputs: inputRefs, files: dataSuffixes.map((suffix) => {
        const name = `${prefix}-${suffix}`
        return { name, sha256: sha(regular(path.join(scratch, name))) }
      }) })
      fs.renameSync(scratch, stage)
      scratch = null
    }
    if (fs.existsSync(correction) && !fs.existsSync(path.join(stage, path.basename(correction)))) fs.writeFileSync(path.join(stage, path.basename(correction)), regular(correction), { flag: 'wx' })
    await execute(root, 'verify-weekly-scorecard.mjs', ['--episode', ep, '--end', end, '--artifact-dir', stage, '--data-only'])
    await execute(root, 'gen-weekly-scorecard.mjs', ['--episode', ep, '--end', end, '--data-dir', stage, '--out-dir', stage])
    await execute(root, 'verify-weekly-scorecard.mjs', ['--episode', ep, '--end', end, '--artifact-dir', stage])
    const dimensions = await inspect(path.join(stage, imageName))
    // collector／renderer 期間來源被其他工作改動就停；不產混合版本。
    for (const ref of inputRefs) if (sha(regular(path.resolve(root, ref.path))) !== ref.sha256) throw new Error(`產製中來源漂移：${ref.path}`)
    if (sha(regular(previousFile)) !== previousSha) throw new Error('前卡來源漂移')
    const fresh = loadEpisodeContract({ podcastDir: root, episodeArg: ep })
    if (fresh.sources.episodeRegistry.sha256 !== contract.sources.episodeRegistry.sha256) throw new Error('產製中 registry 漂移')
    if (!existing && (fs.existsSync(path.join(epDir, 'cowork', 'brief.research.json')) || fs.existsSync(path.join(epDir, 'cowork', 'staged')))) {
      throw new Error('產製中 Cowork 開始消費；保留批次，停止升格 raw')
    }
    safeDirectory(cardDir, root)
    assertLockStillLinked(lockFd, lock)
    const pairs = [...dataSuffixes.map((suffix) => [path.join(stage, `${prefix}-${suffix}`), path.join(epDir, `${prefix}-${suffix}`)]),
      [path.join(stage, htmlName), path.join(cardDir, htmlName)], [path.join(stage, imageName), path.join(cardDir, imageName)]]
    // 全部先驗衝突；已有同 bytes 可以接續，任何不同 bytes 都不覆寫。
    for (const [source, target] of pairs) {
      regular(source)
      if (fs.existsSync(target) && sha(regular(target)) !== sha(regular(source))) throw new Error(`既有成品不同，保留原件：${target}`)
    }
    for (const [source, target] of pairs) if (!fs.existsSync(target)) fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL)
    await execute(root, 'verify-weekly-scorecard.mjs', ['--episode', ep, '--end', end])
    const receipt = {
      schema_version: 'weekly-scorecard-delivery/v1', status: 'CARD_READY', episode: ep,
      window: {
        ...(nominalTuesday !== end ? { nominal_tuesday: nominalTuesday } : {}),
        week_start: weekStart,
        end,
        label: `${cardDateLabel(weekStart)} → ${cardDateLabel(end)}`,
      },
      generated_at: new Date().toISOString(), published: false,
      input_binding_scope: 'delivery_checked_sources_not_historical_capture',
      unbound_render_inputs: ['local_font_bytes', 'browser_runtime'],
      inputs: inputRefs, outputs: pairs.map(([, file]) => ({ path: path.relative(root, file), sha256: sha(regular(file)) })),
      image: dimensions, review: '資料、HTML 與 JPG 已機械驗證；社群公開前仍依圖卡人審流程。',
    }
    atomicJson(receiptFile, receipt)
    atomicJson(path.join(operationDir, 'latest.json'), receipt)
    atomicJson(path.join(operationDir, 'last-success.json'), receipt)
    writeCardPreview(root, receipt, { status: 'CARD_READY', at: new Date().toISOString() })
    completed = true
    return receipt
  } catch (error) {
    const attempt = {
      status: failureStatus(error),
      episode: ep,
      window: {
        ...(nominalTuesday !== end ? { nominal_tuesday: nominalTuesday } : {}),
        week_start: weekStart,
        end,
      },
      message: error.message,
      at: new Date().toISOString(),
    }
    atomicJson(path.join(operationDir, 'latest.json'), attempt)
    writeCardPreview(root, null, attempt)
    throw error
  } finally {
    // 只移除本程序 mkdtemp 產生的隔離子目錄；正式原件一律保留。
    try {
      if (scratch) fs.rmSync(scratch, { recursive: true, force: true })
      if (stage && completed) fs.rmSync(stage, { recursive: true, force: true })
    } finally { fs.closeSync(lockFd) }
  }
}

export async function main(argv = process.argv.slice(2)) {
  let episodeArg = 'auto'
  let mode = 'check'
  const seen = new Set()
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i]
    if (seen.has(flag)) throw new Error(`重複參數：${flag}`)
    seen.add(flag)
    if (flag === '--episode') { episodeArg = argv[++i]; if (!episodeArg) throw new Error('--episode 缺值') }
    else if (flag === '--prepare' || flag === '--check') mode = flag.slice(2)
    else throw new Error(`未知參數：${flag}`)
  }
  if (seen.has('--prepare') && seen.has('--check')) throw new Error('--prepare 與 --check 互斥')
  let result
  try {
    result = await runWeeklyScorecard({ episodeArg, mode })
    if (mode === 'prepare') atomicJson(path.join(podcastDir, '.tmp', 'weekly-scorecard', 'last-attempt.json'), { status: result.status, episode: result.episode, at: new Date().toISOString(), window: result.window })
  } catch (error) {
    if (mode === 'prepare') {
      const dir = path.join(podcastDir, '.tmp', 'weekly-scorecard')
      safeDirectory(dir, podcastDir)
      const attempt = { status: failureStatus(error), episode_request: episodeArg, at: new Date().toISOString(), message: error.message }
      atomicJson(path.join(dir, 'last-attempt.json'), attempt)
      // contender 不蓋正在工作的 owner；其他前置錯誤不能留著舊 READY 冒充本輪成功。
      if (attempt.status !== 'BUSY') {
        atomicJson(path.join(dir, 'latest.json'), attempt)
        writeCardPreview(podcastDir, null, attempt)
      }
    }
    throw error
  }
  console.log(`WEEKLY_SCORECARD_${result.status} ${result.episode} ${result.window.label}`)
  console.log(JSON.stringify(result, null, 2))
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(`WEEKLY_SCORECARD_${failureStatus(error)} ${error.message}`); process.exitCode = 1 })
}
