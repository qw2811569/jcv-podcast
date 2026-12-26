#!/usr/bin/env python3
"""Poll Wednesday 15:35–16:30 (+ supplement to 17:10) / Friday 15:35–16:00 (+ supplement to 16:30) / 18:40–19:35 Taipei; no Drive/model/lane writes."""
import sys
sys.dont_write_bytecode = True
import argparse, base64, datetime, hashlib, importlib.util, json, os, re, stat, subprocess, time, uuid
from pathlib import Path

status_spec = importlib.util.spec_from_file_location('feed_status', Path(__file__).parent/'lib/feed-status.py')
feed_status = importlib.util.module_from_spec(status_spec); status_spec.loader.exec_module(feed_status)

TAIPEI = datetime.timezone(datetime.timedelta(hours=8))
MAC_LOCAL = 'mac-local/v1'
MAC_TEMPORARY_IO = {'LOCAL_SOURCE_IO_' + code for code in ('EAGAIN', 'EBUSY', 'ESTALE', 'ETIMEDOUT')}
SNAPSHOT_HISTORY_FILE = 'snapshot-history.jsonl'
QUARANTINE_DIR = '.snapshot-prune-quarantine'
_SNAPSHOT_NAME = re.compile(r'^[0-9]{2,}(?:-nobrief)?-snapshot\.json$')


def _safe_close(fd, label):
    """Close an fd without allowing cleanup OSError to abort the feed."""
    try:
        os.close(fd)
    except OSError as error:
        _warn_snapshot_history(f'SNAPSHOT_CLEANUP_CLOSE_FAILED ({label}): {type(error).__name__}: {error}')


def _reject_json_constant(token):
    raise ValueError(f'SNAPSHOT_NON_STANDARD_JSON_CONSTANT: {token}')


def _open_run_dir_fd(run_dir, *, expected_identity=None):
    """Open run_dir non-blocking without following symlinks and optionally verify (st_dev, st_ino)."""
    flags = (os.O_RDONLY | getattr(os, 'O_DIRECTORY', 0)
             | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0))
    try:
        dir_fd = os.open(run_dir, flags)
    except OSError as error:
        return None, feed_status.redact(f'{type(error).__name__}: {error}')
    if expected_identity is not None:
        try:
            info = os.fstat(dir_fd)
        except OSError as error:
            _safe_close(dir_fd, 'run_dir')
            return None, feed_status.redact(f'{type(error).__name__}: {error}')
        if (info.st_dev, info.st_ino) != expected_identity:
            _safe_close(dir_fd, 'run_dir')
            return None, 'RUN_DIR_IDENTITY_CHANGED'
    return dir_fd, None


def _read_snapshot_once(path, *, dir_fd=None):
    """Read a regular snapshot file once (non-blocking, strict JSON) and capture its file identity."""
    flags = os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0)
    target = path.name if dir_fd is not None else path
    fd = os.open(target, flags, dir_fd=dir_fd) if dir_fd is not None else os.open(target, flags)
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode):
            raise ValueError('SNAPSHOT_NOT_REGULAR_FILE')
        chunks = []
        while True:
            chunk = os.read(fd, 1024 * 1024)
            if not chunk:
                break
            chunks.append(chunk)
        raw = b''.join(chunks)
    finally:
        _safe_close(fd, 'snapshot')
    size = len(raw)
    if size != info.st_size:
        raise ValueError('SNAPSHOT_CHANGED_DURING_READ')
    digest = hashlib.sha256(raw).hexdigest()
    payload = json.loads(raw, parse_constant=_reject_json_constant)
    del raw
    meta = {
        'size': size,
        'sha256': digest,
        'dev': info.st_dev,
        'ino': info.st_ino,
        'mtime_ns': info.st_mtime_ns,
    }
    return payload, meta


def _identity_matches(info, meta):
    return (
        meta is not None
        and stat.S_ISREG(info.st_mode)
        and info.st_dev == meta.get('dev')
        and info.st_ino == meta.get('ino')
        and info.st_size == meta.get('size')
        and info.st_mtime_ns == meta.get('mtime_ns')
    )


def _is_valid_snapshot_payload(payload, *, expected_episode, air_date, slot):
    """Confirm parsed snapshot matches expected episode identity, active_episode, air date, and slot."""
    if not isinstance(payload, dict):
        return False
    episode = payload.get('episode')
    if not isinstance(episode, str) or not re.fullmatch(r'ep[1-9][0-9]*', episode):
        return False
    if expected_episode is not None and episode != expected_episode:
        return False
    if payload.get('active_episode') != episode:
        return False
    entry = payload.get('registry_entry')
    if not isinstance(entry, dict):
        return False
    if entry.get('air_date') != air_date or entry.get('slot_type') != slot:
        return False
    if 'episode' in entry and (type(entry['episode']) is not int or entry['episode'] != int(episode[2:])):
        return False
    return True


def _ready_pinned_snapshot(dir_fd):
    """Return (pinned_path_or_None, receipt_ok) using a pinned directory fd. Fail-safe on error."""
    flags = os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0)
    try:
        fd = os.open('ready.json', flags, dir_fd=dir_fd)
    except FileNotFoundError:
        return None, True
    except OSError:
        return None, False
    try:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode):
            return None, False
        chunks = []
        while True:
            chunk = os.read(fd, 64 * 1024)
            if not chunk:
                break
            chunks.append(chunk)
        value = json.loads(b''.join(chunks), parse_constant=_reject_json_constant)
    except (OSError, ValueError):
        return None, False
    finally:
        _safe_close(fd, 'ready.json')
    if not isinstance(value, dict):
        return None, False
    pinned = value.get('formal_snapshot')
    if isinstance(pinned, str) and pinned:
        return Path(pinned), True
    return None, True


def _warn_snapshot_history(message):
    try:
        print(feed_status.redact(message), file=sys.stderr, flush=True)
    except OSError:
        pass


def _open_snapshot_history(dir_fd, *, protected_inodes, history_identity=None):
    """Open snapshot-history.jsonl non-blocking via dir_fd; refuse symlinks, FIFOs, hardlinks, and aliases."""
    flags = (os.O_CREAT | os.O_APPEND | os.O_WRONLY
             | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0))
    try:
        fd = os.open(SNAPSHOT_HISTORY_FILE, flags, 0o600, dir_fd=dir_fd)
    except OSError as error:
        return None, None, feed_status.redact(f'{type(error).__name__}: {error}')
    try:
        info = os.fstat(fd)
    except OSError as error:
        _safe_close(fd, 'history')
        return None, None, feed_status.redact(f'{type(error).__name__}: {error}')
    if not stat.S_ISREG(info.st_mode):
        _safe_close(fd, 'history')
        return None, None, 'HISTORY_NOT_REGULAR_FILE'
    if info.st_nlink != 1:
        _safe_close(fd, 'history')
        return None, None, 'HISTORY_HARDLINK_REFUSED'
    if info.st_uid != os.getuid():
        _safe_close(fd, 'history')
        return None, None, 'HISTORY_OWNER_MISMATCH'
    ident = (info.st_dev, info.st_ino)
    if ident in protected_inodes:
        _safe_close(fd, 'history')
        return None, None, 'HISTORY_ALIAS_PROTECTED_SNAPSHOT'
    if history_identity is not None and ident != history_identity:
        _safe_close(fd, 'history')
        return None, None, 'HISTORY_IDENTITY_CHANGED'
    return fd, ident, None


