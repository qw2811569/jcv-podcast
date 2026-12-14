#!/usr/bin/env python3
"""Portable official Taiwan market data; Python standard library only."""
import argparse
import datetime as dt
import hashlib
import http.client
from html.parser import HTMLParser
import json
import math
from pathlib import Path
import re
import time
import urllib.error
import urllib.parse
import urllib.request

VERSION = '1.1.2'
TAIPEI = dt.timezone(dt.timedelta(hours=8))
CALENDAR_FILES = {
    2026: 'trading-calendar-2026-v1.0.1.json',
    2027: 'trading-calendar-2027-v1.0.0.json',
}
UA = 'jcv-podcast-twse-fetch/1.0'
BASE = 'https://www.twse.com.tw/rwd/zh/'
FUTURES = 'https://www.taifex.com.tw/cht/3/futContractsDate'
TPEX = 'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes'
WAF = ('因為安全性考量', '您所執行的頁面無法呈現', 'Access Denied', 'ROBOTS_DENIED')


def label(value):
    day = dt.date.fromisoformat(value)
    return day.strftime('%Y-%m-%d') + '(' + ('Mon','Tue','Wed','Thu','Fri','Sat','Sun')[day.weekday()] + ')'


def timestamp():
    return dt.datetime.now(TAIPEI).isoformat(timespec='seconds')


