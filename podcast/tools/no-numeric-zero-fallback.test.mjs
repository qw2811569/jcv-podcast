import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const TOOLS_DIR = import.meta.dirname
const REPO_ROOT = path.resolve(TOOLS_DIR, '../..')
const SKIP_DIRS = new Set(['testlib', 'test-support', 'fixtures'])
const SKIP_FILE_RE = /\.test\.(mjs|js)$|\.near-miss\.mjs$|\.fixtures\.mjs$/
const SKIP_PY_FILE_RE = /(?:^|\/)test_[^/]+\.py$|(?:_test|\.test)\.py$/
const SKIP_PY_PREFIX = 'podcast/data/scanner-sources/'

const PARSER_NAMES = 'Number|num|number|strictNum|strictFinite|strictPositive|marketNumber|firstNumber|officialNonNegative|firstOfficialNumber|parseOfficialNumber|parseTwseDetailNumber|parseInt|parseFloat'
const CALL_START_RE = new RegExp(`\\b(?:${PARSER_NAMES})\\s*\\(`, 'g')
const ASSIGN_PARSED_RE = new RegExp(
  `\\b(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*(?:${PARSER_NAMES})\\s*\\(`,
  'g',
)

// 允許清單：僅限非行情金額（集數編號、音檔秒數、字型計數、模型用量遙測），
// 暫留白名單的離線校準工具（理由照實記載），以及已先行記錄無效格數並 fail-closed 的 witness 重算相容邏輯。
// 每一條必須寫明 reason，且測試會檢查是否過期（stale）。
const ALLOWED_ZERO_FALLBACKS = [
  { file: 'calibrate-flow-tolerance.mjs', match: 'const num = (s) => Number(', reason: '離線容忍度校準工具，其輸出 flow-tolerance-calibration.json 會供 check-market-pack.mjs 讀取；非本次改動範圍，暫留白名單待另案處理' },
  { file: 'check-card-process.mjs', match: 'const episode = Number(', reason: '集數編號解析（非金額）' },
  { file: 'check-card-qa.mjs', match: 'const episode = Number(', reason: '集數編號解析（非金額）' },
  { file: 'check-definition-lock.mjs', match: 'const targetEpisode = Number(', reason: '集數編號解析（非金額）' },
  { file: 'check-holdings-signoff.mjs', match: 'const episodeNumber = Number(', reason: '集數編號解析（非金額）' },
  { file: 'ep-deliverables.check-all.mjs', match: 'const receiptEpisode = Number(', reason: '集數編號解析（非金額）' },
  { file: 'ep-deliverables.check-all.mjs', match: 'const epN = Number(', reason: '集數編號解析（非金額）' },
  { file: 'ep-deliverables.check-all.mjs', match: 'const epNo0 = Number(', reason: '集數編號解析（非金額）' },
  { file: 'ep-deliverables.check-all.mjs', match: 'const epNo = Number(', reason: '集數編號解析（非金額）' },
  { file: 'ep-deliverables.check-all.mjs', match: 'const epNoV = Number(', reason: '集數編號解析（非金額）' },
  { file: 'ep-deliverables.check-all.mjs', match: 'const epNoS = Number(', reason: '集數編號解析（非金額）' },
  { file: 'ep-deliverables.check-all.mjs', match: 'const epNo2 = Number(', reason: '集數編號解析（非金額）' },
  { file: 'export-short-assets.mjs', match: 'const start = Number(parsed.format?.start_time ?? 0)', reason: '音檔起點秒數預設 0（非金額）' },
  { file: 'freeze-published-calls.mjs', match: 'const episodeNumber = Number(', reason: '集數編號解析（非金額）' },
  { file: 'lib/biaotai-disclosure.mjs', match: 'const episodeNumber = (value) => Number(', reason: '集數編號解析（非金額）' },
  { file: 'lib/card-font-integrity.mjs', match: 'Number(font.glyphCount ?? 0)', reason: '字型 glyphCount 計數累加（非金額）' },
  { file: 'lib/cowork-review-contract.mjs', match: 'Number(match[6] ?? 0)', reason: '時間戳選填秒數欄位（非金額）' },
  { file: 'lib/model-usage.mjs', match: 'Number(item?.[name]) || 0', reason: '模型 token／用量遙測加總（非行情／財報金額）' },
  { file: 'lib/model-usage.mjs', match: 'Number(result.usage[fallback]) || 0', reason: '模型 token／用量遙測加總（非行情／財報金額）' },
  { file: 'lib/twse-flow-estimate-basis.mjs', match: 'const shares = parsed ?? 0', reason: '重算前已對非安全整數或負股數累加 invalid_share_cells 並 fail-closed，僅供比對 witness' },
]

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1')
}

