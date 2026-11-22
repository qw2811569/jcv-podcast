import {bindResearchCardOwner} from './lib/research-card-lane.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { amendFridayCopy, resolveFridayCopy, copySubject, COPY_CSS } from './lib/friday-copy-amendment.mjs'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { prepareFridayRelease } from './prepare-friday-release.mjs'
import { inspectCardSets, runCardJob } from './run-podcast-card-job.mjs'
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const json = x => JSON.stringify(x, null, 2) + '\n'
function fixture(t,{scoped=false}={}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-amend-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const ep = 'ep62', dir = `${ep}/下週族群風向`, job = scoped ? bindResearchCardOwner(root,ep).directory : `data/card-jobs/${ep}`
  const write = (rel,b) => { fs.mkdirSync(path.dirname(path.join(root,rel)),{recursive:true}); fs.writeFileSync(path.join(root,rel),b) }
  const read = rel => fs.readFileSync(path.join(root,rel))
  const html = `${dir}/EP62-下週族群風向.html`, card = `${dir}/card-data.json`, png = `${dir}/EP62-下週族群風向-01-封面.png`
  write(html, '<html data-draft="false" data-release-ready="true" data-issued-at="2026-10-10"><style>body{color:red}</style><section data-role="cover"><p class="cover-sub">原副標</p></section><section data-role="quadrants"><h2 class="inner-title">原標題</h2><article data-quadrant="1"><h3>值得埋伏</h3></article><article data-quadrant="2">2330 台積電</article></section></html>\n')
  write(card,json({episode:'EP62',ranking:[{code:'2330',score:1}],q1_research_issuance:{state:'MISSED_ISSUANCE',issuance_ref:null},generated_from:{'scan.json':'ref'}}))
  write(png,'png original')
  for (const name of ['frozen-calls','forecast-contracts','selection-validation-issuance']) write(`${ep}/${name}.json`, json({calls:[{call_id:'EP62-2330',code:'2330',name:'台積電'}]}))
  write(`${ep}/published-calls.json`,json({card_source:html,card_html_sha256:sha(read(html)),published_at:null,forecast_role_policy:'quadrants-v2',assets:[{file:path.basename(png),sha256:sha(read(png)),bytes:read(png).length}],calls:[{call_id:'EP62-2330',code:'2330',name:'台積電'}]}))
  const outputs=Object.fromEntries([html,card,`${ep}/frozen-calls.json`,`${ep}/forecast-contracts.json`,`${ep}/published-calls.json`,`${ep}/selection-validation-issuance.json`].map(r=>[r,sha(read(r))]))
  write(`${job}/friday-release.jsonl`,JSON.stringify({stage:'FROZEN',episode:ep,outputs})+'\n')
  write('episode-registry.json',json({schema_version:1,active_episode:ep,episodes:{ep62:{episode:62,air_date:'2026-10-09',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep61',exception:null}}}))
  fs.mkdirSync(path.join(root,'tools/lib'),{recursive:true})
  fs.copyFileSync(path.join(import.meta.dirname,'episode-types.json'),path.join(root,'tools/episode-types.json'))
  const originalReceipt=read(`${job}/friday-release.jsonl`)
  const accept = (copy='本週研究結論：不選股（未正式發行）', mutate=()=>{}) => {
    const current=resolveFridayCopy({podcastDir:root,episodeArg:ep})
    let h=read(html).toString().replace(/<span class="research-conclusion">[^<]*<\/span>/gu,'').replace(COPY_CSS,'')
    h=h.replace('</style>',COPY_CSS+'</style>').replace('</p>',`<span class="research-conclusion">${copy}</span></p>`).replace('</h2>',`<span class="research-conclusion">${copy}</span></h2>`).replace(/(<article data-quadrant="1"><h3>)[^<]*(<\/h3>)/u,`$1${copy}$2`)
    const c=JSON.parse(read(card)); c.presentation={q1_research_conclusion:copy}
    const files={[html]:h,[card]:json(c),...Object.fromEntries(current.snapshot.assets.map(asset=>{const rel=`${dir}/${asset.file}`;return [rel,rel===png?`png ${copy}`:read(rel)]}))}
    mutate(files,c)
    const candidate_files={}
    for(const [rel,bytes] of Object.entries(files)){const candidate=`${job}/candidate/${path.basename(rel)}`;write(candidate,bytes);candidate_files[rel]=candidate}
    const acceptance={schema_version:'friday-copy-acceptance/v1',episode:ep,ruling:'R064',amended_at:'2026-10-11T01:00:00Z',base_receipt_sha256:current.base_receipt_sha256,parent_sha256:current.latest?.sha256??current.base_receipt_sha256,outputs:Object.fromEntries(Object.entries(files).sort().map(([r,b])=>[r,sha(b)])),candidate_files,protected_sha256:current.protected_sha256,reviews:[]}
    acceptance.subject=copySubject(acceptance)
    for(const reviewer of ['Codex','Claude']){const rel=`${job}/${reviewer}-${acceptance.subject}.md`;write(rel,`REVIEWER: ${reviewer}\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${acceptance.subject}\nCOPY_VISUAL_1080_240: PASS\n`); acceptance.reviews.push({reviewer,path:rel,sha256:sha(read(rel))})}
    const acceptedPath=`${job}/accept-${acceptance.subject}.json`;write(acceptedPath,json(acceptance));return {acceptedPath,acceptance,files}
  }
  const run = a => amendFridayCopy({podcastDir:root,episodeArg:ep,acceptedPath:a.acceptedPath})
  return {root,ep,html,card,png,job,write,read,accept,run,originalReceipt}
}
test('合法文案修訂、下游當版、原收據及 calls bytes 不變、冪等及第二版鏈',t=>{
 const f=fixture(t),a=f.accept(),before=f.read('ep62/published-calls.json')
 assert.equal(f.run(a).status,'AMENDED')
 assert.deepEqual(f.read(`${f.job}/friday-release.jsonl`),f.originalReceipt)
 assert.deepEqual(f.read('ep62/published-calls.json'),before)
 const v=resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep})
 assert.equal(v.snapshot.card_html_sha256,sha(f.read(f.html)))
 assert.equal(v.snapshot.assets[0].sha256,sha(f.read(f.png)))
 assert.equal(f.run(a).status,'ALREADY_AMENDED')
 const b=f.accept('本週研究結論：不選股，未正式發行')
 assert.equal(f.run(b).status,'AMENDED')
 const next=resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep})
 assert.equal(next.entries.length,2);assert.equal(next.latest.parent_sha256,v.latest.sha256)
})
for(const field of ['code','score','ranking-order','source-ref','calls','roster'])test(`BLOCK 選股漂移 ${field}`,t=>{
 const f=fixture(t),a=f.accept(undefined,(files,c)=>{
 if(field==='code')c.ranking[0].code='2317'
 if(field==='score')c.ranking[0].score=9
 if(field==='ranking-order')c.ranking.reverse().push({code:'2317'})
 if(field==='source-ref')c.generated_from['scan.json']='new'
 if(field==='calls'||field==='roster')c[field]=['2317']
 files[f.card]=json(c)
 })
 assert.equal(f.run(a).status,'BLOCKED');assert.deepEqual(f.read(`${f.job}/friday-release.jsonl`),f.originalReceipt)
})
for(const reviewer of ['Codex','Claude'])test(`BLOCK 缺 ${reviewer} ACCEPT`,t=>{
 const f=fixture(t),a=f.accept();a.acceptance.reviews=a.acceptance.reviews.filter(r=>r.reviewer!==reviewer);f.write(a.acceptedPath,json(a.acceptance))
 assert.equal(f.run(a).status,'BLOCKED')
})
test('BLOCK HTML 股票、排序、CSS 或 marker 改動',async t=>{
 for(const change of [h=>h.replace('2330','2317'),h=>h.replace('color:red','color:blue'),h=>h.replace('data-issued-at="2026-10-10"','data-issued-at="2026-10-11"')])await t.test('不可呈現文案以外改動',st=>{const f=fixture(st),a=f.accept(undefined,files=>{files[f.html]=change(files[f.html])});assert.equal(f.run(a).status,'BLOCKED')})
})
test('竄改收據、原收據、審查原文、選股原件、archive 及截斷鏈均 fail closed',async t=>{
 for(const target of ['entry','base','review','frozen','archive','truncate'])await t.test(target,st=>{
 const f=fixture(st),a=f.accept();assert.equal(f.run(a).status,'AMENDED')
 const v=resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep})
 if(target==='entry')f.write(v.chain_path,f.read(v.chain_path).toString().replace('R064','R065'))
 if(target==='base')fs.appendFileSync(path.join(f.root,f.job,'friday-release.jsonl'),' ')
 if(target==='review')fs.appendFileSync(path.join(f.root,a.acceptance.reviews[0].path),'tamper')
 if(target==='frozen')fs.appendFileSync(path.join(f.root,'ep62/frozen-calls.json'),' ')
 if(target==='archive')fs.appendFileSync(path.join(f.root,v.latest.before_files[f.html]),' ')
 if(target==='truncate')f.write(v.chain_path,'')
 assert.throws(()=>resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep}))
 })
})
test('崩潰留下 planned 收據時下游擋住；相同修訂續跑不覆寫第三種 bytes',t=>{
 const f=fixture(t),a=f.accept();assert.throws(()=>amendFridayCopy({podcastDir:f.root,episodeArg:f.ep,acceptedPath:a.acceptedPath,onWrite:()=>{throw Error('crash')}}),/crash/)
 assert.throws(()=>resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep}))
 assert.equal(f.run(a).status,'AMENDED')
})

