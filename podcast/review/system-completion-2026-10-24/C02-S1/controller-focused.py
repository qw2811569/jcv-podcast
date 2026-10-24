from pathlib import Path
import subprocess,json,hashlib,gzip,time,os,re,sys
OUT=Path(__file__).resolve().parent
CANDIDATE=Path(sys.argv[1]).resolve()
if (OUT/'controller-focused.json').exists():raise SystemExit('EXISTING_FOCUSED_RECEIPT_PRESERVED')
NODE='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
TESTS=['podcast/tools/lib/closure-witness.test.mjs','podcast/tools/prepare-research-mainline-calendar.test.mjs']
PINS=['podcast/tools/lib/closure-witness.mjs','podcast/tools/lib/market-closure.mjs','podcast/tools/lib/market-closure.test.mjs',*TESTS,'package.json','package-lock.json']
def pin(p):
 if not (CANDIDATE/p).exists():return {'exists':False}
 b=(CANDIDATE/p).read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
before={p:pin(p) for p in PINS}
argv=[NODE,'--import',str(OUT/'dependencies.mjs'),'--test','--test-concurrency=1','--test-reporter=tap',*TESTS]
env=os.environ.copy();env['NODE_OPTIONS']='--import='+str(OUT/'dependencies.mjs');env['PATH']=str(Path(NODE).parent)+':'+env.get('PATH','')
start=time.time();r=subprocess.run(argv,cwd=CANDIDATE,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=600)
streams={}
for name,b in [('stdout',r.stdout),('stderr',r.stderr)]:
 file='controller-focused.'+name+'.gz';(OUT/file).write_bytes(gzip.compress(b,mtime=0));streams[name]={'artifact':file,'raw_bytes':len(b),'raw_sha256':hashlib.sha256(b).hexdigest(),'compression':'gzip lossless; gzip -dc '+file}
counts={}
for name in ['tests','pass','fail','cancelled','skipped','todo']:
 values=re.findall(rb'^# '+name.encode()+rb' (\d+)\s*$',r.stdout,re.M);counts[name]=int(values[-1]) if values else None
after={p:pin(p) for p in PINS};v={'schema':'c02-s1-controller-focused/v1','argv':argv,'cwd':str(CANDIDATE),'env':{'NODE_OPTIONS':env['NODE_OPTIONS'],'PATH':env['PATH']},'node':subprocess.check_output([NODE,'--version'],text=True).strip(),'invocations':1,'seconds':time.time()-start,'exit':r.returncode,'counts':counts,'streams':streams,'before':before,'after':after,'source_test_lock_unchanged':before==after,'boundary':'Source fresh primitive components only; not S2 all-consumer, formal authority, native or C02 Done.'};(OUT/'controller-focused.json').write_text(json.dumps(v,indent=2)+'\n');print(json.dumps({k:v[k] for k in ['exit','seconds','counts','source_test_lock_unchanged']}));raise SystemExit(r.returncode)