function findMatchingCloseParen(source, openParenIndex) {
  let depth = 1
  let quote = null
  for (let i = openParenIndex + 1; i < source.length; i += 1) {
    const ch = source[i]
    if (quote) {
      if (ch === '\\') { i += 1; continue }
      if (ch === quote) quote = null
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue }
    if (ch === '(') depth += 1
    else if (ch === ')') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

function lineNumberAt(source, index) {
  let line = 1
  for (let i = 0; i < index; i += 1) {
    if (source.charCodeAt(i) === 10) line += 1
  }
  return line
}

function scanSource(source) {
  const hits = []
  const seen = new Set()
  const addHit = (line, text) => {
    const key = `${line}\0${text}`
    if (seen.has(key)) return
    seen.add(key)
    hits.push({ line, text })
  }
  const cleaned = stripComments(source)
  const rawLines = cleaned.split('\n')

  // Pass 1: 平衡括號比對（涵蓋單行、括號內跨行、parseOfficialNumber(...) ?? 0、以及右括號後跨行接續）
  CALL_START_RE.lastIndex = 0
  let callMatch
  while ((callMatch = CALL_START_RE.exec(cleaned)) !== null) {
    const openIdx = callMatch.index + callMatch[0].length - 1
    const closeIdx = findMatchingCloseParen(cleaned, openIdx)
    if (closeIdx === -1) continue
    const inner = cleaned.slice(openIdx + 1, closeIdx)
    const after = cleaned.slice(closeIdx + 1)
    if (/(\?\?|\|\|)\s*0\b/.test(inner) || /^\s*(\?\?|\|\|)\s*0\b/.test(after)) {
      const line = lineNumberAt(cleaned, callMatch.index)
      addHit(line, rawLines[line - 1].trim())
    }
  }

  // Pass 2: 先指派給變數、同行或後續再 `varName ?? 0` / `varName || 0`（涵蓋同行與相鄰 20 行）
  for (let i = 0; i < rawLines.length; i += 1) {
    ASSIGN_PARSED_RE.lastIndex = 0
    let match
    while ((match = ASSIGN_PARSED_RE.exec(rawLines[i])) !== null) {
      const name = match[1]
      const useRe = new RegExp(`\\b${name}\\s*(?:\\?\\?|\\|\\|)\\s*0\\b`)
      const sameLineTail = rawLines[i].slice(match.index + match[0].length)
      if (useRe.test(sameLineTail)) {
        addHit(i + 1, rawLines[i].trim())
        continue
      }
      const limit = Math.min(rawLines.length, i + 20)
      for (let j = i + 1; j < limit; j += 1) {
        if (useRe.test(rawLines[j])) {
          addHit(j + 1, rawLines[j].trim())
          break
        }
      }
    }
  }

  return hits
}

function collectProductionFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) collectProductionFiles(full, out)
    } else if (/\.(mjs|js)$/.test(entry.name) && !SKIP_FILE_RE.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

test('掃描器自測：抓得出單行、跨行、parseOfficialNumber、別名函式與同行／跨行暫存變數補 0 寫法，並忽略註解範例', () => {
  assert.equal(scanSource('const x = Number(v) || 0').length, 1)
  assert.equal(scanSource('const x = num(v) ?? 0').length, 1)
  assert.equal(scanSource('const x = Number(v ?? 0)').length, 1)
  assert.equal(scanSource('const x = Number(v)\n  || 0').length, 1)
  assert.equal(scanSource('const x = Number(\n  v,\n) || 0').length, 1)
  assert.equal(scanSource('const x = parseOfficialNumber(v, { table: "T", field: "f" }) ?? 0').length, 1)
  assert.equal(scanSource('const x = strictNum(v) ?? 0').length, 1)
  assert.equal(scanSource('const p = num(v); const y = p ?? 0').length, 1)
  assert.equal(scanSource('const p = num(v)\nconst y = p ?? 0').length, 1)
  assert.equal(scanSource('const x = parseOfficialNumber(v, { table: "T", field: "f" })').length, 0)
  assert.equal(scanSource('// const x = Number(v) || 0').length, 0)
  assert.equal(scanSource('/* const x = num(v) ?? 0 */').length, 0)
})

// Python 正式清單（deploy/vm-runtime-manifest.json）只准減少的 ratchet 允許清單：
// 僅限既有離線研究／排程計數器與非行情排序鍵；scan_biaotai.py 不得出現任何官方欄位補 0。
const PY_ZERO_FALLBACK_RATCHET_MAX = 32
const ALLOWED_PY_ZERO_FALLBACKS = [
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: 'metrics.get("foreign_lots", 0) > 0 and metrics.get("trust_lots", 0) > 0', reason: '離線研究腳本既有欄位讀取（待另案清理，ratchet 鎖住不得新增）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: 'metrics.get("foreign_lots", 0) > 0 or metrics.get("trust_lots", 0) > 0', reason: '離線研究腳本既有欄位讀取（待另案清理，ratchet 鎖住不得新增）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: 'metrics.get("recent2_foreign_lots", 0) > 0', reason: '離線研究腳本既有欄位讀取（待另案清理，ratchet 鎖住不得新增）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: 'and metrics.get("recent2_trust_lots", 0) > 0', reason: '離線研究腳本既有欄位讀取（待另案清理，ratchet 鎖住不得新增）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: 'metrics.get("q_weaker_side_over_adv", 0) >= 0.02', reason: '離線研究腳本既有欄位讀取（待另案清理，ratchet 鎖住不得新增）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: 'foreign = metrics.get("foreign_lots", 0)', reason: '離線研究腳本既有欄位讀取（待另案清理，ratchet 鎖住不得新增）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: 'trust = metrics.get("trust_lots", 0)', reason: '離線研究腳本既有欄位讀取（待另案清理，ratchet 鎖住不得新增）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: 'float(local_metrics.get("foreign_lots") or 0)', reason: '離線研究腳本既有比對讀取（待另案清理，ratchet 鎖住不得新增）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: 'float(local_metrics.get("trust_lots") or 0)', reason: '離線研究腳本既有比對讀取（待另案清理，ratchet 鎖住不得新增）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: 'leader_buckets.get("lt_-10", 0) + leader_buckets.get("-10_to_-3", 0)', reason: '分桶計數直方圖缺桶代表 0 筆（非官方金額）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: 'leader_buckets.get("-3_to_3", 0)', reason: '分桶計數直方圖缺桶代表 0 筆（非官方金額）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: 'leader_buckets.get("3_to_10", 0)', reason: '分桶計數直方圖缺桶代表 0 筆（非官方金額）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: '+ leader_buckets.get("10_to_20", 0)', reason: '分桶計數直方圖缺桶代表 0 筆（非官方金額）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: '+ leader_buckets.get("gt_20", 0)', reason: '分桶計數直方圖缺桶代表 0 筆（非官方金額）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: "pooled['outcome_grade_counts'].get('draw', 0)", reason: '結果等級計數缺鍵代表 0 筆（非官方金額）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: "q1['selected_composition']['market_counts'].get('上市', 0)", reason: '市場別計數缺鍵代表 0 筆（非官方金額）' },
  { file: 'podcast/tools/analyze-pre-spike-chips.py', match: "q1['selected_n_by_week'].get(week.label, 0)", reason: '每週入選檔數計數缺鍵代表 0 筆（非官方金額）' },
  { file: 'podcast/tools/build-ambush-data.py', match: 'ones = _ZH_DIGIT.get(right, 0) if right else 0', reason: '中文數字解析字典查表（非行情金額）' },
  { file: 'podcast/tools/build-ambush-data.py', match: 'return 20 + _ZH_DIGIT.get(s[1:], 0)', reason: '中文數字解析字典查表（非行情金額）' },
  { file: 'podcast/tools/build-ambush-data.py', match: "s.get('筆數', 0) == 0", reason: '來源紀錄筆數欄位檢查（非行情金額）' },
  { file: 'podcast/tools/lib/drive-session/formal-reader.py', match: "sum(r.get('length', 0) for r in rows)", reason: '傳輸批次 byte 長度加總（非行情金額）' },
  { file: 'podcast/tools/lib/finmind_research_guard.py', match: 'retry = _attempts.get(url, 0)', reason: 'HTTP 重試次數計數器（非行情金額）' },
  { file: 'podcast/tools/run-postrecord-drive.py', match: "attempt = previous.get('attempts', 0) + 1", reason: '任務重試次數計數器（非行情金額）' },
  { file: 'podcast/tools/run-postrecord-transcript.py', match: "failures = admission.get('attempts', 0)", reason: '轉錄任務重試次數計數器（非行情金額）' },
  { file: 'podcast/tools/run-postrecord-transcript.py', match: "attempt = previous.get('attempts', 0) + 1", reason: '轉錄任務重試次數計數器（非行情金額）' },
  { file: 'podcast/tools/run-postrecord-transcript.py', match: "attempts = state.get('attempts', 0) + 1", reason: '轉錄任務重試次數計數器（非行情金額）' },
  { file: 'podcast/tools/run-postrecord-transcript.py', match: "admission.get('attempts', 0) >= MAX_ATTEMPTS", reason: '轉錄任務重試次數計數器（非行情金額）' },
  { file: 'podcast/tools/run-postrecord-transcript.py', match: "'attempts': admission.get('attempts', 0)", reason: '轉錄任務重試次數計數器（非行情金額）' },
  { file: 'podcast/tools/scan_biaotai.py', match: "metadata.get('unreadable_cells_count', 0)", reason: '掃描紀錄讀不懂格數顯示預設 0（非官方金額）' },
  { file: 'podcast/tools/scan_biaotai.py', match: 'previous_streak = int((previous or {}).get("trigger_streak_weeks", 0))', reason: '連續觸發週數計數（非官方金額）' },
  { file: 'podcast/tools/scan_biaotai.py', match: 'int(item.get("episode", 0))', reason: '集數編號排序鍵（非官方金額）' },
  { file: 'podcast/tools/scan_biaotai.py', match: 'week.get("episode", 0)', reason: '集數編號排序鍵（非官方金額）' },
]

const PY_PARSER_NAMES = 'number|first_number|_strict_official_non_negative|_parse_official_number|float|int|Decimal'
const PY_CALL_START_RE = new RegExp(`\\b(?:${PY_PARSER_NAMES})\\s*\\(`, 'g')
const PY_ASSIGN_RE = new RegExp(`^\\s*([A-Za-z_][\\w]*)\\s*=\\s*(?:${PY_PARSER_NAMES})\\s*\\(`)
const PY_GET_CALL_RE = /\.get\s*\(/g
const PY_ZERO_LITERAL_RE = /^0(?:\.0+)?$/

function splitTopLevelArgs(source) {
  const args = []
  let depth = 0
  let quote = null
  let start = 0
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i]
    if (quote) {
      if (ch === '\\') { i += 1; continue }
      if (ch === quote) quote = null
      continue
    }
    if (ch === "'" || ch === '"') { quote = ch; continue }
    if (ch === '(' || ch === '[' || ch === '{') depth += 1
    else if (ch === ')' || ch === ']' || ch === '}') depth -= 1
    else if (ch === ',' && depth === 0) {
      args.push(source.slice(start, i))
      start = i + 1
    }
  }
  const tail = source.slice(start)
  if (tail.trim() !== '') args.push(tail)
  return args
}

