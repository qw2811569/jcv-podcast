import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { buildManifest, loadEpisodeContract } from './lib/episode-contract.mjs'
import { bindResearchCardOwner } from './lib/research-card-lane.mjs'
import { freezeBoundMethods } from './lib/bound-method-snapshots.mjs'
import { audienceBriefFromValues, CANONICAL_METHOD_DOCS } from './testlib/audience-brief-fixture.mjs'
import { currentCanonicalRefs, readCanonicalAudienceVersion } from './lib/audience-tone-contract.mjs'
const sha=x=>crypto.createHash('sha256').update(x).digest('hex')
// Valid PNG pixels exercise the actual decoder, not a success stub.
function png(){const chunk=(name,b)=>{const t=Buffer.from(name),c=Buffer.concat([t,b]);let n=0xffffffff;for(const v of c){n^=v;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0)}const out=Buffer.alloc(b.length+12);out.writeUInt32BE(b.length);c.copy(out,4);out.writeUInt32BE((n^0xffffffff)>>>0,out.length-4);return out};const h=Buffer.alloc(13);h.writeUInt32BE(2);h.writeUInt32BE(2,4);h[8]=8;h[9]=6;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',zlib.deflateSync(Buffer.from([0,...Array(8).fill(255),0,...Array(8).fill(255)]))),chunk('IEND',Buffer.alloc(0))])}
export function scopeFixture(t,{baseline=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'research-card-gates-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 fs.cpSync(import.meta.dirname,path.join(root,'tools'),{recursive:true});fs.symlinkSync(path.resolve(import.meta.dirname,'../../node_modules'),path.join(root,'node_modules'),'dir')
 const write=(r,v)=>{fs.mkdirSync(path.dirname(path.join(root,r)),{recursive:true});fs.writeFileSync(path.join(root,r),Buffer.isBuffer(v)||typeof v==='string'?v:JSON.stringify(v,null,2)+'\n')}
 write('episode-registry.json',{schema_version:1,active_episode:'ep60',episodes:{ep60:{episode:60,air_date:'2026-10-02',weekday:'fri',slot_type:'fri',status:'in_production',previous_published_episode:'ep59',exception:null}}})
 const fixed=buildManifest(loadEpisodeContract({podcastDir:root,episodeArg:'ep60'})).artifacts.friday_carousel
 write('ep60/deliverables.json',{episode:60,slot:'fri',artifacts:{friday_carousel:fixed,weekly_event_review:{source_html:'other/card.html',card:'other/card.png'}}})
 for(const rel of Object.values(fixed))write(`ep60/${rel}`,rel.endsWith('.html')?'<html><main>合成研究卡</main></html>':png())
 write('ep60/other/card.html','<main>另一組尚未審核</main>');write('ep60/other/card.png',png())
 for(const [r,v]of Object.entries(CANONICAL_METHOD_DOCS))write(r,v)
 write('ep60/audience-brief.json',audienceBriefFromValues({episode_label:'EP60',audience_version:readCanonicalAudienceVersion(root,60),canonical_refs:currentCanonicalRefs(root,60),carousel_scopes:['下週族群風向','每週台股大小事','上週大小事開獎']},{episode:'ep60',checkpoint:'2026-10-08(Thu) 合成驗證點'}))
 const methods=['audience_and_tone','voice_profile','card_format_system'];const refs=methods.map((role,i)=>{const rel=['audience-and-tone.md','voice-profile-奎叔.md','card-format-system.md'][i],raw=fs.readFileSync(path.join(root,rel));return {role,path:rel,sha256:sha(raw),bytes:raw.length,producer_lane:'none'}})
 write('ep60/cowork/brief.research.json',{episode:'ep60',phase:'research',required_inputs:refs});const briefSha=sha(fs.readFileSync(path.join(root,'ep60/cowork/brief.research.json')))
 freezeBoundMethods({podcastDir:root,episode:'ep60',briefSha256:briefSha});write('ep60/cowork/source-freeze.json',{schema_version:'podcast-source-freeze/v1',episode:'ep60',brief_research_sha256:briefSha})
 bindResearchCardOwner(root,'ep60')
 if(baseline)for(const name of ['check-card-process','check-visual-signoff','check-card-source-alignment','check-card-qa']){const r=spawnSync('git',['show',`HEAD:podcast/tools/${name}.mjs`],{cwd:import.meta.dirname});assert.equal(r.status,0);write(`tools/${name}.mjs`,r.stdout)}
 const run=(name,...args)=>{const r=spawnSync(process.execPath,[path.join(root,'tools',name+'.mjs'),'ep60',...args],{cwd:root,encoding:'utf8'});return {...r,text:r.stdout+r.stderr}}
 return {root,write,run,fixed}
}
test('fixed research role validates only its pixels while full visual gate still sees the other unreviewed set',t=>{
 const f=scopeFixture(t,{baseline:process.env.CARDS_BASELINE==='1'})
 const sign=f.run('check-visual-signoff','--sign','offline fixture reviewer','--scope','下週族群風向');assert.equal(sign.status,0,sign.text)
 assert.notEqual(f.run('check-visual-signoff').status,0)
 const result=f.run('check-visual-signoff','--research-role','friday_carousel');assert.equal(result.status,0,result.text)
 for(const role of ['weekly_event_review','../friday_carousel'])assert.notEqual(f.run('check-visual-signoff','--research-role',role).status,0)
 f.write('ep60/下週族群風向/undeclared.png',png());assert.notEqual(f.run('check-visual-signoff','--research-role','friday_carousel').status,0)
})
test('scope QA uses the real browser gate and refuses a malformed card instead of passing a filtered empty set',t=>{
 const f=scopeFixture(t,{baseline:process.env.CARDS_BASELINE==='1'});f.write('ep60/card-qa.config.json',{scopes:{friday_carousel:{}}})
 const r=f.run('check-card-qa','--research-role','friday_carousel');assert.notEqual(r.status,0,r.text);assert.doesNotMatch(r.text,/沒有卡 HTML — 視覺 QA 不適用/u)
})
test('scoped process and source checkers retain raw notes, hashes and mutation rejection',t=>{
 const f=scopeFixture(t,{baseline:process.env.CARDS_BASELINE==='1'})
 const args=['--research-role','friday_carousel']
 const init=f.run('check-card-process','--scope','下週族群風向','--init',...args);assert.equal(init.status,0,init.text)
 const file=path.join(f.root,'ep60/card-process-receipt.json'),receipt=JSON.parse(fs.readFileSync(file))
 const review=receipt.reviews.find(r=>r.scope==='下週族群風向')
 review.reviewers=['Claude offline fixture','Codex offline fixture'];review.reviewed_at='2026-10-02(Fri) 21:00:00'
 const methods=JSON.parse(fs.readFileSync(path.join(f.root,'ep60/cowork/method-snapshots/manifest.json')))
 review.audited=[...methods.inputs.filter(i=>['audience_and_tone','voice_profile','card_format_system'].includes(i.role)).map(i=>i.snapshot_path),'ep60/audience-brief.json']
 for(const id of Object.keys(review.items))review.items[id]={status:'pass',note:`${id} 合成卡當版檢查：無未解問題；fixture，不是模型或本人簽核。`}
 review.items['CARD-COVER-02']={status:'pass',note:'主標：合成研究卡\n具體錨點：本集研究原件\n觀眾問題：交期與獲利能否接上\n淘汰平淡候選：資料目錄；沒有衝突'}
 f.write('ep60/card-process-receipt.json',receipt)
 const processCheck=f.run('check-card-process',...args);assert.equal(processCheck.status,0,processCheck.text)
 assert.notEqual(f.run('check-card-process').status,0)
 const recorded=f.run('check-card-source-alignment','--record',...args);assert.equal(recorded.status,0,recorded.text)
 assert.equal(f.run('check-card-source-alignment',...args).status,0)
 f.write(`ep60/${f.fixed.source_html}`,'<main>合成研究原件遭改</main>')
 assert.notEqual(f.run('check-card-source-alignment',...args).status,0)
 assert.notEqual(f.run('check-card-process',...args).status,0)
})