test('真實下游 CLI 讀到修訂版；所有圖卡 gate、release 及 inventory 拒絕壞鏈', async t=>{
 const f=fixture(t),a=f.accept();assert.equal(f.run(a).status,'AMENDED')
 fs.cpSync(import.meta.dirname,path.join(f.root,'tools'),{recursive:true})
 fs.symlinkSync(path.resolve(import.meta.dirname,'../../node_modules'),path.join(f.root,'node_modules'),'dir')
 const names=['verify-published-calls','freeze-published-calls','check-card-qa','check-visual-signoff','check-card-process','check-card-source-alignment','check-ep-deliverables']
 for(const name of names)fs.copyFileSync(path.join(import.meta.dirname,`${name}.mjs`),path.join(f.root,'tools',`${name}.mjs`))
 const cli=name=>spawnSync(process.execPath,[path.join(f.root,'tools',`${name}.mjs`),...(name==='check-ep-deliverables'?[path.join(f.root,f.ep),'--slot','fri']:[f.ep])],{cwd:f.root,encoding:'utf8'})
 assert.equal(cli('verify-published-calls').status,0)
 assert.equal(cli('freeze-published-calls').status,0)
 assert.equal(prepareFridayRelease({podcastDir:f.root,episodeArg:f.ep}).status,'PREPARED')
 const v=resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep})
 f.write(v.chain_path,f.read(v.chain_path).toString().replace('R064','R065'))
 for(const name of names){const run=cli(name);assert.notEqual(run.status,0,name);assert.match(run.stdout+run.stderr,/COPY_AMENDMENT BLOCK/u,name)}
 assert.equal(prepareFridayRelease({podcastDir:f.root,episodeArg:f.ep}).status,'BLOCKED')
 assert.throws(()=>inspectCardSets(f.root,{episodeArg:f.ep}),/COPY_AMENDMENT BLOCK/u)
 const job=await runCardJob({podcastDir:f.root,workspaceRoot:f.root,episodeArg:f.ep,check:true})
 assert.equal(job.status,'RELEASE_BLOCKED');assert.match(job.error,/COPY_AMENDMENT BLOCK/u)
})

