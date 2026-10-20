#!/usr/bin/env python3
"""Offline receipt verification. WAITING_SOURCE never means a frozen EP65 package."""
import sys
sys.dont_write_bytecode=True
import argparse,datetime as dt,hashlib,importlib.util,json,math,os,pathlib,re,stat
P=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('a3_limits',P/'ep65-data-export.py');limits=importlib.util.module_from_spec(spec);spec.loader.exec_module(limits)
SHA=re.compile('[a-f0-9]{64}')
def sha(b):return hashlib.sha256(b).hexdigest()
def load(b):
 def unique(pairs):
  out={}
  for k,v in pairs:
   need(k not in out,'JSON_DUPLICATE_KEY');out[k]=v
  return out
 def finite(value):
  x=float(value);need(math.isfinite(x),'JSON_NONFINITE');return x
 return json.loads(b,object_pairs_hook=unique,parse_float=finite,parse_constant=lambda _:need(False,'JSON_NONFINITE'))
def need(ok,code):
 if not ok:raise ValueError(code)
def verify(run,diagnostic_prefix=None):
 pins={}
 def read(path,maximum=limits.MAX_NATIVE):
  path=pathlib.Path(path).absolute()
  need(path.resolve()==path,'UNSAFE_EVIDENCE_PATH')
  fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
  with os.fdopen(fd,'rb') as f:
   before=os.fstat(f.fileno());need(stat.S_ISREG(before.st_mode) and before.st_size<=maximum,'EVIDENCE_SIZE_INVALID')
   b=f.read(maximum+1);after=os.fstat(f.fileno())
   need(len(b)<=maximum and (before.st_size,before.st_mtime_ns,before.st_ctime_ns)==(after.st_size,after.st_mtime_ns,after.st_ctime_ns),'EVIDENCE_READ_DRIFT')
  pins[str(path)]=(sha(b),len(b));return b
 def obj(path,maximum=limits.MAX_NATIVE):return load(read(path,maximum))
 def missing_schema(value):
  need(isinstance(value,list) and all(isinstance(x,str) for x in value) and value==[x for x in limits.CORE if x in value],'MISSING_SCHEMA_INVALID')
 def transport_identity(t):
  need(all(isinstance(t.get(k),str) and t[k].strip() for k in ('at','name','sessionId')),'TRANSPORT_IDENTITY_REQUIRED')
  try:at=dt.datetime.fromisoformat(t['at'].replace('Z','+00:00'))
  except ValueError:raise ValueError('TRANSPORT_TIME_INVALID') from None
  need(at.tzinfo is not None and at.utcoffset() is not None,'TRANSPORT_TIME_INVALID');return at
 def profile(x):
  need(x.get('status')=='PASS' and type(x.get('revision')) is int and x['revision']>0 and isinstance(x.get('stateSha256'),str) and SHA.fullmatch(x['stateSha256']) and x['stateSha256']!='0'*64,'SHARED_CONTEXT_INVALID')
  return x['revision'],x['stateSha256']
 def identity(x):
  i=x.get('sourceIdentity',{});r=x.get('repo',{})
  need(i.get('instance/name')=='jcv-dev' and i.get('project/project-id')=='jcv-dev-joyce-20260605' and isinstance(i.get('instance/id'),str) and i['instance/id'].isdigit(),'SOURCE_IDENTITY_INVALID')
  need(r.get('physical_path')=='/home/chenkuichen/app/jcv-podcast' and r.get('origin')=='https://github.com/qw2811569/jcv-podcast.git' and re.fullmatch('[a-f0-9]{40}',r.get('head','')),'SOURCE_REPO_INVALID')
 def time_label(label):
  need(isinstance(label,str),'OBSERVATION_DATE_INVALID')
  try:t=dt.datetime.strptime(label,'%Y-%m-%d(%a) %H:%M:%S %z')
  except ValueError:raise ValueError('OBSERVATION_DATE_INVALID') from None
  need(t.strftime('%Y-%m-%d(%a) %H:%M:%S %z')==label,'OBSERVATION_DATE_INVALID')
  return t
 def transport_check(raw,t,source,allow_failure=False):
  need(type(t.get('outputBytes')) is int and t['outputBytes']==len(raw),'NATIVE_OUTPUT_SIZE_DRIFT')
  need(t.get('closedObserved') is True and t.get('sourceSha256')==sha(source) and type(t.get('exitCode')) is int,'NATIVE_TRANSPORT_UNPROVEN')
  if not allow_failure:need(t['exitCode']==0,'NATIVE_TRANSPORT_UNPROVEN')
 run=pathlib.Path(run).absolute();need(run.is_dir() and run.resolve()==run,'UNSAFE_EVIDENCE_PATH')
 local=obj(run/'local-check.json',65536);local_pin=profile(local)
 context=read(run/'local-context.md',limits.MAX_MANIFEST)
 match=re.search(rb'revision (\d+)\xef\xbc\x9bstate SHA256\xef\xbc\x9a([a-f0-9]{64})',context)
 need(match is not None and (int(match[1]),match[2].decode())==local_pin,'LOCAL_CONTEXT_DRIFT')
 template=read(P/'ep65-data-export.py');source=read(run/'export-source.py')
 expected,n=re.subn(rb"STATE_SHA='[a-f0-9]{64}'",b"STATE_SHA='"+local_pin[1].encode()+b"'",template);need(n==1,'SOURCE_TEMPLATE_DRIFT')
 expected,n=re.subn(rb'EXPECTED_REVISION=\d+',b'EXPECTED_REVISION='+str(local_pin[0]).encode(),expected);need(n==1 and source==expected,'SOURCE_TEMPLATE_DRIFT')
 raw=read(run/'native.json');transport=obj(run/'native-transport.json',65536)
 transport_check(raw,transport,source,allow_failure=True)
 result={'schema_version':'ep65-a3-read-verification/v1','run':str(run),'native_read_verified':False,'frozen_package_verified':False,'recording_ready':False,'local_profile':local,'evidence_boundary':'offline operator receipt chain integrity; not remote signature, source double verification, content acceptance or current live freshness'}
 if transport['exitCode']!=0:
  need(diagnostic_prefix is not None,'NATIVE_TRANSPORT_UNPROVEN')
  need(transport['exitCode']==1 and raw.splitlines()[-1:]==[b'ValueError: SHARED_CONTEXT_DRIFT'],'NATIVE_FAILURE_NOT_CONTEXT_DRIFT')
  prefix=str(pathlib.Path(diagnostic_prefix).absolute());diagnostic_raw=read(prefix+'.json');diagnostic=load(diagnostic_raw)
  sealed=read(prefix+'-sealed.py');diagnostic_template=read(P/'ep65-a3-native-read.py')
  need(sealed==template.split(b'def main():',1)[0]+b'\n'+diagnostic_template,'DIAGNOSTIC_TEMPLATE_DRIFT')
  diagnostic_transport=obj(prefix+'-transport.json',65536)
  transport_check(diagnostic_raw,diagnostic_transport,sealed)
  binding=obj(prefix+'-binding.json',65536)
  need(binding=={'schema_version':'ep65-a3-diagnostic-binding/v1','failed_run':str(run),
       'failed_native_sha256':sha(raw),'failed_transport_sha256':sha(read(run/'native-transport.json',65536)),
       'diagnostic_sha256':sha(diagnostic_raw),'diagnostic_transport_sha256':sha(read(prefix+'-transport.json',65536)),
       'source_sha256':sha(sealed)},'DIAGNOSTIC_BINDING_DRIFT')
  failed_at=transport_identity(transport);diagnostic_at=transport_identity(diagnostic_transport)
  need(transport['sessionId']!=diagnostic_transport['sessionId'] and transport['name']!=diagnostic_transport['name'],'DIAGNOSTIC_SESSION_REUSED')
  observed=time_label(diagnostic.get('observed_at'))
  need(0<=(diagnostic_at-failed_at).total_seconds()<=900 and 0<=(diagnostic_at-observed).total_seconds()<=300 and observed>=failed_at,'DIAGNOSTIC_TIME_DRIFT')
  need(diagnostic.get('schema_version')=='ep65-a3-native-read/v1','DIAGNOSTIC_SCHEMA_INVALID')
  identity(diagnostic);remote_pin=profile(diagnostic['shared']);time_label(diagnostic.get('observed_at'))
  need(remote_pin!=local_pin,'DIAGNOSTIC_NO_CONTEXT_DRIFT')
  observations=diagnostic.get('observations',[])
  need(isinstance(observations,list) and [x.get('path') for x in observations]==limits.CORE,'CORE_OBSERVATION_INCOMPLETE')
  for row in observations:
   need(type(row.get('present')) is bool,'CORE_OBSERVATION_INVALID')
   if row['present']:need(type(row.get('bytes')) is int and 0<=row['bytes']<=limits.MAX_FILE and isinstance(row.get('sha256'),str) and SHA.fullmatch(row['sha256']),'CORE_OBSERVATION_INVALID')
  registry=observations[0].get('registry_observation',{});missing=[x['path'] for x in observations if not x['present']]
  blockers=['SHARED_CONTEXT_DRIFT']
  if registry.get('ep65') is None:blockers.append('EP65_NOT_REGISTERED')
  waiting=bool(missing or registry.get('ep65') is None)
  result.update(status='WAITING_SOURCE' if waiting else 'EXPORT_BLOCKED',export_status='BLOCKED_CONTEXT_DRIFT',native_read_verified=False,diagnostic_read_verified=True,profile_aligned=False,remote_profile=diagnostic['shared'],sourceIdentity=diagnostic['sourceIdentity'],repo=diagnostic['repo'],observed_at=diagnostic['observed_at'],missing=missing,blockers=blockers,registry_observation=registry,exit_code=2)
 else:
  doc=load(raw);identity(doc);need(profile(doc['shared'])==local_pin,'SHARED_CONTEXT_DRIFT');time_label(doc.get('exported_at'))
  need(doc.get('schema_version')=='ep65-frozen-export/v1' and doc.get('episode')=='ep65' and doc.get('air_date')=='2026-10-21(Wed)' and doc.get('payload_transport')=='ep65-bounded-chunks/v1','WRONG_PACKET')
  manifest_bytes=read(run/'manifest.json',limits.MAX_MANIFEST);manifest=load(manifest_bytes)
  need({k:v for k,v in manifest.items() if k not in {'native_transport','exporter_sha256','delivery_boundary'}}==doc and manifest.get('native_transport')==transport and manifest.get('exporter_sha256')==sha(source),'MANIFEST_NATIVE_DRIFT')
  proof=obj(run/'source-manifest.json',limits.MAX_MANIFEST)
  need(proof.get('native_sha256')==sha(raw) and proof.get('native_bytes')==len(raw) and proof.get('source_sha256')==sha(source) and proof.get('template_sha256')==sha(template) and proof.get('transport_sha256')==sha(read(run/'native-transport.json',65536)),'NATIVE_SHA_CHAIN_DRIFT')
  missing_schema(doc.get('missing'))
  if doc.get('frozen') is True:
   helper=P.parents[1]/'tools/ep65-package-proof.py';read(helper)
   spec=importlib.util.spec_from_file_location('a3_shared_proof',helper);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
   full=module.verify_frozen_run(run,sha(manifest_bytes))
   result.update(frozen_package_verified=True,shared_proof={k:v for k,v in full.items() if k not in {'manifest','method_inputs'}})
  else:
   need(doc.get('frozen') is False and doc.get('status') in ['WAITING_SOURCE','BLOCKED'] and doc.get('files')==[] and (doc.get('missing') or doc.get('blockers')) and proof.get('chunks')==[] and 'final' not in proof and not (run/'sources').exists(),'BLOCKED_PACKET_CONTRADICTION')
  result.update(status=doc['status'],export_status=doc['status'],native_read_verified=True,profile_aligned=True,remote_profile=doc['shared'],sourceIdentity=doc['sourceIdentity'],repo=doc['repo'],observed_at=doc['exported_at'],missing=doc['missing'],blockers=doc['blockers'],manifest_sha256=sha(manifest_bytes),exit_code=0)
 # Preserve exact receipt hashes and reject replacement during verification.
 for name,(digest,size) in list(pins.items()):
  b=read(name,max(size,1));need(sha(b)==digest and len(b)==size,'FINAL_EVIDENCE_DRIFT')
 result['evidence']=[{'path':n,'sha256':h,'bytes':s} for n,(h,s) in sorted(pins.items())]
 return result

def main():
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('run');parser.add_argument('--diagnostic-prefix');parser.add_argument('--output',required=True);args=parser.parse_args()
 try:result=verify(args.run,args.diagnostic_prefix)
 except (ValueError,OSError,KeyError,TypeError,AttributeError,RecursionError) as error:
  result={'schema_version':'ep65-a3-read-verification/v1','status':'VERIFICATION_FAILED','error':str(error) if isinstance(error,ValueError) else 'EVIDENCE_STRUCTURE_INVALID','native_read_verified':False,'frozen_package_verified':False,'recording_ready':False,'exit_code':2}
 encoded=json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False)+'\n'
 with pathlib.Path(args.output).open('x') as f:f.write(encoded)
 print(encoded,end='');return result['exit_code']
if __name__=='__main__':raise SystemExit(main())
