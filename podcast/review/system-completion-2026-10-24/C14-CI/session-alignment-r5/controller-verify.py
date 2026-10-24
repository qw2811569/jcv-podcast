from pathlib import Path
import subprocess,json,os,hashlib,datetime,re,sys
ROOT=Path.cwd();OUT=ROOT/'podcast/review/system-completion-2026-10-24/C14-CI/session-alignment-r5';NODE='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
phase=sys.argv[1];assert phase in ('integrated-green','direct-six');assert (OUT/'candidate-source-seal.json').exists(),'READY native diff, scope and pins must be verified first'
assert not (OUT/(phase+'.json')).exists(),'single-run result already exists; preserve, no rerun'
paths=json.loads((OUT/'six-paths.json').read_text());env=dict(os.environ);env['PATH']=str(Path(NODE).parent)+':'+env['PATH']
if phase=='integrated-green':
 env['C14_PROBE_PATHS']=json.dumps([str(ROOT/p) for p in paths]);env['C14_PROBE_OUT']=str(OUT/'controller-integrated-green-data');argv=[NODE,'--experimental-loader',str(OUT/'helper-export-loader.mjs'),'--test','--test-concurrency=1',str(OUT/'integrated-six.test.mjs')]
else:argv=[NODE,'--test','--test-concurrency=1',*paths]
record={'start':datetime.datetime.now(datetime.timezone.utc).isoformat(),'argv':argv,'cwd':str(ROOT),'nodeVersion':subprocess.check_output([NODE,'--version'],text=True).strip(),'nodeSha256':hashlib.sha256(Path(NODE).read_bytes()).hexdigest(),'sourceHead':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),'fullFridayRepeated':False,'timeoutSeconds':2700}
(OUT/(phase+'-running.json')).write_text(json.dumps(record,indent=2)+'\n')
with (OUT/(phase+'.stdout')).open('wb') as stdout,(OUT/(phase+'.stderr')).open('wb') as stderr:
 p=subprocess.Popen(argv,cwd=ROOT,env=env,stdout=stdout,stderr=stderr);record['nativePID']=p.pid
 try:record['nativeExit']=p.wait(timeout=2700);record['controllerTimeout']=False
 except subprocess.TimeoutExpired:
  record['controllerTimeout']=True;p.kill();record['nativeExit']=p.wait()
record['end']=datetime.datetime.now(datetime.timezone.utc).isoformat()
for stream in ['stdout','stderr']:
 raw=(OUT/(phase+'.'+stream)).read_bytes();record[stream+'Bytes']=len(raw);record[stream+'Sha256']=hashlib.sha256(raw).hexdigest()
text=(OUT/(phase+'.stdout')).read_text();record['summary']={k:int(v) for k,v in re.findall(r'^ℹ (tests|pass|fail|cancelled|skipped|todo) (\d+)$',text,re.M)}
record['protectedMatched']=all(hashlib.sha256((ROOT/r['path']).read_bytes()).hexdigest()==r['sha256'] for r in json.loads((OUT/'protected-pins.json').read_text()));assert record['protectedMatched']
record['sourcePinsMatched']=all(hashlib.sha256((ROOT/r['path']).read_bytes()).hexdigest()==r['sha256'] for r in json.loads((OUT/'candidate-source-seal.json').read_text())['sources']);assert record['sourcePinsMatched']
(OUT/(phase+'.json')).write_text(json.dumps(record,indent=2)+'\n');print(json.dumps(record));print(text[-1600:]);sys.exit(record['nativeExit'] if record['nativeExit']>=0 else 128-record['nativeExit'])
