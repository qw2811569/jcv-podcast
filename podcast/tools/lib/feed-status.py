"""Durable append-only attempt history; no transport, model, or retry authority."""
import datetime, fcntl, json, os, re, shutil, subprocess, tempfile, uuid
from pathlib import Path

TAIPEI = datetime.timezone(datetime.timedelta(hours=8))
PHASES = {'environment', 'collect', 'prepare', 'method_preflight', 'upload'}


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


class FeedStatus:
    def __init__(self, root, *, date, slot, episode=None, notify=None):
        self.root = Path(root)
        self.path = self.root / 'inbox/feed-status.json'
        self.date, self.slot, self.episode = date, slot, episode
        self.notify = notify

    def _emit_corrupt_alert(self, archive_name, reason, notify=None):
        ep = self.episode or f'{self.date}-{self.slot or "unknown"}'
        title = f'韭菜之聲｜drive-feed 本輪跳過部分項目（{ep}）'
        body = f'本輪 drive-feed（{ep}）跳過 1 項、共 1 項。項目：feed-status.json 損毀已封存為 {archive_name}（{reason[:60]}）'
        try:
            cb = notify or self.notify
            if cb is not None:
                cb(title, body)
            else:
                tools = Path(__file__).resolve().parents[1]
                node = shutil.which('node') or 'node'
                subprocess.run(
                    [node, str(tools / 'send-ops-alert.mjs'), title, body],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=5,
                    check=False,
                )
        except Exception:
            pass

    def record(self, phase, result, *, error='', missing=(), unknown_write=False, attempt_id=None, notify=None):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.path.with_suffix('.lock').open('a+b') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            if self.path.is_symlink():
                raise ValueError('FEED_STATUS_SYMLINK')
            if self.path.exists():
                try:
                    history = json.loads(self.path.read_bytes())
                    self.validate(history)
                except (UnicodeError, ValueError) as exc:
                    ts = datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
                    archive = self.path.with_name(f'{self.path.stem}.corrupt.{ts}{self.path.suffix}')
                    if archive.exists():
                        archive = self.path.with_name(f'{self.path.stem}.corrupt.{ts}.{uuid.uuid4().hex[:8]}{self.path.suffix}')
                    os.replace(self.path, archive)
                    history = {'schema': 'feed-status/v1', 'attempts': []}
                    self._emit_corrupt_alert(archive.name, f'{type(exc).__name__}: {exc}', notify=notify)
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
                    or row['slot'] not in {'wed','fri',None} \
                    or (row['episode'] is not None and not re.fullmatch(r'ep[1-9][0-9]*', row['episode'])) \
                    or row['phase'] not in PHASES or not isinstance(row['result'], str) or not row['result'] \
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
            raw_gaps = value.get('gaps')
            gaps = _clean_gaps(raw_gaps, fallback=missing)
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
