#!/usr/bin/env python3
"""Collect through the existing production Bridge operator; local output only."""
import base64
import datetime as dt
import hashlib
import json
import pathlib
import re
import urllib.request
import subprocess
import uuid
import importlib.util

P=pathlib.Path(__file__).resolve().parent
SOURCE=P/'ep65-data-export.py'
OPERATOR=P.parent/'formal-cutover-2026-10-15/remote-bridge-exec.mjs'
_spec=importlib.util.spec_from_file_location('ep65_export_limits',SOURCE)
limits=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(limits)

def digest(b):return hashlib.sha256(b).hexdigest()

def decode_native(raw,transport,source):
 if transport.get('exitCode')!=0 or transport.get('closedObserved') is not True or transport.get('sourceSha256')!=digest(source):
  raise ValueError('NATIVE_TRANSPORT_UNPROVEN; preserve raw output and inspect before retry')
 if len(raw)>limits.MAX_NATIVE or ('outputBytes' in transport and transport['outputBytes']!=len(raw)):
  raise ValueError('NATIVE_OUTPUT_SIZE_DRIFT')
 return json.loads(raw)

def materialize(doc,transport,source,output,payloads=None):
 if transport.get('exitCode')!=0 or transport.get('closedObserved') is not True or transport.get('sourceSha256')!=digest(source):
  raise ValueError('NATIVE_TRANSPORT_UNPROVEN')
 if doc.get('schema_version')!='ep65-frozen-export/v1' or doc.get('episode')!='ep65' or doc.get('air_date')!='2026-10-21(Wed)':
  raise ValueError('WRONG_PACKET')
 frozen=doc.get('frozen') is True
 if frozen and (doc.get('status')!='FROZEN_EXACT_EXPORT' or doc.get('blockers') or doc.get('missing') or not doc.get('files')):
  raise ValueError('FROZEN_STATUS_CONTRADICTION')
 if not frozen and doc.get('files'):raise ValueError('BLOCKED_PACKET_CONTAINS_PAYLOAD')
 if len(doc.get('files',[]))>limits.MAX_FILES:raise ValueError('TOO_MANY_FILES')
 prepared=[];seen=set();total=0
 for row in doc.get('files',[]):
  rel=row['path'];parts=rel.split('/')
  if any(x in ('','.','..') or '\\' in x for x in parts) or rel in seen:raise ValueError('UNSAFE_OR_DUPLICATE_PATH')
  if rel.startswith('/') or any(p.startswith('.') for p in parts) and not (rel=='.tmp/post-close/latest.json' and any(r.endswith(':post_close_witness') for r in row.get('roles',[]))):raise ValueError('FORBIDDEN_SOURCE')
  if any(re.search(r'(^|[-_.])(env|token|credential|secret|queue|cookie|htpasswd)([-_.]|$)',p,re.I) for p in parts):raise ValueError('FORBIDDEN_SOURCE')
  size=row['bytes']
  if type(size) is not int or size<0 or size>limits.MAX_FILE:raise ValueError('FILE_TOO_LARGE')
  total+=size
  if total>limits.MAX_TOTAL:raise ValueError('PACKET_TOO_LARGE')
  seen.add(rel);b=payloads[rel] if payloads is not None else base64.b64decode(row['data'],validate=True)
  if digest(b)!=row['sha256'] or len(b)!=row['bytes']:raise ValueError('PAYLOAD_DRIFT')
  prepared.append((rel,b))
 output=pathlib.Path(output)
 if output.is_symlink() or output.resolve()!=output.absolute():raise ValueError('UNSAFE_OUTPUT')
 if (output/'manifest.json').exists() or (output/'sources').exists():raise FileExistsError('IMMUTABLE_OUTPUT_EXISTS')
 manifest={**doc,'files':[{k:v for k,v in row.items() if k!='data'} for row in doc.get('files',[])],
           'native_transport':transport,'exporter_sha256':digest(source),
           'delivery_boundary':'local exact export only; Drive unconnected, no upload, no candidate choice or recording readiness claim'}
 encoded=json.dumps(manifest,ensure_ascii=False,indent=2)+'\n'
 if len(encoded.encode())>limits.MAX_MANIFEST:raise ValueError('MANIFEST_TOO_LARGE')
 # All validation precedes local source writes. Raw transport receipts remain on failure.
 for rel,b in prepared:
  path=output/'sources'/rel;path.parent.mkdir(parents=True,exist_ok=True)
  with path.open('xb') as f:f.write(b)
 with (output/'manifest.json').open('x') as f:f.write(encoded)
 return manifest

