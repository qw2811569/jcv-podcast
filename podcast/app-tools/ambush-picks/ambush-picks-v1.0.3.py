#!/usr/bin/env python3
"""離線選股工具 v1.0.2：查一檔、檢查判斷、寫出固定格式；支援缺檔與輕量備用檔。不選股、不排名、不推薦、不連網。"""
import argparse, csv, difflib, hashlib, io, json, re, sys
from datetime import datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from urllib.parse import urlparse

VERSION, FORMAT_TOOL_VERSION, MISSING, PAGE_SIZE = '1.0.2', '1.0.3', '沒有', 40
CODE_RE = re.compile(r'^[0-9][0-9A-Za-z]{3,5}$')
POOL_SOURCES = ('下週有法說或公告', '同一條供應鏈')
WHO_PREFIXES = ('寫稿對話', '排程任務')
CHECK_CODES = ('COUNT', 'POOL', 'IDENTITY', 'PRICE', 'CATALYST', 'CONSISTENCY')
TOP_KEYS = ('結果', '誰選的', '本人說好', '空手原因')
POOL_HDRS = ('代號', '名稱', '市場', '怎麼找到的', '完整研究過', '這週漲跌', '選或不選的原因')
PICK_J = ('代號', '入選理由', '下週催化', '催化日期', '催化出處', '和同業比', '失效條件')
PICK_G = ('名稱', '市場', '這週漲跌', '屬於', '這一期數字', '去年同期數字')
EVENT_HDRS = ['日期', '代號', '名稱', '市場', '事件', '時間', '內容', '出處', '這週漲跌%', '屬於']
LIGHT_NON_FIN = {'日期', '事件', '時間', '內容', '出處', '產業', '這週漲跌%', '屬於', '外資買賣超(張)', '投信買賣超(張)', '自營商買賣超(張)', '三大法人合計(張)', '外資每日(張)', '投信每日(張)', '備註'}
Q_MAP, Q_ZH = {'一': 1, '二': 2, '三': 3, '四': 4, '1': 1, '2': 2, '3': 3, '4': 4}, {1: '一', 2: '二', 3: '三', 4: '四'}
NOTICES, NUM_TR = ('產業是官方大分類，不等於同一條供應鏈', '法人買賣超只能用來剔除，不能當選股理由'), str.maketrans({'＋': '+', '−': '-', '–': '-'})
DEFAULT_NAMES = {'market': '6-選股料-1-全市場.csv', 'events': '6-選股料-2-下週事件.csv', 'financials': '6-選股料-3-財報.csv', 'news': '6-選股料-4-重大公告.csv', 'light': '6-選股料-5-備用輕量.csv'}
PICKS_TEMPLATE = json.dumps({
    '結果': '選股', '誰選的': '寫稿對話', '模型': '', '本人說好': '還沒', '空手原因': '',
    '候選池': [
        {'代號': '9999', '怎麼找到的': '下週有法說或公告', '完整研究過': '是', '原因': ''},
        {'代號': '9998', '怎麼找到的': '同一條供應鏈', '完整研究過': '是', '原因': ''}],
    '入選': [{'代號': '9999', '入選理由': '', '下週催化': '', '催化日期': 'YYYY-MM-DD',
             '催化出處': 'https://', '和同業比': '', '失效條件': ''}],
}, ensure_ascii=False, indent=2)
class DataError(Exception): pass
def clean(v): return '' if v is None else str(v).strip()
def norm_nl(v): return clean(v).replace('\r\n', '\n').replace('\r', '\n')
def err(c, f, g, e): return {'code': c, 'field': f, 'got': str(g), 'expected': str(e)}
def norm_cmp(t): return re.sub(r'[\s,，]', '', clean(t).replace('：', ':'))
def fmt_dec(d): s = format(d, 'f'); return s.rstrip('0').rstrip('.') if '.' in s else s
def fmt_pct(d, n=2): return ('{:.' + str(n) + 'f}%').format(d.quantize(Decimal('1').scaleb(-n), rounding=ROUND_HALF_UP))
def pct_num(d): return float(d.quantize(Decimal('0.0001'), rounding=ROUND_HALF_UP)) if d is not None else None
def short_date(iso): dt = datetime.strptime(iso, '%Y-%m-%d'); return '{:02d}/{:02d}'.format(dt.month, dt.day)
def close_keys(iso):
    dt = datetime.strptime(iso, '%Y-%m-%d')
    return {v + '收盤' for v in (iso, '{:02d}/{:02d}'.format(dt.month, dt.day), '{}/{}'.format(dt.month, dt.day))}
def parse_dec(v):
    s = clean(v).replace(',', '').translate(NUM_TR)
    s = s[:-1].strip() if s.endswith('%') else s
    if s in ('', MISSING): return None
    try: d = Decimal(s)
    except InvalidOperation: return None
    return d if d.is_finite() else None
def parse_lot(v):
    d = parse_dec(v)
    return None if d is None else (int(d) if d == d.to_integral_value() else float(d))
def parse_daily(v): return [] if clean(v) in ('', MISSING) else [parse_lot(t) for t in clean(v).split()]
def esc_cell(v): return str(v).replace('\r\n', '\n').replace('\r', '\n').replace('\\', '\\\\').replace('|', '\\|').replace('\n', '\\n')
def strip_bold(t):
    s = clean(t)
    while len(s) >= 4 and s.startswith('**') and s.endswith('**') and '**' not in s[2:-2]: s = s[2:-2].strip()
    return s
def flat_bold(v):
    lines = [re.sub(r'^(?:#{1,6}\s+|[-*]\s+)+', '', ln.strip()) for ln in norm_nl(v).splitlines()]
    return strip_bold(re.sub(r'\s+', ' ', ' '.join(ln for ln in lines if ln)).strip())
def diff_records(a, b, path='record'):
    if type(a) is not type(b): return [(path, a, b)]
    if isinstance(a, dict):
        return [d for k in sorted(set(a) | set(b)) for d in (diff_records(a[k], b[k], path + '.' + str(k)) if k in a and k in b else [(path + '.' + str(k), a.get(k), b.get(k))])]
    if isinstance(a, list):
        return ([(path + '.length', len(a), len(b))] if len(a) != len(b) else []) + [d for i, (x, y) in enumerate(zip(a, b)) for d in diff_records(x, y, '{}[{}]'.format(path, i))]
    return [] if a == b else [(path, a, b)]
def split_md_row(line):
    s = line.strip()
    s = re.sub(r'(?<!\\)((?:\\\\)*)\|$', r'\1', s[1:] if s.startswith('|') else s)
    cells, buf, i = [], [], 0
    while i < len(s):
        if s[i] == '\\' and i + 1 < len(s) and s[i + 1] in ('|', '\\', 'n'): buf.append('\n' if s[i + 1] == 'n' else s[i + 1]); i += 2; continue
        if s[i] == '|': cells.append(''.join(buf).strip()); buf = []
        else: buf.append(s[i])
        i += 1
    return cells + [''.join(buf).strip()]
def find_close_cols(headers, prev_date, last_date, required=True):
    f = lambda iso: next((h for h in headers if re.sub(r'\s+', '', h) in close_keys(iso)), None)
    p, l = f(prev_date), f(last_date)
    if p and l: return p, l
    fb = [h for h in headers if h.endswith('收盤')]
    if len(fb) >= 2: return p or fb[0], l or fb[1]
    if not required: return None, None
    raise DataError('全市場 CSV 找不到兩個收盤欄（{}、{}）'.format(prev_date, last_date))
