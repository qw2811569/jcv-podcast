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
  // Undefined / missing names
  2304, 2552, 2580, 2581, 2582, 2584, 2662, 2663,
  // Missing module / import path errors
  2307, 2834, 2835,
  // Missing export / member errors
  2305, 2459, 2460, 2613, 2614, 2724,
])

const isBlockingCode = (code) => (code >= 1000 && code < 2000) || BLOCKING_CODES.has(code)
const OPT_OUT_RE = /@ts-(?:nocheck|ignore|expect-error)\b/i

function parseArgs(argv) {
  const opts = {
    root: DEFAULT_REPO_ROOT,
    base: process.env.GITHUB_BASE_REF || '',
    newFiles: null,
    dumpWarnings: '',
    exceptionsFile: path.join(TYPECHECK_DIR, 'blocking-exceptions.json'),
    baselineFile: path.join(TYPECHECK_DIR, 'warning-baseline.json'),
    strictConfig: path.join(TYPECHECK_DIR, 'tsconfig.strict.json'),
    mainConfig: path.join(TYPECHECK_DIR, 'tsconfig.json'),
    skipBaseline: false,
    skipStrict: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--root') opts.root = path.resolve(argv[++i])
    else if (arg === '--base') opts.base = argv[++i]
    else if (arg === '--new-files') opts.newFiles = argv[++i].split(',').map((s) => s.trim()).filter(Boolean)
    else if (arg === '--dump-warnings') opts.dumpWarnings = path.resolve(argv[++i])
    else if (arg === '--exceptions') opts.exceptionsFile = path.resolve(argv[++i])
    else if (arg === '--baseline') opts.baselineFile = path.resolve(argv[++i])
    else if (arg === '--config') opts.mainConfig = path.resolve(argv[++i])
    else if (arg === '--strict-config') opts.strictConfig = path.resolve(argv[++i])
    else if (arg === '--skip-baseline') opts.skipBaseline = true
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

function loadConfig(configPath, overrideRoot) {
  const read = ts.readConfigFile(configPath, ts.sys.readFile)
  if (read.error) {
    const msg = ts.flattenDiagnosticMessageText(read.error.messageText, '\n')
    throw new Error(`Failed to read ${configPath}: TS${read.error.code}: ${msg}`)
  }
  const baseDir = overrideRoot ? path.dirname(configPath) : path.dirname(configPath)
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, baseDir, undefined, configPath)
  if (parsed.errors.length > 0) {
    const msgs = parsed.errors.map((d) => `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`)
    throw new Error(`Failed to parse ${configPath}:\n${msgs.join('\n')}`)
  }
  return parsed
}

function formatDiag(root, diag) {
  const message = ts.flattenDiagnosticMessageText(diag.messageText, '\n')
  if (!diag.file) {
    return { file: '<global>', line: 0, col: 0, code: diag.code, message }
  }
  const pos = diag.file.getLineAndCharacterOfPosition(diag.start ?? 0)
  return {
    file: toPosixRel(root, diag.file.fileName),
    line: pos.line + 1,
    col: pos.character + 1,
    code: diag.code,
    message,
  }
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

function collectProgramDiagnostics(root, fileNames, options) {
  const program = ts.createProgram({ rootNames: fileNames, options })
  const raw = ts.getPreEmitDiagnostics(program)
  const out = []
  for (const diag of raw) {
    if (diag.file) {
      const rel = toPosixRel(root, diag.file.fileName)
      if (rel.startsWith('node_modules/') || rel.includes('/node_modules/') || rel.startsWith('../')) continue
    }
    out.push(formatDiag(root, diag))
  }
  return sortDiags(out)
}

function resolveGitNewFiles(root, baseRef) {
  if (!baseRef) return []
  const candidates = baseRef.startsWith('origin/') || baseRef.includes('/')
    ? [baseRef]
    : [`origin/${baseRef}`, baseRef]
  let ref = null
  for (const cand of candidates) {
    try {
      execFileSync('git', ['rev-parse', '--verify', `${cand}^{commit}`], {
        cwd: root,
        stdio: ['ignore', 'ignore', 'ignore'],
      })
      ref = cand
      break
    } catch {
      // try next candidate
    }
  }
  if (!ref) {
    console.log(`[typecheck] note: base ref "${baseRef}" not found locally; skipping git diff new-file discovery`)
    return []
  }
  const raw = execFileSync(
    'git',
    ['-c', 'core.quotepath=off', 'diff', '--name-only', '--diff-filter=A', `${ref}...HEAD`],
    { cwd: root, encoding: 'utf8' },
  )
  return raw
    .split('\n')
    .map((line) => line.trim())
    .filter(isProductionMjs)
    .filter((rel) => fs.existsSync(path.join(root, rel)))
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

  const mainCfg = loadConfig(opts.mainConfig, opts.root !== DEFAULT_REPO_ROOT)
  const mainDiags = collectProgramDiagnostics(root, mainCfg.fileNames, mainCfg.options)
  const blocking = []
  const warnings = []
  for (const d of mainDiags) {
    if (isBlockingCode(d.code)) blocking.push(d)
    else warnings.push(d)
  }

  const { unmatched, matched, stale } = checkExceptions(blocking, opts.exceptionsFile)

  if (opts.dumpWarnings) {
    fs.mkdirSync(path.dirname(opts.dumpWarnings), { recursive: true })
    const byCode = {}
    for (const w of warnings) byCode[w.code] = (byCode[w.code] ?? 0) + 1
    fs.writeFileSync(
      opts.dumpWarnings,
      JSON.stringify({ total_warnings: warnings.length, by_code: byCode, warnings }, null, 2) + '\n',
      'utf8',
    )
  }

  let failed = false

  console.log(
    `[typecheck] Pass 1: scanned ${mainCfg.fileNames.length} file(s); ` +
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
      } else if (warnings.length > maxWarnings) {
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
      } else {
        console.log(`[typecheck] warning ratchet OK: ${warnings.length}/${maxWarnings}`)
      }
    }
  }

  let strictCount = 0
  if (!opts.skipStrict) {
    const strictCfg = loadConfig(opts.strictConfig, opts.root !== DEFAULT_REPO_ROOT)
    const discoveredNew = opts.newFiles !== null
      ? opts.newFiles.filter(isProductionMjs).filter((rel) => fs.existsSync(path.join(root, rel)))
      : resolveGitNewFiles(root, opts.base)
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

    const strictDiags = collectProgramDiagnostics(root, strictFiles, strictCfg.options)
    if (strictDiags.length > 0) {
      failed = true
      console.error(`[typecheck] FAIL: ${strictDiags.length} strict diagnostic(s) across ${strictFiles.length} file(s):`)
      for (const d of strictDiags) {
        console.error(`  ${d.file}:${d.line}:${d.col} TS${d.code}: ${d.message}`)
      }
    } else {
      console.log(`[typecheck] Pass 2 strict OK: ${strictFiles.length} file(s)`)
    }
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2)
  console.log(`[typecheck] done in ${elapsedSec}s (strict_files=${strictCount}, warnings=${warnings.length})`)
  if (failed) process.exit(1)
}

main()
