import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { rule, SHARED_RULES, SHARED_RULES_PATH } from './lib/shared-rules.mjs'

const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url))
const PODCAST_DIR = path.resolve(TOOLS_DIR, '..')
const REPO_ROOT = path.resolve(PODCAST_DIR, '..')
const SHARED_RULES_PY = path.join(TOOLS_DIR, 'lib', 'shared_rules.py')
const SHARED_RULES_MJS = path.join(TOOLS_DIR, 'lib', 'shared-rules.mjs')
const PROGRAM_EXT = new Set(['.mjs', '.js', '.cjs', '.py'])
const EXCLUDED_DIRS = new Set(['fixtures', 'testlib', 'test-support', 'vendor', 'node_modules', '__pycache__'])
const EXCLUDED_FILES = new Set([
  'podcast/tools/run-negative-fixtures.mjs',
  'podcast/tools/lib/shared-rules.mjs',
  'podcast/tools/lib/shared_rules.py',
])

// 明列例外（只能是「不可動／單獨複製／傳輸層／驗收端刻意獨立」）。
// 每一支都要寫明原因與每個允許字面值鍵的精確出現次數；任何單處漂移或新增出現都會紅。
const PINNED_LITERAL_ALLOWLIST = Object.freeze({
  'podcast/tools/scan_biaotai.py': {
    reason: '不可動（施工單明禁修改；與 JSON 一致性由本測試逐處盯住）',
    counts: {
      'versions.biaotai_rule_a3': 1,
      'versions.selection_policy_a2': 3,
      'versions.selection_policy_a3': 4,
      'versions.selected_prefix_preflight': 4,
      'versions.selected_prefix_union_preflight': 1,
      'versions.episode_slot_contract': 1,
      'versions.market_calendar_contract': 1,
      'versions.q1_latent_profile_id': 1,
      'versions.q2_publication_provenance': 1,
      'versions.r065_policy_version': 1,
      'versions.r065_policy_sha256': 1,
      'versions.q1_daily_one_side_buy': 1,
      'versions.q1_sector_confirmation': 1,
      'versions.sector_board': 1,
    },
  },
  'podcast/tools/lib/market-fetch.mjs': {
    reason: '傳輸層正本（JS 端唯一字面值；避免錄前檢查／監控／測試副本間接載入 JSON）',
    counts: {
      'twse.no_data_status': 1,
    },
  },
  'podcast/tools/blocked-data-mirror.py': {
    reason: '單獨複製：deploy/prepare-blocked-data-mirror.py、deploy/prepare-weekly-market.py',
    counts: {
      'twse.holiday_openapi_url': 1,
      'twse.holiday_year_url_template': 1,
    },
  },
  'podcast/tools/lib/research-mainline-strategy.mjs': {
    reason: '單獨複製：deploy/install-ig-patrol.py、deploy/prepare-blocked-data-mirror.py、deploy/prepare-weekly-market.py',
    counts: {
      'twse.holiday_openapi_url': 2,
      'twse.holiday_year_url_template': 1,
      'twse.holiday_years_schema': 1,
      'twse.holiday_trading_name_pattern': 1,
      'twse.holiday_closed_text_pattern': 1,
    },
  },
  'podcast/tools/lib/twse-holiday-calendar.mjs': {
    reason: '單獨複製：deploy/prepare-blocked-data-mirror.py、deploy/prepare-weekly-market.py',
    counts: {
      'twse.archived_holidays.2026.relative_path': 1,
      'twse.archived_holidays.2026.sha256': 1,
    },
  },
  'podcast/tools/check-biaotai-scan-capability.mjs': {
    reason: '驗收端刻意獨立：核對 scan_biaotai.py 產出與收據',
    counts: {
      'versions.biaotai_rule_a3': 1,
      'versions.selected_prefix_preflight': 1,
      'versions.r065_policy_version': 1,
    },
  },
  'podcast/tools/check-sector-board.mjs': {
    reason: '驗收端刻意獨立：核對 collect-sector-board.mjs 產出，不得與 producer 共讀同一份 JSON',
    counts: {
      'versions.sector_board': 1,
    },
  },
  'podcast/tools/check-ep-return-basis.mjs': {
    reason: '驗收端刻意獨立：核對 collect-sector-board.mjs 產出，不得與 producer 共讀同一份 JSON',
    counts: {
      'versions.sector_board': 2,
    },
  },
  'podcast/tools/lib/recording-checker-boundaries.mjs': {
    reason: '驗收端刻意獨立：核對 sector_board schema',
    counts: {
      'versions.sector_board': 1,
    },
  },
  'podcast/tools/lib/research-mainline-writer-picks.mjs': {
    reason: '驗收端刻意獨立：核對 build-ambush-data.py 產出 manifest schema',
    counts: {
      'versions.ambush_data': 2,
    },
  },
  'podcast/tools/lib/strategy-evaluation.mjs': {
    reason: '驗收端刻意獨立：核對 preflight／selection 收據版本',
    counts: {
      'versions.selected_prefix_preflight': 1,
      'versions.selected_prefix_union_preflight': 1,
      'versions.q1_latent_profile_id': 1,
    },
  },
})

