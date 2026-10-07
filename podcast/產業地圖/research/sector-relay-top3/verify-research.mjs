#!/usr/bin/env node
// One local replay and verification entry. No collector, credentials or deployment steps.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {verifyOfficialArtifacts} from './verify-official-artifacts.mjs'

const here=path.dirname(fileURLToPath(import.meta.url))
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
export function parseTestCounts(tap) {
  const field=name=>Number(tap.match(new RegExp(`^# ${name} (\\d+)$`,'m'))?.[1]??NaN)
  const tested=field('tests'),passed=field('pass'),failed=field('fail'),skipped=field('skipped'),cancelled=field('cancelled')
  if(!Number.isInteger(tested)||tested<1||passed!==tested||failed!==0||skipped!==0||cancelled!==0)throw Error('TEST_RECEIPT_INCOMPLETE_OR_FAILED')
  return {tested,passed,failed,skipped,cancelled}
}
function executeVerification({directory=here}={}) {
  const digest=file=>hash(fs.readFileSync(path.join(directory,file)))
  const sourceFiles=fs.readdirSync(directory).filter(f=>/\.(mjs|md|json|sha256)$/.test(f)).sort()
  const sourceManifests=['data/manifest.json','data/stock-snapshots-manifest.json','data/fundamentals/manifest.json','data/fundamentals/grain-check.json','data/batch-check/receipt.json']
  const before=Object.fromEntries([...sourceFiles,...sourceManifests].map(f=>[f,digest(f)]))
  const commands=[]
  const run=args=>{
    console.log(`[verify] ${args.join(' ')}`)
    const output=execFileSync(process.execPath,args,{cwd:directory,encoding:'utf8',maxBuffer:8*1024*1024,timeout:120000})
    commands.push({args,exit_code:0,stdout_sha256:hash(output)})
    return output
  }
  for(const file of ['run.mjs','current-context.mjs','six-chain-run.mjs','fundamental-context.mjs'])run([file])
  const tests=parseTestCounts(run(['--test','--test-reporter=tap',...sourceFiles.filter(f=>f.endsWith('.test.mjs'))]))
  const baselineOutput=run(['independent-check.mjs'])
  const baseline=JSON.parse(baselineOutput.slice(0,baselineOutput.indexOf('\n}\n')+2))
  if(baseline.result!=='PASS-TPEx-60D-MATH-ONLY'||baseline.primary_rows_checked!==90||baseline.context_cells_checked!==24)throw Error('BASELINE_ORACLE_INCOMPLETE')
  const officialArtifacts=verifyOfficialArtifacts({directory})
  const oracle=JSON.parse(run(['six-chain-independent-check.mjs']))
  const expected={basket_rows_verified:360,selection_rows_verified:90,selection_outcomes_verified:180,selection_views_verified:12,
    fundamental_packets_verified:44,company_date_features_verified:1518,historical_contexts_verified:180,current_contexts_verified:4,matching_cells_verified:16}
  if(oracle.status!=='PASS'||Object.entries(expected).some(([key,value])=>oracle[key]!==value))throw Error('RAW_ORACLE_INCOMPLETE')
  for(const [file,expected]of Object.entries(before))if(digest(file)!==expected)throw Error(`SOURCE_CHANGED_DURING_VERIFICATION ${file}`)
  const outputs=fs.readdirSync(path.join(directory,'results')).filter(f=>/^(official-|current-context\.|six-chain-|fundamental-context\.)/.test(f)&&!f.includes('independent')).map(f=>`results/${f}`)
  const files=[...sourceFiles,...outputs,...sourceManifests]
  const checkedDate=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Taipei'})
  const checkedWeekday=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',weekday:'short'}).format(new Date())
  const receipt={schema_version:2,verified_at:new Date().toISOString(),checked_on:`${checkedDate}(${checkedWeekday})`,
    user_objective_completed:false,six_chain_full_market_validated:false,semantic_gain_validated:false,
    tpex_baseline_reproduced:true,exploratory_restated_comparison_reproduced:true,lagged_financial_context_reproduced:true,
    primary_horizon_sessions:60,diagnostic_horizon_sessions:20,tests,commands,official_stored_consumer:officialArtifacts,
    independent_checks:{tpex_primary_rows:baseline.primary_rows_checked,tpex_source_positions:baseline.normalized_positions_checked,tpex_context_cells:baseline.context_cells_checked,
      basket_rows:oracle.basket_rows_verified,selection_rows:oracle.selection_rows_verified,
      selection_outcomes:oracle.selection_outcomes_verified,selection_views:oracle.selection_views_verified,company_date_features:oracle.company_date_features_verified,
      financial_matching_cells:oracle.matching_cells_verified},
    open_gaps:['Comparable historical fine-industry membership and original publication vintages','Two course chains lack comparable Taiwan baskets','Historical semantic decisions and original market expectations','Too few similar nonoverlap cases; current AI valuation blocked'],
    artifacts:Object.fromEntries(files.map(file=>[file,{sha256:digest(file),bytes:fs.statSync(path.join(directory,file)).size}]))}
  return receipt
}
export function withVerificationStatus(directory,work) {
  const file=path.join(directory,'results/verification-receipt.json')
  const started_at=new Date().toISOString()
  const previous_receipt_sha256=fs.existsSync(file)?hash(fs.readFileSync(file)):null
  const write=value=>fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n')
  write({status:'RUNNING',valid:false,started_at,previous_receipt_sha256})
  try {
    const result={...work(),status:'PASS',valid:true,started_at,previous_receipt_sha256}
    write(result)
    return result
  } catch(error) {
    write({status:'FAILED',valid:false,started_at,failed_at:new Date().toISOString(),previous_receipt_sha256,
      error:String(error.message).slice(0,1500),user_objective_completed:false})
    throw error
  }
}
export function verify({directory=here}={}) {
  const result=withVerificationStatus(directory,()=>executeVerification({directory}))
  console.log(JSON.stringify({verification:'PASS',tests:result.tests.passed,basket_rows:360,financial_matching_cells:16,user_target_validated:false}))
  return result
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))verify()
