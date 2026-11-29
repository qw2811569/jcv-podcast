#!/usr/bin/env python3
"""Formal-only discover -> 07 tick. No model turns; source preparation is not activation."""
import sys
sys.dont_write_bytecode = True
import argparse, datetime, fcntl, hashlib, importlib.util, json, os, platform, re, socket, stat, subprocess, urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
IDENTITY = {'instance/name': 'jcv-dev', 'instance/id': '6713727124463636319', 'project/project-id': 'jcv-dev-joyce-20260605'}
# JP-109 Mac mini writer: offline identity (host short name + darwin/arm64), separate sealed manifest.
MAC_CONTRACT = 'deploy/drive-candidate-runtime.macmini.json'
MAC_MANIFEST = 'deploy/macmini-runtime-manifest.json'
MAC_PLATFORM = 'darwin-arm64'
MAC_WINDOW = {'timezone': 'Asia/Taipei', 'weekdays': [2, 4], 'start': '13:35', 'end': '21:00'}
DRIVE_PINS = {
    'podcast/tools/discover-drive-deliveries.py', 'podcast/tools/receive-drive-drafts.py',
    'podcast/tools/run-drive-receive-tick.py', 'podcast/tools/run-drive-candidate-delivery.mjs',
    'podcast/tools/lib/drive-native-adapter.py', 'podcast/tools/lib/drive-session/readonly-apps-client.py',
    'podcast/tools/lib/drive-candidate-delivery.mjs',
    'podcast/tools/lib/drive-candidate-diagnostics.mjs',
}

def module(name, source):
    spec = importlib.util.spec_from_file_location(name, source)
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value); return value


def safe(value):
    if not isinstance(value, (str, Path)): raise ValueError('RUNTIME_UNSAFE_PATH')
    path = Path(value)
    if not path.is_absolute() or '..' in path.parts or path.is_symlink() or any(p.is_symlink() for p in path.parents):
        raise ValueError('RUNTIME_UNSAFE_PATH')
    return path


def in_window(now, window):
    if now.tzinfo is None: raise ValueError('RUNTIME_TIMEZONE_REQUIRED')
    local = now.astimezone(ZoneInfo(window['timezone']))
    start, end = (datetime.time.fromisoformat(window[key]) for key in ('start', 'end'))
    return local.weekday() in window['weekdays'] and start <= local.time() < end


def manifest_pins(manifest_path, env, prefix):
    raw = manifest_path.read_bytes(); manifest = json.loads(raw)
    if hashlib.sha256(raw).hexdigest() != env.get('PODCAST_VM_MANIFEST_SHA256'):
        raise ValueError(prefix + 'MANIFEST_PIN_MISMATCH')
    if manifest.get('schema') != 'podcast-vm-runtime/v1' or not manifest.get('files'): raise ValueError(prefix + 'MANIFEST_INVALID')
    pins = {}
    for row in manifest['files']:
        rel = Path(row['path'])
        if rel.is_absolute() or any(p in ('..', '.') for p in row['path'].split('/')) or row['path'] in pins:
            raise ValueError(prefix + 'MANIFEST_PATH_INVALID')
        source = safe(ROOT/rel)
        if not source.is_file() or hashlib.sha256(source.read_bytes()).hexdigest() != row['sha256']:
            raise ValueError(prefix + 'SOURCE_PIN_MISMATCH')
        pins[row['path']] = row['sha256']
    return pins


def mac_identity():
    return {'host': socket.gethostname().split('.')[0], 'platform': sys.platform, 'machine': platform.machine()}


