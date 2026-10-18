import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFridayCompanionHumanReceipts } from './friday-companion-human-receipts.mjs'
const input=()=>({episode:'ep66',scope:'每週台股大小事',html:'每週台股大小事/EP66.html',htmlSha:'a'.repeat(64),pngs:[{rel:'每週台股大小事/01.png',sha256:'b'.repeat(64)}],
 candidateManifestSha:'c'.repeat(64),reviewedAt:'2026-10-23T12:00:00Z',
 reviews:['claude','codex'].map((provider,i)=>({provider,review_path:`data/friday-card-scopes/ep66/weekly_taiwan_watch/${provider}-review-1.md`,review_sha256:String(i+1).repeat(64),findings_sha256:String(i+3).repeat(64),
  findings:{schema_version:'friday-companion-human-findings/v1',provider,candidate_manifest_sha256:'c'.repeat(64),cards:[{path:'01.png',content:'SYNTHETIC original opinion',numbers:'SYNTHETIC original per-number finding',view_1080:'SYNTHETIC actual view',view_240:'SYNTHETIC actual view'}],process:{reviewers:[provider],audited:['ep66/original.json'],audience:{version:'synthetic'},items:{'CARD-COPY-04':{status:'pass',note:`${provider} own original finding`},'CARD-ILLO-02':{status:'n_a',note:'synthetic deterministic SVG'}}}}}))})
test('mechanical receipt merges only the two original findings, preserves their own words and original refs',()=>{
 const f=input(),r=buildFridayCompanionHumanReceipts(f)
 assert.deepEqual(r.process.reviews[0].reviewers,['Claude','Codex'])
 assert.deepEqual(r.process.reviews[0].audited,['ep66/original.json'])
 assert.match(r.process.reviews[0].items['CARD-COPY-04'].note,/claude own original finding[\s\S]*codex own original finding/)
 assert.deepEqual(r.process.reviews[0].cards,[{rel:f.html,sha256:f.htmlSha}])
 assert.equal(r.visual.reviews[0].reviewed_by,'Claude／Codex')
 assert.deepEqual(r.visual.reviews[0].pngs,f.pngs)
 assert.equal(r.process.reviews[0].mechanical_transition.candidate_manifest_sha256,f.candidateManifestSha)
})
for(const [name,edit]of [
 ['one reviewer cannot prefill the other',f=>f.reviews[0].findings.process.reviewers.push('codex')],
 ['missing 240 finding',f=>f.reviews[0].findings.cards[0].view_240=''],
 ['different candidates',f=>f.reviews[1].findings.candidate_manifest_sha256='d'.repeat(64)],
 ['duplicate provider',f=>f.reviews[1].provider='claude'],
 ['missing process item',f=>delete f.reviews[1].findings.process.items['CARD-COPY-04']],
 ['a failed process finding remains blocked',f=>f.reviews[0].findings.process.items['CARD-COPY-04'].status='blocked'],
 ['incompatible audience binding',f=>f.reviews[1].findings.process.audience={version:'different'}],
 ['one reviewer cannot turn the other finding into n_a',f=>f.reviews[1].findings.process.items['CARD-COPY-04'].status='n_a'],
 ['missing card inventory',f=>f.reviews[1].findings.cards=[]],
])test(name,()=>{const f=input();edit(f);assert.throws(()=>buildFridayCompanionHumanReceipts(f),/FRIDAY_HUMAN_/u)})
