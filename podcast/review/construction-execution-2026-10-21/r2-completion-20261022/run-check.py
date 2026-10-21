from pathlib import Path
import os,pwd,sys,json,datetime,subprocess,hashlib,time,re,shutil
root=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022')
out=Path(__file__).resolve().parent
label=sys.argv[1]; files=sys.argv[2:]
owner=pwd.getpwnam('chenkuichen')
node=shutil.which('node')
assert node, 'configured node prerequisite missing'
child_path=str(Path(node).parent)+':/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
before={str(p.relative_to(root)):sha(p) for p in (root/'scripts/friday-operator').glob('native_*.py')}
results=[]
for file in files:
 path=root/'scripts/friday-operator'/file
 cmd=['sudo','-n','setpriv','--reuid='+str(owner.pw_uid),'--regid='+str(owner.pw_gid),'--clear-groups','/usr/bin/env','PATH='+child_path,'/usr/bin/python3','-I','-B',str(path)]
 started=datetime.datetime.now(datetime.timezone.utc).isoformat(); start=time.monotonic()
 cp=subprocess.run(cmd,cwd=root,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
 logfile=out/(label+'-'+file+'.log');logfile.write_bytes(cp.stdout)
 txt=cp.stdout.decode(errors='replace');counts=re.findall(r'Ran (\d+) tests?',txt)
 skip=re.findall(r'skipped=(\d+)',txt)
 row={'file':file,'command':cmd,'startedAt':started,'seconds':round(time.monotonic()-start,3),'exit':cp.returncode,'ran':int(counts[-1]) if counts else None,'skip':int(skip[-1]) if skip else 0,'log':logfile.name,'logSha256':sha(logfile)}
 results.append(row);print(json.dumps(row),flush=True)
receipt={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'tier':'local-owner-clear-groups; native iff specific test actually invokes native helper','sourceBefore':before,'sourceAfter':{str(p.relative_to(root)):sha(p) for p in (root/'scripts/friday-operator').glob('native_*.py')},'results':results}
receipt['sourceStable']=receipt['sourceBefore']==receipt['sourceAfter'];receipt['allPass']=bool(results) and all(r['exit']==0 for r in results)
(out/(label+'-receipt.json')).write_text(json.dumps(receipt,indent=2)+'\n')
raise SystemExit(0 if receipt['allPass'] and receipt['sourceStable'] else 1)
