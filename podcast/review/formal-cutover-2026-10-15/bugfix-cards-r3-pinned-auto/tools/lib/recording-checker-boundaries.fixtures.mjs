import test from 'node:test'
import assert from 'node:assert/strict'
import { createRecordingCheckerBoundary, createWednesdayCheckerBoundary, createIndustryInputBoundary } from './recording-checker-boundaries.mjs'

const base = '/owned-memory-podcast'
const roles = ['recording_market_pack','market_pack','sector_board','research_codex','research_claude','editorial_debate','editorial_thesis','rundown','draft']
const paths = {recording_market_pack:'recording-market-pack.json',market_pack:'market-pack.json',sector_board:'sector-board.json'}
const names = {
  recording: ['success','nonzero','missing','error-status-zero','signal-null','stderr-block','stdout-block','last-line','empty-fallback','error-fallback','head-500','throw-runner','throw-exists','null-options','options-getters','null-timeout','default-options'],
  wednesday: ['success','nonzero','error-status-zero','error-code-null','stderr-first','stdout-second','error-message','tail-1500','regular-throw','runner-throw','missing-args'],
  industry: ['success','missing-checker','parse-throw-still-check','bad-schema','bad-episode','bad-asof','bad-price-asof','bad-board','missing-roles','duplicate-last-wins','cross-episode','sector-without-market','null-momentum','nonzero-tail-600','error-status-zero','null-input-refs','runner-throw','json-throw'],
}
export const boundaryCaseNames = ['constructors are callback-free and execPath stays live',
  ...Object.entries(names).flatMap(([kind,list])=>list.map(name=>`${kind}: ${name} donor/core/wrapper exact values and full port trace`))]

function fixture(kind, variant) {
  const trace = [], issues = ['prior issue']
  const child = {status:0,stdout:'',stderr:''}
  if (['nonzero','stderr-block','stdout-block','last-line','head-500','tail-1500','nonzero-tail-600'].includes(variant)) child.status=7
  if (variant==='signal-null') child.status=null
  if (variant==='error-status-zero') child.error={code:'EFAKE',message:'native fake failure'}
  if (variant==='error-code-null') Object.assign(child,{status:null,error:{code:null,message:'fake error'}})
  if (variant==='stderr-block') Object.assign(child,{stderr:'noise\n BLOCK stderr chosen\n',stdout:'BLOCK stdout ignored'})
  if (variant==='stdout-block') Object.assign(child,{stderr:'noise',stdout:'first\n錯誤 stdout chosen\nlast'})
  if (variant==='last-line') Object.assign(child,{stderr:'first',stdout:'final plain line'})
  if (variant==='error-fallback') child.error={message:'error fallback'}
  if (variant==='stderr-first') Object.assign(child,{status:1,stderr:'stderr chosen',stdout:'stdout ignored'})
  if (variant==='stdout-second') Object.assign(child,{status:1,stdout:'stdout chosen'})
  if (variant==='error-message') Object.assign(child,{status:1,error:{message:'error chosen'}})
  if (variant==='head-500') child.stderr='BLOCK '+('H'.repeat(900))
  if (variant==='tail-1500') Object.assign(child,{status:1,stderr:'HEAD-'+('T'.repeat(1700))+'-END'})
  if (variant==='nonzero-tail-600') Object.assign(child,{status:1,stdout:'HEAD-'+('I'.repeat(700)),stderr:'-END'})
  const process = {get execPath(){trace.push(['execPath']);return '/fake/native-node'}}
  const fs = {existsSync(file){trace.push(['exists',file]);if(variant==='throw-exists')throw Error('exists throw');return !['missing','missing-checker'].includes(variant)}}
  const spawnSync = (exe,args,opts) => {trace.push(['spawn',exe,args,opts]);if(['throw-runner','runner-throw'].includes(variant))throw Error('runner throw');return child}
  const regularFile = (root,rel) => {trace.push(['regular',root,rel]);if(variant==='regular-throw')throw Error('regular throw');return root+'/'+rel}
  const fail = message => {trace.push(['fail',message]);throw Error('R059 '+message)}
  const readJson = (file,label) => {
    trace.push(['json',file,label]);if(['parse-throw-still-check','json-throw'].includes(variant))throw Error('json fake failure '+label)
    const board=file.endsWith('/sector-board.json')
    const value=board?{schema_version:'sector-board/v1',episode:62,window:{as_of:'2026-10-14'}}:
      {schema_version:'market-pack/v1',episode:62,as_of:'2026-10-14',extensions:{recording_freshness:{price_as_of:'2026-10-14'}}}
    if(variant==='bad-schema')value.schema_version='bad'
    if(variant==='bad-episode')value.episode=61
    if(variant==='bad-asof')board?value.window.as_of='2026-10-13':value.as_of='2026-10-13'
    if(variant==='bad-price-asof'&&!board)value.extensions.recording_freshness.price_as_of='2026-10-13'
    if(variant==='bad-board'&&board)Object.assign(value,{schema_version:'bad',episode:61,window:{as_of:'bad'}})
    return value
  }
  const expectedInputPath=(ep,role)=>{trace.push(['expected',ep,role]);return ep+'/'+(paths[role]??role+'.md')}
  const input_refs=roles.map(role=>({role,path:'ep62/'+(paths[role]??role+'.md')}))
  if(variant==='missing-roles')input_refs.splice(3)
  if(variant==='duplicate-last-wins')input_refs.push({role:'market_pack',path:'ep62/replacement.json'})
  if(variant==='cross-episode')input_refs[0].path='ep61/recording-market-pack.json'
  if(variant==='sector-without-market')input_refs.splice(1,1)
  let options={podcastDir:base}
  if(variant==='null-options')options=null
  if(variant==='null-timeout')options.timeoutMs=null
  if(variant==='default-options')options=undefined
  if(variant==='options-getters')options={get podcastDir(){trace.push(['option-root']);return base},get timeoutMs(){trace.push(['option-timeout']);return 123}}
  return {trace,issues,child,ports:{fs,spawnSync,process,regularFile,fail,readJson,REQUIRED_INPUT_ROLES:roles,expectedInputPath},
    args:kind==='recording'?[['/owned-memory-podcast/tools/check.mjs','ep62'],options]:kind==='wednesday'?[base,'check.mjs',variant==='missing-args'?undefined:['--check','ep62']]:
      [base,{episode:62,episodeArg:'ep62'},{input_refs:variant==='null-input-refs'?null:input_refs,momentum:{as_of:variant==='null-momentum'?null:'2026-10-14'}},issues]}
}
const outcomes = fn => {try{return {value:fn()}}catch(error){return {error:{name:error.name,message:error.message,code:error.code}}}}

