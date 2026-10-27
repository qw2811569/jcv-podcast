#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { isolatedEnvironment, verifyLauncherFixture, FIXTURE_DIR, LAUNCHER_FILES } from './test-isolated-runtime.mjs'
import { parseNativeJson, hasExactKeys } from './lib/podcast-native-json.mjs'

// SOURCE-ONLY DRAFT. No callbacks/argv/env overrides select commands at runtime.
export const FRAME_SCHEMA = 'podcast-ci-capture-frames/v1'
export const POLICY_PATH = 'podcast/ci/desktop-capture.policy.json'
export const CATALOG_PATH = 'podcast/ci/desktop-capture.catalog.json'
export const ADAPTER_PATH = 'scripts/ci/desktop-ci-capture-adapter.py'
export const SOURCE_OBJECTS_PATH = 'podcast/ci/desktop-capture.source-objects.json'
const MAX_OUTPUT = 128 * 1024 * 1024
const TOTAL_MS = 1800000
const CLEANUP_MS = 15000
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
let artifactRootForFailure = null
let setupDeadlineForFailure = null
const setupState = { source_commit: null, tree_commit: null, private_input: null }
const setupSecondary = []
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n')
const mono = () => Number(process.hrtime.bigint()) / 1e6
const fail = code => { throw Object.assign(new Error(code), { code }) }
const exact = (value, keys) => { if (!hasExactKeys(value, keys)) fail('CI_WRAPPER_CLOSED_SCHEMA') }
function clean(value) {
  if (typeof value !== 'string' || !value || value.startsWith('/') || value.includes('\\') ||
      /[\u0000-\u001f\u007f]/u.test(value) || value.split('/').some(part => !part || ['.', '..', '.git'].includes(part))) fail('CI_WRAPPER_PATH')
  return value
}
function sourceRef(value) { if (typeof value !== 'string' || !/^[a-f0-9]{40}$/u.test(value)) fail('CI_WRAPPER_SOURCE_REF'); return value }
function checkedList(values) {
  if (!Array.isArray(values) || !values.length || new Set(values).size !== values.length) fail('CI_WRAPPER_PATH_LIST')
  values.forEach(clean); return values
}
function strict(raw) { return parseNativeJson(raw, { code: 'CI_WRAPPER_JSON' }) }
function importSourceObjects(work, raw, source, deadline) {
  const capsule = strict(raw)
  exact(capsule, ['schema', 'source_commit', 'root_tree', 'total_bytes', 'object_count', 'max_depth', 'objects'])
  if (capsule.schema !== 'podcast-ci-source-objects/v1' || capsule.source_commit !== source ||
      !/^[a-f0-9]{40}$/u.test(capsule.root_tree) || !Array.isArray(capsule.objects) ||
      !capsule.objects.length || capsule.objects.length > 20000 || capsule.object_count !== capsule.objects.length ||
      !Number.isSafeInteger(capsule.max_depth) || capsule.max_depth < 0 || capsule.max_depth > 64 ||
      raw.length > 32 * 1024 * 1024) fail('CI_WRAPPER_SOURCE_OBJECTS')
  const objects = new Map(); let total = 0
  for (const item of capsule.objects) {
    exact(item, ['type', 'oid', 'bytes', 'sha256', 'base64'])
    if (!['commit', 'tree'].includes(item.type) || !/^[a-f0-9]{40}$/u.test(item.oid) ||
        objects.has(item.oid) || !Number.isSafeInteger(item.bytes) || item.bytes < 0) fail('CI_WRAPPER_OBJECT_SHAPE')
    const body = Buffer.from(item.base64, 'base64')
    if (body.toString('base64') !== item.base64 || body.length !== item.bytes || sha(body) !== item.sha256) fail('CI_WRAPPER_OBJECT_PIN')
    total += body.length
    if (total > 16 * 1024 * 1024) fail('CI_WRAPPER_OBJECT_BYTES')
    const oid = git(work, ['hash-object', '-t', item.type, '-w', '--stdin'], deadline, body).toString().trim()
    if (oid !== item.oid) fail('CI_WRAPPER_OBJECT_OID')
    objects.set(oid, { ...item, body })
  }
  if (total !== capsule.total_bytes || objects.get(source)?.type !== 'commit' ||
      [...objects.values()].filter(item => item.type === 'commit').length !== 1) fail('CI_WRAPPER_OBJECT_COUNT')
  const root = /^tree ([a-f0-9]{40})\n/u.exec(objects.get(source).body.toString('utf8'))?.[1]
  if (root !== capsule.root_tree) fail('CI_WRAPPER_OBJECT_ROOT')
  const reached = new Set([source])
  const heights = new Map(), active = new Set(), blobs = new Set()
  const walk = (oid, depth) => {
    if (depth > 64) fail('CI_WRAPPER_OBJECT_DEPTH')
    if (heights.has(oid)) { if (depth + heights.get(oid) > 64) fail('CI_WRAPPER_OBJECT_DEPTH'); return heights.get(oid) }
    if (active.has(oid)) fail('CI_WRAPPER_OBJECT_CYCLE')
    const item = objects.get(oid)
    if (item?.type !== 'tree') fail('CI_WRAPPER_OBJECT_TREE_MISSING')
    reached.add(oid); active.add(oid); let height = 0
    for (let offset = 0; offset < item.body.length;) {
      const space = item.body.indexOf(32, offset), nul = item.body.indexOf(0, space + 1)
      if (space < offset || nul <= space || nul + 21 > item.body.length) fail('CI_WRAPPER_OBJECT_TREE')
      const mode = item.body.subarray(offset, space).toString('ascii')
      const name = new TextDecoder('utf-8', { fatal: true }).decode(item.body.subarray(space + 1, nul))
      if (!name || name.includes('/') || ['.', '..', '.git'].includes(name)) fail('CI_WRAPPER_OBJECT_NAME')
      const child = item.body.subarray(nul + 1, nul + 21).toString('hex')
      if (['40000', '040000'].includes(mode)) height = Math.max(height, 1 + walk(child, depth + 1))
      else {
        if (!['100644', '100755', '120000'].includes(mode)) fail('CI_WRAPPER_OBJECT_BLOB_MISSING')
        blobs.add(child)
      }
      offset = nul + 21
    }
    active.delete(oid); heights.set(oid, height)
    if (depth + height > 64) fail('CI_WRAPPER_OBJECT_DEPTH')
    return height
  }
  if (walk(root, 0) !== capsule.max_depth) fail('CI_WRAPPER_OBJECT_DEPTH')
  if (reached.size !== objects.size) fail('CI_WRAPPER_OBJECT_EXTRA')
  const blobList = [...blobs]
  const checked = git(work, ['cat-file', '--batch-check'], deadline, Buffer.from(blobList.join('\n') + '\n')).toString().trimEnd().split('\n')
  if (checked.length !== blobList.length || checked.some((line, at) => {
    const [oid, type] = line.split(' '); return oid !== blobList[at] || type !== 'blob'
  })) fail('CI_WRAPPER_OBJECT_BLOB_MISSING')
}
function before(deadline) { if (mono() >= deadline) fail('CI_WRAPPER_WHOLE_DEADLINE') }
function git(repo, args, deadline, input) {
  before(deadline)
  const result = spawnSync('/usr/bin/git', ['--no-optional-locks', '-c', 'core.pager=cat', '-C', repo, ...args], {
    input, timeout: Math.max(1, Math.min(5000, Math.floor(deadline - mono()))), killSignal: 'SIGKILL',
    maxBuffer: 32 * 1024 * 1024, env: { PATH: '/usr/bin:/bin', HOME: '/nonexistent',
      GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', LANG: 'C.UTF-8',
      GIT_AUTHOR_NAME: 'CI private input', GIT_AUTHOR_EMAIL: 'ci@local.invalid',
      GIT_COMMITTER_NAME: 'CI private input', GIT_COMMITTER_EMAIL: 'ci@local.invalid' },
  })
  if (result.error || result.status !== 0 || result.signal) fail('CI_WRAPPER_GIT:' + args[0])
  return result.stdout
}
function writeVerified(file, raw, mode = 0o644) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const fd = fs.openSync(file, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, mode)
  let primary
  try {
    fs.writeFileSync(fd, raw); fs.fchmodSync(fd, mode); fs.fsyncSync(fd)
    const before = fs.fstatSync(fd), output = Buffer.alloc(raw.length)
    for (let offset = 0; offset < raw.length;) {
      const count = fs.readSync(fd, output, offset, Math.min(65536, raw.length - offset), offset)
      if (!count) fail('CI_WRAPPER_PRIVATE_COPY_SHORT'); offset += count
    }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, raw.length) !== 0) fail('CI_WRAPPER_PRIVATE_COPY_EXTRA')
    const after = fs.fstatSync(fd), named = fs.lstatSync(file)
    const keys = ['dev', 'ino', 'mode', 'nlink', 'size', 'mtimeMs', 'ctimeMs']
    if (!before.isFile() || before.nlink !== 1 || keys.some(key => before[key] !== after[key] || after[key] !== named[key]) || !output.equals(raw)) fail('CI_WRAPPER_PRIVATE_COPY_DRIFT')
  } catch (error) { primary = error; throw error }
  finally {
    try { fs.closeSync(fd) } catch (error) {
      if (!primary) throw error
      setupSecondary.push({ code: 'SETUP_CLOSE_FAILED', detail: { message: error.message, file } })
    }
  }
}

