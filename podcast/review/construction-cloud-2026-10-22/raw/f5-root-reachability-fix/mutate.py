import shutil,subprocess,sys,os
src='/home/user/jcv-podcast/scripts/friday-operator'; out=sys.argv[1]
M=[('baseline-unmutated','native_systemd.py','\ndef _main():\n','\ndef _main():\n',['test_native_trust.py','test_native_capture.py','test_native_unit_reference.py StagingServicePrepPureTests','test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('trust-no-prep-ns','native_trust.py','        _need(relative.parts[0] != PREP_DIR, contracts, "REF_PREP_NAMESPACE")\n','',['test_native_trust.py','test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('close-refusal-not-held','native_systemd.py',"            if type(value) is dict and value.get('op') == 'close': held = True\n",'',['test_native_unit_reference.py StagingServicePrepPureTests']),
   ('jobs-target-only','native_systemd.py',"    if rows: _fail('SYSTEMD_JOB_CONFLICT')\n    return []\n","    return []\n",['test_native_unit_reference.py StagingServicePrepPureTests','test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('no-discriminator','native_systemd.py','            if type(p) is dict and p.get("schema") == _PREP_PAYLOAD_SCHEMA:','            if False:',['test_native_unit_reference.py StagingServicePrepPureTests']),
   ('refs-own-once-only','native_systemd.py',"    if refs != [conn['sender']]: _fail('REFERENCE_NOT_OWNED')\n","    if refs.count(conn['sender']) != 1: _fail('REFERENCE_NOT_OWNED')\n",['test_native_unit_reference.py StagingServicePrepPureTests','test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('policy-raw-drift-ok','native_systemd.py',"    if type(new) is not dict or any(new.get(k) != v for k, v in old.items()) or not set(new) - set(old):","    if type(new) is not dict or any(new.get(k) != v for k, v in old.items()):",['test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('gc-any-removed','native_systemd.py',"        later = [e for e in bus.removed if e['cookie'] > cookie]\n        if any(any(e.get(k) != v for k, v in exact.items()) for e in later): _fail('REFERENCE_GC_UNOBSERVED')\n        if later: removed","        later = list(bus.removed)\n        if later: removed",['test_native_unit_reference.py StagingServicePrepPureTests']),
   ('inventory-ignores-shadow','native_systemd.py',"        elif not (parent in unit_dirs and row['type'] == 'directory' and name.endswith(('.wants', '.requires', '.upholds'))):\n            _fail('PREP_FILES_UNSUPPORTED')\n","",['test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('capture-reader-plain-path','native_capture.py','        self.proc = _StreamingProcPath("/proc")\n','        self.proc = Path("/proc")\n',['test_native_capture.py']),
   ('capture-streaming-materialized','native_capture.py','        with os.scandir(self) as entries:\n            for entry in entries:\n                yield type(self)(entry.path)\n','        with os.scandir(self) as entries:\n            paths = [type(self)(entry.path) for entry in entries]\n        yield from paths\n',['test_native_capture.py','test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('prep-idle-ignores-proc','native_systemd.py',"    if processes or any(cgroups.values()): _fail('PREP_BUSY')\n","    if any(cgroups.values()): _fail('PREP_BUSY')\n",['test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('prep-idle-ignores-flock','native_systemd.py',"        if any(row['inodeKey'].endswith(ino) for row in kernel): _fail('PREP_BUSY')\n","",['test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('index-advance-not-durable','native_systemd.py',"                self._record('INDEX_ADVANCE', 'HELD', policy=witness)\n","",['test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('baseline-unchecked','native_systemd.py',"        if trust._in_candidates(baseline, vault) or baseline.relative_to(vault).parts[0] == _PREP_DIR:\n            _fail('PREP_POLICY_DRIFT')\n","",['test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('no-held-handle','native_systemd.py',"            self._keep_held('HELD_REQUIRES_OWNER' if spawn['proc'].poll() is None else 'LOST', str(exc))\n            exc.fixture = self; raise","            self._keep_held('HELD_REQUIRES_OWNER' if spawn['proc'].poll() is None else 'LOST', str(exc))\n            raise",['test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('descriptor-shape-unchecked','native_systemd.py',"set(body) != trust.RELEASE_KEYS or ","",['test_native_unit_reference.py StagingServicePrepPureTests','test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('baseline-custody-unread','native_systemd.py',"        trust._read_regular(baseline, contracts, expected=body['baselineRef'])\n","",['test_native_unit_reference.py StagingServicePrepPureTests','test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('specifier-any-in-known-keys','native_systemd.py',"(key not in _PREP_SPECIFIER_KEYS or\n                                   re.search(r'%(?!i)', value) or value.count('%') != value.count('%i'))","key not in _PREP_SPECIFIER_KEYS",['test_native_unit_reference.py StagingServicePrepPureTests','test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('specifier-all-refused','native_systemd.py',"            elif '%' in value and (key","            elif '%' in value or (key",['test_native_unit_reference.py StagingServicePrepPureTests','test_native_unit_reference.py StagingServicePrepCustodyTests']),
   ('manifest-unit-bound','native_systemd.py',"('manifest', {owner['uid']}, document)","('manifest', {owner['uid']}, 65536)",['test_native_unit_reference.py StagingServicePrepPureTests','test_native_unit_reference.py StagingServicePrepCustodyTests'])]
for name,f,a,b,suites in M:
    top=os.path.join(out,name); shutil.rmtree(top,ignore_errors=True); d=os.path.join(top,'scripts','friday-operator')
    shutil.copytree(src,d,ignore=shutil.ignore_patterns('*.pyc','__pycache__'))
    shutil.copytree(os.path.join(src,'..','..','deploy'),os.path.join(top,'deploy'))   # real repo template/manifest bytes
    p=os.path.join(d,f); s=open(p).read(); assert s.count(a)==1,(name,a); open(p,'w').write(s.replace(a,b))
    subprocess.run(['chmod','-R','a+rX',out])
    for suite in suites:
        args=suite.split()
        r=subprocess.run(['setpriv','--reuid=1001','--regid=1002','--clear-groups','env','-i','PATH=/usr/bin:/bin','HOME=/home/p3owner','LANG=C.UTF-8','/usr/bin/python3','-I','-B',os.path.join(d,args[0]),*args[1:]],cwd='/tmp',capture_output=True,text=True,timeout=600)
        tail=[l for l in r.stderr.splitlines() if l.startswith(('Ran','OK','FAILED'))]
        print(name,'|',suite,'| exit',r.returncode,'|',' '.join(tail))
