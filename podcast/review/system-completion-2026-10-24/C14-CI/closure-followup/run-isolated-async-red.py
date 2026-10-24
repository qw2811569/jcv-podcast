#!/usr/bin/env python3
from pathlib import Path
import subprocess,os,json,datetime,time,hashlib,threading,re,sys
ROOT=Path.cwd();OUT=ROOT/'podcast/review/system-completion-2026-10-24/C14-CI/closure-followup/controller-verify';OUT.mkdir(exist_ok=True)
assert (OUT/'native-node-completion-before-wrapper-resume.json').exists(),'wait for full native terminal first'
attempt=OUT/'isolated-async-attempt.json';assert not attempt.exists(),'ISOLATION_ALREADY_STARTED: preserve original, do not rerun'
NODE='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
name='SYNTHETIC carousel original visible financial text REJECT repairs new capture and five gates'
argv=[NODE,'--test','--test-concurrency=1','--test-name-pattern','^'+re.escape(name)+'$','podcast/tools/friday-generation-integration.test.mjs']
env=dict(os.environ);env['PATH']=str(Path(NODE).parent)+':'+env['PATH']
source=json.loads((OUT.parent/'review-package/source-pins12.json').read_text());assert all(hashlib.sha256((ROOT/r['path']).read_bytes()).hexdigest()==r['candidateSha256'] for r in source['sources'])
def proc(pid):
 p=Path('/proc')/str(pid)
 try:
  raw=(p/'stat').read_text();f=raw[raw.rfind(')')+2:].split();rss=dict(l.split(':',1) for l in (p/'status').read_text().splitlines() if ':' in l).get('VmRSS','').strip()
  return {'pid':pid,'state':f[0],'ppid':int(f[1]),'startTicks':int(f[19]),'utime':int(f[11]),'stime':int(f[12]),'rss':rss}
 except (FileNotFoundError,ProcessLookupError,PermissionError):return {'pid':pid,'state':'GONE'}
asr=[]
for q in Path('/proc').iterdir():
 if not q.name.isdigit():continue
 try:
  a=[x.decode(errors='replace') for x in (q/'cmdline').read_bytes().split(b'\0') if x];tokens=[a[0]] if a else []
  for i,v in enumerate(a):
   if v=='-m' and i+1<len(a):tokens.append(a[i+1])
   if v.endswith(('.py','.sh','.mjs')) and not any(c.isspace() for c in v):tokens.append(v)
  hits=[os.path.basename(v) for v in tokens if any(k in os.path.basename(v).lower() for k in ('whisper','asr','transcri','mlx'))]
  if hits:asr.append({'pid':int(q.name),'scriptsOrModules':hits,'start':proc(int(q.name))})
 except (FileNotFoundError,ProcessLookupError,PermissionError):pass
r={'start':datetime.datetime.now(datetime.timezone.utc).isoformat(),'argv':argv,'cwd':str(ROOT),'sourceHead':'d573be80b0df267aaf170db74f1075dbd0e7daed','sourcePinsSha256':hashlib.sha256((OUT.parent/'review-package/source-pins12.json').read_bytes()).hexdigest(),'nodeVersion':subprocess.check_output([NODE,'--version'],text=True).strip(),'nodeSha256':hashlib.sha256(Path(NODE).read_bytes()).hexdigest(),'testOriginalTimeoutMs':600000,'asyncGuardTimeoutMs':2000,'asyncGuardIdleMs':120,'ASRAtStart':asr,'onlyThisExactCaseSelected':True,'fullSuiteRepeated':False}
attempt.write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
stop=threading.Event();chrome=set();p=None
def sample():
 with (OUT/'isolated-async-resources.jsonl').open('w') as f:
  while not stop.is_set():
   mem=dict(l.split(':',1) for l in Path('/proc/meminfo').read_text().splitlines() if ':' in l);row={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'loadavg':Path('/proc/loadavg').read_text().strip(),'MemAvailable':mem.get('MemAvailable','').strip(),'ASR':[proc(x['pid']) for x in asr]}
   if p is not None:
    row['nativeNode']=proc(p.pid);nodes=[]
    def children(pid):
     try:
      for child in (Path('/proc')/str(pid)/'task'/str(pid)/'children').read_text().split():
       item=proc(int(child));nodes.append(item)
       try:
        exe=os.readlink(Path('/proc')/child/'exe')
        if 'chrome' in os.path.basename(exe):chrome.add(exe)
       except (FileNotFoundError,PermissionError):pass
       children(int(child))
     except (FileNotFoundError,PermissionError):pass
    children(p.pid);row['descendants']=nodes
   f.write(json.dumps(row,separators=(',',':'))+'\n');f.flush();stop.wait(1)
thread=threading.Thread(target=sample,daemon=True);thread.start()
with (OUT/'isolated-async.stdout').open('wb') as stdout,(OUT/'isolated-async.stderr').open('wb') as stderr:
 p=subprocess.Popen(argv,cwd=ROOT,env=env,stdout=stdout,stderr=stderr)
 r['nativePID']=p.pid;r['nativeStart']=proc(p.pid);attempt.write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
 try:code=p.wait(timeout=660);r['controllerTimeout']=False
 except subprocess.TimeoutExpired:
  r['controllerTimeout']=True;p.kill();code=p.wait()
stop.set();thread.join(timeout=5)
r['end']=datetime.datetime.now(datetime.timezone.utc).isoformat();r['nativeExit']=code;r['chromeVersions']={}
for exe in sorted(chrome):
 q=subprocess.run([exe,'--version'],capture_output=True,text=True,timeout=15);r['chromeVersions'][exe]={'exit':q.returncode,'version':q.stdout.strip()}
for stream in ['stdout','stderr']:
 raw=(OUT/('isolated-async.'+stream)).read_bytes();r[stream+'Bytes']=len(raw);r[stream+'Sha256']=hashlib.sha256(raw).hexdigest()
text=(OUT/'isolated-async.stdout').read_text();r['summary']={k:int(v) for k,v in re.findall(r'^ℹ (tests|pass|fail|cancelled|skipped|todo) (\d+)$',text,re.M)}
r['sourcePinsAfterMatched']=all(hashlib.sha256((ROOT/x['path']).read_bytes()).hexdigest()==x['candidateSha256'] for x in source['sources']);assert r['sourcePinsAfterMatched']
(OUT/'isolated-async-result.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n');print(json.dumps(r,ensure_ascii=False));print(text[-2000:]);sys.exit(code if code>=0 else 128-code)
