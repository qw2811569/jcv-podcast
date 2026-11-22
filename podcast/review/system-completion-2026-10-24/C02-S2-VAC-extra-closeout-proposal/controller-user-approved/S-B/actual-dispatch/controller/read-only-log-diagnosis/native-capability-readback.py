#!/usr/bin/env python3
"""One bounded read-only Cloud capability pass; never diff/exec/apply or arbitrary HTTP."""
import sys
sys.dont_write_bytecode=True
import datetime,hashlib,json,os,subprocess,time
from pathlib import Path
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
Q=ROOT/'podcast/review/system-completion-2026-10-24'
CLI='/home/chenkuichen/.local/bin/codex'
OWNERS={
 'S-B':(Q/'C02-S2-VAC-extra-closeout-proposal/controller-user-approved/S-B/actual-dispatch/controller/read-only-log-diagnosis','task_e_6add1b37f55c8323851682c1351f7cae'),
 'R':(Q/'C02-S2-Core-R-native-error-recovery-proposal/R/controller/read-only-log-diagnosis','task_e_6add10c4d46483238ac6be17033d390f'),
}
def sha(b):return hashlib.sha256(b).hexdigest()
def utc():return datetime.datetime.now(datetime.timezone.utc).isoformat()
def js(v):return (json.dumps(v,ensure_ascii=False,indent=2)+'\n').encode()
def put(p,b):
 p.parent.mkdir(parents=True,exist_ok=True)
 with p.open('xb') as f:f.write(b)
def pin(p):
 b=p.read_bytes();return {'path':str(p.relative_to(ROOT)),'bytes':len(b),'sha256':sha(b)}
def capture(out,label,args):
 argv=[CLI,'cloud',*args];put(out/(label+'.argv.json'),js(argv))
 start=utc();ns=time.time_ns()
 proc=subprocess.Popen(argv,cwd=ROOT,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 put(out/(label+'.popen.json'),js({'argv':argv,'cwd':str(ROOT),'PID':proc.pid,'start_UTC':start,'start_ns':ns,'readonly_command':True}))
 stdout,stderr=proc.communicate(timeout=45)
 # No auth/header-debug flags are enabled. Standard CLI public output only.
 put(out/(label+'.stdout'),stdout);put(out/(label+'.stderr'),stderr)
 receipt={'argv':argv,'cwd':str(ROOT),'PID':proc.pid,'start_UTC':start,'start_ns':ns,
          'end_UTC':utc(),'end_ns':time.time_ns(),'exit':proc.returncode,
          'stdout':pin(out/(label+'.stdout')),'stderr':pin(out/(label+'.stderr')),
          'direct_HTTP':False,'diff_exec_apply_calls':0,'new_model_calls':0,'no_retry':True}
 put(out/(label+'.json'),js(receipt));return stdout,receipt
for owner,(out,task) in OWNERS.items():
 put(out/'readback-pass-once.json',js({'at_UTC':utc(),'owner':owner,'task_id':task,'max_native_target_readbacks':3,
                                      'no_diff_exec_apply':True,'no_retry':True}))
bdir=OWNERS['S-B'][0]
for command in [[],['status'],['list']]:
 label='help-'+(command[0] if command else 'cloud')
 capture(bdir,label,[*command,'--help'])
for owner,(out,task) in OWNERS.items():
 raw,receipt=capture(out,'target-status-once',['status',task])
 print(json.dumps({'owner':owner,'kind':'status','exit':receipt['exit'],'public_stdout':raw.decode(errors='replace')},ensure_ascii=False),flush=True)
raw,lreceipt=capture(bdir,'shared-list-once',['list','--limit','20','--json'])
payload=json.loads(raw)
rows=payload['tasks'] if isinstance(payload,dict) and 'tasks' in payload else payload
assert isinstance(rows,list)
for owner,(out,task) in OWNERS.items():
 matches=[x for x in rows if x.get('id')==task]
 association={'owner':owner,'target_task_id':task,'list_source':lreceipt,
              'matches':matches,'exact_matches':len(matches),'page_count':1,
              'native_readbacks_used_for_target':['target-status-once','shared-list-once'],
              'remaining_max':1,'no_cursor_paging_or_guessed_ID':True}
 if matches:
  association['unique_title_on_page']=sum(x.get('title')==matches[0].get('title') for x in rows)==1
  association['row_index_on_page']=rows.index(matches[0])
 put(out/'exact-task-association.json',js(association))
 print(json.dumps({'owner':owner,'kind':'native-list-association','matches':matches,'row_index':association.get('row_index_on_page'),'unique_title':association.get('unique_title_on_page')},ensure_ascii=False),flush=True)
print('NO_TUI_OR_MODEL_STARTED')
