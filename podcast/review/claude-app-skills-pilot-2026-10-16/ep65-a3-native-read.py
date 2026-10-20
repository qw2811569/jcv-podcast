"""Bounded production diagnostic: stdout only, no producer or profile mutation."""
import datetime as dt,hashlib,json,pathlib,re,subprocess,urllib.request
from zoneinfo import ZoneInfo

def meta(key):
 req=urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+key,headers={'Metadata-Flavor':'Google'})
 return urllib.request.urlopen(req,timeout=5).read().decode()
identity={k:meta(k) for k in ['instance/name','project/project-id','instance/id']}
if (identity['instance/name'],identity['project/project-id'])!=('jcv-dev','jcv-dev-joyce-20260605'):raise ValueError('WRONG_IDENTITY')
repo=pathlib.Path('/home/chenkuichen/app/jcv-podcast')
def git(*args):return subprocess.check_output(['git','-C',str(repo),*args],text=True).strip()
if repo.resolve()!=repo or git('rev-parse','--show-toplevel')!=str(repo) or git('remote','get-url','origin')!='https://github.com/qw2811569/jcv-podcast.git':raise ValueError('WRONG_REPO')
profile=pathlib.Path('/home/chenkuichen/.config/jcv-development')
check=subprocess.run(['sudo','-u','chenkuichen','env','HOME=/home/chenkuichen','PYTHONDONTWRITEBYTECODE=1','python3',str(profile/'shared-context.py'),'check'],capture_output=True,text=True,timeout=90)
if len(check.stdout.encode())>32768 or len(check.stderr.encode())>32768:raise ValueError('CHECK_OUTPUT_TOO_LARGE')
if check.returncode:raise ValueError('SHARED_CONTEXT_CHECK_FAILED')
shared=json.loads(check.stdout);context=(profile/'AI_CONTEXT.md').read_bytes();match=re.search(r'revision (\d+)；state SHA256：([a-f0-9]{64})',context.decode())
if shared.get('status')!='PASS' or not match or int(match[1])!=shared['revision'] or match[2]!=shared['stateSha256']:raise ValueError('REMOTE_CONTEXT_INTERNAL_DRIFT')
# Reuse exact collector safe reader without executing its main. Source is inlined
# locally before dispatch; no import or new file is installed on production.
root=repo/'podcast';observations=[]
for rel in CORE:
 try:
  b=safe_read(root,rel);row={'path':rel,'present':True,'bytes':len(b),'sha256':sha(b)}
  if rel=='episode-registry.json':
   x=json.loads(b);row['registry_observation']={'active_episode':x.get('active_episode'),'ep65':x.get('episodes',{}).get('ep65')}
 except FileNotFoundError:row={'path':rel,'present':False}
 observations.append(row)
print(json.dumps({'schema_version':'ep65-a3-native-read/v1','observed_at':dt.datetime.now(ZoneInfo('Asia/Taipei')).strftime('%Y-%m-%d(%a) %H:%M:%S %z'),'sourceIdentity':identity,'shared':shared,'context_sha256':sha(context),'repo':{'physical_path':str(repo),'origin':git('remote','get-url','origin'),'head':git('rev-parse','HEAD')},'observations':observations,'scope':'readonly metadata/profile/core presence; no producer or package readiness proof'},ensure_ascii=False,indent=2))
