import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
const T='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r1-review-20261023/podcast/tools'
const {resolveActualMarketAsOf}=await import(pathToFileURL(T+'/prepare-cowork-materials.mjs'))
let old=fs.readFileSync(path.join(import.meta.dirname,'../C04-C05-event-runtime-first-pi-review/market-date-probe.mjs'),'utf8')
old=old.replaceAll('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-combined-review-20261023/podcast/tools',T)
old="import {resolveActualMarketAsOf} from '"+pathToFileURL(T+'/prepare-cowork-materials.mjs')+"'\n"+old
old=old.replace("new Function('marketResult','result',`return (${expression})`)(marketResult,{})","new Function('marketResult','result','resolveActualMarketAsOf',`return (${expression})`)(marketResult,{},resolveActualMarketAsOf)")
// Two distinct same-point calendar fixtures; true market builder and exact materials expression.
for(const mode of ['closed-target','missing-target-data']){
 const text=mode==='closed-target'?old:old.split('\n').filter(l=>!l.trim().startsWith("seed('mi_','20261009'")&&!l.trim().startsWith("seed('tpex_q_','20261009'")).join('\n')
 console.log(JSON.stringify({case:mode}))
 await import('data:text/javascript;base64,'+Buffer.from(text+'\n// '+mode).toString('base64'))
}
// A manifest date list without price evidence must not become an actual market date.
const result=resolveActualMarketAsOf({version:'research-market-history/v1',as_of_date:'2026-10-09',dates:['2026-10-08','2026-10-09'],candidates:[{stock_id:'2330',series:[{date:'2026-10-08',price:{market:'twse',close:100}},{date:'2026-10-09',price:null}]}],gaps:[{date:'2026-10-09',reason:'PRICE_ROW_MISSING'}]})
console.log(JSON.stringify({case:'actual-date-vs-scheduled-date',actual_result:result,expected_not:'2026-10-09',pass:result!=='2026-10-09'}))
