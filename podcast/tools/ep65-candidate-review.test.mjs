import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { initializeFlow, registerCandidate, candidateSubject, snapshot, treeDigest, handleRequest, captureAuthor } from './ep65-flow.mjs'
import { armEp65Comparison } from './ep65-candidate-consumer.mjs'
import { runDeliveryJob, deliverySubject, inspectDeliveryEvidence } from './run-podcast-delivery-job.mjs'
import { checkRecordingReady } from './check-recording-ready.mjs'
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const put = (r,p,v) => { const f=path.join(r,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,typeof v==='string'||Buffer.isBuffer(v)?v:JSON.stringify(v));return f }
const read = p => JSON.parse(fs.readFileSync(p,'utf8'))
const NOW = new Date('2026-10-21T17:00:00+08:00') // Synthetic trusted tick clock; never native time override.
function fixture(t) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'ep65-review-synthetic-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const script='# EP.65｜合成測試\n## 第一段｜大盤週報＋本週族群榜\n合成市場觀察。\n## 第二段｜追蹤清單中場問責＋本集主題\n合成比較。\n## 第三段｜持倉動作\n合成持倉。'
 const title='## 推薦標題\nEP.65｜合成測試\n## 節目描述\n合成測試並非真內容驗收。'
 const registry={schema_version:1,active_episode:'ep65',episodes:{ep65:{episode:65,air_date:'2026-10-21',weekday:'wed',slot_type:'wed',status:'in_production',previous_published_episode:'ep64',exception:null}}}
 const code=`import importlib.util,json,sys\nfrom pathlib import Path\np=Path(sys.argv[1]);root=Path(sys.argv[2])\ns=importlib.util.spec_from_file_location('f',p/'ep65-package-proof.test.py');f=importlib.util.module_from_spec(s);s.loader.exec_module(f)\ndoc,pin=f.build_run(root,methods={})\ndoc=json.loads((root/'native.json').read_bytes())\nsources={r['path']:(root/'sources'/r['path']).read_bytes() for r in doc['files']}\nsources['episode-registry.json']=sys.argv[3].encode()\nroles={'cowork_workflow':'cowork-workflow.md','editorial_method':'editorial-method.md','voice_profile':'voice-profile-奎叔.md','voice_lexicon':'voice-lexicon-奎叔.md'}\ninputs=[];required=[]\nfor role,name in roles.items():\n b=('SYNTHETIC METHOD '+role).encode();loc='ep65/cowork/method-snapshots/'+f.sha(b)+'.bin';sources[loc]=b\n inputs.append(dict(role=role,source_path=name,snapshot_path=loc,sha256=f.sha(b),bytes=len(b)))\n required.append(dict(role=role,path=name,sha256=f.sha(b),bytes=len(b),producer_lane='none'))\nfor phase in ['research','writing']:\n b=json.loads(sources['ep65/cowork/brief.'+phase+'.json']);b['required_inputs']=[*required,*[i for i in b['required_inputs'] if i.get('role')=='research_pack']];sources['ep65/cowork/brief.'+phase+'.json']=f.raw(b)\nsources['ep65/cowork/source-freeze.json']=f.raw(dict(schema_version='podcast-source-freeze/v1',episode='ep65',air_date='2026-10-21',brief_research_sha256=f.sha(sources['ep65/cowork/brief.research.json'])))\nsources['ep65/cowork/method-snapshots/manifest.json']=f.raw(dict(schema_version='podcast-bound-method-snapshots/v1',episode='ep65',brief_sha256=f.sha(sources['ep65/cowork/brief.research.json']),inputs=inputs))\ndoc['files']=[]\nfor loc,b in sorted(sources.items()):\n target=root/'sources'/loc;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(b)\n doc['files'].append(dict(path=loc,source_path=next((x['source_path'] for x in inputs if x['snapshot_path']==loc),loc),sha256=f.sha(b),bytes=len(b)))\nprint(f.seal_run(root,doc)[1])`
 const built=spawnSync('python3',['-c',code,import.meta.dirname,path.join(root,'package'),JSON.stringify(registry)],{encoding:'utf8',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}})
 assert.equal(built.status,0,built.stderr);const packageSha=built.stdout.trim()
 put(root,'episode-registry.json',registry);put(root,'tools/episode-types.json',fs.readFileSync(path.join(import.meta.dirname,'episode-types.json')))
 initializeFlow({root,packageDirectory:path.join(root,'package'),expectedPackageSha:packageSha,expectedSkillSha:sha('skill'),gateRoots:Object.fromEntries(['A','B'].map(a=>[a,path.join(root,'data/ep65-flow/sandboxes',a)]))})
 const self={schema_version:'cowork-self-review/1',episode:'ep65',reviewed_at:'2026-10-21T08:00:00Z',sources:Object.fromEntries([['research',fs.readFileSync(path.join(root,'package/sources/ep65/cowork/staged/research-pack.md'))],['script',script],['title',title]].map(([k,v])=>[k,{sha256:sha(v)}])),answers:Object.fromEntries(['promise','sequence','listener','delivery'].map(k=>[k,{answer:'SYNTHETIC authored answer',anchor:'合成市場觀察。'}])),lessons:{applied:[],next_check:'SYNTHETIC no lessons'},blocking_findings:[]}
 const values={'broadcast-script.md':script,'candidate-review.md':JSON.stringify(self),'title-and-description.md':title}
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
   for(const p of ['research-claude.md','research-codex.md','editorial-debate.md','editorial-thesis.md','audience-brief.json','rundown.md','script-focus-contract.json'])put(sandbox,`${job}/proposal-${n}/${p}`,p==='research-claude.md'?'SYNTHETIC runner Claude memo only':`SYNTHETIC ${p}`)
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
