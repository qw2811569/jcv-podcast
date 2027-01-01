#!/usr/bin/env python3
"""Formal-only discover -> 07 tick. No model turns; source preparation is not activation."""
import sys
sys.dont_write_bytecode = True
import argparse, base64, datetime, email.utils, fcntl, hashlib, importlib.util, json, os, re, socket, stat, subprocess, tempfile, threading, time, urllib.error, urllib.request, xml.etree.ElementTree as ET
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
IDENTITY = {'host': 'Mac-mini'}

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


def verify_release(contract_path, env=None):
    env = os.environ if env is None else env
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
        'podcast/tools/lib/drive-api-reader.py', 'podcast/tools/lib/drive_api_uploader.py',
        'podcast/tools/send-ops-alert.mjs', 'podcast/tools/lib/telegram-transport.mjs',
        'podcast/tools/lib/telegram-channel-config.mjs',
        'podcast/tools/podcast-recording-preflight.mjs', 'podcast/tools/lib/production-notify.mjs',
        'podcast/tools/lib/drive-candidate-delivery.mjs',
        'podcast/tools/lib/drive-candidate-diagnostics.mjs',
        'podcast/tools/check-drive-receive-ambush-format.mjs',
        'podcast/tools/lib/ambush-notice.mjs',
        'podcast/tools/lib/research-mainline-writer-picks.mjs',
        'podcast/app-tools/ambush-picks/ambush-picks-v1.0.3.py',
    }
    if not required.issubset(pins): raise ValueError('RUNTIME_REQUIRED_PIN_MISSING')
    contract_path = safe(contract_path)
    if contract_path != ROOT/'deploy/drive-candidate-runtime.production.json' or str(contract_path.relative_to(ROOT)) not in pins:
        raise ValueError('RUNTIME_CONTRACT_NOT_PINNED')
    contract = json.loads(contract_path.read_bytes())
    if contract.get('schema') != 'drive-candidate-runtime/v1' or contract.get('identity') != IDENTITY or contract.get('host') != 'Mac-mini':
        raise ValueError('RUNTIME_CONTRACT_INVALID')
    if safe(contract['podcast_dir']) != ROOT/'podcast': raise ValueError('RUNTIME_EXECUTION_ROOT_MISMATCH')
    for key in ('candidate_root', 'received_root', 'state_root', 'lock_path', 'node_binary'): safe(contract[key])
    roots = [Path(contract[k]) for k in ('candidate_root', 'received_root', 'state_root')]
    if any(a.is_relative_to(b) or b.is_relative_to(a) for i,a in enumerate(roots) for b in roots[i+1:]):
        raise ValueError('RUNTIME_ROOT_OVERLAP')
    config_raw = safe(ROOT/'.podcast-local.json').read_bytes(); config = json.loads(config_raw)
    if (hashlib.sha256(config_raw).hexdigest() != env.get('PODCAST_VM_CONFIG_SHA256')
        or config.get('mode') != 'production-vm' or config.get('writerHost') != 'Mac-mini'):
        raise ValueError('RUNTIME_CONFIG_PIN_MISMATCH')
    import socket  # mac-mini local host check (replaces GCP metadata identity, 2026-11-29)
    if {'host': socket.gethostname().split('.')[0]} != IDENTITY: raise ValueError('RUNTIME_FORMAL_HOST_REQUIRED')
    return contract


DELIVERY_STATUSES = ('DELIVERED', 'PUBLISHED_ALREADY_DELIVERED', 'BUSY', 'STOPPED')
QUIET_DELIVERY_STATUSES = ('DELIVERED', 'PUBLISHED_ALREADY_DELIVERED', 'RECEIVED_AFTER_PUBLISH', 'BUSY')
TICK_SOURCES = ('run-drive-receive-tick.py', 'discover-drive-deliveries.py', 'receive-drive-drafts.py',
                'lib/drive-native-adapter.py', 'lib/drive-session/readonly-apps-client.py',
                'lib/drive-api-reader.py', 'lib/drive_api_uploader.py')
DELIVERY_SOURCES = ('run-drive-candidate-delivery.mjs', 'lib/drive-candidate-delivery.mjs', 'lib/drive-candidate-diagnostics.mjs')
RPC_METHODS = ('initialize', 'thread/start', 'mcpServerStatus/list', 'mcpServer/tool/call')
_CODES = {}


def program_codes(sources):
    """Error codes written as string literals in the pinned sources themselves.

    Diagnostics echo a message only if it equals one of these literals, so a
    value that merely looks like a code (an upper-case token, a key) never prints.
    """
    if sources not in _CODES:
        codes = set()
        for rel in sources:
            try: text = (Path(__file__).resolve().parent/rel).read_text(encoding='utf-8')
            except (OSError, UnicodeError): continue
            codes.update(re.findall(r"""['"]([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)['"]""", text))
        _CODES[sources] = frozenset(codes)
    return _CODES[sources]


def deliver_cli(argv):
    result = subprocess.run(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=600, check=False)
    relay_alert_diagnostics(getattr(result, "stderr", None))
    try: value = json.loads(result.stdout)
    except (ValueError, UnicodeError): raise ValueError('RUNTIME_DELIVERY_RESPONSE_INVALID')
    if not isinstance(value, dict) or not isinstance(value.get('status'), str): raise ValueError('RUNTIME_DELIVERY_RESPONSE_INVALID')
    if value['status'] not in DELIVERY_STATUSES: raise ValueError('RUNTIME_DELIVERY_RESPONSE_INVALID')
    if result.returncode and value['status'] in ('DELIVERED', 'PUBLISHED_ALREADY_DELIVERED'): raise ValueError('RUNTIME_DELIVERY_EXIT_MISMATCH')
    if value['status'] != 'STOPPED': return {'status': value['status']}
    # 07 already redacts; still echo only a code that 07's own source defines.
    reason = value.get('reason')
    known = isinstance(reason, str) and re.fullmatch(r'(CANDIDATE_|FORMAL_)[A-Z_]+', reason) and reason in program_codes(DELIVERY_SOURCES)
    return {'status': 'STOPPED', 'reason': reason if known else 'CANDIDATE_INPUT_OR_DELIVERY_ERROR'}


ROUND_ALERT_SPOOL_ENV = 'JCV_ROUND_ALERT_SPOOL'
ROUND_ALERT_PENDING = 'round-alerts-pending.jsonl'


