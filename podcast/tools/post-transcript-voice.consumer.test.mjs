// 真 consumer：runPostTranscriptVoice → 真 producer → data/voice-lexicon-candidates/epN.json。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { runPostTranscriptVoice } from './lib/post-transcript-voice.mjs'

const base = '大家好，這次公司產品有甚麼變化需要我們一起來看。'
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-consumer-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'tools'))
  for (const n of ['voice-lexicon-candidates.py', 'voice-lexicon-attribution.py', 'script-vs-delivery.py'])
    fs.copyFileSync(path.join(import.meta.dirname, n), path.join(root, 'tools', n))
  const put = (rel, text) => { const p = path.join(root, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text) }
  return { root, put }
}
const read = (root, e) => JSON.parse(fs.readFileSync(path.join(root, `data/voice-lexicon-candidates/ep${e}.json`), 'utf8'))

test('consumer：合法 staged 經真 producer 寫成 READY 候選，來源受限且待 Cowork 審', t => {
  const { root, put } = fixture(t)
  put('ep1/draft.md', base + '各位好。'); put('ep1/ep1-逐字稿.md', base)
  for (const e of [2, 3]) {
    put(`ep${e}/cowork/staged/broadcast-script.md`, `# EP.${e}\n${base}各位好。`)
    put(`ep${e}/cowork/brief.writing.json`, JSON.stringify({ episode: `ep${e}`, output_contract: { staged_path: `ep${e}/cowork/staged/broadcast-script.md` } }))
    put(`ep${e}/ep${e}-逐字稿.md`, base)
  }
  const r = runPostTranscriptVoice({ podcastDir: root, episode: 'ep3' })
  assert.deepEqual(r, { ok: true, exit: 0, status: 'CANDIDATES_READY' })
  const j = read(root, 3)
  assert.equal(j.status, 'CANDIDATES_READY')
  assert.deepEqual(j.corpus.eligible_episodes, ['ep1', 'ep2', 'ep3'])
  const c = j.candidates.find(x => x.word === '各位好')
  assert.equal(c.kind, 'refusal_candidate')
  assert.equal(c.approval, 'pending')
  assert.equal(c.source_limited, true)
  assert.equal(j.maintenance.approval, 'pending_cowork_review')
  assert.equal(fs.existsSync(path.join(root, 'voice-lexicon-奎叔.md')), false)
})

test('consumer：producer 失敗或 exit0 卻沒寫檔，都覆蓋舊 READY 成 GAP', t => {
  const { root, put } = fixture(t)
  put('ep1/draft.md', base); put('ep1/ep1-逐字稿.md', base)
  assert.equal(runPostTranscriptVoice({ podcastDir: root, episode: 'ep1' }).status, 'CANDIDATES_READY')
  put('ep1/ep1-逐字稿.md', Buffer.from([0xff]))
  const failed = runPostTranscriptVoice({ podcastDir: root, episode: 'ep1' })
  assert.equal(failed.ok, false)
  assert.equal(read(root, 1).status, 'GAP')
  // exit 0 但不寫檔的 producer：舊 READY 不得被信任。
  put('ep1/ep1-逐字稿.md', base)
  assert.equal(runPostTranscriptVoice({ podcastDir: root, episode: 'ep1' }).status, 'CANDIDATES_READY')
  put('tools/voice-lexicon-candidates.py', 'import json, pathlib, sys\nraise SystemExit(0)\n')
  put('data/voice-lexicon-candidates/ep1.json', JSON.stringify({ schema: 'voice-lexicon-candidates/1', episode: 'ep9', status: 'CANDIDATES_READY', auto_promote: false }))
  const silent = runPostTranscriptVoice({ podcastDir: root, episode: 'ep1' })
  assert.deepEqual(silent, { ok: false, exit: 0, status: 'GAP' })
  assert.equal(read(root, 1).status, 'GAP')
  assert.equal(read(root, 1).episode, 'ep1')
})

