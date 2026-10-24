#!/usr/bin/env python3
import subprocess,json,hashlib,datetime,os,sys,shlex
from pathlib import Path
ROOT=Path(__file__).resolve().parents[4]
OUT=Path(__file__).resolve().parent/'controller-verify';OUT.mkdir(exist_ok=True)
NODE=Path('/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node')
mode=sys.argv[1]
commands={
'focused':[str(NODE),'--test','--test-concurrency=1','podcast/tools/post-close-trigger.test.mjs','podcast/tools/friday-card-scope.test.mjs','podcast/tools/lib/friday-cards-retry.test.mjs'],
'native-trust':['python3','-I','-B','scripts/friday-operator/test_native_trust.py'],
'writer-skill':['python3','podcast/tools/build-desktop-writer-skill.test.py'],
'friday':[str(NODE)]+shlex.split(json.loads((ROOT/'package.json').read_text())['scripts']['test:friday-cards'])[1:],
}
argv=commands[mode];env=dict(os.environ);env['PATH']=str(NODE.parent)+':'+env['PATH']
start=datetime.datetime.now(datetime.timezone.utc).isoformat()
p=subprocess.run(argv,cwd=ROOT,env=env,capture_output=True,timeout=1500)
(OUT/(mode+'.stdout')).write_bytes(p.stdout);(OUT/(mode+'.stderr')).write_bytes(p.stderr)
r={'argv':argv,'cwd':str(ROOT),'start':start,'end':datetime.datetime.now(datetime.timezone.utc).isoformat(),'exit':p.returncode,'stdoutBytes':len(p.stdout),'stderrBytes':len(p.stderr),'stdoutSha256':hashlib.sha256(p.stdout).hexdigest(),'stderrSha256':hashlib.sha256(p.stderr).hexdigest()}
(OUT/(mode+'.json')).write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(r));print((p.stdout+p.stderr).decode(errors='replace')[-1800:])
