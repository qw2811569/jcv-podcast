import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import {productionCost} from './report-podcast-production-cost.mjs'
import {bindResearchCardOwner} from './lib/research-card-lane.mjs'
import {sealResearchCardCompletion} from './lib/research-card-completion.mjs'
function fixture(t) {const root=fs.mkdtempSync(path.join(os.tmpdir(),'research-r2-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));const write=(p,v)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),typeof v==='string'?v:JSON.stringify(v))};return{root,write}}
test('scope owner without latest remains an unknown cost lane',t=>{const f=fixture(t);for(const lane of ['author-jobs','delivery-jobs','card-jobs'])f.write(`data/${lane}/ep60/latest.json`,{status:'WAITING',attempts:0,model_usage_history:[]});bindResearchCardOwner(f.root,'ep60');const cost=productionCost(f.root,'ep60');assert.equal(cost.lanes.research_cards?.status,'NO_RECEIPT');assert.equal(cost.total_cost_usd,null)})
test('unverified inherited attempts cannot erase a cost history gap',t=>{const f=fixture(t);f.write('data/research-card-jobs/ep60/latest.json',{status:'REPAIR_REQUIRED',attempts:2,inherited_attempts:2,model_usage_history:[]});assert.equal(productionCost(f.root,'ep60').lanes.research_cards.legacy_unmeasured,true)})
test('unknown RUNNING legacy state cannot be reclassified as an unspent source wait',t=>{const f=fixture(t);f.write('data/card-jobs/ep60/latest.json',{status:'RUNNING',attempts:0,model_usage_history:[]});assert.throws(()=>bindResearchCardOwner(f.root,'ep60'),/LEGACY/)})
test('optional author research seal refuses old research event after writing phase',async t=>{const f=fixture(t);f.write('ep60/cowork/.session-lock/owner','token');f.write('data/author-jobs/ep60/latest.json',{phase:'writing',child:{phase:'writing',finished_at:'2026-10-02T22:00:00+08:00',group_gone:true},steps:[{label:'author-research',code:0,group_gone:true,log:'old.log'}]});await assert.rejects(()=>sealResearchCardCompletion({podcastDir:f.root,episode:'ep60',guardToken:'token'}),/CHILD_NOT_SETTLED/)})
test('verified unspent legacy history is counted once and preserves its original attempt ceiling',t=>{
 const f=fixture(t),legacy='data/card-jobs/ep60/latest.json'
 f.write(legacy,{status:'LAUNCHER_UNAVAILABLE',attempts:1,model_usage_history:[{attempt:1,label:'claude-card-production',usage_status:'not_started'}]})
 bindResearchCardOwner(f.root,'ep60')
 const ref={path:legacy,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(f.root,legacy))).digest('hex')}
 f.write('data/research-card-jobs/ep60/latest.json',{status:'RESEARCH_CARD_SCOPE_VERIFIED',attempts:2,inherited_attempts:1,legacy_accounting_ref:ref,model_usage_history:[{attempt:2,label:'codex-card-review',usage_status:'recorded',duration_ms:3,usage:{total_cost_usd:0.1}}]})
 const cost=productionCost(f.root,'ep60')
 assert.equal(cost.lanes.research_cards.legacy_unmeasured,false)
 assert.equal(cost.measured_model_calls,1);assert.equal(cost.not_started_calls,1)
 f.write(legacy,{status:'CHANGED',attempts:0,model_usage_history:[]})
 assert.equal(productionCost(f.root,'ep60').lanes.research_cards.legacy_unmeasured,true)
})
