#!/usr/bin/env python3
"""Exercise the real isolated entry point against a synthetic installation."""
import ast
from datetime import date, datetime, timedelta
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).with_name('prod-check.py').resolve()
NOW = '2025-06-09T01:00:00+08:00'
IDS = ('release drive-receive postclose research-brief published-calls mainline-weekly mainline-deadline '
       'research-mainline biaotai-preview recording-preflight drive-feed blocked-data-mirror '
       'weekly-market local-airing registry-sync postrecord card-ledger weekly-scorecard '
       'ops-notify lane-exits cd-puller weekly-groups weekly-groups-grade tpex-ledger').split()


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(value if isinstance(value, str) else json.dumps(value), encoding='utf-8')


def calendar_fixture(year, *holidays):
    days = (date(year, 1, 1) + timedelta(days=i) for i in range(366))
    weekends = {d.isoformat() for d in days if d.year == year and d.weekday() >= 5}
    return dict(year=year, non_trading_dates=sorted(weekends.union(holidays)))


def inventory(root):
    return {p: p.lstat().st_mtime_ns for p in [root, *root.rglob('*')]}


def run(name, stamp, rc=0, body=''):
    return f'=== {stamp} start {name}\n{body}\n=== {stamp} end {name} rc={rc}\n'


def cards(status='VERIFIED'):
    return json.dumps({'card_audit': {'results': [
        {'episode': 'ep12', 'ledger': {'status': status}}]}}, indent=2)
TWSE, TPEX = 'twse/MI_MARGN-2025060{}.json', 'tpex/tpex_mainboard_margin_balance-2025060{}.json'


