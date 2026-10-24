import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readClosureBundle } from '../../../tools/lib/closure-witness.mjs'
import { confirmedDualMarketClosure } from '../../../tools/lib/market-closure.mjs'
import { loadCheckpointCalendar, normalizeCheckpointDocument } from '../../../tools/lib/trading-checkpoint.mjs'
import { resolveResearchMainlineExecutionWindow } from '../../../tools/lib/research-mainline-strategy.mjs'
const out=path.dirname(fileURLToPath(import.meta.url))
const podcast=path.resolve(out,'../../..')
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
fs.mkdirSync(path.join(out,'tmp'),{recursive:true})
const scratch=fs.mkdtempSync(path.join(out,'tmp/c02-'))
const relative=path.relative(podcast,scratch)
const source=fs.readFileSync(path.join(podcast,'tools/lib/closure-witness.test.mjs'),'utf8')
const setup=source.slice(source.indexOf('function fixture(root) {'),source.indexOf('\nfunction saveManifest('))
const fixture=new Function('fs','path','repo','sha','auditPath',setup+'\nreturn fixture;')(fs,path,podcast,sha,path.join(podcast,'review/system-completion-2026-10-23/cloud/closure-authority-audit.json'))
const rows=[]
const record=(id,value)=>{const row={id,...value};rows.push(row);console.log(JSON.stringify(row))}
try {
 const {manifest}=fixture(scratch)
 for(const descriptor of manifest.sources){descriptor.raw_path=`${relative}/${descriptor.raw_path}`;descriptor.text_path=`${relative}/${descriptor.text_path}`}
 manifest.annual.path=`${relative}/${manifest.annual.path}`
 const raw=Buffer.from(JSON.stringify(manifest));fs.writeFileSync(path.join(scratch,'manifest.json'),raw)
 const argv=[path.join(podcast,'tools/prepare-research-mainline-calendar.mjs'),'--closure-manifest',`${relative}/manifest.json`,'--expected-sha256',sha(raw),'--bundle-root',`${relative}/bundles`]
 const produced=spawnSync(process.execPath,argv,{cwd:podcast,encoding:'utf8',timeout:20000})
 fs.writeFileSync(path.join(out,'producer.stdout'),produced.stdout??'');fs.writeFileSync(path.join(out,'producer.stderr'),produced.stderr??'')
 fs.writeFileSync(path.join(out,'producer.json'),JSON.stringify({argv:[process.execPath,...argv],cwd:podcast,exit:produced.status,stdout_sha256:sha(produced.stdout??''),stderr_sha256:sha(produced.stderr??''),writes_under:scratch},null,2)+'\n')
 assert.equal(produced.status,0,produced.stderr)
 const appended=JSON.parse(produced.stdout)
 const snapshot=readClosureBundle({root:podcast,bundlePath:appended.path,expectedGeneration:appended.generation})
 record('C02-POS-01-real-CLI-producer-read-adapter',{status:'PASS',producer_exit:produced.status,generation:appended.generation,adapter:confirmedDualMarketClosure('2026-10-23',snapshot),immutable:Object.isFrozen(snapshot)&&Object.isFrozen(snapshot.sources[0])})
 // Real checkpoint consumer, using the original annual raw, unchanged. This is a
 // normalizer-level proof, not a full audience schema/publish or mainline issue.
 const epDir=path.join(scratch,'ep66');fs.mkdirSync(epDir)
 fs.copyFileSync(path.join(scratch,'sources/annual.json'),path.join(epDir,'research-mainline-trading-calendar-2026-10-23.json'))
 const context={podcastDir:scratch,episodeArg:'ep66',airDate:'2026-10-23'}
 const annual=loadCheckpointCalendar(context)
 let normalized=null,checkpointError=null
 try {normalized=normalizeCheckpointDocument(Buffer.from(JSON.stringify({next_public_checkpoint:'2026-10-23(Fri) 台股收盤觀察外資買賣超'})),{...context,kind:'audience'})} catch(e){checkpointError=e.message}
 const staticClosure=confirmedDualMarketClosure('2026-10-23')
 record('C02-PIN-01-real-checkpoint-consumer-closure-conflict',{status:checkpointError?'PASS_EXPECTED_BLOCK':'COUNTEREXAMPLE',expected:'已知雙市場全日休市時交易觀察需BLOCK或CONTRACT_AUTHORITY_REQUIRED，不得僅年度CALENDAR放行',actual:{accepted:normalized!==null,error:checkpointError,calendar_ref:annual.ref,closure_adapter:staticClosure,verified_source_generation:appended.generation,normalizer_generation:normalized?.provenance?.calendar?.generation??null},proof_layer:'actual normalizer and loadCheckpointCalendar; not complete audience gate or formal authority'})
 let execution=null,executionError=null
 try {execution=resolveResearchMainlineExecutionWindow({selectionDate:'2026-10-16',entryTiming:'FIRST_TRADING_DAY_OPEN',exitRule:'LAST_TWSE_TRADING_DAY_OF_WEEK_CLOSE',calendar:annual.calendar})} catch(e){executionError={message:e.message,code:e.code}}
 const unsafe=execution?.exit_date==='2026-10-23'
 record('C02-PIN-02-real-mainline-window-consumer-closure-conflict',{status:unsafe?'COUNTEREXAMPLE':'PASS_EXPECTED_BLOCK_OR_EFFECTIVE_DAY',expected:'已知10/23雙市場休市時，前向新authority應以10/22出場或CONTRACT_AUTHORITY_REQUIRED；不改既有v3 annual policy raw',actual:{execution,error:executionError,calendar_ref:annual.ref,closure_adapter:staticClosure,verified_source_generation:appended.generation},proof_layer:'actual execution resolver called by inspectResearchMainlineJob; not full issuance or formal adoption'})
 fs.appendFileSync(path.join(podcast,snapshot.sources[0].raw_path),'OWN_SCRATCH_FOREIGN_DRIFT')
 let rereadError=null;try{readClosureBundle({root:podcast,bundlePath:appended.path,expectedGeneration:appended.generation})}catch(e){rereadError=e.message}
 assert.match(rereadError??'',/SOURCE_RAW_HASH_OR_SIZE_MISMATCH/)
 let reused=null,reusedError=null;try{reused=confirmedDualMarketClosure('2026-10-23',snapshot)}catch(e){reusedError=e.message}
 record('C02-FENCE-01-stale-brand-after-raw-drift',{status:reused?'COUNTEREXAMPLE':'PASS_EXPECTED_BLOCK',expected:'boundary消費前fresh重驗generation及原件；raw drift後不得只憑原branded snapshot接受',actual:{fresh_reader_error:rereadError,reused_adapter:reused,reused_adapter_error:reusedError},proof_layer:'true reader→adapter reuse boundary; not a claim that every production writer already reaches this opt-in path'})
 const count={positive:rows.filter(r=>r.status==='PASS').length,counterexamples:rows.filter(r=>r.status==='COUNTEREXAMPLE').length,setup_failures:0}
 console.log(JSON.stringify({summary:count,node:process.version,source_mutations:0,external_operations:0,scratch_removed:true}))
 process.exitCode=count.counterexamples?1:0
} catch(e){console.error(e.stack);console.log(JSON.stringify({summary:{setup_failures:1},error:e.message}));process.exitCode=2}
finally{fs.rmSync(scratch,{recursive:true,force:true});fs.rmdirSync(path.join(out,'tmp'))}