test('僅刪除修訂鏈末行並恢復舊 bytes，版本索引不符必擋',t=>{
 const f=fixture(t),a=f.accept();assert.equal(f.run(a).status,'AMENDED')
 const b=f.accept('本週研究結論：不選股，未正式發行');assert.equal(f.run(b).status,'AMENDED')
 const v=resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep})
 const lines=f.read(v.chain_path).toString().trimEnd().split('\n');f.write(v.chain_path,lines[0]+'\n')
 for(const [rel,archive] of Object.entries(v.latest.before_files))f.write(rel,f.read(archive))
 assert.throws(()=>resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep}),/修訂版本索引|修訂鏈/u)
})

test('既有發布工具只追加發布欄位時仍驗修訂；改 calls 或版本釘選仍 BLOCK',t=>{
 const f=fixture(t),a=f.accept();assert.equal(f.run(a).status,'AMENDED')
 const v=resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep}),s=JSON.parse(f.read('ep62/published-calls.json'))
 s.published_at='2026-10-11 12:00:00';s.published_urls=['https://example.test/card'];s.scored_population_union=['2330']
 s.published_versions=[{version:1,published_at:s.published_at,url:s.published_urls[0],card_html_sha256:v.snapshot.card_html_sha256,calls:['2330'],correction:null,proof:{type:'url_claimed',verified_at:null}}]
 f.write('ep62/published-calls.json',json(s));assert.equal(resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep}).snapshot.published_at,s.published_at)
 s.calls[0].code='2317';f.write('ep62/published-calls.json',json(s));assert.throws(()=>resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep}))
})

