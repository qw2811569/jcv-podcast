#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { resolveFridayCopy } from './lib/friday-copy-amendment.mjs'
import { CLEANUP_LOG, CLEANUP_VERSIONS, cleanupHash, cleanupSubject, cleanupSnapshot, verifyCopyAuthority, readCleanupState, parentCleanupProtected, json, digest } from './lib/ep62-copy-cleanup.mjs'
import { cleanupFridayCopy, stripFridayExplanations, verifyCopyDataTokens } from './lib/friday-copy-cleanup-text.mjs'
const ROOT=path.resolve(import.meta.dirname,'..')
export async function prepareCleanup({podcastDir=ROOT,render=true,now=new Date(),ruling='R067'}={}) {
 const root=path.resolve(podcastDir)
 const parent=readCleanupState(root)
 if(ruling==='R067' && parent)throw Error('R067_COPY BLOCK: already registered')
 if(ruling==='R068' && !parent?.completed)throw Error('R068_COPY BLOCK: requires completed R067 parent')
 const authority=verifyCopyAuthority(root,ruling)
 const v=resolveFridayCopy({podcastDir:root,episodeArg:'ep62'})
 if(!v.reselection || !v.promotion || v.snapshot.published_at)throw Error('R067_COPY BLOCK: requires unpublished promoted R066')
 const directory=`data/card-jobs/ep62/${ruling.toLowerCase()}-candidates/${now.toISOString().replace(/[:.]/gu,'-')}`,dest=path.join(root,directory)
 fs.mkdirSync(dest,{recursive:true})
 const targets=[v.html,...v.snapshot.assets.map(a=>`${path.posix.dirname(v.html)}/${a.file}`),'ep62/published-calls.json']
 const before_files={},candidate_files={},before_sha256={},outputs={}
 for(const rel of targets) {
  before_files[rel]=`${directory}/before/${rel}`;candidate_files[rel]=`${directory}/after/${rel}`
  for(const r of [before_files[rel],candidate_files[rel]])fs.mkdirSync(path.dirname(path.join(root,r)),{recursive:true})
  fs.copyFileSync(path.join(root,rel),path.join(root,before_files[rel]),fs.constants.COPYFILE_EXCL)
  before_sha256[rel]=cleanupHash(root,rel)
 }
 const before=fs.readFileSync(path.join(root,v.html),'utf8'),after=ruling==='R068'?stripFridayExplanations(before):cleanupFridayCopy(before),card=fs.readFileSync(path.join(root,v.card))
 const data_token_proof=verifyCopyDataTokens(before,after,card,card,{ruling})
 fs.writeFileSync(path.join(root,candidate_files[v.html]),after,{flag:'wx'});outputs[v.html]=cleanupHash(root,candidate_files[v.html])
 let qa
 if(render) {
  const browser=await chromium.launch({headless:true})
  try {
   const page=await browser.newPage({viewport:{width:1200,height:1400},deviceScaleFactor:1})
   await page.route(/^https?:/u,route=>route.abort())
   await page.goto(`file://${path.join(root,candidate_files[v.html])}`,{waitUntil:'networkidle'})
   await page.evaluate(async()=>{for(const f of ["900 30px 'Noto Sans TC'","900 30px 'Noto Serif TC'","400 30px Gloock","400 20px PlexMono","700 20px PlexMonoB"])await document.fonts.load(f);await document.fonts.ready})
   const geometry=await page.locator('section.card').evaluateAll(cards=>cards.map(c=>({role:c.dataset.role,width:c.offsetWidth,height:c.offsetHeight,overflow:c.scrollHeight-c.clientHeight,footerBottom:c.getBoundingClientRect().bottom-c.querySelector('.foot').getBoundingClientRect().bottom})))
   const fonts=await page.evaluate(()=>[...document.fonts].map(f=>({family:f.family,status:f.status})))
   if(geometry.length!==4 || geometry.some(c=>c.width!==1080 || c.height!==1080 || c.overflow>0 || c.footerBottom<25) || fonts.some(f=>f.status!=='loaded'))throw Error('R067_COPY BLOCK: render QA geometry/fonts')
   for(const [i,asset] of v.snapshot.assets.entries()) {
    const rel=`${path.posix.dirname(v.html)}/${asset.file}`,output=path.join(root,candidate_files[rel])
    await page.locator('section.card').nth(i).screenshot({path:output})
    const thumb=await page.evaluate(async b64=>{const img=new Image();img.src='data:image/png;base64,'+b64;await img.decode();const c=document.createElement('canvas');c.width=c.height=240;c.getContext('2d').drawImage(img,0,0,240,240);return c.toDataURL('image/png').split(',')[1]},fs.readFileSync(output).toString('base64'))
    const review=path.join(dest,'visual-240');fs.mkdirSync(review,{recursive:true})
    fs.writeFileSync(path.join(review,asset.file.replace('.png','-240.png')),Buffer.from(thumb,'base64'),{flag:'wx'})
    outputs[rel]=cleanupHash(root,candidate_files[rel])
   }
   qa={geometry,fonts,outputs:{...outputs}}
  }finally{await browser.close()}
 } else {
  // Only isolated tests use this path; qa=null cannot pass production acceptance.
  for(const rel of targets.filter(r=>r.endsWith('.png'))){fs.copyFileSync(path.join(root,rel),path.join(root,candidate_files[rel]),fs.constants.COPYFILE_EXCL);outputs[rel]=cleanupHash(root,candidate_files[rel])}
  qa={geometry:null,fonts:null,outputs:{...outputs}}
 }
 fs.writeFileSync(path.join(dest,'render-qa.json'),json(qa),{flag:'wx'})
 const snapshot=cleanupSnapshot(root,v.snapshot,outputs,candidate_files)
 fs.writeFileSync(path.join(root,candidate_files['ep62/published-calls.json']),json(snapshot),{flag:'wx'})
 outputs['ep62/published-calls.json']=cleanupHash(root,candidate_files['ep62/published-calls.json'])
 const protected_sha256=Object.fromEntries(Object.entries(v.reselection.outputs).filter(([r])=>!targets.includes(r)))
 for(const [r,h] of Object.entries(v.reselection.outputs))protected_sha256[v.reselection.files[r]]=h
 for(const [r,h] of Object.entries(v.reselection.protected_sha256))protected_sha256[v.reselection.original_files[r]]=h
 Object.assign(protected_sha256,parentCleanupProtected(root,parent))
 const a={schema_version:`ep62-${ruling.toLowerCase()}-copy-acceptance/v1`,episode:'ep62',ruling,authority,...(parent?{parent_entry_sha256:parent.entry.sha256,parent_prefix_sha256:cleanupHash(root,CLEANUP_LOG)}:{}),prepared_at:now.toISOString(),r066_entry_sha256:v.reselection.sha256,r066_registration_sha256:cleanupHash(root,'data/card-jobs/ep62/friday-reselections.jsonl'),r066_promotion_sha256:cleanupHash(root,'data/card-jobs/ep62/friday-reselection-promotions.jsonl'),directory,before_files,before_sha256,candidate_files,outputs,protected_sha256,data_token_proof,qa:{path:`${directory}/render-qa.json`,sha256:digest(json(qa))},metadata:{removed_face_copy:ruling==='R068'?['封面盤勢 kicker／副標說明','歷史成績句','交易日數','還原總報酬／基準口徑','收盤／開盤字眼','市場母體／產業註記','重複象限檔數','本週研究結論前綴']:['EP60：本人確認已發布；公開 URL 待補','圖卡名單更新'],issued_at:v.snapshot.issued_at,publication_provenance:v.snapshot.disclosure??null,opening_source_sha256:JSON.parse(card).generated_from['ep60/published-calls.json'],historical_disclosure:JSON.parse(card).q4_disclosure,...(ruling==='R068'?{face_policy:'R068_NO_EXPLANATIONS',removed_face_html:before,price_windows:JSON.parse(card).dates}: {})},reviews:[]}
 a.subject=cleanupSubject(a)
 const acceptedPath=`${directory}/acceptance.json`
 fs.writeFileSync(path.join(root,acceptedPath),json(a),{flag:'wx'})
 return {status:'CANDIDATE',subject:a.subject,accepted_path:acceptedPath,directory,outputs}
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 try{console.log(json(await prepareCleanup({ruling:process.argv.includes('--r068')?'R068':'R067'})))}catch(error){console.error(error.message);process.exitCode=1}
}
