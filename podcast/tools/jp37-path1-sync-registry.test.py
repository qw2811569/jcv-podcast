#!/usr/bin/env python3
import importlib.util
import json
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location('sync_published_registry', ROOT / 'sync-published-registry.py')
mod = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(mod)


class Path1SyncRegistryTest(unittest.TestCase):
    def _setup(self, tmp: Path, items_xml: str):
        registry = {
            'schema_version': 1,
            'active_episode': 'ep56',
            'episodes': {
                'ep54': {
                    'episode': 54, 'air_date': '2026-09-11', 'weekday': 'fri',
                    'slot_type': 'fri', 'previous_published_episode': 'ep53',
                    'status': 'in_production', 'exception': None,
                },
                'ep56': {
                    'episode': 56, 'air_date': '2026-09-18', 'weekday': 'fri',
                    'slot_type': 'fri', 'previous_published_episode': 'ep54',
                    'status': 'in_production', 'exception': None,
                },
            },
        }
        (tmp / 'episode-registry.json').write_text(json.dumps(registry, indent=2) + '\n', encoding='utf-8')
        return f'<rss><channel>{items_xml}</channel></rss>'.encode('utf-8')

    def test_a_p1_06_single_bad_episode_skipped_valid_episode_published(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            good = '<item><title>EP.56｜正常上架</title><guid>g-56</guid><pubDate>Fri, 18 Sep 2026 16:00:00 GMT</pubDate><enclosure url="https://cdn.example/56.mp3"/></item>'
            bad = '<item><title>EP.54｜缺少音檔與錯日期</title><guid>g-54</guid><pubDate>not-a-date</pubDate><enclosure url="https://cdn.example/54.mp3"/></item>'
            rss = self._setup(tmp, good + bad)
            alerts = []
            res = mod.reconcile(
                tmp,
                rss,
                write=True,
                now=datetime(2026, 9, 18, 17, 0, tzinfo=timezone.utc),
                alert_fn=lambda pdir, skipped, total: alerts.append((skipped, total)),
            )
            self.assertEqual(res['status'], 'UPDATED')
            self.assertFalse(res['complete'])
            self.assertEqual([x['episode'] for x in res['marked']], ['ep56'])
            self.assertEqual([x['episode'] for x in res['skipped']], ['ep54'])
            reg = json.loads((tmp / 'episode-registry.json').read_text(encoding='utf-8'))
            self.assertEqual(reg['episodes']['ep56']['status'], 'published')
            self.assertEqual(reg['episodes']['ep54']['status'], 'in_production')
            self.assertEqual(len(alerts), 1)
            self.assertEqual(alerts[0][1], 2)

    def test_b_all_bad_still_blocks_and_prove_stays_fail_closed(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            bad = '<item><title>EP.56｜壞日期</title><guid>g-56</guid><pubDate>bad</pubDate><enclosure url="https://cdn.example/56.mp3"/></item>'
            rss = self._setup(tmp, bad)
            with self.assertRaises(ValueError):
                mod.reconcile(tmp, rss, write=True, now=datetime(2026, 9, 18, 17, 0, tzinfo=timezone.utc))
            with self.assertRaises(ValueError):
                mod.prove(tmp, rss, 'ep56', now=datetime(2026, 9, 18, 17, 0, tzinfo=timezone.utc))

    def test_c_active_episode_failure_not_masked_by_other_episode_success(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ep54_good = '<item><title>EP.54｜正常上架</title><guid>g-54</guid><pubDate>Fri, 11 Sep 2026 16:00:00 GMT</pubDate><enclosure url="https://cdn.example/54.mp3"/></item>'
            ep56_bad = '<item><title>EP.56｜active集壞日期</title><guid>g-56</guid><pubDate>bad-date</pubDate><enclosure url="https://cdn.example/56.mp3"/></item>'
            rss = self._setup(tmp, ep54_good + ep56_bad)
            with self.assertRaisesRegex(ValueError, 'ACTIVE_EPISODE_RECONCILE_FAILED ep56'):
                mod.reconcile(tmp, rss, write=True, now=datetime(2026, 9, 18, 17, 0, tzinfo=timezone.utc))
            reg = json.loads((tmp / 'episode-registry.json').read_text(encoding='utf-8'))
            self.assertEqual(reg['episodes']['ep54']['status'], 'in_production')
            self.assertEqual(reg['episodes']['ep56']['status'], 'in_production')


    def test_duplicate_prefix_still_stops_whole_run_even_with_valid_active_episode(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            ep54 = '<item><title>EP.54｜重複</title><guid>g-54a</guid><pubDate>Fri, 11 Sep 2026 16:00:00 GMT</pubDate><enclosure url="https://cdn.example/54.mp3"/></item>'
            ep54b = ep54.replace('g-54a', 'g-54b')
            ep56 = '<item><title>EP.56｜正常上架</title><guid>g-56</guid><pubDate>Fri, 18 Sep 2026 16:00:00 GMT</pubDate><enclosure url="https://cdn.example/56.mp3"/></item>'
            rss = self._setup(tmp, ep54 + ep54b + ep56)
            alerts = []
            with self.assertRaisesRegex(ValueError, 'ep54 RSS 有 2 個同前綴 item'):
                mod.reconcile(tmp, rss, write=True, now=datetime(2026, 9, 18, 17, 0, tzinfo=timezone.utc),
                              alert_fn=lambda *a: alerts.append(a))
            reg = json.loads((tmp / 'episode-registry.json').read_text(encoding='utf-8'))
            self.assertEqual(reg['episodes']['ep56']['status'], 'in_production')
            self.assertEqual(alerts, [])

    def test_check_mode_reports_skips_but_sends_no_alert(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            good = '<item><title>EP.56｜正常上架</title><guid>g-56</guid><pubDate>Fri, 18 Sep 2026 16:00:00 GMT</pubDate><enclosure url="https://cdn.example/56.mp3"/></item>'
            bad = '<item><title>EP.54｜壞日期</title><guid>g-54</guid><pubDate>not-a-date</pubDate><enclosure url="https://cdn.example/54.mp3"/></item>'
            rss = self._setup(tmp, good + bad)
            alerts = []
            res = mod.reconcile(tmp, rss, write=False, now=datetime(2026, 9, 18, 17, 0, tzinfo=timezone.utc),
                                alert_fn=lambda *a: alerts.append(a))
            self.assertEqual(res['status'], 'WOULD_UPDATE')
            self.assertEqual([x['episode'] for x in res['skipped']], ['ep54'])
            self.assertEqual(alerts, [])


if __name__ == '__main__':
    unittest.main()
