import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import {matchRegime,currentContext} from './current-context.mjs'
import {loadInput} from './input.mjs'
const here=path.dirname(fileURLToPath(import.meta.url))
const spec=JSON.parse(fs.readFileSync(path.join(here,'spec.json')))
test('只配對事先定義的兩個技術標籤，pending與cash不得變miss',()=>{
  const r=(status,hit,vol='low')=>({status,hit,regime:{trend:'up',vol}})
  assert.deepEqual(matchRegime([r('settled',true),r('settled',false),r('pending',null),r('cash',null),r('unresolved',null),r('settled',true,'high')],{trend:'up',vol:'low'}),{known:true,n:5,settled:2,hits:1,hit_rate:0.5,pending:1,unresolved:1,cash:1})
  assert.equal(matchRegime([r('settled',true)],{trend:null,vol:'low'}).known,false)
})
test('真實截止日9/8與8/27訊號日不同，不輸出重啟後的假持倉',()=>{
  const input=loadInput(path.join(here,'data')),context=currentContext(input,spec)
  assert.equal(context.as_of_label,'2026-09-08(Tue)')
  assert.equal(context.last_scheduled_decision,'2026-08-27(Thu)')
  assert.deepEqual(context.regime,{trend:'up',vol:'low'})
  assert.deepEqual(context.scope,['tpex'])
  assert.ok(context.cells.every(c=>c.scope==='tpex'))
  assert.equal('selected_id' in context,false)
  assert.equal(context.six_chain_target_validated,false)
})
test('context必須驗規格；不能跳過契約、修改期間或假稱驗證完成',()=>{
  const input=loadInput(path.join(here,'data'))
  assert.throws(()=>currentContext(input),/SPEC_REQUIRED/)
  for(const change of [{primary_horizon_sessions:20},{signal_sessions:20},{user_target_validated:true}]) assert.throws(()=>currentContext(input,{...spec,...change}),/SPEC_ENGINE_MISMATCH/)
  assert.throws(()=>currentContext({...input,dates:[]},spec),/CONTEXT_CALENDAR_EMPTY/)
  assert.throws(()=>currentContext(input,{...spec,evaluation_start:'2023-01-01'}),/SPEC_EVALUATION_DATE_MISSING/)
})
