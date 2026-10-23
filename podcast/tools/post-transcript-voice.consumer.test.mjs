// 真 consumer：runPostTranscriptVoice → 真 producer → data/voice-lexicon-candidates/epN.json。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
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
