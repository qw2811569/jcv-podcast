import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

// No P3 import/preload: the first attempted P3 read must really be denied.
const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const emit = value => fs.writeSync(1, JSON.stringify(value) + '\n')
// Parent cold-reads /proc twice. Do not grant this child procfs read access.
emit({ event: 'PROVIDER_READY', pid: process.pid, argv: process.argv, utc: new Date().toISOString() })
const byte = Buffer.alloc(1)
if (fs.readSync(0, byte, 0, 1, null) !== 1 || byte.toString() !== 'S') throw Error('provider start handshake missing')
const exact = (value, keys) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    JSON.stringify(Reflect.ownKeys(value).sort()) !== JSON.stringify([...keys].sort())) throw Error('closed provider input')
}
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
exact(input, ['canary', 'packetRoot', 'manifestPath', 'manifestRef', 'members', 'returnDir', 'returnGeneration'])
if (![input.canary, input.packetRoot, input.manifestPath, input.returnDir].every(path.isAbsolute)) throw Error('absolute provider paths required')
if (typeof input.returnGeneration !== 'string' || !/^[a-f0-9]{64}$/u.test(input.returnGeneration)) throw Error('parent return generation required')

let terminalStatus
try {
  let denial
  try { fs.readFileSync(input.canary); throw Error('P3 canary unexpectedly readable') }
  catch (error) {
    if (error.code !== 'ERR_ACCESS_DENIED' || error.permission !== 'FileSystemRead') throw error
    denial = { code: error.code, permission: error.permission, resource: error.resource }
  }
  emit({ event: 'P3_READ_DENIED', denial })
  const root = fs.realpathSync(input.packetRoot)
  const returnDir = input.returnDir // Parent already created and verified it; child has write-only permission here.
  if (root !== input.packetRoot) throw Error('physical packet root required')
  if (path.dirname(input.manifestPath) !== root) throw Error('manifest outside packet')
  const manifestBytes = fs.readFileSync(input.manifestPath)
  if (manifestBytes.length !== input.manifestRef.bytes || digest(manifestBytes) !== input.manifestRef.sha256) throw Error('manifest byte/hash mismatch')
  const manifest = JSON.parse(manifestBytes)
  if (manifest.schema !== 'podcast-native-phase-packet/v1' || manifest.phase !== 'research' || manifest.parent_phase_receipt_ref !== null) throw Error('permission fixture packet schema')
  fs.mkdirSync(path.join(returnDir, 'members'), { mode: 0o700 })
  const manifestOutput = fs.openSync(path.join(returnDir, 'provider-manifest.bin'), 'wx', 0o600)
  // Permission Model disables fsync itself. After this child's real exit0, the
  // existing parent seals these exact return bytes with file/dir fsync/readback.
  try { fs.writeFileSync(manifestOutput, manifestBytes) } finally { fs.closeSync(manifestOutput) }
  const members = []
  const seen = new Set()
  for (const [index, member] of input.members.entries()) {
    exact(member, ['path', 'relative_path', 'bytes', 'sha256'])
    if (typeof member.relative_path !== 'string' || member.relative_path.split('/').some(part => !part || ['.', '..', '.git'].includes(part)) ||
      member.path !== path.join(root, 'files', member.relative_path) || seen.has(member.relative_path)) throw Error('member must be a unique packet copy')
    seen.add(member.relative_path)
    const stat = fs.lstatSync(member.path)
    if (!stat.isFile() || stat.isSymbolicLink() || fs.realpathSync(member.path) !== member.path) throw Error('physical packet member required')
    const bytes = fs.readFileSync(member.path); const sha256 = digest(bytes)
    if (bytes.length !== member.bytes || sha256 !== member.sha256) throw Error('packet copy bytes/hash mismatch')
    const target = path.join(returnDir, 'members', String(index).padStart(4, '0') + '.bin')
    const fd = fs.openSync(target, 'wx', 0o600)
    try { fs.writeFileSync(fd, bytes) } finally { fs.closeSync(fd) }
    members.push({ relative_path: member.relative_path, bytes: bytes.length, sha256 })
    emit({ event: 'MEMBER_READ', index, relative_path: member.relative_path, bytes: bytes.length, sha256 })
  }
  const report = { schema: 'podcast-native-provider-return/v1', claim: 'LOCAL_SYNTHETIC_PERMISSION_ONLY', denial, return_generation: input.returnGeneration,
    manifest: { bytes: manifestBytes.length, sha256: digest(manifestBytes) }, members }
  const fd = fs.openSync(path.join(returnDir, 'provider-return.json'), 'wx', 0o600)
  try { fs.writeFileSync(fd, JSON.stringify(report, null, 2) + '\n') } finally { fs.closeSync(fd) }
  emit({ event: 'RESULT', value: { status: 'PROVIDER_PACKET_READ', member_count: members.length }, pid: process.pid, utc: new Date().toISOString() })
  terminalStatus = 'API_RETURNED'
} catch (error) {
  emit({ event: 'RESULT', error: { name: error.name, code: error.code, message: error.message }, pid: process.pid })
  terminalStatus = 'API_REJECTED'
  process.exitCode = 1
} finally {
  emit({ event: 'WORKER_FINISHED', protocol: 'podcast-p0-child/v1', result_count: 1, status: terminalStatus,
    pid: process.pid, utc: new Date().toISOString() })
}
