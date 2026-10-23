import ctypes, errno, json, os, pathlib, subprocess, sys, hashlib, time

BASE = pathlib.Path(__file__).resolve().parent
ROOT = BASE.parents[4]
def pin(p):
    b = p.read_bytes()
    return dict(path=str(p.relative_to(ROOT)), bytes=len(b), sha256=hashlib.sha256(b).hexdigest())
def snapshot():
    paths = set()
    for d in ['podcast/tools', 'podcast/data', 'podcast/產業地圖']:
        paths.update(p for p in (ROOT/d).rglob('*') if p.is_file() and not p.is_symlink())
    paths.update(p for p in (ROOT/'podcast').glob('*.md'))
    paths.add(ROOT/'podcast/episode-registry.json')
    packet = ROOT/'podcast/review/ep66-recording-2026-10-23'
    paths.update(p for p in packet.rglob('*') if p.is_file() and not p.is_symlink())
    return [pin(p) for p in sorted(paths)]
def restrict():
    libc = ctypes.CDLL(None, use_errno=True)
    class Attr(ctypes.Structure):
        _fields_ = [('access', ctypes.c_uint64)]
    class Path(ctypes.Structure):
        _fields_ = [('access', ctypes.c_uint64), ('fd', ctypes.c_int32)]
    # All filesystem mutations confined to scratch and review evidence; reads unchanged.
    mask = sum(1 << n for n in [1,4,5,6,7,8,9,10,11,12,13,14])
    attr = Attr(mask)
    fd = libc.syscall(444, ctypes.byref(attr), ctypes.sizeof(attr), 0)
    if fd < 0: raise OSError(ctypes.get_errno(), 'landlock_create_ruleset')
    for p in ['/tmp', str(BASE)]:
        parent = os.open(p, os.O_PATH)
        a = Path(mask, parent)
        if libc.syscall(445, fd, 1, ctypes.byref(a), 0): raise OSError(ctypes.get_errno(), 'landlock_add_rule')
        os.close(parent)
    parent = os.open('/dev/null', os.O_PATH)
    a = Path((1 << 1) | (1 << 14), parent)
    if libc.syscall(445, fd, 1, ctypes.byref(a), 0): raise OSError(ctypes.get_errno(), 'landlock /dev/null')
    os.close(parent)
    if libc.prctl(38, 1, 0, 0, 0) or libc.syscall(446, fd, 0): raise OSError(ctypes.get_errno(), 'landlock_restrict_self')
    os.close(fd)
    sc = ctypes.CDLL('libseccomp.so.2')
    sc.seccomp_init.restype = ctypes.c_void_p
    sc.seccomp_rule_add.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_int, ctypes.c_uint]
    sc.seccomp_load.argtypes = [ctypes.c_void_p]
    ctx = sc.seccomp_init(0x7fff0000)
    for name in ['connect', 'sendto']:
        number = sc.seccomp_syscall_resolve_name(name.encode())
        if sc.seccomp_rule_add(ctx, 0x50000 | errno.EPERM, number, 0): raise RuntimeError('seccomp rule')
    if sc.seccomp_load(ctx): raise RuntimeError('seccomp load')

if sys.argv[1] in ['before', 'after']:
    stage = sys.argv[1]
    data = snapshot()
    (BASE/f'source-{stage}.json').write_text(json.dumps(data, indent=2)+'\n')
    recovery = json.loads((BASE.parent/'C05-C06-recovery.json').read_text())
    checks = [{**f, 'actual':pin(ROOT/f['path']), 'matches':pin(ROOT/f['path'])['sha256']==f['after_sha256']} for f in recovery['files']]
    (BASE/f'recovery-{stage}.json').write_text(json.dumps(checks, indent=2)+'\n')
    print(stage, 'files',len(data),'six recovery pins',all(f['matches'] for f in checks))
    if stage == 'after': print('all unchanged',data == json.loads((BASE/'source-before.json').read_text()))
else:
    label, *argv = sys.argv[1:]
    restrict()
    started = time.time()
    with open(BASE/f'{label}.stdout','wb') as out, open(BASE/f'{label}.stderr','wb') as err:
        p = subprocess.run(argv, cwd=ROOT, stdout=out, stderr=err)
    record = dict(argv=argv,cwd=str(ROOT),exit=p.returncode,seconds=time.time()-started,
                  guard='Landlock mutations only /tmp and evidence; seccomp connect/sendto EPERM inherited by descendants')
    (BASE/f'{label}.run.json').write_text(json.dumps(record,indent=2)+'\n')
    print(json.dumps(record))
