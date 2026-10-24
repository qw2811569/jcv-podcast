import gzip, hashlib, json, os, pathlib, subprocess, time
from evidence import OUT, ROOT, CONTROL, ident, js, write, read

dep = js(CONTROL/'dependency-before.stdout')
checked = {}
def walk(value):
    if isinstance(value, dict):
        if {'path','bytes','sha256'}.issubset(value):
            actual = ident(value['path'])
            assert all(actual[k] == value[k] for k in ['bytes','sha256']),value['path']
            checked[value['path']] = actual
            read(value['path'],'installed mapping byte verification, no install or stub')
        for v in value.values(): walk(v)
    elif isinstance(value,list):
        for v in value: walk(v)
walk(dep)
write('dependency-verification.json', {'same_byte_mapping':True,'identities':checked})
node='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
hook=str(CONTROL/'dependencies.mjs')
argv=[node,'--import',hook,str(OUT/'independent-probe.mjs')]
env=dict(os.environ,NODE_OPTIONS='--import='+hook,TMPDIR=str(OUT/'tmp'))
start=time.monotonic()
p=subprocess.run(argv,cwd=ROOT,env=env,capture_output=True,timeout=90)
streams={}
for name,b in [('stdout',p.stdout),('stderr',p.stderr)]:
    artifact='independent-probe.'+name+'.gz'
    (OUT/artifact).write_bytes(gzip.compress(b,mtime=0))
    streams[name]={'artifact':artifact,'raw_bytes':len(b),'raw_sha256':hashlib.sha256(b).hexdigest(),
                   'compressed':ident(OUT/artifact)}
receipt={'argv':argv,'cwd':str(ROOT),'env':{k:env.get(k) for k in ['NODE_OPTIONS','TMPDIR','PATH','TZ','LANG']},
         'exit':p.returncode,'seconds':time.monotonic()-start,'streams':streams,
         'reason':'independently fill all ten ref drift/missing combinations and distinguish digest fencing from semantic validation; do not repeat controller regression',
         'source_imports':'actual candidate absolute paths; no CLI wrapper/source tree copying',
         'scratch_removed':not (OUT/'tmp').exists()}
write('independent-execution.json',receipt)
print(json.dumps(receipt,ensure_ascii=False))
if p.stdout:
    try:
        result=json.loads(p.stdout)
        print('SUMMARY',json.dumps(result.get('summary')))
        for row in result.get('rows',[]):
            if row['status']!='PASS': print('NONPASS',json.dumps(row,ensure_ascii=False)[:4000])
    except ValueError: print('NONJSON STDOUT',p.stdout[:2000])
if p.stderr: print('STDERR',p.stderr.decode(errors='replace')[:4000])
raise SystemExit(p.returncode)
