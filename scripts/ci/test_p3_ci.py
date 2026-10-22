import importlib.util,pathlib,types,unittest,tempfile
from unittest.mock import patch
BASE=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('lane_wake',BASE/'p3-wake.py')
lane=importlib.util.module_from_spec(spec);spec.loader.exec_module(lane)

class Admission(unittest.TestCase):
 def test_exact_repo_labels(self):
  own=['self-hosted','jcv-ci-1','jcv-podcast']
  self.assertTrue(lane.matches({'status':'queued','labels':own}))
  for labels in [own+['jcv-dev'],['self-hosted','jcv-dev'],['self-hosted','jcv-ci-1'],['ubuntu-latest']]:
   self.assertFalse(lane.matches({'status':'queued','labels':labels}))
  self.assertFalse(lane.matches({'status':'in_progress','labels':own}))
 def test_queued_child_of_in_progress_workflow_is_detected(self):
  def run(args):
   if '/jobs?' in args[-1]:return {'jobs':[{'id':8,'status':'queued','labels':['self-hosted','jcv-ci-1','jcv-podcast']}]}
   return {'workflow_runs':[] if 'status=queued' in args[-1] else [{'id':7,'head_sha':'abc','event':'pull_request'}]}
  found=lane.demand(run)
  self.assertEqual(found[0]['repo'],lane.REPO);self.assertEqual(found[0]['jobId'],8)
 def test_pending_workflow_with_queued_job_is_detected(self):
  def run(args):
   if '/jobs?' in args[-1]:return {'jobs':[{'id':9,'status':'queued','labels':['self-hosted','jcv-ci-1','jcv-podcast']}]}
   return {'workflow_runs':[{'id':8,'head_sha':'pending','event':'pull_request'}] if 'status=pending' in args[-1] else []}
  self.assertEqual(lane.demand(run)[0]['jobId'],9)
 def test_parallel_admission_uses_only_own_repo_and_token_stays_in_memory(self):
  calls=[];logs=[];probe='ONLY_IN_MEMORY_FIXTURE';serials=[]
  def run(args):
   calls.append(args)
   return {'token':probe} if args[-1].endswith('registration-token') else {'runners':[]}
  wake=types.SimpleNamespace(run=run,log=logs.append,serial=serials.append)
  with tempfile.TemporaryDirectory() as root,patch.object(lane,'BASE',pathlib.Path(root)),patch.object(lane,'serial',side_effect=[{'active':False},{'active':True}]) as native:
   lane.admit(wake,[{'jobId':8}],1)
   self.assertEqual(native.call_args.args[-1],probe)
  self.assertTrue(all('repos/'+lane.REPO+'/' in args[-1] for args in calls))
  self.assertNotIn(probe,str(logs)+str(calls));self.assertEqual(serials,['witness-warm'])
 def test_active_own_worker_is_never_replaced(self):
  wake=types.SimpleNamespace(run=lambda _:self.fail('active runner must not mint'),log=lambda _:None)
  with tempfile.TemporaryDirectory() as root,patch.object(lane,'BASE',pathlib.Path(root)),patch.object(lane,'serial',return_value={'active':True}):lane.admit(wake,[1],1)
 def test_lane_failure_never_sets_global_hold_or_blocks_caller(self):
  wake=types.SimpleNamespace(run=lambda _:self.fail('fingerprint failed before mint'),log=lambda _:None)
  with tempfile.TemporaryDirectory() as root,patch.object(lane,'BASE',pathlib.Path(root)),patch.object(lane,'serial',side_effect=RuntimeError('fingerprint mismatch')):
   self.assertIsNone(lane.admit(wake,[1],1))
   self.assertTrue((pathlib.Path(root)/'p3-hold.json').exists())
   self.assertFalse((pathlib.Path(root)/'wake-stop.json').exists())
 def test_runner_hard_deadline_covers_workflow_and_cleanup(self):
  import re
  workflows=[(BASE.parent.parent/'.github/workflows'/name).read_text()
             for name in ('podcast-ci.yml','friday-operator-ci.yml')]
  workflow_minutes=max(int(minutes) for workflow in workflows
                       for minutes in re.findall(r'^    timeout-minutes: (\d+)$',workflow,re.M))
  unit=(BASE/'jcv-p3-ci-runner.service').read_text()
  runtime_minutes=int(re.search(r'^RuntimeMaxSec=(\d+)min$',unit,re.M).group(1))
  self.assertGreaterEqual(runtime_minutes,workflow_minutes+5,'runner must allow the full GitHub deadline and cleanup')
  self.assertLessEqual(runtime_minutes,60,'ephemeral runner still has a bounded hard lifetime')
 def test_peer_mounts_and_shared_resource_ceiling(self):
  unit=(BASE/'jcv-p3-ci-runner.service').read_text()
  # Real credential drop: systemd's User= initgroups() always leaves the
  # primary group as a supplementary group; only this fixed setpriv argv,
  # started under the '!' prefix inside the full sandbox, clears it.
  expected=('!/usr/bin/setpriv --reuid=jcvp3ci --regid=jcvp3ci --clear-groups --inh-caps=-all '
            '--ambient-caps=-all --bounding-set=-all --no-new-privs -- /opt/jcv-p3-ci/runner/bin/Runner.Listener run --once')
  def effective(text):
   rows={};section=None
   for raw in text.splitlines():
    line=raw.strip()
    if not line or line[0] in '#;':continue
    self.assertFalse(line.endswith('\\'),'no continuation lines')
    if line.startswith('[') and line.endswith(']'):section=line;continue
    key,sep,value=line.partition('=')
    if sep:rows.setdefault((section,key.strip()),[]).append(value)
   return rows
  def contract(text):
   rows=effective(text)
   self.assertEqual(rows.get(('[Service]','ExecStart')),[expected])
   self.assertEqual([k for k in rows if k[1]=='ExecStart'],[('[Service]','ExecStart')])
   self.assertEqual((rows.get(('[Service]','User')),rows.get(('[Service]','Group'))),(['jcvp3ci'],['jcvp3ci']))
  contract(unit)
  line='ExecStart='+expected
  for label,mutant in (('comment only',unit.replace(line,'#'+line+'\nExecStart=/opt/jcv-p3-ci/runner/bin/Runner.Listener run --once')),
                       ('duplicate',unit.replace(line,line+'\n'+line)),
                       ('plus prefix',unit.replace('=!/usr','=+/usr')),('no prefix',unit.replace('=!/usr','=/usr')),
                       ('keep groups',unit.replace(' --clear-groups','')),('inh caps',unit.replace(' --inh-caps=-all','')),
                       ('ambient caps',unit.replace(' --ambient-caps=-all','')),('bounding set',unit.replace(' --bounding-set=-all','')),
                       ('new privs',unit.replace(' --no-new-privs','')),('other user',unit.replace('User=jcvp3ci','User=root'))):
   with self.subTest(label):
    self.assertNotEqual(mutant,unit)
    with self.assertRaises(AssertionError):contract(mutant)
  self.assertIn('ProtectProc=invisible',unit);self.assertIn('ProtectKernelTunables=yes',unit);self.assertIn('ProcSubset=all',unit)
  self.assertIn('Slice=jcvextras.slice',unit);self.assertIn('AllowedCPUs=6-7',unit)
  self.assertIn('MemoryMax=4G',unit);self.assertIn('KillMode=control-group',unit)
  for peer in ['p2','p3','p4']:
   if peer!='p3':self.assertIn('-/srv/jcv-'+peer+'-ci',unit)
 def test_guest_rejects_active_invalid_and_low_water_before_config(self):
  spec=importlib.util.spec_from_file_location('guest',BASE/'p3-guest.py');guest=importlib.util.module_from_spec(spec)
  with patch('pwd.getpwnam',return_value=types.SimpleNamespace(pw_uid=1234,pw_gid=1234)):spec.loader.exec_module(guest)
  with patch.object(guest,'active',return_value=True),patch.object(guest,'clean') as clean:
   with self.assertRaisesRegex(RuntimeError,'already active'):guest.register('NATIVEFIXTUREONLY')
   clean.assert_not_called()
  with patch.object(guest,'active',return_value=False),patch.object(guest,'clean') as clean:
   for token in [None,'', 'line\nINJECTION','a'*256]:
    with self.assertRaisesRegex(RuntimeError,'invalid registration'):guest.register(token)
   clean.assert_not_called()
  with patch.object(guest,'active',return_value=False),patch.object(guest,'clean'),patch.object(guest,'snapshot',return_value={'freeBytes':20*1024**3}),patch.object(guest,'call') as config:
   with self.assertRaisesRegex(RuntimeError,'low-water'):guest.register('NATIVEFIXTUREONLY')
   config.assert_not_called()

if __name__=='__main__':unittest.main()
