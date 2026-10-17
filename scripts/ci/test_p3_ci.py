import importlib.util,pathlib,types,unittest
BASE=pathlib.Path(__file__).resolve().parent
s=importlib.util.spec_from_file_location('p3_test',BASE/'p3-wake.py');p3=importlib.util.module_from_spec(s);s.loader.exec_module(p3)
class Admission(unittest.TestCase):
 def setUp(self):
  self.original_serial=p3.serial;self.events=[]
  p3.serial=lambda *a,**k:{'active':False}
  self.wake=types.SimpleNamespace(log=self.events.append,p4=types.SimpleNamespace(safe_for_p1=lambda w:True))
 def tearDown(self):p3.serial=self.original_serial
 def test_labels_match_only_own_repo_lane(self):
  for labels in [['self-hosted','jcv-ci-1','jcv-podcast'],['self-hosted','linux','x64','jcv-ci-1','jcv-podcast']]:self.assertTrue(p3.matches({'status':'queued','labels':labels}))
  for labels in [['self-hosted','jcv-dev'],['self-hosted','jcv-ci-1','p4'],['self-hosted','jcv-ci-1','jcv-podcast','jcv-dev']]:self.assertFalse(p3.matches({'status':'queued','labels':labels}))
 def test_p1_demand_has_priority(self):self.assertFalse(p3.admit(self.wake,[1],[1],False,False,10))
 def test_p1_listener_has_priority(self):self.assertFalse(p3.admit(self.wake,[1],[],True,False,10))
 def test_p1_cleanup_has_priority(self):self.assertFalse(p3.admit(self.wake,[1],[],False,True,10))
 def test_p4_active_blocks_p3(self):
  self.wake.p4.safe_for_p1=lambda w:False
  self.assertFalse(p3.admit(self.wake,[1],[],False,False,10))
 def test_own_active_blocks_other_lane(self):
  p3.serial=lambda *a,**k:{'active':True}
  self.assertTrue(p3.admit(self.wake,[],[1],True,True,10))
 def test_registration_token_endpoint_is_p3_and_token_only_passed_to_serial(self):
  calls=[]
  def run(cmd):
   calls.append(cmd)
   if cmd[-1].endswith('registration-token'):return {'token':'test-input-in-memory'}
   return {'runners':[]}
  self.wake.run=run;self.wake.serial=lambda op:self.assertEqual(op,'witness-warm')
  p3.serial=lambda w,op,token=None:({'active':False} if op=='status' else {'registered':token=='test-input-in-memory'})
  self.assertTrue(p3.admit(self.wake,[1],[],False,False,10))
  self.assertEqual(calls[-1],['gh','api','--method','POST','repos/qw2811569/jcv-podcast/actions/runners/registration-token'])
  self.assertNotIn('test-input-in-memory',str(calls)+str(self.events))
 def test_candidate_uses_isolated_account_and_paths(self):
  unit=(BASE/'jcv-p3-ci-runner.service').read_text()
  self.assertIn('User=jcvp3ci',unit);self.assertIn('ProtectSystem=strict',unit)
  self.assertIn('PrivateIPC=yes',unit);self.assertIn('/srv/jcv-p4-ci',unit)
  self.assertIn('UnsetEnvironment=GIT_ALTERNATE_OBJECT_DIRECTORIES GITHUB_TOKEN GH_TOKEN GOOGLE_APPLICATION_CREDENTIALS',unit)
  guest=(BASE/'p3-guest.py').read_text()
  self.assertIn("os.open('/dev/ttyS3'",guest);self.assertIn("elif op == 'retire':",guest)
if __name__=='__main__':unittest.main()