def _open_quarantine_dir_fd(dir_fd, *, expected_identity=None):
    """Ensure and open the private per-run quarantine directory via dir_fd."""
    try:
        os.mkdir(QUARANTINE_DIR, 0o700, dir_fd=dir_fd)
    except FileExistsError:
        pass
    except OSError as error:
        return None, None, feed_status.redact(f'{type(error).__name__}: {error}')
    flags = (os.O_RDONLY | getattr(os, 'O_DIRECTORY', 0)
             | getattr(os, 'O_NOFOLLOW', 0) | getattr(os, 'O_NONBLOCK', 0))
    try:
        q_fd = os.open(QUARANTINE_DIR, flags, dir_fd=dir_fd)
    except OSError as error:
        return None, None, feed_status.redact(f'{type(error).__name__}: {error}')
    try:
        info = os.fstat(q_fd)
    except OSError as error:
        _safe_close(q_fd, 'quarantine_dir')
        return None, None, feed_status.redact(f'{type(error).__name__}: {error}')
    ident = (info.st_dev, info.st_ino)
    if not stat.S_ISDIR(info.st_mode):
        _safe_close(q_fd, 'quarantine_dir')
        return None, None, 'QUARANTINE_NOT_DIR'
    if info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o700:
        _safe_close(q_fd, 'quarantine_dir')
        return None, None, 'QUARANTINE_PERMISSIONS_INVALID'
    if expected_identity is not None and ident != expected_identity:
        _safe_close(q_fd, 'quarantine_dir')
        return None, None, 'QUARANTINE_IDENTITY_CHANGED'
    return q_fd, ident, None


def _write_history_line(fd, entry):
    """Write and fsync one JSONL record to a verified regular file fd without raising."""
    line = (json.dumps(entry, ensure_ascii=False) + '\n').encode('utf-8')
    try:
        view = memoryview(line)
        while view:
            written = os.write(fd, view)
            view = view[written:]
        os.fsync(fd)
        return True, None
    except OSError as error:
        return False, feed_status.redact(f'{type(error).__name__}: {error}')


def _prune_superseded_snapshots(run_dir, owned_snapshots, *, keep_paths, replaced_by,
                                run_identity=None, prune_state=None, replaced_by_meta=None):
    """Delete superseded snapshots created in this run using quarantine rename + inode checks; never raise."""
    state = prune_state if prune_state is not None else {}
    if state.get('history_failed'):
        _warn_snapshot_history('SNAPSHOT_PRUNE_SKIPPED: HISTORY_FAILED_PREVIOUSLY')
        return
    protected = set(keep_paths) | {replaced_by}
    candidates = [(cand, meta) for cand, meta in list(owned_snapshots.items()) if cand not in protected]
    if not candidates:
        return
    dir_fd, dir_err = _open_run_dir_fd(run_dir, expected_identity=run_identity)
    if dir_fd is None:
        _warn_snapshot_history(f'SNAPSHOT_PRUNE_SKIPPED: {dir_err}')
        return
    try:
        # Re-verify replaced_by is still the exact verified file before deleting anything old.
        rep_meta = replaced_by_meta if replaced_by_meta is not None else owned_snapshots.get(replaced_by)
        if replaced_by.parent != run_dir or not _SNAPSHOT_NAME.fullmatch(replaced_by.name) or rep_meta is None:
            _warn_snapshot_history('SNAPSHOT_PRUNE_SKIPPED: REPLACED_BY_UNVERIFIED')
            return
        try:
            rep_info = os.lstat(replaced_by.name, dir_fd=dir_fd)
        except OSError:
            _warn_snapshot_history('SNAPSHOT_PRUNE_SKIPPED: REPLACED_BY_UNVERIFIED')
            return
        if not _identity_matches(rep_info, rep_meta):
            _warn_snapshot_history('SNAPSHOT_PRUNE_SKIPPED: REPLACED_BY_UNVERIFIED')
            return
        replaced_by_id = (rep_info.st_dev, rep_info.st_ino)

        pinned, ready_ok = _ready_pinned_snapshot(dir_fd)
        pinned_id = None
        if pinned is not None and pinned.parent == run_dir:
            try:
                p_info = os.lstat(pinned.name, dir_fd=dir_fd)
                if stat.S_ISREG(p_info.st_mode):
                    pinned_id = (p_info.st_dev, p_info.st_ino)
            except OSError:
                pinned_id = None

        protected_inodes = {replaced_by_id}
        if pinned_id is not None:
            protected_inodes.add(pinned_id)
        for meta in owned_snapshots.values():
            if isinstance(meta, dict) and 'dev' in meta and 'ino' in meta:
                protected_inodes.add((meta['dev'], meta['ino']))

        history_fd, hist_id, history_err = _open_snapshot_history(
            dir_fd, protected_inodes=protected_inodes, history_identity=state.get('history_identity'),
        )
        if history_fd is None:
            _warn_snapshot_history(f'SNAPSHOT_HISTORY_UNAVAILABLE: {history_err}')
            return
        state['history_identity'] = hist_id
        try:
            q_fd, q_id, q_err = _open_quarantine_dir_fd(
                dir_fd, expected_identity=state.get('quarantine_identity'),
            )
            if q_fd is None:
                _warn_snapshot_history(f'SNAPSHOT_QUARANTINE_UNAVAILABLE: {q_err}')
                return
            state['quarantine_identity'] = q_id
            try:
                now_taipei = datetime.datetime.now(TAIPEI).isoformat()

                def write_or_fail(event):
                    if state.get('history_failed'):
                        return False
                    ok, write_err = _write_history_line(history_fd, event)
                    if not ok:
                        state['history_failed'] = True
                        _warn_snapshot_history(f'SNAPSHOT_HISTORY_WRITE_FAILED: {write_err}')
                        return False
                    return True

                for candidate, meta in candidates:
                    if state.get('history_failed'):
                        break
                    base = {
                        'file': candidate.name,
                        'bytes': meta['size'],
                        'sha256': meta['sha256'],
                        'time_taipei': now_taipei,
                        'replaced_by': replaced_by.name,
                    }
                    if not ready_ok:
                        if not write_or_fail({'action': 'snapshot_delete_skipped', **base, 'reason': 'READY_RECEIPT_UNREADABLE'}):
                            break
                        continue
                    if pinned is not None and (candidate == pinned or str(candidate) == str(pinned)):
                        continue
                    if candidate.parent != run_dir:
                        owned_snapshots.pop(candidate, None)
                        if not write_or_fail({'action': 'snapshot_delete_skipped', **base, 'reason': 'OUTSIDE_RUN_DIR'}):
                            break
                        continue
                    if not _SNAPSHOT_NAME.fullmatch(candidate.name):
                        owned_snapshots.pop(candidate, None)
                        if not write_or_fail({'action': 'snapshot_delete_skipped', **base, 'reason': 'INVALID_SNAPSHOT_NAME'}):
                            break
                        continue
                    try:
                        info = os.lstat(candidate.name, dir_fd=dir_fd)
                    except OSError as error:
                        owned_snapshots.pop(candidate, None)
                        if not write_or_fail({
                            'action': 'snapshot_delete_failed',
                            **base,
                            'error': feed_status.redact(f'{type(error).__name__}: {error}'),
                        }):
                            break
                        continue
                    if stat.S_ISLNK(info.st_mode):
                        owned_snapshots.pop(candidate, None)
                        if not write_or_fail({'action': 'snapshot_delete_skipped', **base, 'reason': 'SYMLINK'}):
                            break
                        continue
                    if stat.S_ISDIR(info.st_mode):
                        owned_snapshots.pop(candidate, None)
                        if not write_or_fail({'action': 'snapshot_delete_skipped', **base, 'reason': 'DIRECTORY'}):
                            break
                        continue
                    if not stat.S_ISREG(info.st_mode):
                        owned_snapshots.pop(candidate, None)
                        if not write_or_fail({'action': 'snapshot_delete_skipped', **base, 'reason': 'NOT_REGULAR_FILE'}):
                            break
                        continue
                    cand_id = (info.st_dev, info.st_ino)
                    if cand_id == replaced_by_id or (pinned_id is not None and cand_id == pinned_id):
                        continue
                    if not _identity_matches(info, meta):
                        owned_snapshots.pop(candidate, None)
                        if not write_or_fail({'action': 'snapshot_delete_skipped', **base, 'reason': 'SNAPSHOT_IDENTITY_CHANGED'}):
                            break
                        continue
                    # Write durable intent BEFORE moving or deleting the candidate.
                    if not write_or_fail({'action': 'snapshot_delete_intent', **base}):
                        break
                    # Atomically move into private quarantine directory before final verification and unlink.
                    q_name = f'{uuid.uuid4().hex}-{candidate.name}'
                    try:
                        os.rename(candidate.name, q_name, src_dir_fd=dir_fd, dst_dir_fd=q_fd)
                    except OSError as error:
                        owned_snapshots.pop(candidate, None)
                        if not write_or_fail({
                            'action': 'snapshot_delete_failed',
                            **base,
                            'error': feed_status.redact(f'{type(error).__name__}: {error}'),
                        }):
                            break
                        continue
                    try:
                        q_info = os.lstat(q_name, dir_fd=q_fd)
                    except OSError as error:
                        owned_snapshots.pop(candidate, None)
                        if not write_or_fail({
                            'action': 'snapshot_delete_failed',
                            **base,
                            'error': feed_status.redact(f'{type(error).__name__}: {error}'),
                        }):
                            break
                        continue
                    q_id_entry = (q_info.st_dev, q_info.st_ino)
                    if (not _identity_matches(q_info, meta)
                            or q_id_entry == replaced_by_id
                            or (pinned_id is not None and q_id_entry == pinned_id)):
                        # Non-clobber restore: only re-link if destination name is absent.
                        try:
                            os.link(q_name, candidate.name, src_dir_fd=q_fd, dst_dir_fd=dir_fd)
                            os.unlink(q_name, dir_fd=q_fd)
                        except OSError as restore_err:
                            _warn_snapshot_history(
                                f'SNAPSHOT_QUARANTINE_RESTORE_SKIPPED ({candidate.name}): {type(restore_err).__name__}: {restore_err}'
                            )
                        owned_snapshots.pop(candidate, None)
                        if not write_or_fail({
                            'action': 'snapshot_delete_skipped',
                            **base,
                            'reason': 'SNAPSHOT_IDENTITY_CHANGED_AFTER_QUARANTINE',
                        }):
                            break
                        continue
                    try:
                        os.unlink(q_name, dir_fd=q_fd)
                    except OSError as error:
                        owned_snapshots.pop(candidate, None)
                        if not write_or_fail({
                            'action': 'snapshot_delete_failed',
                            **base,
                            'error': feed_status.redact(f'{type(error).__name__}: {error}'),
                        }):
                            break
                        continue
                    owned_snapshots.pop(candidate, None)
                    if not write_or_fail({'action': 'snapshot_deleted', **base}):
                        break
            finally:
                _safe_close(q_fd, 'quarantine_dir')
        finally:
            _safe_close(history_fd, 'history')
    finally:
        _safe_close(dir_fd, 'run_dir')


