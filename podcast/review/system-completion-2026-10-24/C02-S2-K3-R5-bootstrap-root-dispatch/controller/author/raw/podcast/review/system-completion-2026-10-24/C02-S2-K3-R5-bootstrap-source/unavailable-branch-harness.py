#!/usr/bin/env python3
import json
import pathlib
import subprocess
import sys

source_path = pathlib.Path('podcast/tools/lib/run-child.test.mjs')
source = source_path.read_text(encoding='utf-8')
start_marker = "  const coordinator = String.raw`\n"
end_marker = "\n`\n  const coordinated = spawnSync"
start = source.index(start_marker) + len(start_marker)
end = source.index(end_marker, start)
coordinator = source[start:end]
needle = "open(f'/proc/{os.getpid()}/task/{os.getpid()}/children')"
assert coordinator.count(needle) == 1
instrumentation = """\n_real_popen = subprocess.Popen\n_popen_calls = 0\ndef counted_popen(*args, **kwargs):\n    global _popen_calls\n    _popen_calls += 1\n    return _real_popen(*args, **kwargs)\nsubprocess.Popen = counted_popen\ndef injected_open(path, *args, **kwargs):\n    expected = f'/proc/{os.getpid()}/task/{os.getpid()}/children'\n    if path == expected:\n        raise FileNotFoundError(2, 'test-only exact own-proc-children injection', path)\n    return open(path, *args, **kwargs)\nimport atexit\natexit.register(lambda: print('HARNESS_POPEN_CALLS ' + str(_popen_calls), flush=True))\n"""
import_line = 'import ctypes, json, os, signal, subprocess, sys, time\n'
assert coordinator.count(import_line) == 1
injected = coordinator.replace(import_line, import_line + instrumentation, 1).replace(needle, needle.replace('open(', 'injected_open(', 1), 1)
run = subprocess.run([sys.executable, '-c', injected, '/not-started/node', '/not-started/test.mjs'], text=True, capture_output=True)
lines = run.stdout.splitlines()
facts_line = next(line for line in lines if line.startswith('RUN_CHILD_COORDINATOR '))
facts = json.loads(facts_line.removeprefix('RUN_CHILD_COORDINATOR '))
count_line = next(line for line in lines if line.startswith('HARNESS_POPEN_CALLS '))
popen_calls = int(count_line.rsplit(' ', 1)[1])
assert popen_calls == 0
assert run.returncode == 125
assert facts['worker_exit'] is None
assert facts['children_error']
assert facts['drained'] is False
assert 'OWN_CHILDREN_UNAVAILABLE' in facts['cause']
print(json.dumps({'outer_assertion_exit': 0, 'coordinator_exit': run.returncode,
                  'popen_calls': popen_calls, 'facts': facts}, sort_keys=True))
if run.stderr:
    print(run.stderr, file=sys.stderr, end='')
