"""Durable append-only attempt history; no transport, model, or retry authority."""
import datetime, fcntl, json, os, re, tempfile, uuid
from pathlib import Path

TAIPEI = datetime.timezone(datetime.timedelta(hours=8))
PHASES = {'environment', 'collect', 'prepare', 'method_preflight', 'upload'}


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
    def __init__(self, root, *, date, slot, episode=None):
        self.path = Path(root) / 'inbox/feed-status.json'
        self.date, self.slot, self.episode = date, slot, episode

    def record(self, phase, result, *, error='', missing=(), unknown_write=False, attempt_id=None):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.path.with_suffix('.lock').open('a+b') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            if self.path.is_symlink():
                raise ValueError('FEED_STATUS_SYMLINK')
            history = json.loads(self.path.read_bytes()) if self.path.exists() else {'schema':'feed-status/v1', 'attempts':[]}
            self.validate(history)
            entry = {'sequence':len(history['attempts'])+1, 'attempt_id':attempt_id or str(uuid.uuid4()),
                     'time_taipei':datetime.datetime.now(TAIPEI).isoformat(), 'date':self.date,
                     'slot':self.slot, 'episode':self.episode, 'phase':phase, 'result':result,
                     'error':error, 'missing':list(dict.fromkeys(missing)), 'unknown_write':unknown_write}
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
            result = value.get('status', 'OK')
            gaps = value.get('gaps', missing)
            reason = value.get('error_original', value.get('reason', ''))
            if phase == 'upload' and result == 'DONE' and self.episode and value.get('episode') != self.episode:
                result, reason = 'ERROR', 'UPLOAD_EPISODE_MISMATCH: ' + str(value.get('episode'))
            else:
                self.episode = value.get('episode') or self.episode
        else:
            result, gaps, reason = 'OK', missing, ''
        uncertain = unknown_write and not (isinstance(value, dict) and
                    (result == 'DONE' or value.get('external_mutations') == 0))
        self.record(phase, result, error=reason, missing=gaps, unknown_write=uncertain,
                    attempt_id=intent['attempt_id'])
        return value
