// Author owner calls sealResearchCardCompletion after its successful research
// child and real research checker, while still holding the session guard.
// This module owns the receipt; it never adopts or edits manuscripts.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const fail = text => {throw Error(`RESEARCH_COMPLETION_${text}`)}
const names = ['research-pack.md','event-review-verdicts.json','event-forward-register.json']
const receiptRel = ep => `data/research-card-inputs/${ep}/verified.json`
function bytes(root,rel) {
 if(typeof rel!=='string'||path.isAbsolute(rel)||rel.split(/[\\/]/u).some(p=>!p||p==='.'||p==='..'))fail('PATH')
 let p=path.resolve(root)
 for(const part of rel.split('/')){p=path.join(p,part);if(fs.lstatSync(p).isSymbolicLink())fail('SYMLINK')}
 if(!fs.statSync(p).isFile())fail('FILE')
 return fs.readFileSync(p)
}
function sources(root,ep){return Object.fromEntries([`${ep}/cowork/brief.research.json`,`${ep}/cowork/source-freeze.json`,...names.map(n=>`${ep}/cowork/staged/${n}`)].map(rel=>[rel,sha(bytes(root,rel))]))}
export async function sealResearchCardCompletion({podcastDir,episode,guardToken}) {
 const root=path.resolve(podcastDir),ep=episode
 if(!/^ep\d+$/u.test(ep??''))fail('EPISODE')
 if(!guardToken||bytes(root,`${ep}/cowork/.session-lock/owner`).toString()!==guardToken)fail('GUARD')
 const state=JSON.parse(bytes(root,`data/author-jobs/${ep}/latest.json`))
 const event=state.steps?.findLast(step=>step.label==='author-research')
 if(state.schema_version!=='podcast-author/v1'||state.episode!==ep||state.phase!=='research'
   ||state.child?.phase!=='research'||state.child.group_gone!==true||!state.child.finished_at
   ||!event||event.code!==0||event.group_gone!==true||!event.log)fail('CHILD_NOT_SETTLED')
 const {checkCoworkStaged}=await import('../check-cowork-staged.mjs')
 const before=sources(root,ep)
 const checked=checkCoworkStaged({podcastDir:root,episodeArg:ep,phase:'research'})
 if(!checked.ok)fail(`CHECKER ${checked.errors.join(';')}`)
 if(!isDeepStrictEqual(before,sources(root,ep)))fail('SOURCE_DRIFT')
 const directory=`data/research-card-inputs/${ep}`
 const ledgerPath=`${directory}/author-research-ledger.json`,logPath=`${directory}/author-research-model.log`
 const archive=(rel,raw)=>{const target=path.join(root,rel);fs.mkdirSync(path.dirname(target),{recursive:true});if(fs.existsSync(target)){if(!bytes(root,rel).equals(raw))fail('ARCHIVE_DRIFT')}else fs.writeFileSync(target,raw,{flag:'wx'})}
 const ledgerRaw=bytes(root,`data/author-jobs/${ep}/latest.json`),logRaw=bytes(root,event.log)
 archive(ledgerPath,ledgerRaw);archive(logPath,logRaw)
 const value={schema_version:'research-card-input-completion/v1',episode:ep,producer:'run-podcast-author-job',
  authority:'settled-author-research',ledger:{path:ledgerPath,sha256:sha(ledgerRaw)},
  event:{label:event.label,code:0,group_gone:true,log:logPath,log_sha256:sha(logRaw)},sources:before}
 const file=path.join(root,receiptRel(ep));fs.mkdirSync(path.dirname(file),{recursive:true})
 const raw=JSON.stringify(value,null,2)+'\n'
 if(fs.existsSync(file)){if(fs.readFileSync(file,'utf8')!==raw)fail('ALREADY_SEALED_DIFFERENT');return value}
 fs.writeFileSync(file,raw,{flag:'wx'});return value
}
export function verifyResearchCardCompletion(root,ep) {
 try {
  const value=JSON.parse(bytes(root,receiptRel(ep)))
  if(value.schema_version!=='research-card-input-completion/v1'||value.episode!==ep||!['run-podcast-author-job','run-podcast-card-job'].includes(value.producer))fail('SCHEMA')
  const derived=value.producer==='run-podcast-card-job'
  if(!derived) {
   if(value.authority!=='settled-author-research'||value.ledger?.path!==`data/research-card-inputs/${ep}/author-research-ledger.json`||sha(bytes(root,value.ledger.path))!==value.ledger.sha256)fail('LEDGER')
   const state=JSON.parse(bytes(root,value.ledger.path)),event=state.steps?.findLast(step=>step.label==='author-research')
   if(state.schema_version!=='podcast-author/v1'||state.episode!==ep||state.phase!=='research'||state.child?.phase!=='research'||state.child.group_gone!==true||!state.child.finished_at||event?.code!==0||event.group_gone!==true||value.event?.log!==`data/research-card-inputs/${ep}/author-research-model.log`)fail('LEDGER_CHILD')
  } else {
   if(value.authority!=='pinned-author-writing-input'||value.ledger?.path!==`data/research-card-inputs/${ep}/author-writing-ledger.json`||sha(bytes(root,value.ledger.path))!==value.ledger.sha256)fail('LEDGER')
   const ledger=JSON.parse(bytes(root,value.ledger.path)),writing=ledger.writing_brief,state=ledger.state
   if(state.source_sha256?.writing_brief!==sha(ledger.writing_brief_raw??'')||!isDeepStrictEqual(JSON.parse(ledger.writing_brief_raw),writing))fail('LEDGER_BRIEF')
   if(writing.episode!==ep||writing.phase!=='writing'||state.episode!==ep||state.phase!=='writing')fail('LEDGER_EPISODE')
   const original=state.steps?.findLast(step=>step.label==='author-writing')
   if(state.schema_version!=='podcast-author/v1'||state.status!=='AUTHOR_CHILD_FAILED'||state.child?.phase!=='writing'||state.child.group_gone!==true||!state.child.finished_at||!Number.isInteger(original?.code)||original.code===0||original.code!==value.event?.code||original?.group_gone!==true||value.event?.log!==`data/research-card-inputs/${ep}/author-writing-model.log`)fail('LEDGER_CHILD')
   const bound=writing.required_inputs?.find(input=>input.role==='staged_research_pack')
   if(bound?.sha256!==value.sources?.[`${ep}/cowork/staged/research-pack.md`])fail('LEDGER_RESEARCH')
  }
  if(value.event?.label!==(derived?'author-writing':'author-research')||!Number.isInteger(value.event.code)||(!derived&&value.event.code!==0)||value.event.group_gone!==true||sha(bytes(root,value.event.log))!==value.event.log_sha256)fail('PRODUCER')
  if(!isDeepStrictEqual(value.sources,sources(root,ep)))fail('SOURCE_DRIFT')
  return {path:receiptRel(ep),sha256:sha(bytes(root,receiptRel(ep))),sources:value.sources}
 }catch(e){if(e.message.startsWith('RESEARCH_COMPLETION_'))throw e;fail(e.message)}
}

