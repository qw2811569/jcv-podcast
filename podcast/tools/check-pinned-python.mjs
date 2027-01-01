#!/usr/bin/env node
// Fail-closed guard: formal schedules, configs, and production code must use the
// single locked Python path in podcast/tools/lib/pinned-python.json — never Homebrew
// Python and never bare `python3` via PATH. System `/usr/bin/python3` is allowed
// ONLY for explicitly documented entries with a non-empty reason.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const THIS_FILE = fileURLToPath(import.meta.url)
const DEFAULT_REPO_ROOT = path.resolve(path.dirname(THIS_FILE), '../..')
const PINNED_CONFIG_REL = 'podcast/tools/lib/pinned-python.json'
const SYSTEM_PYTHON = '/usr/bin/python3'
const SCAN_EXTS = new Set(['.mjs', '.js', '.cjs', '.py', '.sh', '.plist', '.json', '.service', '.timer'])
const SKIP_DIRS = new Set(['.git', 'node_modules', '__pycache__', 'fixtures', 'testlib', 'vendor', '.tmp'])

// Host LaunchAgents allowed to use system /usr/bin/python3 (passed via --plist-dir).
const HOST_PODCAST_PLIST_RE = /^(?:jcv-podcast-|com\.jcv\.podcast|local\.jcv\.podcast|com\.jiucai\.podcast).*\.plist$/u

/** @type {Record<string, { reason: string }>} */
export const HOST_PLIST_SYSTEM_PYTHON_EXCEPTIONS = Object.freeze({
  'com.jiucai.mac-disk-watch.plist': {
    reason: '外接碟掉了也要能跑磁碟監控',
  },
  'local.jcv.prod-watch-deadman.plist': {
    reason: '外接碟掉了也要能跑失聯警報',
  },
})

// Repo files allowed to use system /usr/bin/python3, each with its explicit reason.
/** @type {Record<string, { reason: string }>} */
export const SYSTEM_PYTHON_EXCEPTIONS = Object.freeze({
  'deploy/cd.json': {
    reason: '換版程式自己（release.py／replay_gate.py），外接碟換版或異常時仍須能啟動與回退',
  },
  'deploy/cd/release.py': {
    reason: '換版程式自己（相容 /usr/bin/python3 -I -B）',
  },
  'deploy/cd/replay_gate.py': {
    reason: '換版程式自己（replay gate，相容 /usr/bin/python3 -I -B）',
  },
  'podcast/tools/post-close-trigger.sh': {
    reason: 'Node 啟動失敗時的純 shell 緊急停機收據時間戳（外接碟／toolchain 異常仍須寫收據）',
  },
  'podcast/tools/lib/post-close/runtime.mjs': {
    reason: '固定系統 /usr/bin/python3 呼叫 Python 3.9 相容的 sync-published-registry.py（不經 PATH／不落 Homebrew）',
  },
  'podcast/tools/prepare-industry-map-week.mjs': {
    reason: '固定系統 /usr/bin/python3 呼叫 sync-published-registry.py --proof（與 post-close-trigger.sh 一致）',
  },
  'podcast/tools/lib/drive-session/bridge-exec.mjs': {
    reason: 'SSH sudo bridge 傳輸層，遠端執行使用系統 /usr/bin/python3',
  },
  'deploy/prod-controller/controller.py': {
    reason: '舊 Linux VM prod controller，非 mac-mini 正式排程',
  },
  'deploy/systemd-user/jcv-podcast-blocked-data-mirror.service': {
    reason: '舊 Linux VM systemd 範本，非 mac-mini 正式排程',
  },
  'deploy/systemd-user/jcv-podcast-drive-feed.service': {
    reason: '舊 Linux VM systemd 範本，非 mac-mini 正式排程',
  },
  'deploy/systemd-user/jcv-podcast-ig-patrol.service': {
    reason: '舊 Linux VM systemd 範本，非 mac-mini 正式排程',
  },
  'deploy/systemd-user/jcv-podcast-vm-wakeup.service': {
    reason: '舊 Linux VM systemd 範本，非 mac-mini 正式排程',
  },
  'deploy/systemd-user/jcv-podcast-weekly-market.service': {
    reason: '舊 Linux VM systemd 範本，非 mac-mini 正式排程',
  },
  'deploy/systemd-user-formal/jcv-podcast-drive-receive.service': {
    reason: '舊 Linux VM formal systemd 範本，非 mac-mini 正式排程',
  },
  'deploy/systemd-user-formal/jcv-podcast-postrecord.service': {
    reason: '舊 Linux VM formal systemd 範本，非 mac-mini 正式排程',
  },
  'deploy/systemd-user-formal/jcv-podcast-transcript-drive.service': {
    reason: '舊 Linux VM formal systemd 範本，非 mac-mini 正式排程',
  },
})