def find_fin_cols(headers):
    qs, ms = {}, []
    for h in headers:
        m = re.match(r'^(\d{4})年?第([一二三四1-4])季(營收(?:\([^)]*\))?|毛利率%?|營益率%?)$', h)
        if m:
            k = (int(m.group(1)), Q_MAP[m.group(2)])
            info = qs.setdefault(k, {'label': '{}第{}季'.format(k[0], Q_ZH[k[1]])})
            if m.group(3).startswith('營收'):
                um = re.search(r'\(([^)]+)\)', m.group(3))
                info['rev'], info['rev_unit'] = h, (um.group(1) if um else '')
            else: info['gm' if m.group(3).startswith('毛利率') else 'om'] = h
        mm = re.match(r'^(\d{4})年(\d{1,2})月營收(?:\([^)]*\))?$', h)
        if mm: ms.append((int(mm.group(1)), int(mm.group(2))))
    cq, lm = (max(qs) if qs else None), (max(ms) if ms else None)
    pick = lambda pat, tgt: next((h for h in headers if tgt and (m := re.match(pat, h))
        and (Q_MAP[m.group(2)] if pat.startswith('^') and '季' in pat else int(m.group(2))) == tgt[1]
        and (m.group(1) is None or int(m.group(1)) == tgt[0])), None)
    return {'curr': qs.get(cq), 'prev': qs.get((cq[0] - 1, cq[1])) if cq else None,
            'q_yoy': pick(r'^(?:(\d{4})年?)?第([一二三四1-4])季營收年增%?$', cq),
            'm_yoy': pick(r'^(?:(\d{4})年)?(\d{1,2})月營收年增%?$', lm)}
def fmt_fin(row, qi):
    if not row or not qi: return '缺件：料裡沒有'
    vals = [clean(row.get(qi[k])) if k in qi else MISSING for k in ('rev', 'gm', 'om')]
    if all(v in ('', MISSING) for v in vals): return '缺件：料裡沒有'
    def one(raw, unit):
        if raw in ('', MISSING): return MISSING
        d = parse_dec(raw)
        if unit == '%': return '{}%'.format(fmt_dec(d)) if d is not None else raw.rstrip('%') + '%'
        if d is None: return raw + unit
        return ('{:,}'.format(int(d)) if d == d.to_integral_value() else '{:,f}'.format(d).rstrip('0').rstrip('.')) + unit
    return '{}：營收 {}、毛利率 {}、營益率 {}'.format(qi['label'], one(vals[0], qi.get('rev_unit', '')), one(vals[1], '%'), one(vals[2], '%'))
def load_data(data_dir, full=False):
    mp = data_dir / '6-選股料-0-資料說明.json'
    if not mp.is_file() or mp.is_symlink(): raise DataError('讀不到資料說明檔：{}'.format(mp))
    try:
        meta_raw = mp.read_bytes()
        meta = json.loads(meta_raw.decode('utf-8-sig'))
    except (OSError, ValueError) as exc: raise DataError('資料說明檔格式錯誤：{}'.format(exc))
    if not isinstance(meta, dict) or meta.get('schema') != 'ambush-data/v1': raise DataError('資料說明 schema 不是 ambush-data/v1')
    if any(not meta.get(k) for k in ('prev_close_date', 'last_close_date', 'week_days', 'window_days')) or not isinstance(meta.get('files'), dict):
        raise DataError('資料說明缺少必要欄位或 files 格式錯誤')
    loaded, headers, present, names, missing_files = {}, {}, {}, dict(DEFAULT_NAMES), []
    for key in ('market', 'events', 'financials', 'news', 'light'):
        ent = meta['files'].get(key)
        if key == 'light' and (full or not ent): present[key], loaded[key], headers[key] = False, [], []; continue
        if key == 'news' and not ent: present[key], loaded[key], headers[key] = False, [], []; continue
        if not isinstance(ent, dict) or not ent.get('name') or 'sha256' not in ent or 'rows' not in ent: raise DataError('資料說明 files.{} 不完整'.format(key))
        name = str(ent['name']); names[key] = name
        if Path(name).name != name or name in ('', '.', '..'): raise DataError('檔名不合法：{}'.format(name))
        path = data_dir / name
        if path.is_symlink(): raise DataError('檔案不可為符號連結：{}'.format(name))
        if not path.exists():
            if full and key in ('market', 'events', 'financials'): raise DataError('缺少檔案：{}，請重新下載 {}'.format(name, name))
            present[key], loaded[key], headers[key] = False, [], []; missing_files.append(name); continue
        if not path.is_file(): raise DataError('讀不到 {}：不是一般檔案'.format(name))
        try: raw = path.read_bytes()
        except OSError as exc: raise DataError('讀不到 {}：{}'.format(name, exc))
        sha = hashlib.sha256(raw).hexdigest()
        if sha != str(ent['sha256']).lower(): raise DataError('{} sha256 不符（實際 {}，說明 {}），請重新下載 {}'.format(name, sha[:12], str(ent['sha256'])[:12], name))
        try:
            rdr = csv.DictReader(io.StringIO(raw.decode('utf-8-sig')))
            if not rdr.fieldnames: raise DataError('{} 沒有檔頭'.format(name))
            rows, hdrs = [{clean(k): clean(v) for k, v in r.items() if k is not None} for r in rdr], [clean(h) for h in rdr.fieldnames]
        except (UnicodeDecodeError, csv.Error) as exc: raise DataError('{} CSV 讀取失敗：{}，請重新下載 {}'.format(name, exc, name))
        if len(rows) != int(ent['rows']): raise DataError('{} 列數不符（實際 {}，說明 {}），請重新下載 {}'.format(name, len(rows), ent['rows'], name))
        present[key], loaded[key], headers[key] = True, rows, hdrs
    if present['market'] and present['events'] and present['financials'] and present['news']:
        missing_files = [m for m in missing_files if m != names['light']]
    use_light = (not full) and present['light']
    l_rows, l_hdrs = (loaded['light'], headers['light']) if use_light else ([], [])
    def dedup(rows):
        out = {}
        for r in rows:
            if r.get('代號') and r['代號'] not in out: out[r['代號']] = r
        return list(out.values())
    if present['market']:
        mk_rows, mk_hdrs = loaded['market'], headers['market']
        prev_col, last_col = find_close_cols(mk_hdrs, meta['prev_close_date'], meta['last_close_date'], True)
    elif use_light:
        mk_rows, mk_hdrs = dedup(l_rows), l_hdrs
        prev_col, last_col = find_close_cols(mk_hdrs, meta['prev_close_date'], meta['last_close_date'], True)
    else: mk_rows, mk_hdrs, prev_col, last_col = [], [], None, None
    ev_rows, ev_hdrs = (loaded['events'], headers['events']) if present['events'] else ((l_rows, [h for h in EVENT_HDRS if h in l_hdrs]) if use_light else ([], []))
    if present['financials']: fin_rows, fin_hdrs = loaded['financials'], headers['financials']
    elif use_light:
        skip = LIGHT_NON_FIN | ({prev_col, last_col} if prev_col and last_col else set())
        fin_hdrs = [('備註' if h == '財報備註' else h) for h in l_hdrs if h not in skip]
        fin_rows = [{('備註' if k == '財報備註' else k): v for k, v in r.items() if k not in skip} for r in dedup(l_rows)]
    else: fin_rows, fin_hdrs = [], []
    grp = lambda rows, k: {v: [r for r in rows if r.get(k, '') == v] for v in {r.get(k, '') for r in rows}}
    by_name = {}
    for r in mk_rows:
        for alias in [r.get('名稱', '')] + re.findall(r'公司名冊寫「([^」]+)」', r.get('備註', '')):
            if alias and r not in by_name.setdefault(alias, []): by_name[alias].append(r)
    return {'meta': meta, 'manifest_sha256': hashlib.sha256(meta_raw).hexdigest(), 'files': loaded, 'headers': headers,
            'present': present, 'names': names, 'missing': missing_files, 'news_missing': not present['news'],
            'full_data': present['market'] and present['events'] and present['financials'],
            'has_full_market': present['market'], 'has_full_fin': present['financials'], 'has_events': present['events'] or use_light,
            'market_rows': mk_rows, 'market_hdrs': mk_hdrs, 'event_rows': ev_rows, 'event_hdrs': ev_hdrs, 'fin_hdrs': fin_hdrs,
            'prev_col': prev_col, 'last_col': last_col, 'fin_cols': find_fin_cols(fin_hdrs),
            'by_code': {r['代號']: r for r in mk_rows if r.get('代號')}, 'by_name': by_name,
            'events_by_code': grp(ev_rows, '代號'), 'news_by_code': grp(loaded['news'], '代號'),
            'fin_by_code': {r['代號']: r for r in fin_rows if r.get('代號')}}
