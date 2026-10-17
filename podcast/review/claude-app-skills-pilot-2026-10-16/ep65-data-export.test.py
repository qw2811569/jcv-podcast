import sys
sys.dont_write_bytecode=True
"""Local synthetic safety tests; these do not prove production data readiness."""
import base64, datetime as dt, hashlib, importlib.util, json, pathlib, tempfile, unittest
P=pathlib.Path(__file__).parent
spec=importlib.util.spec_from_file_location('ep65_export',P/'ep65-data-export.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class ExportTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name)
  self.now=dt.datetime.fromisoformat('2026-10-21T18:00:00+08:00')
  self.identity={'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605'}
  self.shared={'status':'PASS','revision':67,'stateSha256':m.STATE_SHA}
  self.calls=[]
 def tearDown(self):self.tmp.cleanup()
 def put(self,p,obj):
  t=self.root/p;t.parent.mkdir(parents=True,exist_ok=True);t.write_bytes(obj if isinstance(obj,bytes) else json.dumps(obj).encode());return t
 def receipt(self,p,role):
  b=(self.root/p).read_bytes();return {'path':p,'role':role,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'producer_lane':'none'}
 def ready(self):
  self.put('episode-registry.json',{'active_episode':'ep65','episodes':{'ep65':{'air_date':'2026-10-21','slot_type':'wed','status':'in_production'}}})
  self.put('ep65/market-pack.json',{'as_of':'2026-10-21','captured_at':'2026-10-21T17:00:00+08:00'})
  r=self.receipt('ep65/market-pack.json','market_pack')
  for phase in ['research','writing']:
   self.put('ep65/cowork/brief.'+phase+'.json',{'schema_version':'cowork-brief/v1','episode':'ep65','air_date':'2026-10-21','slot_type':'wed','phase':phase,'required_inputs':[r],'input_dispositions':{'preview':{'path':'ep65/never-open.json','consumable':False}}})
  h=self.receipt('ep65/cowork/brief.research.json','brief')['sha256']
  self.put('ep65/cowork/source-freeze.json',{'schema_version':'podcast-source-freeze/v1','episode':'ep65','air_date':'2026-10-21','brief_research_sha256':h,'created_at':'2026-10-21T17:01:00+08:00'})
  self.put('ep65/cowork/method-snapshots/manifest.json',{'schema_version':'podcast-bound-method-snapshots/v1','episode':'ep65','brief_sha256':h,'inputs':[]})
  self.put('ep65/cowork/staged/research-pack.md',b'fixture research only')
 def validator(self,phase):self.calls.append(phase);return {'exit_code':0,'stdout':'fixture checker PASS','stderr':''}
 def collect(self):return m.collect(self.root,self.now,self.identity,self.shared,self.validator)
 def test_missing_is_not_frozen(self):
  x=self.collect();self.assertFalse(x['frozen']);self.assertEqual(x['files'],[]);self.assertIn('ep65/cowork/source-freeze.json',x['missing']);self.assertEqual(self.calls,[])
 def test_future_never_exported_even_with_named_frozen_files(self):
  self.ready();self.now=dt.datetime.fromisoformat('2026-10-18T12:00:00+08:00');x=self.collect();self.assertFalse(x['frozen']);self.assertIn('AIR_DATE_NOT_REACHED',x['blockers']);self.assertEqual(x['files'],[])
 def test_ready_exact_bytes_and_dates(self):
  self.ready();x=self.collect();self.assertTrue(x['frozen']);self.assertEqual(self.calls,['research','writing']);self.assertEqual(x['air_date'],'2026-10-21(Wed)')
  for f in x['files']:
   b=base64.b64decode(f['data']);self.assertEqual(f['bytes'],len(b));self.assertEqual(f['sha256'],hashlib.sha256(b).hexdigest())
  row=next(f for f in x['files'] if f['path']=='ep65/market-pack.json');self.assertIn('2026-10-21(Wed)',row['source_dates']['as_of']);self.assertIn('captured_at',row['source_acquired_at']);self.assertNotIn('ep65/never-open.json',[f['path'] for f in x['files']])
 def test_wrong_machine_and_shared_fail_closed(self):
  self.ready();self.identity['instance/name']='jcv-code-dev'
  with self.assertRaisesRegex(ValueError,'IDENTITY'):self.collect()
  self.identity['instance/name']='jcv-dev';self.shared['revision']=66
  with self.assertRaisesRegex(ValueError,'CONTEXT'):self.collect()
 def test_drift_rejected(self):
  self.ready();self.put('ep65/market-pack.json',{'as_of':'2026-10-21','drift':True})
  with self.assertRaisesRegex(ValueError,'DRIFT'):self.collect()
 def test_freeze_drift_rejected(self):
  self.ready();p='ep65/cowork/source-freeze.json';x=json.loads((self.root/p).read_text());x['brief_research_sha256']='0'*64;self.put(p,x)
  with self.assertRaisesRegex(ValueError,'FREEZE'):self.collect()
 def test_failed_checker_no_payload(self):
  self.ready();x=m.collect(self.root,self.now,self.identity,self.shared,lambda phase:{'exit_code':1,'stdout':'red','stderr':''});self.assertFalse(x['frozen']);self.assertEqual(x['files'],[])
 def test_parent_symlink_rejected(self):
  self.ready();p=self.root/'ep65/escape';p.symlink_to(self.root,target_is_directory=True)
  with self.assertRaisesRegex(ValueError,'SYMLINK'):m.safe_read(self.root,'ep65/escape/episode-registry.json')
 def test_escape_and_credentials_rejected(self):
  for p in ['../.env.local','/etc/passwd','ep65/../episode-registry.json','.env.local','ep65/token.json']:
   with self.assertRaises(ValueError):m.safe_read(self.root,p)
 def test_source_changes_during_checker_rejected(self):
  self.ready()
  def changing(phase):
   if phase=='writing':self.put('ep65/market-pack.json',{'as_of':'2026-10-21','changed':True})
   return {'exit_code':0}
  with self.assertRaisesRegex(ValueError,'DRIFT'):m.collect(self.root,self.now,self.identity,self.shared,changing)
 def test_consumable_optional_is_exported_and_bound(self):
  self.ready();self.put('ep65/context.md',b'optional fixture')
  q='ep65/cowork/brief.writing.json';x=json.loads((self.root/q).read_text());x['input_dispositions']['extra']={**self.receipt('ep65/context.md','extra'),'consumable':True};self.put(q,x)
  self.assertIn('ep65/context.md',[f['path'] for f in self.collect()['files']])
 def test_root_method_drift_uses_exact_snapshot(self):
  self.ready();self.put('method.md',b'bound method');r=self.receipt('method.md','method');h=r['sha256'];snap='ep65/cowork/method-snapshots/'+h+'.bin';self.put(snap,b'bound method')
  for phase in ['research','writing']:
   q='ep65/cowork/brief.'+phase+'.json';x=json.loads((self.root/q).read_text());x['required_inputs'].append(r);self.put(q,x)
  h=self.receipt('ep65/cowork/brief.research.json','b')['sha256']
  q='ep65/cowork/source-freeze.json';x=json.loads((self.root/q).read_text());x['brief_research_sha256']=h;self.put(q,x)
  q='ep65/cowork/method-snapshots/manifest.json';x=json.loads((self.root/q).read_text());x['brief_sha256']=h;x['inputs']=[{'role':'method','source_path':'method.md','snapshot_path':snap,'sha256':r['sha256'],'bytes':r['bytes']}];self.put(q,x)
  self.put('method.md',b'root later changed');out=self.collect();row=next(f for f in out['files'] if f['path']==snap);self.assertEqual(base64.b64decode(row['data']),b'bound method');self.assertNotIn('method.md',[f['path'] for f in out['files']])
 def test_future_market_date_rejected(self):
  self.ready();p='ep65/market-pack.json';self.put(p,{'as_of':'2026-10-22'})
  r=self.receipt(p,'market_pack')
  for phase in ['research','writing']:
   q='ep65/cowork/brief.'+phase+'.json';x=json.loads((self.root/q).read_text());x['required_inputs']=[r];self.put(q,x)
  q='ep65/cowork/source-freeze.json';x=json.loads((self.root/q).read_text());x['brief_research_sha256']=self.receipt('ep65/cowork/brief.research.json','b')['sha256'];self.put(q,x)
  q='ep65/cowork/method-snapshots/manifest.json';x=json.loads((self.root/q).read_text());x['brief_sha256']=self.receipt('ep65/cowork/brief.research.json','b')['sha256'];self.put(q,x)
  with self.assertRaisesRegex(ValueError,'FUTURE'):self.collect()
if __name__=='__main__':unittest.main(verbosity=2)
