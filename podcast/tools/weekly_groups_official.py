#!/usr/bin/env python3
"""Fetch official TWSE/TPEx closing data for weekly sector groups (stdlib only).

Wraps frozen strategy-brain/jcv_brain.py `groups` by replacing only `fm()`'s
day-D market data and adjusting historical `TaiwanStockPriceAdj` closes so the
result is identical regardless of whether FinMind has back-adjusted ex-div/ex-right.
"""
import sys
sys.dont_write_bytecode = True

import argparse
import importlib.util
import json
import math
from pathlib import Path
import re
import threading
import urllib.parse

TOOLS_DIR = Path(__file__).resolve().parent
FOUR_DIGIT_CODE_RE = re.compile(json.loads((TOOLS_DIR.parent / 'data' / 'ordinary-share-rule.json').read_text(encoding='utf-8'))['conditions']['code_pattern'])
LOOPBACK_HOSTS = frozenset({'127.0.0.1', 'localhost', '::1'})
TWSE_NO_DATA_STATUS = '很抱歉，沒有符合條件的資料!'
NO_TRADE_MARKERS = frozenset({'', '--', '---'})
_MODS = {}


class NotReady(RuntimeError):
    """Official day data is incomplete or not yet published."""


def _load(key, rel):
    if key not in _MODS:
        spec = importlib.util.spec_from_file_location(key, str(TOOLS_DIR / rel))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        _MODS[key] = mod
    return _MODS[key]


def _ambush():
    return _load('wgo_ambush', 'build-ambush-data.py')


def _brain():
    return _load('wgo_brain', 'strategy-brain/jcv_brain.py')


def _is_four_digit_code(code):
    return bool(FOUR_DIGIT_CODE_RE.fullmatch(code))


def _norm_field(name):
    return re.sub(r'\s+', '', str(name or ''))


def _strip_html(val):
    return re.sub(r'<[^>]*>|&nbsp;', '', str(val or '')).strip()


def _parse_float(val, ambush):
    d = ambush.dec(val)
    return float(d) if d is not None else None


def _parse_positive_float(val, ambush):
    v = _parse_float(val, ambush)
    return v if v is not None and v > 0 else None


def _safe_pos_float(val):
    if isinstance(val, bool) or val is None:
        return None
    try:
        v = float(val)
    except (TypeError, ValueError):
        return None
    return v if math.isfinite(v) and v > 0 else None


def _validate_loopback_base(base, flag_name):
    parsed_base = urllib.parse.urlsplit(base)
    if parsed_base.scheme != 'http' or parsed_base.hostname not in LOOPBACK_HOSTS or parsed_base.username:
        raise ValueError(f'{flag_name} 僅允許本機 http://127.0.0.1、localhost 或 [::1]')
    return parsed_base


def _rewrite_loopback_url(url, base):
    parsed_base = _validate_loopback_base(base, '--official-base')
    parsed = urllib.parse.urlsplit(url)
    return urllib.parse.urlunsplit((
        parsed_base.scheme,
        parsed_base.netloc,
        parsed.path,
        parsed.query,
        '',
    ))


def _fetch_json(url, official_base=None):
    target = _rewrite_loopback_url(url, official_base) if official_base else url
    raw = _ambush().default_fetcher(target, timeout=30.0)
    return json.loads(raw.decode('utf-8'))


def _safe_get(get_json, url, label):
    try:
        obj = get_json(url)
    except NotReady:
        raise
    except Exception as err:
        reason = type(err).__name__
        try:
            if _load('wgo_pin', 'lib/pinned_python.py').certificate_verification_failed(err):
                reason = 'CERTIFICATE_VERIFY_FAILED'
        except Exception:
            pass  # Keep the original failure when certificate diagnostics are unavailable.
        raise NotReady(f'{label} 全市場股價還沒齊（{reason}）') from None
    if not isinstance(obj, dict):
        raise NotReady(f'{label} 全市場股價還沒齊（格式不符）')
    return obj


