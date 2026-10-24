from pathlib import Path
import os,stat,subprocess,json,hashlib,concurrent.futures,gzip,datetime
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');MAIN=Path('/home/chenkuichen/app/jcv-podcast');OUT=ROOT/'podcast/review/system-completion-2026-10-24/storage-cleanup-followup-20261024';names=['p3-event-runtime-adapter-base-20261023','p3-event-runtime-r2-review-20261024','p3-event-runtime-r3-review-20261024','worktree'];rows=json.loads((OUT/'worktrees-six-clean-summary.json').read_text())['rows'];rows=[r for r in rows if Path(r['path']).name in names];assert len(rows)==4

def run(a,cwd=MAIN):return subprocess.run(a,cwd=cwd,capture_output=True,check=True,env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'})
proc=run(['sudo','-n','python3',str(OUT/'worktrees-audit.py'),'--process'],ROOT);process=json.loads(proc.stdout);(OUT/'worktrees-four-fresh-process.json').write_text(json.dumps(process,indent=2)+'\n');assert process['scannerUid']==0 and not process['permissionDenied']
alias=json.loads((OUT/'worktrees-aliases.json').read_text())['aliases'];out=[]
def verify(row):
 p=Path(row['path']);head=run(['git','rev-parse','HEAD'],p).stdout.decode().strip();assert head==row['head'];status=run(['git','status','--porcelain=v1','-z','--untracked-files=all','--ignored=matching'],p).stdout;assert not status
 active=[r for r in process['hits']if r['worktree']==str(p)];aliases=[r for r in alias if r['worktree']==str(p)and not r['alias'].startswith(str(p)+'/')];assert not active and not aliases
 tree=run(['git','ls-tree','-rz','--full-tree','HEAD'],p).stdout;manifest=[];total=0
 for item in tree.split(b'\0'):
  if not item:continue
  meta,name=item.split(b'\t',1);mode,typ,oid=meta.decode().split();rel=name.decode();f=p/rel;st=f.lstat();raw=os.readlink(f).encode()if stat.S_ISLNK(st.st_mode)else f.read_bytes();actual=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest();assert oid==actual,(str(p),rel)
  modeok=(mode=='120000'and stat.S_ISLNK(st.st_mode))or(mode in ['100644','100755']and stat.S_ISREG(st.st_mode)and bool(st.st_mode&0o111)==(mode=='100755'));assert modeok,(str(p),rel,mode)
  manifest.append({'path':rel,'headMode':mode,'headBlob':oid,'workingBlob':actual,'bytes':st.st_size,'allocatedBytes':st.st_blocks*512,'device':st.st_dev,'inode':st.st_ino,'nlink':st.st_nlink,'mode':oct(stat.S_IMODE(st.st_mode))});total+=st.st_blocks*512
 f=OUT/('worktrees-four-'+p.parent.name+'-'+p.name+'.json.gz')
 with gzip.open(f,'wt')as z:json.dump(manifest,z,separators=(',',':'))
 du=run(['du','--summarize','--one-file-system','--block-size=1',str(p)]).stdout;allocated=int(du.split()[0]);refs=run(['git','for-each-ref','--contains',head,'--format=%(refname)','refs/heads','refs/remotes','refs/tags'],p).stdout.decode().splitlines();assert refs;assert run(['git','rev-parse','HEAD'],p).stdout.decode().strip()==head;assert not run(['git','status','--porcelain=v1','-z','--untracked-files=all','--ignored=matching'],p).stdout
 result={'path':str(p),'head':head,'branch':row['branch'],'commonGit':row['commonGit'],'sourceAndEvidenceAllTrackedExact':True,'trackedCount':len(manifest),'manifestPath':str(f),'manifestSha256':hashlib.sha256(f.read_bytes()).hexdigest(),'allocatedBytes':allocated,'trackedRegularAndSymlinkAllocatedBytes':total,'device':p.stat().st_dev,'rootDevice':Path('/').stat().st_dev,'statusTrackedUntrackedIgnoredEmpty':True,'activeReferences':active,'canonicalAliases':aliases,'allUidProcessAt':process['at'],'anchoredRefs':refs,'protectionResolution':'root explicitly authorizes retirement; C04 owner confirms old rejected probes/reference scripts historical-only; no current S2/accepted/control reads/calls; branch-close likewise authorized','rootFreshNoForceRemoveArgv':['git','-C',str(MAIN),'worktree','remove',str(p)],'restoreArgv':['git','-C',str(MAIN),'worktree','add','--detach',str(p),head],'actualReclaimedBytes':0}
 print(json.dumps({'verified':str(p),'tracked':len(manifest),'allocated':allocated}),flush=True);return result
with concurrent.futures.ThreadPoolExecutor(max_workers=2)as ex:out=list(ex.map(verify,rows))
f=OUT/'worktrees-four-ready.json';f.write_text(json.dumps({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'FOUR_SOURCE_EXACT_READY_FOR_ROOT_FRESH_NO_FORCE_REMOVE','rows':out,'potentialAllocatedBytes':sum(r['allocatedBytes']for r in out),'actualRemovedBytes':0,'notPreviousFive':True},ensure_ascii=False,indent=2)+'\n');print(json.dumps({'readyFile':str(f),'count':len(out),'potentialAllocatedBytes':sum(r['allocatedBytes']for r in out),'actualRemovedBytes':0}),flush=True)
