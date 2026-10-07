import test from 'node:test'
import assert from 'node:assert/strict'
import {assertContract} from './contract.mjs'
const s={study_id:'official-industry-relay-baseline-v1',checkpoint_step_sessions:20,signal_sessions:60,primary_horizon_sessions:60,diagnostic_horizon_sessions:20,user_target_validated:false,start_date:'2023-01-03',end_date:'2023-01-04',evaluation_start:'2023-01-03'}
test('修改spec不能靜默沿用原引擎或把未驗證標已驗證',()=>{
  assert.doesNotThrow(()=>assertContract(s,{dates:['2023-01-03','2023-01-04']}))
  for(const [key,value] of Object.entries({checkpoint_step_sessions:10,signal_sessions:30,primary_horizon_sessions:20,diagnostic_horizon_sessions:60,user_target_validated:true,study_id:'different-study'})) assert.throws(()=>assertContract({...s,[key]:value}),/SPEC_ENGINE_MISMATCH/)
  assert.throws(()=>assertContract(s,{dates:['2022-01-03','2023-01-04']}),/SPEC_SOURCE_DATE_MISMATCH/)
  assert.throws(()=>assertContract({...s,evaluation_start:'2023-01-05'},{dates:['2023-01-03','2023-01-04']}),/SPEC_EVALUATION_DATE_MISSING/)
})
