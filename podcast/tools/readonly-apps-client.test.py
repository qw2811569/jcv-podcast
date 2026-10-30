"""Characterize the promoted 07c transport using an actual JSON-line child."""
import sys
sys.dont_write_bytecode=True
import importlib.util, json, subprocess, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

class TransportTests(unittest.TestCase):
    def test_rpc_inventory_error_and_child_reaping(self):
        source=Path(__file__).parent/'lib/drive-session/readonly-apps-client.py'
        spec=importlib.util.spec_from_file_location('readonly_transport',source)
        m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
        fake='''import sys,json
for line in sys.stdin:
 row=json.loads(line)
 if 'id' not in row:continue
 method=row['method']
 if method=='initialize':value={}
 elif method=='thread/start':
  assert row['params']['sandbox']=='read-only' and row['params']['ephemeral'] is True
  value={'thread':{'id':'ephemeral-child','ephemeral':True}}
 elif method=='mcpServerStatus/list':value={'data':[{'name':'codex_apps','tools':{}}],'nextCursor':None}
 else:
  print(json.dumps({'id':row['id'],'error':{'code':-32000,'message':'private upstream payload'}}),flush=True);continue
 print(json.dumps({'id':row['id'],'result':value}),flush=True)
'''
        with tempfile.TemporaryDirectory() as tmp:
            script=Path(tmp)/'fake.py';script.write_text(fake)
            popen=subprocess.Popen
            with patch.object(m.subprocess,'Popen',lambda *a,**kw:popen([sys.executable,str(script)],**kw)):
                client=m.AppServer()
            try:
                client.open();self.assertEqual(client.inventory(),[{'name':'codex_apps','tools':{}}])
                with self.assertRaisesRegex(RuntimeError,'^RPC_ERROR_CODE_-32000$'):client.rpc('error-test',{})
            finally:
                result=client.close()
                for pipe in (client.process.stdin,client.process.stdout,client.process.stderr):pipe.close()
            self.assertEqual(result['exit'],0);self.assertTrue(result['reaped'])
            self.assertIsNotNone(client.process.poll())

if __name__=='__main__':unittest.main()