// Dev / CI / historical / non-scheduled files excluded from bare-`python3` checks.
// Homebrew Python and duplicate pinned-path checks still run on all scanned files.
/** @type {Record<string, { reason: string }>} */
export const NON_FORMAL_EXCLUDED_FILES = Object.freeze({
  'podcast/tools/check-pinned-python.mjs': {
    reason: '本檢查程式自身',
  },
  'podcast/tools/check-predicate-parity.mjs': {
    reason: 'CI／開發 parity 檢查工具，非正式排程',
  },
  'podcast/tools/calibrate-flow-tolerance.mjs': {
    reason: '開發研究校正腳本，非正式排程',
  },
  'podcast/tools/ep64-card-rescue.mjs': {
    reason: 'EP64 歷史一次性搶救腳本，非正式排程',
  },
  'podcast/tools/dev-channel-poller.py': {
    reason: '已停機開發 VM poller，非正式排程',
  },
  'podcast/tools/render-received-cards.mjs': {
    reason: 'DEVELOPMENT_REPRODUCTION_ONLY 開發重製工具，未入 vm-runtime-manifest.json',
  },
  'podcast/tools/export-scorecard-source.mjs': {
    reason: '人工封包工具，未入 vm-runtime-manifest.json',
  },
  'podcast/tools/run-postrecord-transcript.py': {
    reason: '私有 PATH shim（建立 python3 shim 並同步設定 PODCAST_PYTHON_BIN）',
  },
})