def _col_index(norm_fields, *candidates, label=''):
    for cand in candidates:
        key = _norm_field(cand)
        if key in norm_fields:
            return norm_fields.index(key)
    raise NotReady(f'{label} 全市場股價還沒齊（缺少欄位）')


def _check_stat_ok(body, label):
    stat = str(body.get('stat') or '').strip().lower()
    if stat and stat != 'ok':
        raise NotReady(f'{label} 全市場股價還沒齊（尚未公布）')


def _check_no_trade_close(code, raw_close, label):
    if isinstance(raw_close, str) and raw_close.strip() in NO_TRADE_MARKERS:
        return
    raise NotReady(f'{label} 全市場股價還沒齊（收盤價無法解析：{code}={raw_close!r}）')


def _parse_money_strict(val, ambush, label):
    money = _parse_float(val, ambush)
    if money is None or money < 0:
        raise NotReady(f'{label} 全市場股價還沒齊（成交金額無法解析）')
    return money


def _parse_twse_day(body, expected_day, ambush, *, need_tr=False):
    label = f'上市 {expected_day}'
    _check_stat_ok(body, label)
    try:
        raw = json.dumps(body, ensure_ascii=False).encode('utf-8')
        parsed = ambush._parse_twse_mi_index(raw, expected_day)
        tbl = ambush._find_twse_mi_index_table(body)
    except (ValueError, KeyError, IndexError, TypeError, AttributeError) as err:
        raise NotReady(f'{label} 全市場股價還沒齊（{err}）') from None
    if not isinstance(tbl.get('fields'), list) or not isinstance(tbl.get('data'), list):
        raise NotReady(f'{label} 全市場股價還沒齊（格式不符）')
    closes = {
        c: float(cl)
        for c, (_, cl, _) in parsed.items()
        if _is_four_digit_code(c) and cl is not None and cl > 0
    }
    if not closes:
        raise NotReady(f'{label} 全市場股價還沒齊（無有效股價）')

    nf = [_norm_field(f) for f in tbl['fields']]
    i_code = _col_index(nf, '證券代號', label=label)
    i_close = _col_index(nf, '收盤價', label=label)
    i_money = _col_index(nf, '成交金額', label=label)
    i_sign = _col_index(nf, '漲跌(+/-)', label=label) if need_tr else (nf.index('漲跌(+/-)') if '漲跌(+/-)' in nf else None)
    need_len = max(idx for idx in (i_code, i_close, i_money, i_sign) if idx is not None)
    moneys, x_codes = {}, set()
    for row in tbl['data']:
        if not isinstance(row, list) or len(row) <= need_len:
            continue
        code = str(row[i_code] or '').strip()
        if not _is_four_digit_code(code):
            continue
        if code not in closes:
            _check_no_trade_close(code, row[i_close], label)
            continue
        moneys[code] = _parse_money_strict(row[i_money], ambush, label)
        if i_sign is not None and 'X' in _strip_html(row[i_sign]):
            x_codes.add(code)
    if len(moneys) != len(closes):
        raise NotReady(f'{label} 全市場股價還沒齊（缺少成交金額）')
    quotes = {c: (closes[c], moneys[c]) for c in closes}

    taiex_tr = None
    if need_tr:
        found_tr_table = False
        for t_obj in body.get('tables') or []:
            if not isinstance(t_obj, dict) or not isinstance(t_obj.get('fields'), list) or not isinstance(t_obj.get('data'), list):
                continue
            tf = [_norm_field(f) for f in t_obj['fields']]
            if '報酬指數' not in tf or '收盤指數' not in tf:
                continue
            found_tr_table = True
            i_name = tf.index('報酬指數')
            i_val = tf.index('收盤指數')
            for row in t_obj['data']:
                if isinstance(row, list) and len(row) > max(i_name, i_val) and str(row[i_name] or '').strip() == '發行量加權股價報酬指數':
                    taiex_tr = _parse_positive_float(row[i_val], ambush)
                    break
            if taiex_tr is not None:
                break
        if not found_tr_table:
            raise NotReady(f'{expected_day} 沒有大盤資料（找不到報酬指數表）')
        if taiex_tr is None:
            raise NotReady(f'{expected_day} 沒有大盤資料（缺少發行量加權股價報酬指數）')
    return quotes, x_codes, taiex_tr


