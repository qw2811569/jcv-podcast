import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { notifyHealthAlert } from './production-notify.mjs'
import { runtimeTarget, isExpectedPostclosePending, isExpectedAuthorBusy, isExpectedLaneWait } from './runtime-result.mjs'
import { classifyRecordingState } from './recording-state.mjs'
import { recordingNotionWriter } from './workspace-roots.mjs'
import { inspectReceivedDriveCandidate } from './drive-candidate-handoff.mjs'

export const HEALTH_LANES = Object.freeze(['author','cards','postclose','release','mainline-preflight','mainline-deadline','biaotai-preview','recording-preflight','recording-refresh','recording-deadline'])
const read = file => { try { return JSON.parse(fs.readFileSync(file,'utf8')) } catch(error) { if(error.code==='ENOENT'||error instanceof SyntaxError)return null;throw error } }
const save = (file,value) => { const temp=`${file}.${process.pid}.tmp`;fs.writeFileSync(temp,JSON.stringify(value,null,2)+'\n',{mode:0o600});fs.renameSync(temp,file) }
const stamp = date => new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(date)

const terminalStatuses = new Set(['COMMAND_COMPLETED', 'COMMAND_FAILED', 'START_FAILED', 'TERMINAL_RECEIPT_FAILED'])
const DIAGNOSTICS = Object.freeze({
  AUTHOR_TRANSACTION_BLOCKED: '寫稿交易尚未完成',
  SOURCE_DATE_CHECK_FAILED: '證交所／櫃買原料未通過日期檢查',
  PREVIEW_NOT_READY: '誰先表態榜單原料尚未通過檢查',
  WRITER_STARTUP_FAILED: '研究主線程式未能啟動',
  FALLBACK_INPUT_UNAVAILABLE: '備援稿仍缺必要原料',
})

export function beginLaneObservation({ podcastDir, lane, env = process.env, now = new Date() }) {
  if (!HEALTH_LANES.includes(lane) || !/^[A-Za-z0-9_-]{1,64}$/u.test(env.INVOCATION_ID ?? '')) throw Error('HEALTH_INVOCATION_REQUIRED')
  const dir = path.join(podcastDir, 'data/lane-health/begins')
  fs.mkdirSync(dir, { recursive: true })
  let offset = 0
  try { offset = fs.statSync(path.join(podcastDir, `data/vm-runtime/logs/${lane}.out.log`)).size } catch (error) { if (error.code !== 'ENOENT') throw error }
  const begin = { invocation: env.INVOCATION_ID, started_at: now.toISOString(), log_offset: offset, target: runtimeTarget(read(path.join(podcastDir, 'episode-registry.json'))) }
  save(path.join(dir, `${lane}.json`), begin)
  return begin
}

function currentDiagnostic(podcastDir, lane, begin, record) {
  if (lane === 'author' && isExpectedAuthorBusy(record)) return 'AUTHOR_WORKER_BUSY'
  if (lane === 'postclose') {
    const witness = record.postclose_witness ?? read(path.join(podcastDir, '.tmp/post-close/latest.json'))
    const target = record.target ?? begin.target
    if (isExpectedPostclosePending({ record, witness, target,
      currentTarget: runtimeTarget(read(path.join(podcastDir, 'episode-registry.json'))) })) {
      record.target = target
      record.postclose_witness = Object.fromEntries(['schema_version','episode','air_date','date','status','phase','exit_code','started_at','updated_at']
        .filter(key => witness[key] !== undefined).map(key => [key, witness[key]]))
      return 'OFFICIAL_DATA_PENDING'
    }
  }
  if (!Number.isSafeInteger(begin?.log_offset)) return null
  const file = path.join(podcastDir, `data/vm-runtime/logs/${lane}.out.log`)
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const size = fs.fstatSync(fd).size
    // Only this invocation's stdout, and at most 64 KiB. Never forward stderr or raw model text.
    const start = Math.max(begin.log_offset, size - 64 * 1024)
    const bytes = Buffer.alloc(Math.max(0, size - start))
    fs.readSync(fd, bytes, 0, bytes.length, start)
    for (const line of bytes.toString('utf8').split('\n').reverse()) {
      let row
      try { row = JSON.parse(line) } catch { continue }
      if (!row || typeof row !== 'object') continue
      if (row.lane && row.lane !== lane) continue
      // Business rows from cards/delivery cannot explain a later process crash.
      // Only leaf-tool result/exit pairs with an explicit contract are causal evidence.
      if (lane === 'biaotai-preview' && record.exit_code === 3 && row.status === 'PREVIEW_NOT_READY') {
        return /日期不符|日期.*missing/u.test(String(row.reason ?? '')) ? 'SOURCE_DATE_CHECK_FAILED' : 'PREVIEW_NOT_READY'
      }
      if (lane === 'recording-deadline' && record.exit_code === 1 && row.status === 'FALLBACK_INPUT_UNAVAILABLE') return row.status
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error } finally { if (fd !== undefined) fs.closeSync(fd) }
  return null
}

