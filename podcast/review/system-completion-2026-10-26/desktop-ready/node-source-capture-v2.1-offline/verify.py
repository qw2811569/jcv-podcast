#!/usr/bin/env python3
"""Metadata CLI proof only: synthetic fake Node, local Git objects, no products/network."""
import base64
import datetime
import hashlib
import io
import json
import os
from pathlib import Path
import signal
import stat
import subprocess
import sys
import tarfile
import time

HERE = Path(__file__).resolve().parent
CONTROLLER = HERE.parent / 'node-source-capture-v2.1.py'
OLD = HERE.parent / 'node-source-capture-v2.py'
BOOTSTRAP = HERE.parent / 'bootstrap-conformance-capture-v2.1.py'
PROXY_NAMES = ('HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy',
               'all_proxy', 'CODEX_CLOUD_TASKS_BASE_URL')
WORK = HERE / ('run-' + str(time.time_ns()))
CALLS = []


def utc():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('xb') as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())


def jsave(path, value):
    save(path, (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode())


def git(root, *args):
    result = subprocess.run(['git', *args], cwd=root, capture_output=True, check=True)
    return result.stdout


def setup(name):
    root = WORK / name
    root.mkdir()
    git(root, 'init', '-q')
    save(root / 'accepted.dep', b'OFFLINE_METADATA_FIXTURE_DEPENDENCY_ONLY\n')
    save(root / 'case.test.mjs', b'{"fixture_only":true}\n')
    fake = root / 'bin/node'
    program = """import datetime,hashlib,json,os,pathlib,sys
root=pathlib.Path(ROOT)
assert sys.argv[1:3]==['--test','--test-concurrency=1'] and len(sys.argv)==4
assert pathlib.Path(sys.argv[3])==root/'case.test.mjs'
assert json.loads(pathlib.Path(sys.argv[3]).read_bytes())=={'fixture_only':True}
assert not any(os.environ.get(key)for key in PROXY_NAMES)
proof=pathlib.Path(os.environ['PODCAST_NATIVE_PROOF_ROOT'])
assert proof==pathlib.Path(os.environ['PODCAST_APPS_TRANSPORT_PROOF_ROOT'])
process={'fixture_only':True,'pid':os.getpid(),'ppid':os.getppid(),'argv':sys.argv,
         'startticks':pathlib.Path('/proc/self/stat').read_text().split()[21],
         'utc':datetime.datetime.now(datetime.timezone.utc).isoformat()}
with (root/'fake-invocations.jsonl').open('a')as stream:stream.write(json.dumps(process)+'\\n')
cases=[]
for cid in ('metadata.golden','metadata.subject'):
 raw=(json.dumps({'case_id':cid,**process})+'\\n').encode();name=cid+'.json'
 with(proof/name).open('xb')as stream:stream.write(raw)
 cases.append({'case_id':cid,'status':'PASS','evidence':[{'path':name,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}]})
with(proof/'index.json').open('xb')as stream:stream.write((json.dumps({'schema':'podcast-conformance-case-index/v1','cases':cases})+'\\n').encode())
sys.stdout.buffer.write(b'\\x00OFFLINE_FAKE_NODE_ONLY\\nFULL_FOOTER\\n\\xff')
sys.stderr.buffer.write(b'fixture stderr\\x00\\xff')
"""
    source = '#!' + sys.executable + '\nROOT=' + repr(str(root)) + '\nPROXY_NAMES=' + repr(PROXY_NAMES) + '\n' + program
    save(fake, source.encode())
    fake.chmod(0o755)
    git(root, 'add', '--', 'accepted.dep', 'case.test.mjs')
    tree = git(root, 'write-tree').decode().strip()
    git(root, 'read-tree', '--empty')
    conf = {'unit': 'proof', 'source_paths': ['case.test.mjs', 'accepted.dep'],
            'source_owner_paths': ['case.test.mjs'], 'snapshot_paths': ['case.test.mjs'],
            'dependency_ref': tree, 'dev_tests': ['case.test.mjs'], 'final_tests': ['case.test.mjs'],
            'max_dev': 3, 'required_cases': ['metadata.golden', 'metadata.subject'],
            'golden_case_ids': ['metadata.golden'], 'require_all_cases_pass': True,
            'outbound_limit_bytes': 2000000, 'engine': 'node-test'}
    jsave(root / 'manifest.json', conf)
    return root


def invoke(root, stage=None, controller=CONTROLLER, bootstrap=False):
    executable = BOOTSTRAP if bootstrap else controller
    argv = ['/usr/bin/env']
    for key in PROXY_NAMES:
        argv += ['-u', key]
    argv += [sys.executable, '-I', '-B', str(executable), '--manifest', 'manifest.json',
             '--manifest-sha256', sha((root / 'manifest.json').read_bytes())]
    if not bootstrap:
        argv += ['--mode', 'capture', '--stage', stage]
    env = dict(os.environ, PATH=str(root / 'bin') + os.pathsep + os.environ['PATH'])
    proc = None
    started = utc()
    cleanup = []
    try:
        proc = subprocess.Popen(argv, cwd=root, env=env, stdin=subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
        out, err = proc.communicate(timeout=15)
    finally:
        if proc is not None and proc.poll() is None:
            for sig in (signal.SIGTERM, signal.SIGKILL):
                try:
                    os.killpg(proc.pid, sig)
                    cleanup.append(sig.name)
                except ProcessLookupError:
                    pass
                try:
                    proc.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    continue
        if proc is not None:
            for stream in (proc.stdin, proc.stdout, proc.stderr):
                if stream is not None:
                    stream.close()
    call_id = len(CALLS) + 1
    save(WORK / ('calls/%02d.stdout.bin' % call_id), out)
    save(WORK / ('calls/%02d.stderr.bin' % call_id), err)
    record = {'id': call_id, 'argv': argv, 'cwd': str(root), 'pid': proc.pid,
              'started_utc': started, 'finished_utc': utc(), 'exit': proc.returncode,
              'waited': proc.returncode is not None, 'pipes_closed': proc.stdout.closed and proc.stderr.closed,
              'supervisor_cleanup': cleanup, 'stdout_bytes': len(out), 'stdout_sha256': sha(out),
              'stderr_bytes': len(err), 'stderr_sha256': sha(err), 'result': json.loads(out)}
    CALLS.append(record)
    jsave(WORK / ('calls/%02d.json' % call_id), record)
    return record


def count(root):
    path = root / 'fake-invocations.jsonl'
    return len(path.read_text().splitlines()) if path.exists() else 0


def verify_archive(root, stage):
    stem = root / ('proof/archive/' + stage)
    encoded = Path(str(stem) + '.tar.gz.base64').read_bytes()
    manifest = json.loads(Path(str(stem) + '.manifest.json').read_bytes())
    assert encoded.endswith(b'\n') and all(0 < len(line) <= 76 for line in encoded.split(b'\n')[:-1])
    assert (len(encoded), sha(encoded)) == (manifest['base64_bytes'], manifest['base64_sha256'])
    compact = encoded.replace(b'\n', b'')
    blob = base64.b64decode(compact, validate=True)
    assert base64.b64encode(blob) == compact
    assert (len(blob), sha(blob)) == (manifest['gzip_bytes'], manifest['gzip_sha256'])
    rows = {row['path']: row for row in manifest['files']}
    assert len(rows) == len(manifest['files'])
    seen = set()
    with tarfile.open(fileobj=io.BytesIO(blob), mode='r:gz') as stream:
        for member in stream.getmembers():
            name = member.name
            assert member.isfile() and not member.issparse() and name not in seen and name in rows
            assert name.startswith('raw/' + stage + '/') and '\\' not in name
            assert all(part not in ('', '.', '..', '.git') for part in name.split('/'))
            raw = stream.extractfile(member).read()
            row = rows[name]
            assert (len(raw), sha(raw), member.mode) == (row['bytes'], row['sha256'], int(row['mode'], 8))
            original = root / 'proof' / name
            assert stat.S_ISREG(original.lstat().st_mode) and original.read_bytes() == raw
            target = root / 'independent-restored' / name
            save(target, raw)
            assert target.read_bytes() == raw
            seen.add(name)
    assert seen == set(rows)
    assert (root / ('proof/raw/' + stage + '/stdout.bin')).read_bytes() == b'\x00OFFLINE_FAKE_NODE_ONLY\nFULL_FOOTER\n\xff'
    return {'stage': stage, 'files': len(rows), 'base64_sha256': sha(encoded),
            'gzip_sha256': sha(blob), 'regular_only_restore_readback_equal': True}


def main():
    WORK.mkdir()
    before = {key: os.environ.get(key) for key in (*PROXY_NAMES, 'HOME', 'CODEX_HOME')}
    old = OLD.read_bytes()
    new = CONTROLLER.read_bytes()
    assert sha(old) == '73c6155703cb592c1be8ffb2ba8ffe983f1857b36a4cf6652cc7d4ece623125a'
    assert new == old.replace(b"c['max_dev']not in (1,4)", b"c['max_dev']not in (1,2,3,4)")
    assert sha(new) == '949b2ded0a9678cd9cf6b5de0b4cb57b02ff41d1f8f4bc88a9cefd9fed1d669f'
    cap = setup('three-dev-final')
    assert invoke(cap, bootstrap=True)['exit'] == 0
    archives = []
    for number in range(1, 4):
        result = invoke(cap, 'dev')
        assert result['exit'] == 0 and result['result']['stage'] == 'dev-' + str(number)
        assert result['result']['suite_invocations'] == 1 and not result['result']['execution_unknown']
        assert count(cap) == number
        archives.append(verify_archive(cap, 'dev-' + str(number)))
    denied = invoke(cap, 'dev')
    assert denied['exit'] == 2 and denied['result']['message'] == 'DEV_CAP' and count(cap) == 3
    final = invoke(cap, 'final')
    assert final['exit'] == 0 and final['result']['stage'] == 'final' and count(cap) == 4
    archives.append(verify_archive(cap, 'final'))
    for stage in ('dev', 'final'):
        denied = invoke(cap, stage)
        assert denied['exit'] == 2 and denied['result']['message'] == 'FINAL_USED' and count(cap) == 4
    unknowns = []
    for name, has_outcome in (('missing-outcome', False), ('persisted-unknown', True)):
        root = setup(name)
        assert invoke(root, bootstrap=True)['exit'] == 0
        jsave(root / 'proof/dev-1.intent.json', {'fixture_only': True})
        if has_outcome:
            jsave(root / 'proof/dev-1.outcome.json', {'execution_unknown': True, 'fixture_only': True})
        for stage in ('dev', 'final'):
            denied = invoke(root, stage)
            assert denied['exit'] == 2 and denied['result']['message'] == 'PRIOR_EXECUTION_UNKNOWN'
            assert count(root) == 0 and not (root / 'proof/final.intent.json').exists()
        unknowns.append({'kind': name, 'dev_and_final_refused': True, 'fake_child_invocations': count(root)})
    legacy = setup('old-v2-rejects-max3')
    # Exact exclude permits old controller metadata evaluation without bootstrap or a product load.
    (legacy / '.git/info/exclude').write_bytes(b'/proof/raw/\n')
    denied = invoke(legacy, 'dev', controller=OLD)
    assert denied['exit'] == 2 and denied['result']['message'] == 'CAP_OR_CASE_POLICY' and count(legacy) == 0
    assert before == {key: os.environ.get(key) for key in before}
    assert OLD.read_bytes() == old
    fake_processes = [json.loads(line) for line in (cap / 'fake-invocations.jsonl').read_text().splitlines()]
    assert len(fake_processes) == 4 and len({row['pid'] for row in fake_processes}) == 4
    assert all(not Path('/proc/' + str(row['pid'])).exists() for row in fake_processes)
    assert all(row['waited'] and row['pipes_closed'] and not row['supervisor_cleanup'] for row in CALLS)
    report = {'schema': 'node-source-capture-v2.1-offline-cli/v1', 'status': 'PASS',
              'scope': 'SYNTHETIC_METADATA_FAKE_NODE_ONLY', 'utc': utc(),
              'controller': {'bytes': len(new), 'sha256': sha(new)},
              'bootstrap_sha256': sha(BOOTSTRAP.read_bytes()), 'old_controller_unchanged': True,
              'metadata_cli_invocations': len(CALLS), 'fake_node_invocations': len(fake_processes),
              'real_node_product_network_model_invocations': 0, 'nonfixture_refs_mutated': 0,
              'home_codex_home_parent_proxy_unchanged': True, 'max_dev': 3,
              'exact_successful_dev_stages': ['dev-1', 'dev-2', 'dev-3'], 'fourth_dev': 'DEV_CAP_NO_CHILD',
              'final_once': True, 'post_final_dev_and_final': 'FINAL_USED_NO_CHILD',
              'prior_unknown': unknowns, 'old_v2_max3': 'CAP_OR_CASE_POLICY_NO_CHILD',
              'fake_processes': fake_processes, 'archives': archives,
              'work_directory': str(WORK), 'calls': CALLS}
    jsave(WORK / 'offline-receipt.json', report)
    jsave(HERE / 'receipt.json', {key: value for key, value in report.items() if key not in ('calls', 'fake_processes')})
    print(json.dumps({key: report[key] for key in ('status', 'scope', 'metadata_cli_invocations',
                     'fake_node_invocations', 'real_node_product_network_model_invocations',
                     'fourth_dev', 'post_final_dev_and_final', 'work_directory')}))


if __name__ == '__main__':
    main()
