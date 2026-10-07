import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {parseTestCounts,withVerificationStatus} from './verify-research.mjs'

test('verification cannot call an empty, failed or partly skipped suite passed',()=>{
  const good='# tests 3\n# pass 3\n# fail 0\n# skipped 0\n# cancelled 0\n'
  assert.deepEqual(parseTestCounts(good),{tested:3,passed:3,failed:0,skipped:0,cancelled:0})
  for(const invalid of ['',good.replace('# pass 3','# pass 2'),good.replace('# fail 0','# fail 1'),good.replace('# skipped 0','# skipped 1')])assert.throws(()=>parseTestCounts(invalid),/TEST_RECEIPT_INCOMPLETE_OR_FAILED/)
})
test('a failed rerun clears previous PASS before work and leaves an explicit invalid receipt',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'relay-verification-status-'))
  fs.mkdirSync(path.join(dir,'results'))
  const read=()=>JSON.parse(fs.readFileSync(path.join(dir,'results/verification-receipt.json')))
  try {
    withVerificationStatus(dir,()=>({tests:{passed:1}}))
    assert.equal(read().status,'PASS')
    assert.throws(()=>withVerificationStatus(dir,()=>{
      assert.equal(read().status,'RUNNING');assert.equal(read().valid,false)
      throw Error('FIXTURE_ORACLE_FAILED')
    }),/FIXTURE_ORACLE_FAILED/)
    assert.equal(read().status,'FAILED');assert.equal(read().valid,false)
    assert(read().previous_receipt_sha256)
  } finally {fs.rmSync(dir,{recursive:true,force:true})}
})
