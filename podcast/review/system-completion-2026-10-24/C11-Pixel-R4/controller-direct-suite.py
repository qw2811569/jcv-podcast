#!/usr/bin/env python3
"""One complete controller run of both candidate direct tests; preserve every exit."""
from pathlib import Path
import hashlib,json,subprocess,datetime as dt
out=Path(__file__).resolve().parent;r=out.parents[3]
assert (out/'controller-native-verification.json').exists(),'recover native candidate first'
assert not (out/'controller-direct-suite.json').exists(),'original run preserved; no automatic repeat'
node='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
argv=[node,'--test','podcast/tools/lib/png-rgba-decoder.test.mjs','podcast/tools/check-card-source-alignment.test.mjs']
files=['podcast/tools/lib/png-rgba-decoder.mjs','podcast/tools/lib/png-rgba-decoder.test.mjs','podcast/tools/check-card-source-alignment.mjs','podcast/tools/check-card-source-alignment.test.mjs']
def pins():return {p:hashlib.sha256((r/p).read_bytes()).hexdigest() for p in files}
before=pins();start=dt.datetime.now(dt.timezone.utc).isoformat()
with (out/'controller-direct-suite.stdout').open('wb') as so,(out/'controller-direct-suite.stderr').open('wb') as se:
 proc=subprocess.run(argv,cwd=r,stdout=so,stderr=se)
after=pins()
rec={'started_at':start,'finished_at':dt.datetime.now(dt.timezone.utc).isoformat(),'argv':argv,'cwd':str(r),'node_version':subprocess.check_output([node,'--version'],text=True).strip(),'exit':proc.returncode,'source_before':before,'source_after':after,'source_unchanged':before==after,'stdout_sha256':hashlib.sha256((out/'controller-direct-suite.stdout').read_bytes()).hexdigest(),'stderr_sha256':hashlib.sha256((out/'controller-direct-suite.stderr').read_bytes()).hexdigest()}
(out/'controller-direct-suite.json').write_text(json.dumps(rec,indent=2)+'\n');print(json.dumps(rec,indent=2))
