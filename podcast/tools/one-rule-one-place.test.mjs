import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { loadSharedRules, SHARED_RULES, SHARED_RULES_PATH } from './lib/shared-rules.mjs'

const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url))
const PODCAST_DIR = path.resolve(TOOLS_DIR, '..')
const SHARED_RULES_PY = path.join(TOOLS_DIR, 'lib', 'shared_rules.py')
const PROGRAM_EXT = new Set(['.mjs', '.js', '.cjs', '.py'])
const EXCLUDED_DIRS = new Set(['fixtures', 'testlib', 'test-support', 'vendor', 'node_modules', '__pycache__'])
const EXCLUDED_FILES = new Set([
  'podcast/tools/run-negative-fixtures.mjs',
  'podcast/tools/lib/shared-rules.mjs',
  'podcast/tools/lib/shared_rules.py',
])

// 明列例外（只能是「不可動／單獨複製／刻意獨立核對／JP-111 已知例外」）。
// 每一支都要寫明原因與它允許保留的常數鍵；這些字面值仍由下方 parity 測試盯住必須與 shared-rules.json 完全一致。
const PINNED_LITERAL_ALLOWLIST = Object.freeze({
  'podcast/tools/scan_biaotai.py': {
    reason: '不可動（施工單明禁修改；與 JSON 一致性由本測試盯住）',
    keys: [
      'versions.biaotai_rule_a2',
      'versions.biaotai_rule_a3',
      'versions.selection_policy_a2',
      'versions.selection_policy_a3',
      'versions.selected_prefix_preflight',
      'versions.selected_prefix_union_preflight',
      'versions.episode_slot_contract',
      'versions.market_calendar_contract',
      'versions.q1_latent_profile_id',
      'versions.q2_entry_policy',
      'versions.q2_publication_provenance',
      'versions.r065_policy_version',
      'versions.r065_policy_sha256',
      'versions.q1_daily_one_side_buy',
      'versions.q1_sector_confirmation',
      'versions.editorial_intake_postclose',
      'versions.biaotai_app_raw',
      'versions.biaotai_app_raw_complete',
      'versions.sector_board',
    ],
  },
  'podcast/tools/drive-cycle.py': {
    reason: '單獨複製：deploy/install-drive-feed.py（不帶 shared-rules.json）',
    keys: ['versions.drive_card_materials'],
  },
  'podcast/tools/lib/drive-session/card-materials.mjs': {
    reason: '單獨複製：deploy/install-drive-feed.py（不帶 shared-rules.json）',
    keys: [
      'versions.biaotai_app_raw',
      'versions.biaotai_app_raw_complete',
      'versions.drive_card_materials',
    ],
  },
  'podcast/tools/lib/friday-release-route.mjs': {
    reason: '單獨複製：deploy/install-drive-feed.py（不帶 shared-rules.json）',
    keys: ['versions.biaotai_app_raw', 'versions.biaotai_app_raw_complete'],
  },
  'podcast/tools/blocked-data-mirror.py': {
    reason: '單獨複製：deploy/prepare-blocked-data-mirror.py、deploy/prepare-weekly-market.py',
    keys: ['twse.holiday_openapi_url', 'twse.holiday_year_url_template'],
  },
  'podcast/tools/lib/research-mainline-strategy.mjs': {
    reason: '單獨複製：deploy/install-ig-patrol.py、deploy/prepare-blocked-data-mirror.py、deploy/prepare-weekly-market.py',
    keys: [
      'twse.holiday_openapi_url',
      'twse.holiday_year_url_template',
      'twse.holiday_years_schema',
      'twse.holiday_trading_name_pattern',
      'twse.holiday_closed_text_pattern',
    ],
  },
  'podcast/tools/lib/twse-holiday-calendar.mjs': {
    reason: '單獨複製：deploy/prepare-blocked-data-mirror.py、deploy/prepare-weekly-market.py',
    keys: ['twse.archived_holidays.2026.sha256'],
  },
  'podcast/tools/lib/editorial-intake.mjs': {
    reason: '單獨複製：deploy/prepare-blocked-data-mirror.py、deploy/prepare-weekly-market.py',
    keys: ['versions.editorial_intake_postclose'],
  },
  'podcast/tools/ig-patrol.py': {
    reason: '單獨複製：deploy/install-ig-patrol.py',
    keys: ['versions.ig_independent_visual_read'],
  },
  'podcast/tools/public-release-context.py': {
    reason: '單獨複製：deploy/install-ig-patrol.py',
    keys: ['versions.ig_live_fetch'],
  },
  'podcast/tools/lib/instagram-publication.mjs': {
    reason: '單獨複製：deploy/install-ig-patrol.py',
    keys: ['versions.ig_independent_visual_read', 'versions.ig_live_fetch'],
  },
  'podcast/tools/run-postrecord-transcript.py': {
    reason: '單獨複製：deploy/prepare-transcript-feed.py',
    keys: ['versions.vm_runtime_manifest'],
  },
  'podcast/tools/check-sector-board.mjs': {
    reason: '刻意獨立：checker 核對 collect-sector-board.mjs 產出，不得與 producer 共讀同一份 JSON',
    keys: ['versions.sector_board'],
  },
  'podcast/tools/check-ep-return-basis.mjs': {
    reason: '刻意獨立：checker 核對 collect-sector-board.mjs 產出，不得與 producer 共讀同一份 JSON',
    keys: ['versions.sector_board'],
  },
  'podcast/tools/collect-sector-board.mjs': {
    reason: '已知例外：JP-111 重疊檔（L379），待 JP-111 合併後接上 shared-rules.json',
    keys: ['versions.sector_board'],
  },
})