def calc_price(row, data):
    p, l = parse_dec(row.get(data['prev_col'])), parse_dec(row.get(data['last_col']))
    if p is None or l is None or p <= 0 or l <= 0: return p, l, None, None
    c = (l - p) / p * Decimal('100')
    return p, l, c, ('動能' if c > Decimal('3') else ('反轉' if c < Decimal('-3') else '安靜'))
def read_close_kv(raw_kv, meta, scope, errs):
    p_ks, l_ks = close_keys(meta['prev_close_date']) | {'上週收盤'}, close_keys(meta['last_close_date']) | {'這週收盤'}
    kv, pv, lv = {}, None, None
    for k, v in raw_kv.items():
        nk = re.sub(r'\s+', '', str(k))
        if nk in p_ks:
            if pv is not None: errs.append(err('FORMAT', scope + '.上週收盤', '重複欄位', '只能一次'))
            pv = v
        elif nk in l_ks:
            if lv is not None: errs.append(err('FORMAT', scope + '.這週收盤', '重複欄位', '只能一次'))
            lv = v
        else: kv[k] = v
    return kv, pv, lv
def parse_picks_json(path, data):
    if not path.is_file() or path.is_symlink(): raise DataError('找不到判斷檔 {}。選股空白範本：\n{}'.format(path, PICKS_TEMPLATE))
    try: obj = json.loads(path.read_text(encoding='utf-8-sig'))
    except (OSError, ValueError) as exc: raise DataError('讀不到判斷檔 {}：{}'.format(path, exc))
    if not isinstance(obj, dict): raise DataError('判斷檔必須是 JSON 物件')
    errs = [err('FORMAT', k, type(obj[k]).__name__, '陣列') for k in ('候選池', '入選') if k in obj and not isinstance(obj[k], list)]
    pool, picks = [], []
    for it in (obj.get('候選池') if isinstance(obj.get('候選池'), list) else []):
        if isinstance(it, dict):
            g = {k: strip_bold(it.get(k)) for k in ('名稱', '市場', '這週漲跌') if clean(it.get(k))}
            if not g.get('這週漲跌') and clean(it.get('這週漲跌%')): g['這週漲跌'] = strip_bold(it.get('這週漲跌%'))
            pool.append({**{k: (norm_nl(it.get(k)) if k == '原因' else strip_bold(it.get(k))) for k in ('代號', '怎麼找到的', '完整研究過', '原因')}, '_given': g})
    for it in (obj.get('入選') if isinstance(obj.get('入選'), list) else []):
        if isinstance(it, dict):
            kv, pv, lv = read_close_kv({k: clean(v) for k, v in it.items()}, data['meta'], '入選', errs)
            g = {k: strip_bold(kv[k]) for k in PICK_G if kv.get(k)}
            if not g.get('這週漲跌') and kv.get('這週漲跌%'): g['這週漲跌'] = strip_bold(kv['這週漲跌%'])
            if pv is not None: g['上週收盤'] = strip_bold(pv)
            if lv is not None: g['這週收盤'] = strip_bold(lv)
            row = {k: (flat_bold(kv.get(k, '')) if k in ('入選理由', '下週催化', '和同業比', '失效條件') else strip_bold(kv.get(k, ''))) for k in PICK_J}
            picks.append({**row, '_given': g})
    who, model = flat_bold(obj.get('誰選的')), flat_bold(obj.get('模型'))
    return {'結果': strip_bold(obj.get('結果')), '誰選的': '{}，{}'.format(who, model) if who and model else who, '_who': who, '_model': model,
            '本人說好': strip_bold(obj.get('本人說好')), '空手原因': flat_bold(obj.get('空手原因')), '候選池': pool, '入選': picks}, errs
