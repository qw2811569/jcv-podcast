import sys
sys.dont_write_bytecode=True
import base64,hashlib,importlib.util,json,pathlib,tempfile,unittest
P=pathlib.Path(__file__).parent
s=importlib.util.spec_from_file_location('operator_ep65',P/'ep65-data-operator.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class OperatorTests(unittest.TestCase):
 def setUp(self):self.temp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.temp.name);self.source=b'fixture source';self.transport={'exitCode':0,'closedObserved':True,'sourceSha256':hashlib.sha256(self.source).hexdigest()}
 def tearDown(self):self.temp.cleanup()
 def row(self,p='ep65/source.md',b=b'fixture data'):return {'path':p,'data':base64.b64encode(b).decode(),'sha256':hashlib.sha256(b).hexdigest(),'bytes':len(b)}
 def doc(self):return {'schema_version':'ep65-frozen-export/v1','episode':'ep65','air_date':'2026-10-21(Wed)','status':'FROZEN_EXACT_EXPORT','frozen':True,'files':[self.row()],'blockers':[],'missing':[]}
 def test_blocked_no_sources(self):
  x=self.doc();x.update(frozen=False,status='WAITING_SOURCE',files=[],missing=['brief']);m.materialize(x,self.transport,self.source,self.root);self.assertFalse((self.root/'sources').exists());self.assertFalse(json.loads((self.root/'manifest.json').read_text())['frozen'])
 def test_exact_bytes_and_no_overwrite(self):
  m.materialize(self.doc(),self.transport,self.source,self.root);self.assertEqual((self.root/'sources/ep65/source.md').read_bytes(),b'fixture data')
  with self.assertRaises(FileExistsError):m.materialize(self.doc(),self.transport,self.source,self.root)
 def test_tampered_transport_or_payload_rejected_before_write(self):
  self.transport['sourceSha256']='0'*64
  with self.assertRaises(ValueError):m.materialize(self.doc(),self.transport,self.source,self.root)
  self.transport['sourceSha256']=hashlib.sha256(self.source).hexdigest();x=self.doc();x['files'][0]['bytes']=1
  with self.assertRaises(ValueError):m.materialize(x,self.transport,self.source,self.root)
  self.assertFalse((self.root/'sources').exists())
 def test_remote_failure_reported_before_json_parse(self):
  self.transport['exitCode']=1
  with self.assertRaisesRegex(ValueError,'NATIVE_TRANSPORT'):m.decode_native(b'Traceback: drift',self.transport,self.source)
 def test_escape_rejected(self):
  x=self.doc();x['files']=[self.row('../escape.md')]
  with self.assertRaises(ValueError):m.materialize(x,self.transport,self.source,self.root)
 def test_blocked_with_payload_rejected(self):
  x=self.doc();x.update(frozen=False,status='WAITING_SOURCE')
  with self.assertRaises(ValueError):m.materialize(x,self.transport,self.source,self.root)
if __name__=='__main__':unittest.main(verbosity=2)
