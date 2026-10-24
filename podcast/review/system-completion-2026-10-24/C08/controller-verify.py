from pathlib import Path
import subprocess,json,hashlib,datetime,concurrent.futures
r=Path(__file__).resolve().parents[4];out=Path(__file__).resolve().parent; node='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
jobs={
'focused':[node,str(out/'controller-focused-suites.mjs'),'podcast/tools/lib/podcast-source-freeze.test.mjs','podcast/tools/lib/podcast-web-session.test.mjs','podcast/tools/run-podcast-author-job.test.mjs'],
'h1-explicit':[node,str(out/'controller-h1-source-receipt-witness.mjs'),str(r)],
'historical-original':[node,str(r/'podcast/review/system-completion-2026-10-23/cloud/C08-B1-B3-owner-approved-pi-review/historical-resume.mjs'),str(r)],
'attack':[node,str(out/'c08-b1b3-attack-matrix.mjs'),'--mode','new','--module',str(r/'podcast/tools/lib/podcast-web-session.mjs')]
}
def run(item):
 name,a=item;started=datetime.datetime.now(datetime.timezone.utc).isoformat();p=subprocess.run(a,cwd=r,env={'PATH':str(Path(node).parent)+':/usr/bin:/bin'},capture_output=True,timeout=180)
 for suffix,b in [('stdout',p.stdout),('stderr',p.stderr)]: (out/('controller-GREEN-'+name+'.'+suffix)).write_bytes(b)
 row={'name':name,'argv':a,'cwd':str(r),'started_at':started,'finished_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'exit':p.returncode,'stdout_bytes':len(p.stdout),'stdout_sha256':hashlib.sha256(p.stdout).hexdigest(),'stderr_bytes':len(p.stderr),'stderr_sha256':hashlib.sha256(p.stderr).hexdigest()}
 (out/('controller-GREEN-'+name+'.json')).write_text(json.dumps(row,indent=2)+'\n');return row
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
 rows=list(pool.map(run,jobs.items()))
print(json.dumps(rows,indent=2));raise SystemExit(0 if all(x['exit']==0 for x in rows) else 1)
