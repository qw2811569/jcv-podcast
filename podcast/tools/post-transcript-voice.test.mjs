import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { runPostTranscriptVoice } from './lib/post-transcript-voice.mjs'

const TEST_PYTHON_BIN = (() => {
  if (process.env.PODCAST_PYTHON_BIN) return process.env.PODCAST_PYTHON_BIN
  const found = spawnSync('which', ['python3'], { encoding: 'utf8' })
  return found.status === 0 ? found.stdout.trim() : 'python3'
})()

test('候選與 receipt 失敗後，清理 EACCES 也不得逃出錄後 hook', () => {
  const script = `
    import fs from 'node:fs';
    import { runPostTranscriptVoice } from ${JSON.stringify(new URL('./lib/post-transcript-voice.mjs', import.meta.url).href)};
    fs.mkdirSync = () => { throw new Error('EACCES receipt dir') };
    fs.rmSync = () => { throw new Error('EACCES cleanup') };
    const result = runPostTranscriptVoice({ podcastDir: '/private/tmp/voice-missing-fixture', episode: 'ep54' });
    if (result.ok !== false) throw new Error('false success');
    console.log('HOOK_FAILURE_CONTAINED');
  `
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
    env: { ...process.env, PODCAST_PYTHON_BIN: TEST_PYTHON_BIN },
  })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /HOOK_FAILURE_CONTAINED/)
  assert.match(r.stderr, /VOICE_CANDIDATES_RECEIPT_GAP/)
  assert.match(r.stderr, /VOICE_CANDIDATES_CLEANUP_GAP/)
})

test('找不到鎖定 Python 時走 GAP 路徑並覆寫既有 READY 收據', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-missing-py-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const receiptDir = path.join(root, 'data/voice-lexicon-candidates')
  const receiptPath = path.join(receiptDir, 'ep55.json')
  fs.mkdirSync(receiptDir, { recursive: true })
  fs.writeFileSync(receiptPath, JSON.stringify({ schema: 'voice-lexicon-candidates/1', episode: 'ep55', status: 'READY' }) + '\n')
  const missingPy = path.join(root, 'no-such-python3.14')
  const script = `
    import { runPostTranscriptVoice } from ${JSON.stringify(new URL('./lib/post-transcript-voice.mjs', import.meta.url).href)};
    const result = runPostTranscriptVoice({ podcastDir: ${JSON.stringify(root)}, episode: 'ep55' });
    if (result.ok !== false) throw new Error('expected ok:false');
  `
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
    env: { ...process.env, PODCAST_PYTHON_BIN: missingPy, PODCAST_DISABLE_TELEGRAM_ALERT: '1' },
  })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stderr, /PINNED_PYTHON_MISSING/)
  assert.match(r.stderr, /VOICE_CANDIDATES_GAP ep55/)
  const saved = JSON.parse(fs.readFileSync(receiptPath, 'utf8'))
  assert.equal(saved.status, 'GAP')
  assert.match(saved.error, /PINNED_PYTHON_MISSING/)
  assert.equal(typeof runPostTranscriptVoice, 'function')
})
