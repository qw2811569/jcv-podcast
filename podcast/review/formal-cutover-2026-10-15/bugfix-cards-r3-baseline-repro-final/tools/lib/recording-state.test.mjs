import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyRecordingState } from './recording-state.mjs'
const base={episode:'ep64',entry:{status:'in_production',air_date:'2026-10-16'},now:new Date('2026-10-16T12:00:00Z')}
const completed={kind:'regular',value:{schema_version:'host-recording-completed/v1',episode:'ep64',air_date:'2026-10-16',source:'direct-user-message',owner_words:'已錄完',observed_at:'2026-10-16T10:00:00Z'}}
const binding={kind:'regular',value:{episode:'EP64',bound_at:'2026-10-16 18:00:00',audio:{rel:'ep64/a.wav',sha256:'a'.repeat(64),bytes:46,duration_seconds:null},targets:[]}}
const state=options=>classifyRecordingState({...base,...options}).state
test('existing host-completed authority and legacy binding schema preserve recorded facts; no READY output',()=>{
  assert.equal(state({completed}),'RECORDED_PROTECTED');assert.equal(state({binding}),'RECORDED_PROTECTED')
  assert.equal(state({}),'NOT_RECORDED')
  for(const status of ['published','recorded'])assert.equal(state({entry:{...base.entry,status}}),status==='published'?'PUBLISHED':'RECORDED_PROTECTED')
  assert.equal(state({entry:{...base.entry,status:'unknown'}}),'RECORDING_STATE_BLOCKED')
})
test('invalid markers do not become recording completion, including parseable empty objects, wrong identity, unsafe paths and future times',()=>{
  for(const marker of [{kind:'invalid'},{kind:'regular',value:{}},{kind:'regular',value:null}])assert.equal(state({binding:marker}),'RECORDING_STATE_BLOCKED')
  for(const change of [{episode:'ep65'},{source:'model'},{owner_words:''},{air_date:'2026-10-15'},{observed_at:'2026-10-17T00:00:00Z'}])assert.equal(state({completed:{kind:'regular',value:{...completed.value,...change}}}),'RECORDING_STATE_BLOCKED')
  for(const change of [{episode:64},{bound_at:'bad'},{bound_at:'2026-10-17 00:00:00'},{targets:[{}]},{audio:{...binding.value.audio,rel:'../ep65/a.wav'}},{post_record_adaptations:{}}])assert.equal(state({binding:{kind:'regular',value:{...binding.value,...change}}}),'RECORDING_STATE_BLOCKED')
  assert.equal(state({completed:{kind:'invalid'},binding}),'RECORDED_PROTECTED','a valid independent recording authority still protects the fact')
})
