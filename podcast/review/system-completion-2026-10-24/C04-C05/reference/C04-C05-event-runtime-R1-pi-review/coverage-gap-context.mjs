import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
const C='/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r1-review-20261023'
const T=C+'/podcast/tools'
const temporary=path.join(import.meta.dirname,'tmp')
fs.mkdirSync(temporary,{recursive:true});process.env.TMPDIR=temporary
let source=fs.readFileSync(path.join(import.meta.dirname,'../C04-C05-event-runtime-first-pi-review/drivers.mjs'),'utf8').split('\ntry {')[0].replaceAll('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-combined-review-20261023',C)
source+='\nexport {callerFixture,put,get,cleanups,materials,build,writeBrief,check,context};'
const {callerFixture,put,get,cleanups,materials,build,writeBrief,check,context}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
try {
 const f=callerFixture()
 const s=fs.readFileSync(T+'/build-cowork-brief.test.mjs','utf8')
 const a=s.indexOf('function replaceWithEditorialIntakeLateStart(');assert.ok(a>=0)
 const declaration=s.slice(a,s.indexOf('\n}\n',a)+2)
 new Function('fs','path','writeJson','sourceReceipt',declaration+';replaceWithEditorialIntakeLateStart(arguments[4]);')(fs,path,(file,v)=>put(f.root,path.relative(f.root,file),v),(root,p,v)=>{const {bytes,...r}=put(root,p,v);return r},f.root)
 const original=get(f.root,'ep52/editorial-intake.late-start.json')
 const r=await materials({podcastRoot:f.root,episodeArg:'ep52',fetchedAt:'2026-09-05T16:10:00Z',collect:async()=>({manifest:{market_as_of_date:'2026-09-03'}})})
 const b=build(f.briefOptions);writeBrief({podcastDir:f.root,brief:b});assert.equal(check(f.briefOptions).ok,true)
 const research=context(f.root,'ep52','research').event_runtime_scope
 for(const gap of original.gap_labels) assert.ok(research.source_scope.gaps.some(s=>s.startsWith('manual_gap:')&&s.includes(gap.id)&&s.includes(gap.statement)))
 put(f.root,'ep52/cowork/staged/research-pack.md','staged research');put(f.root,'ep52/audience-brief.json',{})
 const w=build({...f.briefOptions,phase:'writing'});writeBrief({podcastDir:f.root,brief:w});assert.equal(check({...f.briefOptions,phase:'writing'}).ok,true)
 assert.deepEqual(context(f.root,'ep52','writing').event_runtime_scope,research)
 assert.deepEqual(get(f.root,'ep52/editorial-intake.late-start.json'),original)
 console.log(JSON.stringify({name:'B7-native-late-start-gap-labels-typed-context',status:'PASS',receipt:r.eventRuntimeScopeReceipt,labels:original.gap_labels,typed_scope:research.source_scope,writing_same:true,node:process.version,argv:process.argv,TMPDIR:process.env.TMPDIR}))
}finally{for(const fn of cleanups.reverse())fn()}
