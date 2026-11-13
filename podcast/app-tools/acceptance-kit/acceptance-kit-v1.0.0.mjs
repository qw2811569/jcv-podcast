#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { checkWritingStyle } from './lib/cowork-style.mjs'
import { checkTitleAndDescriptionOutput } from './lib/title-output.mjs'

const home = path.dirname(fileURLToPath(import.meta.url))
const sha = raw => crypto.createHash('sha256').update(raw).digest('hex')
const names = ['broadcast-script.md', 'title-and-description.md', 'candidate-review.md']
function regular(file) {
  for (let p = path.resolve(file); ; p = path.dirname(p)) {
    if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink()) throw Error('INPUT_SYMLINK')
    if (p === path.dirname(p)) break
  }
  const stat = fs.statSync(file)
  if (!stat.isFile() || stat.size > 4 * 1024 * 1024) throw Error('INPUT_REGULAR_FILE_OR_SIZE')
  return fs.readFileSync(file)
}
export function run({ outbox, episode, revision, slot, manifest = null }) {
  if (!/^ep[1-9]\d*$/u.test(episode) || !Number.isSafeInteger(revision) || revision < 1 || !['wed', 'fri'].includes(slot)) throw Error('EPISODE_REVISION_SLOT_REQUIRED')
  const bundle = JSON.parse(regular(path.join(home, 'bundle-manifest.json')))
  for (const row of bundle.files) {
    const raw = regular(path.join(home, row.file_name))
    if (raw.length !== row.bytes || sha(raw) !== row.sha256) throw Error('KIT_SOURCE_DRIFT: ' + row.file_name)
  }
  const checks = [], files = [], text = {}, rawFiles = {}
  const add = (name, status, extra = {}) => checks.push({ name, status, effect: 'warning-only', ...extra })
  for (const name of names) {
    try {
      const raw = regular(path.join(outbox, name))
      files.push({ name, bytes: raw.length, sha256: sha(raw) })
      rawFiles[name] = raw
      text[name] = new TextDecoder('utf-8', { fatal: true }).decode(raw)
      const findings = []
      if (!text[name].trim()) findings.push('empty text')
      if (!/https?:\/\/|來源|source/iu.test(text[name])) findings.push('no source marker; review manually')
      add('local-file:' + name, findings.length ? 'WARN' : 'PASS', { findings })
    } catch (error) {
      add('local-file:' + name, error.code === 'ENOENT' ? 'WARN' : 'ERROR', { reason: error.code ?? error.message })
    }
  }
  let expected
  if (manifest) {
    expected = JSON.parse(regular(manifest))
    if (!Array.isArray(expected.files) || expected.files.length !== 3 || new Set(expected.files.map(r => r.name)).size !== 3
      || expected.files.some(r => !names.includes(r.name) || !Number.isSafeInteger(r.bytes) || r.bytes < 0 || !/^[a-f0-9]{64}$/u.test(r.sha256))) throw Error('MANIFEST_INVALID')
    const findings = expected.files.filter(row => !files.some(f => f.name === row.name && f.bytes === row.bytes && f.sha256 === row.sha256))
    add('declared-receipt-bytes', findings.length ? 'ERROR' : 'PASS', { findings, provenance: 'LOCAL_DECLARATION_NOT_NATIVE_DRIVE_VERIFICATION' })
  } else add('declared-receipt-bytes', 'NOT_RUN', { reason: '未提供獨立下載的三稿 bytes／sha256 清單，不能把本機雜湊當成 Drive 比對。' })
  if (text[names[0]] !== undefined && text[names[1]] !== undefined) {
    const style = checkWritingStyle({ episodeNumber: Number(episode.slice(2)), script: text[names[0]], title: text[names[1]] })
    add('writing-style', style.audits.some(a => a.findings.length) ? 'WARN' : 'PASS', { audits: style.audits })
  } else add('writing-style', 'NOT_RUN', { reason: '需兩份有效 UTF-8 稿件。' })
  if (text[names[1]] !== undefined) {
    const findings = checkTitleAndDescriptionOutput({ episode_number: Number(episode.slice(2)) }, text[names[1]])
    add('title-and-description', findings.length ? 'WARN' : 'PASS', { findings })
  } else add('title-and-description', 'NOT_RUN', { reason: '缺有效標題敘述。' })
  if (text[names[0]] !== undefined) {
    // Feed the bytes already hashed, so the Python checker cannot reread a different script.
    const child = spawnSync('python3', ['-I', '-B', path.join(home, 'fixed-units-stdin.py'), '--slot', slot],
      { input: rawFiles[names[0]], encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 })
    if (child.error || ![0, 1].includes(child.status)) add('fixed-units', 'ERROR', { reason: child.error?.code ?? 'FIXED_UNITS_EXECUTION_FAILED' })
    else {
      const result = JSON.parse(child.stdout)
      add('fixed-units', child.status ? 'WARN' : 'PASS', { result })
    }
  } else add('fixed-units', 'NOT_RUN', { reason: '缺有效口播稿。' })
  const inventory = JSON.parse(regular(path.join(home, 'checks.json')))
  for (const row of inventory.not_run) add(row.name, 'NOT_RUN', { reason: row.reason, inputs: row.inputs, original_effect: row.original_effect })
  for (const row of files) {
    if (!regular(path.join(outbox, row.name)).equals(rawFiles[row.name])) throw Error('INPUT_CHANGED_DURING_CHECK')
  }
  const counts = Object.fromEntries(['PASS', 'WARN', 'ERROR', 'NOT_RUN'].map(status => [status, checks.filter(c => c.status === status).length]))
  return { schema: 'app-acceptance-kit/v1', version: '1.0.0', source_commit: bundle.source_commit,
    episode, revision, slot, files, checks, counts,
    status: counts.ERROR ? 'ERROR' : counts.WARN ? 'WARN' : 'PARTIAL',
    formal_checks: 'NOT_RUN', summary: `正式檢查未跑；PASS=${counts.PASS} WARN=${counts.WARN} ERROR=${counts.ERROR} NOT_RUN=${counts.NOT_RUN}` }
}
function main(argv) {
  const opts = {}
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]
    if (!['--outbox', '--episode', '--revision', '--slot', '--manifest', '--output'].includes(key) || !argv[i + 1] || key in opts) throw Error('USAGE: --outbox DIR --episode epN --revision N --slot wed|fri [--manifest FILE] [--output FILE]')
    opts[key] = argv[i + 1]
  }
  const outbox = path.resolve(opts['--outbox'] ?? '')
  if (!opts['--outbox']) throw Error('OUTBOX_REQUIRED')
  const result = run({ outbox, episode: opts['--episode'], revision: Number(opts['--revision']), slot: opts['--slot'], manifest: opts['--manifest'] })
  const json = JSON.stringify(result, null, 2) + '\n'
  if (opts['--output']) {
    const output = path.resolve(opts['--output'])
    if (output === outbox || output.startsWith(outbox + path.sep)) throw Error('OUTPUT_MUST_BE_OUTSIDE_OUTBOX')
    fs.writeFileSync(output, json, { flag: 'wx' })
  } else process.stdout.write(json)
  console.error(result.summary)
  process.exitCode = result.status === 'ERROR' ? 2 : result.status === 'WARN' ? 1 : 0
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)) }
  catch (error) {
    process.stdout.write(JSON.stringify({ schema: 'app-acceptance-kit/v1', version: '1.0.0', status: 'ERROR', formal_checks: 'NOT_RUN', reason: error.message }) + '\n')
    console.error('檢查失敗；正式檢查未跑：' + error.message)
    process.exitCode = 2
  }
}
