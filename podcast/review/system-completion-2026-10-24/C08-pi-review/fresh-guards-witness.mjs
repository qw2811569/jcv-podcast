// Independent bounded consumer checks on LOCAL SYNTHETIC /tmp fixtures.
// No checker/runner injection. Guard files are temporary fixture files, not live locks.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
const repo=process.argv[2]
const url=p=>pathToFileURL(path.join(repo,'podcast/tools',p)).href
const ws=await import(url('lib/podcast-web-session.mjs'))
const {genuineEpisode,authorRaw3}=await import(url('lib/podcast-web-session.test.mjs'))
const {buildCoworkBrief,writeCoworkBrief}=await import(url('build-cowork-brief.mjs'))
const {checkCoworkBrief}=await import(url('check-cowork-brief.mjs'))
const cleanups=[],t={after:fn=>cleanups.push(fn)},rows=[]
const sha=b=>crypto.createHash('sha256').update(b).digest('hex')
function tree(root){
  const rows=[]
  const walk=d=>{for(const name of fs.readdirSync(d).sort()){
    const p=path.join(d,name)
    if(fs.statSync(p).isDirectory())walk(p)
    else rows.push([path.relative(root,p),sha(fs.readFileSync(p))])
  }}
  walk(root);return sha(JSON.stringify(rows))
}
try{
  const f=genuineEpisode(t,'wed')
  for(const args of [['init','-q'],['remote','add','origin','https://github.com/qw2811569/jcv-podcast.git']]){
    const c=spawnSync('git',['-C',path.dirname(f.root),...args],{encoding:'utf8'})
    assert.equal(c.status,0,c.stderr)
  }
  const authority=ws.provisionWebNormalAuthority({podcastDir:f.root,approvedBy:'LOCAL SYNTHETIC Pi R2',approvedAt:'2026-09-01T00:00:00Z'})
  assert.equal(authority.status,'AUTHORITY_PROVISIONED')
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'c08-r2-guard-'))
  cleanups.push(()=>fs.rmSync(tmp,{recursive:true,force:true}))
  const outs=[path.join(tmp,'out-a'),path.join(tmp,'out-b')]
  for(const out of outs)fs.mkdirSync(out)
  const base={enabled:true,podcastDir:f.root,now:f.now}
  const packet=ws.exportWebNormalPacket({...base,outputRoot:outs[0]})
  assert.equal(packet.status,'PACKET_STAGED')
  assert.equal(ws.exportWebNormalPacket({...base,outputRoot:outs[1]}).packet_id,packet.packet_id)
  const researchPath=path.join(f.root,f.ep,'cowork/staged/research-pack.md')
  const research=fs.readFileSync(researchPath)
  const raw=authorRaw3(f,{review:{sources:{research:{sha256:sha(research)}}}})
  const submit=(raw3=raw,more={})=>ws.stageWebNormalRaw3({...base,outputRoot:outs[1],packetId:packet.packet_id,raw3,...more})
  const rejected=(name,raw3,expected,more={})=>{
    const before=tree(authority.root),result=submit(raw3,more)
    if(expected)assert.equal(result.status,expected,JSON.stringify(result))
    assert.ok(!['CANDIDATE_STAGED_FOR_REVIEW','NOOP_SAME_INTENT'].includes(result.status),JSON.stringify(result))
    assert.equal(tree(authority.root),before,'rejection must not mutate authority')
    rows.push({case:name,status:result.status,authority_exact:true})
  }
  rejected('fresh-malformed-file-set',{'broadcast-script.md':'x'},'RAW3_FILE_SET')
  rejected('fresh-malformed-self-review-fence',{...raw,'candidate-review.md':'invalid plain prose'},'SELF_REVIEW_FENCE')
  rejected('fresh-self-review-missing-author-field',authorRaw3(f,{review:{reviewed_at:undefined}}),'SELF_REVIEW_AUTHOR_FIELD_MISSING')
  rejected('fresh-self-review-wrong-explicit-research-sha',authorRaw3(f,{review:{sources:{research:{sha256:'0'.repeat(64)}}}}),'SELF_REVIEW_INTEGRITY_MISMATCH')
  const killFile=path.join(tmp,'reserve-kill.mjs')
  fs.writeFileSync(killFile,`import {stageWebNormalRaw3} from ${JSON.stringify(url('lib/podcast-web-session.mjs'))};
const a=JSON.parse(process.argv[2]);stageWebNormalRaw3({...a,now:new Date(a.now),faults:p=>{if(p==='reserved')process.kill(process.pid,'SIGKILL')}});`)
  const argv=[process.execPath,killFile,JSON.stringify({...base,now:f.now.toISOString(),outputRoot:outs[0],packetId:packet.packet_id,raw3:raw,requestId:'fresh-guard-winner'})]
  const killed=spawnSync(argv[0],argv.slice(1),{encoding:'utf8'})
  assert.equal(killed.signal,'SIGKILL',killed.stderr)
  const subject=ws.normalSubject({episode:f.ep,airDate:f.entry.air_date,slotType:f.slot})
  const dir=path.join(authority.root,f.ep,'normal-lineage',subject.id)
  const reservation=fs.readFileSync(path.join(dir,'reservations/r0.json'))
  const journal=fs.readFileSync(path.join(dir,'journal.jsonl'))
  const cowork=path.join(f.root,f.ep,'cowork')
  const cases=[
    ['fresh-lock-after-reservation','.session-lock','GUARD_BUSY','dir'],
    ['fresh-author-transaction-after-reservation','author-transaction.json','AUTHOR_TRANSACTION_BLOCKED','link'],
    ['fresh-inbox-transaction-after-reservation','inbox-transaction.json','INBOX_TRANSACTION_BLOCKED','link'],
    ['fresh-recorded-after-reservation','recording-completed.json','RECORDED_PROTECTED','recorded'],
    ['fresh-malformed-recorded-after-reservation','recording-completed.json','RECORDING_STATE_BLOCKED','bad'],
  ]
  for(const [name,relative,status,kind]of cases){
    const file=path.join(cowork,relative)
    if(kind==='dir')fs.mkdirSync(file)
    else if(kind==='link')fs.symlinkSync(path.join(tmp,'missing-target'),file)
    else if(kind==='bad')fs.writeFileSync(file,'{broken')
    else fs.writeFileSync(file,JSON.stringify({schema_version:'host-recording-completed/v1',episode:f.ep,air_date:f.entry.air_date,source:'direct-user-message',owner_words:'錄完了',observed_at:`${f.entry.air_date}T08:30:00Z`}))
    try{rejected(name,raw,status)}finally{kind==='dir'?fs.rmdirSync(file):fs.unlinkSync(file)}
  }
  rejected('historical-shortcut-malformed-file-set',{'broadcast-script.md':'x'},'RAW3_FILE_SET')
  rejected('historical-shortcut-malformed-self-review',{...raw,'candidate-review.md':'no self-review fence'},'RESERVATION_INCOMPLETE_RESUME_REQUIRED')
  fs.appendFileSync(researchPath,'\n新的現行研究，尚未重新prepare。\n')
  const gate=ws.inspectWebNormalSource(base)
  assert.notEqual(gate.status,'SOURCE_READY')
  rejected('fresh-research-without-reprepare-after-reservation',raw,gate.status)
  const brief=buildCoworkBrief({podcastDir:f.root,episodeArg:f.ep,phase:'writing'})
  writeCoworkBrief({podcastDir:f.root,brief})
  assert.equal(checkCoworkBrief({podcastDir:f.root,episodeArg:f.ep,phase:'writing'}).ok,true)
  assert.equal(ws.inspectWebNormalSource(base).status,'SOURCE_READY')
  const resumed=submit(raw,{requestId:'fresh-guard-resumer'})
  assert.equal(resumed.status,'CANDIDATE_STAGED_FOR_REVIEW',JSON.stringify(resumed))
  assert.equal(resumed.resumed,true);assert.equal(resumed.budget_consumed,false)
  assert.ok(fs.readFileSync(path.join(dir,'reservations/r0.json')).equals(reservation))
  assert.deepEqual(fs.readdirSync(path.join(dir,'reservations')),['r0.json'])
  const after=fs.readFileSync(path.join(dir,'journal.jsonl'))
  assert.ok(after.subarray(0,journal.length).equals(journal))
  const entries=after.subarray(journal.length).toString().trim().split('\n').map(x=>JSON.parse(x))
  assert.deepEqual(entries.map(x=>x.event),['RESUMED_COMPLETE'])
  rows.push({case:'historical-resume-after-guards-cleared-and-real-reprepare',status:resumed.status,budget_consumed:resumed.budget_consumed,single_r0:true,reservation_exact:true,journal_full_prefix_exact:true,appended_events:entries.map(x=>x.event)})
  console.log(JSON.stringify({node:process.version,fixtures:'LOCAL SYNTHETIC',killed:{argv,exit:killed.status,signal:killed.signal,stdout:killed.stdout,stderr:killed.stderr},rows},null,2))
}finally{for(const fn of cleanups.reverse())fn()}