function archiveMembers(gzip, rows) {
  const tar = gunzipSync(gzip, { maxOutputLength: MAX_OUTPUT + 20000 * 2048 + 1024 })
  const members = new Map(); let pax = null; let eof = false
  for (let at = 0; at + 512 <= tar.length;) {
    const header = tar.subarray(at, at + 512); at += 512
    if (header.every(value => value === 0)) {
      if (tar.length - at < 512 || !tar.subarray(at).every(value => value === 0)) fail('CI_WRAPPER_TAR_EOF')
      eof = true; break
    }
    const text = (from, length) => header.subarray(from, from + length).toString('utf8').replace(/\0.*$/su, '')
    const integer = (from, length) => { const value = text(from, length).trim(); if (!/^[0-7]+$/u.test(value)) fail('CI_WRAPPER_TAR_NUMBER'); return parseInt(value, 8) }
    const checksum = [...header].reduce((sum, value, index) => sum + (index >= 148 && index < 156 ? 32 : value), 0)
    if (checksum !== integer(148, 8)) fail('CI_WRAPPER_TAR_CHECKSUM')
    const size = integer(124, 12)
    if (!Number.isSafeInteger(size) || size > 33554432 || at + size > tar.length) fail('CI_WRAPPER_TAR_CAP')
    const body = tar.subarray(at, at + size); at += Math.ceil(size / 512) * 512
    const type = text(156, 1)
    if (type === 'x') {
      if (pax) fail('CI_WRAPPER_TAR_PAX')
      pax = {}
      for (let offset = 0; offset < body.length;) {
        const space = body.indexOf(32, offset), length = Number(body.subarray(offset, space).toString('ascii'))
        if (space < offset || !Number.isSafeInteger(length) || length <= 0 || offset + length > body.length || body[offset + length - 1] !== 10) fail('CI_WRAPPER_TAR_PAX')
        const record = body.subarray(space + 1, offset + length - 1).toString('utf8'), equal = record.indexOf('=')
        if (equal < 1 || record.slice(0, equal) !== 'path' || Object.hasOwn(pax, 'path')) fail('CI_WRAPPER_TAR_PAX')
        pax.path = record.slice(equal + 1); offset += length
      }
      continue
    }
    if (!['0', ''].includes(type)) fail('CI_WRAPPER_TAR_TYPE')
    const prefix = text(345, 155), name = clean(pax?.path ?? (prefix ? prefix + '/' : '') + text(0, 100)); pax = null
    if (members.has(name) || members.size >= 20000) fail('CI_WRAPPER_TAR_DUPLICATE')
    members.set(name, { bytes: body, mode: integer(100, 8) })
  }
  if (!eof || pax || !Array.isArray(rows) || !rows.length || rows.length !== members.size) fail('CI_WRAPPER_TAR_INVENTORY')
  const seen = new Set()
  for (const row of rows) {
    exact(row, ['path', 'bytes', 'sha256', 'mode']); clean(row.path)
    const member = members.get(row.path)
    if (!member || seen.has(row.path) || member.bytes.length !== row.bytes || sha(member.bytes) !== row.sha256 || member.mode !== parseInt(row.mode, 8)) fail('CI_WRAPPER_TAR_MEMBER_HASH')
    seen.add(row.path)
  }
  return members
}

