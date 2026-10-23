import ctypes, errno, hashlib, json, os, pathlib, platform, shutil, subprocess, tempfile
REPO=pathlib.Path(__file__).resolve().parents[5]; OUT=pathlib.Path(__file__).resolve().parent; CLOUD=OUT.parent
def digest(p):
 b=p.read_bytes(); return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
manifest=CLOUD/'C03-governor-readonly-source/manifest.json'
assert digest(manifest)=={'bytes':manifest.stat().st_size,'sha256':'b4f85f14a6f30ff66792cbb14d72d0e5d42b7752f9b5b328e11656825062b0e1'}
snapshot=json.loads(manifest.read_text())
for f in snapshot['files']:
 p=REPO/f['snapshot_path']; assert digest(p)=={'bytes':f['bytes'],'sha256':f['sha256']}
tmp=pathlib.Path(tempfile.mkdtemp(prefix='c03-r1-')); (OUT/'fixture-root.txt').write_text(str(tmp)+'\n')
def sandbox():
 class F(ctypes.Structure): _fields_=[('code',ctypes.c_ushort),('jt',ctypes.c_ubyte),('jf',ctypes.c_ubyte),('k',ctypes.c_uint)]
 class P(ctypes.Structure): _fields_=[('len',ctypes.c_ushort),('filter',ctypes.POINTER(F))]
 seq=[F(0x20,0,0,0)]
 for n in (41,42,53): seq += [F(0x15,0,1,n),F(0x06,0,0,0x00050000|errno.EPERM)]
 seq += [F(0x06,0,0,0x7fff0000)]; arr=(F*len(seq))(*seq); prog=P(len(seq),arr); libc=ctypes.CDLL(None,use_errno=True); assert libc.prctl(38,1,0,0,0)==0; assert libc.prctl(22,2,ctypes.byref(prog),0,0)==0
for group in ('G1','G2'):
 argv=[shutil.which('node'),'--permission','--allow-fs-read='+str(REPO),'--allow-fs-read='+str(tmp),'--allow-fs-write='+str(tmp),str(OUT/'probe.mjs'),group,str(REPO),str(tmp)]
 (OUT/f'{group}.argv').write_text(json.dumps(argv)+'\n')
 p=subprocess.run(argv,cwd=tmp,env={'PATH':'/usr/bin:/bin','HOME':str(tmp),'TZ':'UTC'},stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=65,preexec_fn=sandbox)
 (OUT/f'{group}.stdout').write_bytes(p.stdout); (OUT/f'{group}.stderr').write_bytes(p.stderr); (OUT/f'{group}.exit').write_text(str(p.returncode)+'\n')
 print(group,p.returncode)
