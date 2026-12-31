#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const TYPECHECK_DIR = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_REPO_ROOT = path.resolve(TYPECHECK_DIR, '../../..')
const requireFromHere = createRequire(import.meta.url)

/** @type {typeof import('typescript')} */
const ts = requireFromHere('typescript')

const BLOCKING_CODES = new Set([
  // Undefined / missing names, shorthand property refs, and TDZ errors
  18004, 2304, 2311, 2448, 2449, 2468, 2552, 2580, 2581, 2582, 2583, 2584,
  2591, 2592, 2593, 2662, 2663, 2867, 2868,
  // Missing module / file / import path / side-effect import errors
  2306, 2307, 2732, 2792, 2834, 2835, 2882, 6053,
  // Missing / ambiguous / duplicate export / member errors
  2305, 2308, 2459, 2460, 2528, 2613, 2614, 2694, 2724,
  // Type-only value/import/export used at runtime in JS (R3 Minor 1)
  2693, 18042, 18043,
  // Semantic JS redeclaration / duplicate export / invalid import.meta property (R3 Minor 2)
  2451, 2484, 17012,
])

function isBlockingDiag(diag) {
  if (diag.syntactic) return true
  if (diag.code >= 1000 && diag.code < 2000) return true
  if (BLOCKING_CODES.has(diag.code)) return true
  if ((diag.code === 2339 || diag.code === 2551) && diag.message.includes('typeof import(')) {
    return true
  }
  return false
}
const OPT_OUT_RE = /@ts-(?:nocheck|ignore|expect-error)\b/i
const SHA40_RE = /^[0-9a-f]{40}$/
const ZERO_SHA = '0'.repeat(40)

function parseArgs(argv) {
  const explicitBase = process.env.TYPECHECK_BASE_SHA || process.env.TYPECHECK_BASE_REF || process.env.GITHUB_BASE_REF || ''
  const defaultBaseBranch = process.env.TYPECHECK_BASE_REF || process.env.GITHUB_BASE_REF || ''
  const opts = {
    root: DEFAULT_REPO_ROOT,
    base: explicitBase,
    baseBranch: defaultBaseBranch,
    baseExplicit: Boolean(explicitBase),
    newFiles: null,
    dumpWarnings: '',
    exceptionsFile: path.join(TYPECHECK_DIR, 'blocking-exceptions.json'),
    baselineFile: path.join(TYPECHECK_DIR, 'warning-baseline.json'),
    strictConfig: path.join(TYPECHECK_DIR, 'tsconfig.strict.json'),
    mainConfig: path.join(TYPECHECK_DIR, 'tsconfig.json'),
    browserConfig: path.join(TYPECHECK_DIR, 'tsconfig.browser.json'),
    browserConfigExplicit: false,
    skipBaseline: false,
    skipBaseBaseline: false,
    skipStrict: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--root') opts.root = path.resolve(argv[++i])
    else if (arg === '--base') { opts.base = argv[++i]; opts.baseExplicit = true }
    else if (arg === '--base-branch') opts.baseBranch = argv[++i]
    else if (arg === '--new-files') opts.newFiles = argv[++i].split(',').map((s) => s.trim()).filter(Boolean)
    else if (arg === '--dump-warnings') opts.dumpWarnings = path.resolve(argv[++i])
    else if (arg === '--exceptions') opts.exceptionsFile = path.resolve(argv[++i])
    else if (arg === '--baseline') opts.baselineFile = path.resolve(argv[++i])
    else if (arg === '--config') opts.mainConfig = path.resolve(argv[++i])
    else if (arg === '--browser-config') { opts.browserConfig = path.resolve(argv[++i]); opts.browserConfigExplicit = true }
    else if (arg === '--strict-config') opts.strictConfig = path.resolve(argv[++i])
    else if (arg === '--skip-baseline') opts.skipBaseline = true
    else if (arg === '--skip-base-baseline') opts.skipBaseBaseline = true
    else if (arg === '--skip-strict') opts.skipStrict = true
    else throw new Error(`Unknown argument: ${arg}`)
  }
  return opts
}