export function observeServiceResult({ podcastDir, lane, begin, latest, env = process.env, now = new Date() }) {
  if (!HEALTH_LANES.includes(lane) || !env.SERVICE_RESULT) return null
  const sameInvocation = begin?.invocation === env.INVOCATION_ID
  const start = sameInvocation ? Date.parse(begin.started_at) : NaN
  const current = sameInvocation && terminalStatuses.has(latest?.status) && Number.isInteger(latest?.exit_code)
    && Date.parse(latest.finished_at) >= start && (!latest.started_at || Date.parse(latest.started_at) >= start)
  let record
  if (current) record = { ...latest }
  else if (env.SERVICE_RESULT !== 'success') {
    const code = Number(env.EXIT_STATUS)
    record = { lane, status: 'SERVICE_FAILED', service_result: env.SERVICE_RESULT,
      exit_code: env.EXIT_CODE === 'exited' && Number.isInteger(code) && code !== 0 ? code : 128,
      started_at: sameInvocation ? begin.started_at : now.toISOString(), finished_at: now.toISOString() }
  } else return null
  record.invocation_id = env.INVOCATION_ID ?? null
  record.execution_started_at = sameInvocation ? begin.started_at : null
  record.execution_finished_at = now.toISOString()
  record.diagnostic = sameInvocation ? currentDiagnostic(podcastDir, lane, begin, record) : null
  const dir = path.join(podcastDir, 'data/lane-health/observations', lane)
  fs.mkdirSync(dir, { recursive: true })
  const id = /^[A-Za-z0-9_-]{1,64}$/u.test(env.INVOCATION_ID ?? '') ? env.INVOCATION_ID : `unknown-${process.pid}`
  save(path.join(dir, `${id}.json`), record)
  return record
}

