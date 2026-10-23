// Offline, bounded helper probe; not a formal brief or recording-ready test.
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {inspectFridayFixedUnits} from '../../../../tools/lib/friday-fixed-units.mjs'
const root = process.cwd()
const base = 'podcast/review/ep66-recording-2026-10-23/'
const read = p => JSON.parse(fs.readFileSync(path.join(root,p),'utf8'))
const registry = read(base+'packet/sources/formal-native/episode-registry.json')
const types = read('podcast/tools/episode-types.json')
const contract = {episode:66,episodeArg:'ep66',slotType:'fri',registry:registry.episodes.ep66,type:types.types.fri}
const script = execFileSync('git',['show','92401742b1d5d83d8e74c8238ddb2988935ffa56:'+base+'ep66/broadcast-script.md'],{encoding:'utf8'})
const calls = read(base+'packet/sources/formal-native/ep64/published-calls.json').calls
const inputs = {priorFriday:'ep64',calls,events:[],previews:[],biaotai:{episode_contract:{episode:'ep66'},market_calendar:{selection_slot_date:'2026-10-23'},main_ranking:[],expressed_ranking:[],flow_out_ranking:[],divergence_ranking:[]}}
const inspect = text => inspectFridayFixedUnits({script:text,contract,podcastDir:path.join(root,'podcast'),inputs})
const original = inspect(script)
const namesOnly = inspect(script.replace('## 第三段',calls.map(c=>c.name).join('、')+'。\n\n## 第三段'))
console.log(JSON.stringify({scope:'TRUE_HELPER_WITH_EXPLICIT_SYNTHETIC_BOARD_AND_EVENT_INPUTS_NOT_E2E',calls:calls.map(c=>c.name),original_issues:original.issues,names_only_issues:namesOnly.issues,original_missing_calls:original.issues.filter(s=>s.includes('漏開獎')),names_only_missing_calls:namesOnly.issues.filter(s=>s.includes('漏開獎')),network_calls:0,model_calls:0,product_writes:0},null,2))
if (!original.issues.some(s=>s.includes('漏開獎')) || namesOnly.issues.some(s=>s.includes('漏開獎'))) process.exitCode=1
