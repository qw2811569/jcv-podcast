#!/usr/bin/env python3
"""JP-39: the three drive-feed fixes that hit the formal Mac.

1. STOP notifications: Wednesday and Friday, one per run, config read only from the state
   directory or (Darwin) the formal root, a distinct code when the formal volume is unmounted.
2. Per-run capacity: research 256 MiB, chunk plan 352 MiB, resume snapshot 480 MiB, the stop
   reason carries the actual MiB, an 80% warning that never stops, and the previous Friday's
   published-calls.json is required when it exists.
3. Upper-case extensions (.PDF, .PPTX, .Png) compare lower-cased; presentations are not transported.

Telegram is never reached: every send goes through a recording runner or a fixture channel
config that is disabled or invalid. No real formal root or Google is read.
"""
import sys
sys.dont_write_bytecode = True
import base64, hashlib, importlib.util, io, json, os, re, subprocess, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parents[1]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
    return module


cycle = load('drive_cycle_jp39', TOOLS / 'drive-cycle.py')
reader = load('formal_reader_jp39', TOOLS / 'lib/drive-session/formal-reader.py')
sha = lambda raw: hashlib.sha256(raw).hexdigest()
MiB = 1024 * 1024
FLAG = Path('data/production-notify/telegram-channel.json')


class Recorder:
    def __init__(self, stdout='{"action":"notified"}'):
        self.calls, self.stdout = [], stdout

    def __call__(self, command, **kwargs):
        self.calls.append(command)
        return subprocess.CompletedProcess(command, 0, self.stdout, '')


class StopNotificationTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name).resolve()
        self.state = self.base / 'state'; (self.state / 'logs').mkdir(parents=True)
        self.coord = self.state / 'logs/session-coordination.md'
        self.volume = self.base / 'Volumes/JCV-Projects'
        self.formal = self.volume / 'runtime/jcv-podcast/podcast'; self.formal.mkdir(parents=True)

    def alert(self, result, runner, *, darwin=True, mounted=True):
        # The fixture volume stands for /Volumes/JCV-Projects; nothing else is ever treated as mounted.
        native = os.path.ismount
        with patch.object(cycle.platform, 'system', lambda: 'Darwin' if darwin else 'Linux'), \
                patch.object(cycle.os.path, 'ismount', lambda p: (mounted and Path(p) == self.volume) or (native(p) and Path(p) != self.volume)):
            return cycle.alert_friday_stop(result, coordination=self.coord, notification_root=self.state, runner=runner,
                                           formal_volume=self.volume, formal_root=self.formal)

    def stop(self, slot, **extra):
        return {'status': 'STOPPED', 'date': '2026-12-09' if slot == 'wed' else '2026-12-11', 'slot': slot,
                **({'feed_number': 1} if slot == 'fri' else {}), 'stage': 'prepare',
                'reason': 'SOURCE_CAPACITY_EXCEEDED: ep80/cowork/x.json (260.0/256.0 MiB)',
                'preparation': {'episode': 'ep80'}, **extra}

    def test_wednesday_and_friday_stops_each_send_exactly_one_alert(self):
        for slot, title, status, key in (('wed', '週三放料 STOPPED', 'WEDNESDAY_FEED_STOPPED', '2026-12-09-wed'),
                                         ('fri', '週五放料 STOPPED', 'FRIDAY_FEED_STOPPED', '2026-12-11-fri-1')):
            with self.subTest(slot):
                runner = Recorder()
                receipt = self.alert(self.stop(slot), runner)
                self.assertEqual(len(runner.calls), 1)
                self.assertEqual((receipt['status'], receipt['key'], receipt['notification']['action']), (status, key, 'notified'))
                self.assertEqual(runner.calls[0][-2], title)
                self.assertIn(f'ep80 {key} stage=prepare reason=SOURCE_CAPACITY_EXCEEDED', runner.calls[0][-1])
                self.assertIn('(260.0/256.0 MiB)', runner.calls[0][-1])
                self.assertIn(f'podcast:drive-feed STOPPED ep80 {key}', self.coord.read_text())

    def test_already_stopped_reports_the_original_stop(self):
        runner = Recorder()
        result = {'status': 'ALREADY_STOPPED', 'date': '2026-12-09', 'slot': 'wed', 'previous': self.stop('wed')}
        receipt = self.alert(result, runner)
        self.assertEqual((receipt['status'], len(runner.calls)), ('WEDNESDAY_FEED_STOPPED', 1))
        self.assertIn('reason=SOURCE_CAPACITY_EXCEEDED', runner.calls[0][-1])

    def test_config_in_state_directory_is_used_first(self):
        flag = self.state / FLAG; flag.parent.mkdir(parents=True); flag.write_text('{"enabled":false}')
        (self.formal / FLAG).parent.mkdir(parents=True); (self.formal / FLAG).write_text('{"enabled":false}')
        runner = Recorder()
        receipt = self.alert(self.stop('fri'), runner)
        self.assertEqual(receipt['config_source'], 'state')
        self.assertEqual(runner.calls[0][4:6], [str(self.state), str(self.state)])

    def test_darwin_without_state_config_reads_the_formal_root_config_only(self):
        runner = Recorder()
        receipt = self.alert(self.stop('wed'), runner)
        self.assertEqual(receipt['config_source'], 'formal_root')
        # podcastDir (locks, dedupe, log) stays the state directory; configDir is the formal root.
        self.assertEqual(runner.calls[0][4:6], [str(self.state), str(self.formal)])
        # Off Darwin there is no formal fallback: the state directory is the only config location.
        runner = Recorder()
        self.assertEqual(self.alert(self.stop('wed'), runner, darwin=False)['config_source'], 'state')
        self.assertEqual(runner.calls[0][4:6], [str(self.state), str(self.state)])

    def test_unmounted_formal_volume_records_a_distinct_code_and_still_logs_the_stop(self):
        runner = Recorder()
        receipt = self.alert(self.stop('fri'), runner, mounted=False)
        self.assertEqual(runner.calls, [])
        self.assertEqual(receipt['notification'], {'action': 'no_channel_volume_unmounted'})
        self.assertEqual(receipt['config_source'], 'formal_volume_unmounted')
        self.assertIn('podcast:drive-feed STOPPED ep80 2026-12-11-fri-1', self.coord.read_text())

    def test_redirected_formal_config_path_is_never_read(self):
        """A link anywhere from the volume down to the config (directory or file) names no channel."""
        elsewhere = self.base / 'elsewhere'; (elsewhere / 'production-notify').mkdir(parents=True)
        (elsewhere / 'production-notify/telegram-channel.json').write_text('{"enabled":true,"env_file":"/x"}')
        (self.formal / 'data').symlink_to(elsewhere, target_is_directory=True)
        runner = Recorder()
        receipt = self.alert(self.stop('fri'), runner)
        self.assertEqual(runner.calls, [])
        self.assertEqual(receipt['config_source'], 'formal_config_untrusted:FORMAL_CONFIG_PATH_REDIRECTED')
        self.assertEqual(receipt['notification'], {'action': 'no_channel_config_untrusted'})
        self.assertIn('podcast:drive-feed STOPPED ep80 2026-12-11-fri-1', self.coord.read_text())
        (self.formal / 'data').unlink(); (self.formal / FLAG).parent.mkdir(parents=True)
        (self.formal / FLAG).symlink_to(elsewhere / 'production-notify/telegram-channel.json')
        runner = Recorder()
        receipt = self.alert(self.stop('wed'), runner)
        self.assertEqual((runner.calls, receipt['config_source']), ([], 'formal_config_untrusted:FORMAL_CONFIG_PATH_REDIRECTED'))
        # A formal root outside the mounted volume is refused before any open.
        runner = Recorder()
        with patch.object(cycle.platform, 'system', lambda: 'Darwin'), \
                patch.object(cycle.os.path, 'ismount', lambda p: Path(p) == self.volume):
            receipt = cycle.alert_friday_stop(self.stop('fri'), coordination=self.coord, notification_root=self.state,
                                              runner=runner, formal_volume=self.volume, formal_root=elsewhere)
        self.assertEqual((runner.calls, receipt['config_source']), ([], 'formal_config_untrusted:FORMAL_CONFIG_OUTSIDE_VOLUME'))

    def test_production_fallback_passes_the_reader_pins_first(self):
        """Without a fixture root the formal root comes only from the reader's host/volume/clone pins."""
        def alert(context):
            runner = Recorder()
            with patch.object(cycle.platform, 'system', lambda: 'Darwin'), \
                    patch.object(cycle.os.path, 'ismount', lambda p: Path(p) == self.volume), \
                    patch.object(cycle.formal_reader, 'MAC_FORMAL_VOLUME', self.volume), \
                    patch.object(cycle.formal_reader, 'source_context', context):
                return cycle.alert_friday_stop(self.stop('fri'), coordination=self.coord,
                                               notification_root=self.state, runner=runner), runner
        def pin_mismatch(mac_local):
            raise ValueError('FORMAL_MAC_DIRECTORY_PIN_MISMATCH')
        receipt, runner = alert(pin_mismatch)
        self.assertEqual((runner.calls, receipt['config_source']), ([], 'formal_config_untrusted:FORMAL_MAC_DIRECTORY_PIN_MISMATCH'))
        receipt, runner = alert(lambda mac_local: ({'kind': 'mac-local/v1'}, self.formal) if mac_local is True else None)
        self.assertEqual(receipt['config_source'], 'formal_root')
        self.assertEqual(runner.calls[0][4:6], [str(self.state), str(self.formal)])

    def test_installer_state_link_is_still_the_state_config(self):
        target = self.base / 'own-channel.json'; target.write_text('{"enabled":false}')
        flag = self.state / FLAG; flag.parent.mkdir(parents=True); flag.symlink_to(target)
        runner = Recorder()
        self.assertEqual(self.alert(self.stop('fri'), runner)['config_source'], 'state')
        self.assertEqual(runner.calls[0][4:6], [str(self.state), str(self.state)])

    def test_real_sender_reads_formal_config_read_only_and_writes_only_state(self):
        """Node sendOpsAlert end to end with fixture configs; neither can reach Telegram."""
        flag = self.formal / FLAG; flag.parent.mkdir(parents=True); flag.write_text('{"enabled":false}')
        before = sorted(str(p.relative_to(self.formal)) for p in self.formal.rglob('*'))
        receipt = self.alert(self.stop('fri'), subprocess.run)
        self.assertEqual((receipt['config_source'], receipt['notification']), ('formal_root', {'action': 'no_channel'}))
        flag.write_text('not json')  # proves the formal file is what was read
        receipt = self.alert(self.stop('wed'), subprocess.run)
        self.assertEqual(receipt['notification'], {'action': 'config_invalid', 'reason': 'json'})
        self.assertEqual(sorted(str(p.relative_to(self.formal)) for p in self.formal.rglob('*')), before)
        # The state directory's own config wins once it exists.
        own = self.state / FLAG; own.parent.mkdir(parents=True); own.write_text('{"enabled":false}')
        receipt = self.alert(self.stop('wed'), subprocess.run)
        self.assertEqual((receipt['config_source'], receipt['notification']), ('state', {'action': 'no_channel'}))

    def test_unreadable_extras_never_hide_the_stop(self):
        for broken in ({'preparation': 'garbage'}, {'preparation': None}, {'preparation': {'transport_usage': 'x'}},
                       {'previous': 'not-a-dict'}):
            with self.subTest(broken):
                runner = Recorder()
                receipt = self.alert(self.stop('fri', **broken), runner)
                self.assertEqual((receipt['status'], len(runner.calls)), ('FRIDAY_FEED_STOPPED', 1))

    def usage(self, used, limit=256 * MiB):
        return {'research_bytes': used, 'research_limit_bytes': limit}

    def test_capacity_warning_at_80_percent_is_one_alert_and_never_a_stop(self):
        done = {'status': 'DONE', 'date': '2026-12-11', 'slot': 'fri', 'feed_number': 1,
                'preparation': {'episode': 'ep82', 'transport_usage': self.usage(210 * MiB)}}
        runner = Recorder()
        receipt = self.alert(done, runner)
        self.assertEqual((receipt['status'], len(runner.calls)), ('FEED_CAPACITY_WARNING', 1))
        self.assertEqual(runner.calls[0][-2], '放料傳輸量預警')
        self.assertIn('ep82 2026-12-11-fri-1 傳輸量 210／256 MiB', runner.calls[0][-1])
        self.assertEqual(done['status'], 'DONE')
        self.assertFalse(self.coord.exists())  # the STOP monitor log only carries STOP lines
        # Threshold: exactly 80% warns, one byte below does not; no usage is silent.
        limit = 5 * MiB
        for used, warns in ((4 * MiB, True), (4 * MiB - 1, False)):
            with self.subTest(used=used):
                runner = Recorder()
                self.alert({**done, 'preparation': {'episode': 'ep82', 'transport_usage': self.usage(used, limit)}}, runner)
                self.assertEqual(len(runner.calls), int(warns))
        for preparation in ({'episode': 'ep82'}, 'garbage', {'transport_usage': {'research_bytes': '1'}}):
            runner = Recorder()
            self.assertIsNone(self.alert({**done, 'preparation': preparation}, runner))
            self.assertEqual(runner.calls, [])

    def test_stop_with_high_usage_sends_only_the_stop(self):
        runner = Recorder()
        stopped = self.stop('fri', preparation={'episode': 'ep80', 'transport_usage': self.usage(250 * MiB)})
        receipt = self.alert(stopped, runner)
        self.assertEqual((receipt['status'], len(runner.calls)), ('FRIDAY_FEED_STOPPED', 1))
        self.assertEqual(runner.calls[0][-2], '週五放料 STOPPED')

    def test_main_never_loses_the_result_when_the_alert_path_fails(self):
        source = (TOOLS / 'drive-cycle.py').read_text()
        self.assertIn("    try:\n        alert_friday_stop(result)\n    except Exception as error:", source)


