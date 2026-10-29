#!/usr/bin/python3
"""P3 extension loaded by wake.py under its existing wake.lock."""
import hashlib
import datetime
import json
import os
import pathlib
import select
import subprocess
import time

REPO = 'qw2811569/jcv-podcast'
NAME = 'jcv-ci-1-p3'
SLOTS = ('1', '2')
SLOT_PEAK_BYTES = 2148188160
SLICE_MAX_BYTES = 6 * 1024**3
RESERVE_BYTES = 512 * 1024**2
LABELS = {'self-hosted', 'linux', 'x64', 'jcv-ci-1', 'jcv-podcast'}
BASE = pathlib.Path(__file__).resolve().parent


def matches(job):
    labels = {label.lower() for label in job.get('labels', [])}
    return job['status'] == 'queued' and {'self-hosted', 'jcv-ci-1', 'jcv-podcast'} <= labels <= LABELS


def demand(run):
    found = []
    for state in ('queued', 'in_progress', 'pending', 'waiting'):
        page = 1
        while True:
            runs = run(['gh', 'api', f'repos/{REPO}/actions/runs?status={state}&per_page=100&page={page}'])['workflow_runs']
            for workflow in runs:
                jpage = 1
                while True:
                    jobs = run(['gh', 'api', f'repos/{REPO}/actions/runs/{workflow["id"]}/jobs?filter=latest&per_page=100&page={jpage}'])['jobs']
                    found.extend({'repo': REPO, 'runId': workflow['id'], 'jobId': job['id'],
                                  'head': workflow['head_sha'], 'event': workflow['event'], 'labels': job['labels']}
                                 for job in jobs if matches(job))
                    if len(jobs) < 100:
                        break
                    jpage += 1
            if len(runs) < 100:
                break
            page += 1
    return list({job['jobId']: job for job in found}.values())


def serial(wake, op, token=None, slot=None):
    if op not in ('status', 'register', 'audit'):
        raise RuntimeError('unsupported P3 operation')
    if op != 'status' and slot not in SLOTS:
        raise RuntimeError('invalid P3 slot')
    cmd = ['ssh', '-T', '-i', str(wake.BASE / 'control-key'), '-o', 'IdentitiesOnly=yes',
           '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
           '-o', 'UserKnownHostsFile=' + str(wake.BASE / 'serial-known-hosts'),
           '-o', 'ConnectTimeout=15', '-o', 'EscapeChar=none', '-p', '9600',
           wake.PROJECT + '.asia-east1-b.' + wake.VM + '.jcvcicontrol.port=4.replay-lines=0@asia-east1-ssh-serialport.googleapis.com']
    process = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    buffer = b''

    def request(payload, timeout):
        nonlocal buffer
        process.stdin.write((json.dumps(payload) + '\n').encode())
        process.stdin.flush()
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            # A read can contain several responses. Drain retained lines before
            # waiting for another read, including when the peer already closed.
            while b'\n' in buffer:
                line, buffer = buffer.split(b'\n', 1)
                if b'JCV_P3_RESPONSE=' in line:
                    result = json.loads(line.split(b'JCV_P3_RESPONSE=', 1)[1])
                    if not result.get('ok'):
                        raise RuntimeError(result.get('error', 'P3 serial failed'))
                    return result
            if select.select([process.stdout], [], [], min(5, deadline - time.monotonic()))[0]:
                chunk = os.read(process.stdout.fileno(), 65536)
                if not chunk:
                    raise RuntimeError('P3 serial closed')
                buffer += chunk
                if len(buffer) > 1024**2:
                    raise RuntimeError('P3 serial response too large')
        raise RuntimeError('P3 serial timeout')

    try:
        state = request({'op': 'status'}, 30)
        # Prove echo off and pin the fixed guest before delivering secrets.
        pins = {'controlSha256': 'p3-guest.py', 'registerWrapperSha256': 'p3-register.sh',
                'unitSha256': 'jcv-p3-ci-runner@.service'}
        if (any(state.get(key) != hashlib.sha256((BASE / file).read_bytes()).hexdigest()
                for key, file in pins.items()) or state.get('runnerVersion') != '2.338.0'
                or state.get('runnerCommit') != '197ca027b90de199464dee3bb9ff198a1db60967'
                or state.get('slotIds') != list(SLOTS) or state.get('echoOff') is not True):
            raise RuntimeError('STOP P3 control/version differs before token delivery')
        if state.get('slotErrors'):
            raise RuntimeError('P3 slots require owner recovery')
        if op != 'status':
            payload = {'op': op, 'slot': slot}
            if op == 'register':
                payload['token'] = token
            state = request(payload, 150 if op == 'register' else 60)
            if (op == 'register' and state.get('deferred') not in ('headroom', 'peer')
                    and state.get('slots', {}).get(slot, {}).get('active') is not True):
                raise RuntimeError('P3 registration did not start selected slot')
        return state
    finally:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def hold(reason):
    # P3 errors never write the original controller's global HOLD.
    (BASE / 'p3-hold.json').write_text(json.dumps({'reason': reason,
        'at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d(%a) %H:%M:%S UTC')}))


