"""Test-only original R17 World, isolated module identities; no old output writes."""
import importlib.util
import sys
import tempfile
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch
sys.dont_write_bytecode = True
R = Path(__file__).resolve().parent.parent

def load(name, path):
    if name in sys.modules:
        module = sys.modules[name]
        if Path(module.__file__).resolve() != path.resolve():
            raise RuntimeError('MODULE_IDENTITY_DRIFT')
        return module
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module

t = load('_r18_original_world', R/'friday-r17-phase/test_transaction.py')
t.a = load('_r18_current_adapter', R/'friday-r17-phase-r3/adapter.py')
routes = load('_r18_current_git', R/'friday-r17-git-r2/routes.py')
owned = load('_r18_owned', R/'friday-r17-lease/lease_owned.py')
# coordinator's exact type checks must see this very same OwnedLease module.
previous_lease_module = sys.modules.get('lease_owned')
sys.modules['lease_owned'] = owned
try:
    co = load('_r18_coordinator', R/'friday-r17-lease/coordinator.py')
finally:
    if previous_lease_module is None: sys.modules.pop('lease_owned', None)
    else: sys.modules['lease_owned'] = previous_lease_module
assert co.OwnedLease is owned.OwnedLease

OriginalFixture = t.Fixture
class Fixture(OriginalFixture):
    def __init__(self, base):
        super().__init__(base)
        dest = base/'SYNTHETIC-repo'
        self.repo.rename(dest)
        self.repo = dest
        self.repo.chmod(0o700)
        (self.repo/'podcast/data').mkdir(exist_ok=True)
        directory = self.repo/'podcast/.tmp/post-close'
        directory.mkdir(parents=True, exist_ok=True)
        (directory/'producer.lock').write_bytes(b'SYNTHETIC producer original\n')

def world():
    factory = tempfile.TemporaryDirectory
    def private(*args, **kwargs):
        if kwargs.get('prefix') == 'r17-full-':
            kwargs['prefix'] = 'SYNTHETIC-r18-caller-'
        return factory(*args, **kwargs)
    with patch.object(t, 'Fixture', Fixture), patch.object(tempfile, 'TemporaryDirectory', private):
        w = t.World()
    w.backend.p = replace(w.backend.p, backup_roots=('SYNTHETIC-repo','units'))
    route = routes.GitRoutes(w.f.repo, old_head=w.old, target=w.target,
                            changed=tuple(w.doc['changedPaths']), synthetic=True)
    route.bind_collector(w.f)
    route.bind_backend(w.backend)
    w.route = route
    return w
