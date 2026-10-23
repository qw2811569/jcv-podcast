#!/usr/bin/env python3
"""Controller-only exact-base native diff recovery; never runs generated model code."""
from pathlib import Path, PurePosixPath
import datetime, hashlib, json, os, stat, subprocess, tempfile
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023')
MAIN=Path('/home/chenkuichen/app/jcv-podcast')
REL=Path('podcast/review/system-completion-2026-10-23/cloud/C10-new-money-calque-20261023')
OUT=ROOT/REL
PREP=json.loads((OUT/'preparation.json').read_text())
OWNED={r['path']:r for r in PREP['owned_files']}
# Root authorized evidence-only relocation after the original scope guard rejected.
# Keep native bytes and full diff untouched; do not install native root implementation/.
NATIVE_EVIDENCE={f'implementation/{name}':(REL/'recovery-evidence'/name).as_posix() for name in ['report.md','result.json','test.argv','test.exit','test.stderr','test.stdout']}
def sha(b):return hashlib.sha256(b).hexdigest()
def run(argv,cwd):return subprocess.run(argv,cwd=cwd,capture_output=True,check=True)
def pin(p):
 s=p.lstat(); assert stat.S_ISREG(s.st_mode),str(p)+' must be regular'
 b=p.read_bytes(); return {'bytes':len(b),'sha256':sha(b)}
DIFF=OUT/'diff-terminal.stdout'
raw=DIFF.read_bytes()
assert raw and len(raw)<=2*1024*1024,'empty or excessive native diff'
assert not (OUT/'root-recovery.json').exists(),'recovery already sealed'
num=run(['git','apply','--numstat','-z',str(DIFF)],ROOT).stdout
rows=[]
for record in num.split(b'\0'):
 if not record:continue
 a,d,p=record.split(b'\t',2);p=p.decode('utf-8');q=PurePosixPath(p)
 assert a.isdigit() and d.isdigit(),'binary or rename not authorized'
 assert not q.is_absolute() and '..' not in q.parts and str(q)==p,'unsafe path'
 assert p in OWNED or p in NATIVE_EVIDENCE,'out-of-scope native path '+p
 rows.append({'path':p,'added_lines':int(a),'deleted_lines':int(d)})
assert len({r['path'] for r in rows})==len(rows),'duplicate native paths'
assert {r['path'] for r in rows if r['path'] in OWNED}==set(OWNED),'all seven owned files must change'
for r in PREP['owned_files']:
 b=run(['git','show',PREP['base']+':'+r['path']],ROOT).stdout
 assert len(b)==r['bytes'] and sha(b)==r['sha256'],'base blob pin mismatch '+r['path']
 assert pin(ROOT/r['path'])=={k:r[k] for k in ['bytes','sha256']},'local source drift '+r['path']
TMP=Path(tempfile.mkdtemp(prefix='p3-c10-new-money-recovery-'))
for p,r in OWNED.items():
 t=TMP/p;t.parent.mkdir(parents=True,exist_ok=True)
 t.write_bytes(run(['git','show',PREP['base']+':'+p],ROOT).stdout)
run(['git','apply','--check',str(DIFF)],TMP)
applied=run(['git','apply',str(DIFF)],TMP)
after=[];evidence=[]
for row in rows:
 p=row['path']; info=pin(TMP/p); record={'path':p,**info} if p in OWNED else {'path':NATIVE_EVIDENCE[p],'native_path':p,**info}
 (after if p in OWNED else evidence).append(record)
