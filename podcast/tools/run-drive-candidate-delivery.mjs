#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { deliverDriveCandidate } from './lib/drive-candidate-delivery.mjs'

const formalIdentity = { 'instance/name': 'jcv-dev', 'instance/id': '6713727124463636319',
  'project/project-id': 'jcv-dev-joyce-20260605' }
// JP-109 Mac mini contract: offline host identity, same contract file the Python tick verified.
export const macPlatform = 'darwin-arm64'
export const macHostIdentity = async () => ({ host: os.hostname().split('.')[0], platform: process.platform, machine: process.arch })
const fail = reason => { throw Error(reason) }
function safe(file) {
  if (typeof file !== 'string' || !path.isAbsolute(file) || file.split(path.sep).includes('..')) fail('CANDIDATE_UNSAFE_PATH')
  for (let p = file; ; p = path.dirname(p)) {
    if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink()) fail('CANDIDATE_SYMLINK_PATH')
    if (p === path.dirname(p)) break
  }
  return path.resolve(file)
}
function read(file) {
  safe(file)
  if (!fs.statSync(file).isFile()) fail('CANDIDATE_REGULAR_FILE_REQUIRED')
  return fs.readFileSync(file)
}
async function hostIdentity() {
  const identity = {}
  for (const key of Object.keys(formalIdentity)) {
    const response = await fetch('http://metadata.google.internal/computeMetadata/v1/' + key,
      { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(5000), redirect: 'error' })
    if (!response.ok) fail('FORMAL_HOST_REQUIRED')
    identity[key] = await response.text()
  }
  return identity
}

// Release supplies exact roots in a local contract; there is no default writer
// root and no cross-host transport. Only host identity is injectable.
export async function runDriveCandidateCli({ argv = process.argv.slice(2), readHostIdentity, readMacIdentity = macHostIdentity,
} = {}) {
  const { values } = parseArgs({ args: argv, strict: true, allowPositionals: false,
    options: Object.fromEntries(['receipt', 'candidate-root', 'episode', 'revision', 'selection', 'runtime-contract']
      .map(name => [name, { type: 'string' }])) })
  if (!values['runtime-contract']) fail('FORMAL_RUNTIME_CONTRACT_REQUIRED')
  if (['receipt', 'candidate-root', 'episode', 'revision', 'selection'].some(name => !values[name])
    || !/^ep[1-9]\d*$/u.test(values.episode) || !/^(0|[1-9]\d*)$/u.test(values.revision)
    || !Number.isSafeInteger(Number(values.revision))) fail('CANDIDATE_ARGUMENTS_INVALID')
  const contractRaw = read(values['runtime-contract']), contract = JSON.parse(contractRaw)
  const mac = contract.platform === macPlatform
  let expected = formalIdentity
  if (mac) {
    const host = contract.host
    expected = { host, platform: 'darwin', machine: 'arm64' }
    if (contract.schema !== 'drive-candidate-runtime/v1' || typeof host !== 'string' || !/^[A-Za-z0-9-]+$/u.test(host)
      || !isDeepStrictEqual(contract.identity, expected) || !['production', 'acceptance'].includes(contract.profile)
      || safe(values['runtime-contract']) !== path.join(safe(contract.podcast_dir), '..', 'deploy/drive-candidate-runtime.macmini.json')) fail('FORMAL_RUNTIME_CONTRACT_INVALID')
  } else if (contract.schema !== 'drive-candidate-runtime/v1' || !isDeepStrictEqual(contract.identity, formalIdentity)) fail('FORMAL_RUNTIME_CONTRACT_INVALID')
  readHostIdentity ??= mac ? readMacIdentity : hostIdentity
  const podcastDir = safe(contract.podcast_dir), candidateRoot = safe(contract.candidate_root)
  if (safe(values['candidate-root']) !== candidateRoot) fail('FORMAL_CANDIDATE_ROOT_MISMATCH')
  const verifyHost = async () => {
    let identity
    try { identity = await readHostIdentity() } catch { fail('FORMAL_HOST_REQUIRED') }
    if (!isDeepStrictEqual(identity, expected)) fail('FORMAL_HOST_REQUIRED')
  }
  await verifyHost()
  const receiptPath = safe(values.receipt), selectionPath = safe(values.selection)
  const receipt = JSON.parse(read(receiptPath)), selectionRaw = read(selectionPath), selection = JSON.parse(selectionRaw)
  const readIdentity = async () => {
    await verifyHost()
    if (!read(values['runtime-contract']).equals(contractRaw)) fail('CANDIDATE_RUNTIME_CONTRACT_DRIFT')
    if (!read(selectionPath).equals(selectionRaw)) fail('CANDIDATE_SELECTION_DRIFT')
    const registry = JSON.parse(read(path.join(podcastDir, 'episode-registry.json')))
    if (registry.active_episode !== values.episode) fail('CANDIDATE_REGISTRY_IDENTITY')
    const marker = relative => {
      const file = safe(path.join(podcastDir, values.episode, relative))
      const stat = fs.lstatSync(file, { throwIfNoEntry: false })
      if (!stat) return undefined
      if (!stat.isFile()) return { kind: 'invalid' }
      try { return { kind: 'regular', value: JSON.parse(read(file)) } } catch { return { kind: 'invalid' } }
    }
    return { episode: values.episode, entry: registry.episodes?.[values.episode],
      binding: marker('recording-binding.json'), completed: marker('cowork/recording-completed.json') }
  }
  return deliverDriveCandidate({ receipt, receiptPath, selection, episode: values.episode,
    revision: Number(values.revision), podcastDir, candidateRoot, readIdentity })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await runDriveCandidateCli()
    console.log(JSON.stringify(result))
    if (result.status !== 'DELIVERED') process.exitCode = 2
  } catch (error) {
    // Paths, raw content and transport errors may contain private information.
    const reason = /^(?:CANDIDATE_|FORMAL_)[A-Z_]+$/u.test(error.message) ? error.message : 'CANDIDATE_INPUT_OR_DELIVERY_ERROR'
    console.log(JSON.stringify({ status: 'STOPPED', reason }))
    process.exitCode = 2
  }
}
