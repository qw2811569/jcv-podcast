from pathlib import Path
import hashlib,json,re,subprocess,sys
r=Path(__file__).resolve().parents[4]; out=Path(__file__).resolve().parent
assert (r/'podcast/tools').is_dir(),r
allowed={'podcast/tools/check-card-source-alignment.test.mjs'}
prefix='podcast/review/system-completion-2026-10-24/C11-Pixel-R4/'
d=json.loads((out/'dispatch.json').read_text()); row=d['tasks'][0]; read=row['last_readback']
assert '[READY]' in read['native_status_stdout'],read
assert read['status_exit']==0 and read['diff_exit']==0,read
raw=(r/read['diff_path']).read_bytes();assert raw and hashlib.sha256(raw).hexdigest()==read['diff_sha256']
blocks=re.split(rb'(?=^diff --git )',raw,flags=re.M); records=[]
for block in blocks:
 if not block.strip():continue
 m=re.match(rb'diff --git a/([^\n]+) b/([^\n]+)\n',block);assert m,block[:100]
 a,b=[x.decode() for x in m.groups()];assert a==b and '..' not in Path(b).parts and not Path(b).is_absolute(),b
 assert b in allowed or b.startswith(prefix+'author/'),b
 assert not re.search(rb'^(?:deleted file mode|rename from|rename to|copy from|copy to|GIT binary patch|new file mode (?:120000|160000))',block,re.M),('forbidden mutation',b)
 assert not b.startswith(prefix+'reference/') and b not in {prefix+'reference-pins.json',prefix+'work-order.md',prefix+'C08-prompt.md'},b
 im=re.search(rb'^index ([0-9a-f]+)\.\.([0-9a-f]+)',block,re.M);assert im,b
 before,after=[x.decode() for x in im.groups()]; p=r/b
 if p.exists():
  actual=subprocess.check_output(['git','hash-object',str(p)],cwd=r,text=True).strip();assert actual.startswith(before),(b,'before',actual,before)
 else:assert set(before)=={'0'},(b,before)
 records.append({'path':b,'native_before':before,'native_after':after})
assert {x['path'] for x in records if x['path'] in allowed}==allowed,'must change exact single test path'
subprocess.run(['git','apply','--check','-'],input=raw,cwd=r,check=True)
(out/'native-full.diff').write_bytes(raw)
subprocess.run(['git','apply','-'],input=raw,cwd=r,check=True)
for x in records:
 p=r/x['path']; b=p.read_bytes(); actual=subprocess.check_output(['git','hash-object',str(p)],cwd=r,text=True).strip(); assert actual.startswith(x['native_after']),(x['path'],actual,x['native_after'])
 x.update(bytes=len(b),sha256=hashlib.sha256(b).hexdigest(),git_blob=actual)
receipt={'state':'RECOVERED_NOT_ACCEPTED','task_id':row['task_id'],'seed_head':row['source_head'],'candidate_root':str(r),'diff_bytes':len(raw),'diff_sha256':hashlib.sha256(raw).hexdigest(),'all_native_before_after_blobs_exact':True,'paths':records}
(out/'controller-native-verification.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt,indent=2))
