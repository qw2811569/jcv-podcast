// Pure transformation of original reviewer findings. The caller must first
// authenticate the exact two files using the durable launcher ledger. Existing
// process/visual gates still validate the resulting findings and real inventory.
import { resolveFridayCardGeneration } from './friday-card-generation.mjs'
import { isDeepStrictEqual } from 'node:util'
const SHA=/^[a-f0-9]{64}$/u
const insist=(ok,code)=>{if(!ok)throw Error(`FRIDAY_HUMAN_${code}`)}
const text=value=>typeof value==='string'&&value.trim().length>0
export function buildFridayCompanionHumanReceipts({episode,scope,html,htmlSha,pngs,candidateManifestSha,reviewedAt,reviews}) {
 insist(/^ep[1-9]\d*$/u.test(episode)&&text(scope)&&html?.startsWith(`${scope}/`)&&SHA.test(htmlSha)&&SHA.test(candidateManifestSha),'IDENTITY')
 insist(Array.isArray(pngs)&&pngs.length>0&&pngs.every(x=>x.rel?.startsWith(`${scope}/`)&&SHA.test(x.sha256))&&new Set(pngs.map(x=>x.rel)).size===pngs.length,'INVENTORY')
 insist(Array.isArray(reviews)&&reviews.length===2&&isDeepStrictEqual(reviews.map(x=>x.provider).sort(),['claude','codex']),'PAIR')
 insist(Number.isFinite(Date.parse(reviewedAt)),'TIME')
 const ordered=['claude','codex'].map(p=>reviews.find(x=>x.provider===p)), process=[]
 for(const original of ordered) {
  insist(SHA.test(original.review_sha256)&&SHA.test(original.findings_sha256)&&text(original.review_path),'ORIGINAL_REFS')
  const f=original.findings
  insist(f?.schema_version==='friday-companion-human-findings/v1'&&f.provider===original.provider&&f.candidate_manifest_sha256===candidateManifestSha,'BINDING')
  insist(Array.isArray(f.cards)&&isDeepStrictEqual(f.cards.map(x=>x.path),pngs.filter(x=>!x.rel.includes('/240/')).map(x=>x.rel.slice(scope.length+1))),'CARD_INVENTORY')
  insist(f.cards.every(row=>['content','numbers','view_1080','view_240'].every(key=>text(row[key]))),'ORIGINAL_FINDINGS')
  const p=f.process
  insist(p&&isDeepStrictEqual(p.reviewers,[original.provider])&&Array.isArray(p.audited)&&p.audited.length>0&&p.audited.every(text),'OWN_PROCESS')
  insist(p.items&&Object.keys(p.items).length>0&&Object.values(p.items).every(item=>['pass','n_a'].includes(item?.status)&&text(item.note)),'PROCESS_FINDINGS')
  insist(p.audience&&typeof p.audience==='object'&&!Array.isArray(p.audience),'AUDIENCE')
  process.push(p)
 }
 insist(isDeepStrictEqual(Object.keys(process[0].items).sort(),Object.keys(process[1].items).sort()),'ITEM_POPULATION')
 insist(isDeepStrictEqual(process[0].audience,process[1].audience),'AUDIENCE_DRIFT')
 const items=Object.fromEntries(Object.keys(process[0].items).map(id=>{
  const a=process[0].items[id],b=process[1].items[id]
  insist(a.status===b.status,'STATUS_DISAGREEMENT')
  // Keep notes verbatim. In particular, four required cover finding lines
  // remain distinct original lines for the existing process gate to inspect.
  return [id,{status:a.status,note:`Claude：\n${a.note}\nCodex：\n${b.note}`}]
 }))
 const mechanical_transition={schema_version:'friday-companion-human-materialization/v1',candidate_manifest_sha256:candidateManifestSha,
  originals:ordered.map(x=>({provider:x.provider,path:x.review_path,review_sha256:x.review_sha256,findings_sha256:x.findings_sha256}))}
 const base={episode:episode.toUpperCase()}
 const entry={scope,reviewed_at:reviewedAt,reviewers:['Claude','Codex'],audited:[...new Set(process.flatMap(x=>x.audited))],audience:process[0].audience,
  cards:[{rel:html,sha256:htmlSha}],items,mechanical_transition}
 const note=ordered.map(x=>`${x.provider}：\n`+x.findings.cards.map(row=>`${row.path}\n${row.content}\n${row.numbers}\n1080：${row.view_1080}\n240：${row.view_240}`).join('\n')).join('\n')
 return {process:{...base,reviews:[entry]},visual:{...base,reviews:[{scope,reviewed_by:'Claude／Codex',reviewed_at:reviewedAt,note,pngs,mechanical_transition}]}}
}

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { verifyFridayCompanionPromotion } from './friday-companion-promotion.mjs'
import { seriesProfile } from './weekly-taiwan-watch.mjs'
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
const encoded=value=>Buffer.from(JSON.stringify(value,null,2)+'\n')
function originalBytes(root,relative,expected) {
 insist(typeof relative==='string'&&!path.isAbsolute(relative)&&relative.split('/').every(p=>p&&p!=='.'&&p!=='..')&&!relative.includes('\\'),'PATH')
 let file=path.resolve(root)
 for(const part of relative.split('/')){file=path.join(file,part);insist(!fs.lstatSync(file).isSymbolicLink(),'PATH_ALIAS')}
 const stat=fs.lstatSync(file);insist(stat.isFile()&&stat.nlink===1,'FILE')
 const bytes=fs.readFileSync(file);insist(expected===hash(bytes),'ORIGINAL_DRIFT');return bytes
}
function expectedReceipts(options) {
 const proof=verifyFridayCompanionPromotion(options),root=path.resolve(options.podcastDir),scope=seriesProfile(options.role).seriesDirName
 const pngs=proof.pixels_unchanged.filter(x=>!x.canonical.includes('/240/')).map(x=>({rel:x.canonical.slice(options.episode.length+1),sha256:x.sha256}))
 const html=Object.keys(proof.after).find(x=>x.startsWith(`${options.episode}/${scope}/`)&&x.endsWith('.html'))
 insist(html,'HTML')
 const reviews=proof.review_proof.reviews.map(item=>({provider:item.reviewer.toLowerCase(),review_path:item.path,review_sha256:item.review_sha256,
  findings_sha256:item.findings_sha256,findings:JSON.parse(originalBytes(root,item.findings_path,item.findings_sha256))}))
 const receipts=buildFridayCompanionHumanReceipts({episode:options.episode,scope,html:html.slice(options.episode.length+1),htmlSha:proof.after[html].sha256,pngs,
  candidateManifestSha:proof.candidate_manifest_sha256,reviewedAt:proof.approved_at,reviews})
 const directory=resolveFridayCardGeneration(root,options.episode,options.role).evidenceDirectory
 return {root,proof,files:{[`${directory}/card-process-receipt.json`]:encoded(receipts.process),[`${directory}/visual-signoff.json`]:encoded(receipts.visual)}}
}
export function materializeFridayCompanionHumanReceipts(options) {
 const expected=expectedReceipts(options)
 // Validate all targets before writing any. New protocol receipts are immutable;
 // a pre-existing different receipt cannot be relabelled as the original pair.
 for(const [relative,bytes]of Object.entries(expected.files)) {
  const target=path.join(expected.root,relative)
  if(fs.existsSync(target))originalBytes(expected.root,relative,hash(bytes))
 }
 for(const [relative,bytes]of Object.entries(expected.files)) {
  const target=path.join(expected.root,relative)
  if(!fs.existsSync(target)) {
   const fd=fs.openSync(target,fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_WRONLY|fs.constants.O_NOFOLLOW,0o600)
   try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
  }
 }
 return verifyFridayCompanionHumanReceipts(options)
}
export function verifyFridayCompanionHumanReceipts(options) {
 const expected=expectedReceipts(options)
 const files=Object.fromEntries(Object.entries(expected.files).map(([relative,bytes])=>{originalBytes(expected.root,relative,hash(bytes));return [relative,hash(bytes)]}))
 return {schema_version:'friday-companion-human-receipts-proof/v1',candidate_manifest_sha256:expected.proof.candidate_manifest_sha256,files}
}

export function expectedFridayCompanionHumanReceipts(options) {
 const expected=expectedReceipts(options),directory=resolveFridayCardGeneration(expected.root,options.episode,options.role).evidenceDirectory
 return {process:JSON.parse(expected.files[`${directory}/card-process-receipt.json`]),visual:JSON.parse(expected.files[`${directory}/visual-signoff.json`])}
}
