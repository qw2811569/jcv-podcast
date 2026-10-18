#!/usr/bin/env python3
"""EP65 readonly source collector. stdout only on production; no producer/model calls."""
import base64
import datetime as dt
import hashlib
import json
import os
import pathlib
import re
import stat
import subprocess
import urllib.request
from zoneinfo import ZoneInfo

STATE_SHA='7f5c6c51331e48902b5673fe5199595cabd343b083b7509a6b2d8f33eadd0b3c'
EXPECTED_REVISION=71
TZ=ZoneInfo('Asia/Taipei')
AIR='2026-10-21'
EP='ep65'
CORE=['episode-registry.json',*[f'{EP}/cowork/{x}' for x in ['brief.research.json','brief.writing.json','source-freeze.json','method-snapshots/manifest.json','staged/research-pack.md']]]
MAX_FILES=256
MAX_FILE=16*1024*1024
MAX_TOTAL=128*1024*1024
MAX_MANIFEST=4*1024*1024
MAX_NATIVE=1024*1024
MAX_CHECK=32*1024
CHUNK_RAW=384*1024
MAX_WIRE_LINE=48*1024
HEX_SEGMENT=256
MAX_CHUNKS=512
DATE_KEYS={'as_of','as_of_date','price_as_of','institutional_as_of','historical_as_of','baseline_date','end_date','session_dates','source_date','trade_date'}
ACQUIRED_KEYS={'captured_at','retrieved_at','fetched_at','acquired_at','collected_at','created_at','generated_at'}

def stamp(t):
 return t.astimezone(TZ).strftime('%Y-%m-%d(%a) %H:%M:%S %z')

def sha(b):return hashlib.sha256(b).hexdigest()

def safe_read(root,relative,binding=None):
 parts=relative.split('/') if isinstance(relative,str) else []
 if not parts or any(p in ('','.','..') or '\\' in p for p in parts) or relative.startswith('/'):
  raise ValueError('UNSAFE_PATH')
 witness=relative=='.tmp/post-close/latest.json' and isinstance(binding,dict) and binding.get('path')==relative and binding.get('role')=='post_close_witness'
 if any((p.startswith('.') and not (witness and i==0)) or re.search(r'(^|[-_.])(env|token|credential|secret|queue|cookie|htpasswd)([-_.]|$)',p,re.I) for i,p in enumerate(parts)):
  raise ValueError('FORBIDDEN_SOURCE')
 if pathlib.Path(relative).suffix.lower() not in {'.json','.md','.txt','.csv','.bin','.jsonl'} and not (pathlib.Path(relative).suffix.lower()=='.pdf' and isinstance(binding,dict) and binding.get('path')==relative):
  raise ValueError('UNSUPPORTED_SOURCE')
 # Open each component with O_NOFOLLOW: reject symlinks and parent replacement races.
 fd=os.open(root,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
 try:
  for part in parts[:-1]:
   try:nxt=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd)
   except OSError as e:
    if e.errno in (20,40):raise ValueError('SYMLINK_OR_NOT_DIRECTORY') from e
    raise
   os.close(fd);fd=nxt
  try:leaf=os.open(parts[-1],os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd)
  except OSError as e:
   if e.errno==40:raise ValueError('SYMLINK') from e
   raise
  with os.fdopen(leaf,'rb') as f:
   s=os.fstat(f.fileno())
   if not stat.S_ISREG(s.st_mode) or s.st_size>MAX_FILE:raise ValueError('NOT_REGULAR_OR_TOO_LARGE')
   b=f.read(MAX_FILE+1)
   if len(b)>MAX_FILE:raise ValueError('TOO_LARGE')
   after=os.fstat(f.fileno())
   if (after.st_mtime_ns,after.st_ctime_ns,after.st_size)!=(s.st_mtime_ns,s.st_ctime_ns,s.st_size):raise ValueError('SOURCE_DRIFT')
   if binding is not None and (len(b)!=binding.get('bytes') or sha(b)!=binding.get('sha256')):raise ValueError('BOUND_SOURCE_DRIFT '+relative)
   return b
 finally:os.close(fd)

