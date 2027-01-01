#!/usr/bin/env python3
"""Weekly sector-groups shell (stdlib only, Python 3.9+, safe for `python3 -I`).

Subcommands:
  list   Run on or after (same week) the week's last trading day; invoke strategy-brain/jcv_brain.py groups,
         verify outputs, and upload .json/.md to the Drive inbox with readback verification.
  grade  Run on or after (same week) the week's last trading day after the week's list exists;
         grade the previous trading week's list and append one verified row to grades.jsonl.
"""
import sys
sys.dont_write_bytecode = True

import argparse
from contextlib import contextmanager
import datetime as dt
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import platform
import re
import secrets
import shlex
import shutil
import stat
import subprocess
import tempfile
import time

TAIPEI = dt.timezone(dt.timedelta(hours=8))
TOOLS_DIR = Path(__file__).resolve().parent
DEFAULT_GROUPS_DIR = Path('/Volumes/JCV-Projects/runtime/strategy-brain/groups')
DEFAULT_HOLIDAY_DIR = TOOLS_DIR / 'lib' / 'twse-holiday-schedule'
DEFAULT_BRAIN_SCRIPT = TOOLS_DIR / 'strategy-brain/jcv_brain.py'
DEFAULT_LIST_SCRIPT = TOOLS_DIR / 'weekly_groups_official.py'
UPLOADER_SCRIPT = TOOLS_DIR / 'lib/drive_api_uploader.py'
SEND_OPS_ALERT_SCRIPT = TOOLS_DIR / 'send-ops-alert.mjs'
FIRST_LIVE_GRADE_DAY = '2027-01-08'
DEFAULT_ALARM_BUDGET_SEC = 18000.0
ALARM_BUFFER_SEC = 60.0
MIN_SUBPROC_BUDGET_SEC = 120.0
NODE = 'node'
LOCK_NAME = '.weekly-groups.lock'
STALE_TMP_PREFIXES = ('.tmp-groups-', '.tmp-upload-', '.tmp-grade-')
SHA256_RE = re.compile(r'^[0-9a-f]{64}$')
LIST_NAME_RE = re.compile(r'^族群名單-(EP[1-9]\d*)-(\d{4}-\d{2}-\d{2})\.json$')
TOKEN_LINE_RE = re.compile(r'^\s*(?:export\s+)?FINMIND_TOKEN\s*=\s*(.*?)\s*$')
TRANSIENT_UPLOAD_ERRORS = frozenset({'DRIVE_READ_FAILED', 'TOKEN_REFRESH_TRANSPORT'})
FORMAL_LIST_ARGS = frozenset({
    'cmd', 'groups_dir', 'registry', 'finmind_env_file', 'holiday_dir',
    'day', 'confirmed_last_day', 'deadline', 'retry_interval_sec', 'notification_root',
})
_MODULES = {}


class SafeError(Exception):
    def __init__(self, code, message, *, retryable=False, missing_ref=None):
        super().__init__(message)
        self.code, self.message, self.retryable, self.missing_ref = code, message, retryable, missing_ref


def _extract_missing_ref(stderr_val, stdout_val=''):
    txt = '\n'.join(v.decode('utf-8', 'replace') if isinstance(v, bytes) else (v or '') for v in (stderr_val, stdout_val))
    matches = re.findall(r'(\d+)\s*檔沒有參考價', txt)
    return int(matches[-1]) if matches else None


def _is_test_run(args):
    if getattr(args, 'cmd', None) != 'list':
        return False
    defaults = vars(build_parser().parse_args(['list', '--registry', str(args.registry), '--finmind-env-file', str(args.finmind_env_file)]))
    return any(v != defaults.get(k) for k, v in vars(args).items() if k not in FORMAL_LIST_ARGS)


def _alert(args, title, body, hint='', token=''):
    if _is_test_run(args):
        title, body = f'【測試】{title}', f'【測試】{body}'
    elif hint:
        body = f'{body}{hint}'
    return send_ops_alert(title, body, notification_root=args.notification_root, alert_log=args.alert_log, secret=token)


def _load(key, rel):
    if key not in _MODULES:
        spec = importlib.util.spec_from_file_location(key, str(TOOLS_DIR / rel))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _MODULES[key] = mod
    return _MODULES[key]


def _ambush(): return _load('wg_ambush', 'build-ambush-data.py')
def _drive_cycle(): return _load('wg_drive_cycle', 'drive-cycle.py')
def _formal_reader(): return _load('wg_formal_reader', 'lib/drive-session/formal-reader.py')
def _uploader(): return _load('wg_uploader', 'lib/drive_api_uploader.py')
def _sha256(data): return hashlib.sha256(data).hexdigest()


def _redact(text, secret):
    return str(text).replace(secret, '[REDACTED]') if secret else str(text)


def _alert_code(res):
    if not isinstance(res, dict):
        return 'unknown'
    action = str(res.get('action') or 'unknown')
    if action == 'error' and res.get('error_type'):
        raw = f"error:{res['error_type']}"
    else:
        raw = action
    return raw if re.fullmatch(r'[A-Za-z0-9_:-]{1,64}', raw) else 'unknown'


def log_event(ts, cmd, *, ep='-', day='-', attempt=None, result='', extra=''):
    parts = [ts, f'cmd={cmd}', f'day={day}', f'ep={ep}']
    if attempt is not None:
        parts.append(f'attempt={attempt}')
    parts.append(f'result={result}')
    if extra:
        parts.append(extra)
    print(' '.join(parts), flush=True)


