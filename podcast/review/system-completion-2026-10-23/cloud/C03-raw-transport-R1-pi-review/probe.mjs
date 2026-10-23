// INDEPENDENT LOCAL FIXTURE ONLY. Fake response bodies and sanitized I/O spies.
// Core P1 governor/registry/errors/abort and P3 producer/checker are NOT mocked.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import net from 'node:net'

const [group, repo, tmp] = process.argv.slice(2)
const cloud = path.join(repo, 'podcast/review/system-completion-2026-10-23/cloud')
const { collectSupplementalSources: collect, validateSupplementalSources: validate } = await import(pathToFileURL(path.join(repo, 'podcast/tools/lib/research-news-sources.mjs')))
const { collectResearchNews: collector } = await import(pathToFileURL(path.join(repo, 'podcast/tools/collect-research-news.mjs')))
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const snapshot = JSON.parse(fs.readFileSync(path.join(cloud, 'C03-governor-readonly-source/manifest.json')))
const results = []
let imports = 0, networkTripwire = 0, baseCalls = 0, rssCalls = 0
globalThis.silentSpy = []
globalThis.fetch = () => { networkTripwire++; throw Error('NETWORK_FORBIDDEN') }
const unhandled = []
process.on('unhandledRejection', e => unhandled.push(String(e)))
const hook = registerHooks({ load(url, ctx, next) {
  if (url.startsWith(pathToFileURL(tmp).href)) {
    if (url.endsWith('/finmind-governor.js')) imports++
    if (url.endsWith('/silentDropLog.js')) return { format:'module', shortCircuit:true, source:`export async function recordSilentDrop(x) { globalThis.silentSpy.push({context:x.context,reason:x.reason,code:x.code,dataset:x.dataset,error:{code:x.error?.code,status:x.error?.status,message:x.error?.message}}) }` }
    if (url.endsWith('/datetime.js')) return { format:'module', shortCircuit:true, source:`export function storageDateDaysAgo() { throw Error('DATETIME_MUST_NOT_RUN') }` }
  }
  return next(url, ctx)
}})
// Prove the child sandbox really denies a socket, not merely a fetch mock.
await new Promise(resolve => { const s = net.connect({host:'127.0.0.1',port:9}); s.on('error', e => { assert.equal(e.code,'EPERM'); resolve() }) })
console.log(JSON.stringify({sandbox:'socket EPERM verified',group,node:process.version}))
function fresh(label) {
  const root = fs.mkdtempSync(path.join(tmp, label+'-'))
  fs.mkdirSync(path.join(root,'data/raw'), {recursive:true})
  fs.writeFileSync(path.join(root,'episode-registry.json'), '{"episodes":{}}')
  const workspace = path.join(root,'p1')
  for (const f of snapshot.files) {
    const b = fs.readFileSync(path.join(repo, f.snapshot_path))
    assert.equal(b.length,f.bytes); assert.equal(sha(b),f.sha256)
    const dest = path.join(workspace, f.path)
    fs.mkdirSync(path.dirname(dest),{recursive:true}); fs.writeFileSync(dest,b)
  }
  fs.writeFileSync(path.join(workspace,'package.json'), '{"type":"module"}')
  return {root,workspace}
}
const rows = [{date:'2026-10-25',title:'FIXTURE 台積電',link:'https://example.invalid/a'}]
const body = Buffer.concat([Buffer.from([239,187,191]),Buffer.from(` {\n "status":200, "data":${JSON.stringify(rows)}\n } \n`)])
const xml = '<rss version="2.0"><channel><title>FIXTURE</title></channel></rss>'
const sources = [{url:'https://feeds.feedburner.com/rsscna/finance',publisher:'中央社',kind:'original_article'}]
function writer(root) { return ({kind,bytes}) => { const relative = `data/raw/${sha(bytes)}.${kind === 'finmind-descriptor'?'json':'txt'}`; fs.writeFileSync(path.join(root,relative),bytes); return {path:relative,sha256:sha(bytes),bytes:bytes.length} } }
function opts(f, extra={}) {return {podcastRoot:f.root,workspaceRoot:f.workspace,stockIds:['2330','2330'],asOfDate:'2026-10-26',clock:()=>new Date('2026-10-26T01:00:00Z'),mode:'governed',requestBudget:1,writeRawEvidence:writer(f.root),...extra}}
async function check(name, fn) { const began=performance.now(); try { const detail = await fn(); results.push({name,status:'PASS',elapsed_ms:performance.now()-began,...detail}) } catch(e) { results.push({name,status:'HARNESS_OR_ASSERTION_FAILURE',elapsed_ms:performance.now()-began,error:e.stack}) } }
async function runCase(label, makeResponse, expectedReason=null) {
  const f=fresh(label); const start=baseCalls, spy=globalThis.silentSpy.length
  let original
  const result = await collect(opts(f,{fetchImpl:async (...args)=>{baseCalls++; assert.ok(args[1].signal instanceof AbortSignal); assert.equal(args[1].headers['User-Agent'],'portfolio-dashboard/1.0'); original=makeResponse(); return original}}))
  assert.equal(result.upstream_requests,1); assert.equal(result.base_fetch_invocations,1); assert.equal(baseCalls-start,1)
  if(expectedReason) {assert.equal(result.complete,false); assert.match(result.gaps[0].reason,expectedReason)}
  else {assert.equal(result.complete,true,JSON.stringify(result.gaps)); assert.equal(original.bodyUsed,true)}
  return {f,result, detail:{attempts:1,base_fetch:1,complete:result.complete,gaps:result.gaps,silentDrop:globalThis.silentSpy.slice(spy)}}
}
if (group==='G1') {
  await check('true_P1_query_BOM_exact_body', async()=>{
    const {f,result,detail}=await runCase('bom',()=>new Response(body))
    const ref=result.supplemental_sources[0].raw_refs_sha256_bytes[0]
    const descriptor=JSON.parse(fs.readFileSync(path.join(f.root,ref.path)))
    assert.deepEqual(fs.readFileSync(path.join(f.root,descriptor.transport_ref.body_ref.path)),body)
    assert.notEqual(sha(body),sha(Buffer.from(JSON.stringify(rows))))
    assert.equal(validate(f.root,{...result,supplemental_quarantine:result.quarantine}).length,2)
    return {...detail,raw_sha256:sha(body),raw_bytes:body.length}
  })
  for(const data of [[],null,undefined]) await check('empty_'+String(data),async()=> (await runCase('empty',()=>new Response(JSON.stringify({status:200,data})))).detail)
  for(const [label,text,status] of [['402','upper limit',402],['429','too many',429],['payload402','{"status":402,"msg":"upper limit"}',200],['invalid','not json',200],['schema','{"status":200,"data":{}}',200]]) {
    await check('baseline_vs_capture_'+label,async()=>{
      const baseline=fresh('baseline'); const q=await import(pathToFileURL(path.join(baseline.workspace,'api/_lib/finmind-governor.js')))
      let error
      try{await q.queryFinMindDataset('news',{code:'2330',startDate:'2026-10-13',endDate:'2026-10-26',fetchImpl:async()=>new Response(text,{status})})}catch(e){error={code:e.code,status:e.status,message:e.message}}
      assert.ok(error)
      const {f,result,detail}=await runCase(label,()=>new Response(text,{status}),/^GOVERNOR_/)
      assert.deepEqual(detail.silentDrop[0].error,error)
      const expected = `GOVERNOR_${error.status ?? error.message}`; assert.equal(result.gaps[0].reason,expected)
      let cached=null
      if(['402','429','payload402'].includes(label)) {
        const again=await collect(opts(f,{fetchImpl:async()=>{throw Error('cached must not fetch')}}))
        assert.equal(again.upstream_requests,1); assert.equal(again.base_fetch_invocations,0)
        cached={attempts:again.upstream_requests,base_fetch:again.base_fetch_invocations,gaps:again.gaps}
      }
      return {...detail,baseline_error:error,cached}
    })
  }
  await check('original_abort_no_fetch',async()=>{
    const f=fresh('abort');const q=await import(pathToFileURL(path.join(f.workspace,'api/_lib/finmind-governor.js')))
    const abort=new AbortController();const reason=Error('FIXTURE_ABORT');abort.abort(reason)
    await assert.rejects(q.queryFinMindDataset('news',{code:'2330',startDate:'2026-10-13',endDate:'2026-10-26',signal:abort.signal,fetchImpl:()=>{throw Error('MUST_NOT_FETCH')}}),e=>e===reason)
    assert.equal(q.getFinMindGovernorState().tokens,1600)
    return {attempts:1,base_fetch:0,silentDrop:globalThis.silentSpy.at(-1)}
  })
  await check('oversize_success_query_P3_gap_no_tee_hang',async()=> (await runCase('large',()=>new Response(JSON.stringify({status:200,data:[],padding:'x'.repeat(2*1024*1024)})),/RAW_CAPTURE_CAPTURE_TOO_LARGE/)).detail)
  await check('clone_throw_original_query_success',async()=> (await runCase('clone-throw',()=>{const r=new Response('{"status":200,"data":[]}');r.clone=()=>{throw Error('FIXTURE_CLONE_THROW')};return r},/RAW_CAPTURE_FIXTURE_CLONE_THROW/)).detail)
  await check('clone_stream_failure_original_query_success',async()=> (await runCase('stream-error',()=>{const r=new Response('{"status":200,"data":[]}');r.clone=()=>new Response(new ReadableStream({start(c){c.error(Error('FIXTURE_STREAM_FAIL'))}}));return r},/RAW_CAPTURE_FIXTURE_STREAM_FAIL/)).detail)
  await check('clone_stream_timeout_original_query_success',async()=> (await runCase('timeout',()=>{const r=new Response('{"status":200,"data":[]}');r.clone=()=>new Response(new ReadableStream({}));return r},/RAW_CAPTURE_CAPTURE_TIMEOUT/)).detail)
  await check('RED_unbounded_arrayBuffer_fallback',async()=>{
    const f=fresh('fallback');let calls=0,arrayBufferCalls=0,timer
    const pending=collect(opts(f,{fetchImpl:async()=>{calls++;const r=new Response('{"status":200,"data":[]}');r.clone=()=>({body:null,arrayBuffer:()=>{arrayBufferCalls++;return new Promise(()=>{})}});return r}}))
    const value=await Promise.race([pending.then(x=>({settled:true,result:x})),new Promise(resolve=>{timer=setTimeout(()=>resolve({settled:false}),8500)})]);clearTimeout(timer)
    assert.equal(calls,1)
    assert.equal(value.settled,true);assert.equal(value.result.complete,false);assert.equal(value.result.gaps[0].reason,'RAW_CAPTURE_CAPTURE_READER_UNAVAILABLE');assert.equal(arrayBufferCalls,0)
    return {finding:'CLOSED',observed:value,attempts:1,base_fetch:calls,arrayBufferCalls,fixture:'original same pending arrayBuffer fault; original native Response/json and true governor unchanged'}
  })
} else {
  function collectorOpts(f,extra={}) { return {podcastRoot:f.root,episodeArg:'ep66',asOfDate:'2026-10-26',fetchedAt:'2026-10-26T01:00:00Z',sources,stockIds:['2330'],fetchImpl:async url=>{if(String(url).startsWith('https://api.finmindtrade.com/')) {baseCalls++;return new Response(body)} rssCalls++;return new Response(xml)},supplemental:{mode:'governed',workspaceRoot:f.workspace,requestBudget:1},...extra} }
  let f,first,descriptor,ref
  await check('true_collector_manifest_then_offline_pin_reader',async()=>{
    f=fresh('collector'); first=await collector(collectorOpts(f)); assert.equal(first.manifest.complete,true)
    ref=first.manifest.supplemental_sources[0].raw_refs_sha256_bytes[0]; descriptor=JSON.parse(fs.readFileSync(path.join(f.root,ref.path)))
    assert.deepEqual(fs.readFileSync(path.join(f.root,descriptor.transport_ref.body_ref.path)),body)
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.root,first.manifestPath))),first.manifest)
    const i=imports,b=baseCalls
    assert.equal(first.manifest.supplemental_sources[0].transport_binding,'finmind-governed-response/v1')
    const replay=await collect(opts(f,{mode:'pin-only',workspaceRoot:'/DO_NOT_IMPORT',sourceRefs:[{source_type:'finmind_news_pin',code:'2330',transport_binding:first.manifest.supplemental_sources[0].transport_binding,...ref}],fetchImpl:()=>{throw Error('OFFLINE_FETCH')}}))
    assert.deepEqual(replay.event_candidates,first.manifest.event_candidates);assert.equal(imports,i);assert.equal(baseCalls,b)
    assert.deepEqual(replay.supplemental_sources,first.manifest.supplemental_sources)
    assert.equal(validate(f.root,first.manifest).length,2)
    return {attempts:first.manifest.supplemental_request_receipt.upstream_requests,base_fetch:first.manifest.supplemental_request_receipt.base_fetch_invocations,rss_fetch:1,offline:{attempts:replay.upstream_requests,base_fetch:replay.base_fetch_invocations,imports:imports-i},body_ref:descriptor.transport_ref.body_ref,descriptor_ref:ref}
  })
  await check('body_byte_drift_reader_rejects',async()=>{
    const file=path.join(f.root,descriptor.transport_ref.body_ref.path);fs.appendFileSync(file,'x')
    assert.throws(()=>validate(f.root,first.manifest),/SUPPLEMENTAL_RAW_DRIFT/)
    await assert.rejects(collect(opts(f,{mode:'pin-only',sourceRefs:[{source_type:'finmind_news_pin',code:'2330',...ref}]})),/SUPPLEMENTAL_RAW_DRIFT/)
    fs.writeFileSync(file,body);return {reject:'SUPPLEMENTAL_RAW_DRIFT'}
  })
  await check('RED_collector_cache_ignores_transport_body_drift',async()=>{
    const file=path.join(f.root,descriptor.transport_ref.body_ref.path);fs.appendFileSync(file,'x');const b=baseCalls,r=rssCalls
    const monitored=[file,path.join(f.root,ref.path),path.join(f.root,first.manifestPath)]
    const state=()=>monitored.map(p=>({sha256:sha(fs.readFileSync(p)),inode:fs.statSync(p).ino}))
    const before=state()
    await assert.rejects(collector(collectorOpts(f)),/RESEARCH_NEWS_SUPPLEMENTAL_CACHE_DRIFT: SUPPLEMENTAL_RAW_DRIFT/)
    assert.deepEqual(state(),before);assert.equal(baseCalls-b,0);assert.equal(rssCalls-r,0)
    fs.writeFileSync(file,body)
    return {finding:'CLOSED',reject:'RESEARCH_NEWS_SUPPLEMENTAL_CACHE_DRIFT: SUPPLEMENTAL_RAW_DRIFT',base_fetch:0,rss_fetch:0,all_original_bytes_and_inodes_unchanged:true}
  })
  await check('RED_transport_ref_downgrade_without_typed_source_binding',async()=>{
    const reduced=structuredClone(descriptor);delete reduced.transport_ref
    const bytes=Buffer.from(JSON.stringify(reduced)+'\n'), newRef=writer(f.root)({kind:'finmind-descriptor',bytes})
    // Only mechanical content-address/ref rebind, no change to identity/date/rows,
    // no consumed brief rewrite. Original artifacts are retained untouched.
    const m=structuredClone(first.manifest);m.supplemental_sources[0].raw_refs_sha256_bytes=[newRef]
    for(const row of [...m.event_candidates,...m.supplemental_quarantine]) row.raw_ref=newRef
    assert.equal(m.supplemental_sources[0].transport_binding,'finmind-governed-response/v1')
    assert.throws(()=>validate(f.root,m),/SUPPLEMENTAL_TRANSPORT_REF_INVALID/)
    await assert.rejects(collect(opts(f,{mode:'pin-only',sourceRefs:[{source_type:'finmind_news_pin',code:'2330',transport_binding:m.supplemental_sources[0].transport_binding,...newRef}]})),/SUPPLEMENTAL_TRANSPORT_REF_INVALID/)
    // Genuine legacy contract: no independent governed binding, descriptor-only.
    const legacy=await collect(opts(f,{mode:'pin-only',sourceRefs:[{source_type:'finmind_news_pin',code:'2330',...newRef}]}))
    assert.equal(legacy.complete,true);assert.equal(validate(f.root,{...legacy,supplemental_quarantine:legacy.quarantine}).length,1)
    assert.equal(legacy.supplemental_sources[0].transport_binding,undefined)
    return {finding:'CLOSED',validator:'SUPPLEMENTAL_TRANSPORT_REF_INVALID',offline:'SUPPLEMENTAL_TRANSPORT_REF_INVALID',transport_binding:m.supplemental_sources[0].transport_binding,legacy:{complete:true,receipts:1,no_governed_type:true},note:'Same descriptor deletion and mechanical rebind; independent governed source/pin binding retained. No external identity proof or all-metadata rewrite resistance claimed.'}
  })
  await check('normal_samebytes_cache_then_frozen_drift',async()=>{
    const bodyFile=path.join(f.root,descriptor.transport_ref.body_ref.path)
    const manifestFile=path.join(f.root,first.manifestPath)
    const brief=path.join(f.root,'ep66/cowork/brief.research.json')
    fs.mkdirSync(path.dirname(brief),{recursive:true})
    const bytes=fs.readFileSync(manifestFile)
    fs.writeFileSync(brief,JSON.stringify({required_inputs:[{path:first.manifestPath,sha256:sha(bytes),bytes:bytes.length}]}))
    const files=[bodyFile,path.join(f.root,ref.path),manifestFile,brief]
    const state=()=>files.map(p=>({sha256:sha(fs.readFileSync(p)),inode:fs.statSync(p).ino}))
    const stable=state(), b=baseCalls,r=rssCalls
    const good=await collector(collectorOpts(f));assert.equal(good.cacheHit,true);assert.equal(good.manifest.complete,true);assert.deepEqual(state(),stable)
    fs.appendFileSync(bodyFile,'x');const frozen=state()
    await assert.rejects(collector(collectorOpts(f)),/RESEARCH_NEWS_SUPPLEMENTAL_CACHE_DRIFT: SUPPLEMENTAL_RAW_DRIFT/)
    assert.deepEqual(state(),frozen);assert.equal(baseCalls,b);assert.equal(rssCalls,r)
    return {cacheHit_before_drift:true,complete_before_drift:true,frozen_drift_reject:true,bytes_inodes_manifest_pins_unchanged:true,base_fetch:0,rss_fetch:0,upstream_receipt_unchanged:true}
  })
  for(const type of ['samebytes','drift','descriptor-crash']) await check('writer_'+type,async()=>{
    const x=fresh(type); const bodyFile=path.join(x.root,`data/raw/${sha(body)}.txt`)
    let saved
    if(type==='samebytes')fs.writeFileSync(bodyFile,body)
    if(type==='drift')fs.writeFileSync(bodyFile,'FIXTURE_DRIFT')
    if(type==='symlink'){const target=path.join(x.root,'decoy');fs.writeFileSync(target,body);fs.symlinkSync(target,bodyFile)}
    if(type==='descriptor-crash'){fs.mkdirSync(path.join(x.root,ref.path))}
    if(type!=='descriptor-crash')saved=fs.lstatSync(bodyFile)
    const b=baseCalls;const r=await collector(collectorOpts(x))
    assert.equal(baseCalls-b,1);assert.equal(r.manifest.complete,type==='samebytes',JSON.stringify(r.manifest.gaps))
    if(type==='samebytes')assert.equal(fs.statSync(bodyFile).ino,saved.ino)
    if(type==='drift')assert.equal(fs.readFileSync(bodyFile,'utf8'),'FIXTURE_DRIFT')
    if(type==='symlink')assert.equal(fs.lstatSync(bodyFile).isSymbolicLink(),true)
    return {complete:r.manifest.complete,attempts:r.manifest.supplemental_request_receipt.upstream_requests,base_fetch:1,gaps:r.manifest.gaps,manifest_exists:fs.existsSync(path.join(x.root,r.manifestPath))}
  })
  for(const [label,clock,registry] of [['wed','2026-10-28T01:00:00Z','{"episodes":{}}'],['fri','2026-10-23T01:00:00Z','{"episodes":{}}'],['airdate','2026-10-26T01:00:00Z','{"episodes":{"other":{"air_date":"2026-10-26"}}}'],['missing','2026-10-26T01:00:00Z',null],['badjson','2026-10-26T01:00:00Z','{'],['badregistry','2026-10-26T01:00:00Z','{}']]) await check('preflight_'+label,async()=>{
    const x=fresh(label), i=imports,b=baseCalls
    const file=path.join(x.root,'episode-registry.json');if(registry===null)fs.unlinkSync(file);else fs.writeFileSync(file,registry)
    await assert.rejects(collect(opts(x,{clock:()=>new Date(clock)})),/RESEARCH_FINMIND_(BLOCKED|BAD_REGISTRY)/)
    assert.equal(imports,i);assert.equal(baseCalls,b);return {imports:0,attempts:0,base_fetch:0}
  })
  await check('default_budget0',async()=>{
    const x=fresh('budget');const r=await collect(opts(x,{requestBudget:0}));assert.equal(r.upstream_requests,0);assert.equal(r.base_fetch_invocations,0);return {attempts:0,base_fetch:0,gaps:r.gaps}
  })
}
await new Promise(r=>setTimeout(r,30))
hook.deregister()
console.log(JSON.stringify({group,fixture_only:true,results,summary:{imports,baseCalls,rssCalls,networkTripwire,unhandled,silentDrop:globalThis.silentSpy}},null,2))
process.exitCode=results.some(x=>x.status!=='PASS')||unhandled.length?1:0