def relay_alert_diagnostics(raw):
    """Pass on only the delivery child's own alert diagnostics (OPS_ALERT_* JSON lines); the rest stays dropped."""
    for line in (raw or b'').decode('utf-8', 'replace').splitlines():
        try: value = json.loads(line)
        except ValueError: continue
        if isinstance(value, dict) and isinstance(value.get('status'), str) and re.fullmatch(r'OPS_ALERT_[A-Z_]+', value['status']):
            print(json.dumps({'status': value['status'], 'error': str(value.get('error', ''))[:80]}), file=sys.stderr)


def flush_round_alerts(contract, spool):
    """Send this tick's spooled skip summaries as one alert; never raises, never prints to stdout."""
    pending = spool.parent/ROUND_ALERT_PENDING
    try:
        if (not spool.exists() or spool.stat().st_size == 0) and not (pending.is_file() and pending.stat().st_size):
            spool.unlink(missing_ok=True); return
        env = {k: v for k, v in os.environ.items() if k != ROUND_ALERT_SPOOL_ENV}
        res = subprocess.run([contract['node_binary'], str(ROOT/'podcast/tools/flush-round-alerts.mjs'),
                              '--spool', str(spool), '--pending', str(pending),
                              '--label', 'drive-receive', '--podcast-dir', str(contract['podcast_dir'])],
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                             text=True, timeout=60, check=False, env=env)
        if res.returncode or (res.stderr or '').strip():
            print('DRIVE_RECEIVE_ALERT_WARN rc=' + str(res.returncode) + ' ' + (res.stderr or '').strip()[:300], file=sys.stderr)
    except Exception as error:
        print('DRIVE_RECEIVE_ALERT_WARN error=' + type(error).__name__, file=sys.stderr)
    finally: keep_unsent(spool, pending)


def keep_unsent(spool, pending):
    """The flush child removes the spool once its content is safe in pending. Anything still here
    (child missing, killed or timed out) moves to pending for the next tick instead of being dropped."""
    try:
        if not spool.exists(): return
        raw = spool.read_bytes()
        if raw:
            fd = os.open(pending, os.O_WRONLY | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
            with os.fdopen(fd, 'ab') as stream:
                if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode): raise OSError('PENDING_NOT_REGULAR_FILE')
                stream.write(raw if raw.endswith(b'\n') else raw + b'\n')
        spool.unlink()
    except OSError as error:
        print('DRIVE_RECEIVE_ALERT_WARN kept_spool error=' + type(error).__name__, file=sys.stderr)


PREFLIGHT_ATTEMPTS = 3


def checked_status(latest, episode, version, digest):
    # A timeout while sending the notification can still leave a complete, atomic result.
    try:
        result = json.loads(latest.read_bytes())
        checked = result['checked_draft']
        if (result['episode'] == checked['episode'] == episode and checked['revision'] == version
                and checked['script_sha256'] == digest and checked['checked_at'] == result['checked_at']
                and re.fullmatch('[a-f0-9]{64}', checked['receipt_sha256'])
                and result['status'] in ('READY', 'CODE_ACTION_REQUIRED', 'OWNER_INPUT_REQUIRED')):
            return result['status']
    except (OSError, ValueError, KeyError, TypeError):
        pass
    return None


def preflight_alert(contract, episode, version, reason):
    try:
        proc = subprocess.run([contract['node_binary'], str(ROOT/'podcast/tools/send-ops-alert.mjs'),
                               '錄前檢查失敗', f'{episode} {version} 錄前檢查跑不起來：{reason}'],
                              stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                              timeout=20, check=True)
        action = json.loads(proc.stdout)['action']
        if action in ('notified', 'deduped', 'disabled', 'no_channel', 'config_invalid', 'claimed_elsewhere'):
            return action
    except Exception:
        pass
    return 'send_failed'