// Existing durable boundary for author attempts that reached writing. The
// author pinned this brief before starting that child, and the brief pins the
// research it consumed. A failed writing call can therefore leave valid
// research without adopting a manuscript or inventing a research success flag.
export function authorWritingResearchProof(root,ep) {
 try {
  const stateBytes=bytes(root,`data/author-jobs/${ep}/latest.json`),state=JSON.parse(stateBytes)
  const writingBytes=bytes(root,`${ep}/cowork/brief.writing.json`),writing=JSON.parse(writingBytes)
  const event=state.steps?.findLast(step=>step.label==='author-writing')
  if(state.schema_version!=='podcast-author/v1'||state.episode!==ep||state.phase!=='writing'||state.status!=='AUTHOR_CHILD_FAILED'
    ||state.source_sha256?.writing_brief!==sha(writingBytes)||writing.episode!==ep||writing.phase!=='writing'
    ||!event||!Number.isInteger(event.code)||event.code===0||event.group_gone!==true
    ||state.child?.phase!=='writing'||state.child.group_gone!==true||!state.child.finished_at)fail('WRITING_LEDGER')
  const roles=['staged_research_pack','event_review_verdicts','event_forward_register']
  for(const [i,name]of names.entries()) {
   const expected=`${ep}/cowork/staged/${name}`
   const bound=(writing.required_inputs??[]).filter(input=>input.role===roles[i])
   if(bound.length!==1||![expected,`${ep}/${name}`].includes(bound[0].path))fail('WRITING_RESEARCH_ROLE')
   const raw=bytes(root,expected),original=bytes(root,bound[0].path)
   if(bound[0].sha256!==sha(raw)||bound[0].bytes!==raw.length||!original.equals(raw))fail('WRITING_RESEARCH_DRIFT')
  }
  return {research_sha256:sha(bytes(root,`${ep}/cowork/staged/research-pack.md`)),stateBytes,writingBytes,event,logBytes:bytes(root,event.log)}
 }catch(e){if(e.message.startsWith('RESEARCH_COMPLETION_'))throw e;fail(e.message)}
}
export async function sealResearchFromAuthorWriting({podcastDir,episode,guardToken}) {
 const root=path.resolve(podcastDir),ep=episode
 if(!guardToken||bytes(root,`${ep}/cowork/.session-lock/owner`).toString()!==guardToken)fail('GUARD')
 const proof=authorWritingResearchProof(root,ep),before=sources(root,ep)
 const {checkCoworkStaged}=await import('../check-cowork-staged.mjs')
 const checked=checkCoworkStaged({podcastDir:root,episodeArg:ep,phase:'research'})
 if(!checked.ok)fail(`CHECKER ${checked.errors.join(';')}`)
 if(!isDeepStrictEqual(before,sources(root,ep)))fail('SOURCE_DRIFT')
 const dir=`data/research-card-inputs/${ep}`
 const archive=(name,raw)=>{const rel=`${dir}/${name}`,file=path.join(root,rel);fs.mkdirSync(path.dirname(file),{recursive:true});if(fs.existsSync(file)){if(!fs.readFileSync(file).equals(raw))fail('ARCHIVE_DRIFT')}else fs.writeFileSync(file,raw,{flag:'wx'});return {path:rel,sha256:sha(raw)}}
 const ledger=archive('author-writing-ledger.json',Buffer.from(JSON.stringify({state:JSON.parse(proof.stateBytes),writing_brief:JSON.parse(proof.writingBytes),writing_brief_raw:proof.writingBytes.toString('utf8')},null,2)+'\n'))
 const log=archive('author-writing-model.log',proof.logBytes)
 const value={schema_version:'research-card-input-completion/v1',episode:ep,producer:'run-podcast-card-job',authority:'pinned-author-writing-input',ledger,
  event:{label:'author-writing',code:proof.event.code,group_gone:true,log:log.path,log_sha256:log.sha256},sources:before}
 const file=path.join(root,receiptRel(ep));fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n',{flag:'wx'});return value
}