def _is_without_brief_vanished(reason):
    return isinstance(reason, str) and (
        reason in {'WITHOUT_BRIEF_REQUIRES_PRESENT_BRIEF', 'SOURCE_SKIPPED_BRIEF_MISSING'}
        or reason.startswith('SOURCE_SKIPPED_BRIEF_MISSING: ')
    )


def _mac_read_failure_detail(snapshot, date, slot, expected):
    """Only the isolated, closed local-read envelope can authorize a retry."""
    def bounded_object(path):
        if path.is_symlink() or not path.is_file():
            raise ValueError('MAC_FAILURE_WITNESS_PATH')
        with path.open('rb') as source:
            raw = source.read(16 * 1024 + 1)
        if len(raw) > 16 * 1024:
            raise ValueError('MAC_FAILURE_WITNESS_CAPACITY')
        return json.loads(raw)
    if snapshot.exists() or snapshot.is_symlink():
        return None
    try:
        row = bounded_object(snapshot.with_name(snapshot.stem + '-error.json'))
        stage = row['stage']
        if not re.fullmatch(r'(?:plan|batch-[1-9][0-9]*|verify)', stage):
            return None
        output = snapshot.with_name(snapshot.stem + '-' + stage + '.json')
        transport = snapshot.with_name(snapshot.stem + '-' + stage + '-transport.json')
        if row['isolated_output'] != str(output) or row['isolated_transport'] != str(transport):
            return None
        witness = bounded_object(transport)
        proof = {'source_route': MAC_LOCAL, 'closedObserved': True, 'exitCode': 1,
                 'models': 0, 'external_mutations': 0}
        if any(type(fact.get(k)) is not type(v) or fact[k] != v for fact in (row, witness) for k, v in proof.items()):
            return None
        reason, episode = row['reason'], row['episode']
        if bounded_object(output) != {'reason': reason, 'episode': episode} \
                or row['air_date'] != date or row['slot'] != slot \
                or not re.fullmatch(r'[A-Z][A-Z0-9_]{3,95}(?:: [^\r\n]{1,400})?', reason) \
                or episode is not None and not re.fullmatch(r'ep[1-9][0-9]*', episode):
            return None
        if expected != 'auto' and episode not in (None, expected):
            return ('PINNED_EPISODE_CHANGED', None, False, False)
        retry = (row.get('temporary') is True and reason in MAC_TEMPORARY_IO
                 or stage == 'plan' and reason == 'REGISTRY_TARGET_MISSING' and episode is None
                 or reason.startswith('SOURCE_CHANGED_DURING_READ: ')
                 or stage != 'plan' and episode is not None and reason ==
                     f'SOURCE_ABSENT_ANCHOR_CHANGED: {episode}/cowork/brief.research.json')
        return reason, episode, retry, row.get('brief_present') is True
    except (OSError, ValueError, TypeError, KeyError):
        return None


