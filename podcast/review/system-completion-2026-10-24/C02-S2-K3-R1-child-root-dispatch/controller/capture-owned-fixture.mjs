import fs from 'node:fs'
import path from 'node:path'
import { syncBuiltinESMExports } from 'node:module'
const original = fs.rmSync
const tmp = path.resolve(process.env.JCV_DIAG_TMP)
const output = path.resolve(process.env.JCV_DIAG_OUTPUT)
fs.rmSync = function (target, options) {
 const p = path.resolve(String(target))
 if (path.dirname(p) === tmp && /^(run-child-test-|ep64-card-rescue-)/.test(path.basename(p))) {
  const destination = path.join(output, 'fixture-before-cleanup', path.basename(p))
  fs.mkdirSync(path.dirname(destination), { recursive: true })
  fs.cpSync(p, destination, { recursive: true, errorOnExist: true, force: false })
  fs.appendFileSync(path.join(output, 'capture-events.jsonl'), JSON.stringify({ at: new Date().toISOString(), fixture: p, captured: destination, original_cleanup_follows: true }) + '\n')
 }
 return original.call(this, target, options)
}
syncBuiltinESMExports()
