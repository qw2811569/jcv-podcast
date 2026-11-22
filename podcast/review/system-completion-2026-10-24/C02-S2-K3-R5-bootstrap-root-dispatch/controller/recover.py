import pathlib,subprocess,json,hashlib,re,datetime
ROOT=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');WT=pathlib.Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-calendar-child-k3-20261024');P='podcast/review/system-completion-2026-10-24/';D=P+'C02-S2-K3-R5-bootstrap-root-dispatch/';O=ROOT/D/'controller';A=P+'C02-S2-K3-R5-bootstrap-source/'
def git(*a):return subprocess.check_output(['git',*a],cwd=WT)
def sha(b):return hashlib.sha256(b).hexdigest()
def dump(n,x):(O/n).write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def capture(n,args):
 p=subprocess.run(args,cwd=WT,capture_output=True);(O/(n+'.stdout')).write_bytes(p.stdout);(O/(n+'.stderr')).write_bytes(p.stderr);dump(n+'.json',{'argv':args,'exit':p.returncode,'at':datetime.datetime.now(datetime.timezone.utc).isoformat()});assert p.returncode==0
seed='1e49669171d37363134aa791ba254d9f03fb34f3';assert git('rev-parse','HEAD').decode().strip()==seed
assert not git('diff','--name-only').strip() and not git('diff','--cached','--name-only').strip()
b=(O/'native-full.diff').read_bytes();assert len(b)==59120 and sha(b)=='98f727331f4ede98f85e940bf6b03ef03f314802ac52f3287e0dd8b78b8a052b'
chunks=re.split(rb'(?=^diff --git )',b,flags=re.M);rows=[]
for c in chunks:
 if not c.strip():continue
 m=re.match(rb'diff --git a/(\S+) b/(\S+)\n',c);assert m and m[1]==m[2];path=m[1].decode();assert path== 'podcast/tools/lib/run-child.test.mjs' or path.startswith(A)
 blob=re.search(rb'^index [0-9a-f]+\.\.([0-9a-f]{40})(?: 100644)?$',c,re.M);assert blob,(path,'missingfullblob');assert b'new file mode 120000' not in c
 rows.append({'path':path,'git_blob':blob[1].decode()})
assert len(rows)==18 and len(set(x['path'] for x in rows))==18
capture('native-apply-check',['git','apply','--check',str(O/'native-full.diff')]);capture('native-apply',['git','apply','--index',str(O/'native-full.diff')])
source='podcast/tools/lib/run-child.test.mjs';new=(WT/source).read_bytes();old=git('show',seed+':'+source);prefix=old[:811];suffix=old[3782:];assert new.startswith(prefix) and new.endswith(suffix)
newend=len(new)-len(suffix);assert new[811:newend].startswith(b'import ctypes');helper=(WT/'podcast/tools/lib/run-child.mjs').read_bytes();assert sha(helper)=='a129d15f9fb8945a3aa3f0f401cd139e85398498d4c8c8f6b315f25914755000';assert helper==git('show',seed+':podcast/tools/lib/run-child.mjs')
for f in rows:
 data=(WT/f['path']).read_bytes();assert git('show',':'+f['path'])==data;assert git('hash-object',f['path']).decode().strip()==f['git_blob'];f.update(bytes=len(data),sha256=sha(data),index_exact=True)
 raw=O/'author/raw'/f['path'];raw.parent.mkdir(parents=True,exist_ok=True);assert not raw.exists();raw.write_bytes(data)
assert git('diff','--cached','--name-only').decode().splitlines()==sorted(x['path'] for x in rows)
manifest=json.loads((WT/(A+'manifest.json')).read_bytes());dump('author-manifest-original-shape.json',manifest)
for name,args in [('r5-string-only.diff',['git','diff','--cached','--full-index',seed,'--',source]),('combined-source-vs84.diff',['git','diff','--cached','--full-index','84ee22d780edcc1f1f0a15dc93d5d7c6d4645458','--','podcast/tools/lib/run-child.mjs',source])]:
 d=git(*args[1:]);(O/name).write_bytes(d)
 forig=WT/(A+('r5-single-string.diff' if name.startswith('r5') else 'combined-source-vs-84ee.diff'));capture(name+'.reversecheck',['git','apply','--reverse','--check',str(forig)])
regions=[{'name':'prefix','offset':0,'bytes':811,'sha256':sha(prefix)},{'name':'suffix','offset':newend,'bytes':len(suffix),'sha256':sha(suffix)},{'name':'testbody','offset':len(new)-19500,'bytes':19500,'sha256':sha(new[-19500:])}]
result={'task':'task_e_6adc6a0d111c83238ae1d005ff626925','seed':seed,'candidate_tree':git('write-tree').decode().strip(),'native_diff':{'bytes':len(b),'sha256':sha(b)},'helper_readonly_exact':True,'prefix_suffix_body_exact':True,'new_python_span':[811,newend],'readonly_regions':regions,'source_accepted':False,'controller_direct_run':False,'controller_authored_product':False,'files':rows};dump('candidate-recovery.json',result)
print(json.dumps({k:v for k,v in result.items() if k!='files'},indent=2));print('18native blobs recovered exact; no controller execution')
