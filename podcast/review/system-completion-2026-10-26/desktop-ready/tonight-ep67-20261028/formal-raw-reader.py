import sys
sys.dont_write_bytecode=True
import json,urllib.request,datetime,hashlib,base64
from pathlib import Path
identity={}
for k in ['instance/name','instance/id','project/project-id']:
 r=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+k,headers={'Metadata-Flavor':'Google'})
 with urllib.request.urlopen(r,timeout=6) as f:identity[k]=f.read().decode()
assert identity=={'instance/name':'jcv-dev','instance/id':'6713727124463636319','project/project-id':'jcv-dev-joyce-20260605'}
root=Path('/home/chenkuichen/app/jcv-podcast/podcast');paths=['ep67/weekly-scorecard-2026-10-27-data.csv','ep67/weekly-scorecard-2026-10-27-weekly-scan.json','ep67/weekly-scorecard-2026-10-27-cumulative-scan.json','ep67/weekly-scorecard-delivery.json','data/industry-map-curriculum.json','industry-map-roadmap.md'];listing={}
for rel in ['ep67/.editorial-intake-staging','ep67/.weekly-scorecard-staging','data/post-close','data/author-jobs','data/market-data']:
 p=root/rel
 if not p.is_dir() or p.is_symlink():continue
 found=[]
 for x in sorted(p.rglob('*')):
  if x.is_file() and not x.is_symlink() and x.resolve().is_relative_to(root):
   name=str(x.relative_to(root));found.append({'path':name,'bytes':x.stat().st_size})
   if rel.startswith('ep67') and x.stat().st_size<=450000 and x.suffix in ['.json','.md','.csv']:paths.append(name)
  if len(found)>=120:break
 listing[rel]=found
rows=[];total=0
for rel in dict.fromkeys(paths):
 p=root/rel
 if p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(root):
  raw=p.read_bytes();row={'path':rel,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}
  if len(raw)<=450000 and total+len(raw)<=4000000:row['base64']=base64.b64encode(raw).decode();total+=len(raw)
  rows.append(row)
print(json.dumps({'at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'identity':identity,'files':rows,'listing':listing,'writes':0,'models':0,'credentials_read':False},ensure_ascii=False))
