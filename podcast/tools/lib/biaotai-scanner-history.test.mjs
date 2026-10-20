import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {createHistoryFixture,historicalBytes} from '../fixtures/ep62-history/index.mjs'
const SOURCE_ROOT=path.resolve(import.meta.dirname,'../..')
const sha=raw=>crypto.createHash('sha256').update(raw).digest('hex')
test('EP62 frozen formal source validation matches pre-R065 result without rewriting any history',t=>{
 const ROOT=createHistoryFixture(t)
 const files=['ep62/biaotai-scan.json','ep62/selection-first-pass.json','ep62/selection-preflight.json','ep62/selection-finalization.json','tools/biaotai-policy-ledger.jsonl']
 const before=files.map(p=>sha(fs.readFileSync(path.join(ROOT,p))))
 // Freeze the baseline revision: HEAD will eventually contain R065 itself.
 const original=historicalBytes('baseline/biaotai-formal-provenance.mjs').toString('utf8')
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'r065-source-baseline-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const modulePath=path.join(dir,'original.mjs'),hybrid=new URL('./hybrid-quadrant-selection.mjs',import.meta.url).href
 fs.writeFileSync(modulePath,original.replace("'./hybrid-quadrant-selection.mjs'",JSON.stringify(hybrid)))
 const registration=path.join(ROOT,'data/card-jobs/ep62/friday-reselections.jsonl')
 // The historical test uses preserved original card bytes once R066 is registered.
 const oldCard=fs.existsSync(registration)?JSON.parse(fs.readFileSync(registration)).original_files['ep62/下週族群風向/card-data.json']:'ep62/下週族群風向/card-data.json'
 const options={episodeDir:path.join(ROOT,'ep62'),cardDataPath:path.join(ROOT,oldCard),scannerPath:path.join(SOURCE_ROOT,'tools/scan_biaotai.py')}
 const inspect=(module,opts)=>{
  const code=`import(${JSON.stringify(module)}).then(m=>{try{const r=m.validateFormalScannerProvenance(${JSON.stringify(opts)});console.log(JSON.stringify({ok:true,sha:r.scanner_sha256,roster:r.finalized_roster}))}catch(e){console.log(JSON.stringify({ok:false,error:e.message}))}})`
  const r=spawnSync(process.execPath,['-e',code],{cwd:ROOT,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout)
 }
 const baseline=inspect(pathToFileURL(modulePath).href,{...options,scannerPath:path.join(ROOT,'data/scanner-sources/scan_biaotai-pre-r065.py')})
 const current=inspect(new URL('./biaotai-formal-provenance.mjs',import.meta.url).href,options)
 assert.deepEqual(current,baseline)
 if(!current.ok)assert.doesNotMatch(current.error,/current scan_biaotai|archived R6 scanner/)
 assert.deepEqual(files.map(p=>sha(fs.readFileSync(path.join(ROOT,p)))),before)
})
