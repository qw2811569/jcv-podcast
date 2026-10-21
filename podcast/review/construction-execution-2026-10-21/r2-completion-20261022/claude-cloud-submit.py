from pathlib import Path
import subprocess,datetime,json,re,time,hashlib
out=Path(__file__).resolve().parent
brief=(out/'claude-cloud-brief.md').read_text()
cmd=['/home/chenkuichen/.local/bin/claude','--model','opus','--cloud',brief]
start=datetime.datetime.now(datetime.timezone.utc).isoformat()
try:
 cp=subprocess.run(cmd,cwd='/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022',stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=55)
 raw=cp.stdout;code=cp.returncode;timeout=False
except subprocess.TimeoutExpired as exc:
 raw=exc.stdout or b'';code=None;timeout=True
red=subprocess.run(['bash','/home/chenkuichen/app/test/scripts/redact-secrets-stream.sh'],input=raw,stdout=subprocess.PIPE,check=True).stdout
(out/'claude-cloud-submit.log').write_bytes(red)
text=red.decode(errors='replace')
urls=re.findall(r'https://claude.ai/code/[^\s\x1b<>]+',text)
ids=re.findall(r'(?:session_|cse_)[A-Za-z0-9_-]+',text)
record={'startedAt':start,'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'cliVersion':subprocess.check_output(['/home/chenkuichen/.local/bin/claude','--version'],text=True).strip(),'branch':'p3/b3-r2-completion-20261022','sourceHead':'0836a17a5b20cb32dbcb2854761250a9cbadf4e8','mode':'official --cloud; no local inference or remote-control','modelRequested':'opus','exit':code,'clientTimeout':timeout,'sessionIds':list(dict.fromkeys(ids)),'urls':urls,'briefSha256':hashlib.sha256(brief.encode()).hexdigest()}
(out/'claude-cloud-dispatch.json').write_text(json.dumps(record,indent=2)+'\n')
print(json.dumps(record));print(text[-4000:])