def parse_review_text(text, data, format_only=False):
    text = re.sub(r'(?ms)^[ \t]*(`{3,}|~{3,})[^\n]*\n.*?^[ \t]*\1[ \t]*$', '', text)
    secs = re.findall(r'(?ms)^##[ \t]+(?:\*\*)?偷偷埋伏(?:\*\*)?[ \t]*\n(.*?)(?=^#{1,2}[ \t]+|\Z)', text)
    if len(secs) != 1:
        exp = '恰好 1 段 ## 偷偷埋伏' + ('（如果包在 ``` 裡，請把 ``` 拿掉）' if len(secs) == 0 else '')
        return {**{k: '' for k in TOP_KEYS}, '_who': '', '_model': '', '候選池': [], '入選': []}, [err('FORMAT', '## 偷偷埋伏', '找到 {} 段'.format(len(secs)), exp)]
    errs, seen, pool, picks, pool_seen = [], set(), [], [], False
    def bullets(block, scope):
        out = {}
        for ln in block.splitlines():
            m = re.match(r'^[-*]\s+\*\*(.+?)[:：]\*\*\s*(.*?)\s*$', ln) or re.match(r'^[-*]\s+([^:：]+?)\s*[:：]\s*(.*?)\s*$', ln)
            if not m: continue
            k, v = strip_bold(m.group(1)), strip_bold(m.group(2))
            if k in out: errs.append(err('FORMAT', '{}.{}'.format(scope, k), '重複欄位', '每一欄只能出現一次'))
            else: out[k] = v
        return out
    parts = re.split(r'(?m)^###[ \t]+(.+?)[ \t]*$', secs[0])
    top = bullets(parts[0], '偷偷埋伏')
    errs.extend(err('FORMAT', '偷偷埋伏.' + k, '缺欄', '必填欄位') for k in TOP_KEYS if k not in top)
    for raw_t, body in zip(parts[1::2], parts[2::2]):
        title = strip_bold(raw_t)
        if title in seen: errs.append(err('FORMAT', '### ' + title, '重複標題', '同層標題不可重複'))
        seen.add(title)
        if title == '候選池' and not pool_seen:
            pool_seen = True
            tl = [ln for ln in body.splitlines() if ln.strip().startswith('|')]
            if len(tl) < 2: errs.append(err('FORMAT', '候選池', '沒有表格', '需含 7 欄表格')); continue
            hdrs = [strip_bold(c) for c in split_md_row(tl[0])]
            if len(set(hdrs)) != len(hdrs): errs.append(err('FORMAT', '候選池表頭', hdrs, '表頭不可重複'))
            errs.extend(err('FORMAT', '候選池表頭.' + h, '缺欄', h) for h in POOL_HDRS if h not in hdrs)
            for ri, rln in enumerate(tl[2 if re.match(r'^[\s|:\-]+$', tl[1]) else 1:], 1):
                cells = [strip_bold(c) for c in split_md_row(rln)]
                if len(cells) != len(hdrs): errs.append(err('FORMAT', '候選池第 {} 列'.format(ri) if format_only else '候選池列', '{} 欄'.format(len(cells)), '{} 欄'.format(len(hdrs)))); continue
                rm = dict(zip(hdrs, cells))
                errs.extend(err('FORMAT', '候選池[{}].{}'.format(ri, f), '空白', '不可空白') for f in ('名稱', '市場', '這週漲跌') if f in rm and not rm[f])
                pool.append({'代號': rm.get('代號', ''), '怎麼找到的': rm.get('怎麼找到的', ''), '完整研究過': rm.get('完整研究過', ''),
                             '原因': norm_nl(rm.get('選或不選的原因', '')), '_row': ri, '_given': {k: rm.get(k, '') for k in ('名稱', '市場', '這週漲跌')}})
        elif re.match(r'^入選\s*\d+$', title):
            kv, pv, lv = read_close_kv(bullets(body, title), data['meta'], title, errs)
            errs.extend(err('FORMAT', '{}.{}'.format(title, k), '缺欄', '必填欄位') for k in PICK_G + PICK_J if k not in kv)
            errs.extend(err('FORMAT', '{}.{}'.format(title, k), '空白', '不可空白') for k in PICK_G if k in kv and not kv[k])
            for iso, val in ((data['meta']['prev_close_date'], pv), (data['meta']['last_close_date'], lv)):
                if val is None: errs.append(err('FORMAT', '{}.{} 收盤'.format(title, short_date(iso)), '缺欄', '必填欄位'))
                elif not val: errs.append(err('FORMAT', '{}.{} 收盤'.format(title, short_date(iso)), '空白', '不可空白'))
            g = {k: kv[k] for k in PICK_G if kv.get(k)}
            if pv: g['上週收盤'] = pv
            if lv: g['這週收盤'] = lv
            row = {k: (flat_bold(kv.get(k, '')) if k in ('入選理由', '下週催化', '和同業比', '失效條件') else kv.get(k, '')) for k in PICK_J}
            picks.append({**row, '_title': title, '_given': g})
        elif title != '候選池': errs.append(err('FORMAT', '### ' + title, '未預期標題', '候選池 或 入選 N'))
    if not pool_seen: errs.append(err('FORMAT', '### 候選池', '缺段', '必須有 ### 候選池'))
    who_full = flat_bold(top.get('誰選的', ''))
    wp = re.split(r'[,，]', who_full, maxsplit=1)
    return {'結果': top.get('結果', ''), '誰選的': who_full, '_who': wp[0].strip(), '_model': wp[1].strip() if len(wp) > 1 else '',
            '本人說好': top.get('本人說好', ''), '空手原因': flat_bold(top.get('空手原因', '')), '候選池': pool, '入選': picks}, errs
def parse_review_md(path, data, format_only=False):
    try: text = path.read_text(encoding='utf-8-sig')
    except (OSError, UnicodeDecodeError) as exc: raise DataError('讀不到審查檔 {}：{}'.format(path, exc))
    return parse_review_text(text, data, format_only=format_only)
def _valid_iso_date(value):
    s = clean(value)
    if not re.match(r'^\d{4}-\d{2}-\d{2}$', s): return False
    try: datetime.strptime(s, '%Y-%m-%d'); return True
    except ValueError: return False
def validate_header_format(doc, errs):
    rt, pool, picks = doc['結果'], doc['候選池'], doc['入選']
    picked_by, model = doc.get('_who', '').strip(), doc.get('_model', '').strip()
    if not picked_by or not picked_by.startswith(WHO_PREFIXES): errs.append(err('FORMAT', '誰選的', doc['誰選的'] or '空白', '寫稿對話 或 排程任務'))
    approved = doc['本人說好'] or '還沒'
    if approved != '還沒':
        try: assert re.match(r'^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$', approved); datetime.strptime(approved, '%Y-%m-%d %H:%M')
        except (AssertionError, ValueError): errs.append(err('FORMAT', '本人說好', approved, '還沒 或 YYYY-MM-DD HH:MM'))
    if rt not in ('選股', '空手'): errs.append(err('COUNT', '結果', rt or '空白', '選股 或 空手'))
    if len(picks) > 2: errs.append(err('COUNT', '入選數量', len(picks), '最多 2 檔'))
    if len({p['代號'] for p in picks}) != len(picks): errs.append(err('COUNT', '入選代號', [p['代號'] for p in picks], '不可重複'))
    if rt == '選股' and not picks: errs.append(err('COUNT', '入選數量', 0, '選股時至少 1 檔'))
    ereason = doc['空手原因'] or ('' if rt == '空手' else '無')
    if rt == '空手':
        if picks: errs.append(err('COUNT', '入選數量', len(picks), '空手時不可有入選'))
        if ereason in ('', '無', MISSING, '-'): errs.append(err('COUNT', '空手原因', ereason or '空白', '空手必須寫原因'))
    if len(pool) < 2: errs.append(err('POOL', '候選池數量', len(pool), '至少 2 檔'))
    return rt, pool, picks, picked_by, model, approved, ereason
def validate_pct_format(val, field, errs):
    s = clean(val)
    if s and s != MISSING and parse_dec(s) is None: errs.append(err('FORMAT', field, s, '百分比數字或 沒有'))
def validate_pool_item_format(it, sc, pool_map, errs, format_only=False):
    c, g = it['代號'], it['_given']
    if c in pool_map: errs.append(err('POOL', sc + '.代號', c, '不可重複'))
    else: pool_map[c] = it
    for k, ok, exp in (('怎麼找到的', it['怎麼找到的'] in POOL_SOURCES, ' 或 '.join(POOL_SOURCES)), ('完整研究過', it['完整研究過'] in ('是', '否'), '是 或 否'), ('原因', bool(it['原因']), '每一檔都要寫原因')):
        if not ok: errs.append(err('POOL', '{}.{}'.format(sc, k), it[k] or '空白', exp))
    if format_only:
        if not CODE_RE.match(c): errs.append(err('FORMAT', sc + '.代號', c or '空白', '半形數字與英文字母、第一碼為數字、4 到 6 碼'))
        validate_pct_format(g.get('這週漲跌', ''), sc + '.這週漲跌', errs)
    return c, g
def validate_pool_sources(pool, errs):
    srcs = {it['怎麼找到的'] for it in pool}
    errs.extend(err('POOL', '候選池.怎麼找到的', sorted(srcs), '必須包含「{}」'.format(req)) for req in POOL_SOURCES if req not in srcs)
