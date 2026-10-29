"""Offline controller/serial/root lifecycle tests; no API, VM or registration calls."""
import copy
import hashlib
import importlib.util
import io
import json
import os
import pathlib
import subprocess
import tempfile
import types
import unittest
from unittest.mock import patch

LOCAL_RUN = subprocess.run
LOCAL_POPEN = subprocess.Popen

BASE = pathlib.Path(__file__).resolve().parent


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, BASE / filename)
    module = importlib.util.module_from_spec(spec)
    with patch('pwd.getpwnam', return_value=types.SimpleNamespace(pw_uid=1234, pw_gid=1234)):
        spec.loader.exec_module(module)
    return module


lane = load('lane_wake', 'p3-wake.py')
guest = load('lane_guest', 'p3-guest.py')


def state(active=(), memory=0, peer='inactive'):
    return {'active': bool(active), 'freeBytes': 40 * 1024**3,
            'slots': {s: {'active': s in active} for s in lane.SLOTS},
            'resources': {'jcvextras.slice': {'MemoryCurrent': str(memory)},
                          'jcv-p2-ci-runner.service': {'ActiveState': peer},
                          'jcv-p4-ci-runner.service': {'ActiveState': 'inactive'}}}


def pins():
    return {**state(), 'ok': True, 'echoOff': True, 'slotIds': list(lane.SLOTS),
            'controlSha256': hashlib.sha256((BASE / 'p3-guest.py').read_bytes()).hexdigest(),
            'registerWrapperSha256': hashlib.sha256((BASE / 'p3-register.sh').read_bytes()).hexdigest(),
            'unitSha256': hashlib.sha256((BASE / 'jcv-p3-ci-runner@.service').read_bytes()).hexdigest(),
            'runnerVersion': guest.VERSION, 'runnerCommit': guest.COMMIT}


class Offline(unittest.TestCase):
    def setUp(self):
        # Any forgotten subprocess is a test failure, including gh/systemctl/ssh.
        self.no_run = patch('subprocess.run', side_effect=AssertionError('real subprocess forbidden'))
        self.no_popen = patch('subprocess.Popen', side_effect=AssertionError('real subprocess forbidden'))
        self.slot_errors = patch.object(guest, 'SLOT_ERRORS', {})
        self.slot_errors.start()
        self.addCleanup(self.slot_errors.stop)
        self.no_run.start()
        self.no_popen.start()
        self.addCleanup(self.no_run.stop)
        self.addCleanup(self.no_popen.stop)


