#!/usr/bin/env python3
"""Root Node recorder. No retries or early RED kill."""
import argparse,base64,datetime,fcntl,hashlib,io,json,os
from pathlib import Path
import shutil,signal,stat,subprocess,sys,tarfile,time

def utc():
  return datetime.datetime.now(datetime.timezone.utc).isoformat()

def sha(data):
  return hashlib.sha256(data).hexdigest()

def clean(path):
  if(type(path)is not str or not path or path[0]=='/' or '\\' in path
      or any(ord(c)<32 or ord(c)==127 for c in path)
      or any(v in('','.','..')for v in path.split('/'))):
    raise ValueError('PATH_INVALID')
  return path

def closed(pairs):
  result={}
  for key,value in pairs:
    if key in result:raise ValueError('JSON_DUP')
    result[key]=value
  return result

def parent(path,create=False):
  parts=clean(path).split('/');fd=os.open('.',os.O_RDONLY|os.O_DIRECTORY)
  try:
    for part in parts[:-1]:
      if create:
        try:os.mkdir(part,0o700,dir_fd=fd)
        except FileExistsError:pass
      nxt=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd)
      os.close(fd);fd=nxt
    return fd,parts[-1]
  except BaseException:
    os.close(fd);raise

def read(path):
  d,name=parent(path)
  try:fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=d)
  finally:os.close(d)
  with os.fdopen(fd,'rb')as stream:
    before=os.fstat(stream.fileno())
    if not stat.S_ISREG(before.st_mode):raise ValueError('NOT_REGULAR')
    data=stream.read();after=os.fstat(stream.fileno())
    sig=lambda s:(s.st_dev,s.st_ino,s.st_mode,s.st_size,s.st_mtime_ns,s.st_ctime_ns)
    if sig(before)!=sig(after)or len(data)!=before.st_size:raise ValueError('INPUT_DRIFT')
  return data,dict(bytes=len(data),sha256=sha(data),mode=format(stat.S_IMODE(before.st_mode),'04o'))

def create(path):
  d,name=parent(path,True)
  try:
    fd=os.open(name,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=d)
    os.fsync(d);return fd
  finally:os.close(d)

def new(path,data):
  with os.fdopen(create(path),'wb')as stream:
    stream.write(data);stream.flush();os.fsync(stream.fileno())

