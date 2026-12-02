"""Characterize the promoted 07c transport using an actual JSON-line child."""
import sys
sys.dont_write_bytecode=True
import importlib.util, json, subprocess, tempfile, textwrap, time, unittest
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

    # mac-mini 2026-12-02 EP77: config.toml there has no jcv_work_order_memory.
    # `codex -c mcp_servers.<undefined>.enabled=false` exits 1 ("invalid transport")
    # before initialize, so each tick waited the full 25 s RPC deadline.
    CODEX_FIXTURE = textwrap.dedent('''
        import sys,json
        DEFINED={'codebase-memory-mcp','notion','pi'}
        args=sys.argv[1:]
        overrides=[args[i+1] for i,a in enumerate(args) if a=='-c']
        if any(o.split('.')[1] not in DEFINED for o in overrides if o.startswith('mcp_servers.')):
            print('Error: invalid transport',file=sys.stderr);sys.exit(1)
        if args[-3:]==['mcp','list','--json']:
            print('[{"name":"notion","transport":{"env":{"SECRET":"must-not-be-read"}}}]');sys.exit(0)
        assert args[:2]==['app-server','--stdio'],args
        for line in sys.stdin:
            row=json.loads(line)
            if 'id' not in row:continue
            method=row['method']
            if method=='initialize':value={}
            elif method=='thread/start':value={'thread':{'id':'ephemeral-child','ephemeral':True}}
            else:value={'data':[],'nextCursor':None}
            print(json.dumps({'id':row['id'],'result':value}),flush=True)
        ''')

    def load(self):
        source=Path(__file__).parent/'lib/drive-session/readonly-apps-client.py'
        spec=importlib.util.spec_from_file_location('readonly_transport_host',source)
        m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

    def test_host_without_a_listed_auxiliary_server_still_initializes(self):
        m=self.load()
        with tempfile.TemporaryDirectory() as tmp:
            script=Path(tmp)/'codex.py';script.write_text(self.CODEX_FIXTURE)
            popen=subprocess.Popen;spawned=[]
            def child(argv,**kw):
                spawned.append(list(argv));return popen([sys.executable,str(script),*argv[1:]],**kw)
            with patch.object(m.subprocess,'Popen',child):
                client=m.AppServer(apps_only=True)
            started=time.monotonic()
            try:
                client.open();self.assertEqual(client.thread_id,'ephemeral-child')
            finally:
                client.close()
                for pipe in (client.process.stdin,client.process.stdout,client.process.stderr):pipe.close()
            self.assertLess(time.monotonic()-started,10)
            argv=client.argv
            for name in ('codebase-memory-mcp','notion','pi'):self.assertIn('mcp_servers.'+name+'.enabled=false',argv)
            for name in ('jcv_work_order_memory','node_repl','codex_apps'):self.assertNotIn('mcp_servers.'+name+'.enabled=false',argv)
            checks=[a for a in spawned if a[-3:]==['mcp','list','--json']]
            self.assertEqual([a[2] for a in checks],['mcp_servers.'+n+'.enabled=false' for n in m.AUXILIARY_MCP])

    def test_child_exit_before_reply_stops_early_with_verbatim_deadline_and_context(self):
        m=self.load()
        popen=subprocess.Popen
        with patch.object(m.subprocess,'Popen',lambda argv,**kw:popen([sys.executable,'-c','import sys;sys.exit(1)'],**kw)):
            client=m.AppServer()
        started=time.monotonic()
        try:
            with self.assertRaises(RuntimeError) as caught:client.rpc('initialize',{},timeout=25)
        finally:
            client.close()
            for pipe in (client.process.stdin,client.process.stdout,client.process.stderr):pipe.close()
        self.assertLess(time.monotonic()-started,10)
        self.assertIs(type(caught.exception),RuntimeError)
        self.assertEqual(str(caught.exception),'BOUNDED_RPC_METADATA_DEADLINE')
        self.assertEqual((caught.exception.rpc_method,caught.exception.child_exit),('initialize',1))

    def test_config_check_timeout_is_a_named_transport_stop(self):
        m=self.load()
        def hung(*a,**kw):raise subprocess.TimeoutExpired(a[0],kw.get('timeout'))
        with patch.object(m.subprocess,'run',hung):
            with self.assertRaisesRegex(RuntimeError,'^READONLY_APP_SERVER_CONFIG_CHECK_TIMEOUT$'):
                m.loadable_override('/nonexistent/codex','mcp_servers.pi.enabled=false')

if __name__=='__main__':unittest.main()
