#!/usr/bin/env node

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import test from 'node:test'

import { seasonAirDate, seasonWeeks, writeSeason } from './testlib/industry-season-fixture.mjs'

// 這支測試本身和所有子程序都用測試環境的 Python，包含 RSS 驗證。
process.env.PODCAST_PYTHON_BIN = execFileSync('python3', ['-c', 'import sys; print(sys.executable)'], { encoding: 'utf8' }).trim()

const TOOL = path.join(import.meta.dirname, 'prepare-industry-map-week.mjs')
const RSS_SYNC = path.join(import.meta.dirname, 'sync-published-registry.py')
const TYPE_SOURCE = path.join(import.meta.dirname, 'episode-types.json')

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
}

function writeText(file, value = '內容') {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${value}\n`)
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

function makeFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'industry-map-series-'))
  fs.mkdirSync(path.join(root, 'tools'), { recursive: true })
  fs.copyFileSync(TYPE_SOURCE, path.join(root, 'tools', 'episode-types.json'))
  writeText(path.join(root, 'tools/check-market-pack.mjs'), '#!/usr/bin/env node\nprocess.exit(0)')
  writeText(path.join(root, 'tools/check-sector-board.mjs'), '#!/usr/bin/env node\nprocess.exit(0)')
  writeJson(path.join(root, 'episode-registry.json'), {
    schema_version: 1,
    active_episode: 'ep51',
    episodes: {
      ep51: {
        episode: 51,
        air_date: '2026-09-09',
        weekday: 'wed',
        slot_type: 'wed',
        previous_published_episode: 'ep50',
        status: 'in_production',
        exception: null,
      },
      ep52: {
        episode: 52,
        air_date: '2026-09-04',
        weekday: 'fri',
        slot_type: 'fri',
        previous_published_episode: 'ep51',
        status: 'in_production',
        exception: null,
      },
      ep53: {
        episode: 53,
        air_date: '2026-09-16',
        weekday: 'wed',
        slot_type: 'wed',
        previous_published_episode: 'ep52',
        status: 'in_production',
        exception: null,
      },
    },
  })
  const names = [
    'ai-server',
    'advanced-packaging',
    'hbm',
    'pcb-ccl',
    'heavy-electrical',
    'two-nanometer',
  ]
  writeJson(path.join(root, '產業地圖/data/overview.json'), {
    chain_files: names.map((name) => `${name}.json`),
  })
  for (const [index, name] of names.entries()) {
    writeJson(path.join(root, `產業地圖/data/chains/${name}.json`), {
      id: name,
      title: name,
      status: 'reviewed',
      as_of: '2026-09-01',
      series_order: index + 1,
    })
  }
  writeCurriculum(root, defaultCurriculumWeeks())
  return root
}

// 課表 fixture：本季排課的唯一權威，而且是**完整的 25 週**——消費端跑的是完整檢查
// （25 週、連續週三、與 roadmap 逐格相符），不是另一套寬鬆形狀檢查，所以 fixture 要遵同一份契約。
// 前六週故意排出「同一條鏈連續三週」與「沒有 chain 檔的支線週」，這兩種在舊的 nextChain 模型下無法表達。
function defaultCurriculumWeeks() {
  return seasonWeeks({
    1: { chain_id: 'ai-server', topic_id: 'ai-server', purpose: 'first_pass' },
    2: { chain_id: 'advanced-packaging', topic_id: 'advanced-packaging', purpose: 'first_pass' },
    3: { chain_id: 'advanced-packaging', topic_id: 'advanced-packaging', purpose: 'deepen', revisit_of: 'W02' },
    4: { chain_id: 'advanced-packaging', topic_id: 'advanced-packaging', purpose: 'deepen', revisit_of: 'W03' },
    5: { topic_id: 'optical-interconnect', purpose: 'practicum' },
    6: { chain_id: 'hbm', topic_id: 'hbm', purpose: 'first_pass' },
  })
}

function writeCurriculum(root, weeks) {
  writeSeason(root, { weeks })
}

function run(root, ...args) {
  return spawnSync(process.execPath, [TOOL, ...args, '--podcast-dir', root], {
    cwd: root,
    encoding: 'utf8',
  })
}

function cleanup(t, root) {
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
}

function state(root) {
  return JSON.parse(fs.readFileSync(path.join(root, 'data/industry-map-series-state.json'), 'utf8'))
}

function saveState(root, value) {
  writeJson(path.join(root, 'data/industry-map-series-state.json'), value)
}

function createInputs(root, episodeArg = 'ep51', episode = 51, asOf = '2026-09-09') {
  writeJson(path.join(root, episodeArg, 'recording-market-pack.json'), {
    schema_version: 'market-pack/v1',
    episode,
    as_of: asOf,
    extensions: { recording_freshness: { price_as_of: asOf } },
  })
  writeJson(path.join(root, episodeArg, 'market-pack.json'), {
    schema_version: 'market-pack/v1',
    episode,
    as_of: asOf,
  })
  writeJson(path.join(root, episodeArg, 'sector-board.json'), {
    schema_version: 'sector-board/v1',
    episode,
    window: { as_of: asOf },
  })
  for (const rel of [
    'research-codex.md', 'research-claude.md', 'editorial-debate.md',
    'editorial-thesis.md', 'rundown.md',
  ]) writeText(path.join(root, episodeArg, rel), `${episodeArg} ${rel}`)
  writeText(path.join(root, episodeArg, 'draft.md'), '市場拉回，AI 需求存在但本週不開新 call。')
}

function completePreparedFields(root) {
  const value = state(root)
  const entry = value.episodes.at(-1)
  entry.market_link = '第一段廣度轉弱，所以第二段先分清產業好與買點好。'
  entry.momentum = {
    as_of: entry.air_date,
    assessment: 'mixed',
    summary: '相對強弱分裂，沒有整條鏈同步發動。',
    strongest_counterevidence: '價格仍在關鍵均線附近，尚未形成趨勢破壞。',
  }
  entry.view_update = {
    decision: 'no_call',
    previous_episode: null,
    summary: '完成產業科普，但不把教學順序當成當週買點。',
    checkpoint: '下一次月營收與同層相對強弱。',
    invalidation: '若同層廣度與財務收據同步轉強，再考慮建立新主張。',
    draft_anchor: '本週不開新 call',
  }
  saveState(root, value)
}

test('首次 prepare 選 AI 伺服器；同集重跑只 refresh，不新增第二筆', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  let child = run(root, '--prepare', '--episode', 'ep51', '--write')
  assert.equal(child.status, 0, child.stderr)
  assert.match(child.stdout, /PREPARED.*chain=ai-server/u)
  assert.equal(state(root).episodes.length, 1)

  child = run(root, '--prepare', '--episode', 'ep51', '--write')
  assert.equal(child.status, 0, child.stderr)
  assert.match(child.stdout, /REFRESHED/u)
  assert.equal(state(root).episodes.length, 1)
})

test('前一個 Wednesday 尚未 finalize，下一週不得猜進度', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  const child = run(root, '--prepare', '--episode', 'ep53', '--write')
  assert.equal(child.status, 1)
  assert.match(child.stderr, /仍是 prepared.*不能猜進度/u)
})

test('總表遺失時不得從 EP53 重新 bootstrap', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  const child = run(root, '--prepare', '--episode', 'ep53', '--write')
  assert.equal(child.status, 1)
  assert.match(child.stderr, /只允許從 ep51 bootstrap.*不能失憶重開/u)
})

test('錄前缺 weekly dynamic 與觀點更新會 BLOCK；齊全 no_call 可 PASS', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  let child = run(root, '--check', '--episode', 'ep51')
  assert.equal(child.status, 1)
  assert.match(child.stdout, /input_refs 未齊/u)
  assert.match(child.stdout, /momentum\.as_of 尚未更新/u)

  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)
  child = run(root, '--check', '--episode', 'ep51')
  assert.equal(child.status, 0, child.stdout + child.stderr)
  assert.match(child.stdout, /^PASS INDUSTRY-MAP ep51 slot=wed/m)
})

test('已釘住的當集 artifact SHA 漂移會 BLOCK', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)
  writeText(path.join(root, 'ep51/research-codex.md'), '被改過')
  const child = run(root, '--check', '--episode', 'ep51')
  assert.equal(child.status, 1)
  assert.match(child.stdout, /SHA 漂移/u)
})

test('market 或 sector 換檔後 refresh 必須清空舊動能與觀點', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)
  const packPath = path.join(root, 'ep51/market-pack.json')
  const pack = JSON.parse(fs.readFileSync(packPath, 'utf8'))
  pack.fetched_at = 'new evidence bytes'
  writeJson(packPath, pack)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  const entry = state(root).episodes.at(-1)
  assert.equal(entry.momentum.assessment, 'pending')
  assert.equal(entry.view_update.decision, 'pending')
  assert.equal(entry.market_link, '')
  const child = run(root, '--check', '--episode', 'ep51')
  assert.equal(child.status, 1)
  assert.match(child.stdout, /momentum\.as_of 尚未更新/u)
})

test('本週 market/sector canonical checker 紅燈會擋錄音', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)
  writeText(path.join(root, 'tools/check-sector-board.mjs'), '#!/usr/bin/env node\nprocess.exit(9)')
  const child = run(root, '--check', '--episode', 'ep51')
  assert.equal(child.status, 1)
  assert.match(child.stdout, /sector_board canonical checker 未通過/u)
})

test('Friday 不套系列 recording gate', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  const child = run(root, '--check', '--episode', 'ep52')
  assert.equal(child.status, 0, child.stdout + child.stderr)
  assert.match(child.stdout, /^SKIPPED INDUSTRY-MAP ep52 slot=fri/m)
})

test('covered 只接受 published actual transcript 與可搜尋 anchor；完成後下一週走第二鏈', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)
  writeText(path.join(root, 'ep51/ep51-逐字稿.md'), '今天講完 AI 伺服器的付款者與交付單位。')

  let child = run(
    root, '--finalize', '--episode', 'ep51', '--outcome', 'covered',
    '--transcript', 'ep51/ep51-逐字稿.md', '--anchor', 'AI 伺服器的付款者', '--write',
  )
  assert.equal(child.status, 1)
  assert.match(child.stderr, /只有已驗 published actual/u)

  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep51.status = 'published'
  registry.active_episode = 'ep53'
  writeJson(registryPath, registry)
  child = run(
    root, '--finalize', '--episode', 'ep51', '--outcome', 'covered',
    '--transcript', 'ep51/ep51-逐字稿.md', '--anchor', 'AI 伺服器的付款者', '--write',
  )
  assert.equal(child.status, 0, child.stderr)
  child = run(root, '--prepare', '--episode', 'ep53', '--write')
  assert.equal(child.status, 0, child.stderr)
  assert.match(child.stdout, /chain=advanced-packaging/u)
})

test('published 可記已播進度但不能拿 draft 當 actual transcript；缺研究仍保留缺口', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  writeText(path.join(root, 'ep51/draft.md'), '今天講完 AI 伺服器的付款者與交付單位。')
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep51.status = 'published'
  writeJson(registryPath, registry)

  let child = run(
    root, '--finalize', '--episode', 'ep51', '--outcome', 'covered',
    '--transcript', 'ep51/draft.md', '--anchor', 'AI 伺服器的付款者', '--write',
  )
  assert.equal(child.status, 1)
  assert.match(child.stderr, /不是 actual transcript/u)

  const statePath = path.join(root, 'data/industry-map-series-state.json')
  const before = JSON.parse(fs.readFileSync(statePath, 'utf8')).episodes[0]
  writeText(path.join(root, 'ep51/ep51-逐字稿.md'), '今天講完 AI 伺服器的付款者與交付單位。')
  child = run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered',
    '--transcript', 'ep51/ep51-逐字稿.md', '--anchor', 'AI 伺服器的付款者', '--write')
  assert.equal(child.status, 0, child.stderr)
  const after = JSON.parse(fs.readFileSync(statePath, 'utf8')).episodes[0]
  assert.equal(after.stage, 'covered')
  assert.deepEqual(after.momentum, before.momentum)
  assert.deepEqual(after.view_update, before.view_update)
  assert.equal(run(root, '--check', '--episode', 'ep51').status, 1, '已播進度不冒充研究驗收')
  assert.equal(run(root, '--prepare', '--episode', 'ep53', '--write').status, 0, '後續課次可接續')
})

test('研究完整的 published 也不能拿 draft 冒充 actual transcript', t => {
  const root = makeFixture()
  cleanup(t, root)
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep51.status = 'published'
  writeJson(registryPath, registry)

  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)
  const child = run(
    root, '--finalize', '--episode', 'ep51', '--outcome', 'covered',
    '--transcript', 'ep51/draft.md', '--anchor', 'AI 伺服器的付款者', '--write',
  )
  assert.equal(child.status, 1)
  assert.match(child.stderr, /不是 actual transcript/u)
})

test('手寫 covered state 用 draft 冒充 transcript 時 status、check、prepare 全數 fail closed', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep51.status = 'published'
  writeJson(registryPath, registry)
  writeText(path.join(root, 'ep51/draft.md'), '今天講完 AI 伺服器的付款者與交付單位。')

  const curriculumPath = path.join(root, '產業地圖/data/overview.json')
  const chainPath = path.join(root, '產業地圖/data/chains/ai-server.json')
  const draftPath = path.join(root, 'ep51/draft.md')
  saveState(root, {
    schema_version: 'industry-map-series/v1',
    series_id: 'industry-map-s1',
    start_episode: 'ep51',
    baseline_max_age_days: 45,
    curriculum_ref: {
      role: 'curriculum',
      path: '產業地圖/data/overview.json',
      sha256: sha256File(curriculumPath),
    },
    episodes: [{
      episode: 'ep51',
      air_date: '2026-09-09',
      chain_id: 'ai-server',
      purpose: 'first_pass',
      stage: 'covered',
      chain_ref: {
        role: 'chain',
        path: '產業地圖/data/chains/ai-server.json',
        sha256: sha256File(chainPath),
      },
      input_refs: [],
      market_link: '',
      momentum: {
        as_of: '2026-09-09',
        assessment: 'mixed',
        summary: '動能分歧。',
        strongest_counterevidence: '尚未全面轉弱。',
      },
      view_update: {
        decision: 'no_call',
        previous_episode: null,
        summary: '本週不開新 call。',
        checkpoint: '下次月營收。',
        invalidation: '同層廣度轉強。',
        draft_anchor: '本週不開新 call',
      },
      transcript_ref: {
        role: 'transcript',
        path: 'ep51/draft.md',
        sha256: sha256File(draftPath),
      },
      spoken_anchor: 'AI 伺服器的付款者',
      defer_reason: null,
    }],
  })

  const assertAllActionsBlocked = (pattern) => {
    for (const action of ['--status', '--check', '--prepare']) {
      const child = run(root, action, '--episode', 'ep51')
      assert.equal(child.status, 1, `${action}\n${child.stdout}\n${child.stderr}`)
      assert.match(`${child.stdout}\n${child.stderr}`, pattern)
    }
  }
  assertAllActionsBlocked(/不是 actual transcript/u)

  const actualTranscriptPath = path.join(root, 'ep51/ep51-逐字稿.md')
  writeText(actualTranscriptPath, '今天講完 AI 伺服器的付款者與交付單位。')
  const unpublished = state(root)
  unpublished.episodes[0].transcript_ref = {
    role: 'transcript',
    path: 'ep51/ep51-逐字稿.md',
    sha256: sha256File(actualTranscriptPath),
  }
  saveState(root, unpublished)
  registry.episodes.ep51.status = 'in_production'
  writeJson(registryPath, registry)
  assertAllActionsBlocked(/只有已驗 published actual/u)

  const shortAnchor = state(root)
  shortAnchor.episodes[0].spoken_anchor = 'AI'
  saveState(root, shortAnchor)
  registry.episodes.ep51.status = 'published'
  writeJson(registryPath, registry)
  assertAllActionsBlocked(/至少 8 個字/u)
})

test('已發布歷史只釘逐字稿；後續更新 stable baseline 不會讓舊集永久卡死', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)
  writeText(path.join(root, 'ep51/ep51-逐字稿.md'), '今天講完 AI 伺服器的付款者與交付單位。')

  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep51.status = 'published'
  registry.active_episode = 'ep53'
  writeJson(registryPath, registry)
  assert.equal(run(
    root, '--finalize', '--episode', 'ep51', '--outcome', 'covered',
    '--transcript', 'ep51/ep51-逐字稿.md', '--anchor', 'AI 伺服器的付款者', '--write',
  ).status, 0)

  writeText(path.join(root, 'ep51/research-codex.md'), '發布後整理過的研究備忘')
  const chainPath = path.join(root, '產業地圖/data/chains/ai-server.json')
  const chain = JSON.parse(fs.readFileSync(chainPath, 'utf8'))
  chain.as_of = '2026-09-08'
  chain.title = '更新後的 AI 伺服器 baseline'
  writeJson(chainPath, chain)

  const child = run(root, '--prepare', '--episode', 'ep53', '--write')
  assert.equal(child.status, 0, child.stdout + child.stderr)
  assert.match(child.stdout, /chain=advanced-packaging/u)
})

test('超過 baseline freshness 期限會 BLOCK，避免永久沿用舊研究', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)
  const chainPath = path.join(root, '產業地圖/data/chains/ai-server.json')
  const chain = JSON.parse(fs.readFileSync(chainPath, 'utf8'))
  chain.as_of = '2026-06-01'
  writeJson(chainPath, chain)
  const child = run(root, '--prepare', '--episode', 'ep51', '--write')
  assert.equal(child.status, 1)
  assert.match(child.stderr, /超過 45 天須重驗/u)
})

// ---- 以下為課表驅動（data/industry-map-curriculum.json）的排課行為 ----

function addWedEpisode(root, episodeArg, episode, airDate, previous) {
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes[episodeArg] = {
    episode,
    air_date: airDate,
    weekday: 'wed',
    slot_type: 'wed',
    previous_published_episode: previous,
    status: 'in_production',
    exception: null,
  }
  registry.active_episode = episodeArg
  writeJson(registryPath, registry)
}

function publishAndCover(root, episodeArg, anchor) {
  const registryPath = path.join(root, 'episode-registry.json')
  const airDate = JSON.parse(fs.readFileSync(registryPath, 'utf8')).episodes[episodeArg].air_date
  createInputs(root, episodeArg, Number(episodeArg.slice(2)), airDate)
  const prepared = run(root, '--prepare', '--episode', episodeArg, '--write')
  assert.equal(prepared.status, 0, prepared.stderr)
  completePreparedFields(root)
  writeText(path.join(root, `${episodeArg}/${episodeArg}-逐字稿.md`), anchor)
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes[episodeArg].status = 'published'
  writeJson(registryPath, registry)
  const child = run(
    root, '--finalize', '--episode', episodeArg, '--outcome', 'covered',
    '--transcript', `${episodeArg}/${episodeArg}-逐字稿.md`, '--anchor', anchor.slice(0, 12), '--write',
  )
  assert.equal(child.status, 0, child.stderr)
}

test('同一條鏈可以連續三週：EP53 之後不會被推去 HBM', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  publishAndCover(root, 'ep51', '今天講完 AI 伺服器的付款者與交付單位。')

  addWedEpisode(root, 'ep53', 53, '2026-09-16', 'ep51')
  let child = run(root, '--prepare', '--episode', 'ep53', '--write')
  assert.equal(child.status, 0, child.stderr)
  assert.match(child.stdout, /chain=advanced-packaging/u)
  assert.equal(state(root).episodes.at(-1).purpose, 'first_pass')
  publishAndCover(root, 'ep53', '先進封裝第一週講完了裝不起來的那一段。')

  // 第二週仍是同一條鏈，用途改成 deepen；舊的 nextChain 模型在這裡會跳到 hbm。
  addWedEpisode(root, 'ep55', 55, '2026-09-23', 'ep53')
  child = run(root, '--prepare', '--episode', 'ep55', '--write')
  assert.equal(child.status, 0, child.stderr)
  assert.match(child.stdout, /chain=advanced-packaging/u)
  assert.equal(state(root).episodes.at(-1).purpose, 'deepen')
  publishAndCover(root, 'ep55', '先進封裝第二週講完了能賣的產能那一段。')

  addWedEpisode(root, 'ep57', 57, '2026-09-30', 'ep55')
  child = run(root, '--prepare', '--episode', 'ep57', '--write')
  assert.equal(child.status, 0, child.stderr)
  assert.match(child.stdout, /chain=advanced-packaging/u)
  assert.equal(state(root).episodes.at(-1).purpose, 'deepen')
})

test('沒有 reviewed chain 檔的支線週：chain_id 與 chain_ref 都是 null，不借別條鏈頂替', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  publishAndCover(root, 'ep51', '今天講完 AI 伺服器的付款者與交付單位。')
  addWedEpisode(root, 'ep53', 53, '2026-09-16', 'ep51')
  publishAndCover(root, 'ep53', '先進封裝第一週講完了裝不起來的那一段。')
  addWedEpisode(root, 'ep55', 55, '2026-09-23', 'ep53')
  publishAndCover(root, 'ep55', '先進封裝第二週講完了能賣的產能那一段。')
  addWedEpisode(root, 'ep57', 57, '2026-09-30', 'ep55')
  publishAndCover(root, 'ep57', '先進封裝第三週講完了兩家該比什麼。')

  addWedEpisode(root, 'ep59', 59, '2026-10-07', 'ep57')
  const child = run(root, '--prepare', '--episode', 'ep59', '--write')
  assert.equal(child.status, 0, child.stderr)
  const entry = state(root).episodes.at(-1)
  assert.equal(entry.chain_id, null)
  assert.equal(entry.chain_ref, null)
  assert.equal(entry.purpose, 'practicum')
  assert.equal(run(root, '--status', '--episode', 'ep59').status, 0)
})

test('air_date 不在課表內就 BLOCK，不得臨時選一條鏈補上', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  publishAndCover(root, 'ep51', '今天講完 AI 伺服器的付款者與交付單位。')
  addWedEpisode(root, 'ep55', 55, '2027-03-03', 'ep51')
  const child = run(root, '--prepare', '--episode', 'ep55', '--write')
  assert.equal(child.status, 1)
  assert.match(child.stderr, /2027-03-03\(Wed\) 不在 25 週課表內/u)
})

test('課表 revisit_of 指到的週次沒收掉，就不准往前走', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  publishAndCover(root, 'ep51', '今天講完 AI 伺服器的付款者與交付單位。')
  // 把 W03 直接排給下一集，但 W02 從未 covered。
  addWedEpisode(root, 'ep55', 55, '2026-09-23', 'ep51')
  const child = run(root, '--prepare', '--episode', 'ep55', '--write')
  assert.equal(child.status, 1)
  assert.match(child.stderr, /revisit_of=W02（2026-09-16\(Wed\)）尚未 covered/u)
  assert.doesNotMatch(child.stderr, /尚未 covered 或 deferred/u)
})

test('手改 state 的 chain_id 或 purpose 與課表不符時，status 與 check 都 fail closed', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)
  assert.equal(run(root, '--check', '--episode', 'ep51').status, 0)

  const value = state(root)
  value.episodes.at(-1).chain_id = 'hbm'
  value.episodes.at(-1).chain_ref = null
  saveState(root, value)
  let child = run(root, '--status', '--episode', 'ep51')
  assert.equal(child.status, 1)
  assert.match(child.stdout, /chain_id=hbm 與課表 W01 的 ai-server 不符/u)

  const restored = state(root)
  restored.episodes.at(-1).chain_id = 'ai-server'
  restored.episodes.at(-1).purpose = 'revisit'
  saveState(root, restored)
  // --status 只跑 validateState，--check 另有自己那道 gate；兩條路徑各驗一次，
  // 否則拿掉其中一道時另一道的訊息仍會命中同一個 regex（實測過的存活 mutant）。
  child = run(root, '--status', '--episode', 'ep51')
  assert.equal(child.status, 1)
  assert.match(child.stdout, /episodes\[0\]\.purpose=revisit 與課表 W01 的 first_pass 不符/u)
  child = run(root, '--check', '--episode', 'ep51')
  assert.equal(child.status, 1)
  assert.match(child.stdout, /ep51\.purpose=revisit 與課表 W01 的 first_pass 不符/u)
})

test('課表缺檔或格式壞掉時整條 fail closed，不退回舊的「下一條沒講過的鏈」', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  fs.rmSync(path.join(root, 'data/industry-map-curriculum.json'))
  let child = run(root, '--prepare', '--episode', 'ep51', '--write')
  assert.equal(child.status, 1)
  assert.match(child.stderr, /industry-map-curriculum\.json 無法讀取/u)

  writeCurriculum(root, [])
  child = run(root, '--prepare', '--episode', 'ep51', '--write')
  assert.equal(child.status, 1)
  assert.match(child.stderr, /weeks 必須是 25 週，收到 0/u)
})

test('EP51 之前的週三集不追改：check 直接 SKIPPED，不因新課表回頭要求補進度', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep49 = {
    episode: 49,
    air_date: '2026-08-26',
    weekday: 'wed',
    slot_type: 'wed',
    previous_published_episode: 'ep48',
    status: 'published',
    exception: null,
  }
  writeJson(registryPath, registry)
  const child = run(root, '--check', '--episode', 'ep49')
  assert.equal(child.status, 0, child.stderr)
  assert.match(child.stdout, /^SKIPPED INDUSTRY-MAP ep49 slot=wed/m)
})

test('整週被跳過（那一週從未有集數）時 fail closed，改 revisit_of 也解不開', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  publishAndCover(root, 'ep51', '今天講完 AI 伺服器的付款者與交付單位。')
  addWedEpisode(root, 'ep53', 53, '2026-09-16', 'ep51')
  publishAndCover(root, 'ep53', '先進封裝第一週講完了裝不起來的那一段。')

  // 2026-09-23 那一週整週沒有集數（停播／併集），下一集直接跳到 2026-09-30。
  addWedEpisode(root, 'ep55', 55, '2026-09-30', 'ep53')
  const child = run(root, '--prepare', '--episode', 'ep55', '--write')
  assert.equal(child.status, 1)
  assert.match(child.stderr, /課表 W03（2026-09-23\(Wed\)）尚未 covered（missing：這一週連 series entry 都沒有）/u)
  assert.match(child.stderr, /要改順序請先改課表/u)
  // 沒有偷偷新增 entry。
  assert.equal(state(root).episodes.length, 2)

  // 只把 W04 的 revisit_of 接回 W02 不算數：擋住的是「更早的課綱格沒教完」，
  // 不是「回看對象沒收掉」。這兩件事以前共用同一個檢查，所以改 revisit_of 就能繞過。
  const curriculumPath = path.join(root, 'data/industry-map-curriculum.json')
  const doc = JSON.parse(fs.readFileSync(curriculumPath, 'utf8'))
  doc.weeks[3].revisit_of = 'W02'
  writeCurriculum(root, doc.weeks)
  const after = run(root, '--prepare', '--episode', 'ep55', '--write')
  assert.equal(after.status, 1, after.stdout)
  assert.match(after.stderr, /課表 W03（2026-09-23\(Wed\)）尚未 covered/u)
  assert.equal(state(root).episodes.length, 2)
})

// ---- 以下為 Codex R2 反證：deferred 不是完成、缺課不得跳、消費端跑完整課表檢查 ----

test('deferred 是未完成：W01 延期後 W02 不得開講，訊息要說出延期原因', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  assert.equal(run(
    root, '--finalize', '--episode', 'ep51', '--outcome', 'deferred',
    '--reason', '主持人臨時停播', '--write',
  ).status, 0)
  assert.equal(state(root).episodes.at(-1).stage, 'deferred')

  addWedEpisode(root, 'ep53', 53, '2026-09-16', 'ep51')
  const child = run(root, '--prepare', '--episode', 'ep53', '--write')
  assert.equal(child.status, 1)
  assert.match(child.stderr, /課表 W01（2026-09-09\(Wed\)）是 deferred（主持人臨時停播）/u)
  assert.match(child.stderr, /延期是未完成，不是已學完/u)
  // 沒有偷偷把 W02 排進去。
  assert.equal(state(root).episodes.length, 1)
})

test('25 週全部 deferred 也不是 COMPLETE：只有 covered 算教學完成', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  // 全 25 週用預設 practicum（chain_id=null），state 才能逐格複述課表而不必造 25 個 chain 檔。
  writeCurriculum(root, seasonWeeks())
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  const episodes = []
  for (let week = 1; week <= 25; week += 1) {
    const episodeArg = `ep${100 + week}`
    registry.episodes[episodeArg] = {
      episode: 100 + week,
      air_date: seasonAirDate(week),
      weekday: 'wed',
      slot_type: 'wed',
      previous_published_episode: week === 1 ? 'ep51' : `ep${99 + week}`,
      status: 'in_production',
      exception: null,
    }
    episodes.push({
      episode: episodeArg,
      air_date: seasonAirDate(week),
      chain_id: null,
      purpose: 'practicum',
      stage: 'deferred',
      chain_ref: null,
      input_refs: [],
      market_link: '',
      momentum: { as_of: null, assessment: 'pending', summary: '', strongest_counterevidence: '' },
      view_update: {
        decision: 'pending', previous_episode: null, summary: '', checkpoint: '', invalidation: '', draft_anchor: '',
      },
      transcript_ref: null,
      spoken_anchor: null,
      defer_reason: `W${String(week).padStart(2, '0')} 停播`,
    })
  }
  registry.episodes.ep199 = {
    episode: 199,
    air_date: '2027-03-03',
    weekday: 'wed',
    slot_type: 'wed',
    previous_published_episode: 'ep125',
    status: 'in_production',
    exception: null,
  }
  registry.active_episode = 'ep199'
  writeJson(registryPath, registry)
  saveState(root, {
    schema_version: 'industry-map-series/v1',
    series_id: 'industry-map-s1',
    start_episode: 'ep51',
    baseline_max_age_days: 45,
    curriculum_ref: {
      role: 'curriculum',
      path: '產業地圖/data/overview.json',
      sha256: sha256File(path.join(root, '產業地圖/data/overview.json')),
    },
    episodes,
  })

  const child = run(root, '--check', '--episode', 'ep199')
  assert.equal(child.status, 1, child.stdout)
  assert.doesNotMatch(child.stdout, /^COMPLETE INDUSTRY-MAP/mu)
  assert.match(child.stdout, /^BLOCKED INDUSTRY-MAP ep199/mu)

  const status = run(root, '--status', '--episode', 'ep199')
  assert.equal(status.status, 0, status.stdout + status.stderr)
  const report = JSON.parse(status.stdout)
  assert.equal(report.season_weeks_covered, '0/25')
  assert.equal(report.complete, false)
  assert.equal(report.season_weeks_deferred.length, 25)
  assert.equal(report.next_uncovered_week.week, 'W01')
})

test('first_pass 也擋：W06 的 revisit_of 是 null，但 W02–W05 沒教完就不准開講', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  publishAndCover(root, 'ep51', '今天講完 AI 伺服器的付款者與交付單位。')
  // W06（2026-10-14）是 hbm first_pass，revisit_of=null；舊的 revisitBlockers 對它完全沒有意見。
  addWedEpisode(root, 'ep63', 63, '2026-10-14', 'ep51')
  const child = run(root, '--prepare', '--episode', 'ep63', '--write')
  assert.equal(child.status, 1)
  for (const [week, date] of [['W02', '2026-09-16'], ['W03', '2026-09-23'], ['W04', '2026-09-30'], ['W05', '2026-10-07']]) {
    assert.match(child.stderr, new RegExp(`課表 ${week}（${date}\\(Wed\\)）尚未 covered`, 'u'))
  }
  assert.equal(state(root).episodes.length, 1)
})

test('消費端跑的是完整課表檢查：roadmap 漂移與重複日期都讓 prepare 直接紅', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  const roadmapPath = path.join(root, 'industry-map-roadmap.md')
  const original = fs.readFileSync(roadmapPath, 'utf8')

  // 只動散文那一份：機械課表沒變，形狀檢查全綠，但兩份已經對不上。
  fs.writeFileSync(roadmapPath, original.replace('| 題目01 |', '| 題目零一 |'))
  let child = run(root, '--prepare', '--episode', 'ep51', '--write')
  assert.equal(child.status, 1, child.stdout)
  assert.match(child.stderr, /industry-map-roadmap\.md 一覽表 W01 與 data\/industry-map-curriculum\.json 不一致/u)
  assert.equal(fs.existsSync(path.join(root, 'data/industry-map-series-state.json')), false)

  fs.writeFileSync(roadmapPath, original)
  const doc = JSON.parse(fs.readFileSync(path.join(root, 'data/industry-map-curriculum.json'), 'utf8'))
  doc.weeks[2].air_date = doc.weeks[1].air_date
  writeCurriculum(root, doc.weeks)
  child = run(root, '--prepare', '--episode', 'ep51', '--write')
  assert.equal(child.status, 1, child.stdout)
  assert.match(child.stderr, /air_date 重複|air_date 應為/u)
})

test('R056：registry published（RSS 上架證明）不帶逐字稿也算 covered；只給一半或未上架都拒絕', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)

  let child = run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--rss-file', validRss(root), '--write')
  assert.equal(child.status, 1, '未上架不能只靠 RSS-only 路徑 covered')
  assert.match(child.stderr, /只有已驗 published actual/u)

  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep51.status = 'published'
  registry.active_episode = 'ep53'
  writeJson(registryPath, registry)
  writeText(path.join(root, 'ep51/ep51-逐字稿.md'), '今天講完 AI 伺服器的付款者與交付單位。')

  child = run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--transcript', 'ep51/ep51-逐字稿.md', '--write')
  assert.equal(child.status, 1)
  assert.match(child.stderr, /必須一起給/u)
  child = run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--anchor', 'AI 伺服器的付款者', '--write')
  assert.equal(child.status, 1)
  assert.match(child.stderr, /必須一起給/u)
  assert.equal(state(root).episodes[0].stage, 'prepared', '被拒絕的 finalize 不得改 state')

  child = run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--rss-file', validRss(root), '--write')
  assert.equal(child.status, 0, child.stderr)
  const entry = state(root).episodes[0]
  assert.equal(entry.stage, 'covered')
  assert.equal(entry.transcript_ref, null)
  assert.equal(entry.spoken_anchor, null)
  assert.equal(entry.publication_ref.role, 'rss_publication')
  assert.equal(entry.publication_ref.episode, 'ep51')
  assert.match(entry.publication_ref.title, /^EP\.51｜/u)
  assert.match(entry.publication_ref.guid_sha256, /^[0-9a-f]{64}$/u)
  child = run(root, '--prepare', '--episode', 'ep53', '--write')
  assert.equal(child.status, 0, child.stderr)
  assert.match(child.stdout, /chain=advanced-packaging/u)
})

test('R056：手寫 covered 只填 transcript_ref 或只填 spoken_anchor 時 status、check、prepare 全數 fail closed', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep51.status = 'published'
  writeJson(registryPath, registry)
  assert.equal(run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--rss-file', validRss(root), '--write').status, 0)

  const transcriptPath = path.join(root, 'ep51/ep51-逐字稿.md')
  writeText(transcriptPath, '今天講完 AI 伺服器的付款者與交付單位。')
  for (const half of [
    { transcript_ref: null, spoken_anchor: 'AI 伺服器的付款者' },
    { transcript_ref: { role: 'transcript', path: 'ep51/ep51-逐字稿.md', sha256: sha256File(transcriptPath) }, spoken_anchor: null },
  ]) {
    const value = state(root)
    Object.assign(value.episodes[0], half)
    saveState(root, value)
    for (const action of ['--status', '--check', '--prepare']) {
      const child = run(root, action, '--episode', 'ep51')
      assert.equal(child.status, 1, `${action}\n${child.stdout}\n${child.stderr}`)
      assert.match(`${child.stdout}\n${child.stderr}`, /兩者皆/u)
    }
  }
})

test('R056 hostile：RSS 沒有該集時，手動標 published 不能冒充 RSS 證明', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)

  const rssFile = path.join(root, 'rss.xml')
  writeText(rssFile, '<rss><channel><item><title>EP.50｜上一集</title></item></channel></rss>')
  const sync = spawnSync(process.env.PODCAST_PYTHON_BIN, [RSS_SYNC, '--podcast-dir', root, '--rss-file', rssFile, '--check'], {
    encoding: 'utf8',
  })
  assert.equal(sync.status, 0, sync.stderr)
  assert.equal(JSON.parse(sync.stdout).status, 'NOOP', 'RSS 對帳未找到 ep51')

  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep51.status = 'published'
  writeJson(registryPath, registry)
  const child = run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--rss-file', rssFile, '--write')
  assert.equal(child.status, 1, `RSS 無 ep51 卻被 finalize：${child.stdout}\n${child.stderr}`)
  assert.equal(state(root).episodes[0].stage, 'prepared')
})

test('R056 hostile：空 transcript_ref 與空白 anchor 不能通過 covered state 驗證', (t) => {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep51.status = 'published'
  writeJson(registryPath, registry)
  assert.equal(run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--rss-file', validRss(root), '--write').status, 0)

  for (const [label, fields, expectedError] of [
    ['空 transcript_ref', { transcript_ref: {}, spoken_anchor: 'AI 伺服器的付款者' }, /transcript_ref\.path 必須是明確檔案路徑/u],
    ['空白 anchor', { transcript_ref: null, spoken_anchor: '   ' }, /兩者皆有效/u],
  ]) {
    const value = state(root)
    Object.assign(value.episodes[0], fields)
    saveState(root, value)
    for (const action of ['--status', '--check', '--prepare']) {
      const child = run(root, action, '--episode', 'ep51')
      assert.equal(child.status, 1, `${label} ${action}\n${child.stdout}\n${child.stderr}`)
      assert.match(`${child.stdout}\n${child.stderr}`, expectedError)
    }
  }
})

function writeRss(root, items, name = 'rss.xml') {
  const file = path.join(root, name)
  const body = items.map((item) => [
    '<item>',
    item.title === undefined ? '' : `<title>${item.title}</title>`,
    item.guid === undefined ? '' : `<guid>${item.guid}</guid>`,
    item.pubDate === undefined ? '' : `<pubDate>${item.pubDate}</pubDate>`,
    item.enclosure === undefined ? '' : `<enclosure url="${item.enclosure}" type="audio/mpeg"/>`,
    '</item>',
  ].join('')).join('')
  writeText(file, `<?xml version="1.0"?><rss><channel>${body}</channel></rss>`)
  return file
}

const EP51_ITEM = Object.freeze({
  title: 'EP.51｜測試集', guid: 'guid-ep51', pubDate: 'Wed, 09 Sep 2026 12:00:00 GMT', enclosure: 'https://example.com/ep51.mp3',
})

function validRss(root) {
  return writeRss(root, [EP51_ITEM, { title: 'EP.50｜上一集', guid: 'guid-ep50', pubDate: 'Fri, 04 Sep 2026 12:00:00 GMT', enclosure: 'https://example.com/ep50.mp3' }], 'rss-valid.xml')
}

function preparedPublishedEp51(t) {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  completePreparedFields(root)
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  registry.episodes.ep51.status = 'published'
  writeJson(registryPath, registry)
  return root
}

test('R056 hostile：RSS item 缺 enclosure／重複／讀不到／早於播出日，RSS-only finalize 一律拒絕且不改 state', (t) => {
  for (const [label, makeRss, pattern] of [
    ['缺 enclosure', (root) => writeRss(root, [{ ...EP51_ITEM, enclosure: undefined }]), /缺 guid／pubDate／音檔 enclosure/u],
    ['缺 guid', (root) => writeRss(root, [{ ...EP51_ITEM, guid: undefined }]), /缺 guid／pubDate／音檔 enclosure/u],
    ['同前綴重複', (root) => writeRss(root, [EP51_ITEM, { ...EP51_ITEM, guid: 'guid-dup' }]), /2 個 EP\.51｜ item/u],
    ['RSS 檔不存在', (root) => path.join(root, 'no-such-rss.xml'), /讀不到 Firstory RSS/u],
    ['上架早於播出日', (root) => writeRss(root, [{ ...EP51_ITEM, pubDate: 'Mon, 07 Sep 2026 12:00:00 GMT' }]), /早於 registry air_date/u],
  ]) {
    const root = preparedPublishedEp51(t)
    const child = run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--rss-file', makeRss(root), '--write')
    assert.equal(child.status, 1, `${label}\n${child.stdout}\n${child.stderr}`)
    assert.match(child.stderr, pattern, label)
    assert.equal(state(root).episodes[0].stage, 'prepared', `${label} 不得改 state`)
    assert.equal(Object.hasOwn(state(root).episodes[0], 'publication_ref'), false, `${label} 不得留下半套證明`)
  }
})

test('R056 hostile：手寫 RSS-only covered 缺證明、證明換集、或 prepared 偷放證明時 status／check／prepare 全數 fail closed', (t) => {
  const root = preparedPublishedEp51(t)
  assert.equal(run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--rss-file', validRss(root), '--write').status, 0)
  const good = state(root)
  const proof = good.episodes[0].publication_ref
  for (const [label, mutate, pattern] of [
    ['缺 publication_ref', (entry) => { delete entry.publication_ref }, /RSS 上架證明/u],
    ['publication_ref 換成別集', (entry) => { entry.publication_ref = { ...proof, episode: 'ep50' } }, /episode 與 entry 不符/u],
    ['標題不是本集', (entry) => { entry.publication_ref = { ...proof, title: 'EP.50｜上一集' } }, /必須以 EP\.51｜ 開頭/u],
    ['guid 不是 hex', (entry) => { entry.publication_ref = { ...proof, guid_sha256: 'x'.repeat(64) } }, /guid_sha256 必須是 64 位 hex/u],
    ['上架時間早於播出日', (entry) => { entry.publication_ref = { ...proof, pub_date_utc: '2026-09-07T12:00:00+00:00' } }, /上架日早於 air_date/u],
    ['prepared 偷放證明', (entry) => { entry.stage = 'prepared' }, /只有 covered 可以有 publication_ref/u],
  ]) {
    const value = structuredClone(good)
    mutate(value.episodes[0])
    saveState(root, value)
    for (const action of ['--status', '--check', '--prepare']) {
      const child = run(root, action, '--episode', 'ep51')
      assert.equal(child.status, 1, `${label} ${action}\n${child.stdout}\n${child.stderr}`)
      assert.match(`${child.stdout}\n${child.stderr}`, pattern, `${label} ${action}`)
    }
  }
})

test('R056：RSS 日後裁掉舊集，已存的 covered 證明仍可離線驗 state', (t) => {
  const root = preparedPublishedEp51(t)
  const rssFile = validRss(root)
  assert.equal(run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--rss-file', rssFile, '--write').status, 0)
  fs.rmSync(rssFile)
  const child = run(root, '--status', '--episode', 'ep51')
  assert.equal(child.status, 0, child.stderr)
  assert.equal(state(root).episodes[0].stage, 'covered')
})

test('RSS 證明的指定 Python 不存在時不能退回系統版本', t => {
  const root = preparedPublishedEp51(t)
  const child = spawnSync(process.execPath, [TOOL, '--finalize', '--episode', 'ep51', '--outcome', 'covered',
    '--rss-file', validRss(root), '--write', '--podcast-dir', root], {
    cwd: root, encoding: 'utf8',
    env: { ...process.env, PODCAST_PYTHON_BIN: '/missing/python', PODCAST_DISABLE_TELEGRAM_ALERT: '1' },
  })
  assert.notEqual(child.status, 0)
  assert.match(child.stderr, /PINNED_PYTHON_MISSING/u)
  assert.equal(state(root).episodes[0].stage, 'prepared')
})

test('R056：RSS-only finalize 固定用指定 Python，不受 PATH 中同名程式攔截', (t) => {
  const root = preparedPublishedEp51(t)
  const rssFile = validRss(root)
  const fakeBin = path.join(root, 'fake-bin')
  fs.mkdirSync(fakeBin)
  const marker = path.join(root, 'path-python-called')
  fs.writeFileSync(path.join(fakeBin, 'python3'), `#!/bin/sh\nprintf called > "${marker}"\nexit 91\n`, { mode: 0o755 })
  const child = spawnSync(process.execPath, [TOOL, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--rss-file', rssFile, '--write', '--podcast-dir', root], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${fakeBin}${path.delimiter}${process.env.PATH ?? ''}` },
  })
  assert.equal(child.status, 0, `PATH python3 intercepted finalize: ${child.stdout}\n${child.stderr}`)
  assert.equal(fs.existsSync(marker), false, 'finalize must not call python3 through PATH')
  assert.equal(state(root).episodes[0].stage, 'covered')
})

