import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {runChild,processGroupAlive} from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024/podcast/tools/lib/run-child.mjs'
import {runChild as legacy} from '/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/tools/lib/run-child.mjs'

const out=path.dirname(new URL(import.meta.url).pathname),work=path.join(out,'fixture')
fs.mkdirSync(work,{recursive:true})
const node=process.execPath,sleep=ms=>new Promise(r=>setTimeout(r,ms)),rows=[],groups=[]
const save=(name,v)=>fs.writeFileSync(path.join(out,name),JSON.stringify(v,null,2)+'\n')
const proc=pid=>{try{const t=fs.readFileSync(`/proc/${pid}/stat`,'utf8');const a=t.slice(t.lastIndexOf(')')+2).split(' ');return {pid,state:a[0],ppid:+a[1],pgrp:+a[2],start_ticks:a[19]}}catch(e){if(e.code==='ENOENT')return null;throw e}}
function owned(pgid,label){
  if(groups.some(x=>x.pgid===pgid))return
  const p=proc(pgid);assert.equal(p?.ppid,process.pid,'new group leader must be our real child')
  groups.push({pgid,label,leader:p,active:true});save('owned-groups.json',{worker_pid:process.pid,groups})
}
function markGone(pgid){const g=groups.find(x=>x.pgid===pgid);if(g)g.active=false;save('owned-groups.json',{worker_pid:process.pid,groups})}
function killOwned(){for(const g of groups){if(!g.active)continue;if(processGroupAlive(g.pgid)){try{process.kill(-g.pgid,'SIGKILL')}catch(e){if(e.code!=='ESRCH')throw e}}else markGone(g.pgid)}}
async function bounded(p,ms,label){let timer;try{return await Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('DEADLINE:'+label)),ms)})])}finally{clearTimeout(timer)}}
async function gone(pgid,ms){const end=performance.now()+ms;while(processGroupAlive(pgid)&&performance.now()<end)await sleep(10);return !processGroupAlive(pgid)}
async function runCase(id,fn){const start=new Date().toISOString(),t=performance.now();try{const actual=await fn();const r={id,start,end:new Date().toISOString(),elapsed_ms:performance.now()-t,status:'PASS',actual};rows.push(r);console.log(JSON.stringify(r))}catch(e){const r={id,start,end:new Date().toISOString(),elapsed_ms:performance.now()-t,status:'FAIL_OR_INCOMPLETE',error:{name:e.name,message:e.message,stack:e.stack}};rows.push(r);console.log(JSON.stringify(r));throw e}}
const emergency=setTimeout(()=>{killOwned();save('worker-deadline.json',{deadline:true,groups,rows});process.exit(2)},11000)
try{
  assert.equal(process.version,'v24.13.1')
  await runCase('C1-original-L4-owned-wrapper-descendant-strictgone',async()=>{
    let pgid;const log=path.join(work,'L4.log')
    const result=await bounded(runChild(node,['-e',"const{spawn}=require('child_process');const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});c.unref();console.log(c.pid)"],{
      log,groupGraceMs:30,timeoutMs:1500,onSpawn:v=>{pgid=v.pgid;owned(pgid,'original-L4-wrapper')}
    }),2500,'L4-wrapper-result')
    assert.equal(result.group_gone,false);assert.equal(processGroupAlive(pgid),true)
    const descendant=Number(fs.readFileSync(log,'utf8').trim()),dp=proc(descendant)
    assert.ok(Number.isInteger(descendant)&&descendant>0);assert.equal(dp?.pgrp,pgid)
    save('L4-descendant.json',{pgid,descendant,identity:dp,wrapper_result:result,alive_before_kill:processGroupAlive(pgid)})
    process.kill(-pgid,'SIGKILL')
    const strictGone=await gone(pgid,3000)
    assert.equal(strictGone,true,'original owned process group must be ESRCH, zombie is not gone')
    markGone(pgid)
    return {pgid,descendant,wrapper_result:result,alive_before_kill:true,strict_processGroupAlive_after:processGroupAlive(pgid),descendant_after:proc(descendant),coordinator:'test-only Python subreaper; same original wrapper/descendant group, not another terminal child'}
  })
  await runCase('C2-noguard-accepted-vs-candidate-real-legacy-success',async()=>{
    const results=[]
    for(const[label,api]of [['accepted',legacy],['candidate',runChild]]){
      const log=path.join(work,label+'.log');fs.writeFileSync(log,'existing\n');const events=[]
      const p=api(node,['-e',"console.log('OUT_nonce');console.error('ERR_nonce')"],{log,timeoutMs:1500,groupGraceMs:500,onSpawn:v=>{owned(v.pgid,label);events.push(v)}})
      assert.equal(events.length,1)
      const r=await bounded(p,2200,'legacy-'+label);assert.deepEqual(Object.keys(r),['code','pid','pgid','group_gone']);assert.equal(r.code,0);assert.equal(r.group_gone,true);assert.equal(processGroupAlive(r.pgid),false);markGone(r.pgid)
      const text=fs.readFileSync(log,'utf8');assert.equal(text,'existing\nOUT_nonce\nERR_nonce\n');results.push({label,result:r,synchronous_onSpawn:true,text})
    }
    return results
  })
  await runCase('C3-G6-actual-nochild-original-350ms-bounded-observation',async()=>{
    let original,spawned=0;const log=path.join(work,'missing-parent','child.log'),t=performance.now()
    const observed=await bounded(runChild(node,[],{log,timeoutMs:30,startGuard(start){try{start()}catch(e){original=e}},onSpawn:()=>spawned++}).then(v=>({kind:'RESOLVED',v}),e=>({kind:'REJECTED',e})),350,'G6-original-350ms')
    assert.equal(observed.kind,'REJECTED');assert.equal(observed.e,original);assert.equal(original.code,'ENOENT');assert.equal(spawned,0);assert.equal(fs.existsSync(log),false)
    return {elapsed_ms:performance.now()-t,deadline_ms:350,outcome:observed.kind,original_error_identity:true,code:original.code,onSpawn:spawned,log_exists:false}
  })
  await runCase('C4-S2-owned-close-beforeclose-actual-guarded-drain',async()=>{
    const sentinel=Error('review-owned-close-sentinel'),log=path.join(work,'S2.log'),inherited=fs.openSync(path.join(work,'parent-fd'),'w+')
    const open=fs.openSync,close=fs.closeSync,kill=process.kill;let logFd,pid,closeCalls=0
    try{
      fs.openSync=(...args)=>{const fd=open(...args);if(args[0]===log)logFd=fd;return fd}
      fs.closeSync=fd=>{if(fd===logFd&&closeCalls===0){closeCalls++;throw sentinel}return close(fd)}
      process.kill=(target,signal)=>{if(target<0&&signal==='SIGKILL'){pid=-target;owned(pid,'S2-close-beforeclose')}return kill(target,signal)}
      const error=await bounded(runChild(node,['-e','setInterval(()=>{},1000)'],{log,inheritedFd:inherited,groupGraceMs:700,startGuard(start){try{start()}catch(e){assert.equal(e,sentinel)}}}).then(v=>({unexpected:v}),e=>e),1800,'S2-cleanup')
      assert.equal(error,sentinel);assert.equal(closeCalls,1)
      let fdError;try{fs.fstatSync(logFd)}catch(e){fdError=e}
      assert.equal(fdError?.code,'EBADF');assert.equal(processGroupAlive(pid),false);markGone(pid)
      fs.writeSync(inherited,'parent-still-open')
      return {pid,error_identity:true,closeSync_calls:closeCalls,log_fd_observation:fdError.code,group_alive:false,inherited_fd_writable:true,test_finally_closes_log_fd:false}
    }finally{fs.openSync=open;fs.closeSync=close;process.kill=kill;close(inherited)}
  })
}catch(e){console.error(JSON.stringify({name:e.name,message:e.message}));process.exitCode=1}
finally{
  clearTimeout(emergency);killOwned()
  for(const g of groups)if(g.active){if(await gone(g.pgid,1000))markGone(g.pgid)}
  save('results.json',{runtime:{execPath:process.execPath,version:process.version,pid:process.pid},cases:rows,groups,source_acceptance:false,known_source_test_gaps_not_erased:['original L4 lacks strict PGID assert','writer second close wait lacks deadline','G6 test lacks its own bounded race']})
  fs.rmSync(work,{recursive:true,force:true})
}
