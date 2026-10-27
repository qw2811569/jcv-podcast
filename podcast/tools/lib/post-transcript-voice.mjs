// 真正錄後入口與人工已完成逐字稿的補跑共用；不重轉錄、不改作品。
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import path from 'node:path'

const STAGED = 'cowork/staged/broadcast-script.md'
// producer 會指紋化「存在的」這些 metadata；receipt 沒記的必須現在仍不存在。
const META = ['speakers.json', 'published-audio-source.json', 'recording-binding.json',
  'recording-corrections.md', 'cowork/brief.writing.json', 'cowork/recording-completed.json']
const METHODS = ['voice-lexicon-attribution.py', 'script-vs-delivery.py', 'voice-lexicon-candidates.py']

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

const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const isPrint = x => isObj(x) && typeof x.path === 'string' && Number.isSafeInteger(x.bytes) && x.bytes >= 0 &&
  typeof x.sha256 === 'string' && /^[0-9a-f]{64}$/.test(x.sha256)

// 重算一個 receipt 指紋：合法相對路徑、不經 symlink 逃出 root、bytes 與 SHA 都要相符。
function verifyPrint(root, print, expected) {
  if (!isPrint(print)) throw new Error(`指紋格式不符 ${expected ?? ''}`.trim())
  if (expected && print.path !== expected) throw new Error(`指紋路徑 ${print.path} 不是預期 ${expected}`)
  const rel = print.path
  if (path.isAbsolute(rel) || rel.split(/[\\/]/).some(s => s === '..' || s === '') ) throw new Error(`指紋路徑不合法 ${rel}`)
  const abs = path.join(root, rel)
  const real = fs.realpathSync(abs)
  if (real !== path.join(fs.realpathSync(root), rel)) throw new Error(`指紋路徑經 symlink 偏離 ${rel}`)
  const data = fs.readFileSync(real)
  if (data.length !== print.bytes) throw new Error(`來源 bytes 變了 ${rel}`)
  if (createHash('sha256').update(data).digest('hex') !== print.sha256) throw new Error(`來源 SHA 變了 ${rel}`)
}

// 只認 producer 寫出的每一筆實際來源；任一不符就不能回 READY。不重綁、不重跑音訊。
function verifyReady(root, episode, r) {
  const n = Number(episode.slice(2))
  const c = r.corpus
  if (!isObj(c) || c.through_episode !== n || !Array.isArray(c.sources) || !Array.isArray(c.excluded) ||
      !Array.isArray(c.eligible_episodes) || !c.eligible_episodes.includes(episode)) throw new Error('corpus 結構不符或本集不在 eligible')
  if (r.gate_changes !== false || !Array.isArray(r.candidates) ||
      r.candidates.some(x => !isObj(x) || x.approval !== 'pending' || x.auto_promote !== false)) throw new Error('候選不是 pending／auto_promote=false')
  const seen = new Set()
  for (const s of c.sources) {
    if (!isObj(s) || typeof s.episode !== 'string' || !/^ep[1-9]\d*$/.test(s.episode) || seen.has(s.episode))
      throw new Error('sources 項格式不符或重複')
    const e = s.episode
    seen.add(e)
    if (Number(e.slice(2)) > n) throw new Error(`sources 含超過本集的 ${e}`)
    if (s.script_kind !== 'draft.md' && s.script_kind !== STAGED) throw new Error(`${e} script_kind 不符`)
    // 稿源選擇要與 build_corpus 現況一致：staged 時 draft 不得已出現。
    if (s.script_kind === STAGED && fs.existsSync(path.join(root, e, 'draft.md'))) throw new Error(`${e} 已有 draft.md，選稿已變`)
    verifyPrint(root, s.script, `${e}/${s.script_kind}`)
    verifyPrint(root, s.transcript, `${e}/${e}-逐字稿.md`)
    for (const m of META) {
      if (s[m] !== undefined) verifyPrint(root, s[m], `${e}/${m}`)
      else if (fs.existsSync(path.join(root, e, m))) throw new Error(`${e}/${m} 是 receipt 後新增的來源`)
    }
    for (const [k, v] of Object.entries(s))
      if (isObj(v) && 'sha256' in v && !META.includes(k) && k !== 'script' && k !== 'transcript')
        throw new Error(`${e} 有未驗的指紋欄位 ${k}`)
    if (typeof s.eligible !== 'boolean' || s.eligible !== c.eligible_episodes.includes(e)) throw new Error(`${e} eligible 不一致`)
  }
  if (!seen.has(episode)) throw new Error('本集來源沒有指紋')
  if (!Array.isArray(r.methods) || r.methods.length !== METHODS.length) throw new Error('methods 指紋不足')
  r.methods.forEach((m, i) => verifyPrint(root, m, `tools/${METHODS[i]}`))
  if (r.terms_source !== undefined) verifyPrint(root, r.terms_source)
  // receipt 沒列為來源的集，現在也不得湊成稿＋逐字稿一對，否則母體已變。
  for (const name of fs.readdirSync(root)) {
    const m = /^ep(\d+)$/.exec(name)
    if (!m || Number(m[1]) > n || seen.has(name)) continue
    const script = fs.existsSync(path.join(root, name, 'draft.md')) || fs.existsSync(path.join(root, name, STAGED))
    if (script && fs.existsSync(path.join(root, name, `${name}-逐字稿.md`))) throw new Error(`${name} 已成對卻不在 receipt 來源`)
  }
}

function readBack(podcastDir, episode) {
  const r = JSON.parse(fs.readFileSync(path.join(podcastDir, 'data/voice-lexicon-candidates', `${episode}.json`), 'utf8'))
  if (!isObj(r)) throw new Error('候選檔不是 JSON 物件')
  if (r.schema !== 'voice-lexicon-candidates/1' || r.episode !== episode ||
      !['CANDIDATES_READY', 'GAP'].includes(r.status) || r.auto_promote !== false)
    throw new Error('schema/episode/status/auto_promote')
  if (r.status === 'CANDIDATES_READY') verifyReady(podcastDir, episode, r)
  return r.status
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
  // exit 0 也要讀回並重核所有來源指紋；任何讀取／形狀／指紋問題都受控成本集 GAP，不信 stdout 或 mtime。
  let status
  try {
    status = readBack(podcastDir, episode)
  } catch (error) {
    writeGap(podcastDir, episode, `候選檔讀回不符：${error?.message ?? String(error)}`)
    return { ok: false, exit: 0, status: 'GAP' }
  }
  return { ok: status === 'CANDIDATES_READY', exit: 0, status }
}
