import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fridayPairFixture } from './testlib/friday-pair-fixture.mjs'
import { sealFridayReviewPair, readFridayReviewPair } from './lib/friday-review-pair-journal.mjs'
const api=()=>import('./lib/friday-typed-repair-findings.mjs')
const roles=['friday_carousel','weekly_taiwan_watch','weekly_event_review']
for(const role of roles)test(`${role} original pair → typed numeric mismatch, readonly and ineligible`,async t=>{
 const f=fridayPairFixture(t,role),j=sealFridayReviewPair(f.options),before=fs.readFileSync(path.join(f.root,j.journal_ref.path)),a=await api()
 const result=a.inspectFridayTypedRepairFindings(f.options)
 assert.equal(result.status,'TYPED_FINDINGS_VERIFIED');assert.deepEqual(result.blockers,[])
 assert.equal(result.repair_eligible,false);assert.equal(result.formal,false);assert.equal(result.valid_defects.length,1)
 assert.deepEqual(result.valid_defects[0],{...f.defect,provider:'claude',review_ref:j.reviews[0].review_ref,findings_ref:j.reviews[0].findings_ref,journal_ref:j.journal_ref,repair_eligible:false,formal:false})
 assert.deepEqual(readFridayReviewPair(f.options),j);assert.deepEqual(fs.readFileSync(path.join(f.root,j.journal_ref.path)),before)
})
const mutations={
 'observed differs from target':d=>{d.target.observed=9},
 'expected differs from evidence':d=>{d.evidence.expected=9},
 'claimed equal numbers':d=>{d.evidence.expected=12},
 'unknown kind':d=>{d.kind='visual/v1'},
 'unknown defect key':d=>{d.approved=true},
 'schema alias':d=>{d.id=d.defect_id;delete d.defect_id},
 'incomplete locator':d=>{delete d.target.pointer},
 'unknown locator key':d=>{d.target.file='card-data.json'},
 'unknown ref key':d=>{d.target.ref.alias=true},
 'wrong SHA':d=>{d.target.ref.sha256='0'.repeat(64)},
 'wrong bytes':d=>{d.evidence.ref.bytes++},
 'traversal':d=>{d.target.ref.path='../card-data.json'},
 'basename only':d=>{d.target.ref.path='card-data.json'},
 'mutable latest':d=>{d.evidence.ref.path='latest.json'},
 'target is source':d=>{d.target.ref=d.evidence.ref},
 'source is target':d=>{d.evidence.ref=d.target.ref},
 'no evidence':d=>{delete d.evidence},
 'invalid pointer':d=>{d.target.pointer='cards/0/value'},
 'bad escape':d=>{d.target.pointer='/a~2b'},
 'array leading zero':d=>{d.target.pointer='/cards/00/value'},
 'array dash':d=>{d.target.pointer='/cards/-/value'},
 'array length':d=>{d.target.pointer='/cards/length'},
 'prototype':d=>{d.target.pointer='/__proto__/value'},
 'inherited property':d=>{d.target.pointer='/constructor'},
 'missing property':d=>{d.target.pointer='/missing'},
 'NaN string':d=>{d.target.observed='NaN'},
 'nonnumber':d=>{d.evidence.expected='21'},
}
for(const role of roles)for(const [name,mutate]of Object.entries(mutations))test(`${role} blocks ${name}`,async t=>{
 const f=fridayPairFixture(t,role),d=structuredClone(f.defect);mutate(d);f.signedDefects('claude',[d]);sealFridayReviewPair(f.options)
 const r=(await api()).inspectFridayTypedRepairFindings(f.options);assert.equal(r.status,'NEEDS_STAGE');assert.equal(r.repair_eligible,false);assert.equal(r.formal,false);assert.deepEqual(r.valid_defects,[]);assert.ok(r.blockers.length)
})
for(const role of roles){
 for(const kind of ['free prose','empty defects','duplicate id','ACCEPT defect','dual ACCEPT','no JSON target'])test(`${role} blocks ${kind}`,async t=>{
  const f=fridayPairFixture(t,role,kind==='dual ACCEPT'?['ACCEPT','ACCEPT']:['REJECT','ACCEPT'])
  if(kind==='free prose')f.signedDefects('claude',undefined)
  if(kind==='empty defects')f.signedDefects('claude',[])
  if(kind==='duplicate id')f.signedDefects('claude',[f.defect,f.defect])
  if(kind==='ACCEPT defect')f.signedDefects('codex',[{...f.defect,defect_id:'number-2'}])
  if(kind==='no JSON target') {f.defect.target.ref.path=path.posix.dirname(f.options.candidateRef.path)+'/not-in-inventory.json';f.signedDefects('claude',[f.defect])}
  sealFridayReviewPair(f.options);const r=(await api()).inspectFridayTypedRepairFindings(f.options);assert.equal(r.status,'NEEDS_STAGE');assert.deepEqual(r.valid_defects,[])
 })
 for(const kind of ['original tamper','symlink','hardlink','journal tamper','unknown ledger','wrong domain','bad UTF8'])test(`${role} refuses ${kind}`,async t=>{
  const f=fridayPairFixture(t,role),j=sealFridayReviewPair(f.options),file=path.join(f.root,f.defect.target.ref.path)
  if(kind==='original tamper')fs.appendFileSync(file,' ')
  if(kind==='symlink'){fs.renameSync(file,file+'.original');fs.symlinkSync(file+'.original',file)}
  if(kind==='hardlink')fs.linkSync(file,file+'.alias')
  if(kind==='journal tamper')fs.appendFileSync(path.join(f.root,j.journal_ref.path),' ')
  if(kind==='unknown ledger')f.options.trustedLedger=j
  if(kind==='wrong domain')f.options.subject='0'.repeat(64)
  if(kind==='bad UTF8')fs.writeFileSync(file,Buffer.from([0xff]))
  const a=await api();assert.throws(()=>a.inspectFridayTypedRepairFindings(f.options))
 })
}
// No import of any previous test suite.

