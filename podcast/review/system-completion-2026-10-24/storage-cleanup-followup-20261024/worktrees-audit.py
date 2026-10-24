from pathlib import Path
import subprocess,json,os,sys,time,hashlib,stat,concurrent.futures,datetime,gzip,re
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');MAIN=Path('/home/chenkuichen/app/jcv-podcast');OUT=ROOT/'podcast/review/system-completion-2026-10-24/storage-cleanup-followup-20261024'
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def write(name,data):(OUT/('worktrees-'+name)).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
def run(argv,cwd=MAIN,timeout=120):
 r=subprocess.run(argv,cwd=cwd,capture_output=True,timeout=timeout,env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'});return r.returncode,r.stdout,r.stderr
raw=run(['git','worktree','list','--porcelain'])[1];blocks=raw.decode().strip().split('\n\n');trees=[]
for block in blocks:
 d={}
 for line in block.splitlines():
  k,_,v=line.partition(' ');d[k]=v
 trees.append(d)
old=ROOT/'podcast/review/system-completion-2026-10-24/storage-cleanup-20261024/root-worktree-retirement.json';retired=[x['path'] for x in json.loads(old.read_text())['items']];assert len(retired)==5
manual=['jcv-podcast-formal','p3-system-completion-r2-20261024','p3-system-completion-20261023','p3-event-runtime-r4-20261024','p3-event-runtime-r4-review-20261024','p3-c08-b1-b3-review-20261023','p3-c08-historical-extra-review-20261023','p3-pixel-source-c11-r2-20261024','p3-pixel-source-c11-r3-20261024','p3-c14-ci-r2-20261024','p3-c14-ci-closure-r3-20261024','p3-c14-row-retention-r4-20261024','p3-c14-session-alignment-r5-20261024','p3-calendar-fresh-s1-20261024','p3-calendar-fresh-s1-review-20261024']
paths=[d['worktree'] for d in trees]
pathre=re.compile('(?:'+'|'.join(re.escape(p)for p in sorted(paths,key=len,reverse=True))+r''')(?=$|[/\s\x00"'\),:;\]])''')
if '--process' in sys.argv:
 hits=[];denied=[];count=0
 def match(raw):return list({m.group(0)for m in pathre.finditer(raw.decode(errors='replace'))})
 for proc in Path('/proc').iterdir():
  if not proc.name.isdigit():continue
  pid=int(proc.name);count+=1
  try:comm=(proc/'comm').read_text().strip()
  except OSError:comm='?'
  for field in ['cwd','root']:
   try:
    target=os.readlink(proc/field)
    for p in paths:
     if target==p or target.startswith(p+'/'):hits.append({'pid':pid,'comm':comm,'field':field,'worktree':p,'target':target})
   except PermissionError:denied.append({'pid':pid,'field':field})
   except OSError:pass
  for field in ['cmdline','environ']:
   try:
    data=(proc/field).read_bytes()
    for p in match(data):hits.append({'pid':pid,'comm':comm,'field':field,'worktree':p,'onlyMatchedPathStored':True})
   except PermissionError:denied.append({'pid':pid,'field':field})
   except OSError:pass
  try:
   for fd in (proc/'fd').iterdir():
    try:target=os.readlink(fd)
    except OSError:continue
    for p in paths:
     if target==p or target.startswith(p+'/'):hits.append({'pid':pid,'comm':comm,'field':'fd/'+fd.name,'worktree':p,'target':target})
  except PermissionError:denied.append({'pid':pid,'field':'fd'})
  except OSError:pass
 print(json.dumps({'at':now(),'scannerUid':os.geteuid(),'processes':count,'hits':hits,'permissionDenied':denied}));sys.exit()
write('start.json',{'at':now(),'rootHead':run(['git','rev-parse','HEAD'],ROOT)[1].decode().strip(),'alreadyRetiredNotRecounted':retired,'mutations':'only worktrees-* audit evidence; no removal/sparse/ref/cache/index changes','manualProtectedNames':manual})
def info(d):
 path=d['worktree'];p=Path(path);row={'path':path,'head':d.get('HEAD'),'branch':d.get('branch','').removeprefix('refs/heads/'),'detached':'detached'in d,'exists':p.is_dir(),'alreadyRetired':path in retired,'manualProtection':p.name in manual or p==MAIN}
 if not p.is_dir():row['decision']='MISSING_OR_PRUNABLE_NO_RECLAIM';return row
 row['device']=p.stat().st_dev;row['commonGit']=str(Path(run(['git','rev-parse','--path-format=absolute','--git-common-dir'],p)[1].decode().strip()))
 row['recoveryCommand']=['git','-C',str(MAIN),'worktree','add','--detach',path,row['head']]
 if row['manualProtection']:row['decision']='HOLD_EXPLICIT_ACTIVE_SOURCE_NATIVE_OR_ARCHIVE';return row
 code,status,err=run(['git','status','--porcelain=v1','-z','--untracked-files=all','--ignored=matching'],p)
 row['statusExit']=code;row['statusRawSha256']=hashlib.sha256(status).hexdigest();parsed=[]
 for item in status.split(b'\0'):
  if len(item)<3:continue
  prefix=item[:2].decode(errors='replace');name=item[3:].decode(errors='replace');parsed.append({'status':prefix,'path':name})
 row['trackedDirty']=[x for x in parsed if x['status'] not in ('??','!!')];row['nonGit']=[x for x in parsed if x['status'] in ('??','!!')]
 for item in row['nonGit']:
  f=p/item['path']
  try:
   st=f.lstat();item.update({'type':'symlink'if stat.S_ISLNK(st.st_mode)else'directory'if stat.S_ISDIR(st.st_mode)else'file','bytes':st.st_size,'allocatedBytes':st.st_blocks*512})
   if f.is_symlink():item['target']=os.readlink(f)
   elif f.is_file() and st.st_size<1048576:item['sha256']=hashlib.sha256(f.read_bytes()).hexdigest()
  except OSError as e:item['readError']=type(e).__name__
 row['ancestorOfAcceptedRoot']=run(['git','merge-base','--is-ancestor',row['head'],'e4989b023263120d6d7c4f9f15d6d3a5c683f1a3'],p)[0]==0
 refs=run(['git','for-each-ref','--format=%(refname)','--contains',row['head'],'refs/heads','refs/tags','refs/remotes'],p);row['anchoredRefs']=refs[1].decode().splitlines()
 du=run(['du','--summarize','--one-file-system','--block-size=1',path],timeout=180);row['allocatedBytes']=int(du[1].split()[0])if du[0]==0 else None;row['duExit']=du[0]
 row['decision']='FRESH_SCREEN_CLEAN'if code==0 and not row['trackedDirty'] and not row['nonGit'] else'HOLD_DIRTY_OR_UNIQUE_UNTRACKED_IGNORED'
 return row
with concurrent.futures.ThreadPoolExecutor(max_workers=4)as ex:rows=list(ex.map(info,trees))
write('inventory.json',{'at':now(),'rows':rows,'retiredNotCounted':retired});print(json.dumps({'phase':'inventory','trees':len(rows),'clean':sum(r['decision']=='FRESH_SCREEN_CLEAN'for r in rows),'explicitHold':sum(r.get('manualProtection',False)for r in rows)},ensure_ascii=False),flush=True)
# Same-UID and, if already permitted, root read-only /proc scan. No env values or full argv are emitted.
proc=run([sys.executable,str(Path(__file__).resolve()),'--process'],ROOT,timeout=180);write('process-user.json',json.loads(proc[1]));sudo=run(['sudo','-n',sys.executable,str(Path(__file__).resolve()),'--process'],ROOT,timeout=180)
if sudo[0]==0:process=json.loads(sudo[1]);write('process-all.json',process)
else:process=json.loads(proc[1]);write('process-coverage.json',{'sudoReadOnlyExit':sudo[0],'stderrType':'noninteractive read-only elevation unavailable','userCoverageOnly':True})
# Canonical/hardcoded reference roots; inventory-only storage receipts are not runtime dependencies.
refroots=[MAIN,ROOT,Path('/home/chenkuichen/.config/jcv-development'),Path('/home/chenkuichen/.config/systemd/user'),Path('/etc/systemd/system'),Path('/home/chenkuichen/app/test/scripts'),Path('/home/chenkuichen/app/test/.tmp/codex-handoffs'),Path('/home/chenkuichen/app/jcv-agent-bridge')]
refroots += [Path(r['path'])for r in rows if r.get('manualProtection')and Path(r['path'])not in refroots and Path(r['path']).is_dir()]
refroots=[p for p in refroots if p.exists()];referencepaths=[r['path']for r in rows if not r.get('manualProtection')and r['exists']]
refre=re.compile('(?:'+'|'.join(re.escape(p)for p in sorted(referencepaths,key=len,reverse=True))+r''')(?=$|[/\s\x00"'\),:;\]])''')
(OUT/'worktrees-path-patterns.txt').write_text('\n'.join(referencepaths)+'\n')
cmd=['rg','--files-with-matches','--hidden','--no-ignore','--fixed-strings','--file',str(OUT/'worktrees-path-patterns.txt'),'-g','!**/.git/**','-g','!**/node_modules/**','-g','!**/__pycache__/**','-g','!**/storage-cleanup*/**','-g','!**/error.log',*[str(x)for x in refroots]]
rc,out,err=run(cmd,ROOT,timeout=240);(OUT/'worktrees-reference-scan.stderr').write_bytes(err);refhits=[]
codeext={'.py','.mjs','.js','.ts','.sh','.service','.timer','.toml','.yaml','.yml'}
for filename in sorted(set(out.decode().splitlines())):
 f=Path(filename)
 try:data=f.read_bytes();text=data.decode('utf8')
 except (OSError,UnicodeDecodeError):continue
 for i,line in enumerate(text.splitlines()):
  matched=list({m.group(0)for m in refre.finditer(line)})
  if not matched:continue
  canonicalConfig=str(f).startswith('/home/chenkuichen/.config/')or str(f).startswith('/etc/systemd/')or f.name in ('.podcast-local.json','.mcp.json','config.toml')
  kind='ACTUAL_CODE_OR_CANONICAL_CONFIG'if f.suffix in codeext or canonicalConfig else'HISTORICAL_METADATA_RESTORABLE_BY_LOCATOR'
  for path in matched:refhits.append({'worktree':path,'file':filename,'line':i+1,'kind':kind,'matchedPathOnly':True})
write('references.json',{'at':now(),'roots':[str(x)for x in refroots],'rgExit':rc,'hits':refhits,'excluded':'storage-cleanup inventory receipts, node_modules, .git, __pycache__, error.log; plain metadata is not a hard dependency'})
# Canonical shallow symlink aliases, without following any symlink directories.
alias=[];seen=set()
for root in refroots:
 for directory,dirs,files in os.walk(root,followlinks=False):
  dirs[:]=[d for d in dirs if d not in ('.git','node_modules','__pycache__')and not d.startswith('storage-cleanup')]
  for name in dirs+files:
   f=Path(directory)/name
   if not f.is_symlink()or str(f)in seen:continue
   seen.add(str(f))
   try:target=str(f.resolve(strict=False))
   except (OSError,RuntimeError):continue
   for wt in paths:
    if target==wt or target.startswith(wt+'/'):alias.append({'alias':str(f),'target':target,'worktree':wt})
write('aliases.json',{'at':now(),'aliases':alias,'symlinksScanned':len(seen)})
for row in rows:
 if not row['exists']or row.get('manualProtection'):continue
 path=row['path'];row['activeReferences']=[x for x in process['hits']if x['worktree']==path];row['codeReferences']=[x for x in refhits if x['worktree']==path and x['kind']=='ACTUAL_CODE_OR_CANONICAL_CONFIG'and not x['file'].startswith(path+'/')];row['metadataReferences']=[x for x in refhits if x['worktree']==path and x['kind'].startswith('HISTORICAL')];row['canonicalAliases']=[x for x in alias if x['worktree']==path and not x['alias'].startswith(path+'/')]
 if row['decision']!='FRESH_SCREEN_CLEAN':continue
 if row['activeReferences']or row['codeReferences']or row['canonicalAliases']:row['decision']='HOLD_LIVE_CODE_OR_ALIAS_REFERENCE';continue
 if not row['anchoredRefs']:row['decision']='HOLD_HEAD_NOT_ANCHORED_IN_PRESERVED_REF';continue
 if not row['ancestorOfAcceptedRoot']:row['decision']='SEALED_CLEAN_NEEDS_EXPLICIT_CLOSED_OR_REJECT_OWNER';continue
 row['decision']='ELIGIBLE_FOR_ROOT_FRESH_NO_FORCE_RETIREMENT'
 # Exact Git blob/mode verification for actually eligible clean source trees only.
 code,tree,_=run(['git','ls-tree','-rz','--full-tree','HEAD'],Path(path));checks=[];errors=[];algo=run(['git','rev-parse','--show-object-format'],Path(path))[1].decode().strip()
 for entry in tree.split(b'\0'):
  if not entry:continue
  meta,name=entry.split(b'\t',1);mode,typ,oid=meta.decode().split();rel=name.decode();f=Path(path)/rel
  try:
   st=f.lstat();raw=os.readlink(f).encode()if stat.S_ISLNK(st.st_mode)else f.read_bytes();actual=hashlib.new(algo,b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest();ok=actual==oid;modeok=(mode=='120000'and stat.S_ISLNK(st.st_mode))or(mode in ('100644','100755')and stat.S_ISREG(st.st_mode)and bool(st.st_mode&0o111)==(mode=='100755'))
   checks.append({'path':rel,'mode':mode,'oid':oid,'bytes':len(raw),'blobMatched':ok,'modeMatched':modeok})
   if not ok or not modeok:errors.append(rel)
  except OSError as e:errors.append(rel+':'+type(e).__name__)
 slug=Path(path).name;manifest=OUT/('worktrees-exact-'+slug+'.json.gz')
 with gzip.open(manifest,'wt')as f:json.dump(checks,f,separators=(',',':'))
 row['trackedExactVerification']={'files':len(checks),'errors':errors,'manifest':str(manifest),'manifestSha256':hashlib.sha256(manifest.read_bytes()).hexdigest()}
 if errors:row['decision']='HOLD_TRACKED_BLOB_OR_MODE_MISMATCH'
write('final-candidates.json',{'at':now(),'rootHeadAtStart':'e4989b023263120d6d7c4f9f15d6d3a5c683f1a3','rootHeadAtEnd':run(['git','rev-parse','HEAD'],ROOT)[1].decode().strip(),'processCoverage':{'uid':process['scannerUid'],'processes':process['processes'],'permissionDeniedCount':len(process['permissionDenied'])},'rows':rows,'alreadyRetiredExcluded':retired,'actualReclaimedBytes':0,'rootMustFreshCheckBeforeNoForceRemove':True})
from collections import Counter
print(json.dumps({'phase':'complete','decisions':dict(Counter(r['decision']for r in rows)),'eligible':[{'path':r['path'],'allocatedBytes':r.get('allocatedBytes')}for r in rows if r['decision']=='ELIGIBLE_FOR_ROOT_FRESH_NO_FORCE_RETIREMENT'],'actualRemoved':0},ensure_ascii=False),flush=True)
