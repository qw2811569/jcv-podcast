"""Synthetic external seam in a real subprocess. Never launches a model or contacts Drive."""
import sys
sys.dont_write_bytecode = True
import importlib.util, json, os, time
from pathlib import Path
spec = importlib.util.spec_from_file_location('cycle', Path(sys.argv[1]))
cycle = importlib.util.module_from_spec(spec); spec.loader.exec_module(cycle)
root = Path(sys.argv[2]); ready = json.loads((root / 'ready.json').read_text())
spec = importlib.util.spec_from_file_location('method_fixture', Path(__file__).with_name('method-preflight.py'))
method_fixture = importlib.util.module_from_spec(spec); spec.loader.exec_module(method_fixture)
def append(value):
    with (root / 'external-intents.jsonl').open('a') as output:
        output.write(json.dumps({'pid': os.getpid(), 'event': value}) + '\n'); output.flush(); os.fsync(output.fileno())
def prepare():
    append('prepare'); return ready
def upload(packet):
    append('model-start-intent-and-external-replay')
    # The controller adds its frozen feed-status projection before this seam.
    # Generate evidence for those actual bytes, never reuse a pre-status receipt.
    replay_spec=importlib.util.spec_from_file_location('route_fixture',Path(sys.argv[1]).with_name('drive-agent-route.test.py'))
    replay=importlib.util.module_from_spec(replay_spec);replay_spec.loader.exec_module(replay)
    _,receipt,_=replay.replay_prepared(packet)
    (root/'upload-receipt.json').write_text(json.dumps(receipt))
    (root / 'entered').write_text(str(os.getpid()))
    cutoff = time.monotonic() + 15
    while not (root / 'release').exists():
        if time.monotonic() >= cutoff: raise TimeoutError('test release barrier')
        time.sleep(0.01)
    return cycle.verify_upload_receipt(packet, receipt)
with method_fixture.offline_methods(cycle, ready):
    result = cycle.execute_once(root / 'state', '2026-11-04-wed', {'date': '2026-11-04', 'slot': 'wed'}, prepare, upload)
print(json.dumps(result), flush=True)
