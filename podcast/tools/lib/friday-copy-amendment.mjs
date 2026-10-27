import { acquireCardWriter } from './card-writer-lease.mjs'
import { resolveFridayCardLifecycle } from './research-card-lane.mjs'
import { readPromotionState, promotionOriginalFile } from './ep62-promotion-state.mjs'
import { resolveR066Reselection } from './ep62-reselection.mjs'
// R064: append-only copy amendments. Selection snapshots remain immutable;
// every consumer resolves the same verified chain before reading current bytes.
import fs from './podcast-native-read-fs.mjs'
import { isNativeReadContextError } from './podcast-native-read-context.mjs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
import { RELEASE_RECEIPT } from './friday-release-markers.mjs'
export const COPY_RECEIPT = 'friday-copy-amendments.jsonl'
export const COPY_CSS = ".research-conclusion{display:block;font-family:'Noto Sans TC',sans-serif;font-size:30px;line-height:1.4;letter-spacing:0;margin-top:8px}\n"
// Closed code-owned whitelist. No CLI/env/acceptance field can extend it.
export const COPY_TEXTS = Object.freeze(['本週研究結論：不選股（未正式發行）', '本週研究結論：不選股，未正式發行', '研究主線有候選但雙方未簽核，未正式發行', '研究主線有候選，未正式發行'])
export const COPY_FIELDS = Object.freeze(['presentation.q1_research_conclusion', 'cover.research-conclusion', 'quadrants.research-conclusion', 'quadrants.q1.h3', 'style.research-conclusion'])
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
function atomicReplace(root, rel, source) {
 const target=file(root,rel),temporary=`${target}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
 fs.copyFileSync(file(root,source),temporary,fs.constants.COPYFILE_EXCL)
 try { fs.renameSync(temporary,target) } finally { if(fs.existsSync(temporary))fs.unlinkSync(temporary) }
}
const json = value => `${JSON.stringify(value, null, 2)}\n`
const demand = (ok, message) => { if (!ok) throw new Error(`COPY_AMENDMENT BLOCK: ${message}`) }
const SHA = /^[a-f0-9]{64}$/u
function file(root, rel) {
 demand(typeof rel === 'string' && !path.isAbsolute(rel) && !rel.split(/[\\/]/u).some(p => p === '..' || p === '.' || !p), `非法路徑 ${rel}`)
 const abs = path.join(root, rel)
 demand(fs.realpathSync(path.dirname(abs)) === path.dirname(abs), `symlink parent ${rel}`)
 const stat = fs.lstatSync(abs)
 demand(stat.isFile() && !stat.isSymbolicLink() && stat.size > 0, `缺一般非空檔 ${rel}`)
 return abs
}
const bytes = (root,rel) => fs.readFileSync(file(root,rel))
const hash = (root,rel) => sha(bytes(root,rel))
const read = (root,rel) => JSON.parse(bytes(root,rel))
const canonical = x => Array.isArray(x) ? x.map(canonical) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])) : x
export const copySubject = a => sha(JSON.stringify(canonical({schema_version:a.schema_version,episode:a.episode,ruling:a.ruling,base_receipt_sha256:a.base_receipt_sha256,parent_sha256:a.parent_sha256,outputs:a.outputs,protected_sha256:a.protected_sha256,process_scope:a.process_scope??null,process_base_sha256:a.process_base_sha256??null,visual_base_sha256:a.visual_base_sha256??null,amended_at:a.amended_at})))
function line(text,key) {
 // Fenced/quoted examples are never signatures.
 const plain=text.replace(/```[^\n]*\n[\s\S]*?```/gu,'').replace(/^>.*$/gmu,'')
 const found=[...plain.matchAll(new RegExp(`^${key}: *([^\\s]+) *$`,'gmu'))]
 return found.length===1 ? found[0][1] : null
}
function verifyAcceptance(root,a) {
 demand(a.schema_version==='friday-copy-acceptance/v1' && a.ruling==='R064' && /^ep(?:6[2-9]|[7-9]\d|\d{3,})$/u.test(a.episode), 'schema／R064／EP62 起 scope')
 demand(a.subject===copySubject(a),'subject digest 不符')
 demand(typeof a.amended_at==='string' && !Number.isNaN(Date.parse(a.amended_at)), '缺簽核修訂時間')
 demand(Array.isArray(a.reviews) && a.reviews.length===2 && isDeepStrictEqual(a.reviews.map(r=>r.reviewer).sort(),['Claude','Codex']), '須 Codex＋Claude 各一份 ACCEPT')
 for(const r of a.reviews){
  demand(r.path.startsWith(`${resolveFridayCardLifecycle(root,a.episode).directory}/`) && hash(root,r.path)===r.sha256, `review 原文 SHA ${r.path}`)
  const text=bytes(root,r.path).toString()
  demand(line(text,'REVIEWER')===r.reviewer && line(text,'CARD_REVIEW_VERDICT')==='ACCEPT' && line(text,'CARD_SUBJECT_SHA256')===a.subject && line(text,'COPY_VISUAL_1080_240')==='PASS', `缺 ${r.reviewer} 同 subject ACCEPT／1080＋240 實看`)
 }
}
function htmlCopy(html) {
 const { parse } = require('parse5')
 const doc=parse(html,{sourceCodeLocationInfo:true}), nodes=[]
 const walk=(n,anc=[])=>{nodes.push({n,anc});for(const c of n.childNodes??[])walk(c,[...anc,n])};walk(doc)
 const attr=(n,key)=>n.attrs?.find(a=>a.name===key)?.value
 const cls=(n,c)=>attr(n,'class')?.split(/\s+/u).includes(c)
 const role=(anc,r)=>anc.some(n=>attr(n,'data-role')===r)
 const additions=[];const values={}
 for(const {n,anc} of nodes){
  if(n.tagName==='span' && cls(n,'research-conclusion')){
   demand(n.attrs.length===1 && attr(n,'class')==='research-conclusion' && (n.childNodes??[]).every(c=>c.nodeName==='#text'), 'research span 只准文字，不准其他標記／attr')
   const where=role(anc,'cover') && cls(anc.at(-1),'cover-sub') ? 'cover.research-conclusion' : role(anc,'quadrants') && anc.at(-1)?.tagName==='h2' && cls(anc.at(-1),'inner-title') ? 'quadrants.research-conclusion' : null
   demand(where && !Object.hasOwn(values,where) && n.sourceCodeLocation.endOffset===anc.at(-1).sourceCodeLocation.endTag.startOffset,'research span 不在寫死的父節點尾端或重複')
   values[where]=n.childNodes.map(c=>c.value).join('');additions.push([n.sourceCodeLocation.startOffset,n.sourceCodeLocation.endOffset,''])
  }
  if(n.tagName==='h3' && anc.some(n=>attr(n,'data-quadrant')==='1') && role(anc,'quadrants')){
   demand(!Object.hasOwn(values,'quadrants.q1.h3') && n.attrs.length===0 && (n.childNodes??[]).every(c=>c.nodeName==='#text'), '① h3 必須唯一純文字')
   const loc=n.sourceCodeLocation;values['quadrants.q1.h3']=n.childNodes.map(c=>c.value).join('');additions.push([loc.startTag.endOffset,loc.endTag.startOffset,'{{q1-copy}}'])
  }
 }
 demand(Object.hasOwn(values,'quadrants.q1.h3'),'缺① h3')
 const styles=nodes.filter(({n})=>n.tagName==='style')
 demand(styles.length===1, '只准唯一 style 節點')
 const style=styles[0].n,loc=style.sourceCodeLocation,count=html.split(COPY_CSS).length-1
 demand(count<=1, '呈現 CSS 重複')
 if(count===1) {
  const start=loc.endTag.startOffset-COPY_CSS.length
  demand(start>=loc.startTag.endOffset && html.slice(start,loc.endTag.startOffset)===COPY_CSS,'呈現 CSS 只能在唯一 style 尾端，不得放進個股 attr／文字')
  additions.push([start,loc.endTag.startOffset,''])
 }
 for(const [start,end,replacement] of additions.sort((a,b)=>b[0]-a[0]))html=html.slice(0,start)+replacement+html.slice(end)
 return {masked:html,values,css:count===1}
}
export function copyDifferences(oldHtml,newHtml,oldCardBytes,newCardBytes) {
 const oldCard=JSON.parse(oldCardBytes),newCard=JSON.parse(newCardBytes)
 demand(json(oldCard)===oldCardBytes.toString() && json(newCard)===newCardBytes.toString(),'card-data 須 canonical JSON；不可漂移非白名單 bytes')
 const presentation=newCard.presentation
 demand(presentation && isDeepStrictEqual(Object.keys(presentation),['q1_research_conclusion']) && typeof presentation.q1_research_conclusion==='string','只准 presentation.q1_research_conclusion 文字欄位')
 const copy=presentation.q1_research_conclusion
 demand(COPY_TEXTS.includes(copy),'研究結論只能用程式寫死的不曝光股票文案；不准股名、代號或執行期放寬')
 demand(oldCard.q1_research_issuance?.state==='MISSED_ISSUANCE' && oldCard.q1_research_issuance?.issuance_ref===null,'只適用漏發研究結論，不能改正式發行')
 const strip=c=>{const n=structuredClone(c);delete n.presentation;return json(n)}
 demand(strip(oldCard)===strip(newCard),'選股／股票／排序／分數／來源 ref／roster 有非白名單 bytes 改變')
 if(oldCard.presentation)demand(isDeepStrictEqual(Object.keys(oldCard.presentation),['q1_research_conclusion']), '原 presentation 非 closed schema')
 const before=htmlCopy(oldHtml),after=htmlCopy(newHtml)
 demand(before.masked===after.masked,'HTML 差異超出寫死的文字位置／直接相依 CSS')
 demand(after.css && ['cover.research-conclusion','quadrants.research-conclusion','quadrants.q1.h3'].every(k=>after.values[k]===copy),'HTML 三個顯示欄位必須 exact 等於 card-data 呈現文案')
 return COPY_FIELDS.filter(k=>k==='presentation.q1_research_conclusion' ? oldCard.presentation?.q1_research_conclusion!==copy : k==='style.research-conclusion' ? before.css!==after.css : before.values[k]!==after.values[k]).map(field=>({field,before:field==='style.research-conclusion'?before.css:field==='presentation.q1_research_conclusion'?oldCard.presentation?.q1_research_conclusion??null:before.values[field]??null,after:field==='style.research-conclusion'?after.css:copy}))
}
function baseState(root,ep,promotion=null) {
 const originalFile=rel=>promotionOriginalFile(promotion,rel)
 const receipt=`${resolveFridayCardLifecycle(root,ep).directory}/${RELEASE_RECEIPT}`, raw=bytes(root,receipt)
 const lines=raw.toString().trimEnd().split('\n').map(JSON.parse),frozen=lines.at(-1)
 demand(frozen.stage==='FROZEN' && frozen.episode===ep,'原 release 尚未 FROZEN')
 const snapshot=read(root,originalFile(`${ep}/published-calls.json`)),html=snapshot.card_source,card=`${path.posix.dirname(html)}/card-data.json`
 demand(html?.startsWith(`${ep}/`) && SHA.test(frozen.outputs?.[html]??'') && SHA.test(frozen.outputs?.[card]??''),'FROZEN 未綁 HTML／card-data')
 const protectedHashes=Object.fromEntries(Object.entries(frozen.outputs).filter(([r])=>r!==html && r!==card))
 for(const [rel,value] of Object.entries(frozen.inputs??{}))if(value && rel!==html && rel!==card)protectedHashes[rel]=value
 // All original generated source refs retain their exact bytes. This is in
 // addition to byte-comparing the full JSON outside presentation.
 const chain=`${resolveFridayCardLifecycle(root,ep).directory}/${COPY_RECEIPT}`
 const archivedBase=`${resolveFridayCardLifecycle(root,ep).directory}/copy-versions/base-${sha(raw)}/${path.basename(card)}`
 const hasChain=fs.existsSync(path.join(root,chain))
 if(hasChain)demand(hash(root,archivedBase)===frozen.outputs[card], '封存原版 card-data SHA 不符 FROZEN')
 const originalCard=hasChain ? read(root,archivedBase) : read(root,card)
 for(const [key,value] of Object.entries(originalCard.generated_from??{})){
  if(!SHA.test(value))continue
  // Source identity comes from the schema, never from which file exists first.
  const rel=key.includes('/') ? key : /^research-mainline-shadow-policy-v\d+\.json$/u.test(key) ? `data/strategy-evaluation/${key}` : `${ep}/${key}`
  const observed=rel && fs.existsSync(path.join(root,chain)) && !rel.startsWith(`${ep}/`) ? `${resolveFridayCardLifecycle(root,ep).directory}/copy-versions/base-${sha(raw)}/sources/${rel}` : rel
  demand(rel && hash(root,originalFile(observed))===value,`來源 ref ${key} 不符原版`);protectedHashes[rel]=value
 }
 let publication_only=false
 for(const [rel,value] of Object.entries(protectedHashes)) {
  if(!rel.startsWith(`${ep}/`) && fs.existsSync(path.join(root,chain))) {
   demand(hash(root,`${resolveFridayCardLifecycle(root,ep).directory}/copy-versions/base-${sha(raw)}/sources/${rel}`)===value, `跨集原件 archive ${rel} 改變`)
  } else if(rel===`${ep}/published-calls.json` && hash(root,originalFile(rel))!==value) {
   const originalRel=`${resolveFridayCardLifecycle(root,ep).directory}/copy-versions/base-${sha(raw)}/published-calls.json`
   demand(hash(root,originalRel)===value, '原 published snapshot archive 不符 FROZEN')
   const original=read(root,originalRel),strip=p=>{const c=structuredClone(p);for(const k of ['published_at','published_urls','published_versions','scored_population_union'])delete c[k];return json(c)}
   demand(json(snapshot)===bytes(root,originalFile(rel)).toString() && strip(snapshot)===strip(original), 'published snapshot 除既有發布欄位外 bytes 改變')
   demand(snapshot.published_at && Array.isArray(snapshot.published_versions) && snapshot.published_versions.length>0, '發布 metadata 不完整')
   demand(snapshot.published_at===snapshot.published_versions[0].published_at && isDeepStrictEqual(snapshot.published_urls,snapshot.published_versions.map(v=>v.url).filter(Boolean)), '發布時間／URL 與版本鏈不同')
   demand(isDeepStrictEqual(snapshot.scored_population_union,[...new Set(snapshot.published_versions.flatMap(v=>v.calls))]), '公開母體聯集不同')
   publication_only=true
  } else demand(hash(root,originalFile(rel))===value,`保護原件 ${rel} 改變`)
 }
 return {receipt,base_receipt_sha256:sha(raw),frozen,snapshot,html,card,chain,protected_sha256:protectedHashes,archivedBase,publication_only}
}
export function resolveFridayCopyBase({podcastDir,episodeArg,verifyCurrent=true,promotionRecovery=false,copyCleanupRecovery=false}={}) {
 const root=path.resolve(podcastDir),ep=episodeArg
 const promotion=ep==='ep62'?readPromotionState(root,{allowPending:promotionRecovery,verifyLive:!promotionRecovery,copyCleanupRecovery}):null
 const original=rel=>promotionOriginalFile(promotion,rel)
 demand(/^ep[1-9]\d*$/u.test(ep??''),'集號非法')
 const chain=`${resolveFridayCardLifecycle(root,ep).directory}/${COPY_RECEIPT}`
 if(!fs.existsSync(path.join(root,chain))){
  demand(!fs.existsSync(path.join(root,`${resolveFridayCardLifecycle(root,ep).directory}/copy-versions`)), '修訂鏈消失，不退回原版')
  const receipt=`${resolveFridayCardLifecycle(root,ep).directory}/${RELEASE_RECEIPT}`
  if(!fs.existsSync(path.join(root,receipt)))return {latest:null,entries:[],chain_path:chain}
  const raw=bytes(root,receipt),lines=raw.toString().trimEnd().split('\n').map(JSON.parse)
  if(lines.at(-1)?.stage!=='FROZEN')return {latest:null,entries:[],chain_path:chain}
  const b=baseState(root,ep,promotion)
  return {...b,latest:null,entries:[],chain_path:chain,outputs:b.frozen.outputs}
 }
 const b=baseState(root,ep,promotion),raw=bytes(root,chain).toString()
 demand(raw.endsWith('\n'),'修訂链尾截斷')
 const entries=raw.trimEnd().split('\n').map(JSON.parse)
 const versionRoot=`${resolveFridayCardLifecycle(root,ep).directory}/copy-versions`
 const indexed=fs.readdirSync(path.join(root,versionRoot),{withFileTypes:true}).filter(d=>d.isDirectory() && !d.name.startsWith('base-')).map(d=>d.name).sort()
 demand(isDeepStrictEqual(indexed,entries.map(e=>e.subject).sort()), '修訂版本索引與修訂鏈不同（截斷／回退／孤立版本）')
 let parent=b.base_receipt_sha256,outputs={...b.frozen.outputs}
 const assetOutputs=Object.fromEntries(b.snapshot.assets.map(a=>[`${path.posix.dirname(b.html)}/${a.file}`,a.sha256]))
 outputs={...outputs,...assetOutputs}
 let previousFiles=null
 for(const [i,e] of entries.entries()){
  const {sha256:entrySha,...body}=e
  demand(bytes(root,`${versionRoot}/${e.subject}/receipt.json`).toString()===JSON.stringify(e)+'\n','版本 seal 與 append-only 修訂收據不同')
  demand(entrySha===sha(JSON.stringify(body)) && e.schema_version==='friday-copy-amendment/v1' && e.episode===ep && e.ruling==='R064' && !Number.isNaN(Date.parse(e.at)),`修訂 ${i+1} 收據完整性`)
  demand(e.base_receipt_sha256===b.base_receipt_sha256 && e.parent_sha256===parent,`修訂 ${i+1} parent／原收據 SHA 不符`)
  demand(isDeepStrictEqual(e.protected_sha256,b.protected_sha256),'保護原件清單被改')
  demand(hash(root,e.acceptance.path)===e.acceptance.sha256,'acceptance bytes 被改')
  const accepted=read(root,e.acceptance.path);verifyAcceptance(root,accepted)
  demand(isDeepStrictEqual(e.protected_sha256,accepted.protected_sha256), '收據保護集合不符雙簽 subject')
  demand(e.at===accepted.amended_at, '收據時間未綁雙簽')
  demand(e.subject===accepted.subject && isDeepStrictEqual(e.outputs,accepted.outputs) && accepted.parent_sha256===parent && isDeepStrictEqual(e.reviews,accepted.reviews),'收據與雙簽 subject 不符')
  demand(isDeepStrictEqual(Object.keys(e.outputs).sort(),[b.html,b.card,...Object.keys(assetOutputs)].sort()),'修訂 outputs 路徑集合漂移')
  demand(isDeepStrictEqual(Object.keys(e.before_files).sort(),Object.keys(e.outputs).sort()) && isDeepStrictEqual(Object.keys(e.after_files).sort(),Object.keys(e.outputs).sort()),'archive 路徑集合漂移')
  for(const rel of Object.keys(assetOutputs)) if(!/-0[14]-(?:封面|排行)\.png$/u.test(rel)) demand(e.outputs[rel]===outputs[rel], '下游：卡②③不得改 PNG bytes')
  for(const [rel,value] of Object.entries(e.outputs)){
   demand(hash(root,e.before_files[rel])===outputs[rel],`修訂 ${i+1} 原件 archive ${rel} 不符`)
   demand(hash(root,e.after_files[rel])===value,`修訂 ${i+1} 新件 archive ${rel} 不符`)
   if(previousFiles)demand(hash(root,e.before_files[rel])===hash(root,previousFiles[rel]),'連續版本 bytes 不符')
  }
  const diffs=copyDifferences(bytes(root,e.before_files[b.html]).toString(),bytes(root,e.after_files[b.html]).toString(),bytes(root,e.before_files[b.card]),bytes(root,e.after_files[b.card]))
  demand(isDeepStrictEqual(e.field_differences,diffs),'欄位差異收據不符')
  outputs={...outputs,...e.outputs};parent=e.sha256;previousFiles=e.after_files
 }
 if(verifyCurrent)for(const [rel,value] of Object.entries(outputs))demand((b.publication_only && rel===`${ep}/published-calls.json`) || hash(root,original(rel))===value,`當版 ${rel} 不等於修訂鏈（未完成／竄改）`)
 const latest=entries.at(-1)
 for(const [i,version] of (b.snapshot.published_versions??[]).entries()) demand(version.version===i+1 && version.card_html_sha256===outputs[b.html] && isDeepStrictEqual(version.calls,b.snapshot.calls.map(c=>c.code)), '公開版本未綁最新修訂 HTML／同一 calls')
 const snapshot={...b.snapshot,card_html_sha256:outputs[b.html],assets:b.snapshot.assets.map(a=>({...a,sha256:outputs[`${path.posix.dirname(b.html)}/${a.file}`],bytes:bytes(root,latest.after_files[`${path.posix.dirname(b.html)}/${a.file}`]).length}))}
 return {...b,entries,latest,outputs,snapshot,chain_path:chain,promotion}
}
export function amendFridayCopy(options = {}) {
 const writer=acquireCardWriter(path.resolve(options.podcastDir),options.episodeArg)
 if(!writer)return {status:'BLOCKED',error:'CARD_WRITER_BUSY'}
 try{return amendFridayCopyUnlocked(options)}finally{writer.release()}
}
function amendFridayCopyUnlocked({podcastDir,episodeArg,acceptedPath,onWrite=()=>{},now=new Date()}={}) {
 const root=path.resolve(podcastDir),ep=episodeArg
 let lock
 try {
  demand(acceptedPath?.startsWith(`${resolveFridayCardLifecycle(root,ep).directory}/`),'--accepted 須本集 card-jobs 路徑')
  const job=path.join(root,resolveFridayCardLifecycle(root,ep).directory);lock=path.join(job,'.copy-amendment-writer')
  fs.mkdirSync(lock); // Own exclusive writer directory; never remove another writer's lock.
 }catch(error){ if (isNativeReadContextError(error)) throw error;return {status:'BLOCKED',error:error.message}}
 try {
  const b=resolveFridayCopy({podcastDir:root,episodeArg:ep,verifyCurrent:false}),a=read(root,acceptedPath)
  verifyAcceptance(root,a)
  demand(!b.snapshot?.published_at,'已發布不得使用 pre-publication 修訂入口')
  demand(a.base_receipt_sha256===b.base_receipt_sha256,'acceptance 原凍結收據 SHA 不符')
  demand(isDeepStrictEqual(a.protected_sha256,b.protected_sha256),'acceptance 保護原件集合不符')
  if(b.latest?.subject===a.subject){
   let resumed=false
   for(const [rel,newSha] of Object.entries(b.latest.outputs)){
    const actual=hash(root,rel),oldSha=hash(root,b.latest.before_files[rel])
    demand(actual===newSha || actual===oldSha,`${rel} 是第三種 bytes；不續寫`)
    if(actual!==newSha){resumed=true;atomicReplace(root,rel,b.latest.after_files[rel]);onWrite(rel)}
   }
   resolveFridayCopy({podcastDir:root,episodeArg:ep})
   return {status:resumed?'AMENDED':'ALREADY_AMENDED',receipt:b.chain_path,subject:a.subject}
  }
  if(b.latest)resolveFridayCopy({podcastDir:root,episodeArg:ep})
  demand(a.parent_sha256===(b.latest?.sha256??b.base_receipt_sha256),'新修訂須鏈到最新修訂')
  for (const [name,key] of [['card-process-receipt.json','process_base_sha256'],['visual-signoff.json','visual_base_sha256']]) {
    const rel=`${ep}/${name}`
    if(fs.existsSync(path.join(root,rel))) demand(a[key]===hash(root,rel), `原 gate 收據 ${name} 未綁雙簽`)
  }
  if(fs.existsSync(path.join(root,`${ep}/card-process-receipt.json`))) {
    const original=read(root,`${ep}/card-process-receipt.json`).reviews?.find(r=>r.scope===path.posix.dirname(b.html).slice(ep.length+1))
    demand(a.process_scope?.scope===original?.scope, '雙簽缺 process scope')
    const strip=r=>{const n=structuredClone(r);delete n.cards;delete n.reviewed_at;for(const item of Object.values(n.items??{}))delete item.note;return n}
    demand(isDeepStrictEqual(strip(original),strip(a.process_scope)), 'process scope 不得放寬舊檢查')
    demand(isDeepStrictEqual(a.process_scope.cards,[{rel:b.html.slice(ep.length+1),sha256:a.outputs[b.html]}]), 'process 未綁最終 HTML')
  }
  const assets=b.snapshot.assets.map(a=>`${path.posix.dirname(b.html)}/${a.file}`)
  const targets=[b.html,b.card,...assets].sort()
  demand(isDeepStrictEqual(Object.keys(a.outputs).sort(),targets) && isDeepStrictEqual(Object.keys(a.candidate_files).sort(),targets),'須 exact 同一 HTML／card-data／全部 PNG 集合')
  for(const rel of assets) if(!/-0[14]-(?:封面|排行)\.png$/u.test(rel)) demand(a.outputs[rel]===b.snapshot.assets.find(x=>`${path.posix.dirname(b.html)}/${x.file}`===rel).sha256, '卡②③不得改 PNG bytes')
  for(const rel of targets){demand(SHA.test(a.outputs[rel]) && a.candidate_files[rel].startsWith(`${resolveFridayCardLifecycle(root,ep).directory}/`) && hash(root,a.candidate_files[rel])===a.outputs[rel],`候選 ${rel} SHA 不符`)}
  // Verify original (or latest) current bytes before archiving or planning.
  const expected={...b.outputs,...Object.fromEntries(b.snapshot.assets.map(a=>[`${path.posix.dirname(b.html)}/${a.file}`,a.sha256]))}
  for(const rel of targets)demand(hash(root,rel)===expected[rel],`原件 ${rel} 非凍結當版`)
  const diffs=copyDifferences(bytes(root,b.html).toString(),bytes(root,a.candidate_files[b.html]).toString(),bytes(root,b.card),bytes(root,a.candidate_files[b.card]))
  demand(diffs.length>0,'沒有白名單文字差異')
  const version=`${resolveFridayCardLifecycle(root,ep).directory}/copy-versions/${a.subject}`
  const archive=(prefix,rel,source)=>{
   const destination=`${prefix}/${rel}`;fs.mkdirSync(path.dirname(path.join(root,destination)),{recursive:true})
   if(fs.existsSync(path.join(root,destination)))demand(hash(root,destination)===hash(root,source),'archive 已存在而 bytes 不同')
   else fs.copyFileSync(file(root,source),path.join(root,destination),fs.constants.COPYFILE_EXCL)
   return destination
  }
  if(!b.latest){
   fs.mkdirSync(path.dirname(path.join(root,b.archivedBase)),{recursive:true})
   fs.copyFileSync(file(root,b.card),path.join(root,b.archivedBase),fs.constants.COPYFILE_EXCL)
   fs.copyFileSync(file(root,`${ep}/published-calls.json`),path.join(path.dirname(path.join(root,b.archivedBase)),'published-calls.json'),fs.constants.COPYFILE_EXCL)
   for(const rel of Object.keys(b.protected_sha256)) archive(`${resolveFridayCardLifecycle(root,ep).directory}/copy-versions/base-${b.base_receipt_sha256}/sources`,rel,rel)
  }
  const before_files=Object.fromEntries(targets.map(r=>[r,archive(`${version}/before`,r,r)]))
  const after_files=Object.fromEntries(targets.map(r=>[r,archive(`${version}/after`,r,a.candidate_files[r])]))
  for(const rel of targets) demand(hash(root,after_files[rel])===a.outputs[rel] && hash(root,before_files[rel])===expected[rel], 'archive 快照與已簽／原件 SHA 不同')
  const fresh=baseState(root,ep)
  demand(fresh.base_receipt_sha256===b.base_receipt_sha256 && isDeepStrictEqual(fresh.protected_sha256,b.protected_sha256), '封存期間原件換版')
  const entry={schema_version:'friday-copy-amendment/v1',episode:ep,ruling:'R064',at:a.amended_at,base_receipt_sha256:b.base_receipt_sha256,parent_sha256:a.parent_sha256,subject:a.subject,acceptance:{path:acceptedPath,sha256:hash(root,acceptedPath)},protected_sha256:b.protected_sha256,reviews:a.reviews,field_differences:diffs,outputs:a.outputs,before_files,after_files}
  entry.sha256=sha(JSON.stringify(entry))
  fs.appendFileSync(path.join(root,b.chain_path),JSON.stringify(entry)+'\n')
  fs.writeFileSync(path.join(root,version,'receipt.json'),JSON.stringify(entry)+'\n',{flag:'wx'})
  for(const rel of targets){atomicReplace(root,rel,after_files[rel]);onWrite(rel)}
  resolveFridayCopy({podcastDir:root,episodeArg:ep})
  return {status:'AMENDED',receipt:b.chain_path,subject:a.subject,sha256:entry.sha256,outputs:a.outputs}
 }catch(error){ if (isNativeReadContextError(error)) throw error;if(error.message==='crash')throw error;return {status:'BLOCKED',error:error.message}}
 finally{fs.rmdirSync(lock)}
}
// Gate overlays are generated from a signed closed copy subject. Original
// receipts remain available for validating their original release signatures.
export function amendedProcessReceipt(root,ep,receipt) {
 const v=resolveFridayCopy({podcastDir:root,episodeArg:ep})
 if(!v.latest)return receipt
 if(v.reselection) {
  const scope=path.posix.dirname(v.html).slice(ep.length+1)
  return {...receipt,reviews:receipt.reviews.map(r=>r.scope===scope?{...r,cards:[{rel:v.html.slice(ep.length+1),sha256:v.outputs[v.html]}],reviewed_at:v.copy_cleanup?.at??v.reselection.frozen_at,copy_cleanup:v.copy_cleanup?.sha256??null,copy_amendment:v.latest.sha256,r066_reselection:v.reselection.sha256}:r)}
 }
 const a=read(root,v.latest.acceptance.path),scope=path.posix.dirname(v.html).slice(ep.length+1)
 demand(a.process_scope?.scope===scope,'修訂缺當版 process scope 雙簽')
 demand(hash(root,`${ep}/card-process-receipt.json`)===a.process_base_sha256, '原 process 收據改變')
 const old=receipt.reviews.find(r=>r.scope===scope)
 const strip=r=>{const n=structuredClone(r);delete n.cards;delete n.reviewed_at;for(const item of Object.values(n.items??{}))delete item.note;return n}
 demand(isDeepStrictEqual(strip(old),strip(a.process_scope)), '修訂 process scope 不得放寬原製程檢查')
 demand(isDeepStrictEqual(a.process_scope.cards,[{rel:v.html.slice(ep.length+1),sha256:v.outputs[v.html]}]), 'process scope 未 exact 綁新版 HTML')
 return {...receipt,reviews:receipt.reviews.map(r=>r.scope===scope ? {...a.process_scope,copy_amendment:v.latest.sha256} : r)}
}
export function originalCopyHtml(root,ep) {
 const v=resolveFridayCopy({podcastDir:root,episodeArg:ep})
 return v.latest ? bytes(root,v.entries[0].before_files[v.html]).toString() : null
}

export function amendedVisualReceipt(root,ep,receipt) {
 const v=resolveFridayCopy({podcastDir:root,episodeArg:ep})
 if(!v.latest)return receipt
 if(v.reselection) {
  const scope=path.posix.dirname(v.html).slice(ep.length+1)
  return {...receipt,reviews:receipt.reviews.map(r=>r.scope===scope?{...r,reviewed_by:'Codex＋Claude',reviewed_at:v.copy_cleanup?.at??v.reselection.frozen_at,note:`${v.copy_cleanup?v.copy_cleanup.ruling:'R066'} 同 subject 1080／240 實看 ${v.copy_cleanup?.subject??v.reselection.subject}`,pngs:v.snapshot.assets.map(a=>({rel:`${scope}/${a.file}`,sha256:a.sha256}))}:r)}
 }
 const a=read(root,v.latest.acceptance.path)
 demand(hash(root,`${ep}/visual-signoff.json`)===a.visual_base_sha256, '原 visual 收據改變')
 const scope=path.posix.dirname(v.html).slice(ep.length+1)
 demand(receipt.reviews?.some(r=>r.scope===scope), '原 visual scope 缺失')
 return {...receipt,reviews:receipt.reviews.map(r=>r.scope===scope?{...r,reviewed_by:'Codex＋Claude',reviewed_at:v.latest.at,note:`R064 同 subject 1080／240 實看 ${v.latest.subject}`,pngs:v.snapshot.assets.map(a=>({rel:`${scope}/${a.file}`,sha256:a.sha256}))}:r)}
}
export function hasFridayCopy(root,ep) {
 return fs.existsSync(path.join(root,`${resolveFridayCardLifecycle(root,ep).directory}/${COPY_RECEIPT}`)) || fs.existsSync(path.join(root,`${resolveFridayCardLifecycle(root,ep).directory}/copy-versions`))
}

// R066 preserves all original files and routes current readers to sealed new files.
export function resolveFridayCopy(options={}) {
 const base=resolveFridayCopyBase(options)
 return resolveR066Reselection({...options,base})
}
export function fridayArtifactFile(podcastDir,target) {
 const root=path.resolve(podcastDir),absolute=path.isAbsolute(target)?target:path.join(root,target)
 const rel=path.relative(root,absolute).split(path.sep).join('/')
 const ep=rel.split('/')[0]
 if(!/^ep[1-9]\d*$/u.test(ep))return absolute
 if(!fs.existsSync(path.join(root,'data/card-jobs',ep,'friday-reselections.jsonl')) && !fs.existsSync(path.join(root,'data/card-jobs',ep,'reselection-versions')))return absolute
 const effective=resolveFridayCopy({podcastDir:root,episodeArg:ep})
 return path.join(root,effective.artifact_files?.[rel]??rel)
}
export function fridayArtifactFileForPath(target) {
 if(typeof target!=='string' || !path.isAbsolute(target))return target
 const parts=target.split(path.sep),index=parts.findIndex(p=>/^ep[1-9]\d*$/u.test(p))
 if(index<0)return target
 const root=parts.slice(0,index).join(path.sep)||path.sep
 return fridayArtifactFile(root,target)
}

// Research readers must replay the old experiment from sealed originals while
// public settlement uses the effective registered population.
export function resolveEP62ResearchSources(podcastDir, episodeArg) {
 if(episodeArg!=='ep62')return null
 const root=path.resolve(podcastDir),prefix='data/card-jobs/ep62'
 if(!['friday-reselections.jsonl','reselection-versions','friday-reselection-promotions.jsonl','promotion-seals'].some(rel=>fs.existsSync(path.join(root,prefix,rel))))return null
 const view=resolveFridayCopy({podcastDir:root,episodeArg})
 demand(view.reselection,'R066 research source registration missing')
 return view
}