for(const role of roles){
 for(const [name,config]of [['original invalid UTF8 target',{badTargetUtf8:true}],['actual numbers equal',{equalNumbers:true}],['evidence absent from sealed research map',{unsealedEvidence:true}],...(role==='friday_carousel'?[]:[['unsealed source map',{unsealedSourceMap:true}],['source map drift',{badSourceMap:true}]])])test(`${role} blocks ${name} from sealed original pair`,async t=>{
  const f=fridayPairFixture(t,role,['REJECT','ACCEPT'],config);sealFridayReviewPair(f.options)
  const r=(await api()).inspectFridayTypedRepairFindings(f.options);assert.equal(r.status,'NEEDS_STAGE');assert.deepEqual(r.valid_defects,[])
  if(config.equalNumbers)assert.equal(r.blockers[0].code,'FRIDAY_TYPED_NUMBERS_EQUAL')
 })
 test(`${role} strict escaped RFC6901 pointer positive`,async t=>{
  const f=fridayPairFixture(t,role);f.defect.target.pointer='/a~1b/~0key';f.signedDefects('claude',[f.defect]);sealFridayReviewPair(f.options)
  assert.equal((await api()).inspectFridayTypedRepairFindings(f.options).status,'TYPED_FINDINGS_VERIFIED')
 })
 test(`${role} Codex REJECT owns original findings`,async t=>{
  const f=fridayPairFixture(t,role,['ACCEPT','REJECT']);f.signedDefects('claude',[]);f.signedDefects('codex',[f.defect]);const j=sealFridayReviewPair(f.options)
  const r=(await api()).inspectFridayTypedRepairFindings(f.options);assert.equal(r.status,'TYPED_FINDINGS_VERIFIED');assert.equal(r.valid_defects[0].provider,'codex');assert.deepEqual(r.valid_defects[0].findings_ref,j.reviews[1].findings_ref)
 })
 test(`${role} duplicate id across two original REJECT findings blocked`,async t=>{
  const f=fridayPairFixture(t,role,['REJECT','REJECT']);f.signedDefects('codex',[f.defect]);sealFridayReviewPair(f.options)
  const r=(await api()).inspectFridayTypedRepairFindings(f.options);assert.equal(r.status,'NEEDS_STAGE');assert.deepEqual(r.valid_defects,[])
 })
 test(`${role} target and evidence must independently be exact inventory members`,async t=>{
  const f=fridayPairFixture(t,role),j=sealFridayReviewPair(f.options)
  // Exercise inventory validity independently of the allowed path/domain check.
  fs.unlinkSync(path.join(f.root,f.defect.evidence.ref.path))
  assert.throws(() => readFridayReviewPair(f.options));assert.equal(j.repair_eligible,false)
 })
}

