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
        expected_emergency = {
            d for d in self.mod._load_emergency_closures()
            if int(d[:4]) in years
        }
        self.assertEqual(closed, set(node_result['closed_dates']) | expected_emergency)

    def test_parity_with_node_calendar_parser(self):
        for name in ('years-2026-2027.json', 'openapi-2027.json', 'year-2026.json'):
            fixture_path = FIXTURES_DIR / name
            with self.subTest(fixture=name):
                py_years, py_closed = self.mod.parse_twse_holidays(fixture_path.read_bytes())
                node_result = _node_parse_calendar(fixture_path)
                self.assertEqual(sorted(py_years), node_result['years'])
                expected_emergency = {
                    d for d in self.mod._load_emergency_closures()
                    if int(d[:4]) in py_years
                }
                self.assertEqual(py_closed, set(node_result['closed_dates']) | expected_emergency)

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

    def test_rejects_unrecognized_and_malformed_holiday_entries(self):
        cases = [
            (
                'openapi_unknown_name_and_desc',
                [{'Name': '特別紀念活動', 'Date': '1160315', 'Weekday': '一', 'Description': '其他備註'}],
                r'無法判定交易或休市',
            ),
            (
                'year_unknown_name_and_desc',
                {'stat': 'ok', 'queryYear': 2027, 'data': [['2027-03-15', '特別紀念活動', '其他備註']]},
                r'無法判定交易或休市',
            ),
            (
                'openapi_empty_name',
                [{'Name': '', 'Date': '1160315', 'Weekday': '一', 'Description': '依規定放假1日。'}],
                r'名稱必須是非空字串',
            ),
            (
                'openapi_whitespace_name',
                [{'Name': '   ', 'Date': '1160315', 'Weekday': '一', 'Description': '依規定放假1日。'}],
                r'名稱必須是非空字串',
            ),
            (
                'openapi_none_name',
                [{'Name': None, 'Date': '1160315', 'Weekday': '一', 'Description': '依規定放假1日。'}],
                r'名稱必須是非空字串',
            ),
            (
                'year_empty_name',
                {'stat': 'ok', 'queryYear': 2027, 'data': [['2027-03-15', '', '依規定放假1日。']]},
                r'名稱必須是非空字串',
            ),
            (
                'openapi_none_description',
                [{'Name': '假設放假日', 'Date': '1160315', 'Weekday': '一', 'Description': None}],
                r'說明必須是字串',
            ),
            (
                'openapi_int_description',
                [{'Name': '假設放假日', 'Date': '1160315', 'Weekday': '一', 'Description': 123}],
                r'說明必須是字串',
            ),
            (
                'year_two_element_row',
                {'stat': 'ok', 'queryYear': 2027, 'data': [['2027-03-15', '假設放假日']]},
                r'格式不符',
            ),
            (
                'year_none_description',
                {'stat': 'ok', 'queryYear': 2027, 'data': [['2027-03-15', '假設放假日', None]]},
                r'說明必須是字串',
            ),
            (
                'openapi_duplicate_closed_date',
                [
                    {'Name': '假設放假日A', 'Date': '1160315', 'Weekday': '一', 'Description': '依規定放假1日。'},
                    {'Name': '假設放假日B', 'Date': '1160315', 'Weekday': '一', 'Description': '補假1日。'},
                ],
                r'重複列示',
            ),
            (
                'year_duplicate_trading_date',
                {'stat': 'ok', 'queryYear': 2027, 'data': [
                    ['2027-01-04', '國曆新年開始交易日', '開始交易。'],
                    ['2027-01-04', '再次開始交易日', '開始交易。'],
                ]},
                r'重複列示',
            ),
            (
                'openapi_conflicting_trading_and_closed',
                [
                    {'Name': '國曆新年開始交易日', 'Date': '1160104', 'Weekday': '一', 'Description': '開始交易。'},
                    {'Name': '假設放假日', 'Date': '1160104', 'Weekday': '一', 'Description': '依規定放假1日。'},
                ],
                r'同時被標成交易與休市',
            ),
            (
                'year_conflicting_trading_and_closed',
                {'stat': 'ok', 'queryYear': 2027, 'data': [
                    ['2027-01-04', '假設放假日', '休市1日。'],
                    ['2027-01-04', '國曆新年開始交易日', '開始交易。'],
                ]},
                r'同時被標成交易與休市',
            ),
        ]
        for label, payload, pattern in cases:
            with self.subTest(case=label):
                raw = json.dumps(payload, ensure_ascii=False).encode('utf-8')
                with self.assertRaisesRegex(ValueError, pattern):
                    self.mod.parse_twse_holidays(raw)

    def test_archived_2026_and_2027_parity_with_node(self):
        archived_2027_path = TOOLS_DIR / 'lib' / 'twse-holiday-schedule' / 'holidaySchedule-2027.json'
        for schedule_path in (ARCHIVED_2026_PATH, archived_2027_path):
            with self.subTest(schedule=schedule_path.name):
                py_years, py_closed = self.mod.parse_twse_holidays(schedule_path.read_bytes())
                node_result = _node_parse_calendar(schedule_path)
                self.assertEqual(sorted(py_years), node_result['years'])
                expected_emergency = {
                    d for d in self.mod._load_emergency_closures()
                    if int(d[:4]) in py_years
                }
                self.assertEqual(py_closed, set(node_result['closed_dates']) | expected_emergency)

    def test_emergency_closures_merged_by_covered_year(self):
        years_2026, closed_2026 = self.mod.parse_twse_holidays(ARCHIVED_2026_PATH.read_bytes())
        self.assertEqual(years_2026, {2026})
        self.assertIn('2026-07-10', closed_2026)
        self.assertIn('2026-10-23', closed_2026)

        d_oct23 = self.mod.compute_dates('2026-10-23', closed_2026)
        self.assertEqual(d_oct23['last_close_date'], '2026-10-22')
        self.assertEqual(d_oct23['week_days'], ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22'])

        d_oct30 = self.mod.compute_dates('2026-10-30', closed_2026)
        self.assertEqual(d_oct30['prev_close_date'], '2026-10-22')

        d_jul10 = self.mod.compute_dates('2026-07-10', closed_2026)
        self.assertEqual(d_jul10['last_close_date'], '2026-07-09')
        self.assertEqual(d_jul10['week_days'], ['2026-07-06', '2026-07-07', '2026-07-08', '2026-07-09'])

        years_both, closed_both = self.mod.parse_twse_holidays(YEARS_FIXTURE.read_bytes())
        self.assertEqual(years_both, {2026, 2027})
        self.assertIn('2026-07-10', closed_both)
        self.assertIn('2026-10-23', closed_both)

        for name_2027 in ('openapi-2027.json', 'year-2027.json'):
            with self.subTest(schedule=name_2027):
                y27, c27 = self.mod.parse_twse_holidays((FIXTURES_DIR / name_2027).read_bytes())
                self.assertEqual(y27, {2027})
                self.assertNotIn('2026-07-10', c27)
                self.assertNotIn('2026-10-23', c27)

    def test_emergency_closures_data_driven_change(self):
        real_path = self.mod.EMERGENCY_CLOSURES_PATH
        base_doc = json.loads(real_path.read_text(encoding='utf-8'))
        _, base_closed = self.mod.parse_twse_holidays(ARCHIVED_2026_PATH.read_bytes())
        self.assertEqual(self.mod.compute_dates('2026-08-14', base_closed)['last_close_date'], '2026-08-14')

        with tempfile.TemporaryDirectory() as tmp:
            fake_path = Path(tmp) / 'emergency-closures.json'
            updated = copy.deepcopy(base_doc)
            updated['closures']['2026-08-14'] = {'reason': '測試假停市'}
            fake_path.write_text(json.dumps(updated, ensure_ascii=False), encoding='utf-8')
            old_path = self.mod.EMERGENCY_CLOSURES_PATH
            self.mod.EMERGENCY_CLOSURES_PATH = fake_path
            try:
                _, new_closed = self.mod.parse_twse_holidays(ARCHIVED_2026_PATH.read_bytes())
            finally:
                self.mod.EMERGENCY_CLOSURES_PATH = old_path
        self.assertIn('2026-08-14', new_closed)
        self.assertEqual(self.mod.compute_dates('2026-08-14', new_closed)['last_close_date'], '2026-08-13')

    def test_emergency_closures_fail_closed_on_missing_or_invalid_file(self):
        raw_2027 = (FIXTURES_DIR / 'openapi-2027.json').read_bytes()
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            cases = [
                ('missing', td / 'does-not-exist.json', None),
                ('bad_utf8', td / 'bad-utf8.json', b'{"a":"\xff"}'),
                ('bad_json', td / 'bad-json.json', b'{bad'),
                ('wrong_schema', td / 'wrong-schema.json', json.dumps({'schema': 'wrong/v1', 'closures': {}}).encode('utf-8')),
                ('non_dict_closures', td / 'non-dict.json', json.dumps({'schema': 'jcv.podcast.emergency-closures.v1', 'closures': []}).encode('utf-8')),
                ('invalid_date_key', td / 'bad-date.json', json.dumps({'schema': 'jcv.podcast.emergency-closures.v1', 'closures': {'2026-02-30': {'reason': 'x'}}}).encode('utf-8')),
                ('non_dict_entry', td / 'bad-entry.json', json.dumps({'schema': 'jcv.podcast.emergency-closures.v1', 'closures': {'2026-08-14': 'not-a-dict'}}).encode('utf-8')),
            ]
            for label, fp, content in cases:
                if content is not None:
                    fp.write_bytes(content)
                with self.subTest(case=label):
                    old_path = self.mod.EMERGENCY_CLOSURES_PATH
                    self.mod.EMERGENCY_CLOSURES_PATH = fp
                    try:
                        with self.assertRaises(ValueError):
                            self.mod.parse_twse_holidays(raw_2027)
                    finally:
                        self.mod.EMERGENCY_CLOSURES_PATH = old_path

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
