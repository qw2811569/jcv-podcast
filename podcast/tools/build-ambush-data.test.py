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
    """Fake HTTP endpoint router using synthetic codes 9991..9993 only."""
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
            row = ['9993'] + ['0'] * 22 + ['0']
            row[10] = '5000'; row[13] = '2000'; row[22] = '0'; row[23] = '7000'
            return json.dumps({'date': ymd, 'tables': [{'fields': fields, 'data': [row]}]}, ensure_ascii=False).encode('utf-8')

        if 't187ap03_L' in url:
            if state.get('bad_roster_schema'):
                return json.dumps([{'wrong': 'col'}], ensure_ascii=False).encode('utf-8')
            return json.dumps([
                {'公司代號': '9991', '公司簡稱': '甲測電'},
                {'公司代號': '9992', '公司簡稱': '乙測科'},
                {'公司代號': '9903', '公司簡稱': '丙測工'},
                {'公司代號': '9990', '公司簡稱': '丁測金'},
            ], ensure_ascii=False).encode('utf-8')

        if 't187ap03_O' in url:
            return json.dumps([
                {'SecuritiesCompanyCode': '9993', 'CompanyAbbreviation': '戊測櫃'},
            ], ensure_ascii=False).encode('utf-8')

        if 't187ap05_L' in url:
            ym = state.get('rev_ym', '11511')
            return json.dumps([
                {'資料年月': ym, '公司代號': '9991', '產業別': '測試電', '營業收入-當月營收': '120000',
                 '營業收入-去年當月營收': '100000', '累計營業收入-當月累計營收': '1200000', '累計營業收入-去年累計營收': '1000000', '備註': '-'},
                {'資料年月': ym, '公司代號': '9992', '產業別': '測試電', '營業收入-當月營收': '80000',
                 '營業收入-去年當月營收': '80000', '累計營業收入-當月累計營收': '800000', '累計營業收入-去年累計營收': '800000', '備註': '-'},
                {'資料年月': ym, '公司代號': '9990', '產業別': '金融業', '營業收入-當月營收': '50000',
                 '營業收入-去年當月營收': '45000', '累計營業收入-當月累計營收': '500000', '累計營業收入-去年累計營收': '450000', '備註': '-'},
            ], ensure_ascii=False).encode('utf-8')

        if 't187ap05_O' in url:
            ym = state.get('rev_ym', '11511')
            return json.dumps([
                {'資料年月': ym, '公司代號': '9993', '產業別': '測試櫃', '營業收入-當月營收': '30000',
                 '營業收入-去年當月營收': '25000', '累計營業收入-當月累計營收': '300000', '累計營業收入-去年累計營收': '250000', '備註': '-'},
            ], ensure_ascii=False).encode('utf-8')

        if 'TWT49U' in url:
            if 'twt49u_override' in state:
                return json.dumps(state['twt49u_override'], ensure_ascii=False, separators=(',', ':')).encode('utf-8')
            qs = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
            return json.dumps({
                'stat': 'OK',
                'strDate': qs.get('startDate', [''])[0],
                'endDate': qs.get('endDate', [''])[0],
                'fields': ['資料日期', '股票代號'],
                'data': [],
            }, ensure_ascii=False).encode('utf-8')
        if 'TWT48U' in url:
            return json.dumps({'stat': 'OK', 'data': [['115/12/29', '9992', '乙測科', '息', '0', '0', '0', '1.5']]}, ensure_ascii=False).encode('utf-8')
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
                return '<html><h3>115年11月</h3><table><tr><td>9991</td><td>甲測電</td><td>115/11/10</td><td>14:00</td><td>線上</td><td>舊月份</td></tr></table></html>'.encode('utf-8')
            if q.get('TYPEK', [''])[0] == 'sii':
                return '<html><h3>115年12月</h3><table><tr><td>9991</td><td>甲測電</td><td>115/12/29</td><td>14:00</td><td>線上</td><td>營運說明</td></tr></table></html>'.encode('utf-8')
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
                    [2, '115/12/17', '9992', '乙測科', 1, '連續三次', '115/12/18～115/12/24', '第一次處置', '約每二分鐘撮合一次', ''],
                    [3, '115/12/18', '9903', '丙測工', 1, '連續三次', '115/12/21～115/12/30', '第一次處置', '約每二分鐘撮合一次', ''],
                ],
            }, ensure_ascii=False).encode('utf-8')

        if 'tpex_disposal_information' in url:
            if state.get('fail_disposal'):
                raise RuntimeError('disposal unavailable')
            return json.dumps([
                {'Date': '1151223', 'SecuritiesCompanyCode': '9993', 'CompanyName': '戊測櫃', 'DispositionPeriod': '1151224~1151231', 'DispositionReasons': '連續3個營業日', 'DisposalCondition': '約每25分鐘撮合一次'},
                {'Date': '1151222', 'SecuritiesCompanyCode': '99931', 'CompanyName': '戊測櫃一', 'DispositionPeriod': '1151223~1151230', 'DispositionReasons': '轉(交)換公司債之標的證券經本中心發布處置', 'DisposalCondition': '約每2分鐘撮合一次'},
                {'Date': '1151217', 'SecuritiesCompanyCode': '9993', 'CompanyName': '戊測櫃', 'DispositionPeriod': '1151218~1151224', 'DispositionReasons': '連續3個營業日', 'DisposalCondition': '約每2分鐘撮合一次'},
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
                    ('9991', '甲測電', str(base * mult), str(30000 * mult), str(12000 * mult)),
                    ('9992', '乙測科', str(base * mult), str(25000 * mult), str(10000 * mult)),
                    ('9903', '丙測工', str(base * mult), str(20000 * mult), str(8000 * mult)),
                ], heading=hd)
                # append financial table without gross profit column
                fin_tbl = make_inc_html([('9990', '丁測金', str(50000 * mult), str(15000 * mult))], financial=True, heading=hd)
                return html + fin_tbl
            return make_inc_html([('9993', '戊測櫃', str(40000 * mult), str(12000 * mult), str(4000 * mult))], heading=hd)

        raise AssertionError('unexpected url: ' + url)

    return fetcher