function stripPythonComments(source) {
  return source.split('\n').map((line) => {
    let quote = null
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]
      if (quote) {
        if (ch === '\\') { i += 1; continue }
        if (ch === quote) quote = null
        continue
      }
      if (ch === "'" || ch === '"') { quote = ch; continue }
      if (ch === '#') return line.slice(0, i)
    }
    return line
  }).join('\n')
}

function scanPythonSource(source) {
  const cleaned = stripPythonComments(source)
  const rawLines = cleaned.split('\n')
  const hits = []
  const seen = new Set()
  const addHit = (line, text) => {
    const key = `${line}\0${text}`
    if (seen.has(key)) return
    seen.add(key)
    hits.push({ line, text })
  }

  // Pass 1: 平衡括號解析解析函式呼叫做 or 0 / or 0.0（排除 0.05、0.5 等非零小數）
  PY_CALL_START_RE.lastIndex = 0
  let callMatch
  while ((callMatch = PY_CALL_START_RE.exec(cleaned)) !== null) {
    const openIdx = callMatch.index + callMatch[0].length - 1
    const closeIdx = findMatchingCloseParen(cleaned, openIdx)
    if (closeIdx === -1) continue
    const inner = cleaned.slice(openIdx + 1, closeIdx)
    const after = cleaned.slice(closeIdx + 1)
    if (/\bor\s+0(?:\.0+)?(?![\w.])/.test(inner) || /^\s*or\s+0(?:\.0+)?(?![\w.])/.test(after)) {
      const line = lineNumberAt(cleaned, callMatch.index)
      addHit(line, rawLines[line - 1].trim())
    }
  }

  // Pass 2: 暫存變數相鄰 20 行内 `or 0` / `if v is None else 0`（排除 0.05、0.5 等非零小數）
  for (let i = 0; i < rawLines.length; i += 1) {
    const assign = rawLines[i].match(PY_ASSIGN_RE)
    if (assign) {
      const name = assign[1]
      const useRe = new RegExp(
        `\\b${name}\\s+or\\s+0(?:\\.0+)?(?![\\w.])|\\b${name}\\s+if\\s+${name}\\s+is\\s+not\\s+None\\s+else\\s+0(?:\\.0+)?(?![\\w.])|\\b0(?:\\.0+)?(?![\\w.])\\s+if\\s+${name}\\s+is\\s+None\\s+else\\s+${name}\\b`,
      )
      const limit = Math.min(rawLines.length, i + 20)
      for (let j = i + 1; j < limit; j += 1) {
        if (useRe.test(rawLines[j])) {
          addHit(j + 1, rawLines[j].trim())
          break
        }
      }
    }
  }

  // Pass 3: 平衡括號 `.get(..., 0)`（含多行）與 `.get(...) or 0` / `.get(...) or 0.0`
  PY_GET_CALL_RE.lastIndex = 0
  let getMatch
  while ((getMatch = PY_GET_CALL_RE.exec(cleaned)) !== null) {
    const openIdx = getMatch.index + getMatch[0].length - 1
    const closeIdx = findMatchingCloseParen(cleaned, openIdx)
    if (closeIdx === -1) continue
    const inner = cleaned.slice(openIdx + 1, closeIdx)
    const after = cleaned.slice(closeIdx + 1)
    const args = splitTopLevelArgs(inner)
    const hasZeroDefault = (args.length >= 2 && PY_ZERO_LITERAL_RE.test(args[1].trim()))
      || args.some((arg) => /^default\s*=\s*0(?:\.0+)?$/.test(arg.trim()))
    if (hasZeroDefault || /^\s*or\s+0(?:\.0+)?(?![\w.])/.test(after)) {
      const line = lineNumberAt(cleaned, getMatch.index)
      addHit(line, rawLines[line - 1].trim())
    }
  }
  return hits
}