def request_source(source,request):
 return ('EP65_EXPORT_REQUEST='+repr(request)+'\n').encode()+source

def collect_run(run,source,invoke):
 """invoke(source_path, label) writes raw JSON and transport sidecars; no retries."""
 run=pathlib.Path(run)
 pinned=run/'export-source.py'
 if pinned.exists():
  if pinned.read_bytes()!=source:raise ValueError('SOURCE_TEMPLATE_DRIFT')
 else:
  with pinned.open('xb') as f:f.write(source)
 def call(source_path,label):
  invoke(source_path,label)
  native=run/(label+'.json');receipt=run/(label+'-transport.json')
  if native.is_symlink() or receipt.is_symlink() or native.stat().st_size>limits.MAX_NATIVE or receipt.stat().st_size>65536:raise ValueError('UNSAFE_NATIVE_SIDECAR')
  raw=native.read_bytes();tb=receipt.read_bytes();transport=json.loads(tb)
  if transport.get('outputBytes')!=len(raw):raise ValueError('NATIVE_OUTPUT_SIZE_DRIFT')
  doc=decode_native(raw,transport,source_path.read_bytes())
  entry={'request_path':str(source_path.relative_to(run)),'request_sha256':digest(source_path.read_bytes()),
         'native_path':str(native.relative_to(run)),'native_sha256':digest(raw),'native_bytes':len(raw),
         'transport_path':str(receipt.relative_to(run)),'transport_sha256':digest(tb)}
  return doc,transport,entry
 doc,transport,entry=call(pinned,'native')
 if doc.get('payload_transport')!='ep65-bounded-chunks/v1':raise ValueError('WRONG_PAYLOAD_TRANSPORT')
 proof={'native_sha256':entry['native_sha256'],'native_bytes':entry['native_bytes'],'source_sha256':digest(source),
        'template_sha256':digest(SOURCE.read_bytes()),'transport_sha256':entry['transport_sha256'],'chunks':[]}
 payloads=None
 if doc.get('frozen') is True:
  if doc.get('schema_version')!='ep65-frozen-export/v1' or doc.get('episode')!='ep65' or doc.get('air_date')!='2026-10-21(Wed)':raise ValueError('WRONG_PACKET')
  rows=doc['files'];seen=set()
  for row in rows:
   if row['path'] in seen:raise ValueError('DUPLICATE_SOURCE')
   seen.add(row['path'])
  plans=limits.chunk_plan(rows);index=limits.index_sha(doc);payloads={r['path']:bytearray() for r in rows}
  (run/'chunks').mkdir()
  for i,pieces in enumerate(plans):
   label=f'chunks/{i:04d}';request={'mode':'chunk','index_sha256':index,'pieces':pieces}
   path=run/(label+'-request.py')
   with path.open('xb') as f:f.write(request_source(source,request))
   chunk,_,receipt=call(path,label);proof['chunks'].append(receipt)
   if chunk.get('schema_version')!='ep65-export-chunk/v1' or chunk.get('index_sha256')!=index or len(chunk.get('pieces',[]))!=len(pieces):raise ValueError('CHUNK_INDEX_DRIFT')
   for actual,expected in zip(chunk['pieces'],pieces):
    if {k:v for k,v in actual.items() if k!='data_hex'}!=expected:raise ValueError('CHUNK_PLAN_DRIFT')
    segments=actual['data_hex']
    if not isinstance(segments,list) or any(not isinstance(v,str) or len(v)>limits.HEX_SEGMENT or not re.fullmatch(r'[0-9a-f]*',v) for v in segments):raise ValueError('CHUNK_ENCODING_DRIFT')
    b=bytes.fromhex(''.join(segments))
    if len(b)!=expected['length'] or len(payloads[expected['path']])!=expected['offset']:raise ValueError('CHUNK_PAYLOAD_DRIFT')
    payloads[expected['path']].extend(b)
  for row in rows:
   b=payloads[row['path']]
   if len(b)!=row['bytes'] or digest(b)!=row['sha256']:raise ValueError('PAYLOAD_DRIFT')
  request={'mode':'final','index_sha256':index,'pieces':[]};path=run/'final-request.py'
  with path.open('xb') as f:f.write(request_source(source,request))
  final,_,receipt=call(path,'final');proof['final']=receipt
  if final!={'schema_version':'ep65-export-final/v1','index_sha256':index,'status':'SOURCE_RECHECKED'}:raise ValueError('FINAL_SOURCE_DRIFT')
 with (run/'source-manifest.json').open('x') as f:json.dump(proof,f,indent=2);f.write('\n')
 return materialize(doc,transport,source,run,payloads=payloads)

