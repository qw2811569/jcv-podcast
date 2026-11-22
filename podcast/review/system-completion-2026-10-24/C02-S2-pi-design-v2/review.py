import datetime,hashlib,json,pathlib,subprocess,sys
ROOT=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
OUT=pathlib.Path(__file__).resolve().parent
PKG=ROOT/'podcast/review/system-completion-2026-10-24/C02-S2-work-order'
def identity(p):
 p=pathlib.Path(p)
 if not p.exists():return {'exists':False}
 b=p.read_bytes();return {'exists':True,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
def read(path,ranges=None,use='semantic'):
 p=pathlib.Path(path);p=p if p.is_absolute() else ROOT/p
 b=p.read_bytes()
 with (OUT/'read-receipts.jsonl').open('a') as f:f.write(json.dumps({'path':str(p),**identity(p),'ranges':ranges,'use':use})+'\n')
 text=b.decode(errors='replace')
 if ranges:
  lines=text.splitlines();text='\n'.join(f'{i+1}: {lines[i]}' for start,end in ranges for i in range(start-1,min(end,len(lines))))
 return text
def load(p):return json.loads(read(p,use='parse JSON'))
def write(name,x):(OUT/name).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def init():
 p=PKG/'review-package-v2.json';x=identity(p);assert x['bytes']==10765 and x['sha256']=='c6260e50739e9b45f325ee4c03ae11f416f5579df545861808cb86e358e608b7'
 package=load(p);scope=load(PKG/'source-scope-v2.json'); paths={str(p)}
 for r in package['references']+package['own_input_pins']:
  p=ROOT/r['path'];a=identity(p);assert all(a[k]==r[k] for k in ['bytes','sha256']),str(p);paths.add(str(p));read(p,use='sealed reference integrity; not whole-domain re-review')
 pins=[]
 for r in scope['reference_source_pins']:
  p=ROOT/r['path'];a=identity(p);b=subprocess.check_output(['git','show',package['accepted_reference']+':'+r['path']],cwd=ROOT)
  assert len(b)==r['bytes'] and hashlib.sha256(b).hexdigest()==r['sha256']
  pins.append({'path':r['path'],'e498':r,'current':a,'exact_to_e498':all(a[k]==r[k] for k in ['bytes','sha256'])});paths.add(str(p));read(p,use='source baseline byte verification')
 for rel in scope['existing_direct_tests']:paths.add(str(ROOT/rel))
 adoption=load(ROOT/'podcast/review/system-completion-2026-10-24/C14-R5-root-adoption/root-decision.json')
 for r in adoption['sourcePostPins']:
  p=ROOT/r['path'];a=identity(p);assert all(a[k]==r[k] for k in ['bytes','sha256']);paths.add(str(p))
 for n in ['root-decision.json','adoption-commit.json']:paths.add(str(ROOT/'podcast/review/system-completion-2026-10-24/C14-R5-root-adoption'/n))
 for n in ['AGENTS.md','INDEX.md','podcast/INDEX.md']:paths.add(str(ROOT/n))
 write('before.json',{'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'identities':{p:identity(p) for p in sorted(paths)},'e498_source_pins':pins,'sealed_reference_pins_exact':True,'C14_all_12_current_exact':True})
 print('sealed package/reference pins exact; current e498 source drift:',[p['path'] for p in pins if not p['exact_to_e498']]);print('source pins',len(pins),'preservation paths',len(paths))
if __name__=='__main__':
 if sys.argv[1]=='init':init()
 elif sys.argv[1]=='read':
  for spec in sys.argv[2:]:
   path,sep,s=spec.partition('@');ranges=[tuple(map(int,r.split('-'))) for r in s.split(',')] if sep else None
   print('\n###',path,'\n'+read(path,ranges))
