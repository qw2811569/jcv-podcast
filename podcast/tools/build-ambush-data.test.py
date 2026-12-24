#!/usr/bin/env python3
"""Offline tests for build-ambush-data.py, Drive feed wiring, and formal-reader pickup."""
import csv
import datetime as dt
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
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
                'startDate': qs.get('startDate', [''])[0],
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
            return '<html><table></table></html>'.encode('utf-8')

        if 'ajax_t163sb04' in url:
            q = urllib.parse.parse_qs(data.decode('utf-8'))
            mk = q['TYPEK'][0]
            yr = int(q['year'][0])
            sn = int(q['season'][0])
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
        self.assertEqual(sum(1 for u, _ in st['calls'] if 'ajax_t163sb04' in u), mops_calls_1)
        self.assertEqual(sum(1 for u, _ in st['calls'] if 'T86' in u and '20261224' in u), 2)
        self.assertEqual(sum(1 for u, _ in st['calls'] if 'dailyTrade' in u and '2026/12/24' in u), 2)
        t86_src = next(s for s in m2['sources'] if s['欄位'] == '上市三大法人 2026-12-24')
        self.assertEqual(t86_src['狀態'], 'ok')
        self.assertEqual(t86_src['抓取時間'], '2026-12-24T21:17:00+08:00')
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
        self.assertEqual(mk['9901']['投信每日(張)'], '沒有')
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
        # 1. prepare-drive-session.mjs with ambushPending, ambushDir, and supplement refresh
        ambush1 = self.root / 'ambush1'
        st = base_state()
        st['fail_t86'] = {'20261224'}
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=ambush1, cache_dir=self.root / 'fc1',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st), sleep=lambda _: None,
        )
        ambush2 = self.root / 'ambush2'
        st2 = base_state()
        mod.build_ambush_data(
            air_date='2026-12-25', out_dir=ambush2, cache_dir=self.root / 'fc1',
            holiday_files=[H2026, H2027], spacing=0, mops_spacing=0,
            fetcher=make_fake_fetcher(st2), sleep=lambda _: None,
        )
        node_script = r"""
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { buildSession } from './podcast/tools/prepare-drive-session.mjs'

const [tmp, ambush1, ambush2] = process.argv.slice(1)
const sha = raw => createHash('sha256').update(raw).digest('hex')
const row = (p, obj) => {
  const raw = Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj))
  return { path: p, bytes: raw.length, sha256: sha(raw), base64: raw.toString('base64') }
}
const entry = { episode: 86, air_date: '2026-12-25', slot_type: 'fri', previous_published_episode: 'ep85', status: 'in_production' }
const prevEntry = { episode: 85, air_date: '2026-12-23', slot_type: 'wed', previous_published_episode: 'ep84', status: 'published' }
const prevFri = { episode: 84, air_date: '2026-12-18', slot_type: 'fri', status: 'published' }
const reg = { active_episode: 'ep86', episodes: { ep86: entry, ep85: prevEntry, ep84: prevFri } }
const req = row('ep86/cowork/note.md', 'research note')
const pubCalls = row('ep84/published-calls.json', { source: 'owner-ruled-card', verdict_source: 'recorded', calls: [] })
const brief = {
  episode: 'ep86', air_date: '2026-12-25', slot_type: 'fri', phase: 'research', data_as_of: '2026-12-24',
  required_inputs: [{ path: req.path, bytes: req.bytes, sha256: req.sha256 }],
}
const snap = {
  episode: 'ep86', active_episode: 'ep86', registry_entry: entry,
  at_utc: '2026-12-25T07:35:00Z',
  identity: { 'instance/name': 'jcv-dev', 'project/project-id': 'jcv-dev-joyce-20260605' },
  files: [row('episode-registry.json', reg), req, pubCalls, row('ep86/cowork/brief.research.json', brief)],
}

const rPend = buildSession({ snapshot: snap, out: path.join(tmp, 'p-pend'), dataAsOf: '2026-12-24', ambushPending: true })
assert.equal(rPend.status, 'READY_PARTIAL')
const mPend = JSON.parse(fs.readFileSync(rPend.manifest, 'utf8'))
assert.equal(mPend.ambush_data.delivered, false)
assert.equal(mPend.ambush_data.pending, true)
assert.ok(fs.readFileSync(path.join(tmp, 'p-pend/inbox/START-HERE-EP86.md'), 'utf8').includes('6-選股料-* 尚未產完'))

const r1 = buildSession({ snapshot: snap, out: path.join(tmp, 'p1'), dataAsOf: '2026-12-24', ambushDir: ambush1 })
const m1 = JSON.parse(fs.readFileSync(r1.manifest, 'utf8'))
assert.equal(m1.ambush_data.delivered, true)
assert.equal(m1.ambush_data.institutional_complete, false)
const aRows1 = m1.files.filter(f => f.source.startsWith('generated ambush data:'))
assert.ok(aRows1.length >= 5)
assert.ok(aRows1.every(f => f.operation === 'update_or_create_unique' && f.publish_last === false))
assert.ok(fs.readFileSync(path.join(tmp, 'p1/inbox/START-HERE-EP86.md'), 'utf8').includes('三大法人尚未齊全'))

const rSupp = buildSession({ snapshot: snap, out: path.join(tmp, 'psupp'), dataAsOf: '2026-12-24', supplement: true, previousManifest: m1, ambushDir: ambush2 })
assert.equal(rSupp.status, 'READY_PARTIAL')
const mSupp = JSON.parse(fs.readFileSync(rSupp.manifest, 'utf8'))
const aRows2 = mSupp.files.filter(f => f.source.startsWith('generated ambush data:'))
assert.ok(aRows2.some(f => f.file_name === '6-選股料-1-全市場.csv'))
assert.ok(aRows2.every(f => f.file_name !== '6-選股料-2-下週事件.csv'))
console.log('OK')
"""
        nr = subprocess.run(
            ['node', '--input-type=module', '-e', node_script, str(self.root / 'node'), str(ambush1), str(ambush2)],
            cwd=ROOT, capture_output=True, text=True,
        )
        self.assertEqual(nr.returncode, 0, nr.stdout + nr.stderr)

        # 2. drive-cycle.py ambush_feed_projection + api_upload_manifest
        dc_spec = importlib.util.spec_from_file_location('drive_cycle_test_mod', ROOT / 'podcast/tools/drive-cycle.py')
        dc = importlib.util.module_from_spec(dc_spec)
        dc_spec.loader.exec_module(dc)
        good_row = {
            'file_name': '6-選股料-1-全市場.csv', 'source': 'generated ambush data:6-選股料-1-全市場.csv',
            'folder_id': dc.INBOX_FOLDER, 'mime_type': 'text/csv',
            'operation': 'update_or_create_unique', 'publish_last': False,
        }
        self.assertTrue(dc.ambush_feed_projection(good_row))
        self.assertFalse(dc.ambush_feed_projection({**good_row, 'file_name': 'evil.csv'}))
        self.assertFalse(dc.ambush_feed_projection({**good_row, 'source': 'generated ambush data:other.csv'}))
        m1 = json.loads((self.root / 'node/p1/upload-manifest.json').read_text(encoding='utf-8'))
        ready_stub = {'episode': 'ep86', 'manifest': str(self.root / 'node/p1/upload-manifest.json')}
        api_m = dc.api_upload_manifest(ready_stub, m1, self.root / 'api-attempt')
        self.assertTrue(any(f['relative_path'] == '6-選股料-1-全市場.csv' and f['operation'] == 'update_or_create_unique' for f in api_m['files']))

        # 3. wait-drive-session.py non-blocking spawn & cleanup
        w_spec = importlib.util.spec_from_file_location('wait_mod', ROOT / 'podcast/tools/wait-drive-session.py')
        wmod = importlib.util.module_from_spec(w_spec)
        w_spec.loader.exec_module(wmod)
        spawned = []

        class SlowProc:
            def __init__(self):
                self.terminated = False
                self.waited = False
            def poll(self):
                return 0 if self.terminated else None
            def terminate(self):
                self.terminated = True
            def kill(self):
                self.terminated = True
            def wait(self, timeout=None):
                self.waited = True
                return 0

        def fake_spawner(cmd, stdout=None, stderr=None):
            p = SlowProc()
            spawned.append((cmd, p))
            return p

        seen_cmds = []
        def fake_runner(cmd, capture_output=True, timeout=30):
            seen_cmds.append(cmd)
            if 'read-drive-formal-inputs.mjs' in cmd[1]:
                out_p = Path(cmd[cmd.index('--out') + 1])
                out_p.write_text(json.dumps({'episode': 'ep86', 'at_utc': '2026-12-25T07:35:00Z', 'files': []}))
                return subprocess.CompletedProcess(cmd, 0, b'', b'')
            if 'prepare-drive-session.mjs' in cmd[1]:
                out_d = Path(cmd[cmd.index('--out') + 1])
                out_d.mkdir(parents=True, exist_ok=True)
                mf = out_d / 'upload-manifest.json'
                mf.write_text(json.dumps({
                    'episode': 'ep86', 'dryrun': False, 'ready': True, 'status': 'READY_PARTIAL',
                    'core_ready': True, 'numbers_ready': False, 'send_reason': 'research', 'gaps': [], 'core_gaps': [],
                }))
                return subprocess.CompletedProcess(cmd, 0, b'{}', b'')
            raise AssertionError(cmd)

        rc = wmod.main(
            ['--bridge-exec', str(self.root / 'bridge.mjs'), '--root', str(self.root / 'wrun'),
             '--method-root', str(ROOT / 'podcast'), '--episode', 'ep86', '--air-date', '2026-12-25', '--slot', 'fri'],
            wall_now=dt.datetime(2026, 12, 25, 15, 35, tzinfo=TAIPEI),
            now=lambda: 0.0, sleep=lambda _: None, runner=fake_runner, spawner=fake_spawner,
        )
        self.assertEqual(rc, 0)
        self.assertEqual(len(spawned), 1)
        self.assertTrue(spawned[0][1].terminated)
        self.assertTrue(spawned[0][1].waited)
        prep_cmd = next(c for c in seen_cmds if 'prepare-drive-session.mjs' in c[1])
        self.assertIn('--ambush-pending', prep_cmd)

        # 4. formal-reader.py collects data/ambush-results/ep86.md only when present (no :missing gap)
        from unittest.mock import patch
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

    def test_twt49u_start_date_and_period_verification(self):
        st = base_state()
        st['twt49u_override'] = {'stat': 'OK', 'startDate': '20261223', 'endDate': '20261224', 'data': []}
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


if __name__ == '__main__':
    unittest.main()