def guarded_demand(wake):
    if (BASE / 'p3-hold.json').exists():
        return []
    try:
        return demand(wake.run)
    except Exception as error:
        hold(type(error).__name__)
        wake.log({'event': 'p3-demand-held', 'error': type(error).__name__})
        return []


def runners(wake):
    found = []
    page = 1
    while True:
        rows = wake.run(['gh', 'api', f'repos/{REPO}/actions/runners?per_page=100&page={page}'])['runners']
        found.extend(rows)
        if len(rows) < 100:
            return found
        page += 1


def slice_memory_current(resources):
    """Unknown counters defer admission; only an inactive, unset slice is zero.

    Kept identical in guest and wake: they execute on separate hosts without
    importing each other's privileged module or adding a deployment dependency.
    """
    row = resources.get('jcvextras.slice', {})
    value = row.get('MemoryCurrent')
    if row.get('ActiveState') == 'inactive' and value == '[not set]':
        return 0
    if isinstance(value, str) and value.isascii() and value.isdecimal():
        return int(value)
    return None


def capacity(state):
    resources = state['resources']
    memory = slice_memory_current(resources)
    if memory is None:
        return False
    busy = sum(row['active'] for row in state['slots'].values())
    used = max(memory, busy * SLOT_PEAK_BYTES)
    if memory < 0 or used + SLOT_PEAK_BYTES + RESERVE_BYTES > SLICE_MAX_BYTES:
        return False
    if busy and any(resources[unit]['ActiveState'] not in ('inactive', 'failed')
                    for unit in ('jcv-p2-ci-runner.service', 'jcv-p4-ci-runner.service')):
        return False
    return True


def admit(wake, jobs, hours):
    """Register at most one slot per tick under the original caller's lock."""
    if not jobs or (BASE / 'p3-hold.json').exists():
        return
    try:
        state = serial(wake, 'status')
        if all(state['slots'][slot]['active'] for slot in SLOTS):
            return
        registered = runners(wake)
        # An idle listener already accounts for one queued job; busy Workers do not.
        waiting = sum(state['slots'][slot]['active'] and not any(
            r['name'] == f'{NAME}-{slot}' and r['busy'] for r in registered) for slot in SLOTS)
        needed = max(0, len({job['jobId'] for job in jobs}) - waiting)
        for slot in SLOTS:
            if not needed or (BASE / 'p3-hold.json').exists():
                break
            if state['slots'][slot]['active']:
                continue
            if not capacity(state):
                wake.log({'event': 'p3-capacity-deferred', 'slot': slot})
                break
            own = [r for r in registered if r['name'] == f'{NAME}-{slot}']
            if any(r['status'] != 'offline' or r['busy'] for r in own):
                wake.log({'event': 'p3-slot-deferred', 'slot': slot, 'reason': 'runner-online-or-busy'})
                continue
            for runner in own:
                wake.run(['gh', 'api', '--method', 'DELETE', f'repos/{REPO}/actions/runners/{runner["id"]}'])
            wake.serial('witness-warm')
            token = wake.run(['gh', 'api', '--method', 'POST', f'repos/{REPO}/actions/runners/registration-token'])['token']
            try:
                result = serial(wake, 'register', token, slot=slot)
            finally:
                del token
            if result.get('deferred') in ('headroom', 'peer'):
                wake.log({'event': 'p3-slot-deferred', 'slot': slot, 'reason': result['deferred']})
                break
            wake.log({'event': 'p3-registered', 'slot': slot, 'guest': result, 'demand': jobs, 'hours': hours})
            # Bound wake.lock to one registration; refill from fresh status next tick.
            break
    except Exception as error:
        hold(type(error).__name__)
        wake.log({'event': 'p3-admission-held', 'error': type(error).__name__})
