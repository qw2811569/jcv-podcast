"""Pure-stdlib Telegram failure alert helper for mirror and weekly jobs."""
import sys
sys.dont_write_bytecode = True

import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_TELEGRAM_API_BASE = 'https://api.telegram.org'
OPS_RESEND_SECONDS = 3600
MAX_RESPONSE_BYTES = 65536
REQUEST_TIMEOUT_SECONDS = 10
CREDENTIAL_KEYS = ('TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID')
ENV_LINE_RE = re.compile(r'^\s*(?:export\s+)?(TELEGRAM_BOT_TOKEN|TELEGRAM_CHAT_ID)\s*=\s*(.*?)\s*$')
SAFE_ERROR_RE = re.compile(
    r'^(?:TELEGRAM_CREDENTIALS_MISSING|TIMEOUT|NETWORK_ERROR|'
    r'HTTP_\d{3}_OK_(?:true|false)|RESPONSE_TOO_LARGE|INVALID_JSON|INVALID_API_BASE|TRANSPORT_ERROR)$'
)


def read_credentials(env=None, env_file=None):
    """Read TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID from env, falling back to PODCAST_ENV_FILE."""
    source_env = os.environ if env is None else env
    found = {key: (source_env.get(key) or '').strip() for key in CREDENTIAL_KEYS}
    candidate = env_file if env_file is not None else source_env.get('PODCAST_ENV_FILE')
    if (not found['TELEGRAM_BOT_TOKEN'] or not found['TELEGRAM_CHAT_ID']) and isinstance(candidate, (str, Path)):
        raw_path = str(candidate)
        if os.path.isabs(raw_path):
            path = Path(raw_path)
            try:
                info = path.lstat()
            except OSError:
                info = None
            if info is not None and not stat.S_ISLNK(info.st_mode) and stat.S_ISREG(info.st_mode):
                try:
                    lines = path.read_text(encoding='utf-8').splitlines()
                except (OSError, UnicodeError):
                    lines = []
                for line in lines:
                    match = ENV_LINE_RE.match(line)
                    if not match or found[match.group(1)]:
                        continue
                    value = match.group(2)
                    if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
                        value = value[1:-1]
                    found[match.group(1)] = value.strip()
    if found['TELEGRAM_BOT_TOKEN'] and found['TELEGRAM_CHAT_ID']:
        return {'token': found['TELEGRAM_BOT_TOKEN'], 'chat': found['TELEGRAM_CHAT_ID']}
    return None


