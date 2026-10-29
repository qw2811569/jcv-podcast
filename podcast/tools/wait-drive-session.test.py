import sys
sys.dont_write_bytecode = True
import importlib.util, unittest
from pathlib import Path
spec = importlib.util.spec_from_file_location('wait_drive', Path(__file__).with_name('wait-drive-session.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

class WaitTest(unittest.TestCase):
    def test_two_hour_bound_with_five_minute_retries(self):
        clock = [0]; calls = []
        def attempt(n, remaining): calls.append((n, remaining)); return None
        result = m.wait_until_ready(attempt, now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t))
        self.assertIsNone(result); self.assertEqual(clock[0], 7200); self.assertEqual(len(calls), 24)
    def test_ready_stops_without_another_attempt(self):
        clock = [0]; calls = []
        def attempt(n, remaining): calls.append(n); return 'ready' if n == 3 else None
        result = m.wait_until_ready(attempt, now=lambda: clock[0], sleep=lambda t: clock.__setitem__(0, clock[0] + t))
        self.assertEqual(result, 'ready'); self.assertEqual(calls, [1, 2, 3]); self.assertEqual(clock[0], 600)

if __name__ == '__main__': unittest.main()