// Parent adversarial probe: raw JSON ambiguity and precision must not become verified locators.
for(const role of roles)for(const [name,config,change]of [
 ['duplicate target JSON key',{targetRaw:Buffer.from('{"cards":[{"value":1,"value":12}]}')},()=>{}],
 ['escaped duplicate target JSON key',{targetRaw:Buffer.from('{"cards":[{"v\\u0061lue":1,"value":12}]}')},()=>{}],
 ['duplicate evidence JSON key',{evidenceRaw:Buffer.from('{"value":9,"value":21}')},()=>{}],
 ['unsafe integer target',{targetRaw:Buffer.from('{"cards":[{"value":9007199254740993}]}')},d=>{d.target.observed=9007199254740992}],
 ['unsafe integer evidence',{evidenceRaw:Buffer.from('{"value":9007199254740993}')},d=>{d.evidence.expected=9007199254740992}],
])test(`${role} blocks ${name} as ambiguous numeric evidence`,async t=>{
 const f=fridayPairFixture(t,role,['REJECT','ACCEPT'],config);change(f.defect);f.signedDefects('claude',[f.defect]);sealFridayReviewPair(f.options)
 const r=(await api()).inspectFridayTypedRepairFindings(f.options)
 assert.equal(r.status,'NEEDS_STAGE');assert.deepEqual(r.valid_defects,[]);assert.equal(r.repair_eligible,false)
})

for(const role of roles)test(`${role} rejects duplicate keys in original signed findings`,async t=>{
 const f=fridayPairFixture(t,role),review=f.options.reviewPaths[0],proof=f.options.reviewProvenance[review]
 const before=fs.readFileSync(path.join(f.root,proof.findings_path),'utf8')
 const raw=before.replace('"observed": 12','"observed": 9, "observed": 12');assert.notEqual(raw,before)
 const findings=f.put(proof.findings_path,raw),text=fs.readFileSync(path.join(f.root,review),'utf8').replace(proof.findings_sha256,findings.sha256)
 proof.findings_sha256=findings.sha256;proof.review_sha256=f.put(review,text).sha256
 sealFridayReviewPair(f.options)
 const r=(await api()).inspectFridayTypedRepairFindings(f.options);assert.equal(r.status,'NEEDS_STAGE');assert.deepEqual(r.valid_defects,[])
})

// R9: SYNTHETIC reviewer, actual renderer field shapes. All input changes precede
// signing/sealing; these are never represented as actual historical REJECTs.
const r9Card = role => role==='friday_carousel'
 ? {schema_version:1,ranking:[{code:'1234',name:'合成甲',status:'流出要避',market:'上市',industry:'合成產業',quadrant:4}],score:{items:[{slot:'流出要避',verdict:'中'}]},q4_disclosure:{card_copy:'合成歷史原件，兩筆分開對帳。'},source:{headline:'hidden'}}
 : {schema_version:'weekly-taiwan-watch-card-data/v3',series:role==='weekly_taiwan_watch'?'每週台股大小事':'大小事後來呢',episode:'EP66',built_from:{},cover:{headline:'合成事件',question:'合成檢查點',kicker:'合成焦點',scope:'合成範圍',date_range:'2026-10-23(Fri)',events:[]},cards:[{index:2,role:'lead-event',event_id:'event-a',section:'review',market:'taiwan',date_label:'2026-10-23(Fri)',headline:'合成除息事件',title:'被headline遮蔽',fact:'合成公司每股除息 20.88 元。',watch:'合成觸發條件',details:[{label:'判斷',text:'合成原件顯示需求持平。'}],uncertainty:'合成尚待公告',source_labels:[]}],source:{headline:'hidden'}}
