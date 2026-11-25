#!/usr/bin/env python3
"""Offline: a fake journalctl drives the real command line end to end."""
import importlib.util
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import unittest

TOOL = Path(__file__).with_name('dev-red-streak.py')
REPO = TOOL.parents[2]
spec = importlib.util.spec_from_file_location('red_streak', TOOL)
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)

UNIT = 'jcv-podcast-blocked-data-mirror.service'
NAME = 'jcv-podcast-blocked-data-mirror'
BASE = 1794528600  # 2026-11-13(Fri) 08:10:00 Taipei
# Answers the two queries the tool makes, from rounds.json next to it.
FAKE = '''#!%s
import json,pathlib,sys
data=json.loads((pathlib.Path(__file__).parent/'rounds.json').read_text())
args=sys.argv[1:]
assert args[:6]==['--user','--no-pager','--quiet','-o','json','--all'],args
unit=next((a[10:] for a in args if a.startswith('USER_UNIT=')),None)
unit=unit or next((a[19:] for a in args if a.startswith('_SYSTEMD_USER_UNIT=')),None)
if unit in data['broken']:sys.stderr.write('Failed to open journal');sys.exit(1)
rows=[r for r in data['rounds'] if r['unit']==unit]
def show(r,row):
    # A process that ends at once loses its invocation ID in the real journal.
    row={'__REALTIME_TIMESTAMP':str(int((r['at']-.002)*1e6)),'_SYSTEMD_INVOCATION_ID':r['id'],**row}
    if r['fast'] or row.get('_SYSTEMD_USER_UNIT')=='init.scope':row.pop('_SYSTEMD_INVOCATION_ID')
    print(json.dumps(row))
grep=next((a[7:] for a in args if a.startswith('--grep=')),None)
since=next((float(a[9:]) for a in args if a.startswith('--since=@')),None)
if grep:
    found=[(r,row) for r in rows for row in r['log'] if any(word in str(row['MESSAGE']) for word in grep.split('|'))]
    for r,row in found:show(r,row)
    sys.exit(0 if found else 1)
elif since:
    until=next(float(a[9:]) for a in args if a.startswith('--until=@'))
    for r in rows:
        if since<=r['at']<=until:
            for row in r['log']:show(r,row)
else:
    if not rows:sys.exit(1)
    for r in reversed(rows):
        base={'JOB_TYPE':'start','USER_INVOCATION_ID':r['id']}
        print(json.dumps({**base,'__REALTIME_TIMESTAMP':str(int(r['at']*1e6)),'JOB_RESULT':r['result']}))
        print(json.dumps({**base,'__REALTIME_TIMESTAMP':str(int((r['at']-.005)*1e6))}))
'''


def out(text):
    return {'MESSAGE': text, '_SYSTEMD_USER_UNIT': UNIT}


def sysd(text, **fields):
    return {'MESSAGE': text, '_SYSTEMD_USER_UNIT': 'init.scope', **fields}


TRACEBACK = [out('Traceback (most recent call last):'), out('  File "x.py", line 1, in main'),
             out('ValueError: UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED: /home/a/.local/state/jcv/batches/weekly-1'),
             sysd(UNIT + ': Main process exited, code=exited, status=1/FAILURE'),
             sysd(UNIT + ": Failed with result 'exit-code'.", UNIT_RESULT='exit-code')]


class CommandTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        fake = self.root/'journalctl'; fake.write_text(FAKE % sys.executable); fake.chmod(0o755)
        self.coordination = self.root/'session-coordination.md'; self.coordination.write_text('# 協調檔\n')
        self.state = self.root/'state'/'state.json'
        self.rounds = []; self.broken = []

    def add(self, *results, unit=UNIT, log=TRACEBACK, fast=False):
        for result in results:
            number = len(self.rounds)
            self.rounds.append({'unit': unit, 'at': BASE + number * 1800, 'result': result,
                                'id': f'{number:032x}', 'log': log, 'fast': fast})

    def run_check(self, *extra, units=(UNIT,)):
        (self.root/'rounds.json').write_text(json.dumps({'rounds': self.rounds, 'broken': self.broken}))
        command = [sys.executable, '-I', str(TOOL), '--state-file', str(self.state),
                   '--coordination-file', str(self.coordination), *extra]
        for unit in units:
            command += ['--unit', unit]
        return subprocess.run(command, capture_output=True, text=True, env=self.env())

    def env(self):
        # setup-python finds its own libpython only through LD_LIBRARY_PATH; without it the
        # child loads the system's libpython under another build's standard library.
        kept = {key: os.environ[key] for key in ('LD_LIBRARY_PATH',) if key in os.environ}
        return {**kept, 'HOME': '/home/a', 'PATH': f'{self.root}:/usr/bin:/bin'}

    def test_child_runs_the_same_python_build(self):
        code = 'import sys; print(sys.version)'
        child = subprocess.run([sys.executable, '-I', '-c', code], capture_output=True, text=True, env=self.env())
        self.assertEqual((child.returncode, child.stdout.strip()), (0, sys.version.strip()), child.stderr)

    def lines(self):
        return self.coordination.read_text().splitlines()[1:]

    def test_two_reds_are_silent(self):
        self.add('done', 'failed', 'failed')
        result = self.run_check()
        self.assertEqual((result.returncode, self.lines()), (0, []), result.stderr)

    def test_three_reds_write_one_line_and_the_fourth_repeats_nothing_then_recovery_writes_one(self):
        self.add('done', 'failed', 'failed', 'failed')
        self.assertEqual(self.run_check().returncode, 0)
        self.assertEqual(len(self.lines()), 1)
        self.assertRegex(self.lines()[0], r'^- \d{4}-\d\d-\d\d\(\w{3}\) \d\d:\d\d:\d\d \+0800 dev-red-streak ⚠ '
            + NAME + r' 連續失敗 3 輪，從 2026-11-13\(Fri\) 08:40:00 起；錯誤：'
            r'ValueError: UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED: …/weekly-1$')
        self.run_check()  # Same rounds, next hour.
        self.add('failed'); self.run_check()
        self.add('failed'); self.run_check()
        self.assertEqual(len(self.lines()), 1)
        self.add('done'); self.run_check()
        self.assertEqual(len(self.lines()), 2)
        self.assertRegex(self.lines()[1], r'dev-red-streak 已恢復 ' + NAME
            + r'：2026-11-13\(Fri\) 11:10:00 成功；這段從 2026-11-13\(Fri\) 08:40:00 起，共失敗 5 輪$')
        self.run_check()
        self.assertEqual(len(self.lines()), 2)

    def test_next_streak_is_a_new_incident(self):
        self.add('done', 'failed', 'failed', 'failed'); self.run_check()
        self.add('done', 'failed', 'failed'); self.run_check()
        self.assertEqual([('已恢復' in line) for line in self.lines()], [False, True])
        self.add('failed'); self.run_check()
        self.assertEqual(['⚠' in line for line in self.lines()], [True, False, True])

    def test_recovery_and_new_streak_between_two_checks_are_both_reported(self):
        self.add('done', 'failed', 'failed', 'failed'); self.run_check()
        self.add('done', 'failed', 'failed', 'failed'); self.run_check()
        self.assertEqual(['⚠' in line for line in self.lines()], [True, False, True])

    def test_success_between_failures_resets_the_count(self):
        self.add('failed', 'failed', 'done', 'failed', 'failed'); self.run_check()
        self.assertEqual(self.lines(), [])

    def test_exit_zero_without_work_is_neither_recovery_nor_failure(self):
        for status, fast in [(status, fast) for status in m.IDLE for fast in (False, True)]:
            with self.subTest(status, fast=fast):
                self.rounds.clear(); self.state.unlink(missing_ok=True); self.coordination.write_text('# 協調檔\n')
                idle = [out(json.dumps({'status': status, 'date_label': 'x'}))]
                self.add('done', 'failed', 'failed'); self.add('done', log=idle, fast=fast); self.add('failed'); self.run_check()
                self.assertEqual(len(self.lines()), 1)
                self.assertIn('連續失敗 3 輪', self.lines()[0])
                self.add('done', log=idle, fast=fast); self.run_check()
                self.assertEqual(len(self.lines()), 1)
                self.add('done', log=[out(json.dumps({'status': 'DONE', 'note': status}))]); self.run_check()
                self.assertIn('已恢復', self.lines()[1])

    def test_error_line_of_a_round_that_ended_at_once(self):
        self.add('done', 'failed', 'failed', 'failed', fast=True); self.run_check()
        self.assertIn('錯誤：ValueError: UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED', self.lines()[0])

    def test_row_without_invocation_belongs_to_the_round_it_was_printed_in(self):
        runs = [{'start': 10.0, 'at': 10.3, 'invocation': 'a'}, {'start': 10.4, 'at': 10.5, 'invocation': 'b'}]
        row = lambda at, **fields: {'__REALTIME_TIMESTAMP': str(int(at * 1e6)), **fields}
        self.assertEqual(m.owner(row(10.45), runs)['invocation'], 'b')
        self.assertEqual(m.owner(row(10.51), runs)['invocation'], 'b')
        self.assertEqual(m.owner(row(10.2), runs)['invocation'], 'a')
        self.assertEqual(m.owner(row(10.2, _SYSTEMD_INVOCATION_ID='b'), runs)['invocation'], 'b')
        self.assertIsNone(m.owner(row(10.2, _SYSTEMD_INVOCATION_ID='c'), runs))
        self.assertIsNone(m.owner(row(99), runs))
        self.assertIsNone(m.owner(row(10.2), []))

    def test_idle_statuses_still_exist_in_their_producers(self):
        source = ''.join((REPO/'podcast/tools'/name).read_text() for name in ('weekly-market-materials.py', 'drive-cycle.py'))
        for status in m.IDLE:
            self.assertIn("'" + status + "'", source)

    def test_damaged_incident_of_one_unit_does_not_stop_the_others(self):
        self.state.parent.mkdir(); self.state.write_text(json.dumps({'incidents': {'other.service': {'exact': True}}}))
        self.add('done', 'failed', 'failed', 'failed', unit='other.service')
        self.add('done', 'failed', 'failed', 'failed')
        result = self.run_check(units=('other.service', UNIT))
        self.assertEqual(result.returncode, 1)
        self.assertEqual(json.loads(result.stdout)['errors'], [{'unit': 'other.service', 'error': 'KeyError'}])
        self.assertEqual(len(self.lines()), 1)

    def test_cancelled_start_is_not_a_round(self):
        self.add('done', 'failed', 'canceled', 'failed'); self.run_check()
        self.assertEqual(self.lines(), [])
        self.add('canceled', 'failed'); self.run_check()
        self.assertEqual(len(self.lines()), 1)

    def test_streak_older_than_the_journal_says_at_least(self):
        self.add('failed', 'failed', 'failed'); self.run_check()
        self.assertIn('，至少從 2026-11-13(Fri) 08:10:00 起', self.lines()[0])

    def test_missing_coordination_file_is_not_a_failure_not_created_and_retried(self):
        self.coordination.unlink()
        self.add('done', 'failed', 'failed', 'failed')
        result = self.run_check()
        self.assertEqual(result.returncode, 0)
        self.assertIn('COORDINATION_UNAVAILABLE ' + UNIT + ' FileNotFoundError', result.stderr)
        self.assertFalse(self.coordination.exists())
        self.coordination.write_text('# 協調檔\n')
        self.run_check(); self.run_check()
        self.assertEqual(len(self.lines()), 1)

    def test_unwritable_coordination_file_is_not_a_failure(self):
        self.coordination.unlink(); self.coordination.mkdir()
        self.add('done', 'failed', 'failed', 'failed')
        result = self.run_check()
        self.assertEqual(result.returncode, 0)
        self.assertIn('COORDINATION_UNAVAILABLE', result.stderr)

    @unittest.skipIf(os.geteuid() == 0, 'root ignores file modes')
    def test_read_only_coordination_file_is_not_a_failure(self):
        self.coordination.chmod(stat.S_IRUSR)
        self.add('done', 'failed', 'failed', 'failed')
        result = self.run_check()
        self.assertEqual(result.returncode, 0)
        self.assertIn('PermissionError', result.stderr)

    def test_recovery_line_waits_for_the_file_too(self):
        self.add('done', 'failed', 'failed', 'failed'); self.run_check()
        kept = self.coordination.read_text(); self.coordination.unlink()
        self.add('done'); self.assertEqual(self.run_check().returncode, 0)
        self.coordination.write_text(kept)
        self.run_check(); self.run_check()
        self.assertEqual(['已恢復' in line for line in self.lines()], [False, True])

    def test_unreadable_state_location_writes_no_line_instead_of_one_every_hour(self):
        self.state.parent.mkdir(); self.state.with_suffix('.pending').mkdir()
        self.add('done', 'failed', 'failed', 'failed')
        self.assertNotEqual(self.run_check().returncode, 0)
        self.assertEqual(self.lines(), [])

    def test_corrupt_state_is_kept_and_does_not_silence_the_check(self):
        self.state.parent.mkdir(); self.state.write_text('{')
        self.add('done', 'failed', 'failed', 'failed')
        self.assertEqual(self.run_check('--dry-run').returncode, 0)
        self.assertEqual(self.state.read_text(), '{')
        self.assertEqual(self.run_check().returncode, 0)
        self.assertEqual(len(self.lines()), 1)
        self.assertEqual(self.state.with_suffix('.corrupt').read_text(), '{')

    def test_one_unreadable_unit_fails_the_check_but_not_the_other_units(self):
        self.broken = ['other.service']
        self.add('done', 'failed', 'failed', 'failed')
        result = self.run_check(units=('other.service', UNIT))
        self.assertEqual(result.returncode, 1)
        self.assertEqual(json.loads(result.stdout)['errors'], [{'unit': 'other.service', 'error': 'ValueError'}])
        self.assertEqual(len(self.lines()), 1)

    def test_unit_without_any_round_is_quiet(self):
        result = self.run_check(units=('never-ran.service',))
        self.assertEqual((result.returncode, self.lines()), (0, []), result.stderr)

    def test_unfinished_last_line_of_another_writer_is_not_glued(self):
        self.coordination.write_text('# 協調檔\n- 別人的行')
        self.add('done', 'failed', 'failed', 'failed'); self.run_check()
        self.assertEqual(self.lines()[0], '- 別人的行')
        self.assertTrue(self.lines()[1].startswith('- '))

    def test_dry_run_and_replay_write_nothing(self):
        self.add('done', 'failed', 'failed', 'failed', 'failed', 'done')
        before = self.coordination.read_bytes()
        replay = self.run_check('--replay-since', '2026-11-13')
        self.assertEqual(replay.returncode, 0, replay.stderr)
        self.assertEqual([line.split(' dev-red-streak ')[0] for line in replay.stdout.splitlines()],
                         ['- 2026-11-13(Fri) 10:25:00 +0800', '- 2026-11-13(Fri) 11:25:00 +0800'])
        self.assertEqual(['⚠' in line for line in replay.stdout.splitlines()], [True, False])
        self.rounds.pop()
        dry = self.run_check('--dry-run')
        self.assertEqual(len(json.loads(dry.stdout)['written']), 1)
        self.assertEqual(self.coordination.read_bytes(), before)
        self.assertFalse(self.state.parent.exists())