def preflight_received(contract, episode, revision):
    """Called under the receive lock, after immutable delivery. Never fail the receive."""
    version = 'r' + str(revision)
    reason = 'PREFLIGHT_STATE_ERROR'
    try:
        state = json.loads(safe(Path(contract['candidate_root'])/episode/version/'delivery-state.json').read_bytes())
        digest = state['sources']['broadcast-script.md']['sha256']
        if (state['status'] != 'DELIVERED' or state['complete'] is not True or state['episode'] != episode
                or state['revision'] != revision or not re.fullmatch('[a-f0-9]{64}', digest)):
            raise ValueError('PREFLIGHT_STATE_INVALID')
        latest = safe(Path(contract['podcast_dir'])/'data/recording-preflight'/episode/'latest.json')
        if checked_status(latest, episode, version, digest):
            return {'status': 'ALREADY_CHECKED', 'revision': version}

        # Only the receive lane owns the budget. Reserve one try per tick before launching.
        reason = 'PREFLIGHT_MARKER_ERROR'
        directory = safe(Path(contract['state_root'])/'recording-preflight'/episode/version)
        directory.mkdir(parents=True, exist_ok=True, mode=0o700)
        for attempt in range(1, PREFLIGHT_ATTEMPTS + 1):
            try:
                fd = os.open(directory/f'attempt-{attempt}', os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
            except FileExistsError:
                continue
            os.close(fd)
            break
        else:
            return {'status': 'EXHAUSTED', 'revision': version, 'attempts': PREFLIGHT_ATTEMPTS}

        try:
            subprocess.run([contract['node_binary'], str(ROOT/'podcast/tools/podcast-recording-preflight.mjs'),
                            '--received', episode, version, digest], stdin=subprocess.DEVNULL,
                           stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=45, check=False)
            reason = 'PREFLIGHT_CHILD_ERROR'
        except subprocess.TimeoutExpired:
            reason = 'PREFLIGHT_TIMEOUT'
        except Exception:
            reason = 'PREFLIGHT_LAUNCH_ERROR'
        status = checked_status(latest, episode, version, digest)
        if status:
            if status != 'READY':
                print(f'RECORDING_PREFLIGHT {episode} {version} {status}', file=sys.stderr)
            return {'status': status, 'revision': version}
        result = {'status': 'FAILED', 'revision': version, 'reason': reason, 'attempts': attempt}
        if attempt == PREFLIGHT_ATTEMPTS:
            result['notification'] = preflight_alert(contract, episode, version, reason)
    except Exception:
        # Do not leak exception text, child output, paths or script content.
        result = {'status': 'FAILED', 'revision': version, 'reason': reason}
    print(f'RECORDING_PREFLIGHT {episode} {version} {reason}', file=sys.stderr)
    return result


FRIDAY_PUB_NAME = re.compile(r'^friday-published(?:-([2-9]|[1-9]\d+))?\.json$')


def _fp_rev(name):
    match = FRIDAY_PUB_NAME.fullmatch(name)
    if match is None:
        return None
    return 1 if match[1] is None else int(match[1])


def _fp_files(directory):
    if not directory.is_dir():
        return []
    found = []
    for path in directory.iterdir():
        if not path.is_file():
            continue
        rev = _fp_rev(path.name)
        if rev is not None:
            found.append((rev, path))
    return sorted(found, key=lambda item: item[0])


def _valid_iso_date(value):
    if not isinstance(value, str):
        return None
    try:
        return datetime.date.fromisoformat(value)
    except ValueError:
        return None


def latest_aired_friday(registry, local_date):
    episodes = registry.get('episodes') if isinstance(registry, dict) else None
    if not isinstance(episodes, dict):
        return None
    rows = []
    for key, entry in episodes.items():
        if not isinstance(entry, dict):
            continue
        if not re.fullmatch(r'ep[1-9]\d*', key):
            continue
        if entry.get('slot_type') != 'fri' or entry.get('status') == 'cancelled':
            continue
        air_date = entry.get('air_date')
        if not _valid_iso_date(air_date) or air_date >= local_date:
            continue
        rows.append((air_date, int(key[2:]), key, entry))
    if not rows:
        return None
    _, _, best_key, best_entry = max(rows)
    return best_key, best_entry


def published_window(air_date_str, tz):
    air = datetime.date.fromisoformat(air_date_str)
    days_to_sunday = (6 - air.weekday()) % 7 or 7
    sunday = air + datetime.timedelta(days=days_to_sunday)
    monday = sunday + datetime.timedelta(days=1)
    end_day = sunday + datetime.timedelta(days=5)
    win_start = datetime.datetime(sunday.year, sunday.month, sunday.day, 18, 0, tzinfo=tz)
    mon_noon = datetime.datetime.combine(monday, datetime.time(12, 0), tzinfo=tz)
    win_end = datetime.datetime(end_day.year, end_day.month, end_day.day, 13, 35, tzinfo=tz)
    return win_start, mon_noon, win_end


def _write_json(path, value):
    if isinstance(value, (bytes, bytearray)):
        raw = bytes(value)
    else:
        raw = (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f'{path.name}.{os.getpid()}.tmp')
    try:
        tmp.write_bytes(raw)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def _send_friday_alert(contract, title, body):
    try:
        proc = subprocess.run(
            [contract['node_binary'], str(ROOT/'podcast/tools/send-ops-alert.mjs'), title, body],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=20,
            check=True,
        )
        action = json.loads(proc.stdout).get('action')
        if action in ('notified', 'deduped', 'disabled', 'no_channel', 'config_invalid', 'claimed_elsewhere'):
            return action
    except Exception:
        pass
    return 'send_failed'


def _save_friday_published(pub_dir, source_name, raw, now):
    digest = hashlib.sha256(raw).hexdigest()
    receipt_path = pub_dir/'receipt.json'
    if receipt_path.is_file():
        receipt = json.loads(receipt_path.read_text(encoding='utf-8'))
    else:
        receipt = {'schema': 'friday-published-receive/v1', 'files': []}
    last_same = next(
        (item for item in reversed(receipt.get('files', [])) if item.get('source_name') == source_name),
        None,
    )
    if last_same is not None and last_same.get('sha256') == digest:
        return None
    if last_same is None and (pub_dir/source_name).is_file():
        if hashlib.sha256((pub_dir/source_name).read_bytes()).hexdigest() == digest:
            return None
    if (pub_dir/source_name).exists():
        next_rev = max([rev for rev, _ in _fp_files(pub_dir)] + [1]) + 1
        target_name = f'friday-published-{next_rev}.json'
    else:
        target_name = source_name
    _write_json(pub_dir/target_name, raw)
    receipt['files'].append({
        'name': target_name,
        'source_name': source_name,
        'bytes': len(raw),
        'sha256': digest,
        'received_at': now.isoformat(),
    })
    _write_json(receipt_path, receipt)
    return target_name, digest


def run_friday_published_step(contract, now, *, drive_factory=None, send_alert=None, record_ledger=None):
    podcast_dir = safe(contract['podcast_dir'])
    tz = ZoneInfo(contract['window']['timezone'])
    reg_path = podcast_dir/'episode-registry.json'
    if not reg_path.is_file():
        return None
    registry = json.loads(reg_path.read_bytes())
    local = now.astimezone(tz)
    target = latest_aired_friday(registry, local.date().isoformat())
    if target is None:
        return None
    episode, entry = target
    win_start, mon_noon, win_end = published_window(entry['air_date'], tz)
    if not (win_start <= local < win_end):
        return None
    lock_path = safe(contract['lock_path'])
    state_path = safe(Path(contract['state_root'])/'friday-published-state.json')
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    received_root = safe(contract['received_root'])
    alert_fn = send_alert or (lambda title, body: _send_friday_alert(contract, title, body))
    saved = []
    should_poll = False
    poll_ok = False
    with os.fdopen(os.open(lock_path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600), 'a') as lock:
        lock_stat = os.fstat(lock.fileno())
        if not stat.S_ISREG(lock_stat.st_mode) or lock_stat.st_nlink != 1:
            raise ValueError('RUNTIME_INVALID_LOCK')
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return {'status': 'BUSY', 'episode': episode}
        state = json.loads(state_path.read_text(encoding='utf-8')) if state_path.is_file() else {}
        pub_dir = received_root/episode/'cards/published'
        last_str = state.get('last_drive_check_at')
        try:
            if isinstance(last_str, str):
                elapsed = (now - datetime.datetime.fromisoformat(last_str)).total_seconds()
            else:
                elapsed = 3600
        except ValueError:
            elapsed = 3600
        should_poll = elapsed >= 3600 or elapsed < 0
        if should_poll:
            state['last_drive_check_at'] = now.isoformat()
            _write_json(state_path, state)
            if drive_factory is None:
                drive_factory = module('drive_api_reader', ROOT/'podcast/tools/lib/drive-api-reader.py').open_reader
            discover = module('drive_discovery', ROOT/'podcast/tools/discover-drive-deliveries.py')
            try:
                drive = drive_factory()
                try:
                    cur_id = discover.OUTBOX_ID
                    folder_error = False
                    for part in (episode, 'cards', 'published'):
                        matches = [r for r in discover.all_items(drive, cur_id)['files'] if r.get('title') == part]
                        if len(matches) == 0:
                            cur_id = None
                            break
                        if len(matches) == 1 and discover.folder_matches(drive, matches[0], part, cur_id):
                            cur_id = matches[0]['id']
                            continue
                        alert_fn('週五圖卡回交資料夾異常', 'Drive 上的 published 資料夾有兩個或位置不對，請整理成一個')
                        folder_error = True
                        cur_id = None
                        break
                    if folder_error:
                        poll_ok = False
                    elif cur_id is None:
                        poll_ok = True
                    else:
                        rows = []
                        for item in discover.all_items(drive, cur_id)['files']:
                            rev = _fp_rev(item.get('title', ''))
                            if rev is not None:
                                rows.append((item, rev))
                        rows.sort(key=lambda pair: pair[1])
                        titles = [row['title'] for row, _ in rows]
                        dups = [title for title in titles if titles.count(title) > 1]
                        if dups:
                            alert_fn('週五圖卡回交重複檔名', f'Drive 上有兩個 {dups[0]}，請刪掉一個')
                        else:
                            downloaded = [(row['title'], drive.raw(drive.metadata(row['id']))) for row, _ in rows]
                            for title, raw in downloaded:
                                saved_item = _save_friday_published(pub_dir, title, raw, now)
                                if saved_item is not None:
                                    saved.append(saved_item[0])
                            poll_ok = True
                finally:
                    drive.close()
            except Exception as error:
                print('FRIDAY_PUBLISHED_POLL_WARN error=' + type(error).__name__, file=sys.stderr)
        reminded = state.setdefault('reminded_episodes', [])
        if int(episode[2:]) >= 88 and local >= mon_noon and not _fp_files(pub_dir) and episode not in reminded:
            action = alert_fn('週五圖卡回交提醒', f'{episode.upper()} 週日的貼文還沒交回發出去的那版；還沒發文就不用理')
            if action in ('notified', 'deduped', None, True):
                reminded.append(episode)
                _write_json(state_path, state)
    ledger_runs = []
    if poll_ok:
        if record_ledger is not None:
            ledger_runs.append(record_ledger())
        else:
            try:
                proc = subprocess.run(
                    [
                        contract['node_binary'],
                        str(ROOT/'podcast/tools/record-friday-published.mjs'),
                        '--pending',
                        '--write',
                        '--podcast-dir', str(podcast_dir),
                        '--received-root', str(received_root),
                    ],
                    stdin=subprocess.DEVNULL,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    timeout=180,
                    check=False,
                )
                ledger_runs.append({'exit': proc.returncode})
            except Exception as error:
                print('FRIDAY_PUBLISHED_LEDGER_WARN error=' + type(error).__name__, file=sys.stderr)
    return {
        'status': 'CHECKED',
        'episode': episode,
        'polled': should_poll,
        'poll_ok': poll_ok,
        'saved': saved,
        'ledger_runs': ledger_runs,
    }


PROBE_SCHEMA = 'jcv.drive-login-probe/v1'
PROBE_START_TIME = datetime.time(7, 0)
PROBE_RETRY_SECONDS = 3600
PROBE_CONNECT_SECONDS = 15.0
PROBE_TIMEOUT_SECONDS = 20.0


def probe_reason(error):
    if isinstance(error, (TimeoutError, socket.timeout)): return 'DRIVE_PROBE_TIMEOUT'
    code = stop_reason(error)
    if code == 'TOKEN_REFRESH_REJECTED' and google_reason(error) == 'invalid_grant':
        return 'TOKEN_INVALID_GRANT'
    detail = getattr(getattr(error, '__context__', None), 'detail', '')
    if code in ('TOKEN_REFRESH_TRANSPORT', 'DRIVE_READ_FAILED') and isinstance(detail, str) and detail in ('TimeoutError', 'timeout', 'transport TimeoutError', 'transport timeout'):
        return 'DRIVE_PROBE_TIMEOUT'
    return code


def _probe_needed(path, now_utc, tz):
    local = now_utc.astimezone(tz)
    if local.time() < PROBE_START_TIME: return False
    try:
        if path.is_symlink() or not path.is_file(): return True
        prev = json.loads(path.read_text(encoding='utf-8'))
        if not isinstance(prev, dict) or prev.get('schema') != PROBE_SCHEMA or type(prev.get('ok')) is not bool:
            return True
        checked_raw = prev.get('checked_at_utc')
        if not isinstance(checked_raw, str): return True
        checked = datetime.datetime.fromisoformat(checked_raw[:-1] + '+00:00' if checked_raw.endswith('Z') else checked_raw)
        if checked.tzinfo is None: return True
        checked_utc = checked.astimezone(datetime.timezone.utc)
        elapsed = (now_utc - checked_utc).total_seconds()
        if elapsed < 0: return True
        if prev['ok']: return checked_utc.astimezone(tz).date() != local.date()
        return elapsed >= PROBE_RETRY_SECONDS
    except (OSError, ValueError, UnicodeError):
        return True


def _write_probe_result(path, now_utc, ok, reason):
    if path.is_symlink(): return
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    payload = {'schema': PROBE_SCHEMA, 'checked_at_utc': now_utc.replace(microsecond=0).isoformat(),
               'ok': bool(ok), 'reason': '' if ok else str(reason)}
    raw = (json.dumps(payload, separators=(',', ':')) + '\n').encode('utf-8')
    fd, tmp_name = tempfile.mkstemp(prefix='.drive-login-probe.', suffix='.tmp', dir=str(path.parent))
    tmp = Path(tmp_name)
    try:
        with os.fdopen(fd, 'wb') as stream:
            os.fchmod(stream.fileno(), 0o600)
            stream.write(raw); stream.flush(); os.fsync(stream.fileno())
        os.replace(str(tmp), str(path))
    finally:
        tmp.unlink(missing_ok=True)


def probe_drive_login(contract, now, *, probe_path=None, drive_factory=None, timeout=None):
    try:
        tz = ZoneInfo(contract['window']['timezone'])
        now_utc = now.astimezone(datetime.timezone.utc)
        if now_utc.astimezone(tz).time() < PROBE_START_TIME: return
        path = Path(os.path.expanduser('~/.local/state/jcv-podcast/drive-login-probe.json')) if probe_path is None else Path(probe_path)
        budget = PROBE_TIMEOUT_SECONDS if timeout is None else float(timeout)
        total_deadline = time.monotonic() + budget
        connect_budget = min(PROBE_CONNECT_SECONDS, budget * 0.75)
        def outer():
            try:
                if not _probe_needed(path, now_utc, tz): return
                connect_deadline = min(total_deadline, time.monotonic() + connect_budget)
                outcome = {}
                timed_out = [False]
                def connect_worker():
                    drive = None
                    try:
                        factory = drive_factory or module('drive_api_reader', ROOT/'podcast/tools/lib/drive-api-reader.py').open_reader
                        outbox_id = module('drive_discovery', ROOT/'podcast/tools/discover-drive-deliveries.py').OUTBOX_ID
                        drive = factory()
                        if hasattr(drive, 'drive') and hasattr(drive.drive, 'read_retries'):
                            drive.drive.read_retries = 0; drive.drive.backoff = 0
                        if hasattr(drive, 'http') and hasattr(drive.http, 'opener'):
                            orig_opener = drive.http.opener
                            class _TimeoutWatchOpener:
                                def open(self, request, timeout=None):
                                    try:
                                        return orig_opener.open(request, timeout=timeout)
                                    except (TimeoutError, socket.timeout):
                                        timed_out[0] = True
                                        raise
                                    except urllib.error.URLError as err:
                                        err_reason = getattr(err, 'reason', None)
                                        if isinstance(err_reason, (TimeoutError, socket.timeout)) or type(err_reason).__name__ in ('TimeoutError', 'timeout'):
                                            timed_out[0] = True
                                        raise
                            drive.http.opener = _TimeoutWatchOpener()
                        if hasattr(drive, 'http') and hasattr(drive.http, 'request'):
                            orig_request = drive.http.request
                            def bounded_request(method, url, headers=None, body=None):
                                timed_out[0] = False
                                rem = connect_deadline - time.monotonic()
                                if rem <= 0: raise ValueError('DRIVE_PROBE_TIMEOUT')
                                drive.http.timeout = max(0.01, rem)
                                return orig_request(method, url, headers, body)
                            drive.http.request = bounded_request
                        drive.metadata(outbox_id)
                        outcome['ok'] = True
                    except BaseException as error:
                        outcome['error'] = error; outcome['ok'] = False
                    finally:
                        if drive is not None:
                            try: drive.close()
                            except BaseException: pass
                connect_thread = threading.Thread(target=connect_worker, daemon=True)
                connect_thread.start(); connect_thread.join(max(0.0, connect_deadline - time.monotonic()))
                if connect_thread.is_alive() or 'ok' not in outcome: ok, reason = False, 'DRIVE_PROBE_TIMEOUT'
                elif outcome['ok']: ok, reason = True, ''
                else:
                    reason = 'DRIVE_PROBE_TIMEOUT' if timed_out[0] else probe_reason(outcome['error'])
                    if time.monotonic() >= connect_deadline - min(0.05, connect_budget * 0.25) and reason in ('TOKEN_REFRESH_TRANSPORT', 'DRIVE_READ_FAILED'):
                        reason = 'DRIVE_PROBE_TIMEOUT'
                    ok = False
                if time.monotonic() < total_deadline:
                    _write_probe_result(path, now_utc, ok, reason)
            except BaseException:
                pass
        outer_thread = threading.Thread(target=outer, daemon=True)
        outer_thread.start()
        outer_thread.join(max(0.0, total_deadline - time.monotonic()))
    except Exception:
        pass


def _is_valid_published_today(registry, episode, local_date):
    entry = (registry.get('episodes') or {}).get(episode) if isinstance(registry, dict) else None
    if not isinstance(entry, dict) or entry.get('status') != 'published':
        return False
    if entry.get('air_date') != local_date:
        return False
    ep_num = entry.get('episode')
    return ep_num is None or ep_num == int(episode[2:])


def _has_delivered_candidate(candidate_root, episode, revision):
    try:
        state_path = safe(Path(candidate_root)/episode/('r' + str(revision))/'delivery-state.json')
        if not state_path.is_file():
            return False
        state = json.loads(state_path.read_bytes())
        return (isinstance(state, dict) and state.get('status') == 'DELIVERED'
                and state.get('episode') == episode and state.get('revision') == revision)
    except Exception:
        return False


def _parse_iso_utc(value):
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        text = value.strip()
        if text.endswith('Z'):
            text = text[:-1] + '+00:00'
        parsed = datetime.datetime.fromisoformat(text)
        if parsed.tzinfo is None:
            return None
        return parsed.astimezone(datetime.timezone.utc)
    except ValueError:
        return None


def _resolve_published_at(podcast_dir, episode, entry):
    if isinstance(entry, dict):
        ts = _parse_iso_utc(entry.get('published_at'))
        if ts is not None:
            return ts
    try:
        ep_num = entry.get('episode') if isinstance(entry, dict) else None
        if ep_num is None and re.fullmatch(r'ep[1-9]\d*', episode):
            ep_num = int(episode[2:])
        if ep_num is None:
            return None
        last_good = safe(Path(podcast_dir)/'data/rss-last-good/last-good.json')
        if not last_good.is_file():
            return None
        doc = json.loads(last_good.read_bytes())
        rss_bytes = base64.b64decode(str(doc.get('rss_base64', '')).encode('ascii'), validate=True)
        root_el = ET.fromstring(rss_bytes)
        prefix = f'EP.{ep_num}｜'
        matches = [item for item in root_el.findall('./channel/item')
                   if (item.findtext('title') or '').strip().startswith(prefix)]
        if len(matches) != 1:
            return None
        pub_text = (matches[0].findtext('pubDate') or '').strip()
        if not pub_text:
            return None
        pub_dt = email.utils.parsedate_to_datetime(pub_text)
        if pub_dt is None or pub_dt.tzinfo is None:
            return None
        return pub_dt.astimezone(datetime.timezone.utc)
    except Exception:
        return None


def _receipt_received_at(receipt_path):
    try:
        receipt = json.loads(safe(receipt_path).read_bytes())
        return _parse_iso_utc(receipt.get('at'))
    except Exception:
        return None


def _max_delivered_revision(candidate_root, episode):
    try:
        ep_dir = safe(Path(candidate_root)/episode)
        if not ep_dir.is_dir():
            return None
        found = []
        for child in ep_dir.iterdir():
            match = re.fullmatch(r'r(0|[1-9]\d*)', child.name)
            if not match or child.is_symlink() or not child.is_dir():
                continue
            rev_num = int(match[1])
            if _has_delivered_candidate(candidate_root, episode, rev_num):
                found.append(rev_num)
        return max(found) if found else None
    except Exception:
        return None


def _is_received_after_publish(is_published_today, published_at, max_delivered_rev, candidate_root, episode, rev_num, receipt_path):
    if not is_published_today:
        return False
    if _has_delivered_candidate(candidate_root, episode, rev_num):
        return False
    if published_at is not None:
        rec_at = _receipt_received_at(receipt_path)
        return rec_at is not None and rec_at > published_at
    if max_delivered_rev is not None:
        return rev_num > max_delivered_rev
    return True


def _send_ambush_tool_error_alert(contract, episode, revision, *, after_publish=False, is_published_today=False):
    try:
        title = f'韭菜之聲｜{episode.upper()} r{revision} 偷偷埋伏格式檢查失敗'
        body = '稿件已收到，格式尚未檢查。請 t11 檢查核對工具。'
        if after_publish or is_published_today:
            body += '\n這集已上架，不會換掉已播出內容（候選稿未交付）。\n請確認核對與入帳結果。'
        podcast = safe(contract['podcast_dir'])
        subprocess.run(
            [contract['node_binary'], str(podcast/'tools/send-ops-alert.mjs'), '--once', title, body],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=20, check=False,
        )
    except Exception:
        pass


def check_ambush_format_cli(contract, episode, revision, *, now, after_publish=False, check_unissued=False, is_published_today=False):
    """Run receive-time ambush format check. Never blocks receiving on tool errors."""
    argv = [
        contract['node_binary'],
        str(ROOT/'podcast/tools/check-drive-receive-ambush-format.mjs'),
        '--podcast-dir', str(contract['podcast_dir']),
        '--received-root', str(contract['received_root']),
        '--state-root', str(contract['state_root']),
        '--episode', episode,
        '--revision', str(revision),
        '--now', now.isoformat(),
    ]
    if after_publish:
        argv.append('--after-publish')
    if check_unissued:
        argv.append('--check-unissued')
    try:
        proc = subprocess.run(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                              timeout=60, check=False)
        if proc.returncode != 0:
            raise ValueError('FORMAT_CHECK_EXIT')
        value = json.loads(proc.stdout)
        if not isinstance(value, dict) or not isinstance(value.get('status'), str):
            raise ValueError('FORMAT_CHECK_BAD_JSON')
        return value
    except Exception as error:
        print('AMBUSH_FORMAT_CHECK_WARN error=' + type(error).__name__, file=sys.stderr)
        _send_ambush_tool_error_alert(contract, episode, revision, after_publish=after_publish, is_published_today=is_published_today)
        return {'status': 'TOOL_ERROR', 'episode': episode, 'revision': revision}


def _receipt_has_any_file(receipt_path):
    try:
        receipt = json.loads(safe(receipt_path).read_bytes())
        files = receipt.get('files')
        return isinstance(files, list) and len(files) > 0
    except Exception:
        return False


def _receipt_has_review(receipt_path):
    try:
        receipt = json.loads(safe(receipt_path).read_bytes())
        return any(isinstance(f, dict) and f.get('name') == 'candidate-review.md' for f in receipt.get('files', []))
    except Exception:
        return False


def run_tick(contract, contract_path, *, now=None, drive_factory=None, discover=None, deliver=deliver_cli, format_checker=None, trace=None, flush_alerts=None, friday_alert=None, record_ledger=None, probe_path=None, probe_timeout=None):
    trace = {} if trace is None else trace
    trace['stage'] = 'window'
    live_clock = now is None
    now = now if now is not None else datetime.datetime.now(datetime.timezone.utc)
    if drive_factory is None or probe_path is not None:
        probe_drive_login(contract, now, probe_path=probe_path, drive_factory=drive_factory, timeout=probe_timeout)
    if not in_window(now, contract['window']):
        pub = run_friday_published_step(contract, now, drive_factory=drive_factory, send_alert=friday_alert, record_ledger=record_ledger)
        return {'status': 'OUTSIDE_WINDOW', 'friday_published': pub} if pub is not None else {'status': 'OUTSIDE_WINDOW'}
    trace['stage'] = 'lock'
    lock_path = safe(contract['lock_path']); lock_path.parent.mkdir(parents=True, exist_ok=True)
    # Persistent inode; never unlink/steal a lock. Covers discovery and the entire 07 child.
    fd = os.open(lock_path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'a') as lock:
        if not stat.S_ISREG(os.fstat(lock.fileno()).st_mode) or os.fstat(lock.fileno()).st_nlink != 1: raise ValueError('RUNTIME_INVALID_LOCK')
        try: fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError: return {'status': 'BUSY'}
        # M8 (JP-37): discovery and every delivery child only spool their skip summaries;
        # this tick sends at most one combined alert when it ends.
        # A fresh regular file owned by this tick (mkstemp: O_EXCL, never a FIFO or someone else's file).
        # Alerting never stops receiving: if it cannot be created, the children still get a spool path
        # (so they only record, never send on their own) and report their own write failure.
        try:
            spool_fd, spool_name = tempfile.mkstemp(prefix='round-alerts-', suffix='.jsonl', dir=lock_path.parent)
            os.close(spool_fd)
            spool = Path(spool_name)
        except OSError as error:
            print('DRIVE_RECEIVE_ALERT_WARN spool_create error=' + type(error).__name__, file=sys.stderr)
            spool = lock_path.parent/('round-alerts-' + str(os.getpid()) + '.jsonl')
        previous_spool_env = os.environ.get(ROUND_ALERT_SPOOL_ENV)
        os.environ[ROUND_ALERT_SPOOL_ENV] = str(spool)
        try:
            if live_clock and not in_window(datetime.datetime.now(datetime.timezone.utc), contract['window']):
                return {'status': 'OUTSIDE_WINDOW'}
            trace['stage'] = 'registry'
            podcast_dir = safe(contract['podcast_dir'])
            registry = json.loads((podcast_dir/'episode-registry.json').read_bytes())
            episode = registry.get('active_episode')
            if not isinstance(episode, str) or not re.fullmatch(r'ep[1-9]\d*', episode): raise ValueError('RUNTIME_EPISODE_INVALID')
            # JP-24: Drive API read-only by default; codex_apps only if PODCAST_DRIVE_READER=codex-apps.
            if drive_factory is None: drive_factory = module('drive_api_reader', ROOT/'podcast/tools/lib/drive-api-reader.py').open_reader
            if discover is None: discover = module('drive_discovery', ROOT/'podcast/tools/discover-drive-deliveries.py').discover
            trace['stage'] = 'drive_open'
            drive = drive_factory()
            try:
                # Opening Apps may be slow; never start discovery after the window closes.
                if live_clock and not in_window(datetime.datetime.now(datetime.timezone.utc), contract['window']):
                    return {'status': 'OUTSIDE_WINDOW'}
                trace['stage'] = 'discover'
                selection = discover(episode, safe(contract['received_root']), safe(contract['state_root']), drive)
            finally: drive.close()
            trace['stage'] = 'selection'
            # Discovery's selected_revision remains complete-only. A readable pair
            # is a separate candidate-only delivery, never a replacement selection.
            reason = selection.get('selection_reason')
            revision = selection.get('selected_revision')
            revisions = selection.get('revisions', [])
            if any(re.search(r'AMBIGUOUS|WRONG_PARENT|NOT_ANCHORED', w) for w in selection.get('warnings', [])):
                return {'status': 'NO_LATEST_COMPLETE'}
            local_date = now.astimezone(ZoneInfo(contract['window']['timezone'])).date().isoformat()
            ep_entry = (registry.get('episodes') or {}).get(episode)
            is_friday = isinstance(ep_entry, dict) and ep_entry.get('slot_type') == 'fri'
            is_published_today = _is_valid_published_today(registry, episode, local_date)
            published_at = _resolve_published_at(podcast_dir, episode, ep_entry) if is_published_today else None
            max_delivered_rev = _max_delivered_revision(contract['candidate_root'], episode) if is_published_today else None
            check_format = format_checker or (
                lambda rev, after_pub, check_unissued: check_ambush_format_cli(
                    contract, episode, rev, now=now, after_publish=after_pub,
                    check_unissued=check_unissued, is_published_today=is_published_today,
                )
            )
            format_checks = []
            valid_revs = sorted(
                (r for r in revisions if isinstance(r, dict) and type(r.get('revision')) is int and r['revision'] >= 0),
                key=lambda r: r['revision'],
            )
            # Rule #7: only consider rounds whose receipt actually contains received files.
            non_empty_revs = [
                r for r in valid_revs
                if isinstance(r.get('receipt'), str) and Path(r['receipt']).is_file() and _receipt_has_any_file(r['receipt'])
            ]
            max_non_empty_rev = non_empty_revs[-1]['revision'] if non_empty_revs else None
            for row in non_empty_revs:
                rev_num = row['revision']
                receipt_file = row['receipt']
                after_pub = _is_received_after_publish(
                    is_published_today, published_at, max_delivered_rev,
                    contract['candidate_root'], episode, rev_num, receipt_file,
                )
                # Major #2: older pre-publish undelivered rounds must NOT be checked or reported after publish.
                if is_published_today and not after_pub and rev_num != max_non_empty_rev:
                    continue
                if not after_pub and not is_friday:
                    continue
                if not after_pub and not _receipt_has_review(receipt_file):
                    continue
                check_unissued = bool(is_published_today and is_friday and rev_num == max_non_empty_rev)
                try:
                    fmt_res = check_format(rev_num, after_pub, check_unissued)
                except Exception as error:
                    print('AMBUSH_FORMAT_CHECK_WARN error=' + type(error).__name__, file=sys.stderr)
                    _send_ambush_tool_error_alert(contract, episode, rev_num, after_publish=after_pub, is_published_today=is_published_today)
                    fmt_res = {'status': 'TOOL_ERROR', 'episode': episode, 'revision': rev_num}
                format_checks.append({'revision': rev_num, **(fmt_res if isinstance(fmt_res, dict) else {'status': 'TOOL_ERROR'})})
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
            if not targets:
                empty_res = {'status': 'NO_LATEST_COMPLETE'}
                if format_checks: empty_res['ambush_format_checks'] = format_checks
                return empty_res
            delivered = []
            checks = {}
            def rounds_so_far():
                return [{'revision': row['revision'], 'status': d.get('status'), **({'reason': d['reason']} if 'reason' in d else {})}
                        for row, d in zip(targets, delivered)]
            for row in targets:
                current = datetime.datetime.now(datetime.timezone.utc) if live_clock else now
                if not in_window(current, contract['window']):
                    rounds = rounds_so_far()
                    stopped = [r for r in rounds if r['status'] not in QUIET_DELIVERY_STATUSES]
                    closed = {'status': 'OUTSIDE_WINDOW', 'deliveries': rounds, **checks}
                    if format_checks: closed['ambush_format_checks'] = format_checks
                    # A stop that already happened is still a stop: keep it visible and non-zero.
                    if stopped: closed.update(stage='deliver', stopped_rounds=len(stopped), window_closed_before_revision=row['revision'])
                    return closed
                if _is_received_after_publish(
                    is_published_today, published_at, max_delivered_rev,
                    contract['candidate_root'], episode, row['revision'], row['receipt'],
                ):
                    delivered.append({'status': 'RECEIVED_AFTER_PUBLISH'})
                    continue
                trace['stage'] = 'deliver'
                result = deliver([contract['node_binary'], str(ROOT/'podcast/tools/run-drive-candidate-delivery.mjs'),
                    '--runtime-contract', str(contract_path), '--receipt', row['receipt'],
                    '--candidate-root', contract['candidate_root'], '--episode', episode, '--revision', str(row['revision']),
                    '--today', local_date,
                    '--selection', str(safe(contract['state_root'])/(episode+'.json'))])
                delivered.append(result)
                if row['complete'] and result['status'] == 'DELIVERED':
                    checks['preflight'] = preflight_received(contract, episode, row['revision'])
            rounds = rounds_so_far()
            stopped = [r for r in rounds if r['status'] not in QUIET_DELIVERY_STATUSES]
            top = dict(delivered[0])
            if not stopped and any(r['status'] == 'RECEIVED_AFTER_PUBLISH' for r in rounds) and not any(r['status'] == 'DELIVERED' for r in rounds):
                top['status'] = 'RECEIVED_AFTER_PUBLISH'
            out = {**top, **checks, **({'stage': 'deliver', 'stopped_rounds': len(stopped)} if stopped else {}),
                   'deliveries': rounds, 'selected_revision': revision,
                   'readable_revision': max(row['revision'] for row in targets),
                   'partial_candidates': delivered[len(selected):],
                   'latest_seen_revision': selection['latest_seen_revision'],
                   'newer_partial': [{'revision': r['revision'], 'missing': r.get('missing', [])} for r in newer if not r['complete']]}
            if format_checks: out['ambush_format_checks'] = format_checks
            return out
        finally:
            if previous_spool_env is None: os.environ.pop(ROUND_ALERT_SPOOL_ENV, None)
            else: os.environ[ROUND_ALERT_SPOOL_ENV] = previous_spool_env
            (flush_alerts or flush_round_alerts)(contract, spool)



GENERIC = 'RUNTIME_INPUT_OR_TRANSPORT_ERROR'


def stop_reason(error):
    text = str(error)
    known = re.fullmatch(r'(RUNTIME_|LIST_|CURSOR_|READONLY_|DRIVE_|CREDENTIALS_|TOKEN_)[A-Z_]+', text) and text in program_codes(TICK_SOURCES)
    return text if known else GENERIC


def failure_detail(error, trace):
    """Stage plus a redacted error class: only program-defined literals ever print."""
    text = str(error); name = type(error).__name__
    name = name if re.fullmatch(r'[A-Za-z][A-Za-z0-9]{0,63}', name) else 'Exception'
    # RPC codes print only via the decoder's type-checked int (.rpc_code), never
    # because an arbitrary message happens to look like RPC_ERROR_CODE_<digits>.
    rpc_code = getattr(error, 'rpc_code', None)
    known = (text in program_codes(TICK_SOURCES)
             or type(error) is RuntimeError and type(rpc_code) is int and text == 'RPC_ERROR_CODE_' + str(rpc_code))
    stage = trace.get('stage')
    detail = {'stage': stage if stage in STAGES else 'unknown', 'error': name + (': ' + text if known else '')}
    method = getattr(error, 'rpc_method', None)
    if method in RPC_METHODS: detail['rpc_method'] = method
    child_exit = getattr(error, 'child_exit', None)
    if type(child_exit) is int and -255 <= child_exit <= 255: detail['child_exit'] = child_exit
    return detail


STAGES = ('verify_release', 'window', 'lock', 'registry', 'drive_open', 'discover', 'selection', 'deliver')
WAITING = ('OUTSIDE_WINDOW', 'BUSY', 'NO_LATEST_COMPLETE')


def google_reason(error):
    # DriveApiReader raises ValueError(code) from None. Never forward the
    # underlying Stop.detail, which can contain an arbitrary Google message.
    stop = error.__context__
    if getattr(stop, 'code', None) != str(error): return ''
    detail = getattr(stop, 'detail', None)
    if not isinstance(detail, str): return ''
    match = re.fullmatch(r'HTTP [0-9]{3} ([a-zA-Z_]+)', detail)
    if match and match[1] in ('invalid_grant', 'invalid_client', 'invalid_request', 'invalid_scope',
                              'unauthorized_client', 'access_denied', 'UNAUTHENTICATED', 'PERMISSION_DENIED',
                              'NOT_FOUND', 'RESOURCE_EXHAUSTED', 'UNAVAILABLE', 'INTERNAL'):
        return match[1]
    return ''


def notify_stop(contract, result, google):
    stopped = next((row for row in result.get('deliveries', []) if row['status'] == 'STOPPED'), result)
    reason = stopped.get('reason')
    if reason in WAITING: return 'skipped'
    if reason not in program_codes(TICK_SOURCES) and reason not in program_codes(DELIVERY_SOURCES):
        reason = GENERIC
    stage = result.get('stage')
    if stage not in STAGES: stage = 'unknown'
    day = datetime.datetime.now(ZoneInfo(contract['window']['timezone'])).date().isoformat()
    podcast = safe(contract['podcast_dir'])
    directory = safe(podcast/'data/production-notify/ops-alert')
    directory.mkdir(parents=True, exist_ok=True)
    # Ops dedupes identical messages for only one hour. Serialize by reason
    # across ticks and remember the last successful local date, even if stage changes.
    fd = os.open(directory/('receive-' + reason + '.lock'), os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'r+b') as marker:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1: return 'send_failed'
        try: fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError: return 'claimed_elsewhere'
        if marker.read(len(day) + 1) == day.encode(): return 'deduped'
        body = ' '.join(filter(None, (day, stage, reason, google)))
        proc = subprocess.run([contract['node_binary'], str(podcast/'tools/send-ops-alert.mjs'),
                               'Drive 收稿停止', body], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, timeout=20, check=True)
        action = json.loads(proc.stdout)['action']
        if action not in ('notified', 'deduped', 'send_failed', 'disabled', 'no_channel',
                          'config_invalid', 'claimed_elsewhere'):
            return 'send_failed'
        if action in ('notified', 'deduped'):
            marker.seek(0)
            marker.write(day.encode())
            marker.truncate()
        return action


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--runtime-contract', type=Path, required=True)
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args(argv)
    trace = {'stage': 'verify_release'}
    contract = None
    google = ''
    try:
        contract = verify_release(args.runtime_contract)
        result = {'status': 'VERIFIED_ONLY'} if args.verify_only else run_tick(contract, args.runtime_contract, trace=trace)
    except Exception as error:
        result = {'status': 'STOPPED', 'reason': stop_reason(error), **failure_detail(error, trace)}
        google = google_reason(error)
    if result['status'] == 'STOPPED' or result.get('stopped_rounds'):
        # Never execute a node binary or write to a directory from an unverified contract.
        try:
            result['notification'] = notify_stop(contract, result, google) if contract else 'unverified_contract'
        except Exception:
            result['notification'] = 'send_failed'
    print(json.dumps(result))
    if result.get('stopped_rounds'): return 2
    return 0 if result['status'] in ('VERIFIED_ONLY', *WAITING, 'DELIVERED', 'PUBLISHED_ALREADY_DELIVERED', 'RECEIVED_AFTER_PUBLISH') else 2

if __name__ == '__main__': sys.exit(main())
