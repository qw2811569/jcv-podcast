"""Readback and bounded cold-wake/concurrency proof helpers; no runner tokens."""
import datetime
import fcntl
import importlib.util
import json
import pathlib
import sys
import time
from zoneinfo import ZoneInfo

P = pathlib.Path(__file__).resolve().parent
B = pathlib.Path('/home/chenkuichen/.local/share/jcv-ci-control')
REPOS = {'p1': 'portfolio-dashboard', 'p2': 'jcv-agent-bridge', 'p3': 'jcv-podcast', 'p4': 'jcv-courses'}


def wake():
    spec = importlib.util.spec_from_file_location('native_witness_wake', B / 'wake.py')
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def stamp():
    return datetime.datetime.now(ZoneInfo('Asia/Taipei')).strftime('%Y-%m-%d(%a) %H:%M:%S %z')


def save(name, value):
    (P / name).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def gh_jobs(w, repo, run, attempt=None):
    result = []
    page = 1
    while True:
        path = f'repos/qw2811569/{repo}/actions/runs/{run}' + (f'/attempts/{attempt}' if attempt else '')
        jobs = w.run(['gh', 'api', path + f'/jobs?filter=latest&per_page=100&page={page}'])['jobs']
        result.extend(jobs)
        if len(jobs) < 100:
            return result
        page += 1


def active_jobs(w):
    result = []
    for lane, repo in REPOS.items():
        for state in ('queued', 'in_progress'):
            page = 1
            while True:
                runs = w.run(['gh', 'api', f'repos/qw2811569/{repo}/actions/runs?status={state}&per_page=100&page={page}'])['workflow_runs']
                for run in runs:
                    result.extend({'repo': repo, 'lane': lane, 'runId': run['id'], **job} for job in gh_jobs(w, repo, run['id']) if job['status'] == 'in_progress' and 'self-hosted' in job.get('labels', []))
                if len(runs) < 100:
                    break
                page += 1
    return result


def native(w):
    return {'p1': w.serial('status'), **{lane: module.serial(w, 'status') for lane, module in w.lanes.items()}}


def cold_stop(lane):
    now = datetime.datetime.now(ZoneInfo('Asia/Taipei'))
    if not datetime.datetime(2026, 10, 17, 17, 15, tzinfo=now.tzinfo) <= now < datetime.datetime(2026, 10, 17, 18, 5, tzinfo=now.tzinfo):
        raise RuntimeError('cold-wake maintenance outside authorized/safety window')
    if lane not in ('p3', 'p4', 'p2'):
        raise RuntimeError('unknown cold-wake lane')
    w = wake()
    lock = (B / 'wake.lock').open('a')
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    busy = active_jobs(w)
    # A transport/API failure must abort the quiet-window proof, not become [].
    queued = {'p1': w.demand(), **{key: module.demand(w.run) for key, module in w.lanes.items()}}
    states = native(w)
    save(lane + '-cold-before.json', {'at': stamp(), 'activeJobs': busy, 'queuedJobs': queued, 'native': states})
    if busy or any(queued.values()) or any(row['active'] for row in states.values()):
        raise RuntimeError('worker/listener/cleanup active; no stop')
    vm = w.run(w.GCLOUD + ['compute', 'instances', 'describe', w.VM, '--zone=asia-east1-b'])
    if str(vm['id']) != '955611109486997079' or vm.get('serviceAccounts'):
        raise RuntimeError('VM profile drift')
    if vm['status'] == 'RUNNING':
        save(lane + '-cold-stop-operation.json', w.run(w.GCLOUD + ['compute', 'instances', 'stop', w.VM, '--zone=asia-east1-b']))
    vm = w.run(w.GCLOUD + ['compute', 'instances', 'describe', w.VM, '--zone=asia-east1-b'])
    w.spend(vm)
    if vm['status'] != 'TERMINATED':
        raise RuntimeError('native TERMINATED not proven')
    save(lane + '-cold-stopped.json', {'at': stamp(), 'vm': vm, 'controllerReceiptOffset': (B / 'controller-receipts.jsonl').stat().st_size})
    print(lane.upper() + '_NATIVE_TERMINATED; now produce only this repo PR demand; do not manually start/register')


def sample(label):
    w = wake()
    lock = (B / 'wake.lock').open('a')
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    # One fixed status includes all service cgroup counters and host CPU/memory.
    state = w.lanes['p3'].serial(w, 'status')
    sample_at = time.monotonic()
    p1 = w.serial('status')
    row = {'at': stamp(), 'monotonic': sample_at, 'native': state, 'p1': p1}
    with (P / (label + '-resources.jsonl')).open('a') as stream:
        stream.write(json.dumps(row) + '\n')
    print(json.dumps({'at': row['at'], 'p1IdleSeconds': p1['idleSeconds'], 'units': {name: data.get('ActiveState') for name, data in state['resources'].items() if isinstance(data, dict) and 'ActiveState' in data}}))


if __name__ == '__main__':
    if sys.argv[1] == 'cold-stop':
        cold_stop(sys.argv[2])
    elif sys.argv[1] == 'sample':
        try:
            sample(sys.argv[2])
        except BlockingIOError:
            print('READ_ONLY_SAMPLE_SKIP_WAKE_LOCK_BUSY')
    else:
        raise RuntimeError('unsupported witness operation')