class Admission(Offline):
    def exercise(self, snapshot=None, rows=(), jobs=None, ticks=1, deferred=None):
        calls, logs, warm = [], [], []
        def run(args):
            calls.append(args)
            if args[-1].endswith('registration-token'):
                return {'token': 'FIXTURESECRET123456'}
            return {'runners': list(rows)}
        wake = types.SimpleNamespace(run=run, log=logs.append, serial=warm.append)
        with tempfile.TemporaryDirectory() as root, patch.object(lane, 'BASE', pathlib.Path(root)):
            current = copy.deepcopy(snapshot or state())
            def serial(wake, op, token=None, slot=None):
                if op == 'register' and deferred:
                    return {**copy.deepcopy(current), 'ok': True, 'deferred': deferred}
                if op == 'register':
                    current['slots'][slot]['active'] = True
                    current['active'] = True
                return copy.deepcopy(current)
            with patch.object(lane, 'serial', side_effect=serial) as native:
                for _ in range(ticks):
                    lane.admit(wake, jobs if jobs is not None else [{'jobId': 8}, {'jobId': 9}], 201)
                held = (pathlib.Path(root) / 'p3-hold.json').exists()
                self.assertFalse((pathlib.Path(root) / 'wake-stop.json').exists())
                return calls, logs, warm, native.call_args_list, held

    def test_exact_repo_labels(self):
        own = ['self-hosted', 'jcv-ci-1', 'jcv-podcast']
        self.assertTrue(lane.matches({'status': 'queued', 'labels': own}))
        for labels in [own + ['jcv-dev'], ['self-hosted', 'jcv-dev'], own[:-1], ['ubuntu-latest']]:
            self.assertFalse(lane.matches({'status': 'queued', 'labels': labels}))
        self.assertFalse(lane.matches({'status': 'in_progress', 'labels': own}))

    def test_all_workflow_states_paginated_and_job_ids_deduplicated(self):
        seen = []
        def run(args):
            seen.append(args[-1])
            if '/jobs?' in args[-1]:
                return {'jobs': [{'id': 8, 'status': 'queued', 'labels': ['self-hosted', 'jcv-ci-1', 'jcv-podcast']}]}
            return {'workflow_runs': [{'id': 7, 'head_sha': 'abc', 'event': 'pull_request'}]}
        self.assertEqual([j['jobId'] for j in lane.demand(run)], [8])
        self.assertTrue(any('status=pending' in arg for arg in seen))
        self.assertTrue(any('status=in_progress' in arg for arg in seen))

    def test_two_queued_jobs_fill_one_slot_per_tick_and_never_log_token(self):
        calls, logs, warm, serials, held = self.exercise()
        self.assertEqual([c.kwargs['slot'] for c in serials if c.args[1] == 'register'], ['1'])
        self.assertEqual(warm, ['witness-warm'])
        self.assertFalse(held)
        calls, logs, warm, serials, held = self.exercise(ticks=2)
        self.assertEqual([c.kwargs['slot'] for c in serials if c.args[1] == 'register'], ['1', '2'])
        self.assertEqual(warm, ['witness-warm', 'witness-warm'])
        self.assertFalse(held)
        self.assertNotIn('FIXTURESECRET123456', str(calls) + str(logs))
        self.assertTrue(all('repos/' + lane.REPO + '/' in args[-1] for args in calls))

    def test_all_slots_busy_does_not_even_query_runners(self):
        calls, logs, warm, serials, held = self.exercise(state(('1', '2')))
        self.assertEqual((calls, warm), ([], []))
        self.assertEqual(len(serials), 1)
        self.assertFalse(held)

    def test_idle_listener_reserves_queued_demand(self):
        calls, _, warm, _, _ = self.exercise(state(('1',)), jobs=[{'jobId': 8}])
        self.assertEqual(warm, [])
        self.assertFalse(any('registration-token' in c[-1] for c in calls))

    def test_busy_slot_allows_second_for_new_job(self):
        row = {'id': 11, 'name': lane.NAME + '-1', 'status': 'online', 'busy': True}
        _, _, warm, serials, held = self.exercise(state(('1',)), [row], [{'jobId': 8}])
        self.assertEqual([c.kwargs['slot'] for c in serials if c.args[1] == 'register'], ['2'])
        self.assertEqual(len(warm), 1)
        self.assertFalse(held)

    def test_offline_residue_deletes_only_selected_slot(self):
        rows = [{'id': 11, 'name': lane.NAME + '-1', 'status': 'offline', 'busy': False},
                {'id': 12, 'name': lane.NAME + '-2', 'status': 'offline', 'busy': False},
                {'id': 13, 'name': 'jcv-ci-1-p2', 'status': 'offline', 'busy': False},
                {'id': 14, 'name': lane.NAME, 'status': 'offline', 'busy': False}]
        calls, _, _, _, held = self.exercise(rows=rows, jobs=[{'jobId': 8}])
        deleted = [c[-1] for c in calls if 'DELETE' in c]
        self.assertEqual(deleted, [f'repos/{lane.REPO}/actions/runners/11'])
        self.assertFalse(held)

    def test_online_or_busy_residue_defers_without_hold_and_recovers_next_tick(self):
        for status, busy in [('online', False), ('offline', True)]:
            with self.subTest(status=status, busy=busy):
                row = {'id': 11, 'name': lane.NAME + '-1', 'status': status, 'busy': busy}
                with tempfile.TemporaryDirectory() as root, patch.object(lane, 'BASE', pathlib.Path(root)):
                    calls, logs, warm = [], [], []
                    rows = [row]
                    def run(args):
                        calls.append(args)
                        return {'token': 'FIXTURESECRET123456'} if args[-1].endswith('registration-token') else {'runners': rows}
                    wake = types.SimpleNamespace(run=run, log=logs.append, serial=warm.append)
                    def serial(wake, op, token=None, slot=None):
                        return state(('1', '2')) if op == 'register' else state(('2',))
                    with patch.object(lane, 'serial', side_effect=serial) as native:
                        lane.admit(wake, [{'jobId': 8}, {'jobId': 9}], 201)
                        self.assertFalse((pathlib.Path(root) / 'p3-hold.json').exists())
                        self.assertFalse(any('DELETE' in c or 'POST' in c for c in calls))
                        self.assertEqual(warm, [])
                        self.assertEqual(logs, [{'event': 'p3-slot-deferred', 'slot': '1', 'reason': 'runner-online-or-busy'}])
                        row.update(status='offline', busy=False)
                        lane.admit(wake, [{'jobId': 8}, {'jobId': 9}], 201)
                    self.assertFalse((pathlib.Path(root) / 'p3-hold.json').exists())
                    self.assertEqual([c.kwargs['slot'] for c in native.call_args_list if c.args[1] == 'register'], ['1'])
                    self.assertEqual(len([c for c in calls if 'POST' in c]), 1)

    def test_residue_skips_only_its_slot(self):
        row = {'id': 11, 'name': lane.NAME + '-1', 'status': 'online', 'busy': True}
        calls, logs, warm, serials, held = self.exercise(rows=[row])
        self.assertFalse(held)
        self.assertFalse(any('DELETE' in c for c in calls))
        self.assertEqual([c.kwargs['slot'] for c in serials if c.args[1] == 'register'], ['2'])
        self.assertEqual(len(warm), 1)
        self.assertEqual(logs[0]['event'], 'p3-slot-deferred')

    def test_guest_deferred_stops_tick_without_hold_or_registered_event(self):
        for reason in ('headroom', 'peer'):
            with self.subTest(reason=reason):
                calls, logs, warm, serials, held = self.exercise(deferred=reason)
                self.assertFalse(held)
                self.assertEqual([c.kwargs['slot'] for c in serials if c.args[1] == 'register'], ['1'])
                self.assertEqual(len(warm), 1)
                self.assertEqual(len([c for c in calls if 'POST' in c]), 1)
                self.assertEqual(logs, [{'event': 'p3-slot-deferred', 'slot': '1', 'reason': reason}])

    def test_headroom_and_peer_gate(self):
        for snapshot, expected in [(state(memory=4 * 1024**3), 0),
                                   (state(peer='active'), 1),
                                   (state(memory=2 * 1024**3), 1)]:
            _, _, warm, _, held = self.exercise(snapshot)
            self.assertEqual(len(warm), expected)
            self.assertFalse(held)

    def test_unknown_resource_fails_closed(self):
        snapshot = state()
        snapshot['resources']['jcvextras.slice']['MemoryCurrent'] = '[not set]'
        calls, logs, warm, _, held = self.exercise(snapshot)
        self.assertFalse(held)
        self.assertIn('p3-capacity-deferred', [r['event'] for r in logs])
        self.assertEqual(warm, [])
        self.assertFalse(any('POST' in c for c in calls))

    def test_existing_hold_blocks_demand_and_admit(self):
        wake = types.SimpleNamespace(run=lambda _: self.fail('HOLD must block gh'))
        with tempfile.TemporaryDirectory() as root, patch.object(lane, 'BASE', pathlib.Path(root)), patch.object(lane, 'serial') as serial:
            (pathlib.Path(root) / 'p3-hold.json').write_text('{}')
            self.assertEqual(lane.guarded_demand(wake), [])
            lane.admit(wake, [{'jobId': 8}], 201)
            serial.assert_not_called()

    def test_pin_failure_before_mint_sets_only_p3_hold(self):
        wake = types.SimpleNamespace(run=lambda _: self.fail('must not mint'), log=lambda _: None)
        with tempfile.TemporaryDirectory() as root, patch.object(lane, 'BASE', pathlib.Path(root)), patch.object(lane, 'serial', side_effect=RuntimeError('pin')):
            lane.admit(wake, [{'jobId': 8}], 201)
            self.assertTrue((pathlib.Path(root) / 'p3-hold.json').exists())
            self.assertFalse((pathlib.Path(root) / 'wake-stop.json').exists())

    def test_runner_query_paginates(self):
        seen = []
        def run(args):
            seen.append(args[-1])
            return {'runners': [{'id': n} for n in range(100)] if args[-1].endswith('&page=1') else []}
        self.assertEqual(len(lane.runners(types.SimpleNamespace(run=run))), 100)
        self.assertTrue(seen[-1].endswith('page=2'))


