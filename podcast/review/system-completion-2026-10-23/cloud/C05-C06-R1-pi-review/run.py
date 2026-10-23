import ctypes, errno, hashlib, json, os, pathlib, subprocess, sys, time
E = pathlib.Path(__file__).resolve().parent
ROOT = E.parents[4]
def pin(p):
    b=p.read_bytes()
    return {'path':str(p.relative_to(ROOT)), 'bytes':len(b), 'sha256':hashlib.sha256(b).hexdigest()}
def snapshot():
    cloud=E.parent
    recovery=json.loads((cloud/'C05-C06-R1-root-recovery.json').read_text())
    paths={ROOT/f['path'] for f in recovery['final_pins']}
    for name in ['C05-C06-pi-review','C05-C06-R1']:
        paths.update(p for p in (cloud/name).rglob('*') if p.is_file())
    for name in ['C05-C06-pi-review.md','C05-C06-pi-review.json','C05-C06-R1-root-recovery.json','C05-C06-R1-work-order.md']:
        paths.add(cloud/name)
    for rel in ['podcast/episode-registry.json','podcast/data/q4-2026-opportunities.json','podcast/data/industry-map-curriculum.json','podcast/data/industry-map-series-state.json','podcast/editorial-method.md','podcast/cowork-workflow.md','podcast/EPISODE-PLAYBOOK.md']:
        paths.add(ROOT/rel)
    return [pin(p) for p in sorted(paths)]
def restrict():
    libc=ctypes.CDLL(None,use_errno=True)
    class Attr(ctypes.Structure): _fields_=[('access',ctypes.c_uint64)]
    class Path(ctypes.Structure): _fields_=[('access',ctypes.c_uint64),('fd',ctypes.c_int32)]
    mask=sum(1<<i for i in [1,4,5,6,7,8,9,10,11,12,13,14])
    a=Attr(mask);fd=libc.syscall(444,ctypes.byref(a),ctypes.sizeof(a),0)
    if fd<0: raise OSError(ctypes.get_errno(),'landlock create')
    for p,rights in [('/tmp',mask),(str(E),mask),('/dev/null',(1<<1)|(1<<14))]:
        parent=os.open(p,os.O_PATH);rule=Path(rights,parent)
        if libc.syscall(445,fd,1,ctypes.byref(rule),0): raise OSError(ctypes.get_errno(),'landlock rule')
        os.close(parent)
    if libc.prctl(38,1,0,0,0) or libc.syscall(446,fd,0):raise OSError(ctypes.get_errno(),'landlock apply')
    os.close(fd)
    sc=ctypes.CDLL('libseccomp.so.2');sc.seccomp_init.restype=ctypes.c_void_p
    sc.seccomp_rule_add.argtypes=[ctypes.c_void_p,ctypes.c_uint32,ctypes.c_int,ctypes.c_uint]
    sc.seccomp_load.argtypes=[ctypes.c_void_p];ctx=sc.seccomp_init(0x7fff0000)
    for name in ['connect','sendto','sendmsg','sendmmsg']:
        if sc.seccomp_rule_add(ctx,0x50000|errno.EPERM,sc.seccomp_syscall_resolve_name(name.encode()),0):raise RuntimeError('seccomp rule')
    if sc.seccomp_load(ctx):raise RuntimeError('seccomp load')
if sys.argv[1] in ['before','after']:
    stage=sys.argv[1];data=snapshot();target=E/f'{stage}.json'
    if target.exists(): raise RuntimeError('do not overwrite snapshot')
    target.write_text(json.dumps(data,indent=2)+'\n')
    expected=json.loads((E.parent/'C05-C06-R1-root-recovery.json').read_text())['final_pins']
    checks=[pin(ROOT/f['path'])==f for f in expected]
    print('six pins',checks)
    if stage=='after':print('unchanged',data==json.loads((E/'before.json').read_text()))
else:
    name,*argv=sys.argv[1:];restrict();start=time.time()
    with (E/f'{name}.stdout').open('wb') as out,(E/f'{name}.stderr').open('wb') as err:
        result=subprocess.run(argv,cwd=ROOT,stdout=out,stderr=err)
    receipt={'argv':argv,'cwd':str(ROOT),'exit':result.returncode,'seconds':time.time()-start,'guard':'Landlock /tmp+new evidence only; /dev/null allowed; inherited seccomp deny connect/sendto/sendmsg/sendmmsg'}
    (E/f'{name}.run.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt))