def number(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        text = str(value).strip().replace(',', '').replace('−', '-')
        if not re.fullmatch(r'[+-]?(?:\d+(?:\.\d*)?|\.\d+)', text):
            return None
        result = float(text) if '.' in text else int(text)
        return result if math.isfinite(result) else None
    except (ValueError, OverflowError):
        return None


class Transport:
    """Serial spacing and bounded network retry; no retry of WAF or bad data."""
    def __init__(self, raw_dir=None, spacing=1.2, opener=None, sleep=time.sleep):
        self.raw_dir, self.spacing = raw_dir, spacing
        self.opener, self.sleep = opener or urllib.request.urlopen, sleep
        self.last = None

    def fetch(self, url, form=None):
        receipt = {'source_endpoint': url, 'request_form': form, 'fetched_at': timestamp(),
                   'http_status': None, 'bytes': None, 'sha256': None, 'error': None}
        raw = None
        for attempt in range(3):
            if self.last is not None:
                self.sleep(max(0, self.spacing - (time.monotonic() - self.last)))
            self.last = time.monotonic()
            try:
                data = urllib.parse.urlencode(form).encode() if form else None
                headers = {'User-Agent': UA, 'Accept': '*/*'}
                if form:
                    headers['Content-Type'] = 'application/x-www-form-urlencoded'
                request = urllib.request.Request(url, data=data, headers=headers)
                with self.opener(request, timeout=90) as response:
                    receipt['http_status'] = response.status
                    headers = getattr(response, 'headers', {})
                    receipt['content_type'] = headers.get('Content-Type', '')
                    raw = response.read(32 * 1024 * 1024 + 1)
                    expected = headers.get('Content-Length')
                    if expected is not None and len(raw) != int(expected):
                        raise http.client.IncompleteRead(raw, max(0, int(expected)-len(raw)))
                if len(raw) > 32 * 1024 * 1024:
                    raise ValueError('RESPONSE_TOO_LARGE')
                text = raw.decode('utf-8-sig', errors='replace')
                if ('text/html' in receipt['content_type'].lower() or len(raw) < 65536) and any(term in text for term in WAF):
                    receipt['error'] = text
                else:
                    receipt['error'] = None
                break
            except urllib.error.HTTPError as error:
                raw = error.read()
                receipt.update(http_status=error.code, error=str(error) + '\n' + raw.decode('utf-8', errors='replace'))
                # A WAF/robots denial is terminal even when its status is 5xx.
                scan_waf = 'text/html' in error.headers.get('Content-Type', '').lower() or len(raw) < 65536
                if (scan_waf and any(term in receipt['error'] for term in WAF)) or error.code not in (408,425,429,500,502,503,504) or attempt == 2:
                    break
                delay = number(error.headers.get('Retry-After'))
                if error.code == 429 and delay is not None and delay > 5:
                    break
                self.sleep(max((1,3)[attempt], delay or 0))
                receipt['error'] = None
            except (OSError, TimeoutError, http.client.HTTPException) as error:
                receipt['error'] = str(error)
                if attempt == 2:
                    break
                self.sleep((1,3)[attempt])
            except ValueError as error:
                receipt['error'] = str(error)
                break
        receipt['attempts'] = attempt + 1
        receipt['fetched_at'] = timestamp()
        if raw is not None:
            receipt.update(bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest())
            if self.raw_dir:
                self.raw_dir.mkdir(parents=True, exist_ok=True)
                path = self.raw_dir / (receipt['sha256'] + '.raw')
                if not path.exists():
                    path.write_bytes(raw)
                receipt['raw_file'] = path.name
        return raw, receipt


def table_rows(table):
    if not isinstance(table, dict): raise ValueError('INVALID_TABLE_TYPE')
    fields, rows = table.get('fields'), table.get('data')
    if not isinstance(fields, list) or len(fields) != len(set(fields)) or not isinstance(rows, list):
        raise ValueError('INVALID_TABLE_FIELDS_OR_DATA')
    if any(not isinstance(row, list) or len(row) != len(fields) for row in rows):
        raise ValueError('INVALID_TABLE_ROW_WIDTH')
    return [dict(zip(fields, row)) for row in rows]


def json_object(raw):
    value = json.loads(raw)
    if not isinstance(value, dict):
        raise ValueError('INVALID_JSON_TOP_LEVEL: expected object, got ' + type(value).__name__)
    return value


def twse_json(raw, day):
    value = json_object(raw)
    if value.get('stat') != 'OK':
        raise ValueError('OFFICIAL_STATUS: ' + str(value.get('stat')))
    if value.get('date') != day.replace('-', ''):
        raise ValueError('DATE_MISMATCH requested=' + label(day) + ' returned=' + str(value.get('date')))
    return value


def parse_mi(value):
    tables = value['tables']
    if not isinstance(tables, list) or any(not isinstance(t, dict) for t in tables):
        raise ValueError('INVALID_MI_TABLES')
    price = next(t for t in tables if '價格指數(臺灣證券交易所)' in t.get('title', ''))
    breadth = next(t for t in tables if '股票' in t.get('fields', []))
    turnover = next(t for t in tables if '成交統計' in t.get('fields', []))
    quote = next(t for t in tables if '收盤價' in t.get('fields', []))
    indices = [{k: (number(v) if k in ('收盤指數','漲跌點數','漲跌百分比(%)') else v)
                for k,v in row.items()} for row in table_rows(price)]
    for row in indices:
        text = re.sub(r'<[^>]*>', '', str(row.get('漲跌(+/-)', ''))).strip()
        sign = text if text in ('+', '-') else None
        points = row['漲跌點數']
        row['漲跌點數'] = None if points is None or sign is None else (-abs(points) if sign == '-' else abs(points))
        row['漲跌(+/-)'] = sign
        if sign is None: row['error'] = 'INVALID_OFFICIAL_SIGN'
    stock_breadth=[]
    for row in table_rows(breadth):
        match=re.fullmatch(r'([\d,]+)(?:\((\d+)\))?',row['股票'].strip())
        stock_breadth.append({'type':row['類型'],'raw_stock_cell':row['股票'],
                              'count':number(match[1]) if match else None,
                              'limit_count':number(match[2]) if match and match[2] else None,
                              'error':None if match else 'INVALID_OFFICIAL_STOCK_COUNT'})
    # Same stock-only breadth and price-index table as collect-market-pack.mjs.
    return {'price_indices': indices,
            'breadth_stock_only': stock_breadth,
            'turnover_by_official_category_twd': table_rows(turnover),
            'quotes': table_rows(quote), 'turnover_scope': 'MI_INDEX 官方分類；不冒稱 FMTQIK 全市場成交值'}


def ranking(mi, flow, limit=10):
    if not mi['quotes'] or not flow: raise ValueError('EMPTY_RANKING_UNIVERSE')
    prices = {r['證券代號']: number(r['收盤價']) for r in mi['quotes']}
    if len(prices) != len(mi['quotes']): raise ValueError('DUPLICATE_MI_CODE')
    codes = [r.get('證券代號') for r in flow]
    if len(codes) != len(set(codes)): raise ValueError('DUPLICATE_T86_CODE')
    output = {'label': '粗估', 'unit': 'TWD', 'formula': '當日買賣超股數×當日收盤價',
              'scope': 'TWSE T86 與 MI_INDEX 可配對的四碼證券；不含 TPEx，不宣稱普通股全母體',
              'foreign_basis': '外陸資買賣超股數(不含外資自營商)', 'missing': []}
    for name, field in [('foreign','外陸資買賣超股數(不含外資自營商)'),('trust','投信買賣超股數')]:
        rows = []
        for r in flow:
            code = r.get('證券代號', '')
            if not re.fullmatch(r'\d{4}', code):
                continue
            if field not in r:
                raise ValueError('FIELD_MISSING: ' + field)
            shares, close = number(r[field]), prices.get(code)
            amount = shares * close if shares is not None and close is not None and close > 0 else None
            if amount is None or not math.isfinite(amount):
                output['missing'].append({'code': code, 'party': name, 'amount_estimate_twd': None,
                                          'error': 'MISSING_OR_INVALID_SHARES_OR_CLOSE'})
                continue
            rows.append({'code': code, 'name': r.get('證券名稱'), 'net_shares': shares,
                         'close_twd': close, 'amount_estimate_twd': amount})
        output[name] = {'buy_top10': sorted((r for r in rows if r['amount_estimate_twd']>0),key=lambda r:(-r['amount_estimate_twd'],r['code']))[:limit],
                        'sell_top10': sorted((r for r in rows if r['amount_estimate_twd']<0),key=lambda r:(r['amount_estimate_twd'],r['code']))[:limit]}
        if limit is None: output[name]['all_rows'] = rows
    return output


class HtmlTables(HTMLParser):
    def __init__(self):
        super().__init__(); self.rows=[]; self.row=[]; self.cell=None; self.dates=[]
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'input' and attrs.get('name') == 'queryDate':
            self.dates.append(attrs.get('value'))
        if tag == 'tr': self.row=[]
        if tag in ('td','th'): self.cell=''
    def handle_data(self, data):
        if self.cell is not None: self.cell += data
    def handle_endtag(self, tag):
        if tag in ('td','th') and self.cell is not None:
            self.row.append(' '.join(self.cell.split())); self.cell=None
        if tag == 'tr' and self.row: self.rows.append(self.row)


def parse_futures(raw, day):
    parser = HtmlTables(); parser.feed(raw.decode('utf-8-sig'))
    # queryDate alone is only an echoed request, never evidence of returned data.
    date_text = day.replace('-', '/')
    text = re.sub('<[^>]*>', ' ', raw.decode('utf-8-sig'))
    if not re.search(r'日期\s*[:：]?\s*' + re.escape(date_text), text):
        raise ValueError('FUTURES_RETURNED_DATE_NOT_VERIFIED')
    # The official table uses rowspans: forward-fill product only, never numbers.
    product = None
    for row in parser.rows:
        if '臺股期貨' in row:
            product = '臺股期貨'
        elif len(row) >= 2 and any('期貨' in c for c in row[:2]):
            product = next(c for c in row[:2] if '期貨' in c)
        if product == '臺股期貨' and '外資' in row:
            at = row.index('外資'); values = row[at+1:]
            if len(values) != 12:
                raise ValueError('FUTURES_TABLE_SCHEMA_MISMATCH')
            # 交易多/空/淨各口數、金額；未平倉多/空/淨各口數、金額。
            net = number(values[10])
            if net is None: raise ValueError('FUTURES_INVALID_NET_OI')
            return {'product': product, 'party': '外資', 'net_open_interest_contracts': net,
                    'basis': '未平倉多空淨額口數；不含小型及微型臺指', 'official_cells': values}
    raise ValueError('FUTURES_FOREIGN_TX_ROW_MISSING')


def tpex_day(raw, day):
    rows = json.loads(raw)
    if not isinstance(rows, list) or not rows or any(not isinstance(r, dict) for r in rows):
        raise ValueError('TPEX_EMPTY_OR_INVALID')
    roc = str(int(day[:4])-1911) + day[5:7] + day[8:10]
    found = sorted({str(r.get('Date')) for r in rows})
    if found != [roc]:
        raise ValueError('TPEX_DATE_MISMATCH requested=' + label(day) + ' returned=' + ','.join(found))
    return rows


def calendar_status(day, calendar_file=None):
    # This profile is rendered by the repo canonical JS parser, never a second holiday parser.
    year = int(day[:4])
    if calendar_file is None:
        if year not in CALENDAR_FILES:
            raise ValueError('CALENDAR_YEAR_NOT_COVERED: ' + day)
        calendar_file = Path(__file__).with_name(CALENDAR_FILES[year])
    value = json_object(calendar_file.read_bytes())
    if value.get('year') != year: raise ValueError('CALENDAR_YEAR_MISMATCH: ' + day)
    dates = value.get('non_trading_dates')
    if not isinstance(dates, list) or not value.get('canonical_sha256'):
        raise ValueError('INVALID_CANONICAL_CALENDAR_PROFILE')
    return day not in dates


def source_specs(day, stocks=()):
    compact=day.replace('-','')
    specs=[('MI_INDEX',BASE+'afterTrading/MI_INDEX?'+urllib.parse.urlencode({'date':compact,'type':'ALL','response':'json'}),None),
           ('BFI82U',BASE+'fund/BFI82U?'+urllib.parse.urlencode({'dayDate':compact,'type':'day','response':'json'}),None),
           ('T86',BASE+'fund/T86?'+urllib.parse.urlencode({'date':compact,'selectType':'ALLBUT0999','response':'json'}),None),
           ('futContractsDate',FUTURES,{'queryType':'1','goDay':'','doQuery':'1','dateaddcnt':'','queryDate':day.replace('-','/'),'commodityId':'TXF'}),
           ('TPEx',TPEX,None)]
    for stock in stocks:
        specs.append(('STOCK_DAY:'+stock,BASE+'afterTrading/STOCK_DAY?'+urllib.parse.urlencode({'date':day[:7].replace('-','')+'01','stockNo':stock,'response':'json'}),None))
    return specs


def collect(start, end, stocks, transport, mirror_dir=None, calendar_file=None, sources=None):
    days=[]; cache={}
    start_day, end_day = dt.date.fromisoformat(start), dt.date.fromisoformat(end)
    if end_day < start_day or (end_day-start_day).days > 366:
        raise ValueError('DATE_RANGE_REQUIRES_0_TO_366_DAYS')
    def fetch(url, form=None):
        key = (url, json.dumps(form, sort_keys=True))
        if key not in cache: cache[key] = transport.fetch(url, form)
        return cache[key]
    for offset in range((end_day-start_day).days+1):
        day = (start_day+dt.timedelta(days=offset)).isoformat(); compact=day.replace('-','')
        result={'data_date':day,'date_label':label(day),'sources':{}}
        specs=source_specs(day,stocks)
        if sources is not None: specs = [spec for spec in specs if spec[0] in sources]
        try:
            trading = calendar_status(day, calendar_file)
            day_error = None if trading else 'NON_TRADING_DAY'
        except (OSError,ValueError,TypeError) as error:
            day_error = 'CALENDAR_UNAVAILABLE: ' + str(error)
        if day_error:
            result['error'] = day_error
            for name,url,form in specs:
                result['sources'][name] = {'data':None,'error':day_error,'source_endpoint':url,
                    'data_date':day,'date_label':label(day),'fetched_at':None,'request_form':form}
            result['estimated_top10'] = {'data':None,'error':day_error,'data_date':day,'date_label':label(day)}
            days.append(result); continue
        for name,url,form in specs:
            meta={'source_endpoint':url,'request_form':form,'data_date':day,'date_label':label(day)}; raw=None
            try:
                mirror = mirror_dir / (name+'-'+compact+'.json') if mirror_dir and name in ('T86','MI_INDEX') else None
                if mirror and mirror.is_file():
                    raw=mirror.read_bytes()
                    candidates=[mirror.with_name(mirror.name+'.meta.json')]
                    candidates+=sorted(mirror.parent.glob(mirror.name+'.meta-sha256-*.json'))
                    verified=[]
                    for sidecar in candidates:
                        if not sidecar.exists(): continue
                        sidecar_raw=sidecar.read_bytes(); m=json.loads(sidecar_raw)
                        if not isinstance(m,dict): raise ValueError('MIRROR_META_NOT_OBJECT')
                        if sidecar!=candidates[0] and sidecar.name!=mirror.name+'.meta-sha256-'+hashlib.sha256(sidecar_raw).hexdigest()+'.json':
                            raise ValueError('MIRROR_META_FILENAME_SHA_INVALID')
                        if (m.get('sha256')==hashlib.sha256(raw).hexdigest() and type(m.get('bytes')) is int
                            and m['bytes']==len(raw) and not m.get('error') and m.get('source_endpoint')==url
                            and m.get('fetched_at') and m.get('data_date',day)==day): verified.append(m)
                    if not verified: raise ValueError('MIRROR_META_OR_SHA_INVALID')
                    m=max(verified,key=lambda item:item['fetched_at'])
                    meta.update(m); meta.update(read_from='mirror',mirror_file=mirror.name)
                elif mirror and mirror.with_name(mirror.name+'.meta.json').is_file():
                    m=json_object(mirror.with_name(mirror.name+'.meta.json').read_bytes())
                    raise ValueError('MIRROR_UNAVAILABLE: '+str(m.get('error') or 'RAW_FILE_MISSING'))
                else:
                    raw,receipt=fetch(url,form); meta.update(receipt,read_from='network')
                if meta.get('error'): raise ValueError(meta['error'])
                if raw is None: raise ValueError('NO_RESPONSE_BYTES')
                if name=='futContractsDate': data=parse_futures(raw,day)
                elif name=='TPEx': data=tpex_day(raw,day)
                elif name.startswith('STOCK_DAY:'):
                    value=json_object(raw)
                    if value.get('stat')!='OK': raise ValueError('OFFICIAL_STATUS: '+str(value.get('stat')))
                    roc=f'{int(day[:4])-1911}/{day[5:7]}/{day[8:10]}'
                    data=[r for r in table_rows(value) if r.get('日期')==roc]
                    if not data: raise ValueError('STOCK_DAY_TARGET_DATE_MISSING: '+label(day))
                else:
                    value=twse_json(raw,day)
                    data=parse_mi(value) if name=='MI_INDEX' else table_rows(value)
                meta.update(data=data,error=None)
            except (ValueError,KeyError,StopIteration,TypeError,OSError) as error:
                meta.update(data=None,error=str(error) or type(error).__name__)
                if raw is not None: meta['response_text']=raw.decode('utf-8',errors='replace')
            # Provenance is on the source envelope and inherited by each field/row.
            meta['data_date']=day; meta['date_label']=label(day)
            result['sources'][name]=meta
        mi,flow=(result['sources'].get(k, {'data':None}) for k in ('MI_INDEX','T86'))
        result['estimated_top10']={'data':None,'error':None,'data_date':day,'date_label':label(day),
                                   'source_refs':['MI_INDEX','T86']}
        if mi['data'] is not None and flow['data'] is not None:
            try: result['estimated_top10']['data']=ranking(mi['data'],flow['data'])
            except (ValueError,KeyError,TypeError) as error: result['estimated_top10']['error']=str(error)
        else: result['estimated_top10']['error']='MI_INDEX_OR_T86_UNAVAILABLE'
        days.append(result)
    return {'tool':'twse-fetch','version':VERSION,'generated_at':timestamp(),
            'verification':'官方單源資料；發布前另核第二來源與當日新聞', 'days':days}



def week_dates(start, end):
    first, last = dt.date.fromisoformat(start), dt.date.fromisoformat(end)
    if first.weekday()!=0 or not first<=last<=first+dt.timedelta(days=4):
        raise ValueError('WEEK_REQUIRES_MONDAY_START_AND_SAME_WEEK_END')
    return [first+dt.timedelta(days=i) for i in range((last-first).days+1)]


def weekly_ranking(collected, start, end, calendar_file=None):
    dates=week_dates(start,end)
    out={'data':None,'error':None,'week_start':start,'through':end,
         'date_label':label(end),'week_start_label':label(start),
         'full_week':False,'status':'UNAVAILABLE','missing':[], 'source_refs':[]}
    try:
        weekdays=[(dates[0]+dt.timedelta(days=i)).isoformat() for i in range(5)]
        full=[day for day in weekdays if calendar_status(day,calendar_file)]
        expected=[day for day in full if day<=dates[-1].isoformat()]
    except (ValueError, OSError, TypeError) as error:
        out['error']='CALENDAR_UNAVAILABLE: '+str(error); return out
    out['expected_trading_days']=[label(d) for d in expected]
    out['full_week']=bool(expected) and expected==full
    if not expected: out['error']='NO_TRADING_DAYS'; return out
    rows={}
    for row in collected['days']:
        day=row['data_date']
        if day in rows: out['error']='DUPLICATE_DAY: '+day; return out
        rows[day]=row
    totals={'foreign':{},'trust':{}}
    basis=None
    for day in expected:
        row=rows.get(day,{}); sources=row.get('sources',{})
        if any(sources.get(k,{}).get('data') is None or sources[k].get('error')
               or sources[k].get('data_date')!=day for k in ('MI_INDEX','T86')):
            out['missing'].append({'data_date':day,'date_label':label(day),'error':'MI_INDEX_OR_T86_UNAVAILABLE'})
            continue
        for key in ('MI_INDEX','T86'):
            source=sources[key]
            out['source_refs'].append({k:source.get(k) for k in ('source_endpoint','data_date','date_label','fetched_at','sha256','bytes','read_from')})
        try: daily=ranking(sources['MI_INDEX']['data'],sources['T86']['data'],limit=None)
        except (ValueError,KeyError,TypeError) as error:
            out['missing'].append({'data_date':day,'date_label':label(day),'error':str(error)}); continue
        basis=daily
        for party in totals:
            for item in daily[party]['all_rows']:
                totals[party].setdefault(item['code'],[]).append({**item,'data_date':day,'date_label':label(day)})
            out['missing'].extend({**m,'data_date':day,'date_label':label(day)} for m in daily['missing'] if m['party']==party)
    if any('party' not in m for m in out['missing']):
        out['error']='INCOMPLETE_TRADING_DAYS'; return out
    data={k:basis[k] for k in ('label','unit','scope','foreign_basis')}
    data['formula']='Σ（各交易日買賣超股數×同日收盤價）；非週股數×週末收盤，非每日Top10聯集'
    data['verification']='官方單源備料；發布前須第二來源與當日新聞雙證'
    for party in totals:
        aggregates=[]
        for code, items in totals[party].items():
            if len(items)!=len(expected):
                out['missing'].append({'code':code,'party':party,'amount_estimate_twd':None,
                    'error':'INCOMPLETE_STOCK_DAYS','available_days':[i['date_label'] for i in items],
                    'missing_day_count':len(expected)-len(items),
                    'missing_days':[label(d) for d in expected if d not in {i['data_date'] for i in items}],
                    'absence_policy':'缺列未證明為0；不補0，不把部分日加總當完整週'})
                continue
            amount=math.fsum(i['amount_estimate_twd'] for i in items)
            if not math.isfinite(amount):
                out['error']='NON_FINITE_WEEKLY_AMOUNT'; return out
            aggregates.append({'code':code,'name':items[-1]['name'], 'date_label':label(end),
                               'amount_estimate_twd':amount,'net_shares':sum(i['net_shares'] for i in items),
                               'daily_components':items})
        data[party]={'buy_top10':sorted((i for i in aggregates if i['amount_estimate_twd']>0), key=lambda i:(-i['amount_estimate_twd'],i['code']))[:10],
                     'sell_top10':sorted((i for i in aggregates if i['amount_estimate_twd']<0), key=lambda i:(i['amount_estimate_twd'],i['code']))[:10],
                     'eligible_codes':len(aggregates)}
    out.update(data=data,status='FULL_WEEK' if out['full_week'] else 'WEEK_TO_DATE')
    return out


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--start',required=True); parser.add_argument('--end',required=True)
    parser.add_argument('--stocks',help='Comma-separated TWSE stock codes for STOCK_DAY')
    parser.add_argument('--mirror-dir',type=Path); parser.add_argument('--raw-dir',type=Path)
    parser.add_argument('--calendar-file',type=Path,help='Override automatic yearly profiles with a single calendar file')
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--sources',help='Optional comma-separated source subset, e.g. MI_INDEX,T86')
    parser.add_argument('--weekly',action='store_true',help='Require Monday start and same-week end; add full-universe weekly estimates')
    args=parser.parse_args()
    stocks=args.stocks.split(',') if args.stocks is not None else []
    if any(not re.fullmatch(r'\d{4,6}',s) for s in stocks): parser.error('INVALID_STOCK_CODE')
    sources=set(args.sources.split(',')) if args.sources else None
    allowed={'MI_INDEX','BFI82U','T86','futContractsDate','TPEx'} | {'STOCK_DAY:'+s for s in stocks}
    if sources is not None and (not sources or not sources<=allowed): parser.error('INVALID_SOURCE')
    if args.weekly and sources is not None and not {'MI_INDEX','T86'}<=sources: parser.error('WEEKLY_REQUIRES_MI_INDEX_AND_T86')
    if args.weekly: week_dates(args.start,args.end)
    result=collect(args.start,args.end,stocks,Transport(args.raw_dir),args.mirror_dir,args.calendar_file,sources)
    if args.weekly: result['weekly_estimated_top10']=weekly_ranking(result,args.start,args.end,args.calendar_file)
    args.out.parent.mkdir(parents=True,exist_ok=True)
    args.out.write_text(json.dumps(result,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
    for row in result['days']:
        print(row['date_label'],json.dumps({k:'OK' if v['data'] is not None else v['error'][:100] for k,v in row['sources'].items()},ensure_ascii=False))
    return 0 if all(d.get('error')=='NON_TRADING_DAY' or all(s['data'] is not None for s in d['sources'].values()) for d in result['days']) and (not args.weekly or result['weekly_estimated_top10']['data'] is not None) else 2


if __name__=='__main__':
    raise SystemExit(main())