function buildWatchedConstants(rules) {
  const watched = [
    ['twse.no_data_status', rules.twse.no_data_status],
    ['twse.holiday_openapi_url', rules.twse.holiday_openapi_url],
    ['twse.holiday_year_url_template', rules.twse.holiday_year_url_template],
    ['twse.holiday_years_schema', rules.twse.holiday_years_schema],
    ['twse.holiday_trading_name_pattern', rules.twse.holiday_trading_name_pattern],
    ['twse.holiday_closed_text_pattern', rules.twse.holiday_closed_text_pattern],
    ['twse.archived_holidays.2026.sha256', rules.twse.archived_holidays['2026'].sha256],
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
  const lines = text.split(/\r?\n/)
  const out = []
  let inBlockComment = false
  for (const line of lines) {
    const trimmed = line.trim()
    if (ext === '.py') {
      if (trimmed.startsWith('#')) {
        out.push('')
        continue
      }
      out.push(line)
      continue
    }
    if (inBlockComment) {
      if (trimmed.includes('*/')) inBlockComment = false
      out.push('')
      continue
    }
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) {
      out.push('')
      continue
    }
    if (trimmed.startsWith('/*')) {
      if (!trimmed.includes('*/')) inBlockComment = true
      out.push('')
      continue
    }
    out.push(line)
  }
  return out.join('\n')
}

function lineContainsConstant(code, value, ext) {
  // Match standalone quoted string literals (exact match so prefixes like
  // 'sector-board/v1.corporate_actions' are not falsely flagged), plus
  // template literals / regex literals for TWSE holiday URL & patterns.
  const escaped = escapeRegExp(value)
  const quotedRe = new RegExp(`['"]${escaped}['"]`, 'u')
  if (quotedRe.test(code)) return true
  if (value.includes('{year}')) {
    const templateValue = escapeRegExp(value).replace('\\{year\\}', '\\$\\{year\\}')
    if (new RegExp(`\`${templateValue}\``, 'u').test(code)) return true
  }
  if (ext !== '.py' && (value.includes('|') || value.startsWith('(?:'))) {
    if (new RegExp(`/${escaped}/u?`, 'u').test(code)) return true
  }
  return false
}

