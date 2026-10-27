#!/usr/bin/env node
// 週五錄前「誰先表態」早版：資料一齊（T86 約 16:00–18:10 公布）就跑，給主筆與備援主筆當可消費輸入。
//
// 為什麼：正式榜單在 release lane（錄音後）才跑，所以週五稿的「誰先表態」單元一直沒有可核對的名單；
// scan_biaotai 時鐘門檻已改 15:00，資料完整度仍由它自己的雙市場檢查守著。
// 早版只寫 ep<N>/biaotai-preview/（每次嘗試一個私有 generations/<id>/，成功才換上完成標記），不寫 biaotai-history、
// 不寫 policy ledger、不碰正式 ep<N>/biaotai-scan.json；
// 晚間正式 release 若與早版不同，照實並陳。
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { confirmedDualMarketClosure } from './lib/market-closure.mjs'
import { fridayCardsRetryPolicy } from './lib/friday-cards-retry.mjs'
import { fileURLToPath } from 'node:url'

import {
  discardPreviewGeneration, newPreviewGeneration, publishPreviewGeneration, readCompletePreview,
} from './lib/biaotai-preview-complete.mjs'

const PODCAST_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SELECTION_POLICY = 'data/biaotai-selection-policy-a3-sector-first-r1-2026-08-23.json'
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null } }
const taipeiDate = (now) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(now)
const shift = (iso, days) => {
  const d = new Date(`${iso}T12:00:00+08:00`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const previewDir = (podcastDir, episodeArg) => path.join(podcastDir, episodeArg, 'biaotai-preview')

export function fridayTarget(podcastDir, now) {
  const today = taipeiDate(now)
  const registry = readJson(path.join(podcastDir, 'episode-registry.json'))
  const hit = Object.entries(registry?.episodes ?? {}).find(([, entry]) => entry?.air_date === today && entry?.slot_type === 'fri')
  return hit ? { episodeArg: hit[0], slotType: 'fri', airDate: today } : null
}

// CLI、錄音備援及其他 callers 共用 persistent inode；FD 所有者退出由核心放鎖，不 unlink／猜 PID 年齡。
function claimPreview(dir) {
  fs.mkdirSync(dir, { recursive: true })
  const lock = path.join(dir, '.run.lock')
  const fd = fs.openSync(lock, fs.constants.O_CREAT | fs.constants.O_RDWR | fs.constants.O_NOFOLLOW, 0o600)
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.nlink !== 1) throw Error('PREVIEW_LOCK_INVALID')
    const darwin = process.platform === 'darwin'
    const run = spawnSync(darwin ? '/usr/bin/lockf' : '/usr/bin/flock', darwin ? ['-s', '-t', '0', '3'] : ['-n', '-E', '75', '3'], {
      stdio: ['ignore', 'ignore', 'ignore', fd], timeout: 5_000,
    })
    const current = fs.lstatSync(lock)
    if (current.dev !== stat.dev || current.ino !== stat.ino || current.isSymbolicLink()) throw Error('PREVIEW_LOCK_CHANGED')
    if (run.status === 0 && !run.error && !run.signal) return fd
    if (run.status !== 75 || run.error || run.signal) throw Error('PREVIEW_LOCK_FAILED')
  } catch (error) { fs.closeSync(fd); throw error }
  fs.closeSync(fd)
  return null
}

export function runBiaotaiPreview(podcastDir, target, { spawn = spawnSync } = {}) {
  if (target.slotType !== 'fri') return { status: 'NOT_FRIDAY' }
  const fd = claimPreview(previewDir(podcastDir, target.episodeArg))
  if (fd === null) return { status: 'PREVIEW_BUSY' }
  try {
    // 必須 claim 後重讀：另一個 caller 可能已完成，不能換掉已被 brief 綁定的 winner。
    if (readCompletePreview(podcastDir, target.episodeArg)) return { status: 'ALREADY_READY' }
    return collectPreview(podcastDir, target, spawn)
  } finally { fs.closeSync(fd) }
}

// 週報酬基期＝上週最後交易日：先試上週五，遇休市（例 2026-09-25 中秋）往前一天再試。
// 每次嘗試寫自己的 generation：失敗只丟掉自己那份，上一份完整版與它的標記都不動（Codex R11 H2）。
function collectPreview(podcastDir, target, spawn) {
  let last = null
  const closure = confirmedDualMarketClosure(target.airDate)
  for (const back of [7, 8, 9]) {
    const generation = newPreviewGeneration(podcastDir, target.episodeArg)
    let published = false
    try {
      const run = spawn('python3', [path.join(podcastDir, 'tools/scan_biaotai.py'),
        '--episode', target.episodeArg, '--week-start', shift(target.airDate, -4), '--week-end', target.airDate,
        '--price-start', shift(target.airDate, -back),
        '--selection-policy', path.join(podcastDir, SELECTION_POLICY),
        '--output-dir', generation.dir, '--no-history-write', '--no-policy-ledger-write',
        // 播出日本身休市（例 2026-10-09 國慶補假）：照 run-slot 傳已驗的最後交易日，時段日期仍是週五。
        ...(closure ? ['--verified-closure-last-session', closure.last_complete_session] : [])],
      { cwd: podcastDir, encoding: 'utf8', timeout: 15 * 60_000 })
      last = run
      if (run.status === 0) {
        published = publishPreviewGeneration(podcastDir, target.episodeArg, generation.id)
        if (!published) return { status: 'PREVIEW_NOT_READY', reason: 'scanner 回成功但早版 JSON／markdown 不齊，不發布' }
        return { status: 'PREVIEW_WRITTEN', price_start: shift(target.airDate, -back), dir: path.relative(podcastDir, generation.dir) }
      }
    } finally {
      if (!published) discardPreviewGeneration(podcastDir, target.episodeArg, generation.id)
    }
  }
  const tail = String(last?.stdout ?? '').concat(String(last?.stderr ?? '')).trim().split('\n').slice(-1)[0] ?? ''
  return { status: 'PREVIEW_NOT_READY', reason: tail.slice(0, 200) }
}

async function main() {
  const now = new Date()
  const policy = fridayCardsRetryPolicy(now)
  const target = fridayTarget(PODCAST_DIR, now)
  if (!target) { console.log(JSON.stringify({ status: 'NOT_DUE' })); return 0 }
  // 新政策只約束排程 CLI；舊日期與直接呼叫 worker 的人工／備援入口保留。
  if (policy.date >= '2026-10-23' && !policy.retryPreview) {
    console.log(JSON.stringify({ status: 'NOT_DUE' })); return 0
  }
  const result = runBiaotaiPreview(PODCAST_DIR, target)
  console.log(JSON.stringify({ episode: target.episodeArg, ...result }))
  return ['PREVIEW_WRITTEN', 'ALREADY_READY'].includes(result.status) ? 0 : 3 // 3＝資料還沒齊，下一個 tick 再試
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main()
}