def mac_read_failure(snapshot, date, slot, expected):
    detail = _mac_read_failure_detail(snapshot, date, slot, expected)
    return detail[:3] if detail is not None else None


_REASON_LINE = re.compile(r'^\s*(?:Error|ValueError|RuntimeError):\s*([A-Z][A-Z0-9_]{3,95}(?:: [^\r\n\x00-\x1f\\]{1,400})?)\s*$')


def extract_prepare_reason(raw_output):
    text = feed_status.redact(raw_output.decode(errors='replace') if isinstance(raw_output, bytes) else str(raw_output))
    for line in text.splitlines():
        match = _REASON_LINE.match(line)
        if match:
            return match.group(1)
    return 'PREPARE_SESSION_FAILED'


def extract_collect_reason(snapshot, raw_output):
    text = collector_error(snapshot, raw_output if isinstance(raw_output, bytes) else str(raw_output).encode())
    for line in reversed(text.splitlines()):
        match = _REASON_LINE.match(line)
        if match:
            return match.group(1)
    return 'LOCAL_SOURCE_RESULT_UNPROVED'


def bridge_brief_failure(snapshot):
    if snapshot.exists() or snapshot.is_symlink():
        return None
    error_file = snapshot.with_name(snapshot.stem + '-error.json')
    if error_file.is_symlink() or not error_file.is_file():
        return None
    try:
        receipt = json.loads(error_file.read_bytes())
    except (OSError, ValueError):
        return None
    if receipt.get('closedObserved') is not True or receipt.get('exitCode') != 1 or receipt.get('brief_present') is not True:
        return None
    reason = receipt.get('reason')
    if isinstance(reason, str) and re.fullmatch(r'[A-Z][A-Z0-9_]{3,95}(?:: [^\r\n\x00-\x1f\\]{1,400})?', reason):
        return reason
    return None


def collector_error(snapshot, wrapper_output):
    """Keep remote diagnostics without giving an error receipt retry authority."""
    text = feed_status.redact(wrapper_output.decode(errors='replace'))
    witness = snapshot.with_name(snapshot.stem + '-error.json')
    if not witness.exists(): return text
    try:
        if witness.is_symlink(): raise ValueError('COLLECTOR_ERROR_RECEIPT_SYMLINK')
        receipt = json.loads(witness.read_bytes())
        stage = receipt.get('stage')
        if not isinstance(stage, str) or not re.fullmatch(r'(?:plan|batch-[1-9][0-9]*|verify)', stage):
            raise ValueError('COLLECTOR_ERROR_STAGE_INVALID')
        suffix = '-bridge-error.txt' if receipt.get('failure_kind') == 'bridge_process' else '.json'
        original = snapshot.with_name(snapshot.stem + '-' + stage + suffix)
        if receipt.get('isolated_output') != str(original) or original.is_symlink():
            raise ValueError('COLLECTOR_ERROR_OUTPUT_OUTSIDE_ATTEMPT')
        with original.open('rb') as source:
            raw = source.read(18 * 1024 * 1024 + 1)
        if len(raw) > 18 * 1024 * 1024: raise ValueError('COLLECTOR_ERROR_OUTPUT_CAPACITY')
        return text + '\n' + feed_status.redact(raw.decode(errors='replace'))
    except (OSError, ValueError, TypeError, AttributeError) as error:
        return text + '\nCOLLECTOR_ORIGINAL_ERROR_UNAVAILABLE: ' + feed_status.redact(str(error))


def slot_window(air_date, slot, feed_number=1, *, supplement=False):
    if supplement:
        if slot not in ('wed', 'fri') or feed_number != 1:
            raise ValueError('INVALID_FEED_SLOT')
        start, cutoff = ('15:35:00', '17:10:00') if slot == 'wed' else ('15:35:00', '16:30:00')
        return tuple(datetime.datetime.fromisoformat(air_date + 'T' + value).replace(tzinfo=TAIPEI) for value in (start, cutoff))
    if slot not in ('wed', 'fri') or feed_number not in (1, 2) or (slot == 'wed' and feed_number != 1):
        raise ValueError('INVALID_FEED_SLOT')
    start, cutoff = ('18:40:00', '19:35:00') if feed_number == 2 else (('15:35:00', '16:30:00') if slot == 'wed' else ('15:35:00', '16:00:00'))
    return tuple(datetime.datetime.fromisoformat(air_date + 'T' + value).replace(tzinfo=TAIPEI) for value in (start, cutoff))