class Serial(Offline):
    def exchange(self, initial, op='register', slot='2', final=None):
        readfd, writefd = os.pipe()
        final = final or {**pins(), 'slots': state(('2',))['slots']}
        os.write(writefd, b'JCV_P3_RESPONSE=' + json.dumps(initial).encode() + b'\nJCV_P3_RESPONSE=' + json.dumps(final).encode() + b'\n')
        os.close(writefd)
        process = types.SimpleNamespace(stdin=io.BytesIO(), stdout=os.fdopen(readfd, 'rb'), terminate=lambda: None, wait=lambda **_: None)
        wake = types.SimpleNamespace(BASE=BASE, PROJECT='fixture', VM='fixture')
        try:
            with patch.object(lane.subprocess, 'Popen', return_value=process):
                result = lane.serial(wake, op, 'FIXTURESECRET123456', slot=slot)
            return process.stdin.getvalue(), result
        except RuntimeError:
            self.last_sent = process.stdin.getvalue()
            raise
        finally:
            process.stdout.close()

    def test_valid_pins_send_only_selected_slot_and_token(self):
        sent, result = self.exchange(pins())
        rows = [json.loads(line) for line in sent.splitlines()]
        self.assertEqual(rows[0], {'op': 'status'})
        self.assertEqual(rows[1], {'op': 'register', 'slot': '2', 'token': 'FIXTURESECRET123456'})
        self.assertTrue(result['slots']['2']['active'])

    def test_each_pin_and_echo_mismatch_never_sends_token(self):
        for key in ['controlSha256', 'registerWrapperSha256', 'unitSha256', 'runnerVersion', 'runnerCommit', 'slotIds', 'echoOff']:
            initial = pins()
            initial[key] = None
            with self.subTest(key=key), self.assertRaisesRegex(RuntimeError, 'before token'):
                self.exchange(initial)
            self.assertEqual(self.last_sent, b'{"op": "status"}\n')

    def test_guest_slot_error_blocks_token_but_status_pin_is_valid(self):
        initial = pins()
        initial['slotErrors'] = {'1': 'RuntimeError'}
        with self.assertRaisesRegex(RuntimeError, 'owner recovery'):
            self.exchange(initial)
        self.assertEqual(self.last_sent, b'{"op": "status"}\n')

    def test_registration_requires_selected_slot_started(self):
        with self.assertRaisesRegex(RuntimeError, 'selected slot'):
            self.exchange(pins(), final=pins())

    def test_guest_deferred_response_does_not_require_started_slot(self):
        for reason in ('headroom', 'peer'):
            with self.subTest(reason=reason):
                sent, result = self.exchange(pins(), final={**pins(), 'deferred': reason})
                self.assertEqual(result['deferred'], reason)
                self.assertFalse(result['slots']['2']['active'])

    def test_unrecognized_deferred_response_still_requires_started_slot(self):
        with self.assertRaisesRegex(RuntimeError, 'selected slot'):
            self.exchange(pins(), final={**pins(), 'deferred': 'unknown'})

    def test_invalid_slot_does_not_open_serial(self):
        for slot in [None, '3', '../2', 1]:
            with self.assertRaisesRegex(RuntimeError, 'invalid P3 slot'):
                lane.serial(None, 'register', 'FIXTURESECRET123456', slot=slot)