def validate_pick_item_format(it, tag, pool_map, win, errs, format_only=False):
    c, g = it['代號'], it['_given']
    if c not in pool_map: errs.append(err('POOL', tag + '.代號', c or '空白', '必須在候選池裡'))
    elif pool_map[c]['完整研究過'] != '是': errs.append(err('POOL', tag + '.完整研究過', pool_map[c]['完整研究過'], '是'))
    errs.extend(err('FORMAT', '{}.{}'.format(tag, f), '空白', '不可空白') for f in ('入選理由', '和同業比', '失效條件') if not it[f])
    if win is not None:
        if it['催化日期'] not in win: errs.append(err('CATALYST', tag + '.催化日期', it['催化日期'] or '空白', '需在 {} 裡'.format('、'.join(win))))
    elif not _valid_iso_date(it['催化日期']):
        errs.append(err('CATALYST', tag + '.催化日期', it['催化日期'] or '空白', 'YYYY-MM-DD'))
    try: u = urlparse(it['催化出處'])
    except ValueError: u = None
    if not it['催化出處'] or u is None or re.search(r'\s', it['催化出處']) or u.scheme not in ('http', 'https') or not u.netloc:
        errs.append(err('CATALYST', tag + '.催化出處', it['催化出處'] or '空白', 'http 或 https 網址'))
    if not it['下週催化']: errs.append(err('CATALYST', tag + '.下週催化', '空白', '需寫事件內容'))
    if format_only:
        if not CODE_RE.match(c): errs.append(err('FORMAT', tag + '.代號', c or '空白', '半形數字與英文字母、第一碼為數字、4 到 6 碼'))
        for lbl in ('上週收盤', '這週收盤'):
            vs = clean(g.get(lbl, ''))
            if vs and ((d := parse_dec(vs)) is None or d <= 0):
                errs.append(err('FORMAT', '{}.{}'.format(tag, lbl), vs, '大於 0 的數字'))
        validate_pct_format(g.get('這週漲跌', ''), tag + '.這週漲跌', errs)
        lane_s = clean(g.get('屬於', ''))
        if lane_s and lane_s not in ('動能', '反轉', '安靜'):
            errs.append(err('FORMAT', tag + '.屬於', lane_s, '動能、反轉 或 安靜'))
    return c, g
def validate_doc_format(doc, parse_errs, prev_close_date, last_close_date, window_days=None, stop_on_section_error=False):
    if stop_on_section_error and any(e.get('code') == 'FORMAT' and e.get('field') == '## 偷偷埋伏' for e in parse_errs):
        return {'ok': False, 'errors': list(parse_errs), 'record': None}
    errs = list(parse_errs)
    rt, pool, picks, picked_by, model, approved, ereason = validate_header_format(doc, errs)
    pool_map = {}
    for i, it in enumerate(pool, 1):
        validate_pool_item_format(it, '候選池[{}]'.format(it.get('_row', i)), pool_map, errs, format_only=True)
    validate_pool_sources(pool, errs)
    for i, it in enumerate(picks, 1):
        validate_pick_item_format(it, it.get('_title', '入選{}'.format(i)), pool_map, window_days, errs, format_only=True)
    return {'ok': not errs, 'errors': errs,
            'record': {'result': rt, 'picked_by': picked_by, 'model': model,
                       'owner_ok_at': None if approved == '還沒' else approved,
                       'cash_reason': ereason if rt == '空手' else None,
                       'prev_close_date': prev_close_date, 'last_close_date': last_close_date,
                       'pool': [{'code': it['代號'], 'route': it['怎麼找到的'], 'fully_researched': it['完整研究過'] == '是'} for it in pool],
                       'picks': [{'code': it['代號'], 'catalyst_date': it['催化日期']} for it in picks]}}
