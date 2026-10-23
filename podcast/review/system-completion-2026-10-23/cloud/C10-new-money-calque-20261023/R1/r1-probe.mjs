import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { findNewMoneyCalque, findMoneyCostCalque, publicStyleText } from '../../../../../tools/lib/public-style-rules.mjs'
import { analyzeCoworkStyle } from '../../../../../tools/lib/cowork-style.mjs'

const evidenceDir = path.dirname(new URL(import.meta.url).pathname)
const cases = JSON.parse(readFileSync(path.join(evidenceDir, '../pi-review/cases.json'), 'utf8'))
const scratch = mkdtempSync(path.join(tmpdir(), 'c10-r1-probe-'))
const linter = path.resolve(evidenceDir, '../../../../../tools/lint-deliverable.mjs')
const rows = []
for (const c of cases) {
  const source = `前言。\n${c.text}`
  const shown = publicStyleText(source).text
  const row = {
    id: c.id, text: c.text, expected: { newMoney: c.want, oldMoney: c.old, boundary: c.boundary },
    observed: {
      helper: Boolean(findNewMoneyCalque(shown)), oldHelper: Boolean(findMoneyCostCalque(shown)),
      cowork: {}, cli: {},
    },
  }
  for (const profile of ['script', 'metadata']) {
    const findings = analyzeCoworkStyle(source, { profile, label: `${c.id}.md` }).findings
    row.observed.cowork[profile] = {
      newMoney: findings.some(x => x.rule === 'new-money-calque'),
      oldMoney: findings.some(x => x.rule === 'money-cost-calque'),
      boundary: findings.some(x => x.rule === 'internal-boundary'), findings,
    }
  }
  for (const [lane, profile] of [['podcast', 'podcast'], ['card', 'card'], ['caption', 'card'], ['report', 'report']]) {
    const file = path.join(scratch, `${c.id}-${lane}.${lane === 'card' ? 'html' : 'md'}`)
    writeFileSync(file, `${source}${profile === 'podcast' ? '' : '\n非投資建議'}\n`)
    const argv = [process.execPath, linter, file, '--profile', profile]
    const run = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8' })
    const output = `${run.stdout}${run.stderr}`
    row.observed.cli[lane] = { argv, exit: run.status, stdout: run.stdout, stderr: run.stderr,
      newMoney: output.includes('[新錢直譯]'), oldMoney: output.includes('[英文直譯]'), boundary: output.includes('[內部邊界]') }
  }
  const checks = []
  if (!c.boundary) {
    checks.push(row.observed.helper === c.want, row.observed.oldHelper === c.old)
    for (const x of Object.values(row.observed.cowork)) checks.push(x.newMoney === c.want, x.oldMoney === c.old)
    for (const x of Object.values(row.observed.cli)) checks.push(x.newMoney === c.want, x.oldMoney === c.old)
  } else {
    for (const x of Object.values(row.observed.cowork)) checks.push(x.boundary)
    for (const x of Object.values(row.observed.cli)) checks.push(x.boundary)
  }
  row.pass = checks.every(Boolean)
  rows.push(row)
}
writeFileSync(path.join(evidenceDir, 'r1-context-results.json'), `${JSON.stringify(rows, null, 2)}\n`)
const summary = { contexts: rows.length, cliCalls: rows.length * 4, passingContexts: rows.filter(x => x.pass).length,
  failingContexts: rows.filter(x => !x.pass).map(x => x.id), fiveRed: ['ep66-retain','red-envelope-quantity','red-envelope-quantity-de','gift-which','consumer-which'].map(id => ({id, pass: rows.find(x => x.id === id).pass})) }
console.log(JSON.stringify(summary, null, 2))
process.exitCode = summary.failingContexts.length ? 1 : 0
