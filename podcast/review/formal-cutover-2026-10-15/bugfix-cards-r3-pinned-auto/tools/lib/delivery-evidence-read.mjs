// Read-only bridge: no ambient projection runner, producer, or writer import.
// The legacy producer builds ports directly to retain its original lazy ABI.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { loadEpisodeContract } from './episode-contract.mjs'
import { hasBoundSourceFreeze, readActiveBoundMethodSnapshots } from './bound-method-snapshots-read.mjs'
import { COPIES } from './delivery-proposal-files.mjs'
import { signedDeliveryReview as signed } from './delivery-review-signature.mjs'
import { evaluateDeliveryEvidence } from './delivery-evidence-core.mjs'

export const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

export const digest = value => sha(JSON.stringify(value))

export const json = file => JSON.parse(fs.readFileSync(file, 'utf8'))

export function safeFile(root, relative) {
  if (typeof relative !== 'string' || path.isAbsolute(relative) || relative.split(/[\\/]/u).includes('..')) throw Error('DELIVERY_UNSAFE_PATH')
  let target = root
  for (const part of relative.split(path.sep)) {
    target = path.join(target, part)
    if (fs.existsSync(target) && fs.lstatSync(target).isSymbolicLink()) throw Error('DELIVERY_SYMLINK')
  }
  return target
}

export function fingerprint(root, relative) {
  const file = safeFile(root, relative)
  if (!fs.existsSync(file)) return null
  if (!fs.lstatSync(file).isFile()) throw Error('DELIVERY_EXPECTED_FILE')
  return sha(fs.readFileSync(file))
}

export function boundMethods(root, ep) {
  if (Number(ep.slice(2)) < 58 || !hasBoundSourceFreeze({ podcastDir: root, episode: ep })) return null
  const manifest = readActiveBoundMethodSnapshots({ podcastDir: root, episode: ep })
  return new Map(manifest.inputs.map(input => [input.role, input]))
}

export function consumedSource(input, methods) {
  const bound = methods?.get(input.role)
  if (!bound) return input.path
  if (input.path !== bound.source_path || input.sha256 !== bound.sha256 || input.bytes !== bound.bytes) {
    throw Error(`DELIVERY_METHOD_BRIEF_DRIFT ${input.role}`)
  }
  return bound.snapshot_path
}

export function deliveryInputs(root, ep) {
  const methods = boundMethods(root, ep)
  const files = new Set(['episode-registry.json', `${ep}/recording-binding.json`, `${ep}/cowork/recording-completed.json`])
  if (methods) {
    files.add(`${ep}/cowork/source-freeze.json`)
    files.add(`${ep}/cowork/method-snapshots/manifest.json`)
  }
  for (const phase of ['research', 'writing']) {
    const p = `${ep}/cowork/brief.${phase}.json`
    files.add(p)
    const brief = json(safeFile(root, p))
    if (brief.industry_map) files.add(`${ep}/cowork/industry-map-consumed.json`)
    for (const item of [...brief.required_inputs, ...(brief.optional_inputs ?? []).filter(x => x.consumable === true)]) {
      files.add(consumedSource(item, methods))
    }
  }
  for (const p of Object.values(COPIES)) files.add(`${ep}/cowork/staged/${p}`)
  // self-review belongs to the input version too; changes invalidate acceptance.
  files.add(`${ep}/cowork/review.md`)
  const result = Object.fromEntries([...files].sort().map(p => [p, fingerprint(root, p)]))
  const review = fs.readFileSync(safeFile(root, `${ep}/cowork/review.md`), 'utf8')
  const blocks = [...review.matchAll(/^```cowork-self-review[^\S\r\n]*\r?\n([\s\S]*?)^```[^\S\r\n]*$/gmu)].map(m => m[1])
  result.$cowork_self_review = digest(blocks)
  return result
}

export function scriptSnapshotPath(snapshot) {
  return Object.keys(snapshot ?? {}).find(file => file.endsWith('/snapshot/broadcast-script.md'))
}

export function deliveryEvidencePorts(marketProjection) {
  return { fs: { existsSync: file => fs.existsSync(file) }, safeFile, json,
    deliveryInputs, digest, scriptSnapshotPath, signed, loadEpisodeContract,
    fingerprint, marketProjection }
}

export function inspectDeliveryEvidence(root, ep, { marketProjection } = {}) {
  if (typeof marketProjection !== 'function') throw Error('DELIVERY_MARKET_PROJECTION_REQUIRED')
  return evaluateDeliveryEvidence(root, ep, deliveryEvidencePorts(marketProjection))
}
