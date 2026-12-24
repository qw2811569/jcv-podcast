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
        fail_log = self.root / 'fail.log'
        fail_log.write_text('STOPPED: 缺收盤\n', encoding='utf-8')
        job_fail = {**job_ok, 'proc': DoneProc(2), 'log_path': fail_log}
        res_f = dc.deliver_ambush_batch(job_fail, state_root, episode='ep86', reader_factory=EmptyReader, uploader_runner=make_fake_uploader('DONE'), alert_runner=fake_alert)
        self.assertEqual(res_f['status'], 'BUILD_FAILED')
        self.assertIn('缺收盤', res_f['reason'])
        self.assertEqual(len(alerts), 1)

        # 2d. Build timeout -> kills child, marks 逾時已停止 (not 還在跑), alerts once
        slow = DoneProc(0, delay=True)
        job_to = {**job_ok, 'proc': slow}
        res_to = dc.deliver_ambush_batch(job_to, state_root, episode='ep86', wait_seconds=1, reader_factory=EmptyReader, uploader_runner=make_fake_uploader('DONE'), alert_runner=fake_alert)
        self.assertEqual(res_to['status'], 'TIMEOUT')
        self.assertIn('逾時已停止', res_to['state_label'])
        self.assertNotIn('還在跑', res_to['state_label'])
        self.assertTrue(slow.killed)
        self.assertEqual(len(alerts), 2)

        # 2e. Duplicate Drive filename (FILE_NAME_AMBIGUOUS) -> caught in preflight BEFORE any write, alerts once
        class DupReader:
            def children(self, parent):
                return [
                    {'id': 'd1', 'name': '6-選股料-1-全市場.csv', 'mime_type': 'text/csv', 'trashed': False},
                    {'id': 'd2', 'name': '6-選股料-1-全市場.csv', 'mime_type': 'text/csv', 'trashed': False},
                ]
            def raw(self, meta): return b''
            def close(self): pass
        res_dup = dc.deliver_ambush_batch(job_ok, state_root, episode='ep86', reader_factory=DupReader, uploader_runner=self.fail, alert_runner=fake_alert)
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
            with patch.object(dc.datetime, 'datetime', FakeClock), \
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


if __name__ == '__main__':
    unittest.main()
