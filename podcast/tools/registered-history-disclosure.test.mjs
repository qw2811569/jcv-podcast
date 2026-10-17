import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import {deriveQ4Disclosure} from './lib/biaotai-disclosure.mjs'
import {RECORDED_FINALIZATION_GAPS} from './lib/finalization-gap.mjs'
const native=path.resolve(import.meta.dirname,'..')
const approved=RECORDED_FINALIZATION_GAPS.ep60
const dir=path.posix.dirname(approved.card_source)
const refs=['ep60/published-calls.json','ep60/finalization-gap-acceptance.json',`${dir}/card-data.json`,approved.card_source,...Object.keys(approved.png_sha256).map(name=>`${dir}/${name}`),'ep62/verdicts.computed.json']
function fixture(){const root=fs.mkdtempSync(path.join(os.tmpdir(),'registered-history-'));for(const ref of refs){fs.mkdirSync(path.dirname(path.join(root,ref)),{recursive:true});fs.copyFileSync(path.join(native,ref),path.join(root,ref))}return root}
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
test('exact EP60 registration becomes visible on registered_as_of; issued_at and all original bytes remain unchanged',()=>{
 const root=fixture()
 try{
  const before=Object.fromEntries(refs.map(ref=>[ref,hash(path.join(root,ref))]))
  assert.throws(()=>deriveQ4Disclosure(root,{asOf:'2026-10-08',beforeEpisode:'EP62'}),/找不到 issued_at/u)
  const value=deriveQ4Disclosure(root,{asOf:'2026-10-09',beforeEpisode:'EP62'})
  assert.equal(value.historical_record.published_count,2)
  assert.equal(value.historical_record.opened_count,2)
  assert.deepEqual(value.opened_pairs[0].calls.map(r=>r.call_id),['EP60-6223','EP60-6278'])
  assert.equal(value.record_source.registration_evidence[0].registered_as_of,'2026-10-09')
  assert.match(value.record_source.registration_evidence[0].basis,/not publication time/u)
  assert.equal(JSON.parse(fs.readFileSync(path.join(root,'ep60/published-calls.json'))).issued_at,null)
  assert.deepEqual(Object.fromEntries(refs.map(ref=>[ref,hash(path.join(root,ref))])),before)
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})
for(const ref of refs.filter(ref=>ref!=='ep62/verdicts.computed.json'))test(`EP60 registration rejects changed exact source ${ref}`,()=>{
 const root=fixture()
 try{
  fs.appendFileSync(path.join(root,ref),'\n')
  assert.throws(()=>deriveQ4Disclosure(root,{asOf:'2026-10-09',beforeEpisode:'EP62'}),/registered_as_of EP60/u)
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})
test('another null issued_at does not inherit the EP60 registration exception',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'unapproved-registration-'))
 try{
  fs.mkdirSync(path.join(root,'ep58'))
  fs.writeFileSync(path.join(root,'ep58/published-calls.json'),JSON.stringify({episode:'EP58',issued_at:null,window:{start:'2026-09-28',end:'2026-10-02'},calls:[]}))
  assert.throws(()=>deriveQ4Disclosure(root,{asOf:'2026-10-09',beforeEpisode:'EP62'}),/issued_at 不是/u)
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})