def verify_macmini(contract_path, env, identity=mac_identity):
    """Offline: no metadata, no network. Same roots/overlap/config rules as the Linux contract."""
    pins = manifest_pins(ROOT/MAC_MANIFEST, env, 'RUNTIME_')
    required = DRIVE_PINS | {MAC_CONTRACT, 'podcast/tools/macmini-lane-scheduler.mjs', 'deploy/launchd-macmini/lanes.json'}
    if not required.issubset(pins): raise ValueError('RUNTIME_REQUIRED_PIN_MISSING')
    contract = json.loads(contract_path.read_bytes())
    host = contract.get('host')
    if (contract.get('schema') != 'drive-candidate-runtime/v1' or contract.get('platform') != MAC_PLATFORM
            or not isinstance(host, str) or not re.fullmatch(r'[A-Za-z0-9-]+', host)
            or contract.get('identity') != {'host': host, 'platform': 'darwin', 'machine': 'arm64'}):
        raise ValueError('RUNTIME_CONTRACT_INVALID')
    if contract.get('profile') == 'production' and contract.get('window') != MAC_WINDOW: raise ValueError('RUNTIME_CONTRACT_INVALID')
    if contract.get('profile') not in ('production', 'acceptance'): raise ValueError('RUNTIME_CONTRACT_INVALID')
    if safe(contract['podcast_dir']) != ROOT/'podcast': raise ValueError('RUNTIME_EXECUTION_ROOT_MISMATCH')
    for key in ('candidate_root', 'received_root', 'state_root', 'lock_path', 'node_binary', 'codex_binary'): safe(contract[key])
    roots = [Path(contract[k]) for k in ('candidate_root', 'received_root', 'state_root')]
    if any(a.is_relative_to(b) or b.is_relative_to(a) for i,a in enumerate(roots) for b in roots[i+1:]):
        raise ValueError('RUNTIME_ROOT_OVERLAP')
    config_raw = safe(ROOT/'.podcast-local.json').read_bytes(); config = json.loads(config_raw)
    if (hashlib.sha256(config_raw).hexdigest() != env.get('PODCAST_VM_CONFIG_SHA256')
        or config.get('mode') != 'production-macmini' or config.get('writerHost') != host
        or config.get('recordingNotionWriter') != 'claude-app'):
        raise ValueError('RUNTIME_CONFIG_PIN_MISMATCH')
    if identity() != contract['identity']: raise ValueError('RUNTIME_FORMAL_HOST_REQUIRED')
    return contract


def verify_release(contract_path, env=None, mac_host_identity=mac_identity):
    env = os.environ if env is None else env
    if safe(contract_path) == ROOT/MAC_CONTRACT:
        return verify_macmini(safe(contract_path), env, mac_host_identity)
    manifest_path = ROOT/'deploy/vm-runtime-manifest.json'
    raw = manifest_path.read_bytes(); manifest = json.loads(raw)
    if hashlib.sha256(raw).hexdigest() != env.get('PODCAST_VM_MANIFEST_SHA256'):
        raise ValueError('RUNTIME_MANIFEST_PIN_MISMATCH')
    if manifest.get('schema') != 'podcast-vm-runtime/v1' or not manifest.get('files'): raise ValueError('RUNTIME_MANIFEST_INVALID')
    pins = {}
    for row in manifest['files']:
        rel = Path(row['path'])
        if rel.is_absolute() or any(p in ('..', '.') for p in row['path'].split('/')) or row['path'] in pins:
            raise ValueError('RUNTIME_MANIFEST_PATH_INVALID')
        source = safe(ROOT/rel)
        if not source.is_file() or hashlib.sha256(source.read_bytes()).hexdigest() != row['sha256']:
            raise ValueError('RUNTIME_SOURCE_PIN_MISMATCH')
        pins[row['path']] = row['sha256']
    required = {
        'deploy/drive-candidate-runtime.production.json',
        'deploy/systemd-user-formal/jcv-podcast-drive-receive.service',
        'deploy/systemd-user-formal/jcv-podcast-drive-receive.timer',
        'podcast/tools/discover-drive-deliveries.py', 'podcast/tools/receive-drive-drafts.py',
        'podcast/tools/run-drive-receive-tick.py', 'podcast/tools/run-drive-candidate-delivery.mjs',
        'podcast/tools/lib/drive-native-adapter.py', 'podcast/tools/lib/drive-session/readonly-apps-client.py',
        'podcast/tools/lib/drive-candidate-delivery.mjs',
        'podcast/tools/lib/drive-candidate-diagnostics.mjs',
    }
    if not required.issubset(pins): raise ValueError('RUNTIME_REQUIRED_PIN_MISSING')
    contract_path = safe(contract_path)
    if contract_path != ROOT/'deploy/drive-candidate-runtime.production.json' or str(contract_path.relative_to(ROOT)) not in pins:
        raise ValueError('RUNTIME_CONTRACT_NOT_PINNED')
    contract = json.loads(contract_path.read_bytes())
    if contract.get('schema') != 'drive-candidate-runtime/v1' or contract.get('identity') != IDENTITY or contract.get('host') != 'jcv-dev':
        raise ValueError('RUNTIME_CONTRACT_INVALID')
    if safe(contract['podcast_dir']) != ROOT/'podcast': raise ValueError('RUNTIME_EXECUTION_ROOT_MISMATCH')
    for key in ('candidate_root', 'received_root', 'state_root', 'lock_path', 'node_binary'): safe(contract[key])
    roots = [Path(contract[k]) for k in ('candidate_root', 'received_root', 'state_root')]
    if any(a.is_relative_to(b) or b.is_relative_to(a) for i,a in enumerate(roots) for b in roots[i+1:]):
        raise ValueError('RUNTIME_ROOT_OVERLAP')
    config_raw = safe(ROOT/'.podcast-local.json').read_bytes(); config = json.loads(config_raw)
    if (hashlib.sha256(config_raw).hexdigest() != env.get('PODCAST_VM_CONFIG_SHA256')
        or config.get('mode') != 'production-vm' or config.get('writerHost') != 'jcv-dev'):
        raise ValueError('RUNTIME_CONFIG_PIN_MISMATCH')
    identity = {}
    for key in IDENTITY:
        request = urllib.request.Request('http://metadata.google.internal/computeMetadata/v1/'+key, headers={'Metadata-Flavor': 'Google'})
        with urllib.request.urlopen(request, timeout=5) as response: identity[key] = response.read().decode()
    if identity != IDENTITY: raise ValueError('RUNTIME_FORMAL_HOST_REQUIRED')
    return contract