def validate_doc(doc, parse_errs, data, script_text=None):
    errs, unv, matched, self_rep, calc_map = list(parse_errs), [], [], [], {}
    win = data['meta']['window_days']
    mk_name, ev_name, fin_name = data['names']['market'], data['names']['events'], data['names']['financials']
    rt, pool, picks, picked_by, model, approved, ereason = validate_header_format(doc, errs)
    mark_sr = lambda code: self_rep.append(code) if code and code not in self_rep else None
    pool_map, pool_recs = {}, []
    for i, it in enumerate(pool, 1):
        sc = '候選池[{}]'.format(i)
        c, g = validate_pool_item_format(it, sc, pool_map, errs, format_only=False)
        mr = data['by_code'].get(c)
        if not mr:
            if not data['has_full_market']:
                if not CODE_RE.match(c):
                    errs.append(err('IDENTITY', sc + '.代號', c or '空白', '半形數字與英文字母、第一碼為數字、4 到 6 碼'))
                    pool_recs.append({'code': c, 'name': g.get('名稱', ''), 'market': g.get('市場', ''), 'route': it['怎麼找到的'], 'fully_researched': it['完整研究過'] == '是', 'week_change_pct': None, 'reason': it['原因']}); continue
                miss_f = [f for f in ('名稱', '市場', '這週漲跌') if not g.get(f)]
                gd = parse_dec(g.get('這週漲跌', ''))
                gd = gd.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP) if gd is not None and gd.is_finite() else None
                if miss_f or (g.get('這週漲跌') != MISSING and gd is None):
                    if not miss_f: miss_f = ['這週漲跌']
                    errs.append(err('DATA', sc, c or '空白', '手上的料沒有 {}，請下載 {}；下載不了就在 picks.json 自己填 {}'.format(c or '（空白）', mk_name, '、'.join(miss_f))))
                    pool_recs.append({'code': c, 'name': g.get('名稱', ''), 'market': g.get('市場', ''), 'route': it['怎麼找到的'], 'fully_researched': it['完整研究過'] == '是', 'week_change_pct': None, 'reason': it['原因']}); continue
                mark_sr(c); unv.append('IDENTITY: {} 的資料是你自己填的（手上的料沒有）'.format(c))
                calc_map[('pool', c)] = gd
                pool_recs.append({'code': c, 'name': g['名稱'], 'market': g['市場'], 'route': it['怎麼找到的'], 'fully_researched': it['完整研究過'] == '是', 'week_change_pct': pct_num(gd), 'reason': it['原因']}); continue
            errs.append(err('IDENTITY', sc + '.代號', c or '空白', '料裡存在的代號'))
            pool_recs.append({'code': c, 'name': '', 'market': '', 'route': it['怎麼找到的'], 'fully_researched': it['完整研究過'] == '是', 'week_change_pct': None, 'reason': it['原因']}); continue
        errs.extend(err('IDENTITY', '{}.{}'.format(sc, f), g[f], mr.get(f, '')) for f in ('名稱', '市場') if g.get(f) and norm_cmp(g[f]) != norm_cmp(mr.get(f, '')))
        _, _, chg, _ = calc_price(mr, data); calc_map[('pool', c)] = chg
        if g.get('這週漲跌'):
            gd = parse_dec(g['這週漲跌'])
            if chg is None and g['這週漲跌'] != MISSING: errs.append(err('PRICE', sc + '.這週漲跌', g['這週漲跌'], MISSING))
            elif chg is not None and (gd is None or abs(gd - chg) > Decimal('0.02')): errs.append(err('PRICE', sc + '.這週漲跌', g['這週漲跌'], fmt_pct(chg)))
        pool_recs.append({'code': c, 'name': mr.get('名稱', ''), 'market': mr.get('市場', ''), 'route': it['怎麼找到的'],
                          'fully_researched': it['完整研究過'] == '是', 'week_change_pct': pct_num(chg), 'reason': it['原因']})
    validate_pool_sources(pool, errs)
    pick_recs = []
    for i, it in enumerate(picks, 1):
        tag = '入選{}'.format(i)
        c, g = validate_pick_item_format(it, tag, pool_map, win, errs, format_only=False)
        mr = data['by_code'].get(c)
        if not mr:
            if not data['has_full_market']:
                if not CODE_RE.match(c):
                    errs.append(err('IDENTITY', tag + '.代號', c or '空白', '半形數字與英文字母、第一碼為數字、4 到 6 碼'))
                    unv.append('PRICE: {} 代號格式不合、沒核對'.format(c or tag))
                    unv.append(('CATALYST: 缺 {}（{} {} 沒核對）'.format(ev_name, c, it['催化日期'])) if not data['has_events'] else ('CATALYST: {} 代號格式不合、沒核對'.format(c or tag)))
                    if script_text is not None: unv.append('CONSISTENCY: {} 代號格式不合、沒核對'.format(c or tag))
                    continue
                prev, last = parse_dec(g.get('上週收盤', '')), parse_dec(g.get('這週收盤', ''))
                miss_f = [f for f in ('名稱', '市場') if not g.get(f)] + ([f for f, d in (('上週收盤', prev), ('這週收盤', last)) if d is None or d <= 0])
                if miss_f:
                    errs.append(err('DATA', tag, c or '空白', '手上的料沒有 {}，請下載 {}；下載不了就在 picks.json 自己填 {}'.format(c or '（空白）', mk_name, '、'.join(miss_f))))
                    unv.append('PRICE: {} 代號不在料裡、沒核對'.format(c or tag))
                    unv.append(('CATALYST: 缺 {}（{} {} 沒核對）'.format(ev_name, c, it['催化日期'])) if not data['has_events'] else ('CATALYST: {} 代號不在料裡、沒核對'.format(c or tag)))
                    if script_text is not None: unv.append('CONSISTENCY: {} 代號不在料裡、沒核對'.format(c or tag))
                    continue
                chg = (last - prev) / prev * Decimal('100')
                bucket = '動能' if chg > Decimal('3') else ('反轉' if chg < Decimal('-3') else '安靜')
                nm, mkt = g['名稱'], g['市場']
                mark_sr(c); unv.append('PRICE: {} 的收盤是你自己填的'.format(c))
            else:
                errs.append(err('IDENTITY', tag + '.代號', c or '空白', '料裡存在的代號'))
                unv.extend(['PRICE: {} 代號不在料裡、沒核對'.format(c or tag), 'CATALYST: {} 代號不在料裡、沒核對'.format(c or tag)])
                if script_text is not None: unv.append('CONSISTENCY: {} 代號不在料裡、沒核對'.format(c or tag))
                continue
        else:
            errs.extend(err('IDENTITY', '{}.{}'.format(tag, f), g[f], mr.get(f, '')) for f in ('名稱', '市場') if g.get(f) and norm_cmp(g[f]) != norm_cmp(mr.get(f, '')))
            prev, last, chg, bucket = calc_price(mr, data)
            nm, mkt = mr.get('名稱', ''), mr.get('市場', '')
        calc_map[('pick', c)] = (prev, last, chg, bucket)
        if chg is None: errs.append(err('PRICE', tag + '.收盤', MISSING, '兩日收盤都要有且大於 0'))
        else:
            if chg > Decimal('3'): errs.append(err('PRICE', tag + '.這週漲跌', fmt_pct(chg, 4), '<= 3.00%（不四捨五入）'))
            if mr: errs.extend(err('PRICE', '{}.{}'.format(tag, lbl), g[lbl], fmt_dec(off)) for lbl, off in (('上週收盤', prev), ('這週收盤', last)) if g.get(lbl) and parse_dec(g[lbl]) != off)
            if g.get('這週漲跌') and ((gd := parse_dec(g['這週漲跌'])) is None or abs(gd - chg) > Decimal('0.02')): errs.append(err('PRICE', tag + '.這週漲跌', g['這週漲跌'], fmt_pct(chg)))
            if g.get('屬於') and g['屬於'] != bucket: errs.append(err('PRICE', tag + '.屬於', g['屬於'], bucket))
            pool_chg = calc_map.get(('pool', c))
            if pool_chg is not None and abs(pool_chg - chg) > Decimal('0.01'):
                errs.append(err('PRICE', tag + '.這週漲跌（與候選池核對）', fmt_pct(pool_chg), fmt_pct(chg)))
            elif c in pool_map and pool_chg is None and pool_map[c]['_given'].get('這週漲跌') == MISSING:
                errs.append(err('PRICE', tag + '.這週漲跌（與候選池核對）', MISSING, fmt_pct(chg)))
        fr = data['fin_by_code'].get(c)
        if fr or data['has_full_fin']:
            cfin, pfin = fmt_fin(fr, data['fin_cols']['curr']), fmt_fin(fr, data['fin_cols']['prev'])
            for fk, fv in (('這一期數字', cfin), ('去年同期數字', pfin)):
                if g.get(fk) and norm_cmp(fv) not in norm_cmp(g[fk]):
                    if clean(g[fk]).startswith('缺件') and fv != '缺件：料裡沒有':
                        unv.append('IDENTITY: {}.{} 寫缺件、沒核對（料裡有：{}，可以補上）'.format(tag, fk, fv))
                    else:
                        errs.append(err('IDENTITY', '{}.{}'.format(tag, fk), g[fk], fv))
        else:
            cfin, pfin = g.get('這一期數字') or '缺件：料裡沒有', g.get('去年同期數字') or '缺件：料裡沒有'
            if any(g.get(k) not in (None, '', '缺件：料裡沒有') for k in ('這一期數字', '去年同期數字')): mark_sr(c); unv.append('IDENTITY: {} 的財報數字是你自己填的'.format(c))
            else: unv.append('IDENTITY: {} 缺 {}、財報沒核對'.format(c, fin_name))
        if it['催化日期'] in win:
            if not data['has_events']: unv.append('CATALYST: 缺 {}（{} {} 沒核對）'.format(ev_name, c, it['催化日期']))
            else:
                code_evs = sorted(data['events_by_code'].get(c, []), key=lambda e: (e.get('日期', ''), e.get('事件', '')))
                if any(e.get('日期') == it['催化日期'] for e in code_evs): matched.append('{} {} 對得上'.format(c, it['催化日期']))
                else:
                    ev_desc = '、'.join('{} {}'.format(e.get('日期', '')[5:], e.get('事件', '')) for e in code_evs) if code_evs else '沒有'
                    unv.append('CATALYST: {} {} 料裡沒有、沒核對（料裡這檔下週的事件是 {}）'.format(c, it['催化日期'], ev_desc))
        if script_text is not None and nm not in script_text: errs.append(err('CONSISTENCY', tag + '.名稱', nm, '需出現在口播稿'))
        pick_recs.append({'code': c, 'name': nm, 'market': mkt,
                          'prev_close_date': data['meta']['prev_close_date'], 'prev_close': float(prev) if prev is not None else None,
                          'last_close_date': data['meta']['last_close_date'], 'last_close': float(last) if last is not None else None,
                          'week_change_pct': pct_num(chg), 'price_lane': bucket, 'reason': it['入選理由'],
                          'latest_quarter': cfin, 'same_quarter_last_year': pfin, 'catalyst': it['下週催化'],
                          'catalyst_date': it['催化日期'], 'catalyst_url': it['催化出處'], 'peer_comparison': it['和同業比'], 'invalidation': it['失效條件']})
    if script_text is None: unv.append('CONSISTENCY: 還沒核對口播稿')
    ec = {e['code'] for e in errs}
    checks = {c: ('錯' if c in ec else ('沒核對' if any(u.startswith(c + ':') for u in unv) else '過')) for c in CHECK_CODES}
    for extra in ('FORMAT', 'DATA'):
        if extra in ec: checks[extra] = '錯'
    return {'ok': not errs, 'checks': checks, 'errors': errs, 'unverified': unv, 'catalyst_matched': matched,
            'self_reported': self_rep, '_calc': calc_map,
            'record': {'result': rt, 'picked_by': picked_by, 'model': model,
                       'owner_ok_at': None if approved == '還沒' else approved,
                       'cash_reason': ereason if rt == '空手' else None,
                       'prev_close_date': data['meta']['prev_close_date'], 'last_close_date': data['meta']['last_close_date'],
                       'pool': pool_recs, 'picks': pick_recs}}
