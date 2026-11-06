import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { makeRequest,validateProposal,digest,LIMITS,MARKER } from './asr-correction.mjs'

const tools = path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const raw = Buffer.from('1\n00:00:00,000 --> 00:00:02,000\n今天偽創的營收增加百分之十。\n\n2\n00:00:02,000 --> 00:00:04,000\n我們研究新興市場，這是很長的里程碑。\n')
function fixture(input = raw) {
  const request = makeRequest({episode:'ep99',raw:input,context:{reference_gap:true},
    references:[{id:'company:1',kind:'company_names',text:'緯創'}],candidates:[['里程','力成']],budget:{}})
  const requestSha=digest(JSON.stringify(request)+'\n')
  const proposal={schema:'asr-correction-proposal/v1',episode:'ep99',request_sha256:requestSha,
    reviewed_cue_count:request.cues.length,last_cue_id:request.cues.at(-1).id,patches:[],uncertain:[]}
  const patch={cue_id:'1',cue_sha256:request.cues[0].text_sha256,offset:2,from:'偽創',to:'緯創',evidence:['company:1']}
  return {request,proposal,patch,requestSha,raw:input,validate(){return validateProposal(request,proposal,input,requestSha)}}
}
test('full review with zero patches keeps every raw cue, globals are only candidates',()=>{
  const f=fixture(),r=f.validate()
  assert.deepEqual(r.cues.map(c=>c.text),f.request.cues.map(c=>c.text))
  assert.match(r.cues[1].text,/新興市場.*里程碑/u)
})
test('anchored name patch changes only its cue and preserves numbers/timing',()=>{
  const f=fixture();f.proposal.patches=[f.patch];const r=f.validate()
  assert.equal(r.cues[0].text,'今天緯創的營收增加百分之十。')
  assert.equal(r.cues[0].timing,f.request.cues[0].timing)
  assert.equal(r.cues[1].text,f.request.cues[1].text)
})
for (const [name,mutate,code] of [
  ['zero hit',f=>{f.patch.from='不存在'},'ZERO_HIT'],
  ['wrong offset',f=>{f.patch.offset=0},'ZERO_HIT'],
  ['cross episode',f=>{f.proposal.episode='ep98'},'EPISODE'],
  ['wrong cue sha',f=>{f.patch.cue_sha256='a'.repeat(64)},'CUE_BINDING'],
  ['wrong request sha',f=>{f.proposal.request_sha256='a'.repeat(64)},'REQUEST_SHA'],
  ['coverage count truncation',f=>{f.proposal.reviewed_cue_count=1},'TRUNCATED'],
  ['coverage last cue truncation',f=>{f.proposal.last_cue_id='1'},'TRUNCATED'],
  ['invented timecode field',f=>{f.patch.timing='00:01:00,000 --> 00:02:00,000'},'SCHEMA'],
  ['extra model status',f=>{f.proposal.status='PASS'},'SCHEMA'],
  ['duplicate patch',f=>{f.proposal.patches.push({...f.patch})},'OVERLAP'],
  ['empty from',f=>{f.patch.from=''},'PATCH_TEXT'],
  ['markdown injection',f=>{f.patch.to='**緯創**'},'PATCH_TEXT'],
  ['unsupported evidence',f=>{f.patch.evidence=['historical:1']},'EVIDENCE'],
]) test(`reject ${name}`,()=>{
  const f=fixture();f.proposal.patches=[f.patch];mutate(f);assert.throws(()=>f.validate(),new RegExp(code))
})
for (const [before,after] of [['123.5%','124.5%'],['-12億','12億'],['一成五','二成五'],['不賣','賣'],['本週','下週'],['看多','看空'],['1,200','1200']]) {
  test(`protect literal number/fact: ${before}`,()=>{
    const input=Buffer.from(`1\n00:00:00,000 --> 00:00:02,000\n這段原話${before}需要完整保留所有的語氣。\n`),f=fixture(input)
    f.proposal.patches=[{...f.patch,cue_sha256:f.request.cues[0].text_sha256,offset:4,from:before,to:after}]
    assert.throws(()=>f.validate(),/PROTECTED_SPAN/u)
  })
}
test('uncertain marker is inserted by validator; candidate/reason never enter cues',()=>{
  const f=fixture();f.proposal.uncertain=[{cue_id:'1',cue_sha256:f.request.cues[0].text_sha256,offset:2,candidate:'秘密候選',reason:'私下理由'}]
  const r=f.validate()
  assert.equal(r.cues[0].text,'今天'+MARKER+'偽創的營收增加百分之十。')
  assert.equal(r.unresolved[0].candidate,'秘密候選')
  assert.ok(!r.cues.some(c=>c.text.includes('秘密候選')||c.text.includes('私下理由')))
})
test('non-overlapping raw-coordinate patches never chain replace',()=>{
  const input=Buffer.from('1\n00:00:00,000 --> 00:00:02,000\n偽創以及緯創這個名稱原本就需要保留完整原話。\n'),f=fixture(input)
  f.proposal.patches=[{...f.patch,cue_sha256:f.request.cues[0].text_sha256,offset:0}]
  const r=f.validate();assert.match(r.cues[0].text,/^緯創以及緯創/u)
})
test('new exact duplicate caused by a correction is rejected',()=>{
  const input=Buffer.from('1\n00:00:00,000 --> 00:00:02,000\n偽創以及其他公司名稱原話保持完整。\n\n2\n00:00:02,000 --> 00:00:04,000\n緯創以及其他公司名稱原話保持完整。\n'),f=fixture(input)
  f.proposal.patches=[{...f.patch,cue_sha256:f.request.cues[0].text_sha256,offset:0}]
  assert.throws(()=>f.validate(),/NEW_COLLAPSE/u)
})
test('Unicode codepoint offsets, not UTF16 offsets',()=>{
  const f=fixture(Buffer.from('1\n00:00:00,000 --> 00:00:02,000\n😀今天偽創這句話需要保留完整，不能漏掉任何其他字。\n'))
  f.proposal.patches=[{...f.patch,cue_sha256:f.request.cues[0].text_sha256,offset:3}]
  assert.match(f.validate().cues[0].text,/😀今天緯創/u)
})
test('calibrated limits are fixed and cannot be supplied by model',()=>{
  const f=fixture(); f.request.limits={...LIMITS,maxEpisodeRate:1};assert.throws(()=>f.validate(),/REQUEST/u)
})