export function registerBoundaryTests(golden, wrappers) {
  const factories={recording:createRecordingCheckerBoundary,wednesday:createWednesdayCheckerBoundary,industry:createIndustryInputBoundary}
  const method={recording:'runNodeTool',wednesday:'check',industry:'verifyDynamicInputs'}
  test(boundaryCaseNames[0],()=>{
    for(const kind of Object.keys(factories)){
      const f=fixture(kind,'success');let calls=0
      f.ports.process={get execPath(){calls++;return '/fake/changed-node'}}
      const api=factories[kind](f.ports);assert.deepEqual(f.trace,[]);assert.equal(calls,0)
      api[method[kind]](...f.args);assert.ok(calls>0);assert.ok(f.trace.filter(x=>x[0]==='spawn').every(x=>x[1]==='/fake/changed-node'))
    }
  })
  for(const [kind,variants] of Object.entries(names))for(const variant of variants)test(`${kind}: ${variant} donor/core/wrapper exact values and full port trace`,()=>{
    const results=[]
    for(const factory of [golden[kind],factories[kind],wrappers[kind]]){
      const f=fixture(kind,variant),api=factory(f.ports)
      const result=outcomes(()=>api[method[kind]](...f.args));results.push({result,trace:f.trace,issues:f.issues})
    }
    assert.deepEqual(results[1],results[0]);assert.deepEqual(results[2],results[0])
    const {trace,result}=results[1],spawns=trace.filter(x=>x[0]==='spawn')
    if(kind==='industry')for(const call of spawns){assert.equal(call[3].timeout,120000);assert.equal(Object.hasOwn(call[3],'maxBuffer'),false);assert.equal(Object.hasOwn(call[3],'env'),false)}
    else for(const call of spawns){assert.equal(call[3].maxBuffer,8*1024*1024);assert.equal(Object.hasOwn(call[3],'env'),false)}
    if(variant==='error-status-zero'){
      if(kind==='wednesday')assert.ok(result.error?.message.startsWith('R059 '))
      if(kind==='recording')assert.equal(result.value.ok,true)
      if(kind==='industry')assert.deepEqual(results[1].issues,['prior issue'])
    }
    if(variant==='parse-throw-still-check')assert.equal(spawns.length,3)
    if(variant==='duplicate-last-wins')assert.equal(spawns[1][2][2],base+'/ep62/replacement.json')
    if(variant==='sector-without-market')assert.equal(spawns.length,1)
    if(variant==='head-500')assert.equal(result.value.diagnostic.length,500)
    if(variant==='tail-1500')assert.ok(result.error.message.endsWith('T'.repeat(1496)+'-END'))
    if(variant==='null-options'||variant==='null-input-refs')assert.equal(result.error.name,'TypeError')
  })
}