def wait_until_ready(attempt, *, start, deadline, now=time.monotonic, sleep=time.sleep, interval=300):
    """Run first check immediately, then align ticks backward from the absolute cutoff."""
    number = 0
    tick = max(start, now())
    while True:
        delay = tick - now()
        if delay > 0:
            sleep(delay)
        number += 1
        final = now() >= deadline
        value = attempt(number, final)
        if value is not None:
            return value
        cur = now()
        if final or cur >= deadline:
            return None
        steps = max(0, int((deadline - cur - 1e-9) // interval))
        tick = min(deadline, deadline - steps * interval)


def main(argv=None, *, wall_now=None, now=time.monotonic, sleep=time.sleep, runner=subprocess.run):
    parser = argparse.ArgumentParser(description=__doc__)
    route = parser.add_mutually_exclusive_group(required=True)
    route.add_argument('--bridge-exec', type=Path)
    route.add_argument('--mac-local', action='store_true')
    parser.add_argument('--root', type=Path, required=True, help='New UTC run directory beneath this local root')
    parser.add_argument('--method-root', type=Path, required=True)
    parser.add_argument('--episode', required=True)
    parser.add_argument('--air-date', required=True)
    parser.add_argument('--slot', choices=['wed', 'fri'], required=True)
    parser.add_argument('--feed-number', type=int, choices=[1, 2], default=1)
    parser.add_argument('--previous-manifest', type=Path)
    parser.add_argument('--feed-status-root', type=Path)
    parser.add_argument('--late-first', action='store_true', help='18:40 recovery before any first upload intent')
    parser.add_argument('--supplement', action='store_true', help='same-process research supplement after pack 1')
    args = parser.parse_args(argv)
    if args.supplement:
        if not args.previous_manifest or args.late_first or args.feed_number != 1:
            parser.error('supplement requires --previous-manifest and feed_number=1 without --late-first')
    elif (args.feed_number == 2) != bool(args.previous_manifest) or (args.slot == 'wed' and args.feed_number != 1):
        parser.error('second Friday feed requires first manifest; Wednesday has one feed')
    current = wall_now or datetime.datetime.now(TAIPEI)
    if current.astimezone(TAIPEI).date().isoformat() != args.air_date:
        raise SystemExit('NOT_TARGET_TAIPEI_DAY')
    if args.late_first and (args.slot != 'fri' or args.feed_number != 1):
        parser.error('late first is Friday feed 1 only')
    start_at, cutoff = slot_window(args.air_date, args.slot, 2 if args.late_first else args.feed_number, supplement=args.supplement)
    cutoff_time = cutoff.strftime('%H:%M:%S')
    clock = now()
    start = clock + (start_at - current).total_seconds()
    deadline = clock + (cutoff - current).total_seconds()
    tools = Path(__file__).resolve().parent
    if args.mac_local:
        # Run roots, snapshots and packets are isolated before the first mkdir.
        reader_spec = importlib.util.spec_from_file_location('formal_reader_isolation', tools/'lib/drive-session/formal-reader.py')
        reader = importlib.util.module_from_spec(reader_spec); reader_spec.loader.exec_module(reader)
        try:
            for target in (args.root, *((args.feed_status_root,) if args.feed_status_root else ())):
                reader.require_output_outside_formal(target)
        except ValueError as error:
            raise SystemExit(str(error)) from None
    root = args.root.resolve()
    root.mkdir(parents=True, exist_ok=True)
    stop_suffix = '-supplement' if args.supplement else (f'-{args.feed_number}' if args.slot == 'fri' else '')
    stop_marker = root / f'{args.air_date}-{args.slot}{stop_suffix}.STOPPED.json'
    if stop_marker.exists() or stop_marker.is_symlink():
        raise SystemExit('READINESS_SLOT_ALREADY_STOPPED: ' + str(stop_marker))
    run = args.root.resolve() / datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    run.mkdir(parents=True, exist_ok=False)
    run_stat = os.lstat(run)
    run_identity = (run_stat.st_dev, run_stat.st_ino)
    history = feed_status.FeedStatus(args.feed_status_root or run, date=args.air_date, slot=args.slot,
                                    episode=None if args.episode == 'auto' else args.episode)
    last = {}
    pinned_episode = None
    last_snapshot = None
    owned_snapshots = {}
    prune_state = {}
    local_reason = None
    brief_reason = None

    def promote_snapshot(path, meta):
        nonlocal last_snapshot
        last_snapshot = path
        owned_snapshots[path] = meta
        _prune_superseded_snapshots(
            run, owned_snapshots, keep_paths={path}, replaced_by=path,
            run_identity=run_identity, prune_state=prune_state, replaced_by_meta=meta,
        )

    def read_run_snapshot(path):
        dir_fd, dir_err = _open_run_dir_fd(run, expected_identity=run_identity)
        if dir_fd is None:
            raise ValueError(dir_err)
        try:
            return _read_snapshot_once(path, dir_fd=dir_fd)
        finally:
            _safe_close(dir_fd, 'run_dir')

    def save_stop(stopped):
        stopped.update(air_date=args.air_date, slot=args.slot,
                       date_label=start_at.strftime('%Y-%m-%d(%a)'),
                       feed_number='supplement' if args.supplement else args.feed_number,
                       episode=pinned_episode or (None if args.episode == 'auto' else args.episode),
                       models=0, external_mutations=0)
        raw = (json.dumps(stopped, indent=2) + '\n').encode()
        (run / 'stopped.json').write_bytes(raw)
        # The first terminal result is immutable across all later UTC run directories.
        try:
            with stop_marker.open('xb') as output:
                output.write(raw); output.flush(); os.fsync(output.fileno())
        except FileExistsError:
            pass
        directory = os.open(root, os.O_RDONLY)
        try: os.fsync(directory)
        finally: os.close(directory)

    def attempt(number, final):
        nonlocal pinned_episode, last_snapshot, local_reason, brief_reason
        snapshot = run / f'{number:02d}-snapshot.json'
        reuse_snapshot = now() >= deadline
        if reuse_snapshot:
            if last_snapshot is None: return None
            snapshot = last_snapshot
        output = run / f'{number:02d}-packet'
        route_args = ['--mac-local'] if args.mac_local else ['--bridge-exec', str(args.bridge_exec.resolve())]

        def build_prepare_command(cur_snapshot, cur_output, data_date, *, deadline_reached=False):
            cmd = ['node', str(tools / 'prepare-drive-session.mjs'), '--snapshot', str(cur_snapshot), '--out', str(cur_output),
                   '--data-as-of', data_date, '--method-root', str(args.method_root.resolve()), '--feed-number', str(args.feed_number)]
            if args.mac_local:
                cmd.append('--mac-local')
            if args.supplement:
                cmd.append('--supplement')
            if args.late_first:
                cmd.append('--late-first')
            if args.previous_manifest:
                cmd += ['--previous-manifest', str(args.previous_manifest.resolve())]
            if deadline_reached:
                cmd.append('--deadline-reached')
            return cmd

        def finalize_ready(cur_snapshot, cur_current, cur_output, *, brief_withheld=None):
            manifest = cur_output / 'upload-manifest.json'
            value = json.loads(manifest.read_text())
            if (value.get('episode') != pinned_episode or value.get('dryrun') or not value.get('ready')
                    or value.get('status') not in {'READY', 'READY_PARTIAL'}):
                raise SystemExit('MANIFEST_NOT_CURRENT_READY')
            pointer = {'status': value['status'], 'episode': pinned_episode,
                       'feed_number': 'supplement' if args.supplement else args.feed_number, 'manifest': str(manifest),
                       'core_ready': value['core_ready'], 'numbers_ready': value.get('numbers_ready'), 'send_reason': value.get('send_reason'),
                       'gaps': value['gaps'], 'core_gaps': value['core_gaps'],
                       'captured_at': cur_current['at_utc'], 'formal_snapshot': str(cur_snapshot),
                       'formal_snapshot_sha256': hashlib.sha256(cur_snapshot.read_bytes()).hexdigest(),
                       'manifest_sha256': hashlib.sha256(manifest.read_bytes()).hexdigest()}
            if brief_withheld:
                pointer['brief_withheld'] = brief_withheld
            temporary = run / '.ready.json.tmp'
            temporary.write_text(json.dumps(pointer, indent=2) + '\n')
            os.replace(temporary, run / 'ready.json')
            print(json.dumps(pointer), flush=True)
            return pointer

        def run_without_brief(fallback_reason, *, force_deadline_reached=False):
            nonlocal pinned_episode, last_snapshot, local_reason, brief_reason
            fb_snapshot = run / f'{number:02d}-nobrief-snapshot.json'
            fb_output = run / f'{number:02d}-nobrief-packet'
            collect_cmd = [
                'node', str(tools / 'read-drive-formal-inputs.mjs'), *route_args,
                '--out', str(fb_snapshot), '--episode', pinned_episode or args.episode,
                '--air-date', args.air_date, '--slot', args.slot,
                '--without-brief', fallback_reason,
            ]
            timeout = min(915, deadline - now())
            if timeout <= 0:
                local_reason = fallback_reason
                brief_reason = fallback_reason
                raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
            collect_cmd += ['--timeout-ms', str(min(900000, max(1, int(timeout * 1000))))]
            c_intent = history.record('collect', 'STARTED', missing=last.get('gaps', []))
            try:
                c_result = runner(collect_cmd, capture_output=True, timeout=timeout)
            except subprocess.TimeoutExpired as error:
                raw_error = str(error).encode() + b'\n' + (error.stdout or b'') + (error.stderr or b'')
                history.record('collect', 'ERROR', error=collector_error(fb_snapshot, raw_error),
                               missing=last.get('gaps', []), attempt_id=c_intent['attempt_id'])
                local_reason = fallback_reason
                brief_reason = fallback_reason
                raise SystemExit('READINESS_COMMAND_TIMEOUT_STOP_NO_RETRY')
            except BaseException as error:
                history.record('collect', 'ERROR', error=str(error), attempt_id=c_intent['attempt_id'])
                raise
            (run / f'{number:02d}-nobrief-0.log').write_text(feed_status.redact((c_result.stdout + c_result.stderr).decode(errors='replace')))
            c_details = {}
            fb_meta = None
            read_error = None
            if c_result.returncode == 0:
                try:
                    c_details, fb_meta = read_run_snapshot(fb_snapshot)
                except (OSError, ValueError) as error:
                    read_error = feed_status.redact(f'{type(error).__name__}: {error}')
                else:
                    expected_ep = pinned_episode or (None if args.episode == 'auto' else args.episode)
                    ep = c_details.get('episode') if isinstance(c_details, dict) else None
                    if (isinstance(ep, str) and re.fullmatch(r'ep[1-9][0-9]*', ep)
                            and (expected_ep is None or ep == expected_ep)):
                        history.episode = ep
            history.record('collect',
                'ERROR' if (c_result.returncode or read_error) else c_details.get('status', 'OK'),
                error=(collector_error(fb_snapshot, c_result.stdout + c_result.stderr)
                       if c_result.returncode else (read_error or '')),
                missing=((c_details.get('gaps', []) + c_details.get('card_gaps', []))
                         if isinstance(c_details, dict) and not read_error else []),
                attempt_id=c_intent['attempt_id'])
            if read_error:
                local_reason = 'LOCAL_SOURCE_JSON_INVALID'
                brief_reason = fallback_reason
                raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
            if c_result.returncode != 0:
                if args.mac_local:
                    fb_detail = _mac_read_failure_detail(fb_snapshot, args.air_date, args.slot, pinned_episode or args.episode)
                    fb_reason, fb_episode, fb_retry, _ = fb_detail or ('LOCAL_SOURCE_RESULT_UNPROVED', None, False, False)
                    if fb_episode is not None:
                        pinned_episode = history.episode = fb_episode
                    local_reason = fb_reason
                    brief_reason = fallback_reason
                    if fb_reason == 'PINNED_EPISODE_CHANGED':
                        raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
                    if fb_retry or _is_without_brief_vanished(fb_reason):
                        last_snapshot = None
                        last.update(status='WAITING_SOURCE_STABLE', source_gap=fb_reason, brief_reason=fallback_reason)
                        print(json.dumps({'attempt': number, **last}), flush=True)
                        return None
                    raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
                error_file = fb_snapshot.with_name(fb_snapshot.stem + '-error.json')
                if error_file.is_file() and not fb_snapshot.exists():
                    try:
                        receipt = json.loads(error_file.read_text())
                    except (OSError, ValueError):
                        receipt = {}
                    drift = receipt.get('transient_source_drift')
                    if (receipt.get('closedObserved') is True and receipt.get('exitCode') == 1
                            and isinstance(drift, str) and re.fullmatch(r'SOURCE_CHANGED_DURING_READ: [^\r\n]+', drift)):
                        local_reason = drift
                        brief_reason = fallback_reason
                        last_snapshot = None
                        last.update(status='WAITING_SOURCE_STABLE', source_gap=drift, brief_reason=fallback_reason)
                        print(json.dumps({'attempt': number, **last}), flush=True)
                        return None
                    fb_reason = extract_collect_reason(fb_snapshot, c_result.stdout + c_result.stderr)
                    if receipt.get('closedObserved') is True and receipt.get('exitCode') == 1 and _is_without_brief_vanished(fb_reason):
                        local_reason = fb_reason
                        brief_reason = fallback_reason
                        last_snapshot = None
                        last.update(status='WAITING_SOURCE_STABLE', source_gap=fb_reason, brief_reason=fallback_reason)
                        print(json.dumps({'attempt': number, **last}), flush=True)
                        return None
                local_reason = extract_collect_reason(fb_snapshot, c_result.stdout + c_result.stderr)
                brief_reason = fallback_reason
                raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
            fb_current = c_details
            expected_ep = pinned_episode or (None if args.episode == 'auto' else args.episode)
            if expected_ep is not None and (not isinstance(fb_current, dict) or fb_current.get('episode') != expected_ep):
                local_reason = 'PINNED_EPISODE_CHANGED'
                brief_reason = fallback_reason
                raise SystemExit('PINNED_EPISODE_CHANGED')
            if (fb_snapshot.parent != run
                    or not _is_valid_snapshot_payload(fb_current, expected_episode=expected_ep,
                                                      air_date=args.air_date, slot=args.slot)):
                local_reason = 'LOCAL_SOURCE_IDENTITY_MISMATCH'
                brief_reason = fallback_reason
                raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
            pinned_episode = fb_current['episode']
            history.episode = pinned_episode
            promote_snapshot(fb_snapshot, fb_meta)
            local_reason = None
            prep_cmd = build_prepare_command(fb_snapshot, fb_output, args.air_date,
                                             deadline_reached=(force_deadline_reached or final or now() >= deadline))
            p_intent = history.record('prepare', 'STARTED', missing=last.get('gaps', []))
            try:
                p_result = runner(prep_cmd, capture_output=True, timeout=30)
            except subprocess.TimeoutExpired as error:
                raw_error = str(error).encode() + b'\n' + (error.stdout or b'') + (error.stderr or b'')
                history.record('prepare', 'ERROR', error=raw_error.decode(errors='replace'),
                               missing=last.get('gaps', []), attempt_id=p_intent['attempt_id'])
                local_reason = fallback_reason
                brief_reason = fallback_reason
                raise SystemExit('READINESS_COMMAND_TIMEOUT_STOP_NO_RETRY')
            except BaseException as error:
                history.record('prepare', 'ERROR', error=str(error), attempt_id=p_intent['attempt_id'])
                raise
            (run / f'{number:02d}-nobrief-1.log').write_text(feed_status.redact((p_result.stdout + p_result.stderr).decode(errors='replace')))
            p_details = {}
            if (fb_output / 'readiness.json').is_file():
                p_details = json.loads((fb_output / 'readiness.json').read_text())
            history.record('prepare', p_details.get('status', 'OK' if p_result.returncode == 0 else 'ERROR'),
                error=(p_result.stdout + p_result.stderr).decode(errors='replace') if p_result.returncode else '',
                missing=p_details.get('gaps', []), attempt_id=p_intent['attempt_id'])
            if p_result.returncode == 3:
                p_readiness = json.loads((fb_output / 'readiness.json').read_text())
                if args.supplement:
                    # Never turn a broken brief into NO_NEW_FILES; keep STOPPED with the brief reason.
                    local_reason = fallback_reason
                    brief_reason = fallback_reason
                    last_snapshot = None
                    last.update(status='WAITING_SOURCE_STABLE', source_gap=fallback_reason, brief_reason=fallback_reason)
                    print(json.dumps({'attempt': number, **last}), flush=True)
                    return None
                last.update(p_readiness)
                last['readiness'] = str(fb_output / 'readiness.json')
                brief_reason = fallback_reason
                print(json.dumps({'attempt': number, **last}), flush=True)
                return None
            if p_result.returncode != 0:
                local_reason = extract_prepare_reason(p_result.stdout + p_result.stderr)
                brief_reason = fallback_reason
                raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
            brief_reason = None
            return finalize_ready(fb_snapshot, fb_current, fb_output, brief_withheld=fallback_reason)

        def handle_brief_failure(reason, *, brief_is_present):
            nonlocal local_reason, last_snapshot
            if args.supplement:
                if brief_is_present and (deadline - now()) <= 300:
                    return run_without_brief(reason, force_deadline_reached=True)
                local_reason = reason
                last_snapshot = None
                last.update(status='WAITING_SOURCE_STABLE', source_gap=local_reason)
                print(json.dumps({'attempt': number, **last}), flush=True)
                return None
            if brief_is_present and not reuse_snapshot:
                local_reason = reason
                return run_without_brief(reason)
            raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')

        commands = [
            ['node', str(tools / 'read-drive-formal-inputs.mjs'), *route_args,
             '--out', str(snapshot), '--episode', pinned_episode or args.episode, '--air-date', args.air_date, '--slot', args.slot],
            build_prepare_command(snapshot, output, args.air_date),
        ]
        brief_row = None
        current = None
        collected_snapshot = None
        collected_meta = None
        for index, command in enumerate(commands):
            if index == 0 and reuse_snapshot: continue
            if index == 1:
                current = collected_snapshot if collected_snapshot is not None else json.loads(snapshot.read_bytes())
                if pinned_episode is None:
                    pinned_episode = current['episode']
                elif current['episode'] != pinned_episode:
                    raise SystemExit('PINNED_EPISODE_CHANGED')
                history.episode = pinned_episode
                data_date = args.air_date
                brief_row = next((row for row in current.get('files', [])
                                  if row.get('path') == f'{pinned_episode}/cowork/brief.research.json'), None)
                if brief_row is not None:
                    try:
                        brief = json.loads(base64.b64decode(brief_row['base64']))
                        if not isinstance(brief, dict):
                            raise ValueError('LOCAL_SOURCE_INVALID')
                        data_date = brief.get('data_as_of') or data_date
                    except (ValueError, KeyError, TypeError) as error:
                        brief_err = 'LOCAL_SOURCE_INVALID' if str(error) == 'LOCAL_SOURCE_INVALID' else 'LOCAL_SOURCE_JSON_INVALID'
                        return handle_brief_failure(brief_err, brief_is_present=True)
                command[command.index('--data-as-of') + 1] = data_date
            # At cutoff only reuse the last completed snapshot for local partial preparation; no new remote read.
            if index == 1 and (final or now() >= deadline):
                command.append('--deadline-reached')
            phase = 'collect' if index == 0 else 'prepare'
            intent = history.record(phase, 'STARTED', missing=last.get('gaps', []))
            try:
                timeout = 30
                if index == 0:
                    timeout = min(915, deadline - now())
                    if timeout <= 0:
                        if args.supplement and last_snapshot is not None:
                            snapshot = last_snapshot
                            reuse_snapshot = True
                            commands[1][commands[1].index('--snapshot') + 1] = str(snapshot)
                            continue
                        return None
                    command += ['--timeout-ms', str(min(900000, max(1, int(timeout * 1000))))]
                result = runner(command, capture_output=True, timeout=timeout)
            except subprocess.TimeoutExpired as error:
                raw_error = str(error).encode() + b'\n' + (error.stdout or b'') + (error.stderr or b'')
                history.record(phase, 'ERROR', error=collector_error(snapshot, raw_error) if index == 0 else raw_error.decode(errors='replace'),
                               missing=last.get('gaps', []), attempt_id=intent['attempt_id'])
                if args.supplement and index == 0 and last_snapshot is not None:
                    last.update(status='WAITING_SOURCE_STABLE', source_gap='READINESS_COLLECT_TIMEOUT_USING_LAST_SNAPSHOT')
                    print(json.dumps({'attempt': number, **last}), flush=True)
                    if now() >= deadline:
                        snapshot = last_snapshot
                        reuse_snapshot = True
                        commands[1][commands[1].index('--snapshot') + 1] = str(snapshot)
                        continue
                    return None
                raise SystemExit('READINESS_COMMAND_TIMEOUT_STOP_NO_RETRY')
            except BaseException as error:
                history.record(phase, 'ERROR', error=str(error), attempt_id=intent['attempt_id'])
                raise
            (run / f'{number:02d}-{index}.log').write_text(feed_status.redact((result.stdout + result.stderr).decode(errors='replace')))
            details = {}
            read_error = None
            if index == 0 and result.returncode == 0:
                try:
                    details, collected_meta = read_run_snapshot(snapshot)
                except (OSError, ValueError) as error:
                    read_error = feed_status.redact(f'{type(error).__name__}: {error}')
                else:
                    collected_snapshot = details
                    expected_ep = pinned_episode or (None if args.episode == 'auto' else args.episode)
                    ep = details.get('episode') if isinstance(details, dict) else None
                    if (isinstance(ep, str) and re.fullmatch(r'ep[1-9][0-9]*', ep)
                            and (expected_ep is None or ep == expected_ep)):
                        history.episode = ep
            elif index == 1 and (output/'readiness.json').is_file():
                details = json.loads((output/'readiness.json').read_text())
            history.record(phase,
                ('ERROR' if (result.returncode or read_error) else
                 (details.get('status') if isinstance(details, dict) and isinstance(details.get('status'), str) and details.get('status') else 'OK'))
                if index == 0 else
                (details.get('status') if isinstance(details, dict) and isinstance(details.get('status'), str) and details.get('status')
                 else ('OK' if result.returncode == 0 else 'ERROR')),
                error=(collector_error(snapshot, result.stdout+result.stderr) if (index == 0 and result.returncode) else
                       (read_error if read_error else
                        ((result.stdout+result.stderr).decode(errors='replace') if result.returncode else ''))),
                missing=((details.get('gaps', []) + (details.get('card_gaps', []) if index == 0 else []))
                         if isinstance(details, dict) and not read_error else []),
                attempt_id=intent['attempt_id'])
            if read_error:
                local_reason = 'LOCAL_SOURCE_JSON_INVALID'
                raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
            if result.returncode != 0:
                if index == 0:
                    if args.mac_local:
                        detail = _mac_read_failure_detail(snapshot, args.air_date, args.slot, pinned_episode or args.episode)
                        local_reason, episode, retry, brief_present = detail or ('LOCAL_SOURCE_RESULT_UNPROVED', None, False, False)
                        if episode is not None:
                            pinned_episode = history.episode = episode
                        if local_reason == 'PINNED_EPISODE_CHANGED':
                            raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
                        if retry:
                            # Never promote a snapshot from before an observed
                            # source failure at cutoff; require another stable read.
                            last_snapshot = None
                            last.update(status='WAITING_SOURCE_STABLE', source_gap=local_reason)
                            print(json.dumps({'attempt': number, **last}), flush=True)
                            return None
                        return handle_brief_failure(local_reason, brief_is_present=brief_present)
                    gap = f'REGISTRY_TARGET_MISSING: {args.air_date} {args.slot}; waiting for upstream episode initialization'
                    # The existing Node reader wraps a remote ValueError as exit 1.
                    # Recover only that named error from its isolated, closed plan-failure witness;
                    # arbitrary transport failures remain terminal.
                    direct = result.returncode == 3 and gap in (result.stdout + result.stderr).decode(errors='replace')
                    error_file = snapshot.with_name(snapshot.stem + '-error.json')
                    remote = False
                    if error_file.is_file() and not snapshot.exists():
                        receipt = json.loads(error_file.read_text())
                        remote = (receipt.get('closedObserved') is True and receipt.get('exitCode') == 1
                                  and receipt.get('stage') == 'plan' and receipt.get('upstream_gap') == gap)
                    drift = receipt.get('transient_source_drift') if error_file.is_file() and not snapshot.exists() else None
                    drift_path = drift.removeprefix('SOURCE_ABSENT_ANCHOR_CHANGED: ') if isinstance(drift,str) else ''
                    expected = pinned_episode or args.episode
                    if (error_file.is_file() and not snapshot.exists() and receipt.get('closedObserved') is True
                            and receipt.get('exitCode') == 1 and re.fullmatch(r'(?:batch-[1-9][0-9]*|verify)',str(receipt.get('stage')))
                            and drift == 'SOURCE_ABSENT_ANCHOR_CHANGED: '+drift_path
                            and re.fullmatch(r'ep[1-9][0-9]*/cowork/brief\.research\.json',drift_path)
                            and (expected=='auto' or drift_path.startswith(expected+'/'))):
                        last.update(status='WAITING_SOURCE_STABLE',source_gap=drift,collector_exit=1)
                        print(json.dumps({'attempt':number,**last}),flush=True)
                        return None
                    if (args.slot == 'fri' and error_file.is_file() and not snapshot.exists()
                            and receipt.get('closedObserved') is True and receipt.get('exitCode') == 1
                            and re.fullmatch(r'(?:plan|batch-[1-9][0-9]*|verify)', str(receipt.get('stage')))
                            and isinstance(drift, str) and re.fullmatch(r'SOURCE_CHANGED_DURING_READ: [^\r\n]+', drift)):
                        last.update(status='WAITING_SOURCE_STABLE', source_gap=drift, collector_exit=1)
                        print(json.dumps({'attempt': number, **last}), flush=True)
                        return None
                    if direct or remote:
                        last.update(status='WAITING_UPSTREAM', upstream_gap=gap, collector_exit=3)
                        print(json.dumps({'attempt': number, **last}), flush=True)
                        return None
                    fb_reason = bridge_brief_failure(snapshot)
                    if fb_reason:
                        return handle_brief_failure(fb_reason, brief_is_present=True)
                    if args.supplement:
                        reason = extract_collect_reason(snapshot, result.stdout + result.stderr)
                        if 'PINNED_EPISODE_CHANGED' in reason:
                            raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
                        return handle_brief_failure(reason, brief_is_present=False)
                if index == 1 and result.returncode == 3:
                    last.update(json.loads((output / 'readiness.json').read_text()))
                    last['readiness'] = str(output / 'readiness.json')
                    print(json.dumps({'attempt': number, **last}), flush=True)
                    return None
                if index == 1:
                    prep_reason = extract_prepare_reason(result.stdout + result.stderr)
                    return handle_brief_failure(prep_reason, brief_is_present=(brief_row is not None))
                raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
            if index == 0:
                expected_ep = pinned_episode or (None if args.episode == 'auto' else args.episode)
                if expected_ep is not None and (not isinstance(details, dict) or details.get('episode') != expected_ep):
                    local_reason = 'PINNED_EPISODE_CHANGED'
                    raise SystemExit('PINNED_EPISODE_CHANGED')
                if (snapshot.parent != run
                        or not _is_valid_snapshot_payload(details, expected_episode=expected_ep,
                                                          air_date=args.air_date, slot=args.slot)):
                    local_reason = 'LOCAL_SOURCE_IDENTITY_MISMATCH'
                    raise SystemExit('READINESS_ERROR_STOP_SEE_LOG')
                pinned_episode = details['episode']
                history.episode = pinned_episode
                promote_snapshot(snapshot, collected_meta)
                local_reason = None
                brief_reason = None
                last.pop('brief_reason', None)
        return finalize_ready(snapshot, current, output, brief_withheld=brief_reason if reuse_snapshot else None)

    try:
        result = wait_until_ready(attempt, start=start, deadline=deadline, now=now, sleep=sleep)
    except (Exception, SystemExit) as error:
        stopped = {**last, 'status': 'STOPPED', 'reason': feed_status.redact(str(error)), 'run': str(run)}
        if args.mac_local:
            reason = local_reason or ('PACKET_OR_COLLECTION_COMMAND_TIMEOUT'
                    if str(error) == 'READINESS_COMMAND_TIMEOUT_STOP_NO_RETRY' else 'PACKET_OR_COLLECTION_REJECTED')
            stopped.update(reason=reason, failure_reason=reason, late_first_allowed=False)
        if brief_reason:
            stopped['brief_reason'] = brief_reason
        save_stop(stopped)
        print(json.dumps(stopped), flush=True)
        raise
    if result is None:
        if args.supplement and last.get('status') == 'NO_NEW_FILES':
            outcome = {'status': 'NO_NEW_FILES', 'episode': pinned_episode or (None if args.episode == 'auto' else args.episode),
                       'feed_number': 'supplement', 'reason': 'NO_NEW_FILES',
                       'run': str(run), 'models': 0, 'external_mutations': 0}
            (run / 'no_new_files.json').write_text(json.dumps(outcome, indent=2) + '\n')
            print(json.dumps(outcome), flush=True)
            return 0
        stopped = {**last, 'status': 'STOPPED', 'reason': cutoff_time[:5] + ' Taipei cutoff; no research originals', 'run': str(run)}
        if args.mac_local:
            reason = local_reason or ('SOURCE_ORIGINALS_MISSING_AT_CUTOFF' if last_snapshot else 'SOURCE_WINDOW_MISSED')
            stopped.update(reason=cutoff_time[:5] + ' Taipei cutoff; ' + reason, failure_reason=reason,
                           late_first_allowed=bool(local_reason or last_snapshot))
        elif (args.supplement or brief_reason) and local_reason:
            stopped.update(reason=cutoff_time[:5] + ' Taipei cutoff; ' + local_reason, failure_reason=local_reason)
        if brief_reason:
            stopped['brief_reason'] = brief_reason
        save_stop(stopped)
        print(json.dumps(stopped), flush=True)
        return 3
    return 0


if __name__ == '__main__': raise SystemExit(main())
