// Transport stays in the already authorized EP67 Bridge operator. No credential reader here.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { parseArgs } from 'node:util'
const { values } = parseArgs({ options: {
  'bridge-exec': { type: 'string' }, out: { type: 'string' }, episode: { type: 'string', default: 'auto' },
  'air-date': { type: 'string' }, slot: { type: 'string' }, historical: { type: 'boolean', default: false },
} })
if (!values['bridge-exec'] || !values.out || !/^\d{4}-\d{2}-\d{2}$/.test(values['air-date'] ?? '') || !['wed', 'fri'].includes(values.slot)) {
  throw Error('Require --bridge-exec --out --air-date YYYY-MM-DD --slot wed|fri [--episode epN]')
}
const target = path.resolve(values.out)
if (fs.existsSync(target) || fs.existsSync(target.replace(/\.json$/, '') + '-transport.json')) throw Error('OUTPUT_EXISTS')
fs.mkdirSync(path.dirname(target), { recursive: true })
const reader = fs.readFileSync(new URL('./lib/drive-session/formal-reader.py', import.meta.url), 'utf8')
const publicationReader = fs.readFileSync(new URL('./lib/drive-session/ig-patrol-reader.py', import.meta.url), 'utf8')
const source = target + '.reader.py'
const request = { episode: values.episode, air_date: values['air-date'], slot: values.slot, require_active: !values.historical }
fs.writeFileSync(source, reader + '\n' + publicationReader + '\nprint(json.dumps(add_ig_publication_bindings(collect(json.loads(' + JSON.stringify(JSON.stringify(request)) + '))),ensure_ascii=False))\n', { flag: 'wx', mode: 0o600 })
if (!target.endsWith('.json')) throw Error('OUTPUT_MUST_END_JSON')
const result = spawnSync(process.execPath, [path.resolve(values['bridge-exec']), target.slice(0, -5), source], { encoding: 'utf8', timeout: 195000, maxBuffer: 1024 * 1024 })
if (result.status !== 0) throw Error('BRIDGE_TRANSPORT_FAILED_SEE_TRANSPORT_RECEIPT')
const receipt = JSON.parse(fs.readFileSync(target.slice(0, -5) + '-transport.json'))
if (receipt.exitCode !== 0 || !receipt.closedObserved) throw Error('FORMAL_READER_FAILED')
const snapshot = JSON.parse(fs.readFileSync(target))
console.log(JSON.stringify({ status: 'READ_ONLY_COLLECTED', episode: snapshot.episode, files: snapshot.files.length, gaps: snapshot.gaps.length, out: target }))
