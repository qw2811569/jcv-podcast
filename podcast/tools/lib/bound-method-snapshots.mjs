import fs from 'node:fs'
import path from 'node:path'

import { boundMethodRolesFor } from './bound-method-roles.mjs'
import { METHOD_SNAPSHOT_SCHEMA, SHA, hash, regularWithin, verifySnapshot, readBoundMethodSnapshots, validateBoundMethodManifest } from './bound-method-snapshots-read.mjs'
export { METHOD_SNAPSHOT_SCHEMA, validateBoundMethodManifest, readBoundMethodSnapshots,
  readActiveBoundMethodSnapshots, hasBoundSourceFreeze, boundCardFormatReceipt } from './bound-method-snapshots-read.mjs'

// Native reads use only W's fresh, fixed-role held-byte view. No pathname IO.
function nativeFile(view, relative, optional = false) {
  const matches = view.files.filter(file => file.path === relative)
  if (matches.length !== 1 || (matches[0].bytes !== null && !Buffer.isBuffer(matches[0].bytes))) {
    throw Error(`METHOD_SNAPSHOT_NATIVE_SOURCE ${relative}`)
  }
  if (matches[0].bytes === null && !optional) throw Error(`METHOD_SNAPSHOT_NATIVE_MISSING ${relative}`)
  return matches[0].bytes
}

function verifyNativeSnapshot(view, input) {
  const bytes = nativeFile(view, input.snapshot_path)
  if (bytes.length !== input.bytes || hash(bytes) !== input.sha256) {
    throw Error(`METHOD_SNAPSHOT_CORRUPT role=${input.role}`)
  }
}

function snapshotDirectory(root, episode, nativeMechanics = null) {
  if (!/^ep[1-9][0-9]*$/u.test(episode)) throw Error(`METHOD_SNAPSHOT_EPISODE ${episode}`)
  const cowork = path.join(root, episode, 'cowork')
  if (nativeMechanics) {
    nativeMechanics.assertFresh()
    nativeMechanics.ensureMethodDirectory()
    nativeMechanics.assertFresh()
    return path.join(cowork, 'method-snapshots')
  }
  for (const dir of [path.join(root, episode), cowork]) {
    nativeMechanics?.assertFresh()
    const stat = fs.lstatSync(dir)
    nativeMechanics?.assertFresh()
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error(`METHOD_SNAPSHOT_PARENT ${dir}`)
  }
  const directory = path.join(cowork, 'method-snapshots')
  try { fs.mkdirSync(directory) } catch (error) { if (error.code !== 'EEXIST') throw error }
  nativeMechanics?.assertFresh()
  const stat = fs.lstatSync(directory)
  nativeMechanics?.assertFresh()
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error(`METHOD_SNAPSHOT_PARENT ${directory}`)
  return directory
}

export function freezeBoundMethods({ podcastDir, episode, briefSha256 }, nativeMechanics = null) {
  const root = path.resolve(podcastDir)
  const view = nativeMechanics?.assertFresh()
  const briefBytes = nativeMechanics
    ? nativeFile(view, `${episode}/cowork/brief.research.json`)
    : fs.readFileSync(regularWithin(root, `${episode}/cowork/brief.research.json`))
  nativeMechanics?.assertFresh()
  if (!SHA.test(briefSha256) || hash(briefBytes) !== briefSha256) {
    throw Error('METHOD_SNAPSHOT_BRIEF_DRIFT')
  }
  const brief = JSON.parse(briefBytes)
  if (brief.episode !== episode || brief.phase !== 'research' || !Array.isArray(brief.required_inputs)) {
    throw Error('METHOD_SNAPSHOT_BRIEF_INVALID')
  }
  const directory = snapshotDirectory(root, episode, nativeMechanics)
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
  const existingManifest = nativeMechanics
    ? nativeFile(nativeMechanics.assertFresh(), `${episode}/cowork/method-snapshots/manifest.json`, true)
    : fs.existsSync(manifestPath)
  if (existingManifest) {
    let current
    if (nativeMechanics) {
      const currentView = nativeMechanics.assertFresh()
      current = JSON.parse(nativeFile(currentView, `${episode}/cowork/method-snapshots/manifest.json`))
      validateBoundMethodManifest({ manifest: current, brief, briefSha256, episode })
      for (const input of current.inputs) verifyNativeSnapshot(currentView, input)
    } else current = readBoundMethodSnapshots({ podcastDir: root, episode, briefSha256 })
    nativeMechanics?.assertFresh()
    if (JSON.stringify(current) !== JSON.stringify(manifest)) throw Error('METHOD_SNAPSHOT_MANIFEST_DRIFT')
    return { changed: false, path: `${episode}/cowork/method-snapshots/manifest.json`, input_count: inputs.length }
  }

  for (const input of inputs) {
    const source = nativeMechanics
      ? nativeFile(nativeMechanics.assertFresh(), input.source_path)
      : fs.readFileSync(regularWithin(root, input.source_path))
    nativeMechanics?.assertFresh()
    if (source.length !== input.bytes || hash(source) !== input.sha256) {
      throw Error(`METHOD_SNAPSHOT_SOURCE_DRIFT role=${input.role}`)
    }
    if (nativeMechanics) {
      nativeMechanics.assertFresh()
      nativeMechanics.writeMethodSnapshot({ role: input.role, bytes: source })
      nativeMechanics.assertFresh()
    } else {
      const target = path.join(directory, `${input.sha256}.bin`)
      try {
        const descriptor = fs.openSync(target, 'wx', 0o600)
        try { fs.writeFileSync(descriptor, source); fs.fsyncSync(descriptor) } finally { fs.closeSync(descriptor) }
      } catch (error) { if (error.code !== 'EEXIST') throw error }
    }
    if (nativeMechanics) verifyNativeSnapshot(nativeMechanics.assertFresh(), input)
    else verifySnapshot(root, input)
    nativeMechanics?.assertFresh()
  }
  const manifestBytes = `${JSON.stringify(manifest, null, 2)}\n`
  if (nativeMechanics) {
    nativeMechanics.assertFresh()
    nativeMechanics.writeMethodManifest(manifestBytes)
    nativeMechanics.assertFresh()
  } else {
    const temporary = path.join(directory, `.manifest-${process.pid}-${Date.now()}.tmp`)
    const descriptor = fs.openSync(temporary, 'wx', 0o600)
    try {
      fs.writeFileSync(descriptor, manifestBytes)
      fs.fsyncSync(descriptor)
    } finally { fs.closeSync(descriptor) }
    fs.renameSync(temporary, manifestPath)
  }
  return { changed: true, path: `${episode}/cowork/method-snapshots/manifest.json`, input_count: inputs.length }
}
