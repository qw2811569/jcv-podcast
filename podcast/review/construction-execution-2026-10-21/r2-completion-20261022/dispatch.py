from pathlib import Path
import subprocess,json,hashlib,datetime,re,sys
out=Path(__file__).resolve().parent
name=sys.argv[1]; branch=sys.argv[2]
raw=(out/(name+'-brief.md')).read_bytes()
cmd=['codex','cloud','exec','--env','6ad1968ccfd48191988f35f28ba7b8a8','--branch',branch,raw.decode()]
p=subprocess.run(cmd,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
(out/(name+'-submit.stdout')).write_bytes(p.stdout)
(out/(name+'-submit.stderr')).write_bytes(p.stderr)
urls=re.findall(r'https://chatgpt.com/codex/tasks/(task_[A-Za-z0-9_]+)',(p.stdout+p.stderr).decode(errors='replace'))
entry={'name':name,'branch':branch,'submittedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'promptSha256':hashlib.sha256(raw).hexdigest(),'exit':p.returncode,'taskId':urls[-1] if urls else None,'modelPolicy':'Cloud environment configured model; no unverified model override'}
path=out/'dispatch.json';d=json.loads(path.read_text()) if path.exists() else {'tasks':[]};d['tasks'].append(entry);path.write_text(json.dumps(d,indent=2)+'\n')
print(json.dumps(entry))
raise SystemExit(p.returncode)
