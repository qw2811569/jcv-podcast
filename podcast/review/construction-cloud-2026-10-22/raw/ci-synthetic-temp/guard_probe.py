# Execute the unchanged CHILD prologue (up to the guard installation) from the
# given run-checks.py, then call the installed guard on crafted fixtures.
import ast, os, sys, pathlib, json, tempfile
script=pathlib.Path(sys.argv[1]); tree=ast.parse(script.read_text())
child=next(n.value.value for n in tree.body if isinstance(n,ast.Assign) and n.targets[0].id=='CHILD')
prologue=child.split("artifacts=source.parent")[0]
source=script.parent/'source'; sys.argv=['-c',str(source),'friday-r18-composed']
g={'__name__':'probe'}; exec(compile(prologue,'<CHILD-prologue>','exec'),g)
guard=g['trust'].RootOwnerRunner
def make(base,name,mode=0o700,marker=b'SYNTHETIC\n',link=False):
    parent=pathlib.Path(tempfile.mkdtemp(prefix=name,dir=base)); os.chmod(parent,mode)
    repo=parent/'repo'; repo.mkdir(); m=repo/'.R14-SYNTHETIC-SANDBOX'
    if link: (repo/'real').write_bytes(marker); m.symlink_to(repo/'real')
    else: m.write_bytes(marker)
    return repo
cases={'ok /tmp':make('/tmp','SYNTHETIC-'),'outside /tmp':make('/srv/rc-job/tmp','SYNTHETIC-'),
       'mode 0755':make('/tmp','SYNTHETIC-',0o755),'no SYNTHETIC- prefix':make('/tmp','other-'),
       'wrong marker':make('/tmp','SYNTHETIC-',marker=b'NOPE\n'),'symlink marker':make('/tmp','SYNTHETIC-',link=True)}
out={}
for k,repo in cases.items():
    try: guard(repo); out[k]='GUARD_PASSED'
    except Exception as e: out[k]=('GUARD_PASSED_THEN '+type(e).__name__+':'+str(e)[:60]) if 'SYNTHETIC_OWNER_SCOPE' not in str(e) else 'SYNTHETIC_OWNER_SCOPE'
    __import__('shutil').rmtree(repo.parent)
print(json.dumps(out,ensure_ascii=False,indent=1))
