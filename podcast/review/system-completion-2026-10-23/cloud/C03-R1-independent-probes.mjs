
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=process.cwd(), tools=path.join(root,'podcast/tools');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'c03-independent-review-'));
const networkLog=path.join(scratch,'network.jsonl');
const rss='<rss><channel><item><title>N1 RSS baseline</title><link>https://example.com/n1-rss</link><pubDate>Wed, 09 Sep 2026 05:00:00 GMT</pubDate><description>independent fixture RSS claim</description></item></channel></rss>';
const feed='https://feeds.feedburner.com/rsscna/finance';
const financialURL=pathToFileURL(path.join(tools,'collect-candidate-financials.mjs')).href;
const guardSource=[
"import fs from 'node:fs';import http from 'node:http';import https from 'node:https';import net from 'node:net';import {registerHooks} from 'node:module';",
"const record=(kind,target)=>fs.appendFileSync(process.env.C03_REVIEW_NET_LOG,JSON.stringify({pid:process.pid,kind,target:String(target)})+'\\n');",
"const denied=(kind)=>(...args)=>{record(kind,args[0]);throw Error('C03_REVIEW_NETWORK_FORBIDDEN')};",
"globalThis.fetch=async(input)=>{const url=String(input?.url??input);if("+JSON.stringify([feed,'https://money.udn.com/rssfeed/news/1001/5591'])+".includes(url)){record('rss_stub',url);return new Response("+JSON.stringify(rss)+",{status:200,headers:{'content-type':'application/rss+xml'}})}record('blocked_fetch',url);throw Error('C03_REVIEW_NETWORK_FORBIDDEN')};",
"http.request=denied('blocked_http');http.get=denied('blocked_http_get');https.request=denied('blocked_https');https.get=denied('blocked_https_get');net.connect=denied('blocked_net');net.createConnection=denied('blocked_net_create');net.Socket.prototype.connect=denied('blocked_socket');",
"registerHooks({resolve(specifier,context,nextResolve){if(specifier.startsWith('ajv/'))return nextResolve('file:///home/chenkuichen/app/jcv-podcast/node_modules/'+specifier,context);return nextResolve(specifier,context)},load(url,context,nextLoad){if(url==="+JSON.stringify(financialURL)+"){record('unrelated_financial_module_stub',url);return{format:'module',shortCircuit:true,source:\"export async function collectCandidateFinancials(){return {manifest:{candidates:[],cache:{hit:false}},manifestPath:'isolated-financial-io-stub'}}\"}}return nextLoad(url,context)}});"
].join('\n');
const guardURL='data:text/javascript;base64,'+Buffer.from(guardSource).toString('base64');
process.env.C03_REVIEW_NET_LOG=networkLog;
process.env.NODE_OPTIONS=[process.env.NODE_OPTIONS??'','--import='+guardURL].filter(Boolean).join(' ');
await import(guardURL);
let fixtureSource=fs.readFileSync(path.join(tools,'build-cowork-brief.test.mjs'),'utf8');
const fixtureSourceSha=sha(Buffer.from(fixtureSource));
fixtureSource=fixtureSource.replace("import test from 'node:test'","const test = Object.assign(() => {}, {skip:()=>{},todo:()=>{}})");
fixtureSource=fixtureSource.replace(/from\s+(['"])(\.\.?\/[^'"]+)\1/gu,(_,q,rel)=>'from '+q+pathToFileURL(path.resolve(tools,rel)).href+q);
fixtureSource=fixtureSource.replace(/import\(\s*(['"])(\.\.?\/[^'"]+)\1\s*\)/gu,(_,q,rel)=>'import('+q+pathToFileURL(path.resolve(tools,rel)).href+q+')');
fixtureSource=fixtureSource.replaceAll('import.meta.dirname',JSON.stringify(tools));
fixtureSource+='\nexport {makeCodeFirstWedFixture};\n';
const {makeCodeFirstWedFixture}=await import('data:text/javascript;base64,'+Buffer.from(fixtureSource).toString('base64'));
const {collectResearchNews}=await import(pathToFileURL(path.join(tools,'collect-research-news.mjs')));
const {prepareCoworkMaterials}=await import(pathToFileURL(path.join(tools,'prepare-cowork-materials.mjs')));
const {buildCoworkBrief,writeCoworkBrief}=await import(pathToFileURL(path.join(tools,'build-cowork-brief.mjs')));
const {authorContext}=await import(pathToFileURL(path.join(tools,'lib/podcast-author-context.mjs')));
const cleanups=[],t={after:fn=>cleanups.push(fn)};
const results={review_round:'R1',fixture_method:'Author fixture constructors loaded in-memory with test registrations disabled; reviewer constructs independent pins/mutations. Production modules unmodified.',fixture_source_sha256:fixtureSourceSha,groups:[]};
const net=()=>fs.existsSync(networkLog)?fs.readFileSync(networkLog,'utf8').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x)):[];
const makeFixture=()=>{const f=makeCodeFirstWedFixture(t);fs.writeFileSync(path.join(f.root,'holdings-disclosure-ledger.json'),JSON.stringify({states:['持倉','已下車'],events:[{code:'3037',state:'已下車',effective_date:'2026-09-01',episode:'EP51',source:'isolated-independent-review-fixture-only'}]}));return f;};
const newsPath=f=>path.join(f.root,f.episodeArg,'editorial-intake-sources/research/research-news.json');
function pin(f,code,rows){
 const payload=Buffer.from(JSON.stringify({dataset:'TaiwanStockNews',code,start_date:'2026-08-27',end_date:'2026-09-09',retrieved_at:'2026-09-09T06:00:00Z',rows}));
 const digest=sha(payload),relative='data/raw/'+digest+'.json';fs.mkdirSync(path.join(f.root,'data/raw'),{recursive:true});fs.writeFileSync(path.join(f.root,relative),payload);
 return{source_type:'finmind_news_pin',code,path:relative,sha256:digest,bytes:payload.length};
}
function consume(f){
 const brief=buildCoworkBrief({podcastDir:f.root,episodeArg:f.episodeArg,phase:'research'});writeCoworkBrief({podcastDir:f.root,brief});
 return{brief,context:authorContext(f.root,f.episodeArg,'research')};
}
async function collect(f,refs){
 return collectResearchNews({podcastRoot:f.root,episodeArg:f.episodeArg,asOfDate:'2026-09-09',stockIds:['2330','2454'],fetchedAt:'2026-09-09T07:00:00Z',sources:[{url:feed,publisher:'中央社',kind:'original_article'}],fetchImpl:async()=>new Response(rss),supplemental:{mode:'pin-only',requestBudget:0,sourceRefs:refs}});
}

try {
 const group={id:'N1',cases:[],baseline:null};results.groups.push(group);
 try {
  const f=makeFixture();
  const refs=[pin(f,'2330',[{date:'2026-09-09',title:'N1 original 2330 media claim',description:'independent original',link:'https://example.com/n1-2330',source:'N1 media A'}]),pin(f,'2454',[{date:'2026-09-09',title:'N1 other company 2454',description:'different original',link:'https://example.com/n1-2454',source:'N1 media B'}])];
  const produced=await collect(f,refs), pristine=fs.readFileSync(newsPath(f)), baseline=consume(f);
  const raws=()=>refs.map(ref=>({path:ref.path,sha256:sha(fs.readFileSync(path.join(f.root,ref.path)))}));
  const before=raws();
  group.baseline={accepted:true,manifest_version:produced.manifest.version,article_variants:Array.isArray(produced.manifest.articles[0]?.variants),url_policy:produced.manifest.url_normalization_policy,event_hint_policy:produced.manifest.event_hint_policy,event_count:baseline.context.supplemental_news_index.event_candidates.length,all_raw_bound:refs.every(ref=>baseline.brief.required_inputs.some(x=>x.path===ref.path&&x.sha256===ref.sha256))};
  const variants=[
   ['title',m=>{m.event_candidates[0].title='INVENTED: company officially confirms guaranteed profit';}],
   ['date',m=>{Object.assign(m.event_candidates[0],{publication_date_raw:'2099-12-31',publication_date_parsed:'2099-12-31',event_date_or_null:'2099-12-31'});}],
   ['stock',m=>{m.event_candidates[0].stock_id='9999';}],
   ['valid_alternate_source_ref',m=>{m.event_candidates[0].raw_ref={path:refs[1].path,sha256:refs[1].sha256,bytes:refs[1].bytes};}],
   ['invalid_ref_hash_control',m=>{m.event_candidates[0].raw_ref.sha256='0'.repeat(64);}]
  ];
  for(const[id,mutate]of variants){
   const m=JSON.parse(pristine);mutate(m);fs.writeFileSync(newsPath(f),JSON.stringify(m,null,2)+'\n');
   const r={id,expected:'reject',rejected:false};
   try{const got=consume(f);r.builder_accepted=true;r.author_accepted=true;r.projected_event=got.context.supplemental_news_index.event_candidates[0];}
   catch(e){r.rejected=true;r.error=e.message;}
   r.raw_before=before;r.raw_after=raws();r.raw_unchanged=JSON.stringify(before)===JSON.stringify(r.raw_after);r.pass=r.rejected&&r.raw_unchanged;group.cases.push(r);
  }
  group.pass=group.baseline.accepted&&group.baseline.manifest_version==='research-news/v1'&&group.baseline.article_variants&&group.baseline.all_raw_bound&&group.cases.every(x=>x.pass);
 }catch(e){group.harness_error=e.stack;group.pass=false;}
 const group2={id:'N2',cases:[],governed_cases:[]};results.groups.push(group2);
 try{
  const {resolveMaterialCandidates}=await import(pathToFileURL(path.join(tools,'prepare-cowork-materials.mjs')));
  const cli=path.join(tools,'prepare-cowork-materials.mjs');
  const snapshotRaw=f=>{const d=path.join(f.root,'data/raw');return fs.existsSync(d)?fs.readdirSync(d).sort().map(name=>({name,sha256:sha(fs.readFileSync(path.join(d,name)))})):[];};
  for(const kind of ['pins','required_missing','legitimate_empty','bad_expected_sha','unknown_flag']){
   const f=makeFixture(), selection=resolveMaterialCandidates({podcastRoot:f.root,episodeArg:f.episodeArg});
   const refs=kind==='required_missing'?[]:selection.stockIds.map(code=>pin(f,code,kind==='legitimate_empty'?[]:[{date:'2026-09-09',title:'N2 original media claim '+code,description:'independent pin-only fixture',link:'https://example.com/n2-'+code,source:'N2 fixture media'}]));
   const cfg={mode:'pin-only',requestBudget:0,sourceRefs:refs,windowDays:14};const rel='config/supplemental-news.json';fs.mkdirSync(path.join(f.root,'config'));const bytes=Buffer.from(JSON.stringify(cfg));fs.writeFileSync(path.join(f.root,rel),bytes);
   const digest=sha(bytes),expected=kind==='bad_expected_sha'?'0'.repeat(64):digest;
   const argv=[cli,'--episode',f.episodeArg,'--podcast-dir',f.root,'--write','--supplemental-news-config',rel,'--supplemental-news-config-sha256',expected];
   if(kind==='unknown_flag')argv.push('--C03-independent-unknown');
   const before=snapshotRaw(f), netBefore=net().length;
   const child=spawnSync(process.execPath,argv,{encoding:'utf8',timeout:15000,env:process.env});
   const r={id:'actual_cli_'+kind,argv,exit:child.status,stdout:child.stdout,stderr:child.stderr,config_sha256:digest,financial_stub_and_rss_events:net().slice(netBefore),raw_before:before,raw_after:snapshotRaw(f)};
   if(kind==='bad_expected_sha'||kind==='unknown_flag'){
    r.rejected=child.status!==0;r.raw_unchanged=JSON.stringify(r.raw_before)===JSON.stringify(r.raw_after);r.pass=r.rejected&&r.raw_unchanged;group2.cases.push(r);continue;
   }
   const manifest=JSON.parse(fs.readFileSync(newsPath(f)));
   r.manifest={version:manifest.version,complete:manifest.complete,gaps:manifest.gaps,event_candidates:manifest.event_candidates,supplemental_request_receipt:manifest.supplemental_request_receipt,selection_source_refs:manifest.selection_context?.source_refs??[]};
   r.producer_ok=child.status===0&&manifest.version==='research-news/v1'&&manifest.supplemental_request_receipt?.mode==='pin-only'&&manifest.supplemental_request_receipt?.upstream_requests===0;
   try{const got=consume(f);r.consumer_accepted=true;r.author_supplemental=got.context.supplemental_news_index;}
   catch(e){r.consumer_accepted=false;r.consumer_error=e.message;}
   r.expected_complete=kind!=='required_missing';
   r.pass=r.producer_ok&&manifest.complete===r.expected_complete&&r.consumer_accepted&&r.author_supplemental?.complete===r.expected_complete&&(kind!=='pins'||r.author_supplemental.event_candidates.some(x=>x.title.startsWith('N2 original media claim')));
   group2.cases.push(r);
  }
  for(const kind of ['required_missing','legitimate_empty']){
   const f=makeFixture(),refs=kind==='required_missing'?[]:[pin(f,'2330',[]),pin(f,'2454',[])];const got=await collect(f,refs),consumed=consume(f);
   group2.cases.push({id:'direct_collector_consumer_'+kind,producer_complete:got.manifest.complete,consumer_complete:consumed.context.supplemental_news_index.complete,gaps:consumed.context.supplemental_news_index.gaps,event_count:consumed.context.supplemental_news_index.event_candidates.length,pass:got.manifest.complete===(kind==='legitimate_empty')&&consumed.context.supplemental_news_index.complete===(kind==='legitimate_empty')});
  }
  const stubWorkspace=path.join(scratch,'stub-p1');fs.mkdirSync(path.join(stubWorkspace,'api/_lib'),{recursive:true});fs.writeFileSync(path.join(stubWorkspace,'package.json'),'{"type":"module"}');
  const callsFile=path.join(scratch,'governor-calls.jsonl');
  fs.writeFileSync(path.join(stubWorkspace,'api/_lib/finmind-governor.js'),"import fs from 'node:fs';export async function queryFinMindDataset(dataset,options){fs.appendFileSync("+JSON.stringify(callsFile)+",JSON.stringify({dataset,code:options.code})+'\\n');return []}");
  const callCount=()=>fs.existsSync(callsFile)?fs.readFileSync(callsFile,'utf8').trim().split('\n').filter(Boolean).length:0;
  const variants=[
   ['missing_registry','2026-10-26T01:00:00Z',null],
   ['invalid_registry','2026-10-26T01:00:00Z','{broken'],
   ['invalid_clock','bad-clock',JSON.stringify({episodes:{ep53:{air_date:'2026-11-02'}}})],
   ['Wednesday','2026-10-28T01:00:00Z',JSON.stringify({episodes:{ep53:{air_date:'2026-11-02'}}})],
   ['Friday','2026-10-23T01:00:00Z',JSON.stringify({episodes:{ep53:{air_date:'2026-11-02'}}})],
   ['registry_air_date','2026-10-26T01:00:00Z',JSON.stringify({episodes:{ep53:{air_date:'2026-10-26'}}})],
   ['unsupported_raw_transport','2026-10-26T01:00:00Z',JSON.stringify({episodes:{ep53:{air_date:'2026-11-02'}}})]
  ];
  for(const[id,fetchedAt,registry]of variants){
   const dir=path.join(scratch,'guard-'+id);fs.mkdirSync(dir);if(registry!==null)fs.writeFileSync(path.join(dir,'episode-registry.json'),registry);
   const before=callCount(),r={id,fetchedAt,registry_present:registry!==null,expected:'reject_before_query',rejected:false};
   try{const got=await collectResearchNews({podcastRoot:dir,episodeArg:'ep53',asOfDate:'2026-10-23',stockIds:['2330'],fetchedAt,sources:[{url:feed,publisher:'中央社',kind:'original_article'}],fetchImpl:async()=>new Response(rss),supplemental:{mode:'governed',workspaceRoot:stubWorkspace,requestBudget:1,sourceRefs:[]}});r.returned=got.manifest.supplemental_request_receipt;}
   catch(e){r.rejected=true;r.error=e.message;}
   r.stub_query_calls=callCount()-before;r.pass=r.rejected&&r.stub_query_calls===0;group2.governed_cases.push(r);
  }
  group2.pass=group2.cases.every(x=>x.pass)&&group2.governed_cases.every(x=>x.pass);
 }catch(e){group2.harness_error=e.stack;group2.pass=false;}
 results.group_count=results.groups.length;results.network_events=net();results.blocked_external_attempts=results.network_events.filter(x=>x.kind.startsWith('blocked_')).length;results.external_requests_sent=0;results.finmind_requests_sent=0;
 results.overall_pass=results.groups.every(g=>g.pass)&&results.blocked_external_attempts===0;
 console.log('C03_R1_INDEPENDENT_RESULT '+JSON.stringify(results));process.exitCode=results.overall_pass?0:1;
}finally{for(const fn of cleanups.reverse())try{fn()}catch{}fs.rmSync(scratch,{recursive:true,force:true});}
