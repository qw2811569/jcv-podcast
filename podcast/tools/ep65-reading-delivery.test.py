"""Synthetic provider tests; no real Drive or app delivery claims."""
import importlib.util,json,tempfile,unittest
from pathlib import Path
from types import SimpleNamespace

P=Path(__file__).parent

def module(name,file):
 s=importlib.util.spec_from_file_location(name,P/file);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m

f=module('delivery_fixture','ep65-package-proof.test.py')
t=module('delivery_transport_fixture','ep65-distribution.test.py')
r=module('delivery_reading','ep65-app-reading.py')
m=module('reading_delivery','ep65-reading-delivery.py')

class DeliveryTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.base=Path(self.tmp.name)
  self.run=self.base/'native';_,self.pin=f.build_run(self.run,extra={'ep65/source.pdf':b'%PDF-1.7\nfixture'})
  self.reading=self.base/'reading';r.prepare(self.run,self.pin,self.reading)
  self.binary=self.base/'rclone';self.binary.write_text(t.FAKE);self.binary.chmod(0o700)
  self.auth=self.base/'auth.conf';self.auth.write_text('synthetic placeholder, no credential')
  self.control=self.base/'control.json';self.control.write_text('{}')
  self.config=self.base/'config.json'
  c=dict(schema_version='ep65-distribution-config/v1',episode='ep65',purpose='private-candidate-materials',
    owner_reference='SYNTHETIC_OWNER_REFERENCE',folder_path='韭菜之聲／製作資料包',folder_id='OWNER_FIXED_FOLDER_123',
    folder_url='https://drive.google.com/drive/folders/OWNER_FIXED_FOLDER_123',remote='existing',
    rclone_binary=str(self.binary),rclone_config=str(self.auth),candidate_database_id=None)
  self.config.write_bytes(m.d.raw(c));self.output=self.base/'delivery'
  self.a=SimpleNamespace(config=str(self.config),config_sha=m.d.sha(self.config.read_bytes()),package_dir=str(self.run),
    package_sha=self.pin,reading_dir=str(self.reading),output_root=str(self.output),evidence_boundary='synthetic')
 def ready(self):
  result=m.prepare(self.a);self.a.plan_sha=result['plan_sha256'];return result
 def calls(self):
  p=self.base/'calls.jsonl';return [json.loads(x) for x in p.read_text().splitlines()] if p.exists() else []
 def controls(self,**kw):self.control.write_text(json.dumps(kw))
 def test_exact_text_pdf_and_manifest_delivered_and_readback(self):
  self.ready();result=m.upload(self.a)
  self.assertTrue(result['ok']);self.assertFalse(result['live_verified']);self.assertFalse(result['app_read_verified'])
  self.assertFalse(result['uploaded']);self.assertTrue(result['simulated_uploaded'])
  self.assertEqual(result['package_sha256'],self.pin)
  self.assertEqual({x['path'] for x in result['files']},{x.name for x in self.reading.iterdir()})
  for row in result['files']:
   self.assertEqual((self.base/'remote'/row['remote_name']).read_bytes(),(self.reading/row['path']).read_bytes())
   self.assertIsNone(row['file_url'])
  self.assertTrue(any(x['path'].endswith('.pdf') for x in result['files']))
 def test_replay_does_not_copy_or_rewrite_original_receipt(self):
  self.ready();m.upload(self.a);receipt=self.output/'delivery-receipt.json';before=(receipt.read_bytes(),receipt.stat().st_mtime_ns)
  first=len([x for x in self.calls() if x[0]=='copyto']);m.upload(self.a)
  self.assertEqual(first,len([x for x in self.calls() if x[0]=='copyto']))
  self.assertEqual(before,(receipt.read_bytes(),receipt.stat().st_mtime_ns))
 def test_prepare_no_network_and_idempotent(self):
  first=self.ready();before=(self.output/'delivery-plan.json').stat().st_mtime_ns
  self.assertEqual(first['plan_sha256'],m.prepare(self.a)['plan_sha256']);self.assertEqual(self.calls(),[])
  self.assertEqual(before,(self.output/'delivery-plan.json').stat().st_mtime_ns)
 def test_wrong_package_and_extra_reading_doc_rejected_before_output(self):
  self.a.package_sha='0'*64
  with self.assertRaises(ValueError):m.prepare(self.a)
  self.assertFalse(self.output.exists());self.a.package_sha=self.pin
  (self.reading/'unknown.txt').write_text('not declared')
  with self.assertRaises(ValueError):m.prepare(self.a)
  self.assertFalse(self.output.exists());self.assertEqual(self.calls(),[])
 def test_config_plan_and_reading_drift_prevent_network(self):
  self.ready();original=self.config.read_bytes();self.config.write_bytes(original+b' ')
  with self.assertRaises(ValueError):m.upload(self.a)
  self.config.write_bytes(original);manifest=self.reading/'reading-manifest.json';data=manifest.read_bytes();manifest.write_bytes(data+b' ')
  with self.assertRaises(ValueError):m.upload(self.a)
  manifest.write_bytes(data);(self.output/'delivery-plan.json').write_text('{}')
  with self.assertRaises(ValueError):m.upload(self.a)
  self.assertEqual(self.calls(),[])
 def test_corrupt_remote_duplicate_and_provider_failure_no_success_receipt(self):
  self.ready();self.controls(corrupt_readback=True)
  with self.assertRaisesRegex(ValueError,'REMOTE_SHA_CONFLICT|PROVIDER_OUTPUT_LIMIT'):m.upload(self.a)
  self.assertFalse((self.output/'delivery-receipt.json').exists())
  self.controls(duplicate=True)
  with self.assertRaisesRegex(ValueError,'REMOTE_DUPLICATE_OR_INVALID'):m.upload(self.a)
  self.controls(fail='version')
  with self.assertRaisesRegex(ValueError,'PROVIDER_COMMAND_FAILED'):m.upload(self.a)
  self.assertFalse((self.output/'delivery-receipt.json').exists())
 def test_disconnect_reports_uncertain_write_then_retries_exact(self):
  self.ready();self.controls(disconnect_after_copy=True)
  with self.assertRaises(ValueError) as captured:m.upload(self.a)
  self.assertTrue(captured.exception.remote_write_may_have_occurred)
  self.assertFalse((self.output/'delivery-receipt.json').exists());self.controls()
  self.assertTrue(m.upload(self.a)['ok'])
 def test_source_changed_during_upload_never_gets_success_receipt(self):
  self.ready();self.controls(mutate_plan_after_copy=True)
  with self.assertRaisesRegex(ValueError,'OUTPUT_INVENTORY_DRIFT'):m.upload(self.a)
  self.assertFalse((self.output/'delivery-receipt.json').exists())
 def test_existing_remote_different_bytes_is_not_replaced(self):
  self.ready();plan=json.loads((self.output/'delivery-plan.json').read_bytes());remote=self.base/'remote';remote.mkdir()
  target=remote/plan['files'][0]['remote_name'];target.write_bytes(b'wrong')
  with self.assertRaises(ValueError):m.upload(self.a)
  self.assertEqual(target.read_bytes(),b'wrong');self.assertFalse(any(x[0]=='copyto' for x in self.calls()))
 def test_output_overlap_and_symlinks_rejected_before_mutation(self):
  self.a.output_root=str(self.reading/'inside')
  with self.assertRaisesRegex(ValueError,'OUTPUT_OVERLAP'):m.prepare(self.a)
  alias=self.base/'alias';alias.symlink_to(self.reading,target_is_directory=True);self.a.reading_dir=str(alias)
  with self.assertRaisesRegex(ValueError,'SYMLINK_FORBIDDEN'):m.prepare(self.a)
 def test_live_claim_rejected_before_provider(self):
  self.ready();self.a.evidence_boundary='live'
  with self.assertRaisesRegex(ValueError,'LIVE_PROVIDER_ATTESTATION_REQUIRED'):m.upload(self.a)
  self.assertEqual(self.calls(),[])
if __name__=='__main__':unittest.main(verbosity=2)
