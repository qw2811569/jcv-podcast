#!/usr/bin/env python3
"""Root metadata capture/admission. No retry, source repair, staging or network."""
import argparse,base64,datetime,fcntl,hashlib,io,json,os,re,shutil,signal,stat,subprocess,sys,tarfile,time
from pathlib import Path

CASE_SCHEMA='podcast-conformance-case-index/v1'
STATES={'PASS','EXPECTED_RED','NOT_REACHED','HARNESS_ERROR'}
HEX=re.compile(r'^[0-9a-f]{64}$')

def utc():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def sha(b):return hashlib.sha256(b).hexdigest()
def clean(s):
 if type(s)is not str or not s or s.startswith('/') or '\\'in s or any(ord(c)<32 or ord(c)==127 for c in s) or any(x in ('','.','..','.git') for x in s.split('/')):raise ValueError('PATH_INVALID')
 return s
def closed(pairs):
 d={}
 for k,v in pairs:
  if k in d:raise ValueError('JSON_DUP')
  d[k]=v
 return d
def load(b):return json.loads(b,object_pairs_hook=closed)
def parent(p,create=False):
 parts=clean(p).split('/');fd=os.open('.',os.O_RDONLY|os.O_DIRECTORY)
 try:
  for part in parts[:-1]:
   if create:
    try:os.mkdir(part,0o700,dir_fd=fd)
    except FileExistsError:pass
   nxt=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd);os.close(fd);fd=nxt
  return fd,parts[-1]
 except BaseException:os.close(fd);raise
def read(p):
 d,n=parent(p)
 try:fd=os.open(n,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=d)
 finally:os.close(d)
 with os.fdopen(fd,'rb')as f:
  a=os.fstat(f.fileno())
  if not stat.S_ISREG(a.st_mode):raise ValueError('NOT_REGULAR')
  b=f.read();z=os.fstat(f.fileno())
  sig=lambda x:(x.st_dev,x.st_ino,x.st_mode,x.st_size,x.st_mtime_ns,x.st_ctime_ns)
  if sig(a)!=sig(z) or len(b)!=a.st_size:raise ValueError('INPUT_DRIFT')
 return b,dict(bytes=len(b),sha256=sha(b),mode=format(stat.S_IMODE(a.st_mode),'04o'))
def create(p):
 d,n=parent(p,True)
 try:fd=os.open(n,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=d);os.fsync(d);return fd
 finally:os.close(d)
def new(p,b,mode=0o600):
 with os.fdopen(create(p),'wb')as f:f.write(b);f.flush();os.fchmod(f.fileno(),mode);os.fsync(f.fileno())