function toPosixRel(root, filePath) {
  return path.relative(root, path.resolve(filePath)).split(path.sep).join('/')
}

function isProductionMjs(rel) {
  if (!rel.endsWith('.mjs')) return false
  if (rel.endsWith('.test.mjs') || rel.endsWith('.browser.test.mjs')) return false
  if (rel === 'podcast/tools/lib/market-fetch.mjs') return false
  if (rel.startsWith('podcast/tools/')) {
    const sub = rel.slice('podcast/tools/'.length)
    if (/^(?:testlib|test-support|fixtures|vendor)\//.test(sub)) return false
    return true
  }
  return rel.startsWith('podcast/產業地圖/')
}

function loadConfig(configPath) {
  const read = ts.readConfigFile(configPath, ts.sys.readFile)
  if (read.error) {
    const msg = ts.flattenDiagnosticMessageText(read.error.messageText, '\n')
    throw new Error(`Failed to read ${configPath}: TS${read.error.code}: ${msg}`)
  }
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, path.dirname(configPath), undefined, configPath)
  if (parsed.errors.length > 0) {
    const msgs = parsed.errors.map((d) => `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`)
    throw new Error(`Failed to parse ${configPath}:\n${msgs.join('\n')}`)
  }
  return parsed
}

function formatDiag(root, diag, syntactic = false) {
  const message = ts.flattenDiagnosticMessageText(diag.messageText, '\n')
  if (!diag.file) {
    return { file: '<global>', line: 0, col: 0, code: diag.code, message, syntactic }
  }
  const pos = diag.file.getLineAndCharacterOfPosition(diag.start ?? 0)
  return {
    file: toPosixRel(root, diag.file.fileName),
    line: pos.line + 1,
    col: pos.character + 1,
    code: diag.code,
    message,
    syntactic,
  }
}

function diagKey(d) {
  return `${d.file}:${d.line}:${d.col}:${d.code}:${d.message}`
}

function sortDiags(list) {
  return [...list].sort((a, b) => (
    a.file.localeCompare(b.file) ||
    a.line - b.line ||
    a.col - b.col ||
    a.code - b.code ||
    a.message.localeCompare(b.message)
  ))
}

function dedupeDiags(list) {
  const seen = new Map()
  for (const d of list) {
    const key = diagKey(d)
    const existing = seen.get(key)
    if (existing) {
      if (d.syntactic && !existing.syntactic) {
        seen.set(key, { ...existing, syntactic: true })
      }
      continue
    }
    seen.set(key, d)
  }
  return sortDiags([...seen.values()])
}

function collectProgramDiagnostics(root, fileNames, options, { restrictToFiles = null } = {}) {
  const allowed = restrictToFiles ? new Set(restrictToFiles.map((f) => path.resolve(f))) : null
  const program = ts.createProgram({ rootNames: fileNames, options })
  const out = []
  const pushDiag = (diag, syntactic) => {
    if (diag.file) {
      const abs = path.resolve(diag.file.fileName)
      const rel = toPosixRel(root, abs)
      if (rel.startsWith('node_modules/') || rel.includes('/node_modules/') || rel.startsWith('../')) return
      if (allowed && !allowed.has(abs)) return
    }
    out.push(formatDiag(root, diag, syntactic))
  }
  for (const diag of program.getSyntacticDiagnostics()) pushDiag(diag, true)
  for (const diag of ts.getPreEmitDiagnostics(program)) pushDiag(diag, false)
  return dedupeDiags(out)
}

