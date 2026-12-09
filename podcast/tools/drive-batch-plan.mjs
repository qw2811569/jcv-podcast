#!/usr/bin/env node
// Contract half of drive-batch-receipt.py. The brief schema, each input's
// transport route, its inbox file name, path safety, the session packet and the
// Friday registry rule all come from the modules the validator and the uploader
// use, so the receipt checks exactly what the feed delivers. The brief is
// validated by the vendored validator of the podcast root that produced it
// (schema_root), since the producer and this checkout can run different
// versions; that validator runs only when its bytes are on the trusted list
// below, and it runs from the bytes that were hashed, never from a second read
// of the file. Reads one JSON request on stdin; no I/O beyond that one file and
// stdout.
import fs from 'node:fs'
import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { inboxName, keptOutOfInbox, METHOD_FILES, routedOutsidePacket, safeRelative, validatePacket } from './prepare-drive-session.mjs'
import { compatibleFridayPublishOnlyRegistrySha } from './lib/card-registry-source.mjs'

// sha256(tools/vendor/cowork-brief-validator.mjs) -> the SCHEMA_SHA256 it embeds; each is a
// committed version of this repo's vendored validator (standalone, no imports). A producer on any
// other validator fails closed until that version is reviewed and listed here.
export const TRUSTED_VALIDATORS = new Map([
  // 7ced365d: release/p3-drive-flow-v3, this checkout
  ['624b3f722b33e45e5824efd565e020a15ba06439d2609802b71267c08ee072e5', '7ca5f91b27cb92033924ebd37ffb44032c7e00526f3e42365c99953c230f4660'],
  // 87676705 (EP78 v3): the bytes in the mac-mini producer tree on 2026-12-07, which produced the EP78 brief
  ['1f97e6395263cabdf6f12a86d9cafecf7051c491ab56fb3c37fb1886b8aba8d3', '315d5f8debc44edf02970c5ec5d4f03fcf586b137213e2b7d7c32944e58a56e5'],
  // 7b7236f6: the version committed at the mac-mini producer's HEAD 05e80e0
  ['ccb8c23702a93e2ed2c377073e81bd3b4c93e6eebec4775246b7ec13104ee95b', 'dfedfd8c13534115b338cc5b3a9a76e2758d492873af53a889a670ecb2c301e9'],
  // b294c5bf (JP-25, task/jp25-214-on-ep78): EP78 v3 overlay 5b72dfd3 + #214 FinMind maintenance, deploy candidate
  ['8f7e33d2c673d13ae6bf4e4054204edb8354d8dce43c70af015370bc8b2e91aa', '3aa9f71e86768fda1b6cd2f81fe6448385843bb5935501eae5a384510e97e4ad'],
])

const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')

async function trustedValidator(schemaRoot) {
  const source = fs.readFileSync(path.join(schemaRoot, 'tools', 'vendor', 'cowork-brief-validator.mjs'))
  const digest = sha(source)
  const schemaSha = TRUSTED_VALIDATORS.get(digest)
  if (!schemaSha) return { error: 'VALIDATOR_UNTRUSTED ' + digest }
  // A data: URL runs exactly the hashed bytes; the vendored validator is standalone (no imports).
  const { default: validate, SCHEMA_SHA256 } = await import('data:text/javascript;base64,' + source.toString('base64'))
  if (SCHEMA_SHA256 !== schemaSha || typeof validate !== 'function') return { error: 'VALIDATOR_UNTRUSTED ' + digest }
  return { validate }
}

async function plan({ brief: text, brief_sha256: briefSha, schema_root: schemaRoot }) {
  const { validate, error } = await trustedValidator(schemaRoot)
  if (error) return { valid: false, error_code: error.split(' ')[0], errors: [error] }
  const brief = JSON.parse(text)
  if (!validate(brief)) {
    return { valid: false, error_code: 'BRIEF_SCHEMA_INVALID', errors: (validate.errors ?? []).slice(0, 5).map(e => `${e.instancePath || '/'} ${e.message}`) }
  }
  const { episode, slot_type: slot } = brief
  // The uploader's per-input checks, made before any input is routed away from Drive.
  for (const ref of brief.required_inputs) {
    try { safeRelative(ref.path) } catch { return { valid: false, error_code: 'UNSAFE_SOURCE_PATH', errors: [ref.path] } }
    if (!Number.isSafeInteger(ref.bytes) || ref.bytes < 1 || !/^[a-f0-9]{64}$/.test(ref.sha256)) {
      return { valid: false, error_code: 'RESEARCH_BRIEF_INPUT_INVALID', errors: [ref.path] }
    }
  }
  const route = relative => METHOD_FILES.includes(relative) ? 'method'
    : routedOutsidePacket(relative, episode, slot) ? 'boundary'
      : keptOutOfInbox(relative) ? 'materials' : 'inbox'
  return {
    valid: true, errors: [],
    // The uploader's own count: a brief whose inputs all travel outside the packet is not ready.
    transportable: brief.required_inputs.filter(ref => !routedOutsidePacket(ref.path, episode, slot)).length,
    brief_name: inboxName(episode, `${episode}/cowork/brief.research.json`, briefSha),
    registry_probe: inboxName(episode, 'episode-registry.json', '0'.repeat(64)),
    items: brief.required_inputs.map(ref => ({ path: ref.path, route: route(ref.path), inbox_name: inboxName(episode, ref.path, ref.sha256) })),
  }
}

function packet({ packet: value }) {
  try { return { valid: true, packet: validatePacket(value) } }
  catch (error) { return { valid: false, error: String(error.message) } }
}

function registry({ episode, sha256, bytes, candidates }) {
  return {
    compatible: candidates.map(base64 => {
      try { return compatibleFridayPublishOnlyRegistrySha(Buffer.from(base64, 'base64'), episode, sha256, bytes) === sha256 }
      catch { return false }
    }),
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const request = JSON.parse(fs.readFileSync(0, 'utf8'))
  const handlers = { plan, packet, registry }
  if (!Object.hasOwn(handlers, request.mode)) throw Error('UNKNOWN_MODE')
  process.stdout.write(JSON.stringify(await handlers[request.mode](request)) + '\n')
}
