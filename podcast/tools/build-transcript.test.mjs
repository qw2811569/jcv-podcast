import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const toolsDir = path.dirname(fileURLToPath(import.meta.url))

const fixtureSrt = `1
00:00:00,000 --> 00:00:10,000
問題是這段內容為什麼值得停下來看

2
00:00:10,000 --> 00:00:20,000
營收成長 10% 不是結論

3
00:00:20,000 --> 00:00:30,000
第二層證據是金額來到 20 億元

4
00:00:30,000 --> 00:00:40,000
先把兩個數字放在一起看

5
00:00:40,000 --> 00:00:50,000
中間不能跳過推理的橋樑

6
00:00:50,000 --> 00:01:00,000
這才是觀眾真正能帶走的判斷

7
00:01:00,000 --> 00:01:10,000
最後把結論收敘成一句話
`

function makeCase() {
  const root = mkdtempSync(path.join(tmpdir(), 'build-transcript-'))
  const tools = path.join(root, 'tools')
  const lib = path.join(tools, 'lib')
  const ep = path.join(root, 'ep99')
  mkdirSync(lib, { recursive: true })
  mkdirSync(ep)
  for (const name of ['build-transcript.mjs', 'suggest-shorts.mjs', 'voice-lexicon-candidates.py', 'voice-lexicon-attribution.py', 'script-vs-delivery.py']) {
    copyFileSync(path.join(toolsDir, name), path.join(tools, name))
  }
  copyFileSync(path.join(toolsDir, 'lib', 'shorts-candidates.mjs'), path.join(lib, 'shorts-candidates.mjs'))
  copyFileSync(path.join(toolsDir, 'lib', 'post-transcript-voice.mjs'), path.join(lib, 'post-transcript-voice.mjs'))
  copyFileSync(path.join(toolsDir, 'lib', 'pinned-python.mjs'), path.join(lib, 'pinned-python.mjs'))
  copyFileSync(path.join(toolsDir, 'lib', 'pinned-python.json'), path.join(lib, 'pinned-python.json'))
  writeFileSync(path.join(tools, 'asr-fixes.json'), JSON.stringify({ global: [], ep99: [] }))
  writeFileSync(path.join(ep, 'fixture.srt'), fixtureSrt)
  return { root, tools, ep }
}

const TEST_PYTHON_BIN = (() => {
  if (process.env.PODCAST_PYTHON_BIN) return process.env.PODCAST_PYTHON_BIN
  const found = spawnSync('which', ['python3'], { encoding: 'utf8' })
  return found.status === 0 ? found.stdout.trim() : 'python3'
})()

function runBuild(tools, extraArgs = []) {
  return spawnSync(
    process.execPath,
    [path.join(tools, 'build-transcript.mjs'), 'ep99', '--srt', 'ep99/fixture.srt', ...extraArgs],
    { encoding: 'utf8', env: { ...process.env, PODCAST_PYTHON_BIN: TEST_PYTHON_BIN } },
  )
}