// The caller supplies the fixed, already sealed Root catalog, never a footer's
// self-declared group list. Incomplete exports stay readable but cannot be green.
export function decodeFrames(bytes, catalog) {
  exact(catalog, ['schema', 'source_commit', 'groups'])
  if (catalog.schema !== 'podcast-ci-capture-catalog/v2' || !Array.isArray(catalog.groups) ||
      !catalog.groups.length || catalog.groups.length > 4) fail('CI_WRAPPER_FRAME_CATALOG')
  sourceRef(catalog.source_commit)
  const names = []
  for (const group of catalog.groups) {
    exact(group, ['group_id', 'manifest_path', 'bytes', 'sha256'])
    clean(group.group_id); clean(group.manifest_path)
    if (group.group_id.includes('/') || names.includes(group.group_id) || !Number.isSafeInteger(group.bytes) || group.bytes < 1 ||
        !/^[a-f0-9]{64}$/u.test(group.sha256)) fail('CI_WRAPPER_FRAME_CATALOG')
    names.push(group.group_id)
  }
  if (!Buffer.isBuffer(bytes) || bytes.length > MAX_OUTPUT || !bytes.length || bytes.at(-1) !== 10) fail('CI_WRAPPER_FRAME_TRUNCATED')
  const output = new Map(); const sequence = []; let current = null; let footer = null
  for (const line of new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, -1)).split('\n')) {
    const row = strict(Buffer.from(line))
    if (footer || row.schema !== FRAME_SCHEMA) fail('CI_WRAPPER_FRAME_SCHEMA')
    if (row.type === 'BEGIN' || row.type === 'END') {
      exact(row, ['type', 'schema', 'group', 'kind', 'bytes', 'sha256'])
      if (!Number.isSafeInteger(row.bytes) || row.bytes < 0 || !/^[a-f0-9]{64}$/u.test(row.sha256)) fail('CI_WRAPPER_FRAME_PIN')
      const key = clean(row.group) + ':' + clean(row.kind)
      if (row.type === 'BEGIN') {
        if (current || output.has(key)) fail('CI_WRAPPER_FRAME_DUPLICATE')
        current = { key, declaration: row, parts: [], length: 0 }
      } else {
        if (!current || current.key !== key || current.declaration.bytes !== row.bytes ||
            current.declaration.sha256 !== row.sha256) fail('CI_WRAPPER_FRAME_END')
        const raw = Buffer.concat(current.parts)
        if (raw.length !== row.bytes || sha(raw) !== row.sha256) fail('CI_WRAPPER_FRAME_HASH')
        output.set(key, raw); sequence.push(key); current = null
      }
    } else if (row.type === 'CHUNK') {
      exact(row, ['type', 'schema', 'group', 'kind', 'offset', 'bytes', 'sha256', 'base64'])
      if (!current || current.key !== row.group + ':' + row.kind || row.offset !== current.length ||
          !Number.isSafeInteger(row.bytes) || row.bytes <= 0 || row.bytes > 24576 || typeof row.base64 !== 'string') fail('CI_WRAPPER_FRAME_OFFSET')
      const raw = Buffer.from(row.base64, 'base64')
      if (raw.toString('base64') !== row.base64 || raw.length !== row.bytes || sha(raw) !== row.sha256) fail('CI_WRAPPER_FRAME_CHUNK_HASH')
      current.length += raw.length
      if (current.length > current.declaration.bytes) fail('CI_WRAPPER_FRAME_OVERFLOW')
      current.parts.push(raw)
    } else if (row.type === 'FOOTER') {
      exact(row, ['type', 'schema', 'complete', 'execution_unknown', 'export_incomplete', 'primary', 'secondary',
        'groups', 'source_commit', 'tree_commit', 'private_input', 'artifact_root'])
      if (current || typeof row.complete !== 'boolean' || typeof row.execution_unknown !== 'boolean' ||
          typeof row.export_incomplete !== 'boolean' || !Array.isArray(row.groups) || !Array.isArray(row.secondary)) fail('CI_WRAPPER_FOOTER')
      for (const failure of [row.primary, ...row.secondary].filter(value => value !== null)) {
        exact(failure, ['code', 'detail_sha256'])
        if (typeof failure.code !== 'string' || !failure.code || !/^[a-f0-9]{64}$/u.test(failure.detail_sha256)) fail('CI_WRAPPER_FOOTER_FAILURE')
      }
      if (row.source_commit !== null && row.source_commit !== catalog.source_commit) fail('CI_WRAPPER_FRAME_CATALOG')
      for (const ref of [row.tree_commit, row.private_input]) if (ref !== null) sourceRef(ref)
      if (row.artifact_root !== null && (typeof row.artifact_root !== 'string' || !/^\/tmp\/jcv-ci-capture-[A-Za-z0-9_-]+$/u.test(row.artifact_root))) fail('CI_WRAPPER_ARTIFACT_ROOT')
      if (row.complete && (row.execution_unknown || row.export_incomplete || row.primary || row.secondary.length ||
          row.groups.length !== names.length || row.source_commit !== catalog.source_commit)) fail('CI_WRAPPER_FALSE_GREEN')
      footer = row
    } else fail('CI_WRAPPER_FRAME_TYPE')
  }
  if (current || !footer) fail('CI_WRAPPER_FRAME_TRUNCATED')
  const ledgerRaw = output.get('wrapper:failure-ledger')
  if (!ledgerRaw) fail('CI_WRAPPER_REQUIRED_FRAME')
  const failures = strict(ledgerRaw)
  if (!Array.isArray(failures)) fail('CI_WRAPPER_FAILURE_LEDGER')
  for (const item of failures) {
    exact(item, ['code', 'detail', 'detail_json'])
    if (typeof item.code !== 'string' || typeof item.detail_json !== 'string' ||
        JSON.stringify(strict(Buffer.from(item.detail_json))) !== JSON.stringify(item.detail)) fail('CI_WRAPPER_FAILURE_LEDGER')
  }
  const summaries = failures.map(item => ({ code: item.code, detail_sha256: sha(Buffer.from(item.detail_json)) }))
  if (JSON.stringify(footer.primary) !== JSON.stringify(summaries[0] ?? null) ||
      JSON.stringify(footer.secondary) !== JSON.stringify(summaries.slice(1))) fail('CI_WRAPPER_FAILURE_BINDING')
  if (!footer.complete && !failures.length) fail('CI_WRAPPER_FALSE_INCOMPLETE')
  const expectedOrder = []
  for (const kind of ['handoff', 'setup-failure']) if (output.has('wrapper:' + kind)) expectedOrder.push('wrapper:' + kind)
  if (footer.complete && !output.has('wrapper:handoff')) fail('CI_WRAPPER_REQUIRED_FRAME')
  if (output.has('wrapper:setup-failure') && (footer.complete || footer.groups.length)) fail('CI_WRAPPER_FALSE_GREEN')
  if (footer.groups.length > names.length) fail('CI_WRAPPER_GROUP_SET')
  for (let at = 0; at < footer.groups.length; at++) {
    const group = footer.groups[at]
    exact(group, ['group_id', 'manifest_ref', 'supervisor_status', 'inner_exit', 'case_gate', 'pins_unchanged',
      'execution_unknown', 'canonical_available', 'unsafe_count', 'safe_subset_bytes', 'safe_subset_sha256',
      'receipt_sha256', 'frame_refs', 'omitted_kinds'])
    if (group.group_id !== names[at]) fail('CI_WRAPPER_GROUP_SET')
    const declaration = catalog.groups[at]
    exact(group.manifest_ref, ['path', 'bytes', 'sha256'])
    if (group.manifest_ref.path !== declaration.manifest_path || group.manifest_ref.bytes !== declaration.bytes ||
        group.manifest_ref.sha256 !== declaration.sha256) fail('CI_WRAPPER_GROUP_MANIFEST')
    for (const flag of ['case_gate', 'pins_unchanged', 'execution_unknown', 'canonical_available']) if (typeof group[flag] !== 'boolean') fail('CI_WRAPPER_GROUP_SCHEMA')
    if (![group.supervisor_status, group.inner_exit].every(value => value === null || Number.isInteger(value)) ||
        !Number.isSafeInteger(group.unsafe_count) || group.unsafe_count < 0 || !Array.isArray(group.frame_refs) ||
        !Array.isArray(group.omitted_kinds) || new Set(group.omitted_kinds).size !== group.omitted_kinds.length) fail('CI_WRAPPER_GROUP_SCHEMA')
    const required = [...(group.canonical_available ? ['canonical-base64', 'canonical-manifest'] : []),
      'safe-subset-gzip', 'safe-subset-manifest', 'group-receipt']
    const emitted = []
    for (const ref of group.frame_refs) {
      exact(ref, ['kind', 'bytes', 'sha256'])
      if (!required.includes(ref.kind) || emitted.includes(ref.kind)) fail('CI_WRAPPER_GROUP_FRAMES')
      const raw = output.get(group.group_id + ':' + ref.kind)
      if (!raw || ref.bytes !== raw.length || ref.sha256 !== sha(raw)) fail('CI_WRAPPER_GROUP_FRAME_HASH')
      emitted.push(ref.kind); expectedOrder.push(group.group_id + ':' + ref.kind)
    }
    if (JSON.stringify(emitted) !== JSON.stringify(required.filter(kind => !group.omitted_kinds.includes(kind))) ||
        group.omitted_kinds.some(kind => !required.includes(kind)) ||
        (group.omitted_kinds.length && (!footer.export_incomplete || !failures.length))) fail('CI_WRAPPER_GROUP_FRAMES')
    const receiptRaw = output.get(group.group_id + ':group-receipt')
    const gzip = output.get(group.group_id + ':safe-subset-gzip')
    const manifestRaw = output.get(group.group_id + ':safe-subset-manifest')
    if (gzip && (gzip.length !== group.safe_subset_bytes || sha(gzip) !== group.safe_subset_sha256)) fail('CI_WRAPPER_SAFE_ARCHIVE_HASH')
    if (manifestRaw) {
      const rows = strict(manifestRaw)
      if (!Array.isArray(rows) || !rows.length || new Set(rows.map(row => row.path)).size !== rows.length) fail('CI_WRAPPER_SAFE_MANIFEST')
      for (const row of rows) { exact(row, ['path', 'bytes', 'sha256', 'mode']); clean(row.path)
        if (!Number.isSafeInteger(row.bytes) || row.bytes < 0 || !/^[a-f0-9]{64}$/u.test(row.sha256) || !/^[0-7]{4}$/u.test(row.mode)) fail('CI_WRAPPER_SAFE_MANIFEST') }
    }
    if (receiptRaw) {
      if (sha(receiptRaw) !== group.receipt_sha256) fail('CI_WRAPPER_RECEIPT_HASH')
      const receipt = strict(receiptRaw)
      exact(receipt, ['group_id', 'manifest_ref', 'supervisor_status', 'supervisor', 'inner_outcome',
        'canonical_archive', 'canonical_manifest', 'canonical_error', 'safe_subset_manifest', 'refused',
        'observation_errors', 'export_errors'])
      if (receipt.group_id !== group.group_id || JSON.stringify(receipt.manifest_ref) !== JSON.stringify(group.manifest_ref) ||
          receipt.supervisor_status !== group.supervisor_status || receipt.refused.length !== group.unsafe_count ||
          (manifestRaw && !json(receipt.safe_subset_manifest).equals(manifestRaw))) fail('CI_WRAPPER_RECEIPT_BINDING')
      const inner = receipt.inner_outcome ?? {}
      if (group.inner_exit !== (inner.returncode ?? null) || group.case_gate !== (inner.case_gate ?? false) ||
          group.pins_unchanged !== (inner.pins_unchanged ?? false) || (inner.execution_unknown && !group.execution_unknown) ||
          group.canonical_available !== (receipt.canonical_archive !== null && receipt.canonical_manifest !== null)) fail('CI_WRAPPER_RECEIPT_BINDING')
      if (gzip && manifestRaw) archiveMembers(gzip, strict(manifestRaw))
      if (group.canonical_available) {
        const encoded = output.get(group.group_id + ':canonical-base64')
        const canonicalManifest = output.get(group.group_id + ':canonical-manifest')
        if (encoded && (receipt.canonical_archive?.bytes !== encoded.length || receipt.canonical_archive?.sha256 !== sha(encoded))) fail('CI_WRAPPER_CANONICAL_HASH')
        if (canonicalManifest && !json(receipt.canonical_manifest).equals(canonicalManifest)) fail('CI_WRAPPER_CANONICAL_HASH')
        if (canonicalManifest && encoded) {
          const m = strict(canonicalManifest)
          exact(m, ['files', 'gzip_bytes', 'gzip_sha256', 'base64_bytes', 'base64_sha256'])
          const joined = encoded.toString('ascii').replace(/\n/gu, ''), blob = Buffer.from(joined, 'base64')
          if (!encoded.length || encoded.at(-1) !== 10 || blob.toString('base64') !== joined ||
              m.base64_bytes !== encoded.length || m.base64_sha256 !== sha(encoded) || m.gzip_bytes !== blob.length || m.gzip_sha256 !== sha(blob)) fail('CI_WRAPPER_CANONICAL_HASH')
          const members = archiveMembers(blob, m.files)
          const rawReceipt = strict(members.get('raw/final/receipt.json')?.bytes ?? Buffer.alloc(0))
          const rawManifest = members.get('raw/final/manifest.json')?.bytes
          if (!rawManifest || rawManifest.length !== group.manifest_ref.bytes || sha(rawManifest) !== group.manifest_ref.sha256 ||
              rawReceipt.manifest_sha256 !== group.manifest_ref.sha256) fail('CI_WRAPPER_INNER_MANIFEST_BINDING')
          for (const name of ['stdout.bin', 'stderr.bin']) {
            const original = members.get('raw/final/' + name)?.bytes, pin = rawReceipt.streams?.[name]
            if (!original || pin?.bytes !== original.length || pin?.sha256 !== sha(original)) fail('CI_WRAPPER_INNER_STREAM_BINDING')
          }
        }
      }
      if (footer.complete && (!receipt.supervisor?.finalizer?.complete || receipt.supervisor.finalizer.residual?.length ||
          receipt.supervisor.finalizer.unknown_adopted?.length || receipt.inner_outcome?.case_gate !== true ||
          receipt.inner_outcome?.pins_unchanged !== true || receipt.inner_outcome?.returncode !== 0 || group.omitted_kinds.length ||
          receipt.supervisor.finalizer.direct_results?.length !== 1 || !receipt.supervisor.finalizer.direct_results.every(row => row.waited === true && Number.isInteger(row.exit)) ||
          group.case_gate !== true || group.pins_unchanged !== true || group.inner_exit !== 0 ||
          group.supervisor_status !== 0 || group.execution_unknown || group.unsafe_count || !group.canonical_available)) fail('CI_WRAPPER_FALSE_GREEN')
    } else if (footer.complete) fail('CI_WRAPPER_REQUIRED_FRAME')
  }
  if (output.has('wrapper:actual-checkout')) expectedOrder.push('wrapper:actual-checkout')
  if (footer.complete) {
    const actual = output.get('wrapper:actual-checkout')
    if (!actual) fail('CI_WRAPPER_REQUIRED_FRAME')
    const proof = strict(actual); exact(proof, ['before', 'after', 'unchanged', 'errors'])
    if (proof.unchanged !== true || proof.errors.length) fail('CI_WRAPPER_FALSE_GREEN')
  }
  expectedOrder.push('wrapper:failure-ledger')
  if (JSON.stringify(sequence) !== JSON.stringify(expectedOrder)) fail('CI_WRAPPER_FRAME_ORDER')
  return { payloads: output, footer }
}

