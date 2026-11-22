import pathlib,subprocess,json,time,os,sys,hashlib
O=pathlib.Path(__file__).parent;label=sys.argv[1];node='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node'
a=[node,'--import',str(O/'dependencies.mjs'),str(O/sys.argv[2]),*sys.argv[3:]]
env=os.environ.copy();env.update(NODE_OPTIONS='--import='+str(O/'dependencies.mjs'),TMPDIR=str(O/'tmp'))
assert not (O/(label+'.stdout')).exists(),'Never overwrite raw'
t=time.time()
with (O/(label+'.stdout')).open('wb')as o,(O/(label+'.stderr')).open('wb')as e:r=subprocess.run(a,stdout=o,stderr=e,env=env)
streams={}
for suffix in ['stdout','stderr']:
 b=(O/(label+'.'+suffix)).read_bytes();streams[suffix]={'path':label+'.'+suffix,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
(O/(label+'.invocation.json')).write_text(json.dumps({'argv':a,'node_version':subprocess.check_output([node,'--version']).decode().strip(),'cwd':os.getcwd(),'env':{k:env[k]for k in ['NODE_OPTIONS','TMPDIR']},'exit':r.returncode,'seconds':time.time()-t,'streams':streams},indent=2)+'\n')
(O/(label+'.exit')).write_text(str(r.returncode)+'\n')
print(label,'exit',r.returncode)
for suffix in ['stdout','stderr']:print(suffix,(O/(label+'.'+suffix)).read_text()[-2000:])
