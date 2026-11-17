#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectScriptRepetition } from './lib/script-repetition.mjs'

export function main(argv = process.argv.slice(2)) {
  if (argv.length !== 1 || argv[0].startsWith('-')) {
    console.error('用法：node tools/check-script-repetition.mjs <broadcast-script.md 或 draft.md>')
    return 2
  }
  let source
  try {
    source = fs.readFileSync(argv[0], 'utf8')
    if (!source.trim()) throw new Error('稿件為空')
  } catch (error) {
    console.error(`SCRIPT_REPETITION 無法檢查 ${argv[0]}：${error.message}`)
    return 2
  }
  const issues = inspectScriptRepetition(source, { file: argv[0] })
  if (issues.length) {
    console.log(issues.map(issue => `WARN ${issue}`).join('\n'))
    return 0
  }
  console.log(`PASS ${argv[0]} repetition scan；語意取捨仍須依 editorial-method.md〈同集論點重複〉完成內容互審。`)
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main()
