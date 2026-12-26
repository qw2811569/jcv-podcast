#!/usr/bin/env python3
"""Formal-only discover -> 07 tick. No model turns; source preparation is not activation."""
import sys
sys.dont_write_bytecode = True
import argparse, datetime, fcntl, hashlib, importlib.util, json, os, re, stat, subprocess, tempfile, urllib.request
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


DELIVERY_STATUSES = ('DELIVERED', 'BUSY', 'STOPPED')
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
    if result.returncode and value['status'] == 'DELIVERED': raise ValueError('RUNTIME_DELIVERY_EXIT_MISMATCH')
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


FRIDAY_POSITIONS = ('偷偷埋伏', '追高別上', '流出要避', '看戲別當佈局')
FRIDAY_PUB_NAME = re.compile(r'^friday-published(?:-([2-9]|[1-9]\d+))?\.json$')
FRIDAY_VERDICTS = ('大中', '中', '失準', '平手')


def _fp_rev(name):
    m = FRIDAY_PUB_NAME.fullmatch(name)
    return (1 if m[1] is None else int(m[1])) if m else None


def _fp_files(directory):
    if not directory.is_dir(): return []
    return sorted(((r, p) for p in directory.iterdir() if p.is_file() and (r := _fp_rev(p.name)) is not None), key=lambda x: x[0])


def _valid_iso_date(value):
    if not isinstance(value, str): return None
    try: return datetime.date.fromisoformat(value)
    except ValueError: return None


def latest_aired_friday(registry, local_date):
    episodes = registry.get('episodes') if isinstance(registry, dict) else None
    if not isinstance(episodes, dict): return None
    rows = [(r['air_date'], int(k[2:]), k, r) for k, r in episodes.items()
            if isinstance(r, dict) and re.fullmatch(r'ep[1-9]\d*', k) and r.get('slot_type') == 'fri'
            and r.get('status') != 'cancelled' and _valid_iso_date(r.get('air_date')) and r['air_date'] < local_date]
    return (max(rows)[2], max(rows)[3]) if rows else None


def published_window(air_date_str, tz):
    air = datetime.date.fromisoformat(air_date_str)
    sun = air + datetime.timedelta(days=(6 - air.weekday()) % 7 or 7)
    end_day = sun + datetime.timedelta(days=5)
    return (datetime.datetime(sun.year, sun.month, sun.day, 18, 0, tzinfo=tz),
            datetime.datetime.combine(sun + datetime.timedelta(days=1), datetime.time(12, 0), tzinfo=tz),
            datetime.datetime(end_day.year, end_day.month, end_day.day, 13, 35, tzinfo=tz))


def _reject_json_constant(_value): raise ValueError('JSON_CONSTANT_INVALID')


def validate_friday_published_bytes(raw, episode, now):
    try: data = json.loads(raw.decode('utf-8'), parse_constant=_reject_json_constant)
    except (ValueError, UnicodeError): return ['JSON 格式無法解析']
    if not isinstance(data, dict): return ['根節點必須是 JSON object']
    errors = [f'{k} 必須是 {v}' for k, v in (('schema', 'friday-published/v1'), ('episode', episode.upper()), ('platform', 'instagram')) if data.get(k) != v]
    errors += [f'{k} 缺失或為空' for k in ('publication_id', 'caption') if not isinstance(data.get(k), str) or not data[k].strip()]
    pub_at = data.get('published_at')
    if not isinstance(pub_at, str) or not pub_at.strip(): errors.append('published_at 缺失或為空')
    else:
        try:
            parsed = datetime.datetime.fromisoformat(pub_at.replace('Z', '+00:00'))
            if parsed.tzinfo is None: errors.append('published_at 缺少時區')
            elif parsed > now: errors.append('published_at 不可在未來')
        except ValueError: errors.append('published_at 格式錯誤')
    alts = data.get('alt_texts')
    if not isinstance(alts, list) or not alts or not all(isinstance(x, str) for x in alts):
        errors.append('alt_texts 必須是非空字串陣列')
    for key in ('last', 'next'):
        rows = data.get(key)
        if not isinstance(rows, list): errors.append(f'{key} 必須是陣列'); continue
        seen = set()
        for i, row in enumerate(rows):
            if not isinstance(row, dict): errors.append(f'{key}[{i}] 必須是物件'); continue
            pos, name = row.get('pos'), row.get('name')
            if pos not in FRIDAY_POSITIONS: errors.append(f'{key}[{i}].pos 無效')
            else: seen.add(pos)
            is_empty = name == '空手'
            if 'code' not in row:
                errors.append(f'{key}[{i}].code 缺失')
            else:
                code = row['code']
                if key == 'next':
                    if code is None:
                        if not is_empty: errors.append(f'next[{i}].code 為 null 但 name 是「{name}」不是空手')
                    elif is_empty or not isinstance(code, str) or not re.fullmatch(r'\d{4}', code):
                        errors.append(f'next[{i}].code 無效')
                elif not isinstance(code, str) or not re.fullmatch(r'\d{4}', code):
                    errors.append(f'last[{i}].code 無效')
            if not isinstance(name, str) or not name.strip(): errors.append(f'{key}[{i}].name 缺失')
            if key == 'last' and row.get('verdict') not in FRIDAY_VERDICTS: errors.append(f'last[{i}].verdict 無效')
        if key == 'next' and (missing := [p for p in FRIDAY_POSITIONS if p not in seen]):
            errors.append(f'next 缺少位置：{"、".join(missing)}')
    return errors


