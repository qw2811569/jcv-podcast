import sys
sys.dont_write_bytecode = True
import datetime
import json
import os
from pathlib import Path
import stat
import urllib.request

def metadata(path):
    request = urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/' + path,
                                     headers={'Metadata-Flavor': 'Google'})
    with urllib.request.urlopen(request, timeout=8) as response:
        return response.read().decode()

identity = {key: metadata(key) for key in ['instance/name', 'instance/id', 'project/project-id']}
assert identity == {'instance/name': 'jcv-dev', 'instance/id': '6713727124463636319',
                    'project/project-id': 'jcv-dev-joyce-20260605'}

root=Path('/home/chenkuichen/app/jcv-podcast/podcast')
results=[];members={}
for episode in ['ep65','ep66']:
 for phase in ['research','writing']:
  relative=f'{episode}/cowork/brief.{phase}.json';file=root/relative;row={'brief':relative,'exists':file.is_file()}
  if row['exists']:
   value=json.loads(file.read_bytes());inputs=[]
   for item in value.get('required_inputs',[]):
    name=item.get('path');actual=None
    if isinstance(name,str) and not Path(name).is_absolute() and '..' not in Path(name).parts:
     target=root/name
     try:actual=target.lstat().st_size
     except FileNotFoundError:pass
    inputrow={key:item.get(key) for key in ['role','path','bytes']};inputrow['actual_stat_bytes']=actual;inputs.append(inputrow)
    if isinstance(name,str) and isinstance(actual,int):members[name]=actual
   row['required_inputs']=inputs
  results.append(row)
print(json.dumps({'at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'identity':identity,'phase_brief_declared_and_stat_sizes_only':results,'dedup_actual_members':len(members),'dedup_actual_total_bytes':sum(members.values()),'largest_actual_member_bytes':max(members.values(),default=0),'writes':0,'models':0,'raw_member_content_read':False},ensure_ascii=False))