// 假 python3：exit 0，FAKE_BODY 有值才寫本集候選檔；用來模擬「exit0 不寫」與錯形 producer，tools/*.py 不動。
function fakePython(t, body) {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-fake-py-'))
  t.after(() => fs.rmSync(bin, { recursive: true, force: true }))
  fs.writeFileSync(path.join(bin, 'python3'), '#!/bin/sh\n[ -n "${FAKE_BODY+x}" ] || exit 0\n' +
    'mkdir -p "$4/data/voice-lexicon-candidates" && printf "%s" "$FAKE_BODY" > "$4/data/voice-lexicon-candidates/$2.json"\n', { mode: 0o755 })
  const env = { PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_BODY: body }
  if (body === undefined) delete env.FAKE_BODY
  return env
}
function withEnv(env, fn) {
  const saved = { PATH: process.env.PATH, FAKE_BODY: process.env.FAKE_BODY }
  Object.assign(process.env, env)
  if (!('FAKE_BODY' in env)) delete process.env.FAKE_BODY
  try { return fn() } finally {
    process.env.PATH = saved.PATH
    if (saved.FAKE_BODY === undefined) delete process.env.FAKE_BODY; else process.env.FAKE_BODY = saved.FAKE_BODY
  }
}
const candPath = (root, e) => path.join(root, `data/voice-lexicon-candidates/ep${e}.json`)
function staged(t, eps = [1, 2, 3]) {
  const f = fixture(t)
  for (const e of eps) {
    if (e === 1) { f.put('ep1/draft.md', base + '各位好。'); f.put('ep1/ep1-逐字稿.md', base); continue }
    f.put(`ep${e}/cowork/staged/broadcast-script.md`, `# EP.${e}\n${base}各位好。`)
    f.put(`ep${e}/cowork/brief.writing.json`, JSON.stringify({ episode: `ep${e}`, output_contract: { staged_path: `ep${e}/cowork/staged/broadcast-script.md` } }))
    f.put(`ep${e}/ep${e}-逐字稿.md`, base)
  }
  const target = eps.at(-1)
  assert.equal(runPostTranscriptVoice({ podcastDir: f.root, episode: `ep${target}` }).status, 'CANDIDATES_READY')
  return { ...f, target, ready: fs.readFileSync(candPath(f.root, target), 'utf8') }
}
function expectGap(root, e, r, pattern) {
  assert.deepEqual(r, { ok: false, exit: 0, status: 'GAP' })
  const j = read(root, e)
  assert.equal(j.status, 'GAP')
  assert.equal(j.episode, `ep${e}`)
  assert.equal(j.auto_promote, false)
  assert.deepEqual(j.candidates, [])
  if (pattern) assert.match(j.error, pattern)
}

test('consumer：相同 bytes 重跑冪等；exit0 不寫但所有來源指紋相符才可保留 READY', t => {
  const { root, target, ready } = staged(t)
  assert.deepEqual(runPostTranscriptVoice({ podcastDir: root, episode: 'ep3' }), { ok: true, exit: 0, status: 'CANDIDATES_READY' })
  assert.equal(fs.readFileSync(candPath(root, target), 'utf8'), ready, '真 producer 同 bytes 重跑應逐 byte 相同')
  const r = withEnv(fakePython(t), () => runPostTranscriptVoice({ podcastDir: root, episode: 'ep3' }))
  assert.deepEqual(r, { ok: true, exit: 0, status: 'CANDIDATES_READY' })
  assert.equal(fs.readFileSync(candPath(root, target), 'utf8'), ready)
})

test('consumer：同集 READY 後 current 來源變了，exit0 不寫的 producer 不得留舊 READY', async t => {
  const cases = [
    ['本集逐字稿改了', ({ put }) => put('ep3/ep3-逐字稿.md', base + '補一句。'), /ep3\/ep3-逐字稿\.md/],
    ['別集 staged 稿改了', ({ put }) => put('ep2/cowork/staged/broadcast-script.md', '# EP.2\n改稿。'), /ep2\/cowork\/staged/],
    ['brief 改了', ({ put }) => put('ep3/cowork/brief.writing.json', '{}'), /brief\.writing\.json/],
    ['新增廣告 metadata', ({ put }) => put('ep2/published-audio-source.json', '{}'), /published-audio-source.json 是 receipt 後新增/],
    ['新增 binding', ({ put }) => put('ep3/recording-binding.json', '{"targets":[]}'), /recording-binding.json 是 receipt 後新增/],
    ['來源缺檔', ({ root }) => fs.rmSync(path.join(root, 'ep1/draft.md')), /ENOENT|draft\.md/],
    ['staged 集冒出 draft，選稿已變', ({ put }) => put('ep2/draft.md', base), /選稿已變/],
    ['method 改了', ({ root }) => fs.appendFileSync(path.join(root, 'tools/script-vs-delivery.py'), '\n# drift\n'), /tools\/script-vs-delivery\.py/],
  ]
  for (const [name, mutate, why] of cases) await t.test(name, t2 => {
    const f = staged(t2)
    mutate(f)
    const tx = fs.readFileSync(path.join(f.root, 'ep3/ep3-逐字稿.md'))
    const r = withEnv(fakePython(t2), () => runPostTranscriptVoice({ podcastDir: f.root, episode: 'ep3' }))
    expectGap(f.root, 3, r, why)
    assert.deepEqual(fs.readFileSync(path.join(f.root, 'ep3/ep3-逐字稿.md')), tx, '不得動逐字稿')
  })
})

