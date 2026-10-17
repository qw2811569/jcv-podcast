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

P=pathlib.Path(__file__).resolve().parent
SOURCE=P/'ep65-data-export.py'
OPERATOR=P.parent/'formal-cutover-2026-10-15/remote-bridge-exec.mjs'

def digest(b):return hashlib.sha256(b).hexdigest()

def decode_native(raw,transport,source):
 if transport.get('exitCode')!=0 or transport.get('closedObserved') is not True or transport.get('sourceSha256')!=digest(source):
  raise ValueError('NATIVE_TRANSPORT_UNPROVEN; preserve raw output and inspect before retry')
 return json.loads(raw)

def materialize(doc,transport,source,output):
 if transport.get('exitCode')!=0 or transport.get('closedObserved') is not True or transport.get('sourceSha256')!=digest(source):
  raise ValueError('NATIVE_TRANSPORT_UNPROVEN')
 if doc.get('schema_version')!='ep65-frozen-export/v1' or doc.get('episode')!='ep65' or doc.get('air_date')!='2026-10-21(Wed)':
  raise ValueError('WRONG_PACKET')
 frozen=doc.get('frozen') is True
 if frozen and (doc.get('status')!='FROZEN_EXACT_EXPORT' or doc.get('blockers') or doc.get('missing') or not doc.get('files')):
  raise ValueError('FROZEN_STATUS_CONTRADICTION')
 if not frozen and doc.get('files'):raise ValueError('BLOCKED_PACKET_CONTAINS_PAYLOAD')
 prepared=[];seen=set()
 for row in doc.get('files',[]):
  rel=row['path'];parts=rel.split('/')
  if any(x in ('','.','..') or '\\' in x for x in parts) or rel in seen:raise ValueError('UNSAFE_OR_DUPLICATE_PATH')
  seen.add(rel);b=base64.b64decode(row['data'],validate=True)
  if digest(b)!=row['sha256'] or len(b)!=row['bytes']:raise ValueError('PAYLOAD_DRIFT')
  prepared.append((rel,b))
 output=pathlib.Path(output)
 if output.is_symlink() or output.resolve()!=output.absolute():raise ValueError('UNSAFE_OUTPUT')
 if (output/'manifest.json').exists() or (output/'sources').exists():raise FileExistsError('IMMUTABLE_OUTPUT_EXISTS')
 # All payload validation precedes local writes; each new run gets a unique directory.
 for rel,b in prepared:
  path=output/'sources'/rel;path.parent.mkdir(parents=True,exist_ok=True)
  with path.open('xb') as f:f.write(b)
 manifest={**doc,'files':[{k:v for k,v in row.items() if k!='data'} for row in doc.get('files',[])],
           'native_transport':transport,'exporter_sha256':digest(source),
           'delivery_boundary':'local exact export only; Drive unconnected, no upload, no candidate choice or recording readiness claim'}
 with (output/'manifest.json').open('x') as f:json.dump(manifest,f,ensure_ascii=False,indent=2);f.write('\n')
 return manifest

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
 pinned=run/'export-source.py';pinned.write_text(source)
 label=str((run/'native').relative_to(P.parent))
 relsource=str(pinned.relative_to(P.parent))
 # remote-bridge-exec resolves both paths relative to its own directory.
 command=['node',str(OPERATOR),'../'+label,'../'+relsource]
 call=subprocess.run(command,cwd=P,capture_output=True,text=True,timeout=210)
 (run/'operator-stdout.log').write_text(call.stdout)
 (run/'operator-stderr.log').write_text(call.stderr)
 if call.returncode:raise RuntimeError('EXISTING_OPERATOR_FAILED; inspect '+str(run))
 transport=json.loads((run/'native-transport.json').read_text())
 native=(run/'native.json').read_bytes();doc=decode_native(native,transport,pinned.read_bytes())
 manifest=materialize(doc,transport,pinned.read_bytes(),run)
 (run/'source-manifest.json').write_text(json.dumps({'native_sha256':digest(native),'native_bytes':len(native),'source_sha256':digest(pinned.read_bytes()),'template_sha256':digest(SOURCE.read_bytes()),'transport_sha256':digest((run/'native-transport.json').read_bytes())},indent=2)+'\n')
 print(json.dumps({'status':manifest['status'],'frozen':manifest['frozen'],'manifest':str(run/'manifest.json'),'missing':manifest['missing'],'blockers':manifest['blockers']},ensure_ascii=False))
if __name__=='__main__':main()