def base_state():
    return {
        'calls': [],
        'twse_prices': {
            '20261218': [('9991', '甲測電', '100.00'), ('9992', '乙測科', '100.00'), ('9903', '丙測工', '116.50'), ('9990', '丁測金', '50.00')],
            '20261224': [('9991', '甲測電', '101.50'), ('9992', '乙測科', '103.00'), ('9903', '丙測工', '120.00'), ('9990', '丁測金', '48.25')],
        },
        'tpex_prices': {
            '20261218': [('9993', '戊測櫃', '20.00')],
            '20261224': [('9993', '戊測櫃', '20.20')],
        },
        't86_trust': {
            '20261221': {'9991': 1, '9992': 0, '9903': 0, '9990': 0},
            '20261222': {'9991': 2, '9992': 0, '9903': 0, '9990': 0},
            '20261223': {'9991': 3, '9992': 0, '9903': 0, '9990': 0},
            '20261224': {'9991': 4, '9992': 0, '9903': 0, '9990': 0},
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
        self.assertIn('9991', lo_res.stdout)

        # Check market Decimal buckets & financial missing gross margin
        with (out / '6-選股料-1-全市場.csv').open(encoding='utf-8-sig') as f:
            mk = {r['代號']: r for r in csv.DictReader(f)}
        self.assertEqual(mk['9991']['屬於'], '安靜')
        self.assertEqual(mk['9992']['這週漲跌%'], '3.00')
        self.assertEqual(mk['9992']['屬於'], '安靜')
        self.assertEqual(mk['9903']['屬於'], '動能')
        self.assertEqual(mk['9990']['屬於'], '反轉')

        with (out / '6-選股料-3-財報.csv').open(encoding='utf-8-sig') as f:
            fin_reader = csv.DictReader(f)
            fin = {r['代號']: r for r in fin_reader}
            self.assertIn('2026年11月營收(千元)', fin_reader.fieldnames)
            self.assertIn('2026第三季營收(千元)', fin_reader.fieldnames)
        self.assertEqual(fin['9990']['2026第三季毛利率%'], '沒有')
        self.assertIn('金融業', fin['9990']['備註'])

        # Run frozen ambush-picks-v1.0.0.py against generated dataset
        picks = {
            '結果': '選股', '誰選的': '寫稿對話', '模型': 'test-model', '本人說好': '還沒', '空手原因': '',
            '候選池': [
                {'代號': '9991', '怎麼找到的': '下週有法說或公告', '完整研究過': '是', '原因': '法說前觀察'},
                {'代號': '9992', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '同業比較'},
            ],
            '入選': [{
                '代號': '9991', '入選理由': '估值穩定且下週法說', '下週催化': '營運說明',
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
                '20260515': [('9991', '甲測電', '100.00')],
                '20260522': [('9991', '甲測電', '101.00')],
            },
            'tpex_prices': {
                '20260515': [('9993', '戊測櫃', '20.00')],
                '20260522': [('9993', '戊測櫃', '20.50')],
            },
            't86_trust': {f'202605{d}': {'9991': 1} for d in ('18', '19', '20', '21', '22')},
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
        st['t86_trust']['20261224']['9991'] = 99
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
        self.assertEqual(mk2['9991']['投信買賣超(張)'], str(1 + 2 + 3 + 99))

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
        self.assertEqual(mk['9991']['外資買賣超(張)'], '沒有')
        self.assertEqual(mk['9991']['投信買賣超(張)'], '沒有')
        self.assertEqual(mk['9991']['自營商買賣超(張)'], '沒有')
        self.assertEqual(mk['9991']['三大法人合計(張)'], '沒有')
        self.assertEqual(mk['9991']['投信每日(張)'], '1 2 3 沒有')
        self.assertEqual(mk['9993']['外資買賣超(張)'], '20')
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
        sr_f = self.root / 'dc-state-fail'
        sr_f.mkdir()
        fail_log = self.root / 'fail.log'
        fail_log.write_text('STOPPED: 缺收盤\n', encoding='utf-8')
        job_fail = {**job_ok, 'proc': DoneProc(2), 'log_path': fail_log}
        res_f = dc.deliver_ambush_batch(job_fail, sr_f, episode='ep86', reader_factory=EmptyReader, uploader_runner=make_fake_uploader('DONE'), alert_runner=fake_alert)
        self.assertEqual(res_f['status'], 'BUILD_FAILED')
        self.assertIn('缺收盤', res_f['reason'])
        self.assertEqual(len(alerts), 1)

        # 2d. Build timeout -> kills child, marks 逾時已停止 (not 還在跑), alerts once
        sr_to = self.root / 'dc-state-to'
        sr_to.mkdir()
        slow = DoneProc(0, delay=True)
        job_to = {**job_ok, 'proc': slow}
        res_to = dc.deliver_ambush_batch(job_to, sr_to, episode='ep86', wait_seconds=1, reader_factory=EmptyReader, uploader_runner=make_fake_uploader('DONE'), alert_runner=fake_alert)
        self.assertEqual(res_to['status'], 'TIMEOUT')
        self.assertIn('逾時已停止', res_to['state_label'])
        self.assertNotIn('還在跑', res_to['state_label'])
        self.assertTrue(slow.killed)
        self.assertEqual(len(alerts), 2)

        # 2e. Duplicate Drive filename (FILE_NAME_AMBIGUOUS) -> caught in preflight BEFORE any write, alerts once
        sr_dup = self.root / 'dc-state-dup'
        sr_dup.mkdir()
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
                '20261224': [('9991', '甲測電', '100.00')],
                '20261231': [('9991', '甲測電', '101.00')],
            },
            'tpex_prices': {
                '20261224': [('9993', '戊測櫃', '20.00')],
                '20261231': [('9993', '戊測櫃', '20.20')],
            },
            't86_trust': {f'202612{d}': {'9991': 1} for d in ('28', '29', '30', '31')},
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
            with patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'}), \
                    patch.object(dc.datetime, 'datetime', FakeClock), \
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
        self.assertIn('| 9993 | 戊測櫃 | 上櫃 | 12/24 到 12/31 | 約每 25 分鐘 |', g1)
        self.assertNotIn('099999', g1)
        self.assertNotIn('99931', g1)
        self.assertNotIn('| 9992 |', g1)
        self.assertLess(g1.index('| 9903 |'), g1.index('| 9993 |'))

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

    def test_twt49u_empty_response(self):
        empty = {'stat': '很抱歉，沒有符合條件的資料!'}
        window = {'strDate': '20261219', 'endDate': '20261224'}
        for i, body in enumerate([
            empty, {**empty, 'data': [[]]}, {**empty, 'endDate': '20261223'},
            {**window, 'stat': '很抱歉，日期超過今天', 'data': []},
            {**window, 'stat': 'OK', 'data': []},
        ]):
            with self.subTest(body=body):
                st = base_state()
                st['twt49u_override'] = body
                out = self.root / ('exright-%d' % i)
                manifest = mod.build_ambush_data(
                    air_date='2026-12-25', out_dir=out, holiday_files=[H2026, H2027],
                    spacing=0, mops_spacing=0, fetcher=make_fake_fetcher(st), sleep=lambda _: None,
                )
                source = next(s for s in manifest['sources'] if s['欄位'] == '上市本週除權息')
                if body == empty:
                    self.assertEqual(source['狀態'], 'ok', source)
                    self.assertEqual(source['sha256'], sha('{"stat":"很抱歉，沒有符合條件的資料!"}'.encode()))
                    self.assertNotIn('這週除權息沒抓到', (out / '6-選股料-0-先看說明.md').read_text(encoding='utf-8'))
                else:
                    self.assertEqual(source['狀態'], 'failed')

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
                    '20261231': [('9991', '甲測電', '100.00'), ('9903', '丙測工', '50.00')],
                    '20270108': [('9991', '甲測電', '101.00'), ('9903', '丙測工', '50.50')],
                },
                'tpex_prices': {
                    '20261231': [('9993', '戊測櫃', '20.00')],
                    '20270108': [('9993', '戊測櫃', '20.20')],
                },
                't86_trust': {f'2027010{d}': {'9991': 1} for d in ('4', '5', '6', '7', '8')},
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

        # 2b. Exactly 10.0s remaining after preflight still proceeds to upload
        eq10_now, eq10_calls = [0.0], []
        class Eq10Reader:
            def children(self, parent):
                eq10_now[0] = 50.0
                return []
            def raw(self, meta): return b''
            def close(self): pass
        def eq10_uploader(cmd, **kw):
            eq10_calls.append(cmd)
            Path(cmd[cmd.index('--receipt') + 1]).write_text(json.dumps({'status': 'DONE'}), encoding='utf-8')
            return subprocess.CompletedProcess(cmd, 0, '', '')
        with patch.object(dc.time, 'monotonic', side_effect=lambda: eq10_now[0]):
            res_eq10 = dc.deliver_ambush_batch(
                job, state_root, episode='ep86', upload_timeout=60,
                reader_factory=Eq10Reader, uploader_runner=eq10_uploader, alert_runner=self.fail,
            )
        self.assertEqual((res_eq10['status'], len(eq10_calls)), ('DONE', 1))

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
        g_bd = (out_bd / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('缺件：上市處置股票', g_bd)
        self.assertNotIn('證交所 12/24 更新', g_bd)
        self.assertNotIn('上市 12/24 以前沒有被公布', g_bd)
        st_bad_both = dict(st_bad_d, fail_disposal=True)
        out_bb = self.root / 'f11-bad-disp-both'
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out_bb, cache_dir=self.root / 'f11-cache',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st_bad_both), sleep=lambda _: None,
        )
        g_bb = (out_bb / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('缺件：上市處置股票', g_bb)
        self.assertNotIn('不在表上，只代表', g_bb)
        self.assertIn('本次處置名單缺件，請自行查證交所與櫃買公告。', g_bb)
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
        self.assertEqual(mk_rows['9991']['外資買賣超(張)'], '沒有')
        self.assertEqual(mk_rows['9991']['外資每日(張)'], '10 10 10 沒有')
        self.assertEqual(mk_rows['9991']['投信每日(張)'], '1 2 3 沒有')
        g_part = (out_part / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('上市三大法人缺 12/24（四），證交所大約 16:15 後才公布', g_part)
        self.assertIn('每日欄已有 12/21 到 12/23', g_part)
        picks_path = self.root / 'f11-picks.json'
        picks_path.write_text(json.dumps({
            '結果': '選股', '誰選的': '寫稿對話', '模型': 'test', '本人說好': '還沒', '空手原因': '',
            '候選池': [
                {'代號': '9991', '怎麼找到的': '下週有法說或公告', '完整研究過': '是', '原因': '法說'},
                {'代號': '9992', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '同業'},
            ],
            '入選': [{
                '代號': '9991', '入選理由': '測試', '下週催化': '線上法說', '催化日期': '2026-12-29',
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
        self.assertIsNone(card[0]['f_week'])
        self.assertEqual(card[0]['f'], [10, 10, 10, None])
        self.assertIsNone(card[0]['t_week'])
        self.assertEqual(card[0]['t'], [1, 2, 3, None])

    def test_twse_punish_title_without_update_date(self):
        now_dec25 = lambda: dt.datetime(2026, 12, 25, 0, 38, tzinfo=TAIPEI)
        base_fields = ['編號', '公布日期', '證券代號', '證券名稱', '累計', '處置條件', '處置起迄時間', '處置措施', '處置內容', '備註']
        sample_data = [
            [1, '115/12/18', '9903', '丙測工', 1, '連續三次', '115/12/21～115/12/30', '第一次處置', '約每二分鐘撮合一次', ''],
        ]
        other_files = ('6-選股料-1-全市場.csv', '6-選股料-2-下週事件.csv', '6-選股料-3-財報.csv', '6-選股料-0-資料說明.json')

        def run_case(name, title, fail_disposal=False, data_rows=None):
            st = base_state()
            st['punish_override'] = {
                'stat': 'OK',
                'title': title,
                'fields': base_fields,
                'data': sample_data if data_rows is None else data_rows,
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
        self.assertEqual(src_ok.get('資料日說明'), '查詢日（官網未寫更新日）')
        keys_ok = list(src_ok.keys())
        self.assertEqual(keys_ok[keys_ok.index('資料日') + 1], '資料日說明')
        self.assertIn('## 處置股票（證交所 12/25 查詢，官網沒寫更新日；櫃買最新公布 12/23）', g_ok)
        self.assertIn('| 9903 | 丙測工 | 上市 | 12/21 到 12/30 | 約每 2 分鐘 |', g_ok)
        self.assertIn('- 不在表上，只代表當時名單上沒有（證交所 12/25 查詢，官網沒寫更新日；上櫃 12/23 以前沒有被公布）；之後還可能有新的。', g_ok)
        self.assertNotIn('證交所 12/25 更新', g_ok)
        self.assertNotIn('上市 12/25 以前沒有被公布', g_ok)
        self.assertNotIn('缺件：上市處置股票', g_ok)
        self.assertNotIn('0 筆，請自行確認', g_ok)

        # 1a. No update date and 0 rows: add explicit reminder
        _, src_zero, g_zero = run_case('today-zero', '公布處置有價證券資訊 (115/12/25 至 115/12/28)', data_rows=[])
        self.assertEqual(src_zero['狀態'], 'ok')
        self.assertIn('0 筆，請自行確認', g_zero)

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
    m = _re.search(r'title:("(?:[^"\\]|\\.)*")', cmd[3])
    return (json.loads(m.group(1)) if m else ''), cmd[5]


class JP97AmbushAlertAndFixesTest(unittest.TestCase):
    def setUp(self):
        self._env_patch = patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'})
        self._env_patch.start()
        self._orig_home = os.environ.get('HOME')
        self.root = Path(tempfile.mkdtemp(prefix='jp97-'))
        self.home = self.root / 'home'
        self.home.mkdir()
        os.environ['HOME'] = str(self.home)
        sp = importlib.util.spec_from_file_location('dc_jp97', ROOT / 'podcast/tools/drive-cycle.py')
        self.dc = importlib.util.module_from_spec(sp)
        sp.loader.exec_module(self.dc)
        self.dc.DRIVE_API_BASE = None
        self.amb_dir = self.root / 'amb-out'
        mod.build_ambush_data(air_date='2026-12-25', out_dir=self.amb_dir, cache_dir=self.root / 'amb-cache',
                              holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
                              fetcher=make_fake_fetcher(base_state()), sleep=lambda _: None)
        self.all_names = [
            '6-選股料-1-全市場.csv', '6-選股料-2-下週事件.csv', '6-選股料-3-財報.csv',
            '6-選股料-4-重大公告.csv', '6-選股料-5-備用輕量.csv', '6-選股料-0-先看說明.md', '6-選股料-0-資料說明.json',
        ]
        sec = self.home / '.config/jcv/podcast-drive'
        sec.mkdir(parents=True)
        os.chmod(sec, 0o700)
        self.creds = sec / 'oauth.json'
        self.creds.write_text(json.dumps({
            'client_id': 'fake', 'client_secret': 'fake', 'refresh_token': 'fake',
            'token_uri': 'https://oauth2.googleapis.com/token', 'scope': 'https://www.googleapis.com/auth/drive',
        }))
        os.chmod(self.creds, 0o600)

    def tearDown(self):
        self._env_patch.stop()
        if self._orig_home is None: os.environ.pop('HOME', None)
        else: os.environ['HOME'] = self._orig_home
        shutil.rmtree(self.root, ignore_errors=True)

    def _sr(self, name):
        p = self.root / f'sr-{name}'
        p.mkdir(parents=True, exist_ok=True)
        return p

    def _clock(self, y, mo, d, h, mi, sec=0):
        class C(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                v = cls(y, mo, d, h, mi, sec, tzinfo=TAIPEI)
                return v.astimezone(tz) if tz is not None else v
        return C

    def _done(self, ep='ep88', core=True, slot='fri', fn=1, date='2027-01-08'):
        return {'status': 'DONE', 'date': date, 'slot': slot, **({'feed_number': fn} if slot == 'fri' else {}),
                'episode': ep, 'preparation': {'status': 'READY' if core else 'READY_PARTIAL', 'episode': ep, 'core_ready': core},
                'upload': {'status': 'DONE', 'episode': ep}}

    def _job(self, base=None, *, out_dir=None, poll_val=0, spawn_error=None, log_path=None, wait_fn=None):
        class P:
            def poll(self): return poll_val
            def wait(self, timeout=None): return wait_fn(timeout) if wait_fn else (poll_val or 0)
            def terminate(self): pass
            def kill(self): pass
        b = base or self.root
        return {'proc': None if spawn_error else P(), 'log_fh': None, 'log_path': log_path or (b / 'amb.log'),
                'out_dir': out_dir or self.amb_dir, 'started': 0.0, 'air_date': '2027-01-08', 'feed_number': 1, 'spawn_error': spawn_error}

    def _run_main(self, base, *, clock_cls, slot_fn, supp_fn=None, deliver_fn=None, wait_fn=None, now_fn=None,
                  alert_runner=None, job=None, argv=None, after_fn=None, reg_ep='ep88', wd_patch=None):
        import contextlib, io
        sr, rr = base / 'state', base / 'runs'
        sr.mkdir(parents=True, exist_ok=True)
        rr.mkdir(parents=True, exist_ok=True)
        out, err = io.StringIO(), io.StringIO()
        with (
            patch.object(self.dc.datetime, 'datetime', clock_cls),
            patch.object(self.dc.platform, 'system', return_value='Darwin'),
            patch.object(self.dc, 'require_development_host'),
            patch.object(self.dc, 'DRIVE_API_BASE', None),
            patch.object(self.dc, 'AMBUSH_1620_WAIT', wait_fn),
            patch.object(self.dc, 'AMBUSH_1620_NOW', now_fn),
            patch.object(self.dc, 'AMBUSH_ALERT_RUNNER', alert_runner),
            patch.object(self.dc, 'mainline_stop_episode', return_value=reg_ep),
            patch.object(self.dc, 'start_ambush_build', return_value=job if job is not None else self._job(base)),
            patch.object(self.dc, 'execute_slot', side_effect=slot_fn),
            patch.object(self.dc, 'execute_supplement', side_effect=supp_fn or (lambda *a, **kw: {'status': 'NO_NEW_FILES'})),
            patch.object(self.dc, 'deliver_ambush_batch', side_effect=deliver_fn or (lambda *a, **kw: {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []})),
            patch.object(self.dc, 'after_feed', side_effect=after_fn or (lambda *a, **kw: None)),
            patch.object(self.dc, 'record_stop_alert'),
            wd_patch or contextlib.nullcontext(),
            contextlib.redirect_stdout(out),
            contextlib.redirect_stderr(err),
        ):
            rc = self.dc.main(argv or ['--state-root', str(sr), '--run-root', str(rr)])
        return rc, out.getvalue(), err.getvalue(), sr

    def test_1620_alarm_all_states_late_start_delay_and_done_skip(self):
        import threading
        # 1. Main pack blocked + late start recomputes delay from wait time (M9) + ep88 resolved via registry
        alerts, delays = [], []
        sent = threading.Event()
        def alert_ok(cmd, **kw):
            alerts.append(_parse_ops_alert_call(cmd))
            sent.set()
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
        rc, _, _, sr = self._run_main(
            self.root / 'st-main', clock_cls=self._clock(2027, 1, 8, 15, 35),
            slot_fn=lambda *a, **kw: (self.assertTrue(sent.wait(3)), self._done())[1],
            wait_fn=lambda ev, d: (delays.append(d), False)[1],
            now_fn=lambda: dt.datetime(2027, 1, 8, 15, 45, tzinfo=TAIPEI),
            alert_runner=alert_ok,
        )
        self.assertEqual((rc, delays), (0, [35 * 60]))
        self.assertEqual(alerts[0][0], '週五選股料 16:20 還沒到')
        self.assertIn('ep88', alerts[0][1])
        self.assertIn('2027-01-08', alerts[0][1])
        self.assertIn('主包還沒送完', alerts[0][1])
        self.assertIn('寫稿端會寫空手，要救就現在', alerts[0][1])
        self.assertEqual(alerts[1][0], '選股料到了')
        self.assertTrue(self.dc.ambush_alert_marker_path(sr, '2027-01-08').is_file())
        # 2. Supplement waiting (built/building -> strict 5 labels + note), ambush build, upload_failed, mixed_state
        for label, core, poll_seq, deliver_res, expect_label, expect_extra in (
            ('supp-built', False, [None, 0], {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []}, '主包還沒送完', '研究補送還在等'),
            ('supp-build', False, [None, None], {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []}, '產料還沒好', '研究補送還在等'),
            ('upload-fail', False, [0], {'status': 'UPLOAD_FAILED', 'mixed_state': False, 'non_retryable': False}, '上傳失敗', ''),
            ('mixed', False, [0], {'status': 'UPLOAD_FAILED', 'mixed_state': True, 'non_retryable': False}, '半新半舊', ''),
        ):
            with self.subTest(label=label):
                ev_in, ev_sent, got, calls = threading.Event(), threading.Event(), [], {'n': 0}
                it = iter(poll_seq)
                class SeqP:
                    def poll(self): return next(it, poll_seq[-1])
                    def wait(self, timeout=None): return 0
                    def terminate(self): pass
                    def kill(self): pass
                job = self._job(self.root / f'st-{label}')
                job['proc'] = SeqP()
                def _del(*a, **kw):
                    calls['n'] += 1
                    return deliver_res if calls['n'] == 1 else {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []}
                self._run_main(
                    self.root / f'st-{label}', clock_cls=self._clock(2027, 1, 8, 15, 40),
                    slot_fn=lambda *a, **kw: self._done(core=core),
                    supp_fn=lambda *a, **kw: (ev_in.set(), self.assertTrue(ev_sent.wait(3)), {'status': 'NO_NEW_FILES'})[2],
                    deliver_fn=_del,
                    wait_fn=lambda ev, d: False if ev_in.wait(3) else True,
                    alert_runner=lambda cmd, **kw: (got.append(_parse_ops_alert_call(cmd)), ev_sent.set(), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[2],
                    job=job,
                )
                self.assertIn(f'現在卡在：{expect_label}', got[0][1])
                if expect_extra: self.assertIn(expect_extra, got[0][1])
        # 3. Ambush build stage & retry partial/mixed_state (M7) + DONE before 16:20 skips alert
        sr_m7, ev_m7, m7_alerts = self._sr('m7'), threading.Event(), []
        m7_runner = lambda cmd, **kw: (m7_alerts.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1]
        wd_m7 = self.dc.Ambush1620Watchdog(sr_m7, '2027-01-08', self._job(poll_val=None), started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI), episode='ep88', alert_runner=m7_runner)
        wd_m7.set_phase('ambush_build')
        self.assertEqual(wd_m7._stuck_detail_locked(), ('產料還沒好', ''))
        wd_m7.set_phase('ambush_upload')
        self.assertEqual(wd_m7._stuck_detail_locked(), ('上傳失敗', ''))
        def m7_dup_up(cmd, **kw):
            Path(cmd[cmd.index('--receipt') + 1]).write_text(json.dumps({'status': 'STOPPED', 'write_state': 'CONFIRMED_PARTIAL', 'error': 'FILE_DUPLICATE_AFTER_CREATE', 'created': [{}]}))
            return subprocess.CompletedProcess(cmd, 3, '', '')
        class EReader:
            def children(self, p): return []
            def raw(self, m): return b''
            def close(self): pass
        self.dc.deliver_ambush_batch(self._job(), sr_m7, episode='ep88', upload_timeout=60, unknown_wait=0,
                                     sleep=lambda _: (wd_m7._fire_missing(trigger='alarm_1620'), ev_m7.set()),
                                     reader_factory=EReader, uploader_runner=m7_dup_up, on_mixed=wd_m7.mark_mixed,
                                     alert_runner=m7_runner)
        self.assertTrue(ev_m7.is_set())
        self.assertIn('半新半舊', m7_alerts[0][1])
        self.assertEqual(wd_m7._stuck_detail_locked()[0], '半新半舊')
        done_alerts = []
        self._run_main(self.root / 'st-done', clock_cls=self._clock(2027, 1, 8, 15, 40),
                       slot_fn=lambda *a, **kw: self._done(),
                       wait_fn=lambda ev, d: ev.wait(3),
                       alert_runner=lambda cmd, **kw: (done_alerts.append(cmd), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1])
        self.assertEqual(done_alerts, [])

    def test_early_exit_late_start_dedupe_arrived_once_and_captured_minute(self):
        import threading
        # Early exit: ambush fail & main STOPPED alert; BUSY silent; start >= 16:20 arms no alarm
        for name, sres, dres, exp_rc, exp_n, exp_word in (
            ('amb-fail', self._done(), {'status': 'UPLOAD_FAILED', 'mixed_state': False, 'non_retryable': False}, 0, 1, '上傳失敗'),
            ('main-stop', {'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1, 'episode': 'ep88'}, None, 3, 1, '主包還沒送完'),
            ('busy', {'status': 'BUSY', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1}, None, 3, 0, ''),
        ):
            with self.subTest(name=name):
                got = []
                rc, _, _, _ = self._run_main(
                    self.root / f'ee-{name}', clock_cls=self._clock(2027, 1, 8, 15, 40),
                    slot_fn=lambda *a, r=sres, **kw: r, deliver_fn=(lambda *a, d=dres, **kw: d) if dres else None,
                    wait_fn=lambda ev, d: ev.wait(3),
                    now_fn=lambda: dt.datetime(2027, 1, 8, 15, 45, tzinfo=TAIPEI),
                    alert_runner=lambda cmd, **kw: (got.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1],
                )
                self.assertEqual((rc, len(got)), (exp_rc, exp_n))
                if exp_n:
                    self.assertEqual(got[0][0], '週五選股料還沒到')
                    self.assertNotIn('16:20', got[0][0])
                    self.assertIn(exp_word, got[0][1])
        w_called, late_alerts = [], []
        self._run_main(self.root / 'late-ok', clock_cls=self._clock(2027, 1, 8, 16, 25),
                       slot_fn=lambda *a, **kw: self._done(), wait_fn=lambda ev, d: w_called.append(d) or True,
                       alert_runner=lambda cmd, **kw: (late_alerts.append(cmd), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1])
        self.assertEqual((w_called, late_alerts), ([], []))
        late_stop_alerts = []
        self._run_main(
            self.root / 'late-stop', clock_cls=self._clock(2027, 1, 8, 16, 25),
            slot_fn=lambda *a, **kw: {'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1, 'episode': 'ep88'},
            now_fn=lambda: dt.datetime(2027, 1, 8, 16, 25, tzinfo=TAIPEI),
            alert_runner=lambda cmd, **kw: (late_stop_alerts.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1],
        )
        self.assertEqual(late_stop_alerts[0][0], '週五選股料 16:20 還沒到')
        # Unresolved episode renders 今天這集 in messages while marker keeps unknown
        sr_unk, unk_alerts = self._sr('unk'), []
        _urec = lambda cmd, **kw: (unk_alerts.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1]
        self._run_main(
            self.root / 'unk-main', clock_cls=self._clock(2027, 1, 8, 15, 40),
            slot_fn=lambda *a, **kw: {'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1},
            now_fn=lambda: dt.datetime(2027, 1, 8, 15, 45, tzinfo=TAIPEI),
            reg_ep=None, alert_runner=_urec,
        )
        self.assertIn('今天這集', unk_alerts[0][1])
        self.assertNotIn('unknown', unk_alerts[0][1])
        unk_marker = json.loads(self.dc.ambush_alert_marker_path(self.root / 'unk-main' / 'state', '2027-01-08').read_text())
        self.assertEqual(unk_marker['episode'], 'unknown')
        wd_unk = self.dc.Ambush1620Watchdog(
            sr_unk, '2027-01-08', self._job(),
            started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            now_fn=lambda: dt.datetime(2027, 1, 8, 16, 20, tzinfo=TAIPEI), alert_runner=_urec,
        )
        with patch.object(self.dc, 'mainline_stop_episode', return_value=None):
            wd_unk._fire_missing(trigger='alarm_1620')
            wd_unk.mark_delivered()
            wd_unk._send_arrived_if_needed()
        self.dc.alert_ambush_failure(
            {'air_date': '2027-01-08', 'feed_number': 1, 'status': 'BUILD_FAILED', 'reason': 'x'},
            runner=_urec,
        )
        for _, body in unk_alerts:
            self.assertIn('今天這集', body)
            self.assertNotIn('unknown', body)
        # Dedupe: alert_ambush_failure -> 2nd non-mixed skipped, mixed still sends; rerun skipped; arrived ONCE
        b_dd, a_dd = self.root / 'dedupe', []
        (b_dd / 'state').mkdir(parents=True)
        def _rec(cmd, **kw):
            a_dd.append(_parse_ops_alert_call(cmd))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
        self.dc.alert_ambush_failure(
            {'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'status': 'BUILD_FAILED', 'reason': 'x'},
            state_root=b_dd / 'state', runner=_rec,
        )
        r_dd2 = self.dc.alert_ambush_failure(
            {'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'status': 'UPLOAD_FAILED', 'reason': 'y'},
            state_root=b_dd / 'state', runner=_rec,
        )
        self.assertEqual(r_dd2['action'], 'deduped_by_marker')
        wd_esc = self.dc.Ambush1620Watchdog(
            b_dd / 'state', '2027-01-08', self._job(),
            started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI), episode='ep88', alert_runner=_rec,
        )
        wd_esc.mark_mixed()
        self.dc.alert_ambush_failure(
            {'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'status': 'UPLOAD_FAILED', 'reason': 'z', 'mixed_state': True},
            state_root=b_dd / 'state', runner=_rec, on_alerted=wd_esc.mark_alerted,
        )
        self.assertIn('半新半舊，不能用', a_dd[-1][1])
        wd_esc.finish()
        # Watchdog escalates once from non-mixed marker to mixed alert, then skips repeat
        sr_mx, mx_al = self._sr('wd-mx-esc'), []
        _mrec = lambda cmd, **kw: (mx_al.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1]
        wd_e2 = self.dc.Ambush1620Watchdog(
            sr_mx, '2027-01-08', self._job(),
            started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI), episode='ep88', alert_runner=_mrec,
        )
        self.dc.alert_ambush_failure(
            {'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'status': 'UPLOAD_FAILED', 'reason': 'a'},
            state_root=sr_mx, runner=_mrec,
        )
        wd_e2.mark_mixed()
        wd_e2._fire_missing(trigger='alarm_1620')
        wd_e2._fire_missing(trigger='early_exit')
        self.assertEqual([t for t, _ in mx_al], ['週五選股料未送出', '週五選股料 16:20 還沒到'])
        self.assertIn('半新半舊', mx_al[1][1])
        self._run_main(b_dd, clock_cls=self._clock(2027, 1, 8, 15, 40),
                       slot_fn=lambda *a, **kw: {'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1, 'episode': 'ep88'},
                       wait_fn=lambda ev, d: False, alert_runner=_rec)
        self._run_main(b_dd, clock_cls=self._clock(2027, 1, 8, 16, 22),
                       slot_fn=lambda *a, **kw: {'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1, 'episode': 'ep88'},
                       wait_fn=lambda ev, d: False, alert_runner=_rec)
        self._run_main(b_dd, clock_cls=self._clock(2027, 1, 8, 16, 28), slot_fn=lambda *a, **kw: self._done(),
                       now_fn=lambda: dt.datetime(2027, 1, 8, 16, 28, tzinfo=TAIPEI), alert_runner=_rec)
        self._run_main(b_dd, clock_cls=self._clock(2027, 1, 8, 16, 35), slot_fn=lambda *a, **kw: self._done(),
                       now_fn=lambda: dt.datetime(2027, 1, 8, 16, 35, tzinfo=TAIPEI), alert_runner=_rec)
        self.assertEqual([t for t, _ in a_dd], ['週五選股料未送出', '週五選股料未送出', '選股料到了'])
        self.assertIn('16:28', a_dd[2][1])
        self.assertTrue(self.dc.ambush_arrived_marker_path(b_dd / 'state', '2027-01-08').is_file())
        # In-flight alert + DONE captures 16:20 even if send completes at 16:21
        sr_if, in_send, rel, now_box, if_alerts = self._sr('inflight'), threading.Event(), threading.Event(), [dt.datetime(2027, 1, 8, 16, 20, 59, tzinfo=TAIPEI)], []
        def if_alert(cmd, **kw):
            t, b = _parse_ops_alert_call(cmd)
            if t == '週五選股料 16:20 還沒到':
                in_send.set()
                rel.wait(3)
            if_alerts.append((t, b))
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
        wd_if = self.dc.Ambush1620Watchdog(sr_if, '2027-01-08', self._job(), started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
                                          episode='ep88', now_fn=lambda: now_box[0], wait_fn=lambda ev, d: False, alert_runner=if_alert)
        wd_if.start()
        self.assertTrue(in_send.wait(3))
        wd_if.mark_delivered('ep88')
        now_box[0] = dt.datetime(2027, 1, 8, 16, 21, 2, tzinfo=TAIPEI)
        rel.set()
        wd_if.finish()
        self.assertEqual([t for t, _ in if_alerts], ['週五選股料 16:20 還沒到', '選股料到了'])
        self.assertIn('16:20', if_alerts[1][1])
        self.assertNotIn('16:21', if_alerts[1][1])

    def test_isolation_ordering_non_blocking_registry_and_non_friday1_paths(self):
        import threading
        # 1. Baseline vs ok/exception/timeout/init-error: stdout JSON, exit code, receipt bytes identical
        snaps = {}
        for mode in ('none', 'ok', 'exc', 'timeout', 'init_err'):
            def runner(cmd, m=mode, **kw):
                if m == 'exc': raise RuntimeError('boom')
                if m == 'timeout': raise subprocess.TimeoutExpired(cmd, 30)
                return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
            wp = (patch.object(self.dc, 'Ambush1620Watchdog', return_value=None) if mode == 'none'
                  else patch.object(self.dc, 'Ambush1620Watchdog', side_effect=RuntimeError('init')) if mode == 'init_err' else None)
            rc, out, _, sr = self._run_main(
                self.root / f'iso-{mode}', clock_cls=self._clock(2027, 1, 8, 15, 40),
                slot_fn=lambda now, sr, p, u, **kw: self.dc.execute_once(sr, '2027-01-08-fri-1', {'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1},
                                                                         lambda: {'status': 'STOPPED', 'episode': 'ep88', 'reason': 'PREPARE_STOPPED'}, lambda r: self.fail('no upload')),
                wait_fn=lambda ev, d: False, alert_runner=runner, wd_patch=wp,
            )
            snaps[mode] = (rc, out, (sr / '2027-01-08-fri-1.json').read_bytes())
        for mode in ('ok', 'exc', 'timeout', 'init_err'):
            self.assertEqual(snaps[mode], snaps['none'])
        # 2. Empty/whitespace/non-dict stdout is error (no marker, _alerted stays False) (M2)
        sr_m2 = self._sr('m2')
        wd_m2 = self.dc.Ambush1620Watchdog(sr_m2, '2027-01-08', self._job(), started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI), episode='ep88')
        for bad_out in ('', '   ', '[]'):
            wd_m2._alert_runner = lambda cmd, o=bad_out, **kw: subprocess.CompletedProcess(cmd, 0, o, '')
            self.assertEqual(wd_m2._fire_missing(trigger='alarm_1620')['action'], 'error')
            self.assertFalse(wd_m2._alerted)
            self.assertFalse(self.dc.ambush_alert_marker_path(sr_m2, '2027-01-08').exists())
        # 3. finish() runs AFTER after_feed; early spawn_error runs async even if watchdog init failed (M4, M6)
        for label, wp in (('ord-b1', None), ('ord-m4', patch.object(self.dc, 'Ambush1620Watchdog', side_effect=RuntimeError('init')))):
            order, rel_sp, started_sp = [], threading.Event(), threading.Event()
            def sp_alert(cmd, r=rel_sp, s=started_sp, o=order, **kw):
                s.set()
                r.wait(3)
                o.append('early-alert')
                return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
            self._run_main(
                self.root / label, clock_cls=self._clock(2027, 1, 8, 15, 40),
                slot_fn=lambda *a, **kw: self._done(core=False), deliver_fn=self.dc.deliver_ambush_batch,
                supp_fn=lambda *a, s=started_sp, o=order, **kw: (self.assertTrue(s.wait(3)), o.append('supplement'), {'status': 'NO_NEW_FILES'})[2],
                after_fn=lambda *a, r=rel_sp, o=order, **kw: (o.append('after_feed'), r.set()),
                job=self._job(spawn_error='FileNotFoundError: x'), alert_runner=sp_alert, wd_patch=wp,
            )
            self.assertEqual(order, ['supplement', 'after_feed', 'early-alert'])
        # 4. finish() shares one 32s deadline and never spends 2s on an idle alarm (M5)
        t_clk, t_seen = [0.0], []
        class FakeT:
            def __init__(self, cost, tag=None):
                self.cost = cost
                self.tag = tag
            def join(self, timeout=None):
                t_seen.append((self.tag, timeout))
                t_clk[0] += self.cost
        wd_fin = self.dc.Ambush1620Watchdog(
            self._sr('fin-idle'), '2027-01-08', self._job(),
            started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI), episode='ep88',
        )
        wd_fin._thread = FakeT(2.0, 'idle')
        wd_fin._in_flight = False
        wd_fin._delivered = True
        with patch.object(self.dc.time, 'monotonic', side_effect=lambda: t_clk[0]):
            wd_fin.finish(extra_threads=[FakeT(20.0, 'e1'), FakeT(15.0, 'e2'), FakeT(5.0, 'e3')])
        self.assertEqual(t_seen, [('e1', 32.0), ('e2', 12.0)])
        t_clk[0] = 0.0
        t_seen.clear()
        wd_fin._thread = FakeT(20.0, 'busy')
        wd_fin._in_flight = True
        with patch.object(self.dc.time, 'monotonic', side_effect=lambda: t_clk[0]):
            wd_fin.finish(extra_threads=[FakeT(15.0, 'e1'), FakeT(5.0, 'e2')])
        self.assertEqual(t_seen, [('busy', 32.0), ('e1', 12.0)])
        # 5. _resolve_episode releases _lock before calling mainline_stop_episode (B2/m3)
        sr_b2, in_reg, rel_reg, phase_done = self._sr('b2'), threading.Event(), threading.Event(), threading.Event()
        wd_b2 = self.dc.Ambush1620Watchdog(sr_b2, '2027-01-08', self._job(), started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI))
        with patch.object(self.dc, 'mainline_stop_episode', side_effect=lambda *a: (in_reg.set(), rel_reg.wait(3), 'ep88')[2]):
            tr = threading.Thread(target=wd_b2._resolve_episode, daemon=True)
            tr.start()
            self.assertTrue(in_reg.wait(3))
            pt = threading.Thread(target=lambda: (wd_b2.set_phase('supplement'), phase_done.set()), daemon=True)
            pt.start()
            self.assertTrue(phase_done.wait(1.0))
            self.assertFalse(rel_reg.is_set())
            rel_reg.set()
            tr.join(3)
            pt.join(1)
        # 4. Thread.start() failure clears _thread and still alerts on finish()
        sr_ts, ts_alerts = self._sr('ts'), []
        wd_ts = self.dc.Ambush1620Watchdog(sr_ts, '2027-01-08', self._job(), started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI), episode='ep88',
                                          alert_runner=lambda cmd, **kw: (ts_alerts.append(cmd), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1])
        with patch.object(self.dc.threading.Thread, 'start', side_effect=RuntimeError('no thread')):
            wd_ts.start()
        self.assertIsNone(wd_ts._thread)
        self.assertFalse(wd_ts.alarm_armed)
        wd_ts.finish()
        self.assertEqual(len(ts_alerts), 1)
        # 5. Non-Friday-1 paths never construct Ambush1620Watchdog
        with patch.object(self.dc, 'Ambush1620Watchdog') as mw:
            self._run_main(self.root / 'nw-wed', clock_cls=self._clock(2027, 1, 6, 15, 40), slot_fn=lambda *a, **kw: self._done(slot='wed', date='2027-01-06'))
            self._run_main(self.root / 'nw-fri2', clock_cls=self._clock(2027, 1, 8, 18, 45), slot_fn=lambda *a, **kw: self._done(fn=2))
            with patch.object(self.dc, 'execute_mainline', return_value={'status': 'NO_SLOT', 'date': '2027-01-08', 'external_mutations': 0}):
                self._run_main(self.root / 'nw-ml', clock_cls=self._clock(2027, 1, 8, 17, 22), slot_fn=self.fail,
                               argv=['--mainline-only', '--state-root', str(self.root / 'nw-ml/state'), '--run-root', str(self.root / 'nw-ml/runs')])
            fm = self.root / 'rep.json'
            fm.write_text('{}')
            with patch.object(self.dc, 'replay_ready', return_value={'episode': 'ep68', 'status': 'READY', 'manifest': str(fm), 'manifest_sha256': '0'*64}), \
                    patch.object(self.dc, 'execute_replay', return_value={'status': 'DONE', 'episode': 'ep68', 'replay': True}):
                self._run_main(self.root / 'nw-rep', clock_cls=self._clock(2027, 1, 8, 15, 40), slot_fn=self.fail,
                               argv=['--state-root', str(self.root / 'nw-rep/state'), '--run-root', str(self.root / 'nw-rep/runs'), '--replay-manifest', str(fm), '--replay-manifest-sha256', '0'*64])
            fr = self.root / 'req.json'
            fr.write_text('{}')
            with patch.object(self.dc, 'resume_prepare', return_value={'status': 'STOPPED', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1}):
                self._run_main(self.root / 'nw-res', clock_cls=self._clock(2027, 1, 8, 15, 40), slot_fn=self.fail,
                               argv=['--state-root', str(self.root / 'nw-res/state'), '--run-root', str(self.root / 'nw-res/runs'),
                                     '--resume-prepare-key', '2027-01-08-fri-1', '--resume-prepare-request', str(fr), '--resume-prepare-request-sha256', '0'*64])
            mw.assert_not_called()

    def test_item2_non_retryable_mixed_carryover_bounded_reader_and_duplicate_relist(self):
        import threading
        import types
        api = self.dc.api_module()
        reject = lambda hs, m, u, headers=None, body=None: (400, {}, b'{"error":"invalid_grant"}')
        # 1. Real drive_api_uploader.py TOKEN_REFRESH_REJECTED (preflight + upload_main) vs TOKEN_REFRESH_TRANSPORT
        al_pf = []
        with patch.object(api.Http, 'request', reject):
            r_pf = self.dc.deliver_ambush_batch(self._job(), self._sr('nr-pf'), episode='ep88', notify_on_failure=False, reader_factory=self.dc.ApiReader, uploader_runner=self.fail,
                                                alert_runner=lambda cmd, **kw: (al_pf.append(cmd), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1])
        self.assertTrue(r_pf['non_retryable'])
        self.assertIn('DRIVE_API_TOKEN_REFRESH_REJECTED', r_pf['reason'])
        self.assertEqual(len(al_pf), 1)
        class EmptyR:
            def children(self, p): return []
            def raw(self, m): return b''
            def close(self): pass
        up_calls, al_up = [], []
        def real_up(cmd, **kw):
            up_calls.append(cmd)
            ns = types.SimpleNamespace(manifest=cmd[cmd.index('--manifest')+1], receipt=cmd[cmd.index('--receipt')+1],
                                       api_base=api.GOOGLE_API_BASE, credentials=str(self.creds), timeout=10, read_retries=1, backoff=0)
            with patch.object(api.Http, 'request', reject): rc = api.upload_main(ns)
            return subprocess.CompletedProcess(cmd, rc, '', '')
        r_up = self.dc.deliver_ambush_batch(self._job(), self._sr('nr-up'), episode='ep88', notify_on_failure=False, reader_factory=EmptyR, uploader_runner=real_up,
                                            alert_runner=lambda cmd, **kw: (al_up.append(cmd), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1])
        self.assertEqual((r_up['reason'], r_up['non_retryable'], len(up_calls), len(al_up)), ('TOKEN_REFRESH_REJECTED', True, 1, 1))
        def tr_err(hs, m, u, headers=None, body=None): raise api.Transport('TimeoutError')
        with patch.object(api.Http, 'request', tr_err):
            r_tr = self.dc.deliver_ambush_batch(self._job(), self._sr('nr-tr'), episode='ep88', notify_on_failure=False, reader_factory=self.dc.ApiReader, uploader_runner=self.fail, alert_runner=self.fail)
        self.assertFalse(r_tr['non_retryable'])
        self.assertIn('DRIVE_API_TOKEN_REFRESH_TRANSPORT', r_tr['reason'])
        # 2. BUILD_FAILED & VERIFY_FAILED (incl. [], falsey non-dict news/light M8) are non_retryable=True
        for name, job, exp, emsg in (
            ('spawn', self._job(spawn_error='missing'), 'BUILD_FAILED', 'missing'),
            ('bad-arr', self._job(out_dir=self.root / 'v-arr'), 'VERIFY_FAILED', 'AMBUSH_SCHEMA_INVALID'),
            ('bad-news', self._job(out_dir=self.root / 'v-news'), 'VERIFY_FAILED', 'AMBUSH_FILE_ENTRY_INVALID: news'),
            ('bad-light', self._job(out_dir=self.root / 'v-light'), 'VERIFY_FAILED', 'AMBUSH_FILE_ENTRY_INVALID: light'),
        ):
            if name.startswith('bad-'):
                d = job['out_dir']
                shutil.copytree(self.amb_dir, d)
                base_m = json.loads((d / '6-選股料-0-資料說明.json').read_text(encoding='utf-8'))
                if name == 'bad-arr': (d / '6-選股料-0-資料說明.json').write_text('[]', encoding='utf-8')
                else:
                    base_m['files']['news' if name == 'bad-news' else 'light'] = [] if name == 'bad-news' else False
                    (d / '6-選股料-0-資料說明.json').write_text(json.dumps(base_m), encoding='utf-8')
            al = []
            rr = self.dc.deliver_ambush_batch(job, self._sr(name), episode='ep88', notify_on_failure=False,
                                              alert_runner=lambda cmd, **kw: (al.append(cmd), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1])
            self.assertEqual((rr['status'], rr['non_retryable'], len(al)), (exp, True, 1))
            self.assertIn(emsg, rr['reason'])
        # 3. prior_mixed carryover (separate state roots m2) + main() clears on DONE
        pf_now, al_to, al_pf2 = [0.0], [], []
        class SlowR:
            def children(self, p):
                pf_now[0] = 55.0
                return []
            def raw(self, m): return b''
            def close(self): pass
        with patch.object(self.dc.time, 'monotonic', side_effect=lambda: pf_now[0]):
            r_to = self.dc.deliver_ambush_batch(self._job(), self._sr('mx-to'), episode='ep88', upload_timeout=60, prior_mixed=True, reader_factory=SlowR, uploader_runner=self.fail,
                                                alert_runner=lambda cmd, **kw: (al_to.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1])
        self.assertTrue(r_to['mixed_state'])
        self.assertNotIn('沒動到 Drive', r_to['reason'])
        self.assertIn('半新半舊，不能用', al_to[0][1])
        class DupR:
            def children(self, p): return [{'id': '1', 'name': '6-選股料-1-全市場.csv', 'mime_type': 'text/csv', 'trashed': False}, {'id': '2', 'name': '6-選股料-1-全市場.csv', 'mime_type': 'text/csv', 'trashed': False}]
            def raw(self, m): return b''
            def close(self): pass
        r_dup = self.dc.deliver_ambush_batch(self._job(), self._sr('mx-dup'), episode='ep88', prior_mixed=True, reader_factory=DupR, uploader_runner=self.fail,
                                             alert_runner=lambda cmd, **kw: (al_pf2.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1])
        self.assertTrue(r_dup['mixed_state'])
        self.assertIn('半新半舊，不能用', al_pf2[0][1])
        seen_pm = []
        self._run_main(self.root / 'mx-main', clock_cls=self._clock(2027, 1, 8, 15, 40), slot_fn=lambda *a, **kw: self._done(core=False),
                       deliver_fn=lambda j, s, **kw: (seen_pm.append(kw.get('prior_mixed')), {'status': 'UPLOAD_FAILED', 'mixed_state': True, 'non_retryable': False} if len(seen_pm) == 1 else {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []})[1])
        self.assertEqual(seen_pm, [False, True])
        # 3b. B1: CONFIRMED_PARTIAL then retry OSError keeps ambush_mixed=True for later preflight timeout
        orig_wn, orig_del, wn_n, b1_alerts, b1_mono, b1_rn = self.dc.write_new, self.dc.deliver_ambush_batch, [0], [], [0.0], [0]
        def b1_wn(p, data):
            wn_n[0] += 1
            if wn_n[0] == 2:
                raise OSError('disk full')
            return orig_wn(p, data)
        class B1R:
            def children(self, p):
                b1_rn[0] += 1
                if b1_rn[0] == 3:
                    b1_mono[0] = 999.0
                return []
            def raw(self, m): return b''
            def close(self): pass
        def b1_up(cmd, **kw):
            Path(cmd[cmd.index('--receipt') + 1]).write_text(json.dumps({'status': 'STOPPED', 'write_state': 'CONFIRMED_PARTIAL', 'error': 'FILE_DUPLICATE_AFTER_CREATE', 'created': [{}]}))
            return subprocess.CompletedProcess(cmd, 3, '', '')
        with patch.object(self.dc, 'write_new', side_effect=b1_wn), patch.object(self.dc.time, 'monotonic', side_effect=lambda: b1_mono[0]):
            _, _, b1_err, _ = self._run_main(self.root / 'mx-b1', clock_cls=self._clock(2027, 1, 8, 15, 40),
                slot_fn=lambda *a, **kw: self._done(core=False),
                deliver_fn=lambda j, s, **kw: orig_del(j, s, **kw, reader_factory=B1R, uploader_runner=b1_up, sleep=lambda _: None),
                alert_runner=lambda cmd, **kw: (b1_alerts.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1])
        self.assertIn('半新半舊，不能用', b1_alerts[0][1])
        self.assertNotIn('沒動到 Drive', b1_err)
        # 3c. M3: alarm sends mixed alert first, then post-supplement PREFLIGHT_TIMEOUT stays total 1 alert
        m3_amb = self.root / 'amb-m3'
        shutil.copytree(self.amb_dir, m3_amb, ignore=shutil.ignore_patterns('drive-api-upload*'))
        m3_alerts, m3_rn, m3_mono, m3_in, m3_sent = [], [0], [0.0], threading.Event(), threading.Event()
        class M3R:
            def children(self, p):
                m3_rn[0] += 1
                if m3_rn[0] == 3:
                    m3_mono[0] = 999.0
                return []
            def raw(self, m): return b''
            def close(self): pass
        def m3_up(cmd, **kw):
            Path(cmd[cmd.index('--receipt') + 1]).write_text(json.dumps({
                'status': 'STOPPED', 'write_state': 'CONFIRMED_PARTIAL',
                'error': 'FILE_DUPLICATE_AFTER_CREATE', 'created': [{}],
            }))
            return subprocess.CompletedProcess(cmd, 3, '', '')
        def m3_alert(cmd, **kw):
            m3_alerts.append(_parse_ops_alert_call(cmd))
            m3_sent.set()
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
        real_wd_cls, m3_wd = self.dc.Ambush1620Watchdog, []
        def capture_wd(*a, **kw):
            w = real_wd_cls(*a, **kw)
            m3_wd.append(w)
            return w
        def m3_supp(*a, **kw):
            import time as _t
            m3_in.set()
            self.assertTrue(m3_sent.wait(3))
            for _ in range(200):
                if m3_wd and m3_wd[0].has_mixed_alerted():
                    break
                _t.sleep(0.005)
            self.assertTrue(m3_wd and m3_wd[0].has_mixed_alerted())
            return {'status': 'NO_NEW_FILES'}
        with patch.object(self.dc.time, 'monotonic', side_effect=lambda: m3_mono[0]):
            _, _, m3_err, _ = self._run_main(
                self.root / 'mx-m3-once', clock_cls=self._clock(2027, 1, 8, 15, 40),
                slot_fn=lambda *a, **kw: self._done(core=False),
                deliver_fn=lambda j, s, **kw: orig_del(j, s, **kw, reader_factory=M3R, uploader_runner=m3_up, sleep=lambda _: None),
                supp_fn=m3_supp,
                wait_fn=lambda ev, d: False if m3_in.wait(3) else True,
                job=self._job(out_dir=m3_amb),
                alert_runner=m3_alert,
                wd_patch=patch.object(self.dc, 'Ambush1620Watchdog', side_effect=capture_wd),
            )
        self.assertIn('PREFLIGHT_TIMEOUT', m3_err)
        self.assertIn('deduped_by_marker', m3_err)
        self.assertEqual(len(m3_alerts), 1)
        self.assertIn('半新半舊', m3_alerts[0][1])
        # 4. Bounded ambush_feed_reader (main feed_reader untouched at 120s/3 retries)
        main_r = self.dc.feed_reader()
        self.assertEqual((main_r.drive.http.timeout, main_r.drive.read_retries), (120, 3))
        obs = []
        with patch.object(self.dc.time, 'monotonic', return_value=10.0), \
                patch.object(api.Http, 'request', lambda hs, m, u, headers=None, body=None: (obs.append(hs.timeout), (200, {}, b'{"access_token":"t","scope":"https://www.googleapis.com/auth/drive","expires_in":3600}'))[1]):
            r1 = self.dc.ambush_feed_reader(110.0)
            r1.drive.auth.refresh()
            r2 = self.dc.ambush_feed_reader(22.5)
            r2.drive.auth.refresh()
            with self.assertRaises(TimeoutError):
                self.dc.ambush_feed_reader(9.0).drive.http.request('GET', 'https://www.googleapis.com/drive/v3/files')
        self.assertEqual((r1.drive.read_retries, r2.drive.read_retries, obs), (1, 1, [30.0, 12.5]))
        # 5. FILE_DUPLICATE_AFTER_CREATE waits 5s, relists, uploads only missing
        sleeps, batches, r_n, landed, missing = [], [], {'n': 0}, self.all_names[:5], self.all_names[5:]
        outer = self
        class ReR:
            def children(self, p):
                r_n['n'] += 1
                return [] if r_n['n'] == 1 else [{'id': f'i{i}', 'name': n, 'mime_type': outer.dc.AMBUSH_FEED_MIMES[n], 'trashed': False} for i, n in enumerate(landed)]
            def raw(self, m): return (outer.amb_dir / m['name']).read_bytes()
            def close(self): pass
        def dup_up(cmd, **kw):
            batches.append([r['relative_path'] for r in json.loads(Path(cmd[cmd.index('--manifest')+1]).read_text())['files']])
            Path(cmd[cmd.index('--receipt')+1]).write_text(json.dumps({'status': 'STOPPED', 'write_state': 'CONFIRMED_PARTIAL', 'error': 'FILE_DUPLICATE_AFTER_CREATE', 'created': [{}]} if len(batches) == 1 else {'status': 'DONE'}))
            return subprocess.CompletedProcess(cmd, 3 if len(batches) == 1 else 0, '', '')
        r_d = self.dc.deliver_ambush_batch(self._job(), self._sr('dup-re'), episode='ep88', upload_timeout=60, unknown_wait=5,
                                           sleep=sleeps.append, reader_factory=ReR, uploader_runner=dup_up, alert_runner=self.fail)
        self.assertEqual((r_d['status'], sleeps, r_n['n'], batches[1], sorted(r_d['skipped'])), ('DONE', [5], 2, missing, sorted(landed)))


class JP99Refetch1617Test(unittest.TestCase):
    def setUp(self):
        self._env_patch = patch.dict(os.environ, {'PODCAST_DISABLE_TELEGRAM_ALERT': '1'})
        self._env_patch.start()
        self._orig_home = os.environ.get('HOME')
        self.root = Path(tempfile.mkdtemp(prefix='jp99-'))
        self.home = self.root / 'home'
        self.home.mkdir()
        os.environ['HOME'] = str(self.home)
        sp = importlib.util.spec_from_file_location('dc_jp99', ROOT / 'podcast/tools/drive-cycle.py')
        self.dc = importlib.util.module_from_spec(sp)
        sp.loader.exec_module(self.dc)
        self.dc.DRIVE_API_BASE = None
        self.all_names = [
            '6-選股料-1-全市場.csv', '6-選股料-2-下週事件.csv', '6-選股料-3-財報.csv',
            '6-選股料-4-重大公告.csv', '6-選股料-5-備用輕量.csv', '6-選股料-0-先看說明.md', '6-選股料-0-資料說明.json',
        ]
        self.v1_t0 = dt.datetime(2027, 1, 8, 15, 36, 10, tzinfo=TAIPEI)
        self.v1_state = self._make_state_20270108()
        self.v1_dir = self.root / 'v1'
        self.cache_dir = self.root / 'cache'
        self.v1_manifest = mod.build_ambush_data(
            air_date='2027-01-08', out_dir=self.v1_dir, cache_dir=self.cache_dir,
            holiday_files=[H2026, H2027], episode='ep88', feed_number=1,
            spacing=0, mops_spacing=0, fetcher=self._make_fetcher(self.v1_state, fail_t86={'20270108'}),
            sleep=lambda _: None, now_taipei=lambda: self.v1_t0,
        )

    def tearDown(self):
        self._env_patch.stop()
        if self._orig_home is None:
            os.environ.pop('HOME', None)
        else:
            os.environ['HOME'] = self._orig_home
        shutil.rmtree(self.root, ignore_errors=True)

    def _make_state_20270108(self):
        return {
            'calls': [],
            'twse_prices': {
                '20261231': [('9999', '假股甲', '100.00'), ('9998', '假股乙', '50.00')],
                '20270108': [('9999', '假股甲', '101.00'), ('9998', '假股乙', '51.50')],
            },
            'tpex_prices': {
                '20261231': [('9997', '戊測櫃', '20.00')],
                '20270108': [('9997', '戊測櫃', '20.40')],
            },
            't86_trust': {
                '20270104': {'9999': 1, '9998': 0},
                '20270105': {'9999': 2, '9998': -1},
                '20270106': {'9999': 3, '9998': 1},
                '20270107': {'9999': 4, '9998': 0},
                '20270108': {'9999': 5, '9998': 2},
            },
        }

    def _make_t86_bytes(self, ymd='20270108', lots=None, *, bad_sum=False, codes=None, stat='OK'):
        fields = ['證券代號', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數',
                  '投信買賣超股數', '自營商買賣超股數', '三大法人買賣超股數']
        if stat != 'OK':
            return json.dumps({'stat': stat}, ensure_ascii=False).encode('utf-8')
        if codes is not None:
            rows = [[c, '1000', '0', '2000', '0', '3000'] for c in codes]
        else:
            src = lots if lots is not None else {'9999': 5, '9998': 2}
            rows = []
            for c, t in src.items():
                tot = (10 + t + 1) * 1000 if bad_sum else (10 + t) * 1000
                rows.append([c, '10000', '0', str(t * 1000), '0', str(tot)])
        return json.dumps({'stat': 'OK', 'date': ymd, 'fields': fields, 'data': rows}, ensure_ascii=False).encode('utf-8')

    def _make_fetcher(self, state, *, fail_t86=None, fail_news=False, fail_punish=False, roster_codes=None, fail_urls=None):
        fail_t86 = set(fail_t86 or ())
        fail_urls = set(fail_urls or ())
        def fetcher(url, data=None, headers=None, timeout=30.0):
            state['calls'].append(url)
            if url in fail_urls:
                raise RuntimeError('simulated failure: ' + url)
            if 'MI_INDEX' in url:
                ymd = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)['date'][0]
                prices = state['twse_prices'][ymd]
                return json.dumps({
                    'stat': 'OK', 'date': ymd,
                    'tables': [{'title': '每日收盤行情(全部)', 'fields': ['證券代號', '證券名稱', '收盤價'],
                                'data': [[c, nm, p] for c, nm, p in prices]}],
                }, ensure_ascii=False).encode('utf-8')
            if 'dailyQuotes' in url:
                ymd = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)['date'][0].replace('/', '')
                prices = state['tpex_prices'][ymd]
                return json.dumps({
                    'date': ymd,
                    'tables': [{'title': '上櫃股票行情', 'fields': ['代號', '名稱', '收盤'],
                                'data': [[c, nm, p] for c, nm, p in prices]}],
                }, ensure_ascii=False).encode('utf-8')
            if '/fund/T86' in url:
                ymd = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)['date'][0]
                if ymd in fail_t86:
                    raise RuntimeError('t86 not published yet')
                return self._make_t86_bytes(ymd, state['t86_trust'][ymd])
            if 'insti/dailyTrade' in url:
                ymd = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)['date'][0].replace('/', '')
                fields = ['代號'] + [f'c{i}' for i in range(1, 23)] + ['三大法人合計買賣超股數']
                row = ['9997'] + ['0'] * 22 + ['0']
                row[10] = '5000'; row[13] = '2000'; row[22] = '0'; row[23] = '7000'
                return json.dumps({'date': ymd, 'tables': [{'fields': fields, 'data': [row]}]}, ensure_ascii=False).encode('utf-8')
            if 't187ap03_L' in url:
                rc = roster_codes or ['9999', '9998']
                return json.dumps([{'公司代號': c, '公司簡稱': f'假股{c}'} for c in rc], ensure_ascii=False).encode('utf-8')
            if 't187ap03_O' in url:
                return json.dumps([{'SecuritiesCompanyCode': '9997', 'CompanyAbbreviation': '戊測櫃'}], ensure_ascii=False).encode('utf-8')
            if 't187ap05_L' in url:
                return json.dumps([
                    {'資料年月': '11512', '公司代號': '9999', '產業別': '測試電', '營業收入-當月營收': '120000',
                     '營業收入-去年當月營收': '100000', '累計營業收入-當月累計營收': '1200000', '累計營業收入-去年累計營收': '1000000', '備註': '-'},
                    {'資料年月': '11512', '公司代號': '9998', '產業別': '測試電', '營業收入-當月營收': '80000',
                     '營業收入-去年當月營收': '80000', '累計營業收入-當月累計營收': '800000', '累計營業收入-去年累計營收': '800000', '備註': '-'},
                ], ensure_ascii=False).encode('utf-8')
            if 't187ap05_O' in url:
                return json.dumps([
                    {'資料年月': '11512', '公司代號': '9997', '產業別': '測試櫃', '營業收入-當月營收': '30000',
                     '營業收入-去年當月營收': '25000', '累計營業收入-當月累計營收': '300000', '累計營業收入-去年累計營收': '250000', '備註': '-'},
                ], ensure_ascii=False).encode('utf-8')
            if 'TWT49U' in url:
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
                return json.dumps({'stat': 'OK', 'strDate': qs['startDate'][0], 'endDate': qs['endDate'][0],
                                   'fields': ['資料日期', '股票代號'], 'data': []}, ensure_ascii=False).encode('utf-8')
            if 'TWT48U' in url:
                return json.dumps({'stat': 'OK', 'data': [['116/01/12', '9998', '假股乙', '息', '0', '0', '0', '1.0']]}, ensure_ascii=False).encode('utf-8')
            if 'tpex_exright_prepost' in url or 't187ap41_' in url:
                return json.dumps([], ensure_ascii=False).encode('utf-8')
            if 't187ap04_' in url:
                if fail_news:
                    raise RuntimeError('news down')
                return json.dumps([
                    {'發言日期': '1160108', '公司代號': '9999', '主旨 ': '測試公告', '符合條款': '1', '事實發生日': '1160108', '說明': '假內容'},
                ] if 't187ap04_L' in url else [], ensure_ascii=False).encode('utf-8')
            if 'ajax_t100sb02_1' in url:
                q = urllib.parse.parse_qs(data.decode('utf-8'))
                if q.get('TYPEK', [''])[0] == 'sii':
                    return '<html><h3>116年1月</h3><table><tr><td>9999</td><td>假股甲</td><td>116/01/12</td><td>14:00</td><td>線上</td><td>營運說明</td></tr></table></html>'.encode('utf-8')
                return '<html><div>查無資料</div></html>'.encode('utf-8')
            if 'announcement/punish' in url:
                if fail_punish:
                    raise RuntimeError('punish down')
                return json.dumps({
                    'stat': 'OK',
                    'title': '公布處置有價證券資訊 (116/01/08 至 116/01/15)\n資訊更新日期：116/01/08',
                    'fields': ['編號', '公布日期', '證券代號', '證券名稱', '累計', '處置條件', '處置起迄時間', '處置措施', '處置內容', '備註'],
                    'data': [],
                }, ensure_ascii=False).encode('utf-8')
            if 'tpex_disposal_information' in url:
                return json.dumps([], ensure_ascii=False).encode('utf-8')
            if 'ajax_t163sb04' in url:
                q = urllib.parse.parse_qs(data.decode('utf-8'))
                mk, yr, sn = q['TYPEK'][0], int(q['year'][0]), int(q['season'][0])
                hd = f'<h3>{yr}年第{sn}季</h3>'
                if mk == 'sii':
                    return make_inc_html([
                        ('9999', '假股甲', str(100000 * sn), str(30000 * sn), str(12000 * sn)),
                        ('9998', '假股乙', str(80000 * sn), str(20000 * sn), str(8000 * sn)),
                    ], heading=hd)
                return make_inc_html([('9997', '戊測櫃', str(40000 * sn), str(12000 * sn), str(4000 * sn))], heading=hd)
            raise AssertionError('unexpected url: ' + url)
        return fetcher

    def _fake_clock(self, start_dt):
        box = [start_dt]
        def now_fn():
            return box[0]
        def sleep_fn(secs):
            box[0] = box[0] + dt.timedelta(seconds=secs)
        return box, now_fn, sleep_fn

    def _clock_cls(self, y, mo, d, h, mi, sec=0):
        class C(dt.datetime):
            @classmethod
            def now(cls, tz=None):
                v = cls(y, mo, d, h, mi, sec, tzinfo=TAIPEI)
                return v.astimezone(tz) if tz is not None else v
        return C

    def test_v1_guide_promises_refetch_and_first_try_third_try_timeout_bad_data(self):
        import contextlib, io
        g1 = (self.v1_dir / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('16:17 到 16:50 之間會自動補一版到同一個位置', g1)
        self.assertIn('`6-選股料-0-資料說明.json` 的 `generated_at` 變新，就七個檔全部重新下載', g1)

        # 1. First try at 16:17 succeeds immediately
        box, now_fn, sleep_fn = self._fake_clock(dt.datetime(2027, 1, 8, 15, 50, 0, tzinfo=TAIPEI))
        seen_urls, sleeps = [], []
        def f1(url, **kw):
            seen_urls.append(url)
            return self._make_t86_bytes('20270108', {'9999': 5, '9998': 2})
        out1 = self.root / 'r-try1'
        m1 = mod.refetch_ambush_data(
            self.v1_dir, out1, air_date='2027-01-08', cache_dir=self.cache_dir, episode='ep88',
            fetcher=f1, sleep=lambda s: (sleeps.append(s), sleep_fn(s)), now_taipei=now_fn,
        )
        self.assertIsNotNone(m1)
        self.assertTrue(m1['institutional_complete'])
        self.assertEqual(len(seen_urls), 1)
        self.assertIn('/fund/T86', seen_urls[0])
        self.assertEqual(sleeps, [27 * 60])
        # Only 1, 5, 0-guide, 0-manifest changed; 2, 3, 4 byte-identical
        for fn in ('6-選股料-2-下週事件.csv', '6-選股料-3-財報.csv', '6-選股料-4-重大公告.csv'):
            self.assertEqual((out1 / fn).read_bytes(), (self.v1_dir / fn).read_bytes(), fn)
        for fn in ('6-選股料-1-全市場.csv', '6-選股料-5-備用輕量.csv', '6-選股料-0-先看說明.md', '6-選股料-0-資料說明.json'):
            self.assertNotEqual((out1 / fn).read_bytes(), (self.v1_dir / fn).read_bytes(), fn)
        # Other sources keep v1 fetched_at; T86 gets actual refetch time; generated_at updated
        v1_src = {s['欄位']: s for s in self.v1_manifest['sources']}
        r1_src = {s['欄位']: s for s in m1['sources']}
        for k, s in r1_src.items():
            if k == '上市三大法人 2027-01-08':
                self.assertEqual(s['狀態'], 'ok')
                self.assertEqual(s['抓取時間'], '2027-01-08T16:17:00+08:00')
            else:
                self.assertEqual(s, v1_src[k], k)
        g_r1 = (out1 / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('上市三大法人 1/8（五）是 16:17 抓的版本，證交所晚上會修正', g_r1)
        self.assertNotIn('16:17 到 16:50 之間會自動補一版', g_r1)
        self.assertEqual(m1['generated_at'], '2027-01-08T16:17:00+08:00')

        # 2. Succeeds on 3rd attempt (16:21) after unpublished & bad sum
        box3, now3, sleep3 = self._fake_clock(dt.datetime(2027, 1, 8, 16, 17, 0, tzinfo=TAIPEI))
        n3 = [0]
        def f3(url, **kw):
            n3[0] += 1
            if n3[0] == 1:
                return self._make_t86_bytes(stat='很抱歉，沒有符合條件的資料!')
            if n3[0] == 2:
                return self._make_t86_bytes('20270108', {'9999': 5, '9998': 2}, bad_sum=True)
            return self._make_t86_bytes('20270108', {'9999': 5, '9998': 2})
        out3 = self.root / 'r-try3'
        m3 = mod.refetch_ambush_data(
            self.v1_dir, out3, air_date='2027-01-08', cache_dir=self.cache_dir, episode='ep88',
            fetcher=f3, sleep=sleep3, now_taipei=now3,
        )
        self.assertEqual(n3[0], 3)
        self.assertIn('上市三大法人 1/8（五）是 16:21 抓的版本，證交所晚上會修正',
                      (out3 / '6-選股料-0-先看說明.md').read_text(encoding='utf-8'))
        self.assertEqual({s['欄位']: s for s in m3['sources']}['上市三大法人 2027-01-08']['抓取時間'],
                         '2027-01-08T16:21:00+08:00')

        # 3. Never ready until 16:31 -> 8 attempts (16:17..16:31 step 2m), prints 1 JSON line on stderr, no output dir
        box_no, now_no, sleep_no = self._fake_clock(dt.datetime(2027, 1, 8, 16, 17, 0, tzinfo=TAIPEI))
        n_no = [0]
        err_no = io.StringIO()
        out_no = self.root / 'r-none'
        with contextlib.redirect_stderr(err_no):
            m_no = mod.refetch_ambush_data(
                self.v1_dir, out_no, air_date='2027-01-08', cache_dir=self.cache_dir, episode='ep88',
                fetcher=lambda url, **kw: (n_no.__setitem__(0, n_no[0] + 1), self._make_t86_bytes(stat='很抱歉'))[1],
                sleep=sleep_no, now_taipei=now_no,
            )
        self.assertIsNone(m_no)
        self.assertEqual(n_no[0], 8)
        self.assertFalse(out_no.exists())
        j_no = json.loads(err_no.getvalue().strip().splitlines()[-1])
        self.assertEqual((j_no['status'], j_no['attempts']), ('NOT_READY', 8))

        # 4. Started at 16:35 -> single shot only; 16:46 -> skipped (0 attempts)
        box_35, now_35, sleep_35 = self._fake_clock(dt.datetime(2027, 1, 8, 16, 35, 0, tzinfo=TAIPEI))
        n_35 = [0]
        with contextlib.redirect_stderr(io.StringIO()):
            m_35 = mod.refetch_ambush_data(
                self.v1_dir, self.root / 'r-35', air_date='2027-01-08', cache_dir=self.cache_dir, episode='ep88',
                fetcher=lambda url, **kw: (n_35.__setitem__(0, n_35[0] + 1), self._make_t86_bytes(stat='很抱歉'))[1],
                sleep=sleep_35, now_taipei=now_35,
            )
        self.assertIsNone(m_35)
        self.assertEqual(n_35[0], 1)

        box_46, now_46, sleep_46 = self._fake_clock(dt.datetime(2027, 1, 8, 16, 46, 0, tzinfo=TAIPEI))
        n_46 = [0]
        err_46 = io.StringIO()
        with contextlib.redirect_stderr(err_46):
            m_46 = mod.refetch_ambush_data(
                self.v1_dir, self.root / 'r-46', air_date='2027-01-08', cache_dir=self.cache_dir, episode='ep88',
                fetcher=lambda url, **kw: (n_46.__setitem__(0, n_46[0] + 1), self._make_t86_bytes('20270108'))[1],
                sleep=sleep_46, now_taipei=now_46,
            )
        self.assertIsNone(m_46)
        self.assertEqual(n_46[0], 0)
        self.assertEqual(json.loads(err_46.getvalue().strip())['status'], 'SKIPPED')

        # 5. Late start at 16:30:30 / 16:17:01 with +1ms sleep wakeup jitter still hits 16:31 slot
        for label, start_t, ready_at, exp_tries in (
            ('163030', (16, 30, 30), (16, 31, 0), 2),
            ('161701', (16, 17, 1), (16, 31, 0), 8),
        ):
            with self.subTest(late_start=label):
                b_l = [dt.datetime(2027, 1, 8, *start_t, tzinfo=TAIPEI)]
                ready_dt = dt.datetime(2027, 1, 8, *ready_at, tzinfo=TAIPEI)
                tries_l = [0]
                def fl(url, **kw):
                    tries_l[0] += 1
                    return self._make_t86_bytes('20270108') if b_l[0] >= ready_dt else self._make_t86_bytes(stat='很抱歉')
                def sj(secs):
                    b_l[0] = b_l[0] + dt.timedelta(seconds=secs + 0.001)
                m_l = mod.refetch_ambush_data(
                    self.v1_dir, self.root / f'r-{label}', air_date='2027-01-08', cache_dir=self.cache_dir,
                    episode='ep88', fetcher=fl, sleep=sj, now_taipei=lambda: b_l[0],
                )
                self.assertIsNotNone(m_l)
                self.assertEqual(tries_l[0], exp_tries)

        # 6. Non-positive poll_interval rejected
        with self.assertRaisesRegex(ValueError, 'poll_interval'):
            mod.refetch_ambush_data(
                self.v1_dir, self.root / 'r-bad-iv', air_date='2027-01-08', cache_dir=self.cache_dir,
                poll_interval=0, fetcher=lambda url, **kw: self.fail('must not fetch'),
                sleep=lambda _: None, now_taipei=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
            )

        # 7. Partial ex_o parse failure must not leak ex-dividend note into v1 market CSV
        v1_exo = self.root / 'v1-exo'
        base_exo = self._make_fetcher(self._make_state_20270108(), fail_t86={'20270108'})
        def f_exo(url, **kw):
            if 'tpex_exright_prepost' in url:
                return json.dumps([
                    {'SecuritiesCompanyCode': '9997', 'ExRrightsExDividendDate': '1160106'},
                    None,
                ], ensure_ascii=False).encode('utf-8')
            return base_exo(url, **kw)
        mod.build_ambush_data(
            air_date='2027-01-08', out_dir=v1_exo, cache_dir=self.root / 'c-exo',
            holiday_files=[H2026, H2027], episode='ep88', spacing=0, mops_spacing=0,
            fetcher=f_exo, sleep=lambda _: None, now_taipei=lambda: self.v1_t0,
        )
        with (v1_exo / '6-選股料-1-全市場.csv').open(encoding='utf-8-sig') as f:
            exo_rows = {r['代號']: r for r in csv.DictReader(f)}
        self.assertNotIn('除權息', exo_rows['9997']['備註'])

    def test_low_coverage_missing_raw_bad_sha_and_failed_sources_preserved(self):
        # 1. Coverage below 60% treated as not ready
        codes120 = [f'{i}' for i in range(9501, 9621)]
        st120 = {
            'calls': [],
            'twse_prices': {
                '20261231': [(c, f'假{c}', '100.00') for c in codes120],
                '20270108': [(c, f'假{c}', '101.00') for c in codes120],
            },
            'tpex_prices': {'20261231': [('9997', '戊測櫃', '20.00')], '20270108': [('9997', '戊測櫃', '20.40')]},
            't86_trust': {d: {c: 1 for c in codes120} for d in ('20270104', '20270105', '20270106', '20270107', '20270108')},
        }
        v1_120 = self.root / 'v1-120'
        mod.build_ambush_data(
            air_date='2027-01-08', out_dir=v1_120, cache_dir=self.root / 'c-120',
            holiday_files=[H2026, H2027], episode='ep88', spacing=0, mops_spacing=0,
            fetcher=self._make_fetcher(st120, fail_t86={'20270108'}, roster_codes=codes120),
            sleep=lambda _: None, now_taipei=lambda: self.v1_t0,
        )
        _, now_c, sleep_c = self._fake_clock(dt.datetime(2027, 1, 8, 16, 17, 0, tzinfo=TAIPEI))
        tries_c = [0]
        def fc(url, **kw):
            tries_c[0] += 1
            return self._make_t86_bytes('20270108', codes=codes120[:60] if tries_c[0] == 1 else codes120)
        m_c = mod.refetch_ambush_data(
            v1_120, self.root / 'r-120', air_date='2027-01-08', cache_dir=self.root / 'c-120', episode='ep88',
            fetcher=fc, sleep=sleep_c, now_taipei=now_c,
        )
        self.assertEqual(tries_c[0], 2)
        self.assertTrue(m_c['institutional_complete'])

        # 2. Missing raw file or bad SHA aborts cleanly, v1 untouched
        v1_miss = self.root / 'v1-miss'
        shutil.copytree(self.v1_dir, v1_miss)
        (v1_miss / '.raw-run/mi-2027-01-08.json').unlink()
        with self.assertRaises(RuntimeError):
            mod.refetch_ambush_data(
                v1_miss, self.root / 'r-miss', air_date='2027-01-08', cache_dir=self.cache_dir,
                fetcher=lambda url, **kw: self.fail('must not fetch when raw missing'),
                sleep=lambda _: None, now_taipei=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
            )
        self.assertFalse((self.root / 'r-miss').exists())

        v1_badsha = self.root / 'v1-badsha'
        shutil.copytree(self.v1_dir, v1_badsha)
        p_raw = v1_badsha / '.raw-run/mi-2027-01-08.json'
        p_raw.write_bytes(p_raw.read_bytes() + b' ')
        with self.assertRaisesRegex(RuntimeError, 'SHA'):
            mod.refetch_ambush_data(
                v1_badsha, self.root / 'r-badsha', air_date='2027-01-08', cache_dir=self.cache_dir,
                fetcher=lambda url, **kw: self.fail('must not fetch when SHA mismatch'),
                sleep=lambda _: None, now_taipei=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
            )
        self.assertFalse((self.root / 'r-badsha').exists())

        # 3. Other failed sources in v1 stay failed with original reason, never refetched
        v1_fail = self.root / 'v1-other-fail'
        st_f = self._make_state_20270108()
        m_v1f = mod.build_ambush_data(
            air_date='2027-01-08', out_dir=v1_fail, cache_dir=self.root / 'c-fail',
            holiday_files=[H2026, H2027], episode='ep88', spacing=0, mops_spacing=0,
            fetcher=self._make_fetcher(st_f, fail_t86={'20270108'}, fail_news=True, fail_punish=True),
            sleep=lambda _: None, now_taipei=lambda: self.v1_t0,
        )
        seen_f = []
        m_rf = mod.refetch_ambush_data(
            v1_fail, self.root / 'r-other-fail', air_date='2027-01-08', cache_dir=self.root / 'c-fail', episode='ep88',
            fetcher=lambda url, **kw: (seen_f.append(url), self._make_t86_bytes('20270108', {'9999': 5, '9998': 2}))[1],
            sleep=lambda _: None, now_taipei=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
        )
        self.assertEqual(len(seen_f), 1)
        self.assertIn('/fund/T86', seen_f[0])
        v1f_by = {s['欄位']: s for s in m_v1f['sources']}
        rf_by = {s['欄位']: s for s in m_rf['sources']}
        for field in ('上市重大公告', '上櫃重大公告', '上市處置股票'):
            self.assertEqual(rf_by[field], v1f_by[field])
            self.assertEqual(rf_by[field]['狀態'], 'failed')
        # 6-file package (both news failed) must say 六個檔, not 七個檔
        g_6f = (v1_fail / '6-選股料-0-先看說明.md').read_text(encoding='utf-8')
        self.assertIn('六個檔全部重新下載', g_6f)
        self.assertNotIn('七個檔全部重新下載', g_6f)

        # 4. Failed source that STILL recorded raw file & SHA must still be verified
        v1_fr = self.root / 'v1-failed-raw'
        base_f_fr = self._make_fetcher(self._make_state_20270108(), fail_t86={'20270108'})
        def f_bad_punish(url, **kw):
            if 'announcement/punish' in url:
                return json.dumps({
                    'stat': 'OK',
                    'title': '公布處置有價證券資訊 (116/01/08 至 116/01/15)\n資訊更新日期：116/01/08',
                    'fields': ['編號', '錯欄'], 'data': [[1, 'x']],
                }, ensure_ascii=False).encode('utf-8')
            return base_f_fr(url, **kw)
        mod.build_ambush_data(
            air_date='2027-01-08', out_dir=v1_fr, cache_dir=self.root / 'c-fr',
            holiday_files=[H2026, H2027], episode='ep88', spacing=0, mops_spacing=0,
            fetcher=f_bad_punish, sleep=lambda _: None, now_taipei=lambda: self.v1_t0,
        )
        p_fr = v1_fr / '.raw-run/punish-l.json'
        p_fr.write_bytes(b'MISMATCH')
        with self.assertRaisesRegex(RuntimeError, 'SHA'):
            mod.refetch_ambush_data(
                v1_fr, self.root / 'r-fr-sha', air_date='2027-01-08', cache_dir=self.root / 'c-fr',
                fetcher=lambda url, **kw: self.fail('must not fetch'), sleep=lambda _: None,
                now_taipei=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
            )
        p_fr.unlink()
        with self.assertRaisesRegex(RuntimeError, '找不到'):
            mod.refetch_ambush_data(
                v1_fr, self.root / 'r-fr-miss', air_date='2027-01-08', cache_dir=self.root / 'c-fr',
                fetcher=lambda url, **kw: self.fail('must not fetch'), sleep=lambda _: None,
                now_taipei=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
            )

    def test_drive_cycle_conditions_partial_retry_alerts_and_isolation(self):
        import contextlib, io
        # 1. Non-matching conditions skip immediately without calling refetch runner
        # 1a. Holiday week (2026-12-25: last_close_date=2026-12-24 != air_date)
        hol_dir = self.root / 'hol-v1'
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=hol_dir, cache_dir=self.root / 'hol-c',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher({**base_state(), 'fail_t86': {'20261224'}}), sleep=lambda _: None,
        )
        self.assertFalse(self.dc.needs_twse_1617_refetch(hol_dir, '2026-12-25'))
        # 1b. Missing TPEX flow
        tpex_dir = self.root / 'tpex-miss'
        mod.build_ambush_data(
            air_date='2027-01-08', out_dir=tpex_dir, cache_dir=self.root / 'tc',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=self._make_fetcher(self._make_state_20270108(), fail_t86={'20270108'}, fail_urls={
                mod.TPEX_INSTI.format(y_m_d='2027/01/08'),
            }), sleep=lambda _: None, now_taipei=lambda: self.v1_t0,
        )
        self.assertFalse(self.dc.needs_twse_1617_refetch(tpex_dir, '2027-01-08'))
        # 1c. Missing prior day TWSE flow
        prev_dir = self.root / 'prev-miss'
        mod.build_ambush_data(
            air_date='2027-01-08', out_dir=prev_dir, cache_dir=self.root / 'pc',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=self._make_fetcher(self._make_state_20270108(), fail_t86={'20270107', '20270108'}),
            sleep=lambda _: None, now_taipei=lambda: self.v1_t0,
        )
        self.assertFalse(self.dc.needs_twse_1617_refetch(prev_dir, '2027-01-08'))
        # 1d. Valid v1 matches
        self.assertTrue(self.dc.needs_twse_1617_refetch(self.v1_dir, '2027-01-08', today='2027-01-08'))

        # 2. Prepare a refetched output dir for delivery tests
        ref_dir = self.root / 'ref-ok'
        mod.refetch_ambush_data(
            self.v1_dir, ref_dir, air_date='2027-01-08', cache_dir=self.cache_dir, episode='ep88',
            fetcher=lambda url, **kw: self._make_t86_bytes('20270108', {'9999': 5, '9998': 2}),
            sleep=lambda _: None, now_taipei=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
        )
        class FakeP:
            def __init__(self, rc=0): self.rc = rc
            def poll(self): return self.rc
            def wait(self, timeout=None): return self.rc
            def terminate(self): pass
            def kill(self): pass
        v1_job = {'proc': FakeP(0), 'out_dir': self.v1_dir, 'air_date': '2027-01-08', 'feed_number': 1, 'started': 0.0, 'spawn_error': None}

        # 2a. Partial upload then immediate retry succeeds -> 0 alerts
        sr1 = self.root / 'sr-p1'
        sr1.mkdir()
        alerts1, up_calls1 = [], []
        def fake_refetch_runner(cmd, **kw):
            target = Path(cmd[cmd.index('--out') + 1])
            shutil.copytree(ref_dir, target)
            return subprocess.CompletedProcess(cmd, 0, '{"status":"OK"}', '')
        def fake_deliver_p1(job, state_root, **kw):
            up_calls1.append(kw.get('prior_mixed'))
            if len(up_calls1) == 1:
                if kw.get('on_mixed'):
                    kw['on_mixed']()
                return {'status': 'UPLOAD_FAILED', 'mixed_state': True, 'non_retryable': False, 'reason': 'PARTIAL'}
            return {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': ['a'], 'skipped': ['b']}
        wd1 = self.dc.Ambush1620Watchdog(
            sr1, '2027-01-08', v1_job, started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep88', alert_runner=lambda cmd, **kw: (alerts1.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1],
        )
        wd1.mark_delivered('ep88')
        res_p1 = self.dc.run_ambush_1617_refetch(
            v1_job, sr1, self.root / 'runs-p1', episode='ep88', watchdog=wd1,
            now_fn=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
            refetch_runner=fake_refetch_runner, deliver_fn=fake_deliver_p1,
            alert_runner=wd1._alert_runner,
        )
        wd1.finish()
        self.assertEqual(res_p1['status'], 'DONE')
        self.assertEqual(up_calls1, [False, True])
        self.assertEqual(alerts1, [])

        # 2b. Partial upload fails twice -> exactly 1 "半新半舊" alert, and no bogus "選股料到了"
        sr2 = self.root / 'sr-p2'
        sr2.mkdir()
        alerts2 = []
        al2 = lambda cmd, **kw: (alerts2.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1]
        def fake_deliver_p2(job, state_root, **kw):
            if kw.get('on_mixed'):
                kw['on_mixed']()
            return {'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1,
                    'status': 'UPLOAD_FAILED', 'state_label': '失敗', 'mixed_state': True, 'non_retryable': False, 'reason': 'PARTIAL'}
        wd2 = self.dc.Ambush1620Watchdog(
            sr2, '2027-01-08', v1_job, started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep88', alert_runner=al2,
        )
        wd2.mark_delivered('ep88')
        self.dc.run_ambush_1617_refetch(
            v1_job, sr2, self.root / 'runs-p2', episode='ep88', watchdog=wd2,
            now_fn=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
            refetch_runner=fake_refetch_runner, deliver_fn=fake_deliver_p2, alert_runner=al2,
        )
        wd2.finish()
        self.assertEqual(len(alerts2), 1)
        self.assertIn('半新半舊', alerts2[0][1])

        # 2c. v1 failed & 16:20 alerted "還沒到"; refetch succeeds -> exactly 1 "選股料到了"
        sr3 = self.root / 'sr-p3'
        sr3.mkdir()
        alerts3, t3_box = [], [dt.datetime(2027, 1, 8, 16, 20, tzinfo=TAIPEI)]
        al3 = lambda cmd, **kw: (alerts3.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1]
        wd3 = self.dc.Ambush1620Watchdog(
            sr3, '2027-01-08', v1_job, started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep88', now_fn=lambda: t3_box[0], alert_runner=al3,
        )
        wd3._fire_missing(trigger='alarm_1620')
        self.assertEqual(len(alerts3), 1)
        t3_box[0] = dt.datetime(2027, 1, 8, 16, 22, tzinfo=TAIPEI)
        self.dc.run_ambush_1617_refetch(
            v1_job, sr3, self.root / 'runs-p3', episode='ep88', watchdog=wd3,
            now_fn=lambda: t3_box[0],
            refetch_runner=fake_refetch_runner,
            deliver_fn=lambda j, s, **kw: {'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': ['a'], 'skipped': []},
            alert_runner=al3,
        )
        wd3.finish()
        self.assertEqual([t for t, _ in alerts3], ['週五選股料 16:20 還沒到', '選股料到了'])
        self.assertIn('16:22', alerts3[1][1])

        # 3. Main() isolation: main stopped skips refetch; refetch exception doesn't change exit code or stdout
        base = self.root / 'iso-main'
        (base / 'state').mkdir(parents=True)
        (base / 'runs').mkdir(parents=True)
        out_s, err_s = io.StringIO(), io.StringIO()
        order = []
        with (
            patch.object(self.dc.datetime, 'datetime', self._clock_cls(2027, 1, 8, 15, 40)),
            patch.object(self.dc.platform, 'system', return_value='Darwin'),
            patch.object(self.dc, 'require_development_host'),
            patch.object(self.dc, 'DRIVE_API_BASE', None),
            patch.object(self.dc, 'AMBUSH_1620_WAIT', lambda ev, d: ev.wait(2)),
            patch.object(self.dc, 'AMBUSH_ALERT_RUNNER', lambda cmd, **kw: subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')),
            patch.object(self.dc, 'start_ambush_build', return_value=v1_job),
            patch.object(self.dc, 'execute_slot', return_value={'status': 'DONE', 'date': '2027-01-08', 'slot': 'fri', 'feed_number': 1, 'episode': 'ep88',
                                                                'preparation': {'status': 'READY', 'episode': 'ep88', 'core_ready': True},
                                                                'upload': {'status': 'DONE', 'episode': 'ep88'}}),
            patch.object(self.dc, 'deliver_ambush_batch', return_value={'status': 'DONE', 'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1, 'files': [], 'skipped': []}),
            patch.object(self.dc, 'after_feed', side_effect=lambda *a, **kw: (order.append('after_feed'), None)[1]),
            patch.object(self.dc, 'run_ambush_1617_refetch', side_effect=lambda *a, **kw: (order.append('refetch'), (_ for _ in ()).throw(RuntimeError('boom')))[1]),
            patch.object(self.dc, 'record_stop_alert'),
            contextlib.redirect_stdout(out_s),
            contextlib.redirect_stderr(err_s),
        ):
            rc = self.dc.main(['--state-root', str(base / 'state'), '--run-root', str(base / 'runs')])
        self.assertEqual(rc, 0)
        self.assertEqual(order, ['after_feed', 'refetch'])
        self.assertEqual(json.loads(out_s.getvalue())['status'], 'DONE')
        self.assertIn('RuntimeError', err_s.getvalue())

        # 4. Real deliver_ambush_batch: CONFIRMED_PARTIAL then retry succeeds (0 alerts) vs fails twice (1 mixed alert, no arrived)
        for label, fail_both in (('real-ok', False), ('real-fail', True)):
            with self.subTest(label=label):
                sr_r = self._sr(label) if hasattr(self, '_sr') else (self.root / label)
                sr_r.mkdir(parents=True, exist_ok=True)
                alerts_r, calls_r, landed = [], [], set(self.all_names[:3])
                al_r = lambda cmd, **kw: (alerts_r.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1]
                class PartialR:
                    def children(self, p):
                        if not calls_r:
                            return []
                        return [{'id': f'i{i}', 'name': n, 'mime_type': outer.dc.AMBUSH_FEED_MIMES[n], 'trashed': False} for i, n in enumerate(sorted(landed))]
                    def raw(self, m): return (ref_dir / m['name']).read_bytes()
                    def close(self): pass
                outer = self
                def partial_up(cmd, **kw):
                    names = [r['relative_path'] for r in json.loads(Path(cmd[cmd.index('--manifest') + 1]).read_text())['files']]
                    calls_r.append(names)
                    is_fail = fail_both or (len(calls_r) == 1)
                    Path(cmd[cmd.index('--receipt') + 1]).write_text(json.dumps(
                        {'status': 'STOPPED', 'write_state': 'CONFIRMED_PARTIAL', 'error': 'UPLOAD_ERR', 'created': [{}]}
                        if is_fail else {'status': 'DONE'}
                    ))
                    return subprocess.CompletedProcess(cmd, 3 if is_fail else 0, '', '')
                wd_r = self.dc.Ambush1620Watchdog(
                    sr_r, '2027-01-08', v1_job, started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
                    episode='ep88', alert_runner=al_r,
                )
                wd_r.mark_delivered('ep88')
                res_r = self.dc.run_ambush_1617_refetch(
                    v1_job, sr_r, self.root / f'runs-{label}', episode='ep88', watchdog=wd_r,
                    now_fn=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
                    refetch_runner=fake_refetch_runner,
                    deliver_fn=lambda j, s, **kw: self.dc.deliver_ambush_batch(j, s, **kw, reader_factory=PartialR, uploader_runner=partial_up, sleep=lambda _: None),
                    alert_runner=al_r,
                )
                wd_r.finish()
                self.assertEqual(len(calls_r), 2)
                self.assertEqual(calls_r[1], [n for n in calls_r[0] if n not in landed])
                if not fail_both:
                    self.assertEqual(res_r['status'], 'DONE')
                    self.assertEqual(alerts_r, [])
                else:
                    self.assertEqual(len(alerts_r), 1)
                    self.assertIn('半新半舊', alerts_r[0][1])

        # 5. Major 1: uploader called at most 2 times even if 1st partial leaves <10s budget
        sr_cap, up_cap, mono_cap, al_cap = self._sr('m1-cap') if hasattr(self, '_sr') else (self.root / 'm1-cap'), [], [0.0], []
        sr_cap.mkdir(parents=True, exist_ok=True)
        class CapR:
            def children(self, p): return []
            def raw(self, m): return b''
            def close(self): pass
        def cap_up(cmd, **kw):
            up_cap.append(1)
            if len(up_cap) == 1:
                mono_cap[0] = 111.0
            Path(cmd[cmd.index('--receipt') + 1]).write_text(json.dumps(
                {'status': 'STOPPED', 'write_state': 'CONFIRMED_PARTIAL', 'error': 'UPLOAD_ERR', 'created': [{}]}
            ))
            return subprocess.CompletedProcess(cmd, 3, '', '')
        with patch.object(self.dc.time, 'monotonic', side_effect=lambda: mono_cap[0]):
            self.dc.run_ambush_1617_refetch(
                v1_job, sr_cap, self.root / 'runs-cap', episode='ep88',
                now_fn=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
                refetch_runner=fake_refetch_runner,
                deliver_fn=lambda j, s, **kw: self.dc.deliver_ambush_batch(j, s, **kw, reader_factory=CapR, uploader_runner=cap_up, sleep=lambda _: None),
                alert_runner=lambda cmd, **kw: (al_cap.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1],
            )
        self.assertEqual((len(up_cap), len(al_cap)), (2, 1))

        # 6. Major 2: concurrent watchdog in-flight mixed alert + refetch mixed failure -> exactly 1 alert
        import threading
        sr_race, al_race, in_wd, rel_wd = self.root / 'm2-race', [], threading.Event(), threading.Event()
        sr_race.mkdir(parents=True, exist_ok=True)
        def race_alert(cmd, **kw):
            al_race.append(_parse_ops_alert_call(cmd))
            if not in_wd.is_set():
                in_wd.set()
                rel_wd.wait(3)
            return subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', '')
        wd_race = self.dc.Ambush1620Watchdog(
            sr_race, '2027-01-08', v1_job, started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep88', alert_runner=race_alert,
        )
        wd_race.mark_mixed()
        t_wd = threading.Thread(target=lambda: wd_race._fire_missing(trigger='alarm_1620'), daemon=True)
        t_wd.start()
        self.assertTrue(in_wd.wait(3))
        t_rf = threading.Thread(target=lambda: self.dc.run_ambush_1617_refetch(
            v1_job, sr_race, self.root / 'runs-race', episode='ep88', watchdog=wd_race, prior_mixed=True,
            now_fn=lambda: dt.datetime(2027, 1, 8, 16, 20, tzinfo=TAIPEI),
            refetch_runner=fake_refetch_runner,
            deliver_fn=lambda j, s, **kw: {'episode': 'ep88', 'air_date': '2027-01-08', 'feed_number': 1,
                                           'status': 'UPLOAD_FAILED', 'state_label': '失敗', 'mixed_state': True,
                                           'non_retryable': False, 'retried': True, 'reason': 'PARTIAL'},
            alert_runner=race_alert,
        ), daemon=True)
        t_rf.start()
        rel_wd.set()
        t_wd.join(3)
        t_rf.join(3)
        self.assertEqual(len(al_race), 1)

        # 7. Minor 5: v1 delivered + refetch preflight non-retryable duplicate -> no bogus "選股料到了"
        sr_m5, al_m5 = self.root / 'm5-dup', []
        sr_m5.mkdir(parents=True, exist_ok=True)
        class DupR:
            def children(self, p): return [{'id': '1', 'name': '6-選股料-1-全市場.csv', 'mime_type': 'text/csv', 'trashed': False},
                                           {'id': '2', 'name': '6-選股料-1-全市場.csv', 'mime_type': 'text/csv', 'trashed': False}]
            def raw(self, m): return b''
            def close(self): pass
        wd_m5 = self.dc.Ambush1620Watchdog(
            sr_m5, '2027-01-08', v1_job, started_at=dt.datetime(2027, 1, 8, 15, 35, tzinfo=TAIPEI),
            episode='ep88', alert_runner=lambda cmd, **kw: (al_m5.append(_parse_ops_alert_call(cmd)), subprocess.CompletedProcess(cmd, 0, '{"action":"notified"}', ''))[1],
        )
        wd_m5.mark_delivered('ep88')
        self.dc.run_ambush_1617_refetch(
            v1_job, sr_m5, self.root / 'runs-m5', episode='ep88', watchdog=wd_m5,
            now_fn=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
            refetch_runner=fake_refetch_runner,
            deliver_fn=lambda j, s, **kw: self.dc.deliver_ambush_batch(j, s, **kw, reader_factory=DupR, uploader_runner=self.fail),
            alert_runner=wd_m5._alert_runner,
        )
        wd_m5.finish()
        self.assertEqual(al_m5, [])

    def test_v102_reads_both_v1_missing_day_and_refetched_versions(self):
        ref_dir = self.root / 'r-v102'
        mod.refetch_ambush_data(
            self.v1_dir, ref_dir, air_date='2027-01-08', cache_dir=self.cache_dir, episode='ep88',
            fetcher=lambda url, **kw: self._make_t86_bytes('20270108', {'9999': 5, '9998': 2}),
            sleep=lambda _: None, now_taipei=lambda: dt.datetime(2027, 1, 8, 16, 17, tzinfo=TAIPEI),
        )
        picks_path = self.root / 'picks.json'
        picks_path.write_text(json.dumps({
            '結果': '選股', '誰選的': '寫稿對話', '模型': 'test', '本人說好': '還沒', '空手原因': '',
            '候選池': [
                {'代號': '9999', '怎麼找到的': '下週有法說或公告', '完整研究過': '是', '原因': '法說'},
                {'代號': '9998', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': '同業'},
            ],
            '入選': [{
                '代號': '9999', '入選理由': '測試', '下週催化': '線上法說', '催化日期': '2027-01-12',
                '催化出處': 'https://example.test/ev9999', '和同業比': '穩定', '失效條件': '下修',
            }],
        }, ensure_ascii=False), encoding='utf-8')
        v102 = ROOT / 'podcast/app-tools/ambush-picks/ambush-picks-v1.0.2.py'
        for label, d_dir, exp_fw, exp_tw, exp_f, exp_t in (
            ('v1', self.v1_dir, None, None, [10, 10, 10, 10, None], [1, 2, 3, 4, None]),
            ('refetch', ref_dir, 50, 15, [10, 10, 10, 10, 10], [1, 2, 3, 4, 5]),
        ):
            with self.subTest(version=label):
                out_w = self.root / f'v102-{label}'
                lr = subprocess.run([sys.executable, '-I', str(v102), '查', '--data', str(d_dir), '9999'], capture_output=True, text=True)
                self.assertEqual(lr.returncode, 0, lr.stdout + lr.stderr)
                cr = subprocess.run([sys.executable, '-I', str(v102), '檢查', '--data', str(d_dir), '--picks', str(picks_path)], capture_output=True, text=True)
                self.assertEqual(cr.returncode, 0, cr.stdout + cr.stderr)
                wr = subprocess.run([sys.executable, '-I', str(v102), '寫出', '--data', str(d_dir), '--picks', str(picks_path), '--out', str(out_w)], capture_output=True, text=True)
                self.assertEqual(wr.returncode, 0, wr.stdout + wr.stderr)
                card = json.loads((out_w / '偷偷埋伏-圖卡.json').read_text(encoding='utf-8'))[0]
                self.assertEqual((card['f_week'], card['t_week'], card['f'], card['t']), (exp_fw, exp_tw, exp_f, exp_t))


class JP125PythonCutoverTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)

    def test_cash_dividend_blank_vs_pure_right_vs_explicit_zero(self):
        from decimal import Decimal
        self.assertEqual(mod.format_cash_dividend(None, '除息'), '待公告')
        self.assertEqual(mod.format_cash_dividend(None, '息'), '待公告')
        self.assertEqual(mod.format_cash_dividend(None, '除權息'), '待公告')
        self.assertEqual(mod.format_cash_dividend(None, '權息'), '待公告')
        self.assertEqual(mod.format_cash_dividend(None, '除權'), '0')
        self.assertEqual(mod.format_cash_dividend(None, '權'), '0')
        self.assertEqual(mod.format_cash_dividend(Decimal('0'), '除息'), '0')
        self.assertEqual(mod.format_cash_dividend(Decimal('0.00'), '息'), '0')
        self.assertEqual(mod.format_cash_dividend(Decimal('2.50'), '除息'), '2.5')

        st = base_state()
        st['twse_prices']['20261218'].append(('9999', '假股甲', '100.00'))
        st['twse_prices']['20261224'].append(('9999', '假股甲', '101.00'))
        st['tpex_prices']['20261218'] = [
            ('9998', '假股乙', '50.00'),
            ('9997', '假股丙', '40.00'),
            ('9996', '假股丁', '30.00'),
            ('9995', '假股戊', '20.00'),
            ('9994', '假股己', '25.00'),
        ]
        st['tpex_prices']['20261224'] = [
            ('9998', '假股乙', '50.50'),
            ('9997', '假股丙', '40.50'),
            ('9996', '假股丁', '30.50'),
            ('9995', '假股戊', '20.50'),
            ('9994', '假股己', '25.50'),
        ]
        base_fetch = make_fake_fetcher(st)

        def fetcher(url, data=None, headers=None, timeout=30.0):
            if 'TWT48U' in url:
                return json.dumps({
                    'stat': 'OK',
                    'date': '20261224',
                    'data': [
                        ['115/12/29', '9991', '甲測電', '息', '', '0', '0', ''],
                        ['115/12/29', '9992', '乙測科', '權', '10', '0', '0', ''],
                        ['115/12/29', '9999', '假股甲', '息', '0', '0', '0', '0'],
                    ],
                }, ensure_ascii=False).encode('utf-8')
            if 'tpex_exright_prepost' in url:
                return json.dumps([
                    {'Date': '1151224', 'ExRrightsExDividendDate': '115/12/29', 'SecuritiesCompanyCode': '9998',
                     'ExRrightsExDividend': '除息', 'CashDividend': '', 'StockDividendRatio': '', 'SubscriptionRatioToNewSharesIssued': ''},
                    {'Date': '1151224', 'ExRrightsExDividendDate': '115/12/29', 'SecuritiesCompanyCode': '9997',
                     'ExRrightsExDividend': '除權息', 'CashDividend': '  ', 'StockDividendRatio': '1.0', 'SubscriptionRatioToNewSharesIssued': ''},
                    {'Date': '1151224', 'ExRrightsExDividendDate': '115/12/29', 'SecuritiesCompanyCode': '9996',
                     'ExRrightsExDividend': '除權', 'CashDividend': '', 'StockDividendRatio': '1.5', 'SubscriptionRatioToNewSharesIssued': '0'},
                    {'Date': '1151224', 'ExRrightsExDividendDate': '115/12/29', 'SecuritiesCompanyCode': '9995',
                     'ExRrightsExDividend': '除息', 'CashDividend': '0', 'StockDividendRatio': '0', 'SubscriptionRatioToNewSharesIssued': '0'},
                    {'Date': '1151224', 'ExRrightsExDividendDate': '115/12/29', 'SecuritiesCompanyCode': '9994',
                     'ExRrightsExDividend': '除息', 'CashDividend': '2.50', 'StockDividendRatio': '0', 'SubscriptionRatioToNewSharesIssued': '0'},
                ], ensure_ascii=False).encode('utf-8')
            return base_fetch(url, data=data, headers=headers, timeout=timeout)

        out = self.root / 'cash-div'
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out, cache_dir=self.root / 'cash-div-cache',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=fetcher, sleep=lambda _: None,
            now_taipei=lambda: dt.datetime(2026, 12, 24, 21, 0, tzinfo=TAIPEI),
        )
        with (out / '6-選股料-2-下週事件.csv').open(encoding='utf-8-sig') as f:
            ev = {r['代號']: r['內容'] for r in csv.DictReader(f) if r['事件'] == '除權息'}
        self.assertIn('現金股利 待公告', ev['9991'])
        self.assertIn('現金股利 待公告；無償配股率 10', ev['9992'])
        self.assertIn('現金股利 0', ev['9999'])
        self.assertIn('現金股利 待公告；無償配股率 0；現金增資配股率 0', ev['9998'])
        self.assertIn('現金股利 待公告；無償配股率 1；現金增資配股率 0', ev['9997'])
        self.assertIn('現金股利 0；無償配股率 1.5；現金增資配股率 0', ev['9996'])
        self.assertIn('現金股利 0；無償配股率 0；現金增資配股率 0', ev['9995'])
        self.assertIn('現金股利 2.5；無償配股率 0；現金增資配股率 0', ev['9994'])

    def test_extracted_one_copy_helpers(self):
        from decimal import Decimal
        # F13 / F14
        self.assertEqual(mod.roc_to_ad(115), 2026)
        self.assertEqual(mod.roc_to_ad('116'), 2027)
        self.assertEqual(mod.ad_to_roc(2026), 115)
        self.assertEqual(mod.ad_to_roc(2027), 116)
        # F07
        mod.verify_insti_total(Decimal('10'), Decimal('5'), Decimal('1'), Decimal('15'), 'T86 ', '9999', '2026-12-24')
        with self.assertRaisesRegex(ValueError, r'T86 三大法人加總不合：9999 2026-12-24'):
            mod.verify_insti_total(Decimal('10'), Decimal('5'), Decimal('1'), Decimal('14'), 'T86 ', '9999', '2026-12-24')
        with self.assertRaisesRegex(ValueError, r'上櫃法人三大法人加總不合：9998 2026-12-24'):
            mod.verify_insti_total(Decimal('10'), Decimal('5'), Decimal('1'), Decimal('18'), '上櫃法人', '9998', '2026-12-24')
        # F06
        self.assertFalse(mod.week_complete([], set()))
        self.assertFalse(mod.week_complete(['2026-12-21', '2026-12-22'], {'2026-12-21'}))
        self.assertTrue(mod.week_complete(['2026-12-21', '2026-12-22'], {'2026-12-21', '2026-12-22'}))
        # F08
        self.assertFalse(mod.in_return_window(None, '2026-12-18', '2026-12-24'))
        self.assertFalse(mod.in_return_window('2026-12-18', '2026-12-18', '2026-12-24'))
        self.assertTrue(mod.in_return_window('2026-12-21', '2026-12-18', '2026-12-24'))
        self.assertTrue(mod.in_return_window('2026-12-24', '2026-12-18', '2026-12-24'))
        self.assertFalse(mod.in_return_window('2026-12-25', '2026-12-18', '2026-12-24'))
        # F11 (period overlap) vs F12 (single-day inclusion)
        self.assertTrue(mod.overlaps_window('2026-12-20', '2026-12-28', '2026-12-28', '2026-12-31'))
        self.assertTrue(mod.overlaps_window('2026-12-31', '2027-01-05', '2026-12-28', '2026-12-31'))
        self.assertTrue(mod.overlaps_window('2026-12-20', '2027-01-05', '2026-12-28', '2026-12-31'))
        self.assertFalse(mod.overlaps_window('2026-12-20', '2026-12-27', '2026-12-28', '2026-12-31'))
        self.assertFalse(mod.overlaps_window(None, '2026-12-29', '2026-12-28', '2026-12-31'))
        self.assertTrue(mod.include_single_day_event('2026-12-29', '9999', {'2026-12-29'}, {'9999'}))
        self.assertFalse(mod.include_single_day_event('2026-12-29', '9998', {'2026-12-29'}, {'9999'}))
        self.assertFalse(mod.include_single_day_event('2026-12-30', '9999', {'2026-12-29'}, {'9999'}))
        self.assertFalse(mod.include_single_day_event(None, '9999', {'2026-12-29'}, {'9999'}))
        # F09
        self.assertEqual(mod.format_ratio_or_zero(None), '0')
        self.assertEqual(mod.format_ratio_or_zero(Decimal('1.50')), '1.5')
        # F05 + whole lots
        self.assertEqual(mod.shares_to_whole_lots(Decimal('500')), 1)
        self.assertEqual(mod.shares_to_whole_lots(Decimal('-500')), -1)
        fl = {'2026-12-21': {'9999': (Decimal('1500'), Decimal('-500'), Decimal('0'), Decimal('1000'))}, '2026-12-22': {}}
        self.assertEqual(
            mod.daily_lots(fl, {'2026-12-21', '2026-12-22'}, ['2026-12-21', '2026-12-22', '2026-12-23'], '9999', 0),
            '2 0 沒有',
        )
        self.assertEqual(
            mod.daily_lots(fl, {'2026-12-21', '2026-12-22'}, ['2026-12-21', '2026-12-22', '2026-12-23'], '9999', 1),
            '-1 0 沒有',
        )
        # F04 (kept separate: revenue allows cur=0, price requires both > 0)
        self.assertEqual(mod.fmt_yoy(Decimal('0'), Decimal('100')), '-100.00')
        self.assertEqual(mod.weekly_price_change_and_bucket(Decimal('100'), Decimal('0')), ('沒有', '沒有'))
        self.assertEqual(mod.weekly_price_change_and_bucket(Decimal('0'), Decimal('100')), ('沒有', '沒有'))
        self.assertEqual(mod.weekly_price_change_and_bucket(Decimal('100'), Decimal('97')), ('-3.00', '安靜'))
        self.assertEqual(mod.weekly_price_change_and_bucket(Decimal('100'), Decimal('96.99')), ('-3.01', '反轉'))
        self.assertEqual(mod.weekly_price_change_and_bucket(Decimal('100'), Decimal('103')), ('3.00', '安靜'))
        self.assertEqual(mod.weekly_price_change_and_bucket(Decimal('100'), Decimal('103.01')), ('3.01', '動能'))

        # F05 end-to-end: stock absent from all week_days T86 rows (fl_complete=True) still calls daily_lots
        st = base_state()
        for day_map in st['t86_trust'].values():
            day_map.pop('9903', None)
        calls = []
        orig_daily_lots = mod.daily_lots

        def spy_daily_lots(fl_src, fl_ok_days, week_days, code, idx):
            calls.append((code, idx))
            return orig_daily_lots(fl_src, fl_ok_days, week_days, code, idx)

        out = self.root / 'f05-absent'
        with patch.object(mod, 'daily_lots', side_effect=spy_daily_lots):
            manifest = mod.build_ambush_data(
                air_date='2026-12-25', out_dir=out, cache_dir=self.root / 'f05-absent-cache',
                holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
                fetcher=make_fake_fetcher(st), sleep=lambda _: None,
                now_taipei=lambda: dt.datetime(2026, 12, 24, 21, 0, tzinfo=TAIPEI),
            )
        self.assertTrue(manifest['institutional_complete'])
        self.assertIn(('9903', 0), calls)
        self.assertIn(('9903', 1), calls)
        with (out / '6-選股料-1-全市場.csv').open(encoding='utf-8-sig') as f:
            mk = {r['代號']: r for r in csv.DictReader(f)}
        self.assertEqual(mk['9903']['外資每日(張)'], '0 0 0 0')
        self.assertEqual(mk['9903']['投信每日(張)'], '0 0 0 0')

    def test_short_and_malformed_rows_fail_closed(self):
        t86_fields = ['證券代號', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數', '投信買賣超股數', '自營商買賣超股數', '三大法人買賣超股數']
        for bad_row in (['9998', '2500', '0', '0', '0'], {'bad': True}):
            with self.subTest(parser='t86', bad_row=bad_row):
                raw = json.dumps({'stat': 'OK', 'date': '20261224', 'fields': t86_fields, 'data': [['9999', '1000', '0', '0', '0', '1000'], bad_row]}).encode('utf-8')
                with self.assertRaises(ValueError):
                    mod._parse_twse_t86(raw, '2026-12-24')

        tpex_fields = ['x'] * 23 + ['三大法人合計']
        good_insti = ['0'] * 24
        good_insti[0] = '9997'; good_insti[10] = '1000'; good_insti[23] = '1000'
        for bad_row in (good_insti[:23], 123):
            with self.subTest(parser='tpex_insti', bad_row=bad_row):
                raw = json.dumps({'date': '20261224', 'tables': [{'fields': tpex_fields, 'data': [good_insti, bad_row]}]}).encode('utf-8')
                with self.assertRaises(ValueError):
                    mod._parse_tpex_insti(raw, '2026-12-24')

        for bad_row in (['9998', '假股乙'], {}):
            with self.subTest(parser='mi_index', bad_row=bad_row):
                raw = json.dumps({'date': '20261224', 'tables': [{'title': '每日收盤行情', 'fields': ['證券代號', '證券名稱', '收盤價'], 'data': [['9999', '假股甲', '100'], bad_row]}]}).encode('utf-8')
                with self.assertRaises(ValueError):
                    mod._parse_twse_mi_index(raw, '2026-12-24')

        for bad_row in (['9997', '假股丙'], 'bad'):
            with self.subTest(parser='tpex_quotes', bad_row=bad_row):
                raw = json.dumps({'date': '20261224', 'tables': [{'title': '上櫃股票行情', 'fields': ['代號', '名稱', '收盤'], 'data': [['9997', '假股丙', '50'], bad_row]}]}).encode('utf-8')
                with self.assertRaises(ValueError):
                    mod._parse_tpex_quotes(raw, '2026-12-24')

        # End-to-end: short T86 row marks day failed (no fabricated 0), non-list TWT49U/TWT48U row fails source
        st = base_state()
        base_fetch = make_fake_fetcher(st)

        def fetcher(url, data=None, headers=None, timeout=30.0):
            if '/fund/T86' in url and '20261224' in url:
                return json.dumps({
                    'stat': 'OK', 'date': '20261224', 'fields': t86_fields,
                    'data': [['9999', '1000', '0', '0', '0', '1000'], ['9998', '2500', '0', '0', '0']],
                }, ensure_ascii=False).encode('utf-8')
            if 'TWT48U' in url:
                return json.dumps({'stat': 'OK', 'date': '20261224', 'data': [123]}).encode('utf-8')
            if 'TWT49U' in url:
                return json.dumps({'stat': 'OK', 'strDate': '20261219', 'endDate': '20261224', 'fields': ['資料日期', '股票代號'], 'data': [{}]}).encode('utf-8')
            return base_fetch(url, data=data, headers=headers, timeout=timeout)

        m = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=self.root / 'short-e2e', cache_dir=self.root / 'short-cache',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=fetcher, sleep=lambda _: None,
            now_taipei=lambda: dt.datetime(2026, 12, 24, 21, 0, tzinfo=TAIPEI),
        )
        self.assertFalse(m['institutional_complete'])
        by_f = {s['欄位']: s for s in m['sources']}
        self.assertEqual(by_f['上市三大法人 2026-12-24']['狀態'], 'failed')
        self.assertEqual(by_f['上市除權息預告']['狀態'], 'failed')
        self.assertEqual(by_f['上市本週除權息']['狀態'], 'failed')

        # Mixed valid + malformed rows in TWT48U and tpex_exright_prepost leave NO partial events
        # and replay cleanly without REFETCH_INVARIANT_MISMATCH
        st_mix = base_state()
        base_mix_fetch = make_fake_fetcher(st_mix)

        def mix_fetcher(url, data=None, headers=None, timeout=30.0):
            if 'TWT48U' in url:
                return json.dumps({
                    'stat': 'OK', 'date': '20261224',
                    'data': [
                        ['115/12/29', '9992', '乙測科', '息', '0', '0', '0', '1.5'],
                        123,
                    ],
                }, ensure_ascii=False).encode('utf-8')
            if 'tpex_exright_prepost' in url:
                return json.dumps([
                    {'Date': '1151224', 'ExRrightsExDividendDate': '115/12/29', 'SecuritiesCompanyCode': '9993',
                     'ExRrightsExDividend': '除息', 'CashDividend': '2.0', 'StockDividendRatio': '0', 'SubscriptionRatioToNewSharesIssued': '0'},
                    'not-a-dict',
                ], ensure_ascii=False).encode('utf-8')
            if 'TWT49U' in url:
                return json.dumps({
                    'stat': 'OK', 'strDate': '20261219', 'endDate': '20261224',
                    'fields': ['資料日期', '股票代號'],
                    'data': [['115年12月22日']],
                }, ensure_ascii=False).encode('utf-8')
            return base_mix_fetch(url, data=data, headers=headers, timeout=timeout)

        v1_mix = self.root / 'mix-v1'
        m_mix = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=v1_mix, cache_dir=self.root / 'mix-cache',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=mix_fetcher, sleep=lambda _: None,
            now_taipei=lambda: dt.datetime(2026, 12, 24, 16, 10, tzinfo=TAIPEI),
        )
        by_mix = {s['欄位']: s for s in m_mix['sources']}
        self.assertEqual(by_mix['上市除權息預告']['狀態'], 'failed')
        self.assertEqual(by_mix['上櫃除權息預告']['狀態'], 'failed')
        self.assertEqual(by_mix['上市本週除權息']['狀態'], 'ok')
        with (v1_mix / '6-選股料-2-下週事件.csv').open(encoding='utf-8-sig') as f:
            ex_events = [r for r in csv.DictReader(f) if r['事件'] == '除權息']
        self.assertEqual(ex_events, [])

        t86_good = json.dumps({
            'stat': 'OK', 'date': '20261224', 'fields': t86_fields,
            'data': [['9991', '1000', '0', '500', '0', '1500']],
        }, ensure_ascii=False).encode('utf-8')
        m_refetch = mod.refetch_ambush_data(
            v1_mix, self.root / 'mix-v2', air_date='2026-12-25', cache_dir=self.root / 'mix-cache',
            holiday_files=[H2026, H2027], fetcher=lambda *a, **kw: t86_good,
            sleep=lambda _: None, now_taipei=lambda: dt.datetime(2026, 12, 24, 16, 19, tzinfo=TAIPEI), poll=False,
        )
        self.assertIsNotNone(m_refetch)
        self.assertTrue(m_refetch['institutional_complete'])

        # TWT48U non-list truthy/falsy 'data' ({} / False) must fail instead of silently succeeding
        for bad_data in ({}, False):
            with self.subTest(twt48u_data=bad_data):
                st_bad_d = base_state()
                base_bd_fetch = make_fake_fetcher(st_bad_d)
                def bd_fetch(url, data=None, headers=None, timeout=30.0, _bd=bad_data, _bf=base_bd_fetch):
                    if 'TWT48U' in url:
                        return json.dumps({'stat': 'OK', 'date': '20261224', 'data': _bd}).encode('utf-8')
                    return _bf(url, data=data, headers=headers, timeout=timeout)
                m_bd = mod.build_ambush_data(
                    air_date='2026-12-25', out_dir=self.root / f'bad-data-{type(bad_data).__name__}',
                    cache_dir=self.root / 'bad-data-cache', holiday_files=[H2026, H2027],
                    spacing=0, mops_spacing=0, fetcher=bd_fetch, sleep=lambda _: None,
                    now_taipei=lambda: dt.datetime(2026, 12, 24, 21, 0, tzinfo=TAIPEI),
                )
                by_bd = {s['欄位']: s for s in m_bd['sources']}
                self.assertEqual(by_bd['上市除權息預告']['狀態'], 'failed')

    def test_bad_utf8_and_bom_rejected(self):
        # Direct helper checks (cannot pass due to missing schema fields)
        with self.assertRaisesRegex(ValueError, r'BOM'):
            mod._parse_json_utf8(b'\xef\xbb\xbf{"ok":1}')
        with self.assertRaises(UnicodeDecodeError):
            mod._parse_json_utf8(b'{"ok":"\xff"}')

        # Valid payloads per parser, corrupted ONLY by encoding (BOM or invalid UTF-8 byte)
        tpex_fields = ['代號'] + [f'c{i}' for i in range(1, 23)] + ['三大法人合計買賣超股數']
        tpex_row = ['9997'] + ['0'] * 23
        tpex_row[10] = '1000'
        tpex_row[23] = '1000'
        cases = [
            (
                'holidays',
                json.dumps([{'Date': '1160101', 'Name': '__BAD__休市日', 'Description': '依規定放假1日。'}], ensure_ascii=False).encode('utf-8'),
                lambda b: mod.parse_twse_holidays(b),
            ),
            (
                'mi_index',
                json.dumps({'date': '20261224', 'tables': [{'title': '每日收盤行情', 'fields': ['證券代號', '證券名稱', '收盤價'], 'data': [['9999', '__BAD__甲', '100.00']]}]}, ensure_ascii=False).encode('utf-8'),
                lambda b: mod._parse_twse_mi_index(b, '2026-12-24'),
            ),
            (
                'tpex_quotes',
                json.dumps({'date': '20261224', 'tables': [{'title': '上櫃股票行情', 'fields': ['代號', '名稱', '收盤'], 'data': [['9997', '__BAD__丙', '50.00']]}]}, ensure_ascii=False).encode('utf-8'),
                lambda b: mod._parse_tpex_quotes(b, '2026-12-24'),
            ),
            (
                't86',
                json.dumps({'stat': 'OK', 'date': '20261224', 'fields': ['證券代號', '外陸資買賣超股數(不含外資自營商)', '外資自營商買賣超股數', '投信買賣超股數', '自營商買賣超股數', '三大法人買賣超股數', '備註__BAD__'], 'data': [['9999', '1000', '0', '0', '0', '1000', 'ok']]}, ensure_ascii=False).encode('utf-8'),
                lambda b: mod._parse_twse_t86(b, '2026-12-24'),
            ),
            (
                'tpex_insti',
                json.dumps({'date': '20261224', 'tables': [{'fields': tpex_fields, 'data': [['9997', '__BAD__', *tpex_row[2:]]]}]}, ensure_ascii=False).encode('utf-8'),
                lambda b: mod._parse_tpex_insti(b, '2026-12-24'),
            ),
        ]
        for label, valid_bytes, fn in cases:
            with self.subTest(parser=label):
                # Baseline valid bytes must parse cleanly
                fn(valid_bytes)
                with self.assertRaisesRegex(ValueError, r'BOM'):
                    fn(b'\xef\xbb\xbf' + valid_bytes)
                bad_utf8 = valid_bytes.replace(b'__BAD__', b'\xff')
                self.assertNotEqual(bad_utf8, valid_bytes)
                with self.assertRaises(UnicodeDecodeError):
                    fn(bad_utf8)

    def test_spacing_timeouts_deadline_and_default_fetcher_timeout(self):
        import socket
        import threading

        # Default spacing (3.0 std, 8.0 mops) and timeouts (30.0 std, 90.0 mops)
        st = base_state()
        base_fetch = make_fake_fetcher(st)
        sleeps = []
        seen_timeouts = {}
        mono = [0.0]

        def rec_fetch(url, data=None, headers=None, timeout=30.0):
            seen_timeouts[url] = timeout
            return base_fetch(url, data=data, headers=headers, timeout=timeout)

        def rec_sleep(s):
            sleeps.append(s)
            mono[0] += s

        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=self.root / 'spaced', cache_dir=self.root / 'spaced-cache',
            holiday_files=[H2026, H2027], fetcher=rec_fetch, sleep=rec_sleep,
            now_mono=lambda: mono[0], now_taipei=lambda: dt.datetime(2026, 12, 24, 21, 0, tzinfo=TAIPEI),
        )
        self.assertIn(3.0, sleeps)
        self.assertIn(8.0, sleeps)
        self.assertEqual(seen_timeouts[mod.MOPS_CONF_URL], 90.0)
        self.assertEqual(seen_timeouts[mod.MOPS_INC_URL], 90.0)
        self.assertEqual(seen_timeouts[mod.TWSE_MI_INDEX.format(ymd='20261218')], 30.0)

        # mops_timeout=0 falls back to general timeout (30.0)
        seen_fallback = {}
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=self.root / 'mops-to0', cache_dir=self.root / 'mops-to0-cache',
            holiday_files=[H2026, H2027], timeout=30.0, mops_timeout=0.0, spacing=0.0, mops_spacing=0.0,
            fetcher=lambda u, data=None, headers=None, timeout=30.0: (seen_fallback.__setitem__(u, timeout), base_fetch(u, data=data, headers=headers, timeout=timeout))[1],
            sleep=lambda _: None, now_taipei=lambda: dt.datetime(2026, 12, 24, 21, 0, tzinfo=TAIPEI),
        )
        self.assertEqual(seen_fallback[mod.MOPS_CONF_URL], 30.0)
        self.assertEqual(seen_fallback[mod.MOPS_INC_URL], 30.0)

        # Deadline exceeded mid-run caps eff_timeout and marks skipped optionals
        mono_d = [0.0]
        seen_dl_timeouts = {}

        def dl_fetch(url, data=None, headers=None, timeout=30.0):
            seen_dl_timeouts[url] = timeout
            if url == mod.TWSE_ROSTER:
                mono_d[0] = 5.0
            return base_fetch(url, data=data, headers=headers, timeout=timeout)

        dl_manifest = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=self.root / 'dl', cache_dir=self.root / 'dl-cache',
            holiday_files=[H2026, H2027], deadline_seconds=1.0, spacing=0.0, mops_spacing=0.0,
            fetcher=dl_fetch, sleep=lambda _: None, now_mono=lambda: mono_d[0],
            now_taipei=lambda: dt.datetime(2026, 12, 24, 21, 0, tzinfo=TAIPEI),
        )
        self.assertLessEqual(seen_dl_timeouts[mod.TWSE_MI_INDEX.format(ymd='20261218')], 1.0)
        self.assertTrue(any(s.get('原因') == '超過時限未抓' for s in dl_manifest['sources']))

        # Real loopback HTTP timeout/streaming tests in default_fetcher
        def run_loopback_case(handler_fn, req_timeout, expect_body=None):
            srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            accepted_evt = threading.Event()
            stop_evt = threading.Event()
            try:
                srv.bind(('127.0.0.1', 0))
                srv.listen(1)
                port = srv.getsockname()[1]

                def serve():
                    srv.settimeout(2.0)
                    try:
                        conn, _ = srv.accept()
                        accepted_evt.set()
                        try:
                            conn.settimeout(1.0)
                            try:
                                conn.recv(4096)
                            except OSError:
                                pass
                            handler_fn(conn, stop_evt)
                        finally:
                            conn.close()
                    except OSError:
                        pass

                th = threading.Thread(target=serve, daemon=True)
                th.start()
                if expect_body is not None:
                    got = mod.default_fetcher(f'http://127.0.0.1:{port}/test', timeout=req_timeout)
                    self.assertEqual(got, expect_body)
                else:
                    with self.assertRaises((TimeoutError, socket.timeout, urllib.error.URLError)) as ctx:
                        mod.default_fetcher(f'http://127.0.0.1:{port}/test', timeout=req_timeout)
                    err = ctx.exception
                    if isinstance(err, urllib.error.URLError):
                        self.assertIsInstance(err.reason, (TimeoutError, socket.timeout), repr(err))
                self.assertTrue(accepted_evt.is_set(), 'loopback server never accepted connection')
                stop_evt.set()
                th.join(timeout=2.0)
            finally:
                stop_evt.set()
                srv.close()

        import time as _time
        import urllib.error

        # (a) Chunked steady stream exceeding total timeout succeeds because each read arrives within timeout
        def chunked_ok(conn, stop_evt):
            conn.sendall(b'HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n')
            for i in range(1, 5):
                if stop_evt.is_set():
                    return
                chunk = f'c{i}'.encode('ascii')
                conn.sendall(f'{len(chunk):x}\r\n'.encode('ascii') + chunk + b'\r\n')
                _time.sleep(0.08)
            conn.sendall(b'0\r\n\r\n')

        # (b) Headers + first chunk, then mid-body stall times out
        def body_stall(conn, stop_evt):
            conn.sendall(b'HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n5\r\nfirst\r\n')
            stop_evt.wait(2.0)

        # (c) Headers stall times out
        def header_stall(conn, stop_evt):
            stop_evt.wait(2.0)

        with self.subTest(loopback='chunked_ok'):
            run_loopback_case(chunked_ok, req_timeout=0.25, expect_body=b'c1c2c3c4')
        with self.subTest(loopback='body_stall'):
            run_loopback_case(body_stall, req_timeout=0.15)
        with self.subTest(loopback='header_stall'):
            run_loopback_case(header_stall, req_timeout=0.15)

    def test_quarter_boundaries_cli_non_friday_twt49u_headers_and_rev_note(self):
        boundaries = [
            ('2026-03-31', (2025, 3)),
            ('2026-04-01', (2025, 4)),
            ('2026-05-15', (2025, 4)),
            ('2026-05-16', (2026, 1)),
            ('2026-08-14', (2026, 1)),
            ('2026-08-15', (2026, 2)),
            ('2026-11-14', (2026, 2)),
            ('2026-11-15', (2026, 3)),
        ]
        for day, expected in boundaries:
            with self.subTest(day=day):
                self.assertEqual(mod.latest_quarter_for(day), expected)

        bad_cli = subprocess.run(
            [sys.executable, str(BUILDER), '--air-date', '2026-12-24', '--out', str(self.root / 'bad-cli')],
            capture_output=True, text=True,
        )
        self.assertEqual(bad_cli.returncode, 2)
        self.assertTrue(bad_cli.stderr.startswith('STOPPED: --air-date 必須是星期五：2026-12-24'), bad_cli.stderr)

        # Ported CLI arg cases from deleted build-ambush-data.test.mjs:978-996
        # (1) --flag=value and repeated --holidays
        captured = {}
        def fake_build(**kwargs):
            captured.update(kwargs)
            return {
                'prev_close_date': '2026-12-24',
                'last_close_date': '2026-12-31',
                'institutional_complete': True,
                'files': {},
            }
        with patch.object(mod, 'build_ambush_data', side_effect=fake_build):
            rc = mod.main([
                '--air-date=2027-01-01', f'--out={self.root / "eq-out"}',
                '--holidays=a.json', '--holidays', 'b.json',
                '--feed-number=2', '--timeout=12.5', '--spacing', '1.5',
            ])
        self.assertEqual(rc, 0)
        self.assertEqual(captured['air_date'], '2027-01-01')
        self.assertEqual(captured['out_dir'], str(self.root / 'eq-out'))
        self.assertEqual(captured['holiday_files'], ['a.json', 'b.json'])
        self.assertEqual(captured['feed_number'], 2)
        self.assertEqual(captured['timeout'], 12.5)
        self.assertEqual(captured['spacing'], 1.5)

        eq_bad = subprocess.run(
            [sys.executable, str(BUILDER), '--air-date=2026-12-24', f'--out={self.root / "eq-bad"}'],
            capture_output=True, text=True,
        )
        self.assertEqual(eq_bad.returncode, 2)
        self.assertTrue(eq_bad.stderr.startswith('STOPPED: --air-date 必須是星期五：2026-12-24'), eq_bad.stderr)

        # (2) unknown flag & (3) missing required arg
        unk_cli = subprocess.run(
            [sys.executable, str(BUILDER), '--air-date=2027-01-01', f'--out={self.root / "unk"}', '--unknown-flag'],
            capture_output=True, text=True,
        )
        self.assertEqual(unk_cli.returncode, 2)
        self.assertIn('--unknown-flag', unk_cli.stderr)

        miss_cli = subprocess.run(
            [sys.executable, str(BUILDER), '--air-date=2027-01-01'],
            capture_output=True, text=True,
        )
        self.assertEqual(miss_cli.returncode, 2)
        self.assertIn('--out', miss_cli.stderr)

        # TWT49U corrupted non-key header names + falsy numeric revenue note (0, False vs '0')
        st = base_state()
        st['twt49u_override'] = {
            'stat': 'OK', 'strDate': '20261219', 'endDate': '20261224',
            'fields': ['資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價', '---', '1e3', '詳細資料'],
            'data': [['115年12月22日', '9991', '甲測電', '100', '98', '2', '息', '9991,20261222']],
        }
        base_fetch = make_fake_fetcher(st)

        def fetcher(url, data=None, headers=None, timeout=30.0):
            if 't187ap05_L' in url:
                return json.dumps([
                    {'資料年月': '11511', '公司代號': '9991', '產業別': '測試電',
                     '營業收入-當月營收': '1005', '營業收入-去年當月營收': '1000',
                     '累計營業收入-當月累計營收': '12000', '累計營業收入-去年累計營收': '10000', '備註': 0},
                    {'資料年月': '11511', '公司代號': '9992', '產業別': '測試電',
                     '營業收入-當月營收': '500', '營業收入-去年當月營收': '400',
                     '累計營業收入-當月累計營收': '6000', '累計營業收入-去年累計營收': '5000', '備註': '0'},
                ], ensure_ascii=False).encode('utf-8')
            if 't187ap05_O' in url:
                return json.dumps([
                    {'資料年月': '11511', '公司代號': '9993', '產業別': '測試櫃',
                     '營業收入-當月營收': '2500', '營業收入-去年當月營收': '2000',
                     '累計營業收入-當月累計營收': '20000', '累計營業收入-去年累計營收': '16000', '備註': False},
                ], ensure_ascii=False).encode('utf-8')
            return base_fetch(url, data=data, headers=headers, timeout=timeout)

        out = self.root / 'hdr-note'
        manifest = mod.build_ambush_data(
            air_date='2026-12-25', out_dir=out, cache_dir=self.root / 'hdr-note-cache',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=fetcher, sleep=lambda _: None,
            now_taipei=lambda: dt.datetime(2026, 12, 24, 21, 0, tzinfo=TAIPEI),
        )
        exw_src = next(s for s in manifest['sources'] if s['欄位'] == '上市本週除權息')
        self.assertEqual(exw_src['狀態'], 'ok')
        with (out / '6-選股料-1-全市場.csv').open(encoding='utf-8-sig') as f:
            mk = {r['代號']: r for r in csv.DictReader(f)}
        self.assertIn('12-22 除權息，漲跌沒有還原', mk['9991']['備註'])
        with (out / '6-選股料-3-財報.csv').open(encoding='utf-8-sig') as f:
            fin = {r['代號']: r for r in csv.DictReader(f)}
        self.assertNotIn('月營收備註', fin['9991']['備註'])
        self.assertIn('11月營收備註：0', fin['9992']['備註'])
        self.assertNotIn('月營收備註', fin['9993']['備註'])


if __name__ == '__main__':
    unittest.main()
