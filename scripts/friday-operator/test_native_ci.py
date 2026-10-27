#!/usr/bin/env python3
"""Unprivileged contract suite; real owner/user-manager probes run separately.

The explicit classes contain pure protocol counterexamples and private filesystem
checks. NativePrivateTests require a real root-to-owner user-bus session and are
not members of this CI suite; none is converted into a skip or a synthetic pass.
"""
import importlib.util
from pathlib import Path
import sys
import unittest

HERE = Path(__file__).resolve().parent
MEMBERS = (
    ("test_native_manager.py", None),
    ("test_native_reload_backend.py", ("ReloadBackendTests",)),
    ("test_native_unit_load.py", ("ProjectorTests",)),
    ("test_native_unit_reference.py", ("PureTests", "StagingServicePrepPureTests", "StagingServicePrepCustodyTests")),
    ("test_native_retire_activation.py", ("RetireActivationTests",)),
)


def load_tests(loader, _tests, _pattern):
    suite = unittest.TestSuite()
    for filename, classes in MEMBERS:
        name = "friday_ci_" + Path(filename).stem
        spec = importlib.util.spec_from_file_location(name, HERE / filename)
        module = importlib.util.module_from_spec(spec)
        sys.modules[name] = module
        spec.loader.exec_module(module)
        if classes is None:
            suite.addTests(loader.loadTestsFromModule(module))
        else:
            for classname in classes:
                suite.addTests(loader.loadTestsFromTestCase(getattr(module, classname)))
    return suite


if __name__ == "__main__":
    unittest.main(verbosity=2)