function collectManifestPythonFiles() {
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'deploy/vm-runtime-manifest.json'), 'utf8'))
  return manifest.files
    .map((row) => row.path)
    .filter((rel) => rel.endsWith('.py') && !rel.startsWith(SKIP_PY_PREFIX) && !SKIP_PY_FILE_RE.test(rel))
    .sort()
}

test('掃描器自測：抓得出 Python 的 or 0／跨行／first_number／float(.get)／.get(..., 0)／暫存變數，並忽略註解', () => {
  assert.equal(scanPythonSource('x = number(v) or 0.0').length, 1)
  assert.equal(scanPythonSource('x = first_number(\n  d.get("k"),\n) or 0.0').length, 1)
  assert.equal(scanPythonSource('x = float(d.get("k") or 0.0)').length, 1)
  assert.equal(scanPythonSource('x = row.get("cash", 0)').length, 1)
  assert.equal(scanPythonSource('p = number(v)\ny = p or 0.0').length, 1)
  assert.equal(scanPythonSource('p = number(v)\ny = 0.0 if p is None else p').length, 1)
  assert.equal(scanPythonSource('p = number(v)\ny = p if p is not None else 0').length, 1)
  assert.equal(
    scanPythonSource(
      'avg_daily_volume_lots = sum(\n    (row.get("shares") or 0.0) / 1000.0\n    for _, row in week_price_rows\n) / len(trading_days)',
    ).length,
    1,
  )
  assert.equal(
    scanPythonSource(
      'avg_daily_turnover = sum(\n    row.get("turnover") or 0.0\n    for _, row in week_price_rows\n) / len(trading_days)',
    ).length,
    1,
  )
  assert.equal(scanPythonSource('x = row.get("k") or 0.5').length, 0)
  assert.equal(scanPythonSource('x = row.get("k") or 0.05').length, 0)
  assert.equal(scanPythonSource('x = number(v) or 0.05').length, 0)
  assert.equal(scanPythonSource('x = number(v) or 0.5').length, 0)
  assert.equal(scanPythonSource('p = number(v)\ny = p or 0.05').length, 0)
  assert.equal(scanPythonSource('p = number(v)\ny = 0.5 if p is None else p').length, 0)
  assert.equal(scanPythonSource('x = row.get(\n  "shares", 0\n)').length, 1)
  assert.equal(scanPythonSource('x = row.get(\n  "shares",\n  0.0,\n)').length, 1)
  assert.equal(scanPythonSource('x = row.get(\n  "shares",\n  0.5,\n)').length, 0)
  assert.equal(scanPythonSource('x = row.get(foo(a, 0))').length, 0)
  assert.equal(scanPythonSource('x = _parse_official_number(v, table="T", field="f")').length, 0)
  assert.equal(scanPythonSource('# x = number(v) or 0.0').length, 0)
})

