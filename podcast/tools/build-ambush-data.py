#!/usr/bin/env python3
"""自動產生「偷偷埋伏」選股料（6-選股料-*）。只整理官方公開資料，不選股、不排名、不推薦、不叫模型。"""
import argparse
import csv
import datetime as dt
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import sys
import time
import urllib.parse
import urllib.request

NO = '沒有'
TAIPEI = dt.timezone(dt.timedelta(hours=8))
UA = 'Mozilla/5.0'


def _load_shared_rules():
    path = Path(__file__).resolve().parent / 'lib' / 'shared_rules.py'
    spec = importlib.util.spec_from_file_location('shared_rules', path)
    if spec is None or spec.loader is None:
        raise RuntimeError('%s: 無法載入共用規則模組' % path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.SHARED_RULES, mod.rule


_SHARED_RULES, _rule = _load_shared_rules()
_TWSE_RULES = _SHARED_RULES['twse']
TWSE_NO_DATA_STATUS = _rule('twse.no_data_status')
ARCHIVED_2026_SHA256 = _rule('twse.archived_holidays.2026.sha256')
ARCHIVED_2027_SHA256 = _rule('twse.archived_holidays.2027.sha256')
ARCHIVED_HOLIDAYS = {
    int(yr): (
        Path(__file__).resolve().parent / _rule('twse.archived_holidays.%s.relative_path' % yr),
        _rule('twse.archived_holidays.%s.sha256' % yr),
    )
    for yr in _TWSE_RULES['archived_holidays']
}
EMERGENCY_CLOSURES_SCHEMA = 'jcv.podcast.emergency-closures.v1'
EMERGENCY_CLOSURES_PATH = Path(__file__).resolve().parent / 'lib' / 'emergency-closures.json'
ROC_YEAR_OFFSET = 1911

TWSE_HOLIDAY_OPENAPI = _rule('twse.holiday_openapi_url')
TWSE_HOLIDAY_YEAR = _rule('twse.holiday_year_url_template')
TWSE_HOLIDAY_YEARS_SCHEMA = _rule('twse.holiday_years_schema')
TWSE_HOLIDAY_TRADING_RE = re.compile(_rule('twse.holiday_trading_name_pattern'))
TWSE_HOLIDAY_CLOSED_RE = re.compile(_rule('twse.holiday_closed_text_pattern'))
AMBUSH_DATA_SCHEMA = _rule('versions.ambush_data')
TWSE_MI_INDEX = 'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?response=json&date={ymd}&type=ALLBUT0999'
TPEX_QUOTES = 'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?response=json&date={y_m_d}'
TWSE_T86 = 'https://www.twse.com.tw/rwd/zh/fund/T86?response=json&date={ymd}&selectType=ALLBUT0999'
TPEX_INSTI = 'https://www.tpex.org.tw/www/zh-tw/insti/dailyTrade?type=Daily&sect=EW&date={y_m_d}&response=json'
TWSE_ROSTER = 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L'
TPEX_ROSTER = 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O'
TWSE_REV = 'https://openapi.twse.com.tw/v1/opendata/t187ap05_L'
TPEX_REV = 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap05_O'
TWSE_EX_DONE = 'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?response=json&startDate={s}&endDate={e}'
TWSE_EX_NEXT = 'https://www.twse.com.tw/rwd/zh/exRight/TWT48U?response=json'
TWSE_EX_NEXT_SRC = 'https://www.twse.com.tw/zh/announcement/ex-right/twt48u.html'
TPEX_EX = 'https://www.tpex.org.tw/openapi/v1/tpex_exright_prepost'
TWSE_MTG = 'https://openapi.twse.com.tw/v1/opendata/t187ap41_L'
TPEX_MTG = 'https://www.tpex.org.tw/openapi/v1/t187ap41_O'
TWSE_NEWS = 'https://openapi.twse.com.tw/v1/opendata/t187ap04_L'
TPEX_NEWS = 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap04_O'
TWSE_PUNISH = 'https://www.twse.com.tw/rwd/zh/announcement/punish?response=json'
TPEX_DISPOSAL = 'https://www.tpex.org.tw/openapi/v1/tpex_disposal_information'
MOPS_CONF_URL = 'https://mopsov.twse.com.tw/mops/web/ajax_t100sb02_1'
MOPS_CONF_SRC = 'https://mopsov.twse.com.tw/mops/web/t100sb02_1'
MOPS_INC_URL = 'https://mopsov.twse.com.tw/mops/web/ajax_t163sb04'
MOPS_INC_SRC = 'https://mopsov.twse.com.tw/mops/web/t163sb04'

Q_LABEL = {1: '第一季', 2: '第二季', 3: '第三季', 4: '第四季'}
CUM_LABEL = {2: '上半年', 3: '前三季', 4: '全年'}
WEEKDAY_ZH = '一二三四五六日'


def sha256_hex(raw):
    return hashlib.sha256(raw).hexdigest()


def dec(val):
    s = re.sub(r'[,\s\u3000]', '', str(val if val is not None else ''))
    if not re.fullmatch(r'[+-]?\d+(?:\.\d+)?', s):
        return None
    try:
        return Decimal(s)
    except InvalidOperation:
        return None


def fmt_dec(val, places=2):
    if val is None:
        return NO
    q = Decimal(1) if places == 0 else Decimal('1.' + '0' * places)
    return str(val.quantize(q, rounding=ROUND_HALF_UP))


def fmt_plain(val):
    if val is None:
        return NO
    s = format(val.normalize(), 'f')
    return s if s != '-0' else '0'


def fmt_price(val):
    if val is None:
        return NO
    s = format(val, 'f')
    if '.' in s:
        s = s.rstrip('0').rstrip('.')
    return s if s != '-0' else '0'


def fmt_ratio(num, den):
    if num is None or den is None or den == 0:
        return NO
    return fmt_dec(num / den * Decimal('100'), 2)


def fmt_yoy(cur, prev):
    if cur is None or prev is None or prev <= 0:
        return NO
    return fmt_dec((cur / prev - Decimal('1')) * Decimal('100'), 2)


# 埋伏選股料以這裡的未取位漲跌分組。研究稿另依版本驗算，V4 先取六位。
def weekly_price_change_and_bucket(prev_close, last_close):
    if prev_close is None or prev_close <= 0 or last_close is None or last_close <= 0:
        return NO, NO
    chg_exact = (last_close / prev_close - Decimal('1')) * Decimal('100')
    chg_str = fmt_dec(chg_exact, 2)
    if chg_exact < Decimal('-3'):
        return chg_str, '反轉'
    if chg_exact > Decimal('3'):
        return chg_str, '動能'
    return chg_str, '安靜'


def roc_to_ad(roc_year):
    return int(roc_year) + ROC_YEAR_OFFSET


def ad_to_roc(ad_year):
    return int(ad_year) - ROC_YEAR_OFFSET


def verify_insti_total(fr, tr, dl, tot, prefix, code, expected_date):
    if abs(fr + tr + dl - tot) > 1:
        raise ValueError('%s三大法人加總不合：%s %s' % (prefix, code, expected_date))


def week_complete(week_days, ok_days):
    return bool(week_days) and all(d in ok_days for d in week_days)


def in_return_window(iso_date, d0, d1):
    return bool(iso_date) and d0 < iso_date <= d1


def overlaps_window(start_iso, end_iso, window_start, window_end):
    return bool(start_iso and end_iso) and not (start_iso > window_end or end_iso < window_start)


def include_single_day_event(iso_date, code, window_set, roster):
    return bool(iso_date) and iso_date in window_set and code in roster


def format_ratio_or_zero(val):
    return fmt_plain(val) if val is not None else '0'


def format_cash_dividend(cash, ex_kind=''):
    if cash is not None:
        return fmt_plain(cash)
    kind = str(ex_kind or '')
    if '權' in kind and '息' not in kind:
        return '0'
    return '待公告'


# 埋伏選股料用這裡的整張數，掃描與飆漲前籌碼研究另留小數張，才能看出零股差異。
def shares_to_whole_lots(val):
    return int((val / Decimal('1000')).quantize(Decimal('1'), rounding=ROUND_HALF_UP))


def daily_lots(fl_src, fl_ok_days, week_days, code, idx):
    return ' '.join(
        (str(shares_to_whole_lots(fl_src[d][code][idx])) if code in fl_src[d] else '0') if d in fl_ok_days else NO
        for d in week_days
    )


def parse_roc_date(val):
    s = str(val if val is not None else '').strip()
    m = re.fullmatch(r'(\d{4})[-/](\d{2})[-/](\d{2})', s)
    if m:
        return '%s-%s-%s' % (m.group(1), m.group(2), m.group(3))
    m = re.search(r'(\d{3})(\d{2})(\d{2})', s)
    if m and not re.search(r'\d{3}\D+\d{2}\D+\d{2}', s):
        return '%04d-%s-%s' % (roc_to_ad(m.group(1)), m.group(2), m.group(3))
    m = re.search(r'(\d{2,3})\D+(\d{1,2})\D+(\d{1,2})', s)
    if m:
        return '%04d-%02d-%02d' % (roc_to_ad(m.group(1)), int(m.group(2)), int(m.group(3)))
    return None


def parse_roc_ym(val):
    s = re.sub(r'\s+', '', str(val if val is not None else ''))
    m = re.fullmatch(r'(\d{2,3})(\d{2})', s)
    if m:
        return roc_to_ad(m.group(1)), int(m.group(2))
    m = re.fullmatch(r'(\d{2,3})\D+(\d{1,2})', s)
    if m:
        return roc_to_ad(m.group(1)), int(m.group(2))
    m = re.fullmatch(r'(\d{4})\D?(\d{2})', s)
    if m:
        return int(m.group(1)), int(m.group(2))
    return None


def clean_ws(val):
    return re.sub(r'\s+', ' ', str(val if val is not None else '')).strip()


def wd_label(iso_date):
    d = dt.date.fromisoformat(iso_date)
    return '%s（%s）' % (iso_date, WEEKDAY_ZH[d.weekday()])


def wd_short(iso_date):
    d = dt.date.fromisoformat(iso_date)
    return '%d/%d（%s）' % (d.month, d.day, WEEKDAY_ZH[d.weekday()])


def fmt_day_span(days):
    if not days:
        return NO
    if len(days) == 1:
        return md_date(days[0])
    return '%s 到 %s' % (md_date(days[0]), md_date(days[-1]))


def latest_quarter_for(last_close_date):
    d = dt.date.fromisoformat(last_close_date)
    y, m, day = d.year, d.month, d.day
    if (m, day) >= (11, 15):
        return y, 3
    if (m, day) >= (8, 15):
        return y, 2
    if (m, day) >= (5, 16):
        return y, 1
    if (m, day) >= (4, 1):
        return y - 1, 4
    return y - 1, 3


def _parse_single_twse_holidays(data):
    """解析單年 TWSE 休市表（OpenAPI 陣列或年度物件），回傳 (years_set, closed_dates_set, source_kind)。"""
    years = set()
    closed = set()
    trading = set()
    rows = []
    if isinstance(data, list):
        source_kind = 'openapi'
        for item in data:
            if not isinstance(item, dict):
                raise ValueError('TWSE OpenAPI 休市表列格式不符')
            iso = parse_roc_date(item.get('Date'))
            name = item.get('Name')
            desc = item.get('Description')
            if not iso:
                raise ValueError('TWSE OpenAPI 休市表日期無法辨識: %r' % (item.get('Date'),))
            if not isinstance(name, str) or not name.strip():
                raise ValueError('TWSE OpenAPI 休市表 %s 名稱必須是非空字串' % iso)
            if not isinstance(desc, str):
                raise ValueError('TWSE OpenAPI 休市表 %s 說明必須是字串' % iso)
            rows.append((iso, name, desc))
    elif isinstance(data, dict) and data.get('stat') == 'ok' and isinstance(data.get('data'), list):
        source_kind = 'year'
        qy = data.get('queryYear')
        if isinstance(qy, int):
            years.add(qy)
        for row in data['data']:
            if not isinstance(row, list) or len(row) < 3:
                raise ValueError('TWSE 年度休市表列格式不符')
            iso = parse_roc_date(row[0])
            name = row[1]
            desc = row[2]
            if not iso:
                raise ValueError('TWSE 年度休市表日期無法辨識: %r' % (row[0],))
            if not isinstance(name, str) or not name.strip():
                raise ValueError('TWSE 年度休市表 %s 名稱必須是非空字串' % iso)
            if not isinstance(desc, str):
                raise ValueError('TWSE 年度休市表 %s 說明必須是字串' % iso)
            rows.append((iso, name, desc))
    else:
        raise ValueError('不認得的 TWSE 休市表 JSON 格式')
    for iso, name, desc in rows:
        if TWSE_HOLIDAY_TRADING_RE.search(name):
            target, other = trading, closed
        elif TWSE_HOLIDAY_CLOSED_RE.search('%s %s' % (name, desc)):
            target, other = closed, trading
        else:
            raise ValueError('TWSE 休市表 %s「%s」無法判定交易或休市；不得猜' % (iso, name))
        if iso in other:
            raise ValueError('TWSE 休市表 %s 同時被標成交易與休市' % iso)
        if iso in target:
            raise ValueError('TWSE 休市表 %s 重複列示；須核官方公告版本' % iso)
        target.add(iso)
        years.add(int(iso[:4]))
    if not years:
        raise ValueError('TWSE 休市表是空的')
    return years, closed, source_kind


def _require_exact_keys(obj, expected, label):
    if not isinstance(obj, dict):
        raise ValueError('%s 必須是 JSON 物件' % label)
    actual = set(obj.keys())
    if actual != expected:
        raise ValueError('%s 欄位不符：extras=%s missing=%s' % (
            label, ','.join(sorted(actual - expected)) or 'none', ','.join(sorted(expected - actual)) or 'none'))


def _parse_twse_holiday_years(data):
    """解析兩年合一的跨年休市表，規則對齊 holidayScheduleOriginals。"""
    _require_exact_keys(data, {'schema', 'originals'}, '跨年休市表')
    originals = data['originals']
    if not isinstance(originals, list) or len(originals) != 2:
        raise ValueError('跨年休市表 originals 必須剛好有 2 筆')
    years, closed, prev_year = set(), set(), None
    for idx, item in enumerate(originals):
        yr_raw = item.get('year') if isinstance(item, dict) else None
        yr_valid = isinstance(yr_raw, int) and not isinstance(yr_raw, bool)
        label = ('跨年休市表 %d 年（originals[%d]）' % (yr_raw, idx)) if yr_valid else ('跨年休市表 originals[%d]' % idx)
        _require_exact_keys(item, {'year', 'source', 'sha256', 'raw'}, label)
        yr = item['year']
        if not isinstance(yr, int) or isinstance(yr, bool) or yr < 1912 or yr > 9999:
            raise ValueError('跨年休市表 originals[%d] year 不合法：%r' % (idx, yr))
        if prev_year is not None and yr != prev_year + 1:
            raise ValueError('跨年休市表 originals 年份必須相鄰且由前到後：%d 後接 %d' % (prev_year, yr))
        raw_str = item['raw']
        if not isinstance(raw_str, str) or not raw_str.strip():
            raise ValueError('跨年休市表 %d 年 raw 必須是非空字串' % yr)
        expected_sha, actual_sha = item['sha256'], sha256_hex(raw_str.encode('utf-8'))
        if not isinstance(expected_sha, str) or actual_sha != expected_sha:
            raise ValueError('跨年休市表 %d 年 SHA-256 不符：宣告 %r，實算 %s' % (yr, expected_sha, actual_sha))
        try:
            inner_data = json.loads(raw_str)
        except Exception as err:
            raise ValueError('跨年休市表 %d 年 raw 不是合法 JSON：%s' % (yr, err))
        if isinstance(inner_data, dict) and inner_data.get('schema') == TWSE_HOLIDAY_YEARS_SCHEMA:
            raise ValueError('跨年休市表 %d 年 raw 不可以再包一層 %s' % (yr, TWSE_HOLIDAY_YEARS_SCHEMA))
        try:
            inner_years, inner_closed, source_kind = _parse_single_twse_holidays(inner_data)
        except ValueError as err:
            raise ValueError('跨年休市表 %d 年 raw 單年解析失敗：%s' % (yr, err))
        if inner_years != {yr}:
            raise ValueError('跨年休市表宣告 %d 年，但 raw 內容年份是 %s' % (yr, sorted(inner_years)))
        expected_source = TWSE_HOLIDAY_OPENAPI if source_kind == 'openapi' else TWSE_HOLIDAY_YEAR.format(year=yr)
        if not isinstance(item['source'], str) or item['source'] != expected_source:
            raise ValueError('跨年休市表 %d 年 source 不符：宣告 %r，應為 %s' % (yr, item['source'], expected_source))
        years.update(inner_years)
        closed.update(inner_closed)
        prev_year = yr
    return years, closed


def _parse_json_utf8(raw):
    if raw.startswith(b'\xef\xbb\xbf'):
        raise ValueError('JSON 不得含 UTF-8 BOM')
    return json.loads(raw.decode('utf-8'))


def _load_emergency_closures(path=None):
    target = EMERGENCY_CLOSURES_PATH if path is None else Path(path)
    try:
        raw = target.read_bytes()
    except OSError as err:
        raise ValueError('臨時停市表無法讀取：%s（%s）' % (target, err))
    try:
        data = _parse_json_utf8(raw)
    except (UnicodeDecodeError, ValueError) as err:
        raise ValueError('臨時停市表格式錯誤：%s（%s）' % (target, err))
    if not isinstance(data, dict) or data.get('schema') != EMERGENCY_CLOSURES_SCHEMA:
        raise ValueError('臨時停市表 schema 不符：%s' % target)
    closures = data.get('closures')
    if not isinstance(closures, dict):
        raise ValueError('臨時停市表 closures 必須是 JSON 物件：%s' % target)
    out = set()
    for day_key, entry in closures.items():
        if not isinstance(day_key, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', day_key):
            raise ValueError('臨時停市表日期格式不符：%r' % (day_key,))
        try:
            dt.date.fromisoformat(day_key)
        except ValueError as err:
            raise ValueError('臨時停市表日期無效：%r（%s）' % (day_key, err))
        if not isinstance(entry, dict):
            raise ValueError('臨時停市表 %s 內容必須是 JSON 物件' % day_key)
        out.add(day_key)
    return out


def parse_twse_holidays(raw):
    """回傳 (years_set, closed_dates_set)。交易／休市判定規則讀 shared-rules.json，不認得就停。"""
    data = _parse_json_utf8(raw)
    if isinstance(data, dict) and data.get('schema') == TWSE_HOLIDAY_YEARS_SCHEMA:
        years, closed = _parse_twse_holiday_years(data)
    else:
        years, closed, _ = _parse_single_twse_holidays(data)
    for iso_date in _load_emergency_closures():
        if int(iso_date[:4]) in years:
            closed.add(iso_date)
    return years, closed


def md_date(iso):
    return '%d/%d' % (int(iso[5:7]), int(iso[8:10]))


# 埋伏週表從週一到週五扣掉休市日。只有研究策略另認週末例外開市。
def is_trading_day(d, closed_dates):
    return d.weekday() < 5 and d.isoformat() not in closed_dates


def compute_dates(air_date_str, closed_dates):
    air = dt.date.fromisoformat(air_date_str)
    if air.weekday() != 4:
        raise ValueError('--air-date 必須是星期五：%s' % air_date_str)
    monday = air - dt.timedelta(days=4)
    week_days = []
    cur = monday
    while cur <= air:
        if is_trading_day(cur, closed_dates):
            week_days.append(cur.isoformat())
        cur += dt.timedelta(days=1)

    # 埋伏週漲跌取週一之前的收盤，不含週一。含當天的查法見 market-closure。
    def prev_trading_before(day_exclusive):
        probe = day_exclusive - dt.timedelta(days=1)
        for _ in range(30):
            if is_trading_day(probe, closed_dates):
                return probe.isoformat()
            probe -= dt.timedelta(days=1)
        raise ValueError('找不到 %s 之前的交易日' % day_exclusive.isoformat())

    if week_days:
        last_close_date = week_days[-1]
        prev_close_date = prev_trading_before(monday)
    else:
        last_close_date = prev_trading_before(monday)
        ld = dt.date.fromisoformat(last_close_date)
        last_monday = ld - dt.timedelta(days=ld.weekday())
        prev_close_date = prev_trading_before(last_monday)

    next_mon = air + dt.timedelta(days=3)
    next_fri = air + dt.timedelta(days=7)
    window_days = []
    cur = next_mon
    while cur <= next_fri:
        if is_trading_day(cur, closed_dates):
            window_days.append(cur.isoformat())
        cur += dt.timedelta(days=1)

    settle_end_date = prev_trading_before(next_fri + dt.timedelta(days=1))
    prev_trading_of_last = prev_trading_before(dt.date.fromisoformat(last_close_date))

    return {
        'prev_close_date': prev_close_date,
        'last_close_date': last_close_date,
        'prev_trading_of_last': prev_trading_of_last,
        'settle_end_date': settle_end_date,
        'week_days': week_days,
        'window_days': window_days,
    }


def default_fetcher(url, data=None, headers=None, timeout=30.0):
    req = urllib.request.Request(url, data=data, headers=headers or {'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def default_now_taipei():
    return dt.datetime.now(TAIPEI)


def save_bytes(path, raw):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(raw)


def _valid_mops_inc_html(raw):
    text = raw.decode('utf-8', errors='replace')
    return len(re.findall(r'<tr', text)) >= 500 or ('公司代號' in text and '營業收入' in text)


def _find_twse_mi_index_table(b):
    tables = b.get('tables') or []
    t = next((x for x in tables if isinstance(x, dict) and '每日收盤行情' in (x.get('title') or '')), None)
    if not t:
        raise ValueError('上市收盤找不到「每日收盤行情」表')
    return t


def _find_tpex_quotes_table(b):
    tables = b.get('tables') or []
    t = next((x for x in tables if isinstance(x, dict) and '上櫃股票行情' in (x.get('title') or '')), None)
    if not t:
        raise ValueError('上櫃收盤找不到「上櫃股票行情」表')
    return t


def _parse_twse_mi_index(raw, expected_date):
    b = _parse_json_utf8(raw)
    if not isinstance(b, dict):
        raise ValueError('上市收盤格式非物件')
    if b.get('date') != expected_date.replace('-', ''):
        raise ValueError('上市收盤日期不符：回 %r，要 %s' % (b.get('date'), expected_date))
    t = _find_twse_mi_index_table(b)
    fields = t['fields']
    idx = {k: fields.index(k) for k in ('證券代號', '證券名稱', '收盤價')}
    min_len = max(idx.values()) + 1
    out = {}
    for r in t['data']:
        if not isinstance(r, list) or len(r) < min_len:
            raise ValueError('上市收盤資料列格式或欄數不合：%s' % expected_date)
        out[str(r[idx['證券代號']]).strip()] = (str(r[idx['證券名稱']]).strip(), dec(r[idx['收盤價']]), '上市')
    if not out:
        raise ValueError('上市收盤是空的：%s' % expected_date)
    return out


def _parse_tpex_quotes(raw, expected_date):
    b = _parse_json_utf8(raw)
    if not isinstance(b, dict):
        raise ValueError('上櫃收盤格式非物件')
    if b.get('date') != expected_date.replace('-', ''):
        raise ValueError('上櫃收盤日期不符：回 %r，要 %s' % (b.get('date'), expected_date))
    t = _find_tpex_quotes_table(b)
    fields = [str(f).strip() for f in t['fields']]
    idx = {k: fields.index(k) for k in ('代號', '名稱', '收盤')}
    min_len = max(idx.values()) + 1
    out = {}
    for r in t['data']:
        if not isinstance(r, list) or len(r) < min_len:
            raise ValueError('上櫃收盤資料列格式或欄數不合：%s' % expected_date)
        out[str(r[idx['代號']]).strip()] = (str(r[idx['名稱']]).strip(), dec(r[idx['收盤']]), '上櫃')
    if not out:
        raise ValueError('上櫃收盤是空的：%s' % expected_date)
    return out


def _parse_twse_t86(raw, expected_date):
    b = _parse_json_utf8(raw)
    if not isinstance(b, dict):
        raise ValueError('T86 格式非物件')
    if b.get('stat') not in (None, 'OK'):
        raise ValueError('T86 尚未公布或回傳 %r' % (b.get('stat'),))
    if b.get('date') != expected_date.replace('-', ''):
        raise ValueError('T86 日期不符：回 %r，要 %s' % (b.get('date'), expected_date))
    rows = b.get('data') or []
    if not rows:
        raise ValueError('T86 資料是空的：%s' % expected_date)
    fields = b['fields']
    i_f1 = fields.index('外陸資買賣超股數(不含外資自營商)')
    i_f2 = fields.index('外資自營商買賣超股數')
    i_t = fields.index('投信買賣超股數')
    i_d = fields.index('自營商買賣超股數')
    i_tot = fields.index('三大法人買賣超股數')
    min_len = max(0, i_f1, i_f2, i_t, i_d, i_tot) + 1
    out = {}
    for r in rows:
        if not isinstance(r, list) or len(r) < min_len:
            raise ValueError('T86 資料列格式或欄數不合：%s' % expected_date)
        f1, f2, tr, dl, tot = dec(r[i_f1]), dec(r[i_f2]), dec(r[i_t]), dec(r[i_d]), dec(r[i_tot])
        if None in (f1, f2, tr, dl, tot):
            continue
        fr = f1 + f2
        verify_insti_total(fr, tr, dl, tot, 'T86 ', r[0], expected_date)
        out[str(r[0]).strip()] = (fr, tr, dl, tot)
    if not out:
        raise ValueError('T86 無有效列：%s' % expected_date)
    return out


def _parse_tpex_insti(raw, expected_date):
    b = _parse_json_utf8(raw)
    if not isinstance(b, dict):
        raise ValueError('上櫃法人格式非物件')
    if b.get('date') != expected_date.replace('-', ''):
        raise ValueError('上櫃法人日期不符：回 %r，要 %s' % (b.get('date'), expected_date))
    tables = b.get('tables') or []
    if not tables:
        raise ValueError('上櫃法人無表格：%s' % expected_date)
    t = tables[0]
    fields = t.get('fields') or []
    rows = t.get('data') or []
    if len(fields) != 24 or not str(fields[23]).startswith('三大法人'):
        raise ValueError('上櫃法人欄位格式改變：%d 欄' % len(fields))
    if not rows:
        raise ValueError('上櫃法人資料是空的：%s' % expected_date)
    out = {}
    for r in rows:
        if not isinstance(r, list) or len(r) < 24:
            raise ValueError('上櫃法人資料列格式或欄數不合：%s' % expected_date)
        fr, tr, dl, tot = dec(r[10]), dec(r[13]), dec(r[22]), dec(r[23])
        if None in (fr, tr, dl, tot):
            continue
        verify_insti_total(fr, tr, dl, tot, '上櫃法人', r[0], expected_date)
        out[str(r[0]).strip()] = (fr, tr, dl, tot)
    if not out:
        raise ValueError('上櫃法人無有效列：%s' % expected_date)
    return out


def _check_flow_coverage(mk_name, day, parsed_map, roster):
    if len(roster) >= 100:
        hit = len(roster & set(parsed_map.keys()))
        if hit / len(roster) < 0.60:
            raise ValueError('%s三大法人 %s 對到名冊比例過低（%d/%d，低於 60%%）' % (mk_name, day, hit, len(roster)))


def _parse_mops_inc_html(raw):
    text = raw.decode('utf-8', errors='replace')
    head = None
    out = {}
    for r in re.findall(r'<tr[^>]*>(.*?)</tr>', text, re.S):
        cells = [
            re.sub(r'\s+|&nbsp;', '', re.sub(r'<[^>]+>', '', z))
            for z in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', r, re.S)
        ]
        if cells and cells[0] == '公司代號':
            head = cells
            continue
        if not head or len(cells) != len(head) or not re.fullmatch(r'\d{4}', cells[0]):
            continue

        def pick(*keys):
            for k in keys:
                if k in head:
                    v = dec(cells[head.index(k)])
                    if v is not None:
                        return v
            return None

        has_margin = '營業收入' in head and ('營業毛利（毛損）' in head or '營業毛利（毛損）淨額' in head)
        out[cells[0]] = (
            pick('營業收入', '淨收益', '收益', '收入'),
            pick('營業毛利（毛損）淨額', '營業毛利（毛損）'),
            pick('營業利益（損失）', '營業利益'),
            has_margin,
        )
    return out


def file_mtime_iso(path):
    return dt.datetime.fromtimestamp(path.stat().st_mtime, tz=TAIPEI).strftime('%Y-%m-%dT%H:%M:%S+08:00')


def _verify_mops_conf_period(raw, roc_y, cm):
    text = raw.decode('utf-8', errors='replace')
    has_header = (
        '公司代號' in text
        or '召開法人說明會' in text
        or bool(re.search(r'<td[^>]*>\s*\d{4}\s*</td>', text))
    )
    has_empty_msg = ('查無資料' in text) or ('無符合條件' in text)
    if not has_header and not has_empty_msg:
        raise ValueError('法說會頁缺少表頭且非查無資料（可能被擋流量）')
    ym_hits = [(int(y), int(m)) for y, m in re.findall(r'(\d{2,3})\s*年\s*(\d{1,2})\s*月', text)]
    if ym_hits:
        if (roc_y, cm) not in ym_hits:
            raise ValueError('法說會月份不符：回 %s，要 %d年%d月' % (ym_hits[0], roc_y, cm))
        return 'ok'
    row_dates = [parse_roc_date(z) for z in re.findall(r'\d{2,3}/\d{2}/\d{2}', text)]
    row_dates = [d for d in row_dates if d]
    if row_dates:
        exp_prefix = '%04d-%02d-' % (roc_to_ad(roc_y), cm)
        if not any(d.startswith(exp_prefix) for d in row_dates):
            raise ValueError('法說會內容日期不在 %d年%d月' % (roc_y, cm))
        return 'ok'
    return 'ok_未核日期'


def _verify_mops_inc_period(raw, roc_y, pq):
    text = raw.decode('utf-8', errors='replace')
    q_map = {'一': 1, '二': 2, '三': 3, '四': 4, '1': 1, '2': 2, '3': 3, '4': 4}
    hits = []
    for y, q in re.findall(r'(\d{2,3})\s*年\s*第\s*([0-9一二三四]{1,2})\s*季', text):
        qv = q_map.get(q)
        if qv is None and q.isdigit():
            qv = int(q)
        if qv is not None:
            hits.append((int(y), qv))
    if hits:
        if (roc_y, pq) not in hits:
            raise ValueError('季損益期別不符：回 %s，要 %d年第%d季' % (hits[0], roc_y, pq))
        return 'ok'
    return 'ok_未核日期'


def _first_row_date(obj, key, *, ym=False):
    if isinstance(obj, list) and obj and isinstance(obj[0], dict):
        raw_v = obj[0].get(key)
        if ym:
            got = parse_roc_ym(raw_v)
            return '%d-%02d' % got if got else None
        return parse_roc_date(raw_v)
    return None


def _twse_date_field(obj):
    if isinstance(obj, dict):
        raw_v = str(obj.get('date') or '').strip()
        if re.fullmatch(r'\d{8}', raw_v):
            return '%s-%s-%s' % (raw_v[:4], raw_v[4:6], raw_v[6:8])
        return parse_roc_date(raw_v)
    return None


def _parse_mops_conf_html(raw, window_set):
    text = raw.decode('utf-8', errors='replace')
    out = set()
    for r in re.findall(r'<tr[^>]*>(.*?)</tr>', text, re.S):
        cells = [
            clean_ws(re.sub(r'<[^>]+>|&nbsp;', ' ', z))
            for z in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', r, re.S)
        ]
        if len(cells) < 6 or not re.fullmatch(r'\d{4}', cells[0]):
            continue
        ds = [parse_roc_date(z) for z in re.findall(r'\d{2,3}/\d{2}/\d{2}', cells[2])]
        hit = next((d for d in ds if d in window_set), None)
        if hit:
            out.add((hit, cells[0], '法說會', cells[3], cells[5], MOPS_CONF_SRC))
    return out


_ZH_DIGIT = {'零': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9}


def _zh_or_int(raw):
    s = str(raw or '').strip()
    if s.isdigit():
        return int(s)
    if s == '廿':
        return 20
    if '十' in s:
        left, right = s.split('十', 1)
        tens = _ZH_DIGIT.get(left, 1) if left else 1
        ones = _ZH_DIGIT.get(right, 0) if right else 0
        return tens * 10 + ones
    if s.startswith('廿'):
        return 20 + _ZH_DIGIT.get(s[1:], 0)
    return _ZH_DIGIT.get(s)


def _parse_disposal_period(text):
    s = str(text or '').strip()
    parts = re.split(r'\s*[～~至]\s*', s)
    if len(parts) < 2:
        return None, None
    start_iso = parse_roc_date(parts[0].strip())
    end_iso = parse_roc_date(parts[1].strip())
    return start_iso, end_iso


def _extract_match_interval(text):
    m = re.search(r'約每\s*([0-9一二三四五六七八九十廿]+)\s*分鐘', str(text or ''))
    if not m:
        return NO
    val = _zh_or_int(m.group(1))
    return ('約每 %d 分鐘' % val) if val is not None else NO


def _is_non_stock_security(code, name, extra_text=''):
    if not re.fullmatch(r'[1-9]\d{3}', str(code or '').strip()):
        return True
    blob = '%s %s' % (name or '', extra_text or '')
    return any(k in blob for k in ('轉換公司債', '交換公司債', '認購', '認售', '權證'))


def _parse_twse_punish_date(obj, min_date, max_date, fetch_day=None):
    if not isinstance(obj, dict):
        raise ValueError('上市處置格式非物件')
    title = str(obj.get('title') or '')
    if '公布處置有價證券資訊' not in title:
        raise ValueError('上市處置標題缺少「公布處置有價證券資訊」')
    if '資訊更新日期' in title:
        m = re.search(r'資訊更新日期[：:]\s*([0-9/\-]+)', title)
        if not m:
            raise ValueError('上市處置「資訊更新日期」格式不符')
        got_date = parse_roc_date(m.group(1))
        if not got_date or not (min_date <= got_date <= max_date):
            raise ValueError('上市處置更新日期不符：回 %r，可接受 %s 到 %s' % (got_date, min_date, max_date))
        return got_date, True
    open_cnt = title.count('(') + title.count('（')
    close_cnt = title.count(')') + title.count('）')
    parens = re.findall(r'\(([^()]*)\)|（([^（）]*)）', title)
    if open_cnt == 0 and close_cnt == 0:
        raise ValueError('上市處置標題缺少「資訊更新日期」，且無日期範圍括號')
    if open_cnt != 1 or close_cnt != 1 or len(parens) != 1:
        raise ValueError('上市處置標題缺少「資訊更新日期」，且括號格式異常')
    inner = (parens[0][0] or parens[0][1]).strip()
    rm = re.fullmatch(
        r'(\d{2,3}[/-]\d{1,2}[/-]\d{1,2}|\d{4}[/-]\d{2}[/-]\d{2})\s*[至~～]\s*(\d{2,3}[/-]\d{1,2}[/-]\d{1,2}|\d{4}[/-]\d{2}[/-]\d{2})',
        inner,
    )
    if not rm:
        raise ValueError('上市處置標題缺少「資訊更新日期」，且括號範圍格式不符：%r' % (inner,))
    start_iso = parse_roc_date(rm.group(1))
    end_iso = parse_roc_date(rm.group(2))
    try:
        start_d = dt.date.fromisoformat(start_iso) if start_iso else None
        end_d = dt.date.fromisoformat(end_iso) if end_iso else None
    except ValueError:
        start_d = end_d = None
    if not start_d or not end_d or end_d < start_d:
        raise ValueError('上市處置標題缺少「資訊更新日期」，且括號日期範圍無效：%r' % (inner,))
    if not fetch_day or start_iso != fetch_day:
        raise ValueError(
            '上市處置標題缺少「資訊更新日期」，括號起日不符抓取當天：回 %r，要 %r'
            % (start_iso, fetch_day)
        )
    return start_iso, False


def _latest_row_date(obj, key):
    if not isinstance(obj, list):
        return None
    dates = [parse_roc_date(r.get(key)) for r in obj if isinstance(r, dict) and r.get(key)]
    dates = [d for d in dates if d]
    return max(dates) if dates else None


def _parse_twse_punish_rows(obj, window_start, window_end):
    fields = obj.get('fields') or []
    data = obj.get('data') or []
    if not isinstance(fields, list) or not isinstance(data, list):
        raise ValueError('上市處置缺少 fields/data')
    req_fields = {'證券代號', '證券名稱', '處置起迄時間', '處置內容'}
    if not req_fields.issubset(fields):
        raise ValueError('上市處置缺少必要欄位：%s' % '、'.join(sorted(req_fields - set(fields))))
    out = []
    readable = 0
    for raw_row in data:
        if not isinstance(raw_row, list) or len(raw_row) != len(fields):
            continue
        r = dict(zip(fields, raw_row))
        code = str(r.get('證券代號') or '').strip()
        name = str(r.get('證券名稱') or '').strip()
        cond = str(r.get('處置條件') or '')
        content = str(r.get('處置內容') or '')
        s_iso, e_iso = _parse_disposal_period(r.get('處置起迄時間'))
        if code and s_iso and e_iso:
            readable += 1
        if _is_non_stock_security(code, name, cond):
            continue
        if not overlaps_window(s_iso, e_iso, window_start, window_end):
            continue
        out.append({
            'code': code, 'name': name, 'market': '上市',
            'start': s_iso, 'end': e_iso,
            'interval': _extract_match_interval(content),
        })
    if data and readable == 0:
        raise ValueError('上市處置有資料但無任何可讀列')
    return out


def _parse_tpex_disposal_rows(obj, window_start, window_end):
    if not isinstance(obj, list):
        raise ValueError('上櫃處置格式非陣列')
    req_keys = {'SecuritiesCompanyCode', 'CompanyName', 'DispositionPeriod', 'DisposalCondition'}
    out = []
    readable = 0
    for r in obj:
        if not isinstance(r, dict):
            continue
        if not req_keys.issubset(r.keys()):
            continue
        code = str(r.get('SecuritiesCompanyCode') or '').strip()
        name = str(r.get('CompanyName') or '').strip()
        reasons = str(r.get('DispositionReasons') or '')
        cond = str(r.get('DisposalCondition') or '')
        s_iso, e_iso = _parse_disposal_period(r.get('DispositionPeriod'))
        if code and s_iso and e_iso:
            readable += 1
        if _is_non_stock_security(code, name, reasons):
            continue
        if not overlaps_window(s_iso, e_iso, window_start, window_end):
            continue
        out.append({
            'code': code, 'name': name, 'market': '上櫃',
            'start': s_iso, 'end': e_iso,
            'interval': _extract_match_interval(cond),
        })
    if obj and readable == 0:
        raise ValueError('上櫃處置有資料但無任何可讀列')
    return out


def _write_csv(path, header, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)
    raw = path.read_bytes()
    return {'name': path.name, 'sha256': sha256_hex(raw), 'rows': len(rows)}


def _load_v1_sources(first_dir, cache_root, holiday_files=None):
    """載入並驗證第一版資料說明.json 與所有非 failed 原始檔（缺檔或 SHA 不符直接 raise）。"""
    meta = json.loads((first_dir / '6-選股料-0-資料說明.json').read_text(encoding='utf-8'))
    if not isinstance(meta, dict) or meta.get('schema') != AMBUSH_DATA_SCHEMA:
        raise RuntimeError('第一版資料說明 schema 不是 %s' % AMBUSH_DATA_SCHEMA)
    if not isinstance(meta.get('files'), dict) or not isinstance(meta.get('sources'), list):
        raise RuntimeError('第一版資料說明缺少 files 或 sources')
    raw_dir = first_dir / '.raw-run'
    arch_map = {p.name: p for p, _ in ARCHIVED_HOLIDAYS.values()}
    hf_map = {Path(h).name: Path(h) for h in (holiday_files or ())}
    holidays, by_field = [], {}
    for src in meta['sources']:
        field = src.get('欄位') if isinstance(src, dict) else None
        if not field:
            raise RuntimeError('第一版 sources 條目格式不符')
        is_hol = field.startswith('官方休市表')
        rname, exp_sha = src.get('原始檔'), str(src.get('sha256') or '').lower()
        if src.get('狀態') == 'failed' and not rname and not exp_sha:
            pair = (dict(src), None)
        else:
            if not rname or not exp_sha:
                raise RuntimeError('第一版來源缺少原始檔或 sha256：%s' % field)
            cands = [cache_root / rname] if src.get('狀態') == 'cached' else []
            if src.get('狀態') == 'cached' and is_hol:
                cands += [arch_map[rname]] if rname in arch_map else []
                cands += [Path(src['網址'])] if field == '官方休市表（指定檔）' and src.get('網址') else []
                cands += [hf_map[rname]] if rname in hf_map else []
            cands.append(raw_dir / rname)
            found = next((p for p in cands if p.is_file()), None)
            if found is None:
                raise RuntimeError('找不到第一版原始檔：%s（%s）' % (field, rname))
            raw = found.read_bytes()
            if sha256_hex(raw) != exp_sha:
                raise RuntimeError('第一版原始檔 SHA 不符：%s（%s）' % (field, rname))
            pair = (dict(src), None if src.get('狀態') == 'failed' else raw)
        if is_hol:
            holidays.append(pair)
        elif field in by_field:
            raise RuntimeError('第一版來源欄位重複：%s' % field)
        else:
            by_field[field] = pair
    return {'meta': meta, 'holiday_entries': holidays, 'by_field': by_field}


def build_ambush_data(
    air_date,
    out_dir,
    raw_dir=None,
    cache_dir=None,
    holiday_files=None,
    episode=None,
    feed_number=1,
    deadline_seconds=0.0,
    spacing=3.0,
    mops_spacing=8.0,
    timeout=30.0,
    mops_timeout=90.0,
    fetcher=None,
    sleep=None,
    now_mono=None,
    now_taipei=None,
    _replay=None,
):
    fetch = fetcher or default_fetcher
    sleeper = sleep or time.sleep
    mono = now_mono or time.monotonic
    clock = now_taipei or default_now_taipei

    out = Path(out_dir)
    raw_root = Path(raw_dir) if raw_dir else out / '.raw-run'
    cache_root = Path(cache_dir) if cache_dir else raw_root
    raw_root.mkdir(parents=True, exist_ok=True)
    cache_root.mkdir(parents=True, exist_ok=True)

    started = mono()
    deadline = (started + deadline_seconds) if deadline_seconds and deadline_seconds > 0 else None
    last_http = [None, None]  # [twse_tpex, mops]
    sources = []

    def ts_now():
        return clock().astimezone(TAIPEI).strftime('%Y-%m-%dT%H:%M:%S+08:00')

    def over_deadline():
        return deadline is not None and mono() >= deadline

    def record(field, url, data_date, status, fetched_at=None, raw_name=None, digest=None, reason=None, count=None):
        item = {
            '欄位': field,
            '網址': url,
            '資料日': data_date,
            '抓取時間': fetched_at or ts_now(),
            '狀態': status,
        }
        if raw_name:
            item['原始檔'] = raw_name
        if digest:
            item['sha256'] = digest
        if reason:
            item['原因'] = reason
        if count is not None:
            item['筆數'] = count
        sources.append(item)

    def fetch_required_with_retry(fn, retries=2):
        last_err = None
        for attempt in range(retries + 1):
            if attempt > 0:
                gap = min(spacing, 5.0) if spacing > 0 else 0.0
                if gap > 0:
                    if deadline is not None and mono() + gap >= deadline:
                        break
                    sleeper(gap)
            try:
                return fn()
            except Exception as err:
                last_err = err
        raise last_err

    def do_fetch(url, kind='std', data=None, headers=None, req_timeout=None):
        slot = 1 if kind == 'mops' else 0
        gap = mops_spacing if kind == 'mops' else spacing
        if last_http[slot] is not None and gap > 0:
            wait = gap - (mono() - last_http[slot])
            if wait > 0:
                if deadline is not None and mono() + wait >= deadline:
                    raise TimeoutError('超過時限未抓')
                sleeper(wait)
        last_http[slot] = mono()
        eff_timeout = req_timeout or timeout
        if deadline is not None:
            rem = deadline - mono()
            if rem <= 0:
                raise TimeoutError('超過時限未抓')
            eff_timeout = min(eff_timeout, rem)
        hdrs = headers if headers is not None else {'User-Agent': UA}
        return fetch(url, data=data, headers=hdrs, timeout=eff_timeout)

    # 1. 休市表與日期計算
    air = dt.date.fromisoformat(air_date)
    if air.weekday() != 4:
        raise ValueError('--air-date 必須是星期五：%s' % air_date)
    needed_years = sorted({(air + dt.timedelta(days=delta)).year for delta in range(-21, 15)})
    covered_years = set()
    closed_dates = set()

    def _replay_get(field, required=False):
        ent, raw = _replay['by_field'].get(field, (None, None))
        if ent is None or (required and raw is None):
            raise RuntimeError('第一版缺少原始檔或紀錄：%s' % field)
        sources.append(dict(ent))
        return raw

    def add_holiday_bytes(raw, label, url, status, raw_name=None, fetched_at=None):
        yrs, cls = parse_twse_holidays(raw)
        covered_years.update(yrs)
        closed_dates.update(cls)
        record(label, url, '、'.join(str(y) for y in sorted(yrs)), status, fetched_at=fetched_at, raw_name=raw_name, digest=sha256_hex(raw))
        return yrs

    if _replay:
        for entry, raw in _replay['holiday_entries']:
            if raw is not None:
                yrs, cls = parse_twse_holidays(raw)
                covered_years.update(yrs)
                closed_dates.update(cls)
            sources.append(dict(entry))
    else:
        for hf in (holiday_files or ()):
            hp = Path(hf)
            add_holiday_bytes(hp.read_bytes(), '官方休市表（指定檔）', str(hp), 'cached', raw_name=hp.name, fetched_at=file_mtime_iso(hp))
        for yr in needed_years:
            if yr in covered_years:
                continue
            arch = ARCHIVED_HOLIDAYS.get(yr)
            if arch and arch[0].is_file():
                raw = arch[0].read_bytes()
                if sha256_hex(raw) == arch[1]:
                    add_holiday_bytes(raw, '官方休市表（%d 封存）' % yr, TWSE_HOLIDAY_OPENAPI, 'cached', raw_name=arch[0].name, fetched_at=file_mtime_iso(arch[0]))
                    continue
            cached = cache_root / ('holidaySchedule-%d.json' % yr)
            if cached.is_file():
                try:
                    yrs = add_holiday_bytes(cached.read_bytes(), '官方休市表（%d 快取）' % yr, TWSE_HOLIDAY_YEAR.format(year=yr), 'cached', raw_name=cached.name, fetched_at=file_mtime_iso(cached))
                    if yr in yrs:
                        continue
                except Exception:
                    pass
        missing_years = [yr for yr in needed_years if yr not in covered_years]
        if missing_years:
            try:
                raw = do_fetch(TWSE_HOLIDAY_OPENAPI)
                save_bytes(raw_root / 'holidaySchedule-openapi.json', raw)
                yrs = add_holiday_bytes(raw, '官方休市表（OpenAPI）', TWSE_HOLIDAY_OPENAPI, 'ok', raw_name='holidaySchedule-openapi.json')
                for yr in yrs:
                    save_bytes(cache_root / ('holidaySchedule-%d.json' % yr), raw)
            except Exception as err:
                record('官方休市表（OpenAPI）', TWSE_HOLIDAY_OPENAPI, '、'.join(str(y) for y in missing_years), 'failed', reason=str(err))
            for yr in needed_years:
                if yr in covered_years:
                    continue
                url = TWSE_HOLIDAY_YEAR.format(year=yr)
                try:
                    raw = do_fetch(url)
                    name = 'holidaySchedule-%d.json' % yr
                    save_bytes(raw_root / name, raw)
                    yrs, cls = parse_twse_holidays(raw)
                    if yr not in yrs:
                        raise ValueError('官方休市表年度不符：回 %s，要 %d' % (sorted(yrs), yr))
                    covered_years.update(yrs)
                    closed_dates.update(cls)
                    record('官方休市表（%d 年度）' % yr, url, str(yr), 'ok', raw_name=name, digest=sha256_hex(raw))
                    save_bytes(cache_root / name, raw)
                except Exception as err:
                    record('官方休市表（%d 年度）' % yr, url, str(yr), 'failed', reason=str(err))

    still_missing = [yr for yr in needed_years if yr not in covered_years]
    if still_missing:
        raise RuntimeError('缺官方休市表年度，不得外推：%s' % still_missing)

    dates = compute_dates(air_date, closed_dates)
    d0 = dates['prev_close_date']
    d1 = dates['last_close_date']
    settle_end_date = dates['settle_end_date']
    next_air_date = (air + dt.timedelta(days=7)).isoformat()
    week_days = dates['week_days']
    window_days = dates['window_days']
    window_set = set(window_days)

    # 2. 必備：兩天兩市場收盤（時限內各重試 2 次；仍失敗就整份失敗，不寫 6-選股料-*）
    quotes = {}
    mi_codes = {}
    q_codes = {}
    for d in (d0, d1):
        ymd, y_m_d = d.replace('-', ''), d.replace('-', '/')
        if _replay:
            mi_map = _parse_twse_mi_index(_replay_get('上市收盤 %s' % d, True), d)
            q_map = _parse_tpex_quotes(_replay_get('上櫃收盤 %s' % d, True), d)
        else:
            mi_url, mi_name = TWSE_MI_INDEX.format(ymd=ymd), 'mi-%s.json' % d
            q_url, q_name = TPEX_QUOTES.format(y_m_d=y_m_d), 'q-%s.json' % d
            mi_raw, mi_map = fetch_required_with_retry(lambda u=mi_url, n=mi_name, dy=d: (r := do_fetch(u), save_bytes(raw_root / n, r), (r, _parse_twse_mi_index(r, dy)))[2], retries=2)
            record('上市收盤 %s' % d, mi_url, d, 'ok', raw_name=mi_name, digest=sha256_hex(mi_raw))
            q_raw, q_map = fetch_required_with_retry(lambda u=q_url, n=q_name, dy=d: (r := do_fetch(u), save_bytes(raw_root / n, r), (r, _parse_tpex_quotes(r, dy)))[2], retries=2)
            record('上櫃收盤 %s' % d, q_url, d, 'ok', raw_name=q_name, digest=sha256_hex(q_raw))
        mi_codes[d], q_codes[d] = set(mi_map), set(q_map)
        merged = {}
        merged.update(mi_map)
        merged.update(q_map)
        quotes[d] = merged

    q0, q1 = quotes[d0], quotes[d1]

    # 3. 以下全部可選：單一來源失敗只填「沒有」並記原因
    def opt_json(field, url, data_date, raw_name, kind='std', data=None, headers=None, req_timeout=None, date_extractor=None):
        if _replay:
            raw = _replay_get(field)
            return None if raw is None else json.loads(raw.decode('utf-8'))
        if over_deadline():
            record(field, url, data_date, 'failed', reason='超過時限未抓')
            return None
        try:
            raw = do_fetch(url, kind=kind, data=data, headers=headers, req_timeout=req_timeout)
            save_bytes(raw_root / raw_name, raw)
            obj = json.loads(raw.decode('utf-8'))
            got_date = date_extractor(obj) if date_extractor else None
            cnt = len(obj) if isinstance(obj, list) else (len(obj.get('data') or []) if isinstance(obj, dict) and isinstance(obj.get('data'), list) else None)
            status = 'ok' if got_date else 'ok_未核日期'
            record(field, url, got_date or data_date, status, raw_name=raw_name, digest=sha256_hex(raw), count=cnt)
            return obj
        except Exception as err:
            record(field, url, data_date, 'failed', reason=str(err))
            return None

    def mark_source_failed(field, err_msg):
        for item in reversed(sources):
            if item.get('欄位') == field:
                item['狀態'] = 'failed'
                item['原因'] = str(err_msg)
                break

    # 3a. 公司名冊
    co = {}
    co_l = opt_json('上市公司名冊', TWSE_ROSTER, d1, 'co-l.json', date_extractor=lambda o: _first_row_date(o, '出表日期'))
    if isinstance(co_l, list):
        try:
            parsed = {}
            for x in co_l:
                parsed[str(x['公司代號']).strip()] = (str(x['公司簡稱']).strip(), '上市')
            co.update(parsed)
        except Exception as err:
            mark_source_failed('上市公司名冊', '解析失敗：%s' % err)
    co_o = opt_json('上櫃公司名冊', TPEX_ROSTER, d1, 'co-o.json', date_extractor=lambda o: _first_row_date(o, 'Date'))
    if isinstance(co_o, list):
        try:
            parsed = {}
            for x in co_o:
                parsed[str(x['SecuritiesCompanyCode']).strip()] = (str(x['CompanyAbbreviation']).strip(), '上櫃')
            co.update(parsed)
        except Exception as err:
            mark_source_failed('上櫃公司名冊', '解析失敗：%s' % err)

    # 3a2. 筆數涵蓋率門檻（僅在該市場名冊 >= 100 檔時啟用）
    twse_roster = {c for c, (_, mk) in co.items() if mk == '上市' and re.fullmatch(r'[1-9]\d{3}', c)}
    tpex_roster = {c for c, (_, mk) in co.items() if mk == '上櫃' and re.fullmatch(r'[1-9]\d{3}', c)}
    for mk_name, roster, by_day in (('上市', twse_roster, mi_codes), ('上櫃', tpex_roster, q_codes)):
        if len(roster) >= 100:
            for d in (d0, d1):
                hit = len(roster & by_day[d])
                if hit / len(roster) < 0.90:
                    raise RuntimeError('%s收盤 %s 對到名冊比例過低（%d/%d，低於 90%%）' % (mk_name, d, hit, len(roster)))

    # 3b. 月營收與產業（從資料年月動態算年月）
    rev = {}
    rev_ym = None
    for field, url, raw_name in (('上市產業、月營收', TWSE_REV, 'rev-l.json'), ('上櫃產業、月營收', TPEX_REV, 'rev-o.json')):
        data = opt_json(field, url, d1[:7], raw_name, date_extractor=lambda o: _first_row_date(o, '資料年月', ym=True))
        if isinstance(data, list):
            try:
                parsed = {}
                ym_local = None
                for x in data:
                    code = str(x.get('公司代號') or '').strip()
                    if code:
                        parsed[code] = x
                        if ym_local is None and x.get('資料年月'):
                            ym_local = parse_roc_ym(x.get('資料年月'))
                rev.update(parsed)
                if rev_ym is None and ym_local is not None:
                    rev_ym = ym_local
            except Exception as err:
                mark_source_failed(field, '解析失敗：%s' % err)

    # 3c. 三大法人（最後一天 d1 永遠重抓，禁止讀快取，並記抓取時間）
    twse_fl = {}
    tpex_fl = {}
    twse_ok_days = set()
    tpex_ok_days = set()
    for d in week_days:
        ymd = d.replace('-', '')
        y_m_d = d.replace('-', '/')
        is_last = (d == d1)

        t86_url = TWSE_T86.format(ymd=ymd)
        t86_name = 't86-%s.json' % d
        if _replay:
            t86_raw = _replay['t86_raw'] if is_last else _replay_get('上市三大法人 %s' % d)
            if t86_raw is not None:
                parsed_fl = _parse_twse_t86(t86_raw, d)
                _check_flow_coverage('上市', d, parsed_fl, twse_roster)
                twse_fl[d] = parsed_fl
                twse_ok_days.add(d)
                if is_last:
                    save_bytes(raw_root / t86_name, t86_raw)
                    record('上市三大法人 %s' % d, t86_url, d, 'ok', fetched_at=_replay['t86_fetched_at'], raw_name=t86_name, digest=sha256_hex(t86_raw))
        elif over_deadline():
            record('上市三大法人 %s' % d, t86_url, d, 'failed', reason='超過時限未抓')
        else:
            t86_raw = None
            t86_status = 'ok'
            t86_at = None
            if not is_last:
                cfile = cache_root / t86_name
                if cfile.is_file():
                    try:
                        cand = cfile.read_bytes()
                        parsed_fl = _parse_twse_t86(cand, d)
                        _check_flow_coverage('上市', d, parsed_fl, twse_roster)
                        twse_fl[d] = parsed_fl
                        twse_ok_days.add(d)
                        t86_raw = cand
                        t86_status = 'cached'
                        t86_at = file_mtime_iso(cfile)
                    except Exception:
                        t86_raw = None
            if t86_raw is None:
                try:
                    t86_raw = do_fetch(t86_url)
                    save_bytes(raw_root / t86_name, t86_raw)
                    parsed_fl = _parse_twse_t86(t86_raw, d)
                    _check_flow_coverage('上市', d, parsed_fl, twse_roster)
                    twse_fl[d] = parsed_fl
                    twse_ok_days.add(d)
                    if not is_last:
                        save_bytes(cache_root / t86_name, t86_raw)
                except Exception as err:
                    record('上市三大法人 %s' % d, t86_url, d, 'failed', reason=str(err))
                    t86_raw = None
            if t86_raw is not None:
                record('上市三大法人 %s' % d, t86_url, d, t86_status, fetched_at=t86_at, raw_name=t86_name, digest=sha256_hex(t86_raw))

        id_url = TPEX_INSTI.format(y_m_d=y_m_d)
        id_name = 'id-%s.json' % d
        if _replay:
            id_raw = _replay_get('上櫃三大法人 %s' % d)
            if id_raw is not None:
                parsed_fl = _parse_tpex_insti(id_raw, d)
                _check_flow_coverage('上櫃', d, parsed_fl, tpex_roster)
                tpex_fl[d] = parsed_fl
                tpex_ok_days.add(d)
        elif over_deadline():
            record('上櫃三大法人 %s' % d, id_url, d, 'failed', reason='超過時限未抓')
        else:
            id_raw = None
            id_status = 'ok'
            id_at = None
            if not is_last:
                cfile = cache_root / id_name
                if cfile.is_file():
                    try:
                        cand = cfile.read_bytes()
                        parsed_fl = _parse_tpex_insti(cand, d)
                        _check_flow_coverage('上櫃', d, parsed_fl, tpex_roster)
                        tpex_fl[d] = parsed_fl
                        tpex_ok_days.add(d)
                        id_raw = cand
                        id_status = 'cached'
                        id_at = file_mtime_iso(cfile)
                    except Exception:
                        id_raw = None
            if id_raw is None:
                try:
                    id_raw = do_fetch(id_url)
                    save_bytes(raw_root / id_name, id_raw)
                    parsed_fl = _parse_tpex_insti(id_raw, d)
                    _check_flow_coverage('上櫃', d, parsed_fl, tpex_roster)
                    tpex_fl[d] = parsed_fl
                    tpex_ok_days.add(d)
                    if not is_last:
                        save_bytes(cache_root / id_name, id_raw)
                except Exception as err:
                    record('上櫃三大法人 %s' % d, id_url, d, 'failed', reason=str(err))
                    id_raw = None
            if id_raw is not None:
                record('上櫃三大法人 %s' % d, id_url, d, id_status, fetched_at=id_at, raw_name=id_name, digest=sha256_hex(id_raw))

    twse_flow_complete = week_complete(week_days, twse_ok_days)
    tpex_flow_complete = week_complete(week_days, tpex_ok_days)
    institutional_complete = twse_flow_complete and tpex_flow_complete

    # 3d. 本週與下週除權息
    exw = {}
    ev = set()
    exw_l_failed = False
    d0_next = (dt.date.fromisoformat(d0) + dt.timedelta(days=1)).isoformat()
    exp_s, exp_e = d0_next.replace('-', ''), d1.replace('-', '')
    exw_url = TWSE_EX_DONE.format(s=exp_s, e=exp_e)
    exw_range = '%s~%s' % (d0_next, d1)
    if _replay:
        raw = _replay_get('上市本週除權息')
        exw_l_failed = raw is None
        for r in ((json.loads(raw.decode('utf-8')).get('data') or []) if raw is not None else ()):
            if not isinstance(r, list):
                raise ValueError('TWT49U 資料列格式不符')
            d = parse_roc_date(r[0]) if len(r) > 1 else None
            if in_return_window(d, d0, d1):
                exw[str(r[1]).strip()] = d
    elif over_deadline():
        exw_l_failed = True
        record('上市本週除權息', exw_url, exw_range, 'failed', reason='超過時限未抓；這週除權息沒抓到，漲跌可能沒有還原')
    else:
        try:
            raw = do_fetch(exw_url)
            save_bytes(raw_root / 'exw-l.json', raw)
            obj = json.loads(raw.decode('utf-8'))
            stat = obj.get('stat')
            no_data = stat == TWSE_NO_DATA_STATUS
            if stat != 'OK' and not no_data:
                raise ValueError('TWT49U stat=%r' % (stat,))
            if no_data and obj.get('data', []) != []:
                raise ValueError('TWT49U stat=NO_DATA 卻有 data 或格式不合法')
            params = obj.get('params') if isinstance(obj.get('params'), dict) else {}
            got_s = re.sub(r'\D', '', str(obj.get('strDate') or obj.get('startDate') or params.get('strDate') or params.get('startDate') or ''))
            got_e = re.sub(r'\D', '', str(obj.get('endDate') or params.get('endDate') or ''))
            missing_range = not any(k in src for src in (obj, params) for k in ('strDate', 'startDate', 'endDate'))
            if not (no_data and missing_range) and (got_s != exp_s or got_e != exp_e):
                raise ValueError('上市本週除權息日期範圍不符（回 %s~%s，要 %s~%s）' % (got_s or '無', got_e or '無', exp_s, exp_e))
            if not no_data and (obj.get('fields', [])[:2] != ['資料日期', '股票代號'] or not isinstance(obj.get('data'), list)):
                raise ValueError('TWT49U stat=OK 但 fields/data 不合法')
            parsed_exw = {}
            for r in obj.get('data') or []:
                if not isinstance(r, list):
                    raise ValueError('TWT49U 資料列格式不符')
                d = parse_roc_date(r[0]) if len(r) > 1 else None
                if in_return_window(d, d0, d1):
                    parsed_exw[str(r[1]).strip()] = d
            record('上市本週除權息', exw_url, exw_range, 'ok', raw_name='exw-l.json', digest=sha256_hex(raw))
            exw.update(parsed_exw)
        except Exception as err:
            exw_l_failed = True
            record('上市本週除權息', exw_url, exw_range, 'failed', reason='%s；這週除權息沒抓到，漲跌可能沒有還原' % err)

    ex_l = opt_json('上市除權息預告', TWSE_EX_NEXT, d1, 'ex-l.json', date_extractor=_twse_date_field)
    ex_o = opt_json('上櫃除權息預告', TPEX_EX, d1, 'ex-o.json', date_extractor=lambda o: _first_row_date(o, 'Date') or _first_row_date(o, '出表日期'))

    # 3e. 法說會（依 window_days 涵蓋的每個 (year, month)）
    conf_months = sorted({(int(d[:4]), int(d[5:7])) for d in window_days})
    mops_headers = {'User-Agent': UA, 'Referer': MOPS_CONF_SRC, 'Content-Type': 'application/x-www-form-urlencoded'}
    for cy, cm in conf_months:
        roc_y = ad_to_roc(cy)
        for mk_code in ('sii', 'otc'):
            field = '%s法說會 %d-%02d' % ('上市' if mk_code == 'sii' else '上櫃', cy, cm)
            raw_name = 'mops-%s-%d%02d.html' % (mk_code, cy, cm)
            if _replay:
                raw = _replay_get(field)
                if raw is not None:
                    ev.update(_parse_mops_conf_html(raw, window_set))
                continue
            if over_deadline():
                record(field, MOPS_CONF_SRC, '%d-%02d' % (cy, cm), 'failed', reason='超過時限未抓')
                continue
            try:
                body = urllib.parse.urlencode({
                    'encodeURIComponent': 1, 'step': 1, 'firstin': 1, 'off': 1,
                    'TYPEK': mk_code, 'year': roc_y, 'month': '%02d' % cm,
                }).encode('utf-8')
                raw = do_fetch(MOPS_CONF_URL, kind='mops', data=body, headers=mops_headers, req_timeout=mops_timeout)
                save_bytes(raw_root / raw_name, raw)
                conf_status = _verify_mops_conf_period(raw, roc_y, cm)
                conf_evs = _parse_mops_conf_html(raw, window_set)
                ev.update(conf_evs)
                record(field, MOPS_CONF_SRC, '%d-%02d' % (cy, cm), conf_status, raw_name=raw_name, digest=sha256_hex(raw), count=len(conf_evs))
            except Exception as err:
                record(field, MOPS_CONF_SRC, '%d-%02d' % (cy, cm), 'failed', reason=str(err))

    # 3f. 股東會
    mtg_l = opt_json('上市股東會', TWSE_MTG, d1, 'mtg-l.json', date_extractor=lambda o: _first_row_date(o, '出表日期'))
    mtg_o = opt_json('上櫃股東會', TPEX_MTG, d1, 'mtg-o.json', date_extractor=lambda o: _first_row_date(o, '出表日期'))

    # 3g. 重大公告（可缺）
    news_l = opt_json('上市重大公告', TWSE_NEWS, d1, 'news-l.json', date_extractor=lambda o: _first_row_date(o, '發言日期'))
    news_o = opt_json('上櫃重大公告', TPEX_NEWS, d1, 'news-o.json', date_extractor=lambda o: _first_row_date(o, '發言日期'))

    # 3g2. 處置股票（可缺；僅列處置期間碰到下週窗口的普通股，不列權證／可轉債）
    disposal_rows = []
    disposal_missing = []
    fetch_day = clock().astimezone(TAIPEI).date().isoformat()
    punish_min = dates['prev_trading_of_last']
    punish_max = fetch_day if fetch_day >= d1 else air_date
    twse_punish_date = None
    twse_punish_has_update = False
    tpex_disp_date = None
    punish_l = opt_json(
        '上市處置股票', TWSE_PUNISH, d1, 'punish-l.json',
        date_extractor=lambda o: _parse_twse_punish_date(o, punish_min, punish_max, fetch_day)[0],
    )
    if punish_l is None:
        rsn = (_replay['by_field']['上市處置股票'][0].get('原因') or '') if _replay else ''
        disposal_missing.append(('上市處置股票（缺件：%s）' % rsn[5:]) if rsn.startswith('解析失敗：') else '上市處置股票（缺件）')
    else:
        p_day = ((_replay['by_field']['上市處置股票'][0].get('抓取時間') or '')[:10] or fetch_day) if _replay else fetch_day
        twse_punish_date, twse_punish_has_update = _parse_twse_punish_date(punish_l, punish_min, max(punish_max, p_day), p_day)
        if window_days:
            try:
                disposal_rows.extend(_parse_twse_punish_rows(punish_l, window_days[0], window_days[-1]))
            except Exception as err:
                mark_source_failed('上市處置股票', '解析失敗：%s' % err)
                disposal_missing.append('上市處置股票（缺件：%s）' % err)
                twse_punish_date, twse_punish_has_update = None, False
        if not _replay and twse_punish_date and not twse_punish_has_update:
            i = next(i for i in range(len(sources) - 1, -1, -1) if sources[i].get('欄位') == '上市處置股票')
            sources[i] = dict(p for k, v in sources[i].items() for p in ([(k, v), ('資料日說明', '查詢日（官網未寫更新日）')] if k == '資料日' else [(k, v)]))
    disposal_o = opt_json(
        '上櫃處置股票', TPEX_DISPOSAL, d1, 'disposal-o.json',
        date_extractor=lambda o: _latest_row_date(o, 'Date'),
    )
    if disposal_o is None:
        rsn = (_replay['by_field']['上櫃處置股票'][0].get('原因') or '') if _replay else ''
        disposal_missing.append(('上櫃處置股票（缺件：%s）' % rsn[5:]) if rsn.startswith('解析失敗：') else '上櫃處置股票（缺件）')
    else:
        tpex_disp_date = _latest_row_date(disposal_o, 'Date')
        if window_days:
            try:
                disposal_rows.extend(_parse_tpex_disposal_rows(disposal_o, window_days[0], window_days[-1]))
            except Exception as err:
                mark_source_failed('上櫃處置股票', '解析失敗：%s' % err)
                disposal_missing.append('上櫃處置股票（缺件：%s）' % err)
                tpex_disp_date = None
    if disposal_rows:
        dedup_disp = {}
        for dr in disposal_rows:
            dk = (dr['code'], dr['market'])
            prev_dr = dedup_disp.get(dk)
            if prev_dr is None or (dr['end'], dr['start']) > (prev_dr['end'], prev_dr['start']):
                dedup_disp[dk] = dr
        disposal_rows = sorted(dedup_disp.values(), key=lambda x: x['code'])

    # 3h. 季損益彙總表（歷史季別抓過就走快取，不重抓）
    cur_y, cur_q = latest_quarter_for(d1)
    needed_periods = [(cur_y, cur_q), (cur_y - 1, cur_q)]
    if cur_q > 1:
        needed_periods += [(cur_y, cur_q - 1), (cur_y - 1, cur_q - 1)]
    inc = {}
    inc_headers = {'User-Agent': UA, 'Referer': MOPS_INC_SRC, 'Content-Type': 'application/x-www-form-urlencoded'}
    for py, pq in needed_periods:
        roc_y = ad_to_roc(py)
        for mk_code in ('sii', 'otc'):
            field = '%s季損益 %dQ%d' % ('上市' if mk_code == 'sii' else '上櫃', py, pq)
            raw_name = 'inc-%s-%dQ%d.html' % (mk_code, roc_y, pq)
            if _replay:
                raw = _replay_get(field)
                for code, vals in (_parse_mops_inc_html(raw).items() if raw is not None else ()):
                    inc[(code, py, pq)] = vals
                continue
            cfile = cache_root / raw_name
            is_hist = (py, pq) != (cur_y, cur_q)
            if is_hist and cfile.is_file():
                raw = cfile.read_bytes()
                if _valid_mops_inc_html(raw):
                    try:
                        _verify_mops_inc_period(raw, roc_y, pq)
                        parsed = _parse_mops_inc_html(raw)
                        for code, vals in parsed.items():
                            inc[(code, py, pq)] = vals
                        record(field, MOPS_INC_SRC, '%d%s' % (py, Q_LABEL[pq]), 'cached', fetched_at=file_mtime_iso(cfile), raw_name=raw_name, digest=sha256_hex(raw), count=len(parsed))
                        continue
                    except ValueError:
                        pass
            def _try_fallback_cache(err_msg):
                if not cfile.is_file():
                    return False
                try:
                    raw = cfile.read_bytes()
                    if not _valid_mops_inc_html(raw):
                        return False
                    _verify_mops_inc_period(raw, roc_y, pq)
                    parsed = _parse_mops_inc_html(raw)
                    for code, vals in parsed.items():
                        inc[(code, py, pq)] = vals
                    save_bytes(raw_root / raw_name, raw)
                    cached_at = file_mtime_iso(cfile)
                    record(
                        field, MOPS_INC_SRC, '%d%s' % (py, Q_LABEL[pq]), 'cached_fallback',
                        fetched_at=cached_at, raw_name=raw_name, digest=sha256_hex(raw),
                        reason='重抓失敗，改用 %s 快取：%s' % (cached_at, err_msg), count=len(parsed),
                    )
                    return True
                except Exception:
                    return False

            if over_deadline():
                if not _try_fallback_cache('超過時限未抓'):
                    record(field, MOPS_INC_SRC, '%d%s' % (py, Q_LABEL[pq]), 'failed', reason='超過時限未抓')
                continue
            try:
                body = urllib.parse.urlencode({
                    'encodeURIComponent': 1, 'step': 1, 'firstin': 1, 'off': 1,
                    'isQuery': 'Y', 'TYPEK': mk_code, 'year': roc_y, 'season': '%02d' % pq,
                }).encode('utf-8')
                raw = do_fetch(MOPS_INC_URL, kind='mops', data=body, headers=inc_headers, req_timeout=mops_timeout)
                if not _valid_mops_inc_html(raw):
                    raise ValueError('MOPS 季損益回傳列數不足：%s' % raw_name)
                inc_status = _verify_mops_inc_period(raw, roc_y, pq)
                save_bytes(raw_root / raw_name, raw)
                save_bytes(cfile, raw)
                parsed = _parse_mops_inc_html(raw)
                for code, vals in parsed.items():
                    inc[(code, py, pq)] = vals
                record(field, MOPS_INC_SRC, '%d%s' % (py, Q_LABEL[pq]), inc_status, raw_name=raw_name, digest=sha256_hex(raw), count=len(parsed))
            except Exception as err:
                if not _try_fallback_cache(str(err)):
                    record(field, MOPS_INC_SRC, '%d%s' % (py, Q_LABEL[pq]), 'failed', reason=str(err))

    # 4. 母體整理
    roster_codes = {c for c in co if re.fullmatch(r'[1-9]\d{3}', c)}
    quote_codes = {c for c in (q0.keys() | q1.keys()) if re.fullmatch(r'[1-9]\d{3}', c)}
    extra = sorted(
        c for c in quote_codes
        if c not in roster_codes and not (q1.get(c) or q0[c])[0].endswith('-DR')
    )
    for c in extra:
        co[c] = ((q1.get(c) or q0[c])[0], (q1.get(c) or q0[c])[2])
    univ = sorted(roster_codes | set(extra))

    # 5. 組表：全市場
    if isinstance(ex_o, list):
        try:
            exw_o = {}
            for r in ex_o:
                d = parse_roc_date(r.get('ExRrightsExDividendDate'))
                code = str(r.get('SecuritiesCompanyCode') or '').strip()
                if in_return_window(d, d0, d1):
                    exw_o[code] = d
            exw.update(exw_o)
        except Exception as err:
            mark_source_failed('上櫃除權息預告', '解析失敗：%s' % err)

    market_rows = []
    line = {}
    miss_close = []
    alias_diff = 0
    for c in univ:
        nm, mk = co[c]
        a, b = q0.get(c), q1.get(c)
        p0, p1 = (a[1] if a else None), (b[1] if b else None)
        notes = []
        if b and b[2] != mk:
            mk = b[2]
            notes.append('市場照行情表')
        qn = (b or a or (nm,))[0]
        if qn != nm:
            notes.append('公司名冊寫「%s」' % nm)
            nm = qn
            alias_diff += 1
        if c in extra and roster_codes:
            notes.append('公司名冊沒有這檔')
        chg_str, bucket = weekly_price_change_and_bucket(p0, p1)
        if chg_str == NO:
            miss_close.append(c)
            notes.append('有一天沒有成交或沒有掛牌')
        if c in exw:
            notes.append('%s 除權息，漲跌沒有還原' % exw[c][5:])

        fl_complete = twse_flow_complete if mk == '上市' else tpex_flow_complete
        fl_ok_days = twse_ok_days if mk == '上市' else tpex_ok_days
        fl_src = twse_fl if mk == '上市' else tpex_fl
        if fl_complete:
            present = [fl_src[d][c] for d in week_days if c in fl_src[d]]
            # 埋伏週表先加總整週股數再取整張，外資含外資自營。掃描排除，飆漲前籌碼研究分列。
            totals = [shares_to_whole_lots(sum(v[i] for v in present)) for i in range(4)] if present else [0, 0, 0, 0]
            f_daily = daily_lots(fl_src, fl_ok_days, week_days, c, 0)
            t_daily = daily_lots(fl_src, fl_ok_days, week_days, c, 1)
            fl_cols = [*totals, f_daily, t_daily]
        elif fl_ok_days:
            f_daily = daily_lots(fl_src, fl_ok_days, week_days, c, 0)
            t_daily = daily_lots(fl_src, fl_ok_days, week_days, c, 1)
            fl_cols = [NO, NO, NO, NO, f_daily, t_daily]
        else:
            fl_cols = [NO, NO, NO, NO, NO, NO]

        ind = (rev.get(c) or {}).get('產業別') or NO
        line[c] = (nm, mk, chg_str, bucket)
        market_rows.append([
            c, nm, mk, ind, fmt_price(p0), fmt_price(p1), chg_str, bucket, *fl_cols, '；'.join(notes),
        ])

    files_meta = {}
    out.mkdir(parents=True, exist_ok=True)
    files_meta['market'] = _write_csv(
        out / '6-選股料-1-全市場.csv',
        [
            '代號', '名稱', '市場', '產業', '%s收盤' % d0, '%s收盤' % d1, '這週漲跌%', '屬於',
            '外資買賣超(張)', '投信買賣超(張)', '自營商買賣超(張)', '三大法人合計(張)',
            '外資每日(張)', '投信每日(張)', '備註',
        ],
        market_rows,
    )

    # 6. 組表：下週事件
    if isinstance(ex_l, dict):
        try:
            raw_ex_l = ex_l.get('data')
            if raw_ex_l is None:
                raw_ex_l = []
            elif not isinstance(raw_ex_l, list):
                raise ValueError('TWT48U data 格式不符')
            parsed_ev = set()
            for r in raw_ex_l:
                if not isinstance(r, list):
                    raise ValueError('TWT48U 資料列格式不符')
                d = parse_roc_date(r[0]) if len(r) > 7 else None
                c = str(r[1]).strip() if len(r) > 1 else ''
                if include_single_day_event(d, c, window_set, co):
                    cash = dec(re.sub(r'<[^>]+>', '', str(r[7])))
                    sr = dec(re.sub(r'<[^>]+>', '', str(r[4])))
                    cr = dec(re.sub(r'<[^>]+>', '', str(r[5])))
                    txt = '%s；現金股利 %s；無償配股率 %s；現金增資配股率 %s' % (
                        r[3],
                        format_cash_dividend(cash),
                        format_ratio_or_zero(sr),
                        format_ratio_or_zero(cr),
                    )
                    parsed_ev.add((d, c, '除權息', '', txt, TWSE_EX_NEXT_SRC))
            ev.update(parsed_ev)
        except Exception as err:
            mark_source_failed('上市除權息預告', '解析失敗：%s' % err)
    if isinstance(ex_o, list):
        try:
            parsed_ev = set()
            for r in ex_o:
                d = parse_roc_date(r.get('ExRrightsExDividendDate'))
                c = str(r.get('SecuritiesCompanyCode') or '').strip()
                if include_single_day_event(d, c, window_set, co):
                    cash = dec(r.get('CashDividend'))
                    sr = dec(r.get('StockDividendRatio'))
                    cr = dec(r.get('SubscriptionRatioToNewSharesIssued'))
                    ex_kind = r.get('ExRrightsExDividend', '')
                    txt = '%s；現金股利 %s；無償配股率 %s；現金增資配股率 %s' % (
                        ex_kind,
                        format_cash_dividend(cash, ex_kind),
                        format_ratio_or_zero(sr),
                        format_ratio_or_zero(cr),
                    )
                    parsed_ev.add((d, c, '除權息', '', txt, TPEX_EX))
            ev.update(parsed_ev)
        except Exception as err:
            mark_source_failed('上櫃除權息預告', '解析失敗：%s' % err)
    for field, data, src_url in (('上市股東會', mtg_l, TWSE_MTG), ('上櫃股東會', mtg_o, TPEX_MTG)):
        if isinstance(data, list):
            try:
                for r in data:
                    d = parse_roc_date(r.get('開會日期'))
                    c = str(r.get('公司代號') or '').strip()
                    if include_single_day_event(d, c, window_set, co):
                        txt = '%s；改選董監：%s' % (r.get('股東常(臨時)會', ''), r.get('是否改選董監', ''))
                        ev.add((d, c, '股東會', '', txt, src_url))
            except Exception as err:
                mark_source_failed(field, '解析失敗：%s' % err)

    def info(code):
        return line.get(code, (co[code][0], co[code][1], NO, NO))

    event_rows = []
    for d, c, kind, tm, txt, url in sorted(ev):
        if c not in co:
            continue
        nm, mk, chg_s, bkt = info(c)
        event_rows.append([d, c, nm, mk, kind, tm or NO, txt or NO, url, chg_s, bkt])
    files_meta['events'] = _write_csv(
        out / '6-選股料-2-下週事件.csv',
        ['日期', '代號', '名稱', '市場', '事件', '時間', '內容', '出處', '這週漲跌%', '屬於'],
        event_rows,
    )

    # 7. 組表：財報（欄名全部動態產生）
    if rev_ym is not None:
        ry, rm = rev_ym
    else:
        ld = dt.date.fromisoformat(d1)
        prev_m = (ld.replace(day=1) - dt.timedelta(days=1))
        ry, rm = prev_m.year, prev_m.month
    rev_head = [
        '%d年%d月營收(千元)' % (ry, rm),
        '%d年%d月營收(千元)' % (ry - 1, rm),
        '%d月營收年增%%' % rm,
        '%d年1到%d月營收(千元)' % (ry, rm),
        '1到%d月營收年增%%' % rm,
    ]
    q_name = Q_LABEL[cur_q]
    f3 = lambda prefix: [prefix + '營收(千元)', prefix + '毛利率%', prefix + '營益率%']
    fin_head = ['代號', '名稱', '市場', *rev_head, *f3('%d%s' % (cur_y, q_name)), *f3('%d%s' % (cur_y - 1, q_name)), '%s營收年增%%' % q_name]
    if cur_q > 1:
        cum_name = CUM_LABEL[cur_q]
        fin_head += [*f3('%d%s' % (cur_y, cum_name)), *f3('%d%s' % (cur_y - 1, cum_name)), '%s營收年增%%' % cum_name]
    fin_head.append('備註')

    def single_q(code, y):
        if cur_q == 1:
            row = inc.get((code, y, 1))
            return row[:3] if row else (None, None, None)
        a = inc.get((code, y, cur_q))
        b = inc.get((code, y, cur_q - 1))
        if not a or not b:
            return (None, None, None)
        return tuple(a[i] - b[i] if a[i] is not None and b[i] is not None else None for i in range(3))

    def fin_triplet(v):
        if v[0] is None:
            return [NO, NO, NO]
        if v[0] <= 0:
            return [fmt_dec(v[0], 0), NO, NO]
        return [fmt_dec(v[0], 0), fmt_ratio(v[1], v[0]), fmt_ratio(v[2], v[0])]

    fin_rows = []
    neg_q = 0
    for c in univ:
        r = rev.get(c)
        if r:
            m0 = dec(r.get('營業收入-當月營收'))
            m1 = dec(r.get('營業收入-去年當月營收'))
            mc0 = dec(r.get('累計營業收入-當月累計營收'))
            mc1 = dec(r.get('累計營業收入-去年累計營收'))
            rev_cols = [fmt_dec(m0, 0), fmt_dec(m1, 0), fmt_yoy(m0, m1), fmt_dec(mc0, 0), fmt_yoy(mc0, mc1)]
        else:
            rev_cols = [NO, NO, NO, NO, NO]
        a = inc.get((c, cur_y, cur_q), (None, None, None, False))
        b = inc.get((c, cur_y - 1, cur_q), (None, None, None, False))
        s = single_q(c, cur_y)
        t = single_q(c, cur_y - 1)
        notes = []
        if a[0] is None:
            notes.append('沒有%s損益' % q_name)
        elif not a[3]:
            notes.append('金融業或特殊格式，沒有毛利')
        if r and (r.get('備註') or '-').strip() not in ('-', ''):
            notes.append('%d月營收備註：%s' % (rm, clean_ws(r['備註'])[:80]))
        if (s[0] is not None and s[0] < 0) or (t[0] is not None and t[0] < 0):
            neg_q += 1
            notes.append('單季營收相減是負的（公司重編或沖銷），不能拿來比')
        nm, mk = info(c)[:2]
        row = [c, nm, mk, *rev_cols, *fin_triplet(s), *fin_triplet(t), fmt_yoy(s[0], t[0])]
        if cur_q > 1:
            row += [*fin_triplet(a), *fin_triplet(b), fmt_yoy(a[0], b[0])]
        row.append('；'.join(notes))
        fin_rows.append(row)
    files_meta['financials'] = _write_csv(out / '6-選股料-3-財報.csv', fin_head, fin_rows)

    # 8. 組表：重大公告（可缺）
    news_rows = []
    for field, data, url, code_key, subj_key in (
        ('上市重大公告', news_l, TWSE_NEWS, '公司代號', '主旨 '),
        ('上櫃重大公告', news_o, TPEX_NEWS, 'SecuritiesCompanyCode', '主旨'),
    ):
        if isinstance(data, list):
            try:
                parsed = []
                for r in data:
                    c = str(r.get(code_key) or '').strip()
                    if c not in co:
                        continue
                    subj = r.get(subj_key)
                    if subj is None:
                        subj = r.get(subj_key.strip(), '')
                    nm, mk = info(c)[:2]
                    parsed.append([
                        parse_roc_date(r.get('發言日期')) or NO,
                        c, nm, mk, clean_ws(subj), str(r.get('符合條款') or NO),
                        parse_roc_date(r.get('事實發生日')) or NO,
                        clean_ws(r.get('說明'))[:300], url,
                    ])
                news_rows.extend(parsed)
            except Exception as err:
                mark_source_failed(field, '解析失敗：%s' % err)
    news_dates = sorted({r[0] for r in news_rows if r[0] and r[0] != NO})
    if news_rows or isinstance(news_l, list) or isinstance(news_o, list):
        files_meta['news'] = _write_csv(
            out / '6-選股料-4-重大公告.csv',
            ['發言日', '代號', '名稱', '市場', '主旨', '符合條款', '事實發生日', '說明（前 300 字）', '出處'],
            sorted(news_rows),
        )

    # 8b. 組表：備用輕量檔（一列一件下週事件，併入全市場與財報欄位）
    mk_head = [
        '代號', '名稱', '市場', '產業', '%s收盤' % d0, '%s收盤' % d1, '這週漲跌%', '屬於',
        '外資買賣超(張)', '投信買賣超(張)', '自營商買賣超(張)', '三大法人合計(張)',
        '外資每日(張)', '投信每日(張)', '備註',
    ]
    mk_map = {r[0]: dict(zip(mk_head, r)) for r in market_rows}
    fin_map = {r[0]: dict(zip(fin_head, r)) for r in fin_rows}
    light_e = ['日期', '代號', '名稱', '市場', '事件', '時間', '內容', '出處']
    light_m = ['產業', '%s收盤' % d0, '%s收盤' % d1, '這週漲跌%', '屬於', '外資買賣超(張)', '投信買賣超(張)', '外資每日(張)', '投信每日(張)', '備註']
    light_f = [
        '%d月營收年增%%' % rm,
        *f3('%d%s' % (cur_y, q_name)),
        *f3('%d%s' % (cur_y - 1, q_name)),
        '%s營收年增%%' % q_name,
    ]
    ev_head = ['日期', '代號', '名稱', '市場', '事件', '時間', '內容', '出處', '這週漲跌%', '屬於']
    light_rows = []
    for er in event_rows:
        ed = dict(zip(ev_head, er))
        md_row = mk_map.get(ed['代號'], {})
        fd_row = fin_map.get(ed['代號'], {})
        light_rows.append(
            [ed.get(k, NO) for k in light_e]
            + [md_row.get(k, NO) for k in light_m]
            + [fd_row.get(k, NO) for k in light_f]
            + [fd_row.get('備註', NO)]
        )
    files_meta['light'] = _write_csv(
        out / '6-選股料-5-備用輕量.csv',
        light_e + light_m + light_f + ['財報備註'],
        light_rows,
    )

    # 9. 產生先看說明.md
    failed_sources = [s for s in sources if s.get('狀態') == 'failed']
    fallback_sources = [s for s in sources if s.get('狀態') == 'cached_fallback']
    unverified_empty = [s for s in sources if s.get('狀態') == 'ok_未核日期' and s.get('筆數', 0) == 0]
    title_prefix = (episode.upper() + ' ') if episode else ''
    md_lines = [
        '# %s選股料（播出日 %s，收盤日 %s）：先看這張' % (title_prefix, air_date, d1),
        '',
        '資料到 %s 收盤。這包只有資料，照代號或日期排，**沒有排名、沒有推薦，也沒有替你選**。' % wd_label(d1),
        '開獎起訖日：%s 收盤到 %s 收盤（從本週收盤日算到下一個播出日 %s 之前最後一個收盤日）。' % (wd_label(d1), wd_label(settle_end_date), wd_label(next_air_date)),
        '',
        '| 檔名 | 裡面是什麼 | 筆數 |',
        '|---|---|---|',
        '| `6-選股料-1-全市場.csv` | 上市、上櫃每檔一列：%s 和 %s 收盤、這週漲跌、反轉／安靜／動能、法人買賣超 | %d |' % (md_date(d0), md_date(d1), files_meta['market']['rows']),
        '| `6-選股料-2-下週事件.csv` | %s 到 %s 的法說會、股東會、除權息，附出處 | %d |' % (md_date(window_days[0]) if window_days else NO, md_date(window_days[-1]) if window_days else NO, files_meta['events']['rows']),
        '| `6-選股料-3-財報.csv` | %d 月營收和年增、%d %s 營收／毛利率／營益率，旁邊就是去年同季 | %d |' % (rm, cur_y, q_name, files_meta['financials']['rows']),
    ]
    if 'news' in files_meta:
        md_lines.append('| `6-選股料-4-重大公告.csv` | 重大公告 | %d |' % files_meta['news']['rows'])
    md_lines.append('| `6-選股料-5-備用輕量.csv` | 下週事件＋該檔收盤／法人／財報合併輕量版 | %d |' % files_meta['light']['rows'])
    md_lines += [
        '| `6-選股料-0-資料說明.json` | 每一欄的來源網址、資料日、抓取時間和檔案指紋。給工具看的 | |',
        '',
        '## 怎麼用',
        '- 找候選走兩條路：一條從「下週事件」開始，一條從同一條供應鏈開始。兩條都要有。',
        '- 「產業」是官方的大分類，不等於同一條供應鏈，供應鏈要你自己判斷。',
        '- **法人買賣超只能用來剔除，不能當選股理由。**',
        '- 漲跌是兩個收盤直接相除，沒有還原除權息；這週有除權息的，備註有寫。漲超過 3% 是動能，不能放進偷偷埋伏；跌超過 3% 是反轉；中間是安靜。',
        '- 寫「沒有」代表官方沒有這個數字，或是這次沒抓到（看下面「已經知道缺的」），不要當成 0。',
        '',
        '## 已經知道缺的',
    ]
    if not institutional_complete:
        for mk_name, ok_days, site in (('上市', twse_ok_days, '證交所官網'), ('上櫃', tpex_ok_days, '櫃買官網')):
            miss_days = [d for d in week_days if d not in ok_days]
            if not miss_days:
                continue
            have_days = [d for d in week_days if d in ok_days]
            miss_str = '、'.join(wd_short(d) for d in miss_days)
            have_note = ('每日欄已有 %s。' % fmt_day_span(have_days)) if have_days else ''
            if feed_number == 2:
                md_lines.append('- %s三大法人到 18:40 仍缺 %s（今日無下一包），整週合計四欄寫「沒有」。%s' % (mk_name, miss_str, have_note))
            elif mk_name == '上市' and miss_days == [d1]:
                if not _replay and feed_number == 1 and d1 == fetch_day and tpex_flow_complete:
                    md_lines.append('- 上市三大法人缺 %s，證交所大約 16:15 後才公布；16:17 到 16:50 之間會自動補一版到同一個位置；`6-選股料-0-資料說明.json` 的 `generated_at` 變新，就%s個檔全部重新下載。%s' % (wd_short(d1), '七' if 'news' in files_meta else '六', have_note))
                else:
                    md_lines.append('- 上市三大法人缺 %s，證交所大約 16:15 後才公布；要用就到證交所官網補那一天，或等 18:40 那包。%s' % (wd_short(d1), have_note))
            else:
                md_lines.append('- %s三大法人缺 %s，整週合計四欄寫「沒有」；要用就到%s補缺的日子，或等 18:40 那包。%s' % (mk_name, miss_str, site, have_note))
    if _replay:
        md_lines.append('- 上市三大法人 %s是 %s 抓的版本，證交所晚上會修正；18:40 那包會用晚上版更新，請留意 `6-選股料-0-資料說明.json` 的抓取時間。' % (wd_short(d1), _replay['t86_fetched_at'][11:16]))
    else:
        md_lines.append('- 最後交易日（%s）的投信／三大法人數字，證交所晚上仍可能修正，請留意 `6-選股料-0-資料說明.json` 的抓取時間。' % d1)
    if 'news' not in files_meta:
        md_lines.append('- 重大公告這次沒有抓到，略過 `6-選股料-4-重大公告.csv`。')
    elif news_dates:
        md_lines.append('- 重大公告官方一次只給一天，這份是 %s 的。' % '、'.join(news_dates))
    else:
        md_lines.append('- 重大公告官方一次只給一天，這份沒有列出任何公告。')
    if exw_l_failed or ex_o is None:
        md_lines.append('- 這週除權息沒抓到，漲跌可能沒有還原。')
    if miss_close:
        md_lines.append('- 有 %d 檔缺其中一天的收盤（沒有成交或沒有掛牌），漲跌寫「沒有」。' % len(miss_close))
    if neg_q:
        md_lines.append('- 有 %d 家單季營收相減是負的（公司重編或沖銷），備註有寫，不要拿來比。' % neg_q)
    if alias_diff:
        md_lines.append('- 有 %d 檔的名稱，行情表和公司名冊寫法不同。表裡用行情表的名稱，備註寫名冊的。稿子請照行情表的名稱。' % alias_diff)
    for s in fallback_sources:
        md_lines.append('- %s 本輪重抓失敗，改用 %s 快取（%s）。' % (s['欄位'], s.get('抓取時間', '未知'), s.get('原因', '')))
    for s in failed_sources:
        md_lines.append('- %s 抓取失敗：%s' % (s['欄位'], s.get('原因', '未知')))
    for s in unverified_empty:
        md_lines.append('- %s 未核日期且 0 筆，請確認是否缺資料。' % s['欄位'])
    md_lines.append('- 法說會和股東會是公司已經公告的，之後還會增加或改期。')
    disp_parts = []
    if twse_punish_date:
        if twse_punish_has_update:
            disp_parts.append('證交所 %s 更新' % md_date(twse_punish_date))
        else:
            disp_parts.append('證交所 %s 查詢，官網沒寫更新日' % md_date(twse_punish_date))
    if tpex_disp_date:
        disp_parts.append('櫃買最新公布 %s' % md_date(tpex_disp_date))
    disp_heading = '；'.join(disp_parts) if disp_parts else '缺件'
    md_lines += [
        '',
        '## 處置股票（%s）' % disp_heading,
        '',
    ]
    if disposal_missing:
        md_lines.append('缺件：%s。' % '、'.join(disposal_missing))
        md_lines.append('')
    if window_days:
        if len(disposal_missing) == 2:
            md_lines.append('本次處置名單兩市場皆缺件，未列出。')
        elif disposal_rows:
            md_lines.append('下週 %d 個交易日（%s 到 %s）還在處置期的股票，照代號排，共 %d 檔。權證和可轉債沒有列。' % (
                len(window_days), md_date(window_days[0]), md_date(window_days[-1]), len(disposal_rows)))
            md_lines += ['', '| 代號 | 名稱 | 市場 | 處置期間 | 撮合 |', '|---|---|---|---|---|']
            for dr in disposal_rows:
                md_lines.append('| %s | %s | %s | %s 到 %s | %s |' % (
                    dr['code'], dr['name'], dr['market'], md_date(dr['start']), md_date(dr['end']), dr['interval']))
        else:
            md_lines.append('下週 %d 個交易日（%s 到 %s）目前名單沒有碰到處置期的普通股。權證和可轉債沒有列。' % (
                len(window_days), md_date(window_days[0]), md_date(window_days[-1])))
    if twse_punish_date and not twse_punish_has_update:
        twse_note = '證交所 %s 查詢，官網沒寫更新日' % md_date(twse_punish_date)
        if tpex_disp_date:
            not_listed_line = '- 不在表上，只代表當時名單上沒有（%s；上櫃 %s 以前沒有被公布）；之後還可能有新的。' % (
                twse_note, md_date(tpex_disp_date))
        else:
            not_listed_line = '- 不在表上，只代表當時名單上沒有（%s）；之後還可能有新的。' % twse_note
    else:
        not_listed_parts = []
        if twse_punish_date:
            not_listed_parts.append('上市 %s' % md_date(twse_punish_date))
        if tpex_disp_date:
            not_listed_parts.append('上櫃 %s' % md_date(tpex_disp_date))
        not_listed_line = (
            '- 不在表上，只代表 %s 以前沒有被公布；之後還可能有新的。' % '、'.join(not_listed_parts)
            if not_listed_parts else
            '- 本次處置名單缺件，請自行查證交所與櫃買公告。'
        )
    md_lines += [
        '',
        '- 處置就是交易所因為漲跌或成交異常，改成隔幾分鐘才撮合一次，買賣會比較不順。這張表只講事實，要不要避開由你判斷。',
        not_listed_line,
        '- 工具不會查這張表，選定的股票請自己對一次。',
    ]
    if twse_punish_date and not twse_punish_has_update and not (punish_l.get('data') or []):
        md_lines.append('- 上市處置表官網沒寫更新日且為 0 筆，請自行確認。')
    (out / '6-選股料-0-先看說明.md').write_text('\n'.join(md_lines) + '\n', encoding='utf-8')

    if _replay:
        f_dir, f_files = _replay['first_dir'], _replay['first_meta']['files']
        bad = 'news' if ('news' in files_meta) != ('news' in f_files) else next(
            (files_meta[k]['name'] for k in ('events', 'financials', 'news')
             if k in files_meta and (out / files_meta[k]['name']).read_bytes() != (f_dir / files_meta[k]['name']).read_bytes()),
            None,
        )
        if bad:
            for p in out.glob('6-選股料-*'):
                p.unlink(missing_ok=True)
            raise RuntimeError('REFETCH_INVARIANT_MISMATCH: %s' % bad)

    # 10. 最後才寫資料說明.json（中斷時不會看起來像完整包）
    manifest = {
        'schema': AMBUSH_DATA_SCHEMA,
        'prev_close_date': d0,
        'last_close_date': d1,
        'settle_end_date': settle_end_date,
        'week_days': week_days,
        'window_days': window_days,
        'generated_at': ts_now(),
        'institutional_complete': institutional_complete,
        'files': files_meta,
        'sources': sources,
    }
    (out / '6-選股料-0-資料說明.json').write_text(
        json.dumps(manifest, ensure_ascii=False, indent=1) + '\n',
        encoding='utf-8',
    )
    return manifest


def refetch_ambush_data(
    first_dir, out_dir, air_date=None, cache_dir=None, holiday_files=None, episode=None,
    timeout=30.0, fetcher=None, sleep=None, now_taipei=None, poll=True, poll_interval=120.0,
):
    """以第一版已驗證原始檔重算，僅連網輪詢抓今天的上市三大法人（T86）。"""
    fetch, sleeper, clock = fetcher or default_fetcher, sleep or time.sleep, now_taipei or default_now_taipei
    f_dir, o_dir = Path(first_dir), Path(out_dir)
    if f_dir.resolve() == o_dir.resolve():
        raise ValueError('--out 不可以與 --refetch-from 相同')
    cache_root = Path(cache_dir) if cache_dir else (f_dir / '.raw-run')
    loaded = _load_v1_sources(f_dir, cache_root, holiday_files=holiday_files)
    d1 = loaded['meta']['last_close_date']
    guide_p = f_dir / '6-選股料-0-先看說明.md'
    if (not air_date or not episode) and guide_p.is_file():
        head = guide_p.read_text(encoding='utf-8').splitlines()[0] if guide_p.stat().st_size else ''
        if not air_date and (m := re.search(r'播出日 (\d{4}-\d{2}-\d{2})', head)):
            air_date = m.group(1)
        if not episode and (m := re.match(r'^# ([A-Za-z]+\d+) 選股料（', head)):
            episode = m.group(1).lower()
    air_date = air_date or d1
    co_pair = loaded['by_field'].get('上市公司名冊')
    twse_roster = ({str(x['公司代號']).strip() for x in json.loads(co_pair[1].decode('utf-8')) if re.fullmatch(r'[1-9]\d{3}', str(x['公司代號']).strip())}
                   if co_pair and co_pair[1] is not None else set())
    day = dt.date.fromisoformat(d1)
    t_1617 = dt.datetime.combine(day, dt.time(16, 17), TAIPEI)
    t_1631 = dt.datetime.combine(day, dt.time(16, 31), TAIPEI)
    t_1645 = dt.datetime.combine(day, dt.time(16, 45), TAIPEI)
    now_tp = clock().astimezone(TAIPEI)
    if poll and now_tp > t_1645:
        print(json.dumps({'status': 'SKIPPED', 'air_date': air_date, 'last_close_date': d1, 'attempts': 0, 'reason': 'after_1645'}, ensure_ascii=False), file=sys.stderr, flush=True)
        return None
    single_shot = (not poll) or (now_tp > t_1631)
    if single_shot:
        targets = [now_tp]
    elif poll_interval <= 0:
        raise ValueError('poll_interval 必須大於 0')
    else:
        step, grid, cur = dt.timedelta(seconds=poll_interval), [], t_1617
        while cur <= t_1631: grid.append(cur); cur += step
        targets = ([now_tp] + [t for t in grid if t > now_tp]) if now_tp > t_1617 else grid
    t86_url, t86_raw, t86_at, attempts, last_err = TWSE_T86.format(ymd=d1.replace('-', '')), None, None, 0, ''
    for target in targets:
        wait_s = (target - clock().astimezone(TAIPEI)).total_seconds() if poll else 0.0
        if wait_s > 0:
            sleeper(wait_s)
        cur_tp = clock().astimezone(TAIPEI)
        if poll and cur_tp > (t_1645 if single_shot else t_1631 + dt.timedelta(seconds=30)):
            break
        attempts += 1
        try:
            cand = fetch(t86_url, data=None, headers={'User-Agent': UA}, timeout=timeout)
            _check_flow_coverage('上市', d1, _parse_twse_t86(cand, d1), twse_roster)
            t86_raw, t86_at = cand, clock().astimezone(TAIPEI).strftime('%Y-%m-%dT%H:%M:%S+08:00')
            break
        except Exception as err:
            last_err = str(err)
    if t86_raw is None:
        print(json.dumps({'status': 'NOT_READY', 'air_date': air_date, 'last_close_date': d1, 'attempts': attempts, 'reason': last_err}, ensure_ascii=False), file=sys.stderr, flush=True)
        return None
    return build_ambush_data(
        air_date=air_date, out_dir=o_dir, cache_dir=cache_root, holiday_files=holiday_files,
        episode=episode, feed_number=1, fetcher=fetcher, sleep=sleeper, now_taipei=clock,
        _replay={**loaded, 'first_dir': f_dir, 'first_meta': loaded['meta'], 't86_raw': t86_raw, 't86_fetched_at': t86_at},
    )


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--air-date', required=True, help='播出日 YYYY-MM-DD（必須是週五）')
    parser.add_argument('--out', required=True, help='輸出資料夾')
    parser.add_argument('--refetch-from', help='重算模式：第一版輸出資料夾路徑')
    parser.add_argument('--raw-dir', help='保存本輪原始抓檔的資料夾')
    parser.add_argument('--cache-dir', help='只快取不會變動的歷史檔（去年/上一季財報彙總、休市表）')
    parser.add_argument('--holidays', action='append', help='官方休市表 JSON 檔（可重複）')
    parser.add_argument('--episode', help='集數標籤（例如 EP86），寫在先看說明標題')
    parser.add_argument('--feed-number', type=int, choices=(1, 2), default=1, help='週五第幾包（1 或 2）')
    parser.add_argument('--deadline-seconds', type=float, default=0.0, help='可選來源時限（秒）；0 代表不限')
    parser.add_argument('--spacing', type=float, default=3.0, help='證交所／櫃買請求間隔（秒）')
    parser.add_argument('--mops-spacing', type=float, default=8.0, help='公開資訊觀測站請求間隔（秒）')
    parser.add_argument('--timeout', type=float, default=30.0, help='JSON 請求逾時（秒）')
    parser.add_argument('--mops-timeout', type=float, default=90.0, help='MOPS 請求逾時（秒）')
    args = parser.parse_args(argv)
    try:
        if args.refetch_from:
            manifest = refetch_ambush_data(args.refetch_from, args.out, args.air_date, args.cache_dir, args.holidays, args.episode, args.timeout)
            if manifest is None:
                return 0
        else:
            manifest = build_ambush_data(
                air_date=args.air_date, out_dir=args.out, raw_dir=args.raw_dir, cache_dir=args.cache_dir,
                holiday_files=args.holidays, episode=args.episode, feed_number=args.feed_number,
                deadline_seconds=args.deadline_seconds, spacing=args.spacing, mops_spacing=args.mops_spacing,
                timeout=args.timeout, mops_timeout=args.mops_timeout,
            )
    except Exception as err:
        print('STOPPED: %s' % err, file=sys.stderr)
        return 2
    print(json.dumps({
        'status': 'OK',
        'prev_close_date': manifest['prev_close_date'],
        'last_close_date': manifest['last_close_date'],
        'institutional_complete': manifest['institutional_complete'],
        'files': {k: v['rows'] for k, v in manifest['files'].items()},
    }, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
