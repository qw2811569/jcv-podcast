import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { initializeFlow, registerCandidate, candidateSubject, snapshot, treeDigest, handleRequest, captureAuthor, main as flowMain } from './ep65-flow.mjs'
import { armEp65Comparison } from './ep65-candidate-consumer.mjs'
import { runDeliveryJob, deliverySubject, inspectDeliveryEvidence } from './run-podcast-delivery-job.mjs'
import { checkRecordingReady } from './check-recording-ready.mjs'
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const put = (r,p,v) => { const f=path.join(r,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,typeof v==='string'||Buffer.isBuffer(v)?v:JSON.stringify(v));return f }
const read = p => JSON.parse(fs.readFileSync(p,'utf8'))
const NOW = new Date('2026-10-21T17:00:00+08:00') // Synthetic trusted tick clock; never native time override.
function fixture(t, { local = false, fence = false } = {}) {
 const root=fs.mkdtempSync(local ? path.join(import.meta.dirname,'../review/claude-app-skills-pilot-2026-10-16/ep65-e2-render-fixture-') : path.join(os.tmpdir(),'ep65-review-synthetic-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const script='# EP.65｜合成測試\n## 第一段｜大盤週報＋本週族群榜\n合成市場觀察。\n## 第二段｜追蹤清單中場問責＋本集主題\n合成比較。\n## 第三段｜持倉動作\n合成持倉。'
 const title='## 推薦標題\nEP.65｜合成測試\n## 節目描述\n合成測試並非真內容驗收。'
 const registry={schema_version:1,active_episode:'ep65',episodes:{ep65:{episode:65,air_date:'2026-10-21',weekday:'wed',slot_type:'wed',status:'in_production',previous_published_episode:'ep64',exception:null}}}
 const code=`import importlib.util,json,sys\nfrom pathlib import Path\np=Path(sys.argv[1]);root=Path(sys.argv[2])\ns=importlib.util.spec_from_file_location('f',p/'ep65-package-proof.test.py');f=importlib.util.module_from_spec(s);s.loader.exec_module(f)\ndoc,pin=f.build_run(root,methods={})\ndoc=json.loads((root/'native.json').read_bytes())\nsources={r['path']:(root/'sources'/r['path']).read_bytes() for r in doc['files']}\nsources['episode-registry.json']=sys.argv[3].encode()\nroles={'cowork_workflow':'cowork-workflow.md','editorial_method':'editorial-method.md','voice_profile':'voice-profile-奎叔.md','voice_lexicon':'voice-lexicon-奎叔.md'}\ninputs=[];required=[]\nfor role,name in roles.items():\n b=('SYNTHETIC METHOD '+role).encode();loc='ep65/cowork/method-snapshots/'+f.sha(b)+'.bin';sources[loc]=b\n inputs.append(dict(role=role,source_path=name,snapshot_path=loc,sha256=f.sha(b),bytes=len(b)))\n required.append(dict(role=role,path=name,sha256=f.sha(b),bytes=len(b),producer_lane='none'))\nfor phase in ['research','writing']:\n b=json.loads(sources['ep65/cowork/brief.'+phase+'.json']);b['required_inputs']=[*required,*[i for i in b['required_inputs'] if i.get('role')=='research_pack']];sources['ep65/cowork/brief.'+phase+'.json']=f.raw(b)\nsources['ep65/sector-board.json']=f.raw({'schema_version':'sector-board/v1','episode':65,'window':{'baseline_date':'2026-10-15','as_of':'2026-10-16','session_dates':['2026-10-16']},'rows':[{'security':{'stock_id':str(i),'name':'測試'+str(i),'market':'twse','official_industry_name':'合成分類'},'memberships':{'leader_topic_id':'synthetic','leader_topic_label':'測試'},'measures':{'eligible':True,'published_return_pct':float(i-1003)}} for i in range(1000,1010)],'board':{'strong_row_ids':[str(i) for i in range(1009,1002,-1)],'weak_row_ids':['1002','1001','1000'],'leader_topic_ids':['synthetic'],'claims':[{'text':'合成來源，非真行情'}],'display_precision':2}})\nsources['ep65/cowork/source-freeze.json']=f.raw(dict(schema_version='podcast-source-freeze/v1',episode='ep65',air_date='2026-10-21',brief_research_sha256=f.sha(sources['ep65/cowork/brief.research.json'])))\nsources['ep65/cowork/method-snapshots/manifest.json']=f.raw(dict(schema_version='podcast-bound-method-snapshots/v1',episode='ep65',brief_sha256=f.sha(sources['ep65/cowork/brief.research.json']),inputs=inputs))\ndoc['files']=[]\nfor loc,b in sorted(sources.items()):\n target=root/'sources'/loc;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(b)\n doc['files'].append(dict(path=loc,source_path=next((x['source_path'] for x in inputs if x['snapshot_path']==loc),loc),sha256=f.sha(b),bytes=len(b)))\nprint(f.seal_run(root,doc)[1])`
 const built=spawnSync('python3',['-c',code,import.meta.dirname,path.join(root,'package'),JSON.stringify(registry)],{encoding:'utf8',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}})
 assert.equal(built.status,0,built.stderr);const packageSha=built.stdout.trim()
 put(root,'episode-registry.json',registry);put(root,'tools/episode-types.json',fs.readFileSync(path.join(import.meta.dirname,'episode-types.json')))
 initializeFlow({root,packageDirectory:path.join(root,'package'),expectedPackageSha:packageSha,expectedSkillSha:sha('skill'),gateRoots:Object.fromEntries(['A','B'].map(a=>[a,path.join(root,'data/ep65-flow/sandboxes',a)]))})
 const self={schema_version:'cowork-self-review/1',episode:'ep65',reviewed_at:'2026-10-21T08:00:00Z',sources:Object.fromEntries([['research',fs.readFileSync(path.join(root,'package/sources/ep65/cowork/staged/research-pack.md'))],['script',script],['title',title]].map(([k,v])=>[k,{sha256:sha(v)}])),answers:Object.fromEntries(['promise','sequence','listener','delivery'].map(k=>[k,{answer:'SYNTHETIC authored answer',anchor:'合成市場觀察。'}])),lessons:{applied:[],next_check:'SYNTHETIC no lessons'},blocking_findings:[]}
 const values={'broadcast-script.md':script,'candidate-review.md':fence ? '```cowork-self-review\n'+JSON.stringify(self)+'\n```' : JSON.stringify(self),'title-and-description.md':title}
 const files=Object.entries(values).map(([p,b])=>{put(root,'intake/'+p,b);return{path:p,bytes:Buffer.byteLength(b),sha256:sha(b)}}).sort((a,b)=>a.path<b.path?-1:1)
 const m={schema:'jcv-ep65-app-intake/1',episode:'ep65',candidate:'B',revision:0,package_sha256:packageSha,skill_zip_sha256:sha('skill'),parent_subject_sha256:null,files,provenance:'SYNTHETIC_TEST_ONLY_NOT_LIVE'}
 const submission=JSON.stringify({...m,schema:'jcv-ep65-app-submission/1',author_platform:'Claude app'});put(root,'intake/submission.json',submission)
 Object.assign(m,{submission_sha256:sha(submission),status:'RECEIVED_UNREVIEWED',recording_ready:false,publication_allowed:false});m.subject_sha256=candidateSubject(m)
 registerCandidate({root,manifestPath:put(root,'intake/manifest.json',m)})
 armEp65Comparison({root,ownerReference:'SYNTHETIC_OWNER_NOT_NATIVE',writerHostname:os.hostname()})
 const activity={models:[],gates:[],external:0,reject:false,fail:false}
 const sandbox=path.join(root,'data/ep65-flow/sandboxes/B')
 const runner=async(file,args,options)=>{
  if(file!=='/bin/bash') { activity.gates.push(args);if(activity.gateSuccess)return{code:0};const r=checkRecordingReady({podcastDir:args.at(-1),episodeArg:'ep65'});fs.appendFileSync(options.log,JSON.stringify(r)+'\n');return{code:r.exitCode} }
  const sandbox=path.resolve(path.dirname(args.at(-1)),'../../..')
  assert.ok(args[0].endsWith('launch-claude.sh')||args[0].endsWith('launch-codex.sh'));assert.equal(args[1],'--local')
  const brief=path.basename(args.at(-1));activity.models.push(brief)
  if(activity.fail)return {code:124}
  const job='data/delivery-jobs/ep65', state=read(path.join(sandbox,job,'latest.json')),n=state.attempts,round=state.rounds.at(-1)
  const prompt=fs.readFileSync(args.at(-1),'utf8'), echo={}
  for(const k of ['snapshot_sha256','review_scope_sha256']) {const v=new RegExp('"'+k+'":"([a-f0-9]{64})"','u').exec(prompt)?.[1];if(v)echo[k]=v}
  if(brief===`claude-${n}.md`)put(sandbox,`${job}/claude-review-${n}.md`,'SYNTHETIC runner Claude memo only')
  if(brief===`codex-${n}.md`) {
   for(const p of ['research-claude.md','research-codex.md','editorial-debate.md','editorial-thesis.md','audience-brief.json','rundown.md','script-focus-contract.json'])put(sandbox,`${job}/proposal-${n}/${p}`,p==='research-claude.md'?'SYNTHETIC runner Claude memo only':p==='audience-brief.json'?JSON.stringify({schema_version:'audience-brief/v1',episode:'EP65',carousel_scopes:[]}):`SYNTHETIC ${p}`)
  }
  if(brief.startsWith('codex-')||brief.startsWith('confirm-')) {
   const ledger=path.join(sandbox,round.voice_candidates.path), v=read(ledger)
   put(sandbox,`${job}/${brief.startsWith('codex-')?'codex-review':'claude-final'}-${n}.json`,{verdict:activity.reject?'REJECT':'ACCEPT',subject_sha256:deliverySubject(sandbox,'ep65',n),issues:activity.reject?['SYNTHETIC revise manuscript via owner/app r1']:[],reason:'SYNTHETIC model runner only, not a native content acceptance or actual model signature. '.repeat(2),...echo,voice_defense_audit:{script_sha256:sha(fs.readFileSync(path.join(sandbox,round.dir,'snapshot/broadcast-script.md'))),candidates_sha256:sha(fs.readFileSync(ledger)),dispositions:Object.fromEntries(v.candidates.map(c=>[c.id,'KEEP']))}})
  }
  return {code:0}
 }
 const external=()=>{activity.external++;throw Error('EXTERNAL_CALLBACK_FORBIDDEN')}
 const options={podcastDir:root,workspaceRoot:root,now:NOW,runner,inspect:()=>({state:'INPUT_BLOCKED',errors:['SYNTHETIC root has no A author output']}),acquire:()=>({token:'synthetic'}),release:()=>{},notionClient:external,notifyRecordable:external,reconcile:external,marketProjection:()=>({status:'READY',issues:[]})}
 return{root,sandbox,packageSha,options,activity,m,self,script,title}
}

test('正常 prearm delivery tick actually produces B three-step review evidence in isolated sandbox (SYNTHETIC)',async t=>{
 const f=fixture(t), before=sha(fs.readFileSync(path.join(f.root,'episode-registry.json')))
 // Inspector substitution is for synthetic staged input only. Final checker below is original.
 const original=f.options.inspect;f.options.inspect=o=>o.podcastDir===f.sandbox?{state:'SELF_REVIEWED_DRAFT'}:original(o)
 const r=await runDeliveryJob(f.options)
 assert.equal(f.activity.models.length,3,JSON.stringify(r))
 assert.equal(f.activity.external,0)
 const state=read(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json'))
 assert.deepEqual(state.accepted.model_steps.map(s=>s.label),['claude-review','codex-review','claude-final-review'])
 assert.equal(state.scope,'candidate_only');assert.equal(state.status,'RECORDING_REPAIR_REQUIRED')
 assert.equal(inspectDeliveryEvidence(f.sandbox,'ep65',{marketProjection:f.options.marketProjection}).ok,true)
 const gate=checkRecordingReady({podcastDir:f.sandbox,episodeArg:'ep65'})
 assert.equal(gate.status,'BLOCKED');assert.ok(!gate.issues.some(x=>/缺當版 Code 交付|缺三階段/.test(x)))
 assert.equal(sha(fs.readFileSync(path.join(f.root,'episode-registry.json'))),before)
 assert.ok(!fs.existsSync(path.join(f.root,'data/delivery-jobs/ep65/latest.json')))
 const count=f.activity.models.length;await runDeliveryJob(f.options);assert.equal(f.activity.models.length,count,'NOOP cannot buy another opinion')
})

async function reviewFixture(f) {
 f.options.inspect=o=>o.podcastDir===f.root?{state:'INPUT_BLOCKED'}:{state:'SELF_REVIEWED_DRAFT'}
 return runDeliveryJob(f.options)
}
test('reviewer REJECT requires owner/app r1; revision preserves two-round budget and no third paid retry (SYNTHETIC)',async t=>{
 const f=fixture(t);f.activity.reject=true
 await reviewFixture(f);assert.equal(f.activity.models.length,2)
 await reviewFixture(f);assert.equal(f.activity.models.length,2)
 const c=snapshot({root:f.root}).candidates[0],draft=f.script+'\n本人app合成修訂。'
 const self={...f.self,sources:{...f.self.sources,script:{sha256:sha(draft)}}}
 const revised=await handleRequest({root:f.root,trustedActor:'owner',request:{version:1,episode:65,operation:'revise_draft',actor:'owner',input:{candidateId:'B',expectedRevision:0,contentSha:c.contentSha,packageSha:c.packageSha,idempotencyKey:'synthetic-r1',draft,title:c.title,selfReview:JSON.stringify(self)}}})
 assert.equal(revised.ok,true,JSON.stringify(revised))
 await reviewFixture(f)
 assert.equal(f.activity.models.length,4,'r1 must resume original paid review, not be blocked by its own feedback/codec')
 const state=read(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json'));assert.equal(state.attempts,2);assert.equal(state.rounds.length,2)
 await reviewFixture(f);assert.equal(f.activity.models.length,4)
 assert.equal(f.activity.external,0)
})
test('same-subject transport failures retry at most twice without rewriting normalized app self-review (SYNTHETIC)',async t=>{
 const f=fixture(t);f.activity.fail=true
 await reviewFixture(f);await reviewFixture(f);await reviewFixture(f)
 assert.equal(f.activity.models.length,2)
 assert.equal(read(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json')).attempts,2)
})
const contextFor = f => ({ownerRoot:f.root,arm:'B',subjectSha:snapshot({root:f.root}).candidates.find(c=>c.arm==='B').contentSha,packageSha:f.packageSha})
test('candidate completion returns before every external callback, including an injected successful gate (SYNTHETIC gate substitution)',async t=>{
 const f=fixture(t);await reviewFixture(f)
 const before=f.activity.models.length;f.activity.gateSuccess=true
 const context=contextFor(f)
 const r=await runDeliveryJob({...f.options,podcastDir:f.sandbox,candidateReview:context,inspect:()=>({state:'SELF_REVIEWED_DRAFT'})})
 assert.equal(r.status,'CANDIDATE_REVIEWED');assert.equal(r.scope,'candidate_only');assert.equal(f.activity.models.length,before)
 assert.equal(f.activity.external,0);assert.equal(r.notion,undefined);assert.equal(r.recording_version,undefined)
 assert.equal(r.accepted.candidate_author_source.source,'VERIFIED_IMPORT_BYTES_PLATFORM_DECLARED_SELF_REVIEW_NOT_LOCAL_AUTHOR_SIGNATURE')
 assert.ok(!fs.existsSync(path.join(f.sandbox,'ep65/cowork/delivery-receipt.json')))
})
test('strict context rejects wrong physical root, stale subject, arm alias and client callback before any model (SYNTHETIC)',async t=>{
 const f=fixture(t);await reviewFixture(f);const context=contextFor(f),count=f.activity.models.length
 for(const [root,change] of [[f.root,{}],[f.sandbox,{arm:'A'}],[f.sandbox,{subjectSha:sha('stale')}],[f.sandbox,{callback:()=>true}],[f.sandbox,{episode:64}]]) {
  await assert.rejects(runDeliveryJob({...f.options,podcastDir:root,candidateReview:{...context,...change}}),/CANDIDATE_REVIEW_/)
 }
 for(const option of [{repair:true},{unauthorizedSingleReviewRecordableExperiment:true}]) await assert.rejects(runDeliveryJob({...f.options,...option,podcastDir:f.sandbox,candidateReview:context}),/UNSUPPORTED_OPTION/)
 assert.equal(f.activity.models.length,count);assert.equal(f.activity.external,0)
})
test('strict context rechecks full frozen sources and refuses symlink or hardlinked sandbox files (SYNTHETIC)',async t=>{
 const f=fixture(t);await reviewFixture(f);const context=contextFor(f),count=f.activity.models.length
 const source=path.join(f.sandbox,'ep65/cowork/staged/research-pack.md'),raw=fs.readFileSync(source)
 fs.writeFileSync(source,'tampered source')
 await assert.rejects(runDeliveryJob({...f.options,podcastDir:f.sandbox,candidateReview:context}),/SOURCE_DRIFT/)
 fs.writeFileSync(source,raw)
 const alias=path.join(f.root,'alias');fs.symlinkSync(f.sandbox,alias)
 await assert.rejects(runDeliveryJob({...f.options,podcastDir:alias,candidateReview:context}),/SYMLINK/)
 fs.linkSync(source,path.join(f.root,'hardlink'))
 await assert.rejects(runDeliveryJob({...f.options,podcastDir:f.sandbox,candidateReview:context}),/TREE_UNSAFE/)
 assert.equal(f.activity.models.length,count)
})
test('trusted normal date window and --check remain read-only, not a future EP65 manufacturing path (SYNTHETIC)',async t=>{
 const f=fixture(t),before=treeDigest(path.join(f.root,'data/ep65-flow'))
 const r=await runDeliveryJob({...f.options,now:new Date('2026-10-18T09:00:00+08:00')})
 assert.equal(r.status,'NOT_DUE')
 const checked=await runDeliveryJob({...f.options,check:true})
 assert.equal(checked.status,'WAITING_EP65_COMPARISON');assert.equal(checked.model_calls,0)
 assert.equal(treeDigest(path.join(f.root,'data/ep65-flow')),before);assert.equal(f.activity.models.length,0)
})
test('prose-only app self-review blocks with revision requirement, without code signing or a paid call (SYNTHETIC)',async t=>{
 const f=fixture(t),c=snapshot({root:f.root}).candidates[0]
 const revised=await handleRequest({root:f.root,trustedActor:'owner',request:{version:1,episode:65,operation:'revise_draft',actor:'owner',input:{candidateId:'B',expectedRevision:0,contentSha:c.contentSha,packageSha:c.packageSha,idempotencyKey:'synthetic-prose',draft:f.script,title:c.title,selfReview:'本人/app原自審純文字，缺完整結構，不能代簽。'}}})
 assert.equal(revised.ok,true)
 const r=await reviewFixture(f)
 assert.equal(f.activity.models.length,0);assert.equal(r.blocked[0].state,'CANDIDATE_SELF_REVIEW_BLOCKED')
 assert.match(r.blocked[0].errors.join(' '),/Code 不代簽/)
 assert.equal(fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md'),'utf8'),'本人/app原自審純文字，缺完整結構，不能代簽。')
})
function seedA(f) {
 const manifest=read(path.join(f.root,'package/manifest.json'))
 for(const item of manifest.files)put(f.root,item.path,fs.readFileSync(path.join(f.root,'package/sources',item.path)))
 put(f.root,'ep65/cowork/staged/broadcast-script.md',f.script);put(f.root,'ep65/cowork/staged/title-and-description.md',f.title)
 const review='```cowork-self-review\n'+JSON.stringify(f.self)+'\n```';put(f.root,'ep65/cowork/review.md',review)
 const author={schema_version:'podcast-author/v1',episode:'ep65',status:'SELF_REVIEWED_DRAFT',fixture_scope:'SYNTHETIC_NOT_NATIVE',source_sha256:Object.fromEntries(['research','writing'].map(p=>[p+'_brief',sha(fs.readFileSync(path.join(f.root,'ep65/cowork/brief.'+p+'.json')))])),output:{staged:{'broadcast-script.md':sha(f.script),'title-and-description.md':sha(f.title)},review_md:sha(review)}}
 put(f.root,'data/author-jobs/ep65/latest.json',author)
 captureAuthor({root:f.root,inspect:()=>({state:'SELF_REVIEWED_DRAFT'})})
}
test('same tick advances one arm; next tick advances peer; owner originals and author receipt remain exact (SYNTHETIC)',async t=>{
 const f=fixture(t);seedA(f)
 const protectedFiles=['episode-registry.json','data/author-jobs/ep65/latest.json','ep65/cowork/review.md','ep65/cowork/staged/broadcast-script.md','ep65/cowork/staged/title-and-description.md']
 const original=Object.fromEntries(protectedFiles.map(p=>[p,sha(fs.readFileSync(path.join(f.root,p)))]))
 const one=await reviewFixture(f);assert.equal(one.arm,'A');assert.equal(f.activity.models.length,3)
 assert.ok(!fs.existsSync(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json')))
 const two=await reviewFixture(f);assert.equal(two.arm,'B');assert.equal(f.activity.models.length,6)
 await reviewFixture(f);assert.equal(f.activity.models.length,6)
 assert.deepEqual(Object.fromEntries(protectedFiles.map(p=>[p,sha(fs.readFileSync(path.join(f.root,p)))])),original)
 assert.equal(f.activity.external,0)
})
test('sandbox source drift during first reviewer prevents second paid call and adoption (SYNTHETIC)',async t=>{
 const f=fixture(t),runner=f.options.runner
 f.options.runner=async(...args)=>{const result=await runner(...args);if(args[0]==='/bin/bash')put(f.sandbox,'ep65/cowork/staged/research-pack.md','SYNTHETIC DRIFT');return result}
 await reviewFixture(f);assert.equal(f.activity.models.length,1)
 const state=read(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json'));assert.equal(state.accepted,undefined);assert.match(state.error,/INPUT_CHANGED/)
 assert.ok(!fs.existsSync(path.join(f.sandbox,'ep65/research-claude.md')))
})
test('copied runtime drift is refused before another paid call or checker execution (SYNTHETIC)',async t=>{
 const f=fixture(t),runner=f.options.runner
 f.options.runner=async(...args)=>{const r=await runner(...args);if(args[0]==='/bin/bash')put(f.sandbox,'tools/check-recording-ready.mjs','throw Error("tampered checker")');return r}
 const r=await reviewFixture(f)
 assert.equal(f.activity.models.length,1);assert.equal(f.activity.gates.length,0)
 assert.match(JSON.stringify(r),/RUNTIME_DRIFT/);assert.equal(f.activity.external,0)
})
test('owner recording stop arriving during first reviewer blocks remaining models and adoption (SYNTHETIC)',async t=>{
 const f=fixture(t),runner=f.options.runner
 f.options.runner=async(...args)=>{const r=await runner(...args);if(args[0]==='/bin/bash')put(f.root,'ep65/recording-binding.json',{fixture:'SYNTHETIC_OWNER_RECORDED'});return r}
 const r=await reviewFixture(f)
 assert.equal(f.activity.models.length,1);assert.match(JSON.stringify(r),/OWNER_RECORDED_OR_BUSY|RECORDED_OR_AUTHOR_BUSY/)
 const state=read(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json'));assert.equal(state.accepted,undefined)
})

test('a failed paid A review cannot dispatch B in the same tick (SYNTHETIC)',async t=>{
 const f=fixture(t);seedA(f);const runner=f.options.runner
 f.options.runner=async(...args)=>{const r=await runner(...args);if(args[0]==='/bin/bash'&&args[1].at(-1).includes('/sandboxes/A/'))put(path.join(f.root,'data/ep65-flow/sandboxes/A'),'tools/check-recording-ready.mjs','throw Error("SYNTHETIC runtime drift")');return r}
 const result=await reviewFixture(f)
 assert.equal(f.activity.models.length,1,'one paid arm per tick even when its post-review verifier throws')
 assert.ok(!fs.existsSync(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json')))
 assert.notEqual(result.model_calls,0,'never report zero calls after a failed paid reviewer')
})

const phone = (f, operation, extra = {}) => {
 const c=snapshot({root:f.root}).candidates.find(c=>c.arm==='B')
 return handleRequest({root:f.root,trustedActor:'owner',request:{version:1,episode:65,operation,actor:'owner',input:{candidateId:c.id,expectedRevision:c.revision,contentSha:c.contentSha,packageSha:c.packageSha,idempotencyKey:crypto.randomUUID(),profile:'recording',...extra}}})
}
test('E2 phone checker after background review preserves exact projection and paid originals (SYNTHETIC actual API)',async t=>{
 const f=fixture(t);await reviewFixture(f)
 const review=fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md')),paid=fs.readFileSync(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json'))
 const r=await phone(f,'run_checks')
 assert.ok(r.checks,JSON.stringify(r));assert.equal(r.checks.status,'BLOCKED')
 assert.deepEqual(fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md')),review)
 assert.deepEqual(fs.readFileSync(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json')),paid);assert.equal(f.activity.models.length,3)
})
test('E2 operator prepare is exact same-subject NOOP after background review (SYNTHETIC actual CLI)',async t=>{
 const f=fixture(t);await reviewFixture(f);const before=treeDigest(f.sandbox)
 const r=await flowMain(['prepare-workspace','--root',f.root,'--arm','B'])
 assert.equal(r.disposition,'EXACT_NOOP');assert.equal(treeDigest(f.sandbox),before)
 assert.equal(f.activity.models.length,3)
})
test('E2 r1 phone prepare restores only exact managed projection and background can resume (SYNTHETIC)',async t=>{
 const f=fixture(t);f.activity.reject=true;await reviewFixture(f)
 const old=snapshot({root:f.root}).candidates[0],oldReview=fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md')),oldReceipt=fs.readFileSync(path.join(f.root,'data/ep65-flow/review-producers/B.json'))
 const paid=fs.readFileSync(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json')),draft=f.script+'\nowner r1'
 const self={...f.self,sources:{...f.self.sources,script:{sha256:sha(draft)}}}
 assert.equal((await phone(f,'revise_draft',{draft,title:'EP.65｜合成測試',selfReview:JSON.stringify(self)})).ok,true)
 const ownerFile=path.join(f.sandbox,'ep65/cowork/staged/broadcast-script.md'),beforeOwner=fs.readFileSync(ownerFile);fs.writeFileSync(ownerFile,'unknown owner change')
 const denied=await phone(f,'run_checks');assert.equal(denied.status,409);assert.equal(fs.readFileSync(ownerFile,'utf8'),'unknown owner change');assert.deepEqual(fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md')),oldReview);fs.writeFileSync(ownerFile,beforeOwner)
 const r=await phone(f,'run_checks');assert.ok(r.checks,JSON.stringify(r));assert.equal(r.checks.status,'BLOCKED')
 assert.deepEqual(fs.readFileSync(path.join(f.root,`data/ep65-flow/review-producers/history/B-${old.contentSha}.json`)),oldReceipt)
 assert.deepEqual(fs.readFileSync(path.join(f.root,`data/ep65-flow/review-producers/history/B-${old.contentSha}-review.md`)),oldReview)
 assert.deepEqual(fs.readFileSync(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json')),paid)
 await reviewFixture(f);assert.equal(f.activity.models.length,4)
 const latest=read(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json'));assert.equal(latest.rounds.length,2);assert.equal(latest.attempts,2)
})
test('E2 unknown owner manuscript/frozen/review/support edits remain untouched and rejected (SYNTHETIC)',async t=>{
 const f=fixture(t);await reviewFixture(f)
 const targets=['ep65/cowork/review.md','ep65/cowork/staged/broadcast-script.md','ep65/cowork/staged/research-pack.md','ep65/research-claude.md']
 for(const rel of targets){
  const file=path.join(f.sandbox,rel),original=fs.readFileSync(file),edited=Buffer.concat([original,Buffer.from('\nowner edit')]);fs.writeFileSync(file,edited)
  const r=await phone(f,'run_checks');assert.equal(r.ok,false,rel);assert.equal(r.status,409,JSON.stringify(r));assert.deepEqual(fs.readFileSync(file),edited)
  fs.writeFileSync(file,original)
 }
 assert.equal(f.activity.models.length,3)
})

test('E2 background review -> render -> new context checks and focus prepare never erase paid history (SYNTHETIC actual API)',async t=>{
 const f=fixture(t,{local:true});await reviewFixture(f)
 const original=snapshot({root:f.root}).candidates[0],paid=fs.readFileSync(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json'))
 const r=await phone(f,'render_card',{cardId:'sector-board'})
 assert.equal(r.ok,true,JSON.stringify(r)+(r.preview?.directory?fs.readFileSync(path.join(f.root,r.preview.directory,'producer.log'),'utf8'):''));assert.notEqual(r.subjectSha,original.contentSha)
 const afterRender=await phone(f,'run_checks');assert.ok(afterRender.checks,JSON.stringify(afterRender));assert.equal(afterRender.checks.status,'BLOCKED')
 const current=snapshot({root:f.root}).candidates[0]
 const proposed=await phone(f,'propose_editorial_choice',{beforeSymbols:current.selection,afterSymbols:['1009'],reason:'synthetic',ownerText:'synthetic owner'})
 assert.equal(proposed.ok,true,JSON.stringify(proposed))
 const focused=await phone(f,'confirm_editorial_choice',{nonce:proposed.proposal.nonce,payloadSha:proposed.proposal.payloadSha,confirmed:true})
 assert.equal(focused.ok,true,JSON.stringify(focused));assert.notEqual(focused.subjectSha,r.subjectSha)
 const prepared=await flowMain(['prepare-workspace','--root',f.root,'--arm','B']);assert.equal(prepared.subjectSha,focused.subjectSha)
 assert.deepEqual(fs.readFileSync(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json')),paid)
 assert.equal(snapshot({root:f.root}).candidates[0].checks.status,'NOT_RUN')
 const resumed=await reviewFixture(f);assert.equal(resumed.status,'EP65_CANDIDATE_REVIEW_PROGRESS',JSON.stringify(resumed))
 assert.equal(resumed.subjectSha,focused.subjectSha);assert.equal(resumed.gate.checks.subjectSha,focused.subjectSha);assert.equal(resumed.gate.checks.status,'BLOCKED')
 const latest=read(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json'))
 assert.equal(f.activity.models.length,3,'unchanged manuscript retains original paid review; context requires fresh checker receipt')
 assert.equal(latest.rounds.length,1);assert.equal(latest.attempts,1);assert.equal(latest.accepted.candidate_author_source.subjectSha,original.contentSha)
 assert.equal(latest.candidate_review.subjectSha,focused.subjectSha)
})

test('E2 projection receipt mismatches and original candidate tampering never authorize a rewrite (SYNTHETIC)',async t=>{
 const f=fixture(t);await reviewFixture(f)
 const receiptPath=path.join(f.root,'data/ep65-flow/review-producers/B.json'),raw=fs.readFileSync(receiptPath),receipt=JSON.parse(raw)
 const sandboxBefore=treeDigest(f.sandbox)
 for(const change of [{arm:'A'},{ownerRoot:f.sandbox},{packageSha:sha('other')},{subjectSha:sha('other')},{candidateRelative:'candidates/B/r0-'+sha('other')},{originalReview:{path:receipt.originalReview.path,sha256:sha('wrong')}},{reviewProjectionSha:sha('wrong')}]){
  fs.writeFileSync(receiptPath,JSON.stringify({...receipt,...change}))
  const r=await phone(f,'run_checks');assert.equal(r.ok,false,JSON.stringify(change));assert.equal(r.status,409,JSON.stringify(r));assert.equal(treeDigest(f.sandbox),sandboxBefore)
 }
 fs.writeFileSync(receiptPath,raw)
 const c=snapshot({root:f.root}).candidates[0]
 const original=path.join(f.root,'data/ep65-flow',receipt.originalReview.path),before=fs.readFileSync(original);fs.writeFileSync(original,'owner altered original')
 const rejected=await handleRequest({root:f.root,trustedActor:'owner',request:{version:1,episode:65,operation:'run_checks',actor:'owner',input:{candidateId:c.id,expectedRevision:c.revision,contentSha:c.contentSha,packageSha:c.packageSha,idempotencyKey:'tampered-original',profile:'recording'}}});assert.equal(rejected.ok,false);assert.equal(treeDigest(f.sandbox),sandboxBefore);fs.writeFileSync(original,before)
 assert.equal(f.activity.models.length,3);assert.equal(f.activity.external,0)
})

function holdFixtureWriter(root) {
 const fd=fs.openSync(path.join(root,'data/ep65-flow/.writer'),fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW)
 const claim=spawnSync('python3',['-I','-c','import fcntl\nfcntl.flock(3,fcntl.LOCK_EX|fcntl.LOCK_NB)'],{stdio:['ignore','ignore','pipe',fd],timeout:10000})
 if(claim.error||claim.signal||claim.status!==0){fs.closeSync(fd);assert.fail('SYNTHETIC writer lock could not be acquired')}
 return ()=>fs.closeSync(fd)
}

test('E2 accepted review retries a busy or stale gate on next tick with zero new paid calls (SYNTHETIC actual checker)',async t=>{
 let releaseLock=null;t.after(()=>{releaseLock?.();releaseLock=null})
 const f=fixture(t),runner=f.options.runner
 f.options.runner=async(file,args,options)=>{const r=await runner(file,args,options);if(file==='/bin/bash'&&path.basename(args.at(-1)).startsWith('confirm-'))releaseLock=holdFixtureWriter(f.root);return r}
 const first=await reviewFixture(f);assert.match(JSON.stringify(first),/FLOW_BUSY_NO_LOCK_STEAL/);assert.equal(f.activity.models.length,3)
 assert.equal(snapshot({root:f.root}).candidates[0].checks.status,'NOT_RUN')
 releaseLock();releaseLock=null;f.options.runner=runner // Close only this fixture's held kernel descriptor; retain every receipt.
 const paid=fs.readFileSync(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json')),review=fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md'))
 const second=await reviewFixture(f);assert.ok(second.gate?.checks,JSON.stringify(second));assert.equal(second.model_calls,0)
 const current=snapshot({root:f.root}).candidates[0];assert.equal(current.checks.status,'BLOCKED');assert.equal(f.activity.models.length,3)
 assert.deepEqual(fs.readFileSync(path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json')),paid);assert.deepEqual(fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md')),review)
 const receipt=path.join(f.root,'data/ep65-flow',current.checks.receipt),raw=fs.readFileSync(receipt),doc=JSON.parse(raw);doc.checkerTreeSha=sha('stale checker');fs.writeFileSync(receipt,JSON.stringify(doc))
 const repaired=await reviewFixture(f);assert.ok(repaired.gate?.checks,JSON.stringify(repaired));assert.notEqual(repaired.gate.checks.receipt,current.checks.receipt);assert.equal(repaired.model_calls,0);assert.equal(f.activity.models.length,3)
 const noop=await reviewFixture(f);assert.equal(noop.reason,'NO_PENDING_REVIEWABLE_CANDIDATE');assert.equal(f.activity.models.length,3)
})

// Interrupt the real filesystem boundary, without invoking a paid model or clearing state.
async function crashFence(f, boundary = 'after-review') {
 await flowMain(['prepare-workspace','--root',f.root,'--arm','B'])
 const { inspectCandidateSelfReview } = await import('./ep65-candidate-review.mjs')
 const c=snapshot({root:f.root}).candidates[0]
 const context={...contextFor(f),candidate:c,originalReview:JSON.stringify(f.self)}
 const original=fs.renameSync,review=path.join(f.sandbox,'ep65/cowork/review.md')
 fs.renameSync=function(file,dest,...args){
  if(String(dest)===review){if(boundary==='after-review')original.call(fs,file,dest,...args);throw Error('SYNTHETIC_CRASH_FENCE_WINDOW')}
  return original.call(fs,file,dest,...args)
 }
 try {assert.throws(()=>inspectCandidateSelfReview({root:f.sandbox,context,now:NOW}),/SYNTHETIC_CRASH_FENCE_WINDOW/)} finally {fs.renameSync=original}
}
async function reviseCrash(f) {
 const draft=f.script+'\nowner r1 after crash',self={...f.self,sources:{...f.self.sources,script:{sha256:sha(draft)}}}
 const revised=await phone(f,'revise_draft',{draft,title:'EP.65｜合成測試',selfReview:JSON.stringify(self)})
 assert.equal(revised.ok,true,JSON.stringify(revised))
}
test('R5 D crash after fence before projection receipt permits exact r1 prepare and preserves originals (SYNTHETIC)',async t=>{
 const f=fixture(t);await crashFence(f)
 const c=snapshot({root:f.root}).candidates[0],rawPath=path.join(f.root,'data/ep65-flow',c.relative,'candidate-review.md'),raw=fs.readFileSync(rawPath)
 const paid=put(f.sandbox,'data/delivery-jobs/ep65/latest.json',{attempts:1,rounds:[{nonce:'preserve-paid-nonce'}]})
 const paidRaw=fs.readFileSync(paid)
 await reviseCrash(f)
 const prepared=await flowMain(['prepare-workspace','--root',f.root,'--arm','B'])
 assert.equal(prepared.subjectSha,snapshot({root:f.root}).candidates[0].contentSha)
 assert.deepEqual(fs.readFileSync(paid),paidRaw);assert.deepEqual(fs.readFileSync(rawPath),raw);assert.equal(f.activity.models.length,0)
})
test('R5 D write-ahead intent before review write permits partial journal r1 recovery (SYNTHETIC)',async t=>{
 const f=fixture(t);await crashFence(f,'before-review')
 const journal=path.join(f.root,'data/ep65-flow/review-producers/B-self-review.json')
 assert.ok(fs.existsSync(journal),'intent must commit before review mutation')
 assert.equal(fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md'),'utf8'),JSON.stringify(f.self))
 await reviseCrash(f);assert.equal((await flowMain(['prepare-workspace','--root',f.root,'--arm','B'])).status,'INPUTS_PREPARED_UNREVIEWED')
})
test('R5 D tampered intent or unknown owner bytes never authorize recovery (SYNTHETIC)',async t=>{
 const f=fixture(t);await crashFence(f)
 const journal=path.join(f.root,'data/ep65-flow/review-producers/B-self-review.json'),original=fs.readFileSync(journal),intent=JSON.parse(original)
 await reviseCrash(f)
 const before=treeDigest(f.sandbox)
 for(const change of [{subjectSha:sha('wrong')},{fencedSha:sha('wrong')},{originalSha:sha('wrong')},{candidateRelative:'candidates/B/r0-'+sha('wrong')}]){
  fs.writeFileSync(journal,JSON.stringify({...intent,...change}))
  await assert.rejects(flowMain(['prepare-workspace','--root',f.root,'--arm','B']),/WORKSPACE_SELF_REVIEW_INTENT/)
  assert.equal(treeDigest(f.sandbox),before)
 }
 fs.writeFileSync(journal,original)
 const review=path.join(f.sandbox,'ep65/cowork/review.md'),edited=fs.readFileSync(review,'utf8')+'\nunknown owner edit'
 fs.writeFileSync(review,edited)
 await assert.rejects(flowMain(['prepare-workspace','--root',f.root,'--arm','B']),/WORKSPACE_OWNER_EDIT_PRESERVED/)
 assert.equal(fs.readFileSync(review,'utf8'),edited);assert.equal(f.activity.models.length,0)
})
test('R5 D interrupted temporary journal and truncated committed intent fail safely (SYNTHETIC)',async t=>{
 const f=fixture(t)
 await flowMain(['prepare-workspace','--root',f.root,'--arm','B'])
 const temp=put(f.root,'data/ep65-flow/review-producers/B-self-review.json.interrupted.tmp','{"schema":')
 const before=treeDigest(f.sandbox)
 assert.equal((await flowMain(['prepare-workspace','--root',f.root,'--arm','B'])).disposition,'EXACT_NOOP')
 assert.equal(fs.readFileSync(temp,'utf8'),'{"schema":');assert.equal(treeDigest(f.sandbox),before)
 await crashFence(f)
 const journal=path.join(f.root,'data/ep65-flow/review-producers/B-self-review.json')
 fs.writeFileSync(journal,'{"schema":')
 const fenced=treeDigest(f.sandbox)
 await reviseCrash(f)
 await assert.rejects(flowMain(['prepare-workspace','--root',f.root,'--arm','B']))
 assert.equal(treeDigest(f.sandbox),fenced);assert.equal(fs.readFileSync(journal,'utf8'),'{"schema":')
})
test('R5 D actual process exit after durable fence write recovers r1 without a paid call (SYNTHETIC)',async t=>{
 const f=fixture(t);await flowMain(['prepare-workspace','--root',f.root,'--arm','B'])
 const c=snapshot({root:f.root}).candidates[0],context={...contextFor(f),candidate:c,originalReview:JSON.stringify(f.self)}
 const code=`import fs from 'node:fs';import {inspectCandidateSelfReview} from ${JSON.stringify(new URL('./ep65-candidate-review.mjs',import.meta.url).href)};
 const p=JSON.parse(process.env.EP65_D_CRASH_PAYLOAD),rename=fs.renameSync;fs.renameSync=function(file,dest,...args){const r=rename.call(fs,file,dest,...args);if(String(dest)===p.review)process.exit(73);return r};inspectCandidateSelfReview({root:p.root,context:p.context,now:new Date(p.now)});`
 const child=spawnSync(process.execPath,['--input-type=module','-e',code],{encoding:'utf8',env:{...process.env,EP65_D_CRASH_PAYLOAD:JSON.stringify({root:f.sandbox,context,now:NOW.toISOString(),review:path.join(f.sandbox,'ep65/cowork/review.md')})}})
 assert.equal(child.status,73,child.stderr)
 const exact=fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md'))
 assert.equal(exact.toString(),'```cowork-self-review\n'+JSON.stringify(f.self)+'\n```')
 await reviseCrash(f);const prepared=await flowMain(['prepare-workspace','--root',f.root,'--arm','B'])
 assert.equal(prepared.subjectSha,snapshot({root:f.root}).candidates[0].contentSha)
 assert.deepEqual(fs.readFileSync(path.join(f.root,'data/ep65-flow/review-producers/history',`B-${c.contentSha}-self-review.md`)),exact)
 assert.equal(f.activity.models.length,0)
})

// Regression for the exact cloud finding 4305583519, not paid/model evidence.
test('R5 root accepted pure-gate retry refuses owner review edits without new paid models (SYNTHETIC)',async t=>{
 let releaseLock=null;t.after(()=>{releaseLock?.();releaseLock=null})
 const f=fixture(t),runner=f.options.runner
 f.options.runner=async(file,args,options)=>{const r=await runner(file,args,options);if(file==='/bin/bash'&&path.basename(args.at(-1)).startsWith('confirm-'))releaseLock=holdFixtureWriter(f.root);return r}
 const first=await reviewFixture(f);assert.match(JSON.stringify(first),/FLOW_BUSY_NO_LOCK_STEAL/);assert.equal(f.activity.models.length,3)
 releaseLock();releaseLock=null;f.options.runner=runner
 const review=path.join(f.sandbox,'ep65/cowork/review.md'),paidPath=path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json'),paid=fs.readFileSync(paidPath)
 fs.appendFileSync(review,'\nSYNTHETIC unknown owner addition');const changed=fs.readFileSync(review)
 const second=await reviewFixture(f)
 assert.equal(second.gate,undefined,'must not run the checker over an unknown managed review projection')
 assert.match(JSON.stringify(second),/WORKSPACE_OWNER_EDIT_PRESERVED/)
 assert.equal(f.activity.models.length,3);assert.deepEqual(fs.readFileSync(paidPath),paid);assert.deepEqual(fs.readFileSync(review),changed)
})

// R6: reproduce crashes at the actual writes; synthetic, zero model calls.
test('R6 D partial fence write leaves original review intact and retryable (SYNTHETIC)',async t=>{
 const f=fixture(t);await flowMain(['prepare-workspace','--root',f.root,'--arm','B'])
 const c=snapshot({root:f.root}).candidates[0],context={...contextFor(f),candidate:c,originalReview:JSON.stringify(f.self)}
 const {inspectCandidateSelfReview}=await import('./ep65-candidate-review.mjs')
 const review=path.join(f.sandbox,'ep65/cowork/review.md'),before=fs.readFileSync(review),write=fs.writeFileSync
 fs.writeFileSync=function(file,...args){if(typeof file==='string'&&(file===review||file.startsWith(review+'.'))){write.call(fs,file,'```cowork-');throw Error('R6_PARTIAL_WRITE')}return write.call(fs,file,...args)}
 try{assert.throws(()=>inspectCandidateSelfReview({root:f.sandbox,context,now:NOW}),/R6_PARTIAL_WRITE/)}finally{fs.writeFileSync=write}
 assert.deepEqual(fs.readFileSync(review),before,'partial write must remain a temporary file')
 await reviseCrash(f);assert.equal((await flowMain(['prepare-workspace','--root',f.root,'--arm','B'])).status,'INPUTS_PREPARED_UNREVIEWED')
 assert.equal(f.activity.models.length,0)
})
test('R6 D intent removal crash preserves a valid old workspace for r1 retry (SYNTHETIC)',async t=>{
 const f=fixture(t);await crashFence(f);await reviseCrash(f)
 const journal=path.join(f.root,'data/ep65-flow/review-producers/B-self-review.json'),unlink=fs.unlinkSync
 fs.unlinkSync=function(file,...args){const r=unlink.call(fs,file,...args);if(String(file)===journal)throw Error('R6_AFTER_INTENT_REMOVAL');return r}
 try{await assert.rejects(flowMain(['prepare-workspace','--root',f.root,'--arm','B']),/R6_AFTER_INTENT_REMOVAL/)}finally{fs.unlinkSync=unlink}
 assert.equal((await flowMain(['prepare-workspace','--root',f.root,'--arm','B'])).status,'INPUTS_PREPARED_UNREVIEWED')
 assert.equal(f.activity.models.length,0)
})

test('R6 D crash after original restore retains exact archived fence and retryable intent (SYNTHETIC)',async t=>{
 const f=fixture(t);await crashFence(f);const c=snapshot({root:f.root}).candidates[0]
 const review=path.join(f.sandbox,'ep65/cowork/review.md'),fenced=fs.readFileSync(review);await reviseCrash(f)
 const rename=fs.renameSync;fs.renameSync=function(file,dest,...args){const r=rename.call(fs,file,dest,...args);if(String(dest)===review)throw Error('R6_AFTER_ORIGINAL_RESTORE');return r}
 try{await assert.rejects(flowMain(['prepare-workspace','--root',f.root,'--arm','B']),/R6_AFTER_ORIGINAL_RESTORE/)}finally{fs.renameSync=rename}
 const archive=path.join(f.root,'data/ep65-flow/review-producers/history',`B-${c.contentSha}-self-review.md`)
 assert.deepEqual(fs.readFileSync(archive),fenced)
 assert.equal((await flowMain(['prepare-workspace','--root',f.root,'--arm','B'])).status,'INPUTS_PREPARED_UNREVIEWED')
 assert.deepEqual(fs.readFileSync(archive),fenced);assert.equal(f.activity.models.length,0)
})

// #67: acceptance may persist before the post-review sandbox guard is available.
async function acceptedBeforeAdoption(t, { fence = false } = {}) {
 const f=fixture(t,{fence});let acquires=0
 f.options.acquire=()=>{if(++acquires===2)throw Error('BUSY: SYNTHETIC post-review guard');return{token:'synthetic'}}
 const first=await reviewFixture(f)
 const latest=path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json'),state=read(latest)
 assert.equal(first.review.status,'WAITING_COWORK');assert.ok(state.accepted)
 assert.equal(state.status,'WAITING_COWORK');assert.equal(f.activity.models.length,3)
 assert.equal(fs.existsSync(path.join(f.sandbox,'ep65/research-codex.md')),false)
 f.options.acquire=()=>({token:'synthetic'})
 return{f,latest,state,first}
}
test('#67 normal tick resumes accepted adoption after BUSY even with an old BLOCKED gate, zero new models (SYNTHETIC)',async t=>{
 const {f,latest,state}=await acceptedBeforeAdoption(t)
 const projectionPath=path.join(f.root,'data/ep65-flow/review-producers/B.json'),beforeProjection=read(projectionPath)
 // A pre-fix tick could leave a current BLOCKED receipt. It must not suppress adoption.
 assert.equal((await flowMain(['gate','--root',f.root,'--arm','B'])).checks.status,'BLOCKED')
 const rawCandidate=path.join(f.root,'data/ep65-flow',snapshot({root:f.root}).candidates[0].relative,'candidate-review.md'),original=fs.readFileSync(rawCandidate)
 const resumed=await reviewFixture(f),after=read(latest)
 assert.equal(fs.existsSync(path.join(f.sandbox,'ep65/research-codex.md')),true,'normal tick must adopt the accepted support')
 assert.equal(fs.readFileSync(path.join(f.sandbox,'ep65/research-codex.md'),'utf8'),'SYNTHETIC research-codex.md')
 assert.equal(resumed.review.status,'RECORDING_REPAIR_REQUIRED',JSON.stringify(resumed))
 assert.equal(resumed.gate.checks.status,'BLOCKED');assert.equal(resumed.model_calls,0)
 assert.equal(f.activity.models.length,3);assert.equal(f.activity.external,0)
 assert.deepEqual(after.accepted,state.accepted);assert.equal(after.accepted_sha256,state.accepted_sha256)
 assert.equal(after.attempts,1);assert.deepEqual(after.rounds,state.rounds);assert.deepEqual(after.model_usage_history,state.model_usage_history)
 assert.equal(beforeProjection.generatedSupport.length,0);assert.equal(read(projectionPath).generatedSupport.length,7)
 assert.deepEqual(fs.readFileSync(rawCandidate),original)
 const paid=fs.readFileSync(latest),review=fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md'))
 const noop=await reviewFixture(f);assert.equal(noop.reason,'NO_PENDING_REVIEWABLE_CANDIDATE')
 assert.deepEqual(fs.readFileSync(latest),paid);assert.deepEqual(fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md')),review)
 assert.equal(f.activity.models.length,3)
})
test('#67 continuing BUSY stays retryable without premature gate, state rewrite or new models (SYNTHETIC)',async t=>{
 const {f,latest,state,first}=await acceptedBeforeAdoption(t)
 const paid=fs.readFileSync(latest),projectionPath=path.join(f.root,'data/ep65-flow/review-producers/B.json'),projection=fs.readFileSync(projectionPath)
 assert.equal(first.gate,undefined);assert.equal(snapshot({root:f.root}).candidates[0].checks.status,'NOT_RUN')
 f.options.acquire=()=>{throw Error('BUSY: SYNTHETIC still held')}
 for(let i=0;i<2;i++){
  const waiting=await reviewFixture(f)
  assert.equal(waiting.review.status,'WAITING_COWORK');assert.equal(waiting.gate,undefined)
  assert.equal(waiting.model_calls,0);assert.equal(snapshot({root:f.root}).candidates[0].checks.status,'NOT_RUN')
  assert.deepEqual(fs.readFileSync(latest),paid);assert.deepEqual(fs.readFileSync(projectionPath),projection)
  assert.equal(f.activity.models.length,3);assert.equal(f.activity.gates.length,0)
 }
 f.options.acquire=()=>({token:'synthetic'})
 const resumed=await reviewFixture(f);assert.equal(resumed.review.status,'RECORDING_REPAIR_REQUIRED')
 assert.deepEqual(read(latest).accepted,state.accepted);assert.equal(read(latest).attempts,1);assert.equal(f.activity.models.length,3)
})
for(const drift of ['accepted','proposal','signature','managed-review'])test(`#67 accepted resume refuses ${drift} drift and preserves originals, zero new models (SYNTHETIC)`,async t=>{
 const {f,latest,state}=await acceptedBeforeAdoption(t)
 const projectionPath=path.join(f.root,'data/ep65-flow/review-producers/B.json'),projection=fs.readFileSync(projectionPath)
 const reviewPath=path.join(f.sandbox,'ep65/cowork/review.md')
 let editedPath
 if(drift==='accepted'){
  editedPath=latest;state.accepted.proposal['research-codex.md'].after=sha('SYNTHETIC wrong acceptance');fs.writeFileSync(latest,JSON.stringify(state))
 }else{
  editedPath=drift==='proposal'?path.join(f.sandbox,state.accepted.proposal['research-codex.md'].source):drift==='signature'?path.join(f.sandbox,state.accepted.reviews[0]):reviewPath
  fs.appendFileSync(editedPath,'\nSYNTHETIC unknown owner edit')
 }
 const edited=fs.readFileSync(editedPath),accepted=read(latest).accepted
 const result=await reviewFixture(f)
 assert.equal(result.gate,undefined,JSON.stringify(result))
 assert.match(JSON.stringify(result),/DELIVERY_STATE_INVALID|DELIVERY_ADOPTION_DRIFT|DELIVERY_ACCEPTANCE_DRIFT|WORKSPACE_OWNER_EDIT_PRESERVED/)
 assert.deepEqual(fs.readFileSync(editedPath),edited);assert.deepEqual(read(latest).accepted,accepted)
 assert.deepEqual(read(latest).rounds,state.rounds);assert.equal(read(latest).attempts,1)
 assert.deepEqual(fs.readFileSync(projectionPath),projection,'failed validation cannot bless a new projection')
 assert.equal(fs.existsSync(path.join(f.sandbox,'ep65/research-codex.md')),false)
 assert.equal(f.activity.models.length,3);assert.equal(f.activity.gates.length,0);assert.equal(f.activity.external,0)
})
test('#67 adopted CHECKING_RECORDING and RECORDING_REPAIR_REQUIRED only retry the pure gate (SYNTHETIC)',async t=>{
 const f=fixture(t);await reviewFixture(f)
 const latest=path.join(f.sandbox,'data/delivery-jobs/ep65/latest.json'),original=read(latest)
 assert.equal(original.status,'RECORDING_REPAIR_REQUIRED')
 for(const status of ['CHECKING_RECORDING','RECORDING_REPAIR_REQUIRED']){
  fs.writeFileSync(latest,JSON.stringify({...original,status}));const paid=fs.readFileSync(latest)
  const c=snapshot({root:f.root}).candidates[0],receipt=path.join(f.root,'data/ep65-flow',c.checks.receipt),doc=read(receipt)
  fs.writeFileSync(receipt,JSON.stringify({...doc,checkerTreeSha:sha('SYNTHETIC stale checker')}))
  f.options.acquire=()=>{assert.fail('already adopted state must not re-enter delivery')}
  const result=await reviewFixture(f)
  assert.equal(result.gate.checks.status,'BLOCKED',JSON.stringify(result));assert.equal(result.model_calls,0)
  assert.deepEqual(fs.readFileSync(latest),paid);assert.equal(f.activity.models.length,3)
 }
})

for(const drift of ['originalReview','generatedSupport'])test(`#67 projection ${drift} tamper blocks before adoption and preserves receipt (SYNTHETIC)`,async t=>{
 const {f,latest,state}=await acceptedBeforeAdoption(t)
 const projectionPath=path.join(f.root,'data/ep65-flow/review-producers/B.json'),projection=read(projectionPath)
 if(drift==='originalReview')projection.originalReview.sha256=sha('SYNTHETIC unknown original')
 else projection.generatedSupport='SYNTHETIC not an array'
 fs.writeFileSync(projectionPath,JSON.stringify(projection));const before=fs.readFileSync(projectionPath),paid=fs.readFileSync(latest)
 const result=await reviewFixture(f)
 assert.equal(fs.existsSync(path.join(f.sandbox,'ep65/research-codex.md')),false,'tampered projection must block before adoption')
 assert.match(JSON.stringify(result),/WORKSPACE_PROJECTION_ORIGINAL_DRIFT|WORKSPACE_PROJECTION_SUPPORT_INVALID/)
 assert.deepEqual(fs.readFileSync(projectionPath),before);assert.deepEqual(fs.readFileSync(latest),paid)
 assert.equal(f.activity.models.length,3);assert.equal(f.activity.external,0)
})

for(const tamper of [false,true])test(`#67 missing managed receipt refuses fenced-original resume before writes (tampered projection=${tamper}, SYNTHETIC)`,async t=>{
 const {f,latest}=await acceptedBeforeAdoption(t,{fence:true})
 const projectionPath=path.join(f.root,'data/ep65-flow/review-producers/B.json'),managed=path.join(f.root,'data/ep65-flow/workspaces/B.json')
 if(tamper){const p=read(projectionPath);p.originalReview.sha256=sha('SYNTHETIC unknown original');fs.writeFileSync(projectionPath,JSON.stringify(p))}
 const original=fs.readFileSync(path.join(f.root,'data/ep65-flow',snapshot({root:f.root}).candidates[0].relative,'candidate-review.md'))
 assert.deepEqual(fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md')),original)
 fs.unlinkSync(managed)
 const projection=fs.readFileSync(projectionPath),paid=fs.readFileSync(latest),review=fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md'))
 const result=await reviewFixture(f)
 assert.equal(fs.existsSync(path.join(f.sandbox,'ep65/research-codex.md')),false,'missing managed evidence must block adoption')
 assert.equal(fs.existsSync(managed),false,'never recreate managed evidence on accepted resume')
 assert.equal(result.gate,undefined);assert.match(JSON.stringify(result),/ENOENT|WORKSPACE_NOT_CURRENT|ACCEPTED_PREFLIGHT_NOT_NOOP/)
 assert.deepEqual(fs.readFileSync(projectionPath),projection);assert.deepEqual(fs.readFileSync(latest),paid);assert.deepEqual(fs.readFileSync(path.join(f.sandbox,'ep65/cowork/review.md')),review)
 assert.equal(f.activity.models.length,3);assert.equal(f.activity.external,0)
})