for(const [label,change] of [
 ['CSS移入個股attr',h=>h.replace(COPY_CSS,'').replace('data-quadrant="2"',`data-quadrant="2" data-source-status="新訊號${COPY_CSS}"`)],
 ['CSS移入股票文字',h=>h.replace(COPY_CSS,'').replace('2330 台積電',`2330${COPY_CSS} 台積電`)],
 ['span加class',h=>h.replace('class="research-conclusion"','class="research-conclusion o cover-title"')],
 ['span移到副標開頭',h=>h.replace(/(原副標)(<span class="research-conclusion">[^<]*<\/span>)/u,'$2$1')]
])test(`Claude反例 ${label} 必 BLOCK`,t=>{const f=fixture(t),a=f.accept(undefined,files=>{files[f.html]=change(files[f.html])});assert.equal(f.run(a).status,'BLOCKED')})
for(const copy of ['本週研究結論：埋伏２３３０（未正式發行）','本週研究結論：埋伏台積電（未正式發行）'])test(`Claude反例 文案${copy} 必 BLOCK`,t=>{const f=fixture(t),a=f.accept(copy);assert.equal(f.run(a).status,'BLOCKED')})
test('Claude反例 下游也驗卡②③ PNG 不可變，不只 writer',t=>{
 const f=fixture(t),opening='ep62/下週族群風向/EP62-下週族群風向-02-上週開獎.png'
 f.write(opening,'opening original')
 const snap=JSON.parse(f.read('ep62/published-calls.json'));snap.assets.push({file:path.basename(opening),sha256:sha(f.read(opening)),bytes:f.read(opening).length});f.write('ep62/published-calls.json',json(snap))
 const release=JSON.parse(f.read(`${f.job}/friday-release.jsonl`));release.outputs['ep62/published-calls.json']=sha(f.read('ep62/published-calls.json'));f.write(`${f.job}/friday-release.jsonl`,JSON.stringify(release)+'\n');f.originalReceipt=f.read(`${f.job}/friday-release.jsonl`)
 // Use the fixture's existing single-image acceptance after temporarily keeping
 // only that asset, then add the signed unchanged second asset to the plan.
 const a=f.accept();a.files[opening]='opening changed';a.acceptance.outputs[opening]=sha(a.files[opening]);a.acceptance.candidate_files[opening]=`${f.job}/candidate/${path.basename(opening)}`;f.write(a.acceptance.candidate_files[opening],a.files[opening]);a.acceptance.subject=copySubject(a.acceptance)
 for(const r of a.acceptance.reviews){f.write(r.path,`REVIEWER: ${r.reviewer}\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${a.acceptance.subject}\nCOPY_VISUAL_1080_240: PASS\n`);r.sha256=sha(f.read(r.path))}f.write(a.acceptedPath,json(a.acceptance))
 assert.equal(f.run(a).status,'BLOCKED')
})
test('Claude反例 跨集來源後續正常更新，修訂仍只驗原件 archive；自己選股仍不能漂移',t=>{
 const f=fixture(t),rel='ep60/published-calls.json';f.write(rel,json({calls:[{code:'2330'}],published_at:null}))
 const card=JSON.parse(f.read(f.card));card.generated_from[rel]=sha(f.read(rel));f.write(f.card,json(card))
 const release=JSON.parse(f.read(`${f.job}/friday-release.jsonl`));release.outputs[f.card]=sha(f.read(f.card));f.write(`${f.job}/friday-release.jsonl`,JSON.stringify(release)+'\n');f.originalReceipt=f.read(`${f.job}/friday-release.jsonl`)
 const a=f.accept(),result=f.run(a);assert.equal(result.status,'AMENDED',result.error)
 f.write(rel,json({calls:[{code:'2330'}],published_at:'2026-10-11 12:00:00'}))
 assert.doesNotThrow(()=>resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep}))
 const v=resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep})
 f.write(`data/card-jobs/ep62/copy-versions/base-${v.base_receipt_sha256}/sources/${rel}`,'tamper')
 assert.throws(()=>resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep}))
})

