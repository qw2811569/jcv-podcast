import json,pathlib,hashlib,datetime,urllib.request,base64,gzip,os,stat,sys
from zoneinfo import ZoneInfo
out={'schema':'ep64-single-source-native-readback/v1','read_only':True,'credentials_read':False}
try:
 opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
 def meta(k):
  req=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+k,headers={'Metadata-Flavor':'Google'})
  return opener.open(req,timeout=5).read().decode().strip()
 identity={k:meta(k) for k in ['instance/name','project/project-id']}
 out['identity']=identity
 assert identity=={'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605'},'NATIVE_IDENTITY_MISMATCH'
 root=pathlib.Path('/home/chenkuichen/app/jcv-podcast/podcast')
 relative='ep64/editorial-intake-sources/preclose/sector-board.preclose.json'
 p=root/relative
 assert p.resolve().is_relative_to(root.resolve()) and not p.is_symlink(),'UNSAFE_SOURCE'
 fd=os.open(p,os.O_RDONLY|os.O_NOFOLLOW)
 try:
  before=os.fstat(fd);assert stat.S_ISREG(before.st_mode) and before.st_size<=2097152,'SOURCE_BOUNDARY'
  with os.fdopen(fd,'rb',closefd=False) as f:raw=f.read(2097153)
  after=os.fstat(fd)
  assert (before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns)==(after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns),'SOURCE_CHANGED_DURING_READ'
 finally:os.close(fd)
 digest=hashlib.sha256(raw).hexdigest()
 out.update(path=relative,bytes=len(raw),sha256=digest,mtime_ns=before.st_mtime_ns,fetched_at=datetime.datetime.now(ZoneInfo('Asia/Taipei')).isoformat(),per_file_limit=2097152)
 assert len(raw)==1741145 and digest=='0ddf1a36f600b2cd6857cc8f3fe86912e4bc5089f868b0b36988194e94f877c6','EXACT_SOURCE_PIN_MISMATCH'
 out.update(status='EXACT_SOURCE_READ',encoding='gzip-base64',payload=base64.b64encode(gzip.compress(raw,compresslevel=6,mtime=0)).decode('ascii'))
 print('EP64_SINGLE_READBACK_BEGIN'+json.dumps(out,separators=(',',':'))+'EP64_SINGLE_READBACK_END',flush=True)
 print('EP64_SINGLE_READBACK_EXIT_0',flush=True)
except Exception as e:
 out.update(status='READBACK_FAILED',error_class=type(e).__name__,error=str(e))
 print('EP64_SINGLE_READBACK_BEGIN'+json.dumps(out,separators=(',',':'))+'EP64_SINGLE_READBACK_END',flush=True)
 print('EP64_SINGLE_READBACK_EXIT_2',flush=True)
 sys.exit(2)
