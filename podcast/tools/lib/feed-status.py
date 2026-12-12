"""Durable append-only attempt history; no transport, model, or retry authority."""
import datetime, fcntl, json, os, platform, re, stat, subprocess, sys, tempfile, uuid
from pathlib import Path

TAIPEI = datetime.timezone(datetime.timedelta(hours=8))
PHASES = {'environment', 'collect', 'prepare', 'method_preflight', 'upload'}
MAC_FORMAL_VOLUME = Path('/Volumes/JCV-Projects')
MAC_FORMAL_ROOT = MAC_FORMAL_VOLUME / 'runtime/jcv-podcast/podcast'
TELEGRAM_CHANNEL_REL = Path('data/production-notify/telegram-channel.json')


def _volume_mounted(volume):
    try:
        info = Path(volume).lstat()
    except OSError:
        return False
    return not stat.S_ISLNK(info.st_mode) and stat.S_ISDIR(info.st_mode) and os.path.ismount(volume)


def resolve_notification_config(state_dir, *, config_dir=None, formal_fallback=False,
                                formal_volume=MAC_FORMAL_VOLUME, formal_root=MAC_FORMAL_ROOT,
                                is_darwin=None):
    darwin = (platform.system() == 'Darwin') if is_darwin is None else is_darwin
    state_path = Path(state_dir)
    if config_dir is not None:
        return Path(config_dir), 'explicit', None
    if darwin:
        local_flag = state_path / TELEGRAM_CHANNEL_REL
        if os.path.lexists(local_flag):
            return state_path, 'state', None
        if formal_fallback:
            if not _volume_mounted(formal_volume):
                return None, 'formal_volume_unmounted', 'no_channel_volume_unmounted'
            return Path(formal_root), 'formal_root', None
    return state_path, 'state', None


def send_ops_alert(state_dir, title, body, *, config_dir=None, formal_fallback=False,
                   formal_volume=MAC_FORMAL_VOLUME, formal_root=MAC_FORMAL_ROOT,
                   runner=subprocess.run, node='node', is_darwin=None):
    resolved_config, source, unmounted_action = resolve_notification_config(
        state_dir,
        config_dir=config_dir,
        formal_fallback=formal_fallback,
        formal_volume=formal_volume,
        formal_root=formal_root,
        is_darwin=is_darwin,
    )
    if unmounted_action:
        return {'config_source': source, 'notification': {'action': unmounted_action}}
    line = ' '.join(str(body).splitlines())
    module = (Path(__file__).resolve().parents[1] / 'send-ops-alert.mjs').as_uri()
    script = ('import {sendOpsAlert} from ' + json.dumps(module) + ';'
              'console.log(JSON.stringify(await sendOpsAlert({podcastDir:process.argv[1],'
              'configDir:process.argv[2],title:process.argv[3],body:process.argv[4]})))')
    try:
        sent = runner([node, '--input-type=module', '-e', script, str(state_dir), str(resolved_config), title, line],
                      capture_output=True, text=True, timeout=30, check=True)
        return {'config_source': source, 'notification': json.loads(sent.stdout)}
    except (OSError, subprocess.SubprocessError, ValueError) as error:
        return {'config_source': source, 'notification_error': type(error).__name__}


def _clean_gaps(gaps, fallback=()):
    raw = fallback if gaps is None else gaps
    if isinstance(raw, (str, bytes)) or not hasattr(raw, '__iter__'):
        raw = [raw]
    out = []
    for item in raw:
        if item is None:
            continue
        if isinstance(item, str):
            text = item
        elif isinstance(item, dict):
            text = json.dumps(item, ensure_ascii=False, sort_keys=True)
        else:
            text = str(item)
        if text not in out:
            out.append(text)
    return out


def redact(text):
    text = re.sub(r'\b((?:https?|wss?)://)[^\s/]+@', r'\1[REDACTED]@', text, flags=re.I)
    text = re.sub(r'''\b((?:set-cookie|cookie|(?:proxy-)?authorization)["']?[ \t]*[:=][ \t]*)(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|[^\r\n]*)''',
                  r'\1[REDACTED]', text, flags=re.I)
    text = re.sub(r'\bBearer\s+[\w.~+/=-]+', 'Bearer [REDACTED]', text, flags=re.I)
    text = re.sub(r'''\b((?:[\w-]*token|[\w-]*password|api[_-]?key|client[_-]?secret|(?:AGENT_BRIDGE_(?:REMOTE|DASHBOARD)_)?pin)["']?[ \t]*[:=][ \t]*)(?:"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|[^\s&,;'"}]+)''',
                  r'\1[REDACTED]', text, flags=re.I)
    return re.sub(r'\b(?:sk-[\w-]{8,}|gh[pousr]_[\w-]{8,}|github_pat_[\w-]{8,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)\b', '[REDACTED]', text)