def jnew(path,value):
  new(path,(json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode())

def pins(paths,snapshot=None):
  result={}
  for path in paths:
    data,result[path]=read(path)
    if snapshot:new(snapshot+'/'+path,data)
  return result

def stop(proc):
  actions=[]
  for sig in(signal.SIGTERM,signal.SIGKILL):
    try:os.killpg(proc.pid,sig);actions.append(sig.name)
    except ProcessLookupError:actions.append(sig.name+':absent')
    except OSError as error:actions.append(sig.name+':'+type(error).__name__)
    try:proc.wait(timeout=3)
    except subprocess.TimeoutExpired:pass
  return actions

def pack(unit,stage):
  rows=[];buf=io.BytesIO()
  with tarfile.open(fileobj=buf,mode='w:gz')as archive:
    for path in sorted(Path(unit+'/raw/'+stage).rglob('*')):
      mode=path.lstat().st_mode
      if stat.S_ISDIR(mode):continue
      if not stat.S_ISREG(mode):raise ValueError('PROOF_TYPE')
      data,info=read(path.as_posix())
      entry=tarfile.TarInfo(path.relative_to(unit).as_posix())
      entry.size=len(data);entry.mode=int(info['mode'],8)
      archive.addfile(entry,io.BytesIO(data));rows.append(dict(path=entry.name,**info))
  blob=buf.getvalue()
  with tarfile.open(fileobj=io.BytesIO(blob),mode='r:gz')as archive:
    members=archive.getmembers()
    if len(members)!=len(rows):raise ValueError('ARCHIVE_COUNT')
    for member,row in zip(members,rows):
      if not member.isfile()or clean(member.name)!=row['path']:raise ValueError('ARCHIVE_PATH')
      data=archive.extractfile(member).read()
      if(len(data),sha(data),member.mode)!=(row['bytes'],row['sha256'],int(row['mode'],8)):
        raise ValueError('ARCHIVE_HASH')
  encoded=base64.b64encode(blob)
  encoded=b'\n'.join(encoded[i:i+76]for i in range(0,len(encoded),76))+b'\n'
  target=unit+'/archive/'+stage
  new(target+'.tar.gz.base64',encoded)
  jnew(target+'.manifest.json',dict(files=rows,gzip_bytes=len(blob),gzip_sha256=sha(blob),
    base64_bytes=len(encoded),base64_sha256=sha(encoded),readback=True))
  return dict(path=target+'.tar.gz.base64',bytes=len(encoded),sha256=sha(encoded))

def capture(c,a,stage,intent,m):
  unit=c['unit'];raw=unit+'/raw/'+stage;proc=None;signals=[];old={}
  r=dict(intent,exit=1,incomplete=False,suite_invocations=0,stdin='DEVNULL',
         python=sys.version,cleanup_boundary='OWN_PGID_ONLY;ESCAPED_UNKNOWN')
  try:
    new(raw+'/manifest.json',m)
    r['before']=pins(c['source_paths'],raw+'/executed-sources')
    if stage=='final':jnew(unit+'/final-source-seal.json',r['before'])
    engine=c.get('engine','node-test')
    node=shutil.which('node')if engine=='node-test'else sys.executable
    if not node:raise FileNotFoundError('node missing')
    node=str(Path(node).resolve(strict=True))
    flags=['--test','--test-concurrency=1']if engine=='node-test'else['-I','-B']
    r['argv']=[node,*flags,*[str(Path(p).absolute())for p in intent['tests']]]
    r['engine']=engine;r['executable_sha256']=sha(Path(node).read_bytes())
    d,_=parent(raw+'/cases/.anchor',True);os.close(d)
    r['proof_root']=str(Path(raw+'/cases').absolute())
    for sig in(signal.SIGINT,signal.SIGTERM,signal.SIGHUP):
      old[sig]=signal.signal(sig,lambda number,frame:signals.append(number))
    with os.fdopen(create(raw+'/stdout.bin'),'wb')as stdout,os.fdopen(create(raw+'/stderr.bin'),'wb')as stderr:
      proc=subprocess.Popen(r['argv'],stdin=subprocess.DEVNULL,stdout=stdout,stderr=stderr,
        start_new_session=True,env=dict(os.environ,PODCAST_NATIVE_PROOF_ROOT=r['proof_root'],
                                      PODCAST_APPS_TRANSPORT_PROOF_ROOT=r['proof_root']))
      r.update(pid=proc.pid,launch_pgid=proc.pid,suite_invocations=1,launched_utc=utc())
      deadline=time.monotonic()+a.timeout_seconds
      while True:
        left=deadline-time.monotonic()
        if signals or left<=0:
          r.update(exit=128+signals[0]if signals else 124,incomplete=True,
                 stop_reason='signal' if signals else 'deadline')
          break
        try:
          code=proc.wait(timeout=min(.2,left))
          r['exit']=code if code>=0 else 128-code;break
        except subprocess.TimeoutExpired:pass
  except BaseException as error:
    r['error']=dict(type=type(error).__name__,message=str(error))
    if proc is not None:r['incomplete']=True
  finally:
    if proc is not None:
      if proc.poll()is None or r['incomplete']:r['cleanup']=stop(proc)
      r.update(direct_reaped=proc.poll()is not None,returncode=proc.returncode)
      if not r['direct_reaped']:r.update(incomplete=True,exit=r['exit']or 1)
    try:
      r['after']=pins(c['source_paths'])
      r['pins_unchanged']=r.get('before')==r['after']
      if not r['pins_unchanged']:r['exit']=r['exit']or 1
    except BaseException as error:
      r['after_error']=type(error).__name__;r['exit']=r['exit']or 1
    if signals:r.update(incomplete=True,exit=r['exit']or 128+signals[0])
    r.update(finished_utc=utc(),finished_monotonic=time.monotonic(),streams={})
    for sig,handler in old.items():signal.signal(sig,handler)
  for name in('stdout.bin','stderr.bin'):
    try:r['streams'][name]=read(raw+'/'+name)[1]
    except Exception as error:
      r['streams'][name]=dict(error=type(error).__name__);r['exit']=r['exit']or 1
  jnew(raw+'/receipt.json',r)
  try:r['archive']=pack(unit,stage)
  except BaseException as error:
    r.update(archive_error=type(error).__name__,incomplete=True,exit=r['exit']or 1)
  jnew(unit+'/'+stage+'.outcome.json',r)
  print(json.dumps({k:r.get(k)for k in('stage','exit','incomplete','suite_invocations','pins_unchanged','archive')}))
  return r['exit']

def main():
  parser=argparse.ArgumentParser(allow_abbrev=False)
  parser.add_argument('--manifest',required=True);parser.add_argument('--manifest-sha256',required=True)
  parser.add_argument('--stage',choices=('dev','final'),required=True)
  parser.add_argument('--timeout-seconds',type=float,default=900)
  a=parser.parse_args()
  if not 0<a.timeout_seconds<=900:raise ValueError('DEADLINE_INVALID')
  m,_=read(a.manifest)
  if sha(m)!=a.manifest_sha256:raise ValueError('manifest pin')
  c=json.loads(m,object_pairs_hook=closed)
  required={'unit','source_paths','dev_tests','final_tests'}
  if type(c)is not dict or set(c)not in(required,required|{'engine'}):
    raise ValueError('MANIFEST_SCHEMA')
  unit=clean(c['unit']);c['unit']=unit
  for key in('source_paths','dev_tests','final_tests'):
    paths=c[key]
    if type(paths)is not list or not paths or len(set(map(clean,paths)))!=len(paths):
      raise ValueError('PATH_LIST_INVALID')
  engine=c.get('engine','node-test')
  if engine not in('node-test','python-script'):raise ValueError('ENGINE_INVALID')
  if engine=='python-script'and any(len(c[k])!=1 or not c[k][0].endswith('.test.py')for k in('dev_tests','final_tests')):
    raise ValueError('PYTHON_SINGLE_TEST_REQUIRED')
  if any(p.startswith(unit+'/')for p in c['source_paths']):
    raise ValueError('ROOT_OVERLAP')
  if not set(c['dev_tests']+c['final_tests'])<=set(c['source_paths']):
    raise ValueError('UNPINNED_TEST')
  d,name=parent(unit+'/capture.lock',True)
  try:lock=os.open(name,os.O_RDWR|os.O_CREAT|os.O_NOFOLLOW,0o600,dir_fd=d)
  finally:os.close(d)
  with os.fdopen(lock,'rb')as held:
    if not stat.S_ISREG(os.fstat(held.fileno()).st_mode):raise ValueError('lock')
    fcntl.flock(held,fcntl.LOCK_EX|fcntl.LOCK_NB)
    sealed=unit+'/manifest.sealed.json';seen=os.path.lexists
    if seen(sealed):
      if read(sealed)[0]!=m:raise ValueError('MANIFEST_CHANGED')
    else:new(sealed,m)
    stages=['dev-'+str(i)for i in range(1,5)]+['final']
    for old in stages:
      if seen(unit+'/'+old+'.intent.json'):
        outcome=unit+'/'+old+'.outcome.json'
        if not seen(outcome)or json.loads(read(outcome)[0]).get('incomplete'):
          raise ValueError('PRIOR_UNKNOWN')
    if seen(unit+'/final.intent.json'):raise ValueError('FINAL_USED')
    stage=a.stage
    if stage=='dev':
      stage=next((s for s in stages[:-1]if not seen(unit+'/'+s+'.intent.json')),None)
      if stage is None:raise ValueError('DEV_CAP')
    tests=c['dev_tests' if a.stage=='dev' else 'final_tests']
    intent=dict(stage=stage,manifest_sha256=sha(m),cwd=os.getcwd(),tests=tests,
           started_utc=utc(),started_monotonic=time.monotonic(),
           controller_sha256=sha(Path(__file__).read_bytes()))
    jnew(unit+'/'+stage+'.intent.json',intent)
    return capture(c,a,stage,intent,m)

if __name__=='__main__':
  try:sys.exit(main())
  except Exception as error:
    print(json.dumps(dict(status='CAPTURE_REFUSED',error=type(error).__name__,message=str(error))))
    sys.exit(2)
