"""R17 same physical temp root. Real Git+FS; systemctl/node closed spies."""
import copy,hashlib,importlib.util,json,os,struct,subprocess,sys,tempfile,unittest
from pathlib import Path
H=Path(__file__).resolve().parent; R=H.parent
sys.path.insert(0,str(R/'friday-r14-collector'))
from test_collector import Fixture

def load(name,path):
 s=importlib.util.spec_from_file_location(name,path); m=importlib.util.module_from_spec(s);sys.modules[name]=m;s.loader.exec_module(m);return m
c=load('r17c',H/'native_collector.py'); a=load('r17a',H/'adapter.py');j=load('r17j',H/'journal.py')

def index_bytes(tracked):
 rows=[]
 for entry in tracked.decode().split('\0'):
  if not entry:continue
  meta,name=entry.split('\t');mode,oid,stage=meta.split(); assert stage=='0'
  n=name.encode(); row=struct.pack('!10I',0,0,0,0,0,0,int(mode,8),os.getuid(),os.getgid(),0)+bytes.fromhex(oid)+struct.pack('!H',min(len(n),4095))+n+b'\0'
  rows.append(row+b'\0'*((-len(row))%8))
 raw=b'DIRC'+struct.pack('!II',2,len(rows))+b''.join(rows)
 return raw+hashlib.sha1(raw).digest()

