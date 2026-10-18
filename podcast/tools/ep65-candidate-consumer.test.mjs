import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
const api = await import('./ep65-candidate-consumer.mjs').catch(e => { if(e.code==='ERR_MODULE_NOT_FOUND') return {}; throw e })
const sha=b=>createHash('sha256').update(b).digest('hex')
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'ep65-adoption-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const write=(rel,b)=>{const p=path.join(root,rel);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,b);return p}
 write('episode-registry.json',JSON.stringify({active_episode:'ep65',episodes:{ep65:{episode:65,air_date:'2026-10-21',slot_type:'wed',status:'planned'}}}))
 write('ep65/draft.md','old draft');write('ep65/title-and-description.md','old title');write('ep65/cowork/review.md','original A review')
 write('ep64/recording-binding.json','protected EP64');write('ep65/owner-note.md','owner data')
 const workspace=path.join(root,'data/ep65-flow/sandboxes/B');fs.mkdirSync(workspace,{recursive:true})
 for(const [name,b] of [['draft.md','selected B'],['title-and-description.md','selected title']])write(`data/ep65-flow/sandboxes/B/ep65/${name}`,b)
 return {root,workspace,write}
}
test('D3 actual adoptDelivery transaction preserves backups and exact pre-SHA, then rollback restores originals',async t=>{
 assert.equal(typeof api.adoptCandidateTransaction,'function')
 const f=fixture(t)
 const files=['ep65/draft.md','ep65/title-and-description.md']
 const plan=api.planCandidateAdoption({...f,files,subjectSha:sha('B'),packageSha:sha('package'),selectionSha:sha('owner nonce')})
 let verified=0
 const receipt=await api.adoptCandidateTransaction({...f,plan,expectedPlanSha:api.planSha(plan),authorize:()=>{verified++},check:()=>({status:'READY',exitCode:0,scope:'SYNTHETIC_CHECK_INJECTION'})})
 assert.equal(receipt.status,'ADOPTED');assert.ok(verified>=2)
 const current=JSON.parse(fs.readFileSync(path.join(f.root,'data/ep65-flow/adoption-current.json')))
 assert.equal(current.status,'ADOPTED');assert.equal(current.receiptSha,receipt.receiptSha)
 assert.equal(fs.readFileSync(path.join(f.root,'ep65/draft.md'),'utf8'),'selected B')
 assert.equal(fs.readFileSync(path.join(f.root,receipt.directory,'backup/ep65/draft.md'),'utf8'),'old draft')
 const rolled=await api.rollbackCandidateAdoption({root:f.root,receiptDirectory:receipt.directory,expectedReceiptSha:receipt.receiptSha})
 assert.equal(rolled.status,'ROLLED_BACK');assert.equal(fs.readFileSync(path.join(f.root,'ep65/draft.md'),'utf8'),'old draft')
 assert.equal(fs.readFileSync(path.join(f.root,'ep64/recording-binding.json'),'utf8'),'protected EP64')
 assert.equal(fs.readFileSync(path.join(f.root,'ep65/owner-note.md'),'utf8'),'owner data')
})
test('R2 rollback撤銷同bytes的採用權威與舊confirm快取，不把歷史receipt當目前狀態',async t=>{
 const f=fixture(t),files=['ep65/draft.md','ep65/title-and-description.md']
 f.write('data/ep65-flow/sandboxes/B/ep65/draft.md','old draft')
 f.write('data/ep65-flow/sandboxes/B/ep65/title-and-description.md','old title')
 const plan=api.planCandidateAdoption({...f,files,subjectSha:sha('same-byte-A'),packageSha:sha('package'),selectionSha:sha('owner nonce')})
 const r=await api.adoptCandidateTransaction({...f,plan,expectedPlanSha:api.planSha(plan),authorize:()=>{},check:()=>({status:'READY',exitCode:0})})
 f.write('data/ep65-flow/adoption-current.json',JSON.stringify(r))
 f.write('data/ep65-flow/state.json',JSON.stringify({schema:'ep65-flow-state/1',packageSha:plan.packageSha,selection:{contentSha:plan.subjectSha},proposals:{old:{used:true}},replay:{confirmed:{result:{selection:{},adoption:r}},readonlyCheck:{result:{checks:{status:'BLOCKED'}}}}}))
 await api.rollbackCandidateAdoption({root:f.root,receiptDirectory:r.directory,expectedReceiptSha:r.receiptSha})
 assert.equal(fs.readFileSync(path.join(f.root,'ep65/draft.md'),'utf8'),'old draft')
 const current=JSON.parse(fs.readFileSync(path.join(f.root,'data/ep65-flow/adoption-current.json')))
 assert.equal(current.status,'ROLLED_BACK')
 const state=JSON.parse(fs.readFileSync(path.join(f.root,'data/ep65-flow/state.json')))
 assert.equal(state.selection,null);assert.deepEqual(state.proposals,{})
 assert.equal(state.replay.confirmed,undefined);assert.ok(state.replay.readonlyCheck)
 assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,r.directory,'receipt.json'))).status,'ADOPTED','原始採用歷史不覆寫')
})
test('R2 rollback不撤銷後續不同採用收據，即使稿件bytes相同',async t=>{
 const f=fixture(t),plan=api.planCandidateAdoption({...f,files:['ep65/draft.md','ep65/title-and-description.md'],subjectSha:sha('B'),packageSha:sha('package'),selectionSha:sha('owner nonce')})
 const r=await api.adoptCandidateTransaction({...f,plan,expectedPlanSha:api.planSha(plan),authorize:()=>{},check:()=>({status:'READY',exitCode:0})})
 f.write('data/ep65-flow/adoption-current.json',JSON.stringify({...r,receiptSha:sha('later owner adoption')}))
 await assert.rejects(api.rollbackCandidateAdoption({root:f.root,receiptDirectory:r.directory,expectedReceiptSha:r.receiptSha}),/ROLLBACK_NOT_CURRENT_ADOPTION/)
 assert.equal(fs.readFileSync(path.join(f.root,'ep65/draft.md'),'utf8'),'selected B')
})
test('R2 current pointer寫入失敗且復原也失敗時保留writer guard',async t=>{
 const f=fixture(t),plan=api.planCandidateAdoption({...f,files:['ep65/draft.md','ep65/title-and-description.md'],subjectSha:sha('B'),packageSha:sha('package'),selectionSha:sha('owner nonce')})
 const rename=fs.renameSync;let pointerFailed=false
 t.mock.method(fs,'renameSync',(from,to)=>{
  if(to===path.join(f.root,'data/ep65-flow/adoption-current.json') && JSON.parse(fs.readFileSync(from)).status==='ADOPTED'){
   pointerFailed=true;throw Error('SYNTHETIC_POINTER_WRITE_FAILURE')
  }
  if(pointerFailed && to===path.join(f.root,'ep65/draft.md'))throw Error('SYNTHETIC_RESTORE_FAILURE')
  return rename(from,to)
 })
 await assert.rejects(api.adoptCandidateTransaction({...f,plan,expectedPlanSha:api.planSha(plan),authorize:()=>{},check:()=>({status:'READY',exitCode:0})}),/SYNTHETIC_POINTER_WRITE_FAILURE/)
 assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,'data/ep65-flow/adoption-current.json'))).status,'RECOVERY_REQUIRED')
 assert.equal(fs.existsSync(path.join(f.root,'ep65/cowork/.session-lock')),true)
})
test('D3 real complete recording gate rejects synthetic unreviewed B and transaction restores all canonical bytes',async t=>{
 assert.equal(typeof api.adoptCandidateTransaction,'function')
 const f=fixture(t),files=['ep65/draft.md','ep65/title-and-description.md']
 const plan=api.planCandidateAdoption({...f,files,subjectSha:sha('B'),packageSha:sha('package'),selectionSha:sha('owner nonce')})
 const r=await api.adoptCandidateTransaction({...f,plan,expectedPlanSha:api.planSha(plan),authorize:()=>{}})
 assert.equal(r.status,'ROLLED_BACK');assert.equal(r.gate.status,'BLOCKED')
 assert.equal(fs.readFileSync(path.join(f.root,'ep65/draft.md'),'utf8'),'old draft')
 assert.equal(fs.existsSync(path.join(f.root,'data/.production-tick.lock')),false)
 assert.equal(fs.existsSync(path.join(f.root,'ep65/cowork/.session-lock')),false)
})
test('D3 pre-SHA drift, unknown path, protected facts, external lock, recorded state all prevent adoption',async t=>{
 assert.equal(typeof api.adoptCandidateTransaction,'function')
 const f=fixture(t),files=['ep65/draft.md','ep65/title-and-description.md']
 const args={...f,files,subjectSha:sha('B'),packageSha:sha('package'),selectionSha:sha('owner nonce')}
 assert.throws(()=>api.planCandidateAdoption({...args,files:['ep64/draft.md']}),/ALLOWLIST/)
 const plan=api.planCandidateAdoption(args)
 f.write('ep65/draft.md','owner edit')
 await assert.rejects(api.adoptCandidateTransaction({...f,plan,expectedPlanSha:api.planSha(plan),authorize:()=>{}}),/PRECONDITION/)
 assert.equal(fs.readFileSync(path.join(f.root,'ep65/draft.md'),'utf8'),'owner edit')
 f.write('ep65/draft.md','old draft');f.write('data/.production-tick.lock','external writer')
 await assert.rejects(api.adoptCandidateTransaction({...f,plan,expectedPlanSha:api.planSha(plan),authorize:()=>{}}),/PRODUCTION_LOCK/)
 assert.equal(fs.readFileSync(path.join(f.root,'data/.production-tick.lock'),'utf8'),'external writer')
 fs.unlinkSync(path.join(f.root,'data/.production-tick.lock'));f.write('ep65/recording-binding.json','recorded')
 await assert.rejects(api.adoptCandidateTransaction({...f,plan,expectedPlanSha:api.planSha(plan),authorize:()=>{}}),/RECORDED/)
})
test('D3 rollback refuses to overwrite later owner edits',async t=>{
 assert.equal(typeof api.adoptCandidateTransaction,'function')
 const f=fixture(t),plan=api.planCandidateAdoption({...f,files:['ep65/draft.md','ep65/title-and-description.md'],subjectSha:sha('B'),packageSha:sha('package'),selectionSha:sha('owner nonce')})
 const r=await api.adoptCandidateTransaction({...f,plan,expectedPlanSha:api.planSha(plan),authorize:()=>{},check:()=>({status:'READY',exitCode:0})})
 f.write('ep65/draft.md','later owner edit')
 await assert.rejects(api.rollbackCandidateAdoption({root:f.root,receiptDirectory:r.directory,expectedReceiptSha:r.receiptSha}),/ROLLBACK_DRIFT/)
 assert.equal(fs.readFileSync(path.join(f.root,'ep65/draft.md'),'utf8'),'later owner edit')
})
test('D3 rollback validates every backup before restoring any file',async t=>{
 const f=fixture(t),plan=api.planCandidateAdoption({...f,files:['ep65/draft.md','ep65/title-and-description.md'],subjectSha:sha('B'),packageSha:sha('package'),selectionSha:sha('owner nonce')})
 const r=await api.adoptCandidateTransaction({...f,plan,expectedPlanSha:api.planSha(plan),authorize:()=>{},check:()=>({status:'READY',exitCode:0})})
 f.write(`${r.directory}/backup/ep65/title-and-description.md`,'corrupted backup')
 await assert.rejects(api.rollbackCandidateAdoption({root:f.root,receiptDirectory:r.directory,expectedReceiptSha:r.receiptSha}),/BACKUP_SHA/)
 assert.equal(fs.readFileSync(path.join(f.root,'ep65/draft.md'),'utf8'),'selected B')
 assert.equal(JSON.parse(fs.readFileSync(path.join(f.root,'data/ep65-flow/adoption-current.json'))).status,'RECOVERY_REQUIRED')
 assert.equal(fs.existsSync(path.join(f.root,'ep65/cowork/.session-lock')),true)
})
test('D3 explicit pre-arm holds automatic delivery without fake frozen config and preserves recorded stop',t=>{
 assert.equal(typeof api.armEp65Comparison,'function')
 const f=fixture(t)
 const result=api.armEp65Comparison({root:f.root,ownerReference:'synthetic-owner-reference',writerHostname:os.hostname()})
 assert.equal(result.status,'EP65_COMPARISON_ARMED')
 assert.equal(fs.existsSync(path.join(f.root,'data/ep65-flow/config.json')),false)
 const wait=api.inspectEp65ComparisonIntent({podcastDir:f.root,episode:'ep65'})
 assert.equal(wait.status,'WAITING_EP65_COMPARISON');assert.equal(wait.model_calls,0)
 assert.equal(api.inspectEp65ComparisonIntent({podcastDir:f.root,episode:'ep64'}),null)
 f.write('ep65/cowork/recording-completed.json','real protected marker')
 assert.equal(api.inspectEp65ComparisonIntent({podcastDir:f.root,episode:'ep65'}).status,'RECORDED_PROTECTED')
 assert.equal(fs.readFileSync(path.join(f.root,'ep65/cowork/recording-completed.json'),'utf8'),'real protected marker')
})
test('D3 actual Wednesday renderer -> PNG preview and thumb retain frozen ranks and explicit focus',async t=>{
 assert.equal(typeof api.renderCandidateSectorPreview,'function')
 const root=fs.mkdtempSync(path.join(import.meta.dirname,'../review/claude-app-skills-pilot-2026-10-16/ep65-d3-render-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const workspace=path.join(root,'data/ep65-flow/sandboxes/B');fs.mkdirSync(path.join(workspace,'ep65'),{recursive:true})
 const rows=Array.from({length:10},(_,i)=>({security:{stock_id:`T${1000+i}`,name:`測試${i}`,market:'twse',official_industry_name:'測試分類'},measures:{eligible:true,published_return_pct:i<3?i-3:i+1},memberships:{leader_topic_id:'synthetic',leader_topic_label:'測試'}}))
 const ranked=[...rows].sort((a,b)=>b.measures.published_return_pct-a.measures.published_return_pct)
 const board={schema_version:'sector-board/v1',episode:65,window:{baseline_date:'2026-10-15',as_of:'2026-10-16',session_dates:['2026-10-16']},rows,board:{strong_row_ids:ranked.slice(0,7).map(r=>r.security.stock_id),weak_row_ids:ranked.slice(-3).map(r=>r.security.stock_id),leader_topic_ids:['synthetic'],leader_topic_labels:['測試'],claims:[{text:'合成測試來源'}],display_precision:2}}
 const brief={schema_version:'audience-brief/v1',episode:'EP65',carousel_scopes:[]}
 const boardBytes=Buffer.from(JSON.stringify(board))
 fs.writeFileSync(path.join(workspace,'ep65/sector-board.json'),boardBytes)
 fs.writeFileSync(path.join(workspace,'ep65/audience-brief.json'),JSON.stringify(brief))
 const symbols=[board.board.strong_row_ids[0]]
 const result=await api.renderCandidateSectorPreview({root,workspace,contentSha:sha('synthetic-B'),symbols,authorize:()=>{}})
 assert.equal(result.status,'PREVIEW_UNREVIEWED');assert.equal(result.recordingReady,false)
 for(const [name,size] of [['original.png',1080],['thumb.png',240]]){
  const b=fs.readFileSync(path.join(root,result.directory,name));assert.equal(b.readUInt32BE(16),size);assert.equal(b.readUInt32BE(20),size)
 }
 assert.deepEqual(result.focusSymbols,symbols);assert.deepEqual(fs.readFileSync(path.join(workspace,'ep65/sector-board.json')),boardBytes)
 const proof=JSON.parse(fs.readFileSync(path.join(root,result.directory,'projection.json')))
 assert.ok(proof.producerExit===0);assert.equal(proof.sourceSha,sha(boardBytes));assert.deepEqual(proof.originalRows,proof.finalRows)
})

test('D3 real automatic delivery caller intercepts pre-arm before paid models, guard, adoption or Notion; check stays read-only',async t=>{
 const f=fixture(t)
 f.write('tools/episode-types.json',fs.readFileSync(path.join(import.meta.dirname,'episode-types.json')))
 f.write('episode-registry.json',JSON.stringify({schema_version:1,active_episode:'ep65',episodes:{ep65:{episode:65,air_date:'2026-10-21',weekday:'wed',slot_type:'wed',status:'planned',previous_published_episode:'ep63',exception:null}}}))
 api.armEp65Comparison({root:f.root,ownerReference:'synthetic-owner-intent',writerHostname:os.hostname()})
 const {runDeliveryJob}=await import('./run-podcast-delivery-job.mjs')
 const opts={podcastDir:f.root,workspaceRoot:f.root,now:new Date('2026-10-21T17:00:00+08:00'),inspect:()=>({state:'SELF_REVIEWED_DRAFT'}),runner:()=>{throw Error('UNEXPECTED_MODEL_OR_COMMAND')},acquire:()=>{throw Error('UNEXPECTED_WRITER_GUARD')},notionClient:()=>{throw Error('UNEXPECTED_NOTION')}}
 const result=await runDeliveryJob(opts)
 assert.equal(result.status,'WAITING_EP65_COMPARISON');assert.equal(result.model_calls,0)
 assert.equal(fs.existsSync(path.join(f.root,'data/delivery-jobs/ep65/latest.json')),false)
 const state=fs.readFileSync(path.join(f.root,'data/ep65-flow/prearm.json'))
 const checked=await runDeliveryJob({...opts,check:true})
 assert.equal(checked.status,'WAITING_EP65_COMPARISON');assert.deepEqual(fs.readFileSync(path.join(f.root,'data/ep65-flow/prearm.json')),state)
 f.write('ep65/recording-binding.json','protected')
 const stop=await runDeliveryJob({...opts,check:true});assert.equal(stop.status,'RECORDED_PROTECTED')
})
