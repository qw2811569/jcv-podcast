"""Read-only root component probe; no trusted entry/session or product mutation."""
from pathlib import Path
import datetime
import hashlib
import importlib.util
import json
import os
import sys
import tempfile

assert os.geteuid() == 0
OUT = Path(__file__).resolve().parent
ROOT = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022/scripts/friday-operator')
spec = importlib.util.spec_from_file_location('root_self_audit_components', ROOT/'test_native_capture.py')
t = importlib.util.module_from_spec(spec); sys.modules[spec.name] = t; spec.loader.exec_module(t)
C, cm = t.contracts, t.capture_mod

class StreamingProcPath(type(Path())):
    """Prototype only: keep the enumeration FD live while the caller reads it."""
    def iterdir(self):
        with os.scandir(self) as entries:
            for entry in entries:
                yield type(self)(entry.path)

class OneActualPID:
    def __init__(self, path_type):
        self.path_type = path_type
    def iterdir(self):
        return iter([self.path_type('/proc')/str(os.getpid())])

def call(reader):
    try:
        rows = C.collector.proc_audit(reader)
        return {'accepted': True, 'rows': rows}
    except Exception as error:
        return {'accepted': False, 'errorType': type(error).__name__, 'code': str(error)}

with tempfile.TemporaryDirectory(prefix='p3-readonly-self-audit-') as temporary:
    repo = Path(temporary)
    reader = cm._RealReader({'repo': str(repo)}, C, {})
    reader.proc = OneActualPID(Path)
    original_self = call(reader)
    reader.proc = OneActualPID(StreamingProcPath)
    prototype_idle = call(reader)
    path = repo/'own-writable.txt'
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_RDWR | os.O_CLOEXEC, 0o600)
    try:
        prototype_writer = call(reader)
        expected = hashlib.sha256(str(path).encode()).hexdigest()
        assert prototype_writer['accepted'] and any(row['pid'] == os.getpid() and expected in row['writePathShas'] for row in prototype_writer['rows'])
    finally:
        os.close(fd)
    reader.proc = Path('/proc')
    whole_original = call(reader)
    reader.proc = StreamingProcPath('/proc')
    whole_prototype = call(reader)
    assert original_self.get('code') == 'FD_RACE'
    assert prototype_idle['accepted'] and prototype_idle['rows'] == []
    receipt = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
               'tier': 'REAL_ROOT_PROC_FD_COMPONENT_SYNTHETIC_SINGLE_PID_ENUMERATOR_SEPARATE_WHOLE_HOST_READS',
               'euid': os.geteuid(), 'readerTypeUnchanged': type(reader).__name__,
               'originalCollectorUnchangedSha256': hashlib.sha256((ROOT/'source/friday-r14-collector/native_collector.py').read_bytes()).hexdigest(),
               'captureSha256': hashlib.sha256((ROOT/'native_capture.py').read_bytes()).hexdigest(),
               'originalRealSelfFDEnumeration': original_self, 'prototypeRealSelfFDIdle': prototype_idle,
               'prototypeActualOwnWritableFD': prototype_writer, 'wholeHostOriginal': whole_original,
               'wholeHostPrototype': whole_prototype, 'productionFilesEdited': False,
               'sourceClosureOrNativeSessionAccepted': False,
               'scope': 'prototype enumeration lifetime only; no PID/FD exclusion, no collector type change, no swallowed race; private temporary file only'}
(OUT/'native-proc-self-audit-root-probe.json').write_text(json.dumps(receipt, indent=2)+'\n')
print(json.dumps(receipt))