// 第 1 輪審查後移出 shared-rules.json 的 11 組純字面值常數（入口、傳輸層、單獨複製、驗收端）。
// 無任何程式讀 JSON，直接由本測試盯住每組字面值在哪些檔出現幾次、彼此一致且不得擴散。
const LITERAL_PARITY_GROUPS = Object.freeze({
  'literal.biaotai_rule_a2': {
    value: 'v5.1-a2-provisional-r1-2026-08-15',
    files: {
      'podcast/tools/scan_biaotai.py': { count: 1, reason: '不可動' },
      'podcast/tools/check-biaotai-scan-capability.mjs': { count: 1, reason: '驗收端刻意獨立' },
    },
  },
  'literal.q2_entry_policy': {
    value: 'q2-entry-r1-2026-08-14',
    files: {
      'podcast/tools/scan_biaotai.py': { count: 1, reason: '不可動' },
      'podcast/tools/check-biaotai-scan-capability.mjs': { count: 1, reason: '驗收端刻意獨立' },
    },
  },
  'literal.editorial_intake_postclose': {
    value: 'editorial-intake/postclose-delta-v1',
    files: {
      'podcast/tools/scan_biaotai.py': { count: 1, reason: '不可動' },
      'podcast/tools/lib/editorial-intake.mjs': { count: 1, reason: '單獨複製：prepare-blocked-data-mirror / prepare-weekly-market' },
      'podcast/tools/check-editorial-intake.mjs': { count: 1, reason: '驗收端刻意獨立' },
    },
  },
  'literal.biaotai_app_raw': {
    value: 'biaotai-app-raw/v1',
    files: {
      'podcast/tools/scan_biaotai.py': { count: 1, reason: '不可動' },
      'podcast/tools/lib/drive-session/card-materials.mjs': { count: 1, reason: '單獨複製：install-drive-feed.py' },
      'podcast/tools/lib/friday-release-route.mjs': { count: 1, reason: '單獨複製：install-drive-feed.py' },
    },
  },
  'literal.biaotai_app_raw_complete': {
    value: 'biaotai-app-raw-complete/v1',
    files: {
      'podcast/tools/scan_biaotai.py': { count: 1, reason: '不可動' },
      'podcast/tools/lib/drive-session/card-materials.mjs': { count: 1, reason: '單獨複製：install-drive-feed.py' },
      'podcast/tools/lib/friday-release-route.mjs': { count: 1, reason: '單獨複製：install-drive-feed.py' },
    },
  },
  'literal.drive_candidate_runtime': {
    value: 'drive-candidate-runtime/v1',
    files: {
      'podcast/tools/run-drive-receive-tick.py': { count: 1, reason: '入口（需在設定檔損壞時維持 exit 2／錯誤回執）' },
      'podcast/tools/run-drive-candidate-delivery.mjs': { count: 1, reason: '入口／傳輸層' },
      'podcast/tools/lib/lane-health-watch.mjs': { count: 1, reason: '監控' },
    },
  },
  'literal.drive_card_materials': {
    value: 'drive-card-materials/v1',
    files: {
      'podcast/tools/drive-cycle.py': { count: 1, reason: '單獨複製：install-drive-feed.py' },
      'podcast/tools/lib/drive-session/card-materials.mjs': { count: 1, reason: '單獨複製：install-drive-feed.py' },
    },
  },
  'literal.drive_card_receive': {
    value: 'drive-card-receive/v1',
    files: {
      'podcast/tools/discover-drive-deliveries.py': { count: 1, reason: '入口（需維持既有錯誤回報）' },
      'podcast/tools/render-received-cards.mjs': { count: 1, reason: '驗收端刻意獨立' },
    },
  },
  'literal.ig_independent_visual_read': {
    value: 'ig-independent-visual-read/v1',
    files: {
      'podcast/tools/ig-patrol.py': { count: 1, reason: '單獨複製：install-ig-patrol.py' },
      'podcast/tools/lib/instagram-publication.mjs': { count: 1, reason: '單獨複製：install-ig-patrol.py' },
    },
  },
  'literal.ig_live_fetch': {
    value: 'ig-live-fetch/v1',
    files: {
      'podcast/tools/public-release-context.py': { count: 2, reason: '單獨複製：install-ig-patrol.py' },
      'podcast/tools/lib/instagram-publication.mjs': { count: 1, reason: '單獨複製：install-ig-patrol.py' },
    },
  },
  'literal.vm_runtime_manifest': {
    value: 'podcast-vm-runtime/v1',
    files: {
      'podcast/tools/run-drive-receive-tick.py': { count: 1, reason: '入口（需維持 exit 2／錯誤回執）' },
      'podcast/tools/run-temporary-vm-lane.mjs': { count: 1, reason: '入口（需維持啟動失敗回執與通知）' },
      'podcast/tools/run-postrecord-transcript.py': { count: 1, reason: '單獨複製：prepare-transcript-feed.py' },
    },
  },
})

const ISOLATED_JS_ENTRYPOINTS = Object.freeze([
  'podcast/tools/run-temporary-vm-lane.mjs',
  'podcast/tools/run-drive-candidate-delivery.mjs',
  'podcast/tools/lib/lane-health-watch.mjs',
  'podcast/tools/podcast-recording-preflight.mjs',
])

const ISOLATED_PY_ENTRYPOINTS = Object.freeze([
  'podcast/tools/run-drive-receive-tick.py',
  'podcast/tools/discover-drive-deliveries.py',
])