class ProductionCheck(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name).resolve()
        self.root = self.base / 'podcast'
        self.logs = self.base / 'Library/Logs/jcv-podcast'
        self.state = self.base / '.local/state/jcv-podcast'
        self.cd_registry = self.base / '_cd/registry.json'
        self.cd_root = self.base / 'deploy-state'
        self.cd_state = self.cd_root / 'state.json'
        self.marker = self.cd_root / 'maintenance/jcv-podcast.json'
        self.groups = self.base / 'strategy-brain/groups'
        self.repo = dict(repo='qw2811569/jcv-podcast')
        write(self.cd_registry, dict(cd_root=str(self.cd_root), repos=[self.repo]))
        write(self.cd_state, dict(components={'jcv-podcast': dict(paused=False)}))
        self.script = self.root / 'tools/prod-check.py'
        self.script.parent.mkdir(parents=True)
        shutil.copyfile(SCRIPT, self.script)
        (self.root / 'tools/lib').mkdir(parents=True)
        shutil.copyfile(SCRIPT.parent / 'lib/tpex_ledger.py', self.root / 'tools/lib/tpex_ledger.py')
        self.calendar = self.root / 'app-tools/twse-fetch/trading-calendar-2025-v1.0.json'
        write(self.calendar, calendar_fixture(2025))
        self.registry = self.root / 'episode-registry.json'
        self.episodes = {
            'ep8': dict(air_date='2025-05-23', status='published'),
            'ep10': dict(air_date='2025-05-30', status='published'),
            'ep11': dict(air_date='2025-06-04', status='published'),
            'ep12': dict(air_date='2025-06-06', status='in_production'),
            'ep13': dict(air_date='2025-06-11', status='planned')}
        write(self.registry, dict(episodes=self.episodes))
        self.release = self.logs / 'release.log'
        write(self.release, run('release', '2025-06-09 00:55:00', body=cards()))
        write(self.logs / 'drive-receive.log', run('drive-receive', '2025-06-09 00:51:00'))
        self.vm = self.root / 'data/vm-runtime'
        for key, stamp in [('postclose', '2025-06-06 18:00:00'),
                           ('mainline-weekly', '2025-06-06 18:30:00'),
                           ('mainline-deadline', '2025-06-07 01:35:00'),
                           ('recording-preflight', '2025-06-06 12:30:00'),
                           ('biaotai-preview', '2025-06-06 18:25:00')]:
            write(self.logs / (key + '.log'), run(key, stamp))
            write(self.vm / key / 'latest.json', dict(started_at=stamp, exit_code=0,
                  status='NOT_DUE' if key == 'recording-preflight' else 'COMMAND_COMPLETED'))
        self.witness = self.root / '.tmp/post-close/latest.json'
        write(self.witness, dict(updated_at='2025-06-06T10:00:01.123456Z', status='DONE'))
        for ep in ['ep11', 'ep12']:
            write(self.root / ep / 'cowork/brief.research.json', dict(episode=ep))
        self.friday = self.root / 'ep12'
        self.calls = self.root / 'ep10/published-calls.json'
        write(self.calls, dict(episode='EP10', calls=[{}]))
        self.index = self.root / 'data/strategy-evaluation/research-mainline-shadow-index.json'
        write(self.index, dict(entries=[dict(cohort_kind='WEEKLY', selection_date='2025-06-06')]))
        write(self.friday / 'biaotai-preview/generations/g100/biaotai-scan.json', '{"ok":true}')
        self.feed = self.state / 'drive-feed/state/2025-06-06-fri-2.json'
        write(self.feed, dict(date='2025-06-06', status='DONE', preparation=dict(core_ready=True)))
        self.mirror = self.state / 'blocked-data-mirror'
        self.daily = self.mirror / 'batches/20250606T234004000000+0800/report.json'
        self.weekly = self.mirror / 'batches/weekly-20250606T202004/report.json'
        write(self.daily, dict(data_date='2025-06-06', margin_upload=dict(status='NO_NEW_FILES')))
        write(self.weekly, dict(data_date='2025-06-06', status='FULL_WEEK', upload=dict(status='DONE')))
        for n in range(2, 7):
            self.evening(n, TWSE, TPEX)
        write(self.friday / 'transcript-receipt.json', dict(episode='ep12'))
        for path in ['ep12-逐字稿.md', 'published-asr.srt', 'shorts-candidates.json']:
            write(self.friday / path, '[]')
        self.jpg = self.root / 'ep11/每週對帳單/EP11-每週對帳單-2025-06-03.jpg'
        write(self.jpg, 'image')
        write(self.root / 'ep11/weekly-scorecard-delivery.json',
              dict(status='CARD_READY', generated_at='2025-06-03T10:31:00.123Z', episode='ep11'))
        self.notify = self.root / 'data/production-notify/log.jsonl'
        write(self.notify, dict(channel='telegram', outcome='sent', at='2025-06-06T08:00:00Z'))
        self.tpex_base = self.root / 'data/tpex-corporate-actions.json'
        self.tpex_live = self.root / 'data/tpex-corporate-actions.live.json'
        write(self.tpex_base, dict(
            windows=[{'from': '2025-05-01', 'to': '2025-06-06', 'source': 'base'}],
            events={},
            covered_from='2025-05-01',
            covered_to='2025-06-06',
            gaps=[],
        ))

    def evening(self, day_of_month, *names, status='DONE'):
        path = self.mirror / f'batches/2025060{day_of_month}T221004000000+0800/report.json'
        write(path, dict(data_date=f'2025-06-0{day_of_month}', margin_upload=dict(
            status=status if names else 'NO_NEW_FILES', files=[name.format(day_of_month) for name in names])))
        return path

    def execute(self, now=NOW, defaults=False):
        cmd = [sys.executable, '-I', '-B', str(self.script), '--now', now,
               '--cd-registry', str(self.cd_registry),
               '--groups-dir', str(self.groups)]
        if not defaults:
            cmd.extend(['--runtime-root', str(self.base), '--state-dir', str(self.state),
                        '--logs-dir', str(self.logs)])
        before = inventory(self.base)
        result = subprocess.run(cmd, cwd='/', env={'HOME': str(self.base), 'TZ': 'UTC'},
                                stdin=subprocess.DEVNULL, capture_output=True, timeout=10)
        self.assertEqual(before, inventory(self.base))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertLessEqual(len(result.stdout), 65536)
        report = json.loads(result.stdout.decode('utf-8'))
        self.assertEqual(report['schema'], 'jcv.prod-check/v1')
        self.assertEqual(report['repo'], 'jcv-podcast')
        self.assertTrue(report['checked_at'].endswith('+08:00'))
        self.assertEqual([i['id'] for i in report['items']], IDS)
        for item in report['items']:
            self.assertRegex(item['id'], r'^[a-z0-9-]{1,40}$')
            self.assertLessEqual(len(item['name']), 30)
            self.assertLessEqual(len(item['detail']), 200)
            self.assertIn(item['status'], ('ok', 'empty', 'stale', 'log_error'))
            if item['id'] not in ('lane-exits', 'cd-puller', 'weekly-groups', 'weekly-groups-grade') and item['status'] == 'ok':
                self.assertTrue(item['latest'] and item['expected'])
        return {i['id']: i for i in report['items']}

    def all_ok(self, **kwargs):
        bad = {k: v for k, v in self.execute(**kwargs).items() if v['status'] != 'ok'}
        self.assertEqual(bad, {})

    def test_preflight_schedule_only(self):
        write(self.root / 'data/drive-received/ep12/r0/receipt.json', dict(complete=True, episode='ep12', revision=0))
        item = self.execute()['recording-preflight']
        print('NOT_DUE + received:', item['name'], item['status'])
        self.assertIn('有沒有跑', item['name'])
        self.assertEqual(item['status'], 'ok')  # GRID product evidence is checked separately.

    def test_all_items_isolated_defaults_and_overrides(self):
        self.all_ok(defaults=True)
        self.all_ok(now='2025-06-08T17:00:00Z')
        self.all_ok(now='2025-06-09T01:00:00')

    def test_missing_installation_and_corrupt_json(self):
        for path in [self.logs, self.state, self.root / 'data', self.root / '.tmp']:
            shutil.rmtree(path)
        write(self.registry, '{')
        self.cd_registry.unlink()
        items = self.execute()
        self.assertEqual({v['status'] for k, v in items.items() if k not in ('weekly-groups', 'weekly-groups-grade')}, {'empty'})
        self.assertEqual(items['weekly-groups']['status'], 'ok')
        self.assertEqual(items['weekly-groups-grade']['status'], 'ok')

    def test_cd_not_enabled(self):
        self.cd_state.unlink()
        for repos in ([], [dict(repo='other/jcv-podcast')], [dict(self.repo, enabled=False)]):
            write(self.cd_registry, dict(cd_root=str(self.cd_root), repos=repos))
            item = self.execute()['cd-puller']
            self.assertEqual(item['name'], 'CD 自動部署')
            self.assertEqual((item['status'], item['detail']), ('ok', 'CD 未開通'))

    def test_cd_pause_and_redaction(self):
        for reason in ('CONSECUTIVE_FAILURES', 'ROLLBACK_UNAVAILABLE', 'ROLLBACK_FAILED',
                       'https://example.invalid/private'):
            state = dict(paused=True, pause_reason=reason, paused_at_utc='2025-06-08T16:30:00Z')
            write(self.cd_state, dict(components={'jcv-podcast': state}))
            item = self.execute()['cd-puller']
            self.assertEqual(item['status'], 'stale')
            self.assertIn('2025-06-09T00:30:00+08:00', item['detail'])
            if reason.startswith('https'):
                self.assertNotIn(reason, item['detail'])
            else:
                self.assertIn(reason, item['detail'])

    def test_cd_maintenance_expiry(self):
        write(self.cd_registry, dict(cd_root=str(self.cd_root), repos=[dict(self.repo, enabled=True)]))
        write(self.marker.with_name('other.json'), dict(expires_at_utc='2025-06-08T15:00:00Z'))
        write(self.marker, dict(expires_at_utc='2025-06-08T17:00:01Z'))
        self.all_ok()
        result = self.execute(now='2025-06-09T01:00:02+08:00')
        self.assertEqual(result['cd-puller']['status'], 'stale')
        self.assertIn('維護', result['cd-puller']['detail'])
        self.assertEqual(result['lane-exits']['status'], 'ok')
        write(self.cd_state, dict(components={'jcv-podcast': dict(paused=True,
              pause_reason='ROLLBACK_FAILED', paused_at_utc='2025-06-08T16:30:00Z')}))
        item = self.execute(now='2025-06-09T01:00:02+08:00')['cd-puller']
        self.assertEqual(item['status'], 'stale')
        self.assertIn('ROLLBACK_FAILED', item['detail'])
        self.assertIn('維護', item['detail'])

    def test_cd_unreadable(self):
        write(self.marker, '{')
        self.assertEqual(self.execute()['cd-puller']['status'], 'empty')
        self.marker.unlink()
        original = self.cd_state.rename(self.cd_root / 'original.json')
        self.assertEqual(self.execute()['cd-puller']['status'], 'empty')
        self.cd_state.symlink_to(original)
        self.assertEqual(self.execute()['cd-puller']['status'], 'empty')
        self.cd_state.unlink()
        for path, bad in [(self.cd_state, '{'), (self.cd_state, dict(components={})),
                          (self.cd_registry, '{'), (self.cd_registry, dict(repos=None))]:
            write(path, bad)
            self.assertEqual(self.execute()['cd-puller']['status'], 'empty')

    def test_exclusions_and_incomplete_last_run(self):
        write(self.release, self.release.read_text() +
              run('release', '2025-06-09 00:59:30', 75, 'RELEASE_PRODUCER_BUSY') +
              '=== 2025-06-09 00:59:59 start release\n' + cards('MISSING'))
        write(self.logs / 'drive-receive.log',
              run('drive-receive', '2025-06-09 00:55:00', 1, 'NO_LATEST_COMPLETE'))
        for lane in ['cards', 'author', 'notion', 'mainline-preflight',
                     'recording-deadline', 'recording-refresh']:
            write(self.vm / lane / 'latest.json', dict(status='COMMAND_FAILED', exit_code=1))
        self.stderr('weekly-market', 'BUSY_SHARED_MIRROR_LOCK')
        write(self.notify, self.notify.read_text() + '\n' +
              json.dumps(dict(channel='macos', outcome='disabled', at=NOW)))
        preview = self.logs / 'biaotai-preview.log'
        write(preview, run('biaotai-preview', '2025-06-06 16:11:00', 3, 'ABORT: TWSE T86 日期不符')
              + run('biaotai-preview', '2025-06-06 18:25:00', 0, '{"status":"PREVIEW_ALREADY_WRITTEN"}'))
        self.all_ok()

    def test_official_wait_bound_to_same_run(self):
        write(self.logs / 'postclose.log', run('postclose', '2025-06-06 18:00:05', 1))
        witness = dict(updated_at='2025-06-06 18:00:02', status='PENDING_OFFICIAL_DATA', exit_code=1)
        write(self.vm / 'postclose/latest.json', dict(started_at='2025-06-06 18:00:01',
              diagnostic='OFFICIAL_DATA_PENDING', postclose_witness=witness,
              finished_at='2025-06-06 18:00:05', exit_code=1, status='COMMAND_FAILED'))
        write(self.witness, dict(updated_at='2025-06-06 18:00:02',
                                status='PENDING_OFFICIAL_DATA', exit_code=1))
        self.all_ok()
        write(self.witness, dict(updated_at='2025-06-06 18:00:06',
                                status='PENDING_OFFICIAL_DATA', exit_code=1))
        self.assertEqual(self.execute()['postclose']['status'], 'log_error')

    def test_earlier_pending_does_not_mask_other_failures(self):
        log = self.logs / 'postclose.log'
        record = dict(diagnostic='OFFICIAL_DATA_PENDING', started_at='2025-06-06 16:00:01', finished_at='2025-06-06 16:00:05',
                      exit_code=1, postclose_witness=dict(updated_at='2025-06-06 16:00:03',
                      status='PENDING_OFFICIAL_DATA', exit_code=1))
        write(log, run('postclose', '2025-06-06 16:00:05', 1, json.dumps(record)) + log.read_text())
        self.all_ok()
        write(log, run('postclose', '2025-06-06 15:33:05', 1, 'not PENDING_OFFICIAL_DATA') + log.read_text())
        result = self.execute()
        self.assertEqual(result['postclose']['status'], 'log_error')
        self.assertEqual(result['lane-exits']['status'], 'ok')

    def test_missing_latest_brief_empty_calls_and_unsettled(self):
        (self.friday / 'cowork/brief.research.json').unlink()
        write(self.friday / 'published-calls.json', dict(episode='ep12', calls=[]))
        self.calls.rename(self.calls.with_name('unused.json'))
        write(self.root / 'ep8/published-calls.json', dict(episode='EP8', calls=[{}]))
        write(self.index, dict(entries=[dict(cohort_kind='WEEKLY', selection_date='2025-05-23'),
                                       dict(cohort_kind='OTHER', selection_date='2025-06-06')]))
        result = self.execute()
        self.assertEqual(result['research-brief']['status'], 'empty')
        self.assertEqual(result['published-calls']['status'], 'stale')
        self.assertEqual(result['research-mainline']['status'], 'stale')
        self.assertIn('ep8', result['research-mainline']['detail'])

    def test_registry_grace_ends_at_next_postclose(self):
        self.assertEqual(self.execute('2025-06-10T18:29:59')['registry-sync']['status'], 'ok')
        for now in ['2025-06-10T18:30:00', '2025-06-10T18:34:59']:
            report = self.execute(now)
            for key in ['registry-sync', 'postclose', 'weekly-scorecard']:
                self.assertEqual(report[key]['status'], 'ok', key)
        result = self.execute('2025-06-10T18:45:00')
        self.assertEqual(result['registry-sync']['status'], 'stale')
        self.assertEqual(result['registry-sync']['expected'], '2025-06-06')
        self.assertEqual(result['postclose']['status'], 'stale')
        self.assertEqual(result['weekly-scorecard']['status'], 'empty')

    def test_missing_older_brief_and_publication_files(self):
        (self.root / 'ep11/cowork/brief.research.json').unlink()
        (self.friday / 'published-asr.srt').unlink()
        self.jpg.unlink()
        write(self.release, run('release', '2025-06-09 00:55:00', body=cards('MISSING')))
        report = self.execute()
        for key in ['research-brief', 'postrecord', 'weekly-scorecard', 'card-ledger']:
            self.assertEqual(report[key]['status'], 'empty', key)
        self.assertEqual(report['local-airing']['status'], 'ok')
        (self.friday / 'transcript-receipt.json').unlink()
        report = self.execute()
        self.assertEqual(report['local-airing']['status'], 'stale')
        self.assertEqual(report['postrecord']['status'], 'empty')

    def test_frozen_registry_cannot_hide_missing_new_episode(self):
        report = self.execute('2025-06-14T10:00:00')
        for key in ['research-brief', 'card-ledger']:
            self.assertEqual(report[key]['status'], 'empty')
        for key in ['published-calls', 'research-mainline', 'biaotai-preview',
                    'local-airing', 'postrecord', 'recording-preflight', 'mainline-deadline']:
            self.assertEqual(report[key]['status'], 'stale', key)

    def test_mainline_weekly_requires_both_friday_runs_and_receipts(self):
        key = 'mainline-weekly'
        receipt = self.vm / key / 'latest.json'
        log = self.logs / (key + '.log')
        first, second = '2025-06-06 16:30:00', '2025-06-06 18:30:00'
        write(log, run(key, first))
        write(receipt, dict(started_at=first, exit_code=0, status='COMMAND_COMPLETED'))
        early = self.execute('2025-06-06T16:40:00')[key]
        self.assertEqual(early['expected'], '2025-06-06T16:30:00+08:00')
        self.assertEqual(early['status'], 'ok')
        self.assertEqual(self.execute('2025-06-06T18:40:00')[key]['status'], 'stale')
        write(log, run(key, first) + run(key, second))
        self.assertEqual(self.execute()[key]['status'], 'stale')
        write(receipt, dict(started_at=second, exit_code=78, status='COMMAND_FAILED', diagnostic='BLOCKED'))
        report = self.execute()
        for item in [key, 'lane-exits']:
            self.assertEqual(report[item]['status'], 'log_error')
        receipt.unlink()
        self.assertEqual(self.execute()[key]['status'], 'empty')

    def test_mainline_weekly_recovery_after_earlier_failure(self):
        key = 'mainline-weekly'
        receipt = self.vm / key / 'latest.json'
        log = self.logs / (key + '.log')
        write(self.calendar.with_name('trading-calendar-2026-v1.0.1.json'),
              calendar_fixture(2026, '2026-12-25'))
        write(self.calendar.with_name('trading-calendar-2027-v1.0.0.json'),
              calendar_fixture(2027, '2027-01-01'))
        write(self.index, dict(
            active_policy_ref=dict(path='data/strategy-evaluation/research-mainline-shadow-policy-v4.json',
                                   version='research-mainline-shadow-v4'),
            entries=[dict(cohort_kind='WEEKLY', selection_date='2026-12-18')],
        ))
        first, second = '2027-01-01 18:30:00', '2027-01-01 21:10:00'
        write(receipt, dict(started_at=second, exit_code=0, status='COMMAND_COMPLETED'))
        write(log, run(key, first, rc=1, body='{"status":"COMMAND_FAILED"}')
              + run(key, second, rc=0, body='{"status":"COMMAND_COMPLETED"}'))
        recovered = self.execute('2027-01-01T21:25:00+08:00')[key]
        self.assertEqual(recovered['status'], 'ok')
        self.assertIn('補跑成功', recovered['detail'])
        write(receipt, dict(started_at=second, exit_code=1, status='COMMAND_FAILED'))
        write(log, run(key, first, rc=1, body='{"status":"COMMAND_FAILED"}')
              + run(key, second, rc=1, body='{"status":"COMMAND_FAILED"}'))
        failed = self.execute('2027-01-01T21:25:00+08:00')[key]
        self.assertEqual(failed['status'], 'log_error')

    def test_feed_slots_and_incomplete_receipt(self):
        self.feed.rename(self.feed.with_name('2025-06-06-fri-1.json'))
        self.assertEqual(self.execute('2025-06-06T18:39:00')['drive-feed']['status'], 'ok')
        self.assertEqual(self.execute()['drive-feed']['status'], 'stale')
        write(self.feed, dict(date='2025-06-06', status='DONE',
                              preparation=dict(status='READY_PARTIAL', core_ready=False)))
        self.assertEqual(self.execute()['drive-feed']['status'], 'log_error')
        write(self.feed, dict(date='2025-06-06', status='DONE', preparation=dict(core_ready=True)))
        write(self.state / 'drive-feed/logs/stderr.log', 'BATCH_RECEIPT 2025-06-06 INCOMPLETE')
        self.assertEqual(self.execute()['drive-feed']['status'], 'log_error')

    def feed_state(self, slot, *core_gaps, core_ready=False):
        day = '2025-06-04' if slot == 'wed' else '2025-06-06'
        write(self.feed.with_name(f'{day}-{slot}.json'), dict(date=day, status='DONE', preparation=dict(
            status='READY_PARTIAL', core_ready=core_ready, core_gaps=list(core_gaps), gaps=['x'])))

    def feed_item(self, now=NOW):
        return self.execute(now)['drive-feed']

    def test_feed_requires_the_brief_only_when_it_is_due(self):
        brief = 'ep12/cowork/brief.research.json: missing producer brief'
        receipt = json.dumps(dict(status='BATCH_RECEIPT', date='2025-06-04', receipt_status='INCOMPLETE',
                                  dispatch=dict(reason='BRIEF_NOT_PRODUCED')))
        write(self.state / 'drive-feed/logs/stderr.log', receipt)
        for slot, now, status in [('wed', '2025-06-04T18:00:00', 'ok'), ('fri-1', '2025-06-06T16:00:00', 'ok'),
                                  ('fri-2', '2025-06-06T19:00:00', 'log_error')]:
            with self.subTest(slot=slot):
                self.feed_state(slot, brief)
                item = self.feed_item(now)
                self.assertEqual(item['status'], status)
                self.assertIn('EP12 研究重點沒產出', item['detail'])
                self.assertEqual('還沒到期' in item['detail'], status == 'ok')

    def test_feed_names_the_gap_and_ignores_optional_ones(self):
        self.feed_state('fri-2', core_ready=True)
        self.assertEqual((self.feed_item()['status'], self.feed_item()['detail']), ('ok', '核心資料完整，其他資料有缺'))
        self.feed_state('fri-2', 'ep10/published-calls.json: missing', 'https://invalid.example/DO_NOT_ECHO')
        item = self.feed_item()
        self.assertEqual(item['status'], 'log_error')
        self.assertIn('EP10 公布名單缺件', item['detail'])
        self.assertIn('其他核心資料缺件', item['detail'])
        self.assertNotIn('DO_NOT_ECHO', item['detail'])

    def test_feed_keeps_the_receipt_of_an_earlier_episode(self):
        for reason, status in [('BATCH_CONFLICT', 'log_error'), ('BRIEF_NOT_PRODUCED', 'ok')]:
            write(self.state / 'drive-feed/logs/stderr.log', json.dumps(dict(
                status='BATCH_RECEIPT', date='2025-06-04', receipt_status='INCOMPLETE', dispatch=dict(reason=reason))))
            self.assertEqual(self.feed_item()['status'], status, reason)

    def test_feed_reports_a_broken_brief_at_once(self):
        self.feed_state('wed', 'ep12/cowork/brief.research.json: no required inputs')
        self.assertEqual(self.feed_item('2025-06-04T18:00:00')['status'], 'log_error')

    def test_mirror_recovers_with_a_later_complete_batch(self):
        for key, report in [('blocked-data-mirror', self.daily), ('weekly-market', self.weekly)]:
            with self.subTest(key=key):
                self.stderr(key, 'TimeoutExpired', 2.5)
                item = self.execute()[key]
                self.assertEqual((item['status'], item['detail']), ('ok', '七天內出過錯，之後的批次已完成'))
                original = report.read_text()
                write(report, original.replace('DONE', 'FAILED').replace('NO_NEW_FILES', 'FAILED'))
                self.assertEqual(self.execute()[key]['status'], 'log_error')
                write(report, original)
                write(report, dict(json.loads(original), error='x'))
                self.assertEqual(self.execute()[key]['status'], 'log_error')
                write(report, original)
                started = {'blocked-data-mirror': '2025-06-06T23:40:04', 'weekly-market': '2025-06-06T20:20:04'}[key]
                for shift, status in [(-1, 'ok'), (0, 'log_error'), (60, 'log_error')]:
                    path = self.mirror / 'logs' / (key + '.stderr.log')
                    when = datetime.fromisoformat(started + '+08:00').timestamp() + shift
                    os.utime(path, (when, when))
                    self.assertEqual(self.execute()[key]['status'], status, shift)

    def test_mirror_names_the_day_that_was_never_collected(self):
        def item(now=NOW):
            row = self.execute(now)['blocked-data-mirror']
            return row['status'], row['detail']
        self.evening(4)
        self.assertEqual(item(), ('log_error', '缺當天資料：06-04'))
        self.evening(3, TWSE, TWSE + '.meta.json')
        self.assertEqual(item(), ('log_error', '缺當天資料：06-03、06-04'))
        # Notes about a failed fetch are not data, on the day itself or later; nor is an upload that failed.
        self.evening(4, TWSE + '.meta.json', TPEX + '.meta.json')
        self.evening(5, TWSE, TPEX, TWSE.format(4) + '.deadline.meta.json')
        self.assertEqual(item(), ('log_error', '缺當天資料：06-03、06-04'))
        self.evening(4, TWSE, TPEX, status='RETRYABLE')
        self.assertEqual(item(), ('log_error', '缺當天資料：06-03、06-04'))
        # The other market may come in a later batch, even under the next day's date; so may a second version.
        write(self.mirror / 'batches/20250603T234004000000+0800/report.json',
              dict(data_date='2025-06-03', margin_upload=dict(status='DONE', files=[TPEX.format(3)])))
        self.assertEqual(item(), ('log_error', '缺當天資料：06-04'))
        write(self.mirror / 'batches/20250606T100004000000+0800/report.json',
              dict(data_date='2025-06-06', margin_upload=dict(status='DONE', files=[
                  TWSE.format(4), TPEX.format(4).replace('.json', '-sha256-' + 'a' * 64 + '.json')])))
        self.assertEqual(item(), ('ok', '最新批次完成'))
        # A day is judged half an hour after midnight, and holidays are not trading days.
        self.evening(6)
        self.assertEqual(item('2025-06-07T00:29:59')[0], 'ok')
        self.assertEqual(item('2025-06-07T00:30:00'), ('log_error', '缺當天資料：06-06'))
        write(self.calendar, calendar_fixture(2025, '2025-06-06'))
        self.assertEqual(self.execute('2025-06-07T00:30:00')['blocked-data-mirror']['status'], 'ok')

    def test_mirror_window_starts_seven_days_back(self):
        self.evening(2)
        self.assertEqual(self.execute('2025-06-09T09:00:00')['blocked-data-mirror']['detail'], '缺當天資料：06-02')
        write(self.daily, dict(data_date='2025-06-06', error='UPLOAD'))
        self.assertEqual(self.execute('2025-06-09T08:00:00')['blocked-data-mirror']['detail'],
                         '批次未完成；缺當天資料：06-02')

    def test_weekly_market_names_the_week_that_was_never_completed(self):
        write(self.weekly, dict(data_date='2025-06-06', status='WEEK_TO_DATE', upload=dict(status='DONE')))
        write(self.mirror / 'batches/weekly-20250609T182004/report.json',
              dict(data_date='2025-06-09', status='WEEK_TO_DATE', upload=dict(status='DONE')))
        item = self.execute('2025-06-09T19:00:00')['weekly-market']
        self.assertEqual((item['status'], item['detail']), ('log_error', '缺整週資料：週末日 06-06'))
        write(self.weekly, dict(data_date='2025-06-06', status='FULL_WEEK', upload=dict(status='NO_NEW_FILES')))
        self.assertEqual(self.execute('2025-06-09T19:00:00')['weekly-market']['status'], 'ok')

    def test_deeply_nested_state_does_not_crash(self):
        write(self.feed, '[' * 200000)
        self.assertEqual(self.feed_item()['status'], 'empty')

    def test_feed_stopped_with_complete_core(self):
        write(self.feed, dict(date='2025-06-06', status='STOPPED', preparation=dict(core_ready=True)))
        self.assertEqual((self.feed_item()['status'], self.feed_item()['detail']), ('log_error', '放料未完成'))

    def test_only_real_work_makes_up_for_a_lane_failure(self):
        cases = [('release', 'RELEASE_RAN', ('NOT_DUE', 'READY', 'RELEASE_BLOCKED')),
                 ('drive-receive', 'DELIVERED', ('OUTSIDE_WINDOW', 'BUSY')),
                 ('drive-receive', 'NO_LATEST_COMPLETE', ('OUTSIDE_WINDOW',)),
                 ('drive-receive', 'PUBLISHED_ALREADY_DELIVERED', ('OUTSIDE_WINDOW', 'BUSY')),
                 ('drive-receive', 'RECEIVED_AFTER_PUBLISH', ('OUTSIDE_WINDOW', 'BUSY')),
                 ('biaotai-preview', 'PREVIEW_WRITTEN', ('PREVIEW_NOT_READY',))]
        for key, good, idle in cases:
            log = self.logs / (key + '.log')
            original = log.read_text()

            def result(*runs):
                write(log, ''.join(run(key, *entry) for entry in runs) + original)
                item = self.execute()[key]
                return item['status'], item['detail']

            def body(status):
                return json.dumps(dict(status=status), indent=1)
            failed = ('2025-06-06 01:00:00', 1)
            lost = ('log_error', '近七天異常結束 1 次，1 次沒有補跑成功，最後一次 06-06 01:00')
            with self.subTest(key=key, good=good):
                self.assertEqual(result(failed, ('2025-06-06 13:00:00', 0, body(good))),
                                 ('ok', '近七天異常結束 1 次，之後都已補跑成功'))
                self.assertEqual(result(failed, ('2025-06-06 13:00:01', 0, body(good))), lost)
                self.assertEqual(result(('2025-06-06 00:59:59', 0, body(good)), failed), lost)
                self.assertEqual(result(failed, ('2025-06-06 01:00:00', 0, body(good))), lost)
                self.assertEqual(result(failed, ('2025-06-06 01:05:00', 1, body(good)))[0], 'log_error')
                for status in idle:
                    self.assertEqual(result(failed, ('2025-06-06 01:05:00', 0, body(status))), lost, status)
                if key == 'drive-receive' and good in ('PUBLISHED_ALREADY_DELIVERED', 'RECEIVED_AFTER_PUBLISH'):
                    self.assertEqual(result(('2025-06-06 01:00:00', 2), ('2025-06-06 01:05:00', 0, body(good))),
                                     ('ok', '近七天異常結束 1 次，之後都已補跑成功'))
            write(log, original)

    def test_lane_without_proof_of_work_keeps_its_failure(self):
        log = self.logs / 'postclose.log'
        write(log, run('postclose', '2025-06-06 15:32:00', 1) + log.read_text())
        item = self.execute()['postclose']
        self.assertEqual(item['status'], 'log_error')
        self.assertIn('沒有補跑成功，最後一次 06-06 15:32', item['detail'])

    def stderr(self, key, text, age=1):
        path = self.mirror / 'logs' / (key + '.stderr.log')
        write(path, text)
        when = datetime.fromisoformat(NOW).timestamp() - age * 86400
        os.utime(path, (when, when))

    def test_mirror_calendar_upload_and_severity(self):
        self.stderr('weekly-market', 'TimeoutExpired', 8)
        self.stderr('blocked-data-mirror', 'UNKNOWN_PRIOR_BATCH_READBACK_REQUIRED')
        result = self.execute()
        self.assertEqual(result['weekly-market']['status'], 'ok')
        self.assertEqual(result['blocked-data-mirror']['status'], 'log_error')
        write(self.daily, dict(data_date='2025-06-05', margin_upload=dict(status='FAILED')))
        self.assertEqual(self.execute()['blocked-data-mirror']['status'], 'stale')
        write(self.calendar, calendar_fixture(2025, '2025-06-06', '2025-06-09'))
        report = self.execute('2025-06-09T21:00:00')
        self.assertEqual(report['blocked-data-mirror']['expected'], '2025-06-05')
        self.assertEqual(report['weekly-market']['expected'], '2025-06-05')
        self.assertEqual(report['blocked-data-mirror']['status'], 'log_error')
        self.daily.unlink()
        self.assertEqual(self.execute()['blocked-data-mirror']['status'], 'empty')
        self.assertEqual(self.execute()['lane-exits']['status'], 'empty')

    def test_stopped_work_and_seven_day_window(self):
        write(self.release, 'x' * (11 << 20) + '\n' +
              run('release', '2025-06-02 00:59:59', 1) + self.release.read_text())
        self.all_ok()
        write(self.release, self.release.read_text() + run('release', '2025-06-09 00:59:59', 1))
        write(self.logs / 'mainline-deadline.log', run('mainline-deadline', '2025-06-07 01:35:05', 4))
        write(self.notify, dict(channel='telegram', outcome='sent', at='2025-05-01T00:00:00Z'))
        report = self.execute()
        for key in ['release', 'mainline-deadline', 'lane-exits']:
            self.assertEqual(report[key]['status'], 'log_error', key)
        self.assertEqual(report['ops-notify']['status'], 'stale')
        self.assertEqual(self.execute('2025-06-09T01:10:00')['release']['status'], 'stale')

    def test_untrusted_names_links_and_diagnostics(self):
        marker = 'https://invalid.example/?token=DO_NOT_ECHO'
        write(self.base / '.env.local', self.release.read_text() + marker)
        self.release.unlink()
        self.release.symlink_to(self.base / '.env.local')
        write(self.state / 'drive-feed/state/token.json', marker)
        write(self.logs / 'drive-receive.log', run('drive-receive', '2025-06-09 00:59:00', 1, marker))
        report = self.execute()
        self.assertEqual(report['release']['status'], 'empty')
        self.assertEqual(report['drive-receive']['status'], 'log_error')
        self.assertNotIn('DO_NOT_ECHO', json.dumps(report))

    def test_missing_or_running_batch_and_busy_after_old_stderr(self):
        self.stderr('weekly-market', 'Traceback old error\nBUSY_SHARED_MIRROR_LOCK\n')
        self.all_ok()
        for prefix, key in [('', 'blocked-data-mirror'), ('weekly-', 'weekly-market')]:
            folder = self.mirror / 'batches' / (prefix + '20250609T005800123456+0800')
            folder.mkdir()
            self.assertEqual(self.execute()[key]['status'], 'ok')
            self.assertEqual(self.execute('2025-06-09T01:40:00')[key]['status'], 'empty')

    def test_first_batch_in_progress_and_missing_calendar(self):
        (self.mirror / 'batches/20250609T081000').mkdir()
        self.assertEqual(self.execute('2025-06-09T08:25:00')['blocked-data-mirror']['status'], 'ok')
        self.calendar.unlink()
        self.assertEqual(self.execute()['weekly-market']['status'], 'empty')

    def test_new_year_holiday_weekend_and_first_session(self):
        write(self.calendar.with_name('trading-calendar-2026-v1.0.1.json'),
              calendar_fixture(2026))
        write(self.calendar.with_name('trading-calendar-2027-v1.0.0.json'),
              calendar_fixture(2027, '2027-01-01'))
        write(self.weekly, dict(data_date='2026-12-31', status='WEEK_TO_DATE', upload=dict(status='DONE')))
        for now in ('2027-01-02', '2027-01-04'):
            items = self.execute(now)
            self.assertEqual(items['blocked-data-mirror']['expected'], '2026-12-31')
            self.assertEqual(items['weekly-market']['expected'], '2026-12-31')
            self.assertEqual(items['weekly-market']['status'], 'log_error')  # Thursday closed the week
            self.assertEqual(items['drive-feed']['expected'][:10], '2026-12-30')
            self.assertEqual(items['postclose']['expected'][:10], '2027-01-01')
            self.assertEqual(items['research-mainline']['expected'], '2026-12-25')
        items = self.execute('2027-01-04T19:00:00+08:00')
        for key in ('blocked-data-mirror', 'weekly-market'):
            self.assertEqual(items[key]['expected'], '2027-01-04')

    def test_missing_calendar_never_reports_normal_schedule(self):
        self.calendar.unlink()
        items = self.execute()
        for key in ('research-brief', 'published-calls', 'research-mainline',
                    'biaotai-preview', 'drive-feed', 'blocked-data-mirror', 'weekly-market',
                    'local-airing', 'registry-sync', 'postrecord', 'card-ledger', 'weekly-scorecard'):
            with self.subTest(key=key):
                self.assertEqual(items[key]['status'], 'empty', key)
                self.assertIsNone(items[key]['expected'])
                self.assertIn('缺交易日曆', items[key]['detail'])
        self.assertEqual(items['lane-exits']['status'], 'empty')
        self.assertEqual(items['postclose']['status'], 'ok')
        self.assertEqual(items['recording-preflight']['status'], 'ok')

    def test_unusable_calendar_is_not_an_open_market(self):
        for dates in ([], ['2025-01-01'], ['2024-12-31'], ['invalid']):
            write(self.calendar, dict(year=2025, non_trading_dates=dates))
            items = self.execute()
            for key in ('drive-feed', 'research-mainline', 'biaotai-preview', 'weekly-market'):
                self.assertEqual(items[key]['status'], 'empty')
                self.assertIn('2025', items[key]['detail'])
                self.assertIn('無效', items[key]['detail'])

    def test_calendar_diagnostics_only_report_the_affected_year(self):
        self.calendar.unlink()
        items = self.execute('2027-01-01T10:00:00+08:00')
        for key, year in [('drive-feed', '2026'), ('blocked-data-mirror', '2027'),
                          ('local-airing', '2026'), ('postrecord', '2026')]:
            self.assertEqual(items[key]['detail'], '缺交易日曆 ' + year, key)

    def test_cross_year_missing_friday_cannot_certify_week(self):
        write(self.calendar.with_name('trading-calendar-2026-v1.0.1.json'),
              calendar_fixture(2026))
        write(self.weekly, dict(data_date='2026-12-31', status='WEEK_TO_DATE', upload=dict(status='DONE')))
        items = self.execute('2026-12-31T20:00:00+08:00')
        self.assertEqual(items['weekly-market']['status'], 'empty')
        self.assertIn('缺交易日曆', items['weekly-market']['detail'])
        self.assertEqual(items['blocked-data-mirror']['expected'], '2026-12-31')
        self.assertEqual(items['postclose']['expected'][:10], '2026-12-31')

    def test_weekly_market_and_upload_failures(self):
        for status, upload, d, expected in [('FULL_WEEK', 'FAILED', '2025-06-06', 'log_error'),
                                            ('WEEK_TO_DATE', 'DONE', '2025-06-06', 'log_error'),
                                            ('FULL_WEEK', 'DONE', '2025-05-30', 'stale')]:
            write(self.weekly, dict(status=status, upload=dict(status=upload), data_date=d))
            self.assertEqual(self.execute()['weekly-market']['status'], expected)
        write(self.daily, dict(data_date='2025-06-06', margin_upload=dict(status='DONE'),
                               upload=dict(status='FAILED')))
        self.assertEqual(self.execute()['blocked-data-mirror']['status'], 'log_error')

    def test_jp128_p6_unopened_week_is_ok_only_when_calendar_confirms(self):
        for holidays, prev_week_end, d, clock in [
            (['2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05', '2027-02-08', '2027-02-09', '2027-02-10'], '2027-02-01', '2027-02-09', '2027-02-09T20:00:00+08:00'),
            (['2027-04-05', '2027-04-06'], '2027-04-02', '2027-04-06', '2027-04-06T20:00:00+08:00'),
        ]:
            with self.subTest(d=d):
                cal = self.calendar.with_name('trading-calendar-2027-v1.0.0.json')
                write(cal, calendar_fixture(2027, *holidays))
                prev_path = self.weekly.parents[1] / ('weekly-' + prev_week_end.replace('-', '') + 'T182000+0800/report.json')
                write(prev_path, dict(data_date=prev_week_end, status='FULL_WEEK', error=None, upload=dict(status='DONE')))
                weekly_path = self.weekly.parents[1] / ('weekly-' + d.replace('-', '') + 'T182000+0800/report.json')
                write(weekly_path, dict(data_date=d, status='NO_TRADING_DAYS', error=None, upload=dict(status='NO_NEW_FILES')))
                item = self.execute(clock)['weekly-market']
                self.assertEqual(item['status'], 'ok', item)
                self.assertIn('本週還沒開盤', item['detail'])
                write(weekly_path, dict(data_date=d, status='NO_TRADING_DAYS', error=None, upload=dict(status='FAILED')))
                self.assertEqual(self.execute(clock)['weekly-market']['status'], 'log_error')
                if d == '2027-04-06':
                    write(weekly_path, dict(data_date=d, status='NO_TRADING_DAYS', error=None, upload=dict(status='NO_NEW_FILES')))
                    stderr_log = weekly_path.parents[2] / 'logs' / 'weekly-market.stderr.log'
                    write(stderr_log, 'UPLOAD_FAILED\n')
                    after_ts = datetime.fromisoformat('2027-04-06T19:30:00+08:00').timestamp()
                    os.utime(stderr_log, (after_ts, after_ts))
                    after_item = self.execute(clock)['weekly-market']
                    self.assertEqual(after_item['status'], 'log_error', after_item)
                    self.assertEqual(after_item['detail'], '最新批次完成，但之後又出錯', after_item)
                    stderr_log.unlink()
        # 已經開盤的週，NO_TRADING_DAYS 必須照舊報錯
        write(self.weekly, dict(data_date='2025-06-06', status='NO_TRADING_DAYS', error=None, upload=dict(status='NO_NEW_FILES')))
        self.assertEqual(self.execute()['weekly-market']['status'], 'log_error')

    def test_failed_preview_preflight_scorecard_and_delivery(self):
        write(self.logs / 'biaotai-preview.log',
              run('biaotai-preview', '2025-06-06 18:25:00', 3, 'ABORT: TWSE T86 日期不符'))
        write(self.vm / 'recording-preflight/latest.json', dict(started_at='2025-06-06 12:30:02',
              exit_code=1, status='COMMAND_FAILED'))
        write(self.root / 'ep11/weekly-scorecard-delivery.json',
              dict(status='BLOCKED', generated_at='2025-06-03 18:33:00'))
        for outcome in ('failed', 'unknown'):
            write(self.notify, self.notify.read_text() + '\n' +
                  json.dumps(dict(channel='telegram', outcome=outcome, at=NOW)))
            result = self.execute()
            for key in ['weekly-scorecard', 'recording-preflight', 'biaotai-preview', 'ops-notify']:
                self.assertEqual(result[key]['status'], 'log_error', key)

    def test_friday_episode_shifted_to_saturday(self):
        self.episodes['ep12'].update(air_date='2025-06-07', slot_type='fri')
        write(self.registry, dict(episodes=self.episodes))
        write(self.friday / 'published-calls.json', dict(episode='ep12', calls=[{}]))
        result = self.execute()
        for key in ['research-brief', 'card-ledger', 'published-calls', 'biaotai-preview',
                    'local-airing', 'postrecord']:
            self.assertEqual(result[key]['status'], 'ok', key)
            self.assertEqual(result[key]['latest'], '2025-06-07', key)
        before = self.execute('2025-06-06T21:00:00')
        self.assertEqual(before['research-brief']['expected'], '2025-06-04')
        self.assertEqual(before['card-ledger']['expected'], '2025-05-30')
        self.assertEqual(self.execute('2025-06-10T19:00:00')['registry-sync']['expected'], '2025-06-07')

    def test_holiday_does_not_require_closed_market_inputs(self):
        write(self.calendar, calendar_fixture(2025, '2025-06-06'))
        del self.episodes['ep12']
        write(self.registry, dict(episodes=self.episodes))
        report = self.execute()
        self.assertEqual(report['postclose']['expected'][:10], '2025-06-06')
        self.assertEqual(report['biaotai-preview']['expected'], '2025-05-30')
        self.assertEqual(report['research-brief']['expected'], '2025-06-04')
        self.assertEqual(report['local-airing']['expected'], '2025-06-04')

    def test_release_lock_contention_does_not_refresh_completion(self):
        busy = (run('release', '2025-06-09 00:54:30', 75, 'RELEASE_PRODUCER_BUSY') +
                run('release', '2025-06-09 00:59:30', 75, 'RELEASE_PRODUCER_BUSY'))
        for stamp, code, expected in [('2025-06-06 18:00:00', 0, 'stale'),
                                      (None, None, 'empty'),
                                      ('2025-06-09 00:50:00', 0, 'ok'),
                                      ('2025-06-09 00:50:00', 1, 'log_error')]:
            with self.subTest(stamp=stamp, code=code):
                write(self.release, (run('release', stamp, code, cards()) if stamp else '') + busy)
                report = self.execute()
                self.assertEqual(report['release']['status'], expected)
                self.assertEqual(report['lane-exits']['status'], expected)
                self.assertEqual(report['release']['latest'],
                                 stamp.replace(' ', 'T') + '+08:00' if stamp else None)

    def test_failed_release_preserves_previous_card_audit(self):
        write(self.release, self.release.read_text() + run('release', '2025-06-09 00:59:00', 1))
        report = self.execute()
        self.assertEqual(report['release']['status'], 'log_error')
        self.assertEqual(report['card-ledger']['status'], 'ok')

    def postclose_run(self, start, now, witness):
        write(self.logs / 'postclose.log', run('postclose', start))
        write(self.vm / 'postclose/latest.json',
              dict(started_at=start, status='COMMAND_COMPLETED', exit_code=0))
        write(self.witness, dict(updated_at=witness, status='DONE'))
        return self.execute(now)['postclose']

    def test_wednesday_success_then_read_only_retries(self):
        for hour in (16, 18):
            stamp = f'2025-06-04 {hour}:00:01'
            row = self.postclose_run(stamp, f'2025-06-04 {hour}:20:00', '2025-06-04 15:03:00')
            self.assertEqual(row['status'], 'ok')
            self.assertEqual(row['latest'][:19], stamp.replace(' ', 'T'))
        stale = self.postclose_run('2025-06-04 18:00:01', '2025-06-04 18:30:00', '2025-05-30 15:31:00')
        self.assertEqual(stale['status'], 'stale')

    def test_tuesday_preclose_leaves_friday_witness_unchanged(self):
        self.assertEqual(self.postclose_run('2025-06-10 18:30:01', '2025-06-10 19:00:00',
                                           '2025-06-06 15:40:00')['status'], 'ok')

    def test_thursday_preclose_leaves_wednesday_witness_unchanged(self):
        self.assertEqual(self.postclose_run('2025-06-05 18:30:01', '2025-06-05 19:00:00',
                                           '2025-06-04 15:10:00')['status'], 'ok')

    def test_closed_friday_has_no_feed_slot(self):
        write(self.calendar, calendar_fixture(2025, '2025-06-06'))
        del self.episodes['ep12']
        write(self.registry, dict(episodes=self.episodes))
        self.feed.unlink()
        write(self.feed.with_name('2025-06-04-wed.json'),
              dict(date='2025-06-04', status='DONE', preparation=dict(core_ready=True)))
        write(self.feed.parent / 'noops/2025-06-06.json', dict(date='2025-06-06', status='MARKET_CLOSED'))
        row = self.execute()['drive-feed']
        self.assertEqual(row['status'], 'ok')
        self.assertEqual(row['expected'][:10], '2025-06-04')

    def setup_dec2026_holiday(self, *extra_episodes):
        write(self.calendar.with_name('trading-calendar-2026-v1.0.1.json'),
              calendar_fixture(2026, '2026-12-25'))
        episodes = {
            'ep82': dict(air_date='2026-12-18', slot_type='fri', status='published'),
            'ep83': dict(air_date='2026-12-23', slot_type='wed', status='published'),
        }
        for ep, entry in extra_episodes:
            episodes[ep] = entry
        write(self.registry, dict(episodes=episodes))
        write(self.feed.with_name('2026-12-23-wed.json'),
              dict(date='2026-12-23', status='DONE', preparation=dict(core_ready=True)))
        write(self.index, dict(entries=[dict(cohort_kind='WEEKLY', selection_date='2026-12-18')]))
        write(self.root / 'ep82/biaotai-preview/generations/g200/biaotai-scan.json', '{"ok":true}')
        write(self.logs / 'biaotai-preview.log', run('biaotai-preview', '2026-12-18 18:25:00'))
        write(self.logs / 'postclose.log', run('postclose', '2026-12-24 18:30:00'))
        write(self.vm / 'postclose/latest.json',
              dict(started_at='2026-12-24 18:30:00', exit_code=0, status='COMMAND_COMPLETED'))
        write(self.witness, dict(updated_at='2026-12-23T15:10:00+08:00', status='DONE'))

    def test_closed_friday_registered_episode_drive_feed_slots(self):
        self.setup_dec2026_holiday(
            ('ep84', dict(air_date='2026-12-25', slot_type='fri', status='in_production')),
        )
        # Before the 15:35 + 10m grace expires, expect the previous Wednesday slot.
        before = self.execute('2026-12-25T15:44:59+08:00')['drive-feed']
        self.assertEqual(before['status'], 'ok')
        self.assertEqual(before['expected'], '2026-12-23T15:35:00+08:00')

        due_fri1 = self.execute('2026-12-25T15:45:00+08:00')['drive-feed']
        self.assertEqual(due_fri1['status'], 'stale')
        self.assertEqual(due_fri1['expected'], '2026-12-25T15:35:00+08:00')

        fri1 = self.feed.with_name('2026-12-25-fri-1.json')
        write(fri1, dict(date='2026-12-25', status='DONE', preparation=dict(core_ready=True)))
        before_fri2 = self.execute('2026-12-25T18:49:59+08:00')['drive-feed']
        self.assertEqual(before_fri2['status'], 'ok')
        self.assertEqual(before_fri2['latest'], '2026-12-25T15:35:00+08:00')

        due_fri2 = self.execute('2026-12-25T18:50:00+08:00')['drive-feed']
        self.assertEqual(due_fri2['status'], 'stale')
        self.assertEqual(due_fri2['expected'], '2026-12-25T18:40:00+08:00')

        fri2 = self.feed.with_name('2026-12-25-fri-2.json')
        write(fri2, dict(date='2026-12-25', status='DONE', preparation=dict(core_ready=True)))
        # The 17:20 fri-mainline receipt is intentionally ignored by feed().
        write(self.feed.with_name('2026-12-25-fri-mainline.json'),
              dict(date='2026-12-25', status='STOPPED', preparation=dict(core_ready=False)))
        ok_fri2 = self.execute('2026-12-25T21:30:00+08:00')['drive-feed']
        self.assertEqual(ok_fri2['status'], 'ok')
        self.assertEqual(ok_fri2['latest'], '2026-12-25T18:40:00+08:00')
        self.assertEqual(ok_fri2['expected'], '2026-12-25T18:40:00+08:00')

        write(fri2, dict(date='2026-12-25', status='STOPPED', preparation=dict(core_ready=True)))
        stopped = self.execute('2026-12-25T21:30:00+08:00')['drive-feed']
        self.assertEqual(stopped['status'], 'log_error')
        self.assertIn('放料未完成', stopped['detail'])

        write(fri2, dict(date='2026-12-25', status='DONE', preparation=dict(
            status='READY_PARTIAL', core_ready=False,
            core_gaps=['ep84/cowork/brief.research.json: missing producer brief'])))
        gap = self.execute('2026-12-25T21:30:00+08:00')['drive-feed']
        self.assertEqual(gap['status'], 'log_error')
        self.assertIn('EP84 研究重點沒產出', gap['detail'])

    def test_closed_friday_registered_episode_mainline_preview_postclose_and_sync(self):
        self.setup_dec2026_holiday(
            ('ep84', dict(air_date='2026-12-25', slot_type='fri', status='in_production')),
        )
        missing = self.execute('2026-12-25T21:30:00+08:00')
        self.assertEqual(missing['research-mainline']['status'], 'stale')
        self.assertEqual(missing['research-mainline']['expected'], '2026-12-25')
        self.assertEqual(missing['research-mainline']['latest'], '2026-12-18')
        self.assertEqual(missing['biaotai-preview']['status'], 'stale')
        self.assertEqual(missing['biaotai-preview']['expected'], '2026-12-25')
        self.assertEqual(missing['biaotai-preview']['latest'], '2026-12-18')
        self.assertEqual(missing['postclose']['status'], 'stale')
        self.assertEqual(missing['postclose']['expected'], '2026-12-25T18:00:00+08:00')

        write(self.index, dict(entries=[
            dict(cohort_kind='WEEKLY', selection_date='2026-12-18'),
            dict(cohort_kind='WEEKLY', selection_date='2026-12-25'),
        ]))
        write(self.root / 'ep84/biaotai-preview/generations/g201/biaotai-scan.json', '{"ok":true}')
        # Generation exists, but the preview lane log is still on 12/18 -> stale.
        lane_stale = self.execute('2026-12-25T21:30:00+08:00')['biaotai-preview']
        self.assertEqual(lane_stale['status'], 'stale')
        write(self.logs / 'biaotai-preview.log', run('biaotai-preview', '2026-12-25 18:25:00'))
        write(self.logs / 'postclose.log', run('postclose', '2026-12-25 18:00:00'))
        write(self.vm / 'postclose/latest.json',
              dict(started_at='2026-12-25 18:00:00', exit_code=0, status='COMMAND_COMPLETED'))
        write(self.witness, dict(updated_at='2026-12-25T15:35:00+08:00', status='DONE'))
        done = self.execute('2026-12-25T21:30:00+08:00')
        for key in ('research-mainline', 'biaotai-preview', 'postclose'):
            self.assertEqual(done[key]['status'], 'ok', key)
            self.assertEqual(done[key]['latest'][:10], '2026-12-25', key)

        # registry-sync follows POST without skipping consecutive closed Thu/Fri.
        write(self.calendar.with_name('trading-calendar-2027-v1.0.0.json'),
              calendar_fixture(2027, '2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05'))
        write(self.registry, dict(episodes={
            'ep93': dict(air_date='2027-01-29', slot_type='fri', status='published'),
            'ep94': dict(air_date='2027-02-03', slot_type='wed', status='in_production'),
        }))
        sync = self.execute('2027-02-05T21:30:00+08:00')['registry-sync']
        self.assertEqual(sync['expected'], '2027-02-03')
        self.assertEqual(sync['status'], 'stale')

    def populate_complete_show(self, ep, air_date, slot_type, *, scorecard=False):
        write(self.root / ep / 'cowork/brief.research.json', dict(episode=ep))
        write(self.root / ep / 'transcript-receipt.json', dict(episode=ep))
        for name in (f'{ep}-逐字稿.md', 'published-asr.srt', 'shorts-candidates.json'):
            write(self.root / ep / name, '[]')
        if slot_type == 'fri':
            write(self.root / ep / 'published-calls.json', dict(episode=ep, calls=[{}]))
            write(self.root / ep / 'biaotai-preview/generations/g200/biaotai-scan.json', '{"ok":true}')
            return {'episode': ep, 'ledger': {'status': 'VERIFIED'}}
        if slot_type == 'wed' and scorecard:
            tuesday = (date.fromisoformat(air_date) - timedelta(days=1)).isoformat()
            card_end = tuesday if not isinstance(scorecard, str) else scorecard
            write(self.root / ep / 'weekly-scorecard-delivery.json',
                  dict(status='CARD_READY', generated_at=f'{tuesday}T18:31:00+08:00', episode=ep,
                       window=dict(nominal_tuesday=tuesday, end=card_end)))
            write(self.root / ep / f'每週對帳單/{ep.upper()}-每週對帳單-{card_end}.jpg', 'image')
        return None

    def write_release_audit(self, stamp, *card_rows):
        body = json.dumps({'card_audit': {'results': list(card_rows)}}, indent=2)
        write(self.release, run('release', stamp, body=body))

    def test_closed_day_morning_postclose_witness(self):
        self.setup_dec2026_holiday(
            ('ep84', dict(air_date='2026-12-25', slot_type='fri', status='in_production')),
        )
        write(self.logs / 'postclose.log', run('postclose', '2026-12-25 18:00:00'))
        write(self.vm / 'postclose/latest.json',
              dict(started_at='2026-12-25 18:00:00', exit_code=0, status='COMMAND_COMPLETED'))
        write(self.witness, dict(updated_at='2026-12-25T10:05:00+08:00',
                                 status='RECORDING_DATA_READY_RELEASE_BLOCKED'))
        for now in ('2026-12-25T21:30:00+08:00', '2026-12-27T12:00:00+08:00'):
            row = self.execute(now)['postclose']
            self.assertEqual(row['status'], 'ok', now)
            self.assertEqual(row['latest'][:10], '2026-12-25', now)

        # Previous episode's witness stays stale.
        write(self.witness, dict(updated_at='2026-12-23T15:10:00+08:00', status='DONE'))
        self.assertEqual(self.execute('2026-12-25T21:30:00+08:00')['postclose']['status'], 'stale')

        # Without calendar, fall back to the normal 15:30 threshold (do not treat as closed).
        write(self.witness, dict(updated_at='2026-12-25T10:05:00+08:00', status='DONE'))
        self.calendar.with_name('trading-calendar-2026-v1.0.1.json').unlink()
        self.assertEqual(self.execute('2026-12-25T21:30:00+08:00')['postclose']['status'], 'stale')

        # Closed Wednesday also allows morning witness.
        write(self.calendar.with_name('trading-calendar-2027-v1.0.0.json'),
              calendar_fixture(2027, '2027-06-09'))
        write(self.logs / 'postclose.log', run('postclose', '2027-06-09 18:00:00'))
        write(self.vm / 'postclose/latest.json',
              dict(started_at='2027-06-09 18:00:00', exit_code=0, status='COMMAND_COMPLETED'))
        write(self.witness, dict(updated_at='2027-06-09T10:05:00+08:00',
                                 status='RECORDING_DATA_READY_RELEASE_BLOCKED'))
        self.assertEqual(self.execute('2027-06-09T21:30:00+08:00')['postclose']['status'], 'ok')
        write(self.witness, dict(updated_at='2027-06-04T15:35:00+08:00', status='DONE'))
        self.assertEqual(self.execute('2027-06-09T21:30:00+08:00')['postclose']['status'], 'stale')

    def test_cancelled_episodes_ignored_across_all_items(self):
        eight = ('drive-feed', 'research-mainline', 'biaotai-preview',
                 'local-airing', 'postrecord', 'registry-sync', 'research-brief', 'weekly-scorecard')
        nine = eight + ('card-ledger',)

        with self.subTest(case='closed-friday-12-25'):
            self.setup_dec2026_holiday(
                ('ep84', dict(air_date='2026-12-25', slot_type='fri', status='cancelled')),
            )
            self.populate_complete_show('ep82', '2026-12-18', 'fri')
            self.populate_complete_show('ep83', '2026-12-23', 'wed', scorecard=True)
            write(self.feed.with_name('2026-12-25-fri-2.json'),
                  dict(date='2026-12-25', status='STOPPED', preparation=dict(core_ready=False)))
            for stamp in ('2026-12-25 21:20:00', '2026-12-28 09:50:00'):
                # Real audit-app-card-ledgers only audits [active - 1, active], so ep82 is omitted.
                self.write_release_audit(stamp)
                now = stamp.replace(' ', 'T') + '+08:00'
                report = self.execute(now)
                for key in eight:
                    self.assertEqual(report[key]['status'], 'ok', (key, now, report[key]))
                # 稽核只列目前和前一集，所以沒有證據就不亮綠燈。
                self.assertEqual(report['card-ledger']['status'], 'empty', (now, report['card-ledger']))
                self.assertEqual(report['card-ledger']['expected'], '2026-12-18', now)

        with self.subTest(case='lunar-new-year-all-cancelled'):
            holidays = ('2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05',
                        '2027-02-08', '2027-02-09', '2027-02-10')
            write(self.calendar.with_name('trading-calendar-2027-v1.0.0.json'),
                  calendar_fixture(2027, *holidays))
            write(self.registry, dict(episodes={
                'ep92': dict(air_date='2027-01-27', slot_type='wed', status='published'),
                'ep93': dict(air_date='2027-01-29', slot_type='fri', status='published'),
                'ep94': dict(air_date='2027-02-03', slot_type='wed', status='cancelled'),
                'ep95': dict(air_date='2027-02-05', slot_type='fri', status='cancelled'),
                'ep96': dict(air_date='2027-02-10', slot_type='wed', status='cancelled'),
            }))
            self.populate_complete_show('ep92', '2027-01-27', 'wed', scorecard=True)
            self.populate_complete_show('ep93', '2027-01-29', 'fri')
            write(self.feed.with_name('2027-01-29-fri-2.json'),
                  dict(date='2027-01-29', status='DONE', preparation=dict(core_ready=True)))
            write(self.index, dict(entries=[dict(cohort_kind='WEEKLY', selection_date='2027-01-29')]))
            write(self.logs / 'biaotai-preview.log', run('biaotai-preview', '2027-01-29 18:25:00'))
            for stamp in ('2027-02-04 20:50:00', '2027-02-05 21:20:00', '2027-02-11 20:50:00'):
                # Real audit-app-card-ledgers produces no rows once ep94-ep96 are cancelled.
                self.write_release_audit(stamp)
                now = stamp.replace(' ', 'T') + '+08:00'
                report = self.execute(now)
                for key in eight:
                    self.assertEqual(report[key]['status'], 'ok', (key, now, report[key]))
                # 稽核只列目前和前一集，所以沒有證據就不亮綠燈。
                self.assertEqual(report['card-ledger']['status'], 'empty', (now, report['card-ledger']))
                self.assertEqual(report['card-ledger']['expected'], '2027-01-29', now)

        with self.subTest(case='closed-wednesday-open-tuesday-cancelled'):
            write(self.calendar.with_name('trading-calendar-2027-v1.0.0.json'),
                  calendar_fixture(2027, '2027-06-09'))
            write(self.registry, dict(episodes={
                'ep129': dict(air_date='2027-06-02', slot_type='wed', status='published'),
                'ep130': dict(air_date='2027-06-04', slot_type='fri', status='published'),
                'ep131': dict(air_date='2027-06-09', slot_type='wed', status='cancelled'),
            }))
            self.populate_complete_show('ep129', '2027-06-02', 'wed', scorecard=True)
            card = self.populate_complete_show('ep130', '2027-06-04', 'fri')
            write(self.feed.with_name('2027-06-04-fri-2.json'),
                  dict(date='2027-06-04', status='DONE', preparation=dict(core_ready=True)))
            write(self.index, dict(entries=[dict(cohort_kind='WEEKLY', selection_date='2027-06-04')]))
            write(self.logs / 'biaotai-preview.log', run('biaotai-preview', '2027-06-04 18:25:00'))
            for stamp in ('2027-06-08 20:50:00', '2027-06-09 21:20:00'):
                self.write_release_audit(stamp, card)
                now = stamp.replace(' ', 'T') + '+08:00'
                report = self.execute(now)
                for key in nine:
                    self.assertEqual(report[key]['status'], 'ok', (key, now, report[key]))
                self.assertEqual(report['weekly-scorecard']['expected'], '2027-06-01', now)

        with self.subTest(case='open-friday-cancelled'):
            write(self.calendar, calendar_fixture(2025))
            write(self.registry, dict(episodes={
                'ep10': dict(air_date='2025-05-30', slot_type='fri', status='published'),
                'ep11': dict(air_date='2025-06-04', slot_type='wed', status='published'),
                'ep12': dict(air_date='2025-06-06', slot_type='fri', status='cancelled'),
            }))
            # Clear 2027 files from prior subtests so NOW (2025-06-09) reads cleanly.
            for p in list((self.state / 'drive-feed/state').glob('202[67]-*.json')):
                p.unlink()
            self.populate_complete_show('ep10', '2025-05-30', 'fri')
            self.populate_complete_show('ep11', '2025-06-04', 'wed', scorecard=True)
            write(self.feed.with_name('2025-06-04-wed.json'),
                  dict(date='2025-06-04', status='DONE', preparation=dict(core_ready=True)))
            write(self.feed.with_name('2025-06-06-fri-2.json'),
                  dict(date='2025-06-06', status='STOPPED', preparation=dict(core_ready=False)))
            write(self.index, dict(entries=[dict(cohort_kind='WEEKLY', selection_date='2025-05-30')]))
            write(self.logs / 'biaotai-preview.log', run('biaotai-preview', '2025-05-30 18:25:00'))
            # Real audit-app-card-ledgers only audits [active - 1, active], so ep10 is omitted.
            self.write_release_audit('2025-06-09 00:55:00')
            report = self.execute(NOW)
            for key in eight:
                self.assertEqual(report[key]['status'], 'ok', (key, report[key]))
            # 稽核只列目前和前一集，所以沒有證據就不亮綠燈。
            self.assertEqual(report['card-ledger']['status'], 'empty', report['card-ledger'])
            self.assertEqual(report['card-ledger']['expected'], '2025-05-30')

    def test_same_slot_multiple_episodes_keeps_live_same_day_show(self):
        write(self.calendar.with_name('trading-calendar-2026-v1.0.1.json'),
              calendar_fixture(2026))
        write(self.feed.with_name('2026-09-30-wed.json'),
              dict(date='2026-09-30', status='DONE', preparation=dict(core_ready=True)))
        write(self.feed.with_name('2026-10-02-fri-1.json'),
              dict(date='2026-10-02', status='STOPPED', preparation=dict(core_ready=False)))
        write(self.feed.with_name('2026-10-02-fri-2.json'),
              dict(date='2026-10-02', status='STOPPED', preparation=dict(core_ready=False)))
        write(self.index, dict(entries=[dict(cohort_kind='WEEKLY', selection_date='2026-09-25')]))
        write(self.root / 'ep58/biaotai-preview/generations/g158/biaotai-scan.json', '{"ok":true}')
        write(self.logs / 'biaotai-preview.log', run('biaotai-preview', '2026-09-25 18:25:00'))
        base = {
            'ep58': dict(air_date='2026-09-25', slot_type='fri', status='published'),
            'ep59': dict(air_date='2026-09-30', slot_type='wed', status='published'),
        }
        now = '2026-10-02T21:00:00+08:00'
        active_cases = [
            ('live-extra-shifted', {
                'ep60': dict(air_date='2026-10-02', slot_type='fri', status='in_production'),
                'ep61': dict(air_date='2026-10-03', slot_type='fri', status='in_production'),
            }),
            ('cancelled-extra-shifted', {
                'ep60': dict(air_date='2026-10-02', slot_type='fri', status='in_production'),
                'ep61': dict(air_date='2026-10-03', slot_type='fri', status='cancelled'),
            }),
            ('same-day-cancelled-first', {
                'ep60': dict(air_date='2026-10-02', slot_type='fri', status='cancelled'),
                'ep61': dict(air_date='2026-10-02', slot_type='fri', status='in_production'),
            }),
            ('same-day-cancelled-second', {
                'ep60': dict(air_date='2026-10-02', slot_type='fri', status='in_production'),
                'ep61': dict(air_date='2026-10-02', slot_type='fri', status='cancelled'),
            }),
        ]
        for label, extra in active_cases:
            with self.subTest(case=label):
                write(self.registry, dict(episodes={**base, **extra}))
                report = self.execute(now)
                self.assertEqual(report['drive-feed']['status'], 'log_error', label)
                self.assertEqual(report['drive-feed']['expected'], '2026-10-02T18:40:00+08:00', label)
                self.assertEqual(report['research-mainline']['status'], 'stale', label)
                self.assertEqual(report['research-mainline']['expected'], '2026-10-02', label)

        cancelled_cases = [
            ('both-cancelled-same-day', {
                'ep60': dict(air_date='2026-10-02', slot_type='fri', status='cancelled'),
                'ep61': dict(air_date='2026-10-02', slot_type='fri', status='cancelled'),
            }),
            ('both-cancelled-shifted', {
                'ep60': dict(air_date='2026-10-02', slot_type='fri', status='cancelled'),
                'ep61': dict(air_date='2026-10-03', slot_type='fri', status='cancelled'),
            }),
        ]
        for label, extra in cancelled_cases:
            with self.subTest(case=label):
                write(self.registry, dict(episodes={**base, **extra}))
                report = self.execute(now)
                self.assertEqual(report['drive-feed']['status'], 'ok', label)
                self.assertEqual(report['drive-feed']['expected'], '2026-09-30T15:35:00+08:00', label)
                self.assertEqual(report['research-mainline']['status'], 'ok', label)
                self.assertEqual(report['research-mainline']['expected'], '2026-09-25', label)
                self.assertEqual(report['biaotai-preview']['status'], 'ok', label)
                self.assertEqual(report['biaotai-preview']['expected'], '2026-09-25', label)

    def test_closed_tuesday_with_active_wednesday_checks_scorecard_with_receipt_end(self):
        write(self.calendar.with_name('trading-calendar-2027-v1.0.0.json'),
              calendar_fixture(2027, '2027-04-05', '2027-04-06'))
        write(self.registry, dict(episodes={
            'ep111': dict(air_date='2027-03-31', slot_type='wed', status='published'),
            'ep113': dict(air_date='2027-04-07', slot_type='wed', status='in_production'),
        }))
        self.populate_complete_show('ep111', '2027-03-31', 'wed', scorecard=True)
        # 未補 04-06 收據與 04-02 JPG 前，應期待 2027-04-06 而非跳回 03-30。
        missing_card = self.execute('2027-04-06T20:00:00+08:00')['weekly-scorecard']
        self.assertEqual(missing_card['expected'], '2027-04-06')
        self.assertNotEqual(missing_card['status'], 'ok')
        # 補齊 04-06 收據（window.end=2027-04-02）與 04-02 JPG 後正常。
        self.populate_complete_show('ep113', '2027-04-07', 'wed', scorecard='2027-04-02')
        for now in ('2027-04-06T20:00:00+08:00', '2027-04-07T10:00:00+08:00'):
            card = self.execute(now)['weekly-scorecard']
            self.assertEqual(card['status'], 'ok', now)
            self.assertEqual(card['expected'], '2027-04-06', now)

    def test_no_trading_week_scorecard_is_ok_without_jpg(self):
        write(self.calendar.with_name('trading-calendar-2027-v1.0.0.json'),
              calendar_fixture(2027, '2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05',
                               '2027-02-08', '2027-02-09', '2027-02-10'))
        write(self.registry, dict(episodes={
            'ep93': dict(air_date='2027-02-03', slot_type='wed', status='published'),
            'ep95': dict(air_date='2027-02-10', slot_type='wed', status='in_production'),
        }))
        write(self.root / 'ep95/weekly-scorecard-delivery.json', dict(
            status='NO_TRADING_WEEK',
            episode='ep95',
            generated_at='2027-02-09T18:31:00+08:00',
            window=dict(nominal_tuesday='2027-02-09', week_start='2027-02-01', end='2027-02-01'),
        ))
        card = self.execute('2027-02-09T20:00:00+08:00')['weekly-scorecard']
        self.assertEqual(card['expected'], '2027-02-09')
        self.assertEqual(card['status'], 'ok')

    def test_open_friday_shifted_to_saturday_skips_feed_mainline_preview_and_wed_shift_keeps_scorecard(self):
        # ep44 scenario: open Friday 2026-08-07 shifted to Saturday 2026-08-08.
        write(self.calendar.with_name('trading-calendar-2026-v1.0.1.json'),
              calendar_fixture(2026))
        write(self.registry, dict(episodes={
            'ep42': dict(air_date='2026-07-31', slot_type='fri', status='published'),
            'ep43': dict(air_date='2026-08-05', slot_type='wed', status='published'),
            'ep44': dict(air_date='2026-08-08', slot_type='fri', status='in_production'),
        }))
        write(self.feed.with_name('2026-08-05-wed.json'),
              dict(date='2026-08-05', status='DONE', preparation=dict(core_ready=True)))
        write(self.index, dict(entries=[dict(cohort_kind='WEEKLY', selection_date='2026-07-31')]))
        write(self.root / 'ep42/biaotai-preview/generations/g142/biaotai-scan.json', '{"ok":true}')
        write(self.logs / 'biaotai-preview.log', run('biaotai-preview', '2026-07-31 18:25:00'))
        for now in ('2026-08-07T21:30:00+08:00', '2026-08-08T21:30:00+08:00'):
            report = self.execute(now)
            self.assertEqual(report['drive-feed']['status'], 'ok', now)
            self.assertEqual(report['drive-feed']['expected'], '2026-08-05T15:35:00+08:00', now)
            self.assertEqual(report['research-mainline']['status'], 'ok', now)
            self.assertEqual(report['research-mainline']['expected'], '2026-07-31', now)
            self.assertEqual(report['biaotai-preview']['status'], 'ok', now)
            self.assertEqual(report['biaotai-preview']['expected'], '2026-07-31', now)

        # Wednesday shift exception: weekly-scorecard is still required on Tuesday.
        write(self.calendar, calendar_fixture(2025))
        self.episodes['ep13'].update(air_date='2025-06-12', slot_type='wed', status='in_production')
        write(self.registry, dict(episodes=self.episodes))
        card = self.execute('2025-06-10T20:00:00')['weekly-scorecard']
        self.assertEqual(card['expected'], '2025-06-10')
        self.assertEqual(card['status'], 'empty')

    def test_closed_friday_unregistered_or_cancelled_skips_feed_mainline_preview(self):
        cases = [
            ('unregistered', ()),
            ('cancelled', (('ep84', dict(air_date='2026-12-25', slot_type='fri', status='cancelled')),)),
        ]
        for label, extra in cases:
            with self.subTest(case=label):
                self.setup_dec2026_holiday(*extra)
                # Leave a failed holiday receipt; it must not trip alerts when no active show exists.
                write(self.feed.with_name('2026-12-25-fri-2.json'),
                      dict(date='2026-12-25', status='STOPPED', preparation=dict(core_ready=False)))
                report = self.execute('2026-12-25T21:30:00+08:00')
                self.assertEqual(report['drive-feed']['status'], 'ok')
                self.assertEqual(report['drive-feed']['expected'], '2026-12-23T15:35:00+08:00')
                self.assertEqual(report['research-mainline']['status'], 'ok')
                self.assertEqual(report['research-mainline']['expected'], '2026-12-18')
                self.assertEqual(report['biaotai-preview']['status'], 'ok')
                self.assertEqual(report['biaotai-preview']['expected'], '2026-12-18')

    def test_consecutive_lunar_new_year_holidays_postclose_still_alerts(self):
        holidays = ('2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05',
                    '2027-02-08', '2027-02-09', '2027-02-10')
        write(self.calendar.with_name('trading-calendar-2027-v1.0.0.json'),
              calendar_fixture(2027, *holidays))
        write(self.registry, dict(episodes={
            'ep93': dict(air_date='2027-01-29', slot_type='fri', status='published'),
        }))
        write(self.feed.with_name('2027-01-29-fri-2.json'),
              dict(date='2027-01-29', status='DONE', preparation=dict(core_ready=True)))
        write(self.index, dict(entries=[dict(cohort_kind='WEEKLY', selection_date='2027-01-29')]))
        write(self.root / 'ep93/biaotai-preview/generations/g300/biaotai-scan.json', '{"ok":true}')
        write(self.logs / 'biaotai-preview.log', run('biaotai-preview', '2027-01-29 18:25:00'))
        write(self.logs / 'postclose.log', run('postclose', '2027-01-29 18:00:00'))
        write(self.vm / 'postclose/latest.json',
              dict(started_at='2027-01-29 18:00:00', exit_code=0, status='COMMAND_COMPLETED'))
        write(self.witness, dict(updated_at='2027-01-29T15:35:00+08:00', status='DONE'))

        mid = self.execute('2027-02-05T21:30:00+08:00')
        self.assertEqual(mid['postclose']['status'], 'stale')
        self.assertEqual(mid['postclose']['expected'], '2027-02-05T18:00:00+08:00')
        for key in ('drive-feed', 'research-mainline', 'biaotai-preview'):
            self.assertEqual(mid[key]['status'], 'ok', key)
            self.assertEqual(mid[key]['expected'][:10], '2027-01-29', key)
        self.assertEqual(mid['blocked-data-mirror']['expected'], '2027-02-01')
        self.assertEqual(mid['weekly-market']['expected'], '2027-02-01')

        end = self.execute('2027-02-10T21:30:00+08:00')
        self.assertEqual(end['postclose']['status'], 'stale')
        self.assertEqual(end['postclose']['expected'], '2027-02-10T18:00:00+08:00')

    def test_closed_friday_shifted_to_saturday_preview_no_false_alarm(self):
        self.setup_dec2026_holiday(
            ('ep84', dict(air_date='2026-12-26', slot_type='fri', status='in_production')),
        )
        for now in ('2026-12-25T21:30:00+08:00', '2026-12-26T21:30:00+08:00'):
            preview = self.execute(now)['biaotai-preview']
            self.assertEqual(preview['status'], 'ok', now)
            self.assertEqual(preview['expected'], '2026-12-18', now)
            self.assertEqual(preview['latest'], '2026-12-18', now)

    def test_cross_year_jan1_registered_and_missing_calendar(self):
        write(self.calendar.with_name('trading-calendar-2026-v1.0.1.json'),
              calendar_fixture(2026, '2026-12-25'))
        cal_2027 = self.calendar.with_name('trading-calendar-2027-v1.0.0.json')
        write(cal_2027, calendar_fixture(2027, '2027-01-01'))
        write(self.registry, dict(episodes={
            'ep84': dict(air_date='2026-12-25', slot_type='fri', status='published'),
            'ep85': dict(air_date='2026-12-30', slot_type='wed', status='published'),
            'ep86': dict(air_date='2027-01-01', slot_type='fri', status='in_production'),
        }))
        write(self.feed.with_name('2026-12-30-wed.json'),
              dict(date='2026-12-30', status='DONE', preparation=dict(core_ready=True)))
        write(self.index, dict(entries=[dict(cohort_kind='WEEKLY', selection_date='2026-12-25')]))
        write(self.root / 'ep84/biaotai-preview/generations/g210/biaotai-scan.json', '{"ok":true}')
        write(self.logs / 'biaotai-preview.log', run('biaotai-preview', '2026-12-25 18:25:00'))
        write(self.logs / 'postclose.log', run('postclose', '2026-12-31 18:30:00'))
        write(self.vm / 'postclose/latest.json',
              dict(started_at='2026-12-31 18:30:00', exit_code=0, status='COMMAND_COMPLETED'))
        write(self.witness, dict(updated_at='2026-12-30T15:10:00+08:00', status='DONE'))

        report = self.execute('2027-01-01T21:30:00+08:00')
        for key in ('drive-feed', 'research-mainline', 'biaotai-preview', 'postclose'):
            self.assertEqual(report[key]['status'], 'stale', key)
            self.assertEqual(report[key]['expected'][:10], '2027-01-01', key)
        self.assertEqual(report['blocked-data-mirror']['expected'], '2026-12-31')
        self.assertEqual(report['weekly-market']['expected'], '2026-12-31')

        cal_2027.unlink()
        missing = self.execute('2027-01-01T21:30:00+08:00')
        for key in ('drive-feed', 'research-mainline', 'biaotai-preview'):
            self.assertEqual(missing[key]['status'], 'empty', key)
            self.assertIsNone(missing[key]['expected'], key)
            self.assertIn('缺交易日曆 2027', missing[key]['detail'], key)

    def test_closed_wednesday_registered_and_unregistered_drive_feed(self):
        write(self.calendar.with_name('trading-calendar-2027-v1.0.0.json'),
              calendar_fixture(2027, '2027-02-10'))
        write(self.feed.with_name('2027-02-05-fri-2.json'),
              dict(date='2027-02-05', status='DONE', preparation=dict(core_ready=True)))
        write(self.registry, dict(episodes={
            'ep94': dict(air_date='2027-02-05', slot_type='fri', status='published'),
            'ep95': dict(air_date='2027-02-10', slot_type='wed', status='in_production'),
        }))
        registered = self.execute('2027-02-10T16:00:00+08:00')['drive-feed']
        self.assertEqual(registered['status'], 'stale')
        self.assertEqual(registered['expected'], '2027-02-10T15:35:00+08:00')

        write(self.registry, dict(episodes={
            'ep94': dict(air_date='2027-02-05', slot_type='fri', status='published'),
        }))
        unregistered = self.execute('2027-02-10T16:00:00+08:00')['drive-feed']
        self.assertEqual(unregistered['status'], 'ok')
        self.assertEqual(unregistered['expected'], '2027-02-05T18:40:00+08:00')

    def test_closed_wednesday_without_episode_keeps_previous_scorecard(self):
        write(self.calendar, calendar_fixture(2025, '2025-06-11'))
        del self.episodes['ep13']
        write(self.registry, dict(episodes=self.episodes))
        self.assertEqual(self.execute('2025-06-10T20:00:00')['weekly-scorecard']['status'], 'ok')

    def test_python39_syntax(self):
        ast.parse(SCRIPT.read_text(encoding='utf-8'), feature_version=(3, 9))

    def test_v4_schedule_starts_2027_and_skips_2026_12_25(self):
        write(self.calendar.with_name('trading-calendar-2026-v1.0.1.json'),
              calendar_fixture(2026, '2026-12-25'))
        write(self.calendar.with_name('trading-calendar-2027-v1.0.0.json'),
              calendar_fixture(2027, '2027-01-01'))
        write(self.index, dict(
            active_policy_ref=dict(path='data/strategy-evaluation/research-mainline-shadow-policy-v4.json',
                                   version='research-mainline-shadow-v4'),
            entries=[dict(cohort_kind='WEEKLY', selection_date='2026-12-18')],
        ))
        write(self.logs / 'mainline-weekly.log', run('mainline-weekly', '2026-12-18 18:30:00'))
        write(self.vm / 'mainline-weekly/latest.json',
              dict(started_at='2026-12-18 18:30:00', exit_code=0, status='COMMAND_COMPLETED'))
        dec26 = self.execute('2026-12-26T10:00:00+08:00')
        self.assertEqual(dec26['mainline-weekly']['expected'], '2026-12-18T18:30:00+08:00')
        self.assertEqual(dec26['mainline-weekly']['status'], 'ok')
        jan01 = self.execute('2027-01-01T21:25:00+08:00')
        self.assertEqual(jan01['mainline-weekly']['expected'], '2027-01-01T21:10:00+08:00')

    def test_invalid_clock_is_a_checker_error(self):
        result = subprocess.run([sys.executable, '-I', '-B', str(self.script), '--now', 'bad'],
                                capture_output=True, timeout=10)
        self.assertNotEqual(result.returncode, 0)
        self.assertTrue(result.stderr)
        self.assertFalse(result.stdout)

    def _install_real_2026_2027_calendars(self):
        src_dir = Path(__file__).resolve().parents[1] / 'app-tools/twse-fetch'
        dst_dir = self.root / 'app-tools/twse-fetch'
        dst_dir.mkdir(parents=True, exist_ok=True)
        for name in ('trading-calendar-2026-v1.0.1.json', 'trading-calendar-2027-v1.0.0.json'):
            shutil.copyfile(src_dir / name, dst_dir / name)

    def _write_groups_pair(self, ep, day_str, *, base_date=None, write_json=True, write_md=True, md_ep=None, json_content=None, md_content='## 假族群甲\n9999 假股甲\n'):
        self.groups.mkdir(parents=True, exist_ok=True)
        if write_json:
            payload = json_content if json_content is not None else json.dumps(
                {'基準日': base_date or day_str, 'groups': [{'name': '假族群甲', 'stocks': ['9999 假股甲']}]},
                ensure_ascii=False,
            )
            (self.groups / f'族群名單-EP{ep}-{day_str}.json').write_text(payload, encoding='utf-8')
        if write_md:
            (self.groups / f'族群名單-EP{md_ep or ep}-{day_str}.md').write_text(md_content, encoding='utf-8')

    def _write_grades(self, lines):
        self.groups.mkdir(parents=True, exist_ok=True)
        body = '\n'.join(line if isinstance(line, str) else json.dumps(line, ensure_ascii=False) for line in lines)
        (self.groups / 'grades.jsonl').write_text(body + ('\n' if body else ''), encoding='utf-8')

    def test_weekly_groups_f1_to_f16_and_f20_to_f25(self):
        self._install_real_2026_2027_calendars()
        # F1, F2, F15, F16: 2026-12-31 manual list satisfies 12/31..1/8 before 18:50; grade not due before 2027-01-08
        self._write_groups_pair(86, '2026-12-31')
        for now in ('2026-12-31T19:30:00+08:00', '2027-01-01T20:00:00+08:00',
                    '2027-01-08T17:00:00+08:00', '2027-01-08T18:49:00+08:00'):
            with self.subTest(now=now):
                items = self.execute(now)
                self.assertEqual(items['weekly-groups']['status'], 'ok')
                self.assertEqual(items['weekly-groups']['expected'], '2026-12-31')
                self.assertEqual(items['weekly-groups-grade']['status'], 'ok')
                self.assertIsNone(items['weekly-groups-grade']['expected'])

        # F3: 2027-01-08 18:50 without this week's file -> stale (prior 12/31 exists)
        items = self.execute('2027-01-08T18:50:00+08:00')
        self.assertEqual(items['weekly-groups']['expected'], '2027-01-08')
        self.assertEqual(items['weekly-groups']['status'], 'stale')
        # F10: 19:19 grade still not due on 2027-01-08
        items_1919 = self.execute('2027-01-08T19:19:00+08:00')
        self.assertEqual(items_1919['weekly-groups-grade']['status'], 'ok')
        self.assertIsNone(items_1919['weekly-groups-grade']['expected'])

        # F4: 18:50 complete JSON + MD -> ok; F25: read-only groups dir
        self._write_groups_pair(88, '2027-01-08')
        before_groups = inventory(self.groups)
        items = self.execute('2027-01-08T18:50:00+08:00')
        self.assertEqual(inventory(self.groups), before_groups)
        self.assertEqual(items['weekly-groups']['status'], 'ok')
        self.assertEqual(items['weekly-groups']['latest'], '2027-01-08')

        # F11: 19:20 without grades.jsonl -> empty
        items = self.execute('2027-01-08T19:20:00+08:00')
        self.assertEqual(items['weekly-groups-grade']['status'], 'empty')
        self.assertEqual(items['weekly-groups-grade']['expected'], '2027-01-08')

        # F12 & F14: matching row in middle of historical lines -> ok
        self._write_grades([
            {'結算日': '2026-12-31', 'group': '假族群甲', 'code': '9999'},
            {'結算日': '2027-01-08', 'group': '假族群甲', 'code': '9999'},
            '{not-json',
        ])
        items = self.execute('2027-01-08T19:20:00+08:00')
        self.assertEqual(items['weekly-groups-grade']['status'], 'ok')
        self.assertEqual(items['weekly-groups-grade']['latest'], '2027-01-08')
        # F22: no group name / stock code / stock name leaked into detail
        for key in ('weekly-groups', 'weekly-groups-grade'):
            self.assertNotIn('假族群甲', items[key]['detail'])
            self.assertNotIn('假股甲', items[key]['detail'])
            self.assertNotIn('9999', items[key]['detail'])

        # F13: stale, future-only, and wrong-field (基準日 instead of 結算日)
        for label, rows, expected_status in [
            ('stale', [{'結算日': '2026-12-31'}], 'stale'),
            ('future', [{'結算日': '2027-01-15'}], 'empty'),
            ('base-only', [{'基準日': '2027-01-08'}], 'empty'),
            ('utc-iso-ts', [{'結算日': '2027-01-07T16:30:00Z'}], 'empty'),
        ]:
            with self.subTest(grade=label):
                self._write_grades(rows)
                items = self.execute('2027-01-08T19:20:00+08:00')
                self.assertEqual(items['weekly-groups-grade']['status'], expected_status)

        # F5, F6, F7, F8, F9: missing pair, empty files, corrupt json, wrong 基準日, mismatched EP
        bad_cases = [
            ('json-only', lambda: self._write_groups_pair(88, '2027-01-08', write_md=False), ('empty', 'stale')),
            ('md-only', lambda: self._write_groups_pair(88, '2027-01-08', write_json=False), ('empty', 'stale')),
            ('empty-json', lambda: self._write_groups_pair(88, '2027-01-08', json_content=''), ('empty', 'stale')),
            ('empty-md', lambda: self._write_groups_pair(88, '2027-01-08', md_content=''), ('empty', 'stale')),
            ('corrupt-json', lambda: self._write_groups_pair(88, '2027-01-08', json_content='{'), ('empty', 'stale')),
            ('array-json', lambda: self._write_groups_pair(88, '2027-01-08', json_content='[]'), ('empty', 'stale')),
            ('missing-base', lambda: self._write_groups_pair(88, '2027-01-08', json_content='{"groups":[]}'), ('empty', 'stale')),
            ('utc-iso-base', lambda: self._write_groups_pair(88, '2027-01-08', base_date='2027-01-07T16:30:00Z'), ('empty', 'stale')),
            ('stale-base', lambda: self._write_groups_pair(88, '2027-01-08', base_date='2026-12-31'), ('stale',)),
            ('ep-mismatch', lambda: self._write_groups_pair(88, '2027-01-08', md_ep=87), ('empty', 'stale')),
        ]
        for label, build, allowed in bad_cases:
            with self.subTest(case=label):
                shutil.rmtree(self.groups)
                self._write_groups_pair(86, '2026-12-31')
                build()
                items = self.execute('2027-01-08T18:50:00+08:00')
                self.assertIn(items['weekly-groups']['status'], allowed, items['weekly-groups'])

        # F24: new grid failures do NOT alter lane-exits
        shutil.rmtree(self.groups)
        self._write_groups_pair(86, '2026-12-31')
        base_items = self.execute('2027-01-08T19:20:00+08:00')
        self.assertNotEqual(base_items['weekly-groups']['status'], 'ok')
        self.assertNotEqual(base_items['weekly-groups-grade']['status'], 'ok')
        self.assertNotIn('weekly-groups', base_items['lane-exits']['detail'])

        # F20: missing 2027 calendar on cross-year Thursday 2026-12-31
        (self.root / 'app-tools/twse-fetch/trading-calendar-2027-v1.0.0.json').unlink()
        items = self.execute('2026-12-31T20:00:00+08:00')
        self.assertEqual(items['weekly-groups']['status'], 'empty')
        self.assertIn('缺交易日曆', items['weekly-groups']['detail'])
        # Minor #1: weekly-groups-grade is NOT due until 2027-01-08 19:20, so missing 2027 calendar on 2027-01-01 must stay ok
        items_jan1 = self.execute('2027-01-01T20:00:00+08:00')
        self.assertEqual(items_jan1['weekly-groups-grade']['status'], 'ok')
        self.assertEqual(items_jan1['weekly-groups-grade']['detail'], '尚未到首次到期日')
        self.assertIsNone(items_jan1['weekly-groups-grade']['expected'])

        # Minor #1 (F23): compare new prod-check.py's first 21 items directly against the exact
        # baseline captured from `git show d8fb32d3:podcast/tools/prod-check.py` at NOW,
        # across missing, empty, valid, and corrupt --groups-dir states.
        baseline_21_d8fb32d3 = [
            {'id': 'release', 'name': '發布巡查', 'latest': '2025-06-09T00:55:00+08:00', 'expected': '2025-06-09T00:50:00+08:00', 'status': 'ok', 'detail': '近七天異常結束 0 次'},
            {'id': 'drive-receive', 'name': '候選稿收件', 'latest': '2025-06-09T00:51:00+08:00', 'expected': '2025-06-09T00:50:00+08:00', 'status': 'ok', 'detail': '近七天異常結束 0 次'},
            {'id': 'postclose', 'name': '盤後原料與研究交接', 'latest': '2025-06-06T18:00:00+08:00', 'expected': '2025-06-06T18:00:00+08:00', 'status': 'ok', 'detail': '近七天異常結束 0 次'},
            {'id': 'research-brief', 'name': '研究交接 brief', 'latest': '2025-06-06', 'expected': '2025-06-06', 'status': 'ok', 'detail': '最近兩集有研究 brief 的集數 2'},
            {'id': 'published-calls', 'name': '週五開獎母體', 'latest': '2025-05-30', 'expected': '2025-05-30', 'status': 'ok', 'detail': '允許最近兩個週五任一集'},
            {'id': 'mainline-weekly', 'name': '研究主線週五結算與選股', 'latest': '2025-06-06T18:30:00+08:00', 'expected': '2025-06-06T18:30:00+08:00', 'status': 'ok', 'detail': '近七天異常結束 0 次'},
            {'id': 'mainline-deadline', 'name': '研究主線截止檢查', 'latest': '2025-06-07T01:35:00+08:00', 'expected': '2025-06-07T01:35:00+08:00', 'status': 'ok', 'detail': '近七天異常結束 0 次'},
            {'id': 'research-mainline', 'name': '研究主線週度紀錄', 'latest': '2025-06-06', 'expected': '2025-06-06', 'status': 'ok', 'detail': '未結算 1 筆 ep12'},
            {'id': 'biaotai-preview', 'name': '族群表態預覽', 'latest': '2025-06-06', 'expected': '2025-06-06', 'status': 'ok', 'detail': '近七天異常結束 0 次'},
            {'id': 'recording-preflight', 'name': '錄前檢查排程有沒有跑', 'latest': '2025-06-06T12:30:00+08:00', 'expected': '2025-06-06T12:30:00+08:00', 'status': 'ok', 'detail': '近七天異常結束 0 次'},
            {'id': 'drive-feed', 'name': '雲端放料與回執', 'latest': '2025-06-06T18:40:00+08:00', 'expected': '2025-06-06T18:40:00+08:00', 'status': 'ok', 'detail': '放料完整'},
            {'id': 'blocked-data-mirror', 'name': '官方資料鏡像', 'latest': '2025-06-06', 'expected': '2025-06-06', 'status': 'ok', 'detail': '最新批次完成'},
            {'id': 'weekly-market', 'name': '週市場材料', 'latest': '2025-06-06', 'expected': '2025-06-06', 'status': 'ok', 'detail': '最新批次完成'},
            {'id': 'local-airing', 'name': '本機已播證據', 'latest': '2025-06-06', 'expected': '2025-06-06', 'status': 'ok', 'detail': '依登錄或逐字稿收據，未連線查詢 RSS'},
            {'id': 'registry-sync', 'name': '已播登錄同步', 'latest': '2025-06-04', 'expected': '2025-06-04', 'status': 'ok', 'detail': '播出後下一次盤後排程才到期'},
            {'id': 'postrecord', 'name': '逐字稿、字幕與短影音', 'latest': '2025-06-06', 'expected': '2025-06-06', 'status': 'ok', 'detail': '核對逐字稿收據與三份成品'},
            {'id': 'card-ledger', 'name': '週五圖卡入帳', 'latest': '2025-06-06', 'expected': '2025-06-06', 'status': 'ok', 'detail': '已核實'},
            {'id': 'weekly-scorecard', 'name': '每週對帳單', 'latest': '2025-06-03', 'expected': '2025-06-03', 'status': 'ok', 'detail': '核對週三集的製卡收據與圖片'},
            {'id': 'ops-notify', 'name': '營運通知', 'latest': '2025-06-06T16:00:00+08:00', 'expected': '2025-06-02T01:00:00+08:00', 'status': 'ok', 'detail': '核對近七天 Telegram 送達紀錄'},
            {'id': 'lane-exits', 'name': '排程結束狀態總覽', 'latest': None, 'expected': None, 'status': 'ok', 'detail': '各排程均有正常紀錄'},
            {'id': 'cd-puller', 'name': 'CD 自動部署', 'latest': None, 'expected': None, 'status': 'ok', 'detail': 'CD 已開通，未暫停'},
        ]
        baseline_21_json = json.dumps(baseline_21_d8fb32d3, ensure_ascii=False, separators=(',', ':'))
        self._install_real_2026_2027_calendars()
        def run_raw_items(groups_path, now_str='2027-01-08T19:20:00+08:00'):
            proc = subprocess.run([sys.executable, '-I', '-B', str(self.script), '--runtime-root', str(self.base),
                                   '--logs-dir', str(self.logs), '--state-dir', str(self.state),
                                   '--cd-registry', str(self.cd_registry), '--groups-dir', str(groups_path),
                                   '--now', now_str],
                                  cwd='/', capture_output=True, text=True,
                                  env={'HOME': str(self.base), 'TZ': 'UTC'},
                                  stdin=subprocess.DEVNULL, timeout=10)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            return json.loads(proc.stdout)['items']
        missing_dir = self.base / 'missing-groups'
        empty_dir = self.base / 'empty-groups'
        empty_dir.mkdir(exist_ok=True)
        valid_dir = self.base / 'valid-groups'
        valid_dir.mkdir(exist_ok=True)
        (valid_dir / '族群名單-EP88-2027-01-08.json').write_text(json.dumps({'基準日': '2027-01-08', 'groups': []}, ensure_ascii=False), encoding='utf-8')
        (valid_dir / '族群名單-EP88-2027-01-08.md').write_text('# 假族群甲\n', encoding='utf-8')
        (valid_dir / 'grades.jsonl').write_text(json.dumps({'結算日': '2027-01-08'}, ensure_ascii=False) + '\n', encoding='utf-8')
        corrupt_dir = self.base / 'corrupt-groups'
        corrupt_dir.mkdir(exist_ok=True)
        (corrupt_dir / '族群名單-EP88-2027-01-08.json').write_text('{broken', encoding='utf-8')
        (corrupt_dir / '族群名單-EP88-2027-01-08.md').write_text('# x\n', encoding='utf-8')
        (corrupt_dir / 'grades.jsonl').write_text('{broken\n', encoding='utf-8')
        variants = [run_raw_items(d) for d in (missing_dir, empty_dir, valid_dir, corrupt_dir)]
        baseline_21 = json.dumps(variants[0][:-3], ensure_ascii=False, separators=(',', ':'))
        for idx, rows in enumerate(variants):
            self.assertEqual(len(rows) - 3, 21)
            self.assertEqual(json.dumps(rows[:-3], ensure_ascii=False, separators=(',', ':')), baseline_21, f'variant {idx}')
        # Exact d8fb32d3 baseline comparison on fresh setUp() fixture at NOW across all 4 --groups-dir states
        fresh = ProductionCheck('test_weekly_groups_f1_to_f16_and_f20_to_f25')
        fresh.setUp()
        try:
            for d in (missing_dir, empty_dir, valid_dir, corrupt_dir):
                proc = subprocess.run([sys.executable, '-I', '-B', str(fresh.script), '--runtime-root', str(fresh.base),
                                       '--logs-dir', str(fresh.logs), '--state-dir', str(fresh.state),
                                       '--cd-registry', str(fresh.cd_registry), '--groups-dir', str(d),
                                       '--now', NOW],
                                      cwd='/', capture_output=True, text=True,
                                      env={'HOME': str(fresh.base), 'TZ': 'UTC'},
                                      stdin=subprocess.DEVNULL, timeout=10)
                self.assertEqual(proc.returncode, 0, proc.stderr)
                rows = json.loads(proc.stdout)['items']
                self.assertEqual(len(rows), 24)
                self.assertEqual(json.dumps(rows[:21], ensure_ascii=False, separators=(',', ':')), baseline_21_json)
        finally:
            fresh.doCleanups()

        # F21: corrupt calendar
        write(self.root / 'app-tools/twse-fetch/trading-calendar-2027-v1.0.0.json', dict(year=2027, non_trading_dates=[]))
        items = self.execute('2027-01-08T19:20:00+08:00')
        self.assertEqual(items['weekly-groups']['status'], 'empty')
        self.assertEqual(items['weekly-groups-grade']['status'], 'empty')

    def test_weekly_groups_f17_90_days_f18_closed_week_f19_lunar_new_year(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('prod_check_mod', SCRIPT)
        pc = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(pc)
        self._install_real_2026_2027_calendars()
        audit = pc.Audit(self.base, self.logs, self.state, pc.timestamp('2027-02-28T20:00:00+08:00'), self.groups)
        expected_weeks = [
            (date(2026, 12, 1), date(2026, 12, 6), date(2026, 12, 4)),
            (date(2026, 12, 7), date(2026, 12, 13), date(2026, 12, 11)),
            (date(2026, 12, 14), date(2026, 12, 20), date(2026, 12, 18)),
            (date(2026, 12, 21), date(2026, 12, 27), date(2026, 12, 24)),
            (date(2026, 12, 28), date(2027, 1, 3), date(2026, 12, 31)),
            (date(2027, 1, 4), date(2027, 1, 10), date(2027, 1, 8)),
            (date(2027, 1, 11), date(2027, 1, 17), date(2027, 1, 15)),
            (date(2027, 1, 18), date(2027, 1, 24), date(2027, 1, 22)),
            (date(2027, 1, 25), date(2027, 1, 31), date(2027, 1, 29)),
            (date(2027, 2, 1), date(2027, 2, 7), date(2027, 2, 1)),
            (date(2027, 2, 8), date(2027, 2, 14), date(2027, 2, 12)),  # F19: 02-11 resumes trading
            (date(2027, 2, 15), date(2027, 2, 21), date(2027, 2, 19)),
            (date(2027, 2, 22), date(2027, 2, 28), date(2027, 2, 26)),
        ]
        checked = 0
        for start, end, expected in expected_weeks:
            d = start
            while d <= end:
                got = pc.week_last_trading_day(audit.calendar, d)
                self.assertEqual(got, expected, f'{d} expected {expected} got {got}')
                d += timedelta(days=1)
                checked += 1
        self.assertEqual(checked, 90)

        # F18: synthetic full-week holiday (Mon-Fri all closed) demands no file for that week
        closed_week = [f'2027-01-{day:02d}' for day in range(11, 16)]
        write(self.root / 'app-tools/twse-fetch/trading-calendar-2027-v1.0.0.json',
              calendar_fixture(2027, '2027-01-01', *closed_week))
        self._write_groups_pair(88, '2027-01-08')
        self._write_grades([{'結算日': '2027-01-08'}])
        items = self.execute('2027-01-15T20:00:00+08:00')
        self.assertEqual(items['weekly-groups']['expected'], '2027-01-08')
        self.assertEqual(items['weekly-groups']['status'], 'ok')
        self.assertEqual(items['weekly-groups-grade']['expected'], '2027-01-08')
        self.assertEqual(items['weekly-groups-grade']['status'], 'ok')

    def test_weekly_groups_rejects_corrupt_utf8_bytes(self):
        self._install_real_2026_2027_calendars()
        self.groups.mkdir(parents=True, exist_ok=True)
        (self.groups / '族群名單-EP88-2027-01-08.json').write_bytes(
            '{"基準日":"2027-01-08","名稱":"假族群甲"}'.encode().replace('甲'.encode(), b'\xe7\x94'))
        (self.groups / '族群名單-EP88-2027-01-08.md').write_bytes(b'# EP88\n')
        (self.groups / 'grades.jsonl').write_bytes(
            '{"結算日":"2027-01-08","名稱":"假族群甲"}\n'.encode().replace('甲'.encode(), b'\xe7\x94'))
        items = self.execute('2027-01-08T19:20:00+08:00')
        self.assertNotEqual(items['weekly-groups']['status'], 'ok')
        self.assertIn('名單 JSON 無法讀取', items['weekly-groups']['detail'])
        self.assertNotEqual(items['weekly-groups-grade']['status'], 'ok')

    def test_calendar_for_reads_shared_emergency_closures(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('prod_check_mod', SCRIPT)
        pc = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(pc)
        self._install_real_2026_2027_calendars()
        src_tools = Path(__file__).resolve().parent
        dst_tools = self.root / 'tools'
        (dst_tools / 'lib').mkdir(parents=True, exist_ok=True)
        for rel in ('build-ambush-data.py', 'lib/shared_rules.py', 'lib/shared-rules.json'):
            shutil.copyfile(src_tools / rel, dst_tools / rel)
        ec_path = self.root / 'tools/lib/emergency-closures.json'
        # Absent file behaves as before.
        absent_audit = pc.Audit(self.base, self.logs, self.state, pc.timestamp('2027-01-15T19:20:00+08:00'), self.groups)
        self.assertEqual(pc.week_last_trading_day(absent_audit.calendar, date(2027, 1, 15)), date(2027, 1, 15))
        # Real emergency-closures.json covers 2026-10-23 (last trading day 2026-10-22).
        src_ec = src_tools / 'lib/emergency-closures.json'
        ec_path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src_ec, ec_path)
        real_audit = pc.Audit(self.base, self.logs, self.state, pc.timestamp('2026-10-23T19:20:00+08:00'), self.groups)
        self.assertTrue(real_audit.closed(date(2026, 10, 23)))
        self.assertEqual(pc.week_last_trading_day(real_audit.calendar, date(2026, 10, 23)), date(2026, 10, 22))
        # Synthetic emergency closure on 2027-01-15 -> Friday 19:20 outputs for 2027-01-14 pass.
        write(ec_path, {
            'schema': 'jcv.podcast.emergency-closures.v1',
            'closures': {
                '2027-01-15': {
                    'last_complete_session': '2027-01-14',
                    'reason': '測試停市',
                    'announcement_url': None,
                    'evidence': 'synthetic',
                    'market_data_only': False,
                },
            },
        })
        self._write_groups_pair(89, '2027-01-14')
        self._write_grades([{'結算日': '2027-01-14'}])
        items = self.execute('2027-01-15T19:20:00+08:00')
        for key in ('weekly-groups', 'weekly-groups-grade'):
            self.assertEqual(items[key]['status'], 'ok', items[key])
            self.assertEqual(items[key]['expected'], '2027-01-14', items[key])
        # Corrupt / invalid emergency-closures.json rejected by build-ambush-data._load_emergency_closures -> 臨時停市表無效.
        for bad in ('{bad',
                    '{"schema":"wrong","closures":{}}',
                    '{"schema":"jcv.podcast.emergency-closures.v1","closures":[]}',
                    '{"schema":"jcv.podcast.emergency-closures.v1","closures":{"2027-02-30":{"reason":"x"}}}',
                    '{"schema":"jcv.podcast.emergency-closures.v1","closures":{"2027-01-15":"not-a-dict"}}'):
            ec_path.write_text(bad, encoding='utf-8')
            bad_items = self.execute('2027-01-15T19:20:00+08:00')
            for key in ('weekly-groups', 'weekly-groups-grade'):
                self.assertNotEqual(bad_items[key]['status'], 'ok', (key, bad))
                self.assertEqual(bad_items[key]['detail'], '臨時停市表無效', (key, bad))
        # Prove prod-check.py truly calls the shared build-ambush-data.py._load_emergency_closures.
        (dst_tools / 'build-ambush-data.py').write_text(
            "def _load_emergency_closures(path):\n    return {'2027-01-22'}\n", encoding='utf-8')
        ec_path.write_text('{}', encoding='utf-8')
        fake_spec = importlib.util.spec_from_file_location('prod_check_fake_loader', self.script)
        fake_pc = importlib.util.module_from_spec(fake_spec)
        fake_spec.loader.exec_module(fake_pc)
        self.assertEqual(fake_pc.emergency_closures_for(self.root, 2027), ({date(2027, 1, 22)}, None))
        fake_items = self.execute('2027-01-22T19:20:00+08:00')
        for key in ('weekly-groups', 'weekly-groups-grade'):
            self.assertEqual(fake_items[key]['expected'], '2027-01-21', fake_items[key])

    def test_tpex_ledger_lag_live_holidays_and_corruption(self):
        write(self.tpex_base, dict(
            windows=[{'from': '2025-05-01', 'to': '2025-06-01', 'source': 'base'}],
            events={}, covered_to='2025-06-01',
        ))
        item_8d = self.execute('2025-06-09T01:00:00+08:00')['tpex-ledger']
        self.assertEqual(item_8d['status'], 'ok')
        self.assertEqual(item_8d['latest'], '2025-06-01')
        self.assertEqual(item_8d['expected'], '2025-06-01')
        self.assertEqual(self.execute('2025-06-10T01:00:00+08:00')['tpex-ledger']['status'], 'stale')
        self.assertEqual(self.execute('2025-06-15T01:00:00+08:00')['tpex-ledger']['status'], 'stale')
        write(self.tpex_live, dict(
            windows=[{'from': '2025-05-20', 'to': '2025-06-14', 'source': 'exDailyQ'}],
            events={}, covered_to='2025-06-14',
        ))
        item_live = self.execute('2025-06-15T01:00:00+08:00')['tpex-ledger']
        self.assertEqual(item_live['status'], 'ok')
        self.assertEqual(item_live['latest'], '2025-06-14')
        write(self.tpex_base, dict(
            windows=[{'from': '2026-11-01', 'to': '2026-12-18', 'source': 'base'}],
            events={}, covered_to='2026-12-18',
        ))
        write(self.tpex_live, dict(
            windows=[
                {'from': '2026-12-19', 'to': '2026-12-25', 'source': 'exDailyQ'},
                {'from': '2026-12-26', 'to': '2027-01-01', 'source': 'exDailyQ'},
            ],
            events={}, covered_to='2027-01-01',
        ))
        hol = self.execute('2027-01-02T01:00:00+08:00')['tpex-ledger']
        self.assertEqual(hol['status'], 'ok')
        self.assertEqual(hol['latest'], '2027-01-01')
        write(self.tpex_live, '{corrupt')
        corrupt = self.execute('2027-01-02T01:00:00+08:00')['tpex-ledger']
        self.assertEqual(corrupt['status'], 'log_error')
        self.assertIn('tpex-corporate-actions.live.json', corrupt['detail'])
        self.assertIn('JSON 損壞', corrupt['detail'])
        write(self.tpex_live, dict(windows=[{'from': '2026-12-01', 'to': '2027-01-01', 'source': 'exDailyQ'}]))
        missing_events = self.execute('2027-01-02T01:00:00+08:00')['tpex-ledger']
        self.assertEqual(missing_events['status'], 'log_error')
        self.assertIn('tpex-corporate-actions.live.json', missing_events['detail'])
        self.assertIn('events', missing_events['detail'])
        write(self.tpex_live, dict(events={}, covered_to='2027-01-01', excluded={}))
        bad_excluded = self.execute('2027-01-02T01:00:00+08:00')['tpex-ledger']
        self.assertEqual(bad_excluded['status'], 'log_error')
        self.assertIn('tpex-corporate-actions.live.json', bad_excluded['detail'])
        self.tpex_base.unlink()
        self.tpex_live.unlink()
        self.assertEqual(self.execute('2027-01-02T01:00:00+08:00')['tpex-ledger']['status'], 'empty')


if __name__ == '__main__':
    unittest.main()
