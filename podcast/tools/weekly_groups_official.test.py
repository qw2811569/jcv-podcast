#!/usr/bin/env python3
"""Offline tests for podcast/tools/weekly_groups_official.py and wrapper wiring.

Uses only fake stocks (9989..9999, 0099, 6-digit 999xxx with patched
_is_four_digit_code/universe, 假股甲..), loopback fake servers, fake clock, and
temporary directories via TemporaryDirectory. Never connects to the internet
or Telegram.
"""
import sys
sys.dont_write_bytecode = True

import argparse
import builtins
import datetime as dt
import hashlib
import http.server
import importlib.util
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import symtable
import tempfile
import threading
import unittest
from unittest import mock
import urllib.parse

REPO = Path(__file__).resolve().parents[2]
OFFICIAL_SCRIPT = REPO / 'podcast/tools/weekly_groups_official.py'
WEEKLY_GROUPS = REPO / 'podcast/tools/weekly-groups.py'
BRAIN_SCRIPT = REPO / 'podcast/tools/strategy-brain/jcv_brain.py'
EXPECTED_BRAIN_BYTES = 21399
EXPECTED_BRAIN_SHA256 = '9daed0a1250be39f6803b06c94c22752a362edb627248fb885b7f4f8028bbab1'
FAKE_TOKEN = 'FAKE_FINMIND_SECRET_TOKEN_JP126'
DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive'
FOLDER_MIME = 'application/vnd.google-apps.folder'
ALT_INBOX_ID = 'fakeinboxalt123456'

DAY = '2026-12-31'
PREV_DAY = '2026-12-24'


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, str(path))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def make_twse_mi(day, rows, *, tr_close='25500.00', include_tr=True, stat='OK', date_override=None):
    """Build synthetic TWSE MI_INDEX payload matching real official schema."""
    tables = []
    if include_tr:
        tr_data = [['發行量加權股價報酬指數', tr_close, "<p style ='color:red'>+</p>", '100.00', '0.39', '']] if tr_close is not None else []
        tables.append({
            'title': '報酬指數(臺灣證券交易所)',
            'fields': ['報酬指數', '收盤指數', '漲跌(+/-)', '漲跌點數', '漲跌百分比(%)', '特殊處理註記'],
            'data': tr_data,
        })
    quote_rows = []
    for item in rows:
        code, name, close, money, sign = item
        quote_rows.append([
            code, name, '1,000,000', '1,000', money,
            close, close, close, close, sign, '0.00',
            close, '1', close, '1', '10.00',
        ])
    tables.append({
        'title': '每日收盤行情(全部(不含權證、牛熊證、可展延牛熊證))',
        'fields': [
            '證券代號', '證券名稱', '成交股數', '成交筆數', '成交金額',
            '開盤價', '最高價', '最低價', '收盤價', '漲跌(+/-)',
            '漲跌價差', '最後揭示買價', '最後揭示買量', '最後揭示賣價', '最後揭示賣量', '本益比',
        ],
        'data': quote_rows,
    })
    tables.append({'title': None, 'fields': None, 'data': []})
    return {
        'stat': stat,
        'date': (date_override or day).replace('-', ''),
        'tables': tables,
    }


def make_tpex_quotes(day, rows, *, stat='ok', date_override=None):
    """Build synthetic TPEx dailyQuotes payload with real spaced '次日 參考價' field."""
    quote_rows = []
    for item in rows:
        code, name, close, chg, money, next_ref = item
        quote_rows.append([
            code, name, close, chg, close, close, close, close,
            '1,000,000', money, '100', close, '1', close, '1',
            '100,000,000', next_ref, next_ref, next_ref,
        ])
    return {
        'stat': stat,
        'date': (date_override or day).replace('-', ''),
        'tables': [{
            'title': '上櫃股票行情',
            'fields': [
                '代號', '名稱', '收盤', '漲跌', '開盤', '最高', '最低', '均價',
                '成交股數', '成交金額(元)', '成交筆數', '最後買價', '最後買量(張數)',
                '最後賣價', '最後賣量(張數)', '發行股數', '次日 參考價', '次日 漲停價', '次日 跌停價',
            ],
            'data': quote_rows,
        }],
    }


def make_twt49u(day, events, *, stat='OK', start_override=None, end_override=None):
    """Build synthetic TWSE TWT49U payload for a single date."""
    ymd = day.replace('-', '')
    roc = f"{int(day[:4]) - 1911}年{day[5:7]}月{day[8:10]}日"
    data = []
    for code, name, before, ref, kind in events:
        data.append([roc, code, name, before, ref, '0.00', kind, '0', '', '', ''])
    return {
        'stat': stat,
        'strDate': (start_override or day).replace('-', '') if start_override != '' else '',
        'endDate': (end_override or day).replace('-', '') if end_override != '' else '',
        'fields': [
            '資料日期', '股票代號', '股票名稱', '除權息前收盤價', '除權息參考價',
            '權值+息值', '權/息', '漲停價格', '跌停價格', '開盤競價基準', '減除股利參考價',
        ],
        'data': data,
    }


def build_54_week_days(end_day=DAY):
    """Return 54 weekly Friday/last-day strings ending on end_day."""
    end = dt.date.fromisoformat(end_day)
    days = []
    for i in range(53, -1, -1):
        d = end - dt.timedelta(days=7 * i)
        if i == 0:
            days.append(end_day)
        else:
            days.append(d.isoformat())
    return days


