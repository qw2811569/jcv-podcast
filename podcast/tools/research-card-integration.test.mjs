import { prepareSyntheticCardSources, drawSyntheticCard, signSyntheticCard } from './testlib/research-card-model-fixture.mjs'
import {writeSelectionValidationReport} from './selection-validation.mjs'
import {prepareFridayRelease} from './prepare-friday-release.mjs'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { freezeBoundMethods } from './lib/bound-method-snapshots.mjs'
import { checkCoworkStaged } from './check-cowork-staged.mjs'
import { acquireGuard, releaseGuard } from './cowork-session-guard.mjs'
import { verifyResearchCardCompletion } from './lib/research-card-completion.mjs'
import { promoteAudienceBrief } from './promote-audience-brief.mjs'
import { audienceBriefFromValues, CANONICAL_METHOD_DOCS } from './testlib/audience-brief-fixture.mjs'
import { currentCanonicalRefs, readCanonicalAudienceVersion } from './lib/audience-tone-contract.mjs'
import { productionTick } from './run-podcast-production-tick.mjs'
import { runCardJob } from './run-podcast-card-job.mjs'
const sha=x=>crypto.createHash('sha256').update(x).digest('hex')
import {checkResearchMainlineStrategyState} from './check-research-mainline-strategy.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { researchFridayFixture } from './testlib/research-card-integration-fixture.mjs'
import { buildCoworkBrief, writeCoworkBrief } from './build-cowork-brief.mjs'
import { checkCoworkBrief } from './check-cowork-brief.mjs'