test('R056 hostile：publication_ref 的 checked_at 不能早於 RSS 上架或晚於現在', async (t) => {
  const root = preparedPublishedEp51(t)
  assert.equal(run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--rss-file', validRss(root), '--write').status, 0)
  const good = state(root)
  for (const [label, checkedAt] of [
    ['上架前即已查驗', '2026-09-08T12:00:00.000Z'],
    ['未來才查驗', '2099-01-01T00:00:00.000Z'],
  ]) {
    await t.test(label, () => {
      const value = structuredClone(good)
      value.episodes[0].publication_ref.checked_at = checkedAt
      saveState(root, value)
      const child = run(root, '--status', '--episode', 'ep51')
      assert.equal(child.status, 1, `${label} 竟被接受：${child.stdout}\n${child.stderr}`)
    })
  }
})

// ---- JP-31：prepare 遇到前面週三未結／整週缺 entry，以 RSS 上架證明自動結算 ----
// 重現 2026-12-09 EP79 實況的縮小版：W01 停在 prepared、W02–W04 連 entry 都沒有（桌面流程播出），
// registry 皆 published、RSS 全有；修前 prepare 下一集直接 throw，run-cowork-handoff 因此不產研究 brief。

const JP31_ITEMS = Object.freeze({
  ep51: EP51_ITEM,
  ep53: { title: 'EP.53｜先進封裝', guid: 'guid-ep53', pubDate: 'Wed, 16 Sep 2026 12:00:00 GMT', enclosure: 'https://example.com/ep53.mp3' },
  ep55: { title: 'EP.55｜先進封裝二', guid: 'guid-ep55', pubDate: 'Wed, 23 Sep 2026 12:00:00 GMT', enclosure: 'https://example.com/ep55.mp3' },
  ep57: { title: 'EP.57｜先進封裝三', guid: 'guid-ep57', pubDate: 'Wed, 30 Sep 2026 12:00:00 GMT', enclosure: 'https://example.com/ep57.mp3' },
})

function jp31Fixture(t, { unpublished = [] } = {}) {
  const root = makeFixture()
  cleanup(t, root)
  createInputs(root)
  assert.equal(run(root, '--prepare', '--episode', 'ep51', '--write').status, 0)
  addWedEpisode(root, 'ep55', 55, '2026-09-23', 'ep53')
  addWedEpisode(root, 'ep57', 57, '2026-09-30', 'ep55')
  addWedEpisode(root, 'ep59', 59, '2026-10-07', 'ep57')
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  for (const ep of ['ep51', 'ep53', 'ep55', 'ep57']) {
    registry.episodes[ep].status = unpublished.includes(ep) ? 'in_production' : 'published'
  }
  writeJson(registryPath, registry)
  return root
}

function stateRaw(root) {
  return fs.readFileSync(path.join(root, 'data/industry-map-series-state.json'), 'utf8')
}

test('JP-31：W01 prepared 未結＋W02–W04 缺 entry、RSS 全有 → prepare 自動結算 covered 並準備下一集', (t) => {
  const root = jp31Fixture(t)
  const rssFile = writeRss(root, Object.values(JP31_ITEMS))
  const before = stateRaw(root)

  // 不加 --write：只回報計畫，不動總表。
  let child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', rssFile)
  assert.equal(child.status, 0, child.stderr)
  assert.equal((child.stdout.match(/^PLAN_AUTO_SETTLE INDUSTRY-MAP /gmu) ?? []).length, 4, child.stdout)
  assert.equal(stateRaw(root), before)

  child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', rssFile, '--write')
  assert.equal(child.status, 0, child.stderr)
  for (const ep of ['ep51', 'ep53', 'ep55', 'ep57']) {
    assert.match(child.stdout, new RegExp(`^AUTO_SETTLED INDUSTRY-MAP ${ep} stage=covered source=rss_publication_proof`, 'mu'))
  }
  assert.match(child.stdout, /^PREPARED INDUSTRY-MAP ep59 chain=null$/mu)
  const value = state(root)
  assert.deepEqual(value.episodes.map((entry) => [entry.episode, entry.stage]), [
    ['ep51', 'covered'], ['ep53', 'covered'], ['ep55', 'covered'], ['ep57', 'covered'], ['ep59', 'prepared'],
  ])
  assert.deepEqual(value.episodes.slice(1, 4).map((entry) => [entry.chain_id, entry.purpose]), [
    ['advanced-packaging', 'first_pass'], ['advanced-packaging', 'deepen'], ['advanced-packaging', 'deepen'],
  ], '補的 entry 照課表那一格，不猜鏈或用途')
  for (const entry of value.episodes.slice(0, 4)) {
    assert.equal(entry.publication_ref.role, 'rss_publication')
    assert.equal(entry.publication_ref.episode, entry.episode)
    assert.equal(entry.transcript_ref, null)
    assert.equal(entry.spoken_anchor, null)
    assert.deepEqual(entry.auto_settlement, {
      method: 'rss_publication_proof', settled_at: entry.publication_ref.checked_at, trigger_episode: 'ep59',
    })
    assert.equal(entry.momentum.assessment, 'pending', '自動結算不回填研究判斷')
  }
  assert.equal(Object.hasOwn(value.episodes[4], 'auto_settlement'), false)
  // 寫出的總表本身必須通過完整驗證。
  child = run(root, '--status', '--episode', 'ep59')
  assert.equal(child.status, 0, `${child.stdout}\n${child.stderr}`)
  assert.equal(JSON.parse(child.stdout).season_weeks_covered, '4/25')
  // 同集重跑只 refresh，不再結算第二次。
  child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', rssFile, '--write')
  assert.equal(child.status, 0, child.stderr)
  assert.match(child.stdout, /^REFRESHED INDUSTRY-MAP ep59/mu)
  assert.doesNotMatch(child.stdout, /AUTO_SETTLED/u)
})

test('JP-31：prepared 之後鏈檔更新過（SHA 漂移、as_of 晚於播出日），不擋自動結算；結算後整份重驗', (t) => {
  const root = jp31Fixture(t)
  const chainPath = path.join(root, '產業地圖/data/chains/ai-server.json')
  writeJson(chainPath, { ...JSON.parse(fs.readFileSync(chainPath, 'utf8')), as_of: '2026-10-01' })
  const child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', writeRss(root, Object.values(JP31_ITEMS)), '--write')
  assert.equal(child.status, 0, child.stderr)
  assert.equal(state(root).episodes[0].stage, 'covered')
  assert.equal(run(root, '--status', '--episode', 'ep59').status, 0)

  // 同樣的漂移若出現在「本集自己的 prepared」，照舊擋：放寬只給即將結算的前一集。
  const other = makeFixture()
  cleanup(t, other)
  createInputs(other)
  assert.equal(run(other, '--prepare', '--episode', 'ep51', '--write').status, 0)
  writeJson(path.join(other, '產業地圖/data/chains/ai-server.json'), {
    ...JSON.parse(fs.readFileSync(path.join(other, '產業地圖/data/chains/ai-server.json'), 'utf8')), as_of: '2026-10-01',
  })
  const same = run(other, '--prepare', '--episode', 'ep51', '--write')
  assert.equal(same.status, 1, same.stdout)
  assert.match(same.stderr, /產業 baseline 2026-10-01/u)
})

test('JP-31：RSS 缺其中一集仍擋，點名那一集與 RSS 結果，總表一個 byte 都不改', (t) => {
  const root = jp31Fixture(t)
  const { ep55, ...rest } = JP31_ITEMS
  assert.ok(ep55)
  const before = stateRaw(root)
  const child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', writeRss(root, Object.values(rest)), '--write')
  assert.equal(child.status, 1, child.stdout)
  assert.match(child.stderr, /課表 W03（2026-09-23\(Wed\)）尚未 covered/u)
  assert.match(child.stderr, /自動結算未成立：課表 W03（2026-09-23\(Wed\)）：ep55 無法自動結算：RSS 結果＝ep55 沒有可驗的 RSS 上架證明.*RSS 有 0 個 EP\.55｜ item/u)
  assert.doesNotMatch(child.stdout, /AUTO_SETTLED|PREPARED/u)
  assert.equal(stateRaw(root), before)
})

test('JP-31：RSS 讀不到（網路／檔案失敗）不當成已發布，錯誤要說是 RSS 讀不到', (t) => {
  const root = jp31Fixture(t)
  const before = stateRaw(root)
  for (const [label, rssFile] of [
    ['檔案不存在', path.join(root, 'no-such-rss.xml')],
    ['不是 XML', (() => { const file = path.join(root, 'broken.xml'); writeText(file, '<rss><channel>'); return file })()],
  ]) {
    const child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', rssFile, '--write')
    assert.equal(child.status, 1, `${label}\n${child.stdout}`)
    assert.match(child.stderr, /ep51 仍是 prepared/u, label)
    assert.match(child.stderr, /自動結算未成立：ep51 無法自動結算：RSS 結果＝ep51 RSS 讀不到，無法證明已上架（fail-closed，不當成已發布）/u, label)
    assert.equal(stateRaw(root), before, label)
  }
})

// 2026-12-23：15:01、16:00 都讀得到 RSS，17:00 主機連不上，已上架一週的 ep81 結不了，研究 brief 整條停住。
test('JP-31：RSS 連不上但上次抓到的 RSS 已有這些集數 → 照樣結算，checked_at 是那份 RSS 的抓取時間；沒存過就照舊擋', (t) => {
  const root = jp31Fixture(t)
  const before = stateRaw(root)
  // 代理指到沒人聽的本機埠：立刻連線失敗，不碰外部網路。
  const env = { ...process.env, https_proxy: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', no_proxy: '', NO_PROXY: '' }
  const prepare = () => spawnSync(process.execPath, [TOOL, '--prepare', '--episode', 'ep59', '--write', '--podcast-dir', root], { cwd: root, encoding: 'utf8', env })

  let child = prepare()
  assert.equal(child.status, 1, child.stdout)
  assert.match(child.stderr, /ep51 RSS 讀不到，無法證明已上架（fail-closed，不當成已發布）/u)
  assert.equal(stateRaw(root), before)

  const sync = spawnSync(process.env.PODCAST_PYTHON_BIN, ['-B', '-c', [
    'import importlib.util, io, sys, urllib.request',
    "spec = importlib.util.spec_from_file_location('sync_published_registry', sys.argv[1])",
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    "urllib.request.urlopen = lambda *args, **kwargs: io.BytesIO(open(sys.argv[2], 'rb').read())",
    "raise SystemExit(mod.main(['--podcast-dir', sys.argv[3], '--write']))",
  ].join('\n'), RSS_SYNC, writeRss(root, Object.values(JP31_ITEMS)), root], { encoding: 'utf8' })
  assert.equal(sync.status, 0, sync.stderr)
  const { fetched_at: fetchedAt } = JSON.parse(fs.readFileSync(path.join(root, 'data/rss-last-good/last-good.json'), 'utf8'))

  child = prepare()
  assert.equal(child.status, 0, child.stderr)
  const settled = state(root).episodes.slice(0, 4)
  assert.deepEqual(settled.map((entry) => [entry.episode, entry.stage]), [['ep51', 'covered'], ['ep53', 'covered'], ['ep55', 'covered'], ['ep57', 'covered']])
  for (const entry of settled) {
    assert.equal(entry.publication_ref.checked_at, fetchedAt)
    assert.equal(entry.auto_settlement.settled_at, fetchedAt)
  }
  child = run(root, '--status', '--episode', 'ep59')
  assert.equal(child.status, 0, `${child.stdout}\n${child.stderr}`)
})

test('JP-31／JP-81：四集待結且主機回應緩慢後斷線 → 只等一次、四集都以存檔抓取時間結算；無存檔或存檔缺集照舊整輪停', async (t) => {
  const seedLastGood = (root, items) => {
    const sync = spawnSync(process.env.PODCAST_PYTHON_BIN, ['-B', '-c', [
      'import importlib.util, io, sys, urllib.request',
      "spec = importlib.util.spec_from_file_location('sync_published_registry', sys.argv[1])",
      'mod = importlib.util.module_from_spec(spec)',
      'spec.loader.exec_module(mod)',
      "urllib.request.urlopen = lambda *args, **kwargs: io.BytesIO(open(sys.argv[2], 'rb').read())",
      "raise SystemExit(mod.main(['--podcast-dir', sys.argv[3], '--write']))",
    ].join('\n'), RSS_SYNC, writeRss(root, items), root], { encoding: 'utf8' })
    assert.equal(sync.status, 0, sync.stderr)
    return JSON.parse(fs.readFileSync(path.join(root, 'data/rss-last-good/last-good.json'), 'utf8')).fetched_at
  }

  let connections = 0
  const waitMs = 2000
  const sockets = new Set()
  const server = net.createServer((socket) => {
    connections += 1
    sockets.add(socket)
    socket.on('error', () => {})
    socket.resume()
    const timer = setTimeout(() => {
      if (!socket.destroyed) socket.end('HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')
    }, waitMs)
    timer.unref()
    socket.on('close', () => {
      clearTimeout(timer)
      sockets.delete(socket)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    for (const socket of sockets) socket.destroy()
    return new Promise((resolve) => server.close(resolve))
  })
  const { port } = server.address()
  const env = { ...process.env, https_proxy: `http://127.0.0.1:${port}`, HTTPS_PROXY: `http://127.0.0.1:${port}`, no_proxy: '', NO_PROXY: '' }
  const runAsync = (root) => new Promise((resolve) => {
    import('node:child_process').then(({ spawn }) => {
      const child = spawn(process.execPath, [TOOL, '--prepare', '--episode', 'ep59', '--write', '--podcast-dir', root], { cwd: root, env })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (d) => { stdout += d })
      child.stderr.on('data', (d) => { stderr += d })
      child.on('close', (status) => resolve({ status, stdout, stderr }))
    })
  })

  // 1. 四集待結、有完整存檔：只連一次主機，總時間遠小於 4 次等待
  const root = jp31Fixture(t)
  const fetchedAt = seedLastGood(root, Object.values(JP31_ITEMS))
  const started = Date.now()
  let result = await runAsync(root)
  const elapsed = Date.now() - started
  assert.equal(result.status, 0, result.stderr)
  assert.equal(connections, 1, `四集應該只連一次主機，實際連了 ${connections} 次`)
  assert.ok(elapsed < waitMs * 2 + 1000, `四集總耗時 ${elapsed}ms 過長（應遠低於 4 次等待 ${waitMs * 4}ms）`)
  const settled = state(root).episodes.slice(0, 4)
  assert.deepEqual(settled.map((e) => [e.episode, e.stage]), [['ep51', 'covered'], ['ep53', 'covered'], ['ep55', 'covered'], ['ep57', 'covered']])
  for (const entry of settled) {
    assert.equal(entry.publication_ref.checked_at, fetchedAt)
    assert.equal(entry.auto_settlement.settled_at, fetchedAt)
  }

  // 2. 沒存檔：整輪停，總表一個 byte 都不變
  const noCache = jp31Fixture(t)
  const beforeNoCache = stateRaw(noCache)
  result = await runAsync(noCache)
  assert.equal(result.status, 1, result.stdout)
  assert.equal(stateRaw(noCache), beforeNoCache)

  // 3. 存檔缺其中一集：第一集用存檔後，後三集只讀存檔並在缺的那一集擋下，總表不變
  connections = 0
  const partial = jp31Fixture(t)
  const { ep55, ...withoutEp55 } = JP31_ITEMS
  assert.ok(ep55)
  seedLastGood(partial, Object.values(withoutEp55))
  const beforePartial = stateRaw(partial)
  result = await runAsync(partial)
  assert.equal(result.status, 1, result.stdout)
  assert.equal(connections, 1, `存檔缺集時也只該連一次主機，實際連了 ${connections} 次`)
  assert.equal(stateRaw(partial), beforePartial)

  // 4. 存檔被改過：整輪停，總表一個 byte 都不變
  connections = 0
  const tampered = jp31Fixture(t)
  seedLastGood(tampered, Object.values(JP31_ITEMS))
  const recPath = path.join(tampered, 'data/rss-last-good/last-good.json')
  const rec = JSON.parse(fs.readFileSync(recPath, 'utf8'))
  rec.sha256 = '0'.repeat(64)
  fs.writeFileSync(recPath, JSON.stringify(rec))
  const beforeTampered = stateRaw(tampered)
  result = await runAsync(tampered)
  assert.equal(result.status, 1, result.stdout)
  assert.equal(connections, 1, `存檔被改時也只該連一次主機，實際連了 ${connections} 次`)
  assert.equal(stateRaw(tampered), beforeTampered)
})

test('JP-31：registry 尚未 published 的集數不查 RSS、不記 covered；deferred 與真停播週照舊擋', (t) => {
  let root = jp31Fixture(t, { unpublished: ['ep57'] })
  let before = stateRaw(root)
  let child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', writeRss(root, Object.values(JP31_ITEMS)), '--write')
  assert.equal(child.status, 1, child.stdout)
  assert.match(child.stderr, /ep57 無法自動結算：registry status=in_production.*未發布的集數不得記 covered/u)
  assert.equal(stateRaw(root), before)

  // 前一集是 deferred（本人記下的未完成）：不自動改寫。
  root = jp31Fixture(t)
  assert.equal(run(root, '--finalize', '--episode', 'ep51', '--outcome', 'deferred', '--reason', '主持人臨時停播', '--write').status, 0)
  before = stateRaw(root)
  child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', writeRss(root, Object.values(JP31_ITEMS)), '--write')
  assert.equal(child.status, 1, child.stdout)
  assert.match(child.stderr, /課表 W01（2026-09-09\(Wed\)）是 deferred（主持人臨時停播）/u)
  assert.equal(stateRaw(root), before)

  // registry 沒有那一週的週三集數（真的停播）：不猜是哪一集。
  root = jp31Fixture(t)
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  delete registry.episodes.ep55
  writeJson(registryPath, registry)
  before = stateRaw(root)
  child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', writeRss(root, Object.values(JP31_ITEMS)), '--write')
  assert.equal(child.status, 1, child.stdout)
  assert.match(child.stderr, /課表 W03（2026-09-23\(Wed\)）在 episode-registry\.json 找不到唯一的週三集數/u)
  assert.equal(stateRaw(root), before)
})

// ---- JP-32 併修 #233 agy minor：缺漏週不白抓 RSS、邊界分支補測 ----

function setRegistry(root, mutate) {
  const registryPath = path.join(root, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'))
  mutate(registry)
  writeJson(registryPath, registry)
}

test('JP-31（#233 minor）：前面有未結 deferred 週註定被擋時，直接擋、不去抓 RSS', (t) => {
  const root = jp31Fixture(t)
  assert.equal(run(root, '--finalize', '--episode', 'ep51', '--outcome', 'deferred', '--reason', '主持人臨時停播', '--write').status, 0)
  const before = stateRaw(root)
  // RSS 檔不存在：只要有去抓，就會出現「RSS 讀不到」。
  const child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', path.join(root, 'no-such-rss.xml'), '--write')
  assert.equal(child.status, 1, child.stdout)
  assert.match(child.stderr, /課表 W01（2026-09-09\(Wed\)）是 deferred（主持人臨時停播）/u)
  assert.match(child.stderr, /課表 W02（2026-09-16\(Wed\)）尚未 covered（missing/u)
  assert.doesNotMatch(child.stderr, /RSS 讀不到|自動結算未成立/u)
  assert.equal(stateRaw(root), before)
})

test('JP-31（#233 minor）：缺漏週遇 RSS 讀不到，同一輪只抓一次、其餘週次不逐集重抓', (t) => {
  const root = jp31Fixture(t)
  const finalized = run(root, '--finalize', '--episode', 'ep51', '--outcome', 'covered', '--rss-file', writeRss(root, Object.values(JP31_ITEMS)), '--write')
  assert.equal(finalized.status, 0, finalized.stderr)
  const before = stateRaw(root)
  const child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', path.join(root, 'no-such-rss.xml'), '--write')
  assert.equal(child.status, 1, child.stdout)
  // W02–W04 三週缺 entry；只對第一週（ep53）抓一次 RSS，讀不到就整輪停。
  assert.equal((child.stderr.match(/RSS 讀不到，無法證明已上架/gu) ?? []).length, 1, child.stderr)
  assert.match(child.stderr, /自動結算未成立：課表 W02（2026-09-16\(Wed\)）：ep53 無法自動結算：RSS 結果＝ep53 RSS 讀不到/u)
  assert.match(child.stderr, /RSS 讀不到，本輪不再對 W03、W04 逐集重抓/u)
  for (const label of ['W03（2026-09-23(Wed)）', 'W04（2026-09-30(Wed)）']) assert.ok(child.stderr.includes(`課表 ${label}尚未 covered`), label)
  assert.equal(stateRaw(root), before)
})

test('JP-31（#233 minor）：前一集 prepared 缺 input_refs 檔仍放行自動結算；本集自己的 prepared 缺檔照舊擋', (t) => {
  const root = jp31Fixture(t)
  const [ref] = state(root).episodes[0].input_refs
  assert.ok(ref?.path, '前一集 prepared 要有 input_refs')
  fs.rmSync(path.join(root, ref.path))
  const child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', writeRss(root, Object.values(JP31_ITEMS)), '--write')
  assert.equal(child.status, 0, `${child.stdout}\n${child.stderr}`)
  assert.match(child.stdout, /^AUTO_SETTLED INDUSTRY-MAP ep51 stage=covered/mu)
  assert.equal(state(root).episodes[0].stage, 'covered')
  assert.equal(run(root, '--status', '--episode', 'ep59').status, 0)

  // 同一個缺檔若是本集自己的 prepared（refresh），不在放寬範圍。
  const other = makeFixture()
  cleanup(t, other)
  createInputs(other)
  assert.equal(run(other, '--prepare', '--episode', 'ep51', '--write').status, 0)
  const [own] = state(other).episodes[0].input_refs
  fs.rmSync(path.join(other, own.path))
  const before = stateRaw(other)
  const same = run(other, '--prepare', '--episode', 'ep51', '--write')
  assert.equal(same.status, 1, same.stdout)
  assert.match(same.stderr, /episodes\[0\]\.input_refs\[0\].* 找不到 /u)
  assert.equal(stateRaw(other), before)
})

test('JP-31（#233 minor）：缺漏週對到的集數不在前後集之間就不插隊補寫，總表不動', (t) => {
  // 上界：W03 那天在 registry 對到 ep63（比本集 ep59 還後面）。
  let root = jp31Fixture(t)
  setRegistry(root, (registry) => {
    registry.episodes.ep63 = { ...registry.episodes.ep55, episode: 63, previous_published_episode: 'ep59' }
    delete registry.episodes.ep55
  })
  let before = stateRaw(root)
  let child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', writeRss(root, Object.values(JP31_ITEMS)), '--write')
  assert.equal(child.status, 1, child.stdout)
  assert.match(child.stderr, /自動結算未成立：課表 W03 對到 ep63，不在 ep53 與 ep59 之間；不插隊補寫，請人工確認/u)
  assert.doesNotMatch(child.stdout, /AUTO_SETTLED|PREPARED/u)
  assert.equal(stateRaw(root), before)

  // 下界：W04 那天對到 ep54（不比已補上的 ep55 新）。
  root = jp31Fixture(t)
  setRegistry(root, (registry) => {
    registry.episodes.ep54 = { ...registry.episodes.ep57, episode: 54, previous_published_episode: 'ep53' }
    registry.episodes.ep57.air_date = '2026-10-14'
  })
  before = stateRaw(root)
  child = run(root, '--prepare', '--episode', 'ep59', '--rss-file', writeRss(root, Object.values(JP31_ITEMS)), '--write')
  assert.equal(child.status, 1, child.stdout)
  assert.match(child.stderr, /自動結算未成立：課表 W04 對到 ep54，不在 ep55 與 ep59 之間；不插隊補寫，請人工確認/u)
  assert.equal(stateRaw(root), before)
})

test('JP-31 hostile：手寫 auto_settlement 掛在 prepared、時間對不上或觸發集不在後面時 status 全數 fail closed', (t) => {
  const root = jp31Fixture(t)
  assert.equal(run(root, '--prepare', '--episode', 'ep59', '--rss-file', writeRss(root, Object.values(JP31_ITEMS)), '--write').status, 0)
  const good = state(root)
  for (const [label, mutate, pattern] of [
    ['prepared 偷放', (value) => { value.episodes[4].auto_settlement = { ...value.episodes[0].auto_settlement } }, /只能出現在帶 RSS 上架證明的 covered/u],
    ['settled_at 不等於 checked_at', (value) => { value.episodes[0].auto_settlement.settled_at = '2026-10-01T00:00:00.000Z' }, /settled_at 必須等於/u],
    ['method 換掉', (value) => { value.episodes[0].auto_settlement.method = 'manual' }, /method 必須是 rss_publication_proof/u],
    ['觸發集不在後面', (value) => { value.episodes[1].auto_settlement.trigger_episode = 'ep51' }, /trigger_episode 必須是之後的/u],
    ['多出欄位', (value) => { value.episodes[0].auto_settlement.note = 'x' }, /多出欄位/u],
  ]) {
    const value = structuredClone(good)
    mutate(value)
    saveState(root, value)
    const child = run(root, '--status', '--episode', 'ep59')
    assert.equal(child.status, 1, `${label}\n${child.stdout}`)
    assert.match(child.stdout, pattern, label)
  }
})
