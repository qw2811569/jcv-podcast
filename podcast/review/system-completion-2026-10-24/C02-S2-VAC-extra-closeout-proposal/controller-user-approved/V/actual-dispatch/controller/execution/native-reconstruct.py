from pathlib import Path,PurePosixPath
import sys,importlib.util,re,json,hashlib,subprocess,os,base64,zlib,datetime
sys.dont_write_bytecode=True
R=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');Q=R/'podcast/review/system-completion-2026-10-24';C=Q/'C02-S2-VAC-extra-closeout-proposal/controller-user-approved/V/actual-dispatch/controller/execution'
sp=importlib.util.spec_from_file_location('nativecollector',C/'native-status-full-controller.py');ctl=importlib.util.module_from_spec(sp);sp.loader.exec_module(ctl)
sp=importlib.util.spec_from_file_location('unifieddecoder',Q/'C02-S2-VS-original-R1-dispatch/V/controller/current-execution/controller/native-readback.py');dec=importlib.util.module_from_spec(sp);sp.loader.exec_module(dec)
ENV=dict(os.environ,GIT_OPTIONAL_LOCKS='0');proposal=json.loads((Q/'C02-S2-VAC-extra-closeout-proposal/input-pins.json').read_text())
def sha(b):return hashlib.sha256(b).hexdigest()
def oid(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
def pin(p):
 b=p.read_bytes();return {'path':str(p.relative_to(R)),'bytes':len(b),'sha256':sha(b)}
def dump(p,d):
 with p.open('x') as f:json.dump(d,f,ensure_ascii=False,indent=2)
def binary_literal(section):
 ls=section.split(b'GIT binary patch\n',1)[1].splitlines();m=re.fullmatch(rb'literal (\d+)',ls[0]);assert m,ls[0];parts=[]
 for line in ls[1:]:
  if not line:break
  k=line[0];n=k-65+1 if 65<=k<=90 else k-97+27 if 97<=k<=122 else -1;assert 1<=n<=52;parts.append(base64.b85decode(line[1:])[:n])
 raw=zlib.decompress(b''.join(parts));assert len(raw)==int(m[1]);return raw
def scope(name,t):
 if name=='CoreRecovery':
  return {'podcast/tools/lib/calendar-source-binding.mjs':'OWNED_PRODUCTION','podcast/tools/lib/calendar-source-binding.test.mjs':'OWNED_TEST','podcast/tools/calendar-source-binding-fence.integration.test.mjs':'OWNED_TEST'},[str((Q/'C02-S2-K2-core-proof-final-source/proof.mjs').relative_to(R))],str((t['owner']/'controller/execution').relative_to(R))+'/'
 if name=='RRecovery':
  d=json.loads((Q/'C02-S2-remaining-source-dispatch/R/preparation.json').read_text());return {**{p:'OWNED_PRODUCTION' for p in d['production_allowlist']},**{p:'OWNED_TEST' for p in d['selected_test_allowlist']}},[],str((t['owner']/'controller/execution').relative_to(R))+'/'
 d=proposal['owners'][name];pre=json.loads((t['owner'].parent/'preparation.json').read_text())
 return {**{p:'OWNED_PRODUCTION' for p in d['product_paths']},**{p:'OWNED_TEST' for p in d['test_paths']}},[],pre['new_author_raw_prefix']
def reconstruct(name):
 t,e=ctl.setup(name);meta=json.loads((e/'native-full.json').read_text());raw=(R/meta['stdout_path']).read_bytes();assert sha(raw)==meta['stdout_sha256'] and meta['exit']==0
 owned,proof,prefix=scope(name,t);sections=[b'diff --git '+x for x in re.split(rb'(?m)^diff --git ',raw)[1:]];parts=[]
 for sec in sections:
  path=dec.destination(sec);pp=PurePosixPath(path);assert not pp.is_absolute() and '..' not in pp.parts;m=re.search(rb'(?m)^index ([0-9a-f]{40})\.\.([0-9a-f]{40})(?: |$)',sec);assert m,path;parts.append((path,m[1].decode(),m[2].decode(),sec))
 paths=list(dict.fromkeys(list(owned)+proof+[x[0] for x in parts]));specs=[t['seed']+':'+x for x in paths];p=subprocess.run(['git','cat-file','--batch'],cwd=R,env=ENV,input=('\n'.join(specs)+'\n').encode(),capture_output=True);assert p.returncode==0
 at=0;blobs={};basepins={}
 for path in paths:
  end=p.stdout.index(b'\n',at);h=p.stdout[at:end].decode();at=end+1
  if h.endswith(' missing'):blobs[path]=None;basepins[path]={'exists':False};continue
  old,kind,n=h.split();n=int(n);b=p.stdout[at:at+n];at+=n;assert p.stdout[at:at+1]==b'\n';at+=1;assert kind=='blob' and oid(b)==old
  blobs[path]=b;basepins[path]={'exists':True,'git_blob':old,'bytes':n,'sha256':sha(b)}
 assert at==len(p.stdout)
 entries=[];neg=[]
 for path,old,new,sec in parts:
  b=blobs[path]
  if old=='0'*40:assert b is None;b=b''
  else:assert b is not None and oid(b)==old
  rebuilt=binary_literal(sec) if b'GIT binary patch\n' in sec else dec.decode(b,sec)
  if new=='0'*40:assert rebuilt==b''
  else:assert oid(rebuilt)==new,(path,oid(rebuilt),new)
  if path in owned:kind=owned[path];dest=e/'native-source-candidates'/path
  elif path in proof:kind='REVIEW_ONLY_PROOF';dest=e/'native-review-proof-candidates'/path
  elif path.startswith(prefix):kind='AUTHOR_EVIDENCE';dest=e/'native-author-originals'/path[len(prefix):]
  else:kind='OUT_OF_SCOPE';dest=None;neg.append({'path':path,'reason':'not original owned paths/proof/exact new evidence prefix'})
  item={'path':path,'native_old_blob':old,'native_new_blob':new,'classification':kind,'within_scope':kind!='OUT_OF_SCOPE','native_blob_verified':True,'bytes':len(rebuilt),'sha256':sha(rebuilt),'binary_literal':b'GIT binary patch\n' in sec,'deleted':new=='0'*40}
  if dest is not None and new!='0'*40:
   dest.parent.mkdir(parents=True,exist_ok=True)
   with dest.open('xb') as f:f.write(rebuilt)
   item['readonly_review_copy']=str(dest.relative_to(R))
  entries.append(item)
 changed={x['path'] for x in entries};unchanged=[{'path':path,**basepins[path],'base_only_not_author_executed_proof':True} for path in owned if path not in changed]
 inventory={'schema':'verified-native-single-full-inventory/v1','owner':name,'task_id':t['id'],'source_seed':t['seed'],'at_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'native_full':pin(R/meta['stdout_path']),'native_file_count':len(entries),'verified_file_count':len(entries),'native_files':entries,'scope_or_decode_negatives':neg,'unchanged_owned_base_pins':unchanged,'source_accepted':False,'controller_tests':0,'apply':0,'new_Cloud_tasks':0,'Pi':0,'second_diff':0,'original_ERROR_UNKNOWN_not_reset':True}
 dump(e/'native-inventory.json',inventory)
 print(json.dumps({'owner':name,'inventory':pin(e/'native-inventory.json'),'native_files':len(entries),'class_counts':{k:sum(x['classification']==k for x in entries) for k in sorted({x['classification'] for x in entries})},'scope_negatives':neg,'unchanged_owned':[x['path'] for x in unchanged]},ensure_ascii=False),flush=True)
if __name__=='__main__':
 for name in sys.argv[1:]:reconstruct(name)

