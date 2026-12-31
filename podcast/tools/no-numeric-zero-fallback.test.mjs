import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const TOOLS_DIR = import.meta.dirname
const SKIP_DIRS = new Set(['testlib', 'test-support', 'fixtures'])
const SKIP_FILE_RE = /\.test\.(mjs|js)$|\.near-miss\.mjs$|\.fixtures\.mjs$/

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
