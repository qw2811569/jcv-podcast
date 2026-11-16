#!/usr/bin/env node
// Emergency fallback (owner exception R077): read-only diagnostics for a
// candidate written on the development machine while the production line is
// down. Runs the same candidate checks the production receiver runs
// (lib/drive-candidate-diagnostics.mjs) against local files; it writes nothing
// and never certifies the canonical recording gate by itself: exit 0 means
// "candidate diagnostics ran", not recording-ready. The only emergency
// recording-ready exit is check-emergency-recording-ready.mjs.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { diagnoseDriveCandidate } from './lib/drive-candidate-diagnostics.mjs'

const FILES = ['broadcast-script.md', 'title-and-description.md']
const sha = value => crypto.createHash('sha256').update(value).digest('hex')

export function diagnoseEmergencyCandidate({ podcastDir, episode, candidateDir }) {
  if (!/^ep\d+$/u.test(episode ?? '')) throw Error('EMERGENCY_EPISODE_INVALID')
  const raw = Object.fromEntries(FILES.map(name => [name, fs.readFileSync(path.join(candidateDir, name))]))
  // The receipt is built from the exact local bytes, so the source-version
  // check binds the result to this candidate instead of a received Drive copy.
  const receipt = { episode, revision: path.basename(path.resolve(candidateDir)),
    files: FILES.map(name => ({ name, sha256: sha(raw[name]), bytes: raw[name].length })) }
  return diagnoseDriveCandidate({ receipt, podcastDir: path.resolve(podcastDir),
    script: raw['broadcast-script.md'].toString('utf8'), titleText: raw['title-and-description.md'].toString('utf8') })
}

// 0: every check ran without ERROR (candidate only; warnings still have to be reported);
// 1: a check returned ERROR; 2: arguments, files or registry were missing.
export function exitCode(result) {
  if (result.checks.some(check => check.status === 'ERROR')) return 1
  if (result.checks.find(check => check.name === 'writing-structure')?.status === 'NOT_RUN') return 2
  return 0
}

export function main(argv = process.argv.slice(2)) {
  try {
    const { values } = parseArgs({ args: argv, strict: true, allowPositionals: false, options: {
      'podcast-dir': { type: 'string' }, episode: { type: 'string' }, candidate: { type: 'string' } } })
    if (!values['podcast-dir'] || !values.episode || !values.candidate) throw Error('EMERGENCY_ARGUMENTS_REQUIRED')
    const result = diagnoseEmergencyCandidate({ podcastDir: values['podcast-dir'], episode: values.episode,
      candidateDir: values.candidate })
    console.log(JSON.stringify(result, null, 2))
    return exitCode(result)
  } catch (error) {
    console.log(JSON.stringify({ status: 'STOPPED', reason: error.code === 'ENOENT' ? 'EMERGENCY_FILE_MISSING: ' + error.path
      : error.message }))
    return 2
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main()
