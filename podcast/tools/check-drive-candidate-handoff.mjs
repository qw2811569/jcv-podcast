#!/usr/bin/env node
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { inspectDriveCandidateHandoff } from './lib/drive-candidate-handoff.mjs'

export function main(argv = process.argv.slice(2)) {
  try {
    const { values } = parseArgs({ args: argv, strict: true, allowPositionals: false,
      options: { state: { type: 'string' }, 'podcast-dir': { type: 'string' }, 'verify-reading': { type: 'boolean' } } })
    if (!values.state || !values['podcast-dir']) throw Error('HANDOFF_ARGUMENTS_REQUIRED')
    const result = inspectDriveCandidateHandoff({ statePath: values.state, podcastDir: values['podcast-dir'] })
    console.log(JSON.stringify(result))
    if (values['verify-reading']) return result.status === 'RECORDED_READING_BOUND' ? 0 : 2
    return ['RECORDING_READY', 'RECORDED_BOUND'].includes(result.status) ? 0 : 2
  } catch (error) {
    // Keep file contents and arbitrary exception text out of a transport log.
    const reason = /^HANDOFF_[A-Z_]+$/u.test(error.message) ? error.message : 'HANDOFF_INPUT_OR_GATE_ERROR'
    console.log(JSON.stringify({ status: 'STOPPED', reason }))
    return 2
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main()
