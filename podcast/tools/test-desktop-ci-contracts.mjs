#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { gzipSync, gunzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { isolatedEnvironment, verifyLauncherFixture } from './test-isolated-runtime.mjs'

export const CATALOG_SCHEMA = 'podcast-desktop-ci-contract-catalog/v1'
export const CASE_SCHEMA = 'podcast-conformance-case-index/v1'
export const MAX_GROUP_TIMEOUT_MS = 1_800_000
export const TOTAL_TIMEOUT_MS = 1_800_000
export const MAX_ENCODED_EXPORT_BYTES = 67_108_864
const here = path.dirname(fileURLToPath(import.meta.url))
const fail = code => { throw new Error(`DESKTOP_CI_CONTRACT_${code}`) }
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const exact = (value, keys) => object(value) && Object.keys(value).sort().join('\0') === [...keys].sort().join('\0')

function strictJson(bytes) {
  const source = Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes)
  let at = 0
  const white = () => { while (/\s/u.test(source[at] || '')) at++ }
  const string = () => {
    const start = at++
    while (at < source.length) {
      if (source[at] === '\\') { at += 2; continue }
      if (source[at++] === '"') return JSON.parse(source.slice(start, at))
    }
    fail('JSON')
  }
  const value = () => {
    white()
    if (source[at] === '{') {
      at++; const result = {}; const seen = new Set(); white()
      if (source[at] === '}') { at++; return result }
      while (true) {
        white(); if (source[at] !== '"') fail('JSON')
        const key = string(); if (seen.has(key)) fail('JSON_DUPLICATE_KEY'); seen.add(key)
        white(); if (source[at++] !== ':') fail('JSON')
        result[key] = value(); white()
        const token = source[at++]; if (token === '}') return result; if (token !== ',') fail('JSON')
      }
    }
    if (source[at] === '[') {
      at++; const result = []; white()
      if (source[at] === ']') { at++; return result }
      while (true) { result.push(value()); white(); const token = source[at++]; if (token === ']') return result; if (token !== ',') fail('JSON') }
    }
    if (source[at] === '"') return string()
    const match = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/u.exec(source.slice(at))
    if (!match) fail('JSON')
    at += match[0].length
    return JSON.parse(match[0])
  }
  const result = value(); white(); if (at !== source.length) fail('JSON'); return result
}

function relative(value, suffix) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/u.test(value)
      || value.split('/').some(part => part === '.' || part === '..') || value.split('/').includes('.git')
      || (suffix && !value.endsWith(suffix))) fail('PATH')
  return value
}

function physical(target, kind) {
  if (!path.isAbsolute(target)) fail('ABSOLUTE_PATH')
  const resolved = fs.realpathSync(target)
  if (resolved !== target) fail('PHYSICAL_PATH')
  const stat = fs.lstatSync(target)
  if (stat.isSymbolicLink() || (kind === 'directory' ? !stat.isDirectory() : !stat.isFile())) fail('FILE_TYPE')
  return resolved
}

function safeFile(root, rel) {
  relative(rel)
  let current = root
  for (const part of rel.split('/')) {
    current = path.join(current, part)
    const stat = fs.lstatSync(current)
    if (stat.isSymbolicLink()) fail('SYMLINK')
  }
  const stat = fs.lstatSync(current)
  if (!stat.isFile()) fail('NOT_REGULAR')
  return current
}

function pinFile(root, pin) {
  if (!exact(pin, ['path', 'bytes', 'sha256']) || !Number.isSafeInteger(pin.bytes) || pin.bytes < 0
      || !/^[a-f0-9]{64}$/u.test(pin.sha256)) fail('PIN_SHAPE')
  const bytes = fs.readFileSync(safeFile(root, pin.path))
  if (bytes.length !== pin.bytes || digest(bytes) !== pin.sha256) fail('PIN_MISMATCH')
  return { ...pin }
}