function buildWatchedConstants(rules) {
  const watched = [
    ['twse.no_data_status', rules.twse.no_data_status],
    ['twse.holiday_openapi_url', rules.twse.holiday_openapi_url],
    ['twse.holiday_year_url_template', rules.twse.holiday_year_url_template],
    ['twse.holiday_years_schema', rules.twse.holiday_years_schema],
    ['twse.holiday_trading_name_pattern', rules.twse.holiday_trading_name_pattern],
    ['twse.holiday_closed_text_pattern', rules.twse.holiday_closed_text_pattern],
    ['twse.archived_holidays.2026.relative_path', rules.twse.archived_holidays['2026'].relative_path],
    ['twse.archived_holidays.2026.sha256', rules.twse.archived_holidays['2026'].sha256],
    ['twse.archived_holidays.2027.relative_path', rules.twse.archived_holidays['2027'].relative_path],
    ['twse.archived_holidays.2027.sha256', rules.twse.archived_holidays['2027'].sha256],
    ['legacy.holiday_start_label', '開始交易日'],
  ]
  for (const [key, value] of Object.entries(rules.versions)) {
    watched.push([`versions.${key}`, value])
  }
  return watched
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function stripCommentLines(text, ext) {
  let inBlockComment = false
  return text.split(/\r?\n/).map((line) => {
    const trimmed = line.trim()
    if (ext === '.py') return trimmed.startsWith('#') ? '' : line
    if (inBlockComment) { if (trimmed.includes('*/')) inBlockComment = false; return '' }
    if (trimmed.startsWith('//')) return ''
    if (trimmed.startsWith('/*')) { if (!trimmed.includes('*/')) inBlockComment = true; return '' }
    return line
  }).join('\n')
}

function candidateLiteralsFor(value, rel) {
  const candidates = [value]
  if (rel.startsWith('podcast/tools/lib/') && value.startsWith('lib/')) {
    candidates.push(`./${value.slice(4)}`)
  }
  return candidates
}

function countConstantMatches(code, value, ext, rel = '') {
  let count = 0
  for (const candidate of candidateLiteralsFor(value, rel)) {
    const escaped = escapeRegExp(candidate)
    const quotedRe = new RegExp(`['"]${escaped}['"]`, 'gu')
    count += (code.match(quotedRe) ?? []).length
    if (ext !== '.py') {
      const backtickRe = new RegExp(`\`${escaped}\``, 'gu')
      count += (code.match(backtickRe) ?? []).length
      if (candidate.includes('{year}')) {
        const templateValue = escaped.replace('\\{year\\}', '\\$\\{year\\}')
        const templateRe = new RegExp(`\`${templateValue}\``, 'gu')
        count += (code.match(templateRe) ?? []).length
      }
      if (candidate.includes('|') || candidate.startsWith('(?:')) {
        const regexRe = new RegExp(`/${escaped}/u?`, 'gu')
        count += (code.match(regexRe) ?? []).length
      }
    }
  }
  return count
}

function isTestFile(name) {
  return /\.test\.(?:mjs|js|cjs|py)$/u.test(name) || /\.fixtures\.mjs$/u.test(name) || /^test_.*\.py$/u.test(name) || /_test\.py$/u.test(name)
}

function collectProductionFiles(dir, relPrefix = 'podcast/tools') {
  const results = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue
      results.push(...collectProductionFiles(path.join(dir, entry.name), `${relPrefix}/${entry.name}`))
      continue
    }
    const ext = path.extname(entry.name)
    if (!PROGRAM_EXT.has(ext) || isTestFile(entry.name)) continue
    const rel = `${relPrefix}/${entry.name}`
    if (EXCLUDED_FILES.has(rel)) continue
    results.push({ rel, fullPath: path.join(dir, entry.name), ext })
  }
  return results.sort((a, b) => a.rel.localeCompare(b.rel))
}

function findDuplicateRuleHits(fileContents, watched, allowlist = PINNED_LITERAL_ALLOWLIST) {
  const hits = []
  for (const [rel, rawText] of fileContents) {
    const ext = path.extname(rel)
    const code = stripCommentLines(rawText, ext)
    const allowedCounts = allowlist[rel]?.counts ?? {}
    for (const [key, value] of watched) {
      const actual = countConstantMatches(code, value, ext, rel)
      if (actual === 0) continue
      if (!Object.hasOwn(allowedCounts, key)) {
        hits.push(`${rel}: forbidden duplicate literal ${key}=${JSON.stringify(value)} (count=${actual})`)
      }
    }
    if (ext === '.py' && countConstantMatches(code, '最後交易日', '.py', rel) > 0) {
      hits.push(`${rel}: forbidden duplicate literal legacy.holiday_last_label="最後交易日"`)
    }
  }
  return hits
}

function findAllowlistParityErrors(fileContents, watchedMap, allowlist = PINNED_LITERAL_ALLOWLIST) {
  const errors = []
  for (const [rel, spec] of Object.entries(allowlist)) {
    if (!spec.reason || !spec.reason.trim()) {
      errors.push(`${rel}: allowlist entry missing reason`)
    }
    const rawText = fileContents.get(rel)
    if (rawText === undefined) {
      errors.push(`${rel}: allowlisted file missing`)
      continue
    }
    const ext = path.extname(rel)
    const code = stripCommentLines(rawText, ext)
    for (const [key, expected] of Object.entries(spec.counts)) {
      const value = watchedMap.get(key)
      if (value === undefined) {
        errors.push(`${rel}: unknown allowlist key ${key}`)
        continue
      }
      const actual = countConstantMatches(code, value, ext, rel)
      if (actual !== expected) {
        errors.push(`${rel}: pinned literal ${key}=${JSON.stringify(value)} count mismatch (expected=${expected}, actual=${actual})`)
      }
    }
  }
  return errors
}