test('consumer：receipt 後才成對的新集，母體已變即 GAP', t => {
  const f = staged(t, [1, 3])
  f.put('ep2/draft.md', base); f.put('ep2/ep2-逐字稿.md', base)
  const r = withEnv(fakePython(t), () => runPostTranscriptVoice({ podcastDir: f.root, episode: 'ep3' }))
  expectGap(f.root, 3, r, /ep2 已成對卻不在 receipt 來源/)
})

test('consumer：producer exit0 寫 null／array／錯型／錯集／錯 status／壞指紋，都受控成本集 GAP', async t => {
  const tamper = fn => ready => { const j = JSON.parse(ready); fn(j); return JSON.stringify(j) }
  const cases = [
    ['null', () => 'null', /不是 JSON 物件/],
    ['array', () => '[]', /不是 JSON 物件/],
    ['字串', () => '"READY"', /不是 JSON 物件/],
    ['數字', () => '42', /不是 JSON 物件/],
    ['壞 JSON', () => '{', /JSON/],
    ['空檔', () => '', /JSON/],
    ['錯集', tamper(j => { j.episode = 'ep2' }), /schema\/episode/],
    ['錯 status', tamper(j => { j.status = 'DONE' }), /schema\/episode/],
    ['auto_promote', tamper(j => { j.auto_promote = true }), /schema\/episode/],
    ['候選被標核可', tamper(j => { j.candidates[0].approval = 'approved' }), /pending/],
    ['壞 sha', tamper(j => { j.corpus.sources[2].transcript.sha256 = 'zz' }), /指紋格式不符/],
    ['bytes 錯', tamper(j => { j.corpus.sources[2].transcript.bytes += 1 }), /bytes 變了/],
    ['sources 是 null', tamper(j => { j.corpus.sources = null }), /corpus 結構不符/],
    ['corpus 缺', tamper(j => { delete j.corpus }), /corpus 結構不符/],
    ['本集不在 sources', tamper(j => { j.corpus.sources = j.corpus.sources.slice(0, 2) }), /本集來源沒有指紋/],
    ['路徑逃出 root', tamper(j => { j.corpus.sources[0].script.path = '../outside/draft.md' }), /不是預期/],
    ['未驗指紋欄位', tamper(j => { j.corpus.sources[0].extra = j.corpus.sources[0].script }), /未驗的指紋欄位 extra/],
    ['methods 缺', tamper(j => { j.methods = [] }), /methods/],
    ['through_episode 錯', tamper(j => { j.corpus.through_episode = 9 }), /corpus 結構不符/],
  ]
  for (const [name, body, why] of cases) await t.test(name, t2 => {
    const f = staged(t2)
    let r
    assert.doesNotThrow(() => { r = withEnv(fakePython(t2, body(f.ready)), () => runPostTranscriptVoice({ podcastDir: f.root, episode: 'ep3' })) })
    expectGap(f.root, 3, r, why)
  })
})

test('consumer：symlink 指向 root 外即使內容相同也 GAP', t => {
  const f = staged(t)
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-outside-'))
  t.after(() => fs.rmSync(out, { recursive: true, force: true }))
  const tx = path.join(f.root, 'ep3/ep3-逐字稿.md')
  fs.copyFileSync(tx, path.join(out, 'tx.md')); fs.rmSync(tx); fs.symlinkSync(path.join(out, 'tx.md'), tx)
  const r = withEnv(fakePython(t), () => runPostTranscriptVoice({ podcastDir: f.root, episode: 'ep3' }))
  expectGap(f.root, 3, r, /symlink/)
})

