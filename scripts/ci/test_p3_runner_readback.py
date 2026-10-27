import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('runner_readback', pathlib.Path(__file__).with_name('p3-runner-readback.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


class NativeReadback(unittest.TestCase):
    def test_loaded_fifty_minutes_and_effective_paths(self):
        row = reader.validate('RuntimeMaxUSec=50min\nFragmentPath=/etc/systemd/system/jcv-p3-ci-runner.service\nDropInPaths=\n', user='jcvp3ci', host='jcv-ci-1')
        self.assertEqual(row['runtime_max_usec'], 3000000000)
        self.assertEqual(row['drop_in_paths'], '')
        self.assertEqual(row['fragment_path'], '/etc/systemd/system/jcv-p3-ci-runner.service')

    def test_wrong_host_owner_missing_fields_and_wrong_budget_are_rejected(self):
        valid = 'RuntimeMaxUSec=50min\nFragmentPath=/etc/systemd/system/jcv-p3-ci-runner.service\nDropInPaths=\n'
        cases = [(valid, 'runner', 'jcv-ci-1'), (valid, 'jcvp3ci', 'jcv-code-dev'),
                 (valid.replace('50min', '10min'), 'jcvp3ci', 'jcv-ci-1'),
                 (valid.replace('DropInPaths=\n', ''), 'jcvp3ci', 'jcv-ci-1'),
                 (valid.replace('/etc/systemd/system/jcv-p3-ci-runner.service', ''), 'jcvp3ci', 'jcv-ci-1')]
        for raw, user, host in cases:
            with self.subTest(raw=raw, user=user, host=host), self.assertRaises(ValueError):
                reader.validate(raw, user=user, host=host)


if __name__ == '__main__':
    unittest.main()
