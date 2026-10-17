"""Complete SYNTHETIC native receipt chains; never live EP65 evidence."""
import base64
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import unittest

P = Path(__file__).parent
spec = importlib.util.spec_from_file_location('proof', P/'ep65-package-proof.py')
if spec.origin and Path(spec.origin).exists():
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
else:
    m = None

def raw(x): return (json.dumps(x, ensure_ascii=False, sort_keys=True) + '\n').encode()
def sha(b): return hashlib.sha256(b).hexdigest()
TEMPLATE = P.parent/'review/claude-app-skills-pilot-2026-10-16/ep65-data-export.py'
CORE = ['episode-registry.json', *['ep65/cowork/'+x for x in ['brief.research.json','brief.writing.json','source-freeze.json','method-snapshots/manifest.json','staged/research-pack.md']]]

def build_run(root, methods=None, extra=None):
    """Fixture builder for B/D tests only. All receipts are locally synthesized."""
    root.mkdir(parents=True, exist_ok=True)
    if (root/'sources').exists(): shutil.rmtree(root/'sources')
    methods = methods if methods is not None else {'editorial-method.md':b'SYNTHETIC METHOD\n'}
    sources = {'ep65/cowork/staged/research-pack.md':b'SYNTHETIC research only\n'}
    inputs = []
    for source, value in methods.items():
        path='ep65/cowork/method-snapshots/'+sha(value)+'.bin'; sources[path]=value
        inputs.append(dict(role='synthetic_method',source_path=source,snapshot_path=path,sha256=sha(value),bytes=len(value)))
    required = [dict(role='synthetic_method',path=r['source_path'],sha256=r['sha256'],bytes=r['bytes']) for r in inputs]
    required.extend(dict(role='synthetic_bound_source',path=path,bytes=len(b),sha256=sha(b)) for path,b in (extra or {}).items())
    research = dict(schema_version='cowork-brief/v1',episode='ep65',air_date='2026-10-21',phase='research',slot_type='wed',required_inputs=required,input_dispositions={})
    sources[CORE[1]] = raw(research)
    writing = dict(research,phase='writing',required_inputs=[*required,dict(role='research_pack',path=CORE[-1],sha256=sha(sources[CORE[-1]]),bytes=len(sources[CORE[-1]]))])
    sources[CORE[2]]=raw(writing)
    sources[CORE[0]]=raw(dict(active_episode='ep65',episodes={'ep65':dict(air_date='2026-10-21',slot_type='wed',status='in_production')}))
    sources[CORE[3]]=raw(dict(schema_version='podcast-source-freeze/v1',episode='ep65',air_date='2026-10-21',brief_research_sha256=sha(sources[CORE[1]]),input_refs=[]))
    sources[CORE[4]]=raw(dict(schema_version='podcast-bound-method-snapshots/v1',episode='ep65',brief_sha256=sha(sources[CORE[1]]),inputs=inputs))
    sources.update(extra or {})
    for path, value in sources.items():
        target=root/'sources'/path; target.parent.mkdir(parents=True, exist_ok=True);target.write_bytes(value)
    template=TEMPLATE.read_bytes()
    source=re.sub(rb"STATE_SHA='[a-f0-9]{64}'",b"STATE_SHA='"+b'a'*64+b"'",template)
    source=re.sub(rb'EXPECTED_REVISION=\d+',b'EXPECTED_REVISION=68',source)
    (root/'export-source.py').write_bytes(source)
    doc=dict(schema_version='ep65-frozen-export/v1',episode='ep65',air_date='2026-10-21(Wed)',frozen=True,status='FROZEN_EXACT_EXPORT',missing=[],blockers=[],
             sourceIdentity={'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605','instance/id':'123456'},
             shared={'status':'PASS','revision':68,'stateSha256':'a'*64},checks={p:dict(exit_code=0,command=f'node tools/check-cowork-brief.mjs --episode ep65 --phase {p} --check') for p in ['research','writing']},
             repo={'physical_path':'/home/chenkuichen/app/jcv-podcast','origin':'https://github.com/qw2811569/jcv-podcast.git','head':'b'*40},
             fixture_note='SYNTHETIC_TEST_ONLY_NOT_LIVE',files=[])
    for path,b in sorted(sources.items()):
        source_path=next((r['source_path'] for r in inputs if r['snapshot_path']==path),path)
        doc['files'].append(dict(path=path,source_path=source_path,bytes=len(b),sha256=sha(b)))
    return seal_run(root,doc,source,template)

