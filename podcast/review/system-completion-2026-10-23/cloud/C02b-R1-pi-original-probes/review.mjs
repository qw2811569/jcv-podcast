import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { validateClosureManifest, appendClosureBundle, readClosureBundle } from './sandbox/podcast/tools/lib/closure-witness.mjs'
import { confirmedDualMarketClosure, requiredClosureRecheck } from './sandbox/podcast/tools/lib/market-closure.mjs'
import { buildPostcloseDelta } from './sandbox/podcast/tools/lib/editorial-intake.mjs'

const H = path.dirname(fileURLToPath(import.meta.url)), R = path.join(H, 'sandbox/podcast')
const group = process.argv[2], rows = [], sha = b => createHash('sha256').update(b).digest('hex')
const audit = JSON.parse(fs.readFileSync(path.join(H, 'audit.json')))
const annual = fs.readFileSync(path.join(H, 'packet/ep66/research-mainline-trading-calendar-2026-10-23.json'))
if (sha(annual) !== '7644c1a8af784c09f54670fd7413f536b13eb76c54d658058e8873d1aee32117') throw Error('PACKET_ANNUAL_MISMATCH')
function snapshot(root) {
  const result = {}
  function walk(p, rel = '') {
    for (const n of fs.readdirSync(p).sort()) {
      const f = path.join(p,n), k = rel+n, s = fs.lstatSync(f)
      if (s.isSymbolicLink()) result[k] = { link: fs.readlinkSync(f), inode: s.ino }
      else if (s.isDirectory()) { result[k+'/'] = { directory: true, inode: s.ino }; walk(f,k+'/') }
      else result[k] = { bytes:s.size, sha256:sha(fs.readFileSync(f)), inode:s.ino }
    }
  }
  walk(root); return result
}
function fixture(name) {
  const root = path.join(R,'cases',`g${group}-${name}`);fs.mkdirSync(path.join(root,'sources'),{recursive:true})
  fs.writeFileSync(path.join(root,'sources/annual.json'),annual)
  const sources=['twse','tpex'].map(market=>{
    const o=audit.originals.find(x=>x.id===(market==='twse'?'twse_pdf':'tpex_detail'))
    const raw=Buffer.from(o.raw_base64,'base64');if(sha(raw)!==o.body_sha256)throw Error('AUDIT_MISMATCH')
    const text=Buffer.from(market==='twse'?audit.twse_pdf_extraction.text:JSON.parse(raw).data.content)
    fs.writeFileSync(path.join(root,`sources/${market}.raw`),raw);fs.writeFileSync(path.join(root,`sources/${market}.txt`),text)
    return {issuer:market==='twse'?'Taiwan Stock Exchange':'Taipei Exchange',market,source_type:market==='twse'?'TWSE_CLOSURE_PDF':'TPEX_CLOSURE_JSON',affected_date:'2026-10-23',scope:'FULL_DAY',published_at:'2026-10-22T20:10:00+08:00',retrieved_at:'2026-10-23T05:12:45Z',url:o.url,id:market==='twse'?'8a8216d6a0fa351b01a1638507a10203':'23117',raw_path:`sources/${market}.raw`,raw_bytes:raw.length,raw_sha256:sha(raw),text_path:`sources/${market}.txt`,text_bytes:text.length,text_sha256:sha(text)}
  })
  return { root, manifest:{schema_version:'trading-calendar-closure-source-bundle/v2',affected_date:'2026-10-23',full_day:true,annual:{path:'sources/annual.json',bytes:annual.length,sha256:sha(annual)},previous_generation:null,sources} }
}
function save(f) { const b=Buffer.from(JSON.stringify(f.manifest));fs.writeFileSync(path.join(f.root,'manifest.json'),b);return {root:f.root,manifestPath:'manifest.json',expectedSha256:sha(b)} }
function changeText(f,market,text) {
  const s=f.manifest.sources.find(x=>x.market===market),b=Buffer.from(text)
  fs.writeFileSync(path.join(f.root,s.text_path),b);s.text_bytes=b.length;s.text_sha256=sha(b)
}
function api(label,root,expected,fn,accept) {
  const before=snapshot(root);let actual
  try {actual={returned:fn()}}catch(e){actual={threw:e.message}}
  const after=snapshot(root),mutation=JSON.stringify(before)!==JSON.stringify(after)
  const pass=accept(actual,mutation)
  rows.push({label,expected,actual,pass,mutation,inputs:before,after});console.log(label,pass?'PASS':'FAIL',actual.threw??'RETURNED',`mutation=${mutation}`)
  return actual.returned
}
const rejected=(a,m)=>typeof a.threw==='string'&&!m
const read=(f,made)=>readClosureBundle({root:f.root,bundlePath:made.path,expectedGeneration:made.generation})
function cliArgs(f,bundle='bundles') {
  const prefix=path.relative(R,f.root), m=structuredClone(f.manifest)
  m.annual.path=`${prefix}/${m.annual.path}`
  for(const s of m.sources)for(const key of ['raw_path','text_path'])s[key]=`${prefix}/${s[key]}`
  const b=Buffer.from(JSON.stringify(m));fs.writeFileSync(path.join(f.root,'cli-manifest.json'),b)
  return ['--closure-manifest',`${prefix}/cli-manifest.json`,'--expected-sha256',sha(b),'--bundle-root',`${prefix}/${bundle}`]
}
function child(args,extra={}) {
  const cmd=[process.execPath,'--require',path.join(H,'deny-io.cjs'),path.join(R,'tools/prepare-research-mainline-calendar.mjs'),...args]
  return new Promise(resolve=>{
    const p=spawn(cmd[0],cmd.slice(1),{cwd:R,env:{...process.env,C02B_IO_LOG:path.join(H,`group-${group}.io-denied`),...extra}})
    let stdout='',stderr='';p.stdout.on('data',b=>stdout+=b);p.stderr.on('data',b=>stderr+=b)
    p.on('close',(exit,signal)=>resolve({command:cmd,exit,signal,stdout,stderr}))
  })
}
async function cli(label,f,args,positive=false) {
  const before=snapshot(f.root),actual=await child(args),after=snapshot(f.root)
  let value;try{value=JSON.parse(actual.stdout.trim())}catch{}
  const mutation=JSON.stringify(before)!==JSON.stringify(after)
  const pass=positive?actual.exit===0&&value?.status==='WRITTEN'&&mutation:actual.exit===2&&!mutation
  rows.push({label,expected:positive?'exit0 + WRITTEN + verified generation file':'exit2 + explicit rejection + zero fixture mutation',actual,parsed:value,mutation,pass,inputs:before,after})
  console.log(label,pass?'PASS':'FAIL',`native_exit=${actual.exit}`,value?.status??actual.stderr.trim(),`mutation=${mutation}`)
  return value
}

