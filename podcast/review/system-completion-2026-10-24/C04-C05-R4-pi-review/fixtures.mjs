import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { pathToFileURL } from 'node:url'
const C='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r4-review-20261024'
const tools=path.join(C,'podcast/tools')
const load=relative=>import(pathToFileURL(path.join(tools,relative)))
const {projectEventRuntimeScope:project,readEventRuntimeScope:read,writeEventRuntimeScope:write}=await load('lib/event-runtime-scope.mjs')
const {prepareCoworkMaterials:materials}=await load('prepare-cowork-materials.mjs')
const {buildCoworkBrief:build,writeCoworkBrief:writeBrief}=await load('build-cowork-brief.mjs')
const {checkCoworkBrief:check}=await load('check-cowork-brief.mjs')
const {authorContext:context}=await load('lib/podcast-author-context.mjs')
const {checkEditorialIntake}=await load('check-editorial-intake.mjs')
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
const cleanups=[]
const temp=()=>{const r=fs.mkdtempSync(path.join(os.tmpdir(),'c04-c05-first-pi-'));cleanups.push(()=>fs.rmSync(r,{recursive:true,force:true}));return r}
const put=(root,p,v)=>{const b=Buffer.isBuffer(v)?v:Buffer.from(typeof v==='string'?v:JSON.stringify(v));fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),b);return {path:p,sha256:sha(b),bytes:b.length}}
const get=(root,p)=>JSON.parse(fs.readFileSync(path.join(root,p)))
const receipt=(root,p,role='event_runtime_scope')=>{const b=fs.readFileSync(path.join(root,p));return {path:p,role,sha256:sha(b),bytes:b.length}}
function basic(){
 const root=temp();const episodeArg='ep62'
 put(root,'episode-registry.json',{episodes:{ep60:{episode:60,air_date:'2026-10-02',slot_type:'fri',status:'published'},ep62:{episode:62,air_date:'2026-10-09',slot_type:'fri',status:'in_production'}}})
 const row=(id,date)=>({broadcast:true,checkpoint:date,date,event_id:id,linked_call_id:null,source:[{kind:'official',url:'https://example.test/'+id,title:id,as_of:'2026-10-02'}],stance:'原條件原立場不得替換為已採用 '+id})
 const reg={schema_version:'friday-event-forward/v1',episode:'ep60',air_date:'2026-10-02',status:'recording_ready',events:[row('past','2026-10-08'),row('due','2026-10-09'),row('future','2026-10-10'),row('unknown',null)]}
 put(root,'ep60/event-forward-register.json',reg)
 return {root,reg,options:{podcastRoot:root,episodeArg,researchCutoff:'2026-10-09',marketAsOf:'2026-10-08'}}
}
// Reuse only fixture-function declarations, NOT test callbacks, assertions or a
// copied source tree. Production modules above are imported unchanged.
const native=fs.readFileSync(path.join(tools,'build-cowork-brief.test.mjs'),'utf8')
const names=['writeText','writeJson','sha256File','writePostCloseWitness','makePodcastRoot','baseDocs','sourceReceipt','writeEditorialIntakePreclose','writeEditorialIntakePostclose','makeFriFixture']
const declarations=names.map(n=>{const start=native.indexOf(`function ${n}(`);if(start<0)throw Error('missing fixture '+n);const end=native.indexOf('\n}\n',start)+2;return native.slice(start,end)}).join('\n')
const fixtureFactory=new Function('fs','path','os','crypto','assert','checkEditorialIntake','EPISODE_TYPES',`const METHOD_CANONICAL_FILES=[];const VOICE_CALIBRATION_FILES=[];${declarations};return makeFriFixture`)
const assert=(await import('node:assert/strict')).default
const fixture=()=>fixtureFactory(fs,path,os,crypto,assert,checkEditorialIntake,path.join(tools,'episode-types.json'))({after:fn=>cleanups.push(fn)})
function callerFixture(){
 const f=fixture();const r=get(f.root,'episode-registry.json');r.episodes.ep50={episode:50,air_date:'2026-08-28',weekday:'fri',slot_type:'fri',status:'published',previous_published_episode:'ep49',exception:null};put(f.root,'episode-registry.json',r)
 const reg={schema_version:'friday-event-forward/v1',episode:'ep50',air_date:'2026-08-28',status:'recording_ready',events:[{broadcast:true,checkpoint:'2026-09-04',date:'2026-09-04',event_id:'caller-due',linked_call_id:null,source:[{kind:'official',url:'https://example.test/caller',title:'原件',as_of:'2026-08-28'}],stance:'原本的可反駁條件與立場完整保留'}]}
 const ref=put(f.root,'ep50/event-forward-register.json',reg)
 put(f.root,'ep52/event-review-verdicts.json',{schema_version:'friday-event-review/v3',episode:'ep52',air_date:'2026-09-04',status:'recording_ready',source_register:{path:ref.path,sha256:ref.sha256},events:[]})
 return {...f,scopeOptions:{podcastRoot:f.root,episodeArg:'ep52',researchCutoff:'2026-09-05',marketAsOf:'2026-09-04'},briefOptions:{podcastDir:f.root,episodeArg:'ep52',phase:'research'}}
}
async function probe(name,expect,fn){if(process.argv.includes('--fixture-retry')&&!/^(layered-builder|late-unbound|semantic-population|bound-scope-drift)/u.test(name))return;if(process.argv.includes('--remaining')&&!name.startsWith('remaining-'))return;try{const value=await fn();console.log(JSON.stringify({name,expect,accepted:true,value}))}catch(e){console.log(JSON.stringify({name,expect,accepted:false,error:e.message,stack:e.stack}))}}
console.log(JSON.stringify({node:process.version,argv:process.argv,cwd:process.cwd(),fixtureFunctions:names,fixtureSourceSha:sha(native)}))
export {fixture,callerFixture,basic,put,get,receipt,sha,cleanups,build,materials,write,read,project,writeBrief,check,context,temp};