function validateCatalog(catalog) {
  if (!exact(catalog, ['schema', 'groups']) || catalog.schema !== CATALOG_SCHEMA
      || !Array.isArray(catalog.groups) || catalog.groups.length === 0) fail('CATALOG_SCHEMA')
  const groups = new Set(), tests = new Set(), cases = new Set(), pins = new Set()
  for (const group of catalog.groups) {
    if (!exact(group, ['group_id', 'engine', 'tests', 'required_cases', 'golden_case_ids', 'input_pins', 'with_workspace', 'timeout_ms'])) fail('GROUP_SHAPE')
    relative(group.group_id); if (groups.has(group.group_id)) fail('GROUP_DUPLICATE'); groups.add(group.group_id)
    if (!['node-test', 'python-script'].includes(group.engine) || typeof group.with_workspace !== 'boolean'
        || !Number.isSafeInteger(group.timeout_ms) || group.timeout_ms < 1 || group.timeout_ms > MAX_GROUP_TIMEOUT_MS) fail('GROUP_VALUE')
    if (!Array.isArray(group.tests) || group.tests.length === 0 || (group.engine === 'python-script' && group.tests.length !== 1)) fail('TESTS')
    for (const test of group.tests) {
      relative(test, group.engine === 'node-test' ? '.test.mjs' : '.test.py')
      if (tests.has(test)) fail('TEST_DUPLICATE'); tests.add(test)
    }
    if (!Array.isArray(group.required_cases) || group.required_cases.length === 0
        || new Set(group.required_cases).size !== group.required_cases.length) fail('CASES')
    for (const id of group.required_cases) { relative(id); if (cases.has(id)) fail('CASE_CROSS_GROUP_DUPLICATE'); cases.add(id) }
    if (!Array.isArray(group.golden_case_ids) || group.golden_case_ids.length === 0
        || new Set(group.golden_case_ids).size !== group.golden_case_ids.length
        || group.golden_case_ids.some(id => !group.required_cases.includes(id))) fail('GOLDENS')
    if (!Array.isArray(group.input_pins) || group.input_pins.length === 0) fail('PINS')
    for (const pin of group.input_pins) {
      if (!object(pin) || typeof pin.path !== 'string') fail('PIN_SHAPE')
      relative(pin.path); if (pins.has(pin.path)) fail('PIN_DUPLICATE'); pins.add(pin.path)
    }
    if (group.tests.some(test => !group.input_pins.some(pin => pin.path === test))) fail('UNPINNED_TEST')
  }
  return catalog
}

function executablePin(executable) {
  const bytes = fs.readFileSync(executable)
  const version = spawnSync(executable, ['--version'], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } })
  if (version.status !== 0) fail('EXECUTABLE_VERSION')
  return { path: executable, bytes: bytes.length, sha256: digest(bytes), version: version.stdout.trim() }
}

function copyWorkspace(checkout, tempRoot) {
  const fixture = verifyLauncherFixture(checkout)
  const workspace = path.join(tempRoot, 'workspace')
  fs.mkdirSync(workspace, { mode: 0o700 })
  for (const row of fixture.files) {
    const target = path.join(workspace, row.path)
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
    fs.writeFileSync(target, row.bytes, { flag: 'wx', mode: row.path.endsWith('.sh') ? 0o500 : 0o400 })
  }
  fs.writeFileSync(path.join(workspace, 'source-pins.json'), fixture.manifestBytes, { flag: 'wx', mode: 0o400 })
  return workspace
}

function walkRegular(root) {
  const rows = []
  const visit = (directory, prefix = '') => {
    for (const name of fs.readdirSync(directory).sort()) {
      const rel = prefix ? `${prefix}/${name}` : name; relative(rel)
      const target = path.join(directory, name); const stat = fs.lstatSync(target)
      if (stat.isSymbolicLink()) fail('PROOF_SYMLINK')
      if (stat.isDirectory()) visit(target, rel)
      else if (stat.isFile()) { const bytes = fs.readFileSync(target); rows.push({ path: rel, mode: stat.mode & 0o777, bytes: bytes.length, sha256: digest(bytes), content: bytes.toString('base64') }) }
      else fail('PROOF_NONREGULAR')
    }
  }
  visit(root); return rows
}