def provenance(b,now,source_path=""):
 try:x=json.loads(b)
 except (ValueError,UnicodeError):return {},{}
 dates={};times={}
 def walk(v,prefix=''):
  if isinstance(v,dict):
   for k,w in v.items():
    path=f'{prefix}.{k}' if prefix else k
    if k in DATE_KEYS or k in ACQUIRED_KEYS:
     target=dates if k in DATE_KEYS else times
     for idx,z in enumerate(w if isinstance(w,list) else [w]):
      if not isinstance(z,str) or not re.match(r'^\d{4}-\d{2}-\d{2}',z):continue
      day=dt.date.fromisoformat(z[:10])
      calendar_end=k=='end_date' and (
       (re.search(r'(^|/)mops-conferences-(sii|otc)-[0-9]{6}\.json$',source_path) and re.match(r'^events\[[0-9]+\]\.end_date$',path)) or
       (re.search(r'(^|/)editorial-intake\.[a-z-]+\.json$',source_path) and re.match(r'^investor_conferences\[[0-9]+\]\.end_date$',path)))
      if day>now.astimezone(TZ).date() and not calendar_end:raise ValueError('FUTURE_SOURCE_DATE '+path)
      label=day.strftime('%Y-%m-%d(%a)')+z[10:]
      target[path+(f'[{idx}]' if isinstance(w,list) else '')]=label
    walk(w,path)
  elif isinstance(v,list):
   for i,w in enumerate(v):walk(w,f'{prefix}[{i}]')
 walk(x);return dates,times

