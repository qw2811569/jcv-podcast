// JP-24 B: read the industry-map producer's published release on this host, read-only.
//
// The formal producer (launchd tw.jcv.imap.producer on mac-mini) publishes into
//   <dataRoot>/site/current -> releases/<releaseId>
//   <dataRoot>/site/status.json
//   <dataRoot>/site/releases/<releaseId>/{release.json,packet.json}
//   <dataRoot>/manifests/<releaseId>.json            (producer's internal manifest)
// This reader answers the same four commands the old SSH forced-command reader did
// (latest, status, release <id>, packet <id>) with the same bytes, so prepare-industry-map
// keeps every consumer check (SHA, schema, coverage, dates, status). It replaces the
// SSH default to jcv-imap-reader@34.80.207.76 (old GCP, port 22 closed).
//
// Read-only: open(O_RDONLY|O_NOFOLLOW), no symlink path component except the producer's
// own site/current link (read with readlink, never followed), size-bounded, no writes,
// no locks, no subprocess. The data root must not sit inside a Git checkout; that is
// the isolation check, instead of refusing a formal podcast root that has .git.
//
// Result shape is spawnSync's ({status, stdout|stderr}) so prepare-industry-map.fetch()
// treats an unavailable producer exactly like an unreachable reader ('network').
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

export const DEFAULT_IMAP_DATA_ROOT = '/Volumes/JCV-Projects/runtime/imap-producer/data'
export const IMAP_DATA_ROOT_ENV = 'PODCAST_IMAP_DATA_ROOT'
const RELEASE = /^[0-9]{8}-[0-9]{4}-[0-9a-f]{8}$/u
const HASH = /^[0-9a-f]{64}$/u
const MAX_BYTES = 8 * 1024 * 1024
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

class ReaderError extends Error {}
const fail = code => { throw new ReaderError(code) }

function validRelease(id) {
  return typeof id === 'string' && id.length === 22 && RELEASE.test(id)
}

export function isolatedDataRoot(dataRoot) {
  if (typeof dataRoot !== 'string' || !path.isAbsolute(dataRoot)) fail('IMAP_PRODUCER_ROOT_INVALID')
  let real
  try { real = fs.realpathSync(dataRoot) } catch { fail('IMAP_PRODUCER_ROOT_UNAVAILABLE') }
  // A symlinked root would let the receipt name one tree and read another.
  if (real !== path.resolve(dataRoot)) fail('IMAP_PRODUCER_ROOT_SYMLINK')
  for (let ancestor = real; ; ancestor = path.dirname(ancestor)) {
    if (fs.existsSync(path.join(ancestor, '.git'))) fail('IMAP_PRODUCER_ROOT_NOT_ISOLATED')
    if (path.dirname(ancestor) === ancestor) break
  }
  return real
}

function readBytes(root, relative) {
  let current = root
  const parts = relative.split('/')
  for (const [index, part] of parts.entries()) {
    if (!part || part === '.' || part === '..') fail('IMAP_PRODUCER_PATH_INVALID')
    current = path.join(current, part)
    const stat = fs.lstatSync(current, { throwIfNoEntry: false })
    if (!stat) fail('IMAP_PRODUCER_FILE_MISSING')
    if (stat.isSymbolicLink()) fail('IMAP_PRODUCER_SYMLINK_REFUSED')
    if (index < parts.length - 1 ? !stat.isDirectory() : !stat.isFile()) fail('IMAP_PRODUCER_PATH_INVALID')
  }
  const fd = fs.openSync(current, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.size > MAX_BYTES) fail('IMAP_PRODUCER_FILE_INVALID')
    const bytes = fs.readFileSync(fd)
    if (bytes.length !== stat.size) fail('IMAP_PRODUCER_FILE_CHANGED')
    return bytes
  } finally { fs.closeSync(fd) }
}

function json(bytes) {
  let value
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) } catch { fail('IMAP_PRODUCER_JSON_INVALID') }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('IMAP_PRODUCER_JSON_INVALID')
  return value
}