function verifyIndex(proofRoot, group) {
  const indexBytes = fs.readFileSync(safeFile(proofRoot, 'index.json'))
  const index = strictJson(indexBytes)
  if (!exact(index, ['schema', 'cases']) || index.schema !== CASE_SCHEMA || !Array.isArray(index.cases)) fail('INDEX_SHAPE')
  const expected = new Set(group.required_cases), seen = new Set()
  for (const row of index.cases) {
    if (!exact(row, ['case_id', 'status', 'evidence']) || typeof row.case_id !== 'string' || row.status !== 'PASS'
        || !Array.isArray(row.evidence) || row.evidence.length === 0 || seen.has(row.case_id) || !expected.has(row.case_id)) fail('CASE')
    seen.add(row.case_id)
    for (const evidence of row.evidence) {
      if (!exact(evidence, ['path', 'bytes', 'sha256']) || !Number.isSafeInteger(evidence.bytes) || evidence.bytes < 1
          || !/^[a-f0-9]{64}$/u.test(evidence.sha256) || evidence.path === 'index.json') fail('EVIDENCE_SHAPE')
      const bytes = fs.readFileSync(safeFile(proofRoot, evidence.path))
      if (bytes.length !== evidence.bytes || digest(bytes) !== evidence.sha256) fail('EVIDENCE_MISMATCH')
    }
  }
  if (seen.size !== expected.size || [...expected].some(id => !seen.has(id))
      || group.golden_case_ids.some(id => !seen.has(id))) fail('CASE_SET')
  return { bytes: indexBytes.length, sha256: digest(indexBytes), cases: seen.size }
}

function archive(groupId, members, maxEncodedBytes) {
  const document = Buffer.from(`${JSON.stringify({ schema: 'podcast-desktop-ci-proof-archive/v1', group_id: groupId, members })}\n`)
  const gzip = gzipSync(document, { level: 9 }); const encoded = gzip.toString('base64')
  if (Buffer.byteLength(encoded) > maxEncodedBytes) fail('EXPORT_CAP')
  const restored = strictJson(gunzipSync(gzip))
  if (!exact(restored, ['schema', 'group_id', 'members']) || restored.schema !== 'podcast-desktop-ci-proof-archive/v1'
      || restored.group_id !== groupId || JSON.stringify(restored.members) !== JSON.stringify(members)) fail('ARCHIVE_READBACK')
  for (const member of restored.members) {
    const bytes = Buffer.from(member.content, 'base64')
    if (bytes.length !== member.bytes || digest(bytes) !== member.sha256) fail('ARCHIVE_READBACK')
  }
  return { gzip, encoded, gzip_sha256: digest(gzip), base64_sha256: digest(Buffer.from(encoded)), file_count: members.length }
}

