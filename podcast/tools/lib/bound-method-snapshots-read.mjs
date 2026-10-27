// Snapshot readers are separate from freeze/write capability. Existing path,
// epoch and non-atomic limitations remain; this is not an OS sandbox.
import crypto from 'node:crypto'
import fs from './podcast-native-read-fs.mjs'
import path from 'node:path'
import { boundMethodRolesFor } from './bound-method-roles.mjs'
import { isNativeReadContextError } from './podcast-native-read-context.mjs'

export const METHOD_SNAPSHOT_SCHEMA = 'podcast-bound-method-snapshots/v1'

export const SHA = /^[a-f0-9]{64}$/u

export const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

export function regularWithin(root, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative)
    || relative.split(/[\\/]/u).includes('..')) throw Error(`METHOD_SNAPSHOT_UNSAFE_PATH ${String(relative)}`)
  let target = root
  for (const part of relative.split('/')) {
    if (!part || part === '.') throw Error(`METHOD_SNAPSHOT_UNSAFE_PATH ${relative}`)
    target = path.join(target, part)
    const stat = fs.lstatSync(target)
    if (stat.isSymbolicLink()) throw Error(`METHOD_SNAPSHOT_SYMLINK ${relative}`)
  }
  if (!fs.lstatSync(target).isFile()) throw Error(`METHOD_SNAPSHOT_NOT_FILE ${relative}`)
  return target
}

export function verifySnapshot(root, receipt) {
  const target = regularWithin(root, receipt.snapshot_path)
  const bytes = fs.readFileSync(target)
  if (bytes.length !== receipt.bytes || hash(bytes) !== receipt.sha256) {
    throw Error(`METHOD_SNAPSHOT_CORRUPT role=${receipt.role}`)
  }
}

export function validateBoundMethodManifest({ manifest, brief, briefSha256, episode }) {
  if (brief.episode !== episode || brief.phase !== 'research' || !Array.isArray(brief.required_inputs)) {
    throw Error('METHOD_SNAPSHOT_BRIEF_INVALID')
  }
  const ROLES = new Set(boundMethodRolesFor(episode))
  if (manifest.schema_version !== METHOD_SNAPSHOT_SCHEMA || manifest.episode !== episode
    || manifest.brief_sha256 !== briefSha256 || !Array.isArray(manifest.inputs)) {
    throw Error('METHOD_SNAPSHOT_MANIFEST_DRIFT')
  }
  const bound = brief.required_inputs.filter(input => ROLES.has(input.role))
  if (manifest.inputs.length !== bound.length) throw Error('METHOD_SNAPSHOT_ROLE_DRIFT')
  const byRole = new Map(bound.map(input => [input.role, input]))
  if (byRole.size !== bound.length || new Set(manifest.inputs.map(input => input.role)).size !== manifest.inputs.length) {
    throw Error('METHOD_SNAPSHOT_DUPLICATE_ROLE')
  }
  for (const input of manifest.inputs) {
    const original = byRole.get(input.role)
    if (!original || !ROLES.has(input.role) || original.producer_lane !== 'none'
      || input.source_path !== original.path
      || input.sha256 !== original.sha256 || input.bytes !== original.bytes
      || input.snapshot_path !== `${episode}/cowork/method-snapshots/${input.sha256}.bin`) {
      throw Error(`METHOD_SNAPSHOT_MANIFEST_DRIFT role=${String(input.role)}`)
    }
  }
  return manifest
}

export function readBoundMethodSnapshots({ podcastDir, episode, briefSha256 }) {
  const root = path.resolve(podcastDir)
  const briefBytes = fs.readFileSync(regularWithin(root, `${episode}/cowork/brief.research.json`))
  if (!SHA.test(briefSha256) || hash(briefBytes) !== briefSha256) throw Error('METHOD_SNAPSHOT_BRIEF_DRIFT')
  const manifest = JSON.parse(fs.readFileSync(regularWithin(root, `${episode}/cowork/method-snapshots/manifest.json`)))
  validateBoundMethodManifest({ manifest, brief: JSON.parse(briefBytes), briefSha256, episode })
  for (const input of manifest.inputs) verifySnapshot(root, input)
  return manifest
}

export function readActiveBoundMethodSnapshots({ podcastDir, episode }) {
  const root = path.resolve(podcastDir)
  const freeze = JSON.parse(fs.readFileSync(regularWithin(root, `${episode}/cowork/source-freeze.json`)))
  if (freeze.schema_version !== 'podcast-source-freeze/v1' || freeze.episode !== episode
    || !SHA.test(freeze.brief_research_sha256)) throw Error('METHOD_SNAPSHOT_SOURCE_FREEZE_INVALID')
  return readBoundMethodSnapshots({ podcastDir: root, episode, briefSha256: freeze.brief_research_sha256 })
}

export function hasBoundSourceFreeze({ podcastDir, episode }) {
  const root = path.resolve(podcastDir)
  try {
    regularWithin(root, `${episode}/cowork/source-freeze.json`)
    return true
  } catch (error) {
    if (isNativeReadContextError(error)) throw error
    if (error.code === 'ENOENT') {
      try {
        regularWithin(root, `${episode}/cowork/method-snapshots/manifest.json`)
      } catch (manifestError) {
        if (isNativeReadContextError(manifestError)) throw manifestError
        if (manifestError.code === 'ENOENT') return false
        throw manifestError
      }
      throw Error('METHOD_SNAPSHOT_SOURCE_FREEZE_MISSING')
    }
    throw error
  }
}

export function boundCardFormatReceipt({ podcastDir, episode }) {
  if (Number(episode.slice(2)) < 58 || !hasBoundSourceFreeze({ podcastDir, episode })) return null
  const manifest = readActiveBoundMethodSnapshots({ podcastDir, episode })
  const card = manifest.inputs.find(input => input.role === 'card_format_system')
  if (!card) throw Error('METHOD_SNAPSHOT_CARD_FORMAT_MISSING')
  return { rel: card.snapshot_path, sha256: card.sha256, bytes: card.bytes }
}
