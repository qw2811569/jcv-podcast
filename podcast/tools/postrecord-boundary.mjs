#!/usr/bin/env node
// Only resolver, read-only tail inspection, the one-line failure note and existing Telegram transport;
// transcript append remains in the transcript sync CLI.
import fs from 'node:fs'
import path from 'node:path'
import { appendPageErrorLine, inspectTranscriptTail, maskSecrets, resolvePostrecordPage } from './sync-transcript-to-notion.mjs'
import { sendOpsAlert } from './send-ops-alert.mjs'

const [action, ...args] = process.argv.slice(2)
let errorOutput = null
try {
  if (action === 'resolve' && args.length === 3) {
    const [episode, config, output] = args
    fs.writeFileSync(output, JSON.stringify(await resolvePostrecordPage({ episode, config })) + '\n', { flag: 'wx', mode: 0o600 })
  } else if (action === 'tail' && args.length === 4) {
    const [pageId, titlePrefix, config, output] = args
    fs.writeFileSync(output, JSON.stringify(await inspectTranscriptTail({ pageId, titlePrefix, config })) + '\n', { flag: 'wx', mode: 0o600 })
  } else if (action === 'error-line' && args.length === 5) {
    const [pageId, titlePrefix, config, errorFile, output] = args
    errorOutput = output
    const rawError = fs.readFileSync(errorFile, 'utf8')
    const receipt = await appendPageErrorLine({ pageId, titlePrefix, config, rawError })
    fs.writeFileSync(output, JSON.stringify({ ok: true, ...receipt }) + '\n', { flag: 'wx', mode: 0o600 })
  } else if (action === 'notify' && args.length === 3) {
    const [root, title, body] = args
    console.log(JSON.stringify(await sendOpsAlert({ podcastDir: path.resolve(root), title, body })))
  } else throw Error('POSTRECORD_BOUNDARY_ARGS_INVALID')
} catch (error) {
  // The failure note's own error stays in its local receipt only, masked; stderr never echoes provider text.
  if (errorOutput) {
    try {
      fs.writeFileSync(errorOutput, JSON.stringify({ ok: false, error: maskSecrets(error.message) }) + '\n', { flag: 'wx', mode: 0o600 })
    } catch {}
  }
  console.error(/^POSTRECORD_[A-Z_0-9]+$/u.test(error.message) ? error.message : 'POSTRECORD_BOUNDARY_FAILED')
  process.exitCode = 2
}