def render_md(rec, data, calc_map):
    pl, ll = short_date(rec['prev_close_date']), short_date(rec['last_close_date'])
    who = '{}，{}'.format(rec['picked_by'], rec['model']) if rec['picked_by'] and rec['model'] else (rec['picked_by'] or rec['model'])
    out = ['## 偷偷埋伏', '', '- 結果：{}'.format(rec['result']), '- 誰選的：{}'.format(who),
           '- 本人說好：{}'.format(rec['owner_ok_at'] or '還沒'), '- 空手原因：{}'.format(rec['cash_reason'] or '無'),
           '', '### 候選池', '', '| ' + ' | '.join(POOL_HDRS) + ' |', '| ' + ' | '.join(['---'] * 7) + ' |']
    for r in rec['pool']:
        chg = calc_map.get(('pool', r['code']))
        vals = (r['code'], r['name'], r['market'], r['route'], '是' if r['fully_researched'] else '否', fmt_pct(chg) if chg is not None else MISSING, r['reason'])
        out.append('| ' + ' | '.join(esc_cell(str(v)) for v in vals) + ' |')
    for idx, p in enumerate(rec['picks'], 1):
        prev, last, chg, bucket = calc_map[('pick', p['code'])]
        pairs = (('代號', p['code']), ('名稱', p['name']), ('市場', p['market']),
                 ('{} 收盤'.format(pl), fmt_dec(prev) if prev is not None else MISSING),
                 ('{} 收盤'.format(ll), fmt_dec(last) if last is not None else MISSING),
                 ('這週漲跌', fmt_pct(chg) if chg is not None else MISSING), ('屬於', bucket or MISSING),
                 ('入選理由', p['reason']), ('這一期數字', p['latest_quarter']), ('去年同期數字', p['same_quarter_last_year']),
                 ('下週催化', p['catalyst']), ('催化日期', p['catalyst_date']), ('催化出處', p['catalyst_url']),
                 ('和同業比', p['peer_comparison']), ('失效條件', p['invalidation']))
        out += ['', '### 入選 {}'.format(idx), ''] + ['- {}：{}'.format(lbl, val) for lbl, val in pairs]
    return '\n'.join(out) + '\n'
def print_missing(data, stream=None):
    if data['missing']: print('這次沒有：{}。需要時再下載。'.format('、'.join(data['missing'])), file=stream or sys.stdout)
    elif data['news_missing']: print('提醒：缺少重大公告檔（news），這份可缺，未影響檢查。', file=stream or sys.stdout)
def print_report(res, data, show_unv=True):
    print_missing(data)
    for k, v in res['checks'].items(): print('{}：{}'.format(k, v))
    for n in res['catalyst_matched']: print('催化事件核對：{}'.format(n))
    for e in res['errors']: print('[{}] 欄位：{}｜寫了：{}｜應該：{}'.format(e['code'], e['field'], e['got'], e['expected']))
    if show_unv and res['unverified']: print('沒核對：' + '；'.join(res['unverified']))
def cmd_lookup(args):
    data = load_data(Path(args.data), full=args.full); fc = data['fin_cols']
    print_missing(data)
    if args.events:
        if not data['has_events']: print('手上的料沒有 {}，請下載後再查事件。'.format(data['names']['events'])); return 0
        evs = sorted(data['event_rows'], key=lambda r: (r.get('日期', ''), r.get('代號', '')))
        print('下週事件（共 {} 筆，照日期、代號排序，不排名）：'.format(len(evs)))
        for r in evs: print(' | '.join(r.get(h, MISSING) or MISSING for h in data['event_hdrs']))
        return 0
    if not args.queries: raise DataError('請輸入代號、名稱，或加上 --事件')
    for q in args.queries:
        mr = data['by_code'].get(q) or (data['by_name'][q][0] if q in data['by_name'] else None)
        if not mr:
            print('手上的料沒有 {}（可能是手上的料沒有，請下載 {}）'.format(q, data['names']['market']) if not data['has_full_market'] else '料裡沒有：{}'.format(q))
            near = [r for r in data['market_rows'] if q in r.get('代號', '') or q in r.get('名稱', '')]
            if not near and data['market_rows']: near = [data['by_code'][n] if n in data['by_code'] else data['by_name'][n][0] for n in difflib.get_close_matches(q, list(data['by_name']) + list(data['by_code']), n=5, cutoff=0.4)]
            near = sorted({r['代號']: r for r in near}.values(), key=lambda r: r['代號'])
            if near: print('相近的：' + '、'.join('{} {}'.format(r['代號'], r['名稱']) for r in near[:10]))
            continue
        c = mr['代號']
        for n in NOTICES: print('注意：' + n)
        print('=== {} {}（{}）===\n[全市場]'.format(c, mr.get('名稱', ''), mr.get('市場', '')))
        for h in data['market_hdrs']: print('  {}：{}'.format(h, mr.get(h, MISSING) or MISSING))
        for lbl, key, sk, hdrs, avail in (('下週事件', 'events', '日期', data['event_hdrs'], data['has_events']), ('重大公告', 'news', '發言日', data['headers'].get('news', []), data['present']['news'])):
            rows = sorted(data[key + '_by_code'].get(c, []), key=lambda r: r.get(sk, ''))
            print('[{}] {}'.format(lbl, '缺檔' if not avail else ('沒有' if not rows else '{} 筆'.format(len(rows)))))
            for r in rows: print('  ' + ' | '.join(r.get(h, MISSING) or MISSING for h in hdrs))
        fr = data['fin_by_code'].get(c); print('[財報] {}'.format('缺檔' if not data['has_full_fin'] and not fr else ('沒有' if not fr else '')))
        for h in (data['fin_hdrs'] if fr else ()): print('  {}：{}'.format(h, fr.get(h, MISSING) or MISSING))
        if not data['has_full_market']: print('[同產業] 看同業要下載 {}'.format(data['names']['market'])); continue
        ind = mr.get('產業', '')
        if clean(ind) in ('', MISSING): print('[同產業] 官方沒有分類'); continue
        peers = sorted([r for r in data['market_rows'] if r.get('產業') == ind and r.get('代號') != c], key=lambda r: r['代號'])
        if not (args.peers or args.all):
            print('[同產業：{}，共 {} 家；要看加 --同業]'.format(ind, len(peers)))
            continue
        print('[同產業：{}，共 {} 家（照代號排序）]'.format(ind, len(peers)))
        for pr in (peers if args.all else peers[:PAGE_SIZE]):
            pf, (_, _, pchg, pblk) = data['fin_by_code'].get(pr['代號']) or {}, calc_price(pr, data)
            def gv(col):
                v = clean(pf.get(col)) if col else ''
                return MISSING if v in ('', MISSING) else (v if v.endswith('%') else v + '%')
            print('  {} {} | {} | {} | 季年增 {} | 毛利 {} | 去年毛利 {} | 月年增 {}'.format(pr['代號'], pr.get('名稱', ''), fmt_pct(pchg) if pchg is not None else MISSING, pblk or MISSING, gv(fc['q_yoy']), gv(fc['curr'].get('gm') if fc['curr'] else None), gv(fc['prev'].get('gm') if fc['prev'] else None), gv(fc['m_yoy'])))
        if not args.all and len(peers) > PAGE_SIZE: print('還有 {} 家，用 --全部 看完'.format(len(peers) - PAGE_SIZE))
    return 0