// Real runtime receipts retain command exit even when a lane's business result is not printed as JSON.
export function runtimeHistory(podcastDir, lane, today) {
  const dirs = [path.join(podcastDir, 'data/vm-runtime', lane), path.join(podcastDir, 'data/lane-health/observations', lane)]
  const records = [[], []]
  for (const [index, dir] of dirs.entries()) {
    let files = []
    try { files = fs.readdirSync(dir).filter(name => name.endsWith('.json')) } catch (error) { if (error.code !== 'ENOENT') throw error }
    for (const name of files) {
      const row = read(path.join(dir, name))
      if (!row || row.lane !== lane || !row.finished_at || !Number.isInteger(row.exit_code)) continue
      const date = new Date(row.finished_at)
      if (!Number.isFinite(+date) || stamp(date) !== today) continue
      records[index].push(row)
    }
  }
  const key = row => `${row.started_at}|${row.finished_at}|${row.exit_code}`
  const unique = new Map(records[0].map(row => [key(row), row]))
  for (const observation of records[1]) {
    const start = Date.parse(observation.execution_started_at)
    const end = Date.parse(observation.execution_finished_at)
    // One invocation can leave COMMAND_FAILED in run.json and TERMINAL_RECEIPT_FAILED
    // in latest.json. The native begin/end span groups both without changing either raw file.
    if (observation.invocation_id && Number.isFinite(start) && Number.isFinite(end)) {
      for (const [id, row] of unique) {
        if (row.invocation_id && row.invocation_id !== observation.invocation_id) continue
        const finished = Date.parse(row.finished_at)
        if (finished >= start && finished <= end && (!row.started_at || Date.parse(row.started_at) >= start)) {
          if (['COMMAND_FAILED', 'COMMAND_COMPLETED'].includes(row.status)) observation.command_exit_code = row.exit_code
          unique.delete(id)
        }
      }
    }
    unique.set(key(observation), observation)
  }
  return [...unique.values()].sort((a, b) => Date.parse(a.finished_at) - Date.parse(b.finished_at))
}
function appCandidateReceived(podcastDir, episode, warnings) {
 try {
  const contract=read(path.join(podcastDir,'../deploy/drive-candidate-runtime.production.json'))
  if(contract?.schema!=='drive-candidate-runtime/v1'||contract.podcast_dir!==path.resolve(podcastDir)
   ||!path.isAbsolute(contract.candidate_root??''))return false
  const root=path.join(contract.candidate_root,episode)
  return fs.readdirSync(root).filter(name=>/^r(0|[1-9][0-9]*)$/u.test(name))
   .sort((a,b)=>Number(b.slice(1))-Number(a.slice(1))).some(name=>{
   try {
    const receipt=inspectReceivedDriveCandidate({podcastDir,statePath:path.join(root,name,'delivery-state.json')})
    if(receipt.candidate.episode!==episode)return false
    if(receipt.status==='PARTIAL_CANDIDATE')warnings.push({code:'NEWER_PARTIAL_CANDIDATE',episode,revision:receipt.candidate.revision,missing_files:receipt.missing_files,blocking:false})
    return receipt.status==='CANDIDATE_RECEIVED'
   } catch { return false }
  })
 } catch { return false }
}
function deadlines(podcastDir,episode,date,slot,now,warnings){
 const brief=read(path.join(podcastDir,`${episode}/cowork/brief.research.json`))
 const handoff=read(path.join(podcastDir,'.tmp/post-close/cowork-handoff-latest.json'))
 const witness=read(path.join(podcastDir,'.tmp/post-close/latest.json'))
 const witnessTime=new Date(witness?.updated_at)
 const sameDay=Number.isFinite(+witnessTime)&&stamp(witnessTime)===date
 const pending=sameDay&&witness?.status==='PENDING_OFFICIAL_DATA'
 const rawReady=sameDay&&['READY','RECORDING_DATA_READY_RELEASE_BLOCKED'].includes(witness?.status)
 const delivery=read(path.join(podcastDir,`data/delivery-jobs/${episode}/latest.json`))
 let app=false
 try { app=recordingNotionWriter(podcastDir)==='claude-app' }
 catch { warnings.push({code:'RECORDING_WRITER_CONFIG_UNREADABLE',fallback:'legacy',blocking:false}) }
 return [
  {id:'research',hour:slot==='fri'?'19:35':'16:30',label:'研究原料',ready:handoff?.episode===episode&&handoff.status==='RESEARCH_INPUT_READY'&&brief?.episode===episode&&brief.air_date===date&&brief.phase==='research'},
  {id:'official-postclose',hour:'18:00',label:'官方盤後原料',enabled:pending||rawReady,ready:rawReady,message:`${episode.toUpperCase()} 到18:00官方盤後原料仍未取齊，請查 postclose 本輪回執。`},
  {id:'recording',hour:'18:30',label:app?'三稿候選收件':'可錄稿',ready:app?appCandidateReceived(podcastDir,episode,warnings):delivery?.episode===episode&&delivery.status==='DELIVERED'&&Boolean(delivery.recording_version?.url)&&/^[a-f0-9]{64}$/u.test(delivery.recording_version?.projection_sha256??'')},
 ].map(item=>({...item,due:item.enabled!==false&&now>=new Date(`${date}T${item.hour}:00+08:00`)}))
}
function recordingMarker(podcastDir, episode, name) {
  const file = path.join(podcastDir, episode, name)
  let observed = false
  try {
    const stat = fs.lstatSync(file); observed = true
    const real = path.relative(fs.realpathSync(podcastDir), fs.realpathSync(file))
    if (!stat.isFile() || stat.isSymbolicLink() || real.startsWith('..') || path.isAbsolute(real)) return { kind: 'invalid' }
    return { kind: 'regular', value: JSON.parse(fs.readFileSync(file, 'utf8')) }
  } catch (error) { return !observed && error.code === 'ENOENT' ? null : { kind: 'invalid' } }
}
export async function watchLaneHealth({podcastDir,now=new Date(),notify=notifyHealthAlert,maxAlerts=2}={}){
 const dir=path.join(podcastDir,'data/lane-health');fs.mkdirSync(dir,{recursive:true,mode:0o700})
 const fd=fs.openSync(path.join(dir,'watch.lock'),'a')
 try{
 const locked=spawnSync('/usr/bin/flock',['-n','9'],{stdio:['ignore','ignore','ignore','ignore','ignore','ignore','ignore','ignore','ignore',fd]})
 if(locked.status===1)return {status:'BUSY'};if(locked.status!==0)throw Error('LANE_HEALTH_LOCK_FAILED')
 const today=stamp(now);const registry=read(path.join(podcastDir,'episode-registry.json'));const episode=registry?.active_episode
 const stateFile=path.join(dir,'state.json');const state=read(stateFile)??{incidents:{}}
 const active=new Map();const recovered=new Set();const warnings=[]
 for(const lane of HEALTH_LANES){
  const history=runtimeHistory(podcastDir,lane,today);let failures=0
  for(const r of [...history].reverse()){if(r.exit_code===0||isExpectedLaneWait(lane,r))break;failures++}
  if(history.at(-1)?.exit_code===0)recovered.add(`${today}:${lane}`)
  if(failures>=2){
   const last=history.at(-1)
   const reason=DIAGNOSTICS[last.diagnostic]??`執行異常，原因尚未確認，請查 data/vm-runtime/${lane}/latest.json`
   const exits=Number.isInteger(last.command_exit_code)&&last.command_exit_code!==last.exit_code?`命令exit ${last.command_exit_code}；回執exit ${last.exit_code}`:`exit ${last.exit_code}`
   active.set(`${today}:${lane}`,`${lane} 連續失敗 ${failures} 次（${exits}）：${reason}。`)
  }
 }
 const entry=registry?.episodes?.[episode]
 if(entry?.air_date<=today && entry.status!=='cancelled' && /^ep[1-9][0-9]*$/u.test(episode ?? '')){
  const recording=classifyRecordingState({episode,entry,now,
   completed:recordingMarker(podcastDir,episode,'cowork/recording-completed.json'),
   binding:recordingMarker(podcastDir,episode,'recording-binding.json')})
  const preRecording=recording.state==='NOT_RECORDED'
  const unknownKey=`${entry.air_date}:${episode}:recording-state`
  if(recording.state==='RECORDING_STATE_BLOCKED') active.set(unknownKey,`${episode.toUpperCase()} 錄音狀態待查，請核對錄音綁定或本人錄完聲明；保留現有稿件。`)
  else recovered.add(unknownKey)
  for(const due of deadlines(podcastDir,episode,entry.air_date,entry.slot_type,now,warnings)){
   const key=`${entry.air_date}:${episode}:${due.id}`
   if(!preRecording || due.ready)recovered.add(key)
   else if(due.due)active.set(key,due.message??`${episode.toUpperCase()} 已過 ${due.hour}，${due.label}仍未完成，請查製作卡點。`)
  }
 }
 for(const [key,prior] of Object.entries(state.incidents)){if(recovered.has(key)&&prior.active){prior.active=false;prior.recovered_at=now.toISOString()}}
 let sends=0
 const prioritized=[...active].sort(([a],[b])=>Number(b.includes(`:${episode}:`))-Number(a.includes(`:${episode}:`)))
 for(const [key,body]of prioritized){
  let incident=state.incidents[key]
  if(!incident?.active){incident={active:true,generation:(incident?.generation??0)+1,attempts:0};state.incidents[key]=incident}
  if(incident.accepted||incident.attempts>=3||(incident.last_at&&+now-Date.parse(incident.last_at)<300_000))continue
  if(sends>=maxAlerts)continue
  sends++;incident.attempts++;incident.last_at=now.toISOString();save(stateFile,state)
  let result;try{result=await notify({podcastDir,episode,key:`${key}:${incident.generation}`,title:'韭菜之聲｜製作需要處理',body})}catch{result={outcome:'failed',error:'NOTIFY_FAILED'}}
  incident.accepted=result?.outcome==='sent';incident.last_outcome=incident.accepted?'transport_accepted_not_read':'not_accepted'
  save(stateFile,state)
 }
 save(stateFile,state)
 return {status:'CHECKED',incidents:[...active.keys()],warnings,semantics:'transport_accepted_not_read'}
 }finally{fs.closeSync(fd)}
}
