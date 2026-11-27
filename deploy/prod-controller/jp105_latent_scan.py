#!/usr/bin/env python3
"""Latent closure hits: literal non-code filename tokens in the shipped closure that resolve to nothing in the
archive tree. If any of their candidate paths exists on the host (and is not policy-managed), closure reports it
as unshipped. Same resolver as sealed closure.py (instrumented copy). Archive bytes only; no host data."""
import sys, json, pathlib, tarfile, tempfile, importlib.util, posixpath
sys.dont_write_bytecode=True
P=pathlib.Path
PKG=P(sys.argv[1]);POLICY=P(sys.argv[2]);OUT=P(sys.argv[3])
src=(PKG/'closure.py').read_text()
hook="            target=resolve(source,token)\n"
assert src.count(hook)==1
src=src.replace(hook,hook+"            if not target and Path(token).suffix not in CODE:LATENT.append((source,token))\n")
ns={'__name__':'latent_closure','__file__':str(PKG/'closure.py'),'LATENT':[]}
exec(compile(src,'latent_closure','exec'),ns)
def cands(source,token):
    token=token.removeprefix('/home/chenkuichen/app/jcv-podcast/')
    if token.startswith(('/tools/','/lib/','/deploy/')):token=token.lstrip('/')
    c=[posixpath.normpath(str(P(source).parent/token)),token,'podcast/'+token,'podcast/tools/'+token,'podcast/tools/lib/'+token,'podcast/data/'+token,'podcast/data/scanner-sources/'+token,'podcast/產業地圖/assets/'+token]
    c=[posixpath.normpath(x) for x in c]
    if token.startswith(('./','../')):c=[c[0],posixpath.normpath('podcast/'+token)]
    return [x for x in dict.fromkeys(c) if x!='..' and not x.startswith('../') and not x.startswith('/')]
policy=json.loads(POLICY.read_text());managed=set(policy['paths'])
out={}
with tempfile.TemporaryDirectory(dir=str(P.home()/'.cache/p3t')) as tmp:
    for phase,archive in [('TARGET','runtime.tar.gz'),('BASE','baseline-runtime.tar.gz')]:
        root=P(tmp)/phase
        with tarfile.open(PKG/archive) as t:t.extractall(root,filter='data')
        for rel,txt in [('podcast/episode-registry.json','{}\n'),('podcast/產業地圖/assets/industry-data.generated.js','export default {}\n')]:
            (root/rel).parent.mkdir(parents=True,exist_ok=True);(root/rel).write_text(txt)
        ns['LATENT'].clear()
        m=json.loads((root/'deploy/vm-runtime-manifest.json').read_text())
        ns['dependency_closure'](root,{r['path'] for r in m['files']},policy_path=POLICY)
        rows={}
        for source,token in ns['LATENT']:
            for cand in cands(source,token):
                if cand in managed or cand.startswith(('podcast/ep','podcast/review/')):continue
                rows.setdefault(cand,set()).add(source+' -> '+token)
        out[phase]={k:sorted(v) for k,v in sorted(rows.items())}
out['TARGET_only']=sorted(set(out['TARGET'])-set(out['BASE']))
OUT.write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n')
print('latent candidates BASE',len(out['BASE']),'TARGET',len(out['TARGET']),'TARGET_only',len(out['TARGET_only']))
for x in out['TARGET_only']:print('  T+',x,out['TARGET'][x])
