#!/usr/bin/env node
// Each mutant is run against external receiver assertions, never a source assertion.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
const root = path.resolve(import.meta.dirname, '../..')
const sourceFile = 'podcast/tools/lib/finmind-research-gate.mjs'
const source = fs.readFileSync(path.join(root, sourceFile), 'utf8')
const mutations = [
  { name: 'cap', before: '.length < c.cap,', after: '.length < Infinity,', test: 'last slot' },
  { name: 'pause', before: "requireThat(!s.paused, 'DURABLE_PAUSE')", after: "requireThat(true, 'DURABLE_PAUSE')", test: '402 barrier' },
  { name: 'debit-before-send', before: "append(p, log, { type: 'debit', attempt, run: hash(runId), entry, sourceSha256, retry,\n    endpoint: 'FinMind.v4.data', dataset: DATASETS.has(dataset) ? dataset : 'UNRECOGNIZED', descriptorDigest: hash(String(descriptor)) }, time)", after: '// MUTANT: debit was removed before HTTP', test: 'single send debit' },
]
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-mutations-'))
const results = []
try {
  for (const m of mutations) {
    if (source.split(m.before).length !== 2) throw Error(`mutation anchor mismatch: ${m.name}`)
    const dir = path.join(parent, m.name)
    for (const file of ['podcast/tools/finmind-research-gate.test.mjs', 'podcast/tools/finmind-research-gate.mjs', sourceFile, 'podcast/tools/lib/finmind-research-calendar.mjs', 'podcast/tools/lib/finmind-research-guard.mjs', 'podcast/tools/lib/finmind_research_guard.py']) {
      const target = path.join(dir, file); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.copyFileSync(path.join(root, file), target)
    }
    fs.writeFileSync(path.join(dir, sourceFile), source.replace(m.before, m.after))
    const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--test-name-pattern', m.test, 'podcast/tools/finmind-research-gate.test.mjs'], { cwd: dir, env: { PATH: process.env.PATH }, encoding: 'utf8', timeout: 30000 })
    const validRed = r.status === 1 && /failureType: 'testCodeFailure'/.test(r.stdout) && /AssertionError/.test(r.stdout)
    const result = { mutation: m.name, exitCode: r.status, validRed, stdout: r.stdout, stderr: r.stderr }; results.push(result)
    process.stdout.write(JSON.stringify(result) + '\n')
  }
  if (results.some(r => !r.validRed)) process.exitCode = 1
} finally { fs.rmSync(parent, { recursive: true, force: true }) }
