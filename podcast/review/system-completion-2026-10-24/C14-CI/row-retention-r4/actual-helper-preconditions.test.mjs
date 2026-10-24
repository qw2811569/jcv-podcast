import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {pathToFileURL} from 'node:url'
const sha=raw=>crypto.createHash('sha256').update(raw).digest('hex')
const paths=JSON.parse(process.env.C14_PROBE_PATHS),out=path.resolve(process.env.C14_PROBE_OUT)
fs.mkdirSync(out,{recursive:true})
for(const [i,source]of paths.entries())test(`actual helper ${path.relative(process.cwd(),source)} retains synthetic nonempty dual market`,async t=>{
 const module=await import(pathToFileURL(source).href),f=await module.sealedFutureResearch(t)
 const root=f.root,read=p=>JSON.parse(fs.readFileSync(path.join(root,p))),post=read('ep60/editorial-intake.postclose-delta.json')
 const currentRef=post.current_source_receipts.find(r=>r.role==='closing_market_delta'),packPaths=[currentRef.path,'ep60/market-pack.json']
 const snapshot={source:path.relative(process.cwd(),source),sourceSha256:sha(fs.readFileSync(source)),root,helperExecuted:true,loaderChange:'append export; original test registration disabled; helper body and import.meta dirname unchanged',packs:[],parentRefs:[],preclose:post.preclose,airDate:post.air_date,marketDelta:post.market_delta}
 const dir=path.join(out,String(i));fs.mkdirSync(dir,{recursive:true})
 for(const p of packPaths){const raw=fs.readFileSync(path.join(root,p)),value=JSON.parse(raw);fs.writeFileSync(path.join(dir,p.endsWith('postclose.json')?'current-pack.json':'canonical-pack.json'),raw);snapshot.packs.push({path:p,bytes:raw.length,sha256:sha(raw),asOf:value.as_of,sessionDates:value.session_dates,rows:value.rows,synthetic:value.synthetic??null})}
 const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)])
 for(const file of walk(path.join(root,'ep60')).filter(p=>p.endsWith('.json'))){let data;try{data=JSON.parse(fs.readFileSync(file))}catch{continue}const visit=v=>{if(Array.isArray(v)){v.forEach(visit);return}if(!v||typeof v!=='object')return;if(packPaths.includes(v.path)&&typeof v.sha256==='string'){const raw=fs.readFileSync(path.join(root,v.path));snapshot.parentRefs.push({parent:path.relative(root,file),path:v.path,expectedSha256:v.sha256,actualSha256:sha(raw),hashMatched:v.sha256===sha(raw),bytesMatched:!('bytes'in v)||v.bytes===raw.length})}Object.values(v).forEach(visit)};visit(data)}
 fs.copyFileSync(path.join(root,'ep60/editorial-intake.postclose-delta.json'),path.join(dir,'postclose.json'));fs.copyFileSync(path.join(root,'ep60/editorial-intake.preclose.json'),path.join(dir,'preclose.json'))
 snapshot.precloseRefMatched=post.preclose.sha256===sha(fs.readFileSync(path.join(root,post.preclose.path)))
 snapshot.contract={nonemptyDualMarket:snapshot.packs.every(p=>['twse','tpex'].every(m=>p.rows?.some(r=>r.market===m&&r.date.slice(0,10)==='2026-10-22'&&r.breadth?.scope==='ordinary_share'&&r.breadth.advancing/r.breadth.universe_count===0.5))),noAirdateRows:snapshot.packs.every(p=>p.rows?.every(r=>r.date.slice(0,10)<='2026-10-22')),lastCompleteAsOf:snapshot.packs.every(p=>p.asOf==='2026-10-22'),deltaEmpty:post.market_delta.rows.length===0&&post.market_delta.new_sessions.length===0,refsMatched:snapshot.parentRefs.length>0&&snapshot.parentRefs.every(r=>r.hashMatched&&r.bytesMatched)&&snapshot.precloseRefMatched}
 fs.writeFileSync(path.join(dir,'receipt.json'),JSON.stringify(snapshot,null,2)+'\n');t.diagnostic(JSON.stringify({source:snapshot.source,packs:snapshot.packs.map(p=>({path:p.path,rows:p.rows.length,sha256:p.sha256})),contract:snapshot.contract}))
 assert.equal(snapshot.contract.nonemptyDualMarket,true,'current and canonical packs must each retain actual 10/22 TWSE/TPEX ordinary_share rows with breadth50')
 assert.equal(snapshot.contract.noAirdateRows,true);assert.equal(snapshot.contract.lastCompleteAsOf,true);assert.equal(snapshot.contract.deltaEmpty,true);assert.equal(snapshot.contract.refsMatched,true)
})
