from pathlib import Path
import subprocess,json,hashlib,time
root=Path.cwd();out=(root/'podcast/review/system-completion-2026-10-24/C02-remaining-readonly').resolve();node='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
argv=[node,str(out/'counterexamples.mjs')];start=time.time();r=subprocess.run(argv,cwd=root,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
for name,data in [('stdout',r.stdout),('stderr',r.stderr)]: (out/f'counterexamples.{name}').write_bytes(data)
meta={'argv':argv,'cwd':str(root),'exit':r.returncode,'seconds':time.time()-start,'node':subprocess.check_output([node,'--version'],text=True).strip(),'streams':{n:{'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()} for n,b in [('stdout',r.stdout),('stderr',r.stderr)]},'driver_sha256':hashlib.sha256((out/'counterexamples.mjs').read_bytes()).hexdigest(),'purpose':'necessary exact native-exit recapture after run-2 metadata wrapper path error; product driver/assertions unchanged','prior_raw':['setup-1.*','run-2.*','run-2-controller-error.txt']}
(out/'counterexamples.json').write_text(json.dumps(meta,indent=2)+'\n')
print(json.dumps(meta));print(r.stdout.decode());print(r.stderr.decode())
