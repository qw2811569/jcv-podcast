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
registry=json.loads((root/'episode-registry.json').read_bytes())
print(json.dumps({'at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'identity':identity,'registry_path':str(root/'episode-registry.json'),'active_episode':registry.get('active_episode'),'episodes':{key:{field:entry[field] for field in ['episode','air_date','slot_type','status','previous_published_episode','recorded','published'] if field in entry} for key,entry in registry.get('episodes',{}).items() if isinstance(entry,dict) and entry.get('air_date','')>='2026-10-14'},'writes':0,'models':0,'registry_or_recording_status_changes':0},ensure_ascii=False))
