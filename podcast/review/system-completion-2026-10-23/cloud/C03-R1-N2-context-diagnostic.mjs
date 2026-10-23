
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

const {registerHooks:registerContextTrace}=await import('node:module');
registerContextTrace({load(url,context,nextLoad){
 const loaded=nextLoad(url,context);
 if(url!==pathToFileURL(path.join(tools,'build-cowork-brief.mjs')).href)return loaded;
 const original=typeof loaded.source==='string'?loaded.source:Buffer.from(loaded.source).toString('utf8');
 const needle="].includes(source.path)) fail('research_news context 越出本集已綁研究範圍')";
 if(original.split(needle).length!==2)throw Error('CONTEXT_TRACE_NEEDLE_MISMATCH');
 const replacement="].includes(source.path)) { console.log('C03_R1_SCOPE '+JSON.stringify({rejected_source:source,receipts:receipts.map(ref=>({role:ref.role,path:ref.path,sha256:ref.sha256,bytes:ref.bytes})),explicit_allowed:[contract.episodeArg+'/editorial-intake-sources/research/material-coverage.json',contract.episodeArg+'/research-mainline-candidate-universe-'+contract.registry.air_date+'.json']})); fail('research_news context 越出本集已綁研究範圍') }";
 return{...loaded,source:original.replace(needle,replacement)};
}});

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


try{
 const {resolveMaterialCandidates}=await import(pathToFileURL(path.join(tools,'prepare-cowork-materials.mjs')));
 const f=makeFixture(),selection=resolveMaterialCandidates({podcastRoot:f.root,episodeArg:f.episodeArg});
 const refs=selection.stockIds.map(code=>pin(f,code,[{date:'2026-09-09',title:'N2 original media claim '+code,description:'independent pin-only fixture',link:'https://example.com/n2-'+code,source:'N2 fixture media'}]));
 const rel='config/supplemental-news.json';fs.mkdirSync(path.join(f.root,'config'));const bytes=Buffer.from(JSON.stringify({mode:'pin-only',requestBudget:0,sourceRefs:refs,windowDays:14}));fs.writeFileSync(path.join(f.root,rel),bytes);
 const argv=[path.join(tools,'prepare-cowork-materials.mjs'),'--episode',f.episodeArg,'--podcast-dir',f.root,'--write','--supplemental-news-config',rel,'--supplemental-news-config-sha256',sha(bytes)];
 const child=spawnSync(process.execPath,argv,{encoding:'utf8',timeout:15000,env:process.env});
 const manifest=JSON.parse(fs.readFileSync(newsPath(f)));let error=null;
 try{consume(f)}catch(e){error=e.message}
 console.log('C03_R1_CONTEXT_DIAGNOSTIC '+JSON.stringify({diagnostic_of:'N2.actual_cli_pins',new_negative_group:false,original_gate_unchanged:true,producer_exit:child.status,producer_stdout:child.stdout,producer_stderr:child.stderr,producer_selection_refs:manifest.selection_context.source_refs,error,network_events:net(),external_requests:0,finmind_requests:0}));
 process.exitCode=error==='research_news context 越出本集已綁研究範圍'?0:1;
}finally{for(const fn of cleanups.reverse())try{fn()}catch{}fs.rmSync(scratch,{recursive:true,force:true});}
