#!/usr/bin/env python3
"""Offline tests for build-ambush-data.py, Drive feed wiring, and formal-reader pickup."""
import csv
import datetime as dt
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import urllib.parse

ROOT = Path(__file__).resolve().parents[2]
BUILDER = ROOT / 'podcast/tools/build-ambush-data.py'
PICK_TOOL = ROOT / 'podcast/app-tools/ambush-picks/ambush-picks-v1.0.0.py'
H2026 = ROOT / 'podcast/tools/lib/twse-holiday-schedule/holidaySchedule-2026.json'
H2027 = ROOT / 'podcast/tools/fixtures/twse-holiday-schedule/openapi-2027.json'
TAIPEI = dt.timezone(dt.timedelta(hours=8))

spec = importlib.util.spec_from_file_location('build_ambush_data', BUILDER)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def make_inc_html(rows, financial=False, heading=''):
    header = (
        '<tr><th>公司代號</th><th>公司名稱</th><th>淨收益</th><th>營業利益（損失）</th></tr>'
        if financial else
        '<tr><th>公司代號</th><th>公司名稱</th><th>營業收入</th><th>營業毛利（毛損）</th><th>營業利益（損失）</th></tr>'
    )
    body = ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in r) + '</tr>' for r in rows)
    return f'<html>{heading}<table>{header}{body}</table></html>'.encode('utf-8')


def make_fake_fetcher(state):
    """Fake HTTP endpoint router using synthetic codes 9901..9905 only."""
    def fetcher(url, data=None, headers=None, timeout=30.0):
        state['calls'].append((url, data.decode('utf-8') if data else ''))
        if url in state.get('fail_urls', set()):
            raise RuntimeError('simulated failure: ' + url)

        if 'MI_INDEX' in url:
            ymd = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)['date'][0]
            if ymd in state.get('fail_mi', set()):
                raise RuntimeError('mi failed')
            flaky = state.get('flaky_mi', {})
            if flaky.get(ymd, 0) > 0:
                flaky[ymd] -= 1
                raise RuntimeError('transient mi error')
            prices = state['twse_prices'][ymd]
            return json.dumps({
                'stat': 'OK', 'date': ymd,
                'tables': [{'title': '每日收盤行情(全部)', 'fields': ['證券代號', '證券名稱', '收盤價'],
                            'data': [[c, nm, p] for c, nm, p in prices]}],
            }, ensure_ascii=False).encode('utf-8')

        if 'dailyQuotes' in url:
            y_m_d = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)['date'][0]
            ymd = y_m_d.replace('/', '')
            prices = state['tpex_prices'][ymd]
            return json.dumps({
                'date': ymd,
                'tables': [{'title': '上櫃股票行情', 'fields': ['代號', '名稱', '收盤'],
                            'data': [[c, nm, p] for c, nm, p in prices]}],
            }, ensure_ascii=False).encode('utf-8')

        if '/fund/T86' in url:
            ymd = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)['date'][0]
            if ymd in state.get('fail_t86', set()):
                raise RuntimeError('t86 not published yet')
            lots = state['t86_trust'][ymd]
            fields = ['證券代號', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數',
                      '投信買賣超股數', '自營商買賣超股數', '三大法人買賣超股數']
            rows = [[c, '10000', '0', str(t * 1000), '0', str((10 + t) * 1000)] for c, t in lots.items()]
            return json.dumps({'stat': 'OK', 'date': ymd, 'fields': fields, 'data': rows}, ensure_ascii=False).encode('utf-8')

        if 'insti/dailyTrade' in url:
            y_m_d = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)['date'][0]
            ymd = y_m_d.replace('/', '')
            if ymd in state.get('fail_id', set()):
                raise RuntimeError('tpex insti failed')
            fields = ['代號'] + [f'c{i}' for i in range(1, 23)] + ['三大法人合計買賣超股數']
            row = ['9905'] + ['0'] * 22 + ['0']
            row[10] = '5000'; row[13] = '2000'; row[22] = '0'; row[23] = '7000'
            return json.dumps({'date': ymd, 'tables': [{'fields': fields, 'data': [row]}]}, ensure_ascii=False).encode('utf-8')

        if 't187ap03_L' in url:
            if state.get('bad_roster_schema'):
                return json.dumps([{'wrong': 'col'}], ensure_ascii=False).encode('utf-8')
            return json.dumps([
                {'公司代號': '9901', '公司簡稱': '甲測電'},
                {'公司代號': '9902', '公司簡稱': '乙測科'},
                {'公司代號': '9903', '公司簡稱': '丙測工'},
                {'公司代號': '9904', '公司簡稱': '丁測金'},
            ], ensure_ascii=False).encode('utf-8')

        if 't187ap03_O' in url:
            return json.dumps([
                {'SecuritiesCompanyCode': '9905', 'CompanyAbbreviation': '戊測櫃'},
            ], ensure_ascii=False).encode('utf-8')

        if 't187ap05_L' in url:
            ym = state.get('rev_ym', '11511')
            return json.dumps([
                {'資料年月': ym, '公司代號': '9901', '產業別': '測試電', '營業收入-當月營收': '120000',
                 '營業收入-去年當月營收': '100000', '累計營業收入-當月累計營收': '1200000', '累計營業收入-去年累計營收': '1000000', '備註': '-'},
                {'資料年月': ym, '公司代號': '9902', '產業別': '測試電', '營業收入-當月營收': '80000',
                 '營業收入-去年當月營收': '80000', '累計營業收入-當月累計營收': '800000', '累計營業收入-去年累計營收': '800000', '備註': '-'},
                {'資料年月': ym, '公司代號': '9904', '產業別': '金融業', '營業收入-當月營收': '50000',
                 '營業收入-去年當月營收': '45000', '累計營業收入-當月累計營收': '500000', '累計營業收入-去年累計營收': '450000', '備註': '-'},
            ], ensure_ascii=False).encode('utf-8')

        if 't187ap05_O' in url:
            ym = state.get('rev_ym', '11511')
            return json.dumps([
                {'資料年月': ym, '公司代號': '9905', '產業別': '測試櫃', '營業收入-當月營收': '30000',
                 '營業收入-去年當月營收': '25000', '累計營業收入-當月累計營收': '300000', '累計營業收入-去年累計營收': '250000', '備註': '-'},
            ], ensure_ascii=False).encode('utf-8')

        if 'TWT49U' in url:
            if 'twt49u_override' in state:
                return json.dumps(state['twt49u_override'], ensure_ascii=False).encode('utf-8')
            qs = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
            return json.dumps({
                'stat': 'OK',
                'strDate': qs.get('startDate', [''])[0],
                'endDate': qs.get('endDate', [''])[0],
                'data': [],
            }, ensure_ascii=False).encode('utf-8')
        if 'TWT48U' in url:
            return json.dumps({'stat': 'OK', 'data': [['115/12/29', '9902', '乙測科', '息', '0', '0', '0', '1.5']]}, ensure_ascii=False).encode('utf-8')
        if 'tpex_exright_prepost' in url:
            return json.dumps([], ensure_ascii=False).encode('utf-8')
        if 't187ap41_L' in url or 't187ap41_O' in url:
            return json.dumps([], ensure_ascii=False).encode('utf-8')
        if 't187ap04_' in url:
            if state.get('fail_news'):
                raise RuntimeError('news unavailable')
            return json.dumps([], ensure_ascii=False).encode('utf-8')

        if 'ajax_t100sb02_1' in url:
            q = urllib.parse.parse_qs(data.decode('utf-8'))
            if state.get('conf_wrong_month') and q.get('TYPEK', [''])[0] == 'sii':
                return '<html><h3>115年11月</h3><table><tr><td>9901</td><td>甲測電</td><td>115/11/10</td><td>14:00</td><td>線上</td><td>舊月份</td></tr></table></html>'.encode('utf-8')
            if q.get('TYPEK', [''])[0] == 'sii':
                return '<html><h3>115年12月</h3><table><tr><td>9901</td><td>甲測電</td><td>115/12/29</td><td>14:00</td><td>線上</td><td>營運說明</td></tr></table></html>'.encode('utf-8')
            if state.get('conf_blank_otc'):
                return '<html><table></table></html>'.encode('utf-8')
            return '<html><div>查無資料</div></html>'.encode('utf-8')

        if 'announcement/punish' in url:
            if state.get('fail_punish'):
                raise RuntimeError('punish unavailable')
            if 'punish_override' in state:
                return json.dumps(state['punish_override'], ensure_ascii=False).encode('utf-8')
            return json.dumps({
                'stat': 'OK',
                'title': '公布處置有價證券資訊 (115/12/24 至 115/12/28)\n資訊更新日期：115/12/24',
                'fields': ['編號', '公布日期', '證券代號', '證券名稱', '累計', '處置條件', '處置起迄時間', '處置措施', '處置內容', '備註'],
                'data': [
                    [1, '115/12/18', '099999', '甲測權證01', 1, '連續三次', '115/12/21～115/12/28', '第一次處置', '約每二分鐘撮合一次', ''],
                    [2, '115/12/17', '9902', '乙測科', 1, '連續三次', '115/12/18～115/12/24', '第一次處置', '約每二分鐘撮合一次', ''],
                    [3, '115/12/18', '9903', '丙測工', 1, '連續三次', '115/12/21～115/12/30', '第一次處置', '約每二分鐘撮合一次', ''],
                ],
            }, ensure_ascii=False).encode('utf-8')

        if 'tpex_disposal_information' in url:
            if state.get('fail_disposal'):
                raise RuntimeError('disposal unavailable')
            return json.dumps([
                {'Date': '1151223', 'SecuritiesCompanyCode': '9905', 'CompanyName': '戊測櫃', 'DispositionPeriod': '1151224~1151231', 'DispositionReasons': '連續3個營業日', 'DisposalCondition': '約每25分鐘撮合一次'},
                {'Date': '1151222', 'SecuritiesCompanyCode': '99051', 'CompanyName': '戊測櫃一', 'DispositionPeriod': '1151223~1151230', 'DispositionReasons': '轉(交)換公司債之標的證券經本中心發布處置', 'DisposalCondition': '約每2分鐘撮合一次'},
                {'Date': '1151217', 'SecuritiesCompanyCode': '9905', 'CompanyName': '戊測櫃', 'DispositionPeriod': '1151218~1151224', 'DispositionReasons': '連續3個營業日', 'DisposalCondition': '約每2分鐘撮合一次'},
            ], ensure_ascii=False).encode('utf-8')

        if 'ajax_t163sb04' in url:
            q = urllib.parse.parse_qs(data.decode('utf-8'))
            mk = q['TYPEK'][0]
            yr = int(q['year'][0])
            sn = int(q['season'][0])
            if state.get('fail_inc_cur') and yr == 115 and sn == 3:
                raise RuntimeError('mops current quarter timeout')
            if state.get('inc_timeouts') is not None:
                state['inc_timeouts'].append((mk, yr, sn, timeout))
            mult = 1 if sn == 1 else sn
            base = 100000 if yr == 115 else 90000
            hd = '<h3>115年第1季</h3>' if (state.get('inc_wrong_period') and mk == 'sii' and sn == 3) else ('<h3>%d年第%d季</h3>' % (yr, sn))
            if mk == 'sii':
                html = make_inc_html([
                    ('9901', '甲測電', str(base * mult), str(30000 * mult), str(12000 * mult)),
                    ('9902', '乙測科', str(base * mult), str(25000 * mult), str(10000 * mult)),
                    ('9903', '丙測工', str(base * mult), str(20000 * mult), str(8000 * mult)),
                ], heading=hd)
                # append financial table without gross profit column
                fin_tbl = make_inc_html([('9904', '丁測金', str(50000 * mult), str(15000 * mult))], financial=True, heading=hd)
                return html + fin_tbl
            return make_inc_html([('9905', '戊測櫃', str(40000 * mult), str(12000 * mult), str(4000 * mult))], heading=hd)

        raise AssertionError('unexpected url: ' + url)

    return fetcher


def base_state():
    return {
        'calls': [],
        'twse_prices': {
            '20261218': [('9901', '甲測電', '100.00'), ('9902', '乙測科', '100.00'), ('9903', '丙測工', '116.50'), ('9904', '丁測金', '50.00')],
            '20261224': [('9901', '甲測電', '101.50'), ('9902', '乙測科', '103.00'), ('9903', '丙測工', '120.00'), ('9904', '丁測金', '48.25')],
        },
        'tpex_prices': {
            '20261218': [('9905', '戊測櫃', '20.00')],
            '20261224': [('9905', '戊測櫃', '20.20')],
        },
        't86_trust': {
            '20261221': {'9901': 1, '9902': 0, '9903': 0, '9904': 0},
            '20261222': {'9901': 2, '9902': 0, '9903': 0, '9904': 0},
            '20261223': {'9901': 3, '9902': 0, '9903': 0, '9904': 0},
            '20261224': {'9901': 4, '9902': 0, '9903': 0, '9904': 0},
        },
    }


class BuildAmbushDataTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def test_holiday_friday_and_lunar_new_year_dates(self):
        _, c26 = mod.parse_twse_holidays(H2026.read_bytes())
        _, c27 = mod.parse_twse_holidays(H2027.read_bytes())
        closed = c26 | c27
        d84 = mod.compute_dates('2026-12-25', closed)
        self.assertEqual(d84['prev_close_date'], '2026-12-18')
        self.assertEqual(d84['last_close_date'], '2026-12-24')
        self.assertEqual(d84['week_days'], ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'])
        self.assertEqual(d84['window_days'], ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'])

        d_ny = mod.compute_dates('2027-01-01', closed)
        self.assertEqual(d_ny['prev_close_date'], '2026-12-24')
        self.assertEqual(d_ny['last_close_date'], '2026-12-31')
        self.assertEqual(d_ny['week_days'], ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'])
        self.assertEqual(d_ny['window_days'], ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'])

        d_cny = mod.compute_dates('2026-02-20', closed)
        self.assertEqual(d_cny['week_days'], [])
        self.assertEqual(d_cny['last_close_date'], '2026-02-11')
        self.assertEqual(d_cny['prev_close_date'], '2026-02-06')
        self.assertEqual(d_cny['window_days'], ['2026-02-23', '2026-02-24', '2026-02-25', '2026-02-26'])

        with self.assertRaises(ValueError):
            mod.compute_dates('2026-12-24', closed)

    def test_end_to_end_with_frozen_ambush_picks_v1_0_0(self):
        st = base_state()
        out = self.root / 'data'
        manifest = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out, cache_dir=self.root / 'cache',
            holiday_files=[H2026, H2027], episode='ep84', spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st), sleep=lambda _: None,
            now_taipei=lambda: dt.datetime(2026, 12, 24, 21, 30, tzinfo=TAIPEI),
        )
        self.assertEqual(manifest['schema'], 'ambush-data/v1')
        self.assertTrue(manifest['institutional_complete'])
        self.assertIn('light', manifest['files'])
        self.assertTrue((out / '6-選股料-5-備用輕量.csv').is_file())
        # Verify generated light file works standalone with ambush-picks-v1.0.1.py
        lo = self.root / 'data-light-only'
        lo.mkdir()
        shutil.copy2(out / '6-選股料-0-資料說明.json', lo / '6-選股料-0-資料說明.json')
        shutil.copy2(out / '6-選股料-5-備用輕量.csv', lo / '6-選股料-5-備用輕量.csv')
        lo_res = subprocess.run(
            [sys.executable, '-I', str(ROOT / 'podcast/app-tools/ambush-picks/ambush-picks-v1.0.1.py'),
             '查', '--data', str(lo), '--事件'],
            capture_output=True, text=True,
        )
        self.assertEqual(lo_res.returncode, 0, lo_res.stdout + lo_res.stderr)
        self.assertIn('9901', lo_res.stdout)

        # Check market Decimal buckets & financial missing gross margin
        with (out / '6-選股料-1-全市場.csv').open(encoding='utf-8-sig') as f:
            mk = {r['代號']: r for r in csv.DictReader(f)}
        self.assertEqual(mk['9901']['屬於'], '安靜')
        self.assertEqual(mk['9902']['這週漲跌%'], '3.00')
        self.assertEqual(mk['9902']['屬於'], '安靜')
        self.assertEqual(mk['9903']['屬於'], '動能')
        self.assertEqual(mk['9904']['屬於'], '反轉')

        with (out / '6-選股料-3-財報.csv').open(encoding='utf-8-sig') as f:
            fin_reader = csv.DictReader(f)
            fin = {r['代號']: r for r in fin_reader}
            self.assertIn('2026年11月營收(千元)', fin_reader.fieldnames)
            self.assertIn('2026第三季營收(千元)', fin_reader.fieldnames)
        self.assertEqual(fin['9904']['2026第三季毛利率%'], '沒有')
        self.assertIn('金融業', fin['9904']['備註'])

        # Run frozen ambush-picks-v1.0.0.py against generated dataset
        picks = {
            '結果': '選股', '誰選的': '寫稿對話', '模型': 'test-model', '本人說好': '還沒', '空手原因': '',
            '候選池': [
                {'代號': '9901', '怎麼找到的': '下週有法說或公告', '完整研究過': '是', '原因': '法說前觀察'},
                {'代號': '9902', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '同業比較'},
            ],
            '入選': [{
                '代號': '9901', '入選理由': '估值穩定且下週法說', '下週催化': '營運說明',
                '催化日期': '2026-12-29', '催化出處': 'https://mopsov.twse.com.tw/mops/web/t100sb02_1',
                '和同業比': '毛利率高於同業乙測科', '失效條件': '法說下修展望',
            }],
        }
        pp = self.root / 'picks.json'
        pp.write_text(json.dumps(picks, ensure_ascii=False), encoding='utf-8')
        empty = self.root / 'empty'
        empty.mkdir()
        r = subprocess.run(
            [sys.executable, '-I', str(PICK_TOOL), '檢查', '--data', str(out), '--picks', str(pp), '--json'],
            cwd=empty, capture_output=True, text=True,
        )
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertTrue(json.loads(r.stdout)['ok'])

        # Q1 period header dynamically switches to 第一季
        st_q1 = {
            'calls': [], 'rev_ym': '11504',
            'twse_prices': {
                '20260515': [('9901', '甲測電', '100.00')],
                '20260522': [('9901', '甲測電', '101.00')],
            },
            'tpex_prices': {
                '20260515': [('9905', '戊測櫃', '20.00')],
                '20260522': [('9905', '戊測櫃', '20.50')],
            },
            't86_trust': {f'202605{d}': {'9901': 1} for d in ('18', '19', '20', '21', '22')},
        }
        out_q1 = self.root / 'data-q1'
        mod.build_ambush_data(
            air_date='2026-05-22', out_dir=out_q1, cache_dir=self.root / 'cache-q1',
            holiday_files=[H2026], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st_q1), sleep=lambda _: None,
        )
        with (out_q1 / '6-選股料-3-財報.csv').open(encoding='utf-8-sig') as f:
            header = next(csv.reader(f))
        self.assertIn('2026年4月營收(千元)', header)
        self.assertIn('2026第一季營收(千元)', header)

    def test_last_day_t86_and_tpex_never_cached_while_mops_cached(self):
        st = base_state()
        cache = self.root / 'cache'
        t1 = dt.datetime(2026, 12, 24, 18, 19, tzinfo=TAIPEI)
        t2 = dt.datetime(2026, 12, 24, 21, 17, tzinfo=TAIPEI)
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=self.root / 'run1', cache_dir=cache,
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st), sleep=lambda _: None, now_taipei=lambda: t1,
        )
        mops_calls_1 = sum(1 for u, _ in st['calls'] if 'ajax_t163sb04' in u)
        t86_last_1 = sum(1 for u, _ in st['calls'] if 'T86' in u and '20261224' in u)
        id_last_1 = sum(1 for u, _ in st['calls'] if 'dailyTrade' in u and '2026/12/24' in u)
        self.assertGreater(mops_calls_1, 0)
        self.assertEqual((t86_last_1, id_last_1), (1, 1))

        # Revise last-day T86 trust flow and run again with SAME cache_dir
        st['t86_trust']['20261224']['9901'] = 99
        m2 = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=self.root / 'run2', cache_dir=cache,
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st), sleep=lambda _: None, now_taipei=lambda: t2,
        )
        # Historical MOPS (6 of 8: 114Q3, 115Q2, 114Q2 x 2 markets) cached; current quarter (115Q3 x 2 markets) refreshed
        self.assertEqual(sum(1 for u, _ in st['calls'] if 'ajax_t163sb04' in u), mops_calls_1 + 2)
        self.assertEqual(sum(1 for u, _ in st['calls'] if 'T86' in u and '20261224' in u), 2)
        self.assertEqual(sum(1 for u, _ in st['calls'] if 'dailyTrade' in u and '2026/12/24' in u), 2)
        t86_src = next(s for s in m2['sources'] if s['欄位'] == '上市三大法人 2026-12-24')
        self.assertEqual(t86_src['狀態'], 'ok')
        self.assertEqual(t86_src['抓取時間'], '2026-12-24T21:17:00+08:00')
        hist_src = next(s for s in m2['sources'] if s['欄位'] == '上市季損益 2025Q3')
        self.assertEqual(hist_src['狀態'], 'cached')
        self.assertNotEqual(hist_src['抓取時間'], '2026-12-24T21:17:00+08:00')
        with (self.root / 'run2/6-選股料-1-全市場.csv').open(encoding='utf-8-sig') as f:
            mk2 = {r['代號']: r for r in csv.DictReader(f)}
        self.assertEqual(mk2['9901']['投信買賣超(張)'], str(1 + 2 + 3 + 99))

    def test_optional_failures_write_missing_and_required_close_fails_closed(self):
        st = base_state()
        st['fail_t86'] = {'20261224'}
        st['fail_news'] = True
        out = self.root / 'partial'
        m = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out, cache_dir=self.root / 'cache-p',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st), sleep=lambda _: None,
        )
        self.assertFalse(m['institutional_complete'])
        self.assertNotIn('news', m['files'])
        self.assertFalse((out / '6-選股料-4-重大公告.csv').exists())
        with (out / '6-選股料-1-全市場.csv').open(encoding='utf-8-sig') as f:
            mk = {r['代號']: r for r in csv.DictReader(f)}
        self.assertEqual(mk['9901']['外資買賣超(張)'], '沒有')
        self.assertEqual(mk['9901']['投信買賣超(張)'], '沒有')
        self.assertEqual(mk['9901']['自營商買賣超(張)'], '沒有')
        self.assertEqual(mk['9901']['三大法人合計(張)'], '沒有')
        self.assertEqual(mk['9901']['投信每日(張)'], '1 2 3 沒有')
        self.assertEqual(mk['9905']['外資買賣超(張)'], '20')
        t86_src = next(s for s in m['sources'] if s['欄位'] == '上市三大法人 2026-12-24')
        self.assertEqual(t86_src['狀態'], 'failed')
        self.assertIn('原因', t86_src)

        # Required close failure writes NO manifest
        st_bad = base_state()
        st_bad['fail_mi'] = {'20261224'}
        out_bad = self.root / 'fail-close'
        with self.assertRaises(RuntimeError):
            mod.build_ambush_data(
                air_date='2026-12-25', out_dir=out_bad, cache_dir=self.root / 'cache-f',
                holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
                fetcher=make_fake_fetcher(st_bad), sleep=lambda _: None,
            )
        self.assertFalse((out_bad / '6-選股料-0-資料說明.json').exists())

    def test_drive_feed_prepare_cycle_wait_and_formal_reader(self):
        import os
        from unittest.mock import patch

        # 1. prepare-drive-session.mjs: EP86 removes mainline wait & warns on stale ambush data; EP84 unchanged
        node_script = r"""
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { buildSession } from './podcast/tools/prepare-drive-session.mjs'

const [tmp] = process.argv.slice(1)
const sha = raw => createHash('sha256').update(raw).digest('hex')
const row = (p, obj) => {
  const raw = Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj))
  return { path: p, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') }
}
const makeSnap = (epNum, airDate, prevWed, prevFri, prevFriDate) => {
  const ep = `ep${epNum}`
  const entry = { episode: epNum, air_date: airDate, slot_type: 'fri', previous_published_episode: prevWed, status: 'in_production' }
  const wedEntry = { episode: epNum - 1, air_date: '2026-12-23', slot_type: 'wed', previous_published_episode: prevFri, status: 'published' }
  const friEntry = { episode: epNum - 2, air_date: prevFriDate, slot_type: 'fri', status: 'published' }
  const reg = { active_episode: ep, episodes: { [ep]: entry, [prevWed]: wedEntry, [prevFri]: friEntry } }
  const req = row(`${ep}/cowork/note.md`, 'research note')
  const pubCalls = row(`${prevFri}/published-calls.json`, { source: 'owner-ruled-card', verdict_source: 'recorded', calls: [] })
  const brief = {
    episode: ep, air_date: airDate, slot_type: 'fri', phase: 'research', data_as_of: '2026-12-24',
    required_inputs: [{ path: req.path, bytes: req.bytes, sha256: req.sha256 }],
  }
  return {
    episode: ep, active_episode: ep, registry_entry: entry, at_utc: '2026-12-25T07:35:00Z',
    identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' },
    files: [row('episode-registry.json', reg), req, pubCalls, row(`${ep}/cowork/brief.research.json`, brief)],
  }
}

// EP86: main pack has NO ambush files, warns about stale close date, removes mainline wait
const r86 = buildSession({ snapshot: makeSnap(86, '2026-12-25', 'ep85', 'ep84', '2026-12-18'), out: path.join(tmp, 'p86'), dataAsOf: '2026-12-24' })
assert.equal(r86.status, 'READY_PARTIAL')
const m86 = JSON.parse(fs.readFileSync(r86.manifest, 'utf8'))
assert.ok(m86.files.every(f => !f.file_name.startsWith('6-選股料-')))
const note86 = fs.readFileSync(path.join(tmp, 'p86/inbox/START-HERE-EP86.md'), 'utf8')
assert.ok(note86.includes('這集的選股料收盤日是 2026-12-24'))
assert.ok(note86.includes('就是上一次的，不要用'))
assert.ok(note86.includes('等到 16:20，或你讀到主包之後 10 分鐘，取較晚的那個'))
assert.ok(note86.includes('才寫空手，原因寫「選股料沒到」'))
assert.ok(!note86.includes('看失敗通知'))
assert.ok(!note86.includes('等下一批'))
assert.ok(note86.includes('EP86 起「偷偷埋伏」由你選，照 method/app-writing-rules.md'))
assert.ok(!note86.includes('17:20 補送後，請讀'))
assert.ok(!note86.includes('研究主線名單未發行'))
assert.ok(!note86.includes('盤後晚間正式選股尚未生成'))
assert.ok(note86.includes('只換 data.next 中「偷偷埋伏」那一列'))

// EP84: legacy mainline note preserved
const r84 = buildSession({ snapshot: makeSnap(84, '2026-12-25', 'ep83', 'ep82', '2026-12-18'), out: path.join(tmp, 'p84'), dataAsOf: '2026-12-24' })
const note84 = fs.readFileSync(path.join(tmp, 'p84/inbox/START-HERE-EP84.md'), 'utf8')
assert.ok(note84.includes('17:20 補送後，請讀'))
console.log('OK')
"""
        nr = subprocess.run(
            ['node', '--input-type=module', '-e', node_script, str(self.root / 'node')],
            cwd=ROOT, capture_output=True, text=True,
        )
        self.assertEqual(nr.returncode, 0, nr.stdout + nr.stderr)

        # 2. drive-cycle.py separate post-feed ambush batch (Pack 1 ready, Pack 2 update, build fail, timeout, duplicate name)
        dc_spec = importlib.util.spec_from_file_location('drive_cycle_test_mod', ROOT / 'podcast/tools/drive-cycle.py')
        dc = importlib.util.module_from_spec(dc_spec)
        dc_spec.loader.exec_module(dc)

        ambush_dir = self.root / 'dc-runs/2026-12-25-ambush-feed-1'
        st = base_state()
        st['fail_t86'] = {'20261224'}
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=ambush_dir, cache_dir=self.root / 'dc-cache',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st), sleep=lambda _: None,
        )

        class DoneProc:
            def __init__(self, rc=0, delay=False):
                self.rc = rc
                self.delay = delay
                self.killed = False
            def poll(self):
                return self.rc if not self.delay and not self.killed else (self.rc if self.killed else None)
            def wait(self, timeout=None):
                if self.delay and not self.killed:
                    raise subprocess.TimeoutExpired('ambush', timeout or 0)
                return self.rc
            def terminate(self):
                self.killed = True
            def kill(self):
                self.killed = True

        state_root = self.root / 'dc-state'
        state_root.mkdir()
        alerts = []
        def fake_alert(cmd, capture_output=True, text=True, timeout=30, check=True):
            alerts.append(cmd[-1])
            return subprocess.CompletedProcess(cmd, 0, '{"action":"sent"}', '')

        uploaded_manifests = []
        def make_fake_uploader(status='DONE', err=None):
            def run_up(cmd, capture_output=True, text=True, timeout=120):
                mf = Path(cmd[cmd.index('--manifest') + 1])
                rcp = Path(cmd[cmd.index('--receipt') + 1])
                uploaded_manifests.append(json.loads(mf.read_text(encoding='utf-8')))
                payload = {'status': status}
                if err:
                    payload['error'] = err
                rcp.write_text(json.dumps(payload), encoding='utf-8')
                return subprocess.CompletedProcess(cmd, 0 if status == 'DONE' else 3, '', '')
            return run_up

        class EmptyReader:
            def children(self, parent): return []
            def raw(self, meta): return b''
            def close(self): pass

        # 2a. Pack 1 finishes on round 1 -> deliver_ambush_batch still waits, stamps EP86 line 1, uploads 7 files (manifest last, publish_last: False)
        job_ok = {
            'proc': DoneProc(0), 'log_fh': None, 'log_path': self.root / 'a1.log',
            'out_dir': ambush_dir, 'started': 0.0, 'air_date': '2026-12-25', 'feed_number': 1, 'spawn_error': None,
        }
        with patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}):
            res1 = dc.deliver_ambush_batch(job_ok, state_root, episode='ep86', reader_factory=EmptyReader, uploader_runner=make_fake_uploader('DONE'), alert_runner=fake_alert)
        self.assertEqual(res1['status'], 'DONE')
        self.assertEqual(len(res1['files']), 7)
        self.assertEqual(uploaded_manifests[-1]['files'][-1]['relative_path'], '6-選股料-0-資料說明.json')
        self.assertTrue(all(f['operation'] == 'update_or_create_unique' and f.get('publish_last') is False for f in uploaded_manifests[-1]['files']))
        self.assertTrue((ambush_dir / '6-選股料-0-先看說明.md').read_text(encoding='utf-8').startswith('# EP86 選股料（播出日 2026-12-25，收盤日 2026-12-24）'))

        # 2b. Pack 2 refreshes ambush files in place (T86 complete)
        ambush_dir2 = self.root / 'dc-runs/2026-12-25-ambush-feed-2'
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=ambush_dir2, cache_dir=self.root / 'dc-cache',
            holiday_files=[H2026, H2027], feed_number=2, spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(base_state()), sleep=lambda _: None,
        )
        job_p2 = {**job_ok, 'out_dir': ambush_dir2, 'feed_number': 2}
        with patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}):
            res2 = dc.deliver_ambush_batch(job_p2, state_root, episode='ep86', reader_factory=EmptyReader, uploader_runner=make_fake_uploader('DONE'), alert_runner=fake_alert)
        self.assertEqual(res2['status'], 'DONE')
        self.assertEqual(len(res2['files']), 7)

        # 2c. Build failure -> alerts once with reason
        sr_f = self.root / 'dc-state-fail'; sr_f.mkdir()
        fail_log = self.root / 'fail.log'
        fail_log.write_text('STOPPED: 缺收盤\n', encoding='utf-8')
        job_fail = {**job_ok, 'proc': DoneProc(2), 'log_path': fail_log}
        res_f = dc.deliver_ambush_batch(job_fail, sr_f, episode='ep86', reader_factory=EmptyReader, uploader_runner=make_fake_uploader('DONE'), alert_runner=fake_alert)
        self.assertEqual(res_f['status'], 'BUILD_FAILED')
        self.assertIn('缺收盤', res_f['reason'])
        self.assertEqual(len(alerts), 1)

        # 2d. Build timeout -> kills child, marks 逾時已停止 (not 還在跑), alerts once
        sr_to = self.root / 'dc-state-to'; sr_to.mkdir()
        slow = DoneProc(0, delay=True)
        job_to = {**job_ok, 'proc': slow}
        res_to = dc.deliver_ambush_batch(job_to, sr_to, episode='ep86', wait_seconds=1, reader_factory=EmptyReader, uploader_runner=make_fake_uploader('DONE'), alert_runner=fake_alert)
        self.assertEqual(res_to['status'], 'TIMEOUT')
        self.assertIn('逾時已停止', res_to['state_label'])
        self.assertNotIn('還在跑', res_to['state_label'])
        self.assertTrue(slow.killed)
        self.assertEqual(len(alerts), 2)

        # 2e. Duplicate Drive filename (FILE_NAME_AMBIGUOUS) -> caught in preflight BEFORE any write, alerts once
        sr_dup = self.root / 'dc-state-dup'; sr_dup.mkdir()
        class DupReader:
            def children(self, parent):
                return [
                    {'id': 'd1', 'name': '6-選股料-1-全市場.csv', 'mime_type': 'text/csv', 'trashed': False},
                    {'id': 'd2', 'name': '6-選股料-1-全市場.csv', 'mime_type': 'text/csv', 'trashed': False},
                ]
            def raw(self, meta): return b''
            def close(self): pass
        res_dup = dc.deliver_ambush_batch(job_ok, sr_dup, episode='ep86', reader_factory=DupReader, uploader_runner=self.fail, alert_runner=fake_alert)
        self.assertEqual(res_dup['status'], 'PREFLIGHT_FAILED')
        self.assertIn('FILE_NAME_AMBIGUOUS', res_dup['reason'])
        self.assertFalse(res_dup['mixed_state'])
        self.assertEqual(len(alerts), 3)

        # 3. formal-reader.py collects data/ambush-results/ep86.md only when present (no :missing gap)
        fr_spec = importlib.util.spec_from_file_location('fr_mod', ROOT / 'podcast/tools/lib/drive-session/formal-reader.py')
        fr = importlib.util.module_from_spec(fr_spec)
        fr_spec.loader.exec_module(fr)
        fake_formal = self.root / 'formal'
        (fake_formal / 'ep86/cowork').mkdir(parents=True)
        (fake_formal / 'episode-registry.json').write_text(json.dumps({
            'active_episode': 'ep86',
            'episodes': {'ep86': {'episode': 86, 'air_date': '2026-12-25', 'slot_type': 'fri', 'status': 'in_production'}},
        }), encoding='utf-8')
        req_fr = {'episode': 'ep86', 'air_date': '2026-12-25', 'slot': 'fri'}
        with patch.object(fr, 'source_context', return_value=({'instance/name': 'jcv-dev', 'project/project-id': 'p'}, fake_formal)):
            snap_absent = fr.collect(req_fr)
            self.assertFalse(any('data/ambush-results/ep86.md' in g for g in snap_absent['gaps']))
            self.assertFalse(any(f['path'] == 'data/ambush-results/ep86.md' for f in snap_absent['files']))

            res_file = fake_formal / 'data/ambush-results/ep86.md'
            res_file.parent.mkdir(parents=True)
            res_file.write_text('## 偷偷埋伏\n- 結果：空手\n', encoding='utf-8')
            snap_present = fr.collect(req_fr)
            found = next(f for f in snap_present['files'] if f['path'] == 'data/ambush-results/ep86.md')
            self.assertEqual(found['sha256'], sha(res_file.read_bytes()))

    def test_retries_conf_blank_optional_schema_and_archived_2027(self):
        # 1. Close fails twice then succeeds on 3rd try; blank conf fails; empty 查無資料 listed as gap; bad roster schema degrades gracefully
        st = base_state()
        st['flaky_mi'] = {'20261224': 2}
        st['conf_blank_otc'] = True
        st['bad_roster_schema'] = True
        out = self.root / 'fix6-resilient'
        m = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out, cache_dir=self.root / 'fix6-rcache',
            spacing=0, mops_spacing=0, fetcher=make_fake_fetcher(st), sleep=lambda _: None,
        )
        by_f = {s['欄位']: s for s in m['sources']}
        self.assertEqual(by_f['上市收盤 2026-12-24']['狀態'], 'ok')
        self.assertEqual(by_f['上櫃法說會 2026-12']['狀態'], 'failed')
        self.assertEqual(by_f['上市公司名冊']['狀態'], 'failed')
        guide = (out / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('官方沒有這個數字，或是這次沒抓到', guide)
        self.assertIn('證交所晚上仍可能修正', guide)
        self.assertIn('重大公告官方一次只給一天', guide)

        # 2. 2027-01-01 uses archived 2026+2027 holiday schedules with NO --holidays flag; 查無資料 -> ok_未核日期 gap
        st27 = {
            'calls': [],
            'twse_prices': {
                '20261224': [('9901', '甲測電', '100.00')],
                '20261231': [('9901', '甲測電', '101.00')],
            },
            'tpex_prices': {
                '20261224': [('9905', '戊測櫃', '20.00')],
                '20261231': [('9905', '戊測櫃', '20.20')],
            },
            't86_trust': {f'202612{d}': {'9901': 1} for d in ('28', '29', '30', '31')},
        }
        out27 = self.root / 'fix6-2027'
        m27 = mod.build_ambush_data(
            air_date='2027-01-01', out_dir=out27, cache_dir=self.root / 'fix6-c27',
            spacing=0, mops_spacing=0, fetcher=make_fake_fetcher(st27), sleep=lambda _: None,
        )
        self.assertEqual(m27['prev_close_date'], '2026-12-24')
        self.assertEqual(m27['last_close_date'], '2026-12-31')
        self.assertEqual(m27['settle_end_date'], '2027-01-08')
        self.assertEqual(m27['window_days'], ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'])
        guide27 = (out27 / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('未核日期且 0 筆', guide27)
        self.assertIn('開獎起訖日：2026-12-31（四） 收盤到 2027-01-08（五） 收盤', guide27)

    def test_fix7_schedule_three_slots_and_ep86_skips_mainline_alert(self):
        import contextlib
        import io
        import runpy
        wrapper = runpy.run_path(str(ROOT / 'deploy/drive-feed-launchd-wrapper.py'))
        self.assertEqual(wrapper['SCHEDULE'], ((2, 15, 35), (4, 15, 35), (4, 18, 40)))
        self.assertEqual(wrapper['SLOT_KEYS'], {
            (2, 15, 35): ('wed', None), (4, 15, 35): ('fri', 1), (4, 18, 40): ('fri', 2),
        })
        self.assertNotIn((4, 17, 20), wrapper['SLOT_KEYS'])

        dc_spec = importlib.util.spec_from_file_location('dc_fix7', ROOT / 'podcast/tools/drive-cycle.py')
        dc = importlib.util.module_from_spec(dc_spec)
        dc_spec.loader.exec_module(dc)
        dc.DRIVE_API_BASE = 'http://127.0.0.1:9'

        for ep, air_date, expect_alert in (('ep86', '2027-01-01', False), ('ep84', '2026-12-25', True)):
            with self.subTest(ep=ep):
                base = self.root / f'fix7-{ep}'
                state = base / 'state'
                runs = base / 'runs'
                state.mkdir(parents=True)
                runs.mkdir(parents=True)
                y, mo, d = map(int, air_date.split('-'))
                done = {
                    'status': 'DONE', 'date': air_date, 'slot': 'fri', 'feed_number': 1,
                    'episode': ep, 'preparation': {'status': 'READY', 'episode': ep},
                    'upload': {'status': 'DONE', 'episode': ep},
                }

                class FakeClock(dt.datetime):
                    calls = 0

                    @classmethod
                    def now(cls, tz=None):
                        cls.calls += 1
                        hour, minute = (15, 40) if cls.calls <= 2 else (17, 30)
                        return cls(y, mo, d, hour - 8, minute, tzinfo=dt.timezone.utc).astimezone(tz)

                with patch.object(dc.datetime, 'datetime', FakeClock), \
                        patch.object(dc.platform, 'system', return_value='Darwin'), \
                        patch.object(dc, 'require_development_host'), \
                        patch.object(dc, 'execute_slot', return_value=done), \
                        patch.object(dc, 'after_feed', return_value=None), \
                        patch.object(dc, 'record_stop_alert') as alert, \
                        contextlib.redirect_stdout(io.StringIO()), \
                        contextlib.redirect_stderr(io.StringIO()):
                    dc.main(['--state-root', str(state), '--run-root', str(runs)])
                ml_alerts = [c for c in alert.call_args_list if c.args[0].get('feed_number') == 'mainline']
                self.assertEqual(len(ml_alerts), 1 if expect_alert else 0)

    def test_working_tree_method_headers_pass_prepare_fingerprint_check(self):
        node_script = r"""
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { buildSession } from './podcast/tools/prepare-drive-session.mjs'

const [tmp, methodRoot] = process.argv.slice(1)
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
const row = (rel, obj) => {
  const raw = Buffer.from(JSON.stringify(obj))
  return { path: rel, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') }
}
const reg = {
  active_episode: 'ep86',
  episodes: {
    ep84: { episode: 84, air_date: '2026-12-18', slot_type: 'fri', status: 'published' },
    ep86: { episode: 86, air_date: '2026-12-25', slot_type: 'fri', status: 'in_production', previous_published_episode: 'ep84' },
  },
}
const req = row('ep86/cowork/req.json', { ok: true })
const brief = {
  episode: 'ep86', air_date: '2026-12-25', slot_type: 'fri', phase: 'research', data_as_of: '2026-12-24',
  required_inputs: [{ path: req.path, bytes: req.bytes, sha256: req.sha256 }],
}
const snap = {
  episode: 'ep86', active_episode: 'ep86', registry_entry: reg.episodes.ep86, at_utc: '2026-12-25T07:35:00Z',
  identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' },
  files: [
    row('episode-registry.json', reg),
    req,
    row('ep84/published-calls.json', { source: 'owner-ruled-card', verdict_source: 'recorded', calls: [] }),
    row('ep86/cowork/brief.research.json', brief),
  ],
}
// dryrun=false triggers method header SHA verification against real working-tree methodRoot.
const res = buildSession({ snapshot: snap, out: path.join(tmp, 'out'), dataAsOf: '2026-12-24', dryrun: false, macLocal: false, methodRoot })
assert.ok(res.manifest)
console.log('OK')
"""
        nr = subprocess.run(
            ['node', '--input-type=module', '-e', node_script, str(self.root / 'method-check'), str(ROOT / 'podcast')],
            cwd=ROOT, capture_output=True, text=True,
        )
        self.assertEqual(nr.returncode, 0, nr.stdout + nr.stderr)

    def test_deliver_ambush_batch_real_uploader_end_to_end(self):
        import os
        import threading
        import re as _re
        import unittest.mock as _mock

        fake_spec = importlib.util.spec_from_file_location('jp21_fake_amb', ROOT / 'podcast/tests/test_drive_api_uploader.py')
        fake_drive = importlib.util.module_from_spec(fake_spec)
        fake_spec.loader.exec_module(fake_drive)

        dc_spec = importlib.util.spec_from_file_location('dc_real_up', ROOT / 'podcast/tools/drive-cycle.py')
        dc = importlib.util.module_from_spec(dc_spec)
        dc_spec.loader.exec_module(dc)

        class AmbHandler(fake_drive.Handler):
            def token(self, form):
                if getattr(self.fake, 'auth_fail', False):
                    return self.reply(400, {'error': 'invalid_grant'})
                return super().token(form)

            def patch_drive(self, path, query):
                m = _re.fullmatch(r'/upload/drive/v3/files/([A-Za-z0-9_-]+)', path)
                if not m or query.get('uploadType') != 'resumable':
                    return self.reply(405, {})
                sess = f'upd{len(self.fake.sessions)}'
                self.fake.sessions[sess] = {'update': m[1]}
                loc = f'http://127.0.0.1:{self.server.server_address[1]}/upload/drive/v3/files/{m[1]}?uploadType=resumable&upload_id={sess}'
                return self.reply(200, b'', {'Location': loc})

            def put_drive(self, path, query):
                sess = self.fake.sessions.get(query.get('upload_id'))
                if not sess or 'update' not in sess:
                    return super().put_drive(path, query)
                data = self.body()
                ident = sess['update']
                if getattr(self.fake, 'drop_update', False):
                    self.fake.files[ident]['data'] = data
                    self.close_connection = True
                    self.connection.shutdown(fake_drive.socket.SHUT_RDWR)
                    return
                self.fake.files[ident]['data'] = data
                self.fake.upload_order.append(self.fake.files[ident]['name'])
                return self.reply(200, self.fake.meta(ident))

        fake = fake_drive.FakeDrive()
        fake.files.clear()
        fake.upload_order = []
        fake.add('inbox', None, fake_drive.FOLDER, ident=dc.INBOX_FOLDER)
        orig_upload = fake.upload if hasattr(fake, 'upload') else None

        class TrackingServer(fake_drive.Server):
            pass

        server = TrackingServer(('127.0.0.1', 0), AmbHandler)
        server.fake = fake
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        base_url = f'http://127.0.0.1:{server.server_address[1]}'

        home = self.root / 'fake-home'
        sec = home / '.config/jcv/podcast-drive'
        sec.mkdir(parents=True)
        os.chmod(sec, 0o700)
        creds = sec / 'oauth.json'
        creds.write_text(json.dumps({
            'client_id': 'fake', 'client_secret': fake_drive.CLIENT_SECRET,
            'refresh_token': fake_drive.REFRESH, 'token_uri': base_url + '/token',
            'scope': fake_drive.DRIVE,
        }))
        os.chmod(creds, 0o600)

        amb1 = self.root / 'real-amb-1'
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=amb1, cache_dir=self.root / 'real-cache',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(base_state()), sleep=lambda _: None,
        )
        state_root = self.root / 'real-state'
        state_root.mkdir()
        alerts = []
        def fake_alert(cmd, capture_output=True, text=True, timeout=30, check=True):
            alerts.append(cmd[-1])
            return subprocess.CompletedProcess(cmd, 0, '{"action":"sent"}', '')

        class OkProc:
            def poll(self): return 0
            def wait(self, timeout=None): return 0
            def terminate(self): pass
            def kill(self): pass

        job1 = {
            'proc': OkProc(), 'log_fh': None, 'log_path': self.root / 'r1.log',
            'out_dir': amb1, 'started': 0.0, 'air_date': '2026-12-25', 'feed_number': 1, 'spawn_error': None,
        }

        with _mock.patch.dict(os.environ, {'HOME': str(home), 'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}), \
                _mock.patch.object(dc, 'DRIVE_API_BASE', base_url):
            # (a) Create all 7 files through REAL drive_api_uploader.py; manifest uploaded LAST
            res_create = dc.deliver_ambush_batch(job1, state_root, episode='ep86', alert_runner=fake_alert)
            self.assertEqual(res_create['status'], 'DONE', res_create)
            self.assertEqual(len(res_create['files']), 7)
            self.assertEqual(res_create['files'][-1], '6-選股料-0-資料說明.json')
            self.assertEqual(len(alerts), 0)
            inbox_items = {f['name']: f for f in fake.files.values() if dc.INBOX_FOLDER in f['parents']}
            self.assertEqual(len(inbox_items), 7)
            for fname in res_create['files']:
                self.assertEqual(inbox_items[fname]['data'], (amb1 / fname).read_bytes())

            # (b) Update only changed files; identical files skipped in preflight
            amb2 = self.root / 'real-amb-2'
            shutil.copytree(amb1, amb2)
            m2_path = amb2 / '6-選股料-0-資料說明.json'
            m2 = json.loads(m2_path.read_text(encoding='utf-8'))
            # Alter market CSV + update its sha/manifest
            mk_path = amb2 / '6-選股料-1-全市場.csv'
            mk_new = mk_path.read_bytes() + b'\n'
            mk_path.write_bytes(mk_new)
            m2['files']['market']['sha256'] = sha(mk_new)
            m2_path.write_text(json.dumps(m2, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
            job2 = {**job1, 'out_dir': amb2, 'feed_number': 2}
            fake.upload_order.clear()
            res_upd = dc.deliver_ambush_batch(job2, state_root, episode='ep86', alert_runner=fake_alert)
            self.assertEqual(res_upd['status'], 'DONE', res_upd)
            self.assertEqual(res_upd['files'], ['6-選股料-1-全市場.csv', '6-選股料-0-資料說明.json'])
            self.assertEqual(len(res_upd['skipped']), 5)
            self.assertEqual(fake.upload_order, ['6-選股料-1-全市場.csv', '6-選股料-0-資料說明.json'])

            # (c) Duplicate filename -> stopped before any write, alert sent without mixed_state
            fake.add('6-選股料-1-全市場.csv', dc.INBOX_FOLDER, 'text/csv', b'dup', ident='dupfile00001')
            fake.upload_order.clear()
            res_dup = dc.deliver_ambush_batch(job2, state_root, episode='ep86', alert_runner=fake_alert)
            self.assertEqual(res_dup['status'], 'PREFLIGHT_FAILED')
            self.assertIn('FILE_NAME_AMBIGUOUS', res_dup['reason'])
            self.assertEqual(fake.upload_order, [])
            self.assertNotIn('半新半舊', alerts[-1])
            fake.files.pop('dupfile00001')

            # (d) Expired/invalid OAuth token -> stopped before any write, alert sent
            fake.auth_fail = True
            res_auth = dc.deliver_ambush_batch(job2, state_root, episode='ep86', alert_runner=fake_alert)
            self.assertEqual(res_auth['status'], 'UPLOAD_FAILED')
            self.assertFalse(res_auth['mixed_state'])
            self.assertTrue(res_auth['non_retryable'])
            fake.auth_fail = False

            # (e) Dropped PUT mid-update -> retries once, fails, alerts with mixed_state warning
            mk_new2 = mk_new + b' '
            mk_path.write_bytes(mk_new2)
            m2['files']['market']['sha256'] = sha(mk_new2)
            m2_path.write_text(json.dumps(m2, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
            fake.drop_update = True
            res_drop = dc.deliver_ambush_batch(job2, state_root, episode='ep86', alert_runner=fake_alert)
            self.assertEqual(res_drop['status'], 'UPLOAD_FAILED')
            self.assertTrue(res_drop['mixed_state'])
            self.assertIn('半新半舊', alerts[-1])
            fake.drop_update = False

            # (f) Lock busy retries: succeeds once lock clears on 2nd try
            import contextlib
            attempts = {'n': 0}
            @contextlib.contextmanager
            def flaky_lock(root, key):
                attempts['n'] += 1
                yield attempts['n'] >= 2
            with _mock.patch.object(dc, 'writer_lock', flaky_lock):
                res_lock = dc.deliver_ambush_batch(job1, state_root, episode='ep86', lock_retries=2, lock_interval=0, sleep=lambda _: None, alert_runner=fake_alert)
            self.assertEqual(res_lock['status'], 'DONE')
            self.assertEqual(attempts['n'], 2)

    def test_main_ambush_vs_supplement_ordering_and_1708_receipt(self):
        import contextlib
        import io
        dc_spec = importlib.util.spec_from_file_location('dc_ord', ROOT / 'podcast/tools/drive-cycle.py')
        dc = importlib.util.module_from_spec(dc_spec)
        dc_spec.loader.exec_module(dc)

        class ReadyProc:
            def __init__(self, done): self.done = done
            def poll(self): return 0 if self.done else None
            def wait(self, timeout=None): return 0
            def terminate(self): pass
            def kill(self): pass

        def run_case(ep, air_date, clock_hm, proc_done):
            base = self.root / f'ord-{ep}-{clock_hm[0]}{clock_hm[1]}-{proc_done}'
            state = base / 'state'; runs = base / 'runs'
            state.mkdir(parents=True); runs.mkdir(parents=True)
            y, mo, d = map(int, air_date.split('-'))
            order = []
            done = {
                'status': 'DONE', 'date': air_date, 'slot': 'fri', 'feed_number': 1,
                'episode': ep, 'preparation': {'status': 'READY_PARTIAL', 'episode': ep, 'core_ready': False},
                'upload': {'status': 'DONE', 'episode': ep},
            }
            fake_job = {'proc': ReadyProc(proc_done), 'log_fh': None, 'log_path': base / 'a.log', 'out_dir': base / 'a', 'started': 0.0, 'air_date': air_date, 'feed_number': 1, 'spawn_error': None}
            class FakeClock(dt.datetime):
                calls = 0
                @classmethod
                def now(cls, tz=None):
                    cls.calls += 1
                    h, mi = (15, 40) if cls.calls == 1 else clock_hm
                    return cls(y, mo, d, h - 8, mi, tzinfo=dt.timezone.utc).astimezone(tz)
            def fake_deliver(*a, **kw):
                order.append(('ambush', kw.get('upload_timeout')))
                return {'status': 'DONE'}
            def fake_supp(*a, **kw):
                order.append(('supplement', None))
                return {'status': 'NO_NEW_FILES'}
            stderr_buf = io.StringIO()
            with patch.object(dc.datetime, 'datetime', FakeClock), \
                    patch.object(dc.platform, 'system', return_value='Darwin'), \
                    patch.object(dc, 'require_development_host'), \
                    patch.object(dc, 'DRIVE_API_BASE', None), \
                    patch.object(dc, 'start_ambush_build', return_value=fake_job), \
                    patch.object(dc, 'execute_slot', return_value=done), \
                    patch.object(dc, 'execute_supplement', side_effect=fake_supp), \
                    patch.object(dc, 'deliver_ambush_batch', side_effect=fake_deliver), \
                    patch.object(dc, 'after_feed', return_value=None) as af, \
                    patch.object(dc, 'record_stop_alert'), \
                    contextlib.redirect_stdout(io.StringIO()), \
                    contextlib.redirect_stderr(stderr_buf):
                dc.main(['--state-root', str(state), '--run-root', str(runs)])
            return order, af.called, stderr_buf.getvalue()

        # Early + already built -> ambush FIRST with 120s timeout
        order1, _, _ = run_case('ep86', '2027-01-01', (15, 50), True)
        self.assertEqual(order1, [('ambush', 120), ('supplement', None)])
        # Still running -> supplement FIRST, then ambush with 120s timeout
        order2, _, _ = run_case('ep86', '2027-01-01', (15, 50), False)
        self.assertEqual(order2, [('supplement', None), ('ambush', 120)])
        # After 16:20 -> supplement FIRST even if finished
        order3, _, _ = run_case('ep86', '2027-01-01', (16, 22), True)
        self.assertEqual(order3, [('supplement', None), ('ambush', 120)])
        # After 17:08: EP86 runs after_feed; EP84 keeps SKIPPED_BEFORE_MAINLINE
        _, af86, err86 = run_case('ep86', '2027-01-01', (17, 10), True)
        self.assertTrue(af86)
        self.assertNotIn('SKIPPED_BEFORE_MAINLINE', err86)
        _, af84, err84 = run_case('ep84', '2026-12-25', (17, 10), True)
        self.assertFalse(af84)
        self.assertIn('SKIPPED_BEFORE_MAINLINE', err84)

    def test_fix9_builder_deadline_fallback_feed2_settle_and_disposal(self):
        # 1. Settlement end dates across holidays
        _, c26 = mod.parse_twse_holidays(H2026.read_bytes())
        _, c27 = mod.parse_twse_holidays((ROOT / 'podcast/tools/lib/twse-holiday-schedule/holidaySchedule-2027.json').read_bytes())
        closed = c26 | c27
        self.assertEqual(mod.compute_dates('2026-12-25', closed)['settle_end_date'], '2026-12-31')
        self.assertEqual(mod.compute_dates('2027-01-01', closed)['settle_end_date'], '2027-01-08')
        self.assertEqual(mod.compute_dates('2027-02-05', closed)['settle_end_date'], '2027-02-12')

        # 2. First run builds cache & includes disposal table (common stocks only, sorted, 5 cols)
        cache = self.root / 'fix9-cache'
        out1 = self.root / 'fix9-out1'
        st1 = base_state()
        st1['inc_timeouts'] = []
        m1 = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out1, cache_dir=cache,
            deadline_seconds=5.0, spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st1), sleep=lambda _: None,
            now_mono=lambda: 0.0,
        )
        self.assertTrue(all(t <= 5.0 for _, _, _, t in st1['inc_timeouts']))
        by_f1 = {s['欄位']: s for s in m1['sources']}
        self.assertGreater(by_f1['上市季損益 2026Q3']['筆數'], 0)
        g1 = (out1 / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('| 代號 | 名稱 | 市場 | 處置期間 | 撮合 |', g1)
        self.assertIn('| 9903 | 丙測工 | 上市 | 12/21 到 12/30 | 約每 2 分鐘 |', g1)
        self.assertIn('| 9905 | 戊測櫃 | 上櫃 | 12/24 到 12/31 | 約每 25 分鐘 |', g1)
        self.assertNotIn('099999', g1)
        self.assertNotIn('99051', g1)
        self.assertNotIn('| 9902 |', g1)
        self.assertLess(g1.index('| 9903 |'), g1.index('| 9905 |'))

        # 3. Second run (feed_number=2): current quarter fails -> cached_fallback with timestamp; punish bad title -> 缺件
        st2 = base_state()
        st2['fail_inc_cur'] = True
        st2['fail_t86'] = {'20261224'}
        st2['punish_override'] = {'stat': 'OK', 'title': '錯誤標題', 'fields': [], 'data': []}
        out2 = self.root / 'fix9-out2'
        m2 = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out2, cache_dir=cache,
            feed_number=2, spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st2), sleep=lambda _: None,
        )
        by_f2 = {s['欄位']: s for s in m2['sources']}
        self.assertEqual(by_f2['上市季損益 2026Q3']['狀態'], 'cached_fallback')
        self.assertEqual(by_f2['上市處置股票']['狀態'], 'failed')
        g2 = (out2 / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('今日無下一包', g2)
        self.assertNotIn('下一包補齊', g2)
        self.assertIn('改用', g2)
        self.assertIn('缺件：上市處置股票', g2)
        # 4. Deadline expired -> optional skipped cleanly, close prices still produce valid dataset
        t_seq = iter([0.0] * 15 + [999.0] * 200)
        out3 = self.root / 'fix9-out3'
        m3 = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out3, cache_dir=self.root / 'fix9-empty-cache',
            deadline_seconds=10.0, spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(base_state()), sleep=lambda _: None,
            now_mono=lambda: next(t_seq, 999.0),
        )
        self.assertTrue((out3 / '6-選股料-0-資料說明.json').is_file())
        self.assertTrue(any(s.get('原因') == '超過時限未抓' for s in m3['sources']))

    def test_twt49u_start_date_and_period_verification(self):
        st = base_state()
        st['twt49u_override'] = {'stat': 'OK', 'strDate': '20261223', 'endDate': '20261224', 'data': []}
        st['conf_wrong_month'] = True
        st['inc_wrong_period'] = True
        out = self.root / 'fix5-out'
        cache = self.root / 'fix5-cache'
        m = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out, cache_dir=cache,
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st), sleep=lambda _: None,
        )
        # 1. URL must use startDate= (not strDate=)
        twt_urls = [u for u, _ in st['calls'] if 'TWT49U' in u]
        self.assertEqual(len(twt_urls), 1)
        self.assertIn('startDate=20261219', twt_urls[0])
        self.assertIn('endDate=20261224', twt_urls[0])
        self.assertNotIn('strDate=', twt_urls[0])

        by_field = {s['欄位']: s for s in m['sources']}
        # 2. Mismatched TWT49U range even with stat=OK -> failed + warning in manifest & guide md
        self.assertEqual(by_field['上市本週除權息']['狀態'], 'failed')
        self.assertIn('這週除權息沒抓到，漲跌可能沒有還原', by_field['上市本週除權息']['原因'])
        self.assertIn('這週除權息沒抓到，漲跌可能沒有還原', (out / '6-選股料-0-先看說明.md').read_text(encoding='utf-8'))

        # 3. Wrong conference month & wrong income quarter -> failed and not cached
        self.assertEqual(by_field['上市法說會 2026-12']['狀態'], 'failed')
        self.assertEqual(by_field['上市季損益 2026Q3']['狀態'], 'failed')
        self.assertFalse((cache / 'inc-sii-115Q3.html').exists())

        # 4. Endpoints without verifiable date report ok_未核日期 (not ok)
        self.assertEqual(by_field['上櫃除權息預告']['狀態'], 'ok_未核日期')
        self.assertEqual(by_field['上市股東會']['狀態'], 'ok_未核日期')

    def test_fix10_disposal_date_range_and_slash_format(self):
        def make_jan_state(punish_roc_date):
            st = {
                'calls': [],
                'twse_prices': {
                    '20261231': [('9901', '甲測電', '100.00'), ('9903', '丙測工', '50.00')],
                    '20270108': [('9901', '甲測電', '101.00'), ('9903', '丙測工', '50.50')],
                },
                'tpex_prices': {
                    '20261231': [('9905', '戊測櫃', '20.00')],
                    '20270108': [('9905', '戊測櫃', '20.20')],
                },
                't86_trust': {f'2027010{d}': {'9901': 1} for d in ('4', '5', '6', '7', '8')},
                'punish_override': {
                    'stat': 'OK',
                    'title': f'公布處置有價證券資訊 ({punish_roc_date} 至 116/01/15)\n資訊更新日期：{punish_roc_date}',
                    'fields': ['編號', '公布日期', '證券代號', '證券名稱', '累計', '處置條件', '處置起迄時間', '處置措施', '處置內容', '備註'],
                    'data': [[1, '116/01/07', '9903', '丙測工', 1, '連續三次', '116/01/08～116/01/15', '第一次處置', '約每二分鐘撮合一次', '']],
                },
            }
            return st

        now_jan8 = lambda: dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI)
        # 1. Previous trading day (1/7) is accepted and shown as 證交所 1/7 更新 with slash period format
        out_ok = self.root / 'fix10-ok'
        m_ok = mod.build_ambush_data(
            air_date='2027-01-08', out_dir=out_ok, cache_dir=self.root / 'fix10-cache',
            spacing=0, mops_spacing=0, fetcher=make_fake_fetcher(make_jan_state('116/01/07')),
            sleep=lambda _: None, now_taipei=now_jan8,
        )
        by_ok = {s['欄位']: s for s in m_ok['sources']}
        self.assertEqual(by_ok['上市處置股票']['狀態'], 'ok')
        g_ok = (out_ok / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('## 處置股票（證交所 1/7 更新；櫃買最新公布 12/23）', g_ok)
        self.assertIn('| 9903 | 丙測工 | 上市 | 1/8 到 1/15 | 約每 2 分鐘 |', g_ok)
        self.assertNotIn('01-08 到 01-15', g_ok)

        # 2. Older (1/6) -> failed / 缺件, other files still generated
        out_old = self.root / 'fix10-old'
        m_old = mod.build_ambush_data(
            air_date='2027-01-08', out_dir=out_old, cache_dir=self.root / 'fix10-cache',
            spacing=0, mops_spacing=0, fetcher=make_fake_fetcher(make_jan_state('116/01/06')),
            sleep=lambda _: None, now_taipei=now_jan8,
        )
        self.assertEqual({s['欄位']: s for s in m_old['sources']}['上市處置股票']['狀態'], 'failed')
        g_old = (out_old / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('缺件：上市處置股票', g_old)
        for fn in ('6-選股料-1-全市場.csv', '6-選股料-2-下週事件.csv', '6-選股料-3-財報.csv', '6-選股料-0-資料說明.json'):
            self.assertTrue((out_old / fn).is_file())

        # 3. Newer than fetch day (1/9) -> failed / 缺件, other files still generated
        out_new = self.root / 'fix10-new'
        m_new = mod.build_ambush_data(
            air_date='2027-01-08', out_dir=out_new, cache_dir=self.root / 'fix10-cache',
            spacing=0, mops_spacing=0, fetcher=make_fake_fetcher(make_jan_state('116/01/09')),
            sleep=lambda _: None, now_taipei=now_jan8,
        )
        self.assertEqual({s['欄位']: s for s in m_new['sources']}['上市處置股票']['狀態'], 'failed')
        self.assertIn('缺件：上市處置股票', (out_new / '6-選股料-0-先看說明.md').read_text(encoding='utf-8'))

    def test_fix11_early_retry_unknown_preflight_disposal_coverage_and_partial_flows(self):
        import contextlib
        import io
        dc_spec = importlib.util.spec_from_file_location('dc_fix11', ROOT / 'podcast/tools/drive-cycle.py')
        dc = importlib.util.module_from_spec(dc_spec)
        dc_spec.loader.exec_module(dc)

        # 1. Major 1: early failure defers alert and retries after supplement; non_retryable stops & alerts once
        class DoneProc:
            def poll(self): return 0
            def wait(self, timeout=None): return 0
            def terminate(self): pass
            def kill(self): pass

        def run_early_retry(seq):
            base = self.root / f'f11-er-{len(seq)}-{seq[0]["status"]}-{seq[0].get("non_retryable", False)}'
            state = base / 'state'; runs = base / 'runs'
            state.mkdir(parents=True); runs.mkdir(parents=True)
            calls = []
            alerts = []
            done = {
                'status': 'DONE', 'date': '2027-01-01', 'slot': 'fri', 'feed_number': 1,
                'episode': 'ep86', 'preparation': {'status': 'READY_PARTIAL', 'episode': 'ep86', 'core_ready': False},
                'upload': {'status': 'DONE', 'episode': 'ep86'},
            }
            fake_job = {'proc': DoneProc(), 'log_fh': None, 'log_path': base / 'a.log', 'out_dir': base / 'a', 'started': 0.0, 'air_date': '2027-01-01', 'feed_number': 1, 'spawn_error': None}
            class FakeClock(dt.datetime):
                n = 0
                @classmethod
                def now(cls, tz=None):
                    cls.n += 1
                    h, mi = (15, 40) if cls.n == 1 else (15, 50)
                    return cls(2027, 1, 1, h - 8, mi, tzinfo=dt.timezone.utc).astimezone(tz)
            def fake_deliver(*a, **kw):
                res = seq[len(calls)]
                calls.append(('ambush', kw.get('upload_timeout'), kw.get('notify_on_failure')))
                if res['status'] != 'DONE' and (kw.get('notify_on_failure') or res.get('non_retryable')):
                    alerts.append(res['status'])
                return res
            with patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}), \
                    patch.object(dc.datetime, 'datetime', FakeClock), \
                    patch.object(dc.platform, 'system', return_value='Darwin'), \
                    patch.object(dc, 'require_development_host'), \
                    patch.object(dc, 'DRIVE_API_BASE', None), \
                    patch.object(dc, 'start_ambush_build', return_value=fake_job), \
                    patch.object(dc, 'execute_slot', return_value=done), \
                    patch.object(dc, 'execute_supplement', return_value={'status': 'NO_NEW_FILES'}), \
                    patch.object(dc, 'deliver_ambush_batch', side_effect=fake_deliver), \
                    patch.object(dc, 'after_feed', return_value=None), \
                    patch.object(dc, 'record_stop_alert'), \
                    contextlib.redirect_stdout(io.StringIO()), \
                    contextlib.redirect_stderr(io.StringIO()):
                dc.main(['--state-root', str(state), '--run-root', str(runs)])
            return calls, alerts

        c1, a1 = run_early_retry([
            {'status': 'UPLOAD_FAILED', 'non_retryable': False},
            {'status': 'UPLOAD_FAILED', 'non_retryable': False},
        ])
        self.assertEqual(c1, [('ambush', 120, False), ('ambush', 120, True)])
        self.assertEqual(a1, ['UPLOAD_FAILED'])
        c2, a2 = run_early_retry([
            {'status': 'PREFLIGHT_FAILED', 'non_retryable': True},
        ])
        self.assertEqual(c2, [('ambush', 120, False)])
        self.assertEqual(a2, ['PREFLIGHT_FAILED'])

        # 2. Minor 1 & 2: UNKNOWN waits & re-lists before retry; preflight leaving < 10s returns PREFLIGHT_TIMEOUT
        amb_dir = self.root / 'f11-amb'
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=amb_dir, cache_dir=self.root / 'f11-cache',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(base_state()), sleep=lambda _: None,
        )
        state_root = self.root / 'f11-state'; state_root.mkdir()
        job = {'proc': DoneProc(), 'log_fh': None, 'log_path': self.root / 'f11.log', 'out_dir': amb_dir, 'started': 0.0, 'air_date': '2026-12-25', 'feed_number': 1, 'spawn_error': None}
        all_names = [
            '6-選股料-1-全市場.csv', '6-選股料-2-下週事件.csv', '6-選股料-3-財報.csv',
            '6-選股料-4-重大公告.csv', '6-選股料-5-備用輕量.csv', '6-選股料-0-先看說明.md', '6-選股料-0-資料說明.json',
        ]
        sleeps = []
        reader_calls = {'n': 0}
        class ReListReader:
            def children(self, parent):
                reader_calls['n'] += 1
                if reader_calls['n'] == 1:
                    return []
                return [{'id': f'id{i}', 'name': n, 'mime_type': dc.AMBUSH_FEED_MIMES[n], 'trashed': False} for i, n in enumerate(all_names)]
            def raw(self, meta):
                return (amb_dir / meta['name']).read_bytes()
            def close(self): pass
        def unknown_uploader(cmd, **kw):
            rcp = Path(cmd[cmd.index('--receipt') + 1])
            rcp.write_text(json.dumps({'status': 'STOPPED', 'write_state': 'UNKNOWN', 'error': 'UPLOAD_RESULT_UNKNOWN'}), encoding='utf-8')
            return subprocess.CompletedProcess(cmd, 3, '', '')
        alerts_m = []
        res_unk = dc.deliver_ambush_batch(
            job, state_root, episode='ep86', upload_timeout=60, unknown_wait=5,
            reader_factory=ReListReader, uploader_runner=unknown_uploader,
            sleep=lambda s: sleeps.append(s),
            alert_runner=lambda cmd, **kw: (alerts_m.append(cmd[-1]), subprocess.CompletedProcess(cmd, 0, '{"action":"sent"}', ''))[1],
        )
        self.assertEqual(res_unk['status'], 'DONE')
        self.assertEqual(sleeps, [5])
        self.assertEqual(reader_calls['n'], 2)
        self.assertEqual(alerts_m, [])

        pf_now = [0.0]
        pf_upload_calls = []

        class SlowPreflightReader:
            def children(self, parent):
                pf_now[0] = 55.0
                return []
            def raw(self, meta): return b''
            def close(self): pass

        def record_uploader(cmd, **kw):
            pf_upload_calls.append(cmd)
            return subprocess.CompletedProcess(cmd, 0, '', '')

        with patch.object(dc.time, 'monotonic', side_effect=lambda: pf_now[0]):
            res_pf = dc.deliver_ambush_batch(
                job, state_root, episode='ep86', upload_timeout=60,
                reader_factory=SlowPreflightReader, uploader_runner=record_uploader,
                alert_runner=lambda cmd, **kw: (alerts_m.append(cmd[-1]), subprocess.CompletedProcess(cmd, 0, '{"action":"sent"}', ''))[1],
            )
        self.assertEqual(len(pf_upload_calls), 0)
        self.assertEqual(res_pf['status'], 'PREFLIGHT_TIMEOUT')
        self.assertFalse(res_pf['mixed_state'])
        self.assertIn('沒動到 Drive', res_pf['reason'])

        # 3. Minor 4 & 5: disposal missing fields / unreadable rows -> failed; separate market dates in closing bullet
        st_bad_d = base_state()
        st_bad_d['punish_override'] = {
            'stat': 'OK',
            'title': '公布處置有價證券資訊 (115/12/24 至 115/12/28)\n資訊更新日期：115/12/24',
            'fields': ['編號', '錯誤欄'],
            'data': [[1, 'bad']],
        }
        out_bd = self.root / 'f11-bad-disp'
        m_bd = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out_bd, cache_dir=self.root / 'f11-cache',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st_bad_d), sleep=lambda _: None,
        )
        self.assertEqual({s['欄位']: s for s in m_bd['sources']}['上市處置股票']['狀態'], 'failed')
        self.assertIn('缺件：上市處置股票', (out_bd / '6-選股料-0-先看說明.md').read_text(encoding='utf-8'))
        g_sep = (amb_dir / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('上市 12/24、上櫃 12/23 以前沒有被公布', g_sep)

        # 4. Minor 6: 120-stock fake roster (9101..9220) coverage thresholds
        codes120 = [f'{i}' for i in range(9101, 9221)]
        def make_120_fetcher(close_keep, flow_keep):
            base_f = make_fake_fetcher(base_state())
            def f(url, data=None, headers=None, timeout=30.0):
                if 't187ap03_L' in url:
                    return json.dumps([{'公司代號': c, '公司簡稱': f'假{c}'} for c in codes120], ensure_ascii=False).encode('utf-8')
                if 'MI_INDEX' in url:
                    ymd = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)['date'][0]
                    return json.dumps({
                        'stat': 'OK', 'date': ymd,
                        'tables': [{'title': '每日收盤行情(全部)', 'fields': ['證券代號', '證券名稱', '收盤價'],
                                    'data': [[c, f'假{c}', '100.00'] for c in codes120[:close_keep]]}],
                    }, ensure_ascii=False).encode('utf-8')
                if '/fund/T86' in url:
                    ymd = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)['date'][0]
                    fields = ['證券代號', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數', '投信買賣超股數', '自營商買賣超股數', '三大法人買賣超股數']
                    n = flow_keep if ymd == '20261224' else 120
                    rows = [[c, '1000', '0', '1000', '0', '2000'] for c in codes120[:n]]
                    return json.dumps({'stat': 'OK', 'date': ymd, 'fields': fields, 'data': rows}, ensure_ascii=False).encode('utf-8')
                return base_f(url, data=data, headers=headers, timeout=timeout)
            return f

        out_low_close = self.root / 'f11-low-close'
        with self.assertRaisesRegex(RuntimeError, '低於 90%'):
            mod.build_ambush_data(
                air_date='2026-12-25', out_dir=out_low_close, cache_dir=self.root / 'f11-c120',
                holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
                fetcher=make_120_fetcher(100, 120), sleep=lambda _: None,
            )
        self.assertFalse((out_low_close / '6-選股料-0-資料說明.json').exists())

        out_low_flow = self.root / 'f11-low-flow'
        m_lf = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out_low_flow, cache_dir=self.root / 'f11-c120',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_120_fetcher(115, 60), sleep=lambda _: None,
        )
        self.assertEqual({s['欄位']: s for s in m_lf['sources']}['上市三大法人 2026-12-24']['狀態'], 'failed')
        self.assertIn('證交所大約 16:15 後才公布', (out_low_flow / '6-選股料-0-先看說明.md').read_text(encoding='utf-8'))

        # 5. Partial-day institutional flows: Mon-Thu kept, Fri = 沒有, weekly totals = 沒有; v1.0.2 reads cleanly
        st_pf = base_state()
        st_pf['fail_t86'] = {'20261224'}
        out_part = self.root / 'f11-partial'
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out_part, cache_dir=self.root / 'f11-pcache',
            holiday_files=[H2026, H2027], feed_number=1, spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st_pf), sleep=lambda _: None,
        )
        with (out_part / '6-選股料-1-全市場.csv').open(encoding='utf-8-sig') as f:
            mk_rows = {r['代號']: r for r in csv.DictReader(f)}
        self.assertEqual(mk_rows['9901']['外資買賣超(張)'], '沒有')
        self.assertEqual(mk_rows['9901']['投信每日(張)'], '1 2 3 沒有')
        g_part = (out_part / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('上市三大法人缺 12/24（四），證交所大約 16:15 後才公布', g_part)
        self.assertIn('每日欄已有 12/21 到 12/23', g_part)
        picks_path = self.root / 'f11-picks.json'
        picks_path.write_text(json.dumps({
            '結果': '選股', '誰選的': '寫稿對話', '模型': 'test', '本人說好': '還沒', '空手原因': '',
            '候選池': [
                {'代號': '9901', '怎麼找到的': '下週有法說或公告', '完整研究過': '是', '原因': '法說'},
                {'代號': '9902', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '同業'},
            ],
            '入選': [{
                '代號': '9901', '入選理由': '測試', '下週催化': '線上法說', '催化日期': '2026-12-29',
                '催化出處': 'https://example.test/ev1', '和同業比': '穩定', '失效條件': '下修',
            }],
        }, ensure_ascii=False), encoding='utf-8')
        v102 = ROOT / 'podcast/app-tools/ambush-picks/ambush-picks-v1.0.2.py'
        out_w = self.root / 'f11-v102-out'
        wr = subprocess.run(
            [sys.executable, '-I', str(v102), '寫出', '--data', str(out_part), '--picks', str(picks_path), '--out', str(out_w)],
            capture_output=True, text=True,
        )
        self.assertEqual(wr.returncode, 0, wr.stdout + wr.stderr)
        card = json.loads((out_w / '偷偷埋伏-圖卡.json').read_text(encoding='utf-8'))
        self.assertIsNone(card[0]['t_week'])
        self.assertEqual(card[0]['t'], [1, 2, 3, None])

    def test_twse_punish_title_without_update_date(self):
        now_dec25 = lambda: dt.datetime(2026, 12, 25, 0, 38, tzinfo=TAIPEI)
        base_fields = ['編號', '公布日期', '證券代號', '證券名稱', '累計', '處置條件', '處置起迄時間', '處置措施', '處置內容', '備註']
        sample_data = [
            [1, '115/12/18', '9903', '丙測工', 1, '連續三次', '115/12/21～115/12/30', '第一次處置', '約每二分鐘撮合一次', ''],
        ]
        other_files = ('6-選股料-1-全市場.csv', '6-選股料-2-下週事件.csv', '6-選股料-3-財報.csv', '6-選股料-0-資料說明.json')

        def run_case(name, title, fail_disposal=False):
            st = base_state()
            st['punish_override'] = {
                'stat': 'OK',
                'title': title,
                'fields': base_fields,
                'data': sample_data,
            }
            if fail_disposal:
                st['fail_disposal'] = True
            out = self.root / f'punish-no-upd-{name}'
            manifest = mod.build_ambush_data(
                air_date='2026-12-25', out_dir=out, cache_dir=self.root / 'punish-no-upd-cache',
                holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
                fetcher=make_fake_fetcher(st), sleep=lambda _: None, now_taipei=now_dec25,
            )
            guide = (out / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
            by_field = {s['欄位']: s for s in manifest['sources']}
            return out, by_field['上市處置股票'], guide

        # 1. No update date, range start == Taipei fetch day (2026-12-25): accepted with query wording
        _, src_ok, g_ok = run_case('today', '公布處置有價證券資訊 (115/12/25 至 115/12/28)')
        self.assertEqual(src_ok['狀態'], 'ok')
        self.assertEqual(src_ok['資料日'], '2026-12-25')
        self.assertIn('## 處置股票（證交所 12/25 查詢，官網沒寫更新日；櫃買最新公布 12/23）', g_ok)
        self.assertIn('| 9903 | 丙測工 | 上市 | 12/21 到 12/30 | 約每 2 分鐘 |', g_ok)
        self.assertIn('- 不在表上，只代表當時名單上沒有（證交所 12/25 查詢，官網沒寫更新日；上櫃 12/23 以前沒有被公布）；之後還可能有新的。', g_ok)
        self.assertNotIn('證交所 12/25 更新', g_ok)
        self.assertNotIn('上市 12/25 以前沒有被公布', g_ok)
        self.assertNotIn('缺件：上市處置股票', g_ok)

        # 1b. Query-only TWSE with TPEX missing
        _, src_only, g_only = run_case('today-no-tpex', '公布處置有價證券資訊 (115/12/25 至 115/12/28)', fail_disposal=True)
        self.assertEqual(src_only['狀態'], 'ok')
        self.assertIn('## 處置股票（證交所 12/25 查詢，官網沒寫更新日）', g_only)
        self.assertIn('- 不在表上，只代表當時名單上沒有（證交所 12/25 查詢，官網沒寫更新日）；之後還可能有新的。', g_only)
        self.assertNotIn('證交所 12/25 更新', g_only)

        # 2. No update date, range start == yesterday: failed / 缺件, other files still produced
        out_y, src_y, g_y = run_case('yesterday', '公布處置有價證券資訊 (115/12/24 至 115/12/28)')
        self.assertEqual(src_y['狀態'], 'failed')
        self.assertIn('起日不符', src_y.get('原因', ''))
        self.assertIn('缺件：上市處置股票', g_y)
        for fn in other_files:
            self.assertTrue((out_y / fn).is_file())

        # 3. No update date, no parentheses: failed / 缺件, other files still produced
        out_np, src_np, g_np = run_case('no-parens', '公布處置有價證券資訊')
        self.assertEqual(src_np['狀態'], 'failed')
        self.assertIn('無日期範圍括號', src_np.get('原因', ''))
        self.assertIn('缺件：上市處置股票', g_np)
        for fn in other_files:
            self.assertTrue((out_np / fn).is_file())

        # 4. Tomorrow start, weird paren formats, and malformed update line: all failed / 缺件, other files still produced
        bad_titles = [
            ('tomorrow', '公布處置有價證券資訊 (115/12/26 至 115/12/28)'),
            ('single-date', '公布處置有價證券資訊 (115/12/25)'),
            ('reversed', '公布處置有價證券資訊 (115/12/25 至 115/12/24)'),
            ('invalid-date', '公布處置有價證券資訊 (115/12/25 至 115/13/99)'),
            ('malformed-update', '公布處置有價證券資訊 (115/12/25 至 115/12/28)\n資訊更新日期：無'),
        ]
        for case_name, bad_title in bad_titles:
            with self.subTest(case=case_name):
                out_b, src_b, g_b = run_case(case_name, bad_title)
                self.assertEqual(src_b['狀態'], 'failed')
                self.assertTrue(src_b.get('原因'))
                self.assertIn('缺件：上市處置股票', g_b)
                for fn in other_files:
                    self.assertTrue((out_b / fn).is_file())


def _parse_ops_alert_call(cmd):
    import re as _re
    script = cmd[3]
    body = cmd[5]
    m = _re.search(r'title:("(?:[^"\\]|\\.)*")', script)
    title = json.loads(m.group(1)) if m else ''
    return title, body


class Ambush1620WatchdogTest(unittest.TestCase):
    def setUp(self):
        self._orig_home = os.environ.get('HOME')
        self.root = Path(tempfile.mkdtemp(prefix='jp97-w1620-'))
        os.environ['HOME'] = str(self.root / 'home')
        (self.root / 'home').mkdir()
        dc_spec = importlib.util.spec_from_file_location('dc_w1620', ROOT / 'podcast/tools/drive-cycle.py')
        self.dc = importlib.util.module_from_spec(dc_spec)
        dc_spec.loader.exec_module(self.dc)
        self.dc.DRIVE_API_BASE = None

    def tearDown(self):
        if self._orig_home is None:
            os.environ.pop('HOME', None)
        else:
            os.environ['HOME'] = self._orig_home
        shutil.rmtree(self.root, ignore_errors=True)

    def _clock(self, y, mo, d, h, mi, sec=0):
        class FixedClock(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                val = cls(y, mo, d, h, mi, sec, tzinfo=TAIPEI)
                return val.astimezone(tz) if tz is not None else val
        return FixedClock

    def _done_result(self, air_date='2027-01-08', episode='ep88', core_ready=True):
        return {
            'status': 'DONE', 'date': air_date, 'slot': 'fri', 'feed_number': 1,
            'episode': episode,
            'preparation': {'status': 'READY' if core_ready else 'READY_PARTIAL',
                            'episode': episode, 'core_ready': core_ready},
            'upload': {'status': 'DONE', 'episode': episode},
        }

    def _fake_job(self, base, air_date='2027-01-08', feed_number=1, poll_val=0, spawn_error=None, wait_fn=None):
        class FakeProc:
            def __init__(self):
                self._poll = poll_val
            def poll(self):
                return self._poll
            def wait(self, timeout=None):
                if wait_fn is not None:
                    return wait_fn(timeout)
                return self._poll if self._poll is not None else 0
            def terminate(self): pass
            def kill(self): pass
        return {
            'proc': None if spawn_error else FakeProc(),
            'log_fh': None, 'log_path': base / 'ambush.log', 'out_dir': base / 'ambush-out',
            'started': 0.0, 'air_date': air_date, 'feed_number': feed_number, 'spawn_error': spawn_error,
        }

    def _run_main(self, base, *, clock_cls, execute_slot_fn, execute_supp_fn=None, deliver_fn=None,
                  wait_fn=None, now_fn=None, alert_runner=None, job=None, argv=None, mac=True):
        import contextlib
        import io
        state = base / 'state'; runs = base / 'runs'
        state.mkdir(parents=True, exist_ok=True); runs.mkdir(parents=True, exist_ok=True)
        out_buf = io.StringIO()
        err_buf = io.StringIO()
        fake_job = job if job is not None else self._fake_job(base)
        with patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}), \
                patch.object(self.dc.datetime, 'datetime', clock_cls), \
                patch.object(self.dc.platform, 'system', return_value='Darwin' if mac else 'Linux'), \
                patch.object(self.dc, 'require_development_host'), \
                patch.object(self.dc, 'DRIVE_API_BASE', None), \
                patch.object(self.dc, 'AMBUSH_1620_WAIT', wait_fn), \
                patch.object(self.dc, 'AMBUSH_1620_NOW', now_fn), \
                patch.object(self.dc, 'AMBUSH_ALERT_RUNNER', alert_runner), \
                patch.object(self.dc, 'start_ambush_build', return_value=fake_job), \
                patch.object(self.dc, 'execute_slot', side_effect=execute_slot_fn), \
                patch.object(self.dc, 'execute_supplement', side_effect=execute_supp_fn or (lambda *a, **kw: {'status': 'NO_NEW_FILES'})), \
                patch.object(self.dc, 'deliver_ambush_batch', side_effect=deliver_fn or (lambda *a, **kw: {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []})), \
                patch.object(self.dc, 'after_feed', return_value=None), \
                patch.object(self.dc, 'record_stop_alert'), \
                contextlib.redirect_stdout(out_buf), \
                contextlib.redirect_stderr(err_buf):
            rc = self.dc.main(argv or ['--state-root', str(state), '--run-root', str(runs)])
        return rc, out_buf.getvalue(), err_buf.getvalue(), state

    def test_1620_fires_while_main_pack_still_running(self):
        import threading
        base = self.root / 'case-main-blocked'
        alerts = []
        alert_sent = threading.Event()
        release_main = threading.Event()
        wait_calls = []

        def fake_wait(cancel_ev, delay):
            wait_calls.append(delay)
            return False  # Simulate 16:20 alarm firing immediately

        def fake_alert(cmd, **kw):
            alerts.append(_parse_ops_alert_call(cmd))
            alert_sent.set()
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

        def blocked_slot(*a, **kw):
            # Alarm must fire while execute_slot is still blocked!
            self.assertTrue(alert_sent.wait(timeout=3.0), '16:20 alert did not fire while main pack blocked')
            release_main.set()
            return self._done_result()

        with patch.object(self.dc, 'mainline_stop_episode', return_value='ep88'):
            rc, _, _, state = self._run_main(
                base,
                clock_cls=self._clock(2027, 1, 8, 15, 35),
                execute_slot_fn=blocked_slot,
                deliver_fn=lambda *a, **kw: {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []},
                wait_fn=fake_wait,
                now_fn=lambda: dt.datetime(2027, 1, 8, 16, 25, tzinfo=TAIPEI),
                alert_runner=fake_alert,
            )
        self.assertEqual(rc, 0)
        self.assertEqual(wait_calls, [45 * 60])
        self.assertEqual(alerts[0][0], '週五選股料 16:20 還沒到')
        self.assertIn('ep88', alerts[0][1])
        self.assertIn('2027-01-08', alerts[0][1])
        self.assertIn('主包還沒送完', alerts[0][1])
        self.assertIn('寫稿端會寫空手，要救就現在', alerts[0][1])
        # Marker file created once in state_root (episode-scoped)
        marker = state / 'ambush-alerts' / '2027-01-08-ep88-fri-1-alert.json'
        self.assertTrue(marker.is_file())
        # Delivered later in same run -> arrival notice sent once
        self.assertEqual(len(alerts), 2)
        self.assertEqual(alerts[1][0], '選股料到了')
        self.assertIn('16:25', alerts[1][1])

    def test_1620_fires_while_supplement_waiting(self):
        import threading
        for label, poll_val, expect_text in (
            ('built', 0, '補送還在等'),
            ('building', None, '產料還沒好'),
        ):
            with self.subTest(label=label):
                base = self.root / f'case-supp-{label}'
                alerts = []
                in_supp = threading.Event()
                alert_sent = threading.Event()

                def fake_wait(cancel_ev, delay):
                    if not in_supp.wait(timeout=3.0):
                        return True
                    return False

                def fake_alert(cmd, **kw):
                    alerts.append(_parse_ops_alert_call(cmd))
                    alert_sent.set()
                    return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

                def blocked_supp(*a, **kw):
                    in_supp.set()
                    self.assertTrue(alert_sent.wait(timeout=3.0))
                    return {'status': 'NO_NEW_FILES'}

                job = self._fake_job(base, poll_val=poll_val)
                # Ensure early ambush doesn't run before supplement in 'built' case: set start after 16:20? No, deliver returns failed/blocked?
                # Use poll_val=0 with core_ready=False and early upload failing? Actually set deliver to wait in ambush_build/return early only when needed.
                # To keep test in supplement waiting with proc already done, make early deliver return retryable? Better: patch datetime? Or mock ambush proc poll() to None during early check then 0 in supplement!
                poll_seq = iter([None, poll_val, poll_val, poll_val, poll_val])
                class SeqProc:
                    def poll(self):
                        return next(poll_seq, poll_val)
                    def wait(self, timeout=None): return 0
                    def terminate(self): pass
                    def kill(self): pass
                job['proc'] = SeqProc()

                rc, _, _, _ = self._run_main(
                    base,
                    clock_cls=self._clock(2027, 1, 8, 15, 40),
                    execute_slot_fn=lambda *a, **kw: self._done_result(core_ready=False),
                    execute_supp_fn=blocked_supp,
                    deliver_fn=lambda *a, **kw: {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []},
                    wait_fn=fake_wait,
                    now_fn=lambda: dt.datetime(2027, 1, 8, 16, 26, tzinfo=TAIPEI),
                    alert_runner=fake_alert,
                    job=job,
                )
                self.assertEqual(rc, 0)
                self.assertEqual(alerts[0][0], '週五選股料 16:20 還沒到')
                self.assertIn('ep88', alerts[0][1])
                self.assertIn('2027-01-08', alerts[0][1])
                self.assertIn('補送還在等', alerts[0][1])
                self.assertIn(expect_text, alerts[0][1])
                self.assertIn('寫稿端會寫空手，要救就現在', alerts[0][1])

    def test_1620_fires_while_ambush_build_and_upload_failed_and_mixed(self):
        import threading
        # (a) ambush build still running
        base_b = self.root / 'case-ambush-build'
        alerts_b = []
        in_build = threading.Event()
        sent_b = threading.Event()

        def fake_wait_b(cancel_ev, delay):
            if not in_build.wait(timeout=3.0):
                return True
            return False

        def deliver_build(job, state_root, **kw):
            if kw.get('on_stage'):
                kw['on_stage']('ambush_build')
            in_build.set()
            self.assertTrue(sent_b.wait(timeout=3.0))
            return {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []}

        def fake_alert_b(cmd, **kw):
            alerts_b.append(_parse_ops_alert_call(cmd))
            sent_b.set()
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

        self._run_main(
            base_b,
            clock_cls=self._clock(2027, 1, 8, 15, 40),
            execute_slot_fn=lambda *a, **kw: self._done_result(core_ready=True),
            deliver_fn=deliver_build,
            wait_fn=fake_wait_b,
            now_fn=lambda: dt.datetime(2027, 1, 8, 16, 22, tzinfo=TAIPEI),
            alert_runner=fake_alert_b,
            job=self._fake_job(base_b, poll_val=None),
        )
        self.assertEqual(alerts_b[0][0], '週五選股料 16:20 還沒到')
        self.assertIn('產料還沒好', alerts_b[0][1])

        # (b) early upload failed (non-mixed) -> 上傳失敗; (c) mixed_state=True -> 半新半舊
        for kind, is_mixed, expect_word in (
            ('upload-fail', False, '上傳失敗'),
            ('mixed', True, '半新半舊'),
        ):
            with self.subTest(kind=kind):
                base_u = self.root / f'case-{kind}'
                alerts_u = []
                in_supp = threading.Event()
                sent_u = threading.Event()
                calls = {'n': 0}

                def fake_wait_u(cancel_ev, delay):
                    if not in_supp.wait(timeout=3.0):
                        return True
                    return False

                def fake_alert_u(cmd, **kw):
                    alerts_u.append(_parse_ops_alert_call(cmd))
                    sent_u.set()
                    return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

                def deliver_u(job, state_root, **kw):
                    calls['n'] += 1
                    if calls['n'] == 1:
                        return {'status': 'UPLOAD_FAILED', 'mixed_state': is_mixed, 'non_retryable': False}
                    return {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []}

                def supp_u(*a, **kw):
                    in_supp.set()
                    self.assertTrue(sent_u.wait(timeout=3.0))
                    return {'status': 'NO_NEW_FILES'}

                self._run_main(
                    base_u,
                    clock_cls=self._clock(2027, 1, 8, 15, 40),
                    execute_slot_fn=lambda *a, **kw: self._done_result(core_ready=False),
                    execute_supp_fn=supp_u,
                    deliver_fn=deliver_u,
                    wait_fn=fake_wait_u,
                    now_fn=lambda: dt.datetime(2027, 1, 8, 16, 25, tzinfo=TAIPEI),
                    alert_runner=fake_alert_u,
                    job=self._fake_job(base_u, poll_val=0),
                )
                self.assertEqual(alerts_u[0][0], '週五選股料 16:20 還沒到')
                self.assertIn(expect_word, alerts_u[0][1])

    def test_already_delivered_before_1620_sends_no_alert(self):
        base = self.root / 'case-done'
        alerts = []
        def fake_wait(cancel_ev, delay):
            return cancel_ev.wait(timeout=3.0)
        rc, _, _, state = self._run_main(
            base,
            clock_cls=self._clock(2027, 1, 8, 15, 40),
            execute_slot_fn=lambda *a, **kw: self._done_result(),
            wait_fn=fake_wait,
            alert_runner=lambda cmd, **kw: alerts.append(cmd) or subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''),
        )
        self.assertEqual(rc, 0)
        self.assertEqual(alerts, [])
        self.assertFalse((state / 'ambush-alerts' / '2027-01-08-fri-1-alert.json').exists())

    def test_early_exit_without_delivery_alerts_before_exit_and_busy_does_not(self):
        # Subcase A: main DONE, ambush fails silently without sending its own alert
        base_a = self.root / 'case-early-a'
        alerts_a = []
        rc_a, _, _, _ = self._run_main(
            base_a,
            clock_cls=self._clock(2027, 1, 8, 15, 40),
            execute_slot_fn=lambda *a, **kw: self._done_result(),
            deliver_fn=lambda *a, **kw: {'status': 'UPLOAD_FAILED', 'mixed_state': False, 'non_retryable': False},
            wait_fn=lambda cancel_ev, delay: cancel_ev.wait(timeout=3.0),
            alert_runner=lambda cmd, **kw: (alerts_a.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1],
        )
        self.assertEqual(rc_a, 0)
        self.assertEqual(len(alerts_a), 1)
        self.assertEqual(alerts_a[0][0], '週五選股料 16:20 還沒到')
        self.assertIn('上傳失敗', alerts_a[0][1])

        # Subcase B: main STOPPED at 15:40 -> alerts immediately before exit
        base_b = self.root / 'case-early-b'
        alerts_b = []
        rc_b, _, _, _ = self._run_main(
            base_b,
            clock_cls=self._clock(2027, 1, 8, 15, 40),
            execute_slot_fn=lambda *a, **kw: {'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1, 'episode': 'ep88', 'reason': 'PREPARE_STOPPED'},
            wait_fn=lambda cancel_ev, delay: cancel_ev.wait(timeout=3.0),
            alert_runner=lambda cmd, **kw: (alerts_b.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1],
        )
        self.assertEqual(rc_b, 3)
        self.assertEqual(len(alerts_b), 1)
        self.assertEqual(alerts_b[0][0], '週五選股料 16:20 還沒到')
        self.assertIn('主包還沒送完', alerts_b[0][1])

        # Subcase C: main BUSY -> does NOT send 16:20 alert
        base_c = self.root / 'case-early-c'
        alerts_c = []
        self._run_main(
            base_c,
            clock_cls=self._clock(2027, 1, 8, 15, 40),
            execute_slot_fn=lambda *a, **kw: {'status': 'BUSY', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1},
            wait_fn=lambda cancel_ev, delay: cancel_ev.wait(timeout=3.0),
            alert_runner=lambda cmd, **kw: (alerts_c.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1],
        )
        self.assertEqual(alerts_c, [])

    def test_started_after_1620_arms_no_alarm_thread(self):
        # (a) DONE -> no alarm, no alert
        base_ok = self.root / 'case-late-ok'
        alerts_ok = []
        wait_called = []
        self._run_main(
            base_ok,
            clock_cls=self._clock(2027, 1, 8, 16, 25),
            execute_slot_fn=lambda *a, **kw: self._done_result(),
            wait_fn=lambda ev, d: wait_called.append(d) or True,
            alert_runner=lambda cmd, **kw: (alerts_ok.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1],
        )
        self.assertEqual(wait_called, [])
        self.assertEqual(alerts_ok, [])

        # (b) fails on exit -> no alarm thread, alerts once on exit
        base_bad = self.root / 'case-late-bad'
        alerts_bad = []
        wait_called_bad = []
        self._run_main(
            base_bad,
            clock_cls=self._clock(2027, 1, 8, 16, 25),
            execute_slot_fn=lambda *a, **kw: {'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1, 'episode': 'ep88', 'reason': 'PREPARE_STOPPED'},
            wait_fn=lambda ev, d: wait_called_bad.append(d) or True,
            alert_runner=lambda cmd, **kw: (alerts_bad.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1],
        )
        self.assertEqual(wait_called_bad, [])
        self.assertEqual(len(alerts_bad), 1)
        self.assertEqual(alerts_bad[0][0], '週五選股料 16:20 還沒到')

    def test_dedupe_with_failure_alert_rerun_and_arrived_once(self):
        # 1. If 週五選股料未送出 was already sent, 16:20 does NOT send a second message
        base = self.root / 'case-dedupe'
        state = base / 'state'; state.mkdir(parents=True)
        alerts = []
        def fake_alert(cmd, **kw):
            alerts.append(_parse_ops_alert_call(cmd))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

        self.dc.alert_ambush_failure(
            {'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'status': 'BUILD_FAILED', 'state_label': '失敗', 'reason': '缺收盤'},
            state_root=state, runner=fake_alert,
        )
        self.assertEqual([t for t, _ in alerts], ['週五選股料未送出'])

        # Run watchdog alarm on same state_root (same episode resolved from registry) -> deduped!
        with patch.object(self.dc, 'mainline_stop_episode', return_value='ep88'):
            self._run_main(
                base,
                clock_cls=self._clock(2027, 1, 8, 15, 40),
                execute_slot_fn=lambda *a, **kw: {'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1, 'episode': 'ep88'},
                wait_fn=lambda ev, d: False,
                alert_runner=fake_alert,
            )
        self.assertEqual([t for t, _ in alerts], ['週五選股料未送出'])

        # 2. Same-day rerun with existing 16:20 marker -> no duplicate; then DONE -> 選股料到了 ONCE
        base2 = self.root / 'case-rerun-arrived'
        alerts2 = []
        def fake_alert2(cmd, **kw):
            alerts2.append(_parse_ops_alert_call(cmd))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

        self._run_main(
            base2,
            clock_cls=self._clock(2027, 1, 8, 15, 40),
            execute_slot_fn=lambda *a, **kw: {'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1, 'episode': 'ep88'},
            wait_fn=lambda ev, d: False,
            alert_runner=fake_alert2,
        )
        # Rerun still failing -> NO second 16:20 alert
        self._run_main(
            base2,
            clock_cls=self._clock(2027, 1, 8, 16, 22),
            execute_slot_fn=lambda *a, **kw: {'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1, 'episode': 'ep88'},
            wait_fn=lambda ev, d: False,
            alert_runner=fake_alert2,
        )
        self.assertEqual([t for t, _ in alerts2], ['週五選股料 16:20 還沒到'])

        # Rerun succeeds -> sends 選股料到了 with 16:28
        self._run_main(
            base2,
            clock_cls=self._clock(2027, 1, 8, 16, 28),
            execute_slot_fn=lambda *a, **kw: self._done_result(),
            deliver_fn=lambda *a, **kw: {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []},
            now_fn=lambda: dt.datetime(2027, 1, 8, 16, 28, tzinfo=TAIPEI),
            alert_runner=fake_alert2,
        )
        # Another DONE rerun -> does NOT send a second 選股料到了
        self._run_main(
            base2,
            clock_cls=self._clock(2027, 1, 8, 16, 32),
            execute_slot_fn=lambda *a, **kw: self._done_result(),
            deliver_fn=lambda *a, **kw: {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []},
            now_fn=lambda: dt.datetime(2027, 1, 8, 16, 32, tzinfo=TAIPEI),
            alert_runner=fake_alert2,
        )
        self.assertEqual([t for t, _ in alerts2], ['週五選股料 16:20 還沒到', '選股料到了'])
        self.assertIn('16:28', alerts2[1][1])

    def test_alert_exception_and_timeout_do_not_affect_main_result(self):
        results = {}
        for mode in ('ok', 'exception', 'timeout'):
            base = self.root / f'case-iso-{mode}'
            def runner(cmd, **kw):
                if mode == 'exception':
                    raise RuntimeError('telegram boom')
                if mode == 'timeout':
                    raise subprocess.TimeoutExpired(cmd, 30)
                return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
            rc, stdout, _, _ = self._run_main(
                base,
                clock_cls=self._clock(2027, 1, 8, 15, 40),
                execute_slot_fn=lambda *a, **kw: {'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1, 'episode': 'ep88', 'reason': 'PREPARE_STOPPED'},
                wait_fn=lambda ev, d: False,
                alert_runner=runner,
            )
            results[mode] = (rc, stdout)
        self.assertEqual(results['exception'], results['ok'])
        self.assertEqual(results['timeout'], results['ok'])

    def test_non_friday_first_paths_never_start_watchdog(self):
        with patch.object(self.dc, 'Ambush1620Watchdog') as mock_wd:
            # Wednesday
            self._run_main(
                self.root / 'case-wed',
                clock_cls=self._clock(2027, 1, 6, 15, 40),
                execute_slot_fn=lambda *a, **kw: {'status': 'DONE', 'date': '2027-01-06', 'slot': 'wed', 'episode': 'ep87', 'preparation': {'episode': 'ep87', 'core_ready': True}, 'upload': {'status': 'DONE', 'episode': 'ep87'}},
            )
            # Friday feed 2 (18:45)
            self._run_main(
                self.root / 'case-fri2',
                clock_cls=self._clock(2027, 1, 8, 18, 45),
                execute_slot_fn=lambda *a, **kw: {'status': 'DONE', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 2, 'episode': 'ep88', 'preparation': {'episode': 'ep88', 'core_ready': True}, 'upload': {'status': 'DONE', 'episode': 'ep88'}},
            )
            # --mainline-only
            base_ml = self.root / 'case-ml'
            with patch.object(self.dc, 'execute_mainline', return_value={'status': 'NO_SLOT', 'date': '2027-01-08', 'external_mutations': 0}):
                self._run_main(
                    base_ml,
                    clock_cls=self._clock(2027, 1, 8, 17, 22),
                    execute_slot_fn=self.fail,
                    argv=['--mainline-only', '--state-root', str(base_ml / 'state'), '--run-root', str(base_ml / 'runs')],
                )
            # --replay-manifest
            base_rp = self.root / 'case-replay'
            fake_manifest = self.root / 'replay.json'
            fake_manifest.write_text('{}')
            with patch.object(self.dc, 'replay_ready', return_value={'episode': 'ep68', 'status': 'READY', 'manifest': str(fake_manifest), 'manifest_sha256': '0' * 64}), \
                    patch.object(self.dc, 'execute_replay', return_value={'status': 'DONE', 'episode': 'ep68', 'replay': True}):
                self._run_main(
                    base_rp,
                    clock_cls=self._clock(2027, 1, 8, 15, 40),
                    execute_slot_fn=self.fail,
                    argv=['--state-root', str(base_rp / 'state'), '--run-root', str(base_rp / 'runs'),
                          '--replay-manifest', str(fake_manifest), '--replay-manifest-sha256', '0' * 64],
                )
            # --resume-prepare-key
            base_rs = self.root / 'case-resume'
            fake_req = self.root / 'req.json'
            fake_req.write_text('{}')
            with patch.object(self.dc, 'resume_prepare', return_value={'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1}):
                self._run_main(
                    base_rs,
                    clock_cls=self._clock(2027, 1, 8, 15, 40),
                    execute_slot_fn=self.fail,
                    argv=['--state-root', str(base_rs / 'state'), '--run-root', str(base_rs / 'runs'),
                          '--resume-prepare-key', '2027-01-08-fri-1',
                          '--resume-prepare-request', str(fake_req),
                          '--resume-prepare-request-sha256', '0' * 64],
                )
            mock_wd.assert_not_called()


class AmbushReviewFixesTest(unittest.TestCase):
    def setUp(self):
        self._orig_home = os.environ.get('HOME')
        self.root = Path(tempfile.mkdtemp(prefix='jp97-rfix-'))
        self.home = self.root / 'home'
        self.home.mkdir()
        os.environ['HOME'] = str(self.home)
        dc_spec = importlib.util.spec_from_file_location('dc_rfix', ROOT / 'podcast/tools/drive-cycle.py')
        self.dc = importlib.util.module_from_spec(dc_spec)
        dc_spec.loader.exec_module(self.dc)
        self.dc.DRIVE_API_BASE = None
        self.amb_dir = self.root / 'ambush-out'
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=self.amb_dir, cache_dir=self.root / 'amb-cache',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(base_state()), sleep=lambda _: None,
        )
        self.state_root = self.root / 'state'
        self.state_root.mkdir()
        self.all_names = [
            '6-選股料-1-全市場.csv', '6-選股料-2-下週事件.csv', '6-選股料-3-財報.csv',
            '6-選股料-4-重大公告.csv', '6-選股料-5-備用輕量.csv', '6-選股料-0-先看說明.md', '6-選股料-0-資料說明.json',
        ]
        # Write fake OAuth credentials for real drive_api_uploader.py calls (no network ever used).
        sec = self.home / '.config/jcv/podcast-drive'
        sec.mkdir(parents=True)
        os.chmod(sec, 0o700)
        self.creds = sec / 'oauth.json'
        self.creds.write_text(json.dumps({
            'client_id': 'fake-client',
            'client_secret': 'fake-secret',
            'refresh_token': 'fake-refresh',
            'token_uri': 'https://oauth2.googleapis.com/token',
            'scope': 'https://www.googleapis.com/auth/drive',
        }))
        os.chmod(self.creds, 0o600)

    def tearDown(self):
        if self._orig_home is None:
            os.environ.pop('HOME', None)
        else:
            os.environ['HOME'] = self._orig_home
        shutil.rmtree(self.root, ignore_errors=True)

    def _job(self, *, out_dir=None, poll_val=0, spawn_error=None, log_path=None):
        class Proc:
            def poll(self): return poll_val
            def wait(self, timeout=None): return poll_val
            def terminate(self): pass
            def kill(self): pass
        return {
            'proc': None if spawn_error else Proc(), 'log_fh': None,
            'log_path': log_path or (self.root / 'amb.log'),
            'out_dir': out_dir or self.amb_dir,
            'started': 0.0, 'air_date': '2027-01-08', 'feed_number': 1, 'spawn_error': spawn_error,
        }

    def test_real_uploader_token_refresh_rejected_is_non_retryable_while_transport_is_retryable(self):
        import types
        api = self.dc.api_module()
        alerts = []
        def fake_alert(cmd, **kw):
            alerts.append(_parse_ops_alert_call(cmd))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

        # (a) Preflight path: REAL ApiReader + Auth.refresh() raises TOKEN_REFRESH_REJECTED -> DRIVE_API_TOKEN_REFRESH_REJECTED
        def reject_request(http_self, method, url, headers=None, body=None):
            return 400, {}, b'{"error":"invalid_grant"}'
        with patch.object(api.Http, 'request', reject_request):
            res_pf = self.dc.deliver_ambush_batch(
                self._job(), self.state_root, episode='ep88', notify_on_failure=False,
                reader_factory=self.dc.ApiReader, uploader_runner=self.fail, alert_runner=fake_alert,
            )
        self.assertEqual(res_pf['status'], 'UPLOAD_FAILED')
        self.assertIn('DRIVE_API_TOKEN_REFRESH_REJECTED', res_pf['reason'])
        self.assertTrue(res_pf['non_retryable'])
        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0][0], '週五選股料未送出')

        # (b) Uploader path: REAL drive_api_uploader.upload_main() produces receipt with error='TOKEN_REFRESH_REJECTED'
        alerts.clear()
        uploader_calls = []
        sr_up = self.root / 'sr-auth-up'; sr_up.mkdir()
        class EmptyReader:
            def children(self, parent): return []
            def raw(self, meta): return b''
            def close(self): pass
        def real_upload_main_runner(cmd, **kw):
            uploader_calls.append(cmd)
            m_path = cmd[cmd.index('--manifest') + 1]
            r_path = cmd[cmd.index('--receipt') + 1]
            ns = types.SimpleNamespace(
                manifest=m_path, receipt=r_path,
                api_base=api.GOOGLE_API_BASE, credentials=str(self.creds),
                timeout=10, read_retries=1, backoff=0,
            )
            with patch.object(api.Http, 'request', reject_request):
                rc = api.upload_main(ns)
            return subprocess.CompletedProcess(cmd, rc, '', '')
        res_up = self.dc.deliver_ambush_batch(
            self._job(), sr_up, episode='ep88', notify_on_failure=False,
            reader_factory=EmptyReader, uploader_runner=real_upload_main_runner, alert_runner=fake_alert,
        )
        self.assertEqual(res_up['status'], 'UPLOAD_FAILED')
        self.assertEqual(res_up['reason'], 'TOKEN_REFRESH_REJECTED')
        self.assertTrue(res_up['non_retryable'])
        self.assertEqual(len(uploader_calls), 1)  # Must NOT retry on TOKEN_REFRESH_REJECTED
        self.assertEqual(len(alerts), 1)

        # (c) Contrast: REAL Transport error -> TOKEN_REFRESH_TRANSPORT stays retryable (deferred alert)
        alerts.clear()
        sr_tr = self.root / 'sr-auth-tr'; sr_tr.mkdir()
        def transport_err(http_self, method, url, headers=None, body=None):
            raise api.Transport('TimeoutError')
        with patch.object(api.Http, 'request', transport_err):
            res_tr = self.dc.deliver_ambush_batch(
                self._job(), sr_tr, episode='ep88', notify_on_failure=False,
                reader_factory=self.dc.ApiReader, uploader_runner=self.fail, alert_runner=fake_alert,
            )
        self.assertEqual(res_tr['status'], 'UPLOAD_FAILED')
        self.assertIn('DRIVE_API_TOKEN_REFRESH_TRANSPORT', res_tr['reason'])
        self.assertFalse(res_tr['non_retryable'])
        self.assertEqual(alerts, [])
        self.assertEqual(res_tr['notification']['action'], 'deferred_to_final_attempt')

    def test_build_failed_and_verify_failed_are_non_retryable_and_alert_immediately(self):
        alerts = []
        def fake_alert(cmd, **kw):
            alerts.append(_parse_ops_alert_call(cmd))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

        # spawn_error
        sr_sp = self.root / 'sr-sp'; sr_sp.mkdir()
        res_sp = self.dc.deliver_ambush_batch(
            self._job(spawn_error='FileNotFoundError: missing'), sr_sp,
            episode='ep88', notify_on_failure=False, alert_runner=fake_alert,
        )
        self.assertEqual(res_sp['status'], 'BUILD_FAILED')
        self.assertTrue(res_sp['non_retryable'])

        # non-zero exit
        sr_rc = self.root / 'sr-rc'; sr_rc.mkdir()
        log_f = self.root / 'bad.log'
        log_f.write_text('STOPPED: 缺收盤\n', encoding='utf-8')
        res_rc = self.dc.deliver_ambush_batch(
            self._job(poll_val=2, log_path=log_f), sr_rc,
            episode='ep88', notify_on_failure=False, alert_runner=fake_alert,
        )
        self.assertEqual(res_rc['status'], 'BUILD_FAILED')
        self.assertTrue(res_rc['non_retryable'])

        # VERIFY_FAILED (corrupt manifest)
        sr_vf = self.root / 'sr-vf'; sr_vf.mkdir()
        bad_dir = self.root / 'bad-verify'
        bad_dir.mkdir()
        (bad_dir / '6-選股料-0-資料說明.json').write_text('{bad json', encoding='utf-8')
        res_vf = self.dc.deliver_ambush_batch(
            self._job(out_dir=bad_dir), sr_vf,
            episode='ep88', notify_on_failure=False, alert_runner=fake_alert,
        )
        self.assertEqual(res_vf['status'], 'VERIFY_FAILED')
        self.assertTrue(res_vf['non_retryable'])
        self.assertEqual(len(alerts), 3)

    def test_prior_mixed_state_carried_through_preflight_timeout_and_failure_and_cleared_on_done(self):
        alerts = []
        def fake_alert(cmd, **kw):
            alerts.append(_parse_ops_alert_call(cmd))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

        # (a) PREFLIGHT_TIMEOUT with prior_mixed=True
        pf_now = [0.0]
        class SlowReader:
            def children(self, parent):
                pf_now[0] = 55.0
                return []
            def raw(self, meta): return b''
            def close(self): pass
        with patch.object(self.dc.time, 'monotonic', side_effect=lambda: pf_now[0]):
            res_to = self.dc.deliver_ambush_batch(
                self._job(), self.state_root, episode='ep88', upload_timeout=60,
                prior_mixed=True, reader_factory=SlowReader, uploader_runner=self.fail, alert_runner=fake_alert,
            )
        self.assertEqual(res_to['status'], 'PREFLIGHT_TIMEOUT')
        self.assertTrue(res_to['mixed_state'])
        self.assertNotIn('沒動到 Drive', res_to['reason'])
        self.assertIn('半新半舊，不能用', alerts[-1][1])

        # (b) PREFLIGHT_FAILED with prior_mixed=True
        class DupReader:
            def children(self, parent):
                return [
                    {'id': 'd1', 'name': '6-選股料-1-全市場.csv', 'mime_type': 'text/csv', 'trashed': False},
                    {'id': 'd2', 'name': '6-選股料-1-全市場.csv', 'mime_type': 'text/csv', 'trashed': False},
                ]
            def raw(self, meta): return b''
            def close(self): pass
        res_pf = self.dc.deliver_ambush_batch(
            self._job(), self.state_root, episode='ep88', prior_mixed=True,
            reader_factory=DupReader, uploader_runner=self.fail, alert_runner=fake_alert,
        )
        self.assertEqual(res_pf['status'], 'PREFLIGHT_FAILED')
        self.assertTrue(res_pf['mixed_state'])
        self.assertIn('半新半舊，不能用', alerts[-1][1])

        # (c) main() passes prior_mixed=True from early attempt to final attempt, clears on DONE
        import contextlib, io
        base = self.root / 'mixed-main'
        (base / 'state').mkdir(parents=True)
        (base / 'runs').mkdir(parents=True)
        seen_prior = []
        def fake_deliver(job, sr, **kw):
            seen_prior.append(kw.get('prior_mixed'))
            if len(seen_prior) == 1:
                return {'status': 'UPLOAD_FAILED', 'mixed_state': True, 'non_retryable': False}
            return {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []}
        class Clock(dt.datetime):
            n = 0
            @classmethod
            def now(cls, tz=None):
                cls.n += 1
                h, mi = (15, 40) if cls.n == 1 else (15, 50)
                return cls(2027, 1, 8, h, mi, tzinfo=TAIPEI).astimezone(tz)
        done = {'status': 'DONE', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1,
                'episode': 'ep88', 'preparation': {'status': 'READY_PARTIAL', 'episode': 'ep88', 'core_ready': False},
                'upload': {'status': 'DONE', 'episode': 'ep88'}}
        with patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}), \
                patch.object(self.dc.datetime, 'datetime', Clock), \
                patch.object(self.dc.platform, 'system', return_value='Darwin'), \
                patch.object(self.dc, 'require_development_host'), \
                patch.object(self.dc, 'DRIVE_API_BASE', None), \
                patch.object(self.dc, 'AMBUSH_1620_WAIT', lambda ev, d: ev.wait(timeout=1.0)), \
                patch.object(self.dc, 'start_ambush_build', return_value=self._job()), \
                patch.object(self.dc, 'execute_slot', return_value=done), \
                patch.object(self.dc, 'execute_supplement', return_value={'status': 'NO_NEW_FILES'}), \
                patch.object(self.dc, 'deliver_ambush_batch', side_effect=fake_deliver), \
                patch.object(self.dc, 'after_feed', return_value=None), \
                patch.object(self.dc, 'record_stop_alert'), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            self.dc.main(['--state-root', str(base / 'state'), '--run-root', str(base / 'runs')])
        self.assertEqual(seen_prior, [False, True])

    def test_ambush_feed_reader_is_bounded_and_main_pack_feed_reader_unchanged(self):
        # Main pack reader keeps 120s timeout and 3 retries
        main_reader = self.dc.feed_reader()
        self.assertEqual(main_reader.drive.http.timeout, 120)
        self.assertEqual(main_reader.drive.read_retries, 3)

        # Ambush reader clamps to min(30, remaining) and read_retries=1
        observed = []
        api = self.dc.api_module()
        def capture_request(http_self, method, url, headers=None, body=None):
            observed.append(http_self.timeout)
            return 200, {}, b'{"access_token":"tok","scope":"https://www.googleapis.com/auth/drive","expires_in":3600}'

        with patch.object(self.dc.time, 'monotonic', return_value=10.0), \
                patch.object(api.Http, 'request', capture_request):
            r_cap = self.dc.ambush_feed_reader(110.0)
            self.assertEqual(r_cap.drive.read_retries, 1)
            r_cap.drive.auth.refresh()
            self.assertEqual(observed[-1], 30.0)

            r_rem = self.dc.ambush_feed_reader(22.5)
            self.assertEqual(r_rem.drive.read_retries, 1)
            r_rem.drive.auth.refresh()
            self.assertEqual(observed[-1], 12.5)

            r_exp = self.dc.ambush_feed_reader(9.0)
            with self.assertRaises(TimeoutError):
                r_exp.drive.http.request('GET', 'https://www.googleapis.com/drive/v3/files')

        # deliver_ambush_batch calls ambush_feed_reader for both preflight and re-list
        seen_deadlines = []
        reader_calls = {'n': 0}
        class RelistReader:
            def children(self, parent):
                reader_calls['n'] += 1
                return []
            def raw(self, meta): return b''
            def close(self): pass
        def fake_ambush_reader(deadline):
            seen_deadlines.append(deadline)
            return RelistReader()
        def unknown_then_done(cmd, **kw):
            rcp = Path(cmd[cmd.index('--receipt') + 1])
            if len(seen_deadlines) == 1:
                rcp.write_text(json.dumps({'status': 'STOPPED', 'write_state': 'UNKNOWN', 'error': 'UPLOAD_RESULT_UNKNOWN'}))
                return subprocess.CompletedProcess(cmd, 3, '', '')
            rcp.write_text(json.dumps({'status': 'DONE'}))
            return subprocess.CompletedProcess(cmd, 0, '', '')
        with patch.object(self.dc, 'ambush_feed_reader', side_effect=fake_ambush_reader):
            res = self.dc.deliver_ambush_batch(
                self._job(), self.state_root, episode='ep88', upload_timeout=60,
                unknown_wait=0, sleep=lambda _: None, uploader_runner=unknown_then_done,
            )
        self.assertEqual(res['status'], 'DONE')
        self.assertEqual(len(seen_deadlines), 2)

    def test_file_duplicate_after_create_waits_5s_relists_and_uploads_only_missing(self):
        sleeps = []
        reader_calls = {'n': 0}
        uploaded_batches = []
        landed = self.all_names[:5]
        missing = self.all_names[5:]

        class RelistReader:
            def children(self, parent):
                reader_calls['n'] += 1
                if reader_calls['n'] == 1:
                    return []
                return [{'id': f'id{i}', 'name': n, 'mime_type': self.mime(n), 'trashed': False}
                        for i, n in enumerate(landed)]
            def mime(self, name):
                return self_outer.dc.AMBUSH_FEED_MIMES[name]
            def raw(self, meta):
                return (self_outer.amb_dir / meta['name']).read_bytes()
            def close(self): pass
        self_outer = self

        def dup_then_done(cmd, **kw):
            manifest = json.loads(Path(cmd[cmd.index('--manifest') + 1]).read_text(encoding='utf-8'))
            uploaded_batches.append([r['relative_path'] for r in manifest['files']])
            rcp = Path(cmd[cmd.index('--receipt') + 1])
            if len(uploaded_batches) == 1:
                rcp.write_text(json.dumps({
                    'status': 'STOPPED', 'write_state': 'CONFIRMED_PARTIAL',
                    'error': 'FILE_DUPLICATE_AFTER_CREATE',
                    'created': [{'relative_path': '6-選股料-1-全市場.csv'}],
                }))
                return subprocess.CompletedProcess(cmd, 3, '', '')
            rcp.write_text(json.dumps({'status': 'DONE'}))
            return subprocess.CompletedProcess(cmd, 0, '', '')

        res = self.dc.deliver_ambush_batch(
            self._job(), self.state_root, episode='ep88', upload_timeout=60,
            unknown_wait=5, sleep=lambda s: sleeps.append(s),
            reader_factory=RelistReader, uploader_runner=dup_then_done,
            alert_runner=self.fail,
        )
        self.assertEqual(res['status'], 'DONE')
        self.assertEqual(sleeps, [5])
        self.assertEqual(reader_calls['n'], 2)
        self.assertEqual(len(uploaded_batches), 2)
        self.assertEqual(uploaded_batches[1], missing)
        self.assertEqual(sorted(res['skipped']), sorted(landed))


class CodexRound1RegressionTest(unittest.TestCase):
    def setUp(self):
        self._orig_home = os.environ.get('HOME')
        self.root = Path(tempfile.mkdtemp(prefix='jp97-r1fix-'))
        self.home = self.root / 'home'
        self.home.mkdir()
        os.environ['HOME'] = str(self.home)
        dc_spec = importlib.util.spec_from_file_location('dc_r1fix', ROOT / 'podcast/tools/drive-cycle.py')
        self.dc = importlib.util.module_from_spec(dc_spec)
        dc_spec.loader.exec_module(self.dc)
        self.dc.DRIVE_API_BASE = None

    def tearDown(self):
        if self._orig_home is None:
            os.environ.pop('HOME', None)
        else:
            os.environ['HOME'] = self._orig_home
        shutil.rmtree(self.root, ignore_errors=True)

    def _job(self, base, *, air_date='2027-01-08', poll_val=0, spawn_error=None, out_dir=None):
        class Proc:
            def poll(self): return poll_val
            def wait(self, timeout=None): return poll_val if poll_val is not None else 0
            def terminate(self): pass
            def kill(self): pass
        return {
            'proc': None if spawn_error else Proc(), 'log_fh': None,
            'log_path': base / 'amb.log', 'out_dir': out_dir or (base / 'amb-out'),
            'started': 0.0, 'air_date': air_date, 'feed_number': 1, 'spawn_error': spawn_error,
        }

    def test_r1_f1_bidirectional_and_concurrent_dedupe(self):
        import threading
        state = self.root / 'f1-state'; state.mkdir()
        alerts = []
        def fake_alert(cmd, **kw):
            alerts.append(_parse_ops_alert_call(cmd))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

        # (a) 16:20 alert fires first -> deliver_ambush_batch BUILD_FAILED -> rerun with different reason -> total 1 alert!
        wd = self.dc.Ambush1620Watchdog(
            state, '2027-01-08', self._job(self.root),
            started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep88', alert_runner=fake_alert,
        )
        wd._fire_missing(trigger='alarm_1620')
        r1 = self.dc.deliver_ambush_batch(
            self._job(self.root, spawn_error='reason A'), state, episode='ep88', alert_runner=fake_alert,
        )
        r2 = self.dc.deliver_ambush_batch(
            self._job(self.root, spawn_error='reason B'), state, episode='ep88', alert_runner=fake_alert,
        )
        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0][0], '週五選股料 16:20 還沒到')
        self.assertEqual(r1['notification']['action'], 'deduped_by_marker')
        self.assertEqual(r2['notification']['action'], 'deduped_by_marker')

        # (b) Concurrent watchdog + alert_ambush_failure share lock and send only once
        state2 = self.root / 'f1-conc'; state2.mkdir()
        conc_alerts = []
        def slow_alert(cmd, **kw):
            import time as _t
            _t.sleep(0.05)
            conc_alerts.append(_parse_ops_alert_call(cmd))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
        wd2 = self.dc.Ambush1620Watchdog(
            state2, '2027-01-08', self._job(self.root),
            started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep88', alert_runner=slow_alert,
        )
        t1 = threading.Thread(target=lambda: wd2._fire_missing(trigger='alarm_1620'))
        t2 = threading.Thread(target=lambda: self.dc.alert_ambush_failure(
            {'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'status': 'BUILD_FAILED', 'state_label': '失敗', 'reason': 'x'},
            state_root=state2, runner=slow_alert,
        ))
        t1.start(); t2.start()
        t1.join(timeout=5); t2.join(timeout=5)
        self.assertEqual(len(conc_alerts), 1)

    def test_r1_f2_arrival_notice_deferred_past_supplement_does_not_slow_or_flip_exit_code(self):
        import contextlib, io
        base = self.root / 'f2'; state = base / 'state'; runs = base / 'runs'
        state.mkdir(parents=True); runs.mkdir(parents=True)
        # Pre-seed an alert marker so arrival notice is eligible after DONE
        self.dc._write_ambush_marker_once(
            self.dc.ambush_alert_marker_path(state, '2027-01-08', 'ep88'),
            {'schema': 'ambush-alert-marker/v1', 'air_date': '2027-01-08', 'episode': 'ep88', 'kind': 'alarm_1620'},
        )
        events = []
        class Clock(dt.datetime):
            n = 0
            @classmethod
            def now(cls, tz=None):
                cls.n += 1
                val = cls(2027, 1, 8, 15, 40, tzinfo=TAIPEI) if cls.n == 1 else cls(2027, 1, 8, 16, 19, 58, tzinfo=TAIPEI)
                return val.astimezone(tz) if tz is not None else val
        def fake_alert(cmd, **kw):
            events.append(('alert', _parse_ops_alert_call(cmd)[0]))
            raise subprocess.TimeoutExpired(cmd, 30)  # Even if arrival notice times out!
        def fake_supp(*a, **kw):
            events.append(('supplement', None))
            return {'status': 'DONE', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 'supplement', 'preparation': {'episode': 'ep88'}}
        done = {'status': 'DONE', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1,
                'episode': 'ep88', 'preparation': {'status': 'READY_PARTIAL', 'episode': 'ep88', 'core_ready': False},
                'upload': {'status': 'DONE', 'episode': 'ep88'}}
        with patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}), \
                patch.object(self.dc.datetime, 'datetime', Clock), \
                patch.object(self.dc.platform, 'system', return_value='Darwin'), \
                patch.object(self.dc, 'require_development_host'), \
                patch.object(self.dc, 'DRIVE_API_BASE', None), \
                patch.object(self.dc, 'AMBUSH_1620_WAIT', lambda ev, d: ev.wait(timeout=1.0)), \
                patch.object(self.dc, 'AMBUSH_ALERT_RUNNER', fake_alert), \
                patch.object(self.dc, 'start_ambush_build', return_value=self._job(base)), \
                patch.object(self.dc, 'execute_slot', return_value=done), \
                patch.object(self.dc, 'execute_supplement', side_effect=fake_supp), \
                patch.object(self.dc, 'deliver_ambush_batch', return_value={'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []}), \
                patch.object(self.dc, 'after_feed', return_value=None), \
                patch.object(self.dc, 'record_stop_alert'), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            rc = self.dc.main(['--state-root', str(state), '--run-root', str(runs)])
        self.assertEqual(rc, 0)
        # Supplement MUST run BEFORE arrival alert (arrival alert never blocks pre-supplement path!)
        self.assertEqual(events, [('supplement', None), ('alert', '選股料到了')])

    def test_r1_f3_held_flock_does_not_hang_exit(self):
        import contextlib, fcntl, io, time as _t
        base = self.root / 'f3'; state = base / 'state'; runs = base / 'runs'
        lock_dir = state / 'ambush-alerts'; lock_dir.mkdir(parents=True)
        runs.mkdir(parents=True)
        lock_path = lock_dir / '2027-01-08-fri-1.lock'
        fh = lock_path.open('a+b')
        fcntl.flock(fh, fcntl.LOCK_EX)
        try:
            out_buf = io.StringIO()
            t0 = _t.monotonic()
            class Clock(dt.datetime):
                @classmethod
                def now(cls, tz=None):
                    return cls(2027, 1, 8, 15, 40, tzinfo=TAIPEI).astimezone(tz) if tz is not None else cls(2027, 1, 8, 15, 40, tzinfo=TAIPEI)
            with patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}), \
                    patch.object(self.dc.datetime, 'datetime', Clock), \
                    patch.object(self.dc.platform, 'system', return_value='Darwin'), \
                    patch.object(self.dc, 'require_development_host'), \
                    patch.object(self.dc, 'DRIVE_API_BASE', None), \
                    patch.object(self.dc, 'AMBUSH_LOCK_TIMEOUT', 0.15), \
                    patch.object(self.dc, 'AMBUSH_1620_WAIT', lambda ev, d: False), \
                    patch.object(self.dc, 'start_ambush_build', return_value=self._job(base)), \
                    patch.object(self.dc, 'execute_slot', return_value={'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1, 'episode': 'ep88'}), \
                    patch.object(self.dc, 'after_feed', return_value=None), \
                    patch.object(self.dc, 'record_stop_alert'), \
                    contextlib.redirect_stdout(out_buf), \
                    contextlib.redirect_stderr(io.StringIO()):
                rc = self.dc.main(['--state-root', str(state), '--run-root', str(runs)])
            elapsed = _t.monotonic() - t0
            self.assertEqual(rc, 3)
            self.assertLess(elapsed, 3.0)
            self.assertEqual(json.loads(out_buf.getvalue())['status'], 'STOPPED')
        finally:
            fcntl.flock(fh, fcntl.LOCK_UN)
            fh.close()

    def test_r1_f4_in_flight_alert_plus_done_keeps_markers_and_captures_done_minute(self):
        import threading
        state = self.root / 'f4'; state.mkdir()
        in_send = threading.Event()
        release_send = threading.Event()
        now_box = [dt.datetime(2027, 1, 8, 16, 20, 59, tzinfo=TAIPEI)]
        alerts = []
        def fake_alert(cmd, **kw):
            title, body = _parse_ops_alert_call(cmd)
            if title == '週五選股料 16:20 還沒到':
                in_send.set()
                release_send.wait(timeout=5.0)
            alerts.append((title, body))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

        wd = self.dc.Ambush1620Watchdog(
            state, '2027-01-08', self._job(self.root),
            started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep88',
            now_fn=lambda: now_box[0],
            wait_fn=lambda ev, d: False,
            alert_runner=fake_alert,
            in_flight_join_timeout=5.0,
        )
        wd.start()
        self.assertTrue(in_send.wait(timeout=3.0))
        # DONE arrives at 16:20:59 while 16:20 alert is still in flight
        wd.mark_delivered('ep88')
        # Clock crosses minute boundary BEFORE 16:20 alert finishes sending
        now_box[0] = dt.datetime(2027, 1, 8, 16, 21, 2, tzinfo=TAIPEI)
        def _release_soon():
            import time as _t
            _t.sleep(0.05)
            release_send.set()
        threading.Thread(target=_release_soon, daemon=True).start()
        wd.finish()
        self.assertEqual([t for t, _ in alerts], ['週五選股料 16:20 還沒到', '選股料到了'])
        self.assertIn('16:20', alerts[1][1])
        self.assertNotIn('16:21', alerts[1][1])
        self.assertTrue(self.dc.ambush_alert_marker_path(state, '2027-01-08', 'ep88').is_file())
        self.assertTrue(self.dc.ambush_arrived_marker_path(state, '2027-01-08', 'ep88').is_file())

    def test_r1_f6_spawn_error_alerts_before_supplement(self):
        import contextlib, io
        base = self.root / 'f6'; state = base / 'state'; runs = base / 'runs'
        state.mkdir(parents=True); runs.mkdir(parents=True)
        events = []
        class Clock(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                return cls(2027, 1, 8, 15, 40, tzinfo=TAIPEI).astimezone(tz) if tz is not None else cls(2027, 1, 8, 15, 40, tzinfo=TAIPEI)
        def fake_alert(cmd, **kw):
            events.append(('alert', _parse_ops_alert_call(cmd)[0]))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
        def fake_supp(*a, **kw):
            events.append(('supplement', None))
            return {'status': 'NO_NEW_FILES'}
        done = {'status': 'DONE', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1,
                'episode': 'ep88', 'preparation': {'status': 'READY_PARTIAL', 'episode': 'ep88', 'core_ready': False},
                'upload': {'status': 'DONE', 'episode': 'ep88'}}
        with patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}), \
                patch.object(self.dc.datetime, 'datetime', Clock), \
                patch.object(self.dc.platform, 'system', return_value='Darwin'), \
                patch.object(self.dc, 'require_development_host'), \
                patch.object(self.dc, 'DRIVE_API_BASE', None), \
                patch.object(self.dc, 'AMBUSH_1620_WAIT', lambda ev, d: ev.wait(timeout=1.0)), \
                patch.object(self.dc, 'AMBUSH_ALERT_RUNNER', fake_alert), \
                patch.object(self.dc, 'start_ambush_build', return_value=self._job(base, spawn_error='FileNotFoundError: missing')), \
                patch.object(self.dc, 'execute_slot', return_value=done), \
                patch.object(self.dc, 'execute_supplement', side_effect=fake_supp), \
                patch.object(self.dc, 'after_feed', return_value=None), \
                patch.object(self.dc, 'record_stop_alert'), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            self.dc.main(['--state-root', str(state), '--run-root', str(runs)])
        self.assertEqual(events, [('alert', '週五選股料未送出'), ('supplement', None)])

    def test_r1_f7_done_marker_persists_and_markers_are_episode_scoped(self):
        state = self.root / 'f7'; state.mkdir()
        alerts = []
        def fake_alert(cmd, **kw):
            alerts.append(_parse_ops_alert_call(cmd))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')

        # (a) Prior DONE without alert persists marker; rerun exiting early does NOT send false alert
        wd1 = self.dc.Ambush1620Watchdog(
            state, '2027-01-08', self._job(self.root),
            started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep88', alert_runner=fake_alert,
        )
        wd1.mark_delivered('ep88')
        wd1.finish()
        self.assertEqual(alerts, [])
        self.assertTrue(self.dc.ambush_done_marker_path(state, '2027-01-08', 'ep88').is_file())
        wd2 = self.dc.Ambush1620Watchdog(
            state, '2027-01-08', self._job(self.root),
            started_at=dt.datetime(2027, 1, 8, 16, 25, tzinfo=TAIPEI),
            episode='ep88', alert_runner=fake_alert,
        )
        wd2.finish()
        self.assertEqual(alerts, [])

        # (b) Two different episodes on same air_date do NOT share alert markers
        state_ep = self.root / 'f7-ep'; state_ep.mkdir()
        ep_alerts = []
        def ep_alert(cmd, **kw):
            ep_alerts.append(_parse_ops_alert_call(cmd))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
        wd_a = self.dc.Ambush1620Watchdog(
            state_ep, '2027-01-08', self._job(self.root),
            started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep88', alert_runner=ep_alert,
        )
        wd_b = self.dc.Ambush1620Watchdog(
            state_ep, '2027-01-08', self._job(self.root),
            started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep89', alert_runner=ep_alert,
        )
        wd_a._fire_missing(trigger='alarm_1620')
        wd_b._fire_missing(trigger='alarm_1620')
        self.assertEqual(len(ep_alerts), 2)
        self.assertIn('ep88', ep_alerts[0][1])
        self.assertIn('ep89', ep_alerts[1][1])

    def test_r1_f8_watchdog_init_and_thread_start_errors_isolated(self):
        import contextlib, io
        base = self.root / 'f8'; state = base / 'state'; runs = base / 'runs'
        state.mkdir(parents=True); runs.mkdir(parents=True)
        # (a) Watchdog __init__ raises -> execute_slot still runs and returns DONE/0
        class Clock(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                return cls(2027, 1, 8, 15, 40, tzinfo=TAIPEI).astimezone(tz) if tz is not None else cls(2027, 1, 8, 15, 40, tzinfo=TAIPEI)
        done = {'status': 'DONE', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1,
                'episode': 'ep88', 'preparation': {'status': 'READY', 'episode': 'ep88', 'core_ready': True},
                'upload': {'status': 'DONE', 'episode': 'ep88'}}
        with patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}), \
                patch.object(self.dc.datetime, 'datetime', Clock), \
                patch.object(self.dc.platform, 'system', return_value='Darwin'), \
                patch.object(self.dc, 'require_development_host'), \
                patch.object(self.dc, 'DRIVE_API_BASE', None), \
                patch.object(self.dc, 'start_ambush_build', return_value=self._job(base)), \
                patch.object(self.dc, 'Ambush1620Watchdog', side_effect=RuntimeError('init boom')), \
                patch.object(self.dc, 'execute_slot', return_value=done), \
                patch.object(self.dc, 'deliver_ambush_batch', return_value={'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []}), \
                patch.object(self.dc, 'after_feed', return_value=None), \
                patch.object(self.dc, 'record_stop_alert'), \
                contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            rc = self.dc.main(['--state-root', str(state), '--run-root', str(runs)])
        self.assertEqual(rc, 0)

        # (b) Thread.start() raises -> _thread cleared, finish() still sends early-exit alert
        alerts = []
        wd = self.dc.Ambush1620Watchdog(
            state, '2027-01-08', self._job(base),
            started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep89',
            alert_runner=lambda cmd, **kw: (alerts.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1],
        )
        with patch.object(self.dc.threading.Thread, 'start', side_effect=RuntimeError('can not start thread')):
            wd.start()
        self.assertIsNone(wd._thread)
        self.assertFalse(wd.alarm_armed)
        wd.finish()
        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0][0], '週五選股料 16:20 還沒到')

    def test_r1_f9_watchdog_matches_no_watchdog_baseline_stdout_exit_and_receipt(self):
        import contextlib, io
        snapshots = {}
        for mode in ('no_watchdog', 'ok', 'exception', 'timeout'):
            base = self.root / f'f9-{mode}'; state = base / 'state'; runs = base / 'runs'
            state.mkdir(parents=True); runs.mkdir(parents=True)
            out_buf = io.StringIO()
            class Clock(dt.datetime):
                @classmethod
                def now(cls, tz=None):
                    return cls(2027, 1, 8, 15, 40, tzinfo=TAIPEI).astimezone(tz) if tz is not None else cls(2027, 1, 8, 15, 40, tzinfo=TAIPEI)
            def real_exec_slot(now, sr, prepare, upload, **kw):
                return self.dc.execute_once(
                    sr, '2027-01-08-fri-1', {'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1},
                    lambda: {'status': 'STOPPED', 'episode': 'ep88', 'reason': 'PREPARE_STOPPED'},
                    lambda r: self.fail('no upload'),
                )
            def runner(cmd, **kw):
                if mode == 'exception':
                    raise RuntimeError('boom')
                if mode == 'timeout':
                    raise subprocess.TimeoutExpired(cmd, 30)
                return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
            wd_patch = (patch.object(self.dc, 'Ambush1620Watchdog', return_value=None)
                        if mode == 'no_watchdog' else contextlib.nullcontext())
            with patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}), \
                    patch.object(self.dc.datetime, 'datetime', Clock), \
                    patch.object(self.dc.platform, 'system', return_value='Darwin'), \
                    patch.object(self.dc, 'require_development_host'), \
                    patch.object(self.dc, 'DRIVE_API_BASE', None), \
                    patch.object(self.dc, 'AMBUSH_1620_WAIT', lambda ev, d: False), \
                    patch.object(self.dc, 'AMBUSH_ALERT_RUNNER', runner), \
                    patch.object(self.dc, 'start_ambush_build', return_value=self._job(base)), \
                    wd_patch, \
                    patch.object(self.dc, 'execute_slot', side_effect=real_exec_slot), \
                    patch.object(self.dc, 'after_feed', return_value=None), \
                    patch.object(self.dc, 'record_stop_alert'), \
                    contextlib.redirect_stdout(out_buf), \
                    contextlib.redirect_stderr(io.StringIO()):
                rc = self.dc.main(['--state-root', str(state), '--run-root', str(runs)])
            receipt_bytes = (state / '2027-01-08-fri-1.json').read_bytes()
            snapshots[mode] = (rc, out_buf.getvalue(), receipt_bytes)
        for mode in ('ok', 'exception', 'timeout'):
            self.assertEqual(snapshots[mode], snapshots['no_watchdog'])

    def test_r1_f10_stuck_labels_strict_and_retry_not_masked(self):
        state = self.root / 'f10'; state.mkdir()
        wd = self.dc.Ambush1620Watchdog(
            state, '2027-01-08', self._job(self.root, poll_val=0),
            started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep88',
        )
        wd.set_phase('ambush_upload')
        self.assertEqual(wd._stuck_label_locked(), '上傳失敗')
        # Previous non-mixed upload failure followed by retry build -> shows 產料還沒好, not stale 上傳失敗
        wd.record_ambush_result({'status': 'UPLOAD_FAILED', 'mixed_state': False})
        wd.set_phase('ambush_build')
        self.assertEqual(wd._stuck_label_locked(), '產料還沒好')
        # Previous mixed upload failure followed by retry build -> mixed_state still wins!
        wd.record_ambush_result({'status': 'UPLOAD_FAILED', 'mixed_state': True})
        wd.set_phase('ambush_build')
        self.assertEqual(wd._stuck_label_locked(), '半新半舊')

    def test_r1_f11_non_dict_manifest_returns_non_retryable_verify_failed(self):
        for payload in ('[]', '{"schema":"ambush-data/v1","files":{"market":"not-a-dict"}}'):
            with self.subTest(payload=payload):
                bad_dir = self.root / f'f11-{abs(hash(payload))}'
                bad_dir.mkdir(parents=True, exist_ok=True)
                (bad_dir / '6-選股料-0-資料說明.json').write_text(payload, encoding='utf-8')
                state = self.root / f'f11-sr-{abs(hash(payload))}'
                state.mkdir(parents=True, exist_ok=True)
                alerts = []
                res = self.dc.deliver_ambush_batch(
                    self._job(self.root, out_dir=bad_dir), state, episode='ep88',
                    notify_on_failure=False,
                    alert_runner=lambda cmd, **kw: (alerts.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1],
                )
                self.assertEqual(res['status'], 'VERIFY_FAILED')
                self.assertTrue(res['non_retryable'])
                self.assertEqual(len(alerts), 1)


if __name__ == '__main__':
    unittest.main()
