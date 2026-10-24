from pathlib import Path
import subprocess,os,stat,json,hashlib,gzip,tarfile,datetime,sys,concurrent.futures
MAIN=Path('/home/chenkuichen/app/jcv-podcast');ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');OUT=ROOT/'podcast/review/system-completion-2026-10-24/storage-cleanup-followup-20261024';TARGETS=[Path('/mnt/data/worktrees')/s for s in ['p3-friday-r6-fixture','p3-friday-r6-integrated','p3-friday-r7-journal']]
def now():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def run(args,cwd=MAIN,input=None,check=True):
 p=subprocess.run(args,cwd=cwd,input=input,capture_output=True,timeout=240,env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'})
 if check:assert p.returncode==0,(args,p.returncode,p.stderr[:500])
 return p

def save(name,o):
 p=OUT/('worktrees-data-'+name);p.write_text(json.dumps(o,ensure_ascii=False,indent=2)+'\n');return p
if '--process' in sys.argv:
 ref=json.loads((OUT/'worktrees-data-references.json').read_text());scripts={r['file']for r in ref['hits']};hits=[];denied=[];count=0
 def matched(raw):
  s=raw.decode(errors='replace');return [str(p)for p in TARGETS if str(p)in s]+[p for p in scripts if p in s]
 for p in Path('/proc').iterdir():
  if not p.name.isdigit():continue
  count+=1
  try:comm=(p/'comm').read_text().strip()
  except OSError:comm='?'
  for field in ['cmdline','environ']:
   try:
    for match in matched((p/field).read_bytes()):hits.append({'pid':int(p.name),'comm':comm,'field':field,'matchedPath':match})
   except PermissionError:denied.append({'pid':int(p.name),'field':field})
   except OSError:pass
  for field in ['cwd','root']:
   try:
    target=os.readlink(p/field)
    for wt in TARGETS:
     if target==str(wt)or target.startswith(str(wt)+'/'):hits.append({'pid':int(p.name),'comm':comm,'field':field,'matchedPath':str(wt)})
   except PermissionError:denied.append({'pid':int(p.name),'field':field})
   except OSError:pass
  try:
   for f in (p/'fd').iterdir():
    try:target=os.readlink(f)
    except OSError:continue
    for wt in TARGETS:
     if target==str(wt)or target.startswith(str(wt)+'/'):hits.append({'pid':int(p.name),'comm':comm,'field':'fd/'+f.name,'matchedPath':str(wt)})
  except PermissionError:denied.append({'pid':int(p.name),'field':'fd'})
  except OSError:pass
 print(json.dumps({'at':now(),'uid':os.geteuid(),'processes':count,'permissionDenied':denied,'hits':hits}));sys.exit()
with tarfile.open(OUT/'worktrees-large-raws.tar.gz')as t:
 inv=json.load(t.extractfile('worktrees-inventory.json'))['rows'];priorrefs=json.load(t.extractfile('worktrees-references.json'))
roots=[Path(p)for p in priorrefs['roots']if Path(p).exists()];patterns=OUT/'worktrees-data-patterns.txt';patterns.write_text('\n'.join(str(p)for p in TARGETS)+'\n')
cmd=['rg','--json','--hidden','--no-ignore','--fixed-strings','--file',str(patterns),'-g','*.py','-g','*.mjs','-g','*.js','-g','*.ts','-g','*.sh','-g','*.service','-g','*.timer','-g','*.toml','-g','*.yaml','-g','*.yml','-g','.podcast-local.json','-g','.mcp.json','-g','!**/.git/**','-g','!**/node_modules/**','-g','!**/__pycache__/**','-g','!**/storage-cleanup*/**',*[str(p)for p in roots]]
r=run(cmd,ROOT,check=False);assert r.returncode in(0,1);assert not r.stderr,(r.returncode,r.stderr[:500]);hits=[]
for line in r.stdout.splitlines():
 o=json.loads(line)
 if o.get('type')!='match':continue
 d=o['data'];f=d['path']['text'];s=d['lines'].get('text','')
 for wt in TARGETS:
  if str(wt)not in s or f.startswith(str(wt)+'/'):continue
  hits.append({'worktree':str(wt),'file':f,'line':d['line_number'],'classification':'ARCHIVED_REVIEW_CODE'if '/podcast/review/'in f else'LIVE_SOURCE_OR_CANONICAL_CONFIG_HOLD'})
assert all(x['classification']=='ARCHIVED_REVIEW_CODE'for x in hits),hits
save('references.json',{'at':now(),'rgExit':r.returncode,'roots':[str(p)for p in roots],'hits':hits,'fullMatchedLinesOmitted':True,'priorMetadataCount':{str(p):sum(x['worktree']==str(p)and x['kind'].startswith('HISTORICAL')for x in priorrefs['hits'])for p in TARGETS},'archive':'worktrees-large-raws.tar.gz','archiveMember':'worktrees-references.json'})
proc=json.loads(run(['sudo','-n','python3',str(Path(__file__)),'--process'],ROOT).stdout);save('process.json',proc);assert proc['uid']==0 and not proc['permissionDenied']and not proc['hits'],proc
# Inspect symlinks before pruning directory names, including node_modules aliases.
alias=[];seen=set();allwt=[Path(l[9:])for l in run(['git','worktree','list','--porcelain']).stdout.decode().splitlines()if l.startswith('worktree ')];aliasroots=list(dict.fromkeys(roots+allwt))
for root in aliasroots:
 if not root.is_dir():continue
 for directory,dirs,files in os.walk(root,followlinks=False):
  for name in dirs+files:
   f=Path(directory)/name
   if str(f)in seen or not f.is_symlink():continue
   seen.add(str(f))
   try:
    literal=os.readlink(f);lexical=os.path.normpath(literal if os.path.isabs(literal)else str(f.parent/literal));resolved=str(f.resolve(strict=False))
   except(OSError,RuntimeError):continue
   for wt in TARGETS:
    if (lexical==str(wt)or lexical.startswith(str(wt)+'/')or resolved==str(wt)or resolved.startswith(str(wt)+'/'))and not str(f).startswith(str(wt)+'/'):
     st=f.lstat();ts=f.stat();alias.append({'worktree':str(wt),'link':str(f),'literalTarget':literal,'lexicalTarget':lexical,'currentRealpath':resolved,'linkInode':st.st_ino,'linkDevice':st.st_dev,'linkMode':oct(stat.S_IMODE(st.st_mode)),'targetInode':ts.st_ino,'targetDevice':ts.st_dev,'symlinkTargetBytesSha256':hashlib.sha256(literal.encode()).hexdigest()})
  dirs[:]=[d for d in dirs if d not in('.git','node_modules','__pycache__')and not d.startswith('storage-cleanup')]
save('aliases.json',{'at':now(),'roots':[str(p)for p in aliasroots],'symlinksScanned':len(seen),'hits':alias})
canonical=MAIN/'node_modules';canonicalreal=str(canonical.resolve(strict=True));cs=canonical.stat();anchors=[]
for rel in ['.package-lock.json','playwright/package.json','playwright-core/package.json','puppeteer-core/package.json']:
 f=canonical/rel
 if not f.is_file():continue
 b=f.read_bytes();s=f.stat();anchors.append({'relativePath':rel,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'targetDevice':s.st_dev,'targetInode':s.st_ino})
external=[a for a in alias if not any(a['link'].startswith(str(wt)+'/')for wt in TARGETS)];assert all(a['link'].endswith('/node_modules')and a['currentRealpath']==canonicalreal and a['targetDevice']==cs.st_dev and a['targetInode']==cs.st_ino for a in alias)
redirects=[]
for a in external:
 f=Path(a['link']);anchorproof=[]
 for x in anchors:
  raw=(f/x['relativePath']).read_bytes();s=(f/x['relativePath']).stat();assert hashlib.sha256(raw).hexdigest()==x['sha256']and s.st_dev==x['targetDevice']and s.st_ino==x['targetInode'];anchorproof.append(x)
 redirects.append({**a,'proposedDirectTarget':str(canonical),'proposedRealpath':canonicalreal,'proposedTargetDevice':cs.st_dev,'proposedTargetInode':cs.st_ino,'resolutionAndDependencyObjectIdentityExact':True,'dependencyAnchorBytes':anchorproof,'onlyChange':'replace this generated symlink atomically after root fresh checks; never modify target content','restoreOriginalLiteralTarget':a['literalTarget'],'restoreOriginalInodePossible':False,'restoreNote':'restore original literal target with atomic symlink replacement; old inode recorded as precondition, not reproducible'})
rows=[]
for wt in TARGETS:
 idx,row=next((i,r)for i,r in enumerate(inv)if r['path']==str(wt));assert not row.get('manualProtection');head=run(['git','rev-parse','HEAD'],wt).stdout.decode().strip();assert head==row['head'];before=run(['git','status','--porcelain=v1','-z','--untracked-files=all','--ignored=matching'],wt).stdout;assert before==b'?? node_modules\0'
 link=wt/'node_modules';ls=link.lstat();assert stat.S_ISLNK(ls.st_mode);lt=os.readlink(link);assert str(link.resolve(strict=True))==canonicalreal;assert link.stat().st_dev==cs.st_dev and link.stat().st_ino==cs.st_ino
 manifest=[]
 for entry in run(['git','ls-tree','-rz','--full-tree','HEAD'],wt).stdout.split(b'\0'):
  if not entry:continue
  m,rel=entry.split(b'\t',1);mode,typ,oid=m.decode().split();f=wt/rel.decode();s=f.lstat();b=os.readlink(f).encode()if stat.S_ISLNK(s.st_mode)else f.read_bytes();actual=hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest();assert actual==oid and typ=='blob',(str(wt),str(f));assert(mode=='120000'and stat.S_ISLNK(s.st_mode))or(mode in('100644','100755')and stat.S_ISREG(s.st_mode)and bool(s.st_mode&0o111)==(mode=='100755'))
  manifest.append({'path':rel.decode(),'headMode':mode,'headBlob':oid,'workingBlob':actual,'sha256':hashlib.sha256(b).hexdigest(),'bytes':s.st_size,'allocatedBytes':s.st_blocks*512,'device':s.st_dev,'inode':s.st_ino,'nlink':s.st_nlink,'workingMode':oct(stat.S_IMODE(s.st_mode))})
 mf=OUT/('worktrees-data-'+wt.name+'-manifest.json.gz');mf.write_bytes(gzip.compress(json.dumps(manifest,separators=(',',':')).encode(),mtime=0));assert run(['git','status','--porcelain=v1','-z','--untracked-files=all','--ignored=matching'],wt).stdout==before and run(['git','rev-parse','HEAD'],wt).stdout.decode().strip()==head
 refs=run(['git','for-each-ref','--contains',head,'--format=%(refname)','refs/heads','refs/remotes','refs/tags'],wt).stdout.decode().splitlines();assert refs
 roothead=run(['git','rev-parse','HEAD'],ROOT).stdout.decode().strip();anc=run(['git','merge-base','--is-ancestor',head,roothead],wt,check=False);assert anc.returncode==0
 du=int(run(['du','--summarize','--one-file-system','--block-size=1',str(wt)]).stdout.split()[0]);branch=run(['git','branch','--show-current'],wt).stdout.decode().strip();common=run(['git','rev-parse','--path-format=absolute','--git-common-dir'],wt).stdout.decode().strip();assert common==str(MAIN/'.git')
 rows.append({'path':str(wt),'head':head,'branch':branch,'commonGit':common,'archiveInventoryIndex':idx,'sourceAndEvidenceAllTrackedExact':True,'trackedCount':len(manifest),'manifestPath':str(mf),'manifestSha256':hashlib.sha256(mf.read_bytes()).hexdigest(),'allocatedBytes':du,'device':wt.stat().st_dev,'dataDevice':Path('/mnt/data').stat().st_dev,'trackedClean':True,'onlyNonGitGeneratedNodeModulesSymlink':{'path':str(link),'literalTarget':lt,'realpath':canonicalreal,'linkDevice':ls.st_dev,'linkInode':ls.st_ino,'bytes':ls.st_size,'allocatedBytes':ls.st_blocks*512,'targetDevice':cs.st_dev,'targetInode':cs.st_ino},'beforeAfterStatusSha256':hashlib.sha256(before).hexdigest(),'integratedAncestorOfRoot':roothead,'anchoredRefs':refs,'activeReferences':[],'externalNonReviewCodeReferences':[],'archivedReviewReferenceLocator':'worktrees-data-references.json','aliasPrecondition':'worktrees-data-redirect-plan.json; root must redirect external alias first, retire r7 before r6-fixture','rootNoForceRemoveArgv':['git','-C',str(MAIN),'worktree','remove',str(wt)],'noForcePrecondition':'after root fresh validation, unlink only this verified generated node_modules symlink; otherwise Git will refuse untracked symlink','restoreArgv':['git','-C',str(MAIN),'worktree','add','--detach',str(wt),head],'restoreGeneratedLinkLiteralTarget':lt,'actualRemovedBytes':0})
 print(json.dumps({'verified':str(wt),'tracked':len(manifest),'allocated':du}),flush=True)
save('redirect-plan.json',{'at':now(),'canonicalNodeModules':str(canonical),'canonicalRealpath':canonicalreal,'canonicalTargetDevice':cs.st_dev,'canonicalTargetInode':cs.st_ino,'externalRedirects':redirects,'internalBatchAliases':[a for a in alias if a not in external],'dependencyAnchors':anchors,'rootSuggestedOrder':['fresh source/ref/status/process/aliases and link-object checks','atomically redirect only external friday-r8-typed/node_modules to canonical main/node_modules; compare realpath/stat/anchor SHA before-after','unlink own verified generated node_modules and no-force retire r7-journal','unlink own verified generated node_modules and no-force retire r6-fixture','unlink own verified generated node_modules and no-force retire r6-integrated'],'actualAliasesChanged':0,'actualWTsRemoved':0})
ready=save('three-ready.json',{'at':now(),'status':'THREE_SOURCE_EXACT_CONDITIONAL_READY_FOR_ROOT_ALIAS_REDIRECT_THEN_NO_FORCE_REMOVE','rows':rows,'potentialDataAllocatedBytes':sum(r['allocatedBytes']for r in rows),'allUidProcessAt':proc['at'],'redirectPlan':'worktrees-data-redirect-plan.json','references':'worktrees-data-references.json','aliases':'worktrees-data-aliases.json','rootFreshCheckRequired':True,'actualRemovedBytes':0,'actualAliasesChanged':0,'newEvidenceLimitBytes':5000000})
newfiles=list(OUT.glob('worktrees-data-*'));newbytes=sum(p.stat().st_size for p in newfiles if p.is_file());assert newbytes<=5000000,newbytes
print(json.dumps({'ready':str(ready),'sha256':hashlib.sha256(ready.read_bytes()).hexdigest(),'potentialDataAllocatedBytes':sum(r['allocatedBytes']for r in rows),'newEvidenceBytes':newbytes,'externalRedirects':len(redirects),'removed':0}),flush=True)