def deliver_cli(argv):
    result = subprocess.run(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=600, check=False)
    try: value = json.loads(result.stdout)
    except (ValueError, UnicodeError): raise ValueError('RUNTIME_DELIVERY_RESPONSE_INVALID')
    if not isinstance(value, dict) or not isinstance(value.get('status'), str): raise ValueError('RUNTIME_DELIVERY_RESPONSE_INVALID')
    if result.returncode and value['status'] == 'DELIVERED': raise ValueError('RUNTIME_DELIVERY_EXIT_MISMATCH')
    return {'status': value['status']}


def host_sleep_ns():
    return module('macmini_clock', ROOT/'podcast/tools/lib/macmini-clock.py').observe()


def sleep_guard(contract, env=None, read=host_sleep_ns):
    """Mac contract only: True while the host has not slept since the slot/tick baseline."""
    if contract.get('platform') != MAC_PLATFORM: return lambda: True
    env = os.environ if env is None else env
    awake, total, _ = read(); start = total - awake
    baseline = env.get('PODCAST_SCHEDULER_SLEEP_BASELINE_NS', '')
    if re.fullmatch(r'\d+', baseline): start = min(start, int(baseline))
    def ok():
        a, t, _ = read(); return (t - a) - start <= 50_000_000
    return ok