test('consumer：廣告／講者排除與 binding drift 規則照舊，真 producer 回 GAP', async t => {
  const cases = [
    ['廣告', f => f.put('ep3/published-audio-source.json', '{}'), /廣告/],
    ['講者', f => f.put('ep3/speakers.json', '{}'), /講者/],
    ['binding drift', f => f.put('ep3/recording-binding.json', JSON.stringify({ targets: [{ rel: 'cowork/staged/broadcast-script.md', sha256: '0'.repeat(64) }] })), /binding 不同/],
    ['binding 原件缺', f => f.put('ep3/recording-binding.json', JSON.stringify({ targets: [{ rel: 'draft.md', sha256: '0'.repeat(64) }] })), /不自動重綁/],
  ]
  for (const [name, mutate, why] of cases) await t.test(name, t2 => {
    const f = staged(t2)
    mutate(f)
    const r = runPostTranscriptVoice({ podcastDir: f.root, episode: 'ep3' })
    assert.deepEqual(r, { ok: false, exit: 0, status: 'GAP' })
    assert.match(read(f.root, 3).gap_reason, why)
  })
})

// 真 caller：未改的 build-transcript.mjs，逐字稿與 receipt 先寫，候選 hook 只能留 GAP，不得讓 caller exit≠0。
const srt = [1, 2, 3].map(i => `${i}\n00:00:${String(i * 10 - 10).padStart(2, '0')},000 --> 00:00:${i * 10},000\n大家好這次公司產品有甚麼變化第${i}段\n`).join('\n')
function callerCase(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-caller-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, 'tools/lib'), { recursive: true })
  for (const n of ['build-transcript.mjs', 'suggest-shorts.mjs', 'voice-lexicon-candidates.py', 'voice-lexicon-attribution.py', 'script-vs-delivery.py', 'lib/shorts-candidates.mjs', 'lib/post-transcript-voice.mjs'])
    fs.copyFileSync(path.join(import.meta.dirname, n), path.join(root, 'tools', n))
  fs.writeFileSync(path.join(root, 'tools/asr-fixes.json'), JSON.stringify({ global: [], ep99: [] }))
  fs.mkdirSync(path.join(root, 'ep99'))
  fs.writeFileSync(path.join(root, 'ep99/fixture.srt'), srt)
  fs.writeFileSync(path.join(root, 'ep99/draft.md'), '大家好這次公司產品有甚麼變化。')
  const build = env => spawnSync(process.execPath, [path.join(root, 'tools/build-transcript.mjs'), 'ep99', '--srt', 'ep99/fixture.srt'],
    { encoding: 'utf8', env: { ...process.env, ...env } })
  return { root, build }
}

test('真 caller：真 producer READY；之後逐字稿變更＋exit0 不寫或錯形 producer，caller 仍 exit0、逐字稿保留、候選 GAP', async t => {
  const { root, build } = callerCase(t)
  const ok = build({})
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(read(root, 99).status, 'CANDIDATES_READY')
  for (const [name, body] of [['exit0 不寫', undefined], ['null', 'null'], ['array', '[]'], ['錯集', JSON.stringify({ schema: 'voice-lexicon-candidates/1', episode: 'ep1', status: 'CANDIDATES_READY', auto_promote: false })]]) {
    await t.test(name, t2 => {
      fs.writeFileSync(path.join(root, 'ep99/fixture.srt'), srt.replace('第1段', `第1段${name}`))
      const env = fakePython(t2, body)
      const r = build(body === undefined ? { PATH: env.PATH } : env)
      assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`)
      assert.match(fs.readFileSync(path.join(root, 'ep99/ep99-逐字稿.md'), 'utf8'), new RegExp(`第1段${name}`))
      assert.ok(fs.existsSync(path.join(root, 'ep99/transcript-receipt.json')))
      assert.match(r.stderr, /VOICE_CANDIDATES_GAP ep99/)
      expectGap(root, 99, { ok: false, exit: 0, status: 'GAP' })
    })
  }
})