function r9Pair(t,role,{pointer=role==='friday_carousel'?'/ranking/0/name':'/cards/0/fact',observed,expected='合成研究完整原句：需求轉弱。',evidencePointer='/claim',target,evidence,config={}}={}){
 target??=r9Card(role)
 const at=(v,p)=>p.slice(1).split('/').reduce((a,k)=>a[k],v)
 observed??=at(target,pointer)
 const f=fridayPairFixture(t,role,['REJECT','ACCEPT'],{...config,targetRaw:Buffer.from(JSON.stringify(target)),evidenceRaw:Buffer.from(JSON.stringify(evidence??{claim:expected}))})
 const d={...f.defect,defect_id:'synthetic-text-1',kind:'json_text_mismatch/v1',target:{...f.defect.target,pointer,observed},evidence:{...f.defect.evidence,pointer:evidencePointer,expected}}
 f.signedDefects('claude',[d]);return {f,d}
}
for(const role of roles){
 const pointers=role==='friday_carousel'?['/ranking/0/name','/score/items/0/slot','/score/items/0/verdict']:['/cover/headline','/cover/question','/cover/kicker','/cover/scope','/cards/0/headline','/cards/0/fact','/cards/0/watch','/cards/0/details/0/text','/cards/0/uncertainty']
 for(const pointer of pointers)test(`R9 locator ${role} visible ${pointer}, synthetic reviewer`,async t=>{
  const {f,d}=r9Pair(t,role,{pointer}),j=sealFridayReviewPair(f.options)
  const before=fs.readFileSync(path.join(f.root,j.journal_ref.path));const r=(await api()).inspectFridayTypedRepairFindings(f.options)
  assert.equal(r.status,'TYPED_FINDINGS_VERIFIED',JSON.stringify(r.blockers));assert.equal(r.valid_defects[0].kind,d.kind)
  assert.equal(r.valid_defects[0].target.observed,d.target.observed);assert.equal(r.valid_defects[0].evidence.expected,d.evidence.expected)
  assert.equal(r.repair_eligible,false);assert.equal(r.formal,false);assert.deepEqual(fs.readFileSync(path.join(f.root,j.journal_ref.path)),before)
 })
 for(const [name,mutate]of Object.entries({
  'empty observed':d=>{d.target.observed=''},'whitespace observed':d=>{d.target.observed='   '},'empty expected':d=>{d.evidence.expected=''},
  'wrong observed':d=>{d.target.observed='不存在的卡面'},'wrong expected':d=>{d.evidence.expected='不存在的研究'},
  'numeric coercion':d=>{d.target.observed=20.88},'numeric expected':d=>{d.evidence.expected=21},'unknown kind':d=>{d.kind='reviewer_free_mapping/v1'},
  'caller semantic mapping':d=>{d.semantic_mapping={field:'fact'}},'source target':d=>{d.target.ref=d.evidence.ref},'wrong source':d=>{d.evidence.ref=d.target.ref},
  'layout index':d=>{d.target.pointer='/cards/0/index';d.target.observed='2'},'arbitrary JSON':d=>{d.target.pointer='/source/headline';d.target.observed='hidden'},
  'unsupported body':d=>{d.target.pointer='/cards/0/body'},'unsupported trigger':d=>{d.target.pointer='/cards/0/trigger'},'unsupported evidence':d=>{d.target.pointer='/cards/0/evidence'},
  'escaped target pointer':d=>{d.target.pointer='/cards/0/fa~1ct'},'bad escaped evidence pointer':d=>{d.evidence.pointer='/cl~2aim'},
  'array noncanonical index':d=>{d.target.pointer='/cards/00/fact'},'arbitrary target file':d=>{d.target.ref.path='card-data.json'},
  'wrong SHA':d=>{d.target.ref.sha256='0'.repeat(64)},'wrong source bytes':d=>{d.evidence.ref.bytes++},
 }))test(`R9 locator ${role} blocks ${name}`,async t=>{
  const {f,d}=r9Pair(t,role);mutate(d);f.signedDefects('claude',[d]);sealFridayReviewPair(f.options)
  const r=(await api()).inspectFridayTypedRepairFindings(f.options);assert.equal(r.status,'NEEDS_STAGE');assert.deepEqual(r.valid_defects,[]);assert.equal(r.formal,false)
 })
 test(`R9 locator ${role} rejects equal strings without coercion`,async t=>{
  const pointer=role==='friday_carousel'?'/ranking/0/name':'/cards/0/fact',target=r9Card(role),expected=role==='friday_carousel'?target.ranking[0].name:target.cards[0].fact
  const {f}=r9Pair(t,role,{pointer,target,expected});sealFridayReviewPair(f.options)
  const r=(await api()).inspectFridayTypedRepairFindings(f.options);assert.equal(r.status,'NEEDS_STAGE');assert.equal(r.blockers[0].code,'FRIDAY_TYPED_TEXTS_EQUAL')
 })
 test(`R9 locator ${role} original text tamper refuses pair`,async t=>{
  const {f}=r9Pair(t,role);sealFridayReviewPair(f.options);fs.appendFileSync(path.join(f.root,f.defect.target.ref.path),' ')
  const a=await api();assert.throws(()=>a.inspectFridayTypedRepairFindings(f.options))
 })
 test(`R9 locator ${role} escaped evidence RFC6901 exact string allowed`,async t=>{
  const expected='合成完整原句', {f}=r9Pair(t,role,{evidence:{'a/b':{'~claim':expected}},expected,evidencePointer:'/a~1b/~0claim'})
  sealFridayReviewPair(f.options);assert.equal((await api()).inspectFridayTypedRepairFindings(f.options).status,'TYPED_FINDINGS_VERIFIED')
 })
}
for(const role of roles.slice(1)){
 test(`R9 locator ${role} title fallback is visible only without headline`,async t=>{
  const target=r9Card(role);delete target.cards[0].headline
  const {f}=r9Pair(t,role,{target,pointer:'/cards/0/title'});sealFridayReviewPair(f.options)
  assert.equal((await api()).inspectFridayTypedRepairFindings(f.options).status,'TYPED_FINDINGS_VERIFIED')
 })
 for(const [name,change,pointer]of [
  ['hidden title',()=>{},'/cards/0/title'],['hidden uncertainty',c=>{c.cards[0].time_label='時間表尚未公開'},'/cards/0/uncertainty'],
  ['wrong schema',c=>{c.schema_version='unrelated/v1'},'/cards/0/fact'],['wrong role series',c=>{c.series='其他系列'},'/cards/0/fact'],
  ['source labels',c=>{c.cards[0].source_labels=['來源名稱']},'/cards/0/source_labels/0'],
 ])test(`R9 locator ${role} blocks ${name}`,async t=>{
  const target=r9Card(role);change(target);const {f}=r9Pair(t,role,{target,pointer});sealFridayReviewPair(f.options)
  assert.equal((await api()).inspectFridayTypedRepairFindings(f.options).status,'NEEDS_STAGE')
 })
}

