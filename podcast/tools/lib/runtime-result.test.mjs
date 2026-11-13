import test from 'node:test'
import assert from 'node:assert/strict'
import { isExpectedPostclosePending, isExpectedAuthorBusy, isExpectedLaneWait } from './runtime-result.mjs'
const target={episode:'ep64',date:'2026-10-16'}
const record={lane:'postclose',status:'COMMAND_FAILED',exit_code:1,started_at:'2026-10-16T07:10:00.100Z',finished_at:'2026-10-16T07:11:00Z'}
const witness={schema_version:'post-close-operational-witness/v1',episode:'auto',status:'PENDING_OFFICIAL_DATA',phase:'market-pack-collect',exit_code:1,started_at:'2026-10-16T07:10:00Z',updated_at:'2026-10-16T07:10:30Z'}
test('G15 retired lanes no longer get exit-4 wait exemptions; retained deadline still does',()=>{
  for(const lane of ['cards','mainline-preflight']) assert.equal(isExpectedLaneWait(lane,{exit_code:4}),false)
  assert.equal(isExpectedLaneWait('mainline-deadline',{exit_code:4}),true)
})
test('shared pending contract binds shell second-precision start, target/date, update span, status/phase/exit',()=>{
  assert.equal(isExpectedPostclosePending({record,witness,target}),true)
  for(const change of [{status:'TERMINAL_RECEIPT_FAILED'},{signal:'SIGTERM'},{exit_code:139},{finished_at:'bad'},{started_at:'2026-10-15T07:10:00Z'}])assert.equal(isExpectedPostclosePending({record:{...record,...change},witness,target}),false)
  for(const change of [{schema_version:'wrong'},{phase:'bad'},{exit_code:2},{episode:'ep65'},{air_date:'2026-10-17'},{updated_at:'2026-10-16T07:12:00Z'},{updated_at:'2026-10-16T07:09:00Z'},{started_at:'2026-10-16T07:09:59Z'}])assert.equal(isExpectedPostclosePending({record,witness:{...witness,...change},target}),false)
  assert.equal(isExpectedPostclosePending({record,witness,target,currentTarget:{...target,episode:'ep65'}}),false)
  assert.equal(isExpectedPostclosePending({record,witness,target:null}),false)
})
test('neither stdout enums nor stale evidence can suppress author crashes or terminal receipt failures',()=>{
  const r={lane:'author',status:'COMMAND_FAILED',diagnostic:'AUTHOR_WORKER_BUSY',exit_code:1,started_at:record.started_at,finished_at:record.finished_at}
  assert.equal(isExpectedAuthorBusy(r),false)
  const evidence={source:'native-worker-flock/v1',native_exit_code:75,lock:'data/author-jobs/worker.lock',device:1,inode:10,observed_at:'2026-10-16T07:10:30Z'}
  assert.equal(isExpectedAuthorBusy({...r,worker_lock_evidence:evidence}),true)
  for(const change of [{native_exit_code:1},{observed_at:'2026-10-16T07:00:00Z'},{inode:0},{source:'stdout'},{lock:'other.lock'}])assert.equal(isExpectedAuthorBusy({...r,worker_lock_evidence:{...evidence,...change}}),false)
  assert.equal(isExpectedLaneWait('author',{...r,status:'TERMINAL_RECEIPT_FAILED',worker_lock_evidence:evidence}),false)
  assert.equal(isExpectedLaneWait('postclose',{...record,diagnostic:'OFFICIAL_DATA_PENDING'}),false)
})