async function exerciseNaturalTick(t,{manual=false,resumeFull=false}={}) {
 const f=researchFridayFixture(t)
 assert.notEqual(checkResearchMainlineStrategyState(f.root,'ep60').ok,false)
 const write=(rel,v)=>{fs.mkdirSync(path.dirname(path.join(f.root,rel)),{recursive:true});fs.writeFileSync(path.join(f.root,rel),typeof v==='string'?v:JSON.stringify(v,null,2)+'\n')}
 for(const [rel,v] of Object.entries(CANONICAL_METHOD_DOCS))write(rel,v)
 const input=prepareSyntheticCardSources(f.root)
 writeSelectionValidationReport({podcastDir:f.root,episodeArg:'ep60',now:new Date('2026-10-02T21:00:00+08:00')})
 const brief=buildCoworkBrief({podcastDir:f.root,episodeArg:'ep60',phase:'research',dailyAnalysis:f.daily})
 writeCoworkBrief({podcastDir:f.root,episodeArg:'ep60',phase:'research',brief})
 assert.equal(checkCoworkBrief({podcastDir:f.root,episodeArg:'ep60',phase:'research'}).ok,true)
 const bound=sha(fs.readFileSync(path.join(f.root,'ep60/cowork/brief.research.json')))
 freezeBoundMethods({podcastDir:f.root,episode:'ep60',briefSha256:bound})
 write('ep60/cowork/source-freeze.json',{schema_version:'podcast-source-freeze/v1',episode:'ep60',brief_research_sha256:bound})
 write('ep60/cowork/staged/research-pack.md',brief.output_contract.required_sections.map(h=>`## ${h}\n\n合成離線研究；證據、反證、驗證點。`).join('\n\n'))
 for(const name of ['event-review-verdicts.json','event-forward-register.json'])write(`ep60/cowork/staged/${name}`,fs.readFileSync(path.join(f.root,'ep60',name),'utf8'))
 const checked=checkCoworkStaged({podcastDir:f.root,episodeArg:'ep60',phase:'research'});assert.equal(checked.ok,true,checked.errors.join('\n'))
 write('ep60/cowork/author-transaction.json',{schema_version:'podcast-author/v1',episode:'ep60',window:'18:30',attempt:1})
 write('data/author-jobs/ep60/fixture-research.log','Offline fixture model: research child completed.\n')
 const writingInputs=[['staged_research_pack','ep60/cowork/staged/research-pack.md'],['event_review_verdicts','ep60/event-review-verdicts.json'],['event_forward_register','ep60/event-forward-register.json']].map(([role,p])=>{const raw=fs.readFileSync(path.join(f.root,p));return {role,path:p,sha256:sha(raw),bytes:raw.length}})
 write('ep60/cowork/brief.writing.json',{episode:'ep60',phase:'writing',required_inputs:writingInputs})
 write('data/author-jobs/ep60/latest.json',{schema_version:'podcast-author/v1',episode:'ep60',phase:'writing',window:'18:30',status:'AUTHOR_CHILD_FAILED',source_sha256:{writing_brief:sha(fs.readFileSync(path.join(f.root,'ep60/cowork/brief.writing.json')))},child:{phase:'writing',group_gone:true,finished_at:'2026-10-02T22:00:00+08:00'},steps:[{label:'author-writing',code:1,group_gone:true,log:'data/author-jobs/ep60/fixture-research.log'}]})
 const guard=acquireGuard({podcastDirArg:f.root,episodeArg:'ep60',actor:'claude-code'})
 const audience=audienceBriefFromValues({episode_label:'EP60',audience_version:readCanonicalAudienceVersion(f.root,60),canonical_refs:currentCanonicalRefs(f.root,60),carousel_scopes:['下週族群風向','每週台股大小事','上週大小事開獎']},{episode:'ep60',checkpoint:'2026-10-08(Thu) 台股收盤驗證點'})
 audience.carousel_scopes=audience.carousel_scopes.map(scope=>scope.scope==='下週族群風向'?scope:{...scope,audience_binding:'override',named_subject:'已發生事件與個股結果',current_conflict:'新聞已發生，股價與獲利未同步',stock_or_financial_payoff:'連回營收與獲利',next_public_checkpoint:'2026-10-08(Thu) 台股收盤對帳'})
 write('ep60/cowork/staged/audience-brief.json',audience)
 const promoted=promoteAudienceBrief({podcastDir:f.root,episodeArg:'ep60',guardToken:guard.token,producers:[{phase:'research',attempt:1,sha256:sha(fs.readFileSync(path.join(f.root,'ep60/cowork/staged/audience-brief.json')))}],trigger:'fixture-research-complete',now:()=>new Date('2026-10-02T21:00:00+08:00')})
 assert.equal(promoted.status,'PROMOTED',JSON.stringify(promoted))
 // The card dispatcher must reconstruct completion from the existing pinned writing ledger.
 assert.equal(fs.existsSync(path.join(f.root,'data/research-card-inputs/ep60/verified.json')),false)
 releaseGuard({podcastDirArg:f.root,episodeArg:'ep60',token:guard.token})
 fs.cpSync(import.meta.dirname,path.join(f.root,'tools'),{recursive:true})
 fs.symlinkSync(path.resolve(import.meta.dirname,'../../node_modules'),path.join(f.root,'node_modules'),'dir')
 const marker=fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json'))
 const legacyFile=path.join(f.root,'data/card-jobs/ep60/latest.json')
 if(!manual && resumeFull!=='automatic')write('data/card-jobs/ep60/latest.json',{status:'LAUNCHER_UNAVAILABLE',attempts:1,model_usage_history:[{attempt:1,label:'claude-card-production',usage_status:'not_started'}]})
 const legacyBytes=manual || resumeFull==='automatic'?null:fs.readFileSync(legacyFile)
 const run=(name,args,env=process.env)=>{const r=spawnSync(process.execPath,[path.join(f.root,'tools',name+'.mjs'),...args],{cwd:f.root,encoding:'utf8',env});return {code:r.status??1,text:r.stdout+r.stderr}}
 let manualMode=false
 const runner=async(file,args,options={})=>{
  const old=process.env.JCV_CARD_WRITER_LEASE;process.env.JCV_CARD_WRITER_LEASE=options.env.JCV_CARD_WRITER_LEASE
  try {
   const script=path.basename(args[0]??''),briefFile=args.at(-1)
   if(script.startsWith('launch-')) {
    const text=fs.readFileSync(briefFile,'utf8'),job=path.join(f.root,'data/research-card-jobs/ep60'),attempt=JSON.parse(fs.readFileSync(path.join(job,'latest.json'))).attempts
    const attest=path.basename(briefFile).includes('release-attestation')
    if(/producer-\d+\.md$/u.test(briefFile)) {
      await drawSyntheticCard(f.root,input,(name,a)=>run(name,a,options.env))
      if(!manual) {
        const concurrent=acquireGuard({podcastDirArg:f.root,episodeArg:'ep60',actor:'claude-code'})
        try {write('ep60/cowork/staged/broadcast-script.md','# 合成：主筆同時補寫稿件，非卡片輸入\n')}
        finally {releaseGuard({podcastDirArg:f.root,episodeArg:'ep60',token:concurrent.token})}
      }
    }
    const provider=script.includes('claude')?'claude':'codex'
    const confirmation=/manual-draft-confirm/u.test(briefFile)
    if(attest)assert.ok(text.includes('data/research-card-jobs/ep60/friday-release.jsonl'))
    const target=confirmation?/若不同意請在 (.+?\.md)/u.exec(text)[1]:attest?path.join(f.root,`ep60/reviews/${provider}-release-attest-${attempt}.md`):path.join(job,`${provider}${path.basename(briefFile).startsWith('claude-final-')?'-final':''}-review-${attempt}.md`)
    signSyntheticCard(f.root,target,text,{attest});
    if(confirmation)fs.appendFileSync(target,`REVIEWER: ${provider==='claude'?'Claude':'Codex'}\n`)
    if(manual&&!manualMode&&provider==='codex')fs.writeFileSync(target,fs.readFileSync(target,'utf8').replace('CARD_REVIEW_VERDICT: ACCEPT','CARD_REVIEW_VERDICT: REJECT')); fs.appendFileSync(options.log,'Offline fixture model call, no live model spend.\n');return {code:0,group_gone:true}
   }
   if(script==='prepare-friday-release.mjs') {
    const result=prepareFridayRelease({podcastDir:f.root,episodeArg:'ep60',mode:'promote',now:new Date('2026-10-03T00:30:00+08:00'),clock:()=>new Date('2026-10-03T00:30:00+08:00'),acceptedPath:args[args.indexOf('--accepted')+1]})
    fs.appendFileSync(options.log,JSON.stringify(result)+'\n');return {code:result.status==='PREPARED'?0:1,error:result.error}
   }
   const r=spawnSync(file,args,{cwd:options.cwd,encoding:'utf8',env:options.env});fs.appendFileSync(options.log,(r.stdout??'')+(r.stderr??''));return {code:r.status??1,error:r.error?.message,group_gone:true}
  }catch(error){fs.appendFileSync(options.log,error.stack+'\n');return {code:1,error:error.message,group_gone:true}}
  finally {if(old===undefined)delete process.env.JCV_CARD_WRITER_LEASE;else process.env.JCV_CARD_WRITER_LEASE=old}
 }
 if(manual){
  for(let i=0;i<2;i++){const rejected=await runCardJob({podcastDir:f.root,workspaceRoot:f.root,now:new Date('2026-10-03T00:30:00+08:00'),diskSpace:()=>({ok:true}),producerBusy:()=>false,runner});assert.equal(rejected.research_lane.status,'REVIEW_REQUIRED',JSON.stringify(rejected.research_lane))}
  manualMode=true
  const job=path.join(f.root,'data/research-card-jobs/ep60')
  for(const who of ['claude','codex'])signSyntheticCard(f.root,path.join(job,`manual-${who}-review.md`),'')
 }
 let tick
 for(let deterministicResume=0;deterministicResume<4;deterministicResume++){
 tick=await productionTick({cards:()=>runCardJob({podcastDir:f.root,workspaceRoot:f.root,now:new Date('2026-10-03T00:30:00+08:00'),diskSpace:()=>({ok:true}),producerBusy:()=>false,runner}),delivery:async()=>({status:'AUTHOR_TRANSACTION_BLOCKED'})})
 if(tick.cards.research_lane.status==='RESEARCH_CARD_SCOPE_VERIFIED')break
 if(tick.cards.research_lane.status!=='RELEASE_BLOCKED')break
 t.diagnostic('A deterministic freeze was blocked; next natural tick resumes the same receipt and paid round.')
 }
 if(tick.cards.research_lane.status!=='RESEARCH_CARD_SCOPE_VERIFIED'){for(const name of fs.readdirSync(path.join(f.root,'data/research-card-jobs/ep60')).filter(n=>n.endsWith('.log')))t.diagnostic(fs.readFileSync(path.join(f.root,'data/research-card-jobs/ep60',name),'utf8'))}
 assert.equal(tick.cards.status,'AUTHOR_TRANSACTION_BLOCKED')
 assert.equal(tick.cards.research_lane.status,'RESEARCH_CARD_SCOPE_VERIFIED',JSON.stringify({status:tick.cards.research_lane.status,error:tick.cards.research_lane.error,steps:tick.cards.research_lane.steps,next_action:tick.cards.research_lane.next_action}))
 assert.deepEqual(fs.readFileSync(path.join(f.root,'ep60/cowork/author-transaction.json')),marker)
 assert.deepEqual(tick.cards.expected_roles.sort(),['friday_carousel','weekly_taiwan_watch','weekly_event_review'].sort())
 assert.equal(tick.cards.sets.filter(s=>s.role!=='friday_carousel').every(s=>s.status==='MISSING'),true)
 assert.equal(fs.existsSync(path.join(f.root,'ep60/draft.md')),false)
 const inspected=await runCardJob({podcastDir:f.root,workspaceRoot:f.root,check:true,runner:async()=>assert.fail('read-only check cannot spend a model')})
 assert.equal(inspected.research_lane.status,'RESEARCH_CARD_SCOPE_VERIFIED',JSON.stringify(inspected.research_lane))
 const stateFile=path.join(f.root,'data/research-card-jobs/ep60/latest.json'),state=JSON.parse(fs.readFileSync(stateFile))
 assert.equal(state.status,'RESEARCH_CARD_SCOPE_VERIFIED');assert.equal(state.attempts,resumeFull==='automatic'?1:2)
 assert.equal(state.model_usage_history.length,manual?8:4);assert.equal(state.model_usage_history.every(h=>h.usage_status!=='not_started'),true)
 if(manual || resumeFull==='automatic')assert.equal(fs.existsSync(legacyFile),false)
 else {
   assert.deepEqual(fs.readFileSync(legacyFile),legacyBytes)
   assert.equal(state.inherited_attempts,1)
   assert.match(fs.readFileSync(path.join(f.root,'ep60/cowork/staged/broadcast-script.md'),'utf8'),/主筆同時補寫/u)
 }
 verifyResearchCardCompletion(f.root,'ep60')
 const draftRaw=path.join(f.root,state.draft_review_paths.find(p=>p.includes('codex'))),originalDraftRaw=fs.readFileSync(draftRaw)
 fs.appendFileSync(draftRaw,'\n')
 const rawDrift=await runCardJob({podcastDir:f.root,workspaceRoot:f.root,check:true,runner:()=>assert.fail('raw review drift cannot spend')})
 assert.notEqual(rawDrift.research_lane.status,'RESEARCH_CARD_SCOPE_VERIFIED','raw draft review is part of the accepted release, even when final pixels remain identical')
 fs.writeFileSync(draftRaw,originalDraftRaw)
 const before=fs.readFileSync(stateFile)
 const repeat=await runCardJob({podcastDir:f.root,workspaceRoot:f.root,now:new Date('2026-10-03T00:35:00+08:00'),runner:async(file,args,opts)=>{assert.equal(file,process.execPath,'verified scope must not redraw');const r=spawnSync(file,args,{cwd:opts.cwd,encoding:'utf8',env:opts.env});fs.appendFileSync(opts.log,(r.stdout??'')+(r.stderr??''));return {code:r.status??1}}})
 assert.equal(repeat.research_lane.status,'RESEARCH_CARD_SCOPE_VERIFIED',JSON.stringify({status:repeat.research_lane.status,input_errors:repeat.research_lane.input_errors,next_action:repeat.research_lane.next_action,error:repeat.research_lane.error}))
 assert.equal(JSON.parse(fs.readFileSync(stateFile)).model_usage_history.length,manual?8:4)
 if(resumeFull){if(process.env.R3_SCOPE_SAVE)fs.cpSync(f.root,process.env.R3_SCOPE_SAVE,{recursive:true});const {exerciseFullContinuation}=await import('./testlib/research-card-full-fixture.mjs');try{await exerciseFullContinuation(t,f.root,{spent:resumeFull!=='automatic'})}finally{if(process.env.R3_FIXTURE_SAVE)fs.cpSync(f.root,process.env.R3_FIXTURE_SAVE,{recursive:true})}}
 t.diagnostic(resumeFull ? 'PASS: exact adopted manuscript evidence → full three-role continuation; two-round ceiling, unchanged research originals and real gates; offline fixture only.' : 'PASS: isolated natural productionTick → existing card runner → real renderer/producer/source/process/visual/browser QA/forecast; offline model signatures and unknown pricing; full three-role result remains author-blocked.')


}


test('research-card natural tick consumes real frozen sources and all real checkers',t=>exerciseNaturalTick(t))
test('research-card manual repair preserves two rounds and confirms both models before the real producer and gates',t=>exerciseNaturalTick(t,{manual:true}))

test('research success then real manuscript adoption resumes original full lane without a third paid round',t=>exerciseNaturalTick(t,{resumeFull:true}))

test('research scope consumes round one and adopted full lane uses only remaining round two',t=>exerciseNaturalTick(t,{resumeFull:'automatic'}))