const HOMEBREW_PYTHON_RE = /\/opt\/homebrew\/(?:bin|opt)\/[^\s'"`<>]*python[^\s'"`<>]*|\/usr\/local\/bin\/python\d*(?:\.\d+)*/iu
const SYSTEM_PYTHON_RE = /\/usr\/bin\/python3(?:\.\d+)?\b/u
const ABSOLUTE_PYTHON_RE = /(?:\/[A-Za-z0-9._@+-]+)+\/python(?:\d+(?:\.\d+)*)?(?![A-Za-z0-9._@+/-])/gu
const BARE_PY_JS_CALL_RE = /\b(?:spawn|spawnSync|execFile|execFileSync|exec|execSync|runner)\s*\(\s*['"]python3?(?:\.\d+)?['"]/u
const BARE_PY_JS_DEFAULT_RE = /\bpythonBin\s*=\s*['"]python3?(?:\.\d+)?['"]/u
const BARE_PY_JS_FILE_PROP_RE = /\bfile\s*:\s*['"]python3?(?:\.\d+)?['"]/u
const BARE_PY_JS_EXPR_RE = /(?:^\s*|[=(?:,\[]\s*|\breturn\s+)['"]python3?(?:\.\d+)?['"]\s*(?:[,):;\]}]|$)/u
const BARE_PY_PY_CALL_RE = /\[\s*['"]python3?(?:\.\d+)?['"]\s*,/u
const BARE_PY_PLIST_RE = /<string>\s*python3?(?:\.\d+)?\s*<\/string>/u
const BARE_PY_SH_RE = /(?:^|[;&|(\s])python3?(?:\.\d+)?\s+/u
const TLS_WEAKEN_RE = /\bCERT_NONE\b|\b_create_unverified_context\b|\bcheck_hostname\s*=\s*False\b|~[^;\n]*\bVERIFY_X509_STRICT\b|\^=\s*[^;\n]*\bVERIFY_X509_STRICT\b/u

/**
 * @param {string} name
 * @returns {boolean}
 */
function isTestFile(name) {
  return (
    /\.test\.(?:mjs|js|cjs|py)$/u.test(name)
    || /\.fixtures\.mjs$/u.test(name)
    || /^test_.*\.py$/u.test(name)
    || /_test\.py$/u.test(name)
  )
}

/**
 * @param {string} dir
 * @param {string} repoRoot
 * @returns {string[]}
 */
function walkFiles(dir, repoRoot) {
  if (!fs.existsSync(dir)) return []
  /** @type {string[]} */
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      out.push(...walkFiles(full, repoRoot))
    } else if (entry.isFile()) {
      if (isTestFile(entry.name)) continue
      if (!SCAN_EXTS.has(path.extname(entry.name))) continue
      out.push(path.relative(repoRoot, full).split(path.sep).join('/'))
    }
  }
  return out.sort()
}

/**
 * @param {string} text
 * @param {string} ext
 * @returns {Array<{ line: number, text: string }>}
 */
function activeLines(text, ext) {
  /** @type {Array<{ line: number, text: string }>} */
  const rows = []
  let inBlockComment = false
  let inXmlComment = false
  const lines = text.split(/\r?\n/u)
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const trimmed = line.trim()
    if (!trimmed) continue
    if (i === 0 && trimmed.startsWith('#!')) continue
    if (ext === '.py' || ext === '.sh' || ext === '.service' || ext === '.timer') {
      if (trimmed.startsWith('#')) continue
      rows.push({ line: i + 1, text: line })
      continue
    }
    if (ext === '.plist') {
      if (inXmlComment) {
        if (trimmed.includes('-->')) inXmlComment = false
        continue
      }
      if (trimmed.startsWith('<!--')) {
        if (!trimmed.includes('-->')) inXmlComment = true
        continue
      }
      rows.push({ line: i + 1, text: line })
      continue
    }
    if (ext === '.json') {
      rows.push({ line: i + 1, text: line })
      continue
    }
    if (inBlockComment) {
      if (trimmed.includes('*/')) inBlockComment = false
      continue
    }
    if (trimmed.startsWith('//')) continue
    if (trimmed.startsWith('/*')) {
      if (!trimmed.includes('*/')) inBlockComment = true
      continue
    }
    rows.push({ line: i + 1, text: line })
  }
  return rows
}

/**
 * @param {string} rel
 * @param {string} raw
 * @param {string} pinnedPath
 * @param {string[]} violations
 * @param {{ isHostPlist?: boolean, isExternalConfig?: boolean, allowedSystemReason?: string | null }} [opts]
 */
function scanFileContent(rel, raw, pinnedPath, violations, opts = {}) {
  const ext = path.extname(rel)
  const isSelf = rel === 'podcast/tools/check-pinned-python.mjs'
  const isConfigFile = rel === PINNED_CONFIG_REL
  const isNonFormal = Object.hasOwn(NON_FORMAL_EXCLUDED_FILES, rel)
  const isExternal = Boolean(opts.isHostPlist || opts.isExternalConfig)
  const systemReason = opts.allowedSystemReason ?? (SYSTEM_PYTHON_EXCEPTIONS[rel]?.reason ?? '')

  for (const row of activeLines(raw, ext)) {
    // 1. Single source of truth for repo code; external plain-text plists/configs
    //    cannot import JSON, so they must match pinnedPath instead of duplicating differently.
    if (!isConfigFile && !isSelf && !isExternal && pinnedPath && row.text.includes(pinnedPath)) {
      violations.push(`DUPLICATE_PINNED_PATH ${rel}:${row.line}: 鎖定路徑只能寫在 ${PINNED_CONFIG_REL}`)
    }
    if (isSelf) continue

    // 2. Forbidden Homebrew Python (PATH may retain /opt/homebrew/bin for non-Python tools like ffmpeg/rclone).
    if (HOMEBREW_PYTHON_RE.test(row.text)) {
      violations.push(`HOMEBREW_PYTHON ${rel}:${row.line}: ${row.text.trim().slice(0, 140)}`)
    }

    // 3. System /usr/bin/python3 must have an explicit reason in exception list.
    if (SYSTEM_PYTHON_RE.test(row.text)) {
      if (!systemReason || !systemReason.trim()) {
        violations.push(`UNLISTED_SYSTEM_PYTHON ${rel}:${row.line}: ${SYSTEM_PYTHON} 未列入例外清單或缺少原因`)
      }
    }

    // 3b. External plists/configs: absolute Python path must match pinned-python.json.
    if (isExternal && pinnedPath) {
      for (const m of row.text.matchAll(ABSOLUTE_PYTHON_RE)) {
        const found = m[0]
        if (found === pinnedPath) continue
        if (HOMEBREW_PYTHON_RE.test(found) || SYSTEM_PYTHON_RE.test(found)) continue
        violations.push(`MISMATCHED_PINNED_PYTHON ${rel}:${row.line}: ${found} 與 ${PINNED_CONFIG_REL} (${pinnedPath}) 不一致`)
      }
    }

    // 3c. Forbidden TLS verification weakening in formal code.
    if (!isExternal && TLS_WEAKEN_RE.test(row.text)) {
      violations.push(`TLS_WEAKENED ${rel}:${row.line}: 禁止關閉或放寬 TLS 憑證檢查（${row.text.trim().slice(0, 140)}）`)
    }

    // 4. Bare python3 calls in formal files / external plists / lane scripts.
    if (isNonFormal) continue
    if ((ext === '.mjs' || ext === '.js' || ext === '.cjs') && (
      BARE_PY_JS_CALL_RE.test(row.text)
      || BARE_PY_JS_DEFAULT_RE.test(row.text)
      || BARE_PY_JS_FILE_PROP_RE.test(row.text)
      || BARE_PY_JS_EXPR_RE.test(row.text)
    )) {
      violations.push(`BARE_PYTHON ${rel}:${row.line}: ${row.text.trim().slice(0, 140)}`)
    } else if (ext === '.py' && BARE_PY_PY_CALL_RE.test(row.text)) {
      violations.push(`BARE_PYTHON ${rel}:${row.line}: ${row.text.trim().slice(0, 140)}`)
    } else if (ext === '.plist' && BARE_PY_PLIST_RE.test(row.text)) {
      violations.push(`BARE_PYTHON ${rel}:${row.line}: ${row.text.trim().slice(0, 140)}`)
    } else if (ext === '.sh' && BARE_PY_SH_RE.test(row.text)) {
      violations.push(`BARE_PYTHON ${rel}:${row.line}: ${row.text.trim().slice(0, 140)}`)
    }
  }
}

/**
 * @param {{
 *   repoRoot?: string,
 *   plistDir?: string | null,
 *   hostConfigPath?: string | null,
 *   laneScriptPath?: string | null,
 * }} [options]
 * @returns {{ ok: boolean, pinned_python: string, scanned_files: number, violations: string[] }}
 */
export function checkPinnedPython({
  repoRoot = DEFAULT_REPO_ROOT,
  plistDir = null,
  hostConfigPath = null,
  laneScriptPath = null,
} = {}) {
  const root = path.resolve(repoRoot)
  /** @type {string[]} */
  const violations = []
  let pinnedPath = ''

  // Validate pinned-python.json inside target repoRoot.
  const cfgPath = path.join(root, PINNED_CONFIG_REL)
  if (!fs.existsSync(cfgPath)) {
    violations.push(`MISSING_CONFIG ${PINNED_CONFIG_REL}`)
    pinnedPath = ''
  } else {
    try {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
      const val = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed.pinned_python : null
      if (typeof val !== 'string' || !val.startsWith('/')) {
        violations.push(`INVALID_CONFIG ${PINNED_CONFIG_REL}: pinned_python 必須是 / 開頭的字串`)
        pinnedPath = ''
      } else {
        pinnedPath = val
        if (HOMEBREW_PYTHON_RE.test(pinnedPath)) {
          violations.push(`INVALID_PINNED_PYTHON ${PINNED_CONFIG_REL}: 不得指向 Homebrew (${pinnedPath})`)
        }
        if (SYSTEM_PYTHON_RE.test(pinnedPath)) {
          violations.push(`INVALID_PINNED_PYTHON ${PINNED_CONFIG_REL}: 不得指向系統 ${SYSTEM_PYTHON}`)
        }
      }
    } catch (err) {
      violations.push(`INVALID_CONFIG ${PINNED_CONFIG_REL}: ${err instanceof Error ? err.message : String(err)}`)
      pinnedPath = ''
    }
  }

  const repoFiles = [
    ...walkFiles(path.join(root, 'deploy'), root),
    ...walkFiles(path.join(root, 'podcast/tools'), root),
  ]
  let scannedFiles = 0
  for (const rel of repoFiles) {
    const raw = fs.readFileSync(path.join(root, rel), 'utf8')
    scanFileContent(rel, raw, pinnedPath, violations)
    scannedFiles += 1
  }

  if (plistDir) {
    const resolvedDir = path.resolve(plistDir)
    let isDir = false
    try { isDir = fs.statSync(resolvedDir).isDirectory() } catch { isDir = false }
    if (!isDir) {
      violations.push(`MISSING_HOST_PATH --plist-dir: ${resolvedDir} 不存在或不是目錄`)
    } else {
      for (const entry of fs.readdirSync(resolvedDir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith('.plist')) continue
        if (!HOST_PODCAST_PLIST_RE.test(entry.name) && !Object.hasOwn(HOST_PLIST_SYSTEM_PYTHON_EXCEPTIONS, entry.name)) {
          continue
        }
        const full = path.join(resolvedDir, entry.name)
        const raw = fs.readFileSync(full, 'utf8')
        const exc = HOST_PLIST_SYSTEM_PYTHON_EXCEPTIONS[entry.name]
        scanFileContent(full, raw, pinnedPath, violations, {
          isHostPlist: true,
          allowedSystemReason: exc?.reason ?? null,
        })
        scannedFiles += 1
      }
    }
  }

  for (const [flag, extraPath] of [
    ['--host-config', hostConfigPath],
    ['--lane-script', laneScriptPath],
  ]) {
    if (!extraPath) continue
    const full = path.resolve(extraPath)
    let isFile = false
    try { isFile = fs.statSync(full).isFile() } catch { isFile = false }
    if (!isFile) {
      violations.push(`MISSING_HOST_PATH ${flag}: ${full} 不存在或不是檔案`)
      continue
    }
    const raw = fs.readFileSync(full, 'utf8')
    scanFileContent(full, raw, pinnedPath, violations, {
      isExternalConfig: true,
      allowedSystemReason: null,
    })
    scannedFiles += 1
  }

  return {
    ok: violations.length === 0,
    pinned_python: pinnedPath,
    scanned_files: scannedFiles,
    violations,
  }
}

/**
 * @param {string[]} [argv]
 * @returns {number}
 */
export function main(argv = process.argv.slice(2)) {
  let repoRoot = DEFAULT_REPO_ROOT
  /** @type {string | null} */
  let plistDir = null
  /** @type {string | null} */
  let hostConfigPath = null
  /** @type {string | null} */
  let laneScriptPath = null

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    const next = argv[i + 1]
    if (flag === '--repo-root' && next) { repoRoot = path.resolve(next); i += 1 }
    else if (flag === '--plist-dir' && next) { plistDir = path.resolve(next); i += 1 }
    else if (flag === '--host-config' && next) { hostConfigPath = path.resolve(next); i += 1 }
    else if (flag === '--lane-script' && next) { laneScriptPath = path.resolve(next); i += 1 }
    else {
      console.error(`未知參數：${flag}`)
      return 2
    }
  }

  const result = checkPinnedPython({ repoRoot, plistDir, hostConfigPath, laneScriptPath })
  if (!result.ok) {
    for (const v of result.violations) console.error(v)
    console.error(`FAIL check-pinned-python: ${result.violations.length} violation(s)`)
    return 1
  }
  console.log(JSON.stringify({ ok: true, pinned_python: result.pinned_python, scanned_files: result.scanned_files }))
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === THIS_FILE) {
  process.exitCode = main()
}
