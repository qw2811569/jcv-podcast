import importlib.util,json,pathlib,unittest
P=pathlib.Path(__file__).parent
spec=importlib.util.spec_from_file_location('fixture',P/'ep65-distribution.test.py');T=importlib.util.module_from_spec(spec);spec.loader.exec_module(T)
class Ledger2324(T.DistributionTests):
 def test_fake_cannot_claim_live(self):
  self.ready();x=json.loads(self.upload().stdout)
  self.assertIn('provider',x);self.assertNotEqual(x.get('evidence_boundary'),'live');self.assertIsNot(x.get('uploaded'),True);self.assertIsNone(x.get('file_url'))
 def test_other_checkout_cannot_output_canonical_or_formal(self):
  s=importlib.util.spec_from_file_location('dist',T.TOOL);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
  for p in ['/home/chenkuichen/app/jcv-podcast/podcast/data/probe-never-created','/home/chenkuichen/app/jcv-podcast-formal/podcast/ep65/cowork/probe-never-created']:
   with self.subTest(path=p),self.assertRaisesRegex(ValueError,'CANONICAL_OUTPUT_FORBIDDEN'):m.writable(pathlib.Path(p))
 def test_tmp_symlink_to_protected_is_rejected(self):
  s=importlib.util.spec_from_file_location('dist',T.TOOL);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
  link=self.base/'alias';link.symlink_to('/home/chenkuichen/app/jcv-podcast/podcast',target_is_directory=True)
  with self.assertRaisesRegex(ValueError,'SYMLINK_FORBIDDEN'):m.writable(link/'data/never-created')
 def test_receipt_provider_exact_binary_and_version(self):
  self.ready();x=json.loads(self.upload().stdout);provider=x.get('provider',{})
  self.assertEqual(provider.get('binary_sha256'),T.sha(self.bin.read_bytes()));self.assertEqual(provider.get('version'),'rclone v1.70.0-synthetic');self.assertEqual(provider.get('remote_type'),'drive');self.assertEqual(provider.get('config_path'),str(self.auth));self.assertFalse(x.get('live_verified'));self.assertEqual(x.get('evidence_boundary'),'synthetic')
 def test_binary_changes_during_copy_never_receipted(self):
  self.bin.write_text(self.bin.read_text().replace("shutil.copyfile(args[1],remote/name)","shutil.copyfile(args[1],remote/name);pathlib.Path(__file__).write_text(pathlib.Path(__file__).read_text()+'\\n# mutated')"))
  self.ready();x=json.loads(self.upload(ok=False).stdout);self.assertEqual(x.get('error'),'PROVIDER_BINARY_DRIFT');self.assertTrue(x.get('remote_write_may_have_occurred'));self.assertFalse((self.prepared/'upload-receipt.json').exists())
 def test_unverified_default_never_live_even_with_plausible_fileid(self):
  self.bin.write_text(self.bin.read_text().replace('SYNTHETIC_FILE_ID','PlausibleDriveFileId0123456789'))
  self.ready();x=json.loads(self.call('upload','--prepared-dir',self.prepared,'--plan-sha',self.plan_sha,'--config',self.config,'--config-sha',self.config_sha).stdout)
  self.assertEqual(x.get('evidence_boundary'),'unverified');self.assertIsNone(x.get('uploaded'));self.assertIsNone(x.get('file_url'));self.assertFalse(x.get('live_verified'));self.assertEqual(x.get('status'),'UNATTESTED_UPLOADED_VERIFIED')
 def test_live_flag_refused_before_provider(self):
  self.ready();self.call('upload','--prepared-dir',self.prepared,'--plan-sha',self.plan_sha,'--config',self.config,'--config-sha',self.config_sha,'--evidence-boundary','live',ok=False);self.assertEqual(self.calls(),[])
 def test_other_checkout_canonical_pilot_and_repo_outputs_forbidden(self):
  s=importlib.util.spec_from_file_location('dist',T.TOOL);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
  for p in ['/home/chenkuichen/app/jcv-podcast/deploy/never-created-probe.json','/home/chenkuichen/app/jcv-podcast/podcast/review/claude-app-skills-pilot-2026-10-16/ep65-b3-never-created-probe/plan.json','/home/chenkuichen/app/jcv-podcast-formal/deploy/never-created-probe.json']:
   with self.subTest(path=p),self.assertRaisesRegex(ValueError,'CANONICAL_OUTPUT_FORBIDDEN'):m.writable(pathlib.Path(p))
  # Preserve the accepted pilot exception for the executing canonical checkout only.
  m.PODCAST=m.CANONICAL_PODCAST
  allowed=m.CANONICAL_PODCAST/'review/claude-app-skills-pilot-2026-10-16/ep65-b3-never-created-probe/plan.json'
  self.assertEqual(m.writable(allowed),allowed)
if __name__=='__main__':unittest.main(verbosity=2)
