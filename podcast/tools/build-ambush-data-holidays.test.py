#!/usr/bin/env python3
"""回歸與契約測試：build-ambush-data.py 的 TWSE 休市表解析（單年與兩年合一）。"""
import copy
import datetime as dt
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

TOOLS_DIR = Path(__file__).resolve().parent
FIXTURES_DIR = TOOLS_DIR / 'fixtures' / 'twse-holiday-schedule'
BUILDER_PATH = TOOLS_DIR / 'build-ambush-data.py'
STRATEGY_MJS = TOOLS_DIR / 'lib' / 'research-mainline-strategy.mjs'

YEARS_FIXTURE = FIXTURES_DIR / 'years-2026-2027.json'
YEARS_FIXTURE_SHA256 = '55c015a2ae5cc8d5f8245f05fa87f754a4b434083e96da800a0b665f70d997ec'
ARCHIVED_2026_PATH = TOOLS_DIR / 'lib' / 'twse-holiday-schedule' / 'holidaySchedule-2026.json'


def _load_builder():
    spec = importlib.util.spec_from_file_location('build_ambush_data', BUILDER_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _sha256_text(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def _node_parse_calendar(fixture_path):
    js = (
        "import fs from 'node:fs';\n"
        "import { pathToFileURL } from 'node:url';\n"
        "const { parseResearchMainlineTradingCalendar } = await import(pathToFileURL(process.argv[1]).href);\n"
        "const cal = parseResearchMainlineTradingCalendar(fs.readFileSync(process.argv[2]));\n"
        "console.log(JSON.stringify({ years: cal.years, closed_dates: cal.closed_dates }));\n"
    )
    proc = subprocess.run(
        ['node', '--input-type=module', '-e', js, str(STRATEGY_MJS), str(fixture_path)],
        check=True,
        capture_output=True,
        text=True,
        timeout=15,
    )
    return json.loads(proc.stdout)


class StopAtFetch(RuntimeError):
    pass


class BuildAmbushDataHolidaysTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.mod = _load_builder()

    def test_real_cross_year_fixture_parse_and_dates(self):
        raw = YEARS_FIXTURE.read_bytes()
        self.assertEqual(hashlib.sha256(raw).hexdigest(), YEARS_FIXTURE_SHA256)

        years, closed = self.mod.parse_twse_holidays(raw)
        self.assertEqual(years, {2026, 2027})

        for closed_day in ('2026-12-25', '2027-01-01'):
            self.assertIn(closed_day, closed)
            self.assertFalse(self.mod.is_trading_day(dt.date.fromisoformat(closed_day), closed))

        for trading_day in ('2026-12-24', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-04'):
            self.assertNotIn(trading_day, closed)
            self.assertTrue(self.mod.is_trading_day(dt.date.fromisoformat(trading_day), closed))

        dates = self.mod.compute_dates('2026-12-25', closed)
        self.assertEqual(dates['prev_close_date'], '2026-12-18')
        self.assertEqual(dates['last_close_date'], '2026-12-24')
        self.assertEqual(dates['week_days'], ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'])
        self.assertEqual(dates['window_days'], ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'])
        self.assertEqual(dates['settle_end_date'], '2026-12-31')

    def test_build_ambush_data_reaches_mi_index_without_fetching_holidays(self):
        called_urls = []

        def fetcher(url, data=None, headers=None, timeout=30.0):
            called_urls.append(url)
            raise StopAtFetch(url)

        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(StopAtFetch):
                self.mod.build_ambush_data(
                    air_date='2026-12-25',
                    out_dir=Path(tmp) / 'out',
                    holiday_files=[YEARS_FIXTURE],
                    spacing=0.0,
                    fetcher=fetcher,
                    sleep=lambda _: None,
                )

        expected_mi_url = self.mod.TWSE_MI_INDEX.format(ymd='20261218')
        self.assertTrue(called_urls)
        self.assertTrue(all(u == expected_mi_url for u in called_urls), called_urls)
        self.assertFalse(any('holidaySchedule' in u for u in called_urls), called_urls)

    def test_archived_2026_plus_openapi_2027_combination(self):
        archived_2026_bytes = ARCHIVED_2026_PATH.read_bytes()
        self.assertEqual(hashlib.sha256(archived_2026_bytes).hexdigest(), self.mod.ARCHIVED_2026_SHA256)
        openapi_2027_bytes = (FIXTURES_DIR / 'openapi-2027.json').read_bytes()

        combined = json.dumps({
            'schema': self.mod.TWSE_HOLIDAY_YEARS_SCHEMA,
            'originals': [
                {
                    'year': 2026,
                    'source': self.mod.TWSE_HOLIDAY_OPENAPI,
                    'sha256': hashlib.sha256(archived_2026_bytes).hexdigest(),
                    'raw': archived_2026_bytes.decode('utf-8'),
                },
                {
                    'year': 2027,
                    'source': self.mod.TWSE_HOLIDAY_OPENAPI,
                    'sha256': hashlib.sha256(openapi_2027_bytes).hexdigest(),
                    'raw': openapi_2027_bytes.decode('utf-8'),
                },
            ],
        }, ensure_ascii=False).encode('utf-8')

        years, closed = self.mod.parse_twse_holidays(combined)
        self.assertEqual(years, {2026, 2027})
        for closed_day in ('2026-12-25', '2027-01-01'):
            self.assertIn(closed_day, closed)
            self.assertFalse(self.mod.is_trading_day(dt.date.fromisoformat(closed_day), closed))
        for trading_day in ('2026-12-24', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-04'):
            self.assertNotIn(trading_day, closed)
            self.assertTrue(self.mod.is_trading_day(dt.date.fromisoformat(trading_day), closed))

        _, fixture_closed = self.mod.parse_twse_holidays(YEARS_FIXTURE.read_bytes())
        self.assertEqual(closed, fixture_closed)

        with tempfile.TemporaryDirectory() as tmp:
            combined_path = Path(tmp) / 'archived-2026-openapi-2027.json'
            combined_path.write_bytes(combined)
            node_result = _node_parse_calendar(combined_path)
        self.assertEqual(sorted(years), node_result['years'])
        self.assertEqual(sorted(closed), node_result['closed_dates'])

    def test_parity_with_node_calendar_parser(self):
        for name in ('years-2026-2027.json', 'openapi-2027.json', 'year-2026.json'):
            fixture_path = FIXTURES_DIR / name
            with self.subTest(fixture=name):
                py_years, py_closed = self.mod.parse_twse_holidays(fixture_path.read_bytes())
                node_result = _node_parse_calendar(fixture_path)
                self.assertEqual(sorted(py_years), node_result['years'])
                self.assertEqual(sorted(py_closed), node_result['closed_dates'])

    def test_single_year_formats_unchanged(self):
        expected = {
            'openapi-2027.json': {2027},
            'year-2026.json': {2026},
            'year-2027.json': {2027},
        }
        for name, expected_years in expected.items():
            with self.subTest(fixture=name):
                years, _ = self.mod.parse_twse_holidays((FIXTURES_DIR / name).read_bytes())
                self.assertEqual(years, expected_years)

        with self.assertRaisesRegex(ValueError, r'不認得的 TWSE 休市表 JSON 格式'):
            self.mod.parse_twse_holidays(b'{}')
        with self.assertRaisesRegex(ValueError, r'TWSE 休市表是空的'):
            self.mod.parse_twse_holidays(b'[]')

    def test_rejects_invalid_cross_year_variants(self):
        base_doc = json.loads(YEARS_FIXTURE.read_text(encoding='utf-8'))
        openapi_2027_text = (FIXTURES_DIR / 'openapi-2027.json').read_text(encoding='utf-8')
        years_nested_text = YEARS_FIXTURE.read_text(encoding='utf-8')

        def check_rejected(label, mutator, pattern):
            doc = copy.deepcopy(base_doc)
            mutator(doc)
            raw = json.dumps(doc, ensure_ascii=False).encode('utf-8')
            with self.subTest(case=label):
                with self.assertRaisesRegex(ValueError, pattern):
                    self.mod.parse_twse_holidays(raw)

        # 1. SHA mismatch on 2026
        check_rejected(
            'bad_sha256_2026',
            lambda d: d['originals'][0].__setitem__('sha256', '0' * 64),
            r'2026.*SHA-256',
        )
        # 2. Tampered raw on 2027 causing SHA mismatch
        check_rejected(
            'tampered_raw_2027',
            lambda d: d['originals'][1].__setitem__('raw', d['originals'][1]['raw'].replace('1160101', '1160104')),
            r'2027.*SHA-256',
        )
        # 3. Years swapped
        check_rejected(
            'years_swapped',
            lambda d: d['originals'].reverse(),
            r'2027.*2026.*相鄰|相鄰.*2027.*2026',
        )
        # 4. Years not adjacent (2026, 2028)
        check_rejected(
            'years_not_adjacent',
            lambda d: d['originals'][1].__setitem__('year', 2028),
            r'2026.*2028.*相鄰|相鄰',
        )
        # 5. Only one entry
        check_rejected(
            'only_one_entry',
            lambda d: d['originals'].pop(),
            r'2 筆',
        )
        # 6. Three entries
        check_rejected(
            'three_entries',
            lambda d: d['originals'].append(copy.deepcopy(d['originals'][1])),
            r'2 筆',
        )
        # 7. Extra top-level field
        check_rejected(
            'extra_top_level_field',
            lambda d: d.__setitem__('extra', 1),
            r'extra',
        )
        # 8. Missing top-level field
        check_rejected(
            'missing_top_level_field',
            lambda d: d.pop('originals'),
            r'originals',
        )
        # 9. Extra entry field
        check_rejected(
            'extra_entry_field',
            lambda d: d['originals'][0].__setitem__('extra', 1),
            r'2026.*extra',
        )
        # 10. Missing entry field
        check_rejected(
            'missing_entry_field',
            lambda d: d['originals'][1].pop('source'),
            r'2027.*source',
        )
        # 11. Declared 2026 but raw content is 2027
        def swap_content_to_2027(d):
            d['originals'][0]['raw'] = openapi_2027_text
            d['originals'][0]['sha256'] = _sha256_text(openapi_2027_text)
            d['originals'][0]['source'] = self.mod.TWSE_HOLIDAY_OPENAPI

        check_rejected(
            'declared_2026_content_2027',
            swap_content_to_2027,
            r'2026.*2027',
        )
        # 12. Wrong source: year object claims OpenAPI URL
        check_rejected(
            'year_object_wrong_source_openapi',
            lambda d: d['originals'][0].__setitem__('source', self.mod.TWSE_HOLIDAY_OPENAPI),
            r'2026.*source',
        )
        # 13. Wrong source: OpenAPI array claims year URL
        check_rejected(
            'openapi_wrong_source_year_url',
            lambda d: d['originals'][1].__setitem__('source', self.mod.TWSE_HOLIDAY_YEAR.format(year=2027)),
            r'2027.*source',
        )
        # 14. Wrong source: wrong year URL / arbitrary URL
        check_rejected(
            'wrong_source_other_year',
            lambda d: d['originals'][0].__setitem__('source', self.mod.TWSE_HOLIDAY_YEAR.format(year=2025)),
            r'2026.*source',
        )
        check_rejected(
            'wrong_source_arbitrary_url',
            lambda d: d['originals'][0].__setitem__('source', 'https://example.com/holiday'),
            r'2026.*source',
        )
        # 15. Nested two-year wrapper inside raw
        def nest_wrapper(d):
            d['originals'][0]['raw'] = years_nested_text
            d['originals'][0]['sha256'] = _sha256_text(years_nested_text)

        check_rejected(
            'nested_two_year_wrapper',
            nest_wrapper,
            r'2026.*(不可|包)',
        )
        # 16. First entry valid, second entry broken JSON (must not partially accept 2026)
        def broken_second_json(d):
            bad_raw = '{not-json'
            d['originals'][1]['raw'] = bad_raw
            d['originals'][1]['sha256'] = _sha256_text(bad_raw)

        check_rejected(
            'first_good_second_bad_json',
            broken_second_json,
            r'2027.*raw',
        )
        # 17. year is bool or string
        check_rejected(
            'year_is_bool',
            lambda d: d['originals'][0].__setitem__('year', True),
            r'originals\[0\].*year',
        )
        check_rejected(
            'year_is_string',
            lambda d: d['originals'][0].__setitem__('year', '2026'),
            r'originals\[0\].*year',
        )


if __name__ == '__main__':
    unittest.main()
