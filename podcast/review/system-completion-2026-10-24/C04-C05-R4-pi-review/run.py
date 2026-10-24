import pathlib,subprocess,json,os,sys,time,hashlib
O=pathlib.Path(__file__).parent;label=sys.argv[1];kind=sys.argv[2];script=O/sys.argv[3]
node='/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node';hook=O/'dependencies.mjs'
argv=([node,'--import',str(hook)]if kind=='node'else[sys.executable])+[str(script),*sys.argv[4:]]
env=os.environ.copy();env['TMPDIR']=str(O/'scratch');env['PYTHONDONTWRITEBYTECODE']='1'
if kind=='node':env['NODE_OPTIONS']='--import='+str(hook)
assert not (O/(label+'.stdout')).exists(),'Never overwrite streams'
start=time.time()
with (O/(label+'.stdout')).open('wb')as out,(O/(label+'.stderr')).open('wb')as err:r=subprocess.run(argv,stdout=out,stderr=err,env=env)
streams={}
for suffix in ['stdout','stderr']:
 b=(O/(label+'.'+suffix)).read_bytes();streams[suffix]={'path':label+'.'+suffix,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
(O/(label+'.exit')).write_text(str(r.returncode)+'\n')
(O/(label+'.invocation.json')).write_text(json.dumps({'argv':argv,'cwd':os.getcwd(),'env':{k:env.get(k)for k in ['TMPDIR','NODE_OPTIONS','PYTHONDONTWRITEBYTECODE']},'node':subprocess.check_output([node,'--version']).decode().strip(),'exit':r.returncode,'seconds':time.time()-start,'streams':streams},indent=2)+'\n')
print(label,'exit',r.returncode);print((O/(label+'.stdout')).read_text()[-900:]);print((O/(label+'.stderr')).read_text()[-900:])
sys.exit(r.returncode)
