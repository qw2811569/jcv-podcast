import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {put,get,sha,project,write,read,cleanups} from './fixtures.mjs'
const T='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r4-review-20261024/podcast/tools'
const {checkFridayEvents}=await import(pathToFileURL(T+'/check-friday-events.mjs'))
const native=fs.readFileSync(T+'/check-friday-events.test.mjs','utf8')
const extract=n=>{const a=native.indexOf('function '+n+'(');assert.ok(a>=0,n);return native.slice(a,native.indexOf('\n}\n',a)+2).replaceAll('import.meta.dirname',JSON.stringify(T))}
const decl=['writeJson','sha','sources','reviewEvent','viewpointCopy','makeFixture','makeNextFridayFixture'].map(extract).join('\n')
const fixture=new Function('fs','path','os','crypto',native.slice(native.indexOf('const PRIOR_IDS'),native.indexOf('function writeJson'))+decl+';return makeNextFridayFixture')(fs,path,os,crypto)
const suffixes=['co.jp','co.uk','com.au','com.cn','com.tw','edu.tw','gov.cn','gov.tw','net.tw','org.tw']
const validatorSource=fs.readFileSync(T+'/check-friday-events.mjs','utf8'),candidateSource=fs.readFileSync(T+'/lib/event-runtime-scope.mjs','utf8')
const suffixDecl=s=>s.match(/const COMPOUND_PUBLIC_SUFFIXES = new Set\(\[[\s\S]*?\]\)/u)[0]
const domainFn=s=>s.match(/function registrableDomain\(hostname\) \{[\s\S]*?\n\}/u)[0]
assert.equal(suffixDecl(candidateSource),suffixDecl(validatorSource));assert.equal(domainFn(candidateSource),domainFn(validatorSource))
assert.equal(suffixDecl(candidateSource).match(/'[^']+'/gu).length,10)
const rows=[]
function run(name,change,expected){
 const f=fixture({after:fn=>cleanups.push(fn)}),root=f.podcastDir,p='ep52/event-review-verdicts.json',opts={podcastRoot:root,episodeArg:'ep52',researchCutoff:'2026-09-04'}
 assert.equal(checkFridayEvents({podcastDir:root,episodeArg:'ep52'}).status,'PASS')
 change(root,p)
 const validator=checkFridayEvents({podcastDir:root,episodeArg:'ep52'}),want=expected?'PASS':'BLOCKED'
 assert.equal(validator.status,want,JSON.stringify({name,validator}))
 let accepted=null,error=null;try{accepted=project(opts)}catch(e){error=e.message}
 const evidence={name,expected:want,validator,error,temporal:accepted?.events[0].temporal_state??null}
 console.log(JSON.stringify({table_row:evidence}))
 assert.equal(error===null,expected,JSON.stringify(evidence));rows.push(evidence)
 return {root,p,opts,accepted}
}
const pair=(first,second)=>(root,p)=>{const r=get(root,p);r.events[0].source[0].url=first;r.events[0].source[1].url=second;put(root,p,r)}
try{
 for(const suffix of suffixes){
  run('domain-distinct-'+suffix,pair('https://one.'+suffix+'/official','https://two.'+suffix+'/news'),true)
  run('domain-same-'+suffix,pair('https://one.'+suffix+'/official','https://sub.one.'+suffix+'/news'),false)
 }
 for(const [name,a,b,expected]of[
  ['case-and-terminal-dot','https://MOPS.TWSE.COM.TW./official','https://WWW.CNA.COM.TW./news',true],
  ['same-domain-terminal-dot','https://MOPS.TWSE.COM.TW./official','https://news.twse.com.tw/news',false],
  ['normalized-duplicate-url','https://EXAMPLE.TEST:443/same','https://example.test/same',false],
  ['ipv4-distinct','https://127.0.0.1/official','https://127.0.0.2/news',true],
  ['ipv4-same','https://127.0.0.1/official','https://127.0.0.1/news',false],
  ['ipv6-distinct','https://[2001:db8::1]/official','https://[2001:db8::2]/news',true],
  ['ipv6-same','https://[2001:db8::1]/official','https://[2001:db8::1]/news',false],
  ['dotless-distinct','https://localhost/official','https://intranet/news',true],
  ['dotless-same','https://LOCALHOST./official','https://localhost/news',false],
 ])run(name,pair(a,b),expected)
 for(const [name,asOf,expected]of[['floor-before','2026-08-30',false],['floor-equal','2026-08-31',true],['floor-after','2026-09-01',true],['airdate-equal','2026-09-04',true],['airdate-after','2026-09-05',false]]){
  run(name,(root,p)=>{const r=get(root,p);for(const source of r.events[0].source)source.as_of=asOf;put(root,p,r)},expected)
 }
 const future=run('legal-future-pending-no-result-floor',(root,p)=>{
  const registerPath='ep50/event-forward-register.json',register=get(root,registerPath);register.events[0].date='2026-09-07';register.events[0].checkpoint='2026-09-07';const receipt=put(root,registerPath,register)
  const r=get(root,p);r.source_register.sha256=receipt.sha256;r.events[0].date='2026-09-07';r.events[0].checkpoint='2026-09-11';r.events[0].outcome='延後';r.events[0].stance='待公布';for(const source of r.events[0].source)source.as_of='2026-08-28';put(root,p,r)
 },true)
 assert.notEqual(future.accepted.events[0].temporal_state,'resolved');assert.equal(future.accepted.events[0].unresolved_reason,'matched_review_pending_or_deferred')
 run('past-deferred-does-not-waive-evidence-floor',(root,p)=>{const r=get(root,p);r.events[0].outcome='延後';r.events[0].checkpoint='2026-09-11';r.events[0].source[0].as_of='2026-08-30';put(root,p,r)},false)
 const frozen=run('legal-past-deferred-maintained-stance',(root,p)=>{const r=get(root,p);r.events[0].outcome='延後';r.events[0].checkpoint='2026-09-11';put(root,p,r)},true)
 assert.notEqual(frozen.accepted.events[0].temporal_state,'resolved')
 const ref=write(frozen.opts),before=read({...frozen.opts,receipt:ref}).projection
 // The current forward register is not the bound prior sourceEvent. It must
 // not become a hidden ambient source for the new evidence-floor check.
 put(frozen.root,'ep52/event-forward-register.json',{not_a_bound_source:'ambient must not be read for source evidence floor'})
 assert.deepEqual(read({...frozen.opts,receipt:ref}).projection,before)
 rows.push({name:'bound-floor-ignores-unbound-current-forward-register',expected:'unchanged',pass:true})
 console.log(JSON.stringify({independent_table_summary:{rows:rows.length,pass:rows.length,fail:0,source_algorithm_exact:true,ten_suffixes_exact:true,ambient_bound_read_unchanged:true},node:process.version,argv:process.argv}))
}finally{for(const fn of cleanups.reverse())fn()}