class World:
 def __init__(self):
  self.temp=tempfile.TemporaryDirectory(prefix='r17-full-');self.root=Path(self.temp.name);self.f=Fixture(self.root);f=self.f
  for name in a.INSTALL_UNITS[1:]:(f.unit_dirs[0]/name).write_bytes(b'ORIGINAL UNIT\n')
  (f.repo/'.R14-SYNTHETIC-SANDBOX').write_bytes(b'SYNTHETIC\n')
  self.git('rm','--cached','.podcast-local.json');(f.repo/'.gitignore').write_text('.podcast-local.json\n.R14-SYNTHETIC-SANDBOX\npodcast/ep65/private-original\n')
  (f.repo/'deploy').mkdir();self.manifest=f.repo/'deploy/vm-runtime-manifest.json'
  sources={f'lib{i:03}.py':c.sha(b'pass\n') for i in range(453)}
  for n in sources:(f.repo/n).write_bytes(b'pass\n')
  self.manifest.write_text(json.dumps({'files':[{'path':n,'sha256':h} for n,h in sources.items()],'generation':1}))
  (f.repo/'code').write_bytes(b'old\n'); (f.repo/'dirty').write_bytes(b'base\n')
  self.git('add','.');self.git('commit','-qm','old');self.old=self.git('rev-parse','HEAD').decode().strip()
  self.oldmanifest=self.manifest.read_bytes();self.oldcode=(f.repo/'code').read_bytes()
  (f.repo/'code').write_bytes(b'new\n');d=json.loads(self.oldmanifest);d['generation']=2;self.manifest.write_text(json.dumps(d))
  self.newmanifest=self.manifest.read_bytes();self.git('add','.');self.git('commit','-qm','target');self.target=self.git('rev-parse','HEAD').decode().strip()
  self.targettracked=self.git('ls-files','--stage','-z');self.git('switch','--detach',self.old)
  (f.repo/'dirty').write_bytes(b'staged ORIGINAL\n');self.git('add','dirty');(f.repo/'dirty').write_bytes(b'unstaged ORIGINAL\n')
  (f.repo/'podcast/ep65/private-original').write_bytes(b'ignored ORIGINAL')
  self.original_index=(f.repo/'.git/index').read_bytes();self.beforetracked=self.git('ls-files','--stage','-z');self.rollback_staged=self.git('diff','--cached','--binary','--no-ext-diff','--no-textconv',self.target,'--');self.base_staged=self.git('diff','--cached','--binary','--no-ext-diff','--no-textconv','HEAD','--')
  # Merge the independently read target entries with disjoint baseline staged entries.
  target={e.split(b'\t')[1]:e for e in self.targettracked.split(b'\0') if e}
  baseline={e.split(b'\t')[1]:e for e in self.beforetracked.split(b'\0') if e}
  for n in (b'code',b'deploy/vm-runtime-manifest.json'):baseline[n]=target[n]
  self.newtracked=b''.join(baseline[k]+b'\0' for k in sorted(baseline));self.newindex=index_bytes(self.newtracked)
  self.config=f.repo/'.podcast-local.json';self.config.write_bytes(b'{"enabledLanes":["cards"],"token":"SYNTHETIC"}\n');self.rawconfig=self.config.read_bytes();self.newconfig=a.append_deadline_config(self.rawconfig)
  self.disk={'config':c.sha(self.rawconfig),'manifest':c.sha(self.oldmanifest)};self.loaded=copy.deepcopy(self.disk)
  self.pin=f.pin; self.pin.write_bytes(self.pinbytes(self.disk));self.rawpin=self.pin.read_bytes()
  self.timers={l:{'LoadState':'loaded','UnitFileState':'enabled' if i%2==0 else 'disabled','ActiveState':'active' if i%3 else 'inactive','LastTriggerUSec':'n/a'} for i,l in enumerate(a.OLD_LANES)}
  self.timers[a.DEADLINE]={'LoadState':'not-found','UnitFileState':'','ActiveState':'inactive','LastTriggerUSec':'n/a'}
  self.beforetimers=copy.deepcopy(self.timers);self.props={}
  self.calls=[];self.reads=[];self.fail=False;self.foreign=False;self.partial=False
  oldrun=f.run
  def collectrun(kind,*args):
   if kind.startswith('git-'):
    return f.execute(c.NativeBackend.command(f,kind,*args),drop=False)
   if kind=='unit-show':
    unit=args[0];v={k:'' for k in c.PROPS};v.update(LoadState='loaded',ActiveState='inactive',SubState='dead',UnitFileState='disabled',MainPID='0',Result='success',LastTriggerUSec='n/a')
    if unit.startswith('jcv-podcast-') and unit.endswith('.timer'):
     lane=unit[12:-6]
     if lane in self.timers:v.update(self.timers[lane]);v['SubState']='waiting' if v['ActiveState']=='active' else 'dead'
    return '\n'.join(k+'='+v[k] for k in c.PROPS).encode()
   if kind=='unit-env':return b' '.join((c.PIN_KEYS[k]+'='+v).encode() for k,v in self.loaded.items())
   return oldrun(kind,*args)
  f.command=c.NativeBackend.command.__get__(f,type(f))
  f.run=collectrun
  self.doc={'repo':str(f.repo),'home':str(f.home),'head':self.old,'target':self.target,'shared':{'revision':79,'stateSha256':'a'*64},'manifest':'deploy/vm-runtime-manifest.json','manifestSha256':c.sha(self.oldmanifest),'source':sources,'exports':467,'config':'.podcast-local.json','pinFile':str(self.pin),'changedPaths':['code','deploy/vm-runtime-manifest.json'],'aliases':[]}
  policy=self.policy('initial',self.doc,self.rawconfig,self.disk,self.loaded)
  self.initial=c.capture(policy,f);self.authorization={'round':'R16','runAllowed':True,'leaseHeld':True,'state':'OWNED'}
  def read(p):
   cap=c.capture(p,f);self.reads.append(copy.deepcopy(cap));return cap
  unitpayloads={'unit:'+n:{str(f.unit_dirs[0]/n):b'UNIT OWN\n'} for n in a.INSTALL_UNITS}
  payloads={**unitpayloads,'config':{str(self.config):self.newconfig},'pins':{str(self.pin):self.pinbytes({'config':c.sha(self.newconfig),'manifest':c.sha(self.newmanifest)})},'rollback-file:'+self.pin.name:{str(self.pin):self.rawpin},'rollback-file:'+self.config.name:{str(self.config):self.rawconfig},'ff-only':{str(f.repo/'code'):b'new\n',str(self.manifest):self.newmanifest},'rollback-tree':{str(f.repo/'code'):self.oldcode,str(self.manifest):self.oldmanifest},'rollback-head':{str(f.repo/'code'):self.oldcode,str(self.manifest):self.oldmanifest}}
  payloads.update({'rollback-file:'+name:{str(f.unit_dirs[0]/name):b'ORIGINAL UNIT\n'} for name in a.INSTALL_UNITS[1:]})
  self.journal=j.PhaseJournal(policy,self.initial,read_capture=read,binding={'SYNTHETIC':'R17'},barrier=lambda:copy.deepcopy(self.authorization),payloads=payloads,index_plans={'ff-only':self.newindex,'rollback-tree':self.original_index},stage_deltas={'rollback-tree':c.sha(self.rollback_staged),'rollback-head':c.sha(self.base_staged)})
  self.journal.budgets=self.budget
  p=a.Plan(root=f.repo,preservation_root=self.root,backup_roots=('repo','units'),archive=self.root/'originals.tar.gz',units_dir=f.unit_dirs[0],config=self.config,pin=self.pin,old_head=self.old,target=self.target,manifest_sha=c.sha(self.newmanifest),unit_bytes={n:b'UNIT OWN\n' for n in a.INSTALL_UNITS},baseline_guard={'SYNTHETIC':'R17'},package_sha='1'*64,reviewed_plan_sha='2'*64,operator_sha='3'*64,synthetic=True)
  self.backend=a.Backend(p,capture=self.journal,runner=self.runner,journal=self.journal)
 def git(self,*args):return subprocess.check_output(('git',*args),cwd=self.f.repo,stderr=subprocess.DEVNULL)
 @staticmethod
 def pinbytes(d):return ''.join('Environment='+c.PIN_KEYS[k]+'='+v+'\n' for k,v in d.items()).encode()
 def policy(self,label,doc,config,disk,loaded):
  d=copy.deepcopy(doc);d['phase']={'name':label,'configSha256':c.sha(config),'disk':copy.deepcopy(disk),'loaded':copy.deepcopy(loaded)};return c.Policy(d,c.digest(d))
 def runner(self,args,*,cwd):
  self.calls.append(args)
  if args[0]=='git':return a.subprocess_runner(args,cwd=cwd)
  if args[0]=='node':
   if self.foreign:(self.f.repo/'podcast/ep65/FOREIGN').write_bytes(b'PRESERVE')
   return subprocess.CompletedProcess(args,0,json.dumps({'ok':not self.fail}).encode(),b'')
  op=args[2]
  if op=='show':
   if args[3].endswith('.service'):raw=b' '.join((c.PIN_KEYS[k]+'='+v).encode() for k,v in self.loaded.items())
   else:raw=''.join(k+'='+v+'\n' for k,v in self.timers[args[3][12:-6]].items()).encode()
   return subprocess.CompletedProcess(args,0,raw,b'')
  if op=='daemon-reload':
   self.loaded={k:dict(l.removeprefix('Environment=').split('=',1) for l in self.pin.read_text().splitlines())[v] for k,v in c.PIN_KEYS.items()}
   for n in a.INSTALL_UNITS:
    l=n[12:-6];t=self.timers[l]
    if (self.f.unit_dirs[0]/n).exists() and t['LoadState']=='not-found':t.update(LoadState='loaded',UnitFileState='disabled')
    elif not (self.f.unit_dirs[0]/n).exists():t.update(LoadState='not-found',UnitFileState='')
  elif op in ('stop','start','enable','disable'):
   t=self.timers[args[3][12:-6]];t['ActiveState' if op in ('stop','start') else 'UnitFileState']={'stop':'inactive','start':'active','enable':'enabled','disable':'disabled'}[op]
   if self.partial:return subprocess.CompletedProcess(args,1,b'',b'partial')
  else:raise AssertionError(args)
  return subprocess.CompletedProcess(args,0,b'',b'')
 def budget(self,label,predicted):
  before=self.journal.expected;exp=copy.deepcopy(before);d=copy.deepcopy(self.journal.policy.document);d.pop('phase')
  exp.snapshot['repo']['head']=d['head']=predicted['head']; intents=[]
  def own(path,key,row):
   old=exp.private_catalog.get(key,{})
   if row is None:exp.private_catalog.pop(key,None)
   else:exp.private_catalog[key]=dict(row,**{k:old.get(k,0) for k in ('dev','ino')},**({'pathSha256':old['pathSha256']} if 'pathSha256' in old else {}))
   intents.append({'path':str(path),'catalogKey':key,'row':row})
  for path,row in predicted['files'].items():
   if row!=self.backend.expected['files'][path]:
    key=('repo:'+str(Path(path).relative_to(self.f.repo))) if self.f.repo in Path(path).parents else 'unit:'+path
    own(Path(path),key,row)
    if key.startswith('repo:') and key[5:] in exp.snapshot['dirty']['entries']:exp.snapshot['dirty']['entries'][key[5:]]=copy.deepcopy(exp.private_catalog[key])
  if label in ('ff-only','rollback-tree','rollback-head'):
   for rel,row in predicted['code'].items():own(self.f.repo/rel,'repo:'+rel,row)
  if label in ('ff-only','rollback-tree'):
   raw=self.journal.index_plans[label];idx=copy.deepcopy(exp.private_catalog['git:index']);row={k:v for k,v in idx.items() if k not in ('dev','ino','pathSha256')};row.update(bytes=len(raw),sha256=c.sha(raw));own(self.f.repo/'.git/index','git:index',row)
   exp.snapshot['dirty']['indexSha']=c.sha(raw);exp.snapshot['dirty']['trackedIndexSha']=c.sha(predicted['index'].encode())
  if label in ('rollback-tree','rollback-head'):
   exp.snapshot['dirty']['stagedDeltaSha']=self.journal.stage_deltas[label]
   for rel in self.doc['changedPaths']:
    if label=='rollback-tree':
     exp.snapshot['dirty']['status'][rel]='M ';exp.snapshot['dirty']['entries'][rel]=copy.deepcopy(exp.private_catalog['repo:'+rel])
    else:
     exp.snapshot['dirty']['status'].pop(rel,None);exp.snapshot['dirty']['entries'].pop(rel,None)
  # Collector head manifest/source and index bytes come from declared tree intent.
  manifestrow=exp.private_catalog['repo:'+d['manifest']];d['manifestSha256']=manifestrow['sha256'];exp.snapshot['source']['manifest']=manifestrow['sha256']
  configrow=exp.private_catalog['repo:'+d['config']];exp.snapshot['config']=configrow['sha256']
  disk=copy.deepcopy(before.snapshot['pins']['disk']);loaded=copy.deepcopy(before.snapshot['pins']['loaded'])
  if label=='pins':disk={'config':c.sha(self.newconfig),'manifest':c.sha(self.newmanifest)}
  elif label=='rollback-file:'+self.pin.name:disk=copy.deepcopy(self.disk)
  if label=='daemon-reload':loaded={l:copy.deepcopy(disk) for l in a.LANES}
  exp.snapshot['pins']={'disk':disk,'loaded':loaded}
  exp.snapshot['units']={k:copy.deepcopy(v) for k,v in exp.private_catalog.items() if k.startswith('unit:')}
  exp.snapshot['timers']={l:{'enabled':t['UnitFileState']=='enabled','active':t['ActiveState']=='active','lastTrigger':t['LastTriggerUSec']} for l,t in predicted['timers'].items() if t['LoadState']!='not-found'}
  for l,t in predicted['timers'].items():
   name='jcv-podcast-'+l+'.timer';props=exp.private_observations['unitProperties'][name];props.update(t);props['SubState']='waiting' if t['ActiveState']=='active' else 'dead'
  exp.contract_gaps=[v for v in self.initial.contract_gaps if v!='deadline:ABSENT' or predicted['timers'][a.DEADLINE]['LoadState']=='not-found']
  exp.receipt['contractGaps']=copy.deepcopy(exp.contract_gaps)
  # All unrelated original gaps remain exact.
  configraw=self.newconfig if configrow['sha256']==c.sha(self.newconfig) else self.rawconfig
  policy=self.policy(label,d,configraw,disk,next(iter(loaded.values())))
  exp.receipt['policySha256']=policy.expected_sha256;exp.receipt['entries']=len(exp.private_catalog);j.seal(exp)
  return {'label':label,'policy':policy,'expected':exp,'intents':intents}

