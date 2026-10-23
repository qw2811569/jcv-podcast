import json,pathlib,hashlib,datetime,urllib.request,base64,re
from zoneinfo import ZoneInfo
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def meta(k):
 r=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+k,headers={'Metadata-Flavor':'Google'})
 return opener.open(r,timeout=5).read().decode().strip()
identity={k:meta(k) for k in ['instance/name','project/project-id']}
assert identity=={'instance/name':'jcv-dev','project/project-id':'jcv-dev-joyce-20260605'}
root=pathlib.Path('/home/chenkuichen/app/jcv-podcast/podcast')
MAX_FILE=1024*1024
MAX_TOTAL=5*1024*1024
out={'schema_version':'ep66-source-readback-native/v1','identity':identity,'read_only':True,'fetched_at':datetime.datetime.now(ZoneInfo('Asia/Taipei')).isoformat(),'limits':{'per_file_raw_bytes':MAX_FILE,'total_raw_bytes':MAX_TOTAL,'final_manifest_limit_bytes':8*1024*1024},'documents':{},'listings':{},'gaps':[],'audio_downloaded':False,'credentials_read':False}
queue=['episode-registry.json','ep66/editorial-intake.preclose.json','ep66/editorial-intake-sources/preclose/market-pack.provisional.json','ep66/editorial-intake-sources/preclose/sector-board.preclose.json','ep66/editorial-intake-sources/preclose/tracking-universe.snapshot.md','ep66/research-mainline-trading-calendar-2026-10-23.json','data/strategy-evaluation/research-mainline-shadow-index.json','ep64/research-mainline-shadow-issuance.json','ep64/research-mainline-shadow-settlement.json','ep64/published-calls.json','ep64/definition-lock.json','ep64/forecast.json','ep64/event-follow-up.json','ep64/event-forward-register.json','ep65/cowork/recording-completed.json','ep65/recording-binding.json','ep65/draft.md','ep65/cowork/staged/broadcast-script.md','ep65/ep65-逐字稿.md','ep65/EP65-逐字稿.md','ep65/transcript.md','ep65/title-and-description.md','holdings-disclosure-ledger.json']
for episode in ['ep64','ep65']:
 d=root/episode
 listing=[]
 if d.exists():
  for p in d.iterdir():
   if p.is_file() and not p.is_symlink():
    listing.append({'path':str(p.relative_to(root)),'bytes':p.stat().st_size})
    if p.suffix.lower() in ['.json','.md','.txt','.srt','.csv'] and re.search(r'forecast|calls|issuance|settlement|definition-lock|reveal|event-(forward|follow)|prediction|rundown|transcript|逐字稿|draft|title-and-description',p.name,re.I):queue.append(str(p.relative_to(root)))
 out['listings'][episode]=listing
seen=set();total=0
def refs(v):
 found=[]
 def walk(x):
  if isinstance(x,dict):
   for k,a in x.items():
    if isinstance(a,str) and (k in ['path','raw_path','cache_path','raw_file','relative_path','source_path','official_raw_path'] or k.endswith('_path')):
     if not a.startswith(('http:','https:')) and pathlib.Path(a).suffix.lower() in ['.json','.html','.htm','.csv','.md','.txt']:found.append(a)
    elif isinstance(a,(list,dict)):walk(a)
  elif isinstance(x,list):
   for a in x:walk(a)
 walk(v);return found
while queue and len(seen)<180:
 rel=queue.pop(0)
 if rel in seen:continue
 seen.add(rel)
 if pathlib.Path(rel).is_absolute() or '..' in pathlib.Path(rel).parts or re.search(r'(^|/)(\.env[^/]*|[^/]*(credential|secret|token|private.key)[^/]*)($|/)',rel,re.I):
  out['gaps'].append({'path':rel,'reason':'unsafe_or_external_path_not_read'});continue
 p=root/rel
 if any((root.joinpath(*pathlib.Path(rel).parts[:i+1])).is_symlink() for i in range(len(pathlib.Path(rel).parts))):
  out['gaps'].append({'path':rel,'reason':'symlink_not_read'});continue
 if not p.exists():
  out['documents'][rel]={'exists':False};continue
 if not p.is_file():continue
 size=p.stat().st_size
 if p.suffix.lower() not in ['.json','.md','.txt','.srt','.csv','.html','.htm']:
  out['gaps'].append({'path':rel,'reason':'non_source_extension_not_read','bytes':size});continue
 raw=p.read_bytes()
 entry={'origin':'formal-native','path':rel,'exists':True,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'mtime':datetime.datetime.fromtimestamp(p.stat().st_mtime,ZoneInfo('Asia/Taipei')).isoformat()}
 parsed=None
 if p.suffix=='.json':
  try:parsed=json.loads(raw)
  except Exception:pass
 if size>MAX_FILE:
  entry['base64']=None;entry['gap']='per_file_1MiB_limit'
  if isinstance(parsed,dict):
   entry['metadata_only_projection']={'top_level_keys':list(parsed),'scalar_top_level':{k:v for k,v in parsed.items() if not isinstance(v,(dict,list))},'array_lengths':{k:len(v) for k,v in parsed.items() if isinstance(v,list)}}
  out['documents'][rel]=entry;out['gaps'].append({'path':rel,'bytes':size,'sha256':entry['sha256'],'reason':'per_file_1MiB_limit'});continue
 if total+size>MAX_TOTAL:
  entry['base64']=None;entry['gap']='total_limit';out['documents'][rel]=entry;out['gaps'].append({'path':rel,'reason':'total_limit'});continue
 entry['base64']=base64.b64encode(raw).decode('ascii');total+=size
 out['documents'][rel]=entry
 if parsed is not None:
  for found in refs(parsed):
   if found not in seen and len(queue)<250:queue.append(found)
out['total_raw_bytes']=total
out['pending_dependency_paths']=queue
out['source_tree_unmodified']=True
encoded=json.dumps(out,ensure_ascii=False)
assert len(encoded.encode())<8*1024*1024
print(encoded)