test('Claude反例 手改鏈、seal與合成双簽，reader仍重驗卡② bytes',t=>{
 const f=fixture(t),opening='ep62/下週族群風向/EP62-下週族群風向-02-上週開獎.png';f.write(opening,'opening original')
 const snap=JSON.parse(f.read('ep62/published-calls.json'));snap.assets.push({file:path.basename(opening),sha256:sha(f.read(opening)),bytes:f.read(opening).length});f.write('ep62/published-calls.json',json(snap))
 const release=JSON.parse(f.read(`${f.job}/friday-release.jsonl`));release.outputs['ep62/published-calls.json']=sha(f.read('ep62/published-calls.json'));f.write(`${f.job}/friday-release.jsonl`,JSON.stringify(release)+'\n')
 const a=f.accept(),result=f.run(a);assert.equal(result.status,'AMENDED',result.error)
 const v=resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep}),e=v.latest,oldSubject=e.subject
 a.acceptance.outputs[opening]=sha('tampered opening');a.acceptance.subject=copySubject(a.acceptance)
 for(const r of a.acceptance.reviews){f.write(r.path,`REVIEWER: ${r.reviewer}\nCARD_REVIEW_VERDICT: ACCEPT\nCARD_SUBJECT_SHA256: ${a.acceptance.subject}\nCOPY_VISUAL_1080_240: PASS\n`);r.sha256=sha(f.read(r.path))}
 f.write(a.acceptedPath,json(a.acceptance));e.outputs=a.acceptance.outputs;e.subject=a.acceptance.subject;e.reviews=a.acceptance.reviews;e.acceptance.sha256=sha(f.read(a.acceptedPath))
 fs.renameSync(path.join(f.root,f.job,'copy-versions',oldSubject),path.join(f.root,f.job,'copy-versions',e.subject))
 for(const field of ['before_files','after_files'])for(const key of Object.keys(e[field]))e[field][key]=e[field][key].replace(oldSubject,e.subject)
 f.write(e.after_files[opening],'tampered opening');f.write(opening,'tampered opening')
 delete e.sha256;e.sha256=sha(JSON.stringify(e));f.write(v.chain_path,JSON.stringify(e)+'\n');f.write(`${f.job}/copy-versions/${e.subject}/receipt.json`,JSON.stringify(e)+'\n')
 assert.throws(()=>resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep}),/下游：卡②③不得改/u)
})

