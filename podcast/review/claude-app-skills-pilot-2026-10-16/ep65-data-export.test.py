import sys
sys.dont_write_bytecode=True
"""Local synthetic safety tests; these do not prove production data readiness."""
import base64, datetime as dt, hashlib, importlib.util, json, pathlib, tempfile, unittest
P=pathlib.Path(__file__).parent
spec=importlib.util.spec_from_file_location('ep65_export',P/'ep65-data-export.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

def load_ep63_fixture():
 spec=importlib.util.spec_from_file_location('ep63_inventory_fixture',P/'fixtures/ep63-inventory/fixture.py')
 fixture=importlib.util.module_from_spec(spec);spec.loader.exec_module(fixture);return fixture
class ExportTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name)
  self.now=dt.datetime.fromisoformat('2026-10-21T18:00:00+08:00')
  self.identity={'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605'}
  self.shared={'status':'PASS','revision':m.EXPECTED_REVISION,'stateSha256':m.STATE_SHA}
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
class A2RegressionTests(ExportTests):
 def test_ep63_fixture_missing_or_drifted_fails_before_materialization(self):
  import shutil
  fixture=load_ep63_fixture();original=P/'fixtures/ep63-inventory'
  for name in ['source-pins.json','bytes.tar.gz']:
   for change in ['missing','drift']:
    with self.subTest(name=name,change=change):
     private=self.root/(name+'-'+change);shutil.copytree(original,private)
     path=private/name
     if change=='missing':path.unlink()
     else:
      content=bytearray(path.read_bytes());content[0]^=1;path.write_bytes(content)
     target=private/'replay'
     with self.assertRaisesRegex(ValueError,'EP63_FIXTURE_(MISSING|MANIFEST_DRIFT|BUNDLE_DRIFT)'):
      fixture.materialize(target,fixture_dir=private)
     self.assertFalse(target.exists())
 def test_bound_tmp_and_pdf_only(self):
  b=b'fixture';p='.tmp/post-close/latest.json';self.put(p,b)
  row=self.receipt(p,'post_close_witness')
  self.assertEqual(m.safe_read(self.root,p,binding=row),b)
  with self.assertRaises(ValueError):m.safe_read(self.root,p)
  for bad in ['.tmp/other.json','.tmp/post-close/.secret.json','ep65/.hidden.json','ep65/secret.pdf']:
   self.put(bad,b)
   with self.assertRaises(ValueError):m.safe_read(self.root,bad,binding=self.receipt(bad,'post_close_witness'))
  p='data/raw/research.pdf';self.put(p,b);row=self.receipt(p,'research_document_source_1')
  self.assertEqual(m.safe_read(self.root,p,binding=row),b)
  with self.assertRaises(ValueError):m.safe_read(self.root,p)
  row['sha256']='0'*64
  with self.assertRaisesRegex(ValueError,'DRIFT'):m.safe_read(self.root,p,binding=row)
 def test_bound_witness_pdf_calendar_full_collect_and_transport(self):
  self.ready()
  bound=[('.tmp/post-close/latest.json','post_close_witness',b'{"as_of":"2026-10-21"}'),('data/raw/a.pdf','research_document_source_1',b'%PDF-fixture'),('ep65/mops-conferences-sii-202610.json','intake_mops_conferences_1',b'{"events":[{"end_date":"2026-11-02"}]}')]
  for p,_,b in bound:self.put(p,b)
  for phase in ['research','writing']:
   p=f'ep65/cowork/brief.{phase}.json';brief=json.loads((self.root/p).read_bytes());brief['required_inputs'] += [self.receipt(q,role) for q,role,_ in bound];self.put(p,brief)
  h=m.sha((self.root/'ep65/cowork/brief.research.json').read_bytes())
  for path,key in [('source-freeze.json','brief_research_sha256'),('method-snapshots/manifest.json','brief_sha256')]:
   p='ep65/cowork/'+path;x=json.loads((self.root/p).read_bytes());x[key]=h;self.put(p,x)
  doc=m.collect(self.root,self.now,self.identity,self.shared,self.validator,include_data=False)
  plans=m.chunk_plan(doc['files']);self.assertEqual(len(plans),1)
  x=m.transport_response(self.root,doc,{'mode':'chunk','index_sha256':m.index_sha(doc),'pieces':plans[0]})
  payload={p['path']:bytes.fromhex(''.join(p['data_hex'])) for p in x['pieces']}
  for p,_,b in bound:self.assertEqual(payload[p],b)
  self.assertLessEqual(len(m.wire_json(x)),m.MAX_NATIVE)
 def test_single_file_limits_and_wire_lines(self):
  self.put('data/raw/large.pdf',b'a'*m.MAX_FILE);row=self.receipt('data/raw/large.pdf','research_document_source_1')
  self.assertEqual(len(m.safe_read(self.root,row['path'],binding=row)),m.MAX_FILE)
  with (self.root/row['path']).open('ab') as f:f.write(b'a')
  with self.assertRaisesRegex(ValueError,'LARGE'):m.safe_read(self.root,row['path'],binding=row)
  with self.assertRaisesRegex(ValueError,'OUTPUT_TOO_LARGE'):m.wire_json({'huge':'a'*(m.MAX_WIRE_LINE+1)})
 def test_calendar_future_end_date_keeps_weekday_but_future_market_fails(self):
  b=json.dumps({'as_of':'2026-10-21','events':[{'end_date':'2026-11-02'}]}).encode()
  dates,_=m.provenance(b,self.now,source_path='ep65/mops-conferences-sii-202610.json')
  self.assertEqual(dates['events[0].end_date'],'2026-11-02(Mon)')
  with self.assertRaisesRegex(ValueError,'FUTURE'):m.provenance(b,self.now,source_path='ep65/market.json')
  with self.assertRaisesRegex(ValueError,'FUTURE'):m.provenance(b'{"as_of":"2026-10-22"}',self.now,source_path='ep65/mops-conferences-sii-202610.json')
  dates,_=m.provenance(b'{"investor_conferences":[{"end_date":"2026-11-02"}]}',self.now,source_path='ep65/editorial-intake.late-start.json')
  self.assertEqual(dates['investor_conferences[0].end_date'],'2026-11-02(Mon)')
 def test_ep63_readonly_real_inventory_and_negatives(self):
  fixture=load_ep63_fixture()
  root=fixture.materialize(self.root/'readonly-ep63');ep='ep63';source=root/ep/'cowork/method-snapshots/manifest.json'
  snap=json.loads(source.read_bytes())
  mapping={r['source_path']:r['snapshot_path'] for r in snap['inputs']};paths={}
  for phase in ['research','writing']:
   brief=json.loads((root/ep/f'cowork/brief.{phase}.json').read_bytes())
   for row in brief['required_inputs']+[r for r in brief.get('input_dispositions',{}).values() if isinstance(r,dict) and r.get('consumable') is True]:
    paths[mapping.get(row['path'],row['path'])]=row
  for p in m.CORE:
   rel=p.replace('ep65/','ep63/');paths.setdefault(rel,None)
  self.assertEqual(len(paths),143);total=sum((root/p).stat().st_size for p in paths)
  self.assertEqual(total,73176335);self.assertGreaterEqual(m.MAX_TOTAL,total);self.assertGreaterEqual(m.MAX_FILES,len(paths))
  drift=[]
  for p,row in paths.items():
   if row and (len((root/p).read_bytes())!=row['bytes'] or m.sha((root/p).read_bytes())!=row['sha256']):
    drift.append(p);continue
   b=m.safe_read(root,p,binding=row);m.provenance(b,self.now,source_path=p)
  self.assertEqual(sorted(drift),['data/industry-map-series-state.json','episode-registry.json'])
  for p in drift:
   with self.assertRaisesRegex(ValueError,'DRIFT'):m.safe_read(root,p,binding=paths[p])
 def test_full_scale_143_files_73mb_metadata_and_chunks(self):
  self.ready();r=json.loads((self.root/'ep65/cowork/brief.research.json').read_bytes())
  for i in range(136):
   p=f'ep65/raw/{i}.json';self.put(p,b' '*(512*1024));r['required_inputs'].append(self.receipt(p,'source_'+str(i)))
  self.put('ep65/market-pack.json',b' '*(6*1024*1024));r['required_inputs'][0]=self.receipt('ep65/market-pack.json','market_pack')
  for phase in ['research','writing']:
   q=dict(r,phase=phase);self.put(f'ep65/cowork/brief.{phase}.json',q)
  h=m.sha((self.root/'ep65/cowork/brief.research.json').read_bytes())
  for path,key in [('source-freeze.json','brief_research_sha256'),('method-snapshots/manifest.json','brief_sha256')]:
   p='ep65/cowork/'+path;x=json.loads((self.root/p).read_bytes());x[key]=h;self.put(p,x)
  doc=m.collect(self.root,self.now,self.identity,self.shared,self.validator,include_data=False)
  self.assertEqual(len(doc['files']),143);self.assertGreater(sum(x['bytes'] for x in doc['files']),73176335)
  self.assertTrue(all('data' not in x for x in doc['files']));self.assertLess(len(json.dumps(doc).encode()),m.MAX_NATIVE)
  plans=m.chunk_plan(doc['files']);self.assertGreater(len(plans),100)
  self.assertTrue(all(sum(p['length'] for p in ps)<=m.CHUNK_RAW for ps in plans))
 def test_limits_fail_before_frozen(self):
  self.ready();old=m.MAX_FILES
  try:
   m.MAX_FILES=6
   with self.assertRaisesRegex(ValueError,'FILES'):self.collect()
  finally:m.MAX_FILES=old
  old=m.MAX_TOTAL
  try:
   m.MAX_TOTAL=10
   with self.assertRaisesRegex(ValueError,'LARGE'):self.collect()
  finally:m.MAX_TOTAL=old
 def test_transport_index_and_chunk_drift(self):
  self.ready();doc=m.collect(self.root,self.now,self.identity,self.shared,self.validator,include_data=False)
  request={'mode':'chunk','index_sha256':m.index_sha(doc),'pieces':m.chunk_plan(doc['files'])[0]}
  chunk=m.transport_response(self.root,doc,request);self.assertEqual(chunk['schema_version'],'ep65-export-chunk/v1')
  request['index_sha256']='0'*64
  with self.assertRaisesRegex(ValueError,'INDEX'):m.transport_response(self.root,doc,request)
  request['index_sha256']=m.index_sha(doc);self.put('ep65/market-pack.json',b'drift')
  with self.assertRaisesRegex(ValueError,'DRIFT'):m.transport_response(self.root,doc,request)
if __name__=='__main__':unittest.main(verbosity=2)
