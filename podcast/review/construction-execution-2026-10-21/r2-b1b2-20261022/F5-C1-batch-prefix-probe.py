"""Call the actual bounded drain consumer with controlled raw batches."""
from pathlib import Path
from unittest import mock
import datetime
import hashlib
import importlib.util
import json
import struct
import sys

repo, output = map(Path, sys.argv[1:])
spec = importlib.util.spec_from_file_location('root_c1_raw_batch', repo/'scripts/friday-operator/native_systemd.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
digest = hashlib.sha256((repo/'scripts/friday-operator/native_systemd.py').read_bytes()).hexdigest()
event = lambda wd, mask, cookie: struct.pack('iIII', wd, mask, cookie, 0)
first, last = event(1, m._IN_MODIFY, 71), event(1, m._IN_MODIFY, 73)
index = {1: {'bindings': [{'role': 'held-file', 'path': '/SYNTHETIC', 'names': []}]}}
rows = []
for label, raw in (('valid_only', first), ('valid_then_malformed_tail', first+b'\x01\x00\x00'),
                   ('valid_unknown_valid', first+event(9, m._IN_MODIFY, 72)+last),
                   ('valid_overflow_valid', first+event(-1, m._IN_Q_OVERFLOW, 72)+last)):
    received = []
    with mock.patch.object(m, '_prep_inotify_read', side_effect=[raw, b'']):
        try:
            m._prep_watch_drain(-1, index, received.append)
            error = None
        except Exception as exc:
            error = str(exc)
    rows.append({'case': label, 'rawBytes': len(raw), 'rawSha256': hashlib.sha256(raw).hexdigest(),
                 'error': error, 'receivedEvents': received})
record = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'sourceSha256': digest,
          'scope': 'actual _prep_watch_drain with controlled raw input; synthetic fault seam, no kernel/manager acceptance',
          'actualManagerCalls': 0, 'results': rows}
with output.open('x') as stream:
    json.dump(record, stream, indent=2)
    stream.write('\n')
print(json.dumps(record))