def seal_run(root,doc,source=None,template=None):
    source=source or (root/'export-source.py').read_bytes();template=template or TEMPLATE.read_bytes()
    doc['payload_transport']='ep65-bounded-chunks/v1'
    native=raw(doc); (root/'native.json').write_bytes(native)
    transport=dict(exitCode=0,closedObserved=True,sourceSha256=sha(source),outputBytes=len(native),method='SYNTHETIC_TEST_ONLY_NOT_LIVE')
    tb=raw(transport);(root/'native-transport.json').write_bytes(tb)
    proof=dict(native_sha256=sha(native),native_bytes=len(native),source_sha256=sha(source),template_sha256=sha(template),transport_sha256=sha(tb),chunks=[])
    index=sha(json.dumps([{k:v for k,v in r.items() if k not in ('data','obtained_at')} for r in doc['files']],sort_keys=True,separators=(',',':'),ensure_ascii=False).encode())
    plans=[];pieces=[];used=0
    for row in doc['files']:
        size=row['bytes'];offset=0
        while offset<size or (offset==0 and size==0):
            length=min(size-offset,384*1024-used);pieces.append(dict(path=row['path'],offset=offset,length=length,bytes=size,sha256=row['sha256']))
            offset+=length;used+=length
            if used==384*1024:plans.append(pieces);pieces=[];used=0
            if size==0:break
    if pieces:plans.append(pieces)
    def sidecar(label,request,response):
        rb=('EP65_EXPORT_REQUEST='+repr(request)+'\n').encode()+source;nb=raw(response)
        tb=raw(dict(exitCode=0,closedObserved=True,sourceSha256=sha(rb),outputBytes=len(nb),method='SYNTHETIC_TEST_ONLY_NOT_LIVE'))
        paths=[label+'-request.py',label+'.json',label+'-transport.json']
        for path,b in zip(paths,[rb,nb,tb]):
            target=root/path;target.parent.mkdir(exist_ok=True,parents=True);target.write_bytes(b)
        return dict(request_path=paths[0],request_sha256=sha(rb),native_path=paths[1],native_sha256=sha(nb),native_bytes=len(nb),transport_path=paths[2],transport_sha256=sha(tb))
    # A test may deliberately reseal inconsistent row sizes; its chunk bytes remain short.
    chunks_root=root/'chunks';chunks_root.mkdir(exist_ok=True)
    for old in chunks_root.iterdir():old.unlink()
    payload_cache={r['path']:(root/'sources'/r['path']).read_bytes() for r in doc['files']}
    for n,plan in enumerate(plans):
        request=dict(mode='chunk',index_sha256=index,pieces=plan)
        response=dict(schema_version='ep65-export-chunk/v1',index_sha256=index,pieces=[{**r,'data_hex':[payload_cache[r['path']][pos:min(pos+128,r['offset']+r['length'])].hex() for pos in range(r['offset'],r['offset']+r['length'],128)]} for r in plan])
        proof['chunks'].append(sidecar(f'chunks/{n:04d}',request,response))
    proof['final']=sidecar('final',dict(mode='final',index_sha256=index,pieces=[]),dict(schema_version='ep65-export-final/v1',index_sha256=index,status='SOURCE_RECHECKED'))
    (root/'source-manifest.json').write_bytes(raw(proof))
    manifest={**doc,'files':[{k:v for k,v in r.items() if k!='data'} for r in doc['files']], 'native_transport':transport,'exporter_sha256':sha(source),'delivery_boundary':'SYNTHETIC_TEST_ONLY_NOT_LIVE'}
    mb=raw(manifest); (root/'manifest.json').write_bytes(mb)
    return manifest,sha(mb)

