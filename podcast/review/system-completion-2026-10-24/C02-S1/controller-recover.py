#!/usr/bin/env python3
"""Recover exact native CLI diff to a fresh owned review tree, fail closed on scope."""
from pathlib import Path,PurePosixPath
import hashlib,json,re,subprocess,sys
OUT=Path(__file__).resolve().parent
ROOT=OUT.parents[3]
SEED='7201e60993a57175508bfe77f4089238e97bde1e'
TASK='task_e_6adc0bb2696c8323b6fbf2bf34a1f8bd'
CANDIDATE=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-fresh-s1-review-20261024')
BRANCH='p3/calendar-fresh-s1-review-20261024'
SCOPE='podcast/review/system-completion-2026-10-24/C02-S1/'
SOURCE=set(json.loads((OUT/'allowlist.json').read_text())['paths'])
DIFF=OUT/'native-full.diff'
raw=DIFF.read_bytes()
if not raw.startswith(b'diff --git '):raise SystemExit('NATIVE_DIFF_NOT_PATCH')
headers=list(re.finditer(rb'^diff --git a/(.+) b/(.+)$',raw,re.M))
rows=[]
def git(*args,cwd=ROOT):return subprocess.check_output(['git',*args],cwd=cwd)
for i,m in enumerate(headers):
 a,b=(p.decode() for p in m.groups());p=PurePosixPath(b)
 if a!=b or p.is_absolute() or '..' in p.parts:raise SystemExit('UNSAFE_NATIVE_PATH '+b)
 chunk=raw[m.start():(headers[i+1].start() if i+1<len(headers) else len(raw))]
 if b not in SOURCE:
  if not b.startswith(SCOPE) or b.startswith(SCOPE+'reference/') or b in {SCOPE+'reference-manifest.json',SCOPE+'work-order.md',SCOPE+'calendar-fresh-s1-prompt.md',SCOPE+'dispatch.py'}:raise SystemExit('NATIVE_PATH_OUTSIDE_OWN_SCOPE '+b)
  if subprocess.run(['git','cat-file','-e',f'{SEED}:{b}'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:raise SystemExit('NATIVE_MUTATES_IMMUTABLE_EVIDENCE '+b)
 if re.search(rb'^(new file mode|new mode) (?!100644)',chunk,re.M):raise SystemExit('UNEXPECTED_NATIVE_MODE '+b)
 if b.startswith(SCOPE) and (b.startswith(SCOPE+'tmp/') or b.startswith(SCOPE+'node_modules/')):raise SystemExit('NATIVE_TEMP_OR_DEPS_IN_DIFF '+b)
 if b in SOURCE and b'+++ /dev/null' in chunk:raise SystemExit('NATIVE_SOURCE_DELETE '+b)
 idx=re.search(rb'^index ([0-9a-f]+)\.\.([0-9a-f]+)',chunk,re.M)
 if idx:
  old,new=(v.decode() for v in idx.groups())
  if set(old)!={'0'}:
   actual=git('rev-parse',f'{SEED}:{b}').decode().strip()
   if not actual.startswith(old):raise SystemExit('NATIVE_OLD_BLOB_NOT_SEED '+b)
 else: old=new=None
 rows.append({'path':b,'old_blob':old,'new_blob':new,'kind':'source_test' if b in SOURCE else 'author_evidence'})
if '--finish-metadata' in sys.argv:
 if not CANDIDATE.exists() or git('rev-parse','HEAD',cwd=CANDIDATE).decode().strip()!=SEED:raise SystemExit('RESUME_CANDIDATE_IDENTITY_MISMATCH')
else:
 if CANDIDATE.exists():raise SystemExit('EXISTING_CANDIDATE_PRESERVED')
 subprocess.run(['git','worktree','add','-b',BRANCH,str(CANDIDATE),SEED],cwd=ROOT,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 subprocess.run(['git','apply','--check',str(DIFF)],cwd=CANDIDATE,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 subprocess.run(['git','apply',str(DIFF)],cwd=CANDIDATE,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
for row in rows:
 file=CANDIDATE/row['path']
 if file.is_symlink():raise SystemExit('NATIVE_SYMLINK '+row['path'])
 data=file.read_bytes();actual=subprocess.check_output(['git','hash-object','--stdin'],cwd=CANDIDATE,input=data)
 row.update(bytes=len(data),sha256=hashlib.sha256(data).hexdigest(),actual_blob=actual.decode().strip())
 if row['new_blob'] and not row['actual_blob'].startswith(row['new_blob']):raise SystemExit('NATIVE_NEW_BLOB_MISMATCH '+row['path'])
pins=[]
for p in sorted(SOURCE):
 if not (CANDIDATE/p).exists():
  pins.append({'path':p,'exists':False});continue
 b=(CANDIDATE/p).read_bytes();pins.append({'path':p,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()})
manifest={'schema':'c02-s1-native-review-candidate/v1','state':'RECOVERED_NOT_ACCEPTED','candidate_root':str(CANDIDATE),'candidate_branch':BRANCH,'seed':SEED,'native_task':TASK,'native_diff_bytes':len(raw),'native_diff_sha256':hashlib.sha256(raw).hexdigest(),'rows':rows,'source_test_pins':pins,'all_native_old_blobs_match_seed':True,'all_native_new_blobs_match_candidate':True,'source_changed_paths':[r['path'] for r in rows if r['kind']=='source_test'],'author_evidence_bytes':sum(r['bytes'] for r in rows if r['kind']=='author_evidence'),'controller_is_author':False,'accepted':False,'formal':False}
(OUT/'review-candidate.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:manifest[k] for k in ['state','candidate_root','native_diff_bytes','native_diff_sha256','source_changed_paths','author_evidence_bytes']},ensure_ascii=False))
