"""Component counterexamples only: no systemd, VM, or installed authority."""
from pathlib import Path
import datetime
import hashlib
import importlib.util
import json
import os
import sys

repo = Path(sys.argv[1])
output = Path(sys.argv[2])
spec = importlib.util.spec_from_file_location('root_F5_reference_tests', repo/'scripts/friday-operator/test_native_unit_reference.py')
tests = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tests)
m = tests.m
names = ('native_entry.py', 'native_adapter.py', 'native_capture.py', 'native_trust.py',
         'native_transaction.py', 'native_systemd.py')
digest = lambda: {n: hashlib.sha256((repo/'scripts/friday-operator'/n).read_bytes()).hexdigest() for n in names}
before = digest()
rows = []
template = repo/'deploy/systemd-user-formal/jcv-podcast@.service'
raw = template.read_bytes()
pin = tests.pin_text()
for label, text in [('actual_repository_template', raw.decode()),
                    ('diagnostic_substitute_percent_tokens_only', raw.decode().replace('%i', 'friday-cards-deadline').replace('100%', '100'))]:
    try:
        value = m._prep_expected(text, pin, tests.PREP_TEMPLATE, tests.PREP_PIN,
                                 {'manifest': tests.MAN, 'config': tests.CFG})
        rows.append({'case': label, 'accepted': True, 'environment': value['environment']})
    except m.Refused as exc:
        rows.append({'case': label, 'accepted': False, 'error': str(exc)})
manifest = repo/'deploy/vm-runtime-manifest.json'
held = None
try:
    held = m._prep_hold(str(manifest), {manifest.stat().st_uid}, tests.prep_contracts()[0].MAX_DOCUMENT)
    rows.append({'case': 'actual_repository_manifest_custody_read', 'accepted': True})
except m.Refused as exc:
    rows.append({'case': 'actual_repository_manifest_custody_read', 'accepted': False,
                 'error': str(exc), 'bytes': manifest.stat().st_size})
finally:
    if held is not None:
        os.close(held['fd']); os.close(held['dirFd'])

# Reuse the author's explicitly SYNTHETIC custody host and bus; call the real
# policy consumer.  This is not a root-custody or native positive.
case = tests.StagingServicePrepCustodyTests('test_holding_policy_accepts_only_append_only_staging_release_index')
case.setUp()
try:
    fixture = case.prepare()
    for rid, extra in [('NOBASE', {}), ('CANDIDATEBASE', {'baselineRef': {
            'path': str(case.vault/'candidates/unapproved.json'), 'bytes': 1, 'sha256': '0'*64}})]:
        body = {'schema': 'friday-native-release/v1', 'id': rid, 'scope': 'staging', **extra}
        release_raw = json.dumps(body).encode()
        path = str(case.vault/(rid+'.json'))
        case.files[path] = release_raw
        ref = {'path': path, 'bytes': len(release_raw), 'sha256': hashlib.sha256(release_raw).hexdigest()}
        refs = {**fixture._ctx['seen']['releaseRefs'], rid: ref}
        case.write_host(releaseRefs=refs)
        try:
            observed = fixture.check()
            rows.append({'case': 'synthetic_index_'+rid, 'accepted': True, 'advance': observed['policyAdvance']})
        except Exception as exc:
            rows.append({'case': 'synthetic_index_'+rid, 'accepted': False, 'error': str(exc)})
    case.write_host(releaseRefs=fixture._ctx['seen']['releaseRefs'])
    fixture.close()
finally:
    case.tearDown()
    case.doCleanups()
after = digest()
receipt = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'euid': os.geteuid(),
           'tier': 'SOURCE_COMPONENT_REAL_TEMPLATE_MANIFEST_AND_SYNTHETIC_POLICY_BUS',
           'originalSubject': '5e0b93f6ca98b266c6a1c33b759ca1b85131a89e', 'sourceBefore': before,
           'sourceAfter': after, 'sourceStable': before == after, 'results': rows,
           'actualManagerCalls': 0, 'nativeAccepted': False, 'deployed': False}
output.write_text(json.dumps(receipt, ensure_ascii=False, indent=2)+'\n')
print(json.dumps({'sourceStable': before == after, 'results': rows}, ensure_ascii=False))