async function child(group, argv, options, timeoutMs) {
  const stdout = fs.createWriteStream(options.stdout, { flags: 'wx', mode: 0o600 })
  const stderr = fs.createWriteStream(options.stderr, { flags: 'wx', mode: 0o600 })
  const started_utc = new Date().toISOString(); const proc = spawn(argv[0], argv.slice(1), { cwd: options.cwd, env: options.env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  proc.stdout.pipe(stdout); proc.stderr.pipe(stderr)
  let timedOut = false, cleanup = []
  const timer = setTimeout(() => { timedOut = true; try { process.kill(-proc.pid, 'SIGTERM'); cleanup.push('SIGTERM') } catch (error) { if (error.code !== 'ESRCH') cleanup.push(`SIGTERM:${error.code}`) } }, timeoutMs)
  const result = await new Promise(resolve => {
    let exit = null, signal = null, closed = false
    proc.once('exit', (code, sig) => { exit = code; signal = sig })
    proc.once('close', () => { closed = true; resolve({ exit, signal, closed }) })
    proc.once('error', error => resolve({ error: error.message, exit, signal, closed }))
  })
  clearTimeout(timer)
  if (timedOut) { try { process.kill(-proc.pid, 'SIGKILL'); cleanup.push('SIGKILL') } catch (error) { if (error.code !== 'ESRCH') cleanup.push(`SIGKILL:${error.code}`) } }
  await Promise.all([new Promise(resolve => stdout.end(resolve)), new Promise(resolve => stderr.end(resolve))])
  return { pid: proc.pid, argv, started_utc, finished_utc: new Date().toISOString(), timed_out: timedOut, cleanup, ...result }
}

function emitFrame(output, groupId, bundle) {
  const metadata = { group_id: groupId, encoding: 'gzip+base64', chunk_chars: 4096 }
  output.write(`P3_DESKTOP_CONTRACT_PROOF_V1_BEGIN ${JSON.stringify(metadata)}\n`)
  for (let at = 0; at < bundle.encoded.length; at += 4096) output.write(`${bundle.encoded.slice(at, at + 4096)}\n`)
  output.write(`P3_DESKTOP_CONTRACT_PROOF_V1_END ${JSON.stringify({ group_id: groupId, gzip_bytes: bundle.gzip.length, gzip_sha256: bundle.gzip_sha256, base64_bytes: Buffer.byteLength(bundle.encoded), base64_sha256: bundle.base64_sha256, file_count: bundle.file_count })}\n`)
}

export async function runDesktopContracts({ checkoutRoot, catalogPath, catalogSha256, outputParent, output = process.stdout, maxEncodedBytes = MAX_ENCODED_EXPORT_BYTES, totalTimeoutMs = TOTAL_TIMEOUT_MS } = {}) {
  if (!Number.isSafeInteger(maxEncodedBytes) || maxEncodedBytes < 1 || maxEncodedBytes > MAX_ENCODED_EXPORT_BYTES
      || !Number.isSafeInteger(totalTimeoutMs) || totalTimeoutMs < 1 || totalTimeoutMs > TOTAL_TIMEOUT_MS) fail('LIMIT')
  checkoutRoot = physical(checkoutRoot, 'directory'); outputParent = physical(outputParent, 'directory')
  if (fs.realpathSync(process.cwd()) !== checkoutRoot) fail('CWD')
  catalogPath = physical(catalogPath, 'file')
  const catalogBytes = fs.readFileSync(catalogPath)
  if (!/^[a-f0-9]{64}$/u.test(catalogSha256) || digest(catalogBytes) !== catalogSha256) fail('CATALOG_PIN')
  const catalog = validateCatalog(strictJson(catalogBytes))
  for (const group of catalog.groups) for (const pin of group.input_pins) pinFile(checkoutRoot, pin)
  const node = physical(process.execPath, 'file')
  const pythonLookup = spawnSync('/usr/bin/env', ['python3', '-c', 'import os,sys;print(os.path.realpath(sys.executable))'], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } })
  if (pythonLookup.status !== 0) fail('PYTHON')
  const python = physical(pythonLookup.stdout.trim(), 'file')
  const runtimePins = { node: executablePin(node), python: executablePin(python) }
  const root = fs.mkdtempSync(path.join(outputParent, 'p3-desktop-contract-proof-'))
  fs.chmodSync(root, 0o700)
  const began = performance.now(), results = []; let encodedTotal = 0, executionUnknown = false
  for (const group of catalog.groups) {
    if (executionUnknown) { results.push({ group_id: group.group_id, status: 'UNKNOWN', error: 'PRIOR_EXECUTION_UNKNOWN' }); continue }
    const remaining = Math.floor(totalTimeoutMs - (performance.now() - began))
    if (remaining < 1) { results.push({ group_id: group.group_id, status: 'RED', error: 'TOTAL_TIMEOUT' }); continue }
    const groupRoot = path.join(root, group.group_id); const proofRoot = path.join(groupRoot, 'proof'); const captureRoot = path.join(groupRoot, 'capture')
    fs.mkdirSync(proofRoot, { recursive: true, mode: 0o700 }); fs.mkdirSync(captureRoot, { mode: 0o700 })
    const home = path.join(groupRoot, 'home'), guardBin = path.join(groupRoot, 'guard-bin'), envFile = path.join(groupRoot, 'empty.env')
    fs.mkdirSync(home, { mode: 0o700 }); fs.mkdirSync(guardBin, { mode: 0o700 }); fs.writeFileSync(envFile, '', { flag: 'wx', mode: 0o600 })
    for (const cli of ['claude', 'codex', 'gemini']) fs.writeFileSync(path.join(guardBin, cli), '#!/bin/sh\nexit 127\n', { flag: 'wx', mode: 0o500 })
    const workspace = group.with_workspace ? copyWorkspace(checkoutRoot, groupRoot) : path.join(groupRoot, 'unused-workspace')
    const env = isolatedEnvironment({ home, workspace, envFile, guardBin, withWorkspace: group.with_workspace })
    env.PODCAST_NATIVE_PROOF_ROOT = proofRoot; env.PODCAST_APPS_TRANSPORT_PROOF_ROOT = proofRoot
    const argv = group.engine === 'node-test' ? [node, '--test', '--test-concurrency=1', ...group.tests.map(test => path.join(checkoutRoot, test))]
      : [python, '-I', '-B', path.join(checkoutRoot, group.tests[0])]
    let primary = null, receipt
    try {
      receipt = await child(group, argv, { cwd: checkoutRoot, env, stdout: path.join(captureRoot, 'stdout.bin'), stderr: path.join(captureRoot, 'stderr.bin') }, Math.min(group.timeout_ms, remaining))
      fs.writeFileSync(path.join(captureRoot, 'child-receipt.json'), `${JSON.stringify(receipt, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
      if (receipt.error || receipt.timed_out || !receipt.closed) { executionUnknown = true; fail('EXECUTION_UNKNOWN') }
      if (receipt.exit !== 0) fail('CHILD_RED')
      const index = verifyIndex(proofRoot, group)
      fs.writeFileSync(path.join(captureRoot, 'verification.json'), `${JSON.stringify({ index, runtimePins }, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
    } catch (error) { primary = error }
    let bundle
    try {
      for (const pin of group.input_pins) pinFile(checkoutRoot, pin)
      const members = [...walkRegular(proofRoot).map(row => ({ ...row, path: `proof/${row.path}` })), ...walkRegular(captureRoot).map(row => ({ ...row, path: `capture/${row.path}` }))]
      if (members.length === 0) fail('EMPTY_ARCHIVE')
      bundle = archive(group.group_id, members, Math.min(maxEncodedBytes, MAX_ENCODED_EXPORT_BYTES - encodedTotal))
      encodedTotal += Buffer.byteLength(bundle.encoded); emitFrame(output, group.group_id, bundle)
    } catch (error) { if (!primary) primary = error }
    results.push({ group_id: group.group_id, status: primary ? (executionUnknown ? 'UNKNOWN' : 'RED') : 'PASS', error: primary?.message, receipt, archive: bundle && { gzip_bytes: bundle.gzip.length, gzip_sha256: bundle.gzip_sha256, base64_bytes: Buffer.byteLength(bundle.encoded), file_count: bundle.file_count } })
  }
  return { ok: results.every(row => row.status === 'PASS'), root, results, encoded_bytes: encodedTotal }
}

function parseArgs(argv) {
  const allowed = new Set(['--checkout-root', '--catalog', '--catalog-sha256', '--output-parent']); const result = {}
  if (argv.length !== 8) fail('ARGV')
  for (let at = 0; at < argv.length; at += 2) {
    if (!allowed.has(argv[at]) || result[argv[at]] !== undefined || !argv[at + 1]) fail('ARGV')
    result[argv[at]] = argv[at + 1]
  }
  if (Object.keys(result).length !== allowed.size) fail('ARGV')
  return result
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = parseArgs(process.argv.slice(2))
    const result = await runDesktopContracts({ checkoutRoot: args['--checkout-root'], catalogPath: args['--catalog'], catalogSha256: args['--catalog-sha256'], outputParent: args['--output-parent'] })
    process.exitCode = result.ok ? 0 : 1
  } catch (error) { process.stderr.write(`${error.stack || error}\n`); process.exitCode = 1 }
}