class Clock:
    def __init__(self, now_iso=None, sim_work_sec=0.0):
        self.simulated = now_iso is not None
        self.sim_work_sec = max(0.0, float(sim_work_sec))
        if now_iso:
            parsed = dt.datetime.fromisoformat(now_iso)
            if parsed.tzinfo is None or parsed.utcoffset() is None:
                raise SafeError('INVALID_NOW', '--now 必須包含時區資訊')
            self._current = parsed.astimezone(TAIPEI)
        else:
            self._current = None
        self.start = self.now()

    def now(self):
        return self._current if self.simulated else dt.datetime.now(TAIPEI)

    def now_iso(self):
        return self.now().isoformat(timespec='seconds')

    def advance_work(self):
        if self.simulated and self.sim_work_sec > 0:
            self._current += dt.timedelta(seconds=self.sim_work_sec)

    def wait_next(self, deadline_dt, interval_sec, step_sec):
        cur = self.now()
        if cur >= deadline_dt:
            return False
        grid = step_sec if (self.simulated and step_sec > 0) else interval_sec
        if grid <= 0:
            next_dt = deadline_dt
        else:
            elapsed = max(0.0, (cur - self.start).total_seconds())
            k = int(elapsed // grid) + 1
            next_dt = min(self.start + dt.timedelta(seconds=k * grid), deadline_dt)
        if next_dt <= cur:
            return False
        if self.simulated:
            if interval_sec > 0:
                time.sleep(min(interval_sec, (next_dt - cur).total_seconds()))
            self._current = next_dt
        else:
            time.sleep((next_dt - cur).total_seconds())
        return True


def parse_iso_day(raw, code='INVALID_DAY'):
    try:
        d = dt.date.fromisoformat(raw)
    except (TypeError, ValueError):
        raise SafeError(code, f'無效日期：{raw}') from None
    if d.isoformat() != raw:
        raise SafeError(code, f'無效日期：{raw}')
    return d


def parse_deadline(day_date, hhmm):
    m = re.fullmatch(r'(\d{2}):(\d{2})', hhmm)
    if not m or not (0 <= int(m[1]) <= 23 and 0 <= int(m[2]) <= 59):
        raise SafeError('INVALID_DEADLINE', f'無效的截止時間：{hhmm}')
    return dt.datetime.combine(day_date, dt.time(int(m[1]), int(m[2])), tzinfo=TAIPEI)


def load_closed_dates(holiday_dir, years):
    ambush, closed = _ambush(), set()
    for year in sorted(set(years)):
        path = Path(holiday_dir) / f'holidaySchedule-{year}.json'
        if path.is_symlink() or not path.is_file():
            raise SafeError('MISSING_HOLIDAY_SCHEDULE', f'缺少 {year} 年休市表')
        try:
            parsed_years, year_closed = ambush.parse_twse_holidays(path.read_bytes())
        except (OSError, UnicodeDecodeError, ValueError):
            raise SafeError('INVALID_HOLIDAY_SCHEDULE', f'{year} 年休市表無法解析') from None
        if year not in parsed_years:
            raise SafeError('MISSING_HOLIDAY_SCHEDULE', f'休市表缺少 {year} 年資料')
        closed.update(year_closed)
    return closed


def week_last_trading_day(ref_date, holiday_dir):
    ambush = _ambush()
    monday = ref_date - dt.timedelta(days=ref_date.weekday())
    closed = load_closed_dates(holiday_dir, (monday.year, (monday + dt.timedelta(days=4)).year))
    days = [d for i in range(5) if ambush.is_trading_day(d := monday + dt.timedelta(days=i), closed)]
    return days[-1].isoformat() if days else None


def previous_week_last_trading_day(base_date, holiday_dir):
    monday = base_date - dt.timedelta(days=base_date.weekday()) - dt.timedelta(days=7)
    for _ in range(8):
        last = week_last_trading_day(monday, holiday_dir)
        if last is not None:
            return last
        monday -= dt.timedelta(days=7)
    raise SafeError('NO_PREVIOUS_TRADING_WEEK', '往前 8 週都找不到交易日')


def read_finmind_token(env_path):
    path = Path(env_path)
    try:
        st = path.lstat()
    except FileNotFoundError:
        raise SafeError('FINMIND_ENV_MISSING', 'FinMind 金鑰檔不存在') from None
    except OSError:
        raise SafeError('FINMIND_ENV_UNREADABLE', 'FinMind 金鑰檔無法檢查') from None
    if stat.S_ISLNK(st.st_mode):
        raise SafeError('FINMIND_ENV_SYMLINK', 'FinMind 金鑰檔不可為捷徑')
    if not stat.S_ISREG(st.st_mode):
        raise SafeError('FINMIND_ENV_NOT_REGULAR', 'FinMind 金鑰檔必須是一般檔')
    if st.st_uid != os.geteuid() or (stat.S_IMODE(st.st_mode) & 0o077):
        raise SafeError('FINMIND_ENV_MODE', 'FinMind 金鑰檔擁有者不符或別人可讀')
    try:
        fd = os.open(str(path), os.O_RDONLY | getattr(os, 'O_NOFOLLOW', 0))
        with os.fdopen(fd, 'rb') as fh:
            fst = os.fstat(fh.fileno())
            if (fst.st_dev, fst.st_ino) != (st.st_dev, st.st_ino) or not stat.S_ISREG(fst.st_mode) \
                    or fst.st_uid != os.geteuid() or (stat.S_IMODE(fst.st_mode) & 0o077):
                raise SafeError('FINMIND_ENV_UNSAFE', 'FinMind 金鑰檔屬性不安全')
            text = fh.read(65536).decode('utf-8')
    except SafeError:
        raise
    except (OSError, UnicodeDecodeError):
        raise SafeError('FINMIND_ENV_UNREADABLE', 'FinMind 金鑰檔無法讀取或編碼錯誤') from None
    for line in text.splitlines():
        m = TOKEN_LINE_RE.match(line)
        if m:
            val = m[1]
            if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
                val = val[1:-1]
            if val:
                return val
    raise SafeError('FINMIND_TOKEN_MISSING', 'FinMind 金鑰檔找不到 FINMIND_TOKEN')


def _fsync_dir(path):
    fd = os.open(str(path), os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def ensure_private_dir(path):
    path = Path(path)
    if path.is_symlink():
        raise SafeError('UNSAFE_DIR', '輸出資料夾不可為捷徑')
    created = not path.exists()
    path.mkdir(parents=True, exist_ok=True, mode=0o700)
    if created:
        os.chmod(str(path), 0o700)


@contextmanager
def acquire_lock(groups_dir):
    ensure_private_dir(groups_dir)
    lock_path = Path(groups_dir) / LOCK_NAME
    if lock_path.is_symlink():
        raise SafeError('UNSAFE_LOCK', '鎖檔不可為捷徑')
    fd = os.open(str(lock_path), os.O_CREAT | os.O_RDWR | getattr(os, 'O_NOFOLLOW', 0), 0o600)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            yield False
            return
        yield True
    finally:
        os.close(fd)


def cleanup_stale_tmps(groups_dir):
    for entry in Path(groups_dir).iterdir():
        if not entry.name.startswith(STALE_TMP_PREFIXES):
            continue
        if entry.is_dir() and not entry.is_symlink():
            shutil.rmtree(str(entry), ignore_errors=True)
        else:
            try:
                entry.unlink()
            except OSError:
                pass


def compute_list_sha(obj):
    copy = dict(obj)
    copy['sha'] = ''
    return _sha256(json.dumps(copy, ensure_ascii=False, sort_keys=True).encode('utf-8'))


def verify_list_json(json_path, expected_ep=None, expected_day=None):
    p = Path(json_path)
    if p.is_symlink() or not p.is_file() or p.stat().st_size <= 0:
        raise SafeError('LIST_FILE_MISSING', '名單 JSON 缺漏、為空或不是一般檔')
    try:
        obj = json.loads(p.read_text(encoding='utf-8'))
    except (OSError, UnicodeDecodeError, ValueError):
        raise SafeError('LIST_JSON_INVALID', '名單 JSON 無法解析') from None
    if not isinstance(obj, dict):
        raise SafeError('LIST_JSON_INVALID', '名單 JSON 必須是物件')
    if expected_ep is not None and obj.get('ep') != expected_ep:
        raise SafeError('LIST_EP_MISMATCH', '名單集數不符')
    if expected_day is not None and obj.get('基準日') != expected_day:
        raise SafeError('LIST_DAY_MISMATCH', '名單基準日不符')
    sha = obj.get('sha')
    if not isinstance(sha, str) or not SHA256_RE.fullmatch(sha) or compute_list_sha(obj) != sha:
        raise SafeError('LIST_SHA_MISMATCH', '名單指紋對不上')
    return obj, sha


def verify_groups_pair(json_path, md_path, expected_ep, expected_day):
    obj, sha = verify_list_json(json_path, expected_ep, expected_day)
    mp = Path(md_path)
    if mp.is_symlink() or not mp.is_file() or mp.stat().st_size <= 0:
        raise SafeError('LIST_FILE_MISSING', '名單 Markdown 缺漏、為空或不是一般檔')
    try:
        if not mp.read_text(encoding='utf-8').strip():
            raise SafeError('LIST_MD_EMPTY', '名單 Markdown 是空的')
    except (OSError, UnicodeDecodeError):
        raise SafeError('LIST_MD_INVALID', '名單 Markdown 無法解析') from None
    return obj, sha


def send_ops_alert(title, body, *, notification_root=None, alert_log=None, secret=''):
    title, body = _redact(title, secret), _redact(body, secret)
    if alert_log is not None:
        log_path = Path(alert_log)
        ensure_private_dir(log_path.parent)
        fd = os.open(str(log_path), os.O_WRONLY | os.O_CREAT | os.O_APPEND | getattr(os, 'O_NOFOLLOW', 0), 0o600)
        try:
            os.write(fd, (json.dumps({'title': title, 'body': body}, ensure_ascii=False) + '\n').encode('utf-8'))
            os.fsync(fd)
        finally:
            os.close(fd)
        return {'action': 'logged'}
    if os.environ.get('PODCAST_DISABLE_TELEGRAM_ALERT') == '1':
        return {'action': 'disabled_by_env'}
    dc = _drive_cycle()
    root = Path(notification_root) if notification_root is not None else _formal_reader().MAC_FORMAL_ROOT
    if platform.system() == 'Darwin' and not dc.valid_notification_root(root):
        return {'action': 'root_unavailable'}
    script = (
        'import {sendOpsAlert} from ' + json.dumps(SEND_OPS_ALERT_SCRIPT.as_uri()) + ';'
        'console.log(JSON.stringify(await sendOpsAlert({podcastDir:process.argv[1],'
        'title:' + json.dumps(title, ensure_ascii=False) + ',body:process.argv[2],once:true})))'
    )
    clean_env = {k: v for k, v in os.environ.items() if k != 'FINMIND_TOKEN'}
    try:
        sent = subprocess.run([NODE, '--input-type=module', '-e', script, str(root), body],
                              capture_output=True, text=True, timeout=30, check=True, env=clean_env)
        parsed = json.loads(sent.stdout.strip()) if sent.stdout.strip() else None
        return parsed if isinstance(parsed, dict) else {'action': 'error', 'error_type': 'InvalidOutput'}
    except Exception as error:
        return {'action': 'error', 'error_type': type(error).__name__}


def lookup_friday_episode(registry_path, day_date):
    path = Path(registry_path)
    if path.is_symlink() or not path.is_file():
        raise SafeError('REGISTRY_UNAVAILABLE', '集數登記表不存在或不是一般檔')
    try:
        episodes = json.loads(path.read_text(encoding='utf-8')).get('episodes')
    except (OSError, UnicodeDecodeError, ValueError, AttributeError):
        raise SafeError('REGISTRY_INVALID', '集數登記表無法解析') from None
    if not isinstance(episodes, dict):
        raise SafeError('REGISTRY_INVALID', '集數登記表缺少 episodes')
    target_week, matches = day_date.isocalendar()[:2], []
    for row in episodes.values():
        if not isinstance(row, dict) or row.get('slot_type') != 'fri' or row.get('status') == 'cancelled':
            continue
        try:
            air_date = dt.date.fromisoformat(row.get('air_date'))
        except (TypeError, ValueError):
            continue
        if air_date.isocalendar()[:2] == target_week:
            num = row.get('episode')
            if type(num) is not int or num <= 0:
                raise SafeError('REGISTRY_EPISODE_INVALID', '集數編號無效')
            matches.append(f'EP{num}')
    if len(matches) > 1:
        raise SafeError('AMBIGUOUS_WEEK_EPISODE', f'同一週找到 {len(matches)} 個週五集，停止')
    return matches[0] if matches else None


def manual_rerun_hint(args, base_str, *, typhoon_hint=False, prev_day=None):
    need_placeholder = typhoon_hint and not args.confirmed_last_day
    day_arg = 'YYYY-MM-DD' if need_placeholder else base_str
    parts = [sys.executable, '-I', str(Path(__file__).resolve()), args.cmd, '--day', day_arg]
    if typhoon_hint or args.confirmed_last_day:
        parts.append('--confirmed-last-day')
    if args.cmd == 'grade':
        if args.list_day:
            parts += ['--list-day', args.list_day]
        elif typhoon_hint and prev_day:
            parts += ['--list-day', prev_day]
    parts += ['--groups-dir', str(args.groups_dir)]
    if args.cmd == 'list':
        parts += ['--registry', str(args.registry)]
    parts += ['--finmind-env-file', str(args.finmind_env_file)]
    note = '（把 YYYY-MM-DD 換成實際最後交易日）' if need_placeholder else ''
    return f'人工補跑：{shlex.join(parts)}{note}'


def _subproc_timeout(clock, alarm_budget_sec, max_sec):
    elapsed = max(0.0, (clock.now() - clock.start).total_seconds())
    remaining = alarm_budget_sec - elapsed - ALARM_BUFFER_SEC
    if remaining < MIN_SUBPROC_BUDGET_SEC:
        raise SafeError('ALARM_BUDGET_EXHAUSTED', '剩餘執行時間不足，停止啟動子程式')
    return min(float(max_sec), remaining)


def run_brain(brain_script, cmd_args, token, tmp_home, clock, *, timeout_sec=600):
    env = {'PATH': os.environ.get('PATH', '/usr/bin:/bin'), 'TZ': 'Asia/Taipei',
           'LANG': 'C.UTF-8', 'LC_ALL': 'C.UTF-8', 'HOME': str(tmp_home), 'FINMIND_TOKEN': token}
    try:
        return subprocess.run([sys.executable, '-I', str(brain_script), *cmd_args],
                              capture_output=True, text=True, timeout=timeout_sec, env=env, check=False)
    except subprocess.TimeoutExpired as err:
        raise SafeError(
            'BRAIN_TIMEOUT',
            '子程式逾時',
            retryable=True,
            missing_ref=_extract_missing_ref(err.stderr, err.stdout),
        ) from None
    except OSError:
        raise SafeError('BRAIN_LAUNCH_ERROR', '子程式無法啟動') from None
    finally:
        clock.advance_work()


def _classify_brain_error(cmd, combined):
    if cmd == 'grade' and ('指紋對不上' in combined or '名單檔被改過' in combined):
        return SafeError('GRADE_SHA_REJECTED', '名單指紋對不上，已拒絕且未寫入帳本')
    if '沒有大盤資料' in combined or (cmd == 'grade' and '大盤資料不齊' in combined):
        return SafeError('WAITING_INDEX_DATA', '沒有大盤資料' if cmd == 'list' else '大盤資料不齊', retryable=True)
    if cmd == 'list' and '全市場股價還沒齊' in combined:
        return SafeError('WAITING_MARKET_PRICES', '全市場股價還沒齊', retryable=True)
    if re.search(r'FinMind[^\n]*抓不到', combined):
        return SafeError('WAITING_FINMIND', 'FinMind 暫時抓不到', retryable=True)
    return SafeError('BRAIN_FAILED' if cmd == 'list' else 'GRADE_REJECTED',
                     '名單程式執行失敗' if cmd == 'list' else '對答案程式執行失敗')


def _install_pair(tmp_json, tmp_md, dest_json, dest_md):
    for src in (tmp_md, tmp_json):
        os.chmod(str(src), 0o600)
        fd = os.open(str(src), os.O_RDONLY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    os.replace(str(tmp_md), str(dest_md))
    os.replace(str(tmp_json), str(dest_json))
    _fsync_dir(dest_json.parent)


def upload_groups_pair(json_path, md_path, groups_dir, ep, day_str, *, api_base=None, credentials=None, inbox_folder=None, token='', timeout_sec=300):
    if inbox_folder is not None and not _uploader().ID_RE.fullmatch(inbox_folder):
        raise SafeError('INVALID_INBOX_FOLDER', '無效的上傳資料夾代碼')
    inbox_id = inbox_folder or _drive_cycle().INBOX_FOLDER
    receipts_dir = Path(groups_dir) / 'receipts'
    ensure_private_dir(receipts_dir)
    stamp = dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    receipt_path = receipts_dir / f'upload-{ep}-{day_str}-{stamp}-{secrets.token_hex(4)}.json'
    files = [{'relative_path': p.name, 'local_path': str(p.resolve()), 'bytes': len(raw := p.read_bytes()),
              'sha256': _sha256(raw), 'mime': mime, 'operation': 'create_or_reuse_exact', 'publish_last': False}
             for p, mime in ((json_path, 'application/json'), (md_path, 'text/markdown'))]
    tmp_dir = Path(tempfile.mkdtemp(prefix='.tmp-upload-', dir=str(groups_dir)))
    try:
        manifest_path = tmp_dir / 'manifest.json'
        fd = os.open(str(manifest_path), os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_NOFOLLOW', 0), 0o600)
        with os.fdopen(fd, 'wb') as fh:
            fh.write((json.dumps({'allowed_root': inbox_id, 'receipt': str(receipt_path), 'files': files},
                                 ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
            fh.flush(); os.fsync(fh.fileno())
        cmd = [sys.executable, '-I', str(UPLOADER_SCRIPT), 'upload',
               '--manifest', str(manifest_path), '--receipt', str(receipt_path)]
        if api_base is not None:
            cmd += ['--api-base', api_base, '--backoff', '0', '--read-retries', '1', '--timeout', '10']
        if credentials is not None:
            cmd += ['--credentials', str(credentials)]
        env = {k: v for k, v in os.environ.items() if k != 'FINMIND_TOKEN'}
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout_sec, env=env, check=False)
        except subprocess.TimeoutExpired:
            raise SafeError('UPLOAD_TIMEOUT', 'Drive 上傳逾時，需讀回確認') from None
        except OSError:
            raise SafeError('UPLOAD_LAUNCH_ERROR', 'Drive 上傳程式無法啟動') from None
    finally:
        shutil.rmtree(str(tmp_dir), ignore_errors=True)
    receipt = {}
    if receipt_path.is_file() and not receipt_path.is_symlink():
        try:
            os.chmod(str(receipt_path), 0o600)
            loaded = json.loads(receipt_path.read_text(encoding='utf-8'))
            receipt = loaded if isinstance(loaded, dict) else {}
        except (OSError, UnicodeDecodeError, ValueError):
            receipt = {}
    if proc.returncode == 0 and receipt.get('status') == 'DONE':
        rows, expected, ops = receipt.get('files'), {r['relative_path']: r['sha256'] for r in files}, []
        if not isinstance(rows, list) or len(rows) != 2:
            raise SafeError('UPLOAD_RECEIPT_INVALID', 'Drive 收據筆數不符')
        for row in rows:
            if not isinstance(row, dict) or row.get('relative_path') not in expected \
                    or row.get('parent_id') != inbox_id or row.get('readback_sha256') != expected[row['relative_path']] \
                    or row.get('operation') not in ('CREATED', 'REUSED'):
                raise SafeError('UPLOAD_READBACK_MISMATCH', 'Drive 讀回核對不符')
            ops.append(row['operation'])
        return ops
    err_code = _redact(receipt.get('error') or 'UPLOAD_FAILED', token)
    detail = err_code + (' CERTIFICATE_VERIFY_FAILED' if 'CERTIFICATE_VERIFY_FAILED' in str(receipt.get('error_detail')) else '')
    if proc.returncode == 2 and receipt.get('write_state') == 'NOT_WRITTEN' and err_code in TRANSIENT_UPLOAD_ERRORS:
        raise SafeError(err_code, f'Drive 暫時無法連線（{detail}）', retryable=True)
    raise SafeError(err_code, f'Drive 上傳停止（{detail}）')


def load_grades_ledger(grades_path):
    path = Path(grades_path)
    if not path.exists() and not path.is_symlink():
        return b'', []
    if path.is_symlink() or not path.is_file():
        raise SafeError('LEDGER_UNSAFE', 'grades.jsonl 不是一般檔')
    try:
        raw = path.read_bytes()
    except OSError:
        raise SafeError('LEDGER_UNREADABLE', 'grades.jsonl 無法讀取') from None
    if not raw:
        return raw, []
    if not raw.endswith(b'\n'):
        raise SafeError('LEDGER_TRUNCATED', 'grades.jsonl 結尾不完整，疑似斷電半列')
    rows = []
    for idx, line in enumerate(raw.splitlines(), 1):
        try:
            row = json.loads(line.decode('utf-8')) if line.strip() else None
        except (UnicodeDecodeError, ValueError):
            raise SafeError('LEDGER_CORRUPT', f'grades.jsonl 第 {idx} 列損毀或不完整') from None
        if not isinstance(row, dict) or not isinstance(row.get('list_sha'), str) or not SHA256_RE.fullmatch(row['list_sha']):
            raise SafeError('LEDGER_CORRUPT', f'grades.jsonl 第 {idx} 列缺少有效 list_sha')
        rows.append(row)
    return raw, rows


def atomic_write_ledger(grades_path, content_bytes):
    path = Path(grades_path)
    tmp = path.with_name(f'.grades.jsonl.{os.getpid()}.{secrets.token_hex(4)}.tmp')
    fd = os.open(str(tmp), os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_NOFOLLOW', 0), 0o600)
    try:
        with os.fdopen(fd, 'wb') as fh:
            fh.write(content_bytes); fh.flush(); os.fsync(fh.fileno())
        os.chmod(str(tmp), 0o600)
        os.replace(str(tmp), str(path))
        _fsync_dir(path.parent)
    finally:
        if tmp.exists() or tmp.is_symlink():
            tmp.unlink()


def find_lists_for_day(groups_dir, day_str):
    return [(m[1], e) for e in sorted(Path(groups_dir).iterdir())
            if (m := LIST_NAME_RE.match(e.name)) and m[2] == day_str]


def _resolve_base_day(args, run_date):
    if args.confirmed_last_day:
        if not args.day:
            raise SafeError('CONFIRMED_DAY_REQUIRED', '--confirmed-last-day 必須搭配 --day')
        return run_date.isoformat()
    base_str = week_last_trading_day(run_date, args.holiday_dir)
    if base_str is None or run_date.isoformat() < base_str:
        return None
    return base_str


def _data_tls_failures():
    # Use the interpreter that just failed. Only pass configured host names to the notification.
    script = TOOLS_DIR / 'check-pinned-python-tls.py'
    proc = subprocess.run([sys.executable, '-I', '-B', str(script), 'drive-feed'],
                          env={'PATH': '/usr/bin:/bin'}, capture_output=True, text=True, timeout=30)
    pin = _load('wg_pin', 'lib/pinned_python.py')
    hosts = pin.tls_hosts(TOOLS_DIR / 'lib/pinned-python.json', 'drive-feed')
    failed = set()
    for line in proc.stdout.splitlines():
        host, sep, reason = line.partition('｜不通｜')
        if sep and host in hosts and pin.certificate_verification_failed(RuntimeError(reason)):
            failed.add(host)
    if not failed:
        proc.check_returncode()
    return sorted(failed)


def _emit_alert_and_log(ts, args, *, ep, day_str, attempt, code, title, body, hint='', token=''):
    # --alert-log is the offline test sink. Only diagnose the final fetch failure, never each retry.
    if args.alert_log is None and code in {'WAITING_INDEX_DATA', 'WAITING_MARKET_PRICES', 'WAITING_FINMIND', 'BRAIN_TIMEOUT'}:
        try:
            failed = _data_tls_failures()
            if failed:
                body += ' CERTIFICATE_VERIFY_FAILED：' + '、'.join(failed)
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            log_event(ts, args.cmd, ep=ep, day=day_str, attempt=attempt, result='TLS_CHECK_FAILED', extra=type(exc).__name__)
    res = _alert(args, title, body, hint, token)
    log_event(ts, args.cmd, ep=ep, day=day_str, attempt=attempt, result=code,
              extra=f'alert={_alert_code(res)}')


def cmd_list(args, clock, run_date):
    run_str = run_date.isoformat()
    base_str = _resolve_base_day(args, run_date)
    if base_str is None:
        log_event(clock.now_iso(), 'list', day=run_str, result='SKIP_NOT_LAST_TRADING_DAY')
        return 0
    is_early_week = (run_date.weekday() <= 2) and not args.confirmed_last_day
    deadline_dt = parse_deadline(run_date, args.deadline or '18:45')
    token = read_finmind_token(args.finmind_env_file)
    groups_dir = Path(args.groups_dir)
    attempt, ran_final_round = 0, False
    while True:
        attempt += 1
        attempt_ts, ep, missing_ref = clock.now_iso(), '-', 0
        stage = 'generate'
        is_final_round = clock.now() >= deadline_dt
        ran_final_round = ran_final_round or is_final_round
        try:
            with acquire_lock(groups_dir) as acquired:
                if not acquired:
                    raise SafeError('LOCK_BUSY', '另一個族群名單工作正在執行', retryable=True)
                cleanup_stale_tmps(groups_dir)
                ensure_private_dir(groups_dir / 'receipts')
                ep = lookup_friday_episode(args.registry, run_date)
                if ep is None:
                    if is_early_week:
                        log_event(attempt_ts, 'list', day=base_str, attempt=attempt,
                                  result='WAITING_REGISTRY_EARLY_WEEK')
                        return 0
                    raise SafeError('WAITING_REGISTRY', '本週週五集尚未登記', retryable=True)
                json_path = groups_dir / f'族群名單-{ep}-{base_str}.json'
                md_path = groups_dir / f'族群名單-{ep}-{base_str}.md'
                if json_path.exists() or json_path.is_symlink():
                    verify_groups_pair(json_path, md_path, ep, base_str)
                    local_state = 'REUSED_LOCAL'
                else:
                    if md_path.is_symlink():
                        raise SafeError('LIST_FILE_MISSING', '名單 Markdown 不可為捷徑')
                    tmp_dir = Path(tempfile.mkdtemp(prefix='.tmp-groups-', dir=str(groups_dir)))
                    try:
                        child_args = ['groups', '--day', base_str, '--ep', ep, '--out', str(tmp_dir)]
                        if args.official_base:
                            child_args += ['--official-base', args.official_base]
                        if args.finmind_base:
                            child_args += ['--finmind-base', args.finmind_base]
                        if is_final_round:
                            child_args.append('--final-round')
                        brain_timeout = _subproc_timeout(clock, args.alarm_budget_sec, 600)
                        proc = run_brain(args.brain_script, child_args, token, tmp_dir, clock, timeout_sec=brain_timeout)
                        found_ref = _extract_missing_ref(proc.stderr, proc.stdout)
                        if found_ref is not None:
                            missing_ref = found_ref
                        if proc.returncode != 0:
                            raise _classify_brain_error('list', (proc.stdout or '') + '\n' + (proc.stderr or ''))
                        tmp_json = tmp_dir / f'族群名單-{ep}-{base_str}.json'
                        tmp_md = tmp_dir / f'族群名單-{ep}-{base_str}.md'
                        verify_groups_pair(tmp_json, tmp_md, ep, base_str)
                        _install_pair(tmp_json, tmp_md, json_path, md_path)
                    finally:
                        shutil.rmtree(str(tmp_dir), ignore_errors=True)
                    local_state = 'GENERATED'
                    if missing_ref > 0:
                        res = _alert(
                            args, '每週族群名單已產出（含缺參考價剔除）',
                            f'{ep}（執行 {clock.now().date().isoformat()}，基準 {base_str}）已產出，缺參考價剔除 {missing_ref} 檔。',
                            token=token,
                        )
                        log_event(attempt_ts, 'list', ep=ep, day=base_str, attempt=attempt,
                                  result='GENERATED', extra=f'missing_ref={missing_ref} alert={_alert_code(res)}')
                stage = 'upload'
                upload_timeout = _subproc_timeout(clock, args.alarm_budget_sec, 300)
                ops = upload_groups_pair(json_path, md_path, groups_dir, ep, base_str,
                                         api_base=args.drive_api_base, credentials=args.drive_credentials,
                                         inbox_folder=args.inbox_folder, token=token, timeout_sec=upload_timeout)
                extra = f'local={local_state} drive={",".join(ops)}'
                if missing_ref > 0:
                    extra += f' missing_ref={missing_ref}'
                log_event(attempt_ts, 'list', ep=ep, day=base_str, attempt=attempt,
                          result='DONE', extra=extra)
                return 0
        except SafeError as err:
            if err.missing_ref is not None:
                missing_ref = err.missing_ref
            if err.retryable and clock.now() < deadline_dt:
                log_event(attempt_ts, 'list', ep=ep, day=base_str, attempt=attempt, result=err.code)
                if clock.wait_next(deadline_dt, args.retry_interval_sec, args.clock_step_sec):
                    continue
            if clock.now() >= deadline_dt and not ran_final_round and err.code != 'ALARM_BUDGET_EXHAUSTED':
                log_event(attempt_ts, 'list', ep=ep, day=base_str, attempt=attempt, result=err.code)
                continue
            exec_day = clock.now().date().isoformat()
            hint = manual_rerun_hint(args, base_str, typhoon_hint=(err.code == 'WAITING_INDEX_DATA'))
            note = '（不拿前一天頂替）' if (err.retryable and stage != 'upload') else ''
            ref_note = f'（缺參考價剔除 {missing_ref} 檔）' if missing_ref > 0 else ''
            title = '每週族群名單上傳失敗' if stage == 'upload' else '每週族群名單未產出'
            _emit_alert_and_log(attempt_ts, args, ep=ep, day_str=base_str, attempt=attempt, code=err.code,
                                title=title,
                                body=f'{ep}（執行 {exec_day}，基準 {base_str}）{err.message}{note}{ref_note}。',
                                hint=hint, token=token)
            return 1


def cmd_grade(args, clock, run_date):
    run_str = run_date.isoformat()
    base_str = _resolve_base_day(args, run_date)
    if base_str is None:
        log_event(clock.now_iso(), 'grade', day=run_str, result='SKIP_NOT_LAST_TRADING_DAY')
        return 0
    is_early_week = (run_date.weekday() <= 2) and not args.confirmed_last_day
    prev_day = parse_iso_day(args.list_day, 'INVALID_LIST_DAY').isoformat() if args.list_day \
        else previous_week_last_trading_day(dt.date.fromisoformat(base_str), args.holiday_dir)
    deadline_dt = parse_deadline(run_date, args.deadline or '19:15')
    token = read_finmind_token(args.finmind_env_file)
    groups_dir, grades_path = Path(args.groups_dir), Path(args.groups_dir) / 'grades.jsonl'
    attempt, prev_ep = 0, '-'
    while True:
        attempt += 1
        attempt_ts = clock.now_iso()
        try:
            with acquire_lock(groups_dir) as acquired:
                if not acquired:
                    raise SafeError('LOCK_BUSY', '另一個族群名單工作正在執行', retryable=True)
                cleanup_stale_tmps(groups_dir)
                prior_hits = find_lists_for_day(groups_dir, prev_day)
                if len(prior_hits) > 1:
                    raise SafeError('PRIOR_LIST_AMBIGUOUS', f'{prev_day} 找到多份上一週名單')
                if not prior_hits:
                    if base_str < FIRST_LIVE_GRADE_DAY:
                        log_event(attempt_ts, 'grade', day=base_str, attempt=attempt, result='NO_PRIOR_LIST_BEFORE_LAUNCH')
                        return 0
                    raise SafeError('PRIOR_LIST_MISSING', f'找不到上一週 {prev_day} 的名單檔')
                prev_ep, prev_json = prior_hits[0]
                if prev_json.is_symlink() or not prev_json.is_file():
                    raise SafeError('PRIOR_LIST_UNSAFE', f'上一週 {prev_day} 名單檔不是一般檔')
                raw, existing = load_grades_ledger(grades_path)
                if run_str > base_str:
                    _, prev_sha = verify_list_json(prev_json, prev_ep, prev_day)
                    if any(r.get('list_sha') == prev_sha and r.get('結算日') == base_str for r in existing):
                        log_event(attempt_ts, 'grade', ep=prev_ep, day=base_str, attempt=attempt, result='ALREADY_GRADED')
                        return 0
                today_hits = find_lists_for_day(groups_dir, base_str)
                if len(today_hits) > 1:
                    raise SafeError('TODAY_LIST_AMBIGUOUS', f'{base_str} 找到多份當天名單')
                if not today_hits:
                    if is_early_week:
                        log_event(attempt_ts, 'grade', ep=prev_ep, day=base_str, attempt=attempt,
                                  result='WAITING_TODAY_LIST_EARLY_WEEK')
                        return 0
                    raise SafeError('WAITING_TODAY_LIST', '當天新名單還沒做好', retryable=True)
                today_ep, today_json = today_hits[0]
                today_obj, _ = verify_groups_pair(today_json, today_json.with_suffix('.md'), today_ep, base_str)
                expected_prev = today_obj.get('上週收盤')
                if not isinstance(expected_prev, str) or expected_prev != prev_day:
                    raise SafeError('PREV_DAY_MISMATCH',
                                    f'當週名單的上週收盤（{expected_prev}）與要對的基準日（{prev_day}）不符')
                tmp_home = Path(tempfile.mkdtemp(prefix='.tmp-grade-', dir=str(groups_dir)))
                try:
                    proc = run_brain(args.brain_script, ['grade', '--list', str(prev_json), '--day', base_str],
                                     token, tmp_home, clock)
                finally:
                    shutil.rmtree(str(tmp_home), ignore_errors=True)
                if proc.returncode != 0:
                    raise _classify_brain_error('grade', (proc.stdout or '') + '\n' + (proc.stderr or ''))
                try:
                    row = json.loads(proc.stdout)
                except ValueError:
                    raise SafeError('GRADE_OUTPUT_INVALID', '對答案輸出不是有效 JSON') from None
                if not isinstance(row, dict):
                    raise SafeError('GRADE_OUTPUT_INVALID', '對答案輸出必須是物件')
                sha = row.get('list_sha')
                if row.get('基準日') != prev_day or row.get('結算日') != base_str \
                        or not isinstance(sha, str) or not SHA256_RE.fullmatch(sha):
                    raise SafeError('GRADE_IDENTITY_INVALID', '對答案輸出身分或指紋不符')
                raw, existing = load_grades_ledger(grades_path)
                new_canon = json.dumps(row, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
                for prior in existing:
                    if prior.get('list_sha') != sha:
                        continue
                    old_canon = json.dumps(prior, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
                    if old_canon == new_canon:
                        log_event(attempt_ts, 'grade', ep=prev_ep, day=base_str, attempt=attempt, result='ALREADY_GRADED')
                        return 0
                    raise SafeError('GRADE_CONFLICT', '同一份名單對答案結果與舊列不同，已停止且未改動舊列')
                atomic_write_ledger(grades_path, raw + (new_canon + '\n').encode('utf-8'))
                log_event(attempt_ts, 'grade', ep=prev_ep, day=base_str, attempt=attempt, result='DONE')
                return 0
        except SafeError as err:
            if err.retryable and clock.now() < deadline_dt:
                log_event(attempt_ts, 'grade', ep=prev_ep, day=base_str, attempt=attempt, result=err.code)
                if clock.wait_next(deadline_dt, args.retry_interval_sec, args.clock_step_sec):
                    continue
            exec_day = clock.now().date().isoformat()
            hint = manual_rerun_hint(args, base_str, typhoon_hint=(err.code == 'WAITING_INDEX_DATA'), prev_day=prev_day)
            _emit_alert_and_log(attempt_ts, args, ep=prev_ep, day_str=base_str, attempt=attempt, code=err.code,
                                title='每週族群對答案失敗',
                                body=f'{prev_ep}（執行 {exec_day}，基準 {prev_day}，結算 {base_str}）{err.message}。{hint}',
                                token=token)
            return 1


def build_parser():
    parser = argparse.ArgumentParser(description='每週族群名單與對答案外殼（僅提供 list 與 grade）')
    sub = parser.add_subparsers(dest='cmd', required=True)
    for name in ('list', 'grade'):
        p = sub.add_parser(name)
        p.add_argument('--groups-dir', type=Path, default=DEFAULT_GROUPS_DIR)
        p.add_argument('--finmind-env-file', type=Path, required=True)
        p.add_argument('--holiday-dir', type=Path, default=DEFAULT_HOLIDAY_DIR)
        p.add_argument('--day', default=None)
        p.add_argument('--confirmed-last-day', action='store_true')
        p.add_argument('--now', default=None)
        p.add_argument('--deadline', default=None)
        p.add_argument('--retry-interval-sec', type=float, default=600.0)
        p.add_argument('--notification-root', type=Path, default=None)
        p.add_argument('--clock-step-sec', type=float, default=0.0, help=argparse.SUPPRESS)
        p.add_argument('--sim-work-sec', type=float, default=0.0, help=argparse.SUPPRESS)
        p.add_argument('--brain-script', type=Path,
                       default=DEFAULT_LIST_SCRIPT if name == 'list' else DEFAULT_BRAIN_SCRIPT,
                       help=argparse.SUPPRESS)
        p.add_argument('--drive-api-base', default=None, help=argparse.SUPPRESS)
        p.add_argument('--drive-credentials', type=Path, default=None, help=argparse.SUPPRESS)
        p.add_argument('--alert-log', type=Path, default=None, help=argparse.SUPPRESS)
        if name == 'list':
            p.add_argument('--registry', type=Path, required=True)
            p.add_argument('--official-base', default=None)
            p.add_argument('--inbox-folder', default=None)
            p.add_argument('--finmind-base', default=None, help=argparse.SUPPRESS)
            p.add_argument('--alarm-budget-sec', type=float, default=DEFAULT_ALARM_BUDGET_SEC, help=argparse.SUPPRESS)
        else:
            p.add_argument('--list-day', default=None)
    return parser


def main(argv=None):
    os.umask(0o077)
    args = build_parser().parse_args(argv)
    exec_day = dt.datetime.now(TAIPEI).date().isoformat()
    day_label = args.day or exec_day
    title = '每週族群名單未產出' if args.cmd == 'list' else '每週族群對答案失敗'
    try:
        clock = Clock(args.now, args.sim_work_sec)
        exec_day = clock.now().date().isoformat()
        day_label = args.day or exec_day
        run_date = parse_iso_day(day_label)
        return cmd_list(args, clock, run_date) if args.cmd == 'list' else cmd_grade(args, clock, run_date)
    except SafeError as err:
        hint = manual_rerun_hint(args, day_label) if re.fullmatch(r'\d{4}-\d{2}-\d{2}', day_label) else ''
        _emit_alert_and_log(dt.datetime.now(TAIPEI).isoformat(timespec='seconds'), args, ep='-', day_str=day_label,
                            attempt=None, code=err.code, title=title,
                            body=f'執行 {exec_day}（{day_label}）{err.message}。', hint=hint)
        return 1
    except Exception as exc:
        code = f'UNEXPECTED_{type(exc).__name__}'
        _emit_alert_and_log(dt.datetime.now(TAIPEI).isoformat(timespec='seconds'), args, ep='-', day_str=day_label,
                            attempt=None, code=code, title=title,
                            body=f'執行 {exec_day}（{day_label}）發生未預期錯誤（{code}）。')
        return 1


if __name__ == '__main__':
    sys.exit(main())