def _write_json(path, value):
    raw = value if isinstance(value, (bytes, bytearray)) else (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode('utf-8')
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f'{path.name}.{os.getpid()}.tmp')
    try: tmp.write_bytes(raw); tmp.replace(path)
    finally: tmp.unlink(missing_ok=True)


def _send_friday_alert(contract, title, body):
    try:
        proc = subprocess.run([contract['node_binary'], str(ROOT/'podcast/tools/send-ops-alert.mjs'), title, body],
                              stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=20, check=True)
        action = json.loads(proc.stdout).get('action')
        if action in ('notified', 'deduped', 'disabled', 'no_channel', 'config_invalid', 'claimed_elsewhere'): return action
    except Exception: pass
    return 'send_failed'


def _fp_latest(pub_dir):
    files = _fp_files(pub_dir)
    return files[-1][1] if files else None


def _pair_sha_sig(received_root, source_ep, reveal_ep):
    s = _fp_latest(received_root/source_ep/'cards/published')
    r = _fp_latest(received_root/reveal_ep/'cards/published')
    if s is None or r is None: return None
    return f'{hashlib.sha256(s.read_bytes()).hexdigest()}:{hashlib.sha256(r.read_bytes()).hexdigest()}'


def _recorded_pair_sig(podcast_dir, source_ep):
    p = podcast_dir/source_ep/'friday-published/result.json'
    if not p.is_file(): return None
    try:
        d = json.loads(p.read_bytes())
        s, r = d.get('source_sha256'), d.get('reveal_sha256')
        return f'{s}:{r}' if isinstance(s, str) and isinstance(r, str) else None
    except (ValueError, OSError): return None


def _save_friday_published(pub_dir, source_name, raw, now):
    digest = hashlib.sha256(raw).hexdigest()
    receipt_path = pub_dir/'receipt.json'
    receipt = json.loads(receipt_path.read_text(encoding='utf-8')) if receipt_path.is_file() else {'schema': 'friday-published-receive/v1', 'files': []}
    last_same_source = next((item for item in reversed(receipt.get('files', [])) if item.get('source_name') == source_name), None)
    if last_same_source is not None and last_same_source.get('sha256') == digest: return None
    if last_same_source is None and (pub_dir/source_name).is_file() and hashlib.sha256((pub_dir/source_name).read_bytes()).hexdigest() == digest:
        return None
    existing = _fp_files(pub_dir)
    target_name = f'friday-published-{max([r for r, _ in existing] + [1]) + 1}.json' if (pub_dir/source_name).exists() else source_name
    _write_json(pub_dir/target_name, raw)
    receipt['files'].append({'name': target_name, 'source_name': source_name, 'bytes': len(raw), 'sha256': digest, 'received_at': now.isoformat()})
    _write_json(receipt_path, receipt)
    return target_name, digest


