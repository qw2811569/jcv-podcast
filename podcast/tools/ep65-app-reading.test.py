"""Synthetic exact native chains, not actual Claude app reading evidence."""
import importlib.util,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
P=Path(__file__).parent

def module(name,file):
 s=importlib.util.spec_from_file_location(name,P/file);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
f=module('fixture','ep65-package-proof.test.py')
m=module('reading','ep65-app-reading.py')

class ReadingTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.base=Path(self.tmp.name)
  self.run=self.base/'native';self.out=self.base/'reading'
 def build(self,extra=None):
  _,self.pin=f.build_run(self.run,extra=extra);return self.pin
 def test_exact_coverage_determinism_utf8_and_manifest_identity(self):
  self.build({'ep65/中文.json':('中文\r\n'*700).encode(),'ep65/empty.txt':b''})
  result=m.prepare(self.run,self.pin,self.out,document_bytes=2048,max_documents=12)
  self.assertEqual(result['status'],'LOCAL_READING_PROJECTION_ONLY');self.assertFalse(result['app_read_verified'])
  manifest=json.loads((self.out/'reading-manifest.json').read_bytes())
  self.assertEqual(manifest['package_sha256'],self.pin)
  native=json.loads((self.run/'manifest.json').read_bytes())
  self.assertEqual({r['path'] for r in manifest['sources']},{r['path'] for r in native['files']})
  for row in manifest['sources']:
   pieces=[]
   for span in row['spans']:
    blob=(self.out/span['document']).read_bytes();blob.decode('utf-8');self.assertLessEqual(len(blob),2048)
    pieces.append(blob[span['document_offset']:span['document_offset']+span['bytes']])
   self.assertEqual(b''.join(pieces),(self.run/'sources'/row['path']).read_bytes())
  second=self.base/'second';m.prepare(self.run,self.pin,second,document_bytes=2048,max_documents=12)
  self.assertEqual({p.name:p.read_bytes() for p in self.out.iterdir()},{p.name:p.read_bytes() for p in second.iterdir()})
  self.assertTrue(m.verify(self.run,self.pin,self.out)['ok'])
 def test_pdf_is_exact_separate_attachment(self):
  raw=b'%PDF-1.7\n\x00\xff\n';self.build({'ep65/source.pdf':raw});m.prepare(self.run,self.pin,self.out)
  manifest=json.loads((self.out/'reading-manifest.json').read_bytes());row=next(r for r in manifest['sources'] if r['path'].endswith('.pdf'))
  self.assertEqual((self.out/row['spans'][0]['document']).read_bytes(),raw)
  self.assertTrue(m.verify(self.run,self.pin,self.out)['ok'])
 def test_invalid_text_never_silently_replaced_or_published(self):
  self.build({'ep65/binary.bin':b'\xffbad'})
  with self.assertRaisesRegex(ValueError,'SOURCE_NOT_UTF8'):m.prepare(self.run,self.pin,self.out)
  self.assertFalse(self.out.exists())
 def test_limits_before_output_and_no_overwrite(self):
  self.build({'ep65/big.txt':b'x'*10000})
  with self.assertRaisesRegex(ValueError,'READING_DOCUMENT_LIMIT'):m.prepare(self.run,self.pin,self.out,document_bytes=1024,max_documents=1)
  self.assertFalse(self.out.exists());m.prepare(self.run,self.pin,self.out)
  with self.assertRaisesRegex(ValueError,'OUTPUT_EXISTS'):m.prepare(self.run,self.pin,self.out)
 def test_source_or_chunk_chain_tamper_rejected_before_output(self):
  self.build();(self.run/'chunks/0000.json').write_text('{}')
  with self.assertRaises(ValueError):m.prepare(self.run,self.pin,self.out)
  self.assertFalse(self.out.exists())
 def test_unknown_output_symlink_and_overlap_rejected(self):
  self.build();m.prepare(self.run,self.pin,self.out)
  (self.out/'unknown.txt').write_text('unknown')
  with self.assertRaisesRegex(ValueError,'OUTPUT_INVENTORY_DRIFT'):m.verify(self.run,self.pin,self.out)
  alias=self.base/'alias';alias.symlink_to(self.base,target_is_directory=True)
  with self.assertRaisesRegex(ValueError,'SYMLINK_FORBIDDEN'):m.prepare(self.run,self.pin,alias/'never')
  with self.assertRaisesRegex(ValueError,'OUTPUT_OVERLAP'):m.prepare(self.run,self.pin,self.run/'reading')
 def test_text_or_manifest_span_drift_rejected(self):
  self.build();m.prepare(self.run,self.pin,self.out)
  doc=next(self.out.glob('reading-*.txt'));doc.write_bytes(doc.read_bytes()+b'changed')
  with self.assertRaisesRegex(ValueError,'READING_BYTES_DRIFT|FILE_INVALID_OR_TOO_LARGE'):m.verify(self.run,self.pin,self.out)
 def test_manifest_span_and_protected_output_rejected(self):
  self.build();m.prepare(self.run,self.pin,self.out)
  manifest=self.out/'reading-manifest.json';value=json.loads(manifest.read_bytes())
  value['sources'][0]['spans'][0]['document_offset']+=1;manifest.write_text(json.dumps(value))
  with self.assertRaisesRegex(ValueError,'READING_MANIFEST_DRIFT'):m.verify(self.run,self.pin,self.out)
  for target in ['/home/chenkuichen/app/jcv-podcast/podcast/ep65/app-reading-never-created','/home/chenkuichen/app/jcv-podcast-formal/podcast/data/never-created']:
   with self.subTest(path=target),self.assertRaisesRegex(ValueError,'CANONICAL_OUTPUT_FORBIDDEN'):m.prepare(self.run,self.pin,target)
 def test_protected_output_rejected_before_filesystem_probe(self):
  targets=[
   Path('/home/chenkuichen/app/jcv-podcast/podcast/ep65/never-created'),
   Path('/home/chenkuichen/app/jcv-podcast-formal/podcast/data/never-created'),
   P.parent/'ep65/never-created',
  ]
  for target in targets:
   with self.subTest(path=target),patch.object(Path,'is_symlink',side_effect=PermissionError('protected parent cannot be traversed')):
    with self.assertRaisesRegex(ValueError,'CANONICAL_OUTPUT_FORBIDDEN'):m.destination(target)
 def test_symlink_ancestor_rejected_before_unreadable_target(self):
  blocked=self.base/'blocked';blocked.mkdir();blocked.chmod(0)
  self.addCleanup(blocked.chmod,0o700)
  alias=self.base/'alias';alias.symlink_to(blocked,target_is_directory=True)
  with self.assertRaisesRegex(ValueError,'SYMLINK_FORBIDDEN'):m.destination(alias/'child/never-created')
 def test_wrong_package_or_waiting_source_cannot_project(self):
  self.build()
  with self.assertRaises(ValueError):m.prepare(self.run,'0'*64,self.out)
  self.assertFalse(self.out.exists())
if __name__=='__main__':unittest.main(verbosity=2)
