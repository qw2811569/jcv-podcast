import pathlib, subprocess, hashlib, json, sys, os
OUT=pathlib.Path(__file__).parent
C=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-combined-review-20261023')
P=OUT.parent/'C04-C05-event-runtime-adapter/combined-review-package.json'
def digest(b): return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def git(root,*args): return subprocess.check_output(['git','--no-optional-locks','-C',str(root),*args])
def snapshot(tag):
 p=json.loads(P.read_text()); paths=p['changed_paths']+['podcast/tools/check-cowork-brief.test.mjs']
 roots=[C, pathlib.Path('/home/chenkuichen/app/jcv-podcast'), OUT.parents[4]]
 data={'node':subprocess.check_output(['node','--version']).decode().strip(),'candidate':str(C),'files':{x:digest((C/x).read_bytes()) for x in paths},'roots':{str(r):{'head':git(r,'rev-parse','HEAD').decode().strip(),'status':git(r,'status','--porcelain=v1','--untracked-files=no').decode(),'diff':digest(git(r,'diff','HEAD','--binary'))} for r in roots}, 'staged_diff':digest(git(C,'diff','--cached','--binary')),'unstaged_diff':digest(git(C,'diff','--binary')),'C06_helper_exists':(C/'podcast/tools/prepare-prior-debt.mjs').exists()}
 data['package_pins_match']=all(data['files'][x['path']]=={'bytes':x['bytes'],'sha256':x['sha256']} for x in p['source_and_test_pins'])
 data['inputs']={str(f):digest(f.read_bytes()) for f in [P,*map(pathlib.Path,p['specs']),*map(pathlib.Path,p['native_diffs']),pathlib.Path(p['component_diff']),pathlib.Path(p['assembly_receipt'])]}
 (OUT/f'{tag}.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
snapshot(sys.argv[1])
