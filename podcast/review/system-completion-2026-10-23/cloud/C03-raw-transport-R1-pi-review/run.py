import ctypes, errno, hashlib, json, os, pathlib, platform, re, shutil, subprocess, tempfile

REPO = pathlib.Path(__file__).resolve().parents[5]
OUT = pathlib.Path(__file__).resolve().parent
CLOUD = OUT.parent
def digest(p):
    b = p.read_bytes()
    return dict(bytes=len(b), sha256=hashlib.sha256(b).hexdigest())
paths = sorted(set(list((REPO / 'podcast/tools').glob('collect-research-news*.mjs')) +
                   list((REPO / 'podcast/tools/lib').glob('research-news-sources*.mjs')) +
                   [p for p in CLOUD.glob('C03*') if p.is_file()] +
                   [p for d in ['C03-governor-readonly-source', 'C03-raw-transport', 'C03-raw-transport-pi-review', 'C03-raw-transport-R1'] for p in (CLOUD/d).rglob('*') if p.is_file()]))
paths = [p for p in paths if not p.name.startswith('C03-raw-transport-R1-pi-review')]
before = {str(p.relative_to(REPO)): digest(p) for p in paths}
(OUT/'before.json').write_text(json.dumps(before, indent=2)+'\n')
recovery = json.loads((CLOUD/'C03-raw-transport-R1-root-recovery.json').read_text())
receipt = json.loads((CLOUD/'C03-raw-transport-R1/receipt.json').read_text())
for f in recovery['final_pins']:
    assert before[f['path']] == dict(bytes=f['bytes'],sha256=f['sha256']), f
for f in receipt['old_evidence_unchanged']:
    assert before[f['path']] == dict(bytes=f['bytes'],sha256=f['sha256']), f
native = CLOUD/'C03-raw-transport-R1-diff-terminal.stdout'
assert digest(native) == dict(bytes=203373, sha256='d9e62705c3037adc2b53935d3f3e4285d1395f77cbe0d28d3d824107e5398a6c')
# Parse all hunks, including '+' lines containing nested patch headers. No Git
# command or source write: reverse four source hunks only IN MEMORY to before pins.
inventory=[]
for chunk in re.split(rb'(?=^diff --git )',native.read_bytes(),flags=re.M):
    if not chunk: continue
    lines=chunk.splitlines(keepends=True)
    file=lines[0].decode().strip().split(' b/')[1]
    hunks=[]; i=0
    while i<len(lines):
        m=re.match(rb'@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@',lines[i])
        if not m: i+=1; continue
        start=int(m[3])-1; i+=1; old=[];new=[]
        while i<len(lines) and not lines[i].startswith(b'@@'):
            x=lines[i]; i+=1
            if x[:1] in (b' ',b'-'): old.append(x[1:])
            if x[:1] in (b' ',b'+'): new.append(x[1:])
        hunks.append((start,old,new))
    if file.startswith('podcast/tools/'):
        restored=(REPO/file).read_bytes().splitlines(keepends=True)
        for start,old,new in reversed(hunks):
            assert restored[start:start+len(new)]==new,file
            restored[start:start+len(new)]=old
        b=b''.join(restored); expected=next(f['before_seed'] for f in receipt['code_pins'] if f['path']==file)
        assert dict(bytes=len(b),sha256=hashlib.sha256(b).hexdigest())==expected,file
        inventory.append(dict(path=file,reverse_to_exact_before=True))
    else:
        b=b''.join(x for _,_,new in hunks for x in new)
        assert b==(REPO/file).read_bytes(),file
        inventory.append(dict(path=file,exact_added_evidence=True,bytes=len(b)))
assert len(inventory)==22
(OUT/'diff-inventory.json').write_text(json.dumps(inventory,indent=2)+'\n')
assert digest(CLOUD/'C03-governor-readonly-source/manifest.json')['sha256'] == 'b4f85f14a6f30ff66792cbb14d72d0e5d42b7752f9b5b328e11656825062b0e1'
tmp = pathlib.Path(tempfile.mkdtemp(prefix='c03-r1-pi-independent-'))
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