def build_synthetic_finmind_data(
    *,
    day=DAY,
    prev_day=PREV_DAY,
    twse_codes,
    tpex_codes,
    p_raw_map,
    d_close_map,
    d_money_map,
    exdiv_f_map,
    fm_p_mode='unadjusted',
    d_insti_rows=None,
    fm_d_money_map=None,
):
    """Build complete synthetic FinMind dataset for real frozen jcv_brain.groups."""
    weeks = build_54_week_days(day)
    weeks[-2] = prev_day
    all_codes = list(twse_codes) + list(tpex_codes)
    info = []
    for c in twse_codes:
        info.append({'stock_id': c, 'stock_name': f'假上市{c[-2:]}', 'type': 'twse', 'industry_category': '測試電', 'date': '2025-01-01'})
    for c in tpex_codes:
        info.append({'stock_id': c, 'stock_name': f'假上櫃{c[-2:]}', 'type': 'tpex', 'industry_category': '測試櫃', 'date': '2025-01-01'})

    # Create 6 non-overlapping fake themes (5 stocks each) across the first 30 codes.
    chains = []
    for ti in range(6):
        group_codes = all_codes[ti * 5:(ti + 1) * 5]
        for c in group_codes:
            chains.append({'stock_id': c, 'industry': f'假產業{ti}', 'sub_industry': f'假族群{ti}'})

    tr_rows = []
    for idx, w in enumerate(weeks):
        tr_rows.append({'date': w, 'price': 20000.0 + idx * 100.0})
    # Deliberately stale D in FinMind total return index equal to prev_day (0.0% return)
    # so official patch must replace it.
    tr_rows[-1]['price'] = tr_rows[-2]['price']

    adj_by_day = {}
    for idx, w in enumerate(weeks):
        rows = []
        for ci, c in enumerate(all_codes):
            base = p_raw_map[c]
            drift = 1.0 + (ci % 5) * 0.002 + (idx - (len(weeks) - 2)) * 0.003
            if w == prev_day:
                f = exdiv_f_map.get(c, 1.0)
                if fm_p_mode == 'unadjusted':
                    close_val = base
                elif fm_p_mode == 'adjusted':
                    close_val = base * f
                elif fm_p_mode == 'future_adjusted':
                    close_val = base * f * 0.9
                else:
                    raise ValueError(fm_p_mode)
            elif w == day:
                # Deliberately wrong D close (+10% on 100.0) in FinMind so official patch must replace it.
                close_val = 110.0
            else:
                # Prior weeks scaled consistently with fm_p_mode.
                f = exdiv_f_map.get(c, 1.0)
                mult = 1.0 if fm_p_mode == 'unadjusted' else (f if fm_p_mode == 'adjusted' else f * 0.9)
                close_val = round(base * drift, 4) * mult
            rows.append({
                'stock_id': c,
                'date': w,
                'close': close_val,
                'Trading_money': (
                    (fm_d_money_map or d_money_map).get(c, 100_000_000.0)
                    if w == day else 100_000_000.0
                ),
            })
        adj_by_day[w] = rows

    raw_d_rows = [{'stock_id': c, 'date': day, 'close': 50.0, 'Trading_money': 1.0} for c in all_codes]

    # Fixed synthetic monthly revenue range (2024-01..2026-12), without copying jcv_brain's 12th-day rule.
    rev_by_month = {}
    for ry in (2024, 2025, 2026):
        for rm in range(1, 13):
            ms = f'{ry}-{rm:02d}-01'
            rows = []
            for ci, c in enumerate(all_codes):
                accel = 1.0 + (ci // 5) * 0.1 if (ry == 2026 and rm >= 9) else 1.0
                rows.append({'stock_id': c, 'revenue_year': ry, 'revenue_month': rm, 'revenue': 1000.0 * accel})
            rev_by_month[ms] = rows

    insti_by_day = {
        '2026-12-30': [
            {'stock_id': all_codes[0], 'name': 'Foreign_Investor', 'buy': 500000, 'sell': 100000},
            {'stock_id': all_codes[0], 'name': 'Investment_Trust', 'buy': 100000, 'sell': 0},
        ],
        day: d_insti_rows if d_insti_rows is not None else [],
    }
    adj_by_day['2026-12-30'] = [
        {'stock_id': c, 'date': '2026-12-30', 'close': p_raw_map[c], 'Trading_money': 100_000_000.0}
        for c in all_codes
    ]
    tr_rows.insert(-1, {'date': '2026-12-30', 'price': 25100.0})

    def fm(dataset, **params):
        if dataset == 'TaiwanStockTotalReturnIndex':
            return [dict(r) for r in tr_rows]
        if dataset == 'TaiwanStockInfo':
            return [dict(r) for r in info]
        if dataset == 'TaiwanStockIndustryChain':
            return [dict(r) for r in chains]
        if dataset == 'TaiwanStockPriceAdj':
            return [dict(r) for r in adj_by_day.get(params.get('start_date'), [])]
        if dataset == 'TaiwanStockPrice':
            if params.get('start_date') == day:
                return [dict(r) for r in raw_d_rows]
            return []
        if dataset == 'TaiwanStockMonthRevenue':
            return [dict(r) for r in rev_by_month.get(params.get('start_date'), [])]
        if dataset == 'TaiwanStockInstitutionalInvestorsBuySell':
            return [dict(r) for r in insti_by_day.get(params.get('start_date'), [])]
        raise AssertionError(f'unexpected FinMind dataset: {dataset} {params}')

    return fm, weeks


def make_300_codes():
    """Return 155 TWSE + 150 TPEx synthetic 6-digit codes (305 > jcv_brain min 300).

    Uses 6-digit 999000-999154 and 999200-999349 (cannot collide with 4-digit
    real stock codes); tests patch _is_four_digit_code / universe to accept them.
    """
    twse = [f'999{i:03d}' for i in range(155)]
    tpex = [f'999{200 + i:03d}' for i in range(150)]
    return twse, tpex


def make_official_pair_router(payloads):
    def get_json(url):
        if url in payloads:
            val = payloads[url]
            if isinstance(val, Exception):
                raise val
            return val
        raise AssertionError(f'unexpected url: {url}')
    return get_json


def make_urls(day=DAY, prev_day=PREV_DAY):
    d_ymd, d_ymd_slash = day.replace('-', ''), day.replace('-', '/')
    p_ymd, p_ymd_slash = prev_day.replace('-', ''), prev_day.replace('-', '/')
    return {
        'twse_d': f'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?response=json&date={d_ymd}&type=ALLBUT0999',
        'twse_p': f'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?response=json&date={p_ymd}&type=ALLBUT0999',
        'tpex_d': f'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?response=json&date={d_ymd_slash}',
        'tpex_p': f'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?response=json&date={p_ymd_slash}',
        'twt49u_d': f'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?response=json&startDate={d_ymd}&endDate={d_ymd}',
    }


def strip_volatile(obj):
    c = json.loads(json.dumps(obj))
    c.pop('產生時間', None)
    c.pop('sha', None)
    return c


def strip_md_sha(md):
    return re.sub(r'指紋 [0-9a-f]{12}', '指紋 <SHA>', md)


class FakeDriveState:
    def __init__(self, *root_ids):
        self.files = {
            rid: {'id': rid, 'name': rid, 'mimeType': FOLDER_MIME, 'parents': [], 'data': None}
            for rid in root_ids
        }
        self.sessions = {}
        self.issued = []
        self.counter = 0
        self.uploads = 0
        self.lock = threading.Lock()

    def meta(self, ident):
        row = self.files[ident]
        out = {'id': ident, 'name': row['name'], 'mimeType': row['mimeType'], 'parents': row['parents'], 'trashed': False}
        if row['mimeType'] != FOLDER_MIME:
            out['size'] = str(len(row['data']))
        return out

    def children_names(self, root_id):
        with self.lock:
            return sorted(v['name'] for v in self.files.values() if root_id in v.get('parents', []))


class FakeServerHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, body=b'', headers=None, content='application/json'):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', content)
        self.send_header('Content-Length', str(len(body)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def read_body(self):
        return self.rfile.read(int(self.headers.get('Content-Length') or 0))

    def do_POST(self):
        parsed = urllib.parse.urlsplit(self.path)
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
        body = self.read_body()
        drive = self.server.drive
        if parsed.path == '/token':
            with drive.lock:
                tok = f'fake-access-{len(drive.issued)}'
                drive.issued.append(tok)
            return self.reply(200, {'access_token': tok, 'expires_in': 3600, 'scope': DRIVE_SCOPE, 'token_type': 'Bearer'})
        if parsed.path == '/upload/drive/v3/files' and query.get('uploadType') == 'resumable':
            with drive.lock:
                sid = f'sess{len(drive.sessions)}'
                drive.sessions[sid] = json.loads(body.decode('utf-8'))
            loc = f'http://127.0.0.1:{self.server.server_address[1]}/upload/drive/v3/files?uploadType=resumable&upload_id={sid}'
            return self.reply(200, b'', {'Location': loc})
        return self.reply(404, {})

    def do_PUT(self):
        parsed = urllib.parse.urlsplit(self.path)
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
        data = self.read_body()
        drive = self.server.drive
        with drive.lock:
            meta = drive.sessions.get(query.get('upload_id'))
            if meta is None:
                return self.reply(404, {})
            drive.counter += 1
            ident = f'fakedrv{drive.counter:06d}x'
            drive.files[ident] = {
                'id': ident, 'name': meta['name'], 'mimeType': meta['mimeType'],
                'parents': meta['parents'], 'data': data,
            }
            drive.uploads += 1
            out = drive.meta(ident)
        return self.reply(200, out)

    def do_GET(self):
        parsed = urllib.parse.urlsplit(self.path)
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
        # Drive routes
        if parsed.path == '/drive/v3/files':
            m = re.match(r"'([^']+)' in parents", query.get('q', ''))
            parent = m.group(1) if m else ''
            drive = self.server.drive
            with drive.lock:
                rows = [drive.meta(k) for k, v in sorted(drive.files.items()) if parent in v.get('parents', [])]
            return self.reply(200, {'files': rows})
        if parsed.path.startswith('/drive/v3/files/'):
            ident = parsed.path.rsplit('/', 1)[-1]
            drive = self.server.drive
            with drive.lock:
                row = drive.files.get(ident)
                if row is None:
                    return self.reply(404, {'error': {'status': 'NOT_FOUND'}})
                if query.get('alt') == 'media':
                    return self.reply(200, row['data'], content=row['mimeType'])
                return self.reply(200, drive.meta(ident))
        # FinMind route
        if parsed.path == '/api/v4/data':
            ds = query.pop('dataset', '')
            status_fn = getattr(self.server, 'fm_status_fn', None)
            if status_fn is not None:
                code = status_fn(ds, query)
                if code != 200:
                    return self.reply(code, {'status': code, 'msg': 'temporary error', 'data': []})
            data = self.server.fm_handler(ds, query)
            return self.reply(200, {'status': 200, 'msg': 'success', 'data': data})
        # Official routes
        resp = self.server.official_handler(parsed.path, query)
        if resp is None:
            return self.reply(503, {'error': 'unavailable'})
        return self.reply(200, resp)


class WeeklyGroupsOfficialTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory(prefix='jp126-')
        self.addCleanup(self._tmp.cleanup)
        self.tmp_dir = Path(os.path.realpath(self._tmp.name))
        self.mod = load_module('wgo_mod', OFFICIAL_SCRIPT)

    def _standard_twse_tpex(self, n=5):
        if n > 5:
            raise ValueError('4-digit fake range 9989..9998 supports at most n=5 per market')
        twse_p = [(f'{9989 + i:04d}', f'假上市{i:02d}', '100.00', '100,000,000', '<p> </p>') for i in range(n)]
        twse_d = [(f'{9989 + i:04d}', f'假上市{i:02d}', '101.00', '100,000,000', '<p style= color:red>+</p>') for i in range(n)]
        tpex_p = [(f'{9994 + i:04d}', f'假上櫃{i:02d}', '50.00', '0.00', '100,000,000', '50.00') for i in range(n)]
        tpex_d = [(f'{9994 + i:04d}', f'假上櫃{i:02d}', '51.00', '+1.00', '100,000,000', '51.00') for i in range(n)]
        return twse_p, twse_d, tpex_p, tpex_d

    def _six_digit_twse_tpex(self, n=100):
        twse_p = [(f'999{i:03d}', f'假上市{i:03d}', '100.00', '100,000,000', '<p> </p>') for i in range(n)]
        twse_d = [(f'999{i:03d}', f'假上市{i:03d}', '101.00', '100,000,000', '<p style= color:red>+</p>') for i in range(n)]
        tpex_p = [(f'999{100 + i:03d}', f'假上櫃{i:03d}', '50.00', '0.00', '100,000,000', '50.00') for i in range(n)]
        tpex_d = [(f'999{100 + i:03d}', f'假上櫃{i:03d}', '51.00', '+1.00', '100,000,000', '51.00') for i in range(n)]
        return twse_p, twse_d, tpex_p, tpex_d

    def test_jcv_brain_unmodified(self):
        raw = BRAIN_SCRIPT.read_bytes()
        self.assertEqual(len(raw), EXPECTED_BRAIN_BYTES)
        self.assertEqual(hashlib.sha256(raw).hexdigest(), EXPECTED_BRAIN_SHA256)

    def test_safe_get_preserves_certificate_status_only(self):
        import ssl
        import urllib.error
        failure = urllib.error.URLError(ssl.SSLCertVerificationError('private-detail'))
        fetch = mock.Mock(side_effect=failure)
        with self.assertRaises(self.mod.NotReady) as err:
            self.mod._safe_get(fetch, 'https://fixture.invalid/', '上櫃')
        self.assertIn('CERTIFICATE_VERIFY_FAILED', str(err.exception))
        self.assertNotIn('private-detail', str(err.exception))
        with mock.patch.object(Path, 'read_text', side_effect=OSError('missing')), \
                self.assertRaises(self.mod.NotReady) as missing:
            self.mod._safe_get(fetch, 'https://fixture.invalid/', '上櫃')
        self.assertIn('全市場股價還沒齊（URLError）', str(missing.exception))

    def test_finmind_error_reason_is_bounded(self):
        import urllib.error
        brain = self.mod._brain()
        failure = urllib.error.URLError('x' * 80 + 'private-tail')
        with mock.patch.object(brain, 'token', return_value=FAKE_TOKEN), \
                mock.patch.object(urllib.request, 'urlopen', side_effect=failure), \
                mock.patch.object(brain.time, 'sleep'), self.assertRaises(RuntimeError) as err:
            brain.fm('fixture')
        self.assertIn('x' * 80, str(err.exception))
        self.assertNotIn('private-tail', str(err.exception))

    def test_official_day_not_ready_cases(self):
        urls = make_urls()
        twse_p, twse_d, tpex_p, tpex_d = self._standard_twse_tpex(5)
        # Include ETF 0099 with X on D; must NOT require TWT49U or affect count.
        twse_d_etf = twse_d + [('0099', '假ETF', '150.00', '100,000,000', '<p>X</p>')]
        twse_p_etf = twse_p + [('0099', '假ETF', '150.00', '100,000,000', '<p> </p>')]

        base = {
            urls['twse_d']: make_twse_mi(DAY, twse_d_etf, tr_close='25500.00'),
            urls['twse_p']: make_twse_mi(PREV_DAY, twse_p_etf, tr_close='25000.00'),
            urls['tpex_d']: make_tpex_quotes(DAY, tpex_d),
            urls['tpex_p']: make_tpex_quotes(PREV_DAY, tpex_p),
            urls['twt49u_d']: make_twt49u(DAY, []),
        }
        # Baseline ready succeeds
        res = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(base))
        self.assertEqual(res['taiex_tr'], 25500.0)
        self.assertEqual(res['missing_ref_count'], 0)
        self.assertNotIn('0099', res['d_close'])

        # 14:30 quotes ready, return index missing / '--' -> 沒有大盤資料
        for tr_kwargs in ({'include_tr': False}, {'tr_close': None}, {'tr_close': '--'}):
            p = dict(base)
            p[urls['twse_d']] = make_twse_mi(DAY, twse_d, **tr_kwargs)
            with self.assertRaisesRegex(self.mod.NotReady, '沒有大盤資料'):
                self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        # Non-OK stat -> 全市場股價還沒齊
        p = dict(base)
        p[urls['twse_d']] = make_twse_mi(DAY, twse_d, stat='很抱歉，沒有符合條件的資料!')
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        p = dict(base)
        p[urls['tpex_d']] = make_tpex_quotes(DAY, tpex_d, stat='no data')
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        # Wrong date (yesterday's data returned) -> NotReady
        p = dict(base)
        p[urls['twse_d']] = make_twse_mi(DAY, twse_d, date_override=PREV_DAY)
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        p = dict(base)
        p[urls['tpex_d']] = make_tpex_quotes(DAY, tpex_d, date_override=PREV_DAY)
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        # Mismatched TWT49U range -> NotReady
        p = dict(base)
        p[urls['twt49u_d']] = make_twt49u(DAY, [], start_override=PREV_DAY)
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        # TWT49U stat='OK' missing strDate/endDate -> NotReady
        for missing_key in ('strDate', 'endDate'):
            bad_twt = make_twt49u(DAY, [])
            bad_twt.pop(missing_key)
            p = dict(base)
            p[urls['twt49u_d']] = bad_twt
            with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
                self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        # TWT49U stat='OK' missing 'fields' -> NotReady (JP-103+ rule)
        p = dict(base)
        p[urls['twt49u_d']] = {'stat': 'OK', 'strDate': DAY.replace('-', ''), 'endDate': DAY.replace('-', ''), 'data': []}
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        # TWT49U stat='OK' wrong first two columns -> NotReady
        bad_cols = make_twt49u(DAY, [])
        bad_cols['fields'] = ['股票代號', '資料日期'] + bad_cols['fields'][2:]
        p = dict(base)
        p[urls['twt49u_d']] = bad_cols
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        # TWT49U stat='很抱歉...' with no dates and empty/absent data -> succeeds
        for no_data_payload in (
            {'stat': '很抱歉，沒有符合條件的資料!', 'data': []},
            {'stat': '很抱歉，沒有符合條件的資料!'},
        ):
            p = dict(base)
            p[urls['twt49u_d']] = no_data_payload
            ok_no_ev = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))
            self.assertEqual(ok_no_ev['taiex_tr'], 25500.0)

        # TWT49U stat='很抱歉...' carrying non-empty data -> NotReady
        p = dict(base)
        p[urls['twt49u_d']] = {'stat': '很抱歉，沒有符合條件的資料!', 'data': [['115年12月31日', '9989']]}
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        # TWT49U other '很抱歉...' message (not exact official no-data phrase) -> NotReady
        p = dict(base)
        p[urls['twt49u_d']] = {
            'stat': '很抱歉，系統維護中',
            'strDate': DAY.replace('-', ''),
            'endDate': DAY.replace('-', ''),
            'data': [],
        }
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        # Wrong-date TWT49U even with exact no-data stat -> NotReady
        p = dict(base)
        p[urls['twt49u_d']] = make_twt49u(DAY, [], stat='很抱歉，沒有符合條件的資料!', start_override=PREV_DAY)
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        # TWT49U matching header range but wrong or blank row date -> NotReady
        for bad_row_date in ('115年12月24日', ''):
            bad_twt_row = make_twt49u(DAY, [])
            bad_twt_row['data'] = [[bad_row_date, '9989', '假上市00', '100.00', '95.00', '5.00', '息', '0', '', '', '']]
            p = dict(base)
            p[urls['twt49u_d']] = bad_twt_row
            with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
                self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        # Invalid close value (not official no-trade marker) -> NotReady naming code and raw value
        for bad_close in ('bad', '0'):
            bad_twse_cl = list(twse_d_etf)
            bad_twse_cl[0] = ('9989', '假上市00', bad_close, '100,000,000', '<p> </p>')
            p = dict(base)
            p[urls['twse_d']] = make_twse_mi(DAY, bad_twse_cl, tr_close='25500.00')
            with self.assertRaises(self.mod.NotReady) as ctx:
                self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))
            self.assertIn('9989', str(ctx.exception))
            self.assertIn(bad_close, str(ctx.exception))

        bad_tpex_cl = list(tpex_d)
        bad_tpex_cl[0] = ('9994', '假上櫃00', 'bad', '+0.00', '100,000,000', '50.00')
        p = dict(base)
        p[urls['tpex_d']] = make_tpex_quotes(DAY, bad_tpex_cl)
        with self.assertRaises(self.mod.NotReady) as ctx:
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))
        self.assertIn('9994', str(ctx.exception))
        self.assertIn('bad', str(ctx.exception))

        # Official no-trade markers ('--', '---', '') are allowed and skipped (use extra code 9999 so 5/5 >= 95%)
        for nt_twse in ('--', ''):
            nt_rows = list(twse_d_etf) + [('9999', '假上市停', nt_twse, '0', '<p> </p>')]
            p = dict(base)
            p[urls['twse_d']] = make_twse_mi(DAY, nt_rows, tr_close='25500.00')
            ok_nt = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))
            self.assertNotIn('9999', ok_nt['d_close'])
        for nt_tpex in ('---', ''):
            nt_rows = list(tpex_d) + [('9999', '假上櫃停', nt_tpex, '---', '0', '50.00')]
            p = dict(base)
            p[urls['tpex_d']] = make_tpex_quotes(DAY, nt_rows)
            ok_nt = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))
            self.assertNotIn('9999', ok_nt['d_close'])

        # Unreadable 成交金額 on stock with valid close -> NotReady (TWSE & TPEx)
        for bad_money in ('bad', '--'):
            bad_twse = list(twse_d_etf)
            bad_twse[0] = (bad_twse[0][0], bad_twse[0][1], bad_twse[0][2], bad_money, bad_twse[0][4])
            p = dict(base)
            p[urls['twse_d']] = make_twse_mi(DAY, bad_twse, tr_close='25500.00')
            with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
                self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))
            bad_tpex = list(tpex_d)
            bad_tpex[0] = (bad_tpex[0][0], bad_tpex[0][1], bad_tpex[0][2], bad_tpex[0][3], bad_money, bad_tpex[0][5])
            p = dict(base)
            p[urls['tpex_d']] = make_tpex_quotes(DAY, bad_tpex)
            with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
                self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

        # Explicit '0' 成交金額 -> succeeds with 0.0
        zero_twse = list(twse_d_etf)
        zero_twse[0] = (zero_twse[0][0], zero_twse[0][1], zero_twse[0][2], '0', zero_twse[0][4])
        zero_tpex = list(tpex_d)
        zero_tpex[0] = (zero_tpex[0][0], zero_tpex[0][1], zero_tpex[0][2], zero_tpex[0][3], '0', zero_tpex[0][5])
        p = dict(base)
        p[urls['twse_d']] = make_twse_mi(DAY, zero_twse, tr_close='25500.00')
        p[urls['tpex_d']] = make_tpex_quotes(DAY, zero_tpex)
        ok_zero = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))
        self.assertEqual(ok_zero['d_money'][zero_twse[0][0]], 0.0)
        self.assertEqual(ok_zero['d_money'][zero_tpex[0][0]], 0.0)

        # 報酬指數(跨市場) appearing BEFORE 報酬指數(臺灣證券交易所) -> still finds TAIEX TR index
        mi_cross_first = make_twse_mi(DAY, twse_d_etf, tr_close='25500.00')
        mi_cross_first['tables'].insert(0, {
            'title': '報酬指數(跨市場)',
            'fields': ['報酬指數', '收盤指數', '漲跌(+/-)', '漲跌點數', '漲跌百分比(%)', '特殊處理註記'],
            'data': [['其他跨市場報酬指數', '12345.67', '+', '10.00', '0.08', '']],
        })
        p = dict(base)
        p[urls['twse_d']] = mi_cross_first
        ok_cross = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))
        self.assertEqual(ok_cross['taiex_tr'], 25500.0)

        # Network / JSON errors -> NotReady
        for exc in (TimeoutError('timeout'), OSError('conn reset'), ValueError('bad json')):
            p = dict(base)
            p[urls['twse_d']] = exc
            with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
                self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

    def test_official_day_95pct_boundary(self):
        urls = make_urls()
        twse_p, twse_d, tpex_p, tpex_d = self._six_digit_twse_tpex(100)
        base = {
            urls['twse_d']: make_twse_mi(DAY, twse_d, tr_close='25500.00'),
            urls['twse_p']: make_twse_mi(PREV_DAY, twse_p, tr_close='25000.00'),
            urls['tpex_d']: make_tpex_quotes(DAY, tpex_d),
            urls['tpex_p']: make_tpex_quotes(PREV_DAY, tpex_p),
            urls['twt49u_d']: make_twt49u(DAY, []),
        }
        is_six = lambda c: bool(re.fullmatch(r'999\d{3}', c))
        with mock.patch.object(self.mod, '_is_four_digit_code', is_six):
            for count in (50, 94):
                p = dict(base)
                p[urls['twse_d']] = make_twse_mi(DAY, twse_d[:count])
                with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
                    self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))
                p = dict(base)
                p[urls['tpex_d']] = make_tpex_quotes(DAY, tpex_d[:count])
                with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
                    self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p))

            p95 = dict(base)
            p95[urls['twse_d']] = make_twse_mi(DAY, twse_d[:95])
            p95[urls['tpex_d']] = make_tpex_quotes(DAY, tpex_d[:95])
            ok95 = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p95))
            self.assertEqual(ok95['taiex_tr'], 25500.0)
            self.assertEqual(len(ok95['d_close']), 190)

    def test_exdiv_parity_adjusted_vs_unadjusted_and_small_dividend(self):
        twse_codes, tpex_codes = make_300_codes()
        all_codes = twse_codes + tpex_codes
        p_raw = {c: 100.0 for c in all_codes}
        # First 3 TWSE: ex-right (f=0.8), ex-div (f=0.95), tiny 0.3% div (f=0.997, NO near-1 threshold!)
        # First TPEx: ex-right+ex-div (f=0.885)
        c_xr, c_xd, c_tiny = twse_codes[0], twse_codes[1], twse_codes[2]
        c_otc = tpex_codes[0]
        p_raw[c_xr] = 300.0
        exdiv_f = {
            c_xr: 0.8,
            c_xd: 0.95,
            c_tiny: 0.997,
            c_otc: 0.885,
        }
        d_close = {c: round(p_raw[c] * exdiv_f.get(c, 1.0) * 1.02, 4) for c in all_codes}
        d_close[c_tiny] = 99.7  # exact flat relative to ref price 99.7 => 0.0% adjusted weekly return
        d_money = {c: 100_000_000.0 for c in all_codes}
        # Straddle LIQ = 5e7 with official values inverted vs stale FinMind values.
        c_below_liq, c_at_liq = twse_codes[3], twse_codes[4]
        d_money[c_below_liq] = 49_999_999.0
        d_money[c_at_liq] = 50_000_000.0
        fm_d_money = dict(d_money)
        fm_d_money[c_below_liq] = 100_000_000.0
        fm_d_money[c_at_liq] = 10_000_000.0

        twse_p_rows = [(c, f'假上市{c[-2:]}', f'{p_raw[c]:.2f}', '100,000,000', '<p> </p>') for c in twse_codes]
        twse_d_rows = [
            (c, f'假上市{c[-2:]}', f'{d_close[c]:.2f}', f'{int(d_money[c]):,}', '<p>X</p>' if c in exdiv_f else '<p style= color:red>+</p>')
            for c in twse_codes
        ]
        tpex_p_rows = [
            (c, f'假上櫃{c[-2:]}', f'{p_raw[c]:.2f}', '0.00', '100,000,000', f'{p_raw[c] * exdiv_f.get(c, 1.0):.2f}')
            for c in tpex_codes
        ]
        tpex_d_rows = [
            (c, f'假上櫃{c[-2:]}', f'{d_close[c]:.2f}', '除權息' if c in exdiv_f else '+2.00', f'{int(d_money[c]):,}', f'{d_close[c]:.2f}')
            for c in tpex_codes
        ]
        twt49u_events = [
            (c_xr, '假上市00', '300.00', '240.00', '權'),
            (c_xd, '假上市01', '100.00', '95.00', '息'),
            (c_tiny, '假上市02', '100.00', '99.70', '息'),
        ]
        urls = make_urls()
        is_six = lambda c: bool(re.fullmatch(r'999\d{3}', c))
        with mock.patch.object(self.mod, '_is_four_digit_code', is_six):
            official = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router({
                urls['twse_d']: make_twse_mi(DAY, twse_d_rows, tr_close='25500.00'),
                urls['twse_p']: make_twse_mi(PREV_DAY, twse_p_rows, tr_close='25000.00'),
                urls['tpex_d']: make_tpex_quotes(DAY, tpex_d_rows),
                urls['tpex_p']: make_tpex_quotes(PREV_DAY, tpex_p_rows),
                urls['twt49u_d']: make_twt49u(DAY, twt49u_events),
            }))

            outputs_json = {}
            outputs_md = {}
            for mode in ('unadjusted', 'adjusted', 'future_adjusted'):
                fm_orig, _ = build_synthetic_finmind_data(
                    twse_codes=twse_codes, tpex_codes=tpex_codes,
                    p_raw_map=p_raw, d_close_map=d_close, d_money_map=d_money,
                    exdiv_f_map=exdiv_f, fm_p_mode=mode, fm_d_money_map=fm_d_money,
                )
                calls_during_patch = [0]

                def guarded_fm(ds, **kw):
                    calls_during_patch[0] += 1
                    return fm_orig(ds, **kw)

                fm2 = self.mod.patch_fm(guarded_fm, DAY, PREV_DAY, official)
                self.assertEqual(calls_during_patch[0], 0, 'patch_fm must not call fm during construction')

                brain = load_module(f'brain_{mode}', BRAIN_SCRIPT)
                brain.fm = fm2
                brain.universe = lambda: {c: f'假股{c[-3:]}' for c in all_codes}
                out_dir = self.tmp_dir / f'out-{mode}'
                brain.groups(type('Args', (), {'day': DAY, 'ep': 'EP86', 'out': str(out_dir)})())
                obj = json.loads((out_dir / f'族群名單-EP86-{DAY}.json').read_text(encoding='utf-8'))
                md = (out_dir / f'族群名單-EP86-{DAY}.md').read_text(encoding='utf-8')
                outputs_json[mode] = obj
                outputs_md[mode] = md

                # Verify tiny 0.3% dividend stock is EXACTLY 0.0% adjusted return (NOT +0.3% or -0.3%)
                p_adj = {r['stock_id']: r['close'] for r in fm2('TaiwanStockPriceAdj', start_date=PREV_DAY)}
                d_adj = {r['stock_id']: r['close'] for r in fm2('TaiwanStockPriceAdj', start_date=DAY)}
                for code in (c_xr, c_xd, c_tiny, c_otc):
                    expected_ret = (d_close[code] / (p_raw[code] * exdiv_f[code]) - 1) * 100
                    actual_ret = (d_adj[code] / p_adj[code] - 1) * 100
                    self.assertAlmostEqual(actual_ret, expected_ret, places=9, msg=f'{mode} {code}')
                self.assertAlmostEqual((d_adj[c_tiny] / p_adj[c_tiny] - 1) * 100, 0.0, places=9)
                self.assertEqual(obj['法人算到'], '2026-12-30')
                # Ensure monthly revenue data actually populated 偏強 and 偏弱 buckets.
                for bucket in ('會動', '偏強', '偏弱'):
                    self.assertEqual(len(obj['新名單'][bucket]), 3, f'{mode} {bucket}')
                # Official Trading_money controls liquidity threshold (5e7).
                theme0_members = obj['對答案用']['可比族群']['假族群0']
                self.assertNotIn(c_below_liq, theme0_members)
                self.assertIn(c_at_liq, theme0_members)
                self.assertEqual(len(theme0_members), 4)
                # Official day-D prices drive BOTH TaiwanStockPriceAdj (+2.0%, not stale +10%/drop)
                # and TaiwanStockPrice (400 lots * 244.8 * 1000 / 1e8 = 0.9792 -> 1.0, not stale 50.0 -> 0.2).
                ambush_row = obj['舊四格']['偷偷埋伏（只過籌碼條件）'][0]
                self.assertEqual(ambush_row['代號'], c_xr)
                self.assertEqual(ambush_row['這週'], 2.0)
                self.assertEqual(ambush_row['外資億'], 1.0)

            # Official TAIEX TR drives 大盤這週 (FinMind stale D equals prev_day 25200.0 => 0.0% if used).
            for tr_close_str, expected_mk in (('26460.00', 5.0), ('23940.00', -5.0)):
                off_mk = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router({
                    urls['twse_d']: make_twse_mi(DAY, twse_d_rows, tr_close=tr_close_str),
                    urls['twse_p']: make_twse_mi(PREV_DAY, twse_p_rows, tr_close='25000.00'),
                    urls['tpex_d']: make_tpex_quotes(DAY, tpex_d_rows),
                    urls['tpex_p']: make_tpex_quotes(PREV_DAY, tpex_p_rows),
                    urls['twt49u_d']: make_twt49u(DAY, twt49u_events),
                }))
                fm_mk, _ = build_synthetic_finmind_data(
                    twse_codes=twse_codes, tpex_codes=tpex_codes,
                    p_raw_map=p_raw, d_close_map=d_close, d_money_map=d_money,
                    exdiv_f_map=exdiv_f, fm_p_mode='unadjusted',
                )
                brain_mk = load_module(f'brain_mk_{tr_close_str}', BRAIN_SCRIPT)
                brain_mk.fm = self.mod.patch_fm(fm_mk, DAY, PREV_DAY, off_mk)
                brain_mk.universe = lambda: {c: f'假股{c[-3:]}' for c in all_codes}
                out_mk = self.tmp_dir / f'out-mk-{tr_close_str}'
                brain_mk.groups(type('Args', (), {'day': DAY, 'ep': 'EP86', 'out': str(out_mk)})())
                obj_mk = json.loads((out_mk / f'族群名單-EP86-{DAY}.json').read_text(encoding='utf-8'))
                self.assertEqual(obj_mk['大盤這週'], expected_mk)

        # All 3 FinMind revision states produce byte-identical JSON (excl timestamp/sha) and MD (excl sha).
        for mode in ('adjusted', 'future_adjusted'):
            self.assertEqual(strip_volatile(outputs_json['unadjusted']), strip_volatile(outputs_json[mode]), mode)
            self.assertEqual(strip_md_sha(outputs_md['unadjusted']), strip_md_sha(outputs_md[mode]), mode)

    def test_x_missing_ref_price_waits_then_drops_on_final_round(self):
        urls = make_urls()
        twse_p, twse_d, tpex_p, tpex_d = self._standard_twse_tpex(5)
        # Mark 9989 as X on D but omit from TWT49U
        twse_d[0] = ('9989', '假上市00', '99.00', '100,000,000', '<p>X</p>')
        payloads = {
            urls['twse_d']: make_twse_mi(DAY, twse_d, tr_close='25500.00'),
            urls['twse_p']: make_twse_mi(PREV_DAY, twse_p, tr_close='25000.00'),
            urls['tpex_d']: make_tpex_quotes(DAY, tpex_d),
            urls['tpex_p']: make_tpex_quotes(PREV_DAY, tpex_p),
            urls['twt49u_d']: make_twt49u(DAY, []),
        }
        # Non-final round waits
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(payloads), final_round=False)

        # Final round drops 9989 and records count=1
        off = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(payloads), final_round=True)
        self.assertEqual(off['missing_ref_count'], 1)
        self.assertIn('9989', off['excluded'])
        self.assertNotIn('9989', off['d_close'])
        twse_codes = [f'{9989 + i:04d}' for i in range(5)]
        tpex_codes = [f'{9994 + i:04d}' for i in range(5)]
        def fake_fm(ds, **kw):
            if ds == 'TaiwanStockPriceAdj' and kw.get('start_date') == PREV_DAY:
                return [{'stock_id': c, 'close': 100.0, 'Trading_money': 1e8} for c in twse_codes + tpex_codes]
            return []
        fm2 = self.mod.patch_fm(fake_fm, DAY, PREV_DAY, off)
        d_adj_ids = {r['stock_id'] for r in fm2('TaiwanStockPriceAdj', start_date=DAY)}
        d_raw_ids = {r['stock_id'] for r in fm2('TaiwanStockPrice', start_date=DAY)}
        self.assertNotIn('9989', d_adj_ids)
        self.assertNotIn('9989', d_raw_ids)
        self.assertIn('9990', d_adj_ids)

    def test_tpex_exdiv_missing_next_ref_waits_then_drops_on_final_round(self):
        urls = make_urls()
        twse_p, twse_d, tpex_p, tpex_d = self._standard_twse_tpex(5)
        # TPEx 9994 has valid close on P, missing next_ref ('--'), and '除息' on D
        tpex_p[0] = ('9994', '假上櫃00', '50.00', '0.00', '100,000,000', '--')
        tpex_d[0] = ('9994', '假上櫃00', '49.50', '除息', '100,000,000', '49.50')
        payloads = {
            urls['twse_d']: make_twse_mi(DAY, twse_d, tr_close='25500.00'),
            urls['twse_p']: make_twse_mi(PREV_DAY, twse_p, tr_close='25000.00'),
            urls['tpex_d']: make_tpex_quotes(DAY, tpex_d),
            urls['tpex_p']: make_tpex_quotes(PREV_DAY, tpex_p),
            urls['twt49u_d']: make_twt49u(DAY, []),
        }
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(payloads), final_round=False)

        off = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(payloads), final_round=True)
        self.assertEqual(off['missing_ref_count'], 1)
        self.assertIn('9994', off['excluded'])
        self.assertNotIn('9994', off['d_close'])
        twse_codes = [f'{9989 + i:04d}' for i in range(5)]
        tpex_codes = [f'{9994 + i:04d}' for i in range(5)]
        def fake_fm(ds, **kw):
            if ds == 'TaiwanStockPriceAdj' and kw.get('start_date') == PREV_DAY:
                return [{'stock_id': c, 'close': 50.0, 'Trading_money': 1e8} for c in twse_codes + tpex_codes]
            return []
        fm2 = self.mod.patch_fm(fake_fm, DAY, PREV_DAY, off)
        self.assertNotIn('9994', {r['stock_id'] for r in fm2('TaiwanStockPriceAdj', start_date=DAY)})
        self.assertNotIn('9994', {r['stock_id'] for r in fm2('TaiwanStockPrice', start_date=DAY)})
        self.assertIn('9995', {r['stock_id'] for r in fm2('TaiwanStockPriceAdj', start_date=DAY)})

    def test_twt49u_event_unreadable_price_waits_then_excludes(self):
        urls = make_urls()
        # Case 1: P no-trade ('--'), D marked X, TWT49U has event with before='--'
        twse_p, twse_d, tpex_p, tpex_d = self._standard_twse_tpex(5)
        twse_p[0] = ('9989', '假上市00', '--', '0', '<p> </p>')
        twse_d[0] = ('9989', '假上市00', '99.00', '100,000,000', '<p>X</p>')
        p1 = {
            urls['twse_d']: make_twse_mi(DAY, twse_d, tr_close='25500.00'),
            urls['twse_p']: make_twse_mi(PREV_DAY, twse_p, tr_close='25000.00'),
            urls['tpex_d']: make_tpex_quotes(DAY, tpex_d),
            urls['tpex_p']: make_tpex_quotes(PREV_DAY, tpex_p),
            urls['twt49u_d']: make_twt49u(DAY, [('9989', '假上市00', '--', '95.00', '息')]),
        }
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p1), final_round=False)
        off1 = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p1), final_round=True)
        self.assertEqual(off1['missing_ref_count'], 1)
        self.assertIn('9989', off1['excluded'])
        self.assertNotIn('9989', off1['d_close'])

        # Case 2: P traded, D marked X, TWT49U has event with ref='--'
        twse_p2, twse_d2, tpex_p2, tpex_d2 = self._standard_twse_tpex(5)
        twse_d2[0] = ('9989', '假上市00', '99.00', '100,000,000', '<p>X</p>')
        p2 = {
            urls['twse_d']: make_twse_mi(DAY, twse_d2, tr_close='25500.00'),
            urls['twse_p']: make_twse_mi(PREV_DAY, twse_p2, tr_close='25000.00'),
            urls['tpex_d']: make_tpex_quotes(DAY, tpex_d2),
            urls['tpex_p']: make_tpex_quotes(PREV_DAY, tpex_p2),
            urls['twt49u_d']: make_twt49u(DAY, [('9989', '假上市00', '100.00', '--', '息')]),
        }
        with self.assertRaisesRegex(self.mod.NotReady, '全市場股價還沒齊'):
            self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p2), final_round=False)
        off2 = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(p2), final_round=True)
        self.assertEqual(off2['missing_ref_count'], 1)
        self.assertIn('9989', off2['excluded'])
        self.assertNotIn('9989', off2['d_close'])

    def test_x_prev_day_no_trade_not_treated_as_missing_ref(self):
        urls = make_urls()
        twse_p, twse_d, tpex_p, tpex_d = self._standard_twse_tpex(5)
        # 9989 has no trade on P ('--') and is marked X on D, absent from TWT49U -> NOT missing ref.
        twse_p[0] = ('9989', '假上市00', '--', '0', '<p> </p>')
        twse_d[0] = ('9989', '假上市00', '99.00', '100,000,000', '<p>X</p>')
        payloads = {
            urls['twse_d']: make_twse_mi(DAY, twse_d, tr_close='25500.00'),
            urls['twse_p']: make_twse_mi(PREV_DAY, twse_p, tr_close='25000.00'),
            urls['tpex_d']: make_tpex_quotes(DAY, tpex_d),
            urls['tpex_p']: make_tpex_quotes(PREV_DAY, tpex_p),
            urls['twt49u_d']: make_twt49u(DAY, []),
        }
        off = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router(payloads), final_round=False)
        self.assertEqual(off['missing_ref_count'], 0)
        self.assertNotIn('9989', off['excluded'])
        self.assertIn('9989', off['d_close'])
        twse_codes = [f'{9989 + i:04d}' for i in range(5)]
        tpex_codes = [f'{9994 + i:04d}' for i in range(5)]
        def fake_fm(ds, **kw):
            if ds == 'TaiwanStockPriceAdj' and kw.get('start_date') == PREV_DAY:
                return [{'stock_id': c, 'close': 100.0, 'Trading_money': 1e8} for c in twse_codes[1:] + tpex_codes]
            return []
        fm2 = self.mod.patch_fm(fake_fm, DAY, PREV_DAY, off)
        d_adj_ids = {r['stock_id'] for r in fm2('TaiwanStockPriceAdj', start_date=DAY)}
        d_raw_ids = {r['stock_id'] for r in fm2('TaiwanStockPrice', start_date=DAY)}
        self.assertIn('9989', d_adj_ids)
        self.assertIn('9989', d_raw_ids)

    def test_prev_day_no_trade_with_exdiv_excluded(self):
        urls = make_urls()
        twse_p, twse_d, tpex_p, tpex_d = self._standard_twse_tpex(5)
        # TWSE 9989 has '--' on P and ex-div in TWT49U(D)
        twse_p[0] = ('9989', '假上市00', '--', '0', '<p> </p>')
        # TPEx 9994 has '---' on P and '除息' on D
        tpex_p[0] = ('9994', '假上櫃00', '---', '---', '0', '49.00')
        tpex_d[0] = ('9994', '假上櫃00', '49.50', '除息', '100,000,000', '49.50')
        off = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router({
            urls['twse_d']: make_twse_mi(DAY, twse_d, tr_close='25500.00'),
            urls['twse_p']: make_twse_mi(PREV_DAY, twse_p, tr_close='25000.00'),
            urls['tpex_d']: make_tpex_quotes(DAY, tpex_d),
            urls['tpex_p']: make_tpex_quotes(PREV_DAY, tpex_p),
            urls['twt49u_d']: make_twt49u(DAY, [('9989', '假上市00', '100.00', '95.00', '息')]),
        }))
        self.assertIn('9989', off['excluded'])
        self.assertIn('9994', off['excluded'])
        self.assertEqual(off['missing_ref_count'], 2)
        self.assertNotIn('9989', off['d_close'])
        self.assertNotIn('9994', off['d_close'])
        self.assertIn('9990', off['d_close'])
        self.assertIn('9995', off['d_close'])

    def test_finmind_missing_prev_day_exdiv_waits_then_drops_on_final_round(self):
        urls = make_urls()
        twse_p, twse_d, tpex_p, tpex_d = self._standard_twse_tpex(5)
        twse_d[0] = ('9989', '假上市00', '97.00', '100,000,000', '<p>X</p>')
        off = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router({
            urls['twse_d']: make_twse_mi(DAY, twse_d, tr_close='25500.00'),
            urls['twse_p']: make_twse_mi(PREV_DAY, twse_p, tr_close='25000.00'),
            urls['tpex_d']: make_tpex_quotes(DAY, tpex_d),
            urls['tpex_p']: make_tpex_quotes(PREV_DAY, tpex_p),
            urls['twt49u_d']: make_twt49u(DAY, [('9989', '假上市00', '100.00', '95.00', '息')]),
        }))
        twse_codes = [f'{9989 + i:04d}' for i in range(5)]
        tpex_codes = [f'{9994 + i:04d}' for i in range(5)]

        def fake_fm_missing_p(ds, **kw):
            if ds == 'TaiwanStockPriceAdj' and kw.get('start_date') == PREV_DAY:
                # Omit 9989 even though official has both P and D closes.
                return [{'stock_id': c, 'close': 100.0, 'Trading_money': 1e8} for c in twse_codes[1:] + tpex_codes]
            return []

        fm_wait = self.mod.patch_fm(fake_fm_missing_p, DAY, PREV_DAY, dict(off), final_round=False)
        with self.assertRaisesRegex(self.mod.NotReady, '1 檔'):
            fm_wait('TaiwanStockPriceAdj', start_date=DAY)

        off_final = dict(off)
        fm_drop = self.mod.patch_fm(fake_fm_missing_p, DAY, PREV_DAY, off_final, final_round=True)
        d_adj_ids = {r['stock_id'] for r in fm_drop('TaiwanStockPriceAdj', start_date=DAY)}
        d_raw_ids = {r['stock_id'] for r in fm_drop('TaiwanStockPrice', start_date=DAY)}
        self.assertNotIn('9989', d_adj_ids)
        self.assertNotIn('9989', d_raw_ids)
        self.assertIn('9989', off_final['excluded'])
        self.assertEqual(off_final['missing_ref_count'], 1)

        # Bad FinMind prev_day close values ('', '--', None) are treated as missing (not TypeError).
        for bad_close in ('', '--', None):
            with self.subTest(bad_close=bad_close):
                def fake_fm_bad_p(ds, **kw):
                    if ds == 'TaiwanStockPriceAdj' and kw.get('start_date') == PREV_DAY:
                        rows = [{'stock_id': c, 'close': 100.0, 'Trading_money': 1e8} for c in twse_codes + tpex_codes]
                        rows[0]['close'] = bad_close
                        return rows
                    return []

                fm_bad_wait = self.mod.patch_fm(fake_fm_bad_p, DAY, PREV_DAY, dict(off), final_round=False)
                with self.assertRaisesRegex(self.mod.NotReady, '1 檔'):
                    fm_bad_wait('TaiwanStockPriceAdj', start_date=DAY)

                off_bad_final = dict(off)
                fm_bad_drop = self.mod.patch_fm(fake_fm_bad_p, DAY, PREV_DAY, off_bad_final, final_round=True)
                self.assertNotIn('9989', {r['stock_id'] for r in fm_bad_drop('TaiwanStockPriceAdj', start_date=DAY)})
                self.assertEqual(off_bad_final['missing_ref_count'], 1)

    def test_finmind_missing_prev_day_normal_stock_waits_then_drops_on_final_round(self):
        urls = make_urls()
        twse_p, twse_d, tpex_p, tpex_d = self._standard_twse_tpex(5)
        # Normal non-ex-div stock 9989 has official closes on both P and D.
        off = self.mod.official_day(DAY, PREV_DAY, make_official_pair_router({
            urls['twse_d']: make_twse_mi(DAY, twse_d, tr_close='25500.00'),
            urls['twse_p']: make_twse_mi(PREV_DAY, twse_p, tr_close='25000.00'),
            urls['tpex_d']: make_tpex_quotes(DAY, tpex_d),
            urls['tpex_p']: make_tpex_quotes(PREV_DAY, tpex_p),
            urls['twt49u_d']: make_twt49u(DAY, []),
        }))
        twse_codes = [f'{9989 + i:04d}' for i in range(5)]
        tpex_codes = [f'{9994 + i:04d}' for i in range(5)]
        calls = {'p': 0}

        def fake_fm_missing_normal_p(ds, **kw):
            if ds == 'TaiwanStockPriceAdj' and kw.get('start_date') == PREV_DAY:
                calls['p'] += 1
                # Omit non-ex-div 9989 even though official has both P and D closes.
                return [{'stock_id': c, 'close': 100.0, 'Trading_money': 1e8} for c in twse_codes[1:] + tpex_codes]
            return []

        fm_wait = self.mod.patch_fm(fake_fm_missing_normal_p, DAY, PREV_DAY, dict(off), final_round=False)
        for sd in (DAY, PREV_DAY, '2026-12-17'):
            with self.assertRaisesRegex(self.mod.NotReady, '1 檔'):
                fm_wait('TaiwanStockPriceAdj', start_date=sd)
        # Same-round failure is cached; prev_day is NOT re-queried.
        self.assertEqual(calls['p'], 1)

        off_final = dict(off)
        fm_drop = self.mod.patch_fm(fake_fm_missing_normal_p, DAY, PREV_DAY, off_final, final_round=True)
        d_adj_ids = {r['stock_id'] for r in fm_drop('TaiwanStockPriceAdj', start_date=DAY)}
        d_raw_ids = {r['stock_id'] for r in fm_drop('TaiwanStockPrice', start_date=DAY)}
        self.assertNotIn('9989', d_adj_ids)
        self.assertNotIn('9989', d_raw_ids)
        self.assertIn('9989', off_final['excluded'])
        self.assertEqual(off_final['missing_ref_count'], 1)

        # Bad FinMind prev_day close values ('', '--', None) are treated as missing (not TypeError).
        for bad_close in ('', '--', None):
            with self.subTest(bad_close=bad_close):
                def fake_fm_bad_p(ds, **kw):
                    if ds == 'TaiwanStockPriceAdj' and kw.get('start_date') == PREV_DAY:
                        rows = [{'stock_id': c, 'close': 100.0, 'Trading_money': 1e8} for c in twse_codes + tpex_codes]
                        rows[0]['close'] = bad_close
                        return rows
                    return []

                fm_bad_wait = self.mod.patch_fm(fake_fm_bad_p, DAY, PREV_DAY, dict(off), final_round=False)
                with self.assertRaisesRegex(self.mod.NotReady, '1 檔'):
                    fm_bad_wait('TaiwanStockPriceAdj', start_date=DAY)

                off_bad_final = dict(off)
                fm_bad_drop = self.mod.patch_fm(fake_fm_bad_p, DAY, PREV_DAY, off_bad_final, final_round=True)
                self.assertNotIn('9989', {r['stock_id'] for r in fm_bad_drop('TaiwanStockPriceAdj', start_date=DAY)})
                self.assertEqual(off_bad_final['missing_ref_count'], 1)

    def test_finmind_base_uses_jcv_brain_fm_with_retry(self):
        twse_codes, tpex_codes = make_300_codes()
        all_codes = twse_codes + tpex_codes
        p_raw = {c: 100.0 for c in all_codes}
        d_close = {c: 102.0 for c in all_codes}
        d_money = {c: 100_000_000.0 for c in all_codes}
        twse_p_rows = [(c, f'假上市{c[-2:]}', '100.00', '100,000,000', '<p> </p>') for c in twse_codes]
        twse_d_rows = [(c, f'假上市{c[-2:]}', '102.00', '100,000,000', '<p style= color:red>+</p>') for c in twse_codes]
        tpex_p_rows = [(c, f'假上櫃{c[-2:]}', '100.00', '0.00', '100,000,000', '100.00') for c in tpex_codes]
        tpex_d_rows = [(c, f'假上櫃{c[-2:]}', '102.00', '+2.00', '100,000,000', '102.00') for c in tpex_codes]
        fm_fn, _ = build_synthetic_finmind_data(
            twse_codes=twse_codes, tpex_codes=tpex_codes,
            p_raw_map=p_raw, d_close_map=d_close, d_money_map=d_money,
            exdiv_f_map={}, fm_p_mode='unadjusted',
        )

        def official_handler(path, query):
            ymd = query.get('date', '')
            if 'MI_INDEX' in path:
                return make_twse_mi('2026-12-30', twse_p_rows, tr_close='25100.00') if ymd == '20261230' \
                    else make_twse_mi(DAY, twse_d_rows, tr_close='25500.00')
            if 'dailyQuotes' in path:
                return make_tpex_quotes('2026-12-30', tpex_p_rows) if ymd == '2026/12/30' \
                    else make_tpex_quotes(DAY, tpex_d_rows)
            if 'TWT49U' in path:
                return make_twt49u(DAY, [])
            return None

        calls = {'TaiwanStockTotalReturnIndex': 0}

        def status_fn(ds, _q):
            if ds == 'TaiwanStockTotalReturnIndex':
                calls[ds] += 1
                if calls[ds] == 1:
                    return 503
            return 200

        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), FakeServerHandler)
        server.drive = FakeDriveState(ALT_INBOX_ID)
        server.fm_handler = lambda ds, q: fm_fn(ds, **q)
        server.fm_status_fn = status_fn
        server.official_handler = official_handler
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(lambda: (server.shutdown(), server.server_close(), thread.join(timeout=2)))
        base_url = f'http://127.0.0.1:{server.server_address[1]}'

        wgo = load_module('wgo_retry_mod', OFFICIAL_SCRIPT)
        brain = wgo._brain()
        out_dir = self.tmp_dir / 'out-retry'
        with mock.patch.dict(os.environ, {'FINMIND_TOKEN': FAKE_TOKEN}), \
                mock.patch.object(wgo, '_is_four_digit_code', lambda c: bool(re.fullmatch(r'999\d{3}', c))), \
                mock.patch.object(brain, 'universe', lambda: {str(r['stock_id']): r['stock_name'] for r in brain.fm('TaiwanStockInfo')}), \
                mock.patch.object(brain.time, 'sleep', lambda _s: None):
            wgo.main([
                'groups', '--day', DAY, '--ep', 'EP86', '--out', str(out_dir),
                '--official-base', base_url, '--finmind-base', f'{base_url}/api/v4/data',
            ])
        self.assertEqual(calls['TaiwanStockTotalReturnIndex'], 2)
        self.assertTrue((out_dir / f'族群名單-EP86-{DAY}.json').is_file())

    def test_e2e_cli_weekly_groups_official_and_wrapper(self):
        twse_codes, tpex_codes = make_300_codes()
        all_codes = twse_codes + tpex_codes
        p_raw = {c: 100.0 for c in all_codes}
        d_close = {c: 102.0 for c in all_codes}
        d_money = {c: 100_000_000.0 for c in all_codes}
        twse_p_rows = [(c, f'假上市{c[-2:]}', '100.00', '100,000,000', '<p> </p>') for c in twse_codes]
        twse_d_rows = [(c, f'假上市{c[-2:]}', '102.00', '100,000,000', '<p style= color:red>+</p>') for c in twse_codes]
        tpex_p_rows = [(c, f'假上櫃{c[-2:]}', '100.00', '0.00', '100,000,000', '100.00') for c in tpex_codes]
        tpex_d_rows = [(c, f'假上櫃{c[-2:]}', '102.00', '+2.00', '100,000,000', '102.00') for c in tpex_codes]

        fm_fn, _ = build_synthetic_finmind_data(
            twse_codes=twse_codes, tpex_codes=tpex_codes,
            p_raw_map=p_raw, d_close_map=d_close, d_money_map=d_money,
            exdiv_f_map={}, fm_p_mode='unadjusted',
        )
        state = {'phase': 0}

        def official_handler(path, query):
            phase = state['phase']
            ymd = query.get('date', '')
            if 'MI_INDEX' in path:
                if ymd == '20261230':
                    return make_twse_mi('2026-12-30', twse_p_rows, tr_close='25100.00')
                if phase == 0:
                    return make_twse_mi(DAY, [], include_tr=False, stat='很抱歉')
                if phase == 1:
                    return make_twse_mi(DAY, twse_d_rows, include_tr=False)
                if phase == 2:
                    return make_twse_mi(DAY, twse_d_rows, tr_close='25500.00')
                if phase == 3:
                    # Unresolved X on first TWSE stock -> waits until --final-round
                    rows_x = list(twse_d_rows)
                    rows_x[0] = (twse_codes[0], '假上市00', '99.00', '100,000,000', '<p>X</p>')
                    return make_twse_mi(DAY, rows_x, tr_close='25500.00')
            if 'dailyQuotes' in path:
                if ymd == '2026/12/30':
                    return make_tpex_quotes('2026-12-30', tpex_p_rows)
                if phase == 0:
                    return make_tpex_quotes(DAY, [], stat='no data')
                return make_tpex_quotes(DAY, tpex_d_rows)
            if 'TWT49U' in path:
                return make_twt49u(DAY, [])
            return None

        drive = FakeDriveState(ALT_INBOX_ID)
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), FakeServerHandler)
        server.drive = drive
        server.fm_handler = lambda ds, q: fm_fn(ds, **q)
        server.official_handler = official_handler
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(lambda: (server.shutdown(), server.server_close(), thread.join(timeout=2)))
        base_url = f'http://127.0.0.1:{server.server_address[1]}'

        env_file = self.tmp_dir / 'finmind.env'
        env_file.write_text(f'FINMIND_TOKEN="{FAKE_TOKEN}"\n', encoding='utf-8')
        env_file.chmod(0o600)
        reg = self.tmp_dir / 'registry.json'
        reg.write_text(json.dumps({'episodes': {
            'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}
        }}, ensure_ascii=False), encoding='utf-8')
        creds = self.tmp_dir / 'oauth.json'
        creds.write_text(json.dumps({
            'client_id': 'fake-id', 'client_secret': 'fake-sec', 'refresh_token': 'fake-ref',
            'token_uri': f'{base_url}/token', 'scope': DRIVE_SCOPE,
        }), encoding='utf-8')
        creds.chmod(0o600)
        alert_log = self.tmp_dir / 'alerts.jsonl'

        # Confirm weekly-groups.py defaults to weekly_groups_official.py
        self.assertEqual(load_module('wg_mod_chk', WEEKLY_GROUPS).DEFAULT_LIST_SCRIPT, OFFICIAL_SCRIPT)

        # Tiny harness for 6-digit synthetic codes (999xxx) used in Scenarios A/C/D.
        harness = self.tmp_dir / 'run_official_6digit.py'
        harness.write_text(
            f"import importlib.util, re, sys\n"
            f"spec = importlib.util.spec_from_file_location('wgo', {str(OFFICIAL_SCRIPT)!r})\n"
            f"wgo = importlib.util.module_from_spec(spec)\n"
            f"spec.loader.exec_module(wgo)\n"
            f"wgo._is_four_digit_code = lambda c: bool(re.fullmatch(r'999\\d{{3}}', c))\n"
            f"brain = wgo._brain()\n"
            f"brain.universe = lambda: {{str(r['stock_id']): r['stock_name'] for r in brain.fm('TaiwanStockInfo')}}\n"
            f"wgo.main(sys.argv[1:])\n",
            encoding='utf-8',
        )

        # Scenario A: 14:00 empty -> 14:10 no TR -> 14:20 ready -> DONE, uploaded to ALT_INBOX_ID
        gdir = self.tmp_dir / 'groups-ok'
        proc = subprocess.Popen(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--brain-script', str(harness),
                '--groups-dir', str(gdir),
                '--finmind-env-file', str(env_file),
                '--registry', str(reg),
                '--drive-api-base', base_url,
                '--drive-credentials', str(creds),
                '--inbox-folder', ALT_INBOX_ID,
                '--official-base', base_url,
                '--finmind-base', f'{base_url}/api/v4/data',
                '--alert-log', str(alert_log),
                '--day', DAY, '--now', f'{DAY}T14:00:00+08:00',
                '--clock-step-sec', '600', '--retry-interval-sec', '0.1',
            ],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        )
        lines = []
        for line in proc.stdout:
            lines.append(line.strip())
            if 'attempt=1 ' in line:
                state['phase'] = 1
            elif 'attempt=2 ' in line:
                state['phase'] = 2
        proc.wait(timeout=20)
        err = proc.stderr.read()
        proc.stdout.close(); proc.stderr.close()
        self.assertEqual(proc.returncode, 0, err + '\n'.join(lines))
        self.assertTrue(any('attempt=1 ' in l and 'WAITING_MARKET_PRICES' in l for l in lines), lines)
        self.assertTrue(any('attempt=2 ' in l and 'WAITING_INDEX_DATA' in l for l in lines), lines)
        self.assertTrue(any('attempt=3 ' in l and '14:20:00' in l and 'result=DONE' in l for l in lines), lines)
        self.assertEqual(drive.children_names(ALT_INBOX_ID), [f'族群名單-EP86-{DAY}.json', f'族群名單-EP86-{DAY}.md'])
        self.assertFalse(alert_log.exists())

        # Scenario B: Never ready until 18:45 -> 1 alert, no output files (uses real default --brain-script)
        state['phase'] = 0
        gdir_fail = self.tmp_dir / 'groups-fail'
        r_fail = subprocess.run(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--groups-dir', str(gdir_fail),
                '--finmind-env-file', str(env_file),
                '--registry', str(reg),
                '--drive-api-base', base_url,
                '--drive-credentials', str(creds),
                '--inbox-folder', ALT_INBOX_ID,
                '--official-base', base_url,
                '--finmind-base', f'{base_url}/api/v4/data',
                '--alert-log', str(alert_log),
                '--day', DAY, '--now', f'{DAY}T18:25:00+08:00',
                '--clock-step-sec', '600', '--retry-interval-sec', '0',
            ],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(r_fail.returncode, 1)
        self.assertIn('18:45:00', r_fail.stdout)
        alerts = [json.loads(l) for l in alert_log.read_text(encoding='utf-8').splitlines() if l.strip()]
        self.assertEqual(len(alerts), 1)
        self.assertTrue(alerts[0]['title'].startswith('【測試】'), alerts[0])
        self.assertTrue(alerts[0]['body'].startswith('【測試】'), alerts[0])
        self.assertNotIn('人工補跑', alerts[0]['body'])
        self.assertEqual([p.name for p in gdir_fail.iterdir() if p.name.startswith('族群名單-')], [])

        # Scenario C: Unresolved X waits until 18:45 final round, succeeds, logs missing_ref=1 and alerts with NO stock code
        alt_inbox_x = 'fakeinboxaltx12345'
        with drive.lock:
            drive.files[alt_inbox_x] = {'id': alt_inbox_x, 'name': alt_inbox_x, 'mimeType': FOLDER_MIME, 'parents': [], 'data': None}
        state['phase'] = 3
        alert_log_c = self.tmp_dir / 'alerts-c.jsonl'
        gdir_x = self.tmp_dir / 'groups-x'
        r_x = subprocess.run(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--brain-script', str(harness),
                '--groups-dir', str(gdir_x),
                '--finmind-env-file', str(env_file),
                '--registry', str(reg),
                '--drive-api-base', base_url,
                '--drive-credentials', str(creds),
                '--inbox-folder', alt_inbox_x,
                '--official-base', base_url,
                '--finmind-base', f'{base_url}/api/v4/data',
                '--alert-log', str(alert_log_c),
                '--day', DAY, '--now', f'{DAY}T18:35:00+08:00',
                '--clock-step-sec', '600', '--retry-interval-sec', '0',
            ],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(r_x.returncode, 0, r_x.stdout + r_x.stderr)
        self.assertIn('attempt=2', r_x.stdout)
        self.assertIn('18:45:00', r_x.stdout)
        self.assertIn('missing_ref=1', r_x.stdout)
        alerts_c = [json.loads(l) for l in alert_log_c.read_text(encoding='utf-8').splitlines() if l.strip()]
        self.assertEqual(len(alerts_c), 1)
        self.assertTrue(alerts_c[0]['title'].startswith('【測試】'), alerts_c[0])
        self.assertTrue(alerts_c[0]['body'].startswith('【測試】'), alerts_c[0])
        self.assertIn('已產出，缺參考價剔除 1 檔', alerts_c[0]['body'])
        self.assertNotIn('並上傳', alerts_c[0]['body'])
        self.assertNotIn('人工補跑', alerts_c[0]['body'])
        self.assertNotIn(twse_codes[0], r_x.stdout + r_x.stderr + alerts_c[0]['body'])

        # Scenario D: Upload fails (SAME_NAME_DIFFERENT_BYTES) -> missing_ref=1 logged AND included in failure alert
        alt_inbox_fail = 'fakeinboxfail12345'
        with drive.lock:
            drive.files[alt_inbox_fail] = {'id': alt_inbox_fail, 'name': alt_inbox_fail, 'mimeType': FOLDER_MIME, 'parents': [], 'data': None}
            drive.files['fakedrvconflict'] = {
                'id': 'fakedrvconflict',
                'name': f'族群名單-EP86-{DAY}.json',
                'mimeType': 'application/json',
                'parents': [alt_inbox_fail],
                'data': b'{"conflict": true}',
            }
        alert_log_d = self.tmp_dir / 'alerts-d.jsonl'
        gdir_d = self.tmp_dir / 'groups-x-upload-fail'
        r_d = subprocess.run(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--brain-script', str(harness),
                '--groups-dir', str(gdir_d),
                '--finmind-env-file', str(env_file),
                '--registry', str(reg),
                '--drive-api-base', base_url,
                '--drive-credentials', str(creds),
                '--inbox-folder', alt_inbox_fail,
                '--official-base', base_url,
                '--finmind-base', f'{base_url}/api/v4/data',
                '--alert-log', str(alert_log_d),
                '--day', DAY, '--now', f'{DAY}T18:45:00+08:00',
                '--clock-step-sec', '600', '--retry-interval-sec', '0',
            ],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(r_d.returncode, 1, r_d.stdout + r_d.stderr)
        self.assertIn('result=GENERATED', r_d.stdout)
        self.assertIn('missing_ref=1', r_d.stdout)
        self.assertIn('SAME_NAME_DIFFERENT_BYTES', r_d.stdout)
        alerts_d = [json.loads(l) for l in alert_log_d.read_text(encoding='utf-8').splitlines() if l.strip()]
        self.assertEqual(len(alerts_d), 2, alerts_d)
        self.assertTrue(alerts_d[0]['title'].startswith('【測試】'), alerts_d[0])
        self.assertTrue(alerts_d[0]['body'].startswith('【測試】'), alerts_d[0])
        self.assertIn('已產出，缺參考價剔除 1 檔', alerts_d[0]['body'])
        self.assertNotIn('並上傳', alerts_d[0]['body'])
        self.assertNotIn('人工補跑', alerts_d[0]['body'])
        self.assertNotIn(twse_codes[0], alerts_d[0]['body'])
        self.assertTrue(alerts_d[1]['title'].startswith('【測試】'), alerts_d[1])
        self.assertTrue(alerts_d[1]['body'].startswith('【測試】'), alerts_d[1])
        self.assertIn('SAME_NAME_DIFFERENT_BYTES', alerts_d[1]['body'])
        self.assertIn('缺參考價剔除 1 檔', alerts_d[1]['body'])
        self.assertNotIn('人工補跑', alerts_d[1]['body'])
        self.assertNotIn(twse_codes[0], r_d.stdout + r_d.stderr + alerts_d[1]['body'])

        # Scenario E1: Attempt starts 18:40 and finishes after deadline (310s) with missing ref
        # -> triggers exactly one catch-up --final-round and succeeds with alert.
        alt_inbox_e = 'fakeinboxe12345678'
        with drive.lock:
            drive.files[alt_inbox_e] = {'id': alt_inbox_e, 'name': alt_inbox_e, 'mimeType': FOLDER_MIME, 'parents': [], 'data': None}
        state['phase'] = 3
        alert_log_e = self.tmp_dir / 'alerts-e.jsonl'
        gdir_e = self.tmp_dir / 'groups-e-catchup'
        r_e = subprocess.run(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--brain-script', str(harness),
                '--groups-dir', str(gdir_e),
                '--finmind-env-file', str(env_file),
                '--registry', str(reg),
                '--drive-api-base', base_url,
                '--drive-credentials', str(creds),
                '--inbox-folder', alt_inbox_e,
                '--official-base', base_url,
                '--finmind-base', f'{base_url}/api/v4/data',
                '--alert-log', str(alert_log_e),
                '--day', DAY, '--now', f'{DAY}T18:40:00+08:00',
                '--clock-step-sec', '600', '--retry-interval-sec', '0', '--sim-work-sec', '310',
            ],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(r_e.returncode, 0, r_e.stdout + r_e.stderr)
        self.assertIn('attempt=1', r_e.stdout)
        self.assertIn('attempt=2', r_e.stdout)
        self.assertIn('result=DONE', r_e.stdout)
        self.assertIn('missing_ref=1', r_e.stdout)
        alerts_e = [json.loads(l) for l in alert_log_e.read_text(encoding='utf-8').splitlines() if l.strip()]
        self.assertEqual(len(alerts_e), 1)
        self.assertTrue(alerts_e[0]['title'].startswith('【測試】'), alerts_e[0])
        self.assertTrue(alerts_e[0]['body'].startswith('【測試】'), alerts_e[0])
        self.assertIn('已產出，缺參考價剔除 1 檔', alerts_e[0]['body'])
        self.assertNotIn('並上傳', alerts_e[0]['body'])
        self.assertNotIn('人工補跑', alerts_e[0]['body'])
        self.assertNotIn(twse_codes[0], alerts_e[0]['body'])

        # Scenario E2: Genuinely not ready crossing deadline -> only ONE catch-up attempt (attempt=2), then 1 alert
        state['phase'] = 0
        alert_log_e2 = self.tmp_dir / 'alerts-e2.jsonl'
        gdir_e2 = self.tmp_dir / 'groups-e2-catchup-fail'
        r_e2 = subprocess.run(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--brain-script', str(harness),
                '--groups-dir', str(gdir_e2),
                '--finmind-env-file', str(env_file),
                '--registry', str(reg),
                '--drive-api-base', base_url,
                '--drive-credentials', str(creds),
                '--inbox-folder', alt_inbox_e,
                '--official-base', base_url,
                '--finmind-base', f'{base_url}/api/v4/data',
                '--alert-log', str(alert_log_e2),
                '--day', DAY, '--now', f'{DAY}T18:40:00+08:00',
                '--clock-step-sec', '600', '--retry-interval-sec', '0', '--sim-work-sec', '310',
            ],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(r_e2.returncode, 1)
        self.assertIn('attempt=2', r_e2.stdout)
        self.assertNotIn('attempt=3', r_e2.stdout)
        self.assertEqual(len([l for l in alert_log_e2.read_text(encoding='utf-8').splitlines() if l.strip()]), 1)

        # Scenario F: brain.groups() exits early after final-round exclusion -> failure alert still has missing_ref count
        harness_early = self.tmp_dir / 'run_official_early_exit.py'
        harness_early.write_text(
            f"import importlib.util, re, sys\n"
            f"spec = importlib.util.spec_from_file_location('wgo', {str(OFFICIAL_SCRIPT)!r})\n"
            f"wgo = importlib.util.module_from_spec(spec)\n"
            f"spec.loader.exec_module(wgo)\n"
            f"wgo._is_four_digit_code = lambda c: bool(re.fullmatch(r'999\\d{{3}}', c))\n"
            f"brain = wgo._brain()\n"
            f"brain.LIQ = 1e12\n"
            f"brain.universe = lambda: {{str(r['stock_id']): r['stock_name'] for r in brain.fm('TaiwanStockInfo')}}\n"
            f"wgo.main(sys.argv[1:])\n",
            encoding='utf-8',
        )
        state['phase'] = 3
        alert_log_f = self.tmp_dir / 'alerts-f.jsonl'
        gdir_f = self.tmp_dir / 'groups-f-early-exit'
        r_f = subprocess.run(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--brain-script', str(harness_early),
                '--groups-dir', str(gdir_f),
                '--finmind-env-file', str(env_file),
                '--registry', str(reg),
                '--drive-api-base', base_url,
                '--drive-credentials', str(creds),
                '--inbox-folder', alt_inbox_e,
                '--official-base', base_url,
                '--finmind-base', f'{base_url}/api/v4/data',
                '--alert-log', str(alert_log_f),
                '--day', DAY, '--now', f'{DAY}T18:45:00+08:00',
                '--clock-step-sec', '600', '--retry-interval-sec', '0',
            ],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(r_f.returncode, 1)
        alerts_f = [json.loads(l) for l in alert_log_f.read_text(encoding='utf-8').splitlines() if l.strip()]
        self.assertEqual(len(alerts_f), 1)
        self.assertTrue(alerts_f[0]['title'].startswith('【測試】'), alerts_f[0])
        self.assertTrue(alerts_f[0]['body'].startswith('【測試】'), alerts_f[0])
        self.assertIn('缺參考價剔除 1 檔', alerts_f[0]['body'])
        self.assertNotIn('人工補跑', alerts_f[0]['body'])
        self.assertNotIn(twse_codes[0], r_f.stdout + r_f.stderr + alerts_f[0]['body'])

        # Scenario G: Error-agnostic catch-up on WAITING_INDEX_DATA crossing deadline
        state['phase'] = 1
        alert_log_g = self.tmp_dir / 'alerts-g.jsonl'
        gdir_g = self.tmp_dir / 'groups-g-index-catchup'
        r_g = subprocess.run(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--brain-script', str(harness),
                '--groups-dir', str(gdir_g),
                '--finmind-env-file', str(env_file),
                '--registry', str(reg),
                '--drive-api-base', base_url,
                '--drive-credentials', str(creds),
                '--inbox-folder', alt_inbox_e,
                '--official-base', base_url,
                '--finmind-base', f'{base_url}/api/v4/data',
                '--alert-log', str(alert_log_g),
                '--day', DAY, '--now', f'{DAY}T18:40:00+08:00',
                '--clock-step-sec', '600', '--retry-interval-sec', '0', '--sim-work-sec', '310',
            ],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(r_g.returncode, 1)
        self.assertIn('WAITING_INDEX_DATA', r_g.stdout)
        self.assertIn('attempt=2', r_g.stdout)
        self.assertNotIn('attempt=3', r_g.stdout)
        self.assertEqual(len([l for l in alert_log_g.read_text(encoding='utf-8').splitlines() if l.strip()]), 1)

        # Scenario H: Insufficient alarm budget stops before launching subprocess
        alert_log_h = self.tmp_dir / 'alerts-h.jsonl'
        gdir_h = self.tmp_dir / 'groups-h-budget'
        r_h = subprocess.run(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--brain-script', str(harness),
                '--groups-dir', str(gdir_h),
                '--finmind-env-file', str(env_file),
                '--registry', str(reg),
                '--drive-api-base', base_url,
                '--drive-credentials', str(creds),
                '--inbox-folder', alt_inbox_e,
                '--official-base', base_url,
                '--finmind-base', f'{base_url}/api/v4/data',
                '--alert-log', str(alert_log_h),
                '--day', DAY, '--now', f'{DAY}T18:40:00+08:00',
                '--clock-step-sec', '600', '--retry-interval-sec', '0', '--alarm-budget-sec', '170',
            ],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(r_h.returncode, 1)
        self.assertIn('ALARM_BUDGET_EXHAUSTED', r_h.stdout)
        self.assertEqual(len([l for l in alert_log_h.read_text(encoding='utf-8').splitlines() if l.strip()]), 1)

    def test_timeout_expired_preserves_missing_ref_in_alert(self):
        wg = load_module('wg_timeout_mod', WEEKLY_GROUPS)
        slow_brain = self.tmp_dir / 'slow_brain.py'
        slow_brain.write_text(
            "import sys, time\n"
            "print('官方除權息：1 檔沒有參考價', file=sys.stderr, flush=True)\n"
            "time.sleep(5)\n",
            encoding='utf-8',
        )
        env_file = self.tmp_dir / 'finmind.env'
        env_file.write_text(f'FINMIND_TOKEN="{FAKE_TOKEN}"\n', encoding='utf-8')
        env_file.chmod(0o600)
        reg = self.tmp_dir / 'registry.json'
        reg.write_text(json.dumps({'episodes': {
            'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}
        }}, ensure_ascii=False), encoding='utf-8')
        alert_log = self.tmp_dir / 'alerts-timeout.jsonl'
        args = wg.build_parser().parse_args([
            'list',
            '--groups-dir', str(self.tmp_dir / 'groups-timeout'),
            '--finmind-env-file', str(env_file),
            '--registry', str(reg),
            '--brain-script', str(slow_brain),
            '--inbox-folder', 'fakeinboxtimeout12',
            '--alert-log', str(alert_log),
            '--day', DAY, '--now', f'{DAY}T18:45:00+08:00',
        ])
        clock = wg.Clock(args.now)
        with mock.patch.object(wg, '_subproc_timeout', return_value=0.3):
            rc = wg.cmd_list(args, clock, dt.date.fromisoformat(DAY))
        self.assertEqual(rc, 1)
        alerts = [json.loads(l) for l in alert_log.read_text(encoding='utf-8').splitlines() if l.strip()]
        self.assertEqual(len(alerts), 1)
        self.assertTrue(alerts[0]['title'].startswith('【測試】'), alerts[0])
        self.assertTrue(alerts[0]['body'].startswith('【測試】'), alerts[0])
        self.assertIn('子程式逾時', alerts[0]['body'])
        self.assertIn('缺參考價剔除 1 檔', alerts[0]['body'])
        self.assertNotIn('人工補跑', alerts[0]['body'])

    def test_brain_failed_crossing_deadline_runs_one_catchup_final_round(self):
        fail_brain = self.tmp_dir / 'fail_brain.py'
        calls_file = self.tmp_dir / 'fail_brain_calls.jsonl'
        fail_brain.write_text(
            f"import json, pathlib, sys\n"
            f"p = pathlib.Path({str(calls_file)!r})\n"
            f"with p.open('a', encoding='utf-8') as fh:\n"
            f"    fh.write(json.dumps(sys.argv[1:]) + '\\n')\n"
            f"print('boom', file=sys.stderr, flush=True)\n"
            f"sys.exit(1)\n",
            encoding='utf-8',
        )
        env_file = self.tmp_dir / 'finmind.env'
        env_file.write_text(f'FINMIND_TOKEN="{FAKE_TOKEN}"\n', encoding='utf-8')
        env_file.chmod(0o600)
        reg = self.tmp_dir / 'registry.json'
        reg.write_text(json.dumps({'episodes': {
            'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}
        }}, ensure_ascii=False), encoding='utf-8')
        alert_log = self.tmp_dir / 'alerts-bfail.jsonl'
        r = subprocess.run(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--groups-dir', str(self.tmp_dir / 'groups-bfail'),
                '--finmind-env-file', str(env_file),
                '--registry', str(reg),
                '--brain-script', str(fail_brain),
                '--inbox-folder', 'fakeinboxbfail1234',
                '--alert-log', str(alert_log),
                '--day', DAY, '--now', f'{DAY}T18:40:00+08:00',
                '--clock-step-sec', '600', '--retry-interval-sec', '0', '--sim-work-sec', '310',
            ],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(r.returncode, 1)
        recorded = [json.loads(l) for l in calls_file.read_text(encoding='utf-8').splitlines() if l.strip()]
        self.assertEqual(len(recorded), 2, recorded)
        self.assertNotIn('--final-round', recorded[0])
        self.assertIn('--final-round', recorded[1])
        alerts = [json.loads(l) for l in alert_log.read_text(encoding='utf-8').splitlines() if l.strip()]
        self.assertEqual(len(alerts), 1)
        self.assertTrue(alerts[0]['title'].startswith('【測試】'), alerts[0])
        self.assertNotIn('人工補跑', alerts[0]['body'])

    def test_subproc_timeout_clamps_to_remaining_alarm_budget(self):
        wg = load_module('wg_clamp_mod', WEEKLY_GROUPS)
        clock = wg.Clock(f'{DAY}T14:00:00+08:00', sim_work_sec=17700)
        clock.advance_work()
        # 18000 - 17700 - 60 = 240.0 (< 600 and < 300)
        self.assertEqual(wg._subproc_timeout(clock, 18000.0, 600), 240.0)
        self.assertEqual(wg._subproc_timeout(clock, 18000.0, 300), 240.0)

        env_file = self.tmp_dir / 'finmind.env'
        env_file.write_text(f'FINMIND_TOKEN="{FAKE_TOKEN}"\n', encoding='utf-8')
        env_file.chmod(0o600)
        reg = self.tmp_dir / 'registry.json'
        reg.write_text(json.dumps({'episodes': {
            'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}
        }}, ensure_ascii=False), encoding='utf-8')
        args = wg.build_parser().parse_args([
            'list',
            '--groups-dir', str(self.tmp_dir / 'groups-clamp'),
            '--finmind-env-file', str(env_file),
            '--registry', str(reg),
            '--inbox-folder', ALT_INBOX_ID,
            '--alert-log', str(self.tmp_dir / 'alerts-clamp.jsonl'),
            '--day', DAY, '--now', f'{DAY}T14:00:00+08:00',
        ])
        seen_timeouts = []

        def fake_run(cmd, **kw):
            seen_timeouts.append((cmd[3] if len(cmd) > 3 else '', kw.get('timeout')))
            if 'groups' in cmd:
                out_dir = Path(cmd[cmd.index('--out') + 1])
                obj = {
                    'version': '2026-12-31.1', 'ep': 'EP86', '基準日': DAY, '上週收盤': PREV_DAY,
                    '大盤這週': 1.0, '產生時間': f'{DAY}T18:55:00+08:00',
                    '新名單': {'會動': [], '偏強': [], '偏弱': []},
                    '舊四格': {'偷偷埋伏（只過籌碼條件）': [], '追高別上': [], '流出要避': [], '看戲別當佈局': []},
                    '法人算到': PREV_DAY, '候選備用': {'會動': [], '偏強': [], '偏弱': []},
                    '對答案用': {'可比族群': {}}, 'sha': '',
                }
                obj['sha'] = hashlib.sha256(
                    json.dumps(obj, ensure_ascii=False, sort_keys=True).encode('utf-8')
                ).hexdigest()
                (out_dir / f'族群名單-EP86-{DAY}.json').write_text(json.dumps(obj, ensure_ascii=False), encoding='utf-8')
                (out_dir / f'族群名單-EP86-{DAY}.md').write_text(f"# EP86\n指紋 {obj['sha'][:12]}\n", encoding='utf-8')
                return subprocess.CompletedProcess(cmd, 0, '', '')
            manifest = json.loads(Path(cmd[cmd.index('--manifest') + 1]).read_text(encoding='utf-8'))
            receipt_path = Path(cmd[cmd.index('--receipt') + 1])
            receipt = {
                'status': 'DONE',
                'files': [
                    {
                        'relative_path': f['relative_path'],
                        'parent_id': manifest['allowed_root'],
                        'readback_sha256': f['sha256'],
                        'operation': 'CREATED',
                    }
                    for f in manifest['files']
                ],
            }
            receipt_path.write_text(json.dumps(receipt, ensure_ascii=False), encoding='utf-8')
            return subprocess.CompletedProcess(cmd, 0, '', '')

        clock_run = wg.Clock(f'{DAY}T14:00:00+08:00', sim_work_sec=0)
        clock_run._current = clock_run.start + dt.timedelta(seconds=17700)
        with mock.patch.object(wg.subprocess, 'run', side_effect=fake_run):
            rc = wg.cmd_list(args, clock_run, dt.date.fromisoformat(DAY))
        self.assertEqual(rc, 0)
        self.assertEqual(len(seen_timeouts), 2, seen_timeouts)
        self.assertEqual(seen_timeouts[0][1], 240.0)
        self.assertEqual(seen_timeouts[1][1], 240.0)

    def test_ordinary_share_rule_pattern_reused(self):
        rule = json.loads((REPO / 'podcast/data/ordinary-share-rule.json').read_text(encoding='utf-8'))
        self.assertEqual(self.mod.FOUR_DIGIT_CODE_RE.pattern, rule['conditions']['code_pattern'])
        self.assertTrue(self.mod._is_four_digit_code('9989'))
        self.assertFalse(self.mod._is_four_digit_code('0099'))

    def test_is_test_run_plist_formal_and_all_nonformal_flags(self):
        wg = load_module('wg_test_run_mod', WEEKLY_GROUPS)
        plist_doc = plistlib.loads((REPO / 'deploy/launchd/jcv-podcast-weekly-groups.plist').read_bytes())
        pa = plist_doc['ProgramArguments']
        formal_args = wg.build_parser().parse_args(pa[pa.index('list'):])
        self.assertFalse(wg._is_test_run(formal_args))

        # Every non-FORMAL_LIST_ARGS option (including SUPPRESS flags) triggers test mode when non-default.
        parser = wg.build_parser()
        sub_action = next(a for a in parser._actions if isinstance(a, argparse._SubParsersAction))
        list_parser = sub_action.choices['list']
        base_argv = ['list', '--registry', '/tmp/r.json', '--finmind-env-file', '/tmp/e.env']
        checked = 0
        for action in list_parser._actions:
            if not action.option_strings or action.dest in wg.FORMAL_LIST_ARGS or action.dest == 'help':
                continue
            flag = action.option_strings[0]
            if action.type is float:
                val = '123.5'
            elif action.type is Path:
                val = '/tmp/nondefault-override'
            else:
                val = 'http://127.0.0.1:9999' if 'base' in flag else 'nondefault-override'
            parsed = parser.parse_args(base_argv + [flag, val])
            self.assertTrue(wg._is_test_run(parsed), f'{flag} should trigger _is_test_run')
            checked += 1
        self.assertGreaterEqual(checked, 10)

        # 1) Missing env file (main SafeError path) with --inbox-folder / --official-base
        alert_1 = self.tmp_dir / 'alerts-r6-1.jsonl'
        rc1 = wg.main([
            'list', '--groups-dir', str(self.tmp_dir / 'g1'),
            '--registry', str(self.tmp_dir / 'reg.json'),
            '--finmind-env-file', str(self.tmp_dir / 'missing.env'),
            '--inbox-folder', ALT_INBOX_ID, '--official-base', 'http://127.0.0.1:9999',
            '--alert-log', str(alert_1), '--day', DAY, '--now', f'{DAY}T18:45:00+08:00',
        ])
        self.assertEqual(rc1, 1)
        a1 = json.loads(alert_1.read_text(encoding='utf-8').splitlines()[0])
        self.assertTrue(a1['title'].startswith('【測試】'), a1)
        self.assertTrue(a1['body'].startswith('【測試】'), a1)
        self.assertNotIn('人工補跑', a1['body'])

        # 2) Upload conflict (SAME_NAME_DIFFERENT_BYTES) with ONLY --drive-api-base (+ --alert-log)
        env_file = self.tmp_dir / 'finmind-r6.env'
        env_file.write_text(f'FINMIND_TOKEN="{FAKE_TOKEN}"\n', encoding='utf-8')
        env_file.chmod(0o600)
        reg_file = self.tmp_dir / 'reg-r6.json'
        reg_file.write_text(json.dumps({'episodes': {
            'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}
        }}, ensure_ascii=False), encoding='utf-8')
        gdir_2 = self.tmp_dir / 'g2'
        gdir_2.mkdir(mode=0o700)
        list_obj = {
            'version': '2026-12-31.1', 'ep': 'EP86', '基準日': DAY, '上週收盤': PREV_DAY,
            '大盤這週': 1.0, '產生時間': f'{DAY}T18:45:00+08:00',
            '新名單': {'會動': [], '偏強': [], '偏弱': []},
            '舊四格': {'偷偷埋伏（只過籌碼條件）': [], '追高別上': [], '流出要避': [], '看戲別當佈局': []},
            '法人算到': PREV_DAY, '候選備用': {'會動': [], '偏強': [], '偏弱': []},
            '對答案用': {'可比族群': {}}, 'sha': '',
        }
        list_obj['sha'] = hashlib.sha256(json.dumps(list_obj, ensure_ascii=False, sort_keys=True).encode('utf-8')).hexdigest()
        (gdir_2 / f'族群名單-EP86-{DAY}.json').write_text(json.dumps(list_obj, ensure_ascii=False), encoding='utf-8')
        (gdir_2 / f'族群名單-EP86-{DAY}.md').write_text(f"# EP86\n指紋 {list_obj['sha'][:12]}\n", encoding='utf-8')
        alert_2 = self.tmp_dir / 'alerts-r6-2.jsonl'
        with mock.patch.object(wg, 'upload_groups_pair', side_effect=wg.SafeError('SAME_NAME_DIFFERENT_BYTES', 'Drive 上傳停止（SAME_NAME_DIFFERENT_BYTES）')):
            rc2 = wg.main([
                'list', '--groups-dir', str(gdir_2), '--registry', str(reg_file),
                '--finmind-env-file', str(env_file),
                '--drive-api-base', 'http://127.0.0.1:9999',
                '--alert-log', str(alert_2), '--day', DAY, '--now', f'{DAY}T18:45:00+08:00',
            ])
        self.assertEqual(rc2, 1)
        a2 = json.loads(alert_2.read_text(encoding='utf-8').splitlines()[0])
        self.assertTrue(a2['title'].startswith('【測試】'), a2)
        self.assertTrue(a2['body'].startswith('【測試】'), a2)
        self.assertNotIn('人工補跑', a2['body'])

        # 3) Unexpected exception (main Exception path)
        alert_3 = self.tmp_dir / 'alerts-r6-3.jsonl'
        with mock.patch.object(wg, 'cmd_list', side_effect=RuntimeError('boom')):
            rc3 = wg.main([
                'list', '--groups-dir', str(self.tmp_dir / 'g3'),
                '--registry', str(reg_file), '--finmind-env-file', str(env_file),
                '--alert-log', str(alert_3), '--day', DAY, '--now', f'{DAY}T18:45:00+08:00',
            ])
        self.assertEqual(rc3, 1)
        a3 = json.loads(alert_3.read_text(encoding='utf-8').splitlines()[0])
        self.assertTrue(a3['title'].startswith('【測試】'), a3)
        self.assertTrue(a3['body'].startswith('【測試】'), a3)
        self.assertNotIn('人工補跑', a3['body'])

    def test_single_day_week_bad_prev_day_close_skipped_on_final_round(self):
        day_s, prev_s = '2027-02-01', '2027-01-29'
        twse_codes, tpex_codes = make_300_codes()
        all_codes = twse_codes + tpex_codes
        p_raw = {c: 100.0 for c in all_codes}
        d_close = {c: 102.0 for c in all_codes}
        d_money = {c: 100_000_000.0 for c in all_codes}
        twse_p_rows = [(c, f'假上市{c[-2:]}', '100.00', '100,000,000', '<p> </p>') for c in twse_codes]
        twse_d_rows = [(c, f'假上市{c[-2:]}', '102.00', '100,000,000', '<p style= color:red>+</p>') for c in twse_codes]
        tpex_p_rows = [(c, f'假上櫃{c[-2:]}', '100.00', '0.00', '100,000,000', '100.00') for c in tpex_codes]
        tpex_d_rows = [(c, f'假上櫃{c[-2:]}', '102.00', '+2.00', '100,000,000', '102.00') for c in tpex_codes]
        urls = make_urls(day=day_s, prev_day=prev_s)
        is_six = lambda c: bool(re.fullmatch(r'999\d{3}', c))
        for bad_close in ('--', '', None):
            with self.subTest(bad_close=bad_close), mock.patch.object(self.mod, '_is_four_digit_code', is_six):
                off = self.mod.official_day(day_s, prev_s, make_official_pair_router({
                    urls['twse_d']: make_twse_mi(day_s, twse_d_rows, tr_close='25500.00'),
                    urls['twse_p']: make_twse_mi(prev_s, twse_p_rows, tr_close='25000.00'),
                    urls['tpex_d']: make_tpex_quotes(day_s, tpex_d_rows),
                    urls['tpex_p']: make_tpex_quotes(prev_s, tpex_p_rows),
                    urls['twt49u_d']: make_twt49u(day_s, []),
                }))
                fm_orig, _ = build_synthetic_finmind_data(
                    day=day_s, prev_day=prev_s,
                    twse_codes=twse_codes, tpex_codes=tpex_codes,
                    p_raw_map=p_raw, d_close_map=d_close, d_money_map=d_money,
                    exdiv_f_map={}, fm_p_mode='unadjusted',
                )
                def fm_bad_p(ds, **kw):
                    rows = fm_orig(ds, **kw)
                    if ds == 'TaiwanStockPriceAdj' and kw.get('start_date') == prev_s:
                        rows = [dict(r) for r in rows]
                        rows[0]['close'] = bad_close
                    return rows
                brain = load_module(f'brain_r6_{id(bad_close)}', BRAIN_SCRIPT)
                brain.fm = self.mod.patch_fm(fm_bad_p, day_s, prev_s, off, final_round=True)
                brain.universe = lambda: {c: f'假股{c[-3:]}' for c in all_codes}
                out_dir = self.tmp_dir / f'out-single-day-{len(str(bad_close))}'
                brain.groups(type('Args', (), {'day': day_s, 'ep': 'EP92', 'out': str(out_dir)})())
                self.assertEqual(off['missing_ref_count'], 1)
                self.assertIn(all_codes[0], off['excluded'])
                self.assertTrue((out_dir / f'族群名單-EP92-{day_s}.json').is_file())

    def test_final_round_finmind_503_still_reports_official_missing_ref(self):
        twse_codes, tpex_codes = make_300_codes()
        all_codes = twse_codes + tpex_codes
        p_raw = {c: 100.0 for c in all_codes}
        d_close = {c: 102.0 for c in all_codes}
        d_money = {c: 100_000_000.0 for c in all_codes}
        twse_p_rows = [(c, f'假上市{c[-2:]}', '100.00', '100,000,000', '<p> </p>') for c in twse_codes]
        twse_d_rows = [(c, f'假上市{c[-2:]}', '102.00', '100,000,000', '<p style= color:red>+</p>') for c in twse_codes]
        twse_d_rows[0] = (twse_codes[0], '假上市00', '99.00', '100,000,000', '<p>X</p>')
        tpex_p_rows = [(c, f'假上櫃{c[-2:]}', '100.00', '0.00', '100,000,000', '100.00') for c in tpex_codes]
        tpex_d_rows = [(c, f'假上櫃{c[-2:]}', '102.00', '+2.00', '100,000,000', '102.00') for c in tpex_codes]
        fm_fn, _ = build_synthetic_finmind_data(
            twse_codes=twse_codes, tpex_codes=tpex_codes,
            p_raw_map=p_raw, d_close_map=d_close, d_money_map=d_money,
            exdiv_f_map={}, fm_p_mode='unadjusted',
        )
        def official_handler(path, query):
            ymd = query.get('date', '')
            if 'MI_INDEX' in path:
                return make_twse_mi('2026-12-30', twse_p_rows, tr_close='25100.00') if ymd == '20261230' \
                    else make_twse_mi(DAY, twse_d_rows, tr_close='25500.00')
            if 'dailyQuotes' in path:
                return make_tpex_quotes('2026-12-30', tpex_p_rows) if ymd == '2026/12/30' \
                    else make_tpex_quotes(DAY, tpex_d_rows)
            if 'TWT49U' in path:
                return make_twt49u(DAY, [])
            return None
        def status_fn(ds, q):
            if ds == 'TaiwanStockPriceAdj' and q.get('start_date') == '2026-12-30':
                return 503
            return 200
        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), FakeServerHandler)
        server.drive = FakeDriveState(ALT_INBOX_ID)
        server.fm_handler = lambda ds, q: fm_fn(ds, **q)
        server.fm_status_fn = status_fn
        server.official_handler = official_handler
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(lambda: (server.shutdown(), server.server_close(), thread.join(timeout=2)))
        base_url = f'http://127.0.0.1:{server.server_address[1]}'
        harness = self.tmp_dir / 'run_official_503.py'
        harness.write_text(
            f"import importlib.util, re, sys\n"
            f"spec = importlib.util.spec_from_file_location('wgo', {str(OFFICIAL_SCRIPT)!r})\n"
            f"wgo = importlib.util.module_from_spec(spec)\n"
            f"spec.loader.exec_module(wgo)\n"
            f"wgo._is_four_digit_code = lambda c: bool(re.fullmatch(r'999\\d{{3}}', c))\n"
            f"brain = wgo._brain()\n"
            f"brain.time.sleep = lambda _s: None\n"
            f"brain.universe = lambda: {{str(r['stock_id']): r['stock_name'] for r in brain.fm('TaiwanStockInfo')}}\n"
            f"wgo.main(sys.argv[1:])\n",
            encoding='utf-8',
        )
        env_file = self.tmp_dir / 'finmind-503.env'
        env_file.write_text(f'FINMIND_TOKEN="{FAKE_TOKEN}"\n', encoding='utf-8')
        env_file.chmod(0o600)
        reg = self.tmp_dir / 'reg-503.json'
        reg.write_text(json.dumps({'episodes': {
            'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}
        }}, ensure_ascii=False), encoding='utf-8')
        alert_log = self.tmp_dir / 'alerts-503.jsonl'
        r = subprocess.run(
            [
                sys.executable, '-I', str(WEEKLY_GROUPS), 'list',
                '--brain-script', str(harness),
                '--groups-dir', str(self.tmp_dir / 'groups-503'),
                '--finmind-env-file', str(env_file),
                '--registry', str(reg),
                '--inbox-folder', ALT_INBOX_ID,
                '--official-base', base_url,
                '--finmind-base', f'{base_url}/api/v4/data',
                '--alert-log', str(alert_log),
                '--day', DAY, '--now', f'{DAY}T18:45:00+08:00',
                '--clock-step-sec', '600', '--retry-interval-sec', '0',
            ],
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(r.returncode, 1)
        alerts = [json.loads(l) for l in alert_log.read_text(encoding='utf-8').splitlines() if l.strip()]
        self.assertEqual(len(alerts), 1)
        self.assertTrue(alerts[0]['title'].startswith('【測試】'), alerts[0])
        self.assertIn('FinMind 暫時抓不到', alerts[0]['body'])
        self.assertIn('缺參考價剔除 1 檔', alerts[0]['body'])
        self.assertNotIn('人工補跑', alerts[0]['body'])
        self.assertNotIn(twse_codes[0], alerts[0]['body'])

    def test_missing_ref_resets_between_rounds(self):
        wg = load_module('wg_reset_mod', WEEKLY_GROUPS)
        env_file = self.tmp_dir / 'finmind-reset.env'
        env_file.write_text(f'FINMIND_TOKEN="{FAKE_TOKEN}"\n', encoding='utf-8')
        env_file.chmod(0o600)
        reg = self.tmp_dir / 'reg-reset.json'
        reg.write_text(json.dumps({'episodes': {
            'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}
        }}, ensure_ascii=False), encoding='utf-8')
        alert_log = self.tmp_dir / 'alerts-reset.jsonl'
        args = wg.build_parser().parse_args([
            'list', '--groups-dir', str(self.tmp_dir / 'groups-reset'),
            '--finmind-env-file', str(env_file), '--registry', str(reg),
            '--inbox-folder', ALT_INBOX_ID, '--alert-log', str(alert_log),
            '--day', DAY, '--now', f'{DAY}T18:35:00+08:00',
            '--clock-step-sec', '600', '--retry-interval-sec', '0',
        ])
        calls = [0]
        def fake_run(cmd, **kw):
            calls[0] += 1
            if 'groups' in cmd and calls[0] == 1:
                raise subprocess.TimeoutExpired(cmd, 1, stderr='官方除權息：1 檔沒有參考價\n')
            if 'groups' in cmd:
                out_dir = Path(cmd[cmd.index('--out') + 1])
                obj = {
                    'version': '2026-12-31.1', 'ep': 'EP86', '基準日': DAY, '上週收盤': PREV_DAY,
                    '大盤這週': 1.0, '產生時間': f'{DAY}T18:45:00+08:00',
                    '新名單': {'會動': [], '偏強': [], '偏弱': []},
                    '舊四格': {'偷偷埋伏（只過籌碼條件）': [], '追高別上': [], '流出要避': [], '看戲別當佈局': []},
                    '法人算到': PREV_DAY, '候選備用': {'會動': [], '偏強': [], '偏弱': []},
                    '對答案用': {'可比族群': {}}, 'sha': '',
                }
                obj['sha'] = hashlib.sha256(json.dumps(obj, ensure_ascii=False, sort_keys=True).encode('utf-8')).hexdigest()
                (out_dir / f'族群名單-EP86-{DAY}.json').write_text(json.dumps(obj, ensure_ascii=False), encoding='utf-8')
                (out_dir / f'族群名單-EP86-{DAY}.md').write_text(f"# EP86\n指紋 {obj['sha'][:12]}\n", encoding='utf-8')
                return subprocess.CompletedProcess(cmd, 0, '', '')
            manifest = json.loads(Path(cmd[cmd.index('--manifest') + 1]).read_text(encoding='utf-8'))
            Path(cmd[cmd.index('--receipt') + 1]).write_text(json.dumps({
                'status': 'DONE',
                'files': [{'relative_path': f['relative_path'], 'parent_id': manifest['allowed_root'],
                           'readback_sha256': f['sha256'], 'operation': 'CREATED'} for f in manifest['files']],
            }), encoding='utf-8')
            return subprocess.CompletedProcess(cmd, 0, '', '')
        import io
        from contextlib import redirect_stdout
        buf = io.StringIO()
        with mock.patch.object(wg.subprocess, 'run', side_effect=fake_run), redirect_stdout(buf):
            rc = wg.cmd_list(args, wg.Clock(args.now), dt.date.fromisoformat(DAY))
        self.assertEqual(rc, 0)
        self.assertIn('result=DONE', buf.getvalue())
        self.assertNotIn('missing_ref=', buf.getvalue())
        self.assertFalse(alert_log.exists())

    def test_upload_retry_after_generate_sends_exactly_one_exclusion_alert(self):
        wg = load_module('wg_retry_alert_mod', WEEKLY_GROUPS)
        env_file = self.tmp_dir / 'finmind-retry-alert.env'
        env_file.write_text(f'FINMIND_TOKEN="{FAKE_TOKEN}"\n', encoding='utf-8')
        env_file.chmod(0o600)
        reg = self.tmp_dir / 'reg-retry-alert.json'
        reg.write_text(json.dumps({'episodes': {
            'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}
        }}, ensure_ascii=False), encoding='utf-8')

        for label, fail_first in (('retry_after_fail', True), ('first_attempt_ok', False)):
            with self.subTest(case=label):
                alert_log = self.tmp_dir / f'alerts-{label}.jsonl'
                args = wg.build_parser().parse_args([
                    'list', '--groups-dir', str(self.tmp_dir / f'groups-{label}'),
                    '--finmind-env-file', str(env_file), '--registry', str(reg),
                    '--inbox-folder', ALT_INBOX_ID, '--alert-log', str(alert_log),
                    '--day', DAY, '--now', f'{DAY}T18:35:00+08:00',
                    '--clock-step-sec', '600', '--retry-interval-sec', '0',
                ])
                counts = {'brain': 0, 'upload': 0}

                def fake_run(cmd, **kw):
                    counts['brain'] += 1
                    out_dir = Path(cmd[cmd.index('--out') + 1])
                    obj = {
                        'version': '2026-12-31.1', 'ep': 'EP86', '基準日': DAY, '上週收盤': PREV_DAY,
                        '大盤這週': 1.0, '產生時間': f'{DAY}T18:35:00+08:00',
                        '新名單': {'會動': [], '偏強': [], '偏弱': []},
                        '舊四格': {'偷偷埋伏（只過籌碼條件）': [], '追高別上': [], '流出要避': [], '看戲別當佈局': []},
                        '法人算到': PREV_DAY, '候選備用': {'會動': [], '偏強': [], '偏弱': []},
                        '對答案用': {'可比族群': {}}, 'sha': '',
                    }
                    obj['sha'] = hashlib.sha256(
                        json.dumps(obj, ensure_ascii=False, sort_keys=True).encode('utf-8')
                    ).hexdigest()
                    (out_dir / f'族群名單-EP86-{DAY}.json').write_text(json.dumps(obj, ensure_ascii=False), encoding='utf-8')
                    (out_dir / f'族群名單-EP86-{DAY}.md').write_text(f"# EP86\n指紋 {obj['sha'][:12]}\n", encoding='utf-8')
                    return subprocess.CompletedProcess(cmd, 0, '', '官方除權息：1 檔沒有參考價\n')

                def fake_upload(*_a, **_kw):
                    counts['upload'] += 1
                    if fail_first and counts['upload'] == 1:
                        raise wg.SafeError('DRIVE_READ_FAILED', 'Drive 暫時無法連線（DRIVE_READ_FAILED）', retryable=True)
                    return ['CREATED', 'CREATED']

                with mock.patch.object(wg.subprocess, 'run', side_effect=fake_run), \
                        mock.patch.object(wg, 'upload_groups_pair', side_effect=fake_upload):
                    rc = wg.cmd_list(args, wg.Clock(args.now), dt.date.fromisoformat(DAY))
                self.assertEqual(rc, 0)
                self.assertEqual(counts['brain'], 1)
                self.assertEqual(counts['upload'], 2 if fail_first else 1)
                alerts = [json.loads(l) for l in alert_log.read_text(encoding='utf-8').splitlines() if l.strip()]
                self.assertEqual(len(alerts), 1, alerts)
                self.assertIn('已產出，缺參考價剔除 1 檔', alerts[0]['body'])
                self.assertNotIn('並上傳', alerts[0]['body'])

    def test_real_official_subproc_killed_in_brain_groups_preserves_missing_ref(self):
        wg = load_module('wg_extract_last_mod', WEEKLY_GROUPS)
        self.assertEqual(wg._extract_missing_ref('官方除權息：1 檔沒有參考價\n官方除權息：3 檔沒有參考價\n'), 3)

        twse_codes, tpex_codes = make_300_codes()
        all_codes = twse_codes + tpex_codes
        p_raw = {c: 100.0 for c in all_codes}
        d_close = {c: 102.0 for c in all_codes}
        d_money = {c: 100_000_000.0 for c in all_codes}
        twse_p_rows = [(c, f'假上市{c[-2:]}', '100.00', '100,000,000', '<p> </p>') for c in twse_codes]
        twse_d_rows = [(c, f'假上市{c[-2:]}', '102.00', '100,000,000', '<p style= color:red>+</p>') for c in twse_codes]
        # Code 0: official unresolved X (count -> 1 in official_day)
        twse_d_rows[0] = (twse_codes[0], '假上市00', '99.00', '100,000,000', '<p>X</p>')
        tpex_p_rows = [(c, f'假上櫃{c[-2:]}', '100.00', '0.00', '100,000,000', '100.00') for c in tpex_codes]
        tpex_d_rows = [(c, f'假上櫃{c[-2:]}', '102.00', '+2.00', '100,000,000', '102.00') for c in tpex_codes]
        fm_fn, _ = build_synthetic_finmind_data(
            twse_codes=twse_codes, tpex_codes=tpex_codes,
            p_raw_map=p_raw, d_close_map=d_close, d_money_map=d_money,
            exdiv_f_map={}, fm_p_mode='unadjusted',
        )

        # Code 1: missing from FinMind prev_day (count -> 2 in _get_scales)
        def fm_missing_p(ds, q):
            rows = fm_fn(ds, **q)
            if ds == 'TaiwanStockPriceAdj' and q.get('start_date') == '2026-12-30':
                return [r for r in rows if r.get('stock_id') != twse_codes[1]]
            return rows

        def official_handler(path, query):
            ymd = query.get('date', '')
            if 'MI_INDEX' in path:
                return make_twse_mi('2026-12-30', twse_p_rows, tr_close='25100.00') if ymd == '20261230' \
                    else make_twse_mi(DAY, twse_d_rows, tr_close='25500.00')
            if 'dailyQuotes' in path:
                return make_tpex_quotes('2026-12-30', tpex_p_rows) if ymd == '2026/12/30' \
                    else make_tpex_quotes(DAY, tpex_d_rows)
            if 'TWT49U' in path:
                return make_twt49u(DAY, [])
            return None

        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), FakeServerHandler)
        server.drive = FakeDriveState(ALT_INBOX_ID)
        server.fm_handler = fm_missing_p
        server.official_handler = official_handler
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(lambda: (server.shutdown(), server.server_close(), thread.join(timeout=2)))
        base_url = f'http://127.0.0.1:{server.server_address[1]}'

        harness = self.tmp_dir / 'run_official_kill_in_groups.py'
        harness.write_text(
            f"import importlib.util, re, sys, time\n"
            f"spec = importlib.util.spec_from_file_location('wgo', {str(OFFICIAL_SCRIPT)!r})\n"
            f"wgo = importlib.util.module_from_spec(spec)\n"
            f"spec.loader.exec_module(wgo)\n"
            f"wgo._is_four_digit_code = lambda c: bool(re.fullmatch(r'999\\d{{3}}', c))\n"
            f"brain = wgo._brain()\n"
            f"brain.groups = lambda _args: time.sleep(5)\n"
            f"wgo.main(sys.argv[1:])\n",
            encoding='utf-8',
        )
        env_file = self.tmp_dir / 'finmind-kill.env'
        env_file.write_text(f'FINMIND_TOKEN="{FAKE_TOKEN}"\n', encoding='utf-8')
        env_file.chmod(0o600)
        reg = self.tmp_dir / 'reg-kill.json'
        reg.write_text(json.dumps({'episodes': {
            'ep86': {'episode': 86, 'air_date': '2027-01-01', 'slot_type': 'fri', 'status': 'in_production'}
        }}, ensure_ascii=False), encoding='utf-8')
        alert_log = self.tmp_dir / 'alerts-kill.jsonl'
        args = wg.build_parser().parse_args([
            'list',
            '--brain-script', str(harness),
            '--groups-dir', str(self.tmp_dir / 'groups-kill'),
            '--finmind-env-file', str(env_file),
            '--registry', str(reg),
            '--inbox-folder', ALT_INBOX_ID,
            '--official-base', base_url,
            '--finmind-base', f'{base_url}/api/v4/data',
            '--alert-log', str(alert_log),
            '--day', DAY, '--now', f'{DAY}T18:45:00+08:00',
        ])
        with mock.patch.object(wg, '_subproc_timeout', return_value=1.5):
            rc = wg.cmd_list(args, wg.Clock(args.now), dt.date.fromisoformat(DAY))
        self.assertEqual(rc, 1)
        alerts = [json.loads(l) for l in alert_log.read_text(encoding='utf-8').splitlines() if l.strip()]
        self.assertEqual(len(alerts), 1, alerts)
        self.assertIn('子程式逾時', alerts[0]['body'])
        self.assertIn('缺參考價剔除 2 檔', alerts[0]['body'])
        self.assertNotIn(twse_codes[0], alerts[0]['body'])
        self.assertNotIn(twse_codes[1], alerts[0]['body'])

    def test_no_undefined_globals_static_check(self):
        src = OFFICIAL_SCRIPT.read_text(encoding='utf-8')
        top = symtable.symtable(src, str(OFFICIAL_SCRIPT), 'exec')
        defined = {
            s.get_name() for s in top.get_symbols()
            if s.is_assigned() or s.is_imported() or s.is_namespace()
        } | set(dir(builtins)) | {'__file__', '__name__'}
        missing = set()

        def walk(table):
            for s in table.get_symbols():
                if s.is_referenced() and (s.is_global() or (table is top and not s.is_local())):
                    if s.get_name() not in defined:
                        missing.add((table.get_name(), s.get_name()))
            for child in table.get_children():
                walk(child)

        walk(top)
        self.assertEqual(missing, set(), f'Undefined globals: {sorted(missing)}')


if __name__ == '__main__':
    unittest.main()