function procIdentity(pid) {
  try {
    const first = fs.readFileSync('/proc/' + pid + '/stat', 'utf8')
    const ticks = first.slice(first.lastIndexOf(')') + 2).split(' ')[19]
    const argv = fs.readFileSync('/proc/' + pid + '/cmdline').toString('utf8').split('\0').filter(Boolean)
    const last = fs.readFileSync('/proc/' + pid + '/stat', 'utf8')
    if (ticks !== last.slice(last.lastIndexOf(')') + 2).split(' ')[19]) return null
    return { pid, start_ticks: ticks, argv }
  } catch { return null }
}

async function setupFailure(error, deadline) {
  const failures = [{ code: error.code ?? 'CI_WRAPPER_SETUP_REFUSED',
    detail: { name: error.name, message: error.message, stack: error.stack } }, ...setupSecondary]
  const footer = { type: 'FOOTER', schema: FRAME_SCHEMA, complete: false, execution_unknown: false,
    export_incomplete: true, primary: null, secondary: [], groups: [], ...setupState, artifact_root: artifactRootForFailure }
  const make = () => {
    const frames = []
    const blob = (kind, raw) => {
      const common = { schema: FRAME_SCHEMA, group: 'wrapper', kind, bytes: raw.length, sha256: sha(raw) }
      frames.push({ type: 'BEGIN', ...common })
      for (let at = 0; at < raw.length; at += 24576) {
        const part = raw.subarray(at, at + 24576)
        frames.push({ type: 'CHUNK', schema: FRAME_SCHEMA, group: 'wrapper', kind,
          offset: at, bytes: part.length, sha256: sha(part), base64: part.toString('base64') })
      }
      frames.push({ type: 'END', ...common })
    }
    failures.forEach(item => { item.detail_json = json(item.detail).toString() })
    const summaries = failures.map(item => ({ code: item.code, detail_sha256: sha(Buffer.from(item.detail_json)) }))
    footer.primary = summaries[0]; footer.secondary = summaries.slice(1)
    blob('setup-failure', json({ pid: process.pid, argv: process.argv, complete: false }))
    blob('failure-ledger', json(failures)); frames.push(footer)
    return Buffer.from(frames.map(frame => JSON.stringify(frame)).join('\n') + '\n')
  }
  if (artifactRootForFailure) {
    try { writeVerified(path.join(artifactRootForFailure, 'node-setup-failure.json'), json(failures), 0o600) }
    catch (secondary) { failures.push({ code: 'SETUP_FAILURE_SAVE', detail: { message: secondary.message } }) }
  }
  let output = make()
  if (artifactRootForFailure) {
    const at = setupSecondary.length
    try { writeVerified(path.join(artifactRootForFailure, 'node-failure.frames.jsonl'), output, 0o600) }
    catch (secondary) {
      failures.push({ code: 'SETUP_FRAME_SAVE', detail: { message: secondary.message } }, ...setupSecondary.slice(at))
      output = make() // Preserve original primary; include every later IO failure.
    }
  }
  // All local originals above are sealed before touching the outward channel.
  // Use only the already-started whole budget; setup failure gets no new clock.
  let sent = 0
  const channel = { deadline_monotonic: Number.isFinite(deadline) ? deadline / 1000 : null,
    complete: false, bytes_planned: output.length, bytes_sent: 0 }
  try {
    if (!Number.isFinite(deadline)) fail('SETUP_CHANNEL_DEADLINE_UNAVAILABLE')
    before(deadline)
    const info = fs.fstatSync(1), handle = process.stdout._handle
    if ((!info.isFIFO() && !info.isSocket()) || typeof handle?.setBlocking !== 'function') fail('SETUP_CHANNEL_NONBLOCK_UNSUPPORTED')
    const changed = handle.setBlocking(false)
    if (typeof changed === 'number' && changed !== 0) fail('SETUP_CHANNEL_NONBLOCK_FAILED')
    const fdinfo = fs.readFileSync('/proc/self/fdinfo/1', 'utf8')
    const flags = /^flags:\s+([0-7]+)$/mu.exec(fdinfo)
    if (!flags || !(parseInt(flags[1], 8) & fs.constants.O_NONBLOCK)) fail('SETUP_CHANNEL_NONBLOCK_UNVERIFIED')
    channel.fdinfo = fdinfo; channel.identity = { dev: info.dev, ino: info.ino, mode: info.mode }
    while (sent < output.length) {
      before(deadline)
      try {
        const written = fs.writeSync(1, output, sent, Math.min(65536, output.length - sent))
        if (!written) fail('SETUP_CHANNEL_SHORT')
        sent += written; channel.bytes_sent = sent
      } catch (secondary) {
        if (!['EAGAIN', 'EWOULDBLOCK'].includes(secondary.code)) throw secondary
        before(deadline)
        await new Promise(resolve => setTimeout(resolve, Math.max(1, Math.min(5, Math.floor(deadline - mono())))))
      }
    }
    channel.complete = true
  } catch (secondary) {
    channel.error = { code: secondary.code, name: secondary.name, message: secondary.message, stack: secondary.stack }
    failures.push({ code: 'SETUP_CHANNEL_INCOMPLETE', detail: { ...channel, primary: failures[0], artifact_root: artifactRootForFailure } })
  }
  // Never fall back to a potentially blocking stderr write. Retain immutable
  // local completion/INCOMPLETE facts and the original primary on every exit.
  if (artifactRootForFailure) {
    try { writeVerified(path.join(artifactRootForFailure, 'node-failure.channel.json'), json(channel), 0o600) }
    catch (secondary) { failures.push({ code: 'SETUP_CHANNEL_PROOF_SAVE', detail: { message: secondary.message } }) }
    try { writeVerified(path.join(artifactRootForFailure, 'node-failure.final.json'), json({ complete: false, export_incomplete: true,
      primary: failures[0], secondary: failures.slice(1), channel }), 0o600) }
    catch (secondary) { setupSecondary.push({ code: 'SETUP_FINAL_PROOF_SAVE', detail: { message: secondary.message } }) }
  }
  return 1
}

