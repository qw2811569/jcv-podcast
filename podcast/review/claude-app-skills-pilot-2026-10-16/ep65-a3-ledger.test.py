import importlib.util,json,pathlib,sys,unittest
P=pathlib.Path(__file__).parent
spec=importlib.util.spec_from_file_location('fixture',P/'ep65-a3-verify.test.py');T=importlib.util.module_from_spec(spec);spec.loader.exec_module(T)
class Ledger22(T.NativeReadTests):
 def test_same_size_stale_diagnostic_is_not_verified(self):
  self.failed_native();self.diagnostic();f=pathlib.Path(str(self.diag)+'.json');b=f.read_bytes();f.write_bytes(b.replace(b'2026-10-18(Sun) 10:00:01',b'2026-01-04(Sun) 10:00:01'))
  rc,x=self.call(True);self.assertEqual(x.get('status'),'VERIFICATION_FAILED');self.assertFalse(x.get('native_read_verified'))
 def test_reason_suffix_not_drift(self):
  self.failed_native();self.diagnostic();f=self.run/'native.json';b=f.read_bytes().replace(b'SHARED_CONTEXT_DRIFT',b'SHARED_CONTEXT_DRIFT_OTHER');f.write_bytes(b)
  t=self.run/'native-transport.json';v=json.loads(t.read_bytes());v['outputBytes']=len(b);self.write(t,v)
  rc,x=self.call(True);self.assertEqual(x.get('error'),'NATIVE_FAILURE_NOT_CONTEXT_DRIFT')
 def test_missing_finite_schema(self):
  import shutil
  for value in ['x',['../../../etc/passwd'],[T.op.limits.CORE[1]]*2,list(reversed(T.op.limits.CORE))]:
   with self.subTest(value=value):
    shutil.rmtree(self.run);self.run.mkdir();self.write(self.run/'local-check.json',self.shared);(self.run/'local-context.md').write_bytes(self.context);self.doc['missing']=value;self.seal()
    out=self.root/'result.json'
    if out.exists():out.unlink()
    rc,x=self.call();self.assertEqual(x.get('error'),'MISSING_SCHEMA_INVALID')
 def test_missing_diagnostic_binding_never_verified(self):
  self.failed_native();self.diagnostic();pathlib.Path(str(self.diag)+'-binding.json').unlink();rc,x=self.call(True);self.assertEqual(rc,2);self.assertFalse(x.get('native_read_verified'));self.assertEqual(x.get('status'),'VERIFICATION_FAILED')
 def test_bound_diagnostic_time_window(self):
  for at in ['2026-10-18T01:59:59Z','2026-10-18T02:16:00Z']:
   with self.subTest(at=at):
    self.failed_native()
    for f in self.root.glob('diagnostic*'):f.unlink()
    self.diagnostic();p=pathlib.Path(str(self.diag)+'-transport.json');v=json.loads(p.read_bytes());v['at']=at;self.write(p,v);self.reseal_synthetic_binding()
    out=self.root/'result.json'
    if out.exists():out.unlink()
    rc,x=self.call(True);self.assertEqual(x.get('error'),'DIAGNOSTIC_TIME_DRIFT')
 def test_bound_observation_stale_even_if_rehashed(self):
  self.failed_native();self.diagnostic();p=pathlib.Path(str(self.diag)+'.json');v=json.loads(p.read_bytes());v['observed_at']='2026-01-04(Sun) 10:00:01 +0800';self.write(p,v);self.reseal_synthetic_binding()
  rc,x=self.call(True);self.assertEqual(x.get('error'),'DIAGNOSTIC_TIME_DRIFT')
 def test_other_failure_run_binding_rejected(self):
  self.failed_native();self.diagnostic();p=pathlib.Path(str(self.diag)+'-binding.json');v=json.loads(p.read_bytes());v['failed_run']=str(self.root/'other-run');self.write(p,v)
  rc,x=self.call(True);self.assertEqual(x.get('error'),'DIAGNOSTIC_BINDING_DRIFT')
 def test_reused_session_rejected(self):
  self.failed_native();self.diagnostic();p=pathlib.Path(str(self.diag)+'-transport.json');v=json.loads(p.read_bytes());v['sessionId']='failure-123';self.write(p,v);self.reseal_synthetic_binding()
  rc,x=self.call(True);self.assertEqual(x.get('error'),'DIAGNOSTIC_SESSION_REUSED')
 def test_collector_never_reseals_old_diagnostic(self):
  self.failed_native();self.diagnostic()
  with self.assertRaisesRegex(ValueError,'DIAGNOSTIC_ALREADY_EXISTS'):T.op.collect_diagnostic(self.run,self.diag,lambda *_:self.fail('must not invoke'))
 def test_overflow_float_gets_structured_failure(self):
  self.failed_native();self.diagnostic();p=pathlib.Path(str(self.diag)+'.json');b=p.read_bytes();b=b.replace(b'"revision": 69',b'"revision": 69, "untrusted_extra": 1e400');p.write_bytes(b)
  t=pathlib.Path(str(self.diag)+'-transport.json');v=json.loads(t.read_bytes());v['outputBytes']=len(b);self.write(t,v);self.reseal_synthetic_binding()
  rc,x=self.call(True);self.assertEqual(rc,2);self.assertEqual(x.get('status'),'VERIFICATION_FAILED');self.assertEqual(x.get('error'),'JSON_NONFINITE')
if __name__=='__main__':unittest.main(verbosity=2)