def collect_diagnostic(run,prefix,invoke):
 """Collect NEW diagnostic via existing operator; never retro-seal old evidence.
 invoke(sealed_path, absolute_prefix) must write prefix.json and -transport.json.
 Caller owns Bridge invocation/credentials; this function performs no dispatch.
 """
 run=pathlib.Path(run).absolute();prefix=pathlib.Path(prefix).absolute()
 if run.resolve()!=run or prefix.resolve()!=prefix:raise ValueError('UNSAFE_EVIDENCE_PATH')
 def read(path):
  path=pathlib.Path(path)
  if path.resolve()!=path or path.is_symlink() or not path.is_file() or path.stat().st_size>limits.MAX_NATIVE:raise ValueError('UNSAFE_EVIDENCE_PATH')
  return path.read_bytes()
 failure=read(run/'native.json');failed_transport=read(run/'native-transport.json');t=json.loads(failed_transport)
 if t.get('exitCode')!=1 or failure.splitlines()[-1:]!=[b'ValueError: SHARED_CONTEXT_DRIFT']:raise ValueError('NATIVE_FAILURE_NOT_CONTEXT_DRIFT')
 for suffix in ('.json','-transport.json','-sealed.py','-binding.json'):
  if pathlib.Path(str(prefix)+suffix).exists() or pathlib.Path(str(prefix)+suffix).is_symlink():raise ValueError('DIAGNOSTIC_ALREADY_EXISTS')
 sealed=SOURCE.read_bytes().split(b'def main():',1)[0]+b'\n'+(P/'ep65-a3-native-read.py').read_bytes()
 source=pathlib.Path(str(prefix)+'-sealed.py')
 with source.open('xb') as f:f.write(sealed)
 invoke(source,prefix)
 raw=read(str(prefix)+'.json');transport=read(str(prefix)+'-transport.json')
 if read(run/'native.json')!=failure or read(run/'native-transport.json')!=failed_transport or read(source)!=sealed:raise ValueError('DIAGNOSTIC_COLLECTION_DRIFT')
 binding={'schema_version':'ep65-a3-diagnostic-binding/v1','failed_run':str(run),
          'failed_native_sha256':digest(failure),'failed_transport_sha256':digest(failed_transport),
          'diagnostic_sha256':digest(raw),'diagnostic_transport_sha256':digest(transport),'source_sha256':digest(sealed)}
 with pathlib.Path(str(prefix)+'-binding.json').open('x') as f:json.dump(binding,f,sort_keys=True);f.write('\n')
 return binding