def run_tick(contract, contract_path, *, now=None, drive_factory=None, discover=None, deliver=deliver_cli, awake=None):
    live_clock = now is None
    now = now if now is not None else datetime.datetime.now(datetime.timezone.utc)
    if not in_window(now, contract['window']): return {'status': 'OUTSIDE_WINDOW'}
    awake = sleep_guard(contract) if awake is None else awake
    if contract.get('platform') == MAC_PLATFORM:
        # Replace the Linux-only hard-coded Codex path with the reviewed contract pin.
        os.environ['PODCAST_DRIVE_CODEX_BIN'] = str(safe(contract['codex_binary']))
    lock_path = safe(contract['lock_path']); lock_path.parent.mkdir(parents=True, exist_ok=True)
    # Persistent inode; never unlink/steal a lock. Covers discovery and the entire 07 child.
    fd = os.open(lock_path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'a') as lock:
        if not stat.S_ISREG(os.fstat(lock.fileno()).st_mode) or os.fstat(lock.fileno()).st_nlink != 1: raise ValueError('RUNTIME_INVALID_LOCK')
        try: fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError: return {'status': 'BUSY'}
        if live_clock and not in_window(datetime.datetime.now(datetime.timezone.utc), contract['window']):
            return {'status': 'OUTSIDE_WINDOW'}
        podcast_dir = safe(contract['podcast_dir'])
        registry = json.loads((podcast_dir/'episode-registry.json').read_bytes())
        episode = registry.get('active_episode')
        if not isinstance(episode, str) or not re.fullmatch(r'ep[1-9]\d*', episode): raise ValueError('RUNTIME_EPISODE_INVALID')
        if not awake(): return {'status': 'HOST_SLEPT'}
        if drive_factory is None: drive_factory = module('drive_native_adapter', ROOT/'podcast/tools/lib/drive-native-adapter.py').NativeDrive
        if discover is None: discover = module('drive_discovery', ROOT/'podcast/tools/discover-drive-deliveries.py').discover
        drive = drive_factory()
        try: selection = discover(episode, safe(contract['received_root']), safe(contract['state_root']), drive)
        finally: drive.close()
        # Discovery's selected_revision remains complete-only. A readable pair
        # is a separate candidate-only delivery, never a replacement selection.
        reason = selection.get('selection_reason')
        revision = selection.get('selected_revision')
        revisions = selection.get('revisions', [])
        if any(re.search(r'AMBIGUOUS|WRONG_PARENT|NOT_ANCHORED', w) for w in selection.get('warnings', [])):
            return {'status': 'NO_LATEST_COMPLETE'}
        selected = [r for r in revisions if r['revision'] == revision]
        newer = [r for r in revisions if revision is None or r['revision'] > revision]
        if revision is not None:
            if (reason not in ('LATEST_COMPLETE', 'OLDER_COMPLETE_NEWER_INCOMPLETE')
                or len(selected) != 1 or not selected[0]['complete'] or selection['latest_complete_revision'] != revision
                or selection['latest_seen_revision'] < revision or any(r['complete'] for r in newer)
                or (reason == 'LATEST_COMPLETE' and newer)
                or (reason == 'OLDER_COMPLETE_NEWER_INCOMPLETE' and not newer)):
                raise ValueError('RUNTIME_SELECTION_INVALID')
        elif reason != 'NO_UNAMBIGUOUS_COMPLETE_REVISION' or selection.get('latest_complete_revision') is not None:
            raise ValueError('RUNTIME_SELECTION_INVALID')
        partials = []
        for row in revisions:
            if row.get('complete') is not False or (revision is not None and row['revision'] < revision): continue
            number = row.get('revision')
            if type(number) is not int or number < 0: raise ValueError('RUNTIME_SELECTION_INVALID')
            receipt_path = safe(row['receipt'])
            expected = safe(contract['received_root'])/episode/('r'+str(number))/'receipt.json'
            if receipt_path != expected: raise ValueError('RUNTIME_PARTIAL_RECEIPT_PATH')
            receipt = json.loads(receipt_path.read_bytes())
            if receipt.get('episode') != episode or receipt.get('revision') != number or receipt.get('complete') is not False:
                raise ValueError('RUNTIME_PARTIAL_RECEIPT_IDENTITY')
            roles = [f['name'] for f in receipt.get('files', [])]
            if len(roles) != len(set(roles)): raise ValueError('RUNTIME_PARTIAL_DUPLICATE_ROLE')
            if {'broadcast-script.md','title-and-description.md'}.issubset(roles): partials.append(row)
        readable = max(partials, key=lambda row:row['revision']) if partials else None
        targets = selected + ([readable] if readable else [])
        if not targets: return {'status': 'NO_LATEST_COMPLETE'}
        delivered = []
        for row in targets:
            current = datetime.datetime.now(datetime.timezone.utc) if live_clock else now
            if not in_window(current, contract['window']):
                return {'status': 'OUTSIDE_WINDOW', 'deliveries': delivered}
            if not awake(): return {'status': 'HOST_SLEPT', 'deliveries': delivered}
            result = deliver([contract['node_binary'], str(ROOT/'podcast/tools/run-drive-candidate-delivery.mjs'),
                '--runtime-contract', str(contract_path), '--receipt', row['receipt'],
                '--candidate-root', contract['candidate_root'], '--episode', episode, '--revision', str(row['revision']),
                '--selection', str(safe(contract['state_root'])/(episode+'.json'))])
            delivered.append(result)
        return {**delivered[0], 'selected_revision': revision,
                'readable_revision': max(row['revision'] for row in targets),
                'partial_candidates': delivered[len(selected):],
                'latest_seen_revision': selection['latest_seen_revision'],
                'newer_partial': [{'revision': r['revision'], 'missing': r.get('missing', [])} for r in newer if not r['complete']]}



def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--runtime-contract', type=Path, required=True)
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args(argv)
    try:
        contract = verify_release(args.runtime_contract)
        result = {'status': 'VERIFIED_ONLY'} if args.verify_only else run_tick(contract, args.runtime_contract)
        print(json.dumps(result))
        return 0 if result['status'] in ('VERIFIED_ONLY', 'OUTSIDE_WINDOW', 'BUSY', 'NO_LATEST_COMPLETE', 'DELIVERED', 'HOST_SLEPT') else 2
    except Exception as error:
        reason = str(error) if re.fullmatch(r'(RUNTIME_|LIST_|CURSOR_|READONLY_|DRIVE_)[A-Z_]+', str(error)) else 'RUNTIME_INPUT_OR_TRANSPORT_ERROR'
        print(json.dumps({'status': 'STOPPED', 'reason': reason})); return 2

if __name__ == '__main__': sys.exit(main())
