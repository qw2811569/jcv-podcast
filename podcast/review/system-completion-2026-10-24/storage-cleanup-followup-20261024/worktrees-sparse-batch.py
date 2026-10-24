from pathlib import Path
import os,stat,subprocess,json,hashlib,re,datetime,concurrent.futures
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');OUT=ROOT/'podcast/review/system-completion-2026-10-24/storage-cleanup-followup-20261024';MAIN=Path('/home/chenkuichen/app/jcv-podcast')
def run(a,cwd=MAIN,timeout=180,input=None):return subprocess.run(a,cwd=cwd,input=input,capture_output=True,timeout=timeout,env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'})
def write(name,data):(OUT/('worktrees-'+name)).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
inv=json.loads((OUT/'worktrees-inventory.json').read_text())['rows'];names=['bugfix-batch','bugfix-accepted','ep64-card-rescue','integrate-ep64-cards','bug-ledger-r44-integration','friday-r18-tool-ci','ep65-r6-a-reading-permission','ep65-r6-app-intake'];candidates=[r for r in inv if Path(r['path']).name in names and not r.get('manualProtection')];paths=[r['path']for r in candidates]
proc=run(['sudo','-n','python3',str(OUT/'worktrees-audit.py'),'--process'],ROOT);assert proc.returncode==0;process=json.loads(proc.stdout);write('sparse-process.json',process)
roots=[MAIN,ROOT,Path('/home/chenkuichen/.config/jcv-development'),Path('/home/chenkuichen/.config/systemd/user'),Path('/etc/systemd/system'),Path('/home/chenkuichen/app/test/scripts'),Path('/home/chenkuichen/app/test/.tmp/codex-handoffs'),Path('/home/chenkuichen/app/jcv-agent-bridge')]+[Path(r['path'])for r in inv if r.get('manualProtection')and r['path']not in (str(MAIN),str(ROOT))and Path(r['path']).exists()];roots=[r for r in roots if r.exists()];patterns=OUT/'worktrees-sparse-wt-patterns.txt';patterns.write_text('\n'.join(paths)+'\n')
args=['rg','--json','--hidden','--no-ignore','--fixed-strings','--file',str(patterns),'-g','*.py','-g','*.mjs','-g','*.js','-g','*.ts','-g','*.sh','-g','*.service','-g','*.timer','-g','*.toml','-g','*.yml','-g','*.yaml','-g','.podcast-local.json','-g','.mcp.json','-g','!**/.git/**','-g','!**/node_modules/**','-g','!**/storage-cleanup*/**','-g','!**/__pycache__/**',*[str(r)for r in roots]]
r=run(args,ROOT,timeout=120);(OUT/'worktrees-sparse-code-reference.stderr').write_bytes(r.stderr);hits=[]
for s in r.stdout.splitlines():
 item=json.loads(s)
 if item.get('type')!='match':continue
 d=item['data'];file=d['path'].get('text','');line=d['lines'].get('text','')
 for path in paths:
  if re.search(re.escape(path)+r'''(?=$|[/\s\x00"'\),:;\]])''',line)and not file.startswith(path+'/'):hits.append({'worktree':path,'file':file,'line':d['line_number'],'actualCodeOrCanonicalConfig':True})
write('sparse-code-references.json',{'roots':[str(r)for r in roots],'exit':r.returncode,'hits':hits})
alias=[]
for root in roots:
 for directory,dirs,files in os.walk(root,followlinks=False):
  for name in dirs+files:
   f=Path(directory)/name
   if not f.is_symlink():continue
   try:target=str(f.resolve(strict=False))
   except (OSError,RuntimeError):continue
   for wt in paths:
    if (target==wt or target.startswith(wt+'/'))and not str(f).startswith(wt+'/'):alias.append({'worktree':wt,'alias':str(f),'target':target})
  dirs[:]=[d for d in dirs if d not in ('.git','node_modules','__pycache__')and not d.startswith('storage-cleanup')]
write('sparse-aliases.json',alias)
results=[]
for row in candidates:
 path=Path(row['path']);name=path.name;result={k:row.get(k)for k in ['path','head','branch','commonGit','allocatedBytes','trackedDirty','nonGit','ancestorOfAcceptedRoot']};result['activeReferences']=[x for x in process['hits']if x['worktree']==str(path)];result['externalCodeReferences']=[x for x in hits if x['worktree']==str(path)];result['canonicalAliases']=[x for x in alias if x['worktree']==str(path)]
 if result['activeReferences']or result['externalCodeReferences']or result['canonicalAliases']:result['status']='HOLD_ACTIVE_CODE_OR_ALIAS';results.append(result);continue
 enabled=run(['git','config','--get','core.sparseCheckout'],path);cone=run(['git','config','--get','core.sparseCheckoutCone'],path);info=run(['git','rev-parse','--git-path','info/sparse-checkout'],path).stdout.decode().strip();patternfile=Path(info)if Path(info).is_absolute()else path/info
 result['existingSparse']={'coreSparseCheckout':enabled.stdout.decode().strip(),'cone':cone.stdout.decode().strip(),'path':str(patternfile),'exists':patternfile.exists(),'sha256':hashlib.sha256(patternfile.read_bytes()).hexdigest()if patternfile.exists()else None}
 if enabled.stdout.strip()==b'true'or patternfile.exists():result['status']='HOLD_EXISTING_SPARSE_CONFIG_REQUIRES_SEPARATE_MERGE';results.append(result);continue
 tree=run(['git','ls-tree','-rz','--full-tree','HEAD'],path).stdout;entries=[];allpaths=[]
 for entry in tree.split(b'\0'):
  if not entry:continue
  meta,namebytes=entry.split(b'\t',1);mode,typ,oid=meta.decode().split();rel=namebytes.decode();allpaths.append(rel);parts=Path(rel).parts
  if not re.match(r'^podcast/ep\d+/',rel)or Path(rel).suffix.lower()not in {'.png','.jpg','.jpeg','.webp','.mp3','.wav','.m4a','.mp4','.mov'}or any(x.lower()in {'raw','review','reviews','cowork','staged','archive','archives','evidence','snapshot','snapshots','input-snapshots'}for x in parts):continue
  f=path/rel
  try:
   st=f.lstat()
   if not stat.S_ISREG(st.st_mode)or st.st_size<262144 or st.st_nlink!=1:continue
   raw=f.read_bytes();actual=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()
   if actual!=oid:continue
   entries.append({'path':rel,'headBlob':oid,'workingBlob':actual,'mode':mode,'bytes':len(raw),'allocatedBytes':st.st_blocks*512,'links':st.st_nlink,'workingBytesEqualHEAD':True})
  except OSError:continue
 if not entries:result['status']='NO_MATCHED_LARGE_HISTORY_ASSETS';results.append(result);continue
 # A literal non-cone negative pattern per proven file; include every other path.
 def escape(s):return re.sub(r'([\\*?\[\] ])',r'\\\1',s)
 proposed=OUT/('worktrees-sparse-'+path.name+'.patterns');proposed.write_text('/*\n'+''.join('!/'+escape(e['path'])+'\n'for e in entries))
 rules=run(['git','sparse-checkout','check-rules','--no-cone','--rules-file',str(proposed),'-z'],path,input=b'\0'.join(x.encode()for x in allpaths)+b'\0');(OUT/('worktrees-sparse-'+path.name+'-check.stderr')).write_bytes(rules.stderr);included=set(x.decode()for x in rules.stdout.split(b'\0')if x);excluded=set(allpaths)-included;expected={e['path']for e in entries};assert rules.returncode==0 and excluded==expected,('CHECK_RULES_MISMATCH',str(path),rules.stderr.decode(),len(excluded),len(expected))
 assert run(['git','rev-parse','HEAD'],path).stdout.decode().strip()==row['head']
 result.update({'status':'SPARSE_HISTORY_ONLY_READY_FOR_ROOT_FRESH_CHECK','assets':entries,'assetCount':len(entries),'potentialAllocatedBytes':sum(e['allocatedBytes']for e in entries),'patternFile':str(proposed),'patternSha256':hashlib.sha256(proposed.read_bytes()).hexdigest(),'nativeCheckRules':{'exit':rules.returncode,'exactExcludedSetMatched':True,'everyOtherTrackedPathIncluded':True,'totalTrackedPaths':len(allpaths),'retainedTrackedPaths':len(included)},'nonGitUntouched':True,'sourceReviewRawAndDirtyFilesExcludedFromCandidateSet':True,'applyArgv':['git','-C',str(path),'sparse-checkout','set','--no-cone','--stdin'],'applyStdinFile':str(proposed),'restoreArgv':['git','-C',str(path),'sparse-checkout','disable'],'actualRemovedBytes':0})
 write('sparse-small-batch.json',{'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'rootsReadOnly':True,'results':results,'currentBatchReadyBytes':sum(r.get('potentialAllocatedBytes',0)for r in results),'actualRemovedBytes':0,'alreadyRetiredFiveNotRecounted':True})
 print(json.dumps({'finished':str(path),'status':result['status'],'assets':len(entries),'bytes':result['potentialAllocatedBytes']}),flush=True)
 if sum(r.get('potentialAllocatedBytes',0)for r in results)>=2000000000:break
write('sparse-small-batch.json',{'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'results':results,'currentBatchReadyBytes':sum(r.get('potentialAllocatedBytes',0)for r in results),'actualRemovedBytes':0,'alreadyRetiredFiveNotRecounted':True,'allUidProcessScanAt':process['at'],'rootFreshCheckRequired':True})
print(json.dumps({'done':True,'ready':[(r['path'],r.get('potentialAllocatedBytes'))for r in results if r['status'].startswith('SPARSE_HISTORY_ONLY')],'bytes':sum(r.get('potentialAllocatedBytes',0)for r in results),'removed':0}),flush=True)
