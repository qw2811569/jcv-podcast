"""Synthetic observer -> actual parent proof consumer for a held stub."""
from pathlib import Path
import hashlib
import importlib.util
import json
import sys

out = Path(__file__).resolve().parent
root = Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022/scripts/friday-operator')
spec = importlib.util.spec_from_file_location('stub_observer_fixture', root / 'test_native_owner_observer.py')
f = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = f
spec.loader.exec_module(f)
unit = 'jcv-podcast-transient.timer'
bus = f.FakeBus()
bus.loaded = [(unit, f.systemd._load_object_path(unit))]
bus.files = []
real = bus.get_property


def stub(path, interface, prop, signature):
    if prop in f.systemd.PROPS:
        value = f.systemd._MISSING_TIMER[prop]
        return (0 if signature in ('u', 't') else [] if signature == 'as' else b'' if signature == 'ay' else value)
    return real(path, interface, prop, signature)


bus.get_property = stub
source = hashlib.sha256((root / 'native_systemd.py').read_bytes()).hexdigest()
proof = f.systemd._canonical_observation(bus, [unit])
proof.update(pid=2, startTicks=3, sourceSha256=source, uid=1001, gid=1002, groups=[])
error = None
try:
    f.systemd._validate_observer_proof(proof, [unit], {'uid': 1001, 'gid': 1002}, source, 2, 3)
except f.systemd.Refused as exc:
    error = str(exc)
record = {'tier': 'SYNTHETIC_OBSERVER_TO_ACTUAL_PARENT_PROOF_CONSUMER', 'formal': False,
          'sourceSha256': source, 'unit': unit, 'row': proof['units'][unit],
          'environment': proof['environment'], 'refusal': error,
          'managerMutations': [x for x in bus.calls if x[0] in ('LoadUnit', 'RefUnit', 'UnrefUnit')],
          'pass': error is None and unit not in proof['environment']}
(out / ('observer-stub-' + sys.argv[1] + '.json')).write_text(json.dumps(record, indent=2) + '\n')
print(json.dumps(record))
raise SystemExit(0 if record['pass'] else 1)