def _parse_tpex_day(body, expected_day, ambush, *, need_next_ref=False):
    label = f'上櫃 {expected_day}'
    _check_stat_ok(body, label)
    try:
        raw = json.dumps(body, ensure_ascii=False).encode('utf-8')
        parsed = ambush._parse_tpex_quotes(raw, expected_day)
        tbl = ambush._find_tpex_quotes_table(body)
    except (ValueError, KeyError, IndexError, TypeError, AttributeError) as err:
        raise NotReady(f'{label} 全市場股價還沒齊（{err}）') from None
    if not isinstance(tbl.get('fields'), list) or not isinstance(tbl.get('data'), list):
        raise NotReady(f'{label} 全市場股價還沒齊（格式不符）')
    closes = {
        c: float(cl)
        for c, (_, cl, _) in parsed.items()
        if _is_four_digit_code(c) and cl is not None and cl > 0
    }
    if not closes:
        raise NotReady(f'{label} 全市場股價還沒齊（無有效股價）')

    nf = [_norm_field(f) for f in tbl['fields']]
    i_code = _col_index(nf, '代號', '股票代號', label=label)
    i_close = _col_index(nf, '收盤', '收盤價', label=label)
    i_money = _col_index(nf, '成交金額(元)', '成交金額', label=label)
    i_chg = _col_index(nf, '漲跌', label=label) if not need_next_ref else (nf.index('漲跌') if '漲跌' in nf else None)
    i_next_ref = _col_index(nf, '次日參考價', label=label) if need_next_ref else (nf.index('次日參考價') if '次日參考價' in nf else None)
    need_len = max(idx for idx in (i_code, i_close, i_money, i_chg, i_next_ref) if idx is not None)
    moneys, next_refs, ex_codes = {}, {}, set()
    for row in tbl['data']:
        if not isinstance(row, list) or len(row) <= need_len:
            continue
        code = str(row[i_code] or '').strip()
        if not _is_four_digit_code(code):
            continue
        if i_chg is not None and '除' in _strip_html(row[i_chg]):
            ex_codes.add(code)
        if code not in closes:
            _check_no_trade_close(code, row[i_close], label)
            continue
        moneys[code] = _parse_money_strict(row[i_money], ambush, label)
        if i_next_ref is not None:
            nref = _parse_positive_float(row[i_next_ref], ambush)
            if nref is not None:
                next_refs[code] = nref
    if len(moneys) != len(closes):
        raise NotReady(f'{label} 全市場股價還沒齊（缺少成交金額）')
    quotes = {c: (closes[c], moneys[c]) for c in closes}
    return quotes, next_refs, ex_codes


