import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { bindResearchCardOwner, resolveFridayCardLifecycle, researchCardPopulation } from './research-card-lane.mjs'
const fixture = t => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-lane-')); t.after(() => fs.rmSync(root,{recursive:true,force:true})); const write = (p,v) => {fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true}); fs.writeFileSync(path.join(root,p),JSON.stringify(v))}; return {root,write} }
test('fixed resolver defaults to legacy and binds only the fixed research role; waits do not spend budget', t => {
 const {root,write}=fixture(t); write('data/card-jobs/ep64/latest.json',{status:'WAITING_CARD_INPUT',attempts:0,model_usage_history:[]}); const old=fs.readFileSync(path.join(root,'data/card-jobs/ep64/latest.json'))
 assert.equal(resolveFridayCardLifecycle(root,'ep64').directory,'data/card-jobs/ep64')
 const r=bindResearchCardOwner(root,'ep64'); assert.equal(r.directory,'data/research-card-jobs/ep64'); assert.equal(resolveFridayCardLifecycle(root,'ep64').receipt,`${r.directory}/friday-release.jsonl`); assert.deepEqual(fs.readFileSync(path.join(root,'data/card-jobs/ep64/latest.json')),old)
 assert.throws(()=>resolveFridayCardLifecycle(root,'../ep64'),/EPISODE/)
 write('data/research-card-jobs/ep64/owner.json',{schema_version:'research-card-owner/v1',episode:'ep64',role:'weekly_event_review',lane:'research-card'}); assert.throws(()=>resolveFridayCardLifecycle(root,'ep64'),/OWNER/)
})
test('no fresh budget for spent, unknown or published lifecycle; no fallback for orphan state or dual release', t=>{
 for(const state of [{attempts:1},{attempts:0,model_usage_history:[{usage_status:'recorded'}]},{attempts:0,active_child:{pgid:1}},{attempts:0,status:'CARDS_VERIFIED'}]){const f=fixture(t);f.write('data/card-jobs/ep64/latest.json',state);assert.throws(()=>bindResearchCardOwner(f.root,'ep64'),/LEGACY|BUSY/)}
 const f=fixture(t); f.write('ep64/published-calls.json',{}); assert.throws(()=>bindResearchCardOwner(f.root,'ep64'),/PUBLISHED|LEGACY/)
 const g=fixture(t);g.write('data/research-card-jobs/ep64/latest.json',{});assert.throws(()=>resolveFridayCardLifecycle(g.root,'ep64'),/OWNER/)
 const h=fixture(t);bindResearchCardOwner(h.root,'ep64');h.write('data/card-jobs/ep64/friday-release.jsonl',{});assert.throws(()=>resolveFridayCardLifecycle(h.root,'ep64'),/OWNER/)
})
test('scope population rejects absent, unknown or forged ownership', t=>{ const f=fixture(t); assert.throws(()=>researchCardPopulation(f.root,'ep64','unknown_role'),/ROLE/);assert.throws(()=>researchCardPopulation(f.root,'ep64','friday_carousel'),/OWNER/) })
test('writer capability serializes independent calls, permits only the issued nested lease, and retains a live orphan', async t => {
 const { withCardWriter } = await import('./card-writer-lease.mjs'); const f=fixture(t)
 let release; const held=withCardWriter(f.root,'ep64',async lease=>{ assert.equal((await withCardWriter(f.root,'ep64',()=>assert.fail('busy'))).status,'WORKER_BUSY'); assert.equal((await withCardWriter(f.root,'ep64',()=>42,{lease})).value,42); await new Promise(r=>release=r) })
 while(!release)await new Promise(r=>setImmediate(r));release();await held
 assert.equal((await withCardWriter(f.root,'ep64',()=>43)).value,43)
})
test('author boundary requires exact research completion, never a boolean transaction exemption', async t=>{
 const { verifyResearchCardCompletion } = await import('./research-card-completion.mjs');const f=fixture(t)
 f.write('ep64/cowork/author-transaction.json',{scope:'writing'});f.write('ep64/cowork/staged/research-pack.md',{})
 assert.throws(()=>verifyResearchCardCompletion(f.root,'ep64'),/RESEARCH_COMPLETION/)
 f.write('data/research-card-inputs/ep64/verified.json',{verified:true,author_bypass:true})
 assert.throws(()=>verifyResearchCardCompletion(f.root,'ep64'),/RESEARCH_COMPLETION/)
})
test('a failed writing call proves exact previously consumed research through its pinned writing brief, without a new author hook',async t=>{
 const {authorWritingResearchProof}=await import('./research-card-completion.mjs');const f=fixture(t);const hash=x=>__hash(x)
 function __hash(x){return cryptoModule.createHash('sha256').update(x).digest('hex')}
 const cryptoModule=await import('node:crypto')
 const refs=[['staged_research_pack','ep64/cowork/staged/research-pack.md'],['event_review_verdicts','ep64/event-review-verdicts.json'],['event_forward_register','ep64/event-forward-register.json']].map(([role,p])=>{f.write(p,{fixture:role});if(role!=='staged_research_pack')f.write(p.replace('ep64/','ep64/cowork/staged/'),{fixture:role});const raw=fs.readFileSync(path.join(f.root,p));return {role,path:p,sha256:hash(raw),bytes:raw.length}})
 f.write('ep64/cowork/brief.writing.json',{episode:'ep64',phase:'writing',required_inputs:refs});f.write('data/author-jobs/ep64/writing.log',{offline:'fixture'})
 const state={schema_version:'podcast-author/v1',episode:'ep64',phase:'writing',status:'AUTHOR_CHILD_FAILED',source_sha256:{writing_brief:hash(fs.readFileSync(path.join(f.root,'ep64/cowork/brief.writing.json')))},child:{phase:'writing',group_gone:true,finished_at:'2026-10-16T20:00:00+08:00'},steps:[{label:'author-writing',code:1,group_gone:true,log:'data/author-jobs/ep64/writing.log'}]}
 f.write('data/author-jobs/ep64/latest.json',state);assert.equal(authorWritingResearchProof(f.root,'ep64').research_sha256,refs[0].sha256)
 f.write('ep64/cowork/staged/research-pack.md',{tampered:true});assert.throws(()=>authorWritingResearchProof(f.root,'ep64'),/RESEARCH_COMPLETION/)
})

test('companion inspect resolves fixed receipt paths without creating an owner or files', async t=>{
 const {resolveFridayCompanionLifecycle}=await import('./research-card-lane.mjs')
 const f=fixture(t)
 const source=path.resolve(import.meta.dirname,'../episode-types.json')
 f.write('tools/episode-types.json',JSON.parse(fs.readFileSync(source)))
 f.write('episode-registry.json',{schema_version:1,active_episode:'ep66',episodes:{ep66:{episode:66,air_date:'2026-10-23',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep64',exception:null}}})
 const result=resolveFridayCompanionLifecycle(f.root,'ep66','weekly_event_review')
 assert.equal(result.owner,null)
 assert.equal(result.gate_receipts.process,'data/friday-card-scopes/ep66/weekly_event_review/card-process-receipt.json')
 assert.equal(fs.existsSync(path.join(f.root,'data')),false)
})