function findLiteralGroupErrors(fileContents, groups = LITERAL_PARITY_GROUPS) {
  const errors = []
  for (const [groupKey, group] of Object.entries(groups)) {
    for (const [rel, spec] of Object.entries(group.files)) {
      if (!spec.reason || !spec.reason.trim()) {
        errors.push(`${groupKey} / ${rel}: missing reason`)
      }
      const rawText = fileContents.get(rel)
      if (rawText === undefined) {
        errors.push(`${groupKey} / ${rel}: listed file missing`)
        continue
      }
      const ext = path.extname(rel)
      const code = stripCommentLines(rawText, ext)
      const actual = countConstantMatches(code, group.value, ext, rel)
      if (actual !== spec.count) {
        errors.push(`${groupKey} / ${rel}: count mismatch for ${JSON.stringify(group.value)} (expected=${spec.count}, actual=${actual})`)
      }
    }
    for (const [rel, rawText] of fileContents) {
      if (Object.hasOwn(group.files, rel)) continue
      const ext = path.extname(rel)
      const code = stripCommentLines(rawText, ext)
      const actual = countConstantMatches(code, group.value, ext, rel)
      if (actual > 0) {
        errors.push(`${groupKey} / ${rel}: forbidden extra literal ${JSON.stringify(group.value)} (count=${actual})`)
      }
    }
  }
  return errors
}

function checkJsStaticIsolation(entryAbsPaths, forbiddenAbsPath) {
  const script = `
    import fs from 'node:fs'
    import path from 'node:path'
    import { SourceTextModule } from 'node:vm'
    import { isBuiltin } from 'node:module'
    const [forbidden, entriesJson] = process.argv.slice(1)
    const entries = JSON.parse(entriesJson)
    const forbiddenNorm = path.resolve(forbidden)
    const violations = []
    for (const entry of entries) {
      const seen = new Map()
      const queue = [[path.resolve(entry), [path.resolve(entry)]]]
      while (queue.length) {
        const [cur, chain] = queue.shift()
        if (seen.has(cur)) continue
        seen.set(cur, chain)
        if (cur === forbiddenNorm) {
          violations.push({ entry: path.resolve(entry), chain })
          continue
        }
        if (!fs.existsSync(cur) || !/\\.(?:mjs|js|cjs)$/u.test(cur)) continue
        const src = fs.readFileSync(cur, 'utf8')
        const mod = new SourceTextModule(src, { identifier: cur })
        for (const spec of mod.dependencySpecifiers) {
          if (isBuiltin(spec) || !spec.startsWith('.')) continue
          const target = path.resolve(path.dirname(cur), spec)
          if (!seen.has(target)) queue.push([target, [...chain, target]])
        }
      }
    }
    console.log(JSON.stringify(violations))
  `
  const proc = spawnSync(
    process.execPath,
    ['--experimental-vm-modules', '--input-type=module', '-e', script, forbiddenAbsPath, JSON.stringify(entryAbsPaths)],
    { encoding: 'utf8', timeout: 20_000 },
  )
  assert.equal(proc.status, 0, proc.stderr || proc.stdout)
  return JSON.parse(proc.stdout)
}

function checkPyStaticIsolation(entryAbsPaths) {
  const script = `
import ast, json, pathlib, sys
violations = []
for raw in json.loads(sys.argv[1]):
    p = pathlib.Path(raw)
    tree = ast.parse(p.read_text(encoding='utf-8'), filename=str(p))
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if 'shared_rules' in alias.name:
                    violations.append({'entry': raw, 'line': node.lineno, 'detail': alias.name})
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ''
            if 'shared_rules' in mod:
                violations.append({'entry': raw, 'line': node.lineno, 'detail': mod})
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            if 'shared_rules' in node.value or 'shared-rules.json' in node.value or 'shared-rules.mjs' in node.value:
                violations.append({'entry': raw, 'line': node.lineno, 'detail': node.value})
print(json.dumps(violations, ensure_ascii=False))
`
  const proc = spawnSync('python3', ['-c', script, JSON.stringify(entryAbsPaths)], {
    encoding: 'utf8',
    timeout: 15_000,
  })
  assert.equal(proc.status, 0, proc.stderr || proc.stdout)
  return JSON.parse(proc.stdout)
}

function loadPythonRules(targetPath) {
  const code = [
    'import importlib.util, json, sys',
    'spec = importlib.util.spec_from_file_location("shared_rules", sys.argv[1])',
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'print(json.dumps(mod.load_shared_rules(sys.argv[2]), ensure_ascii=False))',
  ].join('\n')
  return spawnSync('python3', ['-c', code, SHARED_RULES_PY, targetPath], {
    encoding: 'utf8',
    timeout: 15_000,
  })
}

test('JS 與 Python loader 讀到完全相同的 shared-rules.json', () => {
  const proc = loadPythonRules(SHARED_RULES_PATH)
  assert.equal(proc.status, 0, proc.stderr)
  const pyRules = JSON.parse(proc.stdout)
  assert.deepEqual(pyRules, SHARED_RULES)
})

