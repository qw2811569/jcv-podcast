import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import test from 'node:test'

import { checkFridayEvents } from './check-friday-events.mjs'
import {
  FRIDAY_EVENT_FILES,
  FridayEventPromotionError,
  promoteFridayEvents,
} from './promote-friday-events.mjs'

const [REVIEW_FILE, FORWARD_FILE] = FRIDAY_EVENT_FILES
const EVENT_ID = 'next-week-test-event'

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
}

function sha(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

function sources(asOf) {
  return [
    { kind: 'official', title: '官方結果', url: 'https://official.example/result', as_of: asOf },
    { kind: 'news', title: '第二源交叉核對', url: 'https://news.example/report', as_of: asOf },
  ]
}

// ep50 = 上一個 published Friday（canonical forward register 是本集 review 的 source）；
// ep52 = 本集 in_production Friday。跟 check-friday-events.test.mjs 的 next-Friday fixture 同構。
function makeFixture(t, { stageEvents = true } = {}) {
  const podcastDir = fs.mkdtempSync(path.join(os.tmpdir(), 'promote-friday-events-'))
  t.after(() => fs.rmSync(podcastDir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(podcastDir, 'tools'))
  fs.copyFileSync(path.join(import.meta.dirname, 'episode-types.json'), path.join(podcastDir, 'tools', 'episode-types.json'))
  writeJson(path.join(podcastDir, 'episode-registry.json'), {
    schema_version: 1,
    active_episode: 'ep52',
    episodes: {
      ep50: { episode: 50, air_date: '2026-08-28', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep49', status: 'published', exception: null },
      ep51: { episode: 51, air_date: '2026-09-02', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep50', status: 'published', exception: null },
      ep52: { episode: 52, air_date: '2026-09-04', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep51', status: 'in_production', exception: null },
    },
  })
  const sourceFile = path.join(podcastDir, 'ep50', FORWARD_FILE)
  const priorStance = '這件事若超過市場預期，資金才會往下一層受惠者移動。'
  writeJson(sourceFile, {
    schema_version: 'friday-event-forward/v1',
    episode: 'ep50',
    air_date: '2026-08-28',
    status: 'recording_ready',
    events: [{
      event_id: EVENT_ID,
      stance: priorStance,
      linked_call_id: 'call-next-week-test',
      date: '2026-08-31',
      source: sources('2026-08-28'),
      checkpoint: '2026-08-31',
      broadcast: true,
    }],
  })
  const episodeDir = path.join(podcastDir, 'ep52')
  const stagedDir = path.join(episodeDir, 'cowork', 'staged')
  fs.mkdirSync(stagedDir, { recursive: true })
  fs.writeFileSync(path.join(stagedDir, 'research-pack.md'), '# 研究包\n')
  const review = {
    schema_version: 'friday-event-review/v3',
    episode: 'ep52',
    air_date: '2026-09-04',
    status: 'recording_ready',
    source_register: { path: `ep50/${FORWARD_FILE}`, sha256: sha(sourceFile) },
    events: [{
      event_id: EVENT_ID,
      source_event_id: EVENT_ID,
      outcome: '兌現',
      stance: '維持',
      linked_call_id: 'call-next-week-test',
      date: '2026-08-31',
      prior_view: priorStance,
      observed_result: '事件公布後，官方結果已經超過原先設定的市場門檻。',
      taiwan_market_implication: '台股資金因此往下一層受惠者移動，主角排序已改變。',
      updated_view: '這題先不改答案，下一個驗證點是受惠公司的營收表現能否續增。',
      source: sources('2026-09-04'),
      checkpoint: '2026-09-04',
      broadcast: true,
    }],
  }
  const forward = {
    schema_version: 'friday-event-forward/v1',
    episode: 'ep52',
    air_date: '2026-09-04',
    status: 'recording_ready',
    events: [{
      event_id: 'tsmc-august-sales-test',
      stance: '八月營收若低於七月，先降低先進製程向設備擴散的預期。',
      linked_call_id: null,
      date: '2026-09-10',
      source: sources('2026-09-04'),
      checkpoint: '2026-09-10',
      broadcast: true,
    }],
  }
  if (stageEvents) {
    writeJson(path.join(stagedDir, REVIEW_FILE), review)
    writeJson(path.join(stagedDir, FORWARD_FILE), forward)
  }
  return { podcastDir, episodeDir, stagedDir, sourceFile, review, forward }
}

function canonicalPath(fx, name) {
  return path.join(fx.episodeDir, name)
}

function stagedPath(fx, name) {
  return path.join(fx.stagedDir, name)
}

function episodeEntries(fx) {
  return fs.readdirSync(fx.episodeDir).sort()
}

function assertNothingPromoted(fx) {
  for (const name of FRIDAY_EVENT_FILES) assert.equal(fs.existsSync(canonicalPath(fx, name)), false, `${name} 不該被寫出`)
  assert.deepEqual(episodeEntries(fx).filter((name) => name.includes('.promote-')), [], '不得殘留 temp 檔')
}

function expectBlocked(fx, pattern, options = {}) {
  assert.throws(
    () => promoteFridayEvents({ podcastDir: fx.podcastDir, episodeArg: 'ep52', write: true, ...options }),
    (error) => error instanceof FridayEventPromotionError && pattern.test(error.message),
  )
}

test('missing：staged 與 canonical 都缺，BLOCK 且不憑空生成', (t) => {
  const fx = makeFixture(t, { stageEvents: false })
  expectBlocked(fx, /缺 ep52\/cowork\/staged\/event-review-verdicts\.json、event-forward-register\.json.*不憑空生成/su)
  assertNothingPromoted(fx)
})

test('missing：staged 只交一半也 BLOCK', (t) => {
  const fx = makeFixture(t)
  fs.rmSync(stagedPath(fx, FORWARD_FILE))
  expectBlocked(fx, /staged 只有一半（event-review-verdicts\.json）/u)
  assertNothingPromoted(fx)
})

test('wrong source：source_register SHA drift 或 path 換檔都 BLOCK，且不寫 canonical', (t) => {
  const fx = makeFixture(t)
  const drifted = { ...fx.review, source_register: { ...fx.review.source_register, sha256: 'a'.repeat(64) } }
  writeJson(stagedPath(fx, REVIEW_FILE), drifted)
  expectBlocked(fx, /staged 內容不過驗.*source_register\.sha256 drift/su)
  assertNothingPromoted(fx)

  // 換成任意 repo 內 path（bytes 相同）也不算綁定上一個 Friday
  const copy = path.join(fx.podcastDir, 'ep51', FORWARD_FILE)
  fs.mkdirSync(path.dirname(copy), { recursive: true })
  fs.copyFileSync(fx.sourceFile, copy)
  writeJson(stagedPath(fx, REVIEW_FILE), { ...fx.review, source_register: { path: `ep51/${FORWARD_FILE}`, sha256: sha(copy) } })
  expectBlocked(fx, /source_register\.path 必須綁定上一個 Friday canonical register：ep50\/event-forward-register\.json/u)
  assertNothingPromoted(fx)
})

test('wrong source：上一個 Friday register 事後被改（stale source）就 BLOCK', (t) => {
  const fx = makeFixture(t)
  const prior = JSON.parse(fs.readFileSync(fx.sourceFile, 'utf8'))
  prior.events[0].stance = '立場被事後改寫成另一句至少十個字的話。'
  writeJson(fx.sourceFile, prior)
  expectBlocked(fx, /source_register\.sha256 drift/u)
  assertNothingPromoted(fx)
})

test('wrong content：schema／identity／日期／雙證錯誤全部沿用 check-friday-events 規則', (t) => {
  const fx = makeFixture(t)
  const cases = [
    [{ ...fx.review, episode: 'ep54' }, /event-review-verdicts\.json\.episode 必須是 ep52/u],
    [{ ...fx.review, status: 'authoring' }, /status 必須是 recording_ready/u],
    [{ ...fx.review, events: [{ ...fx.review.events[0], prior_view: '被改寫的事前立場，跟 source stance 不同。' }] }, /prior_view 必須 exact carry source event\.stance/u],
    [{ ...fx.review, events: [{ ...fx.review.events[0], date: '2026-09-01' }] }, /date 必須沿用 source event date 2026-08-31/u],
    [{ ...fx.review, events: [{ ...fx.review.events[0], source: sources('2026-09-04').slice(0, 1) }] }, /至少要有官方／第二源兩筆/u],
    [{ ...fx.review, events: [] }, /prior event roster 不相等/u],
  ]
  for (const [staged, pattern] of cases) {
    writeJson(stagedPath(fx, REVIEW_FILE), staged)
    expectBlocked(fx, pattern)
    assertNothingPromoted(fx)
  }
  writeJson(stagedPath(fx, REVIEW_FILE), fx.review)
  writeJson(stagedPath(fx, FORWARD_FILE), { ...fx.forward, events: [{ ...fx.forward.events[0], date: '2026-09-04' }] })
  expectBlocked(fx, /forward\.events\[0\]\.date 必須晚於 2026-09-04/u)
  assertNothingPromoted(fx)
})

test('valid：整對升格、bytes exact 等於 staged、staged 不動，最終 checker 加 draft 後 PASS', (t) => {
  const fx = makeFixture(t)
  const stagedBytes = Object.fromEntries(FRIDAY_EVENT_FILES.map((name) => [name, fs.readFileSync(stagedPath(fx, name))]))
  let effects = 0
  const result = promoteFridayEvents({ podcastDir: fx.podcastDir, episodeArg: 'ep52', write: true,
    sourceEffect: effect => { effects += 1; return effect() } })
  assert.equal(effects, 1)
  assert.equal(result.status, 'PASS')
  assert.equal(result.state, 'promoted')
  assert.deepEqual(result.written, FRIDAY_EVENT_FILES.map((name) => `ep52/${name}`))
  for (const name of FRIDAY_EVENT_FILES) {
    assert.deepEqual(fs.readFileSync(canonicalPath(fx, name)), stagedBytes[name])
    assert.deepEqual(fs.readFileSync(stagedPath(fx, name)), stagedBytes[name])
    assert.equal(fs.lstatSync(canonicalPath(fx, name)).isFile(), true)
    assert.equal(result.sha256[name], sha(stagedPath(fx, name)))
  }
  assert.deepEqual(episodeEntries(fx).filter((name) => name.includes('.promote-')), [])

  // 升格只驗內容；口播對齊仍是 recording-ready 那一關的事，缺 draft.md 照樣 BLOCK
  const withoutDraft = checkFridayEvents({ episodeArg: 'ep52', podcastDir: fx.podcastDir })
  assert.equal(withoutDraft.status, 'BLOCKED')
  assert.match(withoutDraft.issues.join('\n'), /缺 draft\.md/u)
  const event = fx.review.events[0]
  const copy = ['prior_view', 'observed_result', 'taiwan_market_implication', 'updated_view'].map((field) => event[field]).join('\n')
  fs.writeFileSync(
    path.join(fx.episodeDir, 'draft.md'),
    `# 第一段｜大盤週報\n市場劇本。\n# 第二段｜開獎\n<!-- event-review:${EVENT_ID} -->\n${copy}\n<!-- event-forward:tsmc-august-sales-test -->\n下週事件的事前立場、驗證點與反證條件。\n# 第三段｜持倉\n持倉。\n`,
  )
  const withDraft = checkFridayEvents({ episodeArg: 'ep52', podcastDir: fx.podcastDir })
  assert.equal(withDraft.status, 'PASS', withDraft.issues.join('\n'))
})

test('研究完整但本週不選播的事件仍可升格，口播不必塞進開獎段', (t) => {
  const fx = makeFixture(t)
  fx.review.events[0].broadcast = false
  writeJson(stagedPath(fx, REVIEW_FILE), fx.review)
  const promotion = promoteFridayEvents({ podcastDir: fx.podcastDir, episodeArg: 'ep52', write: true })
  assert.equal(promotion.status, 'PASS')
  fs.writeFileSync(path.join(fx.episodeDir, 'draft.md'),
    '# 第一段｜大盤週報\n市場劇本。\n# 第二段｜開獎\n本週沒有改變主線的新結果。\n<!-- event-forward:tsmc-august-sales-test -->\n下週事件的事前立場、驗證點與反證條件。\n# 第三段｜持倉\n持倉。\n')
  const check = checkFridayEvents({ episodeArg: 'ep52', podcastDir: fx.podcastDir })
  assert.equal(check.status, 'PASS', check.issues.join('\n'))
})

test('沒 --write 只驗不寫', (t) => {
  const fx = makeFixture(t)
  const result = promoteFridayEvents({ podcastDir: fx.podcastDir, episodeArg: 'ep52', write: false })
  assert.equal(result.state, 'would_promote')
  assertNothingPromoted(fx)
})

test('idempotent：同版重跑不再 link、不改 canonical', (t) => {
  const fx = makeFixture(t)
  promoteFridayEvents({ podcastDir: fx.podcastDir, episodeArg: 'ep52', write: true })
  const before = Object.fromEntries(FRIDAY_EVENT_FILES.map((name) => [name, {
    bytes: fs.readFileSync(canonicalPath(fx, name)),
    stat: fs.statSync(canonicalPath(fx, name)),
  }]))
  let linkCalls = 0
  for (let index = 0; index < 2; index += 1) {
    const result = promoteFridayEvents({
      podcastDir: fx.podcastDir, episodeArg: 'ep52', write: true, link: () => { linkCalls += 1; throw new Error('不該再寫') },
    })
    assert.equal(result.state, 'idempotent')
  }
  assert.equal(linkCalls, 0)
  for (const name of FRIDAY_EVENT_FILES) {
    assert.deepEqual(fs.readFileSync(canonicalPath(fx, name)), before[name].bytes)
    assert.equal(fs.statSync(canonicalPath(fx, name)).ino, before[name].stat.ino)
    assert.equal(fs.statSync(canonicalPath(fx, name)).mtimeMs, before[name].stat.mtimeMs)
  }
})

test('conflict：canonical 已存在且與 staged 不同，BLOCK 且 canonical bytes 不動', (t) => {
  const fx = makeFixture(t)
  promoteFridayEvents({ podcastDir: fx.podcastDir, episodeArg: 'ep52', write: true })
  const canonicalBytes = fs.readFileSync(canonicalPath(fx, FORWARD_FILE))
  writeJson(stagedPath(fx, FORWARD_FILE), { ...fx.forward, events: [] })
  expectBlocked(fx, /canonical 與 staged 內容不同（event-forward-register\.json），不覆寫既有 canonical/u)
  assert.deepEqual(fs.readFileSync(canonicalPath(fx, FORWARD_FILE)), canonicalBytes)
  assert.deepEqual(episodeEntries(fx).filter((name) => name.includes('.promote-')), [])
})

test('conflict：canonical 只有一半時不補另一半也不覆寫', (t) => {
  const fx = makeFixture(t)
  fs.copyFileSync(stagedPath(fx, REVIEW_FILE), canonicalPath(fx, REVIEW_FILE))
  expectBlocked(fx, /canonical pair 不完整（只有 event-review-verdicts\.json）/u)
  assert.equal(fs.existsSync(canonicalPath(fx, FORWARD_FILE)), false)
})

test('canonical_kept：root 手寫的合法 canonical 沒 staged 也直接沿用（EP54 現況）', (t) => {
  const fx = makeFixture(t, { stageEvents: false })
  writeJson(canonicalPath(fx, REVIEW_FILE), fx.review)
  writeJson(canonicalPath(fx, FORWARD_FILE), fx.forward)
  const bytes = Object.fromEntries(FRIDAY_EVENT_FILES.map((name) => [name, fs.readFileSync(canonicalPath(fx, name))]))
  const result = promoteFridayEvents({
    podcastDir: fx.podcastDir, episodeArg: 'ep52', write: true, link: () => { throw new Error('不該寫') },
  })
  assert.equal(result.state, 'canonical_kept')
  for (const name of FRIDAY_EVENT_FILES) assert.deepEqual(fs.readFileSync(canonicalPath(fx, name)), bytes[name])
})

test('canonical 存在但不過驗：不覆寫、不放行給 builder 綁', (t) => {
  const fx = makeFixture(t, { stageEvents: false })
  writeJson(canonicalPath(fx, REVIEW_FILE), { ...fx.review, status: 'authoring' })
  writeJson(canonicalPath(fx, FORWARD_FILE), fx.forward)
  expectBlocked(fx, /canonical 內容不過驗.*status 必須是 recording_ready/su)
  assert.equal(JSON.parse(fs.readFileSync(canonicalPath(fx, REVIEW_FILE), 'utf8')).status, 'authoring')
})

test('已發布或已錄音綁定的集數不升格', (t) => {
  const fx = makeFixture(t)
  const registryFile = path.join(fx.podcastDir, 'episode-registry.json')
  const registry = JSON.parse(fs.readFileSync(registryFile, 'utf8'))
  registry.episodes.ep52.status = 'published'
  writeJson(registryFile, registry)
  expectBlocked(fx, /status=published，已錄／已發布集不升格/u)
  assertNothingPromoted(fx)

  registry.episodes.ep52.status = 'in_production'
  writeJson(registryFile, registry)
  writeJson(path.join(fx.episodeDir, 'recording-binding.json'), { bound: true })
  expectBlocked(fx, /已有 recording-binding\.json/u)
  assertNothingPromoted(fx)
})

test('unsafe path：staged 是 symlink、非 Friday 集都 BLOCK', (t) => {
  const fx = makeFixture(t)
  const outside = path.join(fx.podcastDir, '..', `outside-${path.basename(fx.podcastDir)}.json`)
  fs.copyFileSync(stagedPath(fx, REVIEW_FILE), outside)
  t.after(() => fs.rmSync(outside, { force: true }))
  fs.rmSync(stagedPath(fx, REVIEW_FILE))
  fs.symlinkSync(outside, stagedPath(fx, REVIEW_FILE))
  expectBlocked(fx, /staged 不接受 symlink：ep52\/cowork\/staged\/event-review-verdicts\.json/u)
  assertNothingPromoted(fx)

  assert.throws(
    () => promoteFridayEvents({ podcastDir: fx.podcastDir, episodeArg: 'ep51', write: true }),
    /ep51 不是 Friday 集型/u,
  )
})

test('rollback：第二個 link 失敗時第一個 canonical 被拆掉、temp 不殘留', (t) => {
  const fx = makeFixture(t)
  let calls = 0
  expectBlocked(fx, /canonical 寫入失敗，已回滾 1 個檔：disk full/u, {
    link: (from, to) => {
      calls += 1
      if (calls === 2) throw new Error('disk full')
      fs.linkSync(from, to)
    },
  })
  assert.equal(calls, 2)
  assertNothingPromoted(fx)
})

test('CLI：真 spawn 帶 --write 升格並印 PASS；缺 staged 印 BLOCKED exit 1；壞參數 exit 2', (t) => {
  const fx = makeFixture(t)
  const tool = path.join(import.meta.dirname, 'promote-friday-events.mjs')
  const run = (...args) => spawnSync(process.execPath, [tool, ...args], { encoding: 'utf8' })
  const ok = run('--episode', 'ep52', '--write', '--podcast-dir', fx.podcastDir)
  assert.equal(ok.status, 0, ok.stderr)
  assert.match(ok.stdout, /^FRIDAY_EVENTS_PROMOTE_PASS ep52 state=promoted files=ep52\/event-review-verdicts\.json,ep52\/event-forward-register\.json$/mu)
  const again = run('--episode', 'ep52', '--write', '--podcast-dir', fx.podcastDir)
  assert.match(again.stdout, /state=idempotent/u)

  const empty = makeFixture(t, { stageEvents: false })
  const blocked = run('--episode', 'ep52', '--write', '--podcast-dir', empty.podcastDir)
  assert.equal(blocked.status, 1)
  assert.match(blocked.stderr, /^FRIDAY_EVENTS_PROMOTE_BLOCKED 缺 ep52\/cowork\/staged/mu)
  assertNothingPromoted(empty)

  const usage = run('--episode', 'ep52', '--bogus', '--podcast-dir', fx.podcastDir)
  assert.equal(usage.status, 2)
  assert.match(usage.stderr, /未知參數：--bogus/u)
})

// bug45：使用現有 TWSE 原始 fixture，不另造 holiday 表。
function checkpointFixture(t) {
  const f = makeFixture(t)
  const map = { '2026-08-28': '2026-10-16', '2026-08-31': '2026-10-19', '2026-09-02': '2026-10-21', '2026-09-04': '2026-10-23', '2026-09-10': '2026-10-26' }
  for (const relative of ['episode-registry.json', 'ep50/event-forward-register.json', 'ep52/cowork/staged/event-review-verdicts.json', 'ep52/cowork/staged/event-forward-register.json']) {
    const file = path.join(f.podcastDir, relative)
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/2026-\d{2}-\d{2}/gu, x => map[x] ?? x))
  }
  f.review = JSON.parse(fs.readFileSync(stagedPath(f, REVIEW_FILE)))
  f.forward = JSON.parse(fs.readFileSync(stagedPath(f, FORWARD_FILE)))
  f.review.source_register.sha256 = sha(f.sourceFile)
  f.review.events[0].updated_view = '2026-10-23(Fri) 收盤觀察台股供應商股價是否續強。'
  f.forward.events[0].stance = '2026-10-26(Mon) 收盤觀察台股股價是否續強。'
  writeJson(stagedPath(f, REVIEW_FILE), f.review)
  writeJson(stagedPath(f, FORWARD_FILE), f.forward)
  fs.copyFileSync(path.join(import.meta.dirname, 'fixtures/research-mainline/twse-holiday-schedule-2026.json'), path.join(f.episodeDir, 'research-mainline-trading-calendar-2026-10-23.json'))
  return f
}

test('bug45 RED：2026-10-26(Mon) 休市先 BLOCK，回傳 2026-10-27(Tue) 候選且 staged 不動', t => {
  const f = checkpointFixture(t)
  const before = fs.readFileSync(stagedPath(f, FORWARD_FILE))
  expectBlocked(f, /2026-10-26\(Mon\).*2026-10-27\(Tue\)/su)
  assertNothingPromoted(f)
  assert.ok(fs.readFileSync(stagedPath(f, FORWARD_FILE)).equals(before))
})

for (const stance of [
  'PMI於2026-10-26(Mon)公布，收盤觀察台股股價。',
  '2026-10-26(Mon) 財報公布後觀察外資買賣超。',
  '2026-10-23(Fri) 公布；兩週後收盤觀察股價。',
  '2026-10-23(Fri) 公布；過兩天觀察股價。',
  '2026-10-23(Fri) 公布；週末後觀察股價。',
  '2026-10-23(Fri) 公布；10.26收盤觀察股價。',
  '2026-10-23(Fri) 公布；10月底觀察股價。',
]) {
  test(`bug45 RED：混寫或相對日期不得漏驗 ${stance}`, t => {
    const f = checkpointFixture(t)
    f.forward.events[0].stance = stance
    writeJson(stagedPath(f, FORWARD_FILE), f.forward)
    expectBlocked(f, /checkpoint/u)
    assertNothingPromoted(f)
  })
}


test('bug45 全流程：真 producer brief → authorContext → staged → promoter → canonical → final checker', async t => {
  const tools = import.meta.dirname
  const fixtureModule = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-brief-helpers-'))
  t.after(() => fs.rmSync(fixtureModule, { recursive: true, force: true }))
  const source = fs.readFileSync(path.join(tools, 'build-cowork-brief.test.mjs'), 'utf8')
  const testImport = "import test from 'node:test'"
  assert.equal(source.split(testImport).length, 2)
  const helper = path.join(fixtureModule, 'helpers.mjs')
  fs.writeFileSync(helper, source.replace(testImport, 'const test = Object.assign(() => {}, { skip() {}, only() {}, todo() {} })')
    .replaceAll("from './", `from '${pathToFileURL(tools).href}/`)
    .replaceAll('import.meta.dirname', JSON.stringify(tools)) + '\nexport { makeFriFixture }\n')
  const { makeFriFixture } = await import(pathToFileURL(helper).href)
  const { buildCoworkBrief, writeCoworkBrief } = await import('./build-cowork-brief.mjs')
  const { checkCoworkBrief } = await import('./check-cowork-brief.mjs')
  const { authorContext } = await import('./lib/podcast-author-context.mjs')
  const producer = makeFriFixture(t)
  const f = makeFixture(t)
  const root = producer.root
  const registry = JSON.parse(fs.readFileSync(path.join(root, 'episode-registry.json')))
  registry.episodes.ep50 = JSON.parse(fs.readFileSync(path.join(f.podcastDir, 'episode-registry.json'))).episodes.ep50
  writeJson(path.join(root, 'episode-registry.json'), registry)
  fs.copyFileSync(f.sourceFile, path.join(root, 'ep50', FORWARD_FILE))
  for (const name of FRIDAY_EVENT_FILES) fs.unlinkSync(path.join(root, 'ep52', name))
  fs.copyFileSync(path.join(tools, 'fixtures/research-mainline/twse-holiday-schedule-2026.json'), path.join(root, 'ep52/research-mainline-trading-calendar-2026-09-04.json'))
  const options = { podcastDir: root, episodeArg: 'ep52', phase: 'research' }
  const brief = buildCoworkBrief(options)
  writeCoworkBrief({ podcastDir: root, brief })
  const context = authorContext(root, 'ep52', 'research')
  // 全新 brief 因同年原件啟 policy；歷史 fixture 的 air_date 不能讓觀察日期繞 gate。
  assert.equal(brief.air_date, '2026-09-04')
  assert.ok(context.contract.guardrails.source_policy.some(x => x.startsWith('checkpoint-policy/v1:')))
  assert.ok(context.contract.required_inputs.some(x => x.role === 'checkpoint_trading_calendar'))
  assert.ok(context.contract.guardrails.source_policy.some(x => x.includes('2026-10-26(Mon)')))
  assert.equal(checkCoworkBrief(options).ok, true)
  f.review.events[0].updated_view = '2026-09-04(Fri) 收盤觀察台股股價是否強於櫃買。'
  Object.assign(f.forward.events[0], { date: '2026-10-26', checkpoint: '2026-10-26', stance: '2026-10-26(Mon) 收盤觀察台股股價是否強於櫃買。' })
  const staged = name => path.join(root, 'ep52/cowork/staged', name)
  for (const [name, document] of [[REVIEW_FILE, f.review], [FORWARD_FILE, f.forward]]) writeJson(staged(name), document)
  const promote = () => promoteFridayEvents({ podcastDir: root, episodeArg: 'ep52', write: true })
  assert.throws(promote, error => error.checkpoint_normalization?.candidates[0].if_trading_observation === '2026-10-27')
  assert.equal(fs.existsSync(path.join(root, 'ep52', FORWARD_FILE)), false)
  f.forward.events[0].checkpoint = '2026-10-27'
  f.forward.events[0].stance = '2026-10-26(Mon) PMI公布；2026-10-27(Tue) 收盤觀察台股股價是否強於櫃買。'
  writeJson(staged(FORWARD_FILE), f.forward)
  const original = fs.readFileSync(staged(FORWARD_FILE))
  assert.equal(promote().state, 'promoted')
  const canonical = JSON.parse(fs.readFileSync(path.join(root, 'ep52', FORWARD_FILE)))
  assert.equal(canonical.events[0].date, '2026-10-26', '事件公布日保持原日')
  assert.equal(canonical.events[0].checkpoint, '2026-10-27')
  assert.equal(canonical.checkpoint_normalization.original_sha256, crypto.createHash('sha256').update(original).digest('hex'))
  assert.ok(original.equals(fs.readFileSync(staged(FORWARD_FILE))))
  assert.equal(promote().state, 'idempotent')
  const copy = ['prior_view', 'observed_result', 'taiwan_market_implication', 'updated_view'].map(key => f.review.events[0][key]).join('\n')
  fs.writeFileSync(path.join(root, 'ep52/draft.md'), `# 第一段｜大盤週報\n市場劇本。\n# 第二段｜開獎\n<!-- event-review:${EVENT_ID} -->\n${copy}\n<!-- event-forward:tsmc-august-sales-test -->\n${f.forward.events[0].stance}\n# 第三段｜持倉\n持倉。\n`)
  const checked = checkFridayEvents({ podcastDir: root, episodeArg: 'ep52' })
  assert.equal(checked.status, 'PASS', checked.issues.join('\n'))
  // 同份 canonical 在來源 SHA 漂移時必須被真 checker 擋住。
  fs.appendFileSync(path.join(root, 'ep52/research-mainline-trading-calendar-2026-09-04.json'), '\n')
  assert.equal(checkFridayEvents({ podcastDir: root, episodeArg: 'ep52' }).status, 'BLOCKED')
})


for (const [checkpoint, stance] of [
  ['2026-10-26', '2026-10-26(Mon) 恒生指數收盤觀察'],
  ['2026-10-27', '2026-10-27(Tue) NASDAQ收盤觀察'],
  ['2026-10-27', '台股半個月後收盤觀察'],
  ['2026-10-27', '台股隔週收盤驗證'],
  ['2026-10-27', '2026-10-27(Tue) 台股收盤後，次一個交易日再驗證'],
]) {
  test(`pre-review：真 Friday promoter 拒絕不明市場／相對日期且 canonical 不落地 ${stance}`, t => {
    const f = checkpointFixture(t)
    Object.assign(f.forward.events[0], { checkpoint, stance })
    writeJson(stagedPath(f, FORWARD_FILE), f.forward)
    const before = fs.readFileSync(stagedPath(f, FORWARD_FILE))
    assert.throws(() => promoteFridayEvents({ podcastDir: f.podcastDir, episodeArg: 'ep52', write: true }), error => {
      assert.equal(error.checkpoint_normalization, undefined, '不得把外國或日期不明交易送去 TWSE 順延')
      return error instanceof FridayEventPromotionError
    })
    assertNothingPromoted(f)
    assert.ok(fs.readFileSync(stagedPath(f, FORWARD_FILE)).equals(before))
  })
}

// bug45 R2：R1 真漏放轉成 persistent regression。
const r2Relative = ["下個交易日", "隔一個交易日", "補假後首個交易日", "該週最後一個TWSE交易日", "等三天", "第三天", "72小時後", "三個工作天後", "次週", "一週內", "連假後", "周末後", "隔三天", "半個月內", "三十六時"]
const r2Cross = ["台股與NASDAQ收盤比較", "台股與恒生指數收盤對照", "台股及SENSEX收盤比較", "台股和未知指數收盤比較", "台股/未命名市場收盤對照", "台股、DAX收盤比較", "台股對陌生市場收盤比較", "未知指數相對台股收盤強弱", "台股比較陌生標的收盤"]

for (const stance of [
  ...r2Relative.map(relative => `2026-10-28(Wed) 台股收盤後，${relative}再驗證外資是否回補`),
  ...r2Cross.flatMap(action => ['2026-10-26(Mon)', '2026-10-27(Tue)'].map(date => `${date} ${action}`)),
]) test(`R2 真 Friday promoter 不落地 ${stance}`, t => {
  const f = checkpointFixture(t), checkpoint = stance.slice(0, 10)
  Object.assign(f.forward.events[0], { date: checkpoint, checkpoint, stance })
  writeJson(stagedPath(f, FORWARD_FILE), f.forward)
  const before = fs.readFileSync(stagedPath(f, FORWARD_FILE))
  assert.throws(() => promoteFridayEvents({ podcastDir: f.podcastDir, episodeArg: 'ep52', write: true }), e => {
    assert.equal(e.checkpoint_normalization, undefined)
    return e instanceof FridayEventPromotionError
  })
  assertNothingPromoted(f)
  assert.ok(fs.readFileSync(stagedPath(f, FORWARD_FILE)).equals(before))
})

async function r2YearFixture(t) {
  const f = makeFixture(t)
  // 以 datetime 核過：2025-12-26(Fri) 上週五、2025-12-29(Mon) 事件日、2025-12-31(Wed)、2026-01-02(Fri) 本集、2026-01-05(Mon) 新 forward
  const map = { '2026-08-28': '2025-12-26', '2026-08-31': '2025-12-29', '2026-09-02': '2025-12-31', '2026-09-04': '2026-01-02', '2026-09-10': '2026-01-05' }
  for (const relative of ['episode-registry.json', 'ep50/event-forward-register.json', 'ep52/cowork/staged/event-review-verdicts.json', 'ep52/cowork/staged/event-forward-register.json']) {
    const file = path.join(f.podcastDir, relative)
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/2026-\d{2}-\d{2}/gu, x => map[x] ?? x))
  }
  const review = JSON.parse(fs.readFileSync(stagedPath(f, REVIEW_FILE)))
  const forward = JSON.parse(fs.readFileSync(stagedPath(f, FORWARD_FILE)))
  review.source_register.sha256 = sha(f.sourceFile)
  review.events[0].updated_view = '2026-01-02(Fri) 收盤觀察台股供應商股價是否續強。'
  forward.events[0].stance = '2026-01-05(Mon) 收盤觀察台股股價是否續強。'
  writeJson(stagedPath(f, REVIEW_FILE), review)
  writeJson(stagedPath(f, FORWARD_FILE), forward)
  const OFFICIAL = fs.readFileSync(path.join(import.meta.dirname, 'fixtures/research-mainline/twse-holiday-schedule-2026.json'))
  const rel = 'ep52/research-mainline-trading-calendar-2026-01-02.json'
  fs.writeFileSync(path.join(f.podcastDir, rel), OFFICIAL)
  const { loadCheckpointCalendar, CHECKPOINT_RULE } = await import('./lib/trading-checkpoint.mjs')
  const { ref } = loadCheckpointCalendar({ podcastDir: f.podcastDir, episodeArg: 'ep52', airDate: '2026-01-02' })
  writeJson(path.join(f.podcastDir, 'ep52/cowork/brief.research.json'), { guardrails: { source_policy: [CHECKPOINT_RULE, `checkpoint CALENDAR 原件：${JSON.stringify(ref)}；原件`] }, required_inputs: [{ role: 'checkpoint_trading_calendar', path: ref.path, sha256: ref.sha256 }] })
  return { ...f, review, forward }
}
for (const variant of ['calendar-date', 'calendar-text', 'cross-year-trading', 'date-drift', 'source-sha', 'linked-call']) {
  test(`R2 year-boundary 真 review promoter/checker ${variant}`, async t => {
    const f = await r2YearFixture(t)
    if (variant === 'calendar-text') Object.assign(f.review.events[0], { checkpoint: '2025-12-29', updated_view: '2025-12-29(Mon) 美國PMI公布' })
    if (variant === 'cross-year-trading') Object.assign(f.review.events[0], { checkpoint: '2025-12-29', updated_view: '2025-12-29(Mon) 台股收盤觀察' })
    if (variant === 'date-drift') f.review.events[0].date = '2025-12-30'
    if (variant === 'source-sha') f.review.source_register.sha256 = 'f'.repeat(64)
    if (variant === 'linked-call') f.review.events[0].linked_call_id = 'different-call'
    writeJson(stagedPath(f, REVIEW_FILE), f.review)
    if (!['calendar-date', 'calendar-text'].includes(variant)) {
      assert.throws(() => promoteFridayEvents({ podcastDir: f.podcastDir, episodeArg: 'ep52', write: true }))
      assertNothingPromoted(f)
      // 模擬舊 canonical 的合法 SHA/provenance；consumer 仍須拒絕其交易日期或來源契約。
      const { loadCheckpointCalendar } = await import('./lib/trading-checkpoint.mjs')
      const { ref } = loadCheckpointCalendar({ podcastDir: f.podcastDir, episodeArg: 'ep52', airDate: '2026-01-02' })
      const withProof = document => {
        const raw = fs.readFileSync(stagedPath(f, document.schema_version === 'friday-event-review/v3' ? REVIEW_FILE : FORWARD_FILE))
        return { ...document, checkpoint_normalization: { schema_version: 'trading-checkpoint-normalization/v1', original_sha256: crypto.createHash('sha256').update(raw).digest('hex'), original_base64: raw.toString('base64'), calendar: ref, changes: [] } }
      }
      const { inspectFridayEventDocuments } = await import('./check-friday-events.mjs')
      const { loadEpisodeContract } = await import('./lib/episode-contract.mjs')
      const issues = inspectFridayEventDocuments({ review: withProof(f.review), forward: withProof(f.forward), contract: loadEpisodeContract({ podcastDir: f.podcastDir, episodeArg: 'ep52' }), podcastDir: f.podcastDir, draft: null })
      const expected = { 'cross-year-trading': /只涵蓋 2026/u, 'date-drift': /沿用 source event date/u, 'source-sha': /source_register.sha256 drift/u, 'linked-call': /linked_call_id/u }[variant]
      assert.ok(issues.some(issue => expected.test(issue)), issues.join('\n'))
      return
    }
    const original = fs.readFileSync(stagedPath(f, REVIEW_FILE))
    assert.equal(promoteFridayEvents({ podcastDir: f.podcastDir, episodeArg: 'ep52', write: true }).state, 'promoted')
    const review = JSON.parse(fs.readFileSync(canonicalPath(f, REVIEW_FILE)))
    const { checkpoint_normalization: proof, ...business } = review
    assert.deepEqual(business, f.review)
    assert.ok(Buffer.from(proof.original_base64, 'base64').equals(original))
    assert.equal(proof.original_sha256, sha(stagedPath(f, REVIEW_FILE)))
    assert.ok(fs.readFileSync(stagedPath(f, REVIEW_FILE)).equals(original))
    const { inspectFridayEventDocuments } = await import('./check-friday-events.mjs')
    const { loadEpisodeContract } = await import('./lib/episode-contract.mjs')
    const contract = loadEpisodeContract({ podcastDir: f.podcastDir, episodeArg: 'ep52' })
    const forward = JSON.parse(fs.readFileSync(canonicalPath(f, FORWARD_FILE)))
    assert.deepEqual(inspectFridayEventDocuments({ review, forward, contract, podcastDir: f.podcastDir, draft: null }), [])
    assert.equal(promoteFridayEvents({ podcastDir: f.podcastDir, episodeArg: 'ep52', write: true }).state, 'idempotent')
    review.events[0].date = '2025-12-30'
    assert.ok(inspectFridayEventDocuments({ review, forward, contract, podcastDir: f.podcastDir, draft: null }).some(x => /沿用|drift/u.test(x)))
  })
}

// R3：R2 原件反例與有限台股契約正例，先 RED 再修。
const r3Rejected = [
  "2026-10-26(Mon) 台股收盤是否追隨那斯達克",
  "2026-10-27(Tue) 台股收盤是否追隨那斯達克",
  "2026-10-26(Mon) 台股收盤看恒生是否同步",
  "2026-10-27(Tue) 台股收盤看恒生是否同步",
  "2026-10-26(Mon) 觀察台股是否隨費半反彈",
  "2026-10-27(Tue) 觀察台股是否隨費半反彈",
  "2026-10-26(Mon) 台股收盤是否受費半拖累",
  "2026-10-27(Tue) 台股收盤是否受費半拖累",
  "2026-10-26(Mon) 觀察台股收盤後恒生期貨走勢",
  "2026-10-27(Tue) 觀察台股收盤後恒生期貨走勢",
  "2026-10-26(Mon) 台股收盤後觀察日經是否同步回檔",
  "2026-10-27(Tue) 台股收盤後觀察日經是否同步回檔",
  "2026-10-26(Mon) 驗證台股收盤是否連動韓股",
  "2026-10-27(Tue) 驗證台股收盤是否連動韓股",
  "2026-10-26(Mon) 台股收盤察看新星交易所波動",
  "2026-10-27(Tue) 台股收盤察看新星交易所波動",
  "2026-10-26(Mon) 台股收盤映照銀河行情",
  "2026-10-27(Tue) 台股收盤映照銀河行情",
  "2026-10-26(Mon) 台股收盤受陌生股市帶動",
  "2026-10-27(Tue) 台股收盤受陌生股市帶動",
  "2026-10-26(Mon) 台股收盤神秘中文對象脫鉤",
  "2026-10-27(Tue) 台股收盤神秘中文對象脫鉤",
  "2026-10-23(Fri) 台股收盤後明早再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，明早再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後今晨再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，今晨再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後明夜再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，明夜再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後年底再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，年底再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後季底再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，季底再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後光復節後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，光復節後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後節前再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，節前再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後節後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，節後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後T+2再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，T+2再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後T＋2再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，T＋2再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後隔夜再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，隔夜再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後下一季再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，下一季再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後下回再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，下回再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後稍後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，稍後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後待結算日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，待結算日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後下個交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，下個交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後隔一個交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，隔一個交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後補假後首個交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，補假後首個交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後該週最後一個TWSE交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，該週最後一個TWSE交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後等三天再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，等三天再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後第三天再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，第三天再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後72小時後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，72小時後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後三個工作天後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，三個工作天後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後次週再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，次週再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後一週內再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，一週內再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後連假後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，連假後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後周末後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，周末後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後隔三天再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，隔三天再驗證外資是否回補"
]
const r3Accepted = [
  "2026-10-27(Tue) 台股收盤驗證加權指數能否站上20日均線",
  "2026-10-27(Tue) 台股收盤驗證台積電能否站上月線",
  "2026-10-27(Tue) 台股收盤驗證台積電是否跌破5日線",
  "2026-10-27(Tue) 台股收盤觀察欣興與南電外資買賣超",
  "2026-10-27(Tue) 台股收盤的下一期對帳單",
  "2026-10-27(Tue) 台股收盤觀察第三季財報",
  "2026-10-27(Tue) 台股收盤觀察第1季財報",
  "2026-10-27(Tue) 台股收盤觀察Q3財報",
  "2026-10-27(Tue) 台股收盤比較EPS1.5元與毛利率10.2%",
  "2026-10-27(Tue) 台股收盤觀察台積電外資買賣超",
  "2026-10-27(Tue) 台股收盤驗證加權指數是否站穩月線",
  "2026-10-27(Tue) 台股收盤觀察台積電第三季財報後股價反應",
  "2026-10-27(Tue) 台股收盤觀察外資對台積電買賣超",
  "2026-10-27(Tue) 台股收盤比較CCL族群與大盤",
  "2026-10-27(Tue) 台股收盤觀察20日均線及法說後外資買賣超",
  "2026-10-27(Tue) 台股盤前盤後觀察外資買賣超",
  "2026-10-27(Tue) 台股開盤前觀察台積電",
  "2026-10-27(Tue) 台股收盤後觀察台積電季線與年線",
  "2026-10-27(Tue) 台股收盤觀察CCL族群外資是否續買",
  "2026-10-27(Tue) 台股收盤觀察AI族群外資是否續買",
  "2026-10-27(Tue) 台股收盤觀察PCB族群外資是否續買",
  "2026-10-27(Tue) 台股收盤觀察ABF族群外資是否續買",
  "2026-10-27(Tue) 台股收盤觀察CoWoS族群外資是否續買",
  "2026-10-27(Tue) 台股收盤比較第1季EPS1.5元與Q3毛利率10.2%",
  "2026-10-27(Tue) 台股收盤觀察法說會後外資買賣超",
  "2026-10-27(Tue) 台股收盤觀察財報後外資買賣超"
]
for (const text of r3Rejected) test(`R3 拒絕且無TWSE候選 ${text}`, async t => {
  const f = checkpointFixture(t)
  Object.assign(f.forward.events[0], { date: text.slice(0, 10), checkpoint: text.slice(0, 10), stance: text })
  writeJson(stagedPath(f, FORWARD_FILE), f.forward)
  const before = fs.readFileSync(stagedPath(f, FORWARD_FILE))
  assert.throws(() => promoteFridayEvents({ podcastDir: f.podcastDir, episodeArg: 'ep52', write: true }), error => {
    assert.equal(error.checkpoint_normalization, undefined)
    return error instanceof FridayEventPromotionError
  })
  assertNothingPromoted(f)
  assert.ok(fs.readFileSync(stagedPath(f, FORWARD_FILE)).equals(before))
})
for (const text of r3Accepted) test(`R3 合法保留exact bytes ${text}`, async t => {
  const f = checkpointFixture(t)
  Object.assign(f.forward.events[0], { date: text.slice(0, 10), checkpoint: text.slice(0, 10), stance: text })
  writeJson(stagedPath(f, FORWARD_FILE), f.forward)
  const before = fs.readFileSync(stagedPath(f, FORWARD_FILE))
  assert.equal(promoteFridayEvents({ podcastDir: f.podcastDir, episodeArg: 'ep52', write: true }).state, 'promoted')
  const canonical = JSON.parse(fs.readFileSync(canonicalPath(f, FORWARD_FILE)))
  const { checkpoint_normalization: proof, ...business } = canonical
  assert.deepEqual(business, f.forward)
  assert.ok(Buffer.from(proof.original_base64, 'base64').equals(before))
  assert.equal(proof.original_sha256, sha(stagedPath(f, FORWARD_FILE)))
  const { inspectFridayEventDocuments } = await import('./check-friday-events.mjs')
  const { loadEpisodeContract } = await import('./lib/episode-contract.mjs')
  assert.deepEqual(inspectFridayEventDocuments({ review: JSON.parse(fs.readFileSync(canonicalPath(f, REVIEW_FILE))), forward: canonical,
    contract: loadEpisodeContract({ podcastDir: f.podcastDir, episodeArg: 'ep52' }), podcastDir: f.podcastDir, draft: null }), [])
  assert.equal(promoteFridayEvents({ podcastDir: f.podcastDir, episodeArg: 'ep52', write: true }).state, 'idempotent')
})

// R3：沿R2真producer/authorContext fixture核整鏈，consumer重驗語意。
async function r3ProducerChain(t, { forwardDate, forwardCheckpoint, stance, reviewView }) {
  const tools = import.meta.dirname
  const fixtureModule = fs.mkdtempSync(path.join(os.tmpdir(), 'friday-brief-helpers-'))
  t.after(() => fs.rmSync(fixtureModule, { recursive: true, force: true }))
  const source = fs.readFileSync(path.join(tools, 'build-cowork-brief.test.mjs'), 'utf8')
  const testImport = "import test from 'node:test'"
  const helper = path.join(fixtureModule, 'helpers.mjs')
  fs.writeFileSync(helper, source.replace(testImport, 'const test = Object.assign(() => {}, { skip() {}, only() {}, todo() {} })')
    .replaceAll("from './", `from '${pathToFileURL(tools).href}/`)
    .replaceAll('import.meta.dirname', JSON.stringify(tools)) + '\nexport { makeFriFixture }\n')
  const { makeFriFixture } = await import(pathToFileURL(helper).href)
  const { buildCoworkBrief, writeCoworkBrief } = await import('./build-cowork-brief.mjs')
  const { checkCoworkBrief } = await import('./check-cowork-brief.mjs')
  const { authorContext } = await import('./lib/podcast-author-context.mjs')
  const producer = makeFriFixture(t)
  const f = makeFixture(t)
  const root = producer.root
  const registry = JSON.parse(fs.readFileSync(path.join(root, 'episode-registry.json')))
  registry.episodes.ep50 = JSON.parse(fs.readFileSync(path.join(f.podcastDir, 'episode-registry.json'))).episodes.ep50
  writeJson(path.join(root, 'episode-registry.json'), registry)
  fs.copyFileSync(f.sourceFile, path.join(root, 'ep50', FORWARD_FILE))
  for (const name of FRIDAY_EVENT_FILES) fs.unlinkSync(path.join(root, 'ep52', name))
  fs.copyFileSync(path.join(tools, 'fixtures/research-mainline/twse-holiday-schedule-2026.json'), path.join(root, 'ep52/research-mainline-trading-calendar-2026-09-04.json'))
  const options = { podcastDir: root, episodeArg: 'ep52', phase: 'research' }
  const brief = buildCoworkBrief(options)
  writeCoworkBrief({ podcastDir: root, brief })
  const context = authorContext(root, 'ep52', 'research')
  assert.ok(context.contract.guardrails.source_policy.some(x => x.startsWith('checkpoint-policy/v1:')))
  assert.equal(checkCoworkBrief(options).ok, true)
  f.review.events[0].updated_view = reviewView
  Object.assign(f.forward.events[0], { date: forwardDate, checkpoint: forwardCheckpoint, stance })
  const staged = name => path.join(root, 'ep52/cowork/staged', name)
  for (const [name, document] of [[REVIEW_FILE, f.review], [FORWARD_FILE, f.forward]]) writeJson(staged(name), document)
  const promote = () => promoteFridayEvents({ podcastDir: root, episodeArg: 'ep52', write: true })
  return { root, f, staged, promote }
}
function r3ChainConsumer(chain) {
  const { root, f } = chain
  const copy = ['prior_view', 'observed_result', 'taiwan_market_implication', 'updated_view'].map(key => f.review.events[0][key]).join('\n')
  fs.writeFileSync(path.join(root, 'ep52/draft.md'), `# 第一段｜大盤週報\n市場劇本。\n# 第二段｜開獎\n<!-- event-review:${EVENT_ID} -->\n${copy}\n<!-- event-forward:tsmc-august-sales-test -->\n${f.forward.events[0].stance}\n# 第三段｜持倉\n持倉。\n`)
  return checkFridayEvents({ podcastDir: root, episodeArg: 'ep52' })
}

for (const text of [
  ...['台股收盤是否追隨那斯達克', '台股收盤看恒生是否同步', '觀察台股是否隨費半反彈', '台股收盤是否受費半拖累', '觀察台股收盤後恒生期貨走勢', '台股收盤後觀察日經是否同步回檔', '驗證台股收盤是否連動韓股', '台股收盤映照未命名行情'].flatMap(action => ['2026-10-26(Mon)', '2026-10-27(Tue)'].map(date => `${date} ${action}`)),
  ...['光復節後', '明早', '年底', 'T+2'].map(relative => `2026-10-30(Fri) 台股收盤後${relative}再驗證外資是否回補`),
]) test(`R3 Friday全鏈promoter與consumer拒絕 ${text}`, async t => {
  const date = text.slice(0, 10)
  const chain = await r3ProducerChain(t, { forwardDate: date, forwardCheckpoint: date, stance: text,
    reviewView: '2026-09-04(Fri) 台股收盤觀察外資買賣超' })
  const original = fs.readFileSync(chain.staged(FORWARD_FILE))
  assert.throws(chain.promote, error => { assert.equal(error.checkpoint_normalization, undefined); return true })
  for (const name of FRIDAY_EVENT_FILES) assert.equal(fs.existsSync(path.join(chain.root, 'ep52', name)), false)
  assert.ok(fs.readFileSync(chain.staged(FORWARD_FILE)).equals(original))
  // 模擬R2已寫出的canonical：original/SHA/ref全部正確，consumer仍須重驗語意。
  const { normalizeCheckpointDocument, loadCheckpointCalendar } = await import('./lib/trading-checkpoint.mjs')
  const options = { podcastDir: chain.root, episodeArg: 'ep52', airDate: '2026-09-04' }
  const { ref } = loadCheckpointCalendar(options)
  fs.writeFileSync(path.join(chain.root, 'ep52', REVIEW_FILE), normalizeCheckpointDocument(fs.readFileSync(chain.staged(REVIEW_FILE)), { ...options, kind: 'events' }).bytes)
  writeJson(path.join(chain.root, 'ep52', FORWARD_FILE), { ...chain.f.forward, checkpoint_normalization: {
    schema_version: 'trading-checkpoint-normalization/v1', original_sha256: crypto.createHash('sha256').update(original).digest('hex'), original_base64: original.toString('base64'), calendar: ref, changes: [],
  } })
  const checked = r3ChainConsumer(chain)
  assert.equal(checked.status, 'BLOCKED')
  assert.ok(checked.issues.some(issue => /checkpoint.*(?:時間|市場)|每個日期|跨市場|未辨識/u.test(issue)), checked.issues.join('\n'))
})

test('R3 closure 成對事件檔語意全驗完才給TWSE候選', t => {
  const f = checkpointFixture(t)
  f.review.events[0].checkpoint = '2026-10-26'
  f.review.events[0].updated_view = '2026-10-26(Mon) 台股收盤觀察'
  f.forward.events[0].stance = '2026-10-26(Mon) 台股收盤追隨陌生交易所'
  writeJson(stagedPath(f, REVIEW_FILE), f.review)
  writeJson(stagedPath(f, FORWARD_FILE), f.forward)
  assert.throws(() => promoteFridayEvents({ podcastDir: f.podcastDir, episodeArg: 'ep52', write: true }), error => {
    assert.equal(error.checkpoint_normalization, undefined)
    return error instanceof FridayEventPromotionError
  })
  assertNothingPromoted(f)
})

for (const action of ['美國PMI公布帶動台股反彈', '費半成分股財報公布台股是否受拖累', '台積電公告27日線上法說會', '台積電公告下月線上法說會']) {
  for (const date of ['2026-10-26', '2026-10-27']) test(`bug5-r2 Friday producer/promoter/consumer rejects ${date} ${action}`, async t => {
    const { checkpointDateLabel, normalizeCheckpointDocument, loadCheckpointCalendar } = await import('./lib/trading-checkpoint.mjs')
    const text = `${checkpointDateLabel(date)} ${action}`
    const chain = await r3ProducerChain(t, { forwardDate: date, forwardCheckpoint: date, stance: text,
      reviewView: '2026-09-04(Fri) 台股收盤觀察外資買賣超' })
    const originals = FRIDAY_EVENT_FILES.map(name => fs.readFileSync(chain.staged(name)))
    assert.throws(chain.promote, error => { assert.equal(error.checkpoint_normalization, undefined); return true })
    FRIDAY_EVENT_FILES.forEach((name, i) => {
      assert.equal(fs.existsSync(path.join(chain.root, 'ep52', name)), false)
      assert.ok(fs.readFileSync(chain.staged(name)).equals(originals[i]))
    })
    const options = { podcastDir: chain.root, episodeArg: 'ep52', airDate: '2026-09-04' }
    const { ref } = loadCheckpointCalendar(options)
    fs.writeFileSync(path.join(chain.root, 'ep52', REVIEW_FILE), normalizeCheckpointDocument(originals[0], { ...options, kind: 'events' }).bytes)
    writeJson(path.join(chain.root, 'ep52', FORWARD_FILE), { ...chain.f.forward, checkpoint_normalization: {
      schema_version: 'trading-checkpoint-normalization/v1', original_sha256: crypto.createHash('sha256').update(originals[1]).digest('hex'),
      original_base64: originals[1].toString('base64'), calendar: ref, changes: [],
    } })
    const checked = r3ChainConsumer(chain)
    assert.equal(checked.status, 'BLOCKED', JSON.stringify(checked))
    assert.ok(checked.issues.some(issue => /checkpoint|calendar|日期/u.test(issue)), checked.issues.join('\n'))
  })
}
