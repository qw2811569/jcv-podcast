import sys
sys.dont_write_bytecode=True
import base64,hashlib,importlib.util,json,pathlib,tempfile,unittest,subprocess
P=pathlib.Path(__file__).parent
s=importlib.util.spec_from_file_location('operator_ep65',P/'ep65-data-operator.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
FIXTURES=P/'fixtures/bridge-replay'
# Byte-for-byte copies supplied from the named native sources; these pins make
# the real operator/redactor replay portable without consulting either host.
FIXTURE_PINS={
 'remote-bridge-exec.mjs':(4777,'deadf1ff0c3f0d53ea7a1476a287793dfd3e8db6b83f50442c3fe843439a6c8e'),
 'redact-secrets.mjs':(4736,'0c45c9afd50bf5246e48d9ddec6847c4d6836f41ae7dcd10c5af1a8f06598a6a'),
}
def pinned_fixture(name,root=FIXTURES):
 path=root/name
 if not path.is_file():raise AssertionError('PINNED_FIXTURE_MISSING: '+name)
 data=path.read_bytes();size,sha=FIXTURE_PINS[name]
 if len(data)!=size or hashlib.sha256(data).hexdigest()!=sha:raise AssertionError('PINNED_FIXTURE_DRIFT: '+name)
 return data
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
class A2TransportTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name)
  self.source=m.SOURCE.read_bytes();self.calls=[]
 def tearDown(self):self.tmp.cleanup()
 def fake_run(self,source_path,label):
  # Local fake Bridge transport only. Emulates its raw files/exit/closure/byte receipt.
  source=source_path.read_bytes();prefix=source.split(b'\n',1)[0]
  if prefix.startswith(b'EP65_EXPORT_REQUEST='):
   import ast
   request=ast.literal_eval(prefix.split(b'=',1)[1].decode())
   if request['mode']=='final':doc={'schema_version':'ep65-export-final/v1','index_sha256':request['index_sha256'],'status':'SOURCE_RECHECKED'}
   else:
    doc={'schema_version':'ep65-export-chunk/v1','index_sha256':request['index_sha256'],'pieces':[{**p,'data_hex':[self.payloads[p['path']][j:min(j+m.limits.HEX_SEGMENT//2,p['offset']+p['length'])].hex() for j in range(p['offset'],p['offset']+p['length'],m.limits.HEX_SEGMENT//2)]} for p in request['pieces']]}
  else:doc=self.doc
  raw=m.limits.wire_json(doc)
  self.assertLessEqual(len(raw),m.limits.MAX_NATIVE)
  self.calls.append(len(raw));out=self.root/label
  out.with_suffix('.json').write_bytes(raw)
  receipt={'exitCode':0,'closedObserved':True,'sourceSha256':m.digest(source),'outputBytes':len(raw),'method':'LOCAL_FAKE_NOT_NATIVE'}
  pathlib.Path(str(out)+'-transport.json').write_text(json.dumps(receipt))
 def package(self,n=143,size=512*1024):
  self.payloads={f'ep65/raw/{i}.bin':bytes([i%251])*size for i in range(n)}
  self.payloads['ep65/raw/0.bin']=b'A'*(6*1024*1024)
  rows=[{'path':p,'source_path':p,'roles':['research:source'],'sha256':m.digest(b),'bytes':len(b),'source_dates':{},'source_acquired_at':{},'obtained_at':'2026-10-21(Wed) 18:00:00 +0800','provenance_note':'fixture'} for p,b in sorted(self.payloads.items())]
  self.doc={'schema_version':'ep65-frozen-export/v1','episode':'ep65','air_date':'2026-10-21(Wed)','status':'FROZEN_EXACT_EXPORT','frozen':True,'files':rows,'blockers':[],'missing':[],'payload_transport':'ep65-bounded-chunks/v1'}
 def test_true_redactor_and_real_operator_event_path_with_fake_network(self):
  self.package(n=1,size=32)
  pieces=m.limits.chunk_plan(self.doc['files'])[0]
  doc={'schema_version':'ep65-export-chunk/v1','index_sha256':m.limits.index_sha(self.doc),'pieces':[]}
  for p in pieces:
   b=self.payloads[p['path']][p['offset']:p['offset']+p['length']];h=b.hex()
   doc['pieces'].append({**p,'data_hex':[h[i:i+m.limits.HEX_SEGMENT] for i in range(0,len(h),m.limits.HEX_SEGMENT)]})
  raw=m.limits.wire_json(doc)
  (self.root/'wire.json').write_bytes(raw);(self.root/'source.py').write_bytes(self.source)
  operator=pinned_fixture('remote-bridge-exec.mjs').decode()
  redactor=self.root/'redact-secrets.mjs';redactor.write_bytes(pinned_fixture('redact-secrets.mjs'))
  # Replay actual remote operator event accumulation, completion marker and file writes.
  # Replace credential loading/DNS/fetch/WebSocket only; never read secrets or use network.
  start=operator.index('const values = {}');end=operator.index('let base =',start)
  operator=operator[:start]+"const values={AGENT_BRIDGE_REMOTE_URL:'https://fixture.invalid',AGENT_BRIDGE_REMOTE_TOKEN:'fixture',AGENT_BRIDGE_REMOTE_PIN:'fixture'}\n"+operator[end:]
  operator=operator.replace("import dns from 'node:dns/promises'","const dns={lookup:async()=>[{address:'34.80.207.76'}]}")
  operator=operator.replace("import WebSocket from '/home/chenkuichen/app/test/node_modules/ws/wrapper.mjs'", "import {EventEmitter} from 'node:events'\nimport {createRedactedOutput} from './redact-secrets.mjs'\n"+r"""
let socket
class WebSocket extends EventEmitter {
 constructor(){super();socket=this;queueMicrotask(()=>this.emit('open'))}
 close(){}
}
globalThis.fetch=async url=>{
 if(url.endsWith('/dashboard/login'))return {status:200,headers:{get:()=> 'fixture=1'}}
 setTimeout(()=>{
  const redactor=createRedactedOutput(data=>socket.emit('message',Buffer.from(JSON.stringify({type:'terminal:data',sessionId:'fixture-id',data}))),{interactive:true})
  const raw=fs.readFileSync(new URL('wire.json',import.meta.url))
  const all=Buffer.concat([raw,Buffer.from('\n__JCV_MAINT_EXIT__ 0\n'.replaceAll('\n','\n'))])
  for(let i=0;i<all.length;i+=8191)redactor.write(all.subarray(i,i+8191))
  redactor.flush();socket.emit('message',Buffer.from(JSON.stringify({type:'session:close',sessionId:'fixture-id'})))
 },5)
 return {ok:true,status:200,json:async()=>({ok:true,sessionId:'fixture-id'})}
}
""")
  operator=operator.replace("method: 'existing authenticated production Bridge operator terminal; no model dispatch, no credential copying'","method: 'LOCAL_FAKE_TRANSPORT_NOT_NATIVE'")
  path=self.root/'operator-fixture.mjs';path.write_text(operator)
  call=subprocess.run(['node',str(path),'fixture-native','source.py'],capture_output=True,text=True,timeout=30)
  self.assertEqual(call.returncode,0,call.stderr)
  self.assertEqual((self.root/'fixture-native.json').read_bytes(),raw)
  receipt=json.loads((self.root/'fixture-native-transport.json').read_bytes())
  self.assertEqual(receipt['outputBytes'],len(raw));self.assertTrue(receipt['closedObserved']);self.assertEqual(receipt['exitCode'],0)
 def test_bridge_replay_fixture_missing_and_drift_fail_closed(self):
  fixtures=self.root/'fixtures';fixtures.mkdir()
  with self.assertRaisesRegex(AssertionError,'PINNED_FIXTURE_MISSING'):pinned_fixture('remote-bridge-exec.mjs',fixtures)
  for name in FIXTURE_PINS:(fixtures/name).write_bytes(pinned_fixture(name))
  (fixtures/'redact-secrets.mjs').write_bytes(pinned_fixture('redact-secrets.mjs')+b'\n')
  with self.assertRaisesRegex(AssertionError,'PINNED_FIXTURE_DRIFT'):pinned_fixture('redact-secrets.mjs',fixtures)
 def test_full_73mb_operator_fake_transport_no_truncation_and_preserves_sidecars(self):
  self.package();out=m.collect_run(self.root,self.source,self.fake_run)
  self.assertEqual(out['status'],'FROZEN_EXACT_EXPORT');self.assertGreater(len(self.calls),100)
  for p,b in self.payloads.items():self.assertEqual((self.root/'sources'/p).read_bytes(),b)
  proof=json.loads((self.root/'source-manifest.json').read_bytes())
  for p in ['native.json','native-transport.json','export-source.py','source-manifest.json']:self.assertTrue((self.root/p).is_file())
  self.assertEqual(len(proof['chunks'])+2,len(self.calls));self.assertIn('final',proof)
  print('A2_LOCAL_FAKE_TRANSPORT '+json.dumps({'files':len(self.payloads),'source_bytes':sum(map(len,self.payloads.values())),'chunks':len(proof['chunks']),'calls':len(self.calls),'max_stdout_bytes':max(self.calls),'native':False}))
  for row in proof['chunks']+[proof['final']]:
   self.assertEqual(m.digest((self.root/row['request_path']).read_bytes()),row['request_sha256'])
 def test_truncated_raw_exit0_is_rejected(self):
  self.package(n=1,size=32)
  def truncated(source_path,label):
   self.fake_run(source_path,label)
   if label.startswith('chunks/'):
    p=self.root/(label+'.json');p.write_bytes(p.read_bytes()[:-5])
  with self.assertRaises(ValueError):m.collect_run(self.root,self.source,truncated)
  self.assertFalse((self.root/'manifest.json').exists())
 def test_chunk_payload_tamper_exit0_is_rejected(self):
  self.package(n=1,size=32)
  def changed(source_path,label):
   self.fake_run(source_path,label)
   if label.startswith('chunks/'):
    p=self.root/(label+'.json');doc=json.loads(p.read_bytes());doc['pieces'][0]['data_hex']=['abcd'];raw=(json.dumps(doc)+'\n').encode();p.write_bytes(raw)
    t=self.root/(label+'-transport.json');x=json.loads(t.read_bytes());x['outputBytes']=len(raw);t.write_text(json.dumps(x))
  with self.assertRaises(ValueError):m.collect_run(self.root,self.source,changed)
  self.assertFalse((self.root/'sources').exists())
 def test_final_index_drift_is_rejected(self):
  self.package(n=1,size=32)
  def changed(source_path,label):
   self.fake_run(source_path,label)
   if label=='final':
    p=self.root/'final.json';doc=json.loads(p.read_bytes());doc['index_sha256']='0'*64;raw=(json.dumps(doc)+'\n').encode();p.write_bytes(raw)
    t=self.root/'final-transport.json';x=json.loads(t.read_bytes());x['outputBytes']=len(raw);t.write_text(json.dumps(x))
  with self.assertRaisesRegex(ValueError,'FINAL'):m.collect_run(self.root,self.source,changed)
 def test_bounded_metadata_and_file_total_rejected(self):
  self.package(n=1,size=32);self.doc['files'][0]['bytes']=m.limits.MAX_FILE+1
  with self.assertRaises(ValueError):m.collect_run(self.root,self.source,self.fake_run)
  self.assertEqual(len(self.calls),1)
if __name__=='__main__':unittest.main(verbosity=2)
