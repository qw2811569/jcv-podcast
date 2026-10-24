#!/usr/bin/env python3
"""Native status >=120s; full diff is read once, only after READY."""
import importlib.util,json,datetime as dt,hashlib,re
from pathlib import Path
out=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('native_dispatch',out/'dispatch.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
d=json.loads((out/'dispatch.json').read_text());row=d['tasks'][0]
last=row.get('controller_status_polls',[])
if last or row.get('submitted_at'):
 elapsed=(dt.datetime.now(dt.timezone.utc)-dt.datetime.fromisoformat(last[-1]['at'] if last else row['submitted_at'])).total_seconds()
 if elapsed<120:raise SystemExit(f'WAIT_STATUS_INTERVAL: {elapsed:.1f}s < 120s')
stamp=dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
r,s,e=m.capture('C11-status-only-'+stamp,['codex','cloud','status',row['task_id']])
poll={'at':m.now(),'exit':r['exit'],'stdout':s.decode(errors='replace').strip(),'record':'C11-status-only-'+stamp+'.json'}
row.setdefault('controller_status_polls',[]).append(poll)
m.write_json(out/'dispatch.json',d)
print(json.dumps(poll),flush=True)
if b'[READY]' in s and r['exit']==0:
 if row.get('ready_full_diff_read'):raise SystemExit('READY_DIFF_ALREADY_READ: preserve exact original')
 rdiff,raw,_=m.capture('C11-ready-full-diff-'+stamp,['codex','cloud','diff','--attempt','1',row['task_id']])
 diffpath=out/('C11-ready-full-diff-'+stamp+'.stdout')
 row['ready_full_diff_read']=True
 row['last_readback']={'at':m.now(),'native_status_stdout':s.decode(errors='replace').strip(),'status_exit':r['exit'],'diff_exit':rdiff['exit'],'diff_path':str(diffpath.relative_to(m.ROOT)),'diff_sha256':hashlib.sha256(raw).hexdigest(),'diff_bytes':len(raw),'diff_paths':[x[1].decode() for x in re.findall(rb'^diff --git a/(.+) b/(.+)$',raw,re.M)],'accepted':False}
 m.write_json(out/'dispatch.json',d)
 print(json.dumps(row['last_readback']),flush=True)