function hitMatchesLegacyHolidayRule(rel, code, value) {
  return path.extname(rel) === '.py' && lineContainsConstant(code, value, '.py')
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
    const allowed = new Set(allowlist[rel]?.keys ?? [])
    for (const [key, value] of watched) {
      if (!lineContainsConstant(code, value, ext)) continue
      if (!allowed.has(key)) {
        hits.push(`${rel}: forbidden duplicate literal ${key}=${JSON.stringify(value)}`)
      }
    }
    if (hitMatchesLegacyHolidayRule(rel, code, '最後交易日')) {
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
    for (const key of spec.keys) {
      const value = watchedMap.get(key)
      if (value === undefined) {
        errors.push(`${rel}: unknown allowlist key ${key}`)
        continue
      }
      if (!lineContainsConstant(code, value, ext)) {
        errors.push(`${rel}: pinned literal ${key}=${JSON.stringify(value)} missing or drifted`)
      }
    }
  }
  return errors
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

test('JS 與 Python loader 缺檔、壞 JSON、缺格、型別錯、壞 SHA、壞 regex 皆當場停並點名檔與格', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp112-shared-rules-'))
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }))
  const baseDoc = JSON.parse(fs.readFileSync(SHARED_RULES_PATH, 'utf8'))

  const missingPath = path.join(tmpDir, 'missing.json')
  assert.throws(() => loadSharedRules(missingPath), new RegExp(escapeRegExp(missingPath)))
  const pyMissing = loadPythonRules(missingPath)
  assert.notEqual(pyMissing.status, 0)
  assert.ok(pyMissing.stderr.includes(missingPath), pyMissing.stderr)

  const badJsonPath = path.join(tmpDir, 'bad.json')
  fs.writeFileSync(badJsonPath, '{not-json')
  assert.throws(() => loadSharedRules(badJsonPath), new RegExp(escapeRegExp(badJsonPath)))
  const pyBadJson = loadPythonRules(badJsonPath)
  assert.notEqual(pyBadJson.status, 0)
  assert.ok(pyBadJson.stderr.includes(badJsonPath), pyBadJson.stderr)

  const cases = [
    ['wrong_schema', (d) => { d.schema = 'wrong/v0' }, 'schema'],
    ['missing_no_data', (d) => { delete d.twse.no_data_status }, 'twse.no_data_status'],
    ['non_string_ambush', (d) => { d.versions.ambush_data = 123 }, 'versions.ambush_data'],
    ['empty_sector_board', (d) => { d.versions.sector_board = '   ' }, 'versions.sector_board'],
    ['bad_holiday_sha', (d) => { d.twse.archived_holidays['2026'].sha256 = 'abc' }, 'twse.archived_holidays.2026.sha256'],
    ['missing_holiday_2027', (d) => { delete d.twse.archived_holidays['2027'] }, 'twse.archived_holidays.2027'],
    ['bad_regex', (d) => { d.twse.holiday_trading_name_pattern = '[unclosed' }, 'twse.holiday_trading_name_pattern'],
    ['missing_year_placeholder', (d) => { d.twse.holiday_year_url_template = 'https://example.invalid/cal' }, 'twse.holiday_year_url_template'],
    ['bad_r065_sha', (d) => { d.versions.r065_policy_sha256 = 'XYZ' }, 'versions.r065_policy_sha256'],
  ]

  for (const [label, mutate, expectedField] of cases) {
    const doc = structuredClone(baseDoc)
    mutate(doc)
    const file = path.join(tmpDir, `${label}.json`)
    fs.writeFileSync(file, JSON.stringify(doc))

    assert.throws(
      () => loadSharedRules(file),
      (err) => err.message.includes(file) && err.message.includes(expectedField),
      `JS should reject ${label} naming ${file} and ${expectedField}`,
    )

    const py = loadPythonRules(file)
    assert.notEqual(py.status, 0, `Python should reject ${label}`)
    assert.ok(
      py.stderr.includes(file) && py.stderr.includes(expectedField),
      `Python error for ${label} should name ${file} and ${expectedField}: ${py.stderr}`,
    )
  }
})

test('第 1、2、4 項明列常數不得出現在第二處，且 15 支留字面值檔與 shared-rules.json 完全一致', () => {
  const watched = buildWatchedConstants(SHARED_RULES)
  const watchedMap = new Map(watched)
  const files = collectProductionFiles(TOOLS_DIR)
  const fileContents = new Map(files.map((item) => [item.rel, fs.readFileSync(item.fullPath, 'utf8')]))

  const duplicates = findDuplicateRuleHits(fileContents, watched)
  assert.deepEqual(duplicates, [])

  const parityErrors = findAllowlistParityErrors(fileContents, watchedMap)
  assert.deepEqual(parityErrors, [])
})

test('反例牙齒：任一常數重出現在非例外檔、或任一留字面值檔漂移，都會立刻紅', () => {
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

  // Drifting any pinned constant in scan_biaotai.py or a checker must fail parity check.
  const scanPath = path.join(PODCAST_DIR, 'tools', 'scan_biaotai.py')
  const driftedScan = fs.readFileSync(scanPath, 'utf8').replace(
    SHARED_RULES.versions.biaotai_rule_a3,
    'v5.2-a3-sector-first-DRIFTED',
  )
  const driftedMap = new Map([['podcast/tools/scan_biaotai.py', driftedScan]])
  const scanErrs = findAllowlistParityErrors(
    driftedMap,
    watchedMap,
    { 'podcast/tools/scan_biaotai.py': PINNED_LITERAL_ALLOWLIST['podcast/tools/scan_biaotai.py'] },
  )
  assert.ok(
    scanErrs.some((msg) => msg.includes('versions.biaotai_rule_a3')),
    `Expected drift error for versions.biaotai_rule_a3, got: ${scanErrs.join('; ')}`,
  )

  const checkerDrift = new Map([['podcast/tools/check-sector-board.mjs', "const v = 'sector-board/v99'\n"]])
  const checkerErrs = findAllowlistParityErrors(
    checkerDrift,
    watchedMap,
    { 'podcast/tools/check-sector-board.mjs': PINNED_LITERAL_ALLOWLIST['podcast/tools/check-sector-board.mjs'] },
  )
  assert.ok(checkerErrs.some((msg) => msg.includes('versions.sector_board')))
})