def collect(root,now,identity,shared,validator,include_data=True):
 if (identity.get('instance/name'),identity.get('project/project-id'))!=('jcv-dev','jcv-dev-joyce-20260605'):
  raise ValueError('WRONG_IDENTITY')
 if shared.get('status')!='PASS' or shared.get('revision')!=EXPECTED_REVISION or shared.get('stateSha256')!=STATE_SHA:
  raise ValueError('SHARED_CONTEXT_DRIFT')
 if now.tzinfo is None:raise ValueError('TIMEZONE_REQUIRED')
 result={'schema_version':'ep65-frozen-export/v1','episode':EP,'air_date':dt.date.fromisoformat(AIR).strftime('%Y-%m-%d(%a)'),
         'exported_at':stamp(now),'sourceIdentity':identity,'shared':shared,'frozen':False,'status':'WAITING_SOURCE','missing':[],
         'blockers':[],'files':[],'checks':{},'drive':{'status':'DEPENDENCY_UNCONNECTED','uploaded':False},
         'scope':'readonly EP65 exact bound sources; no market refetch,prepare,author,models,publish,Notion or Drive writes'}
 cache={};bindings={};total=0
 def read(rel,binding=None):
  nonlocal total
  if binding is not None:
   old=bindings.get(rel)
   if old and (old['sha256'],old['bytes'])!=(binding['sha256'],binding['bytes']):raise ValueError('BOUND_SOURCE_DRIFT '+rel)
   bindings[rel]=binding
  if rel not in cache:
   if len(cache)>=MAX_FILES:raise ValueError('TOO_MANY_FILES')
   b=safe_read(root,rel,binding=bindings.get(rel));total+=len(b)
   if total>MAX_TOTAL:raise ValueError('PACKET_TOO_LARGE')
   cache[rel]=b
  return cache[rel]
 for p in CORE:
  try:read(p)
  except FileNotFoundError:result['missing'].append(p)
 if now.astimezone(TZ).date()<dt.date.fromisoformat(AIR):result['blockers'].append('AIR_DATE_NOT_REACHED')
 if 'episode-registry.json' in cache:
  reg=json.loads(cache['episode-registry.json']);entry=reg.get('episodes',{}).get(EP)
  # Support fixtures using canonical ep keys only; do not infer next episode.
  if not entry:result['blockers'].append('EP65_NOT_REGISTERED')
  elif entry.get('air_date')!=AIR or entry.get('slot_type')!='wed' or entry.get('status')!='in_production' or reg.get('active_episode')!=EP:
   result['blockers'].append('REGISTRY_TARGET_NOT_ACTIVE_EP65')
  result['registry_observation']={'active_episode':reg.get('active_episode'),'ep65':entry,'sha256':sha(cache['episode-registry.json']),'bytes':len(cache['episode-registry.json'])}
 if result['missing'] or result['blockers']:return result
 briefs={p:json.loads(read(f'{EP}/cowork/brief.{p}.json')) for p in ['research','writing']}
 freeze=json.loads(read(f'{EP}/cowork/source-freeze.json'))
 research_sha=sha(read(f'{EP}/cowork/brief.research.json'))
 if freeze.get('schema_version')!='podcast-source-freeze/v1' or freeze.get('episode')!=EP or freeze.get('air_date')!=AIR or freeze.get('brief_research_sha256')!=research_sha:
  raise ValueError('SOURCE_FREEZE_DRIFT')
 manifest=json.loads(read(f'{EP}/cowork/method-snapshots/manifest.json'))
 if manifest.get('schema_version')!='podcast-bound-method-snapshots/v1' or manifest.get('episode')!=EP or manifest.get('brief_sha256')!=research_sha:
  raise ValueError('METHOD_FREEZE_DRIFT')
 snapshots={}
 for row in manifest['inputs']:
  if row['source_path'] in snapshots:raise ValueError('DUPLICATE_METHOD')
  if row['snapshot_path']!=f"{EP}/cowork/method-snapshots/{row['sha256']}.bin":raise ValueError('METHOD_PATH_DRIFT')
  snapshots[row['source_path']]=row
 roles={p:[] for p in CORE};source_paths={}
 def bind(row,role):
  rel=row['path'];real=snapshots.get(rel,{}).get('snapshot_path',rel)
  b=read(real,binding={**row,'path':real})
  if len(b)!=row['bytes'] or sha(b)!=row['sha256']:raise ValueError('BOUND_SOURCE_DRIFT '+rel)
  if real!=rel:
   snap=snapshots[rel]
   if snap['bytes']!=row['bytes'] or snap['sha256']!=row['sha256']:raise ValueError('METHOD_FREEZE_DRIFT')
  roles.setdefault(real,[]).append(role);source_paths[real]=rel
 for phase,brief in briefs.items():
  if brief.get('schema_version')!='cowork-brief/v1' or brief.get('episode')!=EP or brief.get('phase')!=phase or brief.get('air_date')!=AIR or brief.get('slot_type')!='wed':
   raise ValueError('BRIEF_TARGET_DRIFT')
  for row in brief['required_inputs']:bind(row,phase+':'+row['role'])
  # Optional only when explicitly consumable; never open closed optional inputs.
  for role,row in brief.get('input_dispositions',{}).items():
   if isinstance(row,dict) and row.get('consumable') is True:bind(row,phase+':optional:'+role)
  result['checks'][phase]=validator(phase)
  if any(len(str(result['checks'][phase].get(k,'')).encode())>MAX_CHECK for k in ('stdout','stderr')):raise ValueError('CHECK_OUTPUT_TOO_LARGE')
 if any(x.get('exit_code')!=0 for x in result['checks'].values()):
  result['status']='BLOCKED';result['blockers'].append('CANONICAL_BRIEF_CHECK_FAILED');return result
 total=0;files=[]
 for rel,b in sorted(cache.items()):
  total+=len(b)
  if total>MAX_TOTAL:raise ValueError('PACKET_TOO_LARGE')
  dates,times=provenance(b,now,source_path=source_paths.get(rel,rel))
  files.append({'path':rel,'source_path':source_paths.get(rel,rel),'roles':roles.get(rel,[]),'sha256':sha(b),'bytes':len(b),
                'source_dates':dates,'source_acquired_at':times,'provenance_note':'原件無上述欄位時留空；exported_at 僅本次取得時間，不推定來源發布日',
                'obtained_at':stamp(now),**({'data':base64.b64encode(b).decode()} if include_data else {})})
 # Reread every file after both canonical checks; no mixed-version packet.
 for rel,b in cache.items():
  if safe_read(root,rel,binding=bindings.get(rel))!=b:raise ValueError('FINAL_SOURCE_DRIFT '+rel)
 result.update(frozen=True,status='FROZEN_EXACT_EXPORT',files=files)
 return result

def canonical(value):
 return json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()

def index_sha(doc):
 return sha(canonical([{k:v for k,v in row.items() if k not in ('data','obtained_at')} for row in doc['files']]))

def chunk_plan(files):
 if len(files)>MAX_FILES or sum(r['bytes'] for r in files)>MAX_TOTAL:raise ValueError('PACKET_TOO_LARGE')
 plans=[];pieces=[];used=0
 for row in files:
  size=row['bytes']
  if type(size) is not int or size<0 or size>MAX_FILE:raise ValueError('FILE_TOO_LARGE')
  offset=0
  # Empty sources have a zero-length piece so they still receive an exact hash check.
  while offset<size or (offset==0 and size==0):
   length=min(size-offset,CHUNK_RAW-used)
   pieces.append({'path':row['path'],'offset':offset,'length':length,'bytes':size,'sha256':row['sha256']})
   offset+=length;used+=length
   if used==CHUNK_RAW:plans.append(pieces);pieces=[];used=0
   if size==0:break
 if pieces:plans.append(pieces)
 if len(plans)>MAX_CHUNKS:raise ValueError('TOO_MANY_CHUNKS')
 return plans