test('JS rule() 缺格，與 Python loader 缺檔、壞 JSON、少一格皆當場停並點名檔與格', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp112-shared-rules-'))
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }))
  const baseDoc = JSON.parse(fs.readFileSync(SHARED_RULES_PATH, 'utf8'))

  const missingPath = path.join(tmpDir, 'missing.json')
  const pyMissing = loadPythonRules(missingPath)
  assert.notEqual(pyMissing.status, 0)
  assert.ok(pyMissing.stderr.includes(missingPath), pyMissing.stderr)

  const badJsonPath = path.join(tmpDir, 'bad.json')
  fs.writeFileSync(badJsonPath, '{not-json')
  const pyBadJson = loadPythonRules(badJsonPath)
  assert.notEqual(pyBadJson.status, 0)
  assert.ok(pyBadJson.stderr.includes(badJsonPath), pyBadJson.stderr)

  const doc = structuredClone(baseDoc)
  delete doc.versions.ambush_data
  const missingKeyPath = path.join(tmpDir, 'missing_key.json')
  fs.writeFileSync(missingKeyPath, JSON.stringify(doc))
  assert.throws(
    () => rule('versions.ambush_data', doc, missingKeyPath),
    (err) => err.message.includes(missingKeyPath) && err.message.includes('versions.ambush_data'),
  )
  const pyRuleCode = [
    'import importlib.util, sys',
    'spec = importlib.util.spec_from_file_location("shared_rules", sys.argv[1])',
    'mod = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(mod)',
    'mod.rule("versions.ambush_data", mod.load_shared_rules(sys.argv[2]), sys.argv[2])',
  ].join('\n')
  const pyMissingKey = spawnSync('python3', ['-c', pyRuleCode, SHARED_RULES_PY, missingKeyPath], { encoding: 'utf8', timeout: 15_000 })
  assert.notEqual(pyMissingKey.status, 0)
  assert.ok(pyMissingKey.stderr.includes(missingKeyPath) && pyMissingKey.stderr.includes('versions.ambush_data'), pyMissingKey.stderr)
})

test('shared-rules.json 每個 versions 欄位都有非測試產出端實際讀取', () => {
  const files = collectProductionFiles(TOOLS_DIR)
  const combined = files.map((item) => fs.readFileSync(item.fullPath, 'utf8')).join('\n')
  const unused = Object.keys(SHARED_RULES.versions).filter(
    (key) => !new RegExp(`rule\\(['"]versions\\.${escapeRegExp(key)}['"]\\)`, 'u').test(combined),
  )
  assert.deepEqual(unused, [])
})

test('第 1、2、4 項明列常數不得出現在第二處；留字面值檔逐處精確核對；11 組純字面值彼此一致', () => {
  const watched = buildWatchedConstants(SHARED_RULES)
  const watchedMap = new Map(watched)
  const files = collectProductionFiles(TOOLS_DIR)
  const fileContents = new Map(files.map((item) => [item.rel, fs.readFileSync(item.fullPath, 'utf8')]))

  const duplicates = findDuplicateRuleHits(fileContents, watched)
  assert.deepEqual(duplicates, [])

  const parityErrors = findAllowlistParityErrors(fileContents, watchedMap)
  assert.deepEqual(parityErrors, [])

  const literalErrors = findLiteralGroupErrors(fileContents)
  assert.deepEqual(literalErrors, [])
})

test('七支入口／傳輸／監控／錄前檢查檔靜態依賴絕不碰觸 shared-rules', () => {
  const jsEntries = ISOLATED_JS_ENTRYPOINTS.map((rel) => path.join(REPO_ROOT, rel))
  const jsViolations = checkJsStaticIsolation(jsEntries, SHARED_RULES_MJS)
  assert.deepEqual(jsViolations, [])

  const pyEntries = ISOLATED_PY_ENTRYPOINTS.map((rel) => path.join(REPO_ROOT, rel))
  const pyViolations = checkPyStaticIsolation(pyEntries)
  assert.deepEqual(pyViolations, [])
})

