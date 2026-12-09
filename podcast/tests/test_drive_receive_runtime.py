"""Include receive-native boundary tests in the repository's unittest discovery."""
import importlib.util
from pathlib import Path
import unittest


def load_tests(loader, tests, pattern):
    suite = unittest.TestSuite()
    for filename in ('drive-native-adapter.test.py', 'drive-receive-tick.test.py', 'readonly-apps-client.test.py',
                     'drive-api-reader.test.py'):
        source = Path(__file__).parents[1] / 'tools' / filename
        spec = importlib.util.spec_from_file_location(filename.replace('.', '_'), source)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        suite.addTests(loader.loadTestsFromModule(module))
    return suite