def _ledger_candidates(registry, received_root, podcast_dir, recorded_eps, saved_ep, *, incomplete=(), pending_drift=(), drift_notified=None):
    drift_notified = drift_notified or {}
    eps = registry.get('episodes') or {}
    by_date = {}
    for k, r in eps.items():
        if isinstance(r, dict) and r.get('slot_type') == 'fri' and isinstance(r.get('air_date'), str):
            by_date.setdefault(r['air_date'], []).append((k, r))
    out = []
    for k, r in sorted(eps.items()):
        if not (isinstance(r, dict) and r.get('slot_type') == 'fri' and r.get('status') != 'cancelled'): continue
        if not _fp_files(received_root/k/'cards/published') or not (air := _valid_iso_date(r.get('air_date'))): continue
        rev_all = by_date.get((air + datetime.timedelta(days=7)).isoformat(), [])
        rev_active = [ek for ek, er in rev_all if er.get('status') != 'cancelled']
        rev_cancelled = any(er.get('status') == 'cancelled' for _, er in rev_all)
        later_local = any(isinstance(lr, dict) and lr.get('slot_type') == 'fri' and lr.get('status') != 'cancelled'
                          and int(lk[2:]) > int(k[2:]) and _fp_files(received_root/lk/'cards/published')
                          for lk, lr in eps.items() if re.fullmatch(r'ep[1-9]\d*', lk))
        pair_ready = len(rev_active) == 1 and bool(_fp_files(received_root/rev_active[0]/'cards/published'))
        if k in incomplete or (len(rev_active) == 1 and rev_active[0] in incomplete): continue
        if k not in recorded_eps and (pair_ready or rev_cancelled or later_local):
            out.append((k, rev_active[0] if len(rev_active) == 1 else None))
        elif k in recorded_eps and pair_ready:
            rev_ep = rev_active[0]
            cur_sig, rec_sig = _pair_sha_sig(received_root, k, rev_ep), _recorded_pair_sig(podcast_dir, k)
            needs_drift = cur_sig is not None and rec_sig is not None and cur_sig != rec_sig and drift_notified.get(k) != cur_sig
            if saved_ep in (k, rev_ep) or k in pending_drift or needs_drift:
                out.append((k, rev_ep))
    return out


def _record_friday_fetch_timeout(podcast_dir, episode, now, alert_fn):
    state_file = podcast_dir/'data/production-notify/friday-published-fetch'/f'{episode}.json'
    first_dt, tracker = now, {}
    if state_file.is_file():
        try:
            tracker = json.loads(state_file.read_text(encoding='utf-8'))
            if not isinstance(tracker, dict): tracker = {}
            parsed = datetime.datetime.fromisoformat(tracker['first_failed_at'])
            if parsed.tzinfo is not None and parsed < first_dt: first_dt = parsed
        except (ValueError, KeyError, OSError): tracker = {}
    else:
        _write_json(state_file, {'first_failed_at': now.isoformat()})
    if tracker.get('alerted_at'): return
    if (now - first_dt).total_seconds() >= 86400:
        if alert_fn('週五圖卡官方價格抓取逾時', f'{episode.upper()} 連續超過 24 小時抓不到官方價格：子程序逾時') in ('notified', 'deduped', None, True):
            _write_json(state_file, {'first_failed_at': first_dt.isoformat(), 'alerted_at': now.isoformat()})


