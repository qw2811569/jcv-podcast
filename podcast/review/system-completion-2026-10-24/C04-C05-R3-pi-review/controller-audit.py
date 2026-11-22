import pathlib,json,gzip,hashlib,re
O=pathlib.Path(__file__).parent;R=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-20261024/podcast/review/system-completion-2026-10-24/C04-C05-R3');C=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r3-review-20261024')
d=json.loads((R/'controller-focused.json').read_text());streams={}
assert d['exit']==0 and d['invocations']==1 and d['node']=='v24.13.1'and d['cwd']==str(C)
assert d['before']==d['after']
for p,pin in d['before'].items():
 b=(C/p).read_bytes();assert {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}==pin,p
for name,row in d['streams'].items():
 b=gzip.decompress((R/row['artifact']).read_bytes());assert len(b)==row['raw_bytes']and hashlib.sha256(b).hexdigest()==row['raw_sha256']
 streams[name]={'artifact':str(R/row['artifact']),'raw_bytes':len(b),'raw_sha256':hashlib.sha256(b).hexdigest(),'footer':b.decode().splitlines()[-10:]}
 if name=='stdout':
  text=b.decode();counts={key:int(re.search(r'(?m)^[#ℹ] '+key+r' (\d+)\s*$',text).group(1))for key in ['tests','pass','fail','cancelled','skipped','todo']}
assert counts==d['counts']=={'tests':442,'pass':442,'fail':0,'cancelled':0,'skipped':0,'todo':0}
files=[a for a in d['argv']if a.endswith('.test.mjs')];assert len(files)==len(set(files))==10
out={'completed':True,'not_rerun':True,'receipt':str(R/'controller-focused.json'),'node':d['node'],'argv':d['argv'],'exit':d['exit'],'counts':counts,'seconds':d['seconds'],'unique_test_files':10,'streams':streams,'source_test_package_lock_pins_before_after_current_exact':True,'pins':d['before']}
(O/'controller-focused-readback.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n');print(json.dumps({k:v for k,v in out.items()if k not in ['pins','argv']},ensure_ascii=False,indent=2))