# 選股料換成正式根那份之後改叫它（與正式根 JP-103 後的 TWT49U 規則一致）。
def _parse_twt49u_day(body, day, ambush):
    label = f'TWT49U {day}'
    exp_ymd = day.replace('-', '')
    params = body.get('params') if isinstance(body.get('params'), dict) else {}
    got_s = re.sub(r'\D', '', str(body.get('strDate') or body.get('startDate') or params.get('strDate') or params.get('startDate') or ''))
    got_e = re.sub(r'\D', '', str(body.get('endDate') or params.get('endDate') or ''))
    stat = str(body.get('stat') or '').strip()
    no_data = stat == TWSE_NO_DATA_STATUS
    if no_data:
        if body.get('data', []) != []:
            raise NotReady(f'{label} 全市場股價還沒齊（無資料狀態含資料列）')
        missing_range = not any(k in src for src in (body, params) for k in ('strDate', 'startDate', 'endDate'))
        if not missing_range and (got_s != exp_ymd or got_e != exp_ymd):
            raise NotReady(f'{label} 全市場股價還沒齊（日期範圍不符）')
        return {}
    if stat.upper() != 'OK':
        raise NotReady(f'{label} 全市場股價還沒齊（尚未公布）')
    if got_s != exp_ymd or got_e != exp_ymd:
        raise NotReady(f'{label} 全市場股價還沒齊（缺少或錯誤日期範圍）')
    data = body.get('data')
    fields = body.get('fields')
    if not isinstance(fields, list) or not isinstance(data, list):
        raise NotReady(f'{label} 全市場股價還沒齊（缺欄位或資料）')
    nf = [_norm_field(f) for f in fields]
    if nf[:2] != ['資料日期', '股票代號']:
        raise NotReady(f'{label} 全市場股價還沒齊（欄位開頭不符）')
    i_date, i_code = 0, 1
    i_before = _col_index(nf, '除權息前收盤價', label=label)
    i_ref = _col_index(nf, '除權息參考價', label=label)
    events = {}
    for row in data:
        if not isinstance(row, list) or len(row) <= max(i_date, i_code):
            raise NotReady(f'{label} 全市場股價還沒齊（資料列格式不符）')
        ev_day = ambush.parse_roc_date(row[i_date])
        if ev_day != day:
            raise NotReady(f'{label} 全市場股價還沒齊（資料列日期不符：{row[i_date]!r}）')
        code = str(row[i_code] or '').strip()
        if not _is_four_digit_code(code):
            continue
        before = _parse_positive_float(row[i_before], ambush) if len(row) > i_before else None
        ref = _parse_positive_float(row[i_ref], ambush) if len(row) > i_ref else None
        events[code] = (before, ref) if (before is not None and ref is not None) else None
    return events


def _apply_exclusions(excluded, missing_ref_codes, codes, *, day, final_round, waitable=True):
    hits = sorted(set(codes))
    if not hits:
        return
    if waitable and not final_round:
        raise NotReady(f'{day} 全市場股價還沒齊（除權息參考價缺 {len(hits)} 檔）')
    excluded.update(hits)
    missing_ref_codes.update(hits)


def official_day(day, prev_day, get_json, *, final_round=False):
    """Fetch and validate TWSE/TPEx closing data and ex-div factors for `day`."""
    ambush = _ambush()
    d_ymd, d_slash = day.replace('-', ''), day.replace('-', '/')
    p_ymd, p_slash = prev_day.replace('-', ''), prev_day.replace('-', '/')

    twse_d_body = _safe_get(get_json, ambush.TWSE_MI_INDEX.format(ymd=d_ymd), f'上市 {day}')
    tpex_d_body = _safe_get(get_json, ambush.TPEX_QUOTES.format(y_m_d=d_slash), f'上櫃 {day}')
    twse_d, x_codes, taiex_tr = _parse_twse_day(twse_d_body, day, ambush, need_tr=True)
    tpex_d, _, tpex_ex_d = _parse_tpex_day(tpex_d_body, day, ambush, need_next_ref=False)

    twse_p_body = _safe_get(get_json, ambush.TWSE_MI_INDEX.format(ymd=p_ymd), f'上市 {prev_day}')
    tpex_p_body = _safe_get(get_json, ambush.TPEX_QUOTES.format(y_m_d=p_slash), f'上櫃 {prev_day}')
    twse_p, _, _ = _parse_twse_day(twse_p_body, prev_day, ambush, need_tr=False)
    tpex_p, tpex_p_refs, _ = _parse_tpex_day(tpex_p_body, prev_day, ambush, need_next_ref=True)

    if len(twse_d) * 100 < len(twse_p) * 95 or len(tpex_d) * 100 < len(tpex_p) * 95:
        raise NotReady(f'{day} 全市場股價還沒齊（檔數不足前一日 95%）')

    twt49u_body = _safe_get(get_json, ambush.TWSE_EX_DONE.format(s=d_ymd, e=d_ymd), f'TWT49U {day}')
    twt49u = _parse_twt49u_day(twt49u_body, day, ambush)

    excluded = set()
    missing_ref_codes = set()
    missing_x = {c for c in x_codes if c not in twt49u and c in twse_p and c in twse_d}
    missing_twt49u = {c for c, pair in twt49u.items() if pair is None and c in twse_d}
    missing_tpex_ref = {c for c in tpex_ex_d if c in tpex_p and c in tpex_d and c not in tpex_p_refs}
    _apply_exclusions(
        excluded,
        missing_ref_codes,
        missing_x | missing_twt49u | missing_tpex_ref,
        day=day,
        final_round=final_round,
        waitable=True,
    )

    no_trade_exdiv = (
        {c for c, pair in twt49u.items() if pair is not None and c not in twse_p and c in twse_d}
        | {c for c in tpex_ex_d if c not in tpex_p and c in tpex_d}
    )
    _apply_exclusions(
        excluded,
        missing_ref_codes,
        no_trade_exdiv,
        day=day,
        final_round=final_round,
        waitable=False,
    )

    factors = {}
    for code, pair in twt49u.items():
        if pair is None or code not in twse_p:
            continue
        before, ref = pair
        factors[code] = ref / before

    for code, (p_close, _) in tpex_p.items():
        if code in tpex_p_refs:
            factors[code] = tpex_p_refs[code] / p_close

    p_raw = {c: v[0] for c, v in twse_p.items()}
    p_raw.update({c: v[0] for c, v in tpex_p.items()})
    d_close, d_money = {}, {}
    for src in (twse_d, tpex_d):
        for code, (close, money) in src.items():
            if code in excluded:
                continue
            d_close[code] = close
            d_money[code] = money

    return {
        'day': day,
        'prev_day': prev_day,
        'taiex_tr': taiex_tr,
        'd_close': d_close,
        'd_money': d_money,
        'p_raw': p_raw,
        'factors': factors,
        'excluded': excluded,
        'missing_ref_codes': missing_ref_codes,
        'missing_ref_count': len(missing_ref_codes),
    }


