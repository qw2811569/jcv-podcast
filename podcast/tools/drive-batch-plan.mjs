#!/usr/bin/env node
// Contract half of drive-batch-receipt.py. The brief schema, each input's
// transport route, its inbox file name and the Friday registry rule all come
// from the modules the validator and the uploader use, so the receipt checks
// exactly what the feed delivers. The brief is validated by the schema and
// vendored validator of the podcast root that produced it (schema_root), since
// the producer and this checkout can run different versions. Reads one JSON
// request on stdin; no I/O beyond those two files and stdout.
import fs from 'node:fs'
import crypto from 'node:crypto'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { inboxName, keptOutOfInbox, METHOD_FILES, routedOutsidePacket } from './prepare-drive-session.mjs'
import { compatibleFridayPublishOnlyRegistrySha } from './lib/card-registry-source.mjs'

const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const request = JSON.parse(fs.readFileSync(0, 'utf8'))

async function plan({ brief: text, brief_sha256: briefSha, schema_root: schemaRoot }) {
  const tools = path.join(schemaRoot, 'tools')
  const { default: validate, SCHEMA_SHA256 } = await import(pathToFileURL(path.join(tools, 'vendor', 'cowork-brief-validator.mjs')).href)
  const pinned = sha(fs.readFileSync(path.join(tools, 'cowork-brief.schema.json'))) === SCHEMA_SHA256
  const brief = JSON.parse(text)
  if (!pinned || !validate(brief)) {
    const errors = pinned ? (validate.errors ?? []).slice(0, 5).map(e => `${e.instancePath || '/'} ${e.message}`) : ['schema and vendored validator differ']
    return { valid: false, errors }
  }
  const { episode, slot_type: slot } = brief
  const route = relative => METHOD_FILES.includes(relative) ? 'method'
    : routedOutsidePacket(relative, episode, slot) ? 'boundary'
      : keptOutOfInbox(relative) ? 'materials' : 'inbox'
  return {
    valid: true, errors: [],
    brief_name: inboxName(episode, `${episode}/cowork/brief.research.json`, briefSha),
    registry_probe: inboxName(episode, 'episode-registry.json', '0'.repeat(64)),
    items: brief.required_inputs.map(ref => ({ path: ref.path, route: route(ref.path), inbox_name: inboxName(episode, ref.path, ref.sha256) })),
  }
}

function registry({ episode, sha256, bytes, candidates }) {
  return {
    compatible: candidates.map(base64 => {
      try { return compatibleFridayPublishOnlyRegistrySha(Buffer.from(base64, 'base64'), episode, sha256, bytes) === sha256 }
      catch { return false }
    }),
  }
}

const handlers = { plan, registry }
if (!Object.hasOwn(handlers, request.mode)) throw Error('UNKNOWN_MODE')
process.stdout.write(JSON.stringify(await handlers[request.mode](request)) + '\n')
