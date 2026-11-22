import fs from 'node:fs'
import path from 'node:path'

import { boundMethodRolesFor } from './bound-method-roles.mjs'
import { METHOD_SNAPSHOT_SCHEMA, SHA, hash, regularWithin, verifySnapshot, readBoundMethodSnapshots } from './bound-method-snapshots-read.mjs'
export { METHOD_SNAPSHOT_SCHEMA, validateBoundMethodManifest, readBoundMethodSnapshots,
  readActiveBoundMethodSnapshots, hasBoundSourceFreeze, boundCardFormatReceipt } from './bound-method-snapshots-read.mjs'

function snapshotDirectory(root, episode) {
  if (!/^ep[1-9][0-9]*$/u.test(episode)) throw Error(`METHOD_SNAPSHOT_EPISODE ${episode}`)
  const cowork = path.join(root, episode, 'cowork')
  for (const dir of [path.join(root, episode), cowork]) {
    const stat = fs.lstatSync(dir)
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error(`METHOD_SNAPSHOT_PARENT ${dir}`)
  }
  const directory = path.join(cowork, 'method-snapshots')
  try { fs.mkdirSync(directory) } catch (error) { if (error.code !== 'EEXIST') throw error }
  const stat = fs.lstatSync(directory)
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error(`METHOD_SNAPSHOT_PARENT ${directory}`)
  return directory
}

export function freezeBoundMethods({ podcastDir, episode, briefSha256 }) {
  const root = path.resolve(podcastDir)
  const briefPath = regularWithin(root, `${episode}/cowork/brief.research.json`)
  const briefBytes = fs.readFileSync(briefPath)
  if (!SHA.test(briefSha256) || hash(briefBytes) !== briefSha256) {
    throw Error('METHOD_SNAPSHOT_BRIEF_DRIFT')
  }
  const brief = JSON.parse(briefBytes)
  if (brief.episode !== episode || brief.phase !== 'research' || !Array.isArray(brief.required_inputs)) {
    throw Error('METHOD_SNAPSHOT_BRIEF_INVALID')
  }
  const directory = snapshotDirectory(root, episode)
  const ROLES = new Set(boundMethodRolesFor(episode))
  const inputs = brief.required_inputs.filter(input => ROLES.has(input.role)).map(input => {
    if (!SHA.test(input.sha256) || !Number.isSafeInteger(input.bytes) || input.bytes <= 0) {
      throw Error(`METHOD_SNAPSHOT_RECEIPT_INVALID role=${input.role}`)
    }
    return {
      role: input.role, source_path: input.path, sha256: input.sha256, bytes: input.bytes,
      snapshot_path: `${episode}/cowork/method-snapshots/${input.sha256}.bin`,
    }
  })
  if (new Set(inputs.map(input => input.role)).size !== inputs.length) throw Error('METHOD_SNAPSHOT_DUPLICATE_ROLE')
  inputs.sort((a, b) => a.role.localeCompare(b.role, 'en'))
  const manifest = { schema_version: METHOD_SNAPSHOT_SCHEMA, episode, brief_sha256: briefSha256, inputs }
  const manifestPath = path.join(directory, 'manifest.json')
  if (fs.existsSync(manifestPath)) {
    const current = readBoundMethodSnapshots({ podcastDir: root, episode, briefSha256 })
    if (JSON.stringify(current) !== JSON.stringify(manifest)) throw Error('METHOD_SNAPSHOT_MANIFEST_DRIFT')
    return { changed: false, path: `${episode}/cowork/method-snapshots/manifest.json`, input_count: inputs.length }
  }

  for (const input of inputs) {
    const source = fs.readFileSync(regularWithin(root, input.source_path))
    if (source.length !== input.bytes || hash(source) !== input.sha256) {
      throw Error(`METHOD_SNAPSHOT_SOURCE_DRIFT role=${input.role}`)
    }
    const target = path.join(directory, `${input.sha256}.bin`)
    try {
      const descriptor = fs.openSync(target, 'wx', 0o600)
      try { fs.writeFileSync(descriptor, source); fs.fsyncSync(descriptor) } finally { fs.closeSync(descriptor) }
    } catch (error) { if (error.code !== 'EEXIST') throw error }
    verifySnapshot(root, input)
  }
  const temporary = path.join(directory, `.manifest-${process.pid}-${Date.now()}.tmp`)
  const descriptor = fs.openSync(temporary, 'wx', 0o600)
  try {
    fs.writeFileSync(descriptor, `${JSON.stringify(manifest, null, 2)}\n`)
    fs.fsyncSync(descriptor)
  } finally { fs.closeSync(descriptor) }
  fs.renameSync(temporary, manifestPath)
  return { changed: true, path: `${episode}/cowork/method-snapshots/manifest.json`, input_count: inputs.length }
}