class WrapperPreflightTest(unittest.TestCase):
    def setUp(self):
        import runpy
        self.wrapper = runpy.run_path(str(ROOT / 'deploy/drive-feed-launchd-wrapper.py'))
        tmp = tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.state = Path(tmp.name).resolve() / 'state'; (self.state / 'logs').mkdir(parents=True)

    def test_unmounted_volume_never_loads_release_code_and_records_no_channel_volume_unmounted(self):
        import datetime as dt, runpy
        sink = []
        with patch.object(runpy, 'run_path', side_effect=AssertionError('release code loaded')):
            for when, key in ((dt.datetime(2026, 12, 16, 7, 35, tzinfo=dt.timezone.utc), '2026-12-16-wed'),
                              (dt.datetime(2026, 12, 18, 7, 35, tzinfo=dt.timezone.utc), '2026-12-18-fri-1')):
                record = self.wrapper['preflight_stop'](ROOT, self.state, when, 'TRUSTED_VOLUME_NOT_MOUNTED',
                                                        runner=lambda *a, **k: sink.append(a), alert=False)
                self.assertEqual(record['notification'], 'no_channel_volume_unmounted')
                self.assertEqual(record['alert']['notification'], {'action': 'no_channel_volume_unmounted'})
                alert = json.loads((self.state / f'preflight/{key}.alert.json').read_text())
                self.assertEqual(alert['outcome'], 'no_channel_volume_unmounted')
        self.assertEqual(sink, [])
        lines = (self.state / 'logs/session-coordination.md').read_text().splitlines()
        self.assertEqual(lines, [
            'podcast:drive-feed STOPPED unknown 2026-12-16-wed stage=preflight reason=TRUSTED_VOLUME_NOT_MOUNTED notification=no_channel_volume_unmounted',
            'podcast:drive-feed STOPPED unknown 2026-12-18-fri-1 stage=preflight reason=TRUSTED_VOLUME_NOT_MOUNTED notification=no_channel_volume_unmounted'])

    def test_other_untrusted_stops_keep_their_existing_record(self):
        import datetime as dt
        record = self.wrapper['preflight_stop'](ROOT, self.state, dt.datetime(2026, 12, 18, 7, 35, tzinfo=dt.timezone.utc),
                                                'TRUSTED_VOLUME_MISMATCH', alert=False)
        self.assertEqual((record['notification'], record['alert']), ('NOT_APPLICABLE', {'coordination': 'APPENDED'}))
        self.assertFalse((self.state / 'preflight/2026-12-18-fri-1.alert.json').exists())


class CapacityAndExtensionTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(); self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.addCleanup(patch.stopall)
        patch.object(reader, 'ROOT', self.root).start()
        patch.object(reader.urllib.request, 'urlopen',
                     side_effect=lambda req, **kw: io.BytesIO(reader.IDENTITY[req.full_url.split('/v1/')[1]].encode())).start()

    def write(self, relative, raw):
        path = self.root / relative; path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(raw)
        return {'path': relative, 'bytes': len(raw), 'sha256': sha(raw)}

    def wednesday(self, inputs):
        registry = {'active_episode': 'ep81', 'episodes': {'ep81': {'episode': 81, 'air_date': '2026-12-16', 'slot_type': 'wed', 'status': 'in_production'}}}
        self.write('episode-registry.json', json.dumps(registry).encode())
        brief = self.write('ep81/cowork/brief.research.json', json.dumps({'required_inputs': inputs}).encode())
        return {'episode': 'ep81', 'air_date': '2026-12-16', 'slot': 'wed'}

    def friday(self, published=None):
        registry = {'active_episode': 'ep82', 'episodes': {
            'ep80': {'episode': 80, 'air_date': '2026-12-11', 'slot_type': 'fri', 'status': 'published'},
            'ep82': {'episode': 82, 'air_date': '2026-12-18', 'slot_type': 'fri', 'status': 'in_production'}}}
        self.write('episode-registry.json', json.dumps(registry).encode())
        self.write('ep82/cowork/brief.research.json', b'{"required_inputs":[]}')
        if published is not None:
            self.write('ep80/published-calls.json', published)
        return {'episode': 'ep82', 'air_date': '2026-12-18', 'slot': 'fri'}

    def test_limits(self):
        self.assertEqual((reader.MAX_TOTAL, reader.MAX_FILE, reader.MAX_CARD_TOTAL, reader.MAX_FILES),
                         (256 * MiB, 32 * MiB, 96 * MiB, 800))
        self.assertEqual(reader.transport_plan({'files': []})['transport']['max_total_bytes'], 352 * MiB)
        self.assertEqual(cycle.RESUME_SNAPSHOT_LIMIT, 480 * MiB)
        # The chunk plan's 352 MiB total is the reader's two per-run limits added up; collect stops first
        # (SOURCE_CAPACITY_EXCEEDED with MiB, through the trusted local envelope), so it is a backstop only.
        chunk_limit = re.search(r'^const MAX_TOTAL = (\d+) \* 1024 \* 1024\b', (TOOLS / 'read-drive-formal-inputs.mjs').read_text(), re.M)[1]
        self.assertEqual(int(chunk_limit) * MiB, reader.MAX_TOTAL + reader.MAX_CARD_TOTAL)

    def test_resume_snapshot_over_480_mib_is_a_capacity_stop_not_a_pin_mismatch(self):
        tmp = self.root / 'resume'; tmp.mkdir()
        snapshot = tmp / 'snapshot.json'; snapshot.write_bytes(b'x' * 11)
        binding = {'path': str(snapshot), 'sha256': sha(b'x' * 11)}
        self.assertEqual(cycle.pinned_bytes(binding, 11), b'x' * 11)
        with self.assertRaisesRegex(ValueError, r'^SOURCE_CAPACITY_EXCEEDED: snapshot\.json \(0\.0/0\.0 MiB\)$'):
            cycle.pinned_bytes(binding, 10)
        with self.assertRaisesRegex(ValueError, '^RESUME_EVIDENCE_PIN_MISMATCH$'):
            cycle.pinned_bytes({**binding, 'sha256': '0' * 64}, 11)

    def test_research_total_at_limit_minus_one_equal_and_plus_one(self):
        big = self.write('ep81/big.json', b'x' * 4096)
        request = self.wednesday([big])
        fixed = sum((self.root / p).stat().st_size for p in ('episode-registry.json', 'ep81/cowork/brief.research.json'))
        used = fixed + big['bytes']
        for limit, passes in ((used + 1, True), (used, True), (used - 1, False)):
            with self.subTest(limit=limit - used), patch.object(reader, 'MAX_TOTAL', limit):
                if passes:
                    value = reader.collect(request)
                    self.assertIn('ep81/big.json', [row['path'] for row in value['files']])
                    self.assertEqual(value['transport_usage'], {'research_bytes': used, 'research_limit_bytes': limit})
                else:
                    with self.assertRaisesRegex(ValueError, r'^SOURCE_CAPACITY_EXCEEDED: ep81/big\.json \(0\.0/0\.0 MiB\)$'):
                        reader.collect(request)

    def test_capacity_stop_reason_carries_actual_mib_and_survives_the_local_envelope(self):
        big = self.write('ep81/big.json', b'x' * (3 * MiB))
        request = self.wednesday([big])
        with patch.object(reader, 'MAX_TOTAL', 2 * MiB), \
                self.assertRaisesRegex(ValueError, r'^SOURCE_CAPACITY_EXCEEDED: ep81/big\.json \(3\.0/2\.0 MiB\)$'):
            reader.collect(request)
        with patch.object(reader, 'MAX_FILE', 1 * MiB), \
                self.assertRaisesRegex(ValueError, r'^SOURCE_CAPACITY_EXCEEDED: ep81/big\.json \(3\.0/1\.0 MiB per file\)$'):
            reader.collect(request)
        # mac_stage forwards the detail (path plus MiB) to the STOP reason the notification carries.
        with patch.object(reader, 'MAX_TOTAL', 2 * MiB), patch.object(reader, 'collect', side_effect=ValueError(
                'SOURCE_CAPACITY_EXCEEDED: ep81/big.json (3.0/2.0 MiB)')):
            error = reader.mac_stage('plan', {'require_active': True})['error']
        self.assertEqual(error['reason'], 'SOURCE_CAPACITY_EXCEEDED: ep81/big.json (3.0/2.0 MiB)')

    def test_previous_friday_published_calls_present_is_required_absent_is_unchanged(self):
        request = self.friday(b'{"source":"owner-ruled-card","verdict_source":"recorded"}')
        fixed = sum((self.root / p).stat().st_size for p in ('episode-registry.json', 'ep82/cowork/brief.research.json'))
        # Present and one byte over the remaining capacity: STOP, never dropped and read as {}.
        with patch.object(reader, 'MAX_TOTAL', fixed + len(b'{"source":"owner-ruled-card","verdict_source":"recorded"}') - 1), \
                self.assertRaisesRegex(ValueError, r'^SOURCE_CAPACITY_EXCEEDED: ep80/published-calls\.json'):
            reader.collect(request)
        value = reader.collect(request)
        self.assertIn('ep80/published-calls.json', [row['path'] for row in value['files']])
        self.assertNotIn('ep80/frozen-calls.json:missing', value['gaps'])  # recorded owner snapshot needs no contracts
        # Optional earlier reference over capacity, then the required read: still the capacity stop.
        brief = self.write('ep82/cowork/brief.research.json', json.dumps({'required_inputs': [], 'refs': {'path': 'ep80/published-calls.json'}}).encode())
        fixed = sum((self.root / p).stat().st_size for p in ('episode-registry.json', 'ep82/cowork/brief.research.json'))
        with patch.object(reader, 'MAX_TOTAL', fixed + 10), \
                self.assertRaisesRegex(ValueError, r'^SOURCE_CAPACITY_EXCEEDED: ep80/published-calls\.json \('):
            reader.collect(request)
        # Broken JSON still stops (d63b963e behaviour).
        self.write('ep80/published-calls.json', b'{broken')
        with self.assertRaises(ValueError):
            reader.collect(request)

    def test_previous_friday_published_calls_absent_keeps_d63b963e_behaviour(self):
        request = self.friday(None)
        value = reader.collect(request)
        self.assertIn('ep80/published-calls.json:missing', value['gaps'])
        # Read as {} exactly as before: the non-owner contract files are still asked for.
        for name in ('frozen-calls.json', 'forecast-contracts.json', 'event-forward-register.json'):
            self.assertIn(f'ep80/{name}:missing', value['gaps'])

    def test_upper_case_extensions_in_real_file_names(self):
        pdf = self.write('ep81/research/2026Q3 法說會簡報.PDF', b'%PDF-1.7 fixture')
        deck = self.write('ep81/research/法說會 Deck.PPTX', b'PK fixture')
        old_deck = self.write('ep81/research/old.ppt', b'fixture')
        request = self.wednesday([pdf, deck, old_deck])
        identity = {'kind': reader.MAC_LOCAL, 'root': str(self.root)}
        with patch.object(reader, 'source_context', lambda mac_local: (identity, self.root)), \
                patch.object(reader, 'open_original', lambda root, path, mac_local: path.open('rb')):
            value = reader.collect(request, mac_local=True)
            paths = [row['path'] for row in value['files']]
            self.assertIn(pdf['path'], paths)
            # Presentations are never transported, never an escape, never a stop.
            self.assertNotIn(deck['path'], paths); self.assertNotIn(old_deck['path'], paths)
            image = self.write('ep81/每週對帳單/EP81-cover.Png', b'\x89PNG fixture')
            anchors = [self.pin('episode-registry.json'), self.pin('ep81/cowork/brief.research.json')]
            batch = reader.read_source_batch({'anchors': anchors, 'rows': [
                {**pdf, 'offset': 0, 'length': pdf['bytes']}, {**image, 'offset': 0, 'length': image['bytes']}]}, mac_local=True)
            self.assertEqual(sorted(batch['verified']), sorted([pdf['path'], image['path']]))
            with self.assertRaisesRegex(ValueError, '^SOURCE_PATH_ESCAPE$'):
                reader.read_source_batch({'anchors': anchors, 'rows': [{**deck, 'offset': 0, 'length': deck['bytes']}]}, mac_local=True)

    def pin(self, relative):
        raw = (self.root / relative).read_bytes()
        return {'path': relative, 'bytes': len(raw), 'sha256': sha(raw)}

    def test_card_destination_mime_compares_lower_case(self):
        rows = {'.Png': 'image/png', '.HTML': 'text/html', '.JSON': 'application/json'}
        for ext, mime in rows.items():
            self.assertEqual(cycle.MATERIAL_MIME[Path('x' + ext).suffix.lower()], mime)
        source = (TOOLS / 'drive-cycle.py').read_text()
        self.assertIn("extension = Path(source).suffix.lower()", source)


