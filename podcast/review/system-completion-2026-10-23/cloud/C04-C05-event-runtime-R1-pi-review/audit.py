import pathlib, subprocess, hashlib, json, sys
O=pathlib.Path(__file__).parent
P=O.parent/'C04-C05-event-runtime-R1/review-package.json'
p=json.loads(P.read_text());C=pathlib.Path(p['candidate_root']);MAIN=pathlib.Path('/home/chenkuichen/app/jcv-podcast');I=O.parents[4]
def pin(f):
 if not f.exists():return {'exists':False}
 b=f.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def git(root,*args):return subprocess.check_output(['git','--no-optional-locks','-C',str(root),*args])
def bp(b):return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
wip=['.github/workflows/podcast-ci.yml','package.json','podcast/tools/lib/friday-runtime-resources.mjs','podcast/tools/run-podcast-author-job.mjs','podcast/tools/run-podcast-author-job.test.mjs']
paths=sorted(set(p['changed_paths']+[x['path']for x in p['source_test_pins']]+['package.json','package-lock.json']))
roots=[C,MAIN,I,pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-combined-review-20261023')]
inputs=[P,pathlib.Path(p['R1_spec']),*map(pathlib.Path,p['original_spec_paths']),O.parent/'C04-C05-event-runtime-R1/native-full.diff']
d={'candidate':str(C),'files':{s:pin(C/s)for s in paths},'inputs':{str(f):pin(f)for f in inputs},'hook':pin(O/'dependencies.mjs'),'roots':{str(r):{'head':git(r,'rev-parse','HEAD').decode().strip(),'status':git(r,'status','--porcelain=v1','--untracked-files=no').decode(),'diff':bp(git(r,'diff','HEAD','--binary'))}for r in roots},'original_WIP':{str(r):{s:pin(r/s)for s in wip}for r in [MAIN,I]},'staged_full_diff':bp(git(C,'diff','--cached','--binary','--full-index','-U25')),'unstaged_diff':bp(git(C,'diff','--binary')),'C06_helper_exists':(C/'podcast/tools/prepare-prior-debt.mjs').exists()}
d['pins_match']=all(d['files'][x['path']]=={'bytes':x['bytes'],'sha256':x['sha256']}for x in p['source_test_pins'])
(O/f'{sys.argv[1]}.json').write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