def patch_fm(fm, day, prev_day, official, *, final_round=False):
    """Return a wrapped `fm` that serves official day-D data and re-scaled history."""
    taiex_tr = official['taiex_tr']
    d_close = official['d_close']
    d_money = official['d_money']
    p_raw = official['p_raw']
    factors = official['factors']
    excluded = official['excluded']

    lock = threading.Lock()
    state = {
        'scales': None,
        'error': None,
        'excluded': set(excluded),
        'missing_ref_codes': set(official.get('missing_ref_codes', excluded)),
        'p_rows': None,
    }

    def _get_scales():
        if state['error'] is not None:
            raise state['error']
        if state['scales'] is not None:
            return state['scales']
        with lock:
            if state['error'] is not None:
                raise state['error']
            if state['scales'] is None:
                try:
                    p_rows = fm('TaiwanStockPriceAdj', start_date=prev_day)
                    state['p_rows'] = p_rows
                    scales = {}
                    for row in p_rows:
                        code = str(row.get('stock_id') or '')
                        fm_p = _safe_pos_float(row.get('close'))
                        if code in p_raw and fm_p is not None:
                            f = factors.get(code, 1.0)
                            scales[code] = (p_raw[code] * f) / fm_p
                    missing_fm_p = [
                        code for code in d_close
                        if code in p_raw and code not in scales
                    ]
                    prev_count = len(state['missing_ref_codes'])
                    _apply_exclusions(
                        state['excluded'],
                        state['missing_ref_codes'],
                        missing_fm_p,
                        day=day,
                        final_round=final_round,
                        waitable=True,
                    )
                    official['excluded'] = set(state['excluded'])
                    official['missing_ref_codes'] = set(state['missing_ref_codes'])
                    official['missing_ref_count'] = len(state['missing_ref_codes'])
                    if official['missing_ref_count'] > prev_count:
                        print(f"官方除權息：{official['missing_ref_count']} 檔沒有參考價", file=sys.stderr, flush=True)
                    state['scales'] = scales
                except Exception as err:
                    state['error'] = err
                    raise
        return state['scales']

    def _day_rows():
        _get_scales()
        excl = state['excluded']
        return [
            {'stock_id': code, 'date': day, 'close': close, 'Trading_money': d_money[code]}
            for code, close in d_close.items()
            if code not in excl
        ]

    def fm2(dataset, **params):
        if dataset == 'TaiwanStockTotalReturnIndex':
            rows = [dict(r) for r in fm(dataset, **params) if r.get('date') != day]
            end_date = params.get('end_date')
            if end_date is None or end_date >= day:
                rows.append({'date': day, 'price': taiex_tr})
                rows.sort(key=lambda r: r.get('date', ''))
            return rows
        if dataset == 'TaiwanStockPriceAdj':
            sd = params.get('start_date')
            if sd == day:
                return _day_rows()
            if sd is not None and sd < day:
                scales = _get_scales()
                if sd == prev_day and params.get('end_date') is None and params.get('data_id') is None:
                    rows = state['p_rows']
                else:
                    rows = fm(dataset, **params)
                excl, out = state['excluded'], []
                for row in rows:
                    code = str(row.get('stock_id') or '')
                    if sd == prev_day and code in excl:
                        continue
                    copied = dict(row)
                    scale, raw_cl = scales.get(code), _safe_pos_float(copied.get('close'))
                    if scale is not None and raw_cl is not None:
                        copied['close'] = raw_cl * scale
                    out.append(copied)
                return out
            return fm(dataset, **params)
        if dataset == 'TaiwanStockPrice' and params.get('start_date') == day:
            return _day_rows()
        return fm(dataset, **params)

    return fm2


