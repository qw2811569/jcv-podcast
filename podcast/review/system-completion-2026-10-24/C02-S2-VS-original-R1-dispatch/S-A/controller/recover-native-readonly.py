#!/usr/bin/env python3
"""Pure byte recovery of the one native full diff, to controller only; no apply."""
from pathlib import Path
import datetime,hashlib,json,re,subprocess
OUT=Path(__file__).resolve().parent
ROOT=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024')
RELEASE=json.loads((OUT.parent/'root-submit-release.json').read_text())
SEED=RELEASE['seed'];ALLOWED=set(RELEASE['owned_paths']);PREFIX=RELEASE['evidence_prefix']
sha=lambda b:hashlib.sha256(b).hexdigest()
blob=lambda b:hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
def git(*a):return subprocess.check_output(['git','-C',str(ROOT),*a])
def save(n,v):
 with (OUT/n).open('x') as f:json.dump(v,f,ensure_ascii=False,indent=2);f.write('\n')
def decode(original,section):
 source=original.splitlines(keepends=True);patch=section.splitlines(keepends=True);out=[];pos=0;active=False
 for i,line in enumerate(patch):
  m=re.match(rb'^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@',line)
  if m:
   start=max(int(m[1])-1,0);assert start>=pos;out.extend(source[pos:start]);pos=start;active=True
  elif active and line[:1] in (b' ',b'-',b'+'):
   content=line[1:]
   if i+1<len(patch) and patch[i+1].startswith(b'\\ No newline'):
    assert content.endswith(b'\n');content=content[:-1]
   if line.startswith(b' '):assert source[pos]==content;out.append(content);pos+=1
   elif line.startswith(b'-'):assert source[pos]==content;pos+=1
   else:out.append(content)
 out.extend(source[pos:]);return b''.join(out)
def main():
 assert not (OUT/'native-recovery.json').exists(),'Already recovered; preserve originals'
 receipt=json.loads((OUT/'s-a-native-full.json').read_text());raw=(OUT/'s-a-native-full.diff').read_bytes();assert len(raw)==receipt['stdout_bytes'] and sha(raw)==receipt['stdout_sha256']
 assert receipt['exit']==0,'Full failed once: preserve raw, no retry'
 idx=Path(git('rev-parse','--git-path','index').decode().strip());idx=idx if idx.is_absolute() else ROOT/idx;before={'HEAD':git('rev-parse','HEAD').decode().strip(),'index_sha256':sha(idx.read_bytes())}
 sections=re.split(rb'(?m)^diff --git ',raw)[1:];proposed={};changes=[];errors=[]
 for section in sections:
  first=section.splitlines()[0];m=re.fullmatch(rb'a/(.+) b/(.+)',first);assert m and m[1]==m[2],'Unexpected quoted/path-changing header; raw preserved'
  path=m[2].decode();assert not path.startswith('/') and not any(v in ('..','.git') for v in path.split('/')) and path not in proposed
  index=re.search(rb'(?m)^index ([a-f0-9]{40})\.\.([a-f0-9]{40})',section);assert index and index[2]!=b'0'*40
  assert b'GIT binary patch' not in section and not re.search(rb'(?m)^(rename from|rename to|copy from|copy to|deleted file mode|old mode|new mode)',section)
  old=b'' if index[1]==b'0'*40 else git('show',f'{SEED}:{path}');assert not old or blob(old)==index[1].decode();new=decode(old,section);assert blob(new)==index[2].decode(),path;proposed[path]=new
  own=path in ALLOWED;evidence=path.startswith(PREFIX)
  if not own and not evidence:errors.append({'path':path,'reason':'outside released owner/evidence scope; quarantined only'})
  changes.append({'path':path,'old_blob':index[1].decode(),'native_new_blob':index[2].decode(),'bytes':len(new),'sha256':sha(new),'owned':own,'evidence':evidence})
 assert not (OUT/'candidate').exists() and not (OUT/'evidence').exists()
 for path,b in proposed.items():
  dest=OUT/'evidence'/path[len(PREFIX):] if path.startswith(PREFIX) else OUT/'candidate'/path;dest.parent.mkdir(parents=True,exist_ok=True)
  with dest.open('xb') as f:f.write(b)
  assert dest.read_bytes()==b
 complete=[]
 if sections:
  for path in RELEASE['owned_paths']:
   data=proposed.get(path)
   if data is None:
    data=git('show',f'{SEED}:{path}');dest=OUT/'candidate'/path;dest.parent.mkdir(parents=True,exist_ok=True)
    with dest.open('xb') as f:f.write(data)
   executed=proposed.get(PREFIX+'executed/'+path)
   complete.append({'path':path,'bytes':len(data),'sha256':sha(data),'git_blob':blob(data),'origin':'native_changed' if path in proposed else 'unchanged_seed_reference','executed_present':executed is not None,'executed_exact':executed==data if executed is not None else None})
 else:errors.append({'reason':'EMPTY_NATIVE_SOURCE_DIFF; preserve and stop; no resubmit'})
 after={'HEAD':git('rev-parse','HEAD').decode().strip(),'index_sha256':sha(idx.read_bytes())};assert before==after
 result={'schema':'SA-R1-native-pure-byte-recovery/v1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'task_id':receipt['task_id'],'seed':SEED,'full_bytes':len(raw),'full_sha256':sha(raw),'full_reads':1,'sections':len(sections),'changes':changes,'unexpected':errors,'all_native40_blobs_exact':True,'owned_complete':complete,'before':before,'after':after,'Root_HEAD_index_preserved':True,'controller_tests':0,'product_apply':0,'source_accepted':False}
 save('native-recovery.json',result)
 print(json.dumps({'sections':len(sections),'owned_native_changes':sum(r['owned'] for r in changes),'evidence_files':sum(r['evidence'] for r in changes),'unexpected':errors,'all_native_blobs_exact':True,'owned_executed_same':all(r['executed_exact'] for r in complete) if complete else False,'product_apply':0,'controller_tests':0}),flush=True)
if __name__=='__main__':main()
