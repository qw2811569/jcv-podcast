import sys
sys.dont_write_bytecode=True
import json,urllib.request,datetime,hashlib,base64
from pathlib import Path
identity={}
for key in ['instance/name','instance/id','project/project-id']:
 req=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+key,headers={'Metadata-Flavor':'Google'})
 with urllib.request.urlopen(req,timeout=6) as r:identity[key]=r.read().decode()
assert identity=={'instance/name':'jcv-dev','instance/id':'6713727124463636319','project/project-id':'jcv-dev-joyce-20260605'}
root=Path('/home/chenkuichen/app/jcv-podcast/podcast');reg=json.loads((root/'episode-registry.json').read_bytes());assert reg['active_episode']=='ep67';assert reg['episodes']['ep67']['air_date']=='2026-10-28'
paths=['ep67/cowork/brief.research.json','ep67/cowork/brief.writing.json','ep67/cowork/staged/research-pack.md','ep67/cowork/staged/broadcast-script.md','ep67/cowork/staged/title-and-description.md','ep67/cowork/staged/candidate-review.md','ep67/research.md','ep67/draft.md','ep67/editorial-thesis.md','ep67/recording-market-pack.json','ep67/market-pack.json','ep67/sector-board.json','ep67/recording-guide.md','data/author-jobs/ep67/latest.json']
files=[];total=0
for rel in paths:
 p=root/rel;row={'path':rel,'exists':p.is_file(),'symlink':p.is_symlink()}
 if p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(root):
  raw=p.read_bytes();row.update(bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest())
  if len(raw)<=350000 and total+len(raw)<=2500000:
   row['base64']=base64.b64encode(raw).decode();total+=len(raw)
 files.append(row)
listing={}
for rel in ['ep67','ep67/cowork','ep67/cowork/staged','data/author-jobs/ep67']:
 p=root/rel
 if p.is_dir() and not p.is_symlink():listing[rel]=[{'name':x.name,'file':x.is_file(),'bytes':x.stat().st_size if x.is_file() else None} for x in sorted(p.iterdir())][:100]
print(json.dumps({'at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'identity':identity,'active_episode':'ep67','registry_entry':reg['episodes']['ep67'],'files':files,'listing':listing,'writes':0,'models':0,'credentials_read':False},ensure_ascii=False))
