// Offline models, real adoption evidence and real card gates. No Notion client.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {runDeliveryJob,deliverySubject} from '../run-podcast-delivery-job.mjs'
import {inspectDeliveryEvidence} from '../lib/delivery-evidence-read.mjs'
import {resolveWednesdayMarketProjection} from '../lib/wednesday-market-projection.mjs'
import {acquireGuard,releaseGuard} from '../cowork-session-guard.mjs'
import {fullCardSourceSnapshot,cardSubject,runCardJob,draftProjectionDigest} from '../run-podcast-card-job.mjs'
import {productionCost} from '../report-podcast-production-cost.mjs'
import {acquireCardWriter} from '../lib/card-writer-lease.mjs'
import {fixtureFontPin} from './card-font-fixture-snapshot.mjs'
const sha=x=>crypto.createHash('sha256').update(x).digest('hex')
const digest=x=>sha(JSON.stringify(x))
export async function adoptSyntheticFullManuscript(root,{prepared=false,now=new Date('2026-10-02T22:45:00+08:00')}={}) {
 const ep='ep60',job=`data/delivery-jobs/${ep}`
 const write=(p,v)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),typeof v==='string'?v:JSON.stringify(v,null,2)+'\n')}
 if(!prepared) {
 write(`${ep}/cowork/staged/broadcast-script.md`,'# 第一段\n兩市買盤與營收的差距。\n# 第二段\n本週事件回顧。\n<!-- friday-outlook -->\n下週觀察合成產業的營收是否跟上買盤。\n# 第三段\n現金觀察。')
 write(`${ep}/cowork/staged/title-and-description.md`,'## 推薦標題\nEP.60｜合成離線流程\n## 節目描述\n合成資料，非實際市場結論。非投資建議。')
 write(`${ep}/cowork/staged/cowork-self-review.md`,'Offline self-review fixture.\n')
 write(`${ep}/cowork/review.md`,'Offline self-review fixture; author inspect isolated, adoption/version/signature gates are real.\n')
 const writing=JSON.parse(fs.readFileSync(path.join(root,`${ep}/cowork/brief.writing.json`)))
 writing.optional_inputs=[];write(`${ep}/cowork/brief.writing.json`,writing)
 }
 const runner=async(file,args,opts)=>{
  if(file!=='/bin/bash') {
   // Native recording gate is expected to reject this synthetic manuscript.
   const r=spawnSync(file,args,{cwd:opts.cwd,env:opts.env,encoding:'utf8'});fs.appendFileSync(opts.log,(r.stdout??'')+(r.stderr??''));return {code:r.status??1,group_gone:true}
  }
  const state=JSON.parse(fs.readFileSync(path.join(root,job,'latest.json'))),n=state.attempts,prompt=fs.readFileSync(args.at(-1),'utf8'),name=path.basename(args.at(-1))
  const round=state.rounds.at(-1),echo={snapshot_sha256:/"snapshot_sha256":"([a-f0-9]{64})"/u.exec(prompt)?.[1],review_scope_sha256:/"review_scope_sha256":"([a-f0-9]{64})"/u.exec(prompt)?.[1]}
  if(name===`claude-${n}.md`) {
   write(`${job}/claude-review-${n}.md`,'Offline Claude fixture review: source and counterevidence inspected synthetically. '.repeat(8))
   write(`${job}/claude-initial-${n}.json`,{round:n,input_sha256:state.input_sha256,review_context_sha256:round.reviewer_context.sha256,verdict:'ACCEPT',issues:[],...echo})
  } else {
   if(name===`codex-${n}.md`) {
    for(const key of ['research-codex.md','editorial-debate.md','editorial-thesis.md','rundown.md','script-focus-contract.json'])write(`${job}/proposal-${n}/${key}`,'Offline synthetic support: not publishable content. '.repeat(10))
   }
   const candidates=path.join(root,job,`round-${n}/voice-candidates.json`),ledger=JSON.parse(fs.readFileSync(candidates))
   const verdict={verdict:'ACCEPT',subject_sha256:deliverySubject(root,ep,n),issues:[],reason:'Offline synthetic fixture only; no actual editorial or model visual acceptance. '.repeat(3),...echo,voice_defense_audit:{script_sha256:ledger.script_sha256,candidates_sha256:sha(fs.readFileSync(candidates)),dispositions:Object.fromEntries(ledger.candidates.map(row=>[row.id,'KEEP']))}}
   write(`${job}/${name.startsWith('codex-')?'codex-review':'claude-final'}-${n}.json`,verdict)
  }
  fs.appendFileSync(opts.log,'Offline delivery model fixture; no model spend.\n');return {code:0,group_gone:true}
 }
 const marker=path.join(root,ep,'cowork/author-transaction.json');if(!prepared&&fs.existsSync(marker))fs.unlinkSync(marker)
 const state=await runDeliveryJob({podcastDir:root,workspaceRoot:root,episodeArg:ep,now,runner,...(prepared?{}:{inspect:()=>({state:'SELF_REVIEWED_DRAFT'})}),acquire:opts=>acquireGuard({...opts,actor:'code'}),release:releaseGuard,reconcile:()=>{},notionClient:()=>assert.fail('no Notion writes'),notifyRecordable:()=>assert.fail('no notifications')})
 assert.ok(state.accepted,JSON.stringify({status:state.status,error:state.error}))
 const proof=inspectDeliveryEvidence(root,ep,{marketProjection:resolveWednesdayMarketProjection})
 assert.equal(proof?.ok,true,JSON.stringify(proof))
 return state
}
export async function drawRemainingSyntheticCards(root,env,{reviewedAt='2026-10-03(Sat) 00:35:00'}={}) {
 const ep='ep60',write=(p,v)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),typeof v==='string'?v:JSON.stringify(v,null,2)+'\n')}
 const run=(name,args)=>{const r=spawnSync(process.execPath,[path.join(root,'tools',name+'.mjs'),ep,...args],{cwd:root,env,encoding:'utf8'});if(r.status)throw Error(name+': '+r.stdout+r.stderr);return r.stdout+r.stderr}
 for(const scope of ['每週台股大小事','上週大小事開獎'])fs.mkdirSync(path.join(root,ep,scope),{recursive:true})
 const preparedScopes=[]
 const {chromium}=await import('playwright')
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']})
 try {
 const manifest=JSON.parse(fs.readFileSync(path.join(root,ep,'deliverables.json'))),config=JSON.parse(fs.readFileSync(path.join(root,ep,'card-qa.config.json')))
 for(const [role,scope]of [['weekly_taiwan_watch','每週台股大小事'],['weekly_event_review','上週大小事開獎']]) {
  const html=`<!doctype html><html><head><style>body{margin:0;font-family:'Noto Sans TC',sans-serif}.card{box-sizing:border-box;width:1080px;height:1080px;padding:90px;background:#f4eee1;color:#23201b}.card:last-child{background:#23201b;color:#f4eee1}h1{font-size:64px;line-height:1.3}p{font-size:38px;line-height:1.6}</style></head><body>`+Array.from({length:4},(_,i)=>`<section class="card" data-role="${['cover','event','review','checkpoint'][i]}" id="card${i+1}"><h1>${scope}：買盤上來，營收跟上了嗎？</h1><p>合成離線圖卡第 ${i+1} 頁。公司獲利與股價仍有差距，下次營收公布再核對。</p><p>下一個驗證點：2026-10-08(Thu) 收盤資料。</p></section>`).join('')+'</body></html>'
  const rel=`${scope}/cards.html`;write(`${ep}/${rel}`,html)
  const font=await fixtureFontPin(path.join(root,ep,rel))
  // fixtureFontPin records the real locally available font bytes.
  const page=await browser.newPage({viewport:{width:1080,height:1080},deviceScaleFactor:1})
  await page.goto('file://'+path.join(root,ep,rel));await page.evaluate(()=>document.fonts.ready)
  const artifacts={source_html:rel}
  for(let i=1;i<=4;i++){const image=`${scope}/card-${i}.png`;await page.locator(`#card${i}`).screenshot({path:path.join(root,ep,image)});artifacts[`card${i}`]=image}
  await page.close();manifest.artifacts[role]=artifacts
  config.scopes[role]={allowed_canvas:[[1080,1080]],font_integrity:font}
  write(`${ep}/deliverables.json`,manifest);write(`${ep}/card-qa.config.json`,config)
  preparedScopes.push(scope)
 }
 for(const scope of preparedScopes){
  run('check-card-process',['--scope',scope,'--init'])
  const receipt=JSON.parse(fs.readFileSync(path.join(root,ep,'card-process-receipt.json'))),review=receipt.reviews.find(r=>r.scope===scope)
  const methods=JSON.parse(fs.readFileSync(path.join(root,ep,'cowork/method-snapshots/manifest.json')))
  review.reviewers=['Claude offline fixture','Codex offline fixture'];review.reviewed_at=reviewedAt;review.audited=[...methods.inputs.filter(i=>['audience_and_tone','voice_profile','card_format_system'].includes(i.role)).map(i=>i.snapshot_path),`${ep}/audience-brief.json`]
  for(const id of Object.keys(review.items))review.items[id]={status:'pass',note:`${id} synthetic fixture; not actual model visual review. `.repeat(3)}
  review.items['CARD-COVER-02']={status:'pass',note:'主標：買盤上來，營收跟上了嗎？\n具體錨點：買盤與營收\n觀眾問題：獲利能否跟上\n淘汰平淡候選：事件總表；沒有觀眾衝突'}
  write(`${ep}/card-process-receipt.json`,receipt)
  run('check-visual-signoff',['--sign','Offline fixture reviewer','--scope',scope])
 }
 }finally{await browser.close()}
 // Use the existing audited scope extension producer, never overwrite a receipt.
 const args=['--record','--scope-extend','--reason','offline fixture remaining two roles after exact research import']
 const preview=spawnSync(process.execPath,[path.join(root,'tools/check-card-source-alignment.mjs'),ep,...args,'--subject-preview'],{cwd:root,env,encoding:'utf8'})
 const text=preview.stdout+preview.stderr,subject=/SCOPE_EXTENSION_SUBJECT_SHA256=([a-f0-9]{64})/u.exec(text)?.[1]
 assert.equal(preview.status,3,text);assert.ok(subject,text)
 for(const who of ['claude','codex'])write(`${ep}/reviews/${who}-remaining-scope.md`,`SCOPE_EXTENSION_REVIEW: v1\nREVIEWER: ${who==='claude'?'Claude':'Codex'}\nREVIEW_SUBJECT_SHA256: ${subject}\nDECISION: PASS\nOffline synthetic fixture signatures.\n`)
 run('check-card-source-alignment',[...args,'--review-evidence','reviews/claude-remaining-scope.md','--review-evidence','reviews/codex-remaining-scope.md'])
}
export async function exerciseFullContinuation(t,root,{spent=true,adopt=true,now=new Date('2026-10-03T00:40:00+08:00')}={}) {
 if(adopt) await adoptSyntheticFullManuscript(root)
 const scopeDir=path.join(root,'data/research-card-jobs/ep60'),scopeBefore=fs.readFileSync(path.join(scopeDir,'latest.json'))
 const state=JSON.parse(scopeBefore),protectedFiles=new Map([...Object.keys(state.output_sha256).filter(p=>p!=='card-qa.config.json').map(p=>`ep60/${p}`),...fs.readdirSync(scopeDir).filter(p=>p.endsWith('.json')||p.endsWith('.jsonl')||p.endsWith('.log')).map(p=>`data/research-card-jobs/ep60/${p}`)].map(p=>[p,fs.readFileSync(path.join(root,p))]))
 let calls=0,reject=false
 const runner=async(file,args,opts)=>{
  if(path.basename(args[0]).startsWith('launch-')) {
   calls++;const prompt=fs.readFileSync(args.at(-1),'utf8'),name=path.basename(args.at(-1)),provider=path.basename(args[0]).includes('claude')?'claude':'codex'
   const n=JSON.parse(fs.readFileSync(path.join(root,'data/card-jobs/ep60/full-episode/latest.json'))).attempts
   if(/^producer-/u.test(name))await drawRemainingSyntheticCards(root,opts.env,{reviewedAt:now.toISOString()})
   const target=/若不同意請在 (.+?\.md)/u.exec(prompt)?.[1]??path.join(root,'data/card-jobs/ep60/full-episode',`${provider}${name.startsWith('claude-final-')?'-final':''}-review-${n}.md`)
   const nonce=[...prompt.matchAll(/CARD_REVIEW_RUN_NONCE: ([a-f0-9]{32})/gu)].at(-1)?.[1]
   fs.writeFileSync(target,`CARD_REVIEW_VERDICT: ${reject?'REJECT':'ACCEPT'}\nCARD_SUBJECT_SHA256: ${cardSubject(root,'ep60',['friday_carousel','weekly_taiwan_watch','weekly_event_review'])}\nCARD_SOURCE_SHA256: ${digest(fullCardSourceSnapshot(root,'ep60'))}\nCARD_DRAFT_PROJECTION_SHA256: ${/CARD_DRAFT_PROJECTION_SHA256: ([a-f0-9]{64})/u.exec(prompt)?.[1]}\nREVIEWER: ${provider==='claude'?'Claude':'Codex'}\nCARD_REVIEW_RUN_NONCE: ${nonce}\nOffline fixture full three-role review.\n`)
   fs.appendFileSync(opts.log,'Offline model fixture; cost unknown.\n');return {code:0,group_gone:true}
  }
  const r=spawnSync(file,args,{cwd:opts.cwd,encoding:'utf8',env:opts.env});fs.appendFileSync(opts.log,(r.stdout??'')+(r.stderr??''));return {code:r.status??1,group_gone:true}
 }
 const options={podcastDir:root,workspaceRoot:root,now,runner}
 let tick=0
 const invoke=extra=>runCardJob({...options,now:new Date(now.getTime()+tick++*60_000),...extra})
 const first=await invoke()
 if(spent){
  assert.equal(first.reason,'automatic_review_budget_exhausted',JSON.stringify({status:first.status,reason:first.reason,error:first.error,steps:first.steps}));assert.equal(calls,0)
 }
 if(spent) {
  const writer=acquireCardWriter(root,'ep60')
  try{await drawRemainingSyntheticCards(root,{...process.env,JCV_CARD_WRITER_LEASE:writer.lease},{reviewedAt:now.toISOString()})}finally{writer.release()}
  // Three roles exist but neither a partial proof nor unsigned manual files
  // can make the full lane green.
  const unsigned=await invoke({check:true})
  assert.notEqual(unsigned.status,'ALREADY_VERIFIED')
  const dir=path.join(root,'data/card-jobs/ep60/full-episode')
  const sign=()=>{for(const who of ['claude','codex'])fs.writeFileSync(path.join(dir,`manual-${who}-review.md`),`CARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${cardSubject(root,'ep60',['friday_carousel','weekly_taiwan_watch','weekly_event_review'])}\nCARD_SOURCE_SHA256: ${digest(fullCardSourceSnapshot(root,'ep60'))}\nCARD_DRAFT_PROJECTION_SHA256: ${draftProjectionDigest(root,'ep60')}\nOffline repair request, not a model signature.\n`)}
  sign()
  const completed=await invoke()
  assert.equal(completed.status,'CARDS_VERIFIED',JSON.stringify({status:completed.status,reason:completed.reason,error:completed.error,steps:completed.steps}))
  assert.equal(calls,2,'manual path confirms both reviewers but never buys a drawing round')
  const checked=await invoke({check:true})
  assert.equal(checked.status,'ALREADY_VERIFIED',JSON.stringify({status:checked.status,error:checked.error,research:checked.research_lane?.status}))
  const fullState=JSON.parse(fs.readFileSync(path.join(dir,'latest.json')))
  const rawFile=path.join(root,fullState.review_paths[0]),original=fs.readFileSync(rawFile)
  fs.appendFileSync(rawFile,'\n')
  const drift=await invoke({check:true})
  assert.notEqual(drift.status,'ALREADY_VERIFIED','full three-role review raw drift must revoke verification')
  fs.writeFileSync(rawFile,original)
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'latest.json'))).attempts,state.attempts)
 } else assert.equal(first.status,'CARDS_VERIFIED',JSON.stringify({status:first.status,reason:first.reason,error:first.error,steps:first.steps}))
 for(const [rel,bytes]of protectedFiles)assert.deepEqual(fs.readFileSync(path.join(root,rel)),bytes,rel)
 assert.deepEqual(fs.readFileSync(path.join(scopeDir,'latest.json')),scopeBefore)
 assert.equal(productionCost(root,'ep60').total_cost_usd,null)
 return {first,protectedFiles,runner,options,getCalls:()=>calls}
}
