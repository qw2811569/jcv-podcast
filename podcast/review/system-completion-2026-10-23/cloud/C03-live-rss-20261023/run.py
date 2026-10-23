from pathlib import Path
from datetime import datetime,timezone
import os,sys,json,hashlib,stat,tempfile,subprocess,shutil

OUT=Path(__file__).resolve().parent
REPO=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023')
NODE='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
CAP=3*1024*1024
EXACT='https://feeds.feedburner.com/rsscna/finance'
EXPECTED=json.loads((OUT/'expected-pins.json').read_text())
def stamp():return datetime.now(timezone.utc).isoformat()
def encode(value):return (json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
def write_new(name,raw):
 path=OUT/name
 path.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
 with path.open('xb') as f:f.write(raw)
def jnew(name,value):write_new(name,encode(value))
def digest(raw):return hashlib.sha256(raw).hexdigest()
def source_pins():
 rows=[]
 for x in EXPECTED:
  f=REPO/x['path'];a=f.stat();raw=f.read_bytes();z=f.stat()
  signature=lambda s:(s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns)
  rows.append({'path':x['path'],'bytes':len(raw),'sha256':digest(raw),
   'stableDuringRead':signature(a)==signature(z),
   'acceptedPinMatches':len(raw)==x['bytes'] and digest(raw)==x['sha256']})
 return rows
def total_size():return sum(f.stat().st_size for f in OUT.rglob('*') if f.is_file())
def inventory(root):
 rows=[]
 for f in sorted(root.rglob('*')):
  s=f.lstat()
  row={'path':str(f.relative_to(root)),'dev':s.st_dev,'ino':s.st_ino,'mode':stat.S_IMODE(s.st_mode),
       'uid':s.st_uid,'gid':s.st_gid,'bytes':s.st_size,'mtimeNs':s.st_mtime_ns,'ctimeNs':s.st_ctime_ns}
  if stat.S_ISDIR(s.st_mode):row['type']='directory'
  elif stat.S_ISREG(s.st_mode):
   row['type']='regular';row['sha256']=digest(f.read_bytes())
  else:row['type']='unsupported'
  rows.append(row)
 return {'root':str(root),'physicalRoot':str(root.resolve()),'rootStat':{'uid':root.stat().st_uid,
   'gid':root.stat().st_gid,'mode':stat.S_IMODE(root.stat().st_mode),'dev':root.stat().st_dev,
   'ino':root.stat().st_ino},'entries':rows}
# Exclusive marker prevents an accidental second execution/query.
jnew('execution-start.json',{'at':stamp(),'onlyOneExecution':True,'capBytes':CAP})
before=source_pins()
jnew('pins-before.json',before)
if not all(x['acceptedPinMatches'] and x['stableDuringRead'] for x in before):
 jnew('report.json',{'status':'ACCEPTED_PIN_GAP_BEFORE_NETWORK','nativeRequests':0,'pins':before})
 raise SystemExit(1)
assert total_size()<65536
own=Path(tempfile.mkdtemp(prefix='c03-live-rss-'))
assert own.resolve()==own and own.stat().st_uid==os.getuid()
jnew('root-before.json',inventory(own))
argv=[NODE,str(OUT/'probe.mjs'),str(REPO),str(own),str(OUT),str(OUT/'expected-pins.json')]
env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','LC_ALL':'C.UTF-8','TZ':'Asia/Taipei'}
jnew('probe.argv.json',argv)
started=stamp();observation=None;gap=[];raw_copies=[];exit_code=None;timed_out=False
try:
 try:
  completed=subprocess.run(argv,cwd=str(REPO),env=env,capture_output=True,timeout=30)
  stdout,stderr=completed.stdout,completed.stderr;exit_code=completed.returncode
 except subprocess.TimeoutExpired as e:
  stdout=e.stdout or b'';stderr=e.stderr or b'';timed_out=True
  gap.append('EXPORT_PROCESS_TIMEOUT_NO_RETRY')
 except BaseException as e:
  stdout=b'';stderr=(type(e).__name__+': '+str(e)).encode()
  gap.append('RUNTIME_START_FAILED_NO_RETRY')
 write_new('probe.stdout',stdout);write_new('probe.stderr',stderr)
 write_new('probe.exit',((str(exit_code) if exit_code is not None else 'null')+'\n').encode())
 jnew('probe.run.json',{'at':started,'finishedAt':stamp(),'argv':argv,'cwd':str(REPO),'envAllowlist':env,
  'exit':exit_code,'timeoutSeconds':30,'timedOut':timed_out,'stdoutBytes':len(stdout),'stdoutSha256':digest(stdout),
  'stderrBytes':len(stderr),'stderrSha256':digest(stderr),'caller':'existing export direct caller, not CLI flags'})
 try:observation=json.loads(stdout)
 except BaseException:gap.append('OBSERVATION_STDOUT_UNAVAILABLE')
 after_root=inventory(own);jnew('root-after.json',after_root)
 regular=[x for x in after_root['entries'] if x['type']=='regular']
 if any(x['type']=='unsupported' for x in after_root['entries']):gap.append('UNSUPPORTED_OWN_TMP_ENTRY')
 planned=sum(x['bytes'] for x in regular)
 if total_size()+planned+65536>CAP:
  gap.append('RECEIPT_CAP_WOULD_BE_EXCEEDED_NO_PARTIAL_RAW_COPY')
 elif not any(x['type']=='unsupported' for x in after_root['entries']):
  for row in regular:
   rel=row['path'];original=own/rel
   raw=original.read_bytes()
   assert len(raw)==row['bytes'] and digest(raw)==row['sha256']
   write_new('isolated-root/'+rel,raw)
   reread=(OUT/'isolated-root'/rel).read_bytes()
   raw_copies.append({'path':'isolated-root/'+rel,'bytes':len(raw),'sha256':digest(raw),
     'byteForByteReadbackMatches':reread==raw,'readbackSha256':digest(reread)})
except BaseException as e:
 gap.append('LOCAL_RECEIPT_OR_READBACK_ERROR:'+type(e).__name__+':'+str(e)[:500])
finally:
 cleanup={'at':stamp(),'root':str(own),'physicalRootBeforeCleanup':str(own.resolve()),'removed':False,'error':None}
 try:
  assert own.name.startswith('c03-live-rss-') and own.parent==Path(tempfile.gettempdir())
  assert own.resolve()==own and own.stat().st_uid==os.getuid()
  shutil.rmtree(own);cleanup['removed']=not own.exists()
 except BaseException as e:
  cleanup['error']=type(e).__name__+':'+str(e)[:500];gap.append('OWN_TMP_CLEANUP_FAILED')
 jnew('cleanup.json',cleanup)
after=source_pins();jnew('pins-after.json',after)
if before!=after or not all(x['acceptedPinMatches'] and x['stableDuringRead'] for x in after):
 gap.append('ACCEPTED_PIN_DRIFT_AFTER_RUN')
readback=[]
if observation is not None:
 c=observation.get('collector')
 if observation.get('node')!='v24.13.1':gap.append('ACTUAL_NODE24_UNCONFIRMED')
 if observation.get('nativeFetchDelegations')!=1:gap.append('NATIVE_FETCH_DELEGATION_COUNT_NOT_ONE')
 if observation.get('helperInvocations')!=1:gap.append('EXPORT_INVOCATION_COUNT_NOT_ONE')
 if observation.get('forbiddenGlobalFetchCalls')!=0:gap.append('UNEXPECTED_GLOBAL_FETCH')
 if observation.get('error'):gap.append('EXPORT_ERROR')
 if c is None:gap.append('COLLECTOR_RESULT_UNAVAILABLE')
 else:
  if c.get('cacheHit') is not False:gap.append('UNEXPECTED_CACHE_HIT')
  if len(c.get('coverage',[]))!=1 or any(x.get('source_url')!=EXACT for x in c.get('coverage',[])):
   gap.append('SINGLE_EXISTING_SOURCE_COVERAGE_MISMATCH')
  if c.get('supplementalSources') or c.get('eventCandidates') or c.get('supplementalQuarantine') or c.get('supplementalRequestReceipt') is not None:
   gap.append('UNEXPECTED_SUPPLEMENTAL_RESULT')
  for ref in c.get('sourceReceipts',[]):
   relative=ref.get('path','')
   import re
   if not re.fullmatch(r'data/raw/[a-f0-9]{64}\.txt',relative):
    gap.append('RAW_REFERENCE_PATH_INVALID');continue
   target=OUT/'isolated-root'/relative
   if not target.is_file():
    gap.append('RAW_NOT_PRESERVED');continue
   raw=target.read_bytes()
   ok=(len(raw)==ref.get('bytes') and digest(raw)==ref.get('sha256') and
       target.stem==ref.get('sha256') and ref.get('source_url')==EXACT)
   readback.append({'receipt':ref,'preservedPath':'isolated-root/'+relative,
     'actualBytes':len(raw),'actualSha256':digest(raw),'matches':ok})
   if not ok:gap.append('RAW_RECEIPT_READBACK_MISMATCH')
  if len(c.get('sourceReceipts',[]))!=1:gap.append('NO_SINGLE_VALID_RSS_RAW_RECEIPT')
  if not c.get('complete') or any(x.get('status')=='failed' for x in c.get('coverage',[])):
   gap.append('RSS_FETCH_OR_PARSE_FAILED')
if exit_code not in (0,None):gap.append('DIRECT_CALLER_EXIT_NONZERO')
narrow_ok=(not gap and len(readback)==1 and readback[0]['matches'])
status='RSS_SINGLE_SOURCE_RAW_READBACK_PASS_NARROW' if narrow_ok else 'RSS_SINGLE_SOURCE_NEGATIVE_RECEIPT_STOP'
report={'schema':'c03-live-rss-narrow-result/v1','at':stamp(),'status':status,'rootDecision':'parent/root retains final acceptance authority',
 'caller':'direct existing export; not existing CLI flags','repository':str(REPO),'acceptedFourPinsUnchanged':before==after and all(x['acceptedPinMatches'] for x in after),
 'observation':observation,'nativeExit':exit_code,'timedOut':timed_out,'executionGaps':gap,'rawReadback':readback,'preservedFiles':raw_copies,
 'ownTmpCleanup':cleanup,'selectedSourceCount':1,'configuredDefaultSourceCount':2,
 'fullConfiguredFeedCoverage':False,'finmindEvidence':False,
 'zeroScope':['FinMind','supplemental','paid_provider','credentials_reads','Podcast_models','VM','Git','install','tests','source_changes'],
 'budget':{'nativeFetchDelegationCap':1,'helperAttemptsCap':2,'perAttemptTimeoutMs':8000,'maxBodyBytes':2097152,'redirect':'manual','receiptCapBytes':CAP},
 'evidenceBoundary':'Only this selected RSS branch and local byte readback. Does not establish all feeds, useful research, FinMind transport, native formal, production, recording or release acceptance.'}
jnew('report.json',report)
native=observation.get('native',[]) if observation else []
c=observation.get('collector') if observation else None
http=native[0] if native else {}
lines=['# C03 單一中央社 RSS 真上游窄觀察','',
 '結果：'+status+'。僅一次既有 export invocation；沒有換來源或追加真 fetch。是否採用由 parent/root 判定。','',
 '- actual Node：'+str(observation.get('node') if observation else None)+'；binary：'+NODE,
 '- exact URL：'+EXACT,
 '- HTTP status：'+str(http.get('httpStatus'))+'；response URL：'+str(http.get('responseUrl')),
 '- Content-Type：'+str(http.get('contentType'))+'；Date：'+str(http.get('dateHeader')),
 '- native fetch 委派數：'+str(observation.get('nativeFetchDelegations') if observation else None)+
   '；helper fetch 呼叫：'+str(observation.get('helperFetchCalls') if observation else None)+
   '；本機擋下重試：'+str(observation.get('blockedHelperRetries') if observation else None),
 '- source pins before/after：'+str(report['acceptedFourPinsUnchanged'])+'；own/tmp 已清除：'+str(cleanup['removed']),
 '',
 'HTTP／body parse／raw readback：'+('同一合法 RSS raw 的 SHA／bytes／逐 byte readback 相符。' if narrow_ok else '保留負證據即止；不得視為 raw 已成功取得。'),
 '',
 'coverage：'+json.dumps(c.get('coverage') if c else None,ensure_ascii=False),
 'articles／usable：'+str(c.get('articles') if c else None)+'／'+str(c.get('usableArticleCount') if c else None),
 'retrieved_at：'+str(c.get('retrievedAt') if c else None),
 'helper.complete：'+str(c.get('complete') if c else None)+'；gaps：'+json.dumps(c.get('gaps') if c else None,ensure_ascii=False),
 '執行缺口：'+json.dumps(gap,ensure_ascii=False),
 '',
 'helper.complete 僅指本次單一 feed；fullConfiguredFeedCoverage=false，不代表兩個預設 feeds、文章品質、FinMind 或 native formal。原 manifest 未改值。RSS body 是 fetch 回傳的 body bytes，沒有冒稱 wire 壓縮封包或完整文章。',
 '',
 '透過既有 collectResearchNews export，明示 sources:[DEFAULT_SOURCES[0]]、supplemental:null、stockIds:[]；未執行 prepare CLI。保留原 8 秒／2MiB／manual redirect，第二 helper retry 僅在本機記錄並擋下。native 委派次數不冒稱 DNS/TCP 封包統計。',
 '',
 'FinMind／supplemental／paid provider／credentials 讀取／Podcast model／VM／Git／install／tests／source 修改皆 0。完整 raw/manifest（若存在且符合 cap）、transport 原件、argv/stdout/stderr/exit、四 pins 與 root before/after 分開保留。'
]
write_new('report.md',('\n'.join(lines)+'\n').encode())
manifest={'schema':'c03-live-rss-artifact-sha256/v1','at':stamp(),'excludeSelf':True,'capBytes':CAP,'artifacts':[]}
for f in sorted(OUT.rglob('*')):
 if f.is_file():
  raw=f.read_bytes();manifest['artifacts'].append({'path':str(f.relative_to(OUT)),'bytes':len(raw),'sha256':digest(raw)})
jnew('artifact-sha256.json',manifest)
actual=total_size()
if actual>CAP:raise RuntimeError('FINAL_RECEIPT_CAP_EXCEEDED')
print(json.dumps({'status':status,'directory':str(OUT),'bytes':actual,'cap':CAP,'node':observation.get('node') if observation else None,
 'httpStatus':http.get('httpStatus'),'responseUrl':http.get('responseUrl'),'nativeFetchDelegations':observation.get('nativeFetchDelegations') if observation else None,
 'helperFetchCalls':observation.get('helperFetchCalls') if observation else None,'rawReadbackCount':len(readback),'cleanup':cleanup['removed'],
 'executionGaps':gap,'reportSha256':digest((OUT/'report.json').read_bytes())},ensure_ascii=False))