class Lifecycle(Offline):
    def test_readonly_package_unlink_fails_but_fresh_runtime_cleanup_succeeds(self):
        with tempfile.TemporaryDirectory() as root:
            root = pathlib.Path(root)
            with patch.object(guest, 'BASE', root / 'opt'), patch.object(guest, 'SCRATCH', root / 'srv'):
                for slot in guest.SLOTS:
                    package = guest.BASE / 'slots' / slot / 'runner'
                    (package / 'bin').mkdir(parents=True)
                    (package / 'externals').mkdir()
                    (package / 'bin' / 'Runner.Listener').write_text('immutable fixture')
                    (package / '.credentials').touch()
                    (package / '.runner').symlink_to(root / 'fixture-config')
                    (package / 'svc.sh').write_text('package script')
                    (package / '_diag').symlink_to(guest.slot_paths(slot)[0] / 'diag')
                    package.chmod(0o555)
                    try:
                        with self.assertRaises(PermissionError):
                            (package / '.credentials').unlink()
                        # Same unlink rule applies to a credentials symlink.
                        with self.assertRaises(PermissionError):
                            (package / '.runner').unlink()
                        with patch.object(guest.os, 'chown'):
                            guest.prepare_runner(slot)
                        runtime = guest.slot_paths(slot)[1]
                        self.assertFalse((runtime / '.credentials').exists())
                        for name in ('.credentials', '.credentials_rsaparams', '.runner'):
                            (runtime / name).touch()
                            (runtime / name).unlink()
                            self.assertFalse((runtime / name).exists())
                        self.assertEqual((package / 'bin' / 'Runner.Listener').stat().st_ino,
                                         (runtime / 'bin' / 'Runner.Listener').stat().st_ino)
                        self.assertEqual((package / 'bin' / 'Runner.Listener').read_text(), 'immutable fixture')
                        (runtime / 'svc.sh').write_text('regenerated script')
                        self.assertEqual((package / 'svc.sh').read_text(), 'package script')
                        self.assertEqual((runtime / '_diag').readlink(), guest.slot_paths(slot)[0] / 'diag')
                        with self.assertRaises(FileExistsError):
                            guest.prepare_runner(slot)
                    finally:
                        package.chmod(0o755)

    def test_template_register_and_audit_share_runtime_config_root(self):
        unit = (BASE / 'jcv-p3-ci-runner@.service').read_text()
        wrapper = (BASE / 'p3-register.sh').read_text()
        for slot in guest.SLOTS:
            runtime = str(guest.slot_paths(slot)[1])
            expanded = unit.replace('%i', slot)
            self.assertIn('ExecStart=' + runtime + '/bin/Runner.Listener run --once', expanded)
            self.assertIn('cd "' + runtime + '"', wrapper.replace('$slot', slot))
            self.assertIn('BindReadOnlyPaths=-' + runtime + '/bin -' + runtime + '/externals', expanded)
        # Audit forwards both repeated bind directives rather than silently dropping one.
        with patch.object(guest, 'BASE', BASE), patch.object(guest, 'active', return_value=False), patch.object(guest, 'clean'), patch.object(guest, 'receipt'), patch.object(guest, 'call', return_value=types.SimpleNamespace(returncode=0, stdout='{}')) as run:
            guest.audit('1')
        binds = [arg for arg in run.call_args_list[0].args[0] if arg.startswith('--property=BindReadOnlyPaths=')]
        self.assertEqual(len(binds), 2)

    def test_rejects_active_invalid_input_and_low_water_before_config(self):
        with patch.object(guest, 'active', return_value=True), patch.object(guest, 'clean') as clean:
            with self.assertRaisesRegex(RuntimeError, 'already active'):
                guest.register('FIXTURESECRET123456', '1')
            clean.assert_not_called()
        with patch.object(guest, 'active', return_value=False), patch.object(guest, 'clean') as clean:
            for token in [None, '', 'line\nINJECTION', 'a' * 256]:
                with self.assertRaisesRegex(RuntimeError, 'invalid registration'):
                    guest.register(token, '1')
            clean.assert_not_called()
        snapshot = state()
        snapshot['freeBytes'] = 20 * 1024**3
        with patch.object(guest, 'active', return_value=False), patch.object(guest, 'clean'), patch.object(guest, 'snapshot', return_value=snapshot), patch.object(guest, 'call') as config:
            with self.assertRaisesRegex(RuntimeError, 'low-water'):
                guest.register('FIXTURESECRET123456', '1')
            config.assert_not_called()

    def test_successful_guest_registration_selects_wrapper_service_and_receipt(self):
        with tempfile.TemporaryDirectory() as root:
            root = pathlib.Path(root)
            with patch.object(guest, 'BASE', root / 'opt'), patch.object(guest, 'SCRATCH', root / 'srv'), patch.object(guest, 'STATE', root / 'state'):
                job, runner, _, service = guest.slot_paths('2')
                (job / 'diag').mkdir(parents=True)
                runner.mkdir(parents=True)
                calls = []
                def call(args, **kwargs):
                    calls.append((args, kwargs))
                    return types.SimpleNamespace(returncode=0, stdout='')
                with patch.object(guest, 'active', side_effect=[False, True]), patch.object(guest, 'clean') as clean, patch.object(guest, 'prepare_runner') as prepare, patch.object(guest, 'snapshot', return_value=state()), patch.object(guest, 'call', side_effect=call), patch.object(guest, 'receipt') as receipt:
                    guest.register('FIXTURESECRET123456', '2')
                    clean.assert_called_once_with('2')
                    prepare.assert_called_once_with('2')
                    self.assertEqual(calls[0][0], ['/bin/bash', str(guest.BASE / 'p3-register.sh'), '2'])
                    self.assertEqual(calls[0][1]['cwd'], runner)
                    self.assertEqual(calls[0][1]['input'], 'FIXTURESECRET123456\n')
                    self.assertEqual(calls[-1][0], ['systemctl', 'start', service])
                    self.assertEqual(receipt.call_args.args, ('2', 'registered'))
                    self.assertNotIn('FIXTURESECRET123456', str(receipt.call_args))

    def test_guest_headroom_and_peer_defer_before_config(self):
        for snapshot, reason in [(state(memory=5 * 1024**3), 'headroom'),
                                 (state(('2',), peer='active'), 'peer')]:
            with self.subTest(reason=reason), patch.object(guest, 'active', return_value=False), patch.object(guest, 'clean'), patch.object(guest, 'snapshot', return_value=snapshot), patch.object(guest, 'call') as config:
                self.assertEqual(guest.register('FIXTURESECRET123456', '1'), reason)
                config.assert_not_called()

    def test_guest_serial_loop_emits_successful_deferred_response(self):
        for snapshot, reason in [(state(memory=5 * 1024**3), 'headroom'),
                                 (state(('2',), peer='active'), 'peer')]:
            sent = []
            request = json.dumps({'op': 'register', 'slot': '1', 'token': 'FIXTURESECRET123456'}).encode() + b'\n'
            def call(args, **kwargs):
                if args[-1] in ('--version', '--commit'):
                    output = guest.VERSION if args[-1] == '--version' else guest.COMMIT
                else:
                    self.assertEqual(args[0], 'systemctl')
                    output = 'inactive'
                return types.SimpleNamespace(returncode=0, stdout=output)
            with self.subTest(reason=reason), patch.object(guest.os, 'open', return_value=99), patch.object(guest.termios, 'tcgetattr', return_value=[0] * 7), patch.object(guest.termios, 'tcsetattr'), patch.object(pathlib.Path, 'exists', return_value=False), patch.object(guest, 'clean'), patch.object(guest, 'call', side_effect=call), patch.object(guest, 'active', return_value=False), patch.object(guest, 'snapshot', return_value=snapshot), patch.object(guest, 'poll_slots') as poll, patch.object(guest.select, 'select', side_effect=[([99], [], []), KeyboardInterrupt]), patch.object(guest.os, 'read', return_value=request), patch.object(guest.os, 'write', side_effect=lambda fd, data: sent.append(data)):
                with self.assertRaises(KeyboardInterrupt):
                    guest.main()
                self.assertEqual(poll.call_args.args[0], {'1': False, '2': False})
            self.assertEqual(len(sent), 1)
            response = json.loads(sent[0].split(b'JCV_P3_RESPONSE=')[1])
            self.assertTrue(response['ok'], response)
            self.assertEqual(response['deferred'], reason)
            self.assertNotIn('FIXTURESECRET123456', str(sent))

    def test_unknown_or_transitional_unit_is_not_cleaned_as_idle(self):
        for value, rc in [('', 0), ('inactive', 1), ('activating', 0), ('deactivating', 0)]:
            with patch.object(guest, 'call', return_value=types.SimpleNamespace(stdout=value, returncode=rc)):
                if not value or rc:
                    with self.assertRaises(RuntimeError):
                        guest.active('1')
                else:
                    self.assertTrue(guest.active('1'))

    def test_real_slot_cleanup_preserves_sibling_bytes_and_credentials(self):
        with tempfile.TemporaryDirectory() as root:
            root = pathlib.Path(root)
            with patch.object(guest, 'BASE', root / 'opt'), patch.object(guest, 'SCRATCH', root / 'srv'), patch.object(guest, 'STATE', root / 'state'):
                for slot in guest.SLOTS:
                    job, runner, receipts, _ = guest.slot_paths(slot)
                    (job / 'work').mkdir(parents=True)
                    runner.mkdir(parents=True)
                    receipts.mkdir(parents=True)
                    (job / 'work' / 'keep').write_text('scratch-' + slot)
                    (runner / '.credentials').write_text('fixture-' + slot)
                def call(args, **kwargs):
                    self.assertIn('jcv-p3-ci-runner@1.service', args)
                    return types.SimpleNamespace(returncode=0, stdout='0' if 'MainPID' in args else 'inactive' if 'ActiveState' in args else '')
                with patch.object(guest, 'call', side_effect=call), patch.object(guest, 'validate_slot_ownership'), patch.object(guest.os, 'chown'):
                    guest.clean('1')
                job1, runner1, receipt1, _ = guest.slot_paths('1')
                job2, runner2, receipt2, _ = guest.slot_paths('2')
                self.assertFalse((runner1 / '.credentials').exists())
                self.assertFalse(any((job1 / 'work').iterdir()))
                self.assertEqual((job2 / 'work' / 'keep').read_text(), 'scratch-2')
                self.assertEqual((runner2 / '.credentials').read_text(), 'fixture-2')
                self.assertFalse((receipt2 / 'receipts.jsonl').exists())
                row = json.loads((receipt1 / 'receipts.jsonl').read_text())
                self.assertEqual((row['slot'], row['event']), ('1', 'cleanup-after'))
                self.assertTrue(row['credentialsRemoved'] and row['scratchEmpty'])

    def test_missing_cleanup_lease_cannot_remove_scratch(self):
        with patch.object(guest, 'validate_slot_ownership'), patch.object(guest, 'call', return_value=types.SimpleNamespace(returncode=0, stdout='123')), patch.object(guest, 'active', return_value=False), patch.object(guest.shutil, 'rmtree') as remove:
            with self.assertRaisesRegex(RuntimeError, 'cleanup lease absent'):
                guest.clean('1')
            remove.assert_not_called()

    def test_slot_validation_rejects_path_traversal(self):
        for slot in ['../2', '3', None, 1, '01']:
            with self.assertRaisesRegex(RuntimeError, 'invalid P3 slot'):
                guest.clean(slot)

    def test_one_slot_ending_does_not_stop_other_slot(self):
        was = {'1': True, '2': True}
        with patch.object(guest, 'active', side_effect=lambda s: s == '2'), patch.object(guest, 'receipt') as receipt, patch.object(guest, 'clean') as clean, patch.object(guest.os, 'statvfs', return_value=types.SimpleNamespace(f_bavail=40, f_frsize=1024**3)):
            guest.poll_slots(was)
            clean.assert_called_once_with('1')
            receipt.assert_called_once_with('1', 'runner-ended')
        self.assertEqual(was, {'1': False, '2': True})

    def test_slot_failure_is_retained_without_interrupting_peer_transport(self):
        was = {'1': True, '2': True}
        def active(slot):
            if slot == '1':
                raise RuntimeError('fixture lease failure')
            return True
        with patch.object(guest, 'active', side_effect=active), patch.object(guest.os, 'statvfs', return_value=types.SimpleNamespace(f_bavail=40, f_frsize=1024**3)):
            guest.poll_slots(was)
            self.assertEqual(guest.SLOT_ERRORS, {'1': 'RuntimeError'})
            self.assertEqual(guest.slot_snapshot('1')['error'], 'RuntimeError')
            self.assertTrue(was['2'])

    def test_unit_preserves_p1_and_shared_ceiling_with_slot_mounts(self):
        unit = (BASE / 'jcv-p3-ci-runner@.service').read_text()
        for field in ['User=jcvp3ci', 'MemoryMax=3G', 'MemoryHigh=2G', 'AllowedCPUs=6-7', 'Slice=jcvextras.slice', 'CPUWeight=10', 'RuntimeMaxSec=50min', 'KillMode=control-group', 'SystemCallFilter=~@debug', 'TemporaryFileSystem=/srv/jcv-p3-ci/slots:ro /opt/jcv-p3-ci/slots:ro', 'BindReadOnlyPaths=/opt/jcv-p3-ci/slots/%i/runner', 'BindPaths=/srv/jcv-p3-ci/slots/%i/job']:
            self.assertIn(field, unit)
        self.assertIn('MemoryMax=6G', (BASE / 'jcvextras.slice').read_text())


