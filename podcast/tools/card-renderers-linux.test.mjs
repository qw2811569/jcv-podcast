#!/usr/bin/env node
// 2026-10-07：Podcast 搬到 Linux VM 後，兩支週三卡 renderer 不得依賴 macOS ~/Library/Fonts，
// 族群榜的公開驗證點也不得因字數長而溢出卡面（EP61 78 字 checkpoint）。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import test, { after } from 'node:test'

import { podcastDir } from './lib/episode-artifacts.mjs'

const emptyHome = fs.mkdtempSync(path.join(os.tmpdir(), 'card-linux-home-'))
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'card-linux-out-'))
const episode = 910000 + (process.pid % 80000)
const episodeDir = path.join(podcastDir, `ep${episode}`)
fs.mkdirSync(episodeDir)
after(() => {
  for (const dir of [emptyHome, scratch, episodeDir]) fs.rmSync(dir, { recursive: true, force: true })
})

const run = (script, args) => {
  const result = spawnSync(process.execPath, [path.join(import.meta.dirname, script), ...args], {
    cwd: podcastDir, encoding: 'utf8', env: { ...process.env, HOME: emptyHome }, timeout: 240_000,
  })
  return { status: result.status, output: `${result.stdout}${result.stderr}` }
}

function writeSectorEpisode(checkpoint) {
  const scan = JSON.parse(fs.readFileSync(path.join(podcastDir, 'ep59/sector-board.json'), 'utf8'))
  scan.episode = episode
  fs.writeFileSync(path.join(episodeDir, 'sector-board.json'), `${JSON.stringify(scan)}\n`)
  const brief = JSON.parse(fs.readFileSync(path.join(podcastDir, 'ep51/audience-brief.json'), 'utf8'))
  brief.episode = `EP${episode}`
  brief.carousel_scopes.find((item) => item.scope === '本週族群榜').next_public_checkpoint = checkpoint
  fs.writeFileSync(path.join(episodeDir, 'audience-brief.json'), `${JSON.stringify(brief, null, 2)}\n`)
}

test('族群榜在沒有 macOS 字型資料夾的機器上照樣出圖', () => {
  writeSectorEpisode('2026-09-07(Mon) 收盤核對外資是否續買。')
  const out = path.join(scratch, 'sector-short')
  const result = run('gen-sector-card.mjs', ['--episode', `ep${episode}`, '--out-dir', out])
  assert.equal(result.status, 0, result.output)
  assert.doesNotMatch(fs.readdirSync(out).map((name) => fs.readFileSync(path.join(out, name), 'latin1')).join(''), /Library\/Fonts/u)
})

test('族群榜驗證點很長時換行，不溢出卡面', () => {
  writeSectorEpisode('2026-09-07(Mon) 前 CCL 三家九月營收是否守住七、八月平均（台光電約 197 億、台燿約 59 億、聯茂約 49 億），以及投信是否續買。')
  const result = run('gen-sector-card.mjs', ['--episode', `ep${episode}`, '--out-dir', path.join(scratch, 'sector-long')])
  assert.equal(result.status, 0, result.output)
  assert.match(result.output, /"out_of_bounds": \[\]/u)
})

test('每週對帳單在沒有 macOS 字型資料夾的機器上照樣出圖', () => {
  const out = path.join(scratch, 'scorecard')
  const result = run('gen-weekly-scorecard.mjs', ['--episode', 'ep59', '--end', '2026-09-29', '--data-dir', path.join(podcastDir, 'ep59'), '--out-dir', out])
  assert.equal(result.status, 0, result.output)
  assert.ok(fs.readdirSync(out).some((name) => name.endsWith('.jpg')))
})
