"""Diagnose unchanged sealed helper bytes; capture child error output only."""
from pathlib import Path
import importlib.util
import io
import json
import subprocess
import unittest

out = Path(__file__).resolve().parent
path = out / 'claude-checkpoint-1/test_native_unit_reference.py'
spec = importlib.util.spec_from_file_location('native_reference_diagnostic_fixture', path)
fixture = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixture)
destination = out / 'claude-checkpoint-1-native-diag'
destination.mkdir(exist_ok=True)
fixture.HERE = destination
real_popen = fixture.m.subprocess.Popen
real_kill = fixture.m._kill_manager_group
children = []
diagnostics = []


def spawn(argv, *args, **kwargs):
    relevant = '--sealed-reference-child' in argv
    if relevant:
        kwargs.update(stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    process = real_popen(argv, *args, **kwargs)
    if relevant:
        children.append(process)
    return process


def stop(process):
    if process not in children:
        return real_kill(process)
    try:
        process.wait(timeout=0.4)
    except subprocess.TimeoutExpired:
        real_kill(process)
    diagnostics.append({'pid': process.pid, 'exit': process.returncode,
        'stdout': process.stdout.read(16384).decode(errors='replace'),
        'stderr': process.stderr.read(16384).decode(errors='replace')})


fixture.m.subprocess.Popen = spawn
fixture.m._kill_manager_group = stop
log = io.StringIO()
suite = unittest.defaultTestLoader.loadTestsFromTestCase(fixture.NativePrivateTests)
result = unittest.TextTestRunner(stream=log, verbosity=2).run(suite)
record = {'tier': 'DIAGNOSTIC_ONLY_STDIO_CAPTURE_SOURCE_BYTES_UNCHANGED',
          'passed': result.wasSuccessful(), 'diagnostics': diagnostics,
          'testOutput': log.getvalue(), 'sourceSha256': fixture.SHA}
(out / 'checkpoint-1-native-diagnostic.json').write_text(json.dumps(record, indent=2) + '\n')
print(json.dumps(record))