def transport_response(root,doc,request=None):
 if not request:
  return {**doc,'payload_transport':'ep65-bounded-chunks/v1'}
 if set(request)!={'mode','index_sha256','pieces'} or not doc.get('frozen') or request['index_sha256']!=index_sha(doc):raise ValueError('TRANSPORT_INDEX_DRIFT')
 if request['mode']=='final' and request['pieces']==[]:
  return {'schema_version':'ep65-export-final/v1','index_sha256':index_sha(doc),'status':'SOURCE_RECHECKED'}
 if request['mode']!='chunk' or request['pieces'] not in chunk_plan(doc['files']):raise ValueError('INVALID_CHUNK_PLAN')
 rows={r['path']:r for r in doc['files']};pieces=[]
 for piece in request['pieces']:
  row=rows[piece['path']]
  role='post_close_witness' if row['path']=='.tmp/post-close/latest.json' and any(r.endswith(':post_close_witness') for r in row['roles']) else ''
  b=safe_read(root,row['path'],binding={**row,'role':role})
  h=b[piece['offset']:piece['offset']+piece['length']].hex()
  pieces.append({**piece,'data_hex':[h[i:i+HEX_SEGMENT] for i in range(0,len(h),HEX_SEGMENT)]})
 return {'schema_version':'ep65-export-chunk/v1','index_sha256':index_sha(doc),'pieces':pieces}

def wire_json(response):
 # Bridge redactor truncates each line at 64 KiB. Lowercase hex avoids accidental
 # redaction of arbitrary binary; multiline JSON keeps every physical line bounded.
 encoded=(json.dumps(response,ensure_ascii=False,indent=2)+'\n').encode()
 if len(encoded)>MAX_NATIVE or any(len(line)>MAX_WIRE_LINE for line in encoded.splitlines()):raise ValueError('TRANSPORT_OUTPUT_TOO_LARGE')
 return encoded

def main():
 def meta(key):
  req=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+key,headers={'Metadata-Flavor':'Google'})
  return urllib.request.urlopen(req,timeout=5).read().decode()
 identity={k:meta(k) for k in ['instance/name','project/project-id','instance/id']}
 if (identity['instance/name'],identity['project/project-id'])!=('jcv-dev','jcv-dev-joyce-20260605'):raise ValueError('WRONG_IDENTITY')
 repo=pathlib.Path('/home/chenkuichen/app/jcv-podcast')
 def git(*args):return subprocess.check_output(['git','-C',str(repo),*args],text=True).strip()
 if repo.resolve()!=repo or git('rev-parse','--show-toplevel')!=str(repo) or git('remote','get-url','origin')!='https://github.com/qw2811569/jcv-podcast.git':raise ValueError('WRONG_REPO')
 def as_owner(args):
  return subprocess.run(['sudo','-u','chenkuichen','env','HOME=/home/chenkuichen','PYTHONDONTWRITEBYTECODE=1',*args],cwd=repo/'podcast',capture_output=True,text=True,timeout=90)
 check=as_owner(['python3','/home/chenkuichen/.config/jcv-development/shared-context.py','check'])
 if check.returncode:raise ValueError('SHARED_CONTEXT_FAILED')
 def validator(phase):
  c=as_owner(['node','tools/check-cowork-brief.mjs','--episode',EP,'--phase',phase,'--check'])
  return {'exit_code':c.returncode,'stdout':c.stdout,'stderr':c.stderr,'command':f'node tools/check-cowork-brief.mjs --episode {EP} --phase {phase} --check'}
 x=collect(repo/'podcast',dt.datetime.now(TZ),identity,json.loads(check.stdout),validator,include_data=False)
 x['repo']={'physical_path':str(repo),'origin':git('remote','get-url','origin'),'head':git('rev-parse','HEAD')}
 response=transport_response(repo/'podcast',x,globals().get('EP65_EXPORT_REQUEST'))
 print(wire_json(response).decode(),end='')
if __name__=='__main__':main()