def main(argv=None):
    parser = argparse.ArgumentParser(description='每週族群名單（收盤改問證交所／櫃買官方）')
    sub = parser.add_subparsers(dest='cmd', required=True)
    g = sub.add_parser('groups')
    g.add_argument('--day', required=True)
    g.add_argument('--ep', required=True)
    g.add_argument('--out', default='out')
    g.add_argument('--official-base', default=None)
    g.add_argument('--finmind-base', default=None, help=argparse.SUPPRESS)
    g.add_argument('--final-round', action='store_true')
    args = parser.parse_args(argv)

    brain = _brain()
    if args.finmind_base:
        _validate_loopback_base(args.finmind_base, '--finmind-base')
        brain.URL = args.finmind_base
    raw_fm = brain.fm
    tr_key = (brain.back(args.day, 400), args.day)
    tr_rows = raw_fm('TaiwanStockTotalReturnIndex', data_id='TAIEX', start_date=tr_key[0], end_date=tr_key[1])
    prior_dates = sorted(str(r['date']) for r in tr_rows if str(r.get('date') or '') < args.day)
    if not prior_dates:
        sys.exit(f'{args.day} 沒有大盤資料：找不到前一個交易日')
    prev_day = prior_dates[-1]

    fm_lock = threading.Lock()
    fm_cache = {('TaiwanStockTotalReturnIndex', tuple(sorted({'data_id': 'TAIEX', 'start_date': tr_key[0], 'end_date': tr_key[1]}.items()))): ('ok', tr_rows)}

    def cached_fm(dataset, **params):
        key = (dataset, tuple(sorted(params.items())))
        with fm_lock:
            hit = fm_cache.get(key)
        if hit is not None:
            if hit[0] == 'err':
                raise hit[1]
            return hit[1]
        try:
            res = raw_fm(dataset, **params)
        except Exception as err:
            with fm_lock:
                fm_cache[key] = ('err', err)
            raise
        with fm_lock:
            fm_cache[key] = ('ok', res)
        return res

    try:
        official = official_day(args.day, prev_day, lambda url: _fetch_json(url, args.official_base), final_round=args.final_round)
    except NotReady as err:
        sys.exit(str(err))
    if official['missing_ref_count'] > 0:
        print(f"官方除權息：{official['missing_ref_count']} 檔沒有參考價", file=sys.stderr, flush=True)

    brain.fm = patch_fm(cached_fm, args.day, prev_day, official, final_round=args.final_round)
    try:
        brain.fm('TaiwanStockPriceAdj', start_date=args.day)
        brain.groups(args)
    except NotReady as err:
        sys.exit(str(err))


if __name__ == '__main__':
    main()