for(const role of roles.slice(1)){
 test(`R9 locator ${role} renderer actually displays supported financial string`,async t=>{
  const target=r9Card(role),{renderWeeklyTaiwanWatchHtml}=await import('./lib/weekly-taiwan-watch-render.mjs')
  const html=renderWeeklyTaiwanWatchHtml(target),visible=html.replace(/<[^>]*>/gu,'')
  for(const value of [target.cover.headline,target.cover.question,target.cards[0].headline,target.cards[0].fact,target.cards[0].watch,target.cards[0].details[0].text])assert.ok(visible.includes(value))
  const {f}=r9Pair(t,role,{target});sealFridayReviewPair(f.options)
  assert.equal((await api()).inspectFridayTypedRepairFindings(f.options).status,'TYPED_FINDINGS_VERIFIED')
 })
 for(const config of [{unsealedEvidence:true},{unsealedSourceMap:true},{badSourceMap:true}])test(`R9 locator ${role} refuses unbound text research ${JSON.stringify(config)}`,async t=>{
  const {f}=r9Pair(t,role,{config});sealFridayReviewPair(f.options)
  const r=(await api()).inspectFridayTypedRepairFindings(f.options);assert.equal(r.status,'NEEDS_STAGE');assert.deepEqual(r.valid_defects,[])
 })
}
for(const role of roles){
 test(`R9 locator ${role} preserves whitespace, no normalization`,async t=>{
  const target=r9Card(role),pointer=role==='friday_carousel'?'/ranking/0/name':'/cards/0/fact',observed=role==='friday_carousel'?target.ranking[0].name:target.cards[0].fact
  const expected=' '+observed+' ',{f}=r9Pair(t,role,{target,pointer,observed,expected});sealFridayReviewPair(f.options)
  const r=(await api()).inspectFridayTypedRepairFindings(f.options);assert.equal(r.status,'TYPED_FINDINGS_VERIFIED');assert.equal(r.valid_defects[0].evidence.expected,expected)
 })
}
for(const pointer of ['/ranking/0/industry','/ranking/0/market','/ranking/0/status','/q4_disclosure/card_copy'])test(`R9 cleanup locator blocks final-renderer removed ${pointer}`,async t=>{
 const {f}=r9Pair(t,'friday_carousel',{pointer});sealFridayReviewPair(f.options)
 const r=(await api()).inspectFridayTypedRepairFindings(f.options);assert.equal(r.status,'NEEDS_STAGE');assert.deepEqual(r.valid_defects,[])
})
test('R9 cleanup locator blocks clock-only score slot removed from mini',async t=>{
 const target=r9Card('friday_carousel');target.score.items[0].slot='週一開盤至週五收盤'
 const {f}=r9Pair(t,'friday_carousel',{target,pointer:'/score/items/0/slot'});sealFridayReviewPair(f.options)
 assert.equal((await api()).inspectFridayTypedRepairFindings(f.options).status,'NEEDS_STAGE')
})
