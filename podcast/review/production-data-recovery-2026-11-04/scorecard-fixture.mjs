// Isolated producer-path regression. Market data, renderer and image I/O are
// synthetic; the producer, source manifest and both consumers remain unchanged.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = path.resolve(process.argv[2])
const podcastDir = path.join(root, 'podcast')
const { runWeeklyScorecard } = await import(pathToFileURL(path.join(podcastDir, 'tools/run-weekly-scorecard.mjs')))
const prefix = 'weekly-scorecard-2026-11-03'
const calls = []
const execute = async (_, script, args) => {
  calls.push(script)
  if (script === 'collect-weekly-scorecard.mjs') throw Error('Unexpected market collection in offline fixture')
  if (script === 'gen-weekly-scorecard.mjs') {
    const output = args[args.indexOf('--out-dir') + 1]
    fs.writeFileSync(path.join(output, 'EP69-每週對帳單-2026-11-03.html'), '<html>synthetic renderer output</html>')
    fs.writeFileSync(path.join(output, 'EP69-每週對帳單-2026-11-03.jpg'), 'synthetic image bytes')
  } else assert.equal(script, 'verify-weekly-scorecard.mjs')
}
const result = await runWeeklyScorecard({ root: podcastDir, episodeArg: 'ep69', mode: 'prepare',
  now: new Date('2026-11-04T16:00:00+08:00'), execute, inspect: async () => ({ width: 1080, height: 1920 }) })
assert.equal(result.status, 'CARD_READY')
assert.equal(result.window.end, '2026-11-03')
assert.equal(result.outputs.length, 9)
assert.ok(calls.includes('gen-weekly-scorecard.mjs'))
assert.match(fs.readFileSync(path.join(podcastDir, '每週對帳單.html'), 'utf8'), /ep69\/每週對帳單\/EP69-每週對帳單-2026-11-03.jpg/)
assert.equal(JSON.parse(fs.readFileSync(path.join(podcastDir, 'ep69', `${prefix}-data.json`))).window.completeness, 'full')
console.log(JSON.stringify({ status: 'CARD_READY', window: result.window, calls,
  scope: 'real unmodified producer path with synthetic market/verification/render/image adapters; no content acceptance' }))