def jnew(p,d):new(p,(json.dumps(d,ensure_ascii=False,indent=2)+'\n').encode())
def git(*a,data=None,check=True):
 p=subprocess.run(['git',*a],input=data,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 if check and p.returncode:raise ValueError('GIT_READ_FAILED:'+a[0])
 return p.stdout if check else p
def paths(v):
 if type(v)is not list or not v or any(type(x)is not str for x in v):raise ValueError('LIST_INVALID')
 if len(set(map(clean,v)))!=len(v):raise ValueError('LIST_DUP')
 return v
def manifest(a):
 b,_=read(a.manifest)
 if not HEX.fullmatch(a.manifest_sha256) or sha(b)!=a.manifest_sha256:raise ValueError('MANIFEST_PIN')
 c=load(b);required={'unit','source_paths','source_owner_paths','snapshot_paths','dependency_ref','dev_tests','final_tests','max_dev','required_cases','golden_case_ids','require_all_cases_pass','outbound_limit_bytes'}
 if type(c)is not dict or set(c)not in (required,required|{'engine'}):raise ValueError('MANIFEST_SCHEMA')
 clean(c['unit'])
 for k in ('source_paths','source_owner_paths','snapshot_paths','dev_tests','final_tests'):paths(c[k])
 if not set(c['snapshot_paths'])<=set(c['source_owner_paths'])<=set(c['source_paths']):raise ValueError('SOURCE_SCOPE')
 if c['dev_tests']!=c['final_tests'] or not set(c['dev_tests'])<=set(c['source_paths']):raise ValueError('TEST_CLOSURE')
 if any(p==c['unit'] or p.startswith(c['unit']+'/') for p in c['source_paths']):raise ValueError('SOURCE_OVERLAP')
 for k in ('required_cases','golden_case_ids'):
  if type(c[k])is not list or not c[k] or len(set(c[k]))!=len(c[k]) or any(type(s)is not str or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,95}',s) for s in c[k]):raise ValueError('CASE_IDS')
 if not set(c['golden_case_ids'])<=set(c['required_cases']):raise ValueError('GOLDEN_SCOPE')
 if type(c['max_dev'])is not int or c['max_dev']not in (1,2,3,4) or type(c['require_all_cases_pass'])is not bool:raise ValueError('CAP_OR_CASE_POLICY')
 if type(c['outbound_limit_bytes'])is not int or c['outbound_limit_bytes']<=0:raise ValueError('OUTBOUND_LIMIT')
 if type(c['dependency_ref'])is not str or not re.fullmatch('[0-9a-f]{40}',c['dependency_ref']):raise ValueError('DEPENDENCY_REF')
 engine=c.get('engine','node-test')
 if engine not in ('node-test','python-script'):raise ValueError('ENGINE')
 if engine=='python-script' and (len(c['dev_tests'])!=1 or not c['dev_tests'][0].endswith('.test.py')):raise ValueError('PYTHON_SINGLE_TEST')
 return c,b
def raw_gate(c):
 unit=c['unit'];raw=unit+'/raw/'
 if Path(git('rev-parse','--show-toplevel').decode().strip()).resolve()!=Path.cwd().resolve():raise ValueError('REPO_ROOT_REQUIRED')
 if git('ls-files','--cached','-z','--',raw) or git('ls-tree','-r','--name-only','-z',c['dependency_ref'],'--',raw):raise ValueError('RAW_TRACKED_OR_CACHED')
 head=git('rev-parse','--verify','--quiet','HEAD',check=False)
 if head.returncode not in (0,1):raise ValueError('HEAD_UNKNOWN')
 if not head.returncode and git('ls-tree','-r','--name-only','-z','HEAD','--',raw):raise ValueError('RAW_TRACKED_HEAD')
 q=git('check-ignore','--no-index','-v','-z','--stdin',data=(raw+'.capture-probe\0').encode(),check=False)
 fields=q.stdout.rstrip(b'\0').split(b'\0')
 if q.returncode or len(fields)!=4 or fields[2].decode()not in (raw,'/'+raw) or not fields[0].decode().endswith('/info/exclude'):raise ValueError('PRECISE_RAW_EXCLUDE_REQUIRED')
 return {'ignore_source':fields[0].decode(),'pattern':fields[2].decode(),'index_path':git('rev-parse','--git-path','index').decode().strip()}
def staged(c):
 names=git('diff','--cached','--no-ext-diff','--no-renames','--name-only','-z').rstrip(b'\0').split(b'\0');names=[x.decode() for x in names if x]
 unit=c['unit'];allowed=set(c['source_owner_paths'])|{unit+'/manifest.sealed.json',unit+'/final-source-seal.json'}
 for s in ['dev-'+str(i)for i in range(1,c['max_dev']+1)]+['final']:
  allowed|={unit+'/'+s+'.intent.json',unit+'/'+s+'.outcome.json',unit+'/archive/'+s+'.tar.gz.base64',unit+'/archive/'+s+'.manifest.json'}
 if any(clean(n)not in allowed for n in names):raise ValueError('CACHED_ALLOWLIST')
 diff=git('diff','--cached','--no-ext-diff','--no-textconv','--no-renames','--binary')
 if len(diff)>c['outbound_limit_bytes']:raise ValueError('OUTBOUND_TOO_LARGE')
 return {'cached_paths':names,'cached_diff_bytes':len(diff),'cached_diff_sha256':sha(diff),'limit':c['outbound_limit_bytes']}
def pins(c,snapshot=None):
 result={}
 for p in c['source_paths']:
  b,info=read(p);result[p]=info
  if p in c['snapshot_paths']:
   if snapshot:new(snapshot+'/'+p,b,int(info['mode'],8))
  else:
   entry=git('ls-tree','-z',c['dependency_ref'],'--',p).rstrip(b'\0')
   if not entry:raise ValueError('DEPENDENCY_MISSING')
   meta,name=entry.split(b'\t');mode,kind,blob=meta.split()
   if kind!=b'blob' or name.decode()!=p or mode not in (b'100644',b'100755') or git('cat-file','blob',blob.decode())!=b:raise ValueError('DEPENDENCY_DRIFT')
   info.update(ref=c['dependency_ref'],blob=blob.decode())
 return result
def regulars(root):
 # os.walk never follows symlink dirs; every encountered type is checked.
 clean(root);parent(root+'/.anchor')
 rows=[]
 for directory,dirs,files in os.walk(root,followlinks=False):
  for name in dirs:
   if not stat.S_ISDIR(os.lstat(directory+'/'+name).st_mode):raise ValueError('PROOF_DIRECTORY_TYPE')
  for name in files:
   p=directory+'/'+name;b,info=read(p);rows.append({'path':p,**info})
 return sorted(rows,key=lambda x:x['path'])
def caseproof(c,get):
 b,_=get('index.json');index=load(b)
 if type(index)is not dict or set(index)!={'schema','cases'} or index['schema']!=CASE_SCHEMA or type(index['cases'])is not list or not index['cases']:raise ValueError('CASE_INDEX_SCHEMA')
 seen={};refs=[]
 for item in index['cases']:
  if type(item)is not dict or set(item)!={'case_id','status','evidence'}:raise ValueError('CASE_SCHEMA')
  cid=item['case_id']
  if type(cid)is not str or cid not in c['required_cases'] or cid in seen or item['status']not in STATES or type(item['evidence'])is not list or not item['evidence']:raise ValueError('CASE_ID_STATUS_EVIDENCE')
  seen[cid]=item['status'];nonempty=False
  for ref in item['evidence']:
   if type(ref)is not dict or set(ref)!={'path','bytes','sha256'}:raise ValueError('EVIDENCE_SCHEMA')
   p=clean(ref['path'])
   if p=='index.json' or type(ref['bytes'])is not int or ref['bytes']<0 or type(ref['sha256'])is not str or not HEX.fullmatch(ref['sha256']):raise ValueError('EVIDENCE_REF')
   raw,info=get(p)
   if (len(raw),sha(raw))!=(ref['bytes'],ref['sha256']):raise ValueError('EVIDENCE_HASH')
   nonempty|=bool(raw);refs.append({'case_id':cid,**ref})
  if not nonempty:raise ValueError('EMPTY_CASE_PROOF')
 if set(seen)!=set(c['required_cases']):raise ValueError('REQUIRED_CASE_MISSING')
 gate=not any(s=='HARNESS_ERROR'for s in seen.values()) and all(seen[k]=='PASS'for k in c['golden_case_ids']) and (not c['require_all_cases_pass'] or all(s=='PASS'for s in seen.values()))
 return {'schema':CASE_SCHEMA,'statuses':seen,'evidence':refs,'index_sha256':sha(b),'case_gate':gate}
def inventory(raw):
 return [{'path':x['path'][len(raw)+1:],**{k:v for k,v in x.items()if k!='path'}}for x in regulars(raw) if x['path']!=raw+'/inventory.json']
def pack(c,stage):
 unit=c['unit'];raw=unit+'/raw/'+stage;inv=load(read(raw+'/inventory.json')[0])
 if type(inv)is not dict or set(inv)!={'schema','files'} or inv['schema']!='source-capture-raw-inventory/v1' or not inv['files'] or inventory(raw)!=inv['files']:raise ValueError('RAW_INVENTORY_MISSING_OR_DRIFT')
 target=unit+'/archive/'+stage
 if os.path.lexists(target+'.tar.gz.base64') or os.path.lexists(target+'.manifest.json'):return validate(c,stage)
 buf=io.BytesIO();rows=[]
 with tarfile.open(fileobj=buf,mode='w:gz')as tar:
  for item in regulars(raw):
   b,info=read(item['path']);name=item['path'][len(unit)+1:];entry=tarfile.TarInfo(name);entry.size=len(b);entry.mode=int(info['mode'],8);tar.addfile(entry,io.BytesIO(b));rows.append({'path':name,**info})
 blob=buf.getvalue();encoded=base64.b64encode(blob);encoded=b'\n'.join(encoded[i:i+76]for i in range(0,len(encoded),76))+b'\n'
 new(target+'.tar.gz.base64',encoded);jnew(target+'.manifest.json',{'files':rows,'gzip_bytes':len(blob),'gzip_sha256':sha(blob),'base64_bytes':len(encoded),'base64_sha256':sha(encoded)})
 return validate(c,stage)
def validate(c,stage):
 target=c['unit']+'/archive/'+stage;m=load(read(target+'.manifest.json')[0]);encoded,_=read(target+'.tar.gz.base64')
 if type(m)is not dict or set(m)!={'files','gzip_bytes','gzip_sha256','base64_bytes','base64_sha256'} or not m['files']:raise ValueError('ARCHIVE_MANIFEST')
 if (len(encoded),sha(encoded))!=(m['base64_bytes'],m['base64_sha256']) or not encoded.endswith(b'\n') or any(len(x)>76 for x in encoded.splitlines()):raise ValueError('BASE64_PIN')
 blob=base64.b64decode(b''.join(encoded.split(b'\n')),validate=True)
 if (len(blob),sha(blob))!=(m['gzip_bytes'],m['gzip_sha256']):raise ValueError('GZIP_PIN')
 if any(type(x)is not dict or set(x)!={'path','bytes','sha256','mode'} or type(x['bytes'])is not int or x['bytes']<0 or type(x['sha256'])is not str or not HEX.fullmatch(x['sha256']) or type(x['mode'])is not str or not re.fullmatch('[0-7]{4}',x['mode']) for x in m['files']):raise ValueError('ARCHIVE_ROW')
 payload={};rows={x['path']:x for x in m['files']}
 if len(rows)!=len(m['files']):raise ValueError('ARCHIVE_DUP')
 with tarfile.open(fileobj=io.BytesIO(blob),mode='r:gz')as tar:
  for entry in tar.getmembers():
   p=clean(entry.name)
   if not entry.isfile() or p in payload or p not in rows or not p.startswith('raw/'+stage+'/'):raise ValueError('ARCHIVE_MEMBER')
   b=tar.extractfile(entry).read();row=rows[p]
   if (len(b),sha(b),entry.mode)!=(row['bytes'],row['sha256'],int(row['mode'],8)):raise ValueError('ARCHIVE_HASH')
   payload[p]=(b,row)
 if set(payload)!=set(rows):raise ValueError('ARCHIVE_COUNT')
 raw='raw/'+stage+'/';inv=load(payload[raw+'inventory.json'][0]);actual=[{'path':p[len(raw):],**{k:v for k,v in row.items()if k!='path'}}for p,(b,row)in sorted(payload.items())if p!=raw+'inventory.json']
 if set(inv)!={'schema','files'} or inv['schema']!='source-capture-raw-inventory/v1' or not inv['files'] or actual!=inv['files']:raise ValueError('ARCHIVE_RAW_INVENTORY')
 record=load(payload[raw+'receipt.json'][0])
 if record['manifest_sha256']!=sha(read(c['unit']+'/manifest.sealed.json')[0]):raise ValueError('ARCHIVE_MANIFEST_BINDING')
 if payload[raw+'manifest.json'][0]!=read(c['unit']+'/manifest.sealed.json')[0]:raise ValueError('ARCHIVED_MANIFEST_BYTES')
 for s in ('stdout.bin','stderr.bin'):
  data,info=payload[raw+s]
  if record['streams'][s]!=dict(bytes=len(data),sha256=sha(data),mode=info['mode']):raise ValueError('STDIO_BINDING')
 snapshots={p[len(raw+'executed-sources/'):]for p in payload if p.startswith(raw+'executed-sources/')}
 if snapshots!=set(c['snapshot_paths']):raise ValueError('SNAPSHOT_SCOPE')
 for p in snapshots:
  data,info=payload[raw+'executed-sources/'+p]
  if record['before'][p]!=dict(bytes=len(data),sha256=sha(data),mode=info['mode']):raise ValueError('SNAPSHOT_PIN')
 proof=caseproof(c,lambda p:payload[raw+'cases/'+p])
 return {'archive_path':target+'.tar.gz.base64','bytes':len(encoded),'sha256':sha(encoded),'files':len(rows),'cases':proof,'case_gate':proof['case_gate'],'execution_unknown':record['execution_unknown']}
def stop(proc):
 actions=[]
 for sig in (signal.SIGTERM,signal.SIGKILL):
  try:os.killpg(proc.pid,sig);actions.append(sig.name)
  except ProcessLookupError:actions.append(sig.name+':absent')
  except OSError as e:actions.append(sig.name+':'+type(e).__name__)
  try:proc.wait(timeout=3)
  except subprocess.TimeoutExpired:pass
 return actions
def capture(c,b,a,stage):
 unit=c['unit'];raw=unit+'/raw/'+stage
 # All source/load/Git checks occur before reservation and consume no suite.
 before=pins(c);engine=c.get('engine','node-test');exe=shutil.which('node')if engine=='node-test'else sys.executable
 if not exe:raise ValueError('ENGINE_MISSING_PRELAUNCH')
 exe=str(Path(exe).resolve(strict=True));exe_sha=sha(Path(exe).read_bytes());argv=[exe,*(['--test','--test-concurrency=1']if engine=='node-test'else['-I','-B']),*[str(Path(p).absolute())for p in c['dev_tests']]]
 new(raw+'/manifest.json',b);pins(c,raw+'/executed-sources')
 d,_=parent(raw+'/cases/.anchor',True);os.close(d)
 out=os.fdopen(create(raw+'/stdout.bin'),'wb');err=os.fdopen(create(raw+'/stderr.bin'),'wb')
 intent={'stage':stage,'manifest_sha256':sha(b),'controller_sha256':sha(Path(__file__).read_bytes()),'cwd':os.getcwd(),'argv':argv,'started_utc':utc(),'started_monotonic':time.monotonic()}
 if stage=='final':jnew(unit+'/final-source-seal.json',before)
 jnew(unit+'/'+stage+'.intent.json',intent)
 r={**intent,'engine':engine,'executable_sha256':exe_sha,'before':before,'exit':1,'suite_invocations':0,'execution_unknown':False,'case_gate':False,'cleanup_boundary':'OWN_PGID_ONLY;ESCAPED_UNKNOWN','proof_root':str(Path(raw+'/cases').absolute())};proc=None;signals=[];old={}
 try:
  for sig in (signal.SIGINT,signal.SIGTERM,signal.SIGHUP):old[sig]=signal.signal(sig,lambda n,f:signals.append(n))
  proc=subprocess.Popen(argv,stdin=subprocess.DEVNULL,stdout=out,stderr=err,start_new_session=True,env=dict(os.environ,PODCAST_NATIVE_PROOF_ROOT=r['proof_root'],PODCAST_APPS_TRANSPORT_PROOF_ROOT=r['proof_root']))
  r.update(pid=proc.pid,launch_pgid=proc.pid,suite_invocations=1,launched_utc=utc());deadline=time.monotonic()+a.timeout_seconds
  while True:
   left=deadline-time.monotonic()
   if signals or left<=0:r.update(exit=128+signals[0]if signals else 124,execution_unknown=True,stop_reason='signal'if signals else'deadline');break
   try:
    code=proc.wait(timeout=min(.2,left));r.update(exit=code if code>=0 else 128-code,execution_unknown=code<0);break
   except subprocess.TimeoutExpired:pass
 except BaseException as e:r.update(error={'type':type(e).__name__,'message':str(e)},execution_unknown=proc is not None)
 finally:
  if proc is not None:
   if proc.poll()is None or r['execution_unknown']:r['cleanup']=stop(proc)
   r.update(direct_reaped=proc.poll()is not None,returncode=proc.returncode)
   if not r['direct_reaped']:r.update(execution_unknown=True,exit=r['exit']or 1)
  out.close();err.close()
  for sig,handler in old.items():signal.signal(sig,handler)
  r.update(finished_utc=utc(),finished_monotonic=time.monotonic(),streams={})
  for name in ('stdout.bin','stderr.bin'):
   try:r['streams'][name]=read(raw+'/'+name)[1]
   except Exception as e:r.update(execution_unknown=True,exit=r['exit']or 1);r['streams'][name]={'error':type(e).__name__}
  try:r['after']=pins(c);r['pins_unchanged']=r['before']==r['after']
  except Exception as e:r['pin_error']=type(e).__name__;r['pins_unchanged']=False
  try:r['cases']=caseproof(c,lambda p:read(raw+'/cases/'+p));r['case_gate']=r['cases']['case_gate']
  except Exception as e:r['case_error']=type(e).__name__+':'+str(e)
  if signals:r.update(execution_unknown=True,exit=r['exit']or 128+signals[0])
  if not r['case_gate']or not r['pins_unchanged']:r['exit']=r['exit']or 1
  r['capture_status']='EXECUTION_UNKNOWN'if r['execution_unknown']else('CAPTURE_COMPLETE_PROOF_ACCEPT'if r['case_gate']and r['pins_unchanged']else'CAPTURE_COMPLETE_PROOF_REJECT')
 jnew(raw+'/receipt.json',r)
 try:
  rows=inventory(raw)
  if not rows:raise ValueError('EMPTY_RAW_INVENTORY')
  jnew(raw+'/inventory.json',{'schema':'source-capture-raw-inventory/v1','files':rows});r['archive']=pack(c,stage)
 except Exception as e:r.update(archive_error=type(e).__name__+':'+str(e),exit=r['exit']or 1);r['capture_status']='EXECUTION_UNKNOWN'if r['execution_unknown']else'CAPTURE_COMPLETE_PROOF_REJECT'
 jnew(unit+'/'+stage+'.outcome.json',r)
 print(json.dumps({k:r.get(k)for k in ('stage','capture_status','exit','suite_invocations','case_gate','execution_unknown','archive_error')}));return r['exit']
def admission(c,stage):
 raw_gate(c);diff=staged(c);v=validate(c,stage);out=load(read(c['unit']+'/'+stage+'.outcome.json')[0])
 if v['execution_unknown']or out['execution_unknown']or not v['case_gate']or not out.get('case_gate')or not out.get('pins_unchanged'):raise ValueError('PROOF_NOT_ADMISSIBLE')
 if pins(c)!=out['after'] or (stage=='final'and load(read(c['unit']+'/final-source-seal.json')[0])!=out['before']):raise ValueError('SOURCE_AFTER_SEAL_DRIFT')
 required=[c['unit']+'/'+x for x in ['manifest.sealed.json',stage+'.intent.json',stage+'.outcome.json','archive/'+stage+'.tar.gz.base64','archive/'+stage+'.manifest.json']]
 if stage=='final':required.append(c['unit']+'/final-source-seal.json')
 for p in required+c['source_owner_paths']:
  entry=git('ls-files','--stage','-z','--',p).rstrip(b'\0').split(b'\t')
  if len(entry)!=2 or entry[1].decode()!=p:raise ValueError('REQUIRED_INDEX_FILE_MISSING')
  mode,blob,slot=entry[0].split()
  if slot!=b'0'or mode not in (b'100644',b'100755')or git('cat-file','blob',blob.decode())!=read(p)[0]:raise ValueError('INDEX_BYTES_DIFFER')
 return {'status':'ADMISSION_PASS','diff':diff,'archive':v,'suite_exit':out.get('returncode'),'product_all_cases_pass_policy':c['require_all_cases_pass']}
def main():
 p=argparse.ArgumentParser(allow_abbrev=False);p.add_argument('--manifest',required=True);p.add_argument('--manifest-sha256',required=True);p.add_argument('--mode',choices=('capture','pack','validate','admission'),default='capture');p.add_argument('--stage',required=True);p.add_argument('--timeout-seconds',type=float,default=900);a=p.parse_args()
 if not 0<a.timeout_seconds<=900:raise ValueError('DEADLINE')
 c,b=manifest(a)
 if a.mode!='capture':
  if a.stage not in ['dev-'+str(i)for i in range(1,c['max_dev']+1)]+['final']:raise ValueError('STAGE')
  if read(c['unit']+'/manifest.sealed.json')[0]!=b:raise ValueError('MANIFEST_CHANGED')
  result={'pack':pack,'validate':validate,'admission':admission}[a.mode](c,a.stage);print(json.dumps(result));return 0 if result.get('case_gate',True)and not result.get('execution_unknown',False)else 1
 if a.stage not in ('dev','final'):raise ValueError('CAPTURE_STAGE')
 raw_gate(c);staged(c)
 d,n=parent(c['unit']+'/capture.lock',True)
 try:fd=os.open(n,os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600,dir_fd=d)
 finally:os.close(d)
 with os.fdopen(fd,'rb')as lock:
  if not stat.S_ISREG(os.fstat(lock.fileno()).st_mode):raise ValueError('LOCK_TYPE')
  fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB);unit=c['unit'];seal=unit+'/manifest.sealed.json'
  if os.path.lexists(seal):
   if read(seal)[0]!=b:raise ValueError('MANIFEST_CHANGED')
  else:new(seal,b)
  stages=['dev-'+str(i)for i in range(1,c['max_dev']+1)]
  for s in stages+['final']:
   if os.path.lexists(unit+'/'+s+'.intent.json'):
    if not os.path.lexists(unit+'/'+s+'.outcome.json')or load(read(unit+'/'+s+'.outcome.json')[0]).get('execution_unknown',True):raise ValueError('PRIOR_EXECUTION_UNKNOWN')
  if os.path.lexists(unit+'/final.intent.json'):raise ValueError('FINAL_USED')
  stage='final'if a.stage=='final'else next((s for s in stages if not os.path.lexists(unit+'/'+s+'.intent.json')),None)
  if stage is None:raise ValueError('DEV_CAP')
  return capture(c,b,a,stage)
if __name__=='__main__':
 try:sys.exit(main())
 except Exception as e:print(json.dumps({'status':'METADATA_REFUSED_NO_NEW_SUITE','error':type(e).__name__,'message':str(e)}));sys.exit(2)