class TransactionTests(unittest.TestCase):
 def setUp(self):
  self.w=World();self.addCleanup(self.w.temp.cleanup);self.addCleanup(self.record)
  original=self.w.backend.execute
  def execute(**kwargs):
   result=original(**kwargs);self.w.result=result;return result
  self.w.backend.execute=execute
 def record(self):
  import gzip
  w=self.w
  with gzip.open(H/('captures-'+self._testMethodName+'.json.gz'),'wt') as f:
   json.dump({'evidence':'SYNTHETIC','initial':vars(w.initial),'reads':[vars(x) for x in w.reads],'expected':vars(w.journal.expected),'events':w.journal.events,'commands':w.calls,'result':getattr(w,'result',None)},f,sort_keys=True)

 def test_full_original_backend_transaction(self):
  w=self.w;r=w.backend.execute();self.assertEqual(r['status'],'SYNTHETIC_OWN_CHANGES_VERIFIED',r)
  self.assertEqual([x for x in w.calls if x[0]=='node'],[a.argv('verify',lane=l) for l in a.LANES]);self.assertEqual(w.git('rev-parse','HEAD').decode().strip(),w.target)
  for l in a.OLD_LANES:self.assertEqual(w.timers[l],w.beforetimers[l])
  self.assertEqual(w.git('show',':dirty'),b'staged ORIGINAL\n');self.assertEqual((w.f.repo/'dirty').read_bytes(),b'unstaged ORIGINAL\n')
  self.assertEqual(set(w.journal.expected.snapshot),c.SNAPSHOT_KEYS);self.assertFalse(w.journal.expected.snapshot['coverage']['allLocksAndLeases'])
 def test_verify_failure_rolls_back(self):
  w=self.w;w.fail=True;r=w.backend.execute();self.assertEqual(r['status'],'FAILED_OWN_CHANGES_ROLLED_BACK',r);self.assertEqual(w.git('rev-parse','HEAD').decode().strip(),w.old);self.assertEqual(w.config.read_bytes(),w.rawconfig);self.assertEqual(w.timers,w.beforetimers)
 def test_foreign_drift_is_held(self):
  w=self.w;w.fail=w.foreign=True;r=w.backend.execute();self.assertEqual(r['status'],'HELD_REQUIRES_OWNER',r);self.assertEqual((w.f.repo/'podcast/ep65/FOREIGN').read_bytes(),b'PRESERVE');self.assertFalse(any('rollback' in l for l in r['actions']))
 def test_partial_timer_is_truthful_held(self):
  w=self.w;w.partial=True;r=w.backend.execute();self.assertEqual(r['status'],'HELD_REQUIRES_OWNER',r);self.assertTrue(r['partialAction']);self.assertFalse(any('rollback' in l for l in r['actions']))
 def test_config_policy_mismatch_is_refused_before_write(self):
  w=self.w;b=w.backend;b.expected=b.observe();b.baseline=copy.deepcopy(b.expected)
  real=w.journal.budgets
  def bad(label,predicted):
   budget=real(label,predicted);p=copy.deepcopy(budget['policy'].document);p['phase']['configSha256']=c.sha(w.rawconfig)
   budget['policy']=c.Policy(p,c.digest(p));budget['expected'].receipt['policySha256']=c.digest(p);budget['expected'].snapshot['config']=c.sha(w.rawconfig);j.seal(budget['expected']);return budget
  w.journal.budgets=bad
  with self.assertRaisesRegex(j.Refused,'INTENT_POLICY_MISMATCH'):b.write(w.config,w.newconfig,label='config')
  self.assertFalse(b.partial);self.assertEqual(w.config.read_bytes(),w.rawconfig)
 def test_mutated_payload_refused_before_command(self):
  w=self.w;w.journal.payloads['config'][str(w.config)]=b'FOREIGN';before=len(w.calls)
  with self.assertRaisesRegex(j.Refused,'PHASE_PAYLOAD_MUTATED'):w.journal()
  self.assertEqual(len(w.calls),before)
 def test_native_remains_locked(self):
  from dataclasses import replace
  w=self.w;w.backend.p=replace(w.backend.p,synthetic=False);before=len(w.calls)
  r=w.backend.execute();self.assertEqual(r['status'],'REFUSED');self.assertEqual(len(w.calls),before)
if __name__=='__main__':unittest.main(verbosity=2)