class PresentationAcrossFeedAndReceiptTest(unittest.TestCase):
    """C-P4-01 across both ends: prepare-drive-session and drive-batch-plan share routedOutsidePacket,
    so a .PPTX/.ppt brief input is NOT_TRANSPORTED in the receipt, never MISSING."""
    def test_presentation_inputs_are_not_transported_and_do_not_block_arrival(self):
        receipt = load('drive_batch_receipt_jp39', TOOLS / 'drive-batch-receipt.py')
        brief = json.loads((TOOLS.parent / 'ep60/cowork/brief.research.json').read_text())
        template = brief['required_inputs'][0]
        pdf = b'%PDF-1.7 fixture'
        brief['required_inputs'] = [dict(template, role='input_pdf', path='ep60/research/2026Q3 法說會.PDF', bytes=len(pdf), sha256=sha(pdf)),
                                    dict(template, role='input_deck', path='ep60/research/法說會 Deck.PPTX', sha256='b' * 64),
                                    dict(template, role='input_old', path='ep60/research/old.ppt', sha256='c' * 64)]
        plan = receipt.contract({'mode': 'plan', 'brief': json.dumps(brief, ensure_ascii=False), 'brief_sha256': 'd' * 64,
                                 'schema_root': str(TOOLS.parent)})
        self.assertTrue(plan['valid'], plan.get('errors'))
        self.assertEqual([item['route'] for item in plan['items']], ['inbox', 'boundary', 'boundary'])
        self.assertEqual(plan['transportable'], 1)
        # The same rule on the packet side (prepare-drive-session.mjs), through node.
        script = ('import { routedOutsidePacket } from %s; console.log(JSON.stringify(JSON.parse(process.argv[1])'
                  '.map(p => routedOutsidePacket(p, "ep60", "wed"))))') % json.dumps((TOOLS / 'prepare-drive-session.mjs').as_uri())
        packet_side = json.loads(subprocess.run(['node', '--input-type=module', '-e', script,
                                                 json.dumps([r['path'] for r in brief['required_inputs']])],
                                                capture_output=True, text=True, check=True).stdout)
        self.assertEqual(packet_side, [item['route'] == 'boundary' for item in plan['items']])
        items = [{'role': ref['role'], 'path': ref['path'], 'bytes': ref['bytes'], 'sha256': ref['sha256'],
                  'route': item['route'], 'inbox_name': item['inbox_name']}
                 for ref, item in zip(brief['required_inputs'], plan['items'])]
        inbox = [{'id': 'pdf1', 'name': plan['items'][0]['inbox_name'], 'bytes': len(pdf), 'sha256': sha(pdf)}]
        rows = receipt.match('ep60', 'wed', items, inbox, [], None)
        self.assertEqual([row['status'] for row in rows], ['VERIFIED', 'NOT_TRANSPORTED', 'NOT_TRANSPORTED'])


if __name__ == '__main__':
    unittest.main()