def run_check(args):
    data, st = load_data(Path(args.data), full=args.full), None
    if args.script:
        try: st = Path(args.script).read_text(encoding='utf-8-sig')
        except (OSError, UnicodeDecodeError) as exc: raise DataError('讀不到口播稿 {}：{}'.format(args.script, exc))
    doc, perrs = parse_picks_json(Path(args.picks), data) if args.picks else parse_review_md(Path(args.review), data)
    return data, validate_doc(doc, perrs, data, st), st
def cmd_format_check(args):
    if not _valid_iso_date(args.prev_close_date) or not _valid_iso_date(args.last_close_date):
        raise DataError('收盤日期必須是有效的 YYYY-MM-DD')
    win = None
    if args.window_days:
        win = [clean(d) for d in args.window_days.split(',') if clean(d)]
        if any(not _valid_iso_date(d) for d in win): raise DataError('--window-days 必須是逗號分隔的 YYYY-MM-DD')
    meta = {'prev_close_date': clean(args.prev_close_date), 'last_close_date': clean(args.last_close_date)}
    doc, perrs = parse_review_md(Path(args.review), {'meta': meta}, format_only=True)
    res = validate_doc_format(doc, perrs, meta['prev_close_date'], meta['last_close_date'], window_days=win, stop_on_section_error=True)
    if args.json:
        print(json.dumps({'tool_version': FORMAT_TOOL_VERSION, 'mode': 'format_only', **res}, ensure_ascii=False, indent=2))
    else:
        for e in res['errors']: print('[{}] 欄位：{}｜寫了：{}｜應該：{}'.format(e['code'], e['field'], e['got'], e['expected']))
    return 0 if res['ok'] else 1
def cmd_check(args):
    data, res, _ = run_check(args)
    if args.json:
        print_missing(data, stream=sys.stderr)
        out = {'tool_version': VERSION, 'full_data': data['full_data'], 'missing': data['missing'], 'self_reported': res['self_reported'],
               'data': {'last_close_date': data['meta']['last_close_date'], 'manifest_sha256': data['manifest_sha256']},
               **{k: res[k] for k in ('ok', 'checks', 'errors', 'unverified', 'record')}}
        print(json.dumps(out, ensure_ascii=False, indent=2))
    else: print_report(res, data)
    return 0 if res['ok'] else 1
def cmd_write(args):
    data, res, st = run_check(args)
    if not res['ok']: print_report(res, data); return 1
    out_dir = Path(args.out); md_p, card_p = out_dir / '偷偷埋伏.md', out_dir / '偷偷埋伏-圖卡.json'
    for p in (md_p, card_p):
        if p.exists() or p.is_symlink(): raise DataError('輸出檔已存在，不覆蓋：{}（請換一個新的 --out 資料夾）'.format(p))
    rec = res['record']; md_text = render_md(rec, data, res['_calc'])
    rt_doc, rt_errs = parse_review_text(md_text, data); rt_res = validate_doc(rt_doc, rt_errs, data, st)
    diffs = diff_records(rec, rt_res['record'])
    if not rt_res['ok'] or diffs:
        print('寫出前自我檢查失敗，未產生任何檔案：')
        for e in rt_res['errors']: print('[{}] 欄位：{}｜寫了：{}｜應該：{}'.format(e['code'], e['field'], e['got'], e['expected']))
        for fp, av, bv in diffs: print('[ROUNDTRIP] 欄位：{}｜寫出前：{}｜讀回：{}'.format(fp, av, bv))
        return 1
    cards, flow_missing = [], []
    if rec['result'] != '空手':
        for p in rec['picks']:
            mr = data['by_code'].get(p['code'])
            if mr: cards.append({'name': p['name'], 'code': p['code'], 'pos': '偷偷埋伏', 'tag': '埋伏股', 'chg': p['week_change_pct'],
                                 'f_week': parse_lot(mr.get('外資買賣超(張)')), 't_week': parse_lot(mr.get('投信買賣超(張)')),
                                 'f': parse_daily(mr.get('外資每日(張)')), 't': parse_daily(mr.get('投信每日(張)'))})
            else:
                flow_missing.append(p['code'])
                cards.append({'name': p['name'], 'code': p['code'], 'pos': '偷偷埋伏', 'tag': '埋伏股', 'chg': p['week_change_pct'],
                              'f_week': None, 't_week': None, 'f': [], 't': []})
    try:
        out_dir.mkdir(parents=True, exist_ok=True)
        with md_p.open('x', encoding='utf-8') as f: f.write(md_text)
        with card_p.open('x', encoding='utf-8') as f: json.dump(cards, f, ensure_ascii=False, indent=2); f.write('\n')
    except OSError as exc: raise DataError('寫入失敗：{}'.format(exc))
    print_report(res, data, show_unv=False); print('已寫出：{}、{}'.format(md_p, card_p))
    if rec['result'] == '空手': print('空手：圖卡那格要寫空手。')
    if flow_missing: print('提醒：{} 沒有法人資料，圖卡的法人數字要自己補。'.format('、'.join(flow_missing)))
    print('口播稿要出現的名稱：{}（口播稿、candidate-review、圖卡三個地方要一樣）'.format('、'.join(p['name'] for p in rec['picks']) or '無'))
    if rec['owner_ok_at'] is None: print('本人說好：還沒（本人說好以後，把時間填進 picks.json，換一個新的 --out 資料夾再跑一次寫出）')
    if res['unverified']: print('沒核對：' + '；'.join(res['unverified']))
    return 0
def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__); sub = p.add_subparsers(dest='cmd')
    lp = sub.add_parser('查', aliases=['lookup']); lp.add_argument('--data', required=True); lp.add_argument('--事件', '--events', dest='events', action='store_true'); lp.add_argument('--同業', '--peers', dest='peers', action='store_true'); lp.add_argument('--全部', '--all', dest='all', action='store_true'); lp.add_argument('--全套', '--full', dest='full', action='store_true'); lp.add_argument('queries', nargs='*')
    cp = sub.add_parser('檢查', aliases=['check']); cp.add_argument('--data', required=True); g = cp.add_mutually_exclusive_group(required=True); g.add_argument('--picks'); g.add_argument('--review'); cp.add_argument('--script'); cp.add_argument('--json', action='store_true'); cp.add_argument('--全套', '--full', dest='full', action='store_true')
    wp = sub.add_parser('寫出', aliases=['write']); wp.add_argument('--data', required=True); wp.add_argument('--picks', required=True); wp.add_argument('--out', required=True); wp.add_argument('--script'); wp.add_argument('--全套', '--full', dest='full', action='store_true')
    fp = sub.add_parser('格式', aliases=['format-check']); fp.add_argument('--review', required=True); fp.add_argument('--prev-close-date', required=True); fp.add_argument('--last-close-date', required=True); fp.add_argument('--window-days'); fp.add_argument('--json', action='store_true')
    args = p.parse_args(argv)
    if not args.cmd: p.print_help(sys.stderr); return 2
    try:
        if args.cmd in ('查', 'lookup'): return cmd_lookup(args)
        if args.cmd in ('檢查', 'check'): return cmd_check(args)
        if args.cmd in ('格式', 'format-check'): return cmd_format_check(args)
        return cmd_write(args)
    except DataError as exc:
        if getattr(args, 'json', False):
            print(json.dumps({'ok': False, 'tool_version': VERSION, 'full_data': False, 'missing': [], 'self_reported': [],
                              'errors': [err('DATA', '料', str(exc), '可讀取且通過校驗的資料與檔案')], 'unverified': [], 'record': None}, ensure_ascii=False, indent=2))
        print('錯誤：' + str(exc), file=sys.stderr); return 2
if __name__ == '__main__': sys.exit(main())