export async function main() {
  const started = mono(); const deadline = started + TOTAL_MS
  setupDeadlineForFailure = deadline
  const notices = [], handlers = new Map()
  for (const name of ['SIGTERM', 'SIGINT', 'SIGHUP']) { const handler = () => notices.push(name); handlers.set(name, handler); process.on(name, handler) }
  try {
  if (process.platform !== 'linux' || process.argv.length !== 2 || fs.realpathSync(process.cwd()) !== fs.realpathSync(ROOT)) fail('CI_WRAPPER_ENTRY')
  if (process.version !== 'v24.13.1' || typeof process.execve !== 'function') fail('CI_WRAPPER_NODE_RUNTIME_EXECVE_REQUIRED')
  const capsule = fs.mkdtempSync('/tmp/jcv-ci-capture-'); artifactRootForFailure = capsule
  fs.chmodSync(capsule, 0o700)
  const tree = sourceRef(git(ROOT, ['rev-parse', 'HEAD'], deadline).toString().trim()); setupState.tree_commit = tree
  const catalogRaw = git(ROOT, ['show', tree + ':' + CATALOG_PATH], deadline)
  const catalog = strict(catalogRaw); exact(catalog, ['schema', 'source_commit', 'groups'])
  if (catalog.schema !== 'podcast-ci-capture-catalog/v2') fail('CI_WRAPPER_CATALOG')
  const source = sourceRef(catalog.source_commit); setupState.source_commit = source
  // Required workflows stay fetch-depth1. Import only the declared C commit
  // and necessary trees into this new private ODB; existing T blobs are a
  // read-only alternate. No fetch, parent history, duplicate blob bundle or
  // actual-checkout object/index/ref mutation is needed.
  const work = path.join(capsule, 'work'); fs.mkdirSync(work, { mode: 0o700 })
  const template = path.join(capsule, 'git-template'); fs.mkdirSync(template, { mode: 0o700 })
  git(work, ['init', '-q', '--template=' + template], deadline)
  const objectsName = git(ROOT, ['rev-parse', '--git-path', 'objects'], deadline).toString().trim()
  writeVerified(path.join(work, '.git/objects/info/alternates'), Buffer.from(path.resolve(ROOT, objectsName) + '\n'))
  importSourceObjects(work, git(ROOT, ['show', tree + ':' + SOURCE_OBJECTS_PATH], deadline), source, deadline)
  const policyRaw = git(work, ['show', source + ':' + POLICY_PATH], deadline)
  const policy = strict(policyRaw); exact(policy, ['schema', 'source_paths', 'metadata_paths', 'groups', 'limits'])
  if (policy.schema !== 'podcast-ci-capture-policy/v1') fail('CI_WRAPPER_POLICY')
  const paths = checkedList(policy.source_paths), metadata = checkedList(policy.metadata_paths)
  if (paths.some(value => metadata.includes(value)) || !paths.includes(POLICY_PATH) || !paths.includes(ADAPTER_PATH) ||
      !metadata.includes(CATALOG_PATH) || !metadata.includes(SOURCE_OBJECTS_PATH) || metadata.some(value => !/\.(json|md)$/u.test(value))) fail('CI_WRAPPER_SCOPE')
  const changed = git(work, ['diff', '--no-ext-diff', '--name-only', '-z', source, tree], deadline).toString().split('\0').filter(Boolean)
  if (changed.some(value => !metadata.includes(value))) fail('CI_WRAPPER_T_SOURCE_DELTA')
  const sourceRows = git(work, ['ls-tree', '-r', '-z', source], deadline).toString().split('\0').filter(Boolean)
    .map(value => { const [header, name] = value.split('\t'); const [mode, type, blob] = header.split(' '); return { name, mode, type, blob } })
  const entries = new Map(sourceRows.map(row => [row.name, row]))
  for (const relative of [...paths, ...metadata]) {
    before(deadline - CLEANUP_MS)
    const bytes = git(work, ['show', (paths.includes(relative) ? source : tree) + ':' + relative], deadline)
    const row = paths.includes(relative) ? entries.get(relative) : { mode: '100644', type: 'blob' }
    if (!row || row.type !== 'blob' || !['100644', '100755'].includes(row.mode)) fail('CI_WRAPPER_SOURCE_TYPE')
    writeVerified(path.join(work, relative), bytes, row.mode === '100755' ? 0o755 : 0o644)
  }
  const fixture = verifyLauncherFixture(work)
  const home = path.join(capsule, 'home'), workspace = path.join(capsule, 'workspace'), guardBin = path.join(capsule, 'guard-bin')
  for (const directory of [home, workspace, guardBin]) fs.mkdirSync(directory, { mode: 0o700 })
  for (const file of fixture.files) writeVerified(path.join(workspace, file.path), file.bytes, file.path.endsWith('.sh') ? 0o500 : 0o400)
  for (const cli of ['claude', 'codex', 'gemini']) writeVerified(path.join(guardBin, cli), Buffer.from('#!/bin/sh\nexit 127\n'), 0o555)
  const envFile = path.join(capsule, 'empty.env'); writeVerified(envFile, Buffer.alloc(0), 0o600)
  git(work, ['add', '--force', '--', ...paths, ...metadata], deadline)
  const selectedTree = git(work, ['write-tree'], deadline).toString().trim()
  const privateInput = git(work, ['commit-tree', selectedTree, '-p', source], deadline, Buffer.from('Private frozen CI input\n')).toString().trim()
  git(work, ['update-ref', 'HEAD', privateInput], deadline); setupState.private_input = privateInput
  const excludes = policy.groups.map(group => '/' + strict(git(work, ['show', privateInput + ':' + clean(group.manifest_path)], deadline)).unit + '/raw/')
  const exclude = path.join(work, '.git/info/exclude')
  fs.mkdirSync(path.dirname(exclude), { recursive: true, mode: 0o700 })
  fs.writeFileSync(exclude, excludes.join('\n') + '\n', { flag: 'wx', mode: 0o600 })
  const env = isolatedEnvironment({ home, workspace, envFile, guardBin, withWorkspace: true, env: { LANG: process.env.LANG, TZ: process.env.TZ } })
  // This is a fixed OS runtime, not a caller PATH/host override. Its real
  // version/hash are closed before any suite; missing Python3.12 is a concrete
  // pre-H2 dependency, never a synthetic successful probe.
  const python = fs.realpathSync('/usr/bin/python3')
  const version = spawnSync(python, ['--version'], { env, timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 65536 })
  if (version.error || version.status !== 0 || !/^Python 3\.12\.[0-9]+$/u.test(version.stdout.toString().trim())) fail('CI_WRAPPER_PYTHON_RUNTIME')
  const runtime = { node: { path: process.execPath, version: process.version, sha256: sha(fs.readFileSync(process.execPath)) },
    python: { path: python, version: version.stdout.toString().trim(), sha256: sha(fs.readFileSync(python)) } }
  writeVerified(path.join(capsule, 'context.json'), json({ work, actual_checkout: ROOT, source_commit: source,
    tree_commit: tree, private_input: privateInput, started_monotonic: started / 1000,
    deadline_monotonic: deadline / 1000, node_identity: procIdentity(process.pid), runtime }), 0o400)
  await new Promise(resolve => setImmediate(resolve))
  if (notices.length) fail('CI_WRAPPER_SETUP_SIGNAL:' + notices.join(','))
  before(deadline - CLEANUP_MS)
  process.chdir(work)
  // Node has no asynchronous child, relay, timeout-killer or owned open FD here.
  // Linux execve preserves PID/startticks; Python alone owns H1 and remaining budget.
  process.execve(python, [python, '-I', '-B', path.join(work, ADAPTER_PATH), path.join(capsule, 'context.json')], env)
  fail('CI_WRAPPER_EXECVE_RETURNED')
  } finally { for (const [name, handler] of handlers) process.removeListener(name, handler) }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(async error => { process.exitCode = await setupFailure(error, setupDeadlineForFailure) })
}