function currentRelease(root) {
  const link = path.join(root, 'site/current')
  const stat = fs.lstatSync(link, { throwIfNoEntry: false })
  if (!stat?.isSymbolicLink()) fail('IMAP_PRODUCER_CURRENT_INVALID')
  const target = fs.readlinkSync(link)
  const id = target.slice('releases/'.length)
  if (target !== `releases/${id}` || !validRelease(id)) fail('IMAP_PRODUCER_CURRENT_INVALID')
  return id
}

// Same bytes the old forced-command reader gave for `latest`:
// {releaseId, packetSha256, marketTradeDate, status, statusReleaseId}.
function latest(root) {
  const id = currentRelease(root)
  const statusBytes = readBytes(root, 'site/status.json')
  const status = json(statusBytes)
  const release = json(readBytes(root, `site/releases/${id}/release.json`))
  const manifest = json(readBytes(root, `manifests/${id}.json`))
  const packetBytes = readBytes(root, `site/releases/${id}/packet.json`)
  const published = release.files?.['packet.json'], recorded = manifest.files?.['packet.json']
  // Producer's internal manifest, public manifest and the bytes on disk must agree.
  if (!HASH.test(published?.sha256 ?? '') || published.sha256 !== recorded?.sha256
    || published.bytes !== recorded?.bytes || published.bytes !== packetBytes.length
    || digest(packetBytes) !== published.sha256) fail('IMAP_PRODUCER_SHA_MISMATCH')
  if (release.releaseId !== id || manifest.releaseId !== id
    || typeof release.marketTradeDate !== 'string' || release.marketTradeDate !== manifest.marketTradeDate
    || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(release.marketTradeDate)) fail('IMAP_PRODUCER_RELEASE_MISMATCH')
  // Never return a mixed snapshot while the producer is switching releases.
  if (currentRelease(root) !== id || !readBytes(root, 'site/status.json').equals(statusBytes)) fail('IMAP_PRODUCER_SNAPSHOT_RACING')
  return Buffer.from(JSON.stringify({ releaseId: id, packetSha256: published.sha256,
    marketTradeDate: release.marketTradeDate, status: status.status, statusReleaseId: status.activeReleaseId }))
}

const producerReaders = new WeakSet()
export const isProducerReader = reader => producerReaders.has(reader)

export function createProducerReader({ dataRoot = process.env[IMAP_DATA_ROOT_ENV] || DEFAULT_IMAP_DATA_ROOT } = {}) {
  const reader = command => {
    try {
      // IMAP_PRODUCER_ROOT_NOT_ISOLATED / _SYMLINK are configuration faults: surface them.
      const root = isolatedDataRoot(dataRoot)
      if (command === 'latest') return { status: 0, stdout: latest(root) }
      if (command === 'status') return { status: 0, stdout: readBytes(root, 'site/status.json') }
      const match = /^(release|packet) (\S+)$/u.exec(command ?? '')
      if (!match || !validRelease(match[2])) fail('IMAP_PRODUCER_COMMAND_INVALID')
      return { status: 0, stdout: readBytes(root, `site/releases/${match[2]}/${match[1]}.json`) }
    } catch (error) {
      if (!(error instanceof ReaderError)) return { status: 1, stderr: Buffer.from('IMAP_PRODUCER_READ_FAILED') }
      if (['IMAP_PRODUCER_ROOT_NOT_ISOLATED', 'IMAP_PRODUCER_ROOT_SYMLINK', 'IMAP_PRODUCER_ROOT_INVALID'].includes(error.message)) throw new Error(error.message)
      return { status: 1, stderr: Buffer.from(error.message) }
    }
  }
  const sourceSha256 = digest(fs.readFileSync(new URL(import.meta.url)))
  reader.details = { kind: 'producer-local', dataRoot, sha256: sourceSha256 }
  producerReaders.add(reader)
  return reader
}