def redact_history(history):
    for row in history['attempts']:
        for key in ('result', 'error'):
            row[key] = redact(row[key])
        row['missing'] = list(dict.fromkeys(redact(gap) for gap in row['missing']))
    return history


class FeedStatus:
    def __init__(self, root, *, date, slot, episode=None, notify=None, notification_root=None,
                 config_root=None, formal_fallback=None, formal_volume=MAC_FORMAL_VOLUME,
                 formal_root=MAC_FORMAL_ROOT):
        self.root = Path(root)
        self.path = self.root / 'inbox/feed-status.json'
        self.date, self.slot, self.episode = date, slot, episode
        self.notify = notify
        self.notification_root = Path(notification_root) if notification_root is not None else None
        self.config_root = Path(config_root) if config_root is not None else None
        self.formal_fallback = formal_fallback
        self.formal_volume = Path(formal_volume)
        self.formal_root = Path(formal_root)

    def _emit_corrupt_alert(self, archive_name, reason, notify=None):
        ep = self.episode or f'{self.date}-{self.slot or "unknown"}'
        title = f'韭菜之聲｜drive-feed 本輪跳過部分項目（{ep}）'
        body = f'本輪 drive-feed（{ep}）跳過異常項目：帳本 1／1。項目：feed-status.json 損毀已封存為 {archive_name}（{reason[:60]}）'
        try:
            cb = notify or self.notify
            if cb is not None:
                cb(title, body)
                return
            darwin = platform.system() == 'Darwin'
            if self.formal_fallback is None:
                default_state = Path.home() / '.local/state/jcv-podcast/drive-feed'
                use_fallback = (self.notification_root is None and darwin and (
                    self.root == default_state or default_state in self.root.parents))
            else:
                use_fallback = bool(self.formal_fallback)
            state_dir = self.notification_root or (
                (Path.home() / '.local/state/jcv-podcast/drive-feed') if use_fallback else self.root)
            sent = send_ops_alert(
                state_dir,
                title,
                body,
                config_dir=self.config_root,
                formal_fallback=use_fallback,
                formal_volume=self.formal_volume,
                formal_root=self.formal_root,
            )
            if 'notification_error' in sent:
                print(json.dumps({'status': 'FEED_STATUS_ALERT_FAILED',
                                  'config_source': sent.get('config_source'),
                                  'error': sent['notification_error']}, ensure_ascii=False), file=sys.stderr)
            else:
                action = (sent.get('notification') or {}).get('action')
                if action in {'no_channel', 'no_channel_volume_unmounted', 'send_failed', 'config_invalid'}:
                    print(json.dumps({'status': 'FEED_STATUS_ALERT_UNSENT',
                                      'config_source': sent.get('config_source'),
                                      'notification': sent['notification']}, ensure_ascii=False), file=sys.stderr)
        except Exception as exc:
            print(json.dumps({'status': 'FEED_STATUS_ALERT_ERROR', 'error': type(exc).__name__}, ensure_ascii=False), file=sys.stderr)

    def record(self, phase, result, *, error='', missing=(), unknown_write=False, attempt_id=None, notify=None):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        corrupt_alert = None
        with self.path.with_suffix('.lock').open('a+b') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            if self.path.is_symlink():
                raise ValueError('FEED_STATUS_SYMLINK')
            if self.path.exists():
                try:
                    history = json.loads(self.path.read_bytes())
                    self.validate(history)
                except (UnicodeError, ValueError, TypeError) as exc:
                    ts = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
                    archive = self.path.with_name(f'{self.path.stem}.corrupt.{ts}{self.path.suffix}')
                    if archive.exists():
                        archive = self.path.with_name(f'{self.path.stem}.corrupt.{ts}.{uuid.uuid4().hex[:8]}{self.path.suffix}')
                    os.replace(self.path, archive)
                    directory = os.open(self.path.parent, os.O_RDONLY)
                    try: os.fsync(directory)
                    finally: os.close(directory)
                    history = {'schema': 'feed-status/v1', 'attempts': []}
                    corrupt_alert = (archive.name, f'{type(exc).__name__}: {exc}')
            else:
                history = {'schema': 'feed-status/v1', 'attempts': []}
            safe_result = result if isinstance(result, str) and result else 'OK'
            safe_error = '' if error is None else (error if isinstance(error, str) else str(error))
            entry = {'sequence':len(history['attempts'])+1, 'attempt_id':attempt_id or str(uuid.uuid4()),
                     'time_taipei':datetime.datetime.now(TAIPEI).isoformat(), 'date':self.date,
                     'slot':self.slot, 'episode':self.episode, 'phase':phase, 'result':safe_result,
                     'error':safe_error, 'missing':_clean_gaps(missing), 'unknown_write':bool(unknown_write)}
            history['attempts'].append(entry)
            self.validate(history)
            redact_history(history)
            with tempfile.NamedTemporaryFile(dir=self.path.parent, prefix='.feed-status-', delete=False) as output:
                output.write((json.dumps(history, ensure_ascii=False, indent=2)+'\n').encode())
                output.flush(); os.fsync(output.fileno())
            try:
                os.replace(output.name, self.path)
                directory = os.open(self.path.parent, os.O_RDONLY)
                try: os.fsync(directory)
                finally: os.close(directory)
            finally:
                if os.path.exists(output.name): os.unlink(output.name)
        if corrupt_alert is not None:
            self._emit_corrupt_alert(*corrupt_alert, notify=notify)
        return entry

    @staticmethod
    def validate(value):
        if not isinstance(value, dict) or set(value) != {'schema', 'attempts'} \
                or value['schema'] != 'feed-status/v1' or not isinstance(value['attempts'], list):
            raise ValueError('FEED_STATUS_INVALID_HISTORY')
        for number, row in enumerate(value['attempts'], 1):
            if not isinstance(row, dict) or set(row) != {'sequence','attempt_id','time_taipei','date','slot','episode',
                                                       'phase','result','error','missing','unknown_write'} \
                    or type(row['sequence']) is not int or row['sequence'] != number \
                    or not isinstance(row['attempt_id'], str) or not re.fullmatch(r'[a-f0-9-]{36}', row['attempt_id']) \
                    or not isinstance(row['time_taipei'], str) or not row['time_taipei'].endswith('+08:00') \
                    or not isinstance(row['date'], str) or datetime.date.fromisoformat(row['date']).isoformat() != row['date'] \
                    or not isinstance(row['slot'], (str, type(None))) or row['slot'] not in {'wed','fri',None} \
                    or (row['episode'] is not None and (not isinstance(row['episode'], str) or not re.fullmatch(r'ep[1-9][0-9]*', row['episode']))) \
                    or not isinstance(row['phase'], str) or row['phase'] not in PHASES or not isinstance(row['result'], str) or not row['result'] \
                    or not isinstance(row['error'], str) or type(row['unknown_write']) is not bool \
                    or not isinstance(row['missing'], list) or not all(isinstance(gap, str) for gap in row['missing']):
                raise ValueError('FEED_STATUS_INVALID_ATTEMPT')
            datetime.datetime.fromisoformat(row['time_taipei'])

    def run(self, phase, call, *, missing=(), unknown_write=False):
        intent = self.record(phase, 'STARTED', missing=missing, unknown_write=unknown_write)
        try:
            value = call()
        except BaseException as error:
            self.record(phase, 'ERROR', error=str(error), missing=missing, unknown_write=unknown_write,
                        attempt_id=intent['attempt_id'])
            raise
        if isinstance(value, dict):
            result = value.get('status') or 'OK'
            gaps = _clean_gaps(value.get('gaps'), fallback=missing)
            raw_reason = value.get('error_original')
            if raw_reason is None:
                raw_reason = value.get('reason')
            reason = '' if raw_reason is None else (raw_reason if isinstance(raw_reason, str) else str(raw_reason))
            if phase == 'upload' and result == 'DONE' and self.episode and value.get('episode') != self.episode:
                result, reason = 'ERROR', 'UPLOAD_EPISODE_MISMATCH: ' + str(value.get('episode'))
            else:
                self.episode = value.get('episode') or self.episode
        else:
            result, gaps, reason = 'OK', _clean_gaps(missing), ''
        uncertain = unknown_write and not (isinstance(value, dict) and
                    (result == 'DONE' or value.get('external_mutations') == 0))
        self.record(phase, result, error=reason, missing=gaps, unknown_write=uncertain,
                    attempt_id=intent['attempt_id'])
        return value
