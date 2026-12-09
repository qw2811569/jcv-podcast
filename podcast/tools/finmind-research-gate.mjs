#!/usr/bin/env node
// v1: one JSON request on stdin, one JSON response on stdout. No envFile reads.
import { gateCommand, APPROVAL } from './lib/finmind-research-gate.mjs'
import { ResearchFinMindBlockedError } from './lib/finmind-research-calendar.mjs'

const codes = { RESEARCH_FINMIND_BLOCKED: 42 }
try {
  const [command, ...args] = process.argv.slice(2)
  const options = {}, flags = {}
  for (let i = 0; i < args.length; i += 2) {
    if (!['--state-dir', '--expiry', '--operator', '--reason', '--approval'].includes(args[i]) || !args[i + 1]) throw Error('ARGUMENT_INVALID')
    if (args[i] === '--state-dir') options.stateDir = args[i + 1]
    else flags[args[i].slice(2)] = args[i + 1]
  }
  let raw = ''
  for await (const chunk of process.stdin) { raw += chunk; if (raw.length > 2097152) throw Error('INPUT_TOO_LARGE') }
  const input = { ...(raw.trim() ? JSON.parse(raw) : {}), ...flags }
  if (command === 'activate') input.approval ??= APPROVAL
  const result = await gateCommand(command, input, options)
  process.stdout.write(`${JSON.stringify({ version: 1, ...result })}\n`)
} catch (error) {
  const blocked = error instanceof ResearchFinMindBlockedError
  process.stdout.write(`${JSON.stringify({ version: 1, ok: false, code: blocked ? error.code : 'GATE_INPUT_OR_STATE_INVALID', reasonCode: blocked ? error.reasonCode : undefined, reason: blocked ? error.message : '輸入或帳本不可信；研究拒絕送出' })}\n`)
  process.exitCode = codes[error.code] || 43
}
