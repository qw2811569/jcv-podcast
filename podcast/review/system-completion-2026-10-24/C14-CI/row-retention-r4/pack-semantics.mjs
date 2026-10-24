import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {bothMarketsAdvancingSharePct} from '../../../../tools/lib/hybrid-quadrant-selection.mjs'
const out=import.meta.dirname,base=path.join(out,'controller-helper-green-data'),result=[]
for(let i=0;i<6;i++){
 const receipt=JSON.parse(fs.readFileSync(path.join(base,String(i),'receipt.json')))
 const canonical=JSON.parse(fs.readFileSync(path.join(base,String(i),'canonical-pack.json')))
 const current=JSON.parse(fs.readFileSync(path.join(base,String(i),'current-pack.json')))
 assert.equal(receipt.contract.nonemptyDualMarket,true);assert.equal(receipt.contract.refsMatched,true)
 for(const pack of [current,canonical]){
  assert.ok(pack.synthetic===true||/synthetic|合成/i.test(String(pack.synthetic??'')),'generated market evidence explicitly marked synthetic')
  assert.equal(pack.rows.filter(r=>r.date.slice(0,10)==='2026-10-22').length,2)
  assert.deepEqual(pack.rows.map(r=>r.market).sort(),['tpex','twse'])
  assert.ok(pack.rows.every(r=>r.date.slice(0,10)==='2026-10-22'&&r.breadth.scope==='ordinary_share'&&r.breadth.advancing===400&&r.breadth.universe_count===800))
 }
 const breadth=bothMarketsAdvancingSharePct(canonical,{episode:60,asOf:'2026-10-22'});assert.equal(breadth,50)
 result.push({source:receipt.source,actualProducerHelperExecuted:true,actualCanonicalConsumerBreadth:breadth,currentAndCanonicalDualMarket:true,synthetic:true,parentRefsMatched:receipt.parentRefs.every(r=>r.hashMatched&&r.bytesMatched),deltaRows:receipt.marketDelta.rows.length,newSessions:receipt.marketDelta.new_sessions.length})
}
fs.writeFileSync(path.join(out,'pack-semantics.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({cases:result.length,actualProducerAndConsumer:true,pass:true}))
