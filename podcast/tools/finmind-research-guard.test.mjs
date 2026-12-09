// Parent owns the HTTP receiver. Child transports can reach only that receiver.
// Private legacy send functions are exported from temporary source copies, with
// only their unrelated report-writing CLI tail removed. Their bodies stay exact.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { RECORDING_WEEKDAYS } from './lib/finmind-research-guard.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const research = 'podcast/產業地圖/research'
const entries = {
  monthly: `${research}/monthly-revenue-cohort/run.mjs`,
  relay: `${research}/sector-relay-top3/collect.mjs`,
  stock: `${research}/sector-relay-top3/stock-snapshots.mjs`,
  fundamental: `${research}/sector-relay-top3/fundamental-snapshots.mjs`,
  batch: `${research}/sector-relay-top3/check-snapshot-batch.mjs`,
  ep37: 'podcast/ep37/collect-post-close-data.mjs',
  ep39: 'podcast/ep39/collect-weekly-scorecard-data.mjs',
  ep58: 'podcast/ep58/每週台股大小事/fetch-sources.mjs',
  r066: 'podcast/tools/prepare-ep62-reselection.mjs',
  abf: 'podcast/tools/collect-abf-valuation.mjs',
  analyze: 'podcast/tools/analyze-pre-spike-chips.py',
  recompute: 'podcast/weekly-scorecard-2026-06-23/recompute-verify.py',
}
const ordinary = '2026-10-19T04:00:00Z' // Mon 12:00 Taipei
const skillScripts = 'podcast/skills/research-reports/common/scripts'
const skillFiles = ['tw_data.py', 'env_check.py'].map(f => `${skillScripts}/${f}`)
const approvedRelaySha = '6fa2de3df2540d11e5e033e374e65e7ab139bdca10674bb5e30dc9348af5bbe9'
const beforeSunday = '2026-10-17T15:59:59Z'
const sundayStart = '2026-10-17T16:00:00Z'
const sundayLast = '2026-10-17T22:59:59.999Z'
const sundayEnd = '2026-10-17T23:00:00Z'
const recording = '2026-10-21T04:00:00Z' // Wed, absent from the fixture registry
const registry = { schema_version: 1, active_episode: 'ep1', episodes: { ep1: { episode: 1, air_date: '2026-10-24' } } }
let temp, project, clock, registryFile, server, receiver, attempts, behavior, lastEnv
const write = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, value) }
const copy = relative => {
  const target = path.join(project, relative)
  if (fs.existsSync(target)) return
  const source = fs.readFileSync(path.join(root, relative), 'utf8')
  write(target, source)
  for (const match of source.matchAll(/(?:from\s*|import\s*)['"](\.[^'"]+)['"]/gu)) {
    const dependency = path.posix.normalize(path.posix.join(path.posix.dirname(relative), match[1]))
    if (fs.existsSync(path.join(root, dependency)) && fs.statSync(path.join(root, dependency)).isFile()) copy(dependency)
  }
}
function instrument(relative, marker, exports) {
  const file = path.join(project, relative), source = fs.readFileSync(file, 'utf8')
  assert(source.includes(marker), `instrumentation marker: ${relative}`)
  write(file, source.slice(0, source.indexOf(marker)) + `\nexport { ${exports} }\n`)
}
before(async () => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'p3-research-guard-'))
  project = path.join(temp, 'project'); clock = path.join(temp, 'clock')
  registryFile = path.join(project, 'podcast/episode-registry.json')
  for (const relative of Object.values(entries)) copy(relative)
  for (const file of [...skillFiles, `${skillScripts}/market_transport.py`]) if (fs.existsSync(path.join(root, file))) copy(file)
  copy('podcast/tools/preflight-new-call.mjs')
  const workspace = path.join(temp, 'external-workspace')
  const snapshot = path.join(root, 'podcast/tools/fixtures/finmind-workspace')
  const pins = JSON.parse(fs.readFileSync(path.join(snapshot, 'source-pins.json'), 'utf8'))
  for (const entry of pins.files) {
    const bytes = fs.readFileSync(path.join(snapshot, entry.path))
    assert.equal(bytes.length, entry.bytes)
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), entry.sha256)
  }
  fs.cpSync(snapshot, workspace, { recursive: true })
  write(path.join(project, '.podcast-local.json'), JSON.stringify({ workspaceRoot: workspace }))
  write(path.join(project, entries.abf), fs.readFileSync(path.join(project, entries.abf), 'utf8') + '\nexport { loadDataset }\n')
  copy('podcast/tools/lib/finmind_research_guard.py')
  copy('podcast/tools/finmind-research-gate.mjs')
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(project, 'node_modules'), 'dir')
  // Only fixtures/source copies are written; no real podcast data/review output.
  instrument(entries.monthly, 'main().catch(', 'fetchFinMind')
  const monthly = path.join(project, entries.monthly)
  write(monthly, fs.readFileSync(monthly, 'utf8').replace("const workspaceRoot = path.resolve(here, '../../../../../..')", `const workspaceRoot = ${JSON.stringify(project)}`))
  copy(`${research}/monthly-revenue-cohort/spec.json`)
  instrument(entries.ep37, 'const [fmt, miStart', 'json')
  instrument(entries.ep39, 'const universeMarkdown =', 'finmind')
  instrument(entries.ep58, 'fs.mkdirSync(outDir', 'plainFetch')
  write(path.join(project, entries.stock), fs.readFileSync(path.join(project, entries.stock), 'utf8') + '\nexport {requestSnapshot}\n')
  const batchSource = fs.readFileSync(path.join(project, entries.batch), 'utf8')
  // Execute the whole unchanged batch body, with synthetic sparse snapshot input.
  write(path.join(project, entries.batch), batchSource)
  const production = fs.readFileSync(path.join(root, 'podcast/tools/collect-weekly-scorecard.mjs'), 'utf8')
  const maintenanceImport = production.split('\n').find(line => line.startsWith('import ') && line.includes('finmind-maintenance.mjs'))
  write(path.join(project, 'podcast/tools/production-scorecard.mjs'), [maintenanceImport,
    production.slice(production.indexOf('async function finmind('), production.indexOf('// 官方原件要')),
    'export {finmind}',].join('\n'))
  write(path.join(temp, 'preload.mjs'), `
import fs from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'
const read=fs.readFileSync.bind(fs)
fs.readFileSync=(file,...args)=>String(file)==='/proc/uptime'?String((Date.now()-Date.parse('2026-01-01T00:00:00Z'))/1000)+' 0':String(file)==='/proc/sys/kernel/random/boot_id'&&process.platform==='darwin'?'fixture-boot':read(file,...args)
if(process.platform==='darwin'){
 const cp=process.getBuiltinModule('node:child_process'),spawn=cp.spawn
 cp.spawn=(file,...args)=>spawn(file==='/usr/bin/flock'?'flock':file,...args)
 syncBuiltinESMExports()
}
https.request=(input,options,callback)=>{
 const req=http.request(process.env.RECEIVER+new URL(input).pathname+new URL(input).search,{...options,headers:{...options.headers,'x-test-original-url':String(input)}},callback)
 if(process.env.CROSS_ON_SOCKET)req.once('socket',()=>fs.writeFileSync(process.env.CLOCK_FILE,process.env.CROSS_ON_SOCKET))
 return req
}
const RealDate=Date
const now=()=>RealDate.parse(fs.readFileSync(process.env.CLOCK_FILE,'utf8'))
globalThis.Date=class extends RealDate {constructor(...args){super(...(args.length?args:[now()]))}static now(){return now()}}
const transport=globalThis.fetch
globalThis.fetch=(input,init={})=>{
  const original=new URL(input)
  if(process.env.CROSS_ON_SOCKET)fs.writeFileSync(process.env.CLOCK_FILE,process.env.CROSS_ON_SOCKET)
  return transport(process.env.RECEIVER+original.pathname+original.search,{...init,headers:{...init.headers,'x-test-original-url':String(original)}})
}
`)
  write(path.join(project, 'python-child.py'), `
import sys, os, json, importlib.util, http.client, time, runpy, types
from pathlib import Path
from datetime import datetime
sys.path.insert(0, str(Path(os.environ['PROJECT'])/'podcast/tools'))
from lib import finmind_research_guard as guard
class Clock(datetime):
    @classmethod
    def now(cls, tz=None):
        return datetime.fromisoformat(Path(os.environ['CLOCK_FILE']).read_text().replace('Z','+00:00')).astimezone(tz)
guard.datetime=Clock
time.sleep=lambda _:None
class LocalHTTPS(http.client.HTTPConnection):
    def __init__(self, host, **kwargs):
        super().__init__('127.0.0.1', int(os.environ['RECEIVER_PORT']), timeout=10)
http.client.HTTPSConnection=LocalHTTPS
name=sys.argv[1]
try:
    if name=='analyze':
        spec=importlib.util.spec_from_file_location('study',Path(os.environ['PROJECT'])/${JSON.stringify(entries.analyze)})
        study=importlib.util.module_from_spec(spec);sys.modules['study']=study;spec.loader.exec_module(study)
        cache=Path(os.environ['PROJECT'])/'cache-python'
        if os.environ.get('CACHE'):
            p=cache/'TaiwanStockPriceAdj'/f'2330-{study.FINMIND_QUERY_START}-to-{study.FINMIND_QUERY_END}.json'
            p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps({'status':200,'data':[]}))
        study.finmind_fetch('TEST_ONLY','TaiwanStockPriceAdj','2330',cache,False)
    elif name=='recompute':
        source=(Path(os.environ['PROJECT'])/${JSON.stringify(entries.recompute)}).read_text()
        # Keep q and its transport exact; replace the token-file read and report tail only.
        source=source[:source.index('# (代碼')]
        begin=source.index('with open(');end=source.index('def q(')
        source=source[:begin]+"tok='TEST_ONLY'\\n"+source[end:]
        scope={'__file__':str(Path(os.environ['PROJECT'])/${JSON.stringify(entries.recompute)})}
        exec(compile(source,str(Path(os.environ['PROJECT'])/'podcast/weekly-scorecard-2026-06-23/recompute-verify.py'),'exec'),scope);scope['q']('2330')
    elif name.startswith('skill-'):
        scripts=Path(os.environ['PROJECT'])/${JSON.stringify(skillScripts)}
        sys.path.insert(0,str(scripts))
        root=Path(os.environ['PROJECT'])/'skill-output'
        if name=='skill-probe':
            sys.modules['render']=types.SimpleNamespace(import_playwright=lambda:False)
            sys.argv=[str(scripts/'env_check.py')]
            runpy.run_path(sys.argv[0],run_name='__main__')
        else:
            args=['snapshot','2330','--start','2026-01-01','--asof','2026-01-02'] if name=='skill-snapshot' else ['fetch','TaiwanStockInfo','2330']
            sys.argv=[str(scripts/'tw_data.py'),*args,'--out',str(root)]
            runpy.run_path(sys.argv[0],run_name='__main__')
    elif name=='redirect':
        guard.research_urlopen('https://api.finmindtrade.com/api/v4/data?redirect=1')
    elif name=='guard':
        guard.research_urlopen('https://API.FINMINDTRADE.COM./api/v4/data')
    print('ALLOWED')
except guard.ResearchFinMindBlockedError as e:
    print(str(e),file=sys.stderr);sys.exit(42)
`)
  write(path.join(temp, 'node-child.mjs'), `
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import {pathToFileURL} from 'node:url'
const project=process.env.PROJECT,name=process.argv[2]
const load=rel=>import(pathToFileURL(path.join(project,rel)))
const url='https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPriceAdj'
try {
 const files=${JSON.stringify(entries)}
 if(name==='monthly') {const m=await load(files[name]);await m.fetchFinMind({dataset:'TaiwanStockPriceAdj',data_id:'2330',start_date:'2026-01-01',end_date:'2026-01-02'})}
 else if(name==='relay') {const m=await load(files[name]);await m.getPacket(path.join(project,'relay.gz'),url)}
 else if(name==='stock-cache' || name==='stock-batch') {
  const m=await load(files.stock),calendar=['2026-01-01','2026-01-02'],plan={dates:calendar,cutoff:calendar[1],spec_sha256:'s',calendar_sha256:'c'}
  const options={plan,calendar,dates:name==='stock-cache'?[calendar[0]]:calendar,output:path.join(project,'stock-output'),token:'TEST_ONLY',pause:async()=>{}}
  await m.collectSnapshots(options)
  if(name==='stock-cache'){fs.writeFileSync(process.env.CLOCK_FILE,${JSON.stringify(recording)});fs.writeFileSync(path.join(project,'podcast/episode-registry.json'),'{');await m.collectSnapshots(options)}
 }
 else if(name==='fundamental-cache' || name==='fundamental-batch') {
  const m=await load(files.fundamental),jobs=[{dataset:'TaiwanStockPER',stock_id:'2330'},{dataset:'TaiwanStockPER',stock_id:'2317'}]
  const options={plan:{jobs:name==='fundamental-cache'?[jobs[0]]:jobs},output:path.join(project,'fund-output'),token:'TEST_ONLY',pause:async()=>{}}
  await m.collectFundamentals(options)
  if(name==='fundamental-cache'){fs.writeFileSync(process.env.CLOCK_FILE,${JSON.stringify(recording)});fs.writeFileSync(path.join(project,'podcast/episode-registry.json'),'{');await m.collectFundamentals(options)}
 }
 else if(name==='stock') {const m=await load(files[name]);await m.requestSnapshot('2026-01-01','TEST_ONLY',fetch,100000)}
 else if(name==='fundamental') {const m=await load(files[name]);await m.requestPacket({dataset:'TaiwanStockPER',stock_id:'2330'},'TEST_ONLY')}
 else if(name==='ep37') {const m=await load(files[name]);await m.json(url)}
 else if(name==='ep39') {const m=await load(files[name]);await m.finmind('TaiwanStockPrice','2330','2026-01-01','2026-01-02','TEST_ONLY')}
 else if(name==='ep58') {const m=await load(files[name]);await m.plainFetch({finmind:['2330','2383','1519'],url})}
 else if(name==='r066' || name==='r066-cache' || name==='r066-reject') {
  const m=await load(files.r066),scan={metadata:{episode:62,market_as_of_date:'2026-10-08'},selection_preflight:{end_date_exclusive:'2026-10-09',source_evidence:{contract_version:'selected-prefix-source-evidence-v1',external_keys:['finmind:TaiwanStockPrice:0050'],request_descriptors:{'finmind:TaiwanStockPrice:0050':{dataset:'TaiwanStockPrice',data_id:'0050',start_date:'2025-10-08',end_date:'2026-10-09'}},response_records:{'finmind:TaiwanStockPrice:0050':{kind:'http_response',http_status:200,raw_body:'{"data":[]}'}}}},evidence:['6488','4763','4915'].map(stock_id=>({stock_id})),quadrant_34_raw_rankings:{flow_out:[{stock_id:'6488',original_rank:1,public_eligibility:'eligible'}],divergence:[{stock_id:'4763',original_rank:1,public_eligibility:'eligible'},{stock_id:'4915',original_rank:2,public_eligibility:'eligible'}]}}
  if(name==='r066-cache') {
   const source=scan.selection_preflight.source_evidence
   for(const id of ['6488','4763','4915']){const key='finmind:TaiwanStockPrice:'+id;source.request_descriptors[key]={...source.request_descriptors['finmind:TaiwanStockPrice:0050'],data_id:id};source.response_records[key]={kind:'http_response',http_status:200,ok:true,raw_body:'{"data":[]}'}}
   source.external_keys=Object.keys(source.response_records).sort()
  }
  await m.supplementR066PreflightSources({podcastDir:path.join(project,'r066-output'),scan,token:'TEST_ONLY'})
 }
 else if(name==='batch' || name==='batch-cache') {
  const dir=path.join(project,path.dirname(files.batch),'data');fs.mkdirSync(dir,{recursive:true})
  const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
  const bytes=Buffer.from(JSON.stringify({status:200,data:['2330','2383','1519'].map(stock_id=>({stock_id,date:'2026-01-01',close:100}))})),gz=zlib.gzipSync(bytes)
  fs.writeFileSync(path.join(dir,'snapshot.gz'),gz)
  fs.writeFileSync(path.join(dir,'stock-snapshots-manifest.json'),JSON.stringify({complete:true,records:Array.from({length:93},()=>({date:'2026-01-01',file:'snapshot.gz',sha256_raw:hash(bytes),sha256_gzip:hash(gz),fetched_at:'2026-01-01T00:00:00Z'}))}))
  process.argv.push('--collect');await load(files.batch)
  if(name==='batch-cache'){fs.writeFileSync(process.env.CLOCK_FILE,${JSON.stringify(recording)});fs.writeFileSync(path.join(project,'podcast/episode-registry.json'),'{');await import(pathToFileURL(path.join(project,files.batch)).href+'?cache')}

 }
 else if(name==='production-preflight') {const m=await load('podcast/tools/preflight-new-call.mjs');console.log((await m.createFinMindEvaluator({token:'TEST_ONLY',asOfDate:'2026-01-01',endDateExclusive:'2026-01-02',sourceHashes:{},requestHashes:{}})('2330')).status)}
 else if(name==='production-scorecard') {const m=await load('podcast/tools/production-scorecard.mjs');await m.finmind('TaiwanStockPrice','2330','2026-01-01','2026-01-02','TEST_ONLY')}
 else if(name==='official') {const m=await load(files.relay);await m.getPacket(path.join(project,'official.gz'),'https://www.twse.com.tw/data')}
 else if(name==='redirect') {const m=await load('podcast/tools/lib/finmind-research-guard.mjs');await m.researchFetch('https://www.twse.com.tw/redirect',{redirect:'follow'})}
 else if(name==='abf') {const m=await load(files.abf);const raw=path.join(project,'abf-output');fs.mkdirSync(raw,{recursive:true});if(process.env.CACHE)fs.writeFileSync(path.join(raw,'price-2330-2026-01-02.json'),JSON.stringify([{date:'2026-01-01',stock_id:'2330',close:100}]));await m.loadDataset('price','2330','2026-01-01','2026-01-02',raw)}
 else if(name==='guard') {const m=await load('podcast/tools/lib/finmind-research-guard.mjs');await m.researchFetch('https://API.FINMINDTRADE.COM./api/v4/data')}
 console.log('ALLOWED')
} catch(error) {console.error(error.stack);process.exitCode=error.code==='RESEARCH_FINMIND_BLOCKED'?42:1}
`)
  server = http.createServer((req, res) => {
    const original = req.headers['x-test-original-url'] ?? req.url
    attempts.push({ original, path: req.url, clock: fs.readFileSync(clock, 'utf8') })
    if (behavior === 'enter-window' || behavior === 'batch-window') write(clock, recording)
    if (behavior === 'enter-maintenance') write(clock, sundayStart)
    if (behavior === 'break-registry') write(registryFile, '{')
    if (behavior === 'maintenance-redirect' && !req.url.startsWith('/redirect-target')) {
      write(clock, sundayStart)
      res.writeHead(302, { location: `${receiver}/redirect-target` }); res.end(); return
    }
    if (behavior === 'redirect') { res.writeHead(302, { location: `${receiver}/redirect-target` }); res.end(); return }
    const fail = ['enter-window', 'enter-maintenance', 'break-registry', 'retry-500'].includes(behavior)
    const parsed = new URL(original, 'http://127.0.0.1')
    const query = parsed.searchParams
    const skill = /research-report-skill|JCV-Research-Skill/i.test(req.headers['user-agent'] || '')
    const data = skill ? [] : [{ stock_id: query.get('data_id') ?? '2330', date: query.get('start_date') ?? '2026-01-01', close: 100, Trading_Volume: 100, PER: 10, PBR: 2, dividend_yield: 1 }]
    res.writeHead(fail ? 500 : 200, { 'content-type': 'application/json' })
    res.end(req.url.startsWith('/getOD.ashx') ? '證券代號\n2330\n' : JSON.stringify({ status: fail ? 500 : 200, msg: fail ? 'retry' : 'success', data }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  receiver = `http://127.0.0.1:${server.address().port}`
})
after(async () => { await new Promise(resolve => server.close(resolve)); fs.rmSync(temp, { recursive: true, force: true }) })
async function run(name, { now = ordinary, registryValue = registry, mode = 'success', cache = false, python = false, cap = 2000, pinnedRelay = false, crossOnSocket = '' } = {}) {
  attempts = []; behavior = mode; write(clock, now)
  if (registryValue === null) fs.rmSync(registryFile, { force: true })
  else write(registryFile, typeof registryValue === 'string' ? registryValue : JSON.stringify(registryValue))
  for (const file of ['cache-python', '.tmp', 'relay.gz', `${research}/sector-relay-top3/data/batch-check`, 'r066-output', 'abf-output', 'stock-output', 'fund-output', 'skill-output']) fs.rmSync(path.join(project, file), { recursive: true, force: true })
  if (cache) {
    if (name === 'relay') { const { gzipSync } = await import('node:zlib'); write(path.join(project, 'relay.gz'), gzipSync(Buffer.from('{"cached":true}'))) }
    else if (name === 'monthly') {
      const { createHash } = await import('node:crypto'), { gzipSync } = await import('node:zlib')
      const query = {dataset:'TaiwanStockPriceAdj',data_id:'2330',start_date:'2026-01-01',end_date:'2026-01-02'}
      const key = createHash('sha256').update(JSON.stringify(query)).digest('hex')
      write(path.join(project,'.tmp/industry-map-monthly-revenue-cohort/cache',`${key}.json.gz`),gzipSync(Buffer.from(JSON.stringify({query,data:[]}))))
    }
  }
  const preflightFile = path.join(project, 'podcast/tools/preflight-new-call.mjs')
  const preflight = fs.readFileSync(preflightFile, 'utf8')
  if (name === 'r066-reject') {
    assert(preflight.includes('return unknownEvaluation(stockId, error)'))
    // Simulate the shared evaluator rejecting after it wraps a transport error.
    write(preflightFile, preflight.replace('return unknownEvaluation(stockId, error)', 'throw error'))
  }
  const isPython = python || ['analyze', 'recompute'].includes(name) || name.startsWith('skill-')
  const command = isPython ? 'python3' : process.execPath
  const args = isPython ? [path.join(project, 'python-child.py'), name] : ['--import', path.join(temp, 'preload.mjs'), path.join(temp, 'node-child.mjs'), name]
  const stateDir = path.join(project, 'gate-state')
  fs.rmSync(stateDir, { recursive: true, force: true })
  const env = { PATH: process.env.PATH, TZ: 'UTC', PROJECT: project, CLOCK_FILE: clock, CROSS_ON_SOCKET: crossOnSocket, RECEIVER: receiver, RECEIVER_PORT: String(server.address().port), FINMIND_TOKEN: 'TEST_ONLY', NODE_ENV:'test', STORAGE_LOCAL_DATA_DIR:path.join(project,'storage-test'), CACHE: cache ? '1' : '', PYTHONDONTWRITEBYTECODE: '1', JCV_FINMIND_RESEARCH_STATE: stateDir, NODE_OPTIONS: `--import=${path.join(temp, 'preload.mjs')}` }
  const approved = [...Object.values(entries), ...skillFiles, 'podcast/tools/lib/finmind-research-guard.mjs', 'python-child.py'].map(relative => ({ entry: `P3:${relative}`, sourcePath: path.join(project,relative), sourceSha256: pinnedRelay && relative === entries.relay ? approvedRelaySha : crypto.createHash('sha256').update(fs.readFileSync(path.join(project, relative))).digest('hex') }))
  async function setupGate(command, input) {
    const child = spawn(process.execPath, [path.join(project, 'podcast/tools/finmind-research-gate.mjs'), command], { env, cwd: project })
    let out = ''; child.stdout.on('data', c => { out += c }); child.stdin.end(JSON.stringify(input))
    const code = await new Promise(resolve => child.on('close', resolve)); assert.equal(code, 0, out)
  }
  await setupGate('init', { pool: 'synthetic', entries: approved, testReceiver: receiver, cap })
  await setupGate('activate', { operator: 'test', reason: 'fixture', expiry: new Date(Date.parse(now) + 7 * 86400000).toISOString() })
  lastEnv = env
  const child = spawn(command, args, { cwd: project, env })
  let stdout = '', stderr = ''
  child.stdout.on('data', chunk => { stdout += chunk }); child.stderr.on('data', chunk => { stderr += chunk })
  const timer = setTimeout(() => child.kill('SIGKILL'), 20000)
  const code = await new Promise(resolve => child.on('close', resolve)); clearTimeout(timer)
  if (name === 'r066-reject') write(preflightFile, preflight)
  return { code, stdout, stderr, attempts: [...attempts] }
}
function blocked(result, count = 0) {
  assert.equal(result.code, 42, result.stderr)
  assert.equal(result.attempts.length, count, JSON.stringify(result.attempts))
  assert.match(result.stderr, /RESEARCH_FINMIND_BLOCKED.*cache/u)
}
function maintenance(result, sends) {
  assert.equal(result.attempts.length, sends, 'FinMind send count')
  assert.notEqual(result.code, 0)
  assert.match(result.stderr, /FINMIND_MAINTENANCE.*維護中/u)
  const rows = fs.readFileSync(path.join(lastEnv.JCV_FINMIND_RESEARCH_STATE, 'ledger.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
  assert.equal(rows.filter(r => r.type === 'debit').length, sends)
  assert(!rows.some(r => r.pause))
}
for (const name of ['relay', 'analyze', 'production-scorecard']) {
  test(`Sunday maintenance: ${name} has the same four Taipei boundaries on a UTC host`, async () => {
    for (const now of [sundayStart, sundayLast]) maintenance(await run(name, { now }), 0)
    for (const now of [beforeSunday, sundayEnd]) {
      const result = await run(name, { now })
      assert.equal(result.code, 0, result.stderr)
      assert.equal(result.attempts.length, 1)
    }
  })
}
for (const name of ['relay', 'analyze']) {
  test(`Sunday maintenance: ${name} stops a retry after a Saturday send`, async () => {
    maintenance(await run(name, { now: beforeSunday, mode: 'enter-maintenance' }), 1)
  })
}
test('Sunday maintenance: recording exception still blocks and official data and cache are readable', async () => {
  const sundayRegistry = { ...registry, episodes: { ep1: { episode: 1, air_date: '2026-10-18' } } }
  for (const name of ['relay', 'analyze']) {
    const result = await run(name, { now: sundayStart, registryValue: sundayRegistry })
    blocked(result)
    assert.match(result.stderr, /錄音日/u)
    const cached = await run(name, { now: sundayStart, cache: true })
    assert.equal(cached.code, 0, cached.stderr)
    assert.equal(cached.attempts.length, 0)
  }
  const official = await run('official', { now: sundayStart, registryValue: '{' })
  assert.equal(official.code, 0, official.stderr)
  assert.equal(official.attempts.length, 1)
})
test('R1 M3: relay uses the original approved SHA at 07:00 without reinitializing its ledger', async () => {
  const waiting = await run('relay', { now: sundayLast, pinnedRelay: true })
  maintenance(waiting, 0)
  const dir = lastEnv.JCV_FINMIND_RESEARCH_STATE
  const config = fs.readFileSync(path.join(dir, 'config.json'))
  const ledger = fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8')
  write(clock, sundayEnd)
  const child = spawn(process.execPath, [path.join(temp, 'node-child.mjs'), 'relay'], { cwd: project, env: lastEnv })
  child.stdout.resume()
  let stderr = ''
  child.stderr.on('data', c => { stderr += c })
  assert.equal(await new Promise(resolve => child.on('close', resolve)), 0, stderr)
  assert.equal(attempts.length, 1)
  assert.deepEqual(fs.readFileSync(path.join(dir, 'config.json')), config)
  assert(fs.readFileSync(path.join(dir, 'ledger.jsonl'), 'utf8').startsWith(ledger))
})

for (const name of ['production-scorecard', 'production-preflight']) {
  test(`R1 B2: ${name} cancels queued first send after midnight`, async () => {
    maintenance(await run(name, { now: beforeSunday, crossOnSocket: sundayStart }), 0)
  })
  test(`R1 B2: ${name} never follows a redirect received after midnight`, async () => {
    const result = await run(name, { now: beforeSunday, mode: 'maintenance-redirect' })
    assert(!result.attempts.some(a => a.path.startsWith('/redirect-target')), 'redirect followed across midnight')
    assert(result.attempts.length > 0)
  })
}

for (const name of ['skill-fetch', 'skill-snapshot', 'skill-probe']) {
  test(`R1 B1: ${name} uses the shared calendar and does not block official probes`, async () => {
    const r = await run(name, { now: sundayLast, mode: 'skill' })
    const finmind = r.attempts.filter(a => a.original.includes('finmindtrade') || a.original.includes('/api/v4/data'))
    assert.equal(finmind.length, 0, name + ' FinMind sends at 06:59:59.999')
    assert.match(r.stdout + r.stderr, /維護中/u, name)
    if (name !== 'skill-fetch') assert(r.attempts.length > 0, name + ' official traffic')
    if (name === 'skill-snapshot') {
      const manifest = JSON.parse(fs.readFileSync(path.join(project, 'skill-output/2330/manifest.json')))
      assert.equal(manifest._finmind.status, 'FINMIND_MAINTENANCE')
      assert(!Object.hasOwn(manifest, 'price'))
      assert.equal(r.code, 3)
    }
  })
}

test('R1 B1: approved skill fetch sends once at 07:00 and denies a retry after midnight', async () => {
  const resumed = await run('skill-fetch', { now: sundayEnd, mode: 'skill' })
  assert.equal(resumed.code, 0, resumed.stderr)
  assert.equal(resumed.attempts.length, 1)
  const crossed = await run('skill-fetch', { now: beforeSunday, mode: 'enter-maintenance' })
  maintenance(crossed, 1)
})
for (const name of Object.keys(entries)) {
  test(`${name}: ordinary day sends; Wed/Fri/registry exception block before transport`, async () => {
    const allowed = await run(name)
    assert.equal(allowed.code, 0, allowed.stderr); assert(allowed.attempts.length > 0)
    for (const now of [recording, '2026-10-23T04:00:00Z', '2026-10-24T04:00:00Z']) blocked(await run(name, { now }))
  })
  test(`${name}: missing/invalid/schema registry fail closed with cache advice`, async () => {
    for (const registryValue of [null, '{', { ...registry, schema_version: 9 }, { ...registry, episodes: { ep1: { episode:1,air_date:'2026-02-30' } } }]) {
      blocked(await run(name, { registryValue }))
    }
  })
}
for (const name of ['monthly', 'relay', 'analyze', 'abf']) {
  if (name !== 'abf') test(`${name}: retriable failure enters recording day, no retry send; registry re-read`, async () => {
    blocked(await run(name, { mode: 'enter-window' }), 1)
    blocked(await run(name, { mode: 'break-registry' }), 1)
  })
  test(`${name}: cache remains readable on recording day with broken registry`, async () => {
    const result = await run(name, { now: recording, registryValue: '{', cache: true })
    assert.equal(result.code, 0, result.stderr); assert.equal(result.attempts.length, 0)
  })
}
test('recording-essential scorecard and preflight still send on recording day', async () => {
  for (const name of ['production-scorecard', 'production-preflight']) {
    const result = await run(name, { now: recording, registryValue: '{' })
    assert.equal(result.code, 0, result.stderr); assert(result.attempts.length > 0)
  }
})
test('official provider remains allowed with broken registry on recording day', async () => {
  const result = await run('official', { now: recording, registryValue: '{' })
  assert.equal(result.code, 0, result.stderr); assert.equal(result.attempts.length, 1)
})
test('Taipei midnight and trailing-dot hostname are protected in JS and Python', async () => {
  for (const python of [false, true]) {
    blocked(await run('guard', { python, now: '2026-10-20T16:00:00Z' }))
    const result = await run('guard', { python, now: '2026-10-20T15:59:59Z' })
    assert.equal(result.code, 0, result.stderr); assert.equal(result.attempts.length, 1)
  }
})
test('real urllib and fetch 3xx never follow redirects or retry', async () => {
  for (const python of [false, true]) blocked(await run('redirect', { python, mode: 'redirect' }), 1)
})
test('recording weekdays agree with kept preflight timer and Python after deadline retirement', () => {
  const timer = fs.readFileSync(path.join(root, 'deploy/systemd-user-formal/jcv-podcast-recording-preflight.timer'), 'utf8')
  // JP-78：預檢只在錄音日收稿之後跑兩次（18:52、21:20），全部列都是 recording calendar。
  const rows = [...timer.matchAll(/^OnCalendar=(\w+) \*-\*-\* (?:18:52:00|21:20:00) Asia\/Taipei$/gm)]
  assert.equal(rows.length, 4, '每個錄音日必須保留兩次同日前檢')
  const days = [...new Set(rows.map(row => row[1]))].sort()
  assert.deepEqual([...RECORDING_WEEKDAYS].sort(), days)
  const python = fs.readFileSync(path.join(root, 'podcast/tools/lib/finmind_research_guard.py'), 'utf8')
  const pythonDays = [...python.match(/^RECORDING_WEEKDAYS = (.+)$/m)[1].matchAll(/"(\w+)"/g)].map(m => m[1]).sort()
  assert.deepEqual(pythonDays, days)
})

for (const name of ['stock', 'fundamental']) {
  test(`${name}: real collector cache on recording day; each batch send rechecks clock`, async () => {
    const cached = await run(`${name}-cache`)
    assert.equal(cached.code, 0, cached.stderr); assert.equal(cached.attempts.length, 1)
    blocked(await run(`${name}-batch`, { mode: 'batch-window' }), 1)
  })
}
for (const name of ['ep58', 'batch', 'r066']) {
  test(`${name}: multi-send entry stops when clock enters recording day`, async () => {
    blocked(await run(name, { mode: 'batch-window' }), 1)
  })
}

test('batch range cache and R066 pinned responses remain readable in recording window', async () => {
  const batch = await run('batch-cache')
  assert.equal(batch.code, 0, batch.stderr); assert.equal(batch.attempts.length, 3)
  const r066 = await run('r066-cache', { now: recording, registryValue: '{' })
  assert.equal(r066.code, 0, r066.stderr); assert.equal(r066.attempts.length, 0)
})

test('R066 caller preserves original refusal even when evaluator rejects DataError', async () => {
  blocked(await run('r066-reject', { now: recording }))
})

test('ABF governor/collector has no transparent retry after an upstream error', async()=>{
  const result=await run('abf',{mode:'enter-window'})
  assert.equal(result.code,1);assert.equal(result.attempts.length,1)
})

test('real relay Node entry and analyze Python entry race for one remaining shared debit',async()=>{
  const first=await run('guard',{cap:2});assert.equal(first.code,0,first.stderr)
  async function collector(python,name){
    const command=python?'python3':process.execPath
    const args=python?[path.join(project,'python-child.py'),name]:[path.join(temp,'node-child.mjs'),name]
    const child=spawn(command,args,{cwd:project,env:lastEnv});let err=''
    child.stderr.on('data',c=>{err+=c});child.stdout.resume()
    const code=await new Promise(r=>child.on('close',r));return {code,err}
  }
  const results=await Promise.all([collector(false,'relay'),collector(true,'analyze')])
  assert.deepEqual(results.map(r=>r.code).sort((a,b)=>a-b),[0,42],JSON.stringify(results))
  assert.equal(attempts.length,2)
  const rows=fs.readFileSync(path.join(lastEnv.JCV_FINMIND_RESEARCH_STATE,'ledger.jsonl'),'utf8').trim().split('\n').map(JSON.parse)
  assert.equal(rows.filter(r=>r.type==='debit').length,2)
})
test('real monthly collector retries each debit against the shared cap',async()=>{
  const result=await run('monthly',{cap:2,mode:'retry-500'})
  blocked(result,2)
  const rows=fs.readFileSync(path.join(lastEnv.JCV_FINMIND_RESEARCH_STATE,'ledger.jsonl'),'utf8').trim().split('\n').map(JSON.parse)
  assert.deepEqual(rows.filter(r=>r.type==='debit').map(r=>r.retry),[0,1])
})
