#!/usr/bin/env node
// Only resolver and existing Telegram transport; append remains in the transcript sync CLI.
import fs from 'node:fs'
import path from 'node:path'
import { resolvePostrecordPage } from './sync-transcript-to-notion.mjs'
import { sendOpsAlert } from './send-ops-alert.mjs'

try {
  const [action, ...args] = process.argv.slice(2)
  if (action === 'resolve' && args.length === 3) {
    const [episode, config, output] = args
    fs.writeFileSync(output, JSON.stringify(await resolvePostrecordPage({ episode, config })) + '\n', { flag: 'wx', mode: 0o600 })
  } else if (action === 'notify' && args.length === 3) {
    const [root, title, body] = args
    console.log(JSON.stringify(await sendOpsAlert({ podcastDir: path.resolve(root), title, body })))
  } else throw Error('POSTRECORD_BOUNDARY_ARGS_INVALID')
} catch (error) {
  // Never echo provider errors, URLs or credentials.
  console.error(/^POSTRECORD_[A-Z_0-9]+$/u.test(error.message) ? error.message : 'POSTRECORD_BOUNDARY_FAILED')
  process.exitCode = 2
}
