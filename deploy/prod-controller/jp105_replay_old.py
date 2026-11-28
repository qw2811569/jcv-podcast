#!/usr/bin/env python3
"""Replay the OLD sealed closure (verify=TARGET tree, rollback=BASE tree) with the nine paths absent / one present / all present.
Synthetic file contents ('{}'); fixture also creates the two runtime-owned inputs prod always has (episode-registry.json, industry-data.generated.js); only presence/type matters to closure. No production data."""
import sys, json, shutil, importlib.util, pathlib, tarfile, tempfile, time
sys.dont_write_bytecode=True
P=pathlib.Path
PKG=P(sys.argv[1]); NINE=[x for x in P(sys.argv[2]).read_text().split() if x]; OUT=P(sys.argv[3])
spec=importlib.util.spec_from_file_location('sealed_closure',PKG/'closure.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
policy=PKG/'runtime-external-inputs.json'
def tree(archive,dest):
    with tarfile.open(PKG/archive) as t:t.extractall(dest,filter='data')
def run(root):
    m=json.loads((root/'deploy/vm-runtime-manifest.json').read_text());paths={r['path'] for r in m['files']}
    r=mod.dependency_closure(root,paths,policy_path=policy)
    r['unshipped']=sorted(set(r['files'])-paths)
    return {k:r[k] for k in ('missing','unresolved_code','unshipped')},[e for e in r['edges'] if e['to'] in NINE]
out={'scope':'synthetic contents, real sealed closure.py/policy and sealed archives','phases':{}}
with tempfile.TemporaryDirectory(dir=str(P.home()/'.cache/p3t')) as tmp:
    for phase,archive in [('verify_TARGET','runtime.tar.gz'),('rollback_BASE','baseline-runtime.tar.gz')]:
        root=P(tmp)/phase;tree(archive,root);res={}
        for rel,txt in [('podcast/episode-registry.json','{}\n'),('podcast/產業地圖/assets/industry-data.generated.js','export default {}\n')]:
            (root/rel).parent.mkdir(parents=True,exist_ok=True);(root/rel).write_text(txt)
        t=time.time();res['absent']=run(root)[0]
        for rel in NINE:
            p=root/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_text('{}\n')
            obs,edges=run(root);res['single:'+rel]={'obs':obs,'edges':edges};p.unlink()
        for rel in NINE:(root/rel).parent.mkdir(parents=True,exist_ok=True);(root/rel).write_text('{}\n')
        obs,edges=run(root);res['all_nine']={'obs':obs,'edges':edges,'matches_receipt':obs['unshipped']==sorted(NINE) and not obs['missing'] and not obs['unresolved_code']}
        out['phases'][phase]=res
OUT.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
for ph,res in out['phases'].items():
    print(ph,'absent',{k:len(v) for k,v in res['absent'].items()},'all_nine_unshipped',len(res['all_nine']['obs']['unshipped']),'matches',res['all_nine']['matches_receipt'])
    for rel in NINE:
        s=res['single:'+rel];print('  ',rel,'unshipped=',s['obs']['unshipped'],'from=',sorted({e['from'] for e in s['edges']}))