test('反例牙齒：重複、反引號字串、封存路徑、多處檔單處漂移、純字面值漂移、入口引用 loader 都會立刻紅', (t) => {
  const watched = buildWatchedConstants(SHARED_RULES)
  const watchedMap = new Map(watched)

  // Every watched constant placed in a synthetic non-allowlisted JS/PY file must be caught.
  for (const [key, value] of watched) {
    const synthetic = new Map([
      ['podcast/tools/fake-dup.mjs', `export const X = ${JSON.stringify(value)}\n`],
      ['podcast/tools/fake_dup.py', `X = ${JSON.stringify(value)}\n`],
    ])
    const hits = findDuplicateRuleHits(synthetic, [[key, value]])
    assert.equal(hits.length, 2, `Expected 2 hits for ${key}, got: ${hits.join('; ')}`)
  }

  // Legacy Python holiday label '最後交易日' must also be caught in Python files.
  const legacyPyHits = findDuplicateRuleHits(
    new Map([['podcast/tools/fake_dup.py', "if '最後交易日' in name:\n    pass\n"]]),
    watched,
  )
  assert.ok(legacyPyHits.some((msg) => msg.includes('legacy.holiday_last_label')))

  // Plain JS backtick literal duplicates must be caught.
  const backtickHits = findDuplicateRuleHits(
    new Map([['podcast/tools/fake-dup.mjs', 'const v = `sector-board/v1`\n']]),
    watched,
  )
  assert.ok(backtickHits.some((msg) => msg.includes('versions.sector_board')))

  // Archived holiday relative path duplicates (full and lib-relative) must be caught.
  const archivedPathHits = findDuplicateRuleHits(
    new Map([
      ['podcast/tools/fake-dup.mjs', "const p = 'lib/twse-holiday-schedule/holidaySchedule-2026.json'\n"],
      ['podcast/tools/lib/fake-dup.mjs', "const p = './twse-holiday-schedule/holidaySchedule-2026.json'\n"],
    ]),
    watched,
  )
  assert.equal(archivedPathHits.length, 2, archivedPathHits.join('; '))

  // Drifting archived holiday relative path in lib/twse-holiday-calendar.mjs must fail parity.
  const calPath = path.join(PODCAST_DIR, 'tools', 'lib', 'twse-holiday-calendar.mjs')
  const driftedCal = fs.readFileSync(calPath, 'utf8').replace(
    './twse-holiday-schedule/holidaySchedule-2026.json',
    './twse-holiday-schedule/holidaySchedule-2099.json',
  )
  const calErrs = findAllowlistParityErrors(
    new Map([['podcast/tools/lib/twse-holiday-calendar.mjs', driftedCal]]),
    watchedMap,
    { 'podcast/tools/lib/twse-holiday-calendar.mjs': PINNED_LITERAL_ALLOWLIST['podcast/tools/lib/twse-holiday-calendar.mjs'] },
  )
  assert.ok(
    calErrs.some((msg) => msg.includes('twse.archived_holidays.2026.relative_path') && msg.includes('expected=1, actual=0')),
    calErrs.join('; '),
  )

  // Single-occurrence drift in multi-occurrence scan_biaotai.py (3 of 4 remain) MUST fail.
  const scanPath = path.join(PODCAST_DIR, 'tools', 'scan_biaotai.py')
  const driftedScan = fs.readFileSync(scanPath, 'utf8').replace(
    SHARED_RULES.versions.selected_prefix_preflight,
    'selected-prefix-preflight-DRIFTED',
  )
  const scanErrs = findAllowlistParityErrors(
    new Map([['podcast/tools/scan_biaotai.py', driftedScan]]),
    watchedMap,
    { 'podcast/tools/scan_biaotai.py': PINNED_LITERAL_ALLOWLIST['podcast/tools/scan_biaotai.py'] },
  )
  assert.ok(
    scanErrs.some((msg) => msg.includes('versions.selected_prefix_preflight') && msg.includes('expected=4, actual=3')),
    `Expected single-occurrence drift error (expected=4, actual=3), got: ${scanErrs.join('; ')}`,
  )

  // Single-occurrence drift in multi-occurrence lib/research-mainline-strategy.mjs (1 of 2 remains) MUST fail.
  const rmsPath = path.join(PODCAST_DIR, 'tools', 'lib', 'research-mainline-strategy.mjs')
  const driftedRms = fs.readFileSync(rmsPath, 'utf8').replace(
    SHARED_RULES.twse.holiday_openapi_url,
    'https://example.invalid/drifted',
  )
  const rmsErrs = findAllowlistParityErrors(
    new Map([['podcast/tools/lib/research-mainline-strategy.mjs', driftedRms]]),
    watchedMap,
    { 'podcast/tools/lib/research-mainline-strategy.mjs': PINNED_LITERAL_ALLOWLIST['podcast/tools/lib/research-mainline-strategy.mjs'] },
  )
  assert.ok(
    rmsErrs.some((msg) => msg.includes('twse.holiday_openapi_url') && msg.includes('expected=2, actual=1')),
    `Expected single-occurrence drift error (expected=2, actual=1), got: ${rmsErrs.join('; ')}`,
  )

  // Literal-only group drift and unauthorized duplicate MUST fail.
  const dcGroup = { 'literal.drive_candidate_runtime': LITERAL_PARITY_GROUPS['literal.drive_candidate_runtime'] }
  const dcErrs = findLiteralGroupErrors(
    new Map([
      ['podcast/tools/run-drive-receive-tick.py', "s = 'drive-candidate-runtime/v1'\n"],
      ['podcast/tools/run-drive-candidate-delivery.mjs', "const s = 'drive-candidate-runtime/v99'\n"],
      ['podcast/tools/lib/lane-health-watch.mjs', "const s = 'drive-candidate-runtime/v1'\n"],
      ['podcast/tools/fake-extra.mjs', "const s = 'drive-candidate-runtime/v1'\n"],
    ]),
    dcGroup,
  )
  assert.ok(dcErrs.some((msg) => msg.includes('run-drive-candidate-delivery.mjs') && msg.includes('expected=1, actual=0')), dcErrs.join('; '))
  assert.ok(dcErrs.some((msg) => msg.includes('fake-extra.mjs') && msg.includes('forbidden extra literal')), dcErrs.join('; '))

  // Entrypoint isolation teeth (direct JS, indirect JS, and Python reference).
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp112-iso-'))
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }))
  const fakeShared = path.join(tmpDir, 'shared-rules.mjs')
  const fakeMid = path.join(tmpDir, 'mid.mjs')
  const fakeDirect = path.join(tmpDir, 'direct.mjs')
  const fakeIndirect = path.join(tmpDir, 'indirect.mjs')
  const fakePy = path.join(tmpDir, 'entry.py')
  fs.writeFileSync(fakeShared, 'export const SHARED_RULES = {}\n')
  fs.writeFileSync(fakeMid, "import { SHARED_RULES } from './shared-rules.mjs'\nexport { SHARED_RULES }\n")
  fs.writeFileSync(fakeDirect, "import { SHARED_RULES } from './shared-rules.mjs'\nconsole.log(SHARED_RULES)\n")
  fs.writeFileSync(fakeIndirect, "import { SHARED_RULES } from './mid.mjs'\nconsole.log(SHARED_RULES)\n")
  fs.writeFileSync(fakePy, "from pathlib import Path\np = Path(__file__).parent / 'lib' / 'shared_rules.py'\n")

  const jsIsoErrs = checkJsStaticIsolation([fakeDirect, fakeIndirect], fakeShared)
  assert.equal(jsIsoErrs.length, 2, JSON.stringify(jsIsoErrs))
  const pyIsoErrs = checkPyStaticIsolation([fakePy])
  assert.equal(pyIsoErrs.length, 1, JSON.stringify(pyIsoErrs))
})

