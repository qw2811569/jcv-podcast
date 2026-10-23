// Offline probe: existing pure helper inspectFridayFixedUnits on fixed scripts, inputs injected from the retained EP64 packet.
import fs from 'node:fs'
import path from 'node:path'
const [repo, fixtureDir, emptyDir] = process.argv.slice(2)
const { loadEpisodeContract } = await import(path.join(repo, 'podcast/tools/lib/episode-contract.mjs'))
const { inspectFridayFixedUnits } = await import(path.join(repo, 'podcast/tools/lib/friday-fixed-units.mjs'))
const packet = path.join(repo, 'podcast/review/ep66-recording-2026-10-23/packet/sources/formal-native')
const contract = loadEpisodeContract({ podcastDir: emptyDir, episodeArg: 'ep66',
  episodeTypesPath: path.join(repo, 'podcast/tools/episode-types.json'),
  episodeRegistryPath: path.join(packet, 'episode-registry.json') })
const read = (rel) => JSON.parse(fs.readFileSync(path.join(packet, rel), 'utf8'))
const inputs = { priorFriday: 'ep64', calls: read('ep64/published-calls.json').calls,
  events: read('ep64/event-forward-register.json').events, previews: [] }
for (const name of ['old-92401742.md', 'current-6c350.md', 'synthetic-positive-control.md']) {
  const r = inspectFridayFixedUnits({ script: fs.readFileSync(path.join(fixtureDir, name), 'utf8'), contract, podcastDir: emptyDir, inputs })
  const content = r.issues.filter((i) => !r.inputIssues.includes(i))
  console.log(JSON.stringify({ fixture: name, applicable: r.applicable, input_issues: r.inputIssues, content_issues: content }))
}
