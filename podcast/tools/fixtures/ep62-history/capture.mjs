// Explicit offline capture only. Never invoked by tests or deployment.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {resolveFridayCopyBase,resolveFridayCopy,resolveEP62ResearchSources} from '../../lib/friday-copy-amendment.mjs'
const source=path.resolve(process.argv[2]), here=path.dirname(fileURLToPath(import.meta.url))
const repo=path.resolve(here,'../../../..'), sha=b=>createHash('sha256').update(b).digest('hex')
const registrationPath='data/card-jobs/ep62/friday-reselections.jsonl'
const reg=JSON.parse(fs.readFileSync(path.join(source,registrationPath),'utf8').split('\n')[0])
const base=resolveFridayCopyBase({podcastDir:source,episodeArg:'ep62',verifyCurrent:false,promotionRecovery:true,copyCleanupRecovery:true})
const refs=new Set(['decisions/owner-rulings.jsonl','data/biaotai-policy-q34-r7-2026-10-11.json','data/biaotai-seat-policy-q2-r2-2026-10-11.json',base.chain_path,base.receipt,base.archivedBase,...Object.keys(base.protected_sha256),base.html,base.card,'ep62/q3-confirmation-shadow-issuance.json','ep62/q3-confirmation-shadow-population.json','ep62/card-process-receipt.json','ep62/visual-signoff.json','ep62/audience-brief.json','card-format-system.md','audience-and-tone.md','voice-profile-奎叔.md','episode-registry.json','ep60/biaotai-scan.json','ep62/reveal-scan-contract.json','tools/biaotai-policy-ledger.jsonl','data/scanner-sources/scan_biaotai-pre-r065.py'])
for(const e of base.entries){refs.add(e.acceptance.path);refs.add(`data/card-jobs/ep62/copy-versions/${e.subject}/receipt.json`);for(const r of e.reviews)refs.add(r.path);for(const rel of [...Object.values(e.before_files),...Object.values(e.after_files)])refs.add(rel)}
for(const rel of Object.keys(base.protected_sha256))if(!rel.startsWith('ep62/'))refs.add(`data/card-jobs/ep62/copy-versions/base-${base.base_receipt_sha256}/sources/${rel}`)
for(const a of base.snapshot.assets)refs.add(`${path.posix.dirname(base.html)}/${a.file}`)
for(const rel of ['research-mainline-shadow-policy-v3.json','research-mainline-shadow-policy-v2.json','research-mainline-shadow-policy-v1.json','research-mainline-shadow-index.json','q3-confirmation-shadow-policy-v1.json','q3-confirmation-shadow-index.jsonl','warning-confirmation-shadow-policy-v1.json'])refs.add(`data/strategy-evaluation/${rel}`)
for(const v of [2,3])refs.add(JSON.parse(fs.readFileSync(path.join(source,`data/strategy-evaluation/research-mainline-shadow-policy-v${v}.json`))).revision.authority_ref.path)
// Reuse existing tracked exact-byte evidence rather than capturing it again.
const tracked=execFileSync('git',['ls-files','-z'],{cwd:repo}).toString().split('\0').filter(Boolean)
const reusable=new Map()
for(const rel of tracked.filter(r=>r.startsWith('podcast/tools/fixtures/ep64-reviewed-history/podcast/'))){const b=fs.readFileSync(path.join(repo,rel));reusable.set(sha(b),rel)}
const blobs={}, files=[], registered_files=[]
function add(target,sourcePath,bytes,inventory=files){
 const digest=sha(bytes)
 let reuse=reusable.get(digest)
 if(!reuse)blobs[digest]=bytes.toString('base64')
 inventory.push({path:target,source_path:sourcePath,bytes:bytes.length,sha256:digest,...(reuse?{reuse}:{})})
}
for(const rel of [...refs].sort()){
 const original=reg.original_files[rel]??rel, bytes=fs.readFileSync(path.join(source,original))
 if(base.protected_sha256[rel]&&sha(bytes)!==base.protected_sha256[rel])throw Error(`original pin drift ${rel}`)
 add(rel,original,bytes)
}
const commit='874fa11784214e2ec4779f7eac9a8825da0105fd',ref=`${commit}:podcast/tools/lib/biaotai-formal-provenance.mjs`
add('baseline/biaotai-formal-provenance.mjs',`git:${ref}`,execFileSync('git',['show',ref],{cwd:repo}))
// Trace only reads of the real retained registered copy/research chains. No writes.
const read=fs.readFileSync,registeredRefs=new Set()
fs.readFileSync=function(file,...args){
 const absolute=file instanceof URL?fileURLToPath(file):typeof file==='string'?path.resolve(file):''
 if(absolute.startsWith(source+'/'))registeredRefs.add(path.relative(source,absolute))
 return read.call(this,file,...args)
}
try{resolveFridayCopy({podcastDir:source,episodeArg:'ep62'});resolveEP62ResearchSources(source)}finally{fs.readFileSync=read}
for(const rel of [...registeredRefs].sort())add(rel,rel,read(path.join(source,rel)),registered_files)
const warning_files=[],warningBlobs={}
for(let n=40;n<=60;n+=2)for(const name of ['biaotai-scan','published-calls','forecast-contracts','selection-validation-issuance','reveal-scan-contract','verdicts.computed']){
 const rel=`ep${n}/${name}.json`,file=path.join(source,rel)
 if(!fs.existsSync(file))continue
 const bytes=read(file),digest=sha(bytes)
 // The base fixture already supplies these exact bytes.
 if(files.some(f=>f.path===rel&&f.sha256===digest))continue
 warning_files.push({path:rel,source_path:rel,bytes:bytes.length,sha256:digest})
 warningBlobs[digest]=bytes.toString('base64')
}
const blobRows=entries=>Object.keys(entries).sort().map(sha256=>({sha256,bytes:Buffer.from(entries[sha256],'base64').length}))
const pack=entries=>gzipSync(Buffer.concat(blobRows(entries).map(row=>Buffer.from(entries[row.sha256],'base64'))),{level:9,mtime:0})
const warning=pack(warningBlobs)
fs.writeFileSync(path.join(here,'warning-history.json.gz'),warning)
const payload=pack(blobs)
const manifest={schema_version:'ep62-history-test-fixture/v1',scope:'Offline pre-R066 retained originals; exact bytes only; not native/staging/production proof',source_root:source,registration_source:{path:registrationPath,sha256:sha(fs.readFileSync(path.join(source,registrationPath)))},baseline_commit:commit,archive:{bytes:payload.length,sha256:sha(payload)},warning_archive:{bytes:warning.length,sha256:sha(warning)},blobs:blobRows(blobs),warning_blobs:blobRows(warningBlobs),files,registered_files,warning_files}
fs.writeFileSync(path.join(here,'bytes.json.gz'),payload)
fs.writeFileSync(path.join(here,'source-pins.json'),JSON.stringify(manifest,null,2)+'\n')
console.log(JSON.stringify({files:files.length,registered:registered_files.length,warning:warning_files.length,blobs:Object.keys(blobs).length,rawBytes:files.reduce((n,f)=>n+f.bytes,0),archive:manifest.archive}))