def resolve_api_base(env=None):
    """Allow only official api.telegram.org over HTTPS or loopback HTTP for isolated tests."""
    source_env = os.environ if env is None else env
    raw = (source_env.get('TELEGRAM_API_BASE') or DEFAULT_TELEGRAM_API_BASE).strip()
    parsed = urllib.parse.urlparse(raw)
    if parsed.params or parsed.query or parsed.fragment or parsed.username is not None or parsed.password is not None:
        raise ValueError('INVALID_API_BASE')
    if parsed.path not in ('', '/'):
        raise ValueError('INVALID_API_BASE')
    if parsed.scheme == 'https' and parsed.hostname == 'api.telegram.org' and parsed.port is None:
        return f'https://{parsed.netloc}'
    if parsed.scheme == 'http' and parsed.hostname in ('127.0.0.1', 'localhost'):
        return f'http://{parsed.netloc}'
    raise ValueError('INVALID_API_BASE')


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Never forward bot-token URLs on HTTP redirects."""

    def redirect_request(self, *args, **kwargs):
        return None


_DEFAULT_OPENER = urllib.request.build_opener(_NoRedirect).open


def _read_capped(stream):
    data = stream.read(MAX_RESPONSE_BYTES + 1)
    if len(data) > MAX_RESPONSE_BYTES:
        return None
    return data


def send_message(
    credentials,
    title,
    body,
    *,
    api_base=DEFAULT_TELEGRAM_API_BASE,
    timeout=REQUEST_TIMEOUT_SECONDS,
    opener=_DEFAULT_OPENER,
):
    """Send a single Telegram sendMessage request without ever leaking the bot token."""
    if not credentials:
        return {'outcome': 'failed', 'channel': 'telegram', 'error': 'TELEGRAM_CREDENTIALS_MISSING'}
    payload = json.dumps({
        'chat_id': credentials['chat'],
        'text': f'{title}\n{body}'[:3900],
        'disable_web_page_preview': True,
    }).encode('utf-8')
    url = f"{api_base.rstrip('/')}/bot{credentials['token']}/sendMessage"
    request = urllib.request.Request(
        url,
        data=payload,
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    try:
        with opener(request, timeout=timeout) as response:
            status = getattr(response, 'status', None) or response.getcode()
            raw = _read_capped(response)
            if raw is None:
                return {'outcome': 'failed', 'channel': 'telegram', 'error': 'RESPONSE_TOO_LARGE'}
            try:
                data = json.loads(raw.decode('utf-8'))
            except (UnicodeDecodeError, ValueError):
                return {'outcome': 'failed', 'channel': 'telegram', 'error': 'INVALID_JSON'}
            ok_flag = isinstance(data, dict) and data.get('ok') is True
            if status == 200 and ok_flag:
                return {'outcome': 'sent', 'channel': 'telegram'}
            return {'outcome': 'failed', 'channel': 'telegram', 'error': f"HTTP_{status}_OK_{'true' if ok_flag else 'false'}"}
    except urllib.error.HTTPError as err:
        ok_flag = False
        try:
            raw = _read_capped(err)
            if raw is not None:
                data = json.loads(raw.decode('utf-8'))
                ok_flag = isinstance(data, dict) and data.get('ok') is True
        except Exception:
            ok_flag = False
        finally:
            err.close()
        return {'outcome': 'failed', 'channel': 'telegram', 'error': f"HTTP_{err.code}_OK_{'true' if ok_flag else 'false'}"}
    except TimeoutError:
        return {'outcome': 'failed', 'channel': 'telegram', 'error': 'TIMEOUT'}
    except urllib.error.URLError as err:
        code = 'TIMEOUT' if isinstance(err.reason, TimeoutError) else 'NETWORK_ERROR'
        return {'outcome': 'failed', 'channel': 'telegram', 'error': code}
    except Exception:
        return {'outcome': 'failed', 'channel': 'telegram', 'error': 'TRANSPORT_ERROR'}


def _scrub_text(value, token):
    text = str(value or '')
    if token:
        text = text.replace(token, '[REDACTED]')
    return text


def _ensure_aware(timestamp):
    if timestamp.tzinfo is None:
        return timestamp.replace(tzinfo=dt.timezone.utc)
    return timestamp


def _verify_state_dirs(state_root):
    """Verify state_root exists and state_root, state, and ops-alert are not symlinks."""
    root_path = Path(state_root)
    try:
        root_info = root_path.lstat()
    except OSError:
        raise ValueError('STATE_ROOT_MISSING') from None
    if stat.S_ISLNK(root_info.st_mode) or not stat.S_ISDIR(root_info.st_mode):
        raise ValueError('UNSAFE_STATE_ROOT')
    state_dir = root_path / 'state'
    alert_dir = state_dir / 'ops-alert'
    for label, directory in (('UNSAFE_STATE_DIR', state_dir), ('UNSAFE_ALERT_DIR', alert_dir)):
        try:
            info = directory.lstat()
        except FileNotFoundError:
            continue
        except OSError:
            raise ValueError(label) from None
        if stat.S_ISLNK(info.st_mode) or not stat.S_ISDIR(info.st_mode):
            raise ValueError(label)
    state_dir.mkdir(mode=0o700, exist_ok=True)
    alert_dir.mkdir(mode=0o700, exist_ok=True)
    os.chmod(alert_dir, 0o700)
    return alert_dir


def notify_failure(
    state_root,
    *,
    job,
    stage,
    reason,
    detail='',
    dedup_key=None,
    env=None,
    now=None,
    opener=_DEFAULT_OPENER,
):
    """Send a deduplicated (1h) Telegram failure alert and record status under state/ops-alert."""
    source_env = os.environ if env is None else env
    if source_env.get('PODCAST_DISABLE_TELEGRAM_ALERT') == '1':
        return {'action': 'disabled'}
    credentials = read_credentials(env=source_env)
    if credentials is None:
        print(f'{job}: TELEGRAM_ALERT_SKIPPED CREDENTIALS_MISSING', file=sys.stderr, flush=True)
        return {'action': 'credentials_missing'}
    try:
        api_base = resolve_api_base(env=source_env)
    except ValueError:
        print(f'{job}: TELEGRAM_ALERT_FAILED INVALID_API_BASE', file=sys.stderr, flush=True)
        return {'action': 'send_failed', 'error': 'INVALID_API_BASE'}

    safe_reason = ' '.join(_scrub_text(reason, credentials['token']).splitlines()).strip() or 'UNKNOWN_ERROR'
    safe_detail = _scrub_text(detail, credentials['token']).strip()
    title = f'韭菜之聲｜{job} 失敗'
    body = f'stage={stage} reason={safe_reason}' + (f'\n{safe_detail}' if safe_detail else '')

    dedup_token = dedup_key or f'{job}:{stage}:{safe_reason}'
    key = hashlib.sha256(dedup_token.encode('utf-8')).hexdigest()[:16]
    try:
        alert_dir = _verify_state_dirs(state_root)
    except ValueError as err:
        print(f'{job}: TELEGRAM_ALERT_ERROR {err}', file=sys.stderr, flush=True)
        return {'action': 'alert_error', 'error': str(err)}

    lock_path = alert_dir / f'{key}.lock'
    lock_fd = os.open(lock_path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    with os.fdopen(lock_fd, 'rb') as lock_handle:
        try:
            fcntl.flock(lock_handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return {'action': 'claimed_elsewhere', 'key': key}

        current_time = _ensure_aware(now or dt.datetime.now(dt.timezone(dt.timedelta(hours=8))))
        state_file = alert_dir / f'{key}.json'
        prior = None
        if state_file.is_file() and not state_file.is_symlink():
            try:
                prior = json.loads(state_file.read_text(encoding='utf-8'))
            except (OSError, ValueError):
                prior = None
        if isinstance(prior, dict) and prior.get('outcome') == 'sent' and isinstance(prior.get('at'), str):
            try:
                prior_at = _ensure_aware(dt.datetime.fromisoformat(prior['at']))
                elapsed = (current_time - prior_at).total_seconds()
                if 0 <= elapsed < OPS_RESEND_SECONDS:
                    return {'action': 'deduped', 'key': key}
            except ValueError:
                pass

        sent = send_message(credentials, title, body, api_base=api_base, opener=opener)
        outcome = 'sent' if sent.get('outcome') == 'sent' else 'failed'
        raw_error = sent.get('error') if outcome == 'failed' else None
        error = raw_error if (isinstance(raw_error, str) and SAFE_ERROR_RE.match(raw_error)) else (
            'TRANSPORT_ERROR' if outcome == 'failed' else None
        )
        record = {
            'key': f'ops-alert:{key}',
            'channel': 'telegram',
            'job': job,
            'stage': stage,
            'reason': safe_reason,
            'outcome': outcome,
            'error': error,
            'semantics': 'transport_accepted_not_read',
            'at': current_time.isoformat(),
        }
        log_path = alert_dir / 'log.jsonl'
        log_fd = os.open(log_path, os.O_CREAT | os.O_WRONLY | os.O_APPEND | os.O_NOFOLLOW, 0o600)
        with os.fdopen(log_fd, 'a', encoding='utf-8') as log_out:
            log_out.write(json.dumps(record, ensure_ascii=False) + '\n')
        temp_file = alert_dir / f'.{key}.{os.getpid()}.tmp'
        tmp_fd = os.open(temp_file, os.O_CREAT | os.O_WRONLY | os.O_TRUNC | os.O_NOFOLLOW, 0o600)
        with os.fdopen(tmp_fd, 'w', encoding='utf-8') as tmp_out:
            tmp_out.write(json.dumps(record, ensure_ascii=False, indent=2) + '\n')
        os.replace(temp_file, state_file)

        if outcome != 'sent':
            print(f'{job}: TELEGRAM_ALERT_FAILED {error}', file=sys.stderr, flush=True)
        return {'action': 'notified' if outcome == 'sent' else 'send_failed', 'key': key, 'error': error}


def safe_notify_failure(*args, **kwargs):
    """Best-effort wrapper around notify_failure that never raises or leaks secrets."""
    try:
        return notify_failure(*args, **kwargs)
    except Exception as exc:
        job = kwargs.get('job', 'mirror')
        print(f'{job}: TELEGRAM_ALERT_ERROR {type(exc).__name__}', file=sys.stderr, flush=True)
        return {'action': 'alert_error', 'error': type(exc).__name__}
