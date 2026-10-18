import sys
sys.dont_write_bytecode=True
import contextlib,importlib.util,io,json,pathlib,subprocess,tempfile,unittest
from unittest.mock import patch
P=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('caller_operator',P/'ep65-data-operator.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class CallerTests(unittest.TestCase):
 def exercise(self,mode='drift',change=None,diagnostic_failure=False,existing=False):
  with tempfile.TemporaryDirectory() as tmp:
   pilot=pathlib.Path(tmp)/'pilot';pilot.mkdir()
   (pilot/'ep65-a3-native-read.py').write_bytes((P/'ep65-a3-native-read.py').read_bytes())
   calls=[];snapshots={};shared={'status':'PASS','revision':75,'stateSha256':'a'*64}
   context="revision 75；state SHA256："+'a'*64
   original_read=pathlib.Path.read_text
   def read(path,*args,**kwargs):
    if str(path)=='/home/chenkuichen/.config/jcv-development/AI_CONTEXT.md':return context
    return original_read(path,*args,**kwargs)
   def bridge(command,**kwargs):
    if command[0]=='python3':return subprocess.CompletedProcess(command,0,json.dumps(shared),'')
    out=(pilot/command[2]).resolve();src=(pilot/command[3]).resolve();label=out.name;calls.append(label)
    if label=='native':
     if mode in ('waiting','success'):
      doc={'schema_version':'ep65-frozen-export/v1','episode':'ep65','air_date':'2026-10-21(Wed)','status':'WAITING_SOURCE','frozen':False,'files':[],'missing':['brief'],'blockers':[],'payload_transport':'ep65-bounded-chunks/v1'}
      if mode=='success':doc.update(status='FROZEN_EXACT_EXPORT',frozen=True,missing=[],files=[{'path':'ep65/source.md','bytes':0,'sha256':m.digest(b'')}])
      raw=m.limits.wire_json(doc);exitcode=0
     else:raw=b'Traceback (most recent call last):\nValueError: '+(b'SHARED_CONTEXT_DRIFT' if mode=='drift' else b'SHARED_CONTEXT_DRIFT_OTHER')+b'\n';exitcode=1
     t={'exitCode':exitcode,'closedObserved':True,'sourceSha256':m.digest(src.read_bytes()),'outputBytes':len(raw)}
     if change:t.update(change)
     out.with_suffix('.json').write_bytes(raw)
     receipt=pathlib.Path(str(out)+'-transport.json');receipt.write_text(json.dumps(t))
     snapshots.update(raw=raw,transport=receipt.read_bytes())
     if existing:pathlib.Path(str(out.parent/'diagnostic')+'-sealed.py').write_bytes(b'old evidence')
     if change and change.get('missing'):receipt.unlink()
     if change and change.get('timeout'):raise subprocess.TimeoutExpired(command,210)
     return subprocess.CompletedProcess(command,1 if exitcode else 0,'','')
    if label=='final' or label.isdigit():
     import ast
     request=ast.literal_eval(src.read_bytes().split(b'\n',1)[0].split(b'=',1)[1].decode())
     doc={'schema_version':'ep65-export-final/v1','index_sha256':request['index_sha256'],'status':'SOURCE_RECHECKED'} if label=='final' else {'schema_version':'ep65-export-chunk/v1','index_sha256':request['index_sha256'],'pieces':[{**piece,'data_hex':[]} for piece in request['pieces']]}
     raw=m.limits.wire_json(doc)
     out.with_suffix('.json').write_bytes(raw);pathlib.Path(str(out)+'-transport.json').write_text(json.dumps({'exitCode':0,'closedObserved':True,'sourceSha256':m.digest(src.read_bytes()),'outputBytes':len(raw)}))
     return subprocess.CompletedProcess(command,0,'','')
    if diagnostic_failure:raise RuntimeError('DIAGNOSTIC_FAILED')
    raw=b'{"synthetic_diagnostic":true}\n';out.with_suffix('.json').write_bytes(raw)
    pathlib.Path(str(out)+'-transport.json').write_text(json.dumps({'exitCode':0,'closedObserved':True,'sourceSha256':m.digest(src.read_bytes()),'outputBytes':len(raw)}))
    return subprocess.CompletedProcess(command,0,'','')
   with patch.object(m,'P',pilot),patch.object(pathlib.Path,'read_text',read),patch.object(m.subprocess,'run',bridge),patch.object(m.urllib.request,'urlopen') as url,contextlib.redirect_stdout(io.StringIO()):
    url.return_value.read.return_value=b'jcv-code-dev'
    if mode in ('waiting','success'):m.main()
    else:
     expected=subprocess.TimeoutExpired if change and change.get('timeout') else RuntimeError
     with self.assertRaises(expected) as caught:m.main()
     if expected is RuntimeError:self.assertTrue(str(caught.exception).startswith('EXISTING_OPERATOR_FAILED'))
   run=next((pilot/'ep65-data').iterdir())
   self.assertEqual((run/'native.json').read_bytes(),snapshots['raw'])
   if not (change and change.get('missing')):self.assertEqual((run/'native-transport.json').read_bytes(),snapshots['transport'])
   if mode not in ('waiting','success'):self.assertFalse((run/'manifest.json').exists());self.assertFalse((run/'sources').exists())
   binding=run/'diagnostic-binding.json'
   if calls==['native','diagnostic'] and not diagnostic_failure:
    b=json.loads(binding.read_bytes());self.assertEqual(b['failed_native_sha256'],m.digest(snapshots['raw']));self.assertEqual(b['failed_transport_sha256'],m.digest(snapshots['transport']));self.assertEqual(b['failed_run'],str(run))
   else:self.assertFalse(binding.exists())
   if existing:self.assertEqual((run/'diagnostic-sealed.py').read_bytes(),b'old evidence')
   return calls
 def test_main_context_drift_collects_once_and_preserves_original_error(self):self.assertEqual(self.exercise(),['native','diagnostic'])
 def test_main_success_and_waiting_do_not_diagnose(self):
  for mode in ('success','waiting'):
   with self.subTest(mode=mode):self.assertNotIn('diagnostic',self.exercise(mode))
 def test_main_other_failure_does_not_diagnose(self):self.assertEqual(self.exercise('other'),['native'])
 def test_main_incomplete_transport_does_not_diagnose(self):
  for change in ({'closedObserved':False},{'sourceSha256':'0'*64},{'outputBytes':1},{'exitCode':2},{'exitCode':True},{'missing':True},{'timeout':True}):
   with self.subTest(change=change):self.assertEqual(self.exercise(change=change),['native'])
 def test_main_diagnostic_failure_keeps_original_error_and_bytes(self):self.assertEqual(self.exercise(diagnostic_failure=True),['native','diagnostic'])
 def test_main_existing_diagnostic_not_overwritten(self):self.assertEqual(self.exercise(existing=True),['native'])
if __name__=='__main__':unittest.main(verbosity=2)