function gitVerifyCommit(root, rev) {
  try {
    return execFileSync('git', ['rev-parse', '--verify', `${rev}^{commit}`], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return null
  }
}

function gitMergeBase(root, baseSha, headRef = 'HEAD') {
  try {
    return execFileSync('git', ['merge-base', baseSha, headRef], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim() || null
  } catch {
    return null
  }
}

function branchCandidates(refName) {
  const clean = (refName || '').trim()
  if (!clean) {
    return ['origin/release/p3-drive-flow-v3', 'release/p3-drive-flow-v3']
  }
  if (clean.startsWith('origin/') || clean.startsWith('refs/')) {
    return [clean]
  }
  // Branch names may contain "/" (e.g. release/p3-drive-flow-v3); always try origin/<branch> first.
  return [`origin/${clean}`, clean]
}

function resolveBaseCommit(root, baseRef, { requireBase, baseBranch = '' }) {
  const raw = (baseRef || '').trim()
  if (raw === ZERO_SHA) {
    const candidates = branchCandidates(baseBranch)
    for (const cand of candidates) {
      const refSha = gitVerifyCommit(root, cand)
      if (!refSha) continue
      const mergeBase = gitMergeBase(root, refSha, 'HEAD')
      if (mergeBase) return mergeBase
    }
    throw new Error(
      `Zero-SHA push base (${ZERO_SHA}) could not be resolved via git merge-base against base branch ` +
      `(tried: ${candidates.join(', ')}); refusing to fall back to HEAD~1 or skip new-file strict check`,
    )
  }

  const candidates = []
  if (SHA40_RE.test(raw)) {
    candidates.push(raw)
  } else if (raw) {
    candidates.push(...branchCandidates(raw))
  } else {
    candidates.push(...branchCandidates(baseBranch))
  }

  for (const cand of candidates) {
    const sha = gitVerifyCommit(root, cand)
    if (sha) return sha
  }
  if (requireBase) {
    throw new Error(`Base commit/ref not found (tried: ${candidates.join(', ')}); refusing to skip new-file strict check`)
  }
  return null
}

function listAddedProductionFiles(root, baseSha) {
  const raw = execFileSync(
    'git',
    ['-c', 'core.quotepath=off', 'diff', '--name-only', '--diff-filter=A', `${baseSha}...HEAD`],
    { cwd: root, encoding: 'utf8' },
  )
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(isProductionMjs)
    .filter((rel) => fs.existsSync(path.join(root, rel)))
}

function readBaseWarningBaseline(root, baseSha, baselinePath) {
  const rel = toPosixRel(root, baselinePath)
  if (rel.startsWith('../')) return null
  try {
    const raw = execFileSync('git', ['show', `${baseSha}:${rel}`], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function checkExceptions(blocking, exceptionsPath) {
  if (!fs.existsSync(exceptionsPath)) return { unmatched: blocking, matched: [], stale: [] }
  const data = JSON.parse(fs.readFileSync(exceptionsPath, 'utf8'))
  const entries = Array.isArray(data.exceptions) ? data.exceptions : []
  const used = new Set()
  const unmatched = []
  const matched = []
  for (const diag of blocking) {
    const idx = entries.findIndex((entry) => (
      entry.file === diag.file &&
      entry.code === diag.code &&
      (entry.message_contains ? diag.message.includes(entry.message_contains) : true)
    ))
    if (idx >= 0) {
      used.add(idx)
      matched.push({ diag, reason: entries[idx].reason })
    } else {
      unmatched.push(diag)
    }
  }
  const stale = entries.filter((_, idx) => !used.has(idx))
  return { unmatched, matched, stale }
}

function main() {
  const startedAt = Date.now()
  const opts = parseArgs(process.argv.slice(2))
  const root = opts.root

  const isCustomRoot = opts.root !== DEFAULT_REPO_ROOT
  const requireBase = opts.newFiles === null && (
    opts.baseExplicit ||
    process.env.GITHUB_ACTIONS === 'true'
  )
  let baseCommit = null
  if (!opts.skipStrict || (!opts.skipBaseline && !opts.skipBaseBaseline)) {
    if (opts.newFiles === null || (opts.baseExplicit && !opts.skipBaseBaseline)) {
      baseCommit = resolveBaseCommit(root, opts.base, { requireBase, baseBranch: opts.baseBranch })
    }
  }

  // Pass 1: Node-only tsconfig + separate Playwright browser DOM tsconfig (if present/requested).
  const mainCfg = loadConfig(opts.mainConfig)
  const useBrowser = opts.browserConfigExplicit || (!isCustomRoot && fs.existsSync(opts.browserConfig))
  const browserCfg = useBrowser ? loadConfig(opts.browserConfig) : null

  const browserFileSet = browserCfg ? new Set(browserCfg.fileNames.map((f) => path.resolve(f))) : new Set()
  const nodeFiles = mainCfg.fileNames.filter((f) => !browserFileSet.has(path.resolve(f)))
  const mainDiags = collectProgramDiagnostics(root, nodeFiles, mainCfg.options, { restrictToFiles: nodeFiles })
  const browserDiags = browserCfg && browserCfg.fileNames.length > 0
    ? collectProgramDiagnostics(root, browserCfg.fileNames, browserCfg.options, { restrictToFiles: browserCfg.fileNames })
    : []
  const combinedDiags = dedupeDiags([...mainDiags, ...browserDiags])

  const scannedFileCount = new Set([
    ...nodeFiles.map((f) => path.resolve(f)),
    ...(browserCfg ? browserCfg.fileNames.map((f) => path.resolve(f)) : []),
  ]).size

  const blocking = []
  const warnings = []
  for (const d of combinedDiags) {
    if (isBlockingDiag(d)) blocking.push(d)
    else warnings.push(d)
  }

  const { unmatched, matched, stale } = checkExceptions(blocking, opts.exceptionsFile)

  if (opts.dumpWarnings) {
    fs.mkdirSync(path.dirname(opts.dumpWarnings), { recursive: true })
    const byCode = {}
    for (const w of warnings) byCode[w.code] = (byCode[w.code] ?? 0) + 1
    const dumpedWarnings = warnings.map(({ file, line, col, code, message }) => ({
      file, line, col, code, message,
    }))
    fs.writeFileSync(
      opts.dumpWarnings,
      JSON.stringify({ total_warnings: warnings.length, by_code: byCode, warnings: dumpedWarnings }, null, 2) + '\n',
      'utf8',
    )
  }

  let failed = false

  console.log(
    `[typecheck] Pass 1: scanned ${scannedFileCount} file(s) ` +
      `(node=${nodeFiles.length}, browser=${browserCfg ? browserCfg.fileNames.length : 0}); ` +
      `blocking=${blocking.length} (excepted=${matched.length}, unmatched=${unmatched.length}), ` +
      `warnings=${warnings.length}`,
  )

  if (unmatched.length > 0) {
    failed = true
    console.error(`[typecheck] FAIL: ${unmatched.length} blocking diagnostic(s):`)
    for (const d of unmatched) {
      console.error(`  ${d.file}:${d.line}:${d.col} TS${d.code}: ${d.message}`)
    }
  }

  if (stale.length > 0) {
    failed = true
    console.error(`[typecheck] FAIL: ${stale.length} stale blocking-exceptions.json entr(ies):`)
    for (const entry of stale) {
      console.error(`  ${entry.file} TS${entry.code} (${entry.message_contains ?? '*'})`)
    }
  }

  if (!opts.skipBaseline) {
    if (!fs.existsSync(opts.baselineFile)) {
      failed = true
      console.error(`[typecheck] FAIL: missing warning baseline file: ${opts.baselineFile}`)
    } else {
      const baseline = JSON.parse(fs.readFileSync(opts.baselineFile, 'utf8'))
      const maxWarnings = baseline.total_warnings
      if (typeof maxWarnings !== 'number' || !Number.isInteger(maxWarnings) || maxWarnings < 0) {
        failed = true
        console.error(`[typecheck] FAIL: invalid total_warnings in ${opts.baselineFile}`)
      } else {
        if (baseCommit && !opts.skipBaseBaseline) {
          const baseBaseline = readBaseWarningBaseline(root, baseCommit, opts.baselineFile)
          if (baseBaseline && typeof baseBaseline.total_warnings === 'number' && maxWarnings > baseBaseline.total_warnings) {
            failed = true
            console.error(
              `[typecheck] FAIL: warning baseline raised from base ${baseBaseline.total_warnings} to ${maxWarnings}; baseline may only decrease`,
            )
          }
        }
        if (warnings.length > maxWarnings) {
          failed = true
          console.error(
            `[typecheck] FAIL: warnings grew from baseline ${maxWarnings} to ${warnings.length} (+${warnings.length - maxWarnings})`,
          )
          const prevCodes = baseline.by_code ?? {}
          const curCodes = {}
          for (const w of warnings) curCodes[w.code] = (curCodes[w.code] ?? 0) + 1
          const allCodes = [...new Set([...Object.keys(prevCodes), ...Object.keys(curCodes)])].sort()
          for (const code of allCodes) {
            const diff = (curCodes[code] ?? 0) - (prevCodes[code] ?? 0)
            if (diff > 0) console.error(`  TS${code}: ${prevCodes[code] ?? 0} -> ${curCodes[code] ?? 0} (+${diff})`)
          }
        } else if (warnings.length < maxWarnings) {
          failed = true
          console.error(
            `[typecheck] FAIL: warnings dropped from baseline ${maxWarnings} to ${warnings.length} (-${maxWarnings - warnings.length}); tighten warning-baseline.json to ${warnings.length} so the ratchet cannot rebound`,
          )
        } else {
          console.log(`[typecheck] warning ratchet OK: ${warnings.length}/${maxWarnings}`)
        }
      }
    }
  }

  let strictCount = 0
  if (!opts.skipStrict) {
    const strictCfg = loadConfig(opts.strictConfig)
    const discoveredNew = opts.newFiles !== null
      ? opts.newFiles.filter(isProductionMjs).filter((rel) => fs.existsSync(path.join(root, rel)))
      : (baseCommit ? listAddedProductionFiles(root, baseCommit) : [])
    const strictFiles = [...new Set([
      ...strictCfg.fileNames.map((f) => path.resolve(f)),
      ...discoveredNew.map((rel) => path.resolve(root, rel)),
    ])].sort()
    strictCount = strictFiles.length

    const optOuts = []
    for (const abs of strictFiles) {
      const content = fs.readFileSync(abs, 'utf8')
      if (OPT_OUT_RE.test(content)) {
        optOuts.push(toPosixRel(root, abs))
      }
    }
    if (optOuts.length > 0) {
      failed = true
      console.error(`[typecheck] FAIL: @ts-nocheck/@ts-ignore/@ts-expect-error disallowed in strict file(s):`)
      for (const rel of optOuts) console.error(`  ${rel}`)
    }

    const strictNodeFiles = strictFiles.filter((abs) => !browserFileSet.has(abs))
    const strictBrowserFiles = strictFiles.filter((abs) => browserFileSet.has(abs))
    const strictBrowserOptions = browserCfg && Array.isArray(browserCfg.options?.lib)
      ? { ...strictCfg.options, lib: browserCfg.options.lib }
      : strictCfg.options

    // Only enforce strict diagnostics on the target strictFiles (and global errors),
    // never on transitively imported legacy files like lib/market-fetch.mjs.
    const strictNodeDiags = strictNodeFiles.length > 0
      ? collectProgramDiagnostics(root, strictNodeFiles, strictCfg.options, {
          restrictToFiles: strictNodeFiles,
        })
      : []
    const strictBrowserDiags = strictBrowserFiles.length > 0
      ? collectProgramDiagnostics(root, strictBrowserFiles, strictBrowserOptions, {
          restrictToFiles: strictBrowserFiles,
        })
      : []
    const strictDiags = dedupeDiags([...strictNodeDiags, ...strictBrowserDiags])
    if (strictDiags.length > 0) {
      failed = true
      console.error(`[typecheck] FAIL: ${strictDiags.length} strict diagnostic(s) across ${strictFiles.length} file(s):`)
      for (const d of strictDiags) {
        console.error(`  ${d.file}:${d.line}:${d.col} TS${d.code}: ${d.message}`)
      }
    } else {
      console.log(
        `[typecheck] Pass 2 strict OK: ${strictFiles.length} file(s) ` +
          `(node=${strictNodeFiles.length}, browser=${strictBrowserFiles.length})`,
      )
    }
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2)
  console.log(`[typecheck] done in ${elapsedSec}s (strict_files=${strictCount}, warnings=${warnings.length})`)
  if (failed) process.exit(1)
}

try {
  main()
} catch (err) {
  console.error(`[typecheck] ERROR: ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
}