assert sum(x['bytes'] for x in evidence)<=1048576,'Cloud evidence exceeds budget'
old=run(['git','show',PREP['base']+':podcast/decisions/owner-rulings.jsonl'],ROOT).stdout
ruling=(TMP/'podcast/decisions/owner-rulings.jsonl').read_bytes()
assert ruling.startswith(old),'ruling history changed'
extra=ruling[len(old):].decode('utf-8').splitlines()
assert len(extra)==1 and json.loads(extra[0])['id']=='R072','not exactly one R072 append'
assert json.loads(extra[0])['owner_words']==PREP['owner_words'],'owner quote differs'
assert json.loads(extra[0])['owner_words_verbatim'] is True,'quote not marked verbatim'
assert json.loads(extra[0])['date']=='2026-10-23','wrong owner-ruling date'
# §8.5 only; historical public rules outside the authorized section remain exact.
vpath='podcast/voice-profile-奎叔.md'
vbefore=run(['git','show',PREP['base']+':'+vpath],ROOT).stdout.decode('utf-8')
vafter=(TMP/vpath).read_text()
def voice_bounds(s):
 start=s.index('## 8.5 '); end=s.index('\n## ',start+1)
 return s[:start],s[end:]
assert voice_bounds(vbefore)==voice_bounds(vafter),'voice-profile change outside section 8.5'
hpath='podcast/tools/lib/public-style-rules.mjs'
hbefore=run(['git','show',PREP['base']+':'+hpath],ROOT).stdout.decode('utf-8')
hafter=(TMP/hpath).read_text()
def old_money_cost(s):
 start=s.index('export function findMoneyCostCalque('); end=s.index('\n}',start)+2
 return s[start:end]
assert old_money_cost(hbefore)==old_money_cost(hafter),'R069 helper changed'
# Last simultaneous check before writing; no reset, no Git index changes.
for p,r in OWNED.items():
 assert pin(ROOT/p)=={k:r[k] for k in ['bytes','sha256']},'local drift before apply '+p
for r in evidence:
 p=ROOT/r['path'];assert not p.exists(),'existing evidence conflict '+r['path']
for p in OWNED:
 t=ROOT/p;b=(TMP/p).read_bytes(); temp=t.with_name(t.name+'.c10-native-recovery-tmp')
 with temp.open('xb') as f:f.write(b)
 temp.chmod(stat.S_IMODE(t.stat().st_mode))
 os.replace(temp,t)
for r in evidence:
 p=ROOT/r['path'];p.parent.mkdir(parents=True,exist_ok=True)
 with p.open('xb') as f:f.write((TMP/r['native_path']).read_bytes())
rec={'schema':'bounded-native-exact-recovery/v1','status':'RECOVERED_WITH_EVIDENCE_PATH_DEVIATION_APPLIED_NOT_ACCEPTED','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'native_task_id':json.loads((OUT/'submit.json').read_text())['task_id'],'base':PREP['base'],'native_diff':{'bytes':len(raw),'sha256':sha(raw)},'reconstruction_dir':str(TMP),'reconstruction_argv':['git apply --check <native diff>','git apply <native diff>'],'reconstruction_apply_stderr':applied.stderr.decode('utf-8'),'owned_before':PREP['owned_files'],'owned_after':after,'new_evidence':evidence,'new_evidence_total_bytes':sum(x['bytes'] for x in evidence),'ruling_history_prefix_unchanged':True,'owner_words_exact':True,'source_acceptance':False,'evidence_path_deviation':True,'evidence_relocation_authority':'root 2026-10-23 routine reversible recovery decision; full native diff and original failing guard preserved','native_root_implementation_installed':False,'git_staged':False,'git_committed':False,'live_or_formal_acceptance':False}
(OUT/'root-recovery.json').write_text(json.dumps(rec,ensure_ascii=False,indent=2)+'\n')
for r in evidence:
 p=MAIN/r['path'];p.parent.mkdir(parents=True,exist_ok=True)
 if p.exists():assert p.read_bytes()==(ROOT/r['path']).read_bytes(),'main evidence differs'
 else:p.write_bytes((ROOT/r['path']).read_bytes())
(MAIN/REL/'root-recovery.json').write_bytes((OUT/'root-recovery.json').read_bytes())
print(json.dumps({'status':rec['status'],'native_task_id':rec['native_task_id'],'owned_after':after,'evidence_files':len(evidence),'evidence_bytes':rec['new_evidence_total_bytes'],'native_diff_sha256':sha(raw)},ensure_ascii=False,indent=2))