test('real builder/projection/receipt use only accepted patches and keep manual behavior',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'asr-consumer-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  fs.mkdirSync(path.join(dir,'ep99'));fs.mkdirSync(path.join(dir,'correct-1'))
  const rawFile=path.join(dir,'ep99/audio.srt'),bundleDir=path.join(dir,'correct-1')
  fs.writeFileSync(rawFile,raw)
  const run=(file,args)=>{
    const r=spawnSync(process.execPath,[path.join(tools,file),...args],{encoding:'utf8'})
    assert.equal(r.status,0,r.stderr+'\n'+r.stdout);return r
  }
  const f=fixture();f.proposal.patches=[f.patch]
  fs.writeFileSync(path.join(bundleDir,'request.json'),JSON.stringify(f.request)+'\n')
  fs.writeFileSync(path.join(bundleDir,'proposal.json'),JSON.stringify(f.proposal)+'\n')
  run('lib/asr-correction.mjs',['accept',rawFile,'ep99',bundleDir])
  const bundle=path.join(bundleDir,'accepted-corrections.json')
  run('build-transcript.mjs',['ep99','--root',dir,'--srt','ep99/audio.srt','--correction-bundle',bundle])
  const timing=JSON.parse(fs.readFileSync(path.join(dir,'ep99/transcript-timing.json')))
  assert.equal(timing.cues[0].text,'今天緯創的營收增加百分之十。')
  assert.match(timing.cues[1].text,/新興市場.*里程碑/u)
  const receipt=JSON.parse(fs.readFileSync(path.join(dir,'ep99/transcript-receipt.json')))
  assert.equal(receipt.review_status,'asr_draft');assert.equal(receipt.asr_fixes,null)
  run('build-transcript-reading-projection.mjs',['ep99','--root',dir])
  run('build-transcript-reading-projection.mjs',['ep99','--root',dir,'--check'])
  run('lib/asr-correction.mjs',['consumer-check',rawFile,'ep99',bundleDir,path.join(dir,'ep99/transcript-timing.json')])
  assert.equal(digest(fs.readFileSync(rawFile)),digest(raw))
  // Manual mode retains the existing global replacement contract.
  run('build-transcript.mjs',['ep99','--root',dir,'--srt','ep99/audio.srt'])
  assert.match(JSON.parse(fs.readFileSync(path.join(dir,'ep99/transcript-timing.json'))).cues[1].text,/欣興市場.*力成碑/u)
  // A changed raw source and a symlink bundle are both fail closed.
  fs.appendFileSync(rawFile,'\n3\n00:00:04,000 --> 00:00:06,000\n多出一句\n')
  const rejected=spawnSync(process.execPath,[path.join(tools,'build-transcript.mjs'),'ep99','--root',dir,'--srt','ep99/audio.srt','--correction-bundle',bundle],{encoding:'utf8'})
  assert.notEqual(rejected.status,0);assert.match(rejected.stderr,/RAW_CHANGED/u)
  fs.writeFileSync(rawFile,raw);fs.symlinkSync(bundle,path.join(dir,'alias.json'))
  const linked=spawnSync(process.execPath,[path.join(tools,'build-transcript.mjs'),'ep99','--root',dir,'--srt','ep99/audio.srt','--correction-bundle',path.join(dir,'alias.json')],{encoding:'utf8'})
  assert.notEqual(linked.status,0);assert.match(linked.stderr,/SYMLINK/u)
})
