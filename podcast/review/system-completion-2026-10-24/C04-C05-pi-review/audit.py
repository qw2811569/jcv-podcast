import pathlib,subprocess,json,hashlib,re,sys
O=pathlib.Path(__file__).parent
P=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r2-20261024/podcast/review/system-completion-2026-10-24/C04-C05/review-package.json')
p=json.loads(P.read_text());C=pathlib.Path(p['candidate_root']);A=C/'podcast/review/system-completion-2026-10-24/C04-C05'
def git(*args):return subprocess.check_output(['git','--no-optional-locks','-C',str(C),*args])
def pin(f):
 b=f.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
raw=pathlib.Path(p['native_diff']).read_bytes();blocks=re.split(rb'(?m)^diff --git ',raw)[1:];rows=[]
for block in blocks:
 name=block.splitlines()[0].decode().split(' b/')[1];old,new=re.search(rb'(?m)^index ([0-9a-f]+)\.\.([0-9a-f]+)',block).groups();b=(C/name).read_bytes()
 actual=hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest();old=old.decode();new=new.decode()
 base=git('ls-tree',p['seed'],'--',name).decode().strip();base=base.split()[2] if base else '0'*40
 rows.append({'path':name,'native_old':old,'seed_blob':base,'native_new':new,'actual_blob':actual,'old_matches':base==old,'new_matches':actual==new,**pin(C/name)})
refs=json.loads(pathlib.Path(p['reference_manifest']).read_text())['files'];refrows=[{'path':r['path'],'match':pin(A/r['path'])=={'bytes':r['bytes'],'sha256':r['sha256']}}for r in refs]
files={r['path']:pin(C/r['path'])for r in p['source_test_pins']}
allpaths=git('diff','--name-only',p['seed'],p['source_seal']).decode().splitlines()
author=[]
for f in sorted(A.glob('*')):
 if f.is_file():
  b=f.read_bytes();r={'path':f.name,**pin(f)}
  if f.suffix=='.stdout':
   s=b.decode();r['counts']=dict(re.findall(r'(?m)^# (tests|pass|fail|skipped) (\d+)$',s));r['negative_lines']=[l for l in s.splitlines()if '"status":"FAIL"'in l or l.startswith('not ok')]
  author.append(r)
d={'head':git('rev-parse','HEAD').decode().strip(),'status':git('status','--porcelain=v1').decode(),'source_pins':files,'package_pins_match':all(files[r['path']]=={'bytes':r['bytes'],'sha256':r['sha256']}for r in p['source_test_pins']),'native_bytes':len(raw),'native_sha256':hashlib.sha256(raw).hexdigest(),'native_rows':rows,'all_26_old_new_match':len(rows)==26 and all(r['old_matches']and r['new_matches']for r in rows),'exact_seal_paths_match':sorted(allpaths)==sorted(r['path']for r in rows),'references':refrows,'all_reference_pins_match':all(r['match']for r in refrows),'author_readback':author,'inputs':{str(f):pin(f)for f in [P,pathlib.Path(p['spec']),pathlib.Path(p['reference_manifest']),pathlib.Path(p['exact_native_provenance'])]}}
assert d['head']==p['source_seal'] and d['package_pins_match'] and d['all_26_old_new_match'] and d['exact_seal_paths_match'] and d['all_reference_pins_match']
(O/(sys.argv[1]+'.json')).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:d[k]for k in ['head','status','package_pins_match','all_26_old_new_match','exact_seal_paths_match','all_reference_pins_match']},indent=2))