// JP-119：除了共用正本、行內迴圈／單行位移與非法輸入行為不同的保留檔（見 .tmp/not-merged.md），
// 其他非測試 JS 檔不得再手寫日期加減函式。
const DATE_ARITHMETIC_PATTERNS = Object.freeze([
  ['setDate', /\.set(?:UTC)?Date\s*\((?!\s*0\s*\))/gu],
  ['dateUtcAdd', /Date\.UTC\s*\([^,]+,[^,]+,(?:[^,()]|\([^()]*\))*[+-]\s*(?:\d+|days|delta|offset|n)\b/gu],
  ['epochDayShift', /(?:[+-]\s*(?:[^\n;]*?\s*\*\s*)?86_?400_?000|86_?400_?000\s*\*\s*\w+)/gu],
])

const PINNED_DATE_ARITHMETIC_ALLOWLIST = Object.freeze({
  'podcast/tools/lib/calendar-date.mjs': { reason: '正本', counts: { setDate: 1 } },
  // 行內迴圈／單行位移／毫秒差比較（施工單明定不動或非日期加減）
  'podcast/tools/blocked-data-calendar.mjs': { reason: '行內年度迴圈步進', counts: { setDate: 1 } },
  'podcast/tools/build-cowork-brief.mjs': { reason: '非加減：14 日時差比較 (> 14 * 86400000)', counts: { epochDayShift: 1 } },
  'podcast/tools/build-research-market-history.mjs': { reason: '行內 14 日迴圈位移', counts: { setDate: 1 } },
  'podcast/tools/collect-reveal-daily.mjs': { reason: '行內迴圈步進', counts: { setDate: 1 } },
  'podcast/tools/lib/card-registry-source.mjs': { reason: '非加減：2 日時差比較 (!== 2 * 86400000)', counts: { epochDayShift: 1 } },
  'podcast/tools/lib/instagram-publication.mjs': { reason: '行內找首交易日迴圈', counts: { setDate: 1 } },
  'podcast/tools/lib/q1-sector-confirmation.mjs': { reason: '行內週五推回週一單行位移', counts: { setDate: 1 } },
  'podcast/tools/lib/research-mainline-inspect.mjs': { reason: '行內序列預期週五計算', counts: { setDate: 1 } },
  'podcast/tools/lib/research-mainline-strategy.mjs': { reason: '行內 nextMondayAfter 迴圈', counts: { setDate: 1 } },
  'podcast/tools/lib/strategy-evaluation.mjs': { reason: '行內 expectedWeekdays 迴圈', counts: { setDate: 1 } },
  'podcast/tools/notify-research-mainline-startup.mjs': { reason: '行內明日計算', counts: { setDate: 1 } },
  'podcast/tools/prepare-drive-session.mjs': { reason: '行內下週一／週日計算', counts: { setDate: 2 } },
  'podcast/tools/record-research-mainline-correction.mjs': { reason: '行內前一日迴圈', counts: { setDate: 1 } },
  'podcast/tools/record-research-mainline-missed.mjs': { reason: '行內序列預期週五計算', counts: { setDate: 1 } },
  'podcast/tools/run-podcast-card-job.mjs': { reason: '行內隔日計算', counts: { setDate: 1 } },
  'podcast/tools/selection-validation.mjs': { reason: '非加減時差比較＋行內 baselineMs 迴圈', counts: { epochDayShift: 2 } },
  'podcast/tools/settle-research-mainline.mjs': { reason: '行內前七日／前一日迴圈', counts: { setDate: 2 } },
  'podcast/tools/study-twse-flow-estimate-basis.mjs': { reason: '行內回溯交易日迴圈', counts: { epochDayShift: 1 } },
  // 非法輸入行為或簽章與共用 addCalendarDays 不同（保留不動，明細見 .tmp/not-merged.md）
  'podcast/tools/build-corporate-action-ledger.mjs': { reason: '未合併：非法日期行為不同（舊進位或 RangeError）', counts: { setDate: 1 } },
  'podcast/tools/check-biaotai-scan-capability.mjs': { reason: '未合併：非法日期行為不同＋行內隔日計算', counts: { setDate: 1, epochDayShift: 1 } },
  'podcast/tools/check-industry-map-curriculum.mjs': { reason: '未合併：非法日期丟 TypeError', counts: { epochDayShift: 1 } },
  'podcast/tools/check-ma20-coverage.mjs': { reason: '未合併：非法日期行為不同', counts: { setDate: 1 } },
  'podcast/tools/collect-market-pack.mjs': { reason: '未合併：非法日期行為不同', counts: { setDate: 1 } },
  'podcast/tools/lib/friday-carousel-presentation.mjs': { reason: '未合併：非法日期行為不同', counts: { setDate: 1 } },
  'podcast/tools/lib/friday-published-ledger.mjs': { reason: '未合併：非法日期行為不同', counts: { setDate: 1 } },
  'podcast/tools/lib/research-mainline-preflight.mjs': { reason: '未合併：非法日期錯誤訊息不同／靜默進位', counts: { setDate: 2 } },
  'podcast/tools/lib/review-projection.mjs': { reason: '未合併：閉包操作 today (taipeiDate)，非 ISO 字串簽章', counts: { setDate: 1 } },
  'podcast/tools/lib/strategy-evaluation-loop.mjs': { reason: '未合併：非法日期錯誤訊息不同／靜默進位＋迴圈', counts: { setDate: 2 } },
  'podcast/tools/lib/wednesday-market-projection.mjs': { reason: '未合併：L179 依賴非法日期進位不丟錯', counts: { setDate: 1 } },
  'podcast/tools/podcast-biaotai-preview.mjs': { reason: '未合併：非法日期行為不同', counts: { setDate: 1 } },
  'podcast/tools/podcast-recording-preflight.mjs': { reason: '未合併：非法日期行為不同', counts: { setDate: 1 } },
  'podcast/tools/prepare-friday-release.mjs': { reason: '未合併：非法日期行為不同', counts: { setDate: 1 } },
  'podcast/tools/prepare-research-mainline-calendar.mjs': { reason: '未合併：非法日期錯誤訊息不同／靜默進位', counts: { setDate: 1 } },
  'podcast/tools/render-friday-carousel-draft.mjs': { reason: '未合併：非法日期行為不同', counts: { setDate: 1 } },
  'podcast/tools/run-cowork-intake-job.mjs': { reason: '未合併：非法日期行為不同', counts: { setDate: 1 } },
  'podcast/tools/run-podcast-release-job.mjs': { reason: '未合併：閉包操作 Date 物件＋行內隔日計算', counts: { epochDayShift: 2 } },
  'podcast/tools/verify-weekly-scorecard.mjs': { reason: '未合併：2026-02-30 靜默進位非 null', counts: { epochDayShift: 1 } },
})

function findHandwrittenDateAddErrors(fileContents, allowlist = PINNED_DATE_ARITHMETIC_ALLOWLIST) {
  const errors = []
  for (const [rel, rawText] of fileContents) {
    const ext = path.extname(rel)
    if (ext === '.py') continue
    const code = stripCommentLines(rawText, ext)
    const spec = allowlist[rel]
    const actual = {}
    for (const [kind, re] of DATE_ARITHMETIC_PATTERNS) {
      const count = (code.match(re) ?? []).length
      if (count > 0) actual[kind] = count
    }
    if (!spec) {
      if (Object.keys(actual).length > 0) {
        errors.push(`${rel}: forbidden handwritten date arithmetic ${JSON.stringify(actual)}`)
      }
      continue
    }
    if (!spec.reason || !spec.reason.trim()) errors.push(`${rel}: date allowlist entry missing reason`)
    for (const kind of new Set([...Object.keys(spec.counts), ...Object.keys(actual)])) {
      const exp = spec.counts[kind] ?? 0
      const got = actual[kind] ?? 0
      if (got !== exp) {
        errors.push(`${rel}: date arithmetic ${kind} count mismatch (expected=${exp}, actual=${got})`)
      }
    }
  }
  for (const rel of Object.keys(allowlist)) {
    if (!fileContents.has(rel)) errors.push(`${rel}: allowlisted date file missing`)
  }
  return errors
}

test('JP-119 除了允許清單外，不得再手寫日期加減函式', () => {
  const files = collectProductionFiles(TOOLS_DIR)
  const fileContents = new Map(files.map((item) => [item.rel, fs.readFileSync(item.fullPath, 'utf8')]))
  assert.deepEqual(findHandwrittenDateAddErrors(fileContents), [])
})

test('JP-119 反例牙齒：非允許檔手寫 setDate／setUTCDate／epoch／Date.UTC（含固定數字與拆行毫秒），或允許檔數量漂移都會紅', () => {
  const synthetic = new Map([
    ['podcast/tools/fake-set-utc.mjs', 'const add = (d, n) => { d.setUTCDate(d.getUTCDate() + n); return d }\n'],
    ['podcast/tools/fake-set-local.mjs', 'function addDays(d, days) { d.setDate(d.getDate()+days); return d }\n'],
    ['podcast/tools/fake-utc-num.mjs', 'const dayAfter = (y,m,d) => new Date(Date.UTC(y,m-1,d+1)).toISOString().slice(0,10)\n'],
    ['podcast/tools/fake-utc-nested.mjs', 'const prevWeek = (y, m, d) => new Date(Date.UTC(y, m, d.getUTCDate() - 7)).toISOString().slice(0, 10)\n'],
    ['podcast/tools/fake-epoch-split.mjs', 'const shift = (t, days) => {\n  const time = t + days * 86400000\n  return new Date(time).toISOString().slice(0,10)\n}\n'],
    ['podcast/tools/fake-epoch-multiline.mjs', 'const shift = (t, days) => {\n  const time = t + days\n    * 86400000\n  return new Date(time).toISOString().slice(0, 10)\n}\n'],
  ])
  const errs = findHandwrittenDateAddErrors(synthetic, {})
  assert.equal(errs.length, 6, errs.join('; '))
  assert.ok(errs.some((e) => e.includes('fake-set-utc.mjs') && e.includes('setDate')))
  assert.ok(errs.some((e) => e.includes('fake-set-local.mjs') && e.includes('setDate')))
  assert.ok(errs.some((e) => e.includes('fake-utc-num.mjs') && e.includes('dateUtcAdd')))
  assert.ok(errs.some((e) => e.includes('fake-utc-nested.mjs') && e.includes('dateUtcAdd')))
  assert.ok(errs.some((e) => e.includes('fake-epoch-split.mjs') && e.includes('epochDayShift')))
  assert.ok(errs.some((e) => e.includes('fake-epoch-multiline.mjs') && e.includes('epochDayShift')))

  const driftErrs = findHandwrittenDateAddErrors(
    new Map([['podcast/tools/lib/calendar-date.mjs', 'd.setUTCDate(d.getUTCDate() + 1)\nd.setUTCDate(d.getUTCDate() + 2)\n']]),
    { 'podcast/tools/lib/calendar-date.mjs': { reason: '正本', counts: { setDate: 1 } } },
  )
  assert.equal(driftErrs.length, 1, driftErrs.join('; '))
  assert.ok(driftErrs[0].includes('expected=1, actual=2'))
})
