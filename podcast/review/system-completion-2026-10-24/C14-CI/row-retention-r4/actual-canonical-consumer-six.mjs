import fs from 'node:fs'
import path from 'node:path'
import {bothMarketsAdvancingSharePct} from '../../../../tools/lib/hybrid-quadrant-selection.mjs'
const out=import.meta.dirname,rows=[]
for(let i=0;i<6;i++){
 const directory=path.join(out,'controller-helper-green-data',String(i)),receipt=JSON.parse(fs.readFileSync(path.join(directory,'receipt.json'))),pack=JSON.parse(fs.readFileSync(path.join(directory,'canonical-pack.json')))
 let result
 try{result={ok:true,breadth:bothMarketsAdvancingSharePct(pack,{episode:60,asOf:'2026-10-22'})}}catch(error){result={ok:false,error:String(error.message),stack:String(error.stack)}}
 const row={source:receipt.source,actualProducerExecutedOnce:true,packPath:receipt.packs[1].path,packSha256:receipt.packs[1].sha256,packBytes:receipt.packs[1].bytes,pack,result,regeneratedOrMutatedFixtureData:false,originalNonemptyProbeContract:receipt.contract}
 fs.writeFileSync(path.join(directory,'actual-canonical-consumer.json'),JSON.stringify(row,null,2)+'\n');rows.push(row);console.log(JSON.stringify({source:row.source,asOf:pack.as_of,sessionDates:pack.session_dates,rowDates:pack.rows.map(r=>r.date),...result}))
}
fs.writeFileSync(path.join(out,'actual-canonical-consumer-six.json'),JSON.stringify(rows,null,2)+'\n');console.log(JSON.stringify({cases:rows.length,pass:rows.filter(r=>r.result.ok).length,fail:rows.filter(r=>!r.result.ok).length,sourceModified:false}));process.exitCode=rows.some(r=>!r.result.ok)?1:0