def run_friday_published_step(contract, now, *, drive_factory=None, send_alert=None, record_ledger=None):
    podcast_dir, tz = safe(contract['podcast_dir']), ZoneInfo(contract['window']['timezone'])
    reg_path = podcast_dir/'episode-registry.json'
    if not reg_path.is_file(): return None
    registry, local = json.loads(reg_path.read_bytes()), now.astimezone(tz)
    target = latest_aired_friday(registry, local.date().isoformat())
    if target is None: return None
    episode, entry = target
    win_start, mon_noon, win_end = published_window(entry['air_date'], tz)
    if not (win_start <= local < win_end): return None
    lock_path = safe(contract['lock_path']); lock_path.parent.mkdir(parents=True, exist_ok=True)
    state_path = safe(Path(contract['state_root'])/'friday-published-state.json')
    alert_fn = send_alert or (lambda t, b: _send_friday_alert(contract, t, b))
    received_root = safe(contract['received_root'])
    saved, candidates, should_poll, recorded_eps = [], [], False, set()
    with os.fdopen(os.open(lock_path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600), 'a') as lock:
        if not stat.S_ISREG(os.fstat(lock.fileno()).st_mode) or os.fstat(lock.fileno()).st_nlink != 1: raise ValueError('RUNTIME_INVALID_LOCK')
        try: fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError: return {'status': 'BUSY', 'episode': episode}
        state = json.loads(state_path.read_text(encoding='utf-8')) if state_path.is_file() else {}
        pub_dir, last_str = received_root/episode/'cards/published', state.get('last_drive_check_at')
        incomplete = set(state.get('incomplete_poll_episodes', []))
        try: elapsed = (now - datetime.datetime.fromisoformat(last_str)).total_seconds() if isinstance(last_str, str) else 3600
        except ValueError: elapsed = 3600
        should_poll = elapsed >= 3600 or elapsed < 0
        if should_poll:
            state['last_drive_check_at'] = now.isoformat(); _write_json(state_path, state)
            if drive_factory is None: drive_factory = module('drive_api_reader', ROOT/'podcast/tools/lib/drive-api-reader.py').open_reader
            discover = module('drive_discovery', ROOT/'podcast/tools/discover-drive-deliveries.py')
            try:
                drive = drive_factory()
                try:
                    cur_id = discover.OUTBOX_ID
                    for part in (episode, 'cards', 'published'):
                        matches = [r for r in discover.all_items(drive, cur_id)['files'] if r.get('title') == part]
                        if len(matches) != 1 or not discover.folder_matches(drive, matches[0], part, cur_id): cur_id = None; break
                        cur_id = matches[0]['id']
                    if cur_id is not None:
                        rows = sorted(((r, rev) for r in discover.all_items(drive, cur_id)['files'] if (rev := _fp_rev(r.get('title', ''))) is not None), key=lambda x: x[1])
                        for row, _ in rows:
                            raw = drive.raw(drive.metadata(row['id']))
                            if saved_item := _save_friday_published(pub_dir, row['title'], raw, now):
                                saved.append(saved_item[0])
                finally: drive.close()
                incomplete.discard(episode)
                state['incomplete_poll_episodes'] = sorted(incomplete)
                state['last_drive_success_at'] = now.isoformat(); _write_json(state_path, state)
            except Exception as error:
                incomplete.add(episode)
                state['incomplete_poll_episodes'] = sorted(incomplete); _write_json(state_path, state)
                print('FRIDAY_PUBLISHED_POLL_WARN error=' + type(error).__name__, file=sys.stderr)
        alerted, dirty = state.setdefault('format_alerted', []), False
        for _, fp_path in _fp_files(pub_dir):
            raw = fp_path.read_bytes()
            digest = hashlib.sha256(raw).hexdigest()
            if digest in alerted: continue
            if errors := validate_friday_published_bytes(raw, episode, now):
                if alert_fn('週五圖卡回交格式錯誤', f'{episode.upper()} {fp_path.name} 欄位錯誤：{"；".join(errors)}') in ('notified', 'deduped', None, True):
                    alerted.append(digest); dirty = True
        if dirty: _write_json(state_path, state)
        reminded = state.setdefault('reminded_episodes', [])
        if int(episode[2:]) >= 88 and local >= mon_noon and not _fp_files(pub_dir) and episode not in reminded:
            if alert_fn('週五圖卡回交提醒', f'{episode.upper()} 週日的貼文還沒交回發出去的那版；還沒發文就不用理') in ('notified', 'deduped', None, True):
                reminded.append(episode); _write_json(state_path, state)
        history_path = podcast_dir/'tools/biaotai-history.json'
        try: recorded_eps = {str(r.get('episode', '')).lower() for r in json.loads(history_path.read_bytes()).get('friday_published_results', []) if isinstance(r, dict)} if history_path.is_file() else set()
        except (ValueError, OSError): recorded_eps = set()
        candidates = _ledger_candidates(
            registry, received_root, podcast_dir, recorded_eps, episode if saved else None,
            incomplete=incomplete, pending_drift=set(state.get('pending_drift_episodes', [])),
            drift_notified=state.get('drift_notified', {}),
        )
    ledger_runs, drift_updates = [], []
    for k, rev_ep in candidates:
        cur_sig = _pair_sha_sig(received_root, k, rev_ep) if rev_ep else None
        res_obj = None
        if record_ledger is not None:
            res_obj = record_ledger(k)
            ledger_runs.append(res_obj)
        else:
            try:
                proc = subprocess.run([contract['node_binary'], str(ROOT/'podcast/tools/record-friday-published.mjs'),
                                       k, '--write', '--podcast-dir', str(podcast_dir), '--received-root', str(received_root)],
                                      stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=180, check=False)
                ledger_runs.append({'episode': k, 'exit': proc.returncode})
                try: res_obj = json.loads(proc.stdout.decode('utf-8'))
                except (ValueError, UnicodeError): res_obj = None
            except subprocess.TimeoutExpired:
                _record_friday_fetch_timeout(podcast_dir, k, now, alert_fn)
                ledger_runs.append({'episode': k, 'timeout': True})
            except Exception as error: print('FRIDAY_PUBLISHED_LEDGER_WARN error=' + type(error).__name__, file=sys.stderr)
        if k in recorded_eps:
            st = res_obj.get('status') if isinstance(res_obj, dict) else None
            act = res_obj.get('alert_action') if isinstance(res_obj, dict) else None
            if (st == 'POST_LEDGER_DRIFT' and act in ('notified', 'deduped', 'disabled', 'no_channel')) or st in ('ALREADY_RECORDED', 'RECORDED'):
                drift_updates.append((k, cur_sig, True))
            else:
                drift_updates.append((k, cur_sig, False))
    if drift_updates:
        try:
            with os.fdopen(os.open(lock_path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600), 'a') as lock:
                fcntl.flock(lock, fcntl.LOCK_EX)
                state = json.loads(state_path.read_text(encoding='utf-8')) if state_path.is_file() else {}
                pending = set(state.get('pending_drift_episodes', []))
                notified = dict(state.get('drift_notified', {}))
                for k, cur_sig, done in drift_updates:
                    if done:
                        pending.discard(k)
                        if cur_sig: notified[k] = cur_sig
                    else:
                        pending.add(k)
                state['pending_drift_episodes'] = sorted(pending)
                state['drift_notified'] = notified
                _write_json(state_path, state)
        except Exception as error:
            print('FRIDAY_PUBLISHED_DRIFT_STATE_WARN error=' + type(error).__name__, file=sys.stderr)
    return {'status': 'CHECKED', 'episode': episode, 'polled': should_poll, 'saved': saved, 'ledger_runs': ledger_runs}


