#!/usr/bin/env node
// Only resolver and existing Telegram transport; append remains in the transcript sync CLI.
import fs from 'node:fs'
import path from 'node:path'
import { resolvePostrecordPage, postrecordNamesReference } from './sync-transcript-to-notion.mjs'
import { sendOpsAlert } from './send-ops-alert.mjs'

try {
  const [action, ...args] = process.argv.slice(2)
  if (action === 'resolve' && args.length === 3) {
    const [episode, config, output] = args
    fs.writeFileSync(output, JSON.stringify(await resolvePostrecordPage({ episode, config })) + '\n', { flag: 'wx', mode: 0o600 })
  } else if (action === 'names-reference' && args.length === 5) {
    const [bindingFile,config,vocabularyFile,output,episode] = args
    const binding = JSON.parse(fs.readFileSync(bindingFile))
    if (binding.title_prefix !== `EP.${episode.slice(2)}｜`) throw Error('POSTRECORD_REFERENCE_BINDING')
    const result = await postrecordNamesReference({binding,config,vocabulary:JSON.parse(fs.readFileSync(vocabularyFile))})
    fs.writeFileSync(output,JSON.stringify(result)+'\n',{flag:'wx',mode:0o600})
  } else if (action === 'notify' && args.length === 3) {
    const [root, title, body] = args
    console.log(JSON.stringify(await sendOpsAlert({ podcastDir: path.resolve(root), title, body })))
  } else throw Error('POSTRECORD_BOUNDARY_ARGS_INVALID')
} catch (error) {
  // Never echo provider errors, URLs or credentials.
  console.error(/^POSTRECORD_[A-Z_0-9]+$/u.test(error.message) ? error.message : 'POSTRECORD_BOUNDARY_FAILED')
  process.exitCode = 2
}
