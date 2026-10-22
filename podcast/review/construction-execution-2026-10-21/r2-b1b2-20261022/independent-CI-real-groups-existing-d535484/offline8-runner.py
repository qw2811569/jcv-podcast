"""Reviewer-local offline runner: SYNTHETIC before metadata (the private prepared file is not available in Cloud)."""
import base64,hashlib,json,sys,unittest
from pathlib import Path
from unittest import mock
B=Path(__file__).resolve().parent
unit=open('/tmp/claude-0/rgi/19d-jcv-p3-ci-runner.service','rb').read()
assert hashlib.sha256(unit).hexdigest()=='c9feaf5b998c3b7832021782591cc458b8e14e0db8c688477118786e5e07de47'
members={n:base64.b64encode(('SYNTHETIC '+n+'\n').encode()).decode() for n in
 ('p3-guest.py','p3-register.sh','p3-install.sh','p3-network.sh','jcv-p3-ci-network.service','jcv-p3-ci-control.service','jcvextras.slice')}
members['jcv-p3-ci-runner.service']=base64.b64encode(unit).decode()
bundle=json.dumps(members,sort_keys=True)
before={'p3-parallel-bundle':bundle,'p2-parallel-bundle':'SYNTHETIC-p2','ssh-keys':'SYNTHETIC-keys',
 'startup-script':'#!/bin/bash\n# SYNTHETIC\nP3_BUNDLE_SHA=%s\n'%hashlib.sha256(bundle.encode()).hexdigest()}
raw=json.dumps({'before':before}).encode()
(B/'CI-real-groups-prepared-summary.json').write_text(json.dumps({'preparedRef':{'path':'/SYNTHETIC/prepared.json','sha256':hashlib.sha256(raw).hexdigest()}}))
sys.path.insert(0,str(B))
import importlib.util
spec=importlib.util.spec_from_file_location('safety',B/'CI-real-groups-metadata-safety-tests.py');t=importlib.util.module_from_spec(spec);spec.loader.exec_module(t)
with mock.patch.object(t.op,'root_read',return_value=raw):
    t.MetadataSafety.setUpClass()
t.MetadataSafety.setUpClass=classmethod(lambda cls:None)
r=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(t.MetadataSafety))
op=t.op;after=op.packet(before,t.MetadataSafety.candidate)
print('SYNTHETIC packet delta keys',sorted(k for k in before if before[k]!=after[k]))
print('startup contains OLD unit sha (no guard either way):',before['startup-script'].count(op.OLD))
sys.exit(0 if r.wasSuccessful() else 1)
