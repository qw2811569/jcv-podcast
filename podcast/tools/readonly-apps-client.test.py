"""Characterize the promoted 07c transport using an actual JSON-line child."""
import sys
sys.dont_write_bytecode=True
import importlib.util, json, os, subprocess, tempfile, textwrap, time, unittest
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
    # Env knobs: FAKE_DEFINED, FAKE_BROKEN (defined but override unloadable),
    # FAKE_MAX (max overrides codex accepts at once), FAKE_BASE_BROKEN, FAKE_SLEEP,
    # FAKE_GET_FAIL=<name>:<generic|signal|localized> (how `mcp get` fails),
    # FAKE_RPC_SLEEP=<method>:<seconds> (slow app-server reply).
    # `mcp get` texts mirror codex 0.172 run against an isolated synthetic CODEX_HOME.
    CODEX_FIXTURE = textwrap.dedent('''
        import os,sys,json,time
        env=os.environ
        time.sleep(float(env.get('FAKE_SLEEP','0')))
        DEFINED=set(env.get('FAKE_DEFINED','codebase-memory-mcp,notion,pi').split(','))
        BROKEN=set(filter(None,env.get('FAKE_BROKEN','').split(',')))
        args=sys.argv[1:]
        overrides=[args[i+1].split('.')[1] for i,a in enumerate(args) if a=='-c' and args[i+1].startswith('mcp_servers.')]
        def die():print('Error: invalid transport token=sk-SECRET',file=sys.stderr);sys.exit(1)
        if env.get('FAKE_BASE_BROKEN'):die()
        if any(o not in DEFINED or o in BROKEN for o in overrides) or len(overrides)>int(env.get('FAKE_MAX','99')):die()
        if args[-3:]==['mcp','list','--json']:
            print('[{"name":"notion","transport":{"env":{"SECRET":"must-not-be-read"}}}]');sys.exit(0)
        if args[:2]==['mcp','get']:
            fail=dict(x.split(':') for x in filter(None,env.get('FAKE_GET_FAIL','').split(',')))
            how=fail.get(args[2])
            if how=='signal':import signal;os.kill(os.getpid(),signal.SIGTERM);time.sleep(5)
            if how=='generic':print('Error: failed to load bootstrap configuration token=sk-SECRET',file=sys.stderr);sys.exit(1)
            if how=='localized':print("Erreur : aucun serveur MCP nommé '"+args[2]+"'",file=sys.stderr);sys.exit(1)
            if args[2] in DEFINED:print('{"env":{"SECRET":"must-not-be-read"}}');sys.exit(0)
            print("Error: No MCP server named '"+args[2]+"' found.",file=sys.stderr);sys.exit(1)
        assert args[:2]==['app-server','--stdio'],args
        for line in sys.stdin:
            row=json.loads(line)
            if 'id' not in row:continue
            method=row['method']
            slow=dict(x.split(':') for x in filter(None,env.get('FAKE_RPC_SLEEP','').split(',')))
            if method in slow:time.sleep(float(slow[method]))
            if method=='initialize':value={}
            elif method=='thread/start':value={'thread':{'id':'ephemeral-child','ephemeral':True}}
            elif method=='rpc-error':
                print(json.dumps({'id':row['id'],'error':{'code':row['params']['code'],'message':'sk-SECRET'}}),flush=True);continue
            else:value={'data':[],'nextCursor':None}
            print(json.dumps({'id':row['id'],'result':value}),flush=True)
        ''')

    def load(self):
        source=Path(__file__).parent/'lib/drive-session/readonly-apps-client.py'
        spec=importlib.util.spec_from_file_location('readonly_transport_host',source)
        m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

    def fake(self,m,tmp,spawned):
        script=Path(tmp)/'codex.py';script.write_text(self.CODEX_FIXTURE)
        popen=subprocess.Popen
        def child(argv,**kw):
            spawned.append(list(argv));return popen([sys.executable,str(script),*argv[1:]],**kw)
        return patch.object(m.subprocess,'Popen',child)

    def close(self,client):
        client.close()
        for pipe in (client.process.stdin,client.process.stdout,client.process.stderr):pipe.close()

    def test_host_without_a_listed_auxiliary_server_still_initializes(self):
        m=self.load();spawned=[]
        with tempfile.TemporaryDirectory() as tmp, self.fake(m,tmp,spawned):
            started=time.monotonic()
            client=m.AppServer(apps_only=True)
            try:
                client.open();self.assertEqual(client.thread_id,'ephemeral-child')
            finally:self.close(client)
        self.assertLess(time.monotonic()-started,10)
        argv=client.argv
        for name in ('codebase-memory-mcp','notion','pi'):self.assertIn('mcp_servers.'+name+'.enabled=false',argv)
        for name in ('jcv_work_order_memory','node_repl','codex_apps'):self.assertNotIn('mcp_servers.'+name+'.enabled=false',argv)
        # Skipped only after `mcp get` proved the name undefined; combined set verified.
        self.assertIn(['/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/codex','mcp','get','jcv_work_order_memory','--json'],[a[:5] for a in spawned])
        self.assertEqual(spawned[-2][-3:],['mcp','list','--json']);self.assertEqual(spawned[-2].count('-c'),3)
        self.assertEqual(spawned[-1][1:3],['app-server','--stdio'])

    def assert_stops_before_app_server(self,code,**env):
        m=self.load();spawned=[]
        with tempfile.TemporaryDirectory() as tmp, self.fake(m,tmp,spawned), patch.dict(os.environ,env):
            with self.assertRaises(RuntimeError) as caught:m.AppServer(apps_only=True)
        self.assertIs(type(caught.exception),RuntimeError)
        self.assertEqual(str(caught.exception),code)
        self.assertNotIn('SECRET',repr(caught.exception.__dict__))
        self.assertFalse([a for a in spawned if 'app-server' in a])
        return spawned

    def test_defined_server_whose_override_will_not_load_stops_before_drive(self):
        self.assert_stops_before_app_server('READONLY_APP_SERVER_OVERRIDE_UNLOADABLE',FAKE_BROKEN='notion')

    def test_defined_server_whose_query_fails_is_never_treated_as_undefined(self):
        # notion is defined but its override fails; a failing `mcp get` must not look like "undefined".
        for how in ('generic','signal','localized'):
            with self.subTest(how=how):
                self.assert_stops_before_app_server('READONLY_APP_SERVER_OVERRIDE_QUERY_FAILED',FAKE_BROKEN='notion',FAKE_GET_FAIL='notion:'+how)

    def test_undefined_name_whose_query_reply_is_not_exact_stops(self):
        for how in ('generic','signal','localized'):
            with self.subTest(how=how):
                self.assert_stops_before_app_server('READONLY_APP_SERVER_OVERRIDE_QUERY_FAILED',FAKE_GET_FAIL='jcv_work_order_memory:'+how)

    def test_startup_shares_one_deadline_across_handshake(self):
        m=self.load();spawned=[]
        with tempfile.TemporaryDirectory() as tmp, self.fake(m,tmp,spawned), patch.dict(os.environ,{'FAKE_RPC_SLEEP':'thread/start:4'}), \
             patch.object(m,'STARTUP_BUDGET',1.5):
            client=m.AppServer(apps_only=True)
            started=time.monotonic()
            try:
                with self.assertRaises(RuntimeError) as caught:client.open()
                elapsed=time.monotonic()-started   # before close() reaps the sleeping child
            finally:self.close(client)
        self.assertLess(elapsed,3)
        self.assertEqual(str(caught.exception),'BOUNDED_RPC_METADATA_DEADLINE')
        self.assertEqual(caught.exception.rpc_method,'thread/start')

    def test_inventory_after_spent_startup_budget_stops_but_tool_calls_keep_own_bound(self):
        m=self.load();spawned=[]
        with tempfile.TemporaryDirectory() as tmp, self.fake(m,tmp,spawned):
            client=m.AppServer(apps_only=True)
            try:
                client.open();client.startup_deadline=time.monotonic()-1
                with self.assertRaises(RuntimeError) as caught:client.inventory()
                self.assertEqual((str(caught.exception),caught.exception.rpc_method),('BOUNDED_RPC_METADATA_DEADLINE','mcpServerStatus/list'))
                self.assertEqual(client.rpc('mcpServer/tool/call',{}),{'data':[],'nextCursor':None})
            finally:self.close(client)

    def test_combined_overrides_that_will_not_load_stop_before_drive(self):
        spawned=self.assert_stops_before_app_server('READONLY_APP_SERVER_OVERRIDE_UNLOADABLE',FAKE_MAX='2')
        self.assertEqual(spawned[-1].count('-c'),3)

    def test_unloadable_base_config_stops_before_drive(self):
        spawned=self.assert_stops_before_app_server('READONLY_APP_SERVER_CONFIG_UNLOADABLE',FAKE_BASE_BROKEN='1')
        self.assertEqual(len(spawned),1)

    def test_config_checks_share_one_bounded_budget(self):
        m=self.load();spawned=[]
        with tempfile.TemporaryDirectory() as tmp, self.fake(m,tmp,spawned), patch.dict(os.environ,{'FAKE_SLEEP':'0.4'}):
            started=time.monotonic()
            with self.assertRaisesRegex(RuntimeError,'^READONLY_APP_SERVER_CONFIG_CHECK_TIMEOUT$'):
                m.mcp_overrides('/Users/chenkuichen/.nvm/versions/node/v24.13.1/bin/codex',budget=1.0)
        self.assertLess(time.monotonic()-started,3)
        self.assertLessEqual(len(spawned),3)

    def test_missing_cli_is_a_named_stop(self):
        m=self.load()
        with self.assertRaisesRegex(RuntimeError,'^READONLY_APP_SERVER_CLI_UNAVAILABLE$'):
            m.mcp_overrides('/nonexistent/codex-cli-for-test')

    def test_child_exit_before_reply_stops_early_with_verbatim_deadline_and_context(self):
        m=self.load()
        popen=subprocess.Popen
        with patch.object(m.subprocess,'Popen',lambda argv,**kw:popen([sys.executable,'-c','import sys;sys.exit(1)'],**kw)):
            client=m.AppServer()
        started=time.monotonic()
        try:
            with self.assertRaises(RuntimeError) as caught:client.rpc('initialize',{},timeout=25)
        finally:self.close(client)
        self.assertLess(time.monotonic()-started,10)
        self.assertIs(type(caught.exception),RuntimeError)
        self.assertEqual(str(caught.exception),'BOUNDED_RPC_METADATA_DEADLINE')
        self.assertEqual((caught.exception.rpc_method,caught.exception.child_exit),('initialize',1))

    def test_child_that_closed_stdin_and_exited_keeps_deadline_context(self):
        m=self.load()
        popen=subprocess.Popen
        with patch.object(m.subprocess,'Popen',lambda argv,**kw:popen([sys.executable,'-c','import os,sys;os.close(0);sys.exit(3)'],**kw)):
            client=m.AppServer()
        try:
            client.process.wait(timeout=10)   # stdin reader gone before any write
            with self.assertRaises(RuntimeError) as caught:client.rpc('thread/start',{},timeout=25)
        finally:self.close(client)
        self.assertIs(type(caught.exception),RuntimeError)
        self.assertEqual(str(caught.exception),'BOUNDED_RPC_METADATA_DEADLINE')
        self.assertEqual((caught.exception.rpc_method,caught.exception.child_exit),('thread/start',3))

    def test_rpc_error_code_echoes_only_integers(self):
        m=self.load();spawned=[]
        with tempfile.TemporaryDirectory() as tmp, self.fake(m,tmp,spawned):
            client=m.AppServer()
            try:
                for code,expected in ((429,'RPC_ERROR_CODE_429'),(-32000,'RPC_ERROR_CODE_-32000'),('sk-SECRET','RPC_ERROR_CODE_INVALID'),
                                      ('SECRET_TOKEN_ABC','RPC_ERROR_CODE_INVALID'),(True,'RPC_ERROR_CODE_INVALID'),(1.5,'RPC_ERROR_CODE_INVALID'),(None,'RPC_ERROR_CODE_INVALID')):
                    with self.assertRaises(RuntimeError) as caught:client.rpc('rpc-error',{'code':code})
                    self.assertIs(type(caught.exception),RuntimeError)
                    self.assertEqual(str(caught.exception),expected)
                    self.assertEqual(caught.exception.rpc_code,code if expected!='RPC_ERROR_CODE_INVALID' else None)
            finally:self.close(client)

if __name__=='__main__':unittest.main()
