import ctypes, errno, hashlib, json, os, pathlib, platform, shutil, subprocess, tempfile

REPO = pathlib.Path(__file__).resolve().parents[5]
OUT = pathlib.Path(__file__).resolve().parent
CLOUD = OUT.parent
def digest(p):
    b = p.read_bytes()
    return dict(bytes=len(b), sha256=hashlib.sha256(b).hexdigest())
paths = sorted(set(list((REPO / 'podcast/tools').glob('collect-research-news*.mjs')) +
                   list((REPO / 'podcast/tools/lib').glob('research-news-sources*.mjs')) +
                   [p for p in CLOUD.glob('C03*') if p.is_file()] +
                   [p for d in ['C03-governor-readonly-source', 'C03-raw-transport'] for p in (CLOUD/d).rglob('*') if p.is_file()]))
paths = [p for p in paths if 'C03-raw-transport-pi-review' not in p.name]
before = {str(p.relative_to(REPO)): digest(p) for p in paths}
(OUT/'before.json').write_text(json.dumps(before, indent=2)+'\n')
recovery = json.loads((CLOUD/'C03-raw-transport-initial-recovery.json').read_text())
for f in recovery['files']:
    assert before[f['path']]['sha256'] == f['after_sha256'], f
assert digest(CLOUD/'C03-raw-transport-initial-diff-terminal.stdout') == dict(bytes=56027, sha256='d7c16a3dd94a5a17f1ebff2f9ebdb4aa0dae24ac1b91e15d93895df8bd92aa02')
assert digest(CLOUD/'C03-governor-readonly-source/manifest.json')['sha256'] == 'b4f85f14a6f30ff66792cbb14d72d0e5d42b7752f9b5b328e11656825062b0e1'
tmp = pathlib.Path(tempfile.mkdtemp(prefix='c03-pi-independent-'))
(OUT/'fixture-root.txt').write_text(str(tmp)+'\n')

# Linux x86_64 child-only seccomp: deny socket/connect/socketpair, without touching
# /dev/null or changing file permissions. No dependency installation or real network.
def sandbox():
    assert platform.machine() == 'x86_64'
    class Filter(ctypes.Structure):
        _fields_ = [('code', ctypes.c_ushort), ('jt', ctypes.c_ubyte), ('jf', ctypes.c_ubyte), ('k', ctypes.c_uint)]
    class Program(ctypes.Structure):
        _fields_ = [('len', ctypes.c_ushort), ('filter', ctypes.POINTER(Filter))]
    seq = [Filter(0x20,0,0,0)]
    for syscall in (41,42,53):
        seq.extend([Filter(0x15,0,1,syscall), Filter(0x06,0,0,0x00050000 | errno.EPERM)])
    seq.append(Filter(0x06,0,0,0x7fff0000))
    arr = (Filter*len(seq))(*seq)
    prog = Program(len(seq), arr)
    libc = ctypes.CDLL(None, use_errno=True)
    assert libc.prctl(38,1,0,0,0) == 0
    assert libc.prctl(22,2,ctypes.byref(prog),0,0) == 0

for group in ['G1', 'G2']:
    argv = [shutil.which('node'), '--permission', '--allow-fs-read='+str(REPO), '--allow-fs-read='+str(tmp),
            '--allow-fs-write='+str(tmp), str(OUT/'probe.mjs'), group, str(REPO), str(tmp)]
    (OUT/(group+'.argv')).write_text(json.dumps(argv)+'\n')
    try:
        p = subprocess.run(argv, cwd=tmp, env={'PATH':'/usr/bin:/bin','HOME':str(tmp),'TZ':'UTC'},
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=65, preexec_fn=sandbox)
        (OUT/(group+'.stdout')).write_bytes(p.stdout)
        (OUT/(group+'.stderr')).write_bytes(p.stderr)
        (OUT/(group+'.exit')).write_text(str(p.returncode)+'\n')
    except subprocess.TimeoutExpired as e:
        (OUT/(group+'.stdout')).write_bytes(e.stdout or b'')
        (OUT/(group+'.stderr')).write_bytes((e.stderr or b'')+b'\nHARNESS_TIMEOUT_65s\n')
        (OUT/(group+'.exit')).write_text('124\n')
after = {str(p.relative_to(REPO)): digest(p) for p in paths}
(OUT/'after.json').write_text(json.dumps(after, indent=2)+'\n')
(OUT/'integrity.json').write_text(json.dumps({'unchanged': before == after, 'checked_files':len(paths),
    'changed':[k for k in before if before[k] != after[k]], 'child_environment':'clean; no credentials',
    'network':'Linux x86_64 seccomp socket/connect/socketpair EPERM; global fetch throwing tripwire',
    'unshare':'unavailable: write /proc/self/uid_map Operation not permitted; not used'}, indent=2)+'\n')
print(json.dumps({'unchanged':before == after,'files':len(paths),'fixture_root':str(tmp)}))
