import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {bothMarketsAdvancingSharePct} from '../../../../tools/lib/hybrid-quadrant-selection.mjs'
import {checkEditorialIntake} from '../../../../tools/check-editorial-intake.mjs'
import {requiredClosureRecheck} from '../../../../tools/lib/market-closure.mjs'
const sha=raw=>crypto.createHash('sha256').update(raw).digest('hex')
const paths=JSON.parse(process.env.C14_PROBE_PATHS),out=path.resolve(process.env.C14_PROBE_OUT),sessions=['2026-10-19','2026-10-20','2026-10-21','2026-10-22']
fs.mkdirSync(out,{recursive:true})
for(const [i,source]of paths.entries())test(`actual integrated closure producer and canonical consumer ${path.relative(process.cwd(),source)}`,async t=>{
 const {sealedFutureResearch}=await import(pathToFileURL(source).href),f=await sealedFutureResearch(t),root=f.root
 const read=p=>JSON.parse(fs.readFileSync(path.join(root,p))),postPath='ep60/editorial-intake.postclose-delta.json',prePath='ep60/editorial-intake.preclose.json',originalPost=fs.readFileSync(path.join(root,postPath)),post=JSON.parse(originalPost),pre=read(prePath)
 const ref=post.current_source_receipts.find(r=>r.role==='closing_market_delta'),packPaths=[ref.path,'ep60/market-pack.json',...(['ep60/recording-market-pack.json'].filter(p=>fs.existsSync(path.join(root,p))))]
 const dir=path.join(out,String(i));fs.mkdirSync(dir,{recursive:true});const row={source:path.relative(process.cwd(),source),sourceSha256:sha(fs.readFileSync(source)),actualHelperExecutedOnce:true,originalTestBodiesRegistered:false,root,packs:[],parents:[],negatives:[],positive:{},airDate:post.air_date,marketDelta:post.market_delta}
 const rawPacks=new Map()
 for(const [j,p]of packPaths.entries()){const raw=fs.readFileSync(path.join(root,p)),value=JSON.parse(raw);rawPacks.set(p,raw);const name=['current-pack.json','canonical-pack.json','recording-pack.json'][j];fs.writeFileSync(path.join(dir,name),raw);row.packs.push({path:p,sha256:sha(raw),bytes:raw.length,value})}
 const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)])
 for(const file of walk(path.join(root,'ep60')).filter(p=>p.endsWith('.json'))){let v;try{v=JSON.parse(fs.readFileSync(file))}catch{continue}const visit=x=>{if(Array.isArray(x)){x.forEach(visit);return}if(!x||typeof x!=='object')return;if(packPaths.includes(x.path)&&typeof x.sha256==='string'){const raw=fs.readFileSync(path.join(root,x.path));row.parents.push({parent:path.relative(root,file),...x,actualSha256:sha(raw),hashMatched:x.sha256===sha(raw),bytesMatched:!('bytes'in x)||x.bytes===raw.length})}Object.values(x).forEach(visit)};visit(v)}
 row.positive.nonempty=row.packs.every(p=>p.value.rows?.length===2&&['twse','tpex'].every(m=>p.value.rows.some(r=>r.market===m&&r.date==='2026-10-22'&&r.breadth?.scope==='ordinary_share'&&r.breadth.advancing===400&&r.breadth.universe_count===800)))
 row.positive.sameLegalSessions=row.packs.every(p=>JSON.stringify(p.value.session_dates)===JSON.stringify(sessions)&&p.value.as_of==='2026-10-22')
 row.positive.synthetic=row.packs.every(p=>p.value.synthetic===true||/synthetic|合成/i.test(String(p.value.synthetic??'')))
 row.positive.refs=row.parents.length>0&&row.parents.every(r=>r.hashMatched&&r.bytesMatched)&&post.preclose.sha256===sha(fs.readFileSync(path.join(root,prePath)))
 row.positive.closure=post.market_delta.rows.length===0&&post.market_delta.new_sessions.length===0&&post.required_rechecks.includes(requiredClosureRecheck('2026-10-23'))&&post.air_date.slice(0,10)==='2026-10-23'&&read('episode-registry.json').episodes.ep60.air_date==='2026-10-23'
 const canonical=read('ep60/market-pack.json');try{row.canonicalConsumer={ok:true,breadth:bothMarketsAdvancingSharePct(canonical,{episode:60,asOf:'2026-10-22'})}}catch(error){row.canonicalConsumer={ok:false,error:String(error.message),stack:String(error.stack)}}
 row.positive.intake=checkEditorialIntake({podcastDir:root,episodeArg:'ep60',phase:'postclose'})
 for(const [label,bad]of [['stale-tail',{...structuredClone(canonical),session_dates:['2026-10-19','2026-10-20','2026-10-21']}],['duplicate-session',{...structuredClone(canonical),session_dates:[...sessions,'2026-10-22']}]] ){
  let error;try{bothMarketsAdvancingSharePct(bad,{episode:60,asOf:'2026-10-22'})}catch(e){error=String(e.message)};row.negatives.push({label,blocked:!!error,error,badPack:bad});assert.match(error??'',/session_dates/)
 }
 const originalPack=rawPacks.get(ref.path),packFile=path.join(root,ref.path),postFile=path.join(root,postPath)
 const restore=()=>{fs.writeFileSync(packFile,originalPack);fs.writeFileSync(postFile,originalPost)}
 try{
  const bad=JSON.parse(originalPack);bad.as_of='2026-10-23';bad.session_dates=[...sessions,'2026-10-23'];bad.rows=bad.rows.map(r=>({...r,date:'2026-10-23'}));const raw=Buffer.from(JSON.stringify(bad,null,2)+'\n');fs.writeFileSync(packFile,raw);const repinned=JSON.parse(originalPost),newref=repinned.current_source_receipts.find(r=>r.role==='closing_market_delta');newref.sha256=sha(raw);if('bytes'in newref)newref.bytes=raw.length;fs.writeFileSync(postFile,JSON.stringify(repinned,null,2)+'\n');const result=checkEditorialIntake({podcastDir:root,episodeArg:'ep60',phase:'postclose'});row.negatives.push({label:'fake-airdate-market-repinned',blocked:result.status==='BLOCKED',currentBytes:raw.length,currentSha256:sha(raw),repinnedParent:newref,result});assert.equal(result.status,'BLOCKED');assert.match(result.errors.join('\n'),/current market pack 必須停在最後完整交易日/u)
 }finally{restore()}
 try{fs.writeFileSync(packFile,Buffer.concat([originalPack,Buffer.from(' ')]));const result=checkEditorialIntake({podcastDir:root,episodeArg:'ep60',phase:'postclose'});row.negatives.push({label:'receipt-byte-sha-drift',blocked:result.status==='BLOCKED',result});assert.equal(result.status,'BLOCKED');assert.match(result.errors.join('\n'),/sha256|SHA|bytes/u)}finally{restore()}
 row.rawBytesRestoredAfterNegatives=packPaths.every(p=>fs.readFileSync(path.join(root,p)).equals(rawPacks.get(p)))&&fs.readFileSync(postFile).equals(originalPost)
 fs.copyFileSync(path.join(root,prePath),path.join(dir,'preclose.json'));fs.copyFileSync(postFile,path.join(dir,'postclose.json'));fs.writeFileSync(path.join(dir,'receipt.json'),JSON.stringify(row,null,2)+'\n')
 t.diagnostic(JSON.stringify({source:row.source,positive:row.positive,consumer:row.canonicalConsumer,negatives:row.negatives.map(r=>({label:r.label,blocked:r.blocked})),restored:row.rawBytesRestoredAfterNegatives}))
 assert.equal(row.canonicalConsumer.ok,true,'actual canonical consumer must accept actual generated pack');assert.equal(row.canonicalConsumer.breadth,50)
 for(const key of ['nonempty','sameLegalSessions','synthetic','refs','closure'])assert.equal(row.positive[key],true,key)
 assert.equal(row.positive.intake.status,'PASS');assert.equal(row.negatives.length,4);assert.ok(row.negatives.every(r=>r.blocked));assert.equal(row.rawBytesRestoredAfterNegatives,true)
})