def run_tick(contract, contract_path, *, now=None, drive_factory=None, discover=None, deliver=deliver_cli, trace=None, flush_alerts=None, friday_alert=None, record_ledger=None):
    trace = {} if trace is None else trace
    trace['stage'] = 'window'
    live_clock = now is None
    now = now if now is not None else datetime.datetime.now(datetime.timezone.utc)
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
            checks = {}
            def rounds_so_far():
                return [{'revision': row['revision'], 'status': d.get('status'), **({'reason': d['reason']} if 'reason' in d else {})}
                        for row, d in zip(targets, delivered)]
            for row in targets:
                current = datetime.datetime.now(datetime.timezone.utc) if live_clock else now
                if not in_window(current, contract['window']):
                    rounds = rounds_so_far()
                    stopped = [r for r in rounds if r['status'] not in ('DELIVERED', 'BUSY')]
                    closed = {'status': 'OUTSIDE_WINDOW', 'deliveries': rounds, **checks}
                    # A stop that already happened is still a stop: keep it visible and non-zero.
                    if stopped: closed.update(stage='deliver', stopped_rounds=len(stopped), window_closed_before_revision=row['revision'])
                    return closed
                trace['stage'] = 'deliver'
                result = deliver([contract['node_binary'], str(ROOT/'podcast/tools/run-drive-candidate-delivery.mjs'),
                    '--runtime-contract', str(contract_path), '--receipt', row['receipt'],
                    '--candidate-root', contract['candidate_root'], '--episode', episode, '--revision', str(row['revision']),
                    '--selection', str(safe(contract['state_root'])/(episode+'.json'))])
                delivered.append(result)
                if row['complete'] and result['status'] == 'DELIVERED':
                    checks['preflight'] = preflight_received(contract, episode, row['revision'])
            rounds = rounds_so_far()
            stopped = [r for r in rounds if r['status'] not in ('DELIVERED', 'BUSY')]
            return {**delivered[0], **checks, **({'stage': 'deliver', 'stopped_rounds': len(stopped)} if stopped else {}),
                    'deliveries': rounds, 'selected_revision': revision,
                    'readable_revision': max(row['revision'] for row in targets),
                    'partial_candidates': delivered[len(selected):],
                    'latest_seen_revision': selection['latest_seen_revision'],
                    'newer_partial': [{'revision': r['revision'], 'missing': r.get('missing', [])} for r in newer if not r['complete']]}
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
    return 0 if result['status'] in ('VERIFIED_ONLY', *WAITING, 'DELIVERED') else 2

if __name__ == '__main__': sys.exit(main())