test('正式清單 Python 不得出現未列白名單的「讀不懂變 0」（ratchet 只准減少）', () => {
  assert.ok(
    ALLOWED_PY_ZERO_FALLBACKS.length <= PY_ZERO_FALLBACK_RATCHET_MAX,
    `ALLOWED_PY_ZERO_FALLBACKS 只能減少，目前 ${ALLOWED_PY_ZERO_FALLBACKS.length} > 上限 ${PY_ZERO_FALLBACK_RATCHET_MAX}`,
  )
  for (const entry of ALLOWED_PY_ZERO_FALLBACKS) {
    assert.ok(typeof entry.reason === 'string' && entry.reason.trim().length > 0, `${entry.file} 缺允許理由`)
  }
  const matchedAllow = new Set()
  const violations = []
  for (const rel of collectManifestPythonFiles()) {
    const hits = scanPythonSource(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'))
    for (const hit of hits) {
      const idx = ALLOWED_PY_ZERO_FALLBACKS.findIndex((entry) => entry.file === rel && hit.text.includes(entry.match))
      if (idx >= 0) matchedAllow.add(idx)
      else violations.push(`${rel}:${hit.line}: ${hit.text}`)
    }
  }
  assert.deepEqual(
    violations,
    [],
    `發現未列允許清單的 Python 讀不懂補 0 寫法：\n${violations.join('\n')}`,
  )
  const stale = ALLOWED_PY_ZERO_FALLBACKS
    .map((entry, idx) => (matchedAllow.has(idx) ? null : `${entry.file}: ${entry.match}`))
    .filter(Boolean)
  assert.deepEqual(stale, [], `Python 允許清單存在已過期條目（請同步調降 ratchet 上限）：\n${stale.join('\n')}`)
})

test('正式程式不得出現未列白名單的「轉數字後補 0」', () => {
  for (const entry of ALLOWED_ZERO_FALLBACKS) {
    assert.ok(typeof entry.reason === 'string' && entry.reason.trim().length > 0, `${entry.file} 缺允許理由`)
  }
  const matchedAllow = new Set()
  const violations = []
  for (const full of collectProductionFiles(TOOLS_DIR).sort()) {
    const rel = path.relative(TOOLS_DIR, full).split(path.sep).join('/')
    const hits = scanSource(fs.readFileSync(full, 'utf8'))
    for (const hit of hits) {
      const idx = ALLOWED_ZERO_FALLBACKS.findIndex((entry) => entry.file === rel && hit.text.includes(entry.match))
      if (idx >= 0) matchedAllow.add(idx)
      else violations.push(`${rel}:${hit.line}: ${hit.text}`)
    }
  }
  assert.deepEqual(
    violations,
    [],
    `發現未列允許清單的轉數字補 0 寫法：\n${violations.join('\n')}`,
  )
  const stale = ALLOWED_ZERO_FALLBACKS
    .map((entry, idx) => (matchedAllow.has(idx) ? null : `${entry.file}: ${entry.match}`))
    .filter(Boolean)
  assert.deepEqual(stale, [], `允許清單存在已過期條目：\n${stale.join('\n')}`)
})