if(group==='1') {
  for(const market of ['twse','tpex']){
    const f=fixture(`contradiction-${market}`)
    changeText(f,market,'2026年10月23日不實施「全日休市」，休市公告撤回；10/23維持開市。')
    const args=save(f)
    api(`raw unchanged / ${market} date-negation text rehashed`,f.root,'reject raw→text mismatch',()=>validateClosureManifest(args),rejected)
  }
  for(const type of ['hex-only','missing','drift']){
    const f=fixture(`annual-${type}`)
    if(type==='hex-only'){delete f.manifest.annual;f.manifest.annual_sha256='0'.repeat(64)}
    if(type==='missing')fs.unlinkSync(path.join(f.root,f.manifest.annual.path))
    if(type==='drift')fs.appendFileSync(path.join(f.root,f.manifest.annual.path),'DRIFT')
    const args=save(f);api(`annual ${type}`,f.root,'reject before output',()=>appendClosureBundle(args),rejected)
  }
  for(const market of ['twse','tpex'])for(const kind of ['raw_path','text_path'])for(const mode of ['drift','delete']){
    const f=fixture(`read-${market}-${kind}-${mode}`), made=appendClosureBundle(save(f))
    const file=path.join(f.root,f.manifest.sources.find(s=>s.market===market)[kind])
    if(mode==='drift')fs.appendFileSync(file,'DRIFT');else fs.unlinkSync(file)
    api(`reader ${market}/${kind}/${mode}`,f.root,'reader must digest/reopen exact reference',()=>read(f,made),rejected)
  }
  for(const mode of ['drift','delete']){
    const f=fixture(`read-annual-${mode}`),made=appendClosureBundle(save(f)),file=path.join(f.root,f.manifest.annual.path)
    if(mode==='drift')fs.appendFileSync(file,'DRIFT');else fs.unlinkSync(file)
    api(`reader annual/${mode}`,f.root,'reject annual invalidation',()=>read(f,made),rejected)
  }
  {
    const f=fixture('thin'),thin={schema_version:f.manifest.schema_version,affected_date:'2026-10-23',full_day:true,sources:[{market:'twse'},{market:'tpex'}]},b=Buffer.from(JSON.stringify(thin)),g=sha(b)
    fs.writeFileSync(path.join(f.root,'thin.json'),b)
    api('thin self-hashed bundle reader',f.root,'reject missing allrefs',()=>readClosureBundle({root:f.root,bundlePath:'thin.json',expectedGeneration:g}),rejected)
    api('thin direct adapter',f.root,'reject unverified object',()=>confirmedDualMarketClosure('2026-10-23',{...thin,generation:g}),rejected)
    const made=appendClosureBundle(save(f)),valid=read(f,made)
    api('spread valid reader object',f.root,'reject copied brand',()=>confirmedDualMarketClosure('2026-10-23',{...valid}),rejected)
    valid.affected_date='2026-10-26';valid.full_day=false;valid.generation='0'.repeat(64);valid.sources=[];delete valid.annual
    api('mutated reader object relabelled to 10/26 with no refs',f.root,'reject changed evidence, date, full-day and generation',()=>confirmedDualMarketClosure('2026-10-26',valid),rejected)
  }
  for(const kind of ['input','output-depth1','output-depth2','output-depth3','target','lock']){
    const f=fixture(`symlink-${kind}`),args=save(f),outside=path.join(H,`g1-outside-${kind}`);fs.mkdirSync(outside)
    let opts={...args,bundleRoot:'a/b/c'}
    if(kind==='input'){fs.renameSync(path.join(f.root,'sources'),path.join(outside,'sources'));fs.symlinkSync(path.join(outside,'sources'),path.join(f.root,'sources'))}
    else if(kind.startsWith('output')){
      const depth=Number(kind.at(-1)),parts=['a','b','c'];if(depth>1)fs.mkdirSync(path.join(f.root,...parts.slice(0,depth-1)),{recursive:true})
      fs.symlinkSync(outside,path.join(f.root,...parts.slice(0,depth)))
    }else{
      const g=validateClosureManifest(args).generation;fs.mkdirSync(path.join(f.root,'a/b/c'),{recursive:true})
      fs.symlinkSync(path.join(outside,'not-created'),path.join(f.root,kind==='lock'?'a/b/c.lock':`a/b/c/${g}.json`))
    }
    const externalBefore=snapshot(outside)
    api(`symlink ${kind}`,f.root,'reject before mkdir/lock/temp/append',()=>appendClosureBundle(opts),rejected)
    if(JSON.stringify(externalBefore)!==JSON.stringify(snapshot(outside)))throw Error('OUTSIDE_MUTATION')
  }
} else if(group==='2') {
  const good=fixture('positive'),result=await cli('true CLI legal official raw + EP66 annual',good,cliArgs(good),true)
  if(result){api('true CLI output reader/adapter readback',R,'same SHA/generation, no mutation',()=>{
    const b=readClosureBundle({root:R,bundlePath:result.path,expectedGeneration:result.generation})
    return {generation:b.generation,closure:confirmedDualMarketClosure('2026-10-23',b),fileHash:sha(fs.readFileSync(path.join(R,result.path)))}
  },(a,m)=>!a.threw&&!m&&a.returned.fileHash===result.generation)}
  const variants={
    missing_twse:f=>{f.manifest.sources=f.manifest.sources.filter(s=>s.market!=='twse')},
    missing_tpex:f=>{f.manifest.sources=f.manifest.sources.filter(s=>s.market!=='tpex')},
    half_day:f=>{f.manifest.sources[1].scope='HALF_DAY'},
    date_conflict:f=>{f.manifest.sources[1].affected_date='2026-10-26'},
    revoked_keyword_text:f=>changeText(f,'tpex','10/23「停止交易一日」公告已撤銷，當日正常交易'),
    negated_date_text:f=>changeText(f,'twse','10月23日並非全日休市，10月26日才停止交易一日'),
    unofficial_url:f=>{f.manifest.sources[0].url='https://www.twse.com.tw/other.pdf'},
    counterfeit_official_raw:f=>{const s=f.manifest.sources[1],b=Buffer.from(JSON.stringify({data:{content:'10月23日全日休市'}}));fs.writeFileSync(path.join(f.root,s.raw_path),b);s.raw_bytes=b.length;s.raw_sha256=sha(b);changeText(f,'tpex','10月23日全日休市')}
  }
  for(const [name,mutate]of Object.entries(variants)){const f=fixture(name);mutate(f);await cli(`true CLI ${name}`,f,cliArgs(f))}
  for(const depth of [1,2,3]){
    const f=fixture(`cli-link-${depth}`),parts=['a','b','c'],outside=path.join(H,`g2-outside-${depth}`);fs.mkdirSync(outside)
    if(depth>1)fs.mkdirSync(path.join(f.root,...parts.slice(0,depth-1)),{recursive:true})
    fs.symlinkSync(outside,path.join(f.root,...parts.slice(0,depth)))
    await cli(`true CLI output ancestor depth${depth}`,f,cliArgs(f,'a/b/c'))
    if(fs.readdirSync(outside).length)throw Error('OUTSIDE_MUTATION')
  }
  {
    // Unmodified packet index/registry and immutable policy/authority copies.
    // No financial policy is generated, amended, or adopted by this fixture.
    const W='/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast'
    for(const name of ['episode-registry.json','data/strategy-evaluation/research-mainline-shadow-index.json']){
      const dest=path.join(R,name);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(H,'packet',name),dest)
    }
    const policyDir='data/strategy-evaluation',policyCopies={}
    for(const name of fs.readdirSync(path.join(W,policyDir)).filter(n=>/^research-mainline-.*(?:policy|amendment).*\.json$/u.test(n))){
      const bytes=fs.readFileSync(path.join(W,policyDir,name));fs.writeFileSync(path.join(R,policyDir,name),bytes);policyCopies[name]=sha(bytes)
    }
    const outside=path.join(H,'g2-write-outside');fs.mkdirSync(outside)
    fs.copyFileSync(path.join(H,'packet/ep66/research-mainline-trading-calendar-2026-10-23.json'),path.join(outside,'research-mainline-trading-calendar-2026-10-23.json'))
    fs.symlinkSync(outside,path.join(R,'ep66'))
    const before=snapshot(outside),actual=await child(['--write'],{C02B_FIX_TIME:'2026-10-23T17:00:00+08:00'}),after=snapshot(outside)
    const pass=actual.exit===2&&/symlink|escape|outside/iu.test(actual.stderr+actual.stdout)&&JSON.stringify(before)===JSON.stringify(after)
    rows.push({label:'legacy true CLI --write EP66 ancestor symlink',expected:'reject symlink before calendar mutation; fixed fixture time 17:00; notification transports denied',actual,pass,mutation:JSON.stringify(before)!==JSON.stringify(after),inputs:before,after,policyCopies})
    console.log('true CLI --write ancestor symlink',pass?'PASS':'FAIL',`native_exit=${actual.exit}`,actual.stderr.trim(),actual.stdout.trim())
  }
  {
    const f=fixture('compete'),args=cliArgs(f),before=snapshot(f.root),actual=await Promise.all([child(args),child(args)]),after=snapshot(f.root)
    const parsed=actual.map(a=>{try{return JSON.parse(a.stdout)}catch{return null}}),files=fs.readdirSync(path.join(f.root,'bundles')).filter(n=>n.endsWith('.json'))
    const pass=actual.every((a,i)=>a.exit===0&&['WRITTEN','READY'].includes(parsed[i]?.status)||a.exit===2&&a.stderr.includes('CALENDAR_SOURCE_BUSY'))&&parsed.some(a=>a?.status==='WRITTEN')&&files.length===1&&sha(fs.readFileSync(path.join(f.root,'bundles',files[0])))===files[0].slice(0,-5)
    rows.push({label:'two native independent CLI processes same legal input',expected:'one generation; WRITTEN plus READY or explicit BUSY',actual,parsed,pass,inputs:before,after,mutation:true});console.log('two processes',pass?'PASS':'FAIL',actual.map((a,i)=>[a.exit,parsed[i]?.status??a.stderr.trim()]))
    const beforeRetry=snapshot(f.root),retry=await child(args),afterRetry=snapshot(f.root),value=JSON.parse(retry.stdout)
    const noop=retry.exit===0&&value.status==='READY'&&JSON.stringify(beforeRetry)===JSON.stringify(afterRetry)
    rows.push({label:'competition successor identical no-op inode/hash',actual:retry,pass:noop,mutation:!noop,inputs:beforeRetry,after:afterRetry});console.log('same input successor no-op',noop?'PASS':'FAIL')
  }
  {
    const receipts=JSON.parse(fs.readFileSync(path.join(H,'packet-receipts.json'))),get=p=>JSON.parse(fs.readFileSync(path.join(H,'packet',p)))
    const args={preclose:get('ep66/editorial-intake.preclose.json'),precloseReceipt:receipts['ep66/editorial-intake.preclose.json'],builtAt:'2026-10-23T15:30:00+08:00',currentMarketPack:get('ep66/editorial-intake-sources/preclose/market-pack.provisional.json'),currentMarketPackReceipt:receipts['ep66/editorial-intake-sources/preclose/market-pack.provisional.json'],currentSectorBoard:get('ep66/editorial-intake-sources/preclose/sector-board.preclose.json'),currentSectorBoardReceipt:receipts['ep66/editorial-intake-sources/preclose/sector-board.preclose.json'],currentConferenceEvents:get('ep66/editorial-intake.preclose.json').investor_conferences,currentConferenceReceipts:['sii','otc'].map(m=>receipts[`ep66/editorial-intake-sources/preclose/mops-conferences-${m}-202610.json`])}
    api('existing buildPostcloseDelta + packet 10/22 readback',H+'/packet','before/after 10/22, zero new sessions, no mutation; not pack gate PASS',()=>{const x=buildPostcloseDelta(args);return {market_delta:x.market_delta,required_rechecks:x.required_rechecks}},(a,m)=>!a.threw&&!m&&a.returned.market_delta.before_as_of.startsWith('2026-10-22')&&a.returned.market_delta.after_as_of.startsWith('2026-10-22')&&a.returned.market_delta.new_sessions.length===0)
    args.currentMarketPack={...args.currentMarketPack,as_of:'2026-10-23'}
    api('existing consumer rejects invented 10/23 as_of',H+'/packet','throw cutoff mismatch',()=>buildPostcloseDelta(args),rejected)
    api('static historical/default dates',H+'/packet','10/23→10/22; old closures stable; 10/16 and 10/26 null',()=>Object.fromEntries(['2026-09-25','2026-09-28','2026-10-09','2026-10-16','2026-10-23','2026-10-26'].map(d=>[d,{closure:confirmedDualMarketClosure(d),recheck:requiredClosureRecheck(d)}])),(a,m)=>!a.threw&&!m&&a.returned['2026-10-23'].closure.last_complete_session==='2026-10-22'&&a.returned['2026-10-26'].closure===null&&a.returned['2026-10-16'].closure===null)
  }
} else throw Error('GROUP_INVALID')
const report={group,scope:'isolated source engineering only; no formal/native full-consumer fencing',rows,failed:rows.filter(r=>!r.pass).map(r=>r.label)}
fs.writeFileSync(path.join(H,`group-${group}.json`),JSON.stringify(report,null,2)+'\n')
console.log('FAILED',JSON.stringify(report.failed));process.exitCode=report.failed.length?1:0