class ErrorLineTests(unittest.TestCase):
    def line(self, *rows):
        return m.clean(m.error_line(list(rows)))

    def test_exception_beats_frames(self):
        self.assertEqual(self.line(*TRACEBACK), 'ValueError: UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED: …/weekly-1')

    def test_receipt_reason_including_repeat_stop(self):
        stopped = {'status': 'STOPPED', 'stage': 'prepare', 'reason': 'READINESS_ERROR_STOP_SEE_LOG'}
        self.assertEqual(self.line(out('a.mjs: OK'), out(json.dumps(stopped))), 'STOPPED prepare: READINESS_ERROR_STOP_SEE_LOG')
        self.assertEqual(self.line(out(json.dumps({'status': 'ALREADY_STOPPED', 'previous': stopped}))),
                         'STOPPED prepare: READINESS_ERROR_STOP_SEE_LOG')

    def test_timeout_is_named_not_the_last_output(self):
        self.assertEqual(self.line(out('progress 5'), sysd('x', UNIT_RESULT='timeout')), 'systemd Result=timeout')

    def test_checksum_gate_and_silent_exit(self):
        self.assertEqual(self.line(out('a: OK'), out('sha256sum: WARNING: 1 computed checksum did NOT match'), out('b: OK')),
                         'sha256sum: WARNING: 1 computed checksum did NOT match')
        self.assertEqual(self.line(sysd('u: Main process exited, code=exited, status=3/NOTIMPLEMENTED'),
                                   sysd('x', UNIT_RESULT='exit-code')), 'code=exited, status=3/NOTIMPLEMENTED')

    def test_line_split_by_journald_is_read_as_one(self):
        text = json.dumps({'status': 'STOPPED', 'reason': 'MODEL_OR_DRIVE_RESULT_UNKNOWN', 'error_original': 'model words ' * 9})
        self.assertEqual(self.line({**out(text[:60]), '_LINE_BREAK': 'line-max'}, {**out(text[60:90]), '_LINE_BREAK': 'line-max'}, out(text[90:])),
                         'STOPPED: MODEL_OR_DRIVE_RESULT_UNKNOWN')

    def test_bytes_null_and_empty_rounds_do_not_raise(self):
        self.assertEqual(self.line({'MESSAGE': list('KeyError: é\x1b[0m'.encode()), '_SYSTEMD_USER_UNIT': UNIT}), 'KeyError: é [0m')
        self.assertEqual(self.line({'MESSAGE': None, '_SYSTEMD_USER_UNIT': UNIT}), 'systemd Result=unknown')
        self.assertEqual(self.line({'MESSAGE': ['KeyError: a', 'b'], '_SYSTEMD_USER_UNIT': UNIT}), 'KeyError: a b')
        self.assertEqual(self.line(out('TypeError [ERR_X]: no'), out('    at main (a.mjs:1)'), out('Node.js v24')), 'TypeError [ERR_X]: no')
        self.assertEqual(m.error_line([]), 'systemd Result=unknown')
        self.assertIn('journal', m.round_error(UNIT, {'start': 0, 'at': 1, 'invocation': None}))

    def test_credentials_and_long_text_never_reach_the_file(self):
        fake = 'Zz9' * 12  # Assembled so the secret scan has nothing to find here.
        for text in ('ValueError: token=' + fake, 'ValueError: "api_key": "' + fake + '"', 'ValueError: Authorization: Bearer ' + fake,
                     'ValueError: Authorization: Token ' + fake, 'ValueError: Cookie: a=1; session=' + fake,
                     'ValueError: https://x.test/a?key=' + fake, 'ValueError: https://u:' + fake + '@x.test/', 'ValueError: gh' + 'p_' + fake,
                     'ValueError: https://api.telegram.org/bot' + '12345678:' + fake + '/send'):
            self.assertNotIn(fake, self.line(out(text)), text)
        self.assertLessEqual(len(self.line(out('ValueError: ' + 'x ' * 500))), m.MAX_ERROR)


class UnitFileTests(unittest.TestCase):
    units = REPO/'deploy/systemd-user'

    def test_check_is_its_own_unit_and_tolerates_a_missing_coordination_file(self):
        service = (self.units/'jcv-podcast-dev-red-streak.service').read_text()
        timer = (self.units/'jcv-podcast-dev-red-streak.timer').read_text()
        self.assertIn('ReadWritePaths=-/home/chenkuichen/app/test/.tmp/session-coordination.md\n', service)
        self.assertIn('StateDirectory=jcv-podcast/dev-red-streak\n', service)
        self.assertIn('--state-file %h/.local/state/jcv-podcast/dev-red-streak/state.json ', service)
        self.assertIn(f'OnCalendar=*-*-* *:{m.CHECK_MINUTE}:00 Asia/Taipei', timer)
        for unit in m.UNITS:
            watched = (self.units/unit).read_text()
            self.assertIn('Type=oneshot', watched)
            self.assertNotIn('red-streak', watched)

    def test_no_phone_notification_path(self):
        self.assertNotRegex(TOOL.read_text().split('"""', 2)[2], r'(?i)telegram|send-ops-alert|herdr|notify')


if __name__ == '__main__':
    unittest.main()