class Proof(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup);self.root=Path(self.temp.name)/'run'
        self.doc,self.pin=build_run(self.root)
    def verify(self): return m.verify_frozen_run(self.root,self.pin)
    def reseal(self):
        doc=json.loads((self.root/'native.json').read_bytes());self.doc,self.pin=seal_run(self.root,doc)
    def test_complete_synthetic_chain(self):
        self.assertIsNotNone(m,'shared proof helper is missing')
        self.assertEqual(self.verify()['manifest_sha256'],self.pin)
    def test_absent_sidecars_rejected(self):
        for name in ['native.json','native-transport.json','source-manifest.json','export-source.py']:
            with self.subTest(name=name):
                value=(self.root/name).read_bytes();(self.root/name).unlink()
                with self.assertRaises(ValueError):self.verify()
                (self.root/name).write_bytes(value)
    def test_zeros_template_and_matching_manifest_self_assertion_rejected(self):
        source=(self.root/'export-source.py').read_bytes().replace(b'EP=\'ep65\'',b'EP=\'ep64\'')
        (self.root/'export-source.py').write_bytes(source);self.reseal()
        with self.assertRaisesRegex(ValueError,'TEMPLATE'):self.verify()
    def test_missing_core_even_with_resealed_native_rejected(self):
        doc=json.loads((self.root/'native.json').read_bytes());doc['files']=[r for r in doc['files'] if r['path']!=CORE[0]]
        (self.root/'sources'/CORE[0]).unlink();self.doc,self.pin=seal_run(self.root,doc)
        with self.assertRaisesRegex(ValueError,'CORE'):self.verify()
    def test_json_core_malformed_with_all_hashes_updated_rejected(self):
        doc=json.loads((self.root/'native.json').read_bytes());b=b'not JSON';(self.root/'sources'/CORE[1]).write_bytes(b)
        for row in doc['files']:
            if row['path']==CORE[1]:row.update(bytes=len(b),sha256=sha(b))
        self.doc,self.pin=seal_run(self.root,doc)
        with self.assertRaises(ValueError):self.verify()
    def test_native_manifest_transport_payload_and_pin_drift(self):
        for name in ['native.json','native-transport.json','export-source.py','sources/'+CORE[-1]]:
            with self.subTest(name=name):
                b=(self.root/name).read_bytes();(self.root/name).write_bytes(b+b' ')
                with self.assertRaises(ValueError):self.verify()
                (self.root/name).write_bytes(b)
        with self.assertRaises(ValueError):m.verify_frozen_run(self.root,'0'*64)
    def test_resealed_manifest_only_declarations_cannot_replace_native(self):
        self.doc['native_transport']['exitCode']=0;self.doc['checks']['writing']['exit_code']=1
        b=raw(self.doc);(self.root/'manifest.json').write_bytes(b);self.pin=sha(b)
        with self.assertRaises(ValueError):self.verify()
    def test_core_source_linkage_rejected(self):
        doc=json.loads((self.root/'native.json').read_bytes())
        row=next(r for r in doc['files'] if r['path']==CORE[3]);x=json.loads((self.root/'sources'/CORE[3]).read_bytes());x['brief_research_sha256']='0'*64;b=raw(x)
        (self.root/'sources'/CORE[3]).write_bytes(b);row.update(bytes=len(b),sha256=sha(b))
        self.doc,self.pin=seal_run(self.root,doc)
        with self.assertRaisesRegex(ValueError,'FREEZE'):self.verify()
    def test_legacy_custom_schema_rejected(self):
        b=raw(dict(schema='jcv-ep65-data-package/1',episode='ep65',status='FROZEN',files=[]));(self.root/'manifest.json').write_bytes(b);self.pin=sha(b)
        with self.assertRaises(ValueError):self.verify()
    def test_cli_json_and_exit2(self):
        call=subprocess.run(['python3',str(P/'ep65-package-proof.py'),'--root',str(self.root),'--expected-sha',self.pin],capture_output=True,text=True)
        self.assertEqual(call.returncode,0,call.stderr);self.assertEqual(json.loads(call.stdout)['manifest_sha256'],self.pin)
        call=subprocess.run(['python3',str(P/'ep65-package-proof.py'),'--root',str(self.root),'--expected-sha','0'*64],capture_output=True,text=True)
        self.assertEqual(call.returncode,2);self.assertFalse(json.loads(call.stdout)['ok'])
    def test_real_scale_synthetic_143files_73mib_5mib_json_large_manifest(self):
        extra={f'data/raw/{n:03}.bin':b'X'*(512*1024) for n in range(136)}
        extra['data/raw/000.json']=raw({'synthetic':'Y'*(5*1024*1024)}); del extra['data/raw/000.bin']
        self.doc,self.pin=build_run(self.root,extra=extra)
        doc=json.loads((self.root/'native.json').read_bytes());doc['fixture_padding']='not evidence '*16000
        self.doc,self.pin=seal_run(self.root,doc)
        result=self.verify();self.assertGreaterEqual(result['source_count'],143);self.assertGreater(result['source_bytes'],73_000_000)
        self.assertGreater((self.root/'manifest.json').stat().st_size,128*1024)
    def test_bounded_chunks_and_final_cannot_be_omitted_or_replaced(self):
        for name in ['chunks/0000-request.py','chunks/0000.json','chunks/0000-transport.json','final.json','final-request.py','final-transport.json']:
            with self.subTest(name=name):
                b=(self.root/name).read_bytes();(self.root/name).write_bytes(b+b' ')
                with self.assertRaises(ValueError):self.verify()
                (self.root/name).write_bytes(b)
    def test_empty_legitimate_source_and_different_method_set(self):
        self.doc,self.pin=build_run(self.root,methods={'another-method.md':b'new legitimate method'},extra={'empty.txt':b''})
        self.assertTrue(self.verify()['ok'])

    def test_actual_A_operator_and_wire_fixture_chain(self):
        # Real A operator/wire functions, synthetic frozen document and fake invoke only.
        import ast
        spec=importlib.util.spec_from_file_location('actual_A_operator',TEMPLATE.with_name('ep65-data-operator.py'))
        operator=importlib.util.module_from_spec(spec);spec.loader.exec_module(operator)
        index_doc=json.loads((self.root/'native.json').read_bytes())
        source=(self.root/'export-source.py').read_bytes();destination=self.root.parent/'actual-operator-run';destination.mkdir()
        def invoke(source_path,label):
            request=None
            if source_path.name!='export-source.py':request=ast.literal_eval(source_path.read_text().split('\n')[0].removeprefix('EP65_EXPORT_REQUEST='))
            response=operator.limits.transport_response(self.root/'sources',index_doc,request)
            wire=operator.limits.wire_json(response)
            (destination/(label+'.json')).write_bytes(wire)
            (destination/(label+'-transport.json')).write_bytes(raw(dict(exitCode=0,closedObserved=True,sourceSha256=sha(source_path.read_bytes()),outputBytes=len(wire),method='SYNTHETIC_FAKE_INVOKE_NOT_LIVE')))
        manifest=operator.collect_run(destination,source,invoke)
        result=m.verify_frozen_run(destination,sha((destination/'manifest.json').read_bytes()))
        self.assertTrue(result['ok']);self.assertEqual(result['source_count'],len(manifest['files']))

    def test_zero_source_template_is_rejected_even_with_resealed_hashes(self):
        (self.root/'export-source.py').write_bytes(b'0'*256);self.reseal()
        with self.assertRaisesRegex(ValueError,'TEMPLATE'):self.verify()

    def test_limits_reject_before_large_read(self):
        doc=json.loads((self.root/'native.json').read_bytes());doc['files'][0]['bytes']=16*1024*1024+1
        self.doc,self.pin=seal_run(self.root,doc)
        with self.assertRaises(ValueError):self.verify()

if __name__=='__main__':unittest.main(verbosity=2)
