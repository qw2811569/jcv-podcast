// 真正錄後入口與人工已完成逐字稿的補跑共用；不重轉錄、不改作品。
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import path from 'node:path'

function writeGap(podcastDir, episode, error) {
  console.error(`VOICE_CANDIDATES_GAP ${episode} ${error}；逐字稿保留，候選未完成，請補跑 tools/voice-lexicon-candidates.py`)
  // 不能留下上次 READY 讓新 session 誤用；只有衍生候選檔被替換，原件不動。
  const dir = path.join(podcastDir, 'data/voice-lexicon-candidates')
  const temp = path.join(dir, `.${episode}-${randomUUID()}.tmp`)
  try {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(temp, `${JSON.stringify({ schema: 'voice-lexicon-candidates/1', episode,
      status: 'GAP', auto_promote: false, gate_changes: false, candidates: [], error,
      retry: `python3 tools/voice-lexicon-candidates.py ${episode}` }, null, 2)}\n`)
    fs.renameSync(temp, path.join(dir, `${episode}.json`))
  } catch (err) {
    console.error(`VOICE_CANDIDATES_RECEIPT_GAP ${episode}: ${err.message}`)
  } finally {
    try { fs.rmSync(temp, { force: true }) }
    catch (err) { console.error(`VOICE_CANDIDATES_CLEANUP_GAP ${episode}: ${err.message}`) }
  }
}

export function runPostTranscriptVoice({ podcastDir, episode }) {
  if (!/^ep[1-9]\d*$/.test(episode)) throw new Error('錄後詞庫候選集號不合法')
  const result = spawnSync('python3', [path.join(podcastDir, 'tools/voice-lexicon-candidates.py'), episode,
    '--podcast-dir', podcastDir], { encoding: 'utf8', timeout: 120_000, maxBuffer: 4 * 1024 * 1024 })
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.stderr) process.stderr.write(result.stderr)
  if (result.status !== 0 || result.error) {
    writeGap(podcastDir, episode, `exit=${result.status} ${result.error?.message ?? result.stderr?.trim() ?? ''}`.trim())
    return { ok: false, exit: result.status, status: 'GAP' }
  }
  // exit 0 也要讀回本集候選檔；讀不到或不是本集即視為 GAP，不信 stdout。
  let receipt
  try {
    receipt = JSON.parse(fs.readFileSync(path.join(podcastDir, 'data/voice-lexicon-candidates', `${episode}.json`), 'utf8'))
  } catch (error) {
    receipt = { error: error.message }
  }
  if (receipt.schema !== 'voice-lexicon-candidates/1' || receipt.episode !== episode ||
      !['CANDIDATES_READY', 'GAP'].includes(receipt.status) || receipt.auto_promote !== false) {
    writeGap(podcastDir, episode, `候選檔讀回不符：${receipt.error ?? 'schema/episode/status/auto_promote'}`)
    return { ok: false, exit: 0, status: 'GAP' }
  }
  return { ok: receipt.status === 'CANDIDATES_READY', exit: 0, status: receipt.status }
}