def collect_with_diagnostic(run,source,invoke):
 """One bounded read after a proven context-drift failure; re-raise export error."""
 try:return collect_run(run,source,invoke)
 except Exception as error:
  # A timeout is incomplete even if a stale/partial sidecar happens to exist.
  if isinstance(error,subprocess.TimeoutExpired):raise
  try:
   run=pathlib.Path(run).absolute()
   def read(path,maximum):
    if path.resolve()!=path or path.is_symlink() or not path.is_file() or path.stat().st_size>maximum:raise ValueError('UNSAFE_EVIDENCE_PATH')
    return path.read_bytes()
   if read(run/'export-source.py',len(source))!=source:raise ValueError('SOURCE_TEMPLATE_DRIFT')
   raw=read(run/'native.json',limits.MAX_NATIVE)
   transport=json.loads(read(run/'native-transport.json',65536))
   if (type(transport.get('exitCode')) is not int or transport['exitCode']!=1
       or transport.get('closedObserved') is not True
       or transport.get('sourceSha256')!=digest(source)
       or type(transport.get('outputBytes')) is not int or transport['outputBytes']!=len(raw)
       or raw.splitlines()[-1:]!=[b'ValueError: SHARED_CONTEXT_DRIFT']):
    raise ValueError('NATIVE_FAILURE_NOT_PROVEN_CONTEXT_DRIFT')
   def diagnostic_invoke(sealed,prefix):
    invoke(sealed,str(prefix.relative_to(run)))
   collect_diagnostic(run,run/'diagnostic',diagnostic_invoke)
  except Exception:
   # Diagnostic failure/old evidence must never replace the original export error.
   pass
  raise

def main():
 # Existing operator owns its own credentials; never copy them or create a new endpoint.
 root=P/'ep65-data'
 if root.is_symlink():raise ValueError('SYMLINK_OUTPUT')
 root.mkdir(exist_ok=True)
 run=root/(dt.datetime.now(dt.timezone.utc).strftime('run-%Y%m%dT%H%M%SZ-')+uuid.uuid4().hex[:8]);run.mkdir(mode=0o700)
 # Materialize the current validated nonsecret profile pins into this run's source.
 # Concurrent changes after this point fail at the remote exact revision/SHA gate.
 profile=pathlib.Path('/home/chenkuichen/.config/jcv-development')
 context=(profile/'AI_CONTEXT.md').read_text()
 checked=subprocess.run(['python3',str(profile/'shared-context.py'),'check'],capture_output=True,text=True,check=True)
 shared=json.loads(checked.stdout)
 match=re.search(r'revision (\d+)；state SHA256：([a-f0-9]{64})',context)
 if shared.get('status')!='PASS' or not match or int(match[1])!=shared['revision'] or match[2]!=shared['stateSha256']:
  raise ValueError('LOCAL_CONTEXT_DRIFT')
 req=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/instance/name',headers={'Metadata-Flavor':'Google'})
 if urllib.request.urlopen(req,timeout=5).read().decode()!='jcv-code-dev':raise ValueError('WRONG_OPERATOR_HOST')
 (run/'local-context.md').write_text(context)
 (run/'local-check.json').write_text(checked.stdout)
 source=SOURCE.read_text()
 source,n=re.subn(r"STATE_SHA='[a-f0-9]{64}'",'STATE_SHA='+repr(shared['stateSha256']),source)
 if n!=1:raise ValueError('SOURCE_TEMPLATE_DRIFT')
 source,n=re.subn(r'EXPECTED_REVISION=\d+','EXPECTED_REVISION='+str(shared['revision']),source)
 if n!=1:raise ValueError('SOURCE_TEMPLATE_DRIFT')
 def invoke(pinned,label):
  output_label=str((run/label).relative_to(P.parent));relsource=str(pinned.relative_to(P.parent))
  command=['node',str(OPERATOR),'../'+output_label,'../'+relsource]
  call=subprocess.run(command,cwd=P,capture_output=True,text=True,timeout=210)
  (run/(label+'-operator-stdout.log')).write_text(call.stdout)
  (run/(label+'-operator-stderr.log')).write_text(call.stderr)
  if call.returncode:raise RuntimeError('EXISTING_OPERATOR_FAILED; inspect '+str(run))
 manifest=collect_with_diagnostic(run,source.encode(),invoke)
 print(json.dumps({'status':manifest['status'],'frozen':manifest['frozen'],'manifest':str(run/'manifest.json'),'missing':manifest['missing'],'blockers':manifest['blockers']},ensure_ascii=False))
if __name__=='__main__':main()
