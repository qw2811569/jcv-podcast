#!/usr/bin/env node
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { opsTime } from './lib/production-ops-evidence.mjs'
import { projectOpsStatus } from './lib/production-ops-projection.mjs'

const options = new Set(['--podcast-dir', '--episode', '--now', '--max-age-ms', '--deadline'])

export function main(argv = process.argv.slice(2)) {
  try {
    if (!Array.isArray(argv) || !argv.every(value => typeof value === 'string')) throw Error('OPS_ARGUMENTS')
    if (argv.length === 1 && argv[0] === '--help') {
      process.stdout.write(`${JSON.stringify({
        usage: 'podcast-ops-status.mjs --podcast-dir absoluteDir --episode epN [--now ISO] [--max-age-ms positiveint] [--deadline ISO]',
        read_only: true, ready: false, exit_0_means: 'DISPLAY_SUCCEEDED_NOT_RECORDING_GATE_PASS',
      })}\n`)
      process.exitCode = 0
      return 0
    }
    const values = new Map()
    for (let index = 0; index < argv.length; index += 2) {
      const key = argv[index]
      const value = argv[index + 1]
      if (!options.has(key) || values.has(key) || value === undefined || !value || value.startsWith('--')) throw Error('OPS_ARGUMENTS')
      values.set(key, value)
    }
    if (!values.has('--podcast-dir') || !values.has('--episode')) throw Error('OPS_ARGUMENTS')
    const args = { podcastDir: values.get('--podcast-dir'), episode: values.get('--episode') }
    if (values.has('--now')) {
      const time = opsTime(values.get('--now'))
      if (time === null) throw Error('OPS_ARGUMENTS')
      args.now = new Date(time)
    }
    if (values.has('--max-age-ms')) {
      const value = values.get('--max-age-ms')
      if (!/^[1-9][0-9]*$/u.test(value)) throw Error('OPS_ARGUMENTS')
      const number = Number(value)
      if (!Number.isSafeInteger(number) || number <= 0) throw Error('OPS_ARGUMENTS')
      args.maxAgeMs = number
    }
    if (values.has('--deadline')) {
      const value = values.get('--deadline')
      if (opsTime(value) === null) throw Error('OPS_ARGUMENTS')
      args.deadline = value
    }
    const projection = projectOpsStatus(args)
    process.stdout.write(`${JSON.stringify(projection)}\n`)
    process.exitCode = 0
    return 0
  } catch {
    process.stderr.write('OPS_ARGUMENTS\n')
    process.exitCode = 2
    return 2
  }
}

const isMainModule = typeof process.argv[1] === 'string'
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMainModule) main()