for(const attack of ['change-ref','delete-ref','root-shadow'])test(`Claude R2反例 ${attack} 不得改寫已簽保護集合`,t=>{
 const f=fixture(t),source='ep62/selection-preflight.json';f.write(source,json({codes:['2330']}))
 const card=JSON.parse(f.read(f.card));card.generated_from['selection-preflight.json']=sha(f.read(source));f.write(f.card,json(card))
 const release=JSON.parse(f.read(`${f.job}/friday-release.jsonl`));release.outputs[f.card]=sha(f.read(f.card));f.write(`${f.job}/friday-release.jsonl`,JSON.stringify(release)+'\n')
 const a=f.accept();assert.equal(f.run(a).status,'AMENDED')
 const v=resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep}),e=v.latest,archive=`${f.job}/copy-versions/base-${v.base_receipt_sha256}`
 f.write(source,json({codes:['2317']}))
 if(attack==='root-shadow') {
  f.write('selection-preflight.json',json({codes:['2330']}));f.write(`${archive}/sources/selection-preflight.json`,f.read('selection-preflight.json'))
  e.protected_sha256['selection-preflight.json']=e.protected_sha256[source];delete e.protected_sha256[source]
 }else{
  const original=JSON.parse(f.read(`${archive}/card-data.json`))
  if(attack==='change-ref'){original.generated_from['selection-preflight.json']=sha(f.read(source));e.protected_sha256[source]=sha(f.read(source))}
  else {delete original.generated_from['selection-preflight.json'];delete e.protected_sha256[source]}
  f.write(`${archive}/card-data.json`,json(original))
 }
 delete e.sha256;e.sha256=sha(JSON.stringify(e));f.write(v.chain_path,JSON.stringify(e)+'\n');f.write(`${f.job}/copy-versions/${e.subject}/receipt.json`,JSON.stringify(e)+'\n')
 // Real signed acceptance/review bytes stay untouched throughout the attack.
 assert.equal(sha(f.read(a.acceptedPath)),v.latest.acceptance.sha256)
 assert.throws(()=>resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep}),/COPY_AMENDMENT BLOCK/u)
})
test('來源 basename 固定綁當集路徑，根目錄同名檔不能遮蔽選股原件',t=>{
 const f=fixture(t),source='ep62/selection-preflight.json';f.write(source,json({codes:['2330']}));f.write('selection-preflight.json',f.read(source))
 const card=JSON.parse(f.read(f.card));card.generated_from['selection-preflight.json']=sha(f.read(source));f.write(f.card,json(card))
 const release=JSON.parse(f.read(`${f.job}/friday-release.jsonl`));release.outputs[f.card]=sha(f.read(f.card));f.write(`${f.job}/friday-release.jsonl`,JSON.stringify(release)+'\n')
 const a=f.accept();assert.ok(Object.hasOwn(a.acceptance.protected_sha256,source));assert.ok(!Object.hasOwn(a.acceptance.protected_sha256,'selection-preflight.json'))
})

test('research lane release and later copy amendment share one fixed resolver and preserve original journal',t=>{
 const f=fixture(t,{scoped:true}),a=f.accept(),original=f.read(`${f.job}/friday-release.jsonl`)
 assert.equal(f.run(a).status,'AMENDED')
 const view=resolveFridayCopy({podcastDir:f.root,episodeArg:f.ep})
 assert.equal(view.chain_path,`${f.job}/friday-copy-amendments.jsonl`)
 assert.deepEqual(f.read(`${f.job}/friday-release.jsonl`),original)
 assert.equal(fs.existsSync(path.join(f.root,'data/card-jobs/ep62/friday-release.jsonl')),false)
})