class ShellSource(Offline):
    def run_shell(self, args, **kwargs):
        self.assertEqual(args[0], '/bin/bash')
        with patch('subprocess.Popen', LOCAL_POPEN):
            return LOCAL_RUN(args, **kwargs)

    def test_wrapper_with_fake_config_is_slot_specific_and_uses_token_environment(self):
        # Execute only the repository wrapper in a temp tree with a fake config.
        with tempfile.TemporaryDirectory() as root:
            root = pathlib.Path(root)
            for slot in lane.SLOTS:
                runner = root / 'slots' / slot / 'job' / 'runner'
                runner.mkdir(parents=True)
                config = runner / 'config.sh'
                config.write_text("#!/usr/bin/python3\nimport os,json,sys\nprint(json.dumps({'cwd':os.getcwd(),'args':sys.argv[1:],'tokenOk':os.environ.get('ACTIONS_RUNNER_INPUT_TOKEN')=='FIXTURESECRET123456'}))\n")
                config.chmod(0o700)
            script = (BASE / 'p3-register.sh').read_text().replace('/srv/jcv-p3-ci', str(root))
            for slot in lane.SLOTS:
                result = self.run_shell(['/bin/bash', '-c', script, 'fixture', slot], input='FIXTURESECRET123456\n', capture_output=True, text=True, env={'PATH': '/usr/bin:/bin'}, timeout=5)
                self.assertEqual(result.returncode, 0, result.stderr)
                row = json.loads(result.stdout)
                self.assertEqual(row['cwd'], str(root / 'slots' / slot / 'job' / 'runner'))
                self.assertTrue(row['tokenOk'])
                self.assertIn('jcv-ci-1-p3-' + slot, row['args'])
                self.assertIn(str(root / 'slots' / slot / 'job' / 'work'), row['args'])
                self.assertIn('--ephemeral', row['args'])
                self.assertNotIn('FIXTURESECRET123456', result.stdout + result.stderr + str(row['args']))
            for slot, token in [('3', 'FIXTURESECRET123456'), ('1', 'bad-token')]:
                result = self.run_shell(['/bin/bash', '-c', script, 'fixture', slot], input=token + '\n', capture_output=True, text=True, env={'PATH': '/usr/bin:/bin'}, timeout=5)
                self.assertEqual(result.returncode, 2)
                self.assertEqual(result.stdout, '')

    def test_installer_normal_path_with_only_fake_tools(self):
        with tempfile.TemporaryDirectory() as root:
            root = pathlib.Path(root)
            tools = root / 'tools'
            tools.mkdir()
            log = root / 'calls.jsonl'
            program = """#!/usr/bin/python3
import os,sys,json,pathlib
name=pathlib.Path(sys.argv[0]).name
a=sys.argv[1:]
with open(os.environ['FIXTURE_LOG'],'a') as f:f.write(json.dumps([name,*a])+'\\n')
if name=='systemctl':
    if a[0]=='show':print('loaded' if 'LoadState' in a else 'inactive' if 'ActiveState' in a else '0' if 'MainPID' in a else '')
    elif a[0] not in ('is-active','daemon-reload','enable','start','restart'):sys.exit(99)
elif name=='id':print('1234')
elif name=='sha256sum':sys.stdin.read()
elif name not in ('install','ln','tar'):sys.exit(99)
"""
            for command in ['systemctl', 'install', 'id', 'sha256sum', 'tar', 'ln']:
                path = tools / command
                path.write_text(program)
                path.chmod(0o700)
            script = (BASE / 'p3-install.sh').read_text().replace('/opt/jcv-p3-ci', str(root / 'opt'))
            result = self.run_shell(['/bin/bash', '-c', script], capture_output=True, text=True,
                                    env={'PATH': str(tools), 'FIXTURE_LOG': str(log)}, timeout=5)
            self.assertEqual(result.returncode, 0, result.stderr)
            calls = [json.loads(line) for line in log.read_text().splitlines()]
            self.assertIn(['systemctl', 'restart', 'jcv-p3-ci-control.service'], calls)
            self.assertNotIn(['systemctl', 'restart', 'jcv-p3-ci-network.service'], calls)
            self.assertFalse(any('jcvextras.slice' in arg for call in calls for arg in call))
            for slot in lane.SLOTS:
                self.assertTrue(any(call[0] == 'tar' and call[-1] == str(root / 'opt' / 'slots' / slot / 'runner') for call in calls))
                self.assertTrue(any(call[0] == 'ln' and call[-2] == f'/srv/jcv-p3-ci/slots/{slot}/job/diag' for call in calls))

    def test_installer_fake_systemctl_stops_before_mutation_for_busy_peer(self):
        with tempfile.TemporaryDirectory() as root:
            root = pathlib.Path(root)
            fake = root / 'systemctl'
            fake.write_text("#!/usr/bin/python3\nimport sys\na=sys.argv[1:]\nif a[0]=='is-active':sys.exit(0)\nif a[0]!='show':sys.exit(99)\nprint('loaded' if 'LoadState' in a else 'active' if 'ActiveState' in a else '123' if 'MainPID' in a else '')\n")
            fake.chmod(0o700)
            # PATH contains only the fake systemctl; mutation tools cannot run.
            result = self.run_shell(['/bin/bash', str(BASE / 'p3-install.sh')], capture_output=True, text=True, env={'PATH': str(root)}, timeout=5)
            self.assertEqual(result.returncode, 2, result.stderr)
            self.assertEqual(result.stderr, '')


if __name__ == '__main__':
    unittest.main()