test('隔離輸出 root 不覆寫原集逐字稿，並沿原 tools 消費修正表', () => {
  const { root, tools, ep } = makeCase()
  try {
    writeFileSync(path.join(ep, 'ep99-逐字稿.md'), '本人編輯原件\n')
    const isolated = path.join(root, 'generation')
    mkdirSync(path.join(isolated, 'ep99'), { recursive: true })
    copyFileSync(path.join(ep, 'fixture.srt'), path.join(isolated, 'ep99/fixture.srt'))
    const result = runBuild(tools, ['--root', isolated, '--srt', path.join(ep, 'fixture.srt')])
    assert.equal(result.status, 0, result.stderr)
    assert.equal(readFileSync(path.join(ep, 'ep99-逐字稿.md'), 'utf8'), '本人編輯原件\n')
    assert.match(readFileSync(path.join(isolated, 'ep99/ep99-逐字稿.md'), 'utf8'), /營收成長 10%/u)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('逐字稿寫出後自動產生候選，且候選綁 current transcript-timing sha', () => {
  const { root, tools, ep } = makeCase()
  try {
    const result = runBuild(tools)
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)

    const timingPath = path.join(ep, 'transcript-timing.json')
    const candidatesPath = path.join(ep, 'shorts-candidates.json')
    assert.ok(existsSync(timingPath), '沒產生 transcript-timing.json')
    assert.ok(existsSync(candidatesPath), '逐字稿建好後沒有自動產生 shorts-candidates.json')

    const candidates = JSON.parse(readFileSync(candidatesPath, 'utf8'))
    const timingSha = createHash('sha256').update(readFileSync(timingPath)).digest('hex')
    assert.equal(candidates.transcript_timing_sha256, timingSha)
    assert.ok(candidates.candidates.length >= 1, JSON.stringify(candidates))
    assert.match(result.stdout, /已自動產生短影音候選/)
    const voice = JSON.parse(readFileSync(path.join(root, 'data/voice-lexicon-candidates/ep99.json'), 'utf8'))
    assert.equal(voice.status, 'GAP', '缺稿不可當歸屬完成')
    assert.equal(voice.auto_promote, false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('--check 維持只驗不寫，不偷生候選檔', () => {
  const { root, tools, ep } = makeCase()
  try {
    const result = runBuild(tools, ['--check'])
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
    for (const name of ['ep99-逐字稿.md', 'transcript-timing.json', 'collapsed-cues.json', 'shorts-candidates.json', 'transcript-receipt.json']) {
      assert.equal(existsSync(path.join(ep, name)), false, `--check 不得寫 ${name}`)
    }
    assert.equal(existsSync(path.join(root, 'data/voice-lexicon-candidates/ep99.json')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('SRT 含亂碼字元 U+FFFD：沒有集別修正就整次失敗、不寫逐字稿；指名處理後才放行', () => {
  const { root, tools, ep } = makeCase()
  try {
    writeFileSync(path.join(ep, 'fixture.srt'), fixtureSrt.replace('營收成長 10% 不是結論', '營收成長 10%\uFFFD不是結論'))
    for (const args of [['--check'], []]) {
      const blocked = runBuild(tools, args)
      assert.equal(blocked.status, 1, `${args.join(' ') || '正式寫出'} 應擋下\n${blocked.stdout}\n${blocked.stderr}`)
      assert.match(blocked.stderr, /U\+FFFD/)
      assert.match(blocked.stderr, /\[00:10\] 營收成長 10%\uFFFD不是結論/)
      assert.equal(existsSync(path.join(ep, 'ep99-逐字稿.md')), false, '擋下時不得寫逐字稿')
    }
    writeFileSync(path.join(tools, 'asr-fixes.json'), JSON.stringify({ global: [], ep99: [['\uFFFD', '，']] }))
    const fixed = runBuild(tools)
    assert.equal(fixed.status, 0, `${fixed.stdout}\n${fixed.stderr}`)
    const md = readFileSync(path.join(ep, 'ep99-逐字稿.md'), 'utf8')
    assert.match(md, /營收成長 10%，不是結論/)
    assert.equal(md.includes('\uFFFD'), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('有聲空窗補段綁原 SRT SHA，原檔不改且時間碼插入正確', () => {
  const { root, tools, ep } = makeCase()
  try {
    const srtPath = path.join(ep, 'fixture.srt')
    const raw = readFileSync(srtPath, 'utf8').replace('00:00:10,000 --> 00:00:20,000', '00:00:12,000 --> 00:00:20,000')
    writeFileSync(srtPath, raw)
    writeFileSync(path.join(ep, 'transcript-gap-recovery.json'), JSON.stringify({
      schema: 'podcast-transcript-gap-recovery/v1',
      source_srt: 'ep99/fixture.srt',
      source_sha256: createHash('sha256').update(raw).digest('hex'),
      inserts: [{ start: 10, end: 12, text: '補回原本漏掉的語句', evidence: '獨立局部重轉' }],
    }))
    const result = runBuild(tools)
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
    assert.match(result.stdout, /補回有聲空窗 1 句/)
    const timing = JSON.parse(readFileSync(path.join(ep, 'transcript-timing.json'), 'utf8'))
    assert.equal(timing.recovered_gap_cues, 1)
    assert.equal(timing.cues[1].text, '補回原本漏掉的語句')
    assert.equal(timing.cues[1].start, 10)
    assert.equal(readFileSync(srtPath, 'utf8'), raw)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('空窗補段來源漂移或壓到原 cue 都判紅', () => {
  const { root, tools, ep } = makeCase()
  try {
    const srtPath = path.join(ep, 'fixture.srt')
    const raw = readFileSync(srtPath, 'utf8').replace('00:00:10,000 --> 00:00:20,000', '00:00:12,000 --> 00:00:20,000')
    writeFileSync(srtPath, raw)
    const manifestPath = path.join(ep, 'transcript-gap-recovery.json')
    const manifest = {
      schema: 'podcast-transcript-gap-recovery/v1',
      source_srt: 'ep99/fixture.srt',
      source_sha256: 'wrong-sha',
      inserts: [{ start: 10, end: 12, text: '補段', evidence: '局部重轉' }],
    }
    writeFileSync(manifestPath, JSON.stringify(manifest))
    assert.match(runBuild(tools, ['--check']).stderr, /source SRT 身分、SHA 或結構不符/)
    manifest.source_sha256 = createHash('sha256').update(raw).digest('hex')
    manifest.inserts[0].start = 9
    writeFileSync(manifestPath, JSON.stringify(manifest))
    assert.match(runBuild(tools, ['--check']).stderr, /不在原 SRT 空窗內/)
    manifest.inserts[0].start = 10
    manifest.source_audio = 'ep99/fixture.mp3'
    manifest.source_audio_sha256 = 'wrong-sha'
    writeFileSync(path.join(ep, 'fixture.mp3'), 'fixture-audio')
    writeFileSync(manifestPath, JSON.stringify(manifest))
    assert.match(runBuild(tools, ['--check']).stderr, /原音檔路徑或 SHA 不符/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('句內漏字由來源 cue 錨定補回，時間只延伸到下一 cue 前', () => {
  const { root, tools, ep } = makeCase()
  try {
    const srtPath = path.join(ep, 'fixture.srt')
    const raw = readFileSync(srtPath, 'utf8')
      .replace('00:00:10,000 --> 00:00:20,000', '00:00:12,000 --> 00:00:20,000')
      .replace('00:00:40,000 --> 00:00:50,000', '00:00:42,000 --> 00:00:50,000')
    writeFileSync(srtPath, raw)
    const replacement = {
      start: 30, end: 40,
      text: '先把兩個數字放在一起看',
      replacement_end: 42,
      replacement_text: '先把兩個數字和漏掉的話放在一起看',
      evidence: '局部重轉與另一模型一致',
    }
    const manifestPath = path.join(ep, 'transcript-gap-recovery.json')
    const manifest = {
      schema: 'podcast-transcript-gap-recovery/v1',
      source_srt: 'ep99/fixture.srt',
      source_sha256: createHash('sha256').update(raw).digest('hex'),
      inserts: [{ start: 10, end: 12, text: '另補空窗', evidence: '局部重轉' }],
      replace_cues: [replacement],
    }
    writeFileSync(manifestPath, JSON.stringify(manifest))
    const built = runBuild(tools)
    assert.equal(built.status, 0)
    assert.match(built.stdout, /補回句內漏字 1 句/)
    const timing = JSON.parse(readFileSync(path.join(ep, 'transcript-timing.json'), 'utf8'))
    assert.equal(timing.recovered_cue_replacements, 1)
    assert.ok(timing.cues.some((cue) => cue.text === replacement.replacement_text && cue.end === 42))
    assert.equal(readFileSync(srtPath, 'utf8'), raw)

    manifest.replace_cues[0].replacement_end = 42.01
    writeFileSync(manifestPath, JSON.stringify(manifest))
    assert.match(runBuild(tools, ['--check']).stderr, /壓到下一個 cue 或補段/)
    manifest.replace_cues[0].replacement_end = 42
    manifest.replace_cues[0].text = '不是原 SRT 的文字'
    writeFileSync(manifestPath, JSON.stringify(manifest))
    assert.match(runBuild(tools, ['--check']).stderr, /沒對上唯一原 SRT cue/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('只有句內補字、沒有空窗插段也可以；兩種都空仍判空收據', () => {
  const { root, tools, ep } = makeCase()
  try {
    const raw = readFileSync(path.join(ep, 'fixture.srt'), 'utf8')
    const manifestPath = path.join(ep, 'transcript-gap-recovery.json')
    const manifest = {
      schema: 'podcast-transcript-gap-recovery/v1',
      source_srt: 'ep99/fixture.srt',
      source_sha256: createHash('sha256').update(raw).digest('hex'),
      inserts: [],
      replace_cues: [{
        start: 30, end: 40,
        text: '先把兩個數字放在一起看',
        replacement_text: '先把兩個數字放在一起看，段尾漏掉的話',
        evidence: '兩個模型局部重轉一致',
      }],
    }
    writeFileSync(manifestPath, JSON.stringify(manifest))
    const built = runBuild(tools)
    assert.equal(built.status, 0, `${built.stdout}\n${built.stderr}`)
    assert.match(built.stdout, /補回句內漏字 1 句/)
    assert.match(readFileSync(path.join(ep, 'ep99-逐字稿.md'), 'utf8'), /先把兩個數字放在一起看，段尾漏掉的話/)
    assert.equal(JSON.parse(readFileSync(path.join(ep, 'transcript-timing.json'), 'utf8')).recovery_manifest, 'ep99/transcript-gap-recovery.json')

    // 擋下的情況都不得動到已寫出的逐字稿
    const mdPath = path.join(ep, 'ep99-逐字稿.md')
    const before = readFileSync(mdPath, 'utf8')
    const blocked = (m, pattern) => {
      writeFileSync(manifestPath, JSON.stringify(m))
      for (const args of [['--check'], []]) {
        const r = runBuild(tools, args)
        assert.equal(r.status, 1, `${args.join(' ') || '正式寫出'} 應擋下\n${r.stdout}\n${r.stderr}`)
        assert.match(r.stderr, pattern)
      }
      assert.equal(readFileSync(mdPath, 'utf8'), before, '擋下時不得改寫既有逐字稿')
    }
    const sameText = { ...manifest.replace_cues[0], replacement_text: manifest.replace_cues[0].text }
    blocked({ ...manifest, replace_cues: [sameText] }, /沒有改變正文或時間/)
    blocked({ ...manifest, replace_cues: [{ ...sameText, replacement_text: `  ${sameText.text}  ` }] }, /沒有改變正文或時間/)
    blocked({ ...manifest, replace_cues: [] }, /source SRT 身分、SHA 或結構不符/)
    for (const inserts of [undefined, null, 'x']) {
      blocked({ ...manifest, inserts }, /source SRT 身分、SHA 或結構不符/)
    }
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('真 build-transcript 寫出後直接完成詞庫候選與累積時序，不必第二條人工指令', () => {
  const { root, tools, ep } = makeCase()
  try {
    writeFileSync(path.join(ep, 'draft.md'), '各位好，問題是這段內容為什麼值得停下來看。')
    const r = runBuild(tools)
    assert.equal(r.status, 0, r.stderr)
    const j = JSON.parse(readFileSync(path.join(root, 'data/voice-lexicon-candidates/ep99.json'), 'utf8'))
    assert.equal(j.status, 'CANDIDATES_READY')
    assert.equal(j.timeline[0].episode, 'ep99')
    assert.equal(j.corpus.sources[0].transcript.sha256, createHash('sha256').update(readFileSync(path.join(ep, 'ep99-逐字稿.md'))).digest('hex'))
    assert.equal(existsSync(path.join(root, 'voice-lexicon-奎叔.md')), false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('歸屬工具故障不毀逐字稿，舊 READY 改 GAP，避免新實錄誤吃舊候選', () => {
  const { root, tools, ep } = makeCase()
  try {
    writeFileSync(path.join(ep, 'draft.md'), '大家好，問題是這段內容為什麼值得停下來看。')
    assert.equal(runBuild(tools).status, 0)
    const candidate = path.join(root, 'data/voice-lexicon-candidates/ep99.json')
    assert.equal(JSON.parse(readFileSync(candidate)).status, 'CANDIDATES_READY')
    rmSync(path.join(tools, 'voice-lexicon-candidates.py'))
    const r = runBuild(tools)
    assert.equal(r.status, 0, '完成逐字稿仍應保留')
    assert.match(r.stderr, /VOICE_CANDIDATES_GAP/)
    assert.equal(JSON.parse(readFileSync(candidate)).status, 'GAP')
    assert.ok(existsSync(path.join(ep, 'ep99-逐字稿.md')))
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('上架音檔前置廣告清楚標示，固定收尾校正及雙模型疑點標註，錯集來源不接受', () => {
  const { root, tools, ep } = makeCase()
  try {
    writeFileSync(path.join(ep, 'fixture.srt'), `${fixtureSrt}\n8\n00:01:10,000 --> 00:01:20,000\n我們是蔡之森\n\n9\n00:01:20,000 --> 00:01:25,000\n買進就掌停，賣出就別停\n\n10\n00:01:25,000 --> 00:01:30,000\n我是虧書，禮拜五見\n\n11\n00:01:30,000 --> 00:01:35,000\n大家好，歡迎主聽韭菜之聲，我是奎叔\n\n12\n00:01:35,000 --> 00:01:40,000\n綁花綁手\n`)
    writeFileSync(path.join(tools, 'asr-fixes.json'), JSON.stringify({ global: [], ep99: [
      ['歡迎主聽韭菜之聲', '歡迎收聽韭菜之聲'],
      ['我們是蔡之森', '韭菜之聲'], ['買進就掌停', '買進就漲停'], ['賣出就別停', '賣出就跌停'],
      ['我是虧書', '我是奎叔'], ['禮拜五見', '星期五見'],
      ['綁花綁手', '［辨識不清：雙模型結果不一致］'],
    ] }))
    const source = {
      episode: 'ep99',
      kind: 'official_published_audio_not_recording_master',
      transcript_policy: '片頭含廣告，ASR 未聽校。',
      pre_roll_ad: { start_seconds: 0, end_seconds: 20, label: '上架前置廣告，非主持人節目內容' },
    }
    const file = path.join(ep, 'published-audio-source.json')
    writeFileSync(file, JSON.stringify(source))
    assert.equal(runBuild(tools).status, 0)
    const md = readFileSync(path.join(ep, 'ep99-逐字稿.md'), 'utf8')
    assert.match(md, /正式上架音檔，非錄音母帶/)
    assert.match(md, /片頭含廣告，ASR 未聽校/)
    assert.match(md, /\[00:00\] \[上架前置廣告，非主持人節目內容\]/)
    assert.match(md, /\[00:10\] \[上架前置廣告，非主持人節目內容\]/)
    assert.match(md, /\[00:20\] 第二層證據/)
    assert.match(md, /\[01:10\] 韭菜之聲/)
    assert.match(md, /\[01:20\] 買進就漲停，賣出就跌停/)
    assert.match(md, /\[01:25\] 我是奎叔，星期五見/)
    assert.match(md, /\[01:30\] 大家好，歡迎收聽韭菜之聲，我是奎叔/)
    assert.match(md, /\[01:35\] ［辨識不清：雙模型結果不一致］/)
    assert.doesNotMatch(md, /我們是蔡之森|掌停|別停|虧書|禮拜五見|歡迎主聽|綁花綁手/)
    writeFileSync(file, JSON.stringify({ ...source, episode: 'ep98' }))
    assert.notEqual(runBuild(tools).status, 0)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// D-v2 第 4 項（D2）首次權威 metadata：收據的每個 SHA 都由測試自己從輸入／實檔算，不讀收據自己的說法。
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
const receiptOf = (ep) => JSON.parse(readFileSync(path.join(ep, 'transcript-receipt.json'), 'utf8'))

test('逐字稿收據：review_status 寫死 asr_draft，來源與四個產出的 path／SHA／bytes 都對得上實檔', () => {
  const { root, tools, ep } = makeCase()
  try {
    const result = runBuild(tools)
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
    const receipt = receiptOf(ep)
    assert.equal(receipt.schema_version, 'podcast-transcript-receipt/v1')
    assert.equal(receipt.episode, 'ep99')
    assert.equal(receipt.review_status, 'asr_draft')
    assert.deepEqual(receipt.source_srt, { path: 'ep99/fixture.srt', sha256: sha(Buffer.from(fixtureSrt)), bytes: Buffer.byteLength(fixtureSrt) })
    const fixes = JSON.stringify({ global: [], ep99: [] })
    assert.deepEqual(receipt.asr_fixes, { path: 'tools/asr-fixes.json', sha256: sha(Buffer.from(fixes)), bytes: Buffer.byteLength(fixes) })
    assert.equal(receipt.source_audio, null, '沒給 --audio、也沒有上架音檔來源時不得假裝綁了音檔')
    assert.deepEqual(receipt.producer.map((row) => row.path), ['tools/build-transcript.mjs', 'tools/lib/shorts-candidates.mjs'])
    assert.equal(receipt.producer[0].sha256, sha(readFileSync(path.join(tools, 'build-transcript.mjs'))))
    const expected = [
      ['transcript_markdown', 'ep99/ep99-逐字稿.md'], ['transcript_timing', 'ep99/transcript-timing.json'],
      ['collapsed_cues', 'ep99/collapsed-cues.json'], ['shorts_candidates', 'ep99/shorts-candidates.json'],
    ]
    assert.deepEqual(receipt.outputs.map((row) => [row.role, row.path]), expected)
    for (const row of receipt.outputs) {
      const bytes = readFileSync(path.join(root, row.path))
      assert.equal(row.sha256, sha(bytes), row.path)
      assert.equal(row.bytes, bytes.length, row.path)
    }
    assert.deepEqual(receipt.episode_inputs, [])
    assert.match(result.stdout, /review_status=asr_draft；未綁原音檔/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('逐字稿收據：同樣輸入重跑 bytes 完全相同；改一條修正表就換 SHA', () => {
  const { root, tools, ep } = makeCase()
  try {
    assert.equal(runBuild(tools).status, 0)
    const first = readFileSync(path.join(ep, 'transcript-receipt.json'))
    assert.equal(runBuild(tools).status, 0)
    assert.deepEqual(readFileSync(path.join(ep, 'transcript-receipt.json')), first)
    writeFileSync(path.join(tools, 'asr-fixes.json'), JSON.stringify({ global: [['橋樑', '橋梁']], ep99: [] }))
    assert.equal(runBuild(tools).status, 0)
    const after = receiptOf(ep)
    assert.notEqual(after.asr_fixes.sha256, JSON.parse(first).asr_fixes.sha256)
    const md = after.outputs.find((row) => row.role === 'transcript_markdown')
    assert.equal(md.sha256, sha(readFileSync(path.join(root, md.path))))
    assert.notEqual(md.sha256, JSON.parse(first).outputs[0].sha256, '修正表改了正文，收據要跟著換')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('逐字稿收據：--audio 綁原音檔 SHA；音檔在別集或不存在就拒絕', () => {
  const { root, tools, ep } = makeCase()
  try {
    const audio = Buffer.from('fake mp3 bytes for ep99\n')
    writeFileSync(path.join(ep, 'ep99.mp3'), audio)
    assert.equal(runBuild(tools, ['--audio', 'ep99/ep99.mp3']).status, 0)
    assert.deepEqual(receiptOf(ep).source_audio, { binding: 'cli_audio', path: 'ep99/ep99.mp3', sha256: sha(audio), bytes: audio.length })
    mkdirSync(path.join(root, 'ep98'))
    writeFileSync(path.join(root, 'ep98', 'ep98.mp3'), audio)
    const before = readFileSync(path.join(ep, 'transcript-receipt.json'))
    for (const bad of ['ep98/ep98.mp3', 'ep99/missing.mp3']) {
      const result = runBuild(tools, ['--audio', bad])
      assert.equal(result.status, 2, `${bad}\n${result.stderr}`)
      assert.match(result.stderr, /--audio 必須是 ep99\/ 底下存在的檔/)
    }
    assert.deepEqual(readFileSync(path.join(ep, 'transcript-receipt.json')), before, '拒絕時不得改寫舊收據')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('逐字稿收據：上架音檔來源有 path／SHA 就綁上；實檔 SHA 不符時整次失敗、不寫收據', () => {
  const { root, tools, ep } = makeCase()
  try {
    const audio = Buffer.from('published mp3\n')
    writeFileSync(path.join(ep, 'pub.mp3'), audio)
    const source = {
      episode: 'ep99', kind: 'official_published_audio_not_recording_master', transcript_policy: 'ASR 未聽校。',
      path: 'ep99/pub.mp3', bytes: audio.length, sha256: sha(audio),
    }
    writeFileSync(path.join(ep, 'published-audio-source.json'), JSON.stringify(source))
    assert.equal(runBuild(tools).status, 0)
    const receipt = receiptOf(ep)
    assert.deepEqual(receipt.source_audio, {
      binding: 'published_audio_source', path: 'ep99/pub.mp3', sha256: sha(audio), bytes: audio.length, verified_against_file: true,
    })
    assert.deepEqual(receipt.episode_inputs.map((row) => row.role), ['published_audio_source'])
    rmSync(path.join(ep, 'transcript-receipt.json'))
    const mdBefore = readFileSync(path.join(ep, 'ep99-逐字稿.md'))
    writeFileSync(path.join(ep, 'pub.mp3'), 'swapped\n')
    writeFileSync(path.join(ep, 'fixture.srt'), `${fixtureSrt}\n8\n00:01:10,000 --> 00:01:20,000\n新的一句\n`)
    for (const extra of [['--check'], []]) {
      const result = runBuild(tools, extra)
      assert.notEqual(result.status, 0, extra.join(' '))
      assert.match(result.stderr, /音檔 SHA 與實檔不符/)
    }
    assert.equal(existsSync(path.join(ep, 'transcript-receipt.json')), false)
    assert.deepEqual(readFileSync(path.join(ep, 'ep99-逐字稿.md')), mdBefore, '驗不過時正文不得先被新 SRT 覆寫')
  } finally { rmSync(root, { recursive: true, force: true }) }
})


test('N6：--audio 不能繞過上架音檔的 SHA 檢查；指向不同音檔時 --check 與正式寫出都拒絕', () => {
  const { root, tools, ep } = makeCase()
  try {
    const published = Buffer.from('published mp3\n')
    const master = Buffer.from('recording master\n')
    writeFileSync(path.join(ep, 'pub.mp3'), published)
    writeFileSync(path.join(ep, 'master.mp3'), master)
    writeFileSync(path.join(ep, 'published-audio-source.json'), JSON.stringify({
      episode: 'ep99', kind: 'official_published_audio_not_recording_master', transcript_policy: 'ASR 未聽校。',
      path: 'ep99/pub.mp3', bytes: published.length, sha256: sha(published),
    }))
    for (const extra of [['--check'], []]) {
      const conflict = runBuild(tools, [...extra, '--audio', 'ep99/master.mp3'])
      assert.notEqual(conflict.status, 0, `${extra.join(' ')} 指向另一份音檔必須拒絕`)
      assert.match(conflict.stderr, /與 ep99\/published-audio-source\.json 記的音檔（ep99\/pub\.mp3）不一致/)
    }
    assert.equal(existsSync(path.join(ep, 'ep99-逐字稿.md')), false, '拒絕時不得寫出任何產出')
    writeFileSync(path.join(ep, 'pub.mp3'), 'drifted\n')
    for (const extra of [['--check'], []]) {
      const drift = runBuild(tools, [...extra, '--audio', 'ep99/pub.mp3'])
      assert.notEqual(drift.status, 0, `${extra.join(' ')} --audio 指同一路徑也要先驗 SHA`)
      assert.match(drift.stderr, /音檔 SHA 與實檔不符/)
    }
    writeFileSync(path.join(ep, 'pub.mp3'), published)
    assert.equal(runBuild(tools, ['--audio', 'ep99/pub.mp3']).status, 0)
    assert.deepEqual(receiptOf(ep).source_audio, {
      binding: 'published_audio_source', path: 'ep99/pub.mp3', sha256: sha(published), bytes: published.length, verified_against_file: true,
    })
  } finally { rmSync(root, { recursive: true, force: true }) }
})

const ORIGINAL_GLOBAL_FIXES = [
  ['眾賽斯社會', '韭菜之聲'],
  ['酒菜之聲', '韭菜之聲'],
  ['九菜之聲', '韭菜之聲'],
  ['韓國菜之聲,我是虧書', '韭菜之聲,我是奎叔'],
  ['韭菜之聲我是葵叔', '韭菜之聲我是奎叔'],
  ['揮打的股價', '輝達的股價'],
  ['放空那個揮打', '放空那個輝達'],
  ['揮打供應店', '輝達供應鏈'],
  ['揮打佔他營收', '輝達佔他營收'],
  ['散戶、受險、關股', '散戶、壽險、官股'],
  ['八大關股', '八大官股'],
  ['關股行庫', '官股行庫'],
  ['關股金控', '官股金控'],
  ['都是關股在接', '都是官股在接'],
  ['輝達的棋犬', '輝達的期權'],
  ['我的棋犬', '我的期權'],
  ['流出要幣', '流出要避'],
  ['看起別當佈局', '看戲別當佈局'],
  ['看起別張佈局', '看戲別當佈局'],
  ['看計別當佈局', '看戲別當佈局'],
  ['看戲別章佈局', '看戲別當佈局'],
  ['磁帳根本', '持倉看板'],
  ['子彈幹板', '持倉看板'],
  ['微影', '緯穎'],
  ['偽創', '緯創'],
  ['中美金', '中美晶'],
  ['環球金', '環球晶'],
  ['矽晶園', '矽晶圓'],
  ['新興', '欣興'],
  ['華邦金人', '富邦金'],
  ['遠東瀛', '遠東銀'],
  ['音樂達', '英業達'],
  ['連總會', '聯準會'],
  ['迴圈融資', '循環融資'],
  ['出全息', '除權息'],
  ['貴買', '櫃買'],
  ['加選', '加權'],
  ['簡達', '簡大'],
  ['創新版', '創新板'],
  ['油漆燃氣', '油電燃氣'],
  ['漲跌加速', '漲跌家數'],
  ['洗得上溫暖', '洗三溫暖'],
  ['幾漲幾跌', '急漲急跌'],
  ['算總漲', '算總帳'],
  ['互相對坐', '互相對做'],
  ['子彈幹嘛', '持倉看板'],
  ['日月光跟星星', '日月光跟欣興'],
  ['租群表態', '族群表態'],
  ['量金金', '矽晶圓'],
  ['雙脈破月線', '雙賣破月線'],
  ['唯創', '緯創'],
  ['摘盤', '載板'],
  ['農資結構', '融資結構'],
  ['外接來講', '外資來講'],
  ['買涮涮的錢', '買算力的錢'],
  ['我是魁叔', '我是奎叔'],
  ['掉軌', '弔詭'],
  ['美國公在那邊', '美國公司那邊'],
]

const JP85_NEW_RULES = [
  ['我是葵叔', '我是奎叔'],
  ['我是龜叔', '我是奎叔'],
  ['我是虧書', '我是奎叔'],
  ['揮打', '輝達'],
  ['灰打', '輝達'],
  ['黃任勳', '黃仁勳'],
  ['黃文勳', '黃仁勳'],
  ['黃連鈞', '黃仁勳'],
  ['黃陽新', '黃仁勳'],
  ['黃陽俊', '黃仁勳'],
  ['臺光店', '臺光電'],
  ['臺廣電', '臺光電'],
  ['臺大店', '台達電'],
  ['金像店', '金像電'],
  ['藍電', '南電'],
  ['藍店', '南電'],
  ['錦碩', '景碩'],
  ['錦縮', '景碩'],
  ['趙鳳金', '兆豐金'],
  ['臺子期', '臺指期'],
  ['臺子級', '臺指期'],
  ['進空單', '淨空單'],
  ['其實關股', '其實官股'],
  ['覺得關股', '覺得官股'],
  ['所以關股', '所以官股'],
  ['我們的關股', '我們的官股'],
  ['就是關股', '就是官股'],
  ['投信跟關股', '投信跟官股'],
  ['大戶跟關股', '大戶跟官股'],
  ['那關股', '那官股'],
  ['土羊對座', '土洋對作'],
  ['同伯基板', '銅箔基板'],
  ['最高別上', '追高別上'],
  ['放在流出要比', '放在流出要避'],
  ['下離拜', '下禮拜'],
  ['法稅會', '法說會'],
  ['疊了', '跌了'],
  ['疊最', '跌最'],
  ['疊到', '跌到'],
  ['疊得', '跌得'],
  ['抗疊', '抗跌'],
  ['賬', '帳'],
  ['1x', '1成'],
  ['2x', '2成'],
  ['3x', '3成'],
  ['4x', '4成'],
  ['5x', '5成'],
  ['6x', '6成'],
  ['7x', '7成'],
  ['8x', '8成'],
  ['9x', '9成'],
  ['這一半', '這一拜'],
  ['零元件', '零組件'],
  ['志邦', '智邦'],
  ['波線部', '玻纖布'],
  ['世新', '世芯'],
  ['星星', '欣興'],
  ['群聯貿聯', '群聯、貿聯'],
  ['聯貿', '聯茂'],
  ['黃連勳', '黃仁勳'],
  ['黃遠勳', '黃仁勳'],
  ['黃瑞勳', '黃仁勳'],
  ['真鼎', '臻鼎'],
  ['紅結科', '宏捷科'],
  ['文貌', '穩懋'],
  ['大力光', '大立光'],
  ['漢祥', '漢翔'],
  ['萬論', '萬潤'],
  ['之拓紅宇', '資拓宏宇'],
  ['回答晶片', '輝達晶片'],
  ['擴敞', '擴廠'],
  ['富橋', '富喬'],
  ['聯發哥', '聯發科'],
  ['光頭控', '光投控'],
  ['新產人', '新產能'],
  ['金元電', '京元電'],
  ['那疊的就', '那跌的就'],
  ['那疊的剛', '那跌的剛'],
  ['那疊的最', '那跌的最'],
  ['市疊的', '市跌的'],
  ['宅版', '載板'],
  ['載版', '載板'],
  ['窄板', '載板'],
  ['宰版', '載板'],
  ['宅板', '載板'],
  ['臺達店', '台達電'],
  ['華邦店', '華邦電'],
  ['金箱店', '金像電'],
  ['利基電', '力積電'],
  ['連貌', '聯茂'],
  ['連茂', '聯茂'],
  ['偉創', '緯創'],
  ['為癮', '緯穎'],
  ['維影的', '緯穎的'],
  ['齊鴻', '奇鋐'],
  ['奇宏', '奇鋐'],
  ['七宏', '奇鋐'],
  ['奇隆', '奇鋐'],
  ['雙紅', '雙鴻'],
  ['紅傑科', '宏捷科'],
  ['宏傑科', '宏捷科'],
  ['紅傑克', '宏捷科'],
  ['洪傑克', '宏捷科'],
  ['藍芽科', '南亞科'],
  ['南亞克', '南亞科'],
  ['臺碩', '臺塑'],
  ['音樂打', '英業達'],
  ['森達科', '昇達科'],
  ['申達科', '昇達科'],
  ['聖誕克', '昇達科'],
  ['臺耀', '臺燿'],
  ['合成堂', '禾伸堂'],
  ['和生堂', '禾伸堂'],
  ['文茂', '穩懋'],
  ['旺系', '旺矽'],
  ['旺西', '旺矽'],
  ['富巧', '富喬'],
  ['光投空', '光投控'],
  ['法術會', '法說會'],
  ['投心', '投信'],
  ['投薪', '投信'],
  ['全資股', '權值股'],
  ['加薪指數', '加權指數'],
  ['美洲對賬單', '每週對帳單'],
  ['每週對漲單', '每週對帳單'],
  ['慈善看板', '持倉看板'],
  ['職丹看板', '持倉看板'],
  ['獲利瞭解', '獲利了結'],
  ['跌升反彈', '跌深反彈'],
  ['跌身反彈', '跌深反彈'],
  ['頓化', '鈍化'],
  ['非誠半導體', '費城半導體'],
  ['本盈比', '本益比'],
  ['四項線', '四象限'],
  ['裁測', '財測'],
  ['連準會', '聯準會'],
  ['夜冷', '液冷'],
  ['格子充', '隔日沖'],
  ['格子聰', '隔日沖'],
  ['臺子企', '臺指期'],
  ['土壤對坐', '土洋對作'],
  ['土羊對坐', '土洋對作'],
  ['油電藍氣', '油電燃氣'],
  ['是隻有', '是只有'],
  ['是隻要', '是只要'],
  ['隻剩', '只剩'],
  ['久待之聲', '韭菜之聲'],
  ['九太之聲', '韭菜之聲'],
  ['酒太之聲', '韭菜之聲'],
  ['我是坤叔', '我是奎叔'],
  ['看系別', '看戲別'],
  ['看細別', '看戲別'],
  ['別單佈局', '別當佈局'],
  ['流出藥幣', '流出要避'],
  ['年級公債', '年期公債'],
  ['里面', '裡面'],
  ['政管會', '證管會'],
  ['組織稿', '逐字稿'],
  ['小蝶', '小跌'],
  ['對張張', '對帳單'],
  ['一層二', '一成二'],
  ['一層三', '一成三'],
  ['一層六', '一成六'],
  ['那長龍', '那長榮'],
  ['那臺藥', '那臺燿'],
  ['臺藥漲', '臺燿漲'],
  ['財策是', '財測是'],
  ['臺波也', '臺玻也'],
  ['跟建策', '跟健策'],
  ['揮達這', '輝達這'],
  ['回答的財報', '輝達的財報'],
  ['下半年的標股', '下半年的飆股'],
  ['那微創', '那緯創'],
  ['的法術', '的法說'],
  ['像一夜打', '像英業達'],
  ['那銀幫', '那營邦'],
  ['到風關', '到封關'],
  ['是隻會', '是只會'],
  ['是隻是', '是只是'],
  ['臺積電', '台積電'],
  ['法輪雙買', '法人雙買'],
  ['法輪連續', '法人連續'],
  ['法輪方向', '法人方向'],
  ['法輪報告', '法人報告'],
  ['法輪裡面', '法人裡面'],
  ['法輪動作', '法人動作'],
  ['法輪其實', '法人其實'],
  ['法輪這三天', '法人這三天'],
  ['封測跟機體', '封測跟記憶體'],
  ['形狀跟機體', '形狀跟記憶體'],
  ['而且紅海南亞科', '而且鴻海南亞科'],
  ['而且紅海最讓人', '而且鴻海最讓人'],
  ['疊了兩層三', '跌了兩成三'],
  ['疊了兩層四', '跌了兩成四'],
  ['疊了兩層五', '跌了兩成五'],
  ['疊了兩層左右', '跌了兩成左右'],
  ['店也疊了兩層', '店也跌了兩成'],
  ['都疊的比台積', '都跌的比台積'],
  ['都疊的比臺積', '都跌的比臺積'],
  ['投信會對坐', '投信會對作'],
  ['投信對坐', '投信對作'],
  ['一成期的股份', '一成七的股份'],
  ['跌了一成期', '跌了一成七'],
  ['此股是兩成期', '持股是兩成七'],
  ['美股大概賺了14塊', '每股大概賺了14塊'],
  ['輝打', '輝達'],
  ['是隻能', '是只能'],
  ['是隻把', '是只把'],
  ['那隻能提醒', '那只能提醒'],
]

const JP85_MUST_NOT_CHANGE = [
  '連續跌停加速了融資斷頭',
  '外資流出要逼近百億元',
  '相關股票都漲',
  '有關股市的消息',
  '跟它相關股價',
  '2005年那一次',
  '臺大電機系畢業',
  '全臺藥局',
  '這一臺波音飛機',
  '用自主技術做的',
  '主機處理器',
  '均線動能轉強',
  '算出估值',
  '眉頭緊鎖',
  '兩個數字疊加在一起',
  '晶片堆疊十二層',
  '兩張圖重疊',
  '流出要比上週多',
  '關股東會什麼事',
  '他回答的問題很好',
  '記者問他他回答現在還不確定',
  '1塊7毛5乘以4',
  '高利率環境',
  '紅海航線繞道',
  '大排長龍',
  '理財策略',
  '開發財車送貨',
  '收回土地',
  '發揮達到極致',
  '這種思維影響很大',
  '電臺播出',
  '兩層板跟八層板',
  '分三層來看',
  '那隻股票',
  '支援新的晶片',
  '穿戴裝置',
  '申報檔案',
  '外資到貨時間',
  '今年收回本金',
  '這一拜大家都很忙',
  'ESIC 這個字照原樣',
  '兩張圖重疊的地方',
  '重疊的股票有三檔',
  '兩份名單重疊的比例',
  '兩份名單重疊的是哪幾檔',
  '那疊的層數也要越來越多',
  '2奈米認證的這個里程碑',
  '全國具有代表性的公司',
  '目標股價',
  '機體掉電的速度',
  '升息跟緊縮政策',
  '那緊縮政策可能是必要的',
  '沒辦法然後他又跌了',
  '把成本一比就知道',
  '避險基金空單',
  '因為颱風關係停班',
  '工廠物流中心',
  '產品開發說明',
  '年尾創新高',
  '微創手術',
  '跟風策略',
  '北歐風裝潢',
  '當充電站變多',
  '這個範圍影響很大',
  '資金無法輪動',
  '族群沒辦法輪動',
  'CPO 要用外置光源',
  '外置雷射',
  '今天加權振幅八百點',
  '漢翔做發動機跟機體',
  '而且紅海航線繞道',
  '兩份名單重疊的是整個族群',
  '每一代都疊的比上一代高',
  '外資絕對坐不住',
  '減了兩成期貨部位',
  '加了一成期貨部位',
  '我今年美股大概賺兩成',
  '那隻能漲停的股票',
]

const JP102_NEW_RULES = [
  ['臺子旗', '臺指期'],
  ['臺子進空單', '臺指期淨空單'],
  ['臺子級金紅單', '臺指期淨空單'],
  ['臺子期清空單', '臺指期淨空單'],
  ['信華這', '信驊這'],
  ['信華一直', '信驊一直'],
  ['信華在', '信驊在'],
  ['信華的', '信驊的'],
  ['一下信華', '一下信驊'],
  ['覺得信華', '覺得信驊'],
  ['手上有信華', '手上有信驊'],
  ['法蘇會', '法說會'],
  ['法稅還沒', '法說還沒'],
  ['當然本一筆', '當然本益比'],
  ['用本一筆', '用本益比'],
  ['本盈一筆', '本益比'],
  ['的財策', '的財測'],
  ['財策它', '財測它'],
  ['財策還是', '財測還是'],
  ['出國管制', '出口管制'],
  ['出國審查', '出口審查'],
  ['上市上位公司', '上市上櫃公司'],
  ['會籤', '會簽'],
  ['籤不籤', '簽不簽'],
  ['川普籤', '川普簽'],
  ['可以籤', '可以簽'],
  ['所以籤', '所以簽'],
  ['美日籤', '美日簽'],
  ['風關前', '封關前'],
  ['離風關', '離封關'],
  ['號風關', '號封關'],
  ['風關會收', '封關會收'],
  ['趁這個廉價', '趁這個連假'],
  ['這個廉價前', '這個連假前'],
  ['廉價完', '連假完'],
  ['這個廉價過後', '這個連假過後'],
  ['慶日年假', '慶日連假'],
  ['先怪代盤', '先怪大盤'],
  ['聲名在聲名', '聲明再聲明'],
  ['流出要逼的', '流出要避的'],
  ['看戲別張佈局', '看戲別當佈局'],
  ['TOTO埋伏', '偷偷埋伏'],
  ['華星科', '華新科'],
  ['酒愛之聲', '韭菜之聲'],
  ['集氣燈號', '景氣燈號'],
  ['選錢之夜', '選前之夜'],
  ['信用平等', '信用評等'],
  ['離拜一', '禮拜一'],
  ['離拜三', '禮拜三'],
  ['離拜五', '禮拜五'],
  ['努特尼克', '盧特尼克'],
  ['努特里克', '盧特尼克'],
  ['市場壓黃仁勳', '市場押黃仁勳'],
  ['佩達', '輝達'],
  ['中華治安', '中華資安'],
  ['就做治安的', '就做資安的'],
  ['疊不到9%', '跌不到9%'],
  ['股價疊那麼多', '股價跌那麼多'],
  ['股價疊成這樣', '股價跌成這樣'],
  ['疊到不可能再疊', '跌到不可能再跌'],
  ['都疊兩層以上', '都跌兩成以上'],
  ['這兩根疊挺', '這兩根跌停'],
  ['投信到貨', '投信倒貨'],
  ['外資到貨給投信', '外資倒貨給投信'],
  ['在到貨的跡象', '在倒貨的跡象'],
  ['看它的跌停加速', '看它的跌停家數'],
  ['天跌停加速在', '天跌停家數在'],
  ['疊了一成期', '跌了一成七'],
  ['投心對坐', '投信對作'],
  ['投薪對坐', '投信對作'],
  ['外置來講', '外資來講'],
  ['外置報告', '外資報告'],
  ['是隻單看', '是只單看'],
  ['兩邊對坐的單子', '兩邊對作的單子'],
  ['芯片', '晶片'],
  ['幾率', '機率'],
  ['通信網絡', '通訊網路'],
  ['網絡', '網路'],
  ['跌了1乘', '跌了1成'],
  ['跌了2乘', '跌了2成'],
  ['跌了3乘', '跌了3成'],
  ['跌了4乘', '跌了4成'],
  ['跌了5乘', '跌了5成'],
  ['跌了6乘', '跌了6成'],
  ['跌了7乘', '跌了7成'],
  ['跌了8乘', '跌了8成'],
  ['跌了9乘', '跌了9成'],
  ['漲了1乘', '漲了1成'],
  ['漲了2乘', '漲了2成'],
  ['漲了3乘', '漲了3成'],
  ['漲了4乘', '漲了4成'],
  ['漲了5乘', '漲了5成'],
  ['漲了6乘', '漲了6成'],
  ['漲了7乘', '漲了7成'],
  ['漲了8乘', '漲了8成'],
  ['漲了9乘', '漲了9成'],
  ['跌1乘', '跌1成'],
  ['跌2乘', '跌2成'],
  ['跌3乘', '跌3成'],
  ['跌4乘', '跌4成'],
  ['跌5乘', '跌5成'],
  ['跌6乘', '跌6成'],
  ['跌7乘', '跌7成'],
  ['跌8乘', '跌8成'],
  ['跌9乘', '跌9成'],
  ['漲1乘', '漲1成'],
  ['漲2乘', '漲2成'],
  ['漲3乘', '漲3成'],
  ['漲4乘', '漲4成'],
  ['漲5乘', '漲5成'],
  ['漲6乘', '漲6成'],
  ['漲7乘', '漲7成'],
  ['漲8乘', '漲8成'],
  ['漲9乘', '漲9成'],
]

const JP102_MUST_NOT_CHANGE = [
  '因為颱風關係停班',
  '颱風關閉機場',
  '市場壓力很大',
  '川普一直施壓聯準會',
  '這個廉價的方案',
  '廉價航空',
  '標籤貼錯了',
  '去廟裡抽籤',
  '書籤夾在那裡',
  '中籤率不高',
  '這隻單看技術面',
  '重疊的是整個市場',
  '兩邊對坐下來談',
  'HBM可以疊不到12層',
  '疊不到10公分高',
  '堆疊的比較多層',
  '外資到貨時間',
  '貨到了貨主那邊',
  '股市下跌加速',
  '跌停加速了融資斷頭',
  '5乘以4',
  '3乘3的格子',
  '漲價乘以數量',
  '理財策略',
  '政府的財政',
  '加強社會治安',
  '治安變好',
  '離拜登上任那天',
  '距離拜會行程',
  '流出要逼近百億',
  '出國旅遊',
  '出國管道',
  '會議簽到',
  '看戲的人',
  '只有本人一筆一筆寫',
  '他回答的問題很好',
  '回答這個問題',
  '臺子上放了東西',
  '舞臺子彈打不穿',
  '我相信華邦電',
  '投信華新科買超',
  '把成本一筆一筆列出來',
  '抽籤什麼時候扣款',
  '持股重疊不到1%',
  'HBM不可能再疊上去',
]

function formatSrtTime(sec) {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0')
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0')
  const s = String(sec % 60).padStart(2, '0')
  return `${h}:${m}:${s},000`
}

test('真實 asr-fixes.json：323 條新增規則命中正確、123 句保護例句不變、群聯貿聯不被吃字', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'build-transcript-real-fixes-'))
  try {
    const ep = path.join(root, 'ep99')
    mkdirSync(ep, { recursive: true })
    assert.equal(JP85_NEW_RULES.length, 209)
    assert.equal(JP102_NEW_RULES.length, 114)
    assert.equal(JP102_MUST_NOT_CHANGE.length, 45)
    const batchRules = [...JP85_NEW_RULES, ...JP102_NEW_RULES]
    const mustNotChange = [...JP85_MUST_NOT_CHANGE, ...JP102_MUST_NOT_CHANGE]
    const cueTexts = [
      ...batchRules.map(([from], i) => `(${i + 1}) ${from}`),
      ...mustNotChange,
      '群聯貿聯都漲',
    ]
    const srt = cueTexts.map((text, i) => (
      `${i + 1}\n${formatSrtTime(i * 2)} --> ${formatSrtTime(i * 2 + 2)}\n${text}\n`
    )).join('\n')
    writeFileSync(path.join(ep, 'fixture.srt'), srt)

    const result = runBuild(toolsDir, ['--root', root, '--srt', 'ep99/fixture.srt'])
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)

    const timing = JSON.parse(readFileSync(path.join(ep, 'transcript-timing.json'), 'utf8'))
    assert.equal(timing.collapsed_duplicate_cues, 0)
    assert.equal(timing.cues.length, 447)

    batchRules.forEach(([from, to], i) => {
      const actual = timing.cues[i].text
      assert.equal(actual, `(${i + 1}) ${to}`, `規則 ${i + 1} (${from} -> ${to}) 輸出不符`)
      assert.equal(actual.includes(from), false, `規則 ${i + 1} 殘留原錯字 ${from}`)
    })

    const keepStart = batchRules.length
    mustNotChange.forEach((sentence, i) => {
      assert.equal(timing.cues[keepStart + i].text, sentence, `保護例句 ${i + 1} 被誤改`)
    })

    const pairText = timing.cues[keepStart + mustNotChange.length].text
    assert.equal(pairText, '群聯、貿聯都漲')
    assert.equal(pairText.includes('群聯茂聯'), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('真實 asr-fixes.json：全部 381 條 global 規則套完符合表值且整套重跑結果不變', () => {
  const fixTable = JSON.parse(readFileSync(path.join(toolsDir, 'asr-fixes.json'), 'utf8'))
  const sortedGlobal = fixTable.global
    .filter(([from, to]) => from !== to)
    .sort((a, b) => b[0].length - a[0].length)
  const applyGlobal = (s) => {
    let out = s
    for (const [from, to] of sortedGlobal) {
      if (!out.includes(from)) continue
      out = out.split(from).join(to)
    }
    return out
  }

  for (const [from, to] of fixTable.global) {
    const first = applyGlobal(from)
    assert.equal(first, to, `global 規則 ${from} -> ${to} 套用後卻得到 ${first}`)
    const second = applyGlobal(first)
    assert.equal(second, first, `global 規則 ${from} -> ${to} 重跑後變成 ${second}`)
  }

  const root = mkdtempSync(path.join(tmpdir(), 'build-transcript-global-idempotent-'))
  try {
    const ep = path.join(root, 'ep99')
    mkdirSync(ep, { recursive: true })
    const makeSrt = (texts) => texts.map((text, i) => (
      `${i + 1}\n${formatSrtTime(i * 2)} --> ${formatSrtTime(i * 2 + 2)}\n${text}\n`
    )).join('\n')

    const inputs = fixTable.global.map(([from], i) => `(${i + 1}) ${from}`)
    writeFileSync(path.join(ep, 'fixture.srt'), makeSrt(inputs))
    const r1 = runBuild(toolsDir, ['--root', root])
    assert.equal(r1.status, 0, `${r1.stdout}\n${r1.stderr}`)
    const t1 = JSON.parse(readFileSync(path.join(ep, 'transcript-timing.json'), 'utf8'))
    assert.equal(t1.collapsed_duplicate_cues, 0)
    assert.equal(t1.cues.length, fixTable.global.length)
    fixTable.global.forEach(([, to], i) => {
      assert.equal(t1.cues[i].text, `(${i + 1}) ${to}`)
    })

    const pass1Texts = t1.cues.map((c) => c.text)
    writeFileSync(path.join(ep, 'fixture.srt'), makeSrt(pass1Texts))
    const r2 = runBuild(toolsDir, ['--root', root])
    assert.equal(r2.status, 0, `${r2.stdout}\n${r2.stderr}`)
    const t2 = JSON.parse(readFileSync(path.join(ep, 'transcript-timing.json'), 'utf8'))
    assert.deepEqual(t2.cues.map((c) => c.text), pass1Texts)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('真實 asr-fixes.json：保留原 58 條、里程移至 ep42、3 條移出並新增 ep78、無重複來源字、全部集別零連鎖撞車、_s2twp_only 對齊 global', () => {
  const fixTable = JSON.parse(readFileSync(path.join(toolsDir, 'asr-fixes.json'), 'utf8'))
  assert.deepEqual(fixTable.global.slice(0, 58), ORIGINAL_GLOBAL_FIXES)
  assert.deepEqual(fixTable.global.slice(58, 267), JP85_NEW_RULES)
  assert.deepEqual(fixTable.global.slice(267, 381), JP102_NEW_RULES)
  assert.equal(fixTable.global.length, 381)

  assert.equal(fixTable.global.some(([from]) => from === '里程'), false, 'global 不應再有 里程')
  assert.equal(fixTable.ep42.some(([from, to]) => from === '里程' && to === '力成'), true, 'ep42 應保留 里程→力成')
  for (const removed of ['隻單看', '疊的是整個市場', '兩邊對坐']) {
    assert.equal(fixTable.global.some(([from]) => from === removed), false, `global 不應再有 ${removed}`)
  }
  assert.deepEqual(fixTable.ep78, [['疊的是整個市場', '跌的是整個市場']])
  assert.ok(fixTable._rules.includes('EP42 到 EP63 不要用這張表重跑：通用規則先跑，會讓那幾集自己的規則對不到原字。'))

  const globalFroms = fixTable.global.map(([from]) => from)
  assert.equal(new Set(globalFroms).size, globalFroms.length, 'global 不可有重複來源字')

  const globalFromSet = new Set(globalFroms)
  assert.deepEqual(fixTable._s2twp_only?.from, ['迴圈融資', '零元件', '外接來講'])
  for (const from of fixTable._s2twp_only.from) {
    assert.ok(globalFromSet.has(from), `_s2twp_only.from 缺少對應 global 規則：${from}`)
  }

  const stage = (key) => (fixTable[key] || [])
    .filter(([from, to]) => from !== to)
    .sort((a, b) => b[0].length - a[0].length)

  const epKeys = Object.keys(fixTable).filter((k) => /^ep[1-9]\d*$/.test(k))
  assert.ok(epKeys.length >= 20, `預期至少 20 個集別，實際 ${epKeys.length}`)
  assert.ok(epKeys.includes('ep42'))
  assert.ok(epKeys.includes('ep65'))
  assert.ok(epKeys.includes('ep78'))

  for (const ep of epKeys) {
    const stages = [['global', stage('global')], [ep, stage(ep)]]
    const fixes = stages.flatMap(([, list]) => list)
    const collisions = []
    for (const [, list] of stages) {
      for (const [fromA, toA] of list) {
        for (const [fromB, toB] of fixes) {
          if (fromA === fromB) continue
          if (toA.includes(fromB)) collisions.push(`${ep}: ${fromA}->${toA} 會再被 ${fromB}->${toB} 吃到`)
        }
      }
    }
    assert.deepEqual(collisions, [], `${ep} 發生連鎖撞車`)
  }
})

test('OpenCC 轉換設定：三支備用轉錄工具皆已移除 s2twp 並改用 s2tw', () => {
  const repoRoot = path.resolve(toolsDir, '../..')
  const targets = [
    'podcast/tools/transcribe-mlx.py',
    'podcast/vendor/transcription/transcribe.py',
    'podcast/tools/run-postrecord-drive.py',
  ]
  for (const rel of targets) {
    const content = readFileSync(path.join(repoRoot, rel), 'utf8')
    assert.equal(content.includes('s2twp'), false, `${rel} 不得殘留 s2twp`)
    assert.equal(content.includes('s2tw'), true, `${rel} 必須使用 s2tw`)
  }
})

test('真實 asr-fixes.json：ep55、ep63、ep65、ep78 集別規則經真 build-transcript.mjs 命中正確', () => {
  const cases = [
    ['ep55', '臺積電的田喜有帶動', '台積電的填息有帶動'],
    ['ep63', '臺積電的發售', '台積電的法說'],
    ['ep65', '齊鴻葉達', '奇鋐、葉達〔ASR·待確認〕'],
    ['ep78', '疊的是整個市場', '跌的是整個市場'],
  ]
  const root = mkdtempSync(path.join(tmpdir(), 'build-transcript-ep-fixes-'))
  try {
    for (const [ep, input, expected] of cases) {
      const epDir = path.join(root, ep)
      mkdirSync(epDir, { recursive: true })
      writeFileSync(path.join(epDir, 'fixture.srt'), `1\n00:00:00,000 --> 00:00:02,000\n${input}\n`)
      const result = spawnSync(
        process.execPath,
        [path.join(toolsDir, 'build-transcript.mjs'), ep, '--root', root, '--srt', `${ep}/fixture.srt`],
        { encoding: 'utf8', env: { ...process.env, PODCAST_PYTHON_BIN: TEST_PYTHON_BIN } },
      )
      assert.equal(result.status, 0, `${ep}: ${result.stdout}\n${result.stderr}`)
      const timing = JSON.parse(readFileSync(path.join(epDir, 'transcript-timing.json'), 'utf8'))
      assert.equal(timing.cues.length, 1)
      assert.equal(timing.cues[0].text, expected, `${ep} (${input}) 輸出不符`)
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('真實 asr-fixes.json：「輝打疊了」經真 build-transcript.mjs 跑一次即變「輝達跌了」', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'build-transcript-huidie-'))
  try {
    const ep = path.join(root, 'ep99')
    mkdirSync(ep, { recursive: true })
    writeFileSync(path.join(ep, 'fixture.srt'), '1\n00:00:00,000 --> 00:00:02,000\n輝打疊了\n')
    const result = runBuild(toolsDir, ['--root', root])
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
    const timing = JSON.parse(readFileSync(path.join(ep, 'transcript-timing.json'), 'utf8'))
    assert.equal(timing.cues.length, 1)
    assert.equal(timing.cues[0].text, '輝達跌了')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
