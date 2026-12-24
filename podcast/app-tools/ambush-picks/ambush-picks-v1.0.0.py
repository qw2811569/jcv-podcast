#!/usr/bin/env python3
"""離線選股工具：查一檔、檢查判斷、寫出固定格式。不選股、不排名、不推薦、不連網。"""
import argparse, csv, difflib, hashlib, io, json, re, sys
from datetime import datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from urllib.parse import urlparse

MISSING, PAGE_SIZE = '沒有', 40
POOL_SOURCES = ('下週有法說或公告', '同一條供應鏈')
CHECK_CODES = ('COUNT', 'POOL', 'IDENTITY', 'PRICE', 'CATALYST', 'CONSISTENCY')
TOP_KEYS = ('結果', '誰選的', '本人說好', '空手原因')
POOL_HDRS = ('代號', '名稱', '市場', '怎麼找到的', '完整研究過', '這週漲跌', '選或不選的原因')
PICK_J = ('代號', '入選理由', '下週催化', '催化日期', '催化出處', '和同業比', '失效條件')
PICK_G = ('名稱', '市場', '這週漲跌', '屬於', '這一期數字', '去年同期數字')
Q_MAP, Q_ZH = {'一': 1, '二': 2, '三': 3, '四': 4, '1': 1, '2': 2, '3': 3, '4': 4}, {1: '一', 2: '二', 3: '三', 4: '四'}
NOTICES, NUM_TR = ('產業是官方大分類，不等於同一條供應鏈', '法人買賣超只能用來剔除，不能當選股理由'), str.maketrans({'＋': '+', '−': '-', '–': '-'})
class DataError(Exception): pass
def clean(v): return '' if v is None else str(v).strip()
def err(c, f, g, e): return {'code': c, 'field': f, 'got': str(g), 'expected': str(e)}
def fmt_dec(d): s = format(d, 'f'); return s.rstrip('0').rstrip('.') if '.' in s else s
def fmt_pct(d, n=2): return ('{:.' + str(n) + 'f}%').format(d.quantize(Decimal('1').scaleb(-n), rounding=ROUND_HALF_UP))
def short_date(iso): dt = datetime.strptime(iso, '%Y-%m-%d'); return '{:02d}/{:02d}'.format(dt.month, dt.day)
def close_keys(iso):
    dt = datetime.strptime(iso, '%Y-%m-%d')
    return {v + '收盤' for v in (iso, '{:02d}/{:02d}'.format(dt.month, dt.day), '{}/{}'.format(dt.month, dt.day))}
def parse_dec(v):
    s = clean(v).replace(',', '').translate(NUM_TR)
    s = s[:-1].strip() if s.endswith('%') else s
    if s in ('', MISSING): return None
    try: return Decimal(s)
    except InvalidOperation: return None
def parse_lot(v):
    d = parse_dec(v)
    return None if d is None else (int(d) if d == d.to_integral_value() else float(d))
def parse_daily(v): return [] if clean(v) in ('', MISSING) else [parse_lot(t) for t in clean(v).split()]
def esc_cell(v): return v.replace('\\', '\\\\').replace('|', '\\|').replace('\r\n', '\n').replace('\n', '\\n')
def strip_bold(t):
    s = t.strip()
    while len(s) >= 4 and s.startswith('**') and s.endswith('**') and s[2:-2].count('**') % 2 == 0: s = s[2:-2].strip()
    return s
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

def find_close_cols(headers, prev_date, last_date):
    f = lambda iso: next((h for h in headers if re.sub(r'\s+', '', h) in close_keys(iso)), None)
    p, l = f(prev_date), f(last_date)
    if p and l: return p, l
    fb = [h for h in headers if h.endswith('收盤')]
    if len(fb) >= 2: return p or fb[0], l or fb[1]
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

def load_data(data_dir):
    mp = data_dir / '6-選股料-0-資料說明.json'
    if not mp.is_file() or mp.is_symlink(): raise DataError('讀不到資料說明檔：{}'.format(mp))
    try: meta = json.loads(mp.read_text(encoding='utf-8-sig'))
    except (OSError, ValueError) as exc: raise DataError('資料說明檔格式錯誤：{}'.format(exc))
    if not isinstance(meta, dict) or meta.get('schema') != 'ambush-data/v1': raise DataError('資料說明 schema 不是 ambush-data/v1')
    if any(not meta.get(k) for k in ('prev_close_date', 'last_close_date', 'week_days', 'window_days')) or not isinstance(meta.get('files'), dict):
        raise DataError('資料說明缺少必要欄位或 files 格式錯誤')
    loaded, headers, news_missing = {}, {}, False
    for key in ('market', 'events', 'financials', 'news'):
        ent = meta['files'].get(key)
        if key == 'news' and not ent: news_missing, loaded[key], headers[key] = True, [], []; continue
        if not isinstance(ent, dict) or not ent.get('name') or 'sha256' not in ent or 'rows' not in ent: raise DataError('資料說明 files.{} 不完整'.format(key))
        name = str(ent['name'])
        if Path(name).name != name or name in ('', '.', '..'): raise DataError('檔名不合法：{}'.format(name))
        path = data_dir / name
        if not path.is_file() or path.is_symlink():
            if key == 'news': news_missing, loaded[key], headers[key] = True, [], []; continue
            raise DataError('缺少檔案：{}，請重新下載 {}'.format(name, name))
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
        loaded[key], headers[key] = rows, hdrs
    prev_col, last_col = find_close_cols(headers['market'], meta['prev_close_date'], meta['last_close_date'])
    grp = lambda rows, k: {v: [r for r in rows if r.get(k, '') == v] for v in {r.get(k, '') for r in rows}}
    return {'meta': meta, 'files': loaded, 'headers': headers, 'news_missing': news_missing, 'prev_col': prev_col, 'last_col': last_col,
            'fin_cols': find_fin_cols(headers['financials']), 'by_code': {r['代號']: r for r in loaded['market'] if r.get('代號')},
            'by_name': grp([r for r in loaded['market'] if r.get('名稱')], '名稱'), 'events_by_code': grp(loaded['events'], '代號'),
            'news_by_code': grp(loaded['news'], '代號'), 'fin_by_code': {r['代號']: r for r in loaded['financials'] if r.get('代號')}}

def calc_price(row, data):
    p, l = parse_dec(row.get(data['prev_col'])), parse_dec(row.get(data['last_col']))
    if p is None or l is None or p <= 0 or l <= 0: return p, l, None, None
    c = (l - p) / p * Decimal('100')
    return p, l, c, ('動能' if c > Decimal('3') else ('反轉' if c < Decimal('-3') else '安靜'))

def read_close_kv(raw_kv, meta, scope, errs):
    p_ks, l_ks, kv, pv, lv = close_keys(meta['prev_close_date']), close_keys(meta['last_close_date']), {}, None, None
    for k, v in raw_kv.items():
        nk = re.sub(r'\s+', '', str(k))
        if nk in p_ks:
            if pv is not None: errs.append(err('FIELDS', scope + '.上週收盤', '重複欄位', '只能一次'))
            pv = v
        elif nk in l_ks:
            if lv is not None: errs.append(err('FIELDS', scope + '.這週收盤', '重複欄位', '只能一次'))
            lv = v
        else: kv[k] = v
    return kv, pv, lv

def parse_picks_json(path, data):
    try: obj = json.loads(path.read_text(encoding='utf-8-sig'))
    except (OSError, ValueError) as exc: raise DataError('讀不到判斷檔 {}：{}'.format(path, exc))
    if not isinstance(obj, dict): raise DataError('判斷檔必須是 JSON 物件')
    errs = [err('FIELDS', k, type(obj[k]).__name__, '陣列') for k in ('候選池', '入選') if k in obj and not isinstance(obj[k], list)]
    pool, picks = [], []
    for it in (obj.get('候選池') if isinstance(obj.get('候選池'), list) else []):
        if isinstance(it, dict):
            g = {k: clean(it.get(k)) for k in ('名稱', '市場', '這週漲跌') if clean(it.get(k))}
            if not g.get('這週漲跌') and clean(it.get('這週漲跌%')): g['這週漲跌'] = clean(it.get('這週漲跌%'))
            pool.append({**{k: clean(it.get(k)) for k in ('代號', '怎麼找到的', '完整研究過', '原因')}, '_given': g})
    for it in (obj.get('入選') if isinstance(obj.get('入選'), list) else []):
        if isinstance(it, dict):
            kv, pv, lv = read_close_kv({k: clean(v) for k, v in it.items()}, data['meta'], '入選', errs)
            g = {k: kv[k] for k in PICK_G if kv.get(k)}
            if not g.get('這週漲跌') and kv.get('這週漲跌%'): g['這週漲跌'] = kv['這週漲跌%']
            if pv is not None: g['上週收盤'] = pv
            if lv is not None: g['這週收盤'] = lv
            picks.append({**{k: kv.get(k, '') for k in PICK_J}, '_given': g})
    who, model = clean(obj.get('誰選的')), clean(obj.get('模型'))
    return {'結果': clean(obj.get('結果')), '誰選的': '{}，{}'.format(who, model) if who and model else (who or model),
            '本人說好': clean(obj.get('本人說好')), '空手原因': clean(obj.get('空手原因')), '候選池': pool, '入選': picks}, errs

def parse_review_md(path, data):
    try: text = path.read_text(encoding='utf-8-sig')
    except (OSError, UnicodeDecodeError) as exc: raise DataError('讀不到審查檔 {}：{}'.format(path, exc))
    text = re.sub(r'(?ms)^[ \t]*(`{3,}|~{3,})[^\n]*\n.*?^[ \t]*\1[ \t]*$', '', text)
    secs = re.findall(r'(?ms)^##[ \t]+(?:\*\*)?偷偷埋伏(?:\*\*)?[ \t]*\n(.*?)(?=^#{1,2}[ \t]+|\Z)', text)
    if len(secs) != 1:
        return {**{k: '' for k in TOP_KEYS}, '候選池': [], '入選': []}, [err('FIELDS', '## 偷偷埋伏', '找到 {} 段'.format(len(secs)), '恰好 1 段 ## 偷偷埋伏')]
    errs, seen, pool, picks, pool_seen = [], set(), [], [], False
    def bullets(block, scope):
        out = {}
        for ln in block.splitlines():
            m = re.match(r'^[-*]\s+\*\*(.+?)[:：]\*\*\s*(.*?)\s*$', ln) or re.match(r'^[-*]\s+([^:：]+?)\s*[:：]\s*(.*?)\s*$', ln)
            if not m: continue
            k, v = strip_bold(m.group(1)), strip_bold(m.group(2))
            if k in out: errs.append(err('FIELDS', '{}.{}'.format(scope, k), '重複欄位', '每一欄只能出現一次'))
            else: out[k] = v
        return out
    parts = re.split(r'(?m)^###[ \t]+(.+?)[ \t]*$', secs[0])
    top = bullets(parts[0], '偷偷埋伏')
    errs.extend(err('FIELDS', '偷偷埋伏.' + k, '缺欄', '必填欄位') for k in TOP_KEYS if k not in top)
    for raw_t, body in zip(parts[1::2], parts[2::2]):
        title = strip_bold(raw_t)
        if title in seen: errs.append(err('FIELDS', '### ' + title, '重複標題', '同層標題不可重複'))
        seen.add(title)
        if title == '候選池' and not pool_seen:
            pool_seen = True
            tl = [ln for ln in body.splitlines() if ln.strip().startswith('|')]
            if len(tl) < 2: errs.append(err('FIELDS', '候選池', '沒有表格', '需含 7 欄表格')); continue
            hdrs = [strip_bold(c) for c in split_md_row(tl[0])]
            if len(set(hdrs)) != len(hdrs): errs.append(err('FIELDS', '候選池表頭', hdrs, '表頭不可重複'))
            errs.extend(err('FIELDS', '候選池表頭.' + h, '缺欄', h) for h in POOL_HDRS if h not in hdrs)
            for rln in tl[2 if re.match(r'^[\s|:\-]+$', tl[1]) else 1:]:
                cells = [strip_bold(c) for c in split_md_row(rln)]
                if len(cells) != len(hdrs): errs.append(err('FIELDS', '候選池列', '{} 欄'.format(len(cells)), '{} 欄'.format(len(hdrs)))); continue
                rm = dict(zip(hdrs, cells))
                pool.append({'代號': rm.get('代號', ''), '怎麼找到的': rm.get('怎麼找到的', ''), '完整研究過': rm.get('完整研究過', ''),
                             '原因': rm.get('選或不選的原因', ''), '_given': {k: rm.get(k, '') for k in ('名稱', '市場', '這週漲跌')}})
        elif re.match(r'^入選\s*\d+$', title):
            kv, pv, lv = read_close_kv(bullets(body, title), data['meta'], title, errs)
            errs.extend(err('FIELDS', '{}.{}'.format(title, k), '缺欄', '必填欄位') for k in PICK_G + PICK_J if k not in kv)
            errs.extend(err('FIELDS', '{}.{} 收盤'.format(title, short_date(iso)), '缺欄', '必填欄位')
                        for iso, val in ((data['meta']['prev_close_date'], pv), (data['meta']['last_close_date'], lv)) if val is None)
            g = {k: kv[k] for k in PICK_G if kv.get(k)}
            if pv is not None: g['上週收盤'] = pv
            if lv is not None: g['這週收盤'] = lv
            picks.append({**{k: kv.get(k, '') for k in PICK_J}, '_given': g})
        elif title != '候選池': errs.append(err('FIELDS', '### ' + title, '未預期標題', '候選池 或 入選 N'))
    if not pool_seen: errs.append(err('FIELDS', '### 候選池', '缺段', '必須有 ### 候選池'))
    return {**{k: top.get(k, '') for k in TOP_KEYS}, '候選池': pool, '入選': picks}, errs

def validate_doc(doc, parse_errs, data, script_text=None):
    errs, unv, matched = list(parse_errs), [], []
    rt, pool, picks, win = doc['結果'], doc['候選池'], doc['入選'], data['meta']['window_days']
    approved = doc['本人說好'] or '還沒'
    if approved != '還沒':
        try: assert re.match(r'^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$', approved); datetime.strptime(approved, '%Y-%m-%d %H:%M')
        except (AssertionError, ValueError): errs.append(err('FIELDS', '本人說好', approved, '還沒 或 YYYY-MM-DD HH:MM'))
    if rt not in ('選股', '空手'): errs.append(err('COUNT', '結果', rt or '空白', '選股 或 空手'))
    if len(picks) > 2: errs.append(err('COUNT', '入選數量', len(picks), '最多 2 檔'))
    if len({p['代號'] for p in picks}) != len(picks): errs.append(err('COUNT', '入選代號', [p['代號'] for p in picks], '不可重複'))
    if rt == '選股' and not picks: errs.append(err('COUNT', '入選數量', 0, '選股時至少 1 檔'))
    ereason = doc['空手原因'] or ('' if rt == '空手' else '無')
    if rt == '空手':
        if picks: errs.append(err('COUNT', '入選數量', len(picks), '空手時不可有入選'))
        if ereason in ('', '無', MISSING, '-'): errs.append(err('COUNT', '空手原因', ereason or '空白', '空手必須寫原因'))
    if len(pool) < 2: errs.append(err('POOL', '候選池數量', len(pool), '至少 2 檔'))
    pool_map, pool_recs = {}, []
    for i, it in enumerate(pool, 1):
        c, g, sc = it['代號'], it['_given'], '候選池[{}]'.format(i)
        if c in pool_map: errs.append(err('POOL', sc + '.代號', c, '不可重複'))
        else: pool_map[c] = it
        for k, ok, exp in (('怎麼找到的', it['怎麼找到的'] in POOL_SOURCES, ' 或 '.join(POOL_SOURCES)), ('完整研究過', it['完整研究過'] in ('是', '否'), '是 或 否'), ('原因', bool(it['原因']), '每一檔都要寫原因')):
            if not ok: errs.append(err('POOL', '{}.{}'.format(sc, k), it[k] or '空白', exp))
        mr = data['by_code'].get(c)
        if not mr:
            errs.append(err('IDENTITY', sc + '.代號', c or '空白', '料裡存在的代號'))
            pool_recs.append({'代號': c, '名稱': '', '市場': '', **{k: it[k] for k in ('怎麼找到的', '完整研究過', '原因')}, '這週漲跌': MISSING}); continue
        errs.extend(err('IDENTITY', '{}.{}'.format(sc, f), g[f], mr.get(f, '')) for f in ('名稱', '市場') if g.get(f) and g[f] != mr.get(f, ''))
        _, _, chg, _ = calc_price(mr, data)
        if g.get('這週漲跌'):
            gd = parse_dec(g['這週漲跌'])
            if chg is None and g['這週漲跌'] != MISSING: errs.append(err('PRICE', sc + '.這週漲跌', g['這週漲跌'], MISSING))
            elif chg is not None and (gd is None or abs(gd - chg) > Decimal('0.02')): errs.append(err('PRICE', sc + '.這週漲跌', g['這週漲跌'], fmt_pct(chg)))
        pool_recs.append({'代號': c, '名稱': mr.get('名稱', ''), '市場': mr.get('市場', ''), **{k: it[k] for k in ('怎麼找到的', '完整研究過', '原因')}, '這週漲跌': fmt_pct(chg) if chg is not None else MISSING})
    srcs = {it['怎麼找到的'] for it in pool}
    errs.extend(err('POOL', '候選池.怎麼找到的', sorted(srcs), '必須包含「{}」'.format(req)) for req in POOL_SOURCES if req not in srcs)
    pick_recs = []
    for i, it in enumerate(picks, 1):
        tag, c, g = '入選{}'.format(i), it['代號'], it['_given']
        if c not in pool_map: errs.append(err('POOL', tag + '.代號', c or '空白', '必須在候選池裡'))
        elif pool_map[c]['完整研究過'] != '是': errs.append(err('POOL', tag + '.完整研究過', pool_map[c]['完整研究過'], '是'))
        errs.extend(err('FIELDS', '{}.{}'.format(tag, f), '空白', '不可空白') for f in ('入選理由', '和同業比', '失效條件') if not it[f])
        if it['催化日期'] not in win: errs.append(err('CATALYST', tag + '.催化日期', it['催化日期'] or '空白', '需在 {} 裡'.format('、'.join(win))))
        u = urlparse(it['催化出處'])
        if not it['催化出處'] or re.search(r'\s', it['催化出處']) or u.scheme not in ('http', 'https') or not u.netloc:
            errs.append(err('CATALYST', tag + '.催化出處', it['催化出處'] or '空白', 'http 或 https 網址'))
        if not it['下週催化']: errs.append(err('CATALYST', tag + '.下週催化', '空白', '需寫事件內容'))
        mr = data['by_code'].get(c)
        if not mr: errs.append(err('IDENTITY', tag + '.代號', c or '空白', '料裡存在的代號')); continue
        errs.extend(err('IDENTITY', '{}.{}'.format(tag, f), g[f], mr.get(f, '')) for f in ('名稱', '市場') if g.get(f) and g[f] != mr.get(f, ''))
        prev, last, chg, bucket = calc_price(mr, data)
        if chg is None: errs.append(err('PRICE', tag + '.收盤', MISSING, '兩日收盤都要有且大於 0'))
        else:
            if chg > Decimal('3'): errs.append(err('PRICE', tag + '.這週漲跌', fmt_pct(chg, 4), '<= 3.00%（不四捨五入）'))
            errs.extend(err('PRICE', '{}.{}'.format(tag, lbl), g[lbl], fmt_dec(off)) for lbl, off in (('上週收盤', prev), ('這週收盤', last)) if g.get(lbl) and parse_dec(g[lbl]) != off)
            if g.get('這週漲跌') and ((gd := parse_dec(g['這週漲跌'])) is None or abs(gd - chg) > Decimal('0.02')): errs.append(err('PRICE', tag + '.這週漲跌', g['這週漲跌'], fmt_pct(chg)))
            if g.get('屬於') and g['屬於'] != bucket: errs.append(err('PRICE', tag + '.屬於', g['屬於'], bucket))
        fr = data['fin_by_code'].get(c)
        cfin, pfin = fmt_fin(fr, data['fin_cols']['curr']), fmt_fin(fr, data['fin_cols']['prev'])
        errs.extend(err('IDENTITY', '{}.{}'.format(tag, fk), g[fk], fv) for fk, fv in (('這一期數字', cfin), ('去年同期數字', pfin)) if g.get(fk) and re.sub(r'[\s,]', '', clean(g[fk])) != re.sub(r'[\s,]', '', fv))
        if it['催化日期'] in win:
            if any(e.get('日期') == it['催化日期'] for e in data['events_by_code'].get(c, [])): matched.append('{} {} 對得上'.format(c, it['催化日期']))
            else: unv.append('CATALYST: {} {} 料裡沒有、沒核對'.format(c, it['催化日期']))
        if script_text is not None and mr.get('名稱') not in script_text: errs.append(err('CONSISTENCY', tag + '.名稱', mr.get('名稱', ''), '需出現在口播稿'))
        pick_recs.append({'代號': c, '名稱': mr.get('名稱', ''), '市場': mr.get('市場', ''), '上週收盤': fmt_dec(prev) if prev is not None else MISSING,
                          '這週收盤': fmt_dec(last) if last is not None else MISSING, '這週漲跌': fmt_pct(chg) if chg is not None else MISSING,
                          'chg_4dp': float(chg.quantize(Decimal('0.0001'), rounding=ROUND_HALF_UP)) if chg is not None else None,
                          '屬於': bucket or MISSING, '這一期數字': cfin, '去年同期數字': pfin, **{k: it[k] for k in PICK_J}})
    if script_text is None: unv.append('CONSISTENCY: 還沒核對口播稿')
    ec = {e['code'] for e in errs}
    checks = {c: ('錯' if c in ec else ('沒核對' if any(u.startswith(c + ':') for u in unv) else '過')) for c in CHECK_CODES}
    if 'FIELDS' in ec: checks['FIELDS'] = '錯'
    return {'ok': not errs, 'checks': checks, 'errors': errs, 'unverified': unv, 'catalyst_matched': matched,
            'record': {'結果': rt, '誰選的': doc['誰選的'], '本人說好': approved, '空手原因': ereason,
                       'prev_close_date': data['meta']['prev_close_date'], 'last_close_date': data['meta']['last_close_date'], '候選池': pool_recs, '入選': pick_recs}}

def render_md(rec):
    pl, ll = short_date(rec['prev_close_date']), short_date(rec['last_close_date'])
    out = ['## 偷偷埋伏', ''] + ['- {}：{}'.format(k, rec[k]) for k in TOP_KEYS] + ['', '### 候選池', '', '| ' + ' | '.join(POOL_HDRS) + ' |', '| ' + ' | '.join(['---'] * 7) + ' |']
    out += ['| ' + ' | '.join(esc_cell(str(r[k])) for k in ('代號', '名稱', '市場', '怎麼找到的', '完整研究過', '這週漲跌', '原因')) + ' |' for r in rec['候選池']]
    fields = (('代號', '代號'), ('名稱', '名稱'), ('市場', '市場'), ('{} 收盤'.format(pl), '上週收盤'), ('{} 收盤'.format(ll), '這週收盤'), ('這週漲跌', '這週漲跌'), ('屬於', '屬於'), ('入選理由', '入選理由'), ('這一期數字', '這一期數字'), ('去年同期數字', '去年同期數字'), ('下週催化', '下週催化'), ('催化日期', '催化日期'), ('催化出處', '催化出處'), ('和同業比', '和同業比'), ('失效條件', '失效條件'))
    for idx, p in enumerate(rec['入選'], 1): out += ['', '### 入選 {}'.format(idx), ''] + ['- {}：{}'.format(lbl, p[key]) for lbl, key in fields]
    return '\n'.join(out) + '\n'
def print_report(res, news_missing, show_unv=True):
    if news_missing: print('提醒：缺少重大公告檔（news），這份可缺，未影響檢查。')
    for k, v in res['checks'].items(): print('{}：{}'.format(k, v))
    for n in res['catalyst_matched']: print('催化事件核對：{}'.format(n))
    for e in res['errors']: print('[{}] 欄位：{}｜寫了：{}｜應該：{}'.format(e['code'], e['field'], e['got'], e['expected']))
    if show_unv and res['unverified']: print('沒核對：' + '；'.join(res['unverified']))

def cmd_lookup(args):
    data = load_data(Path(args.data)); fc = data['fin_cols']
    if data['news_missing']: print('提醒：缺少重大公告檔（news），這份可缺。')
    if args.events:
        evs = sorted(data['files']['events'], key=lambda r: (r.get('日期', ''), r.get('代號', '')))
        print('下週事件（共 {} 筆，照日期、代號排序，不排名）：'.format(len(evs)))
        for r in evs: print(' | '.join(r.get(h, MISSING) or MISSING for h in data['headers']['events']))
        return 0
    if not args.queries: raise DataError('請輸入代號、名稱，或加上 --事件')
    for q in args.queries:
        mr = data['by_code'].get(q) or (data['by_name'][q][0] if q in data['by_name'] else None)
        if not mr:
            print('料裡沒有：{}'.format(q))
            near = [r for r in data['files']['market'] if q in r.get('代號', '') or q in r.get('名稱', '')]
            if not near: near = [data['by_code'][n] if n in data['by_code'] else data['by_name'][n][0] for n in difflib.get_close_matches(q, list(data['by_name']) + list(data['by_code']), n=5, cutoff=0.4)]
            near = sorted({r['代號']: r for r in near}.values(), key=lambda r: r['代號'])
            if near: print('相近的：' + '、'.join('{} {}'.format(r['代號'], r['名稱']) for r in near[:10]))
            continue
        c = mr['代號']
        for n in NOTICES: print('注意：' + n)
        print('=== {} {}（{}）===\n[全市場]'.format(c, mr.get('名稱', ''), mr.get('市場', '')))
        for h in data['headers']['market']: print('  {}：{}'.format(h, mr.get(h, MISSING) or MISSING))
        for lbl, key, sk in (('下週事件', 'events', '日期'), ('重大公告', 'news', '發言日')):
            rows = sorted(data[key + '_by_code'].get(c, []), key=lambda r: r.get(sk, ''))
            print('[{}] {}'.format(lbl, '缺檔（可缺）' if key == 'news' and data['news_missing'] else ('沒有' if not rows else '{} 筆'.format(len(rows)))))
            for r in rows: print('  ' + ' | '.join(r.get(h, MISSING) or MISSING for h in data['headers'][key]))
        fr = data['fin_by_code'].get(c); print('[財報] {}'.format('沒有' if not fr else ''))
        for h in (data['headers']['financials'] if fr else ()): print('  {}：{}'.format(h, fr.get(h, MISSING) or MISSING))
        ind = mr.get('產業', '')
        peers = [] if clean(ind) in ('', MISSING) else sorted([r for r in data['files']['market'] if r.get('產業') == ind and r.get('代號') != c], key=lambda r: r['代號'])
        print('[同產業：{}，共 {} 家（照代號排序）]'.format(ind or MISSING, len(peers)))
        for pr in (peers if args.all else peers[:PAGE_SIZE]):
            pf, (_, _, pchg, pblk) = data['fin_by_code'].get(pr['代號']) or {}, calc_price(pr, data)
            gv = lambda col: (pf.get(col, MISSING) or MISSING) if col else MISSING
            print('  {} {} | {} | {} | 季年增 {} | 毛利 {} | 去年毛利 {} | 月年增 {}'.format(pr['代號'], pr.get('名稱', ''), fmt_pct(pchg) if pchg is not None else MISSING, pblk or MISSING, gv(fc['q_yoy']), gv(fc['curr'].get('gm') if fc['curr'] else None), gv(fc['prev'].get('gm') if fc['prev'] else None), gv(fc['m_yoy'])))
        if not args.all and len(peers) > PAGE_SIZE: print('還有 {} 家，用 --全部 看完'.format(len(peers) - PAGE_SIZE))
    return 0

def run_check(args):
    data, st = load_data(Path(args.data)), None
    if args.script:
        try: st = Path(args.script).read_text(encoding='utf-8-sig')
        except (OSError, UnicodeDecodeError) as exc: raise DataError('讀不到口播稿 {}：{}'.format(args.script, exc))
    doc, perrs = parse_picks_json(Path(args.picks), data) if args.picks else parse_review_md(Path(args.review), data)
    return data, validate_doc(doc, perrs, data, st)

def cmd_check(args):
    data, res = run_check(args)
    if args.json:
        if data['news_missing']: print('提醒：缺少重大公告檔（news），這份可缺。', file=sys.stderr)
        print(json.dumps({k: res[k] for k in ('ok', 'checks', 'errors', 'unverified', 'record')}, ensure_ascii=False, indent=2))
    else: print_report(res, data['news_missing'])
    return 0 if res['ok'] else 1

def cmd_write(args):
    data, res = run_check(args)
    if not res['ok']: print_report(res, data['news_missing']); return 1
    out_dir = Path(args.out); md_p, card_p = out_dir / '偷偷埋伏.md', out_dir / '偷偷埋伏-圖卡.json'
    for p in (md_p, card_p):
        if p.exists() or p.is_symlink(): raise DataError('輸出檔已存在，不覆蓋：{}'.format(p))
    cards = [] if res['record']['結果'] == '空手' else [
        {'name': p['名稱'], 'code': p['代號'], 'pos': '偷偷埋伏', 'tag': '埋伏股', 'chg': p['chg_4dp'],
         'f_week': parse_lot(data['by_code'][p['代號']].get('外資買賣超(張)')), 't_week': parse_lot(data['by_code'][p['代號']].get('投信買賣超(張)')),
         'f': parse_daily(data['by_code'][p['代號']].get('外資每日(張)')), 't': parse_daily(data['by_code'][p['代號']].get('投信每日(張)'))} for p in res['record']['入選']]
    try:
        out_dir.mkdir(parents=True, exist_ok=True)
        with md_p.open('x', encoding='utf-8') as f: f.write(render_md(res['record']))
        with card_p.open('x', encoding='utf-8') as f: json.dump(cards, f, ensure_ascii=False, indent=2); f.write('\n')
    except OSError as exc: raise DataError('寫入失敗：{}'.format(exc))
    print_report(res, data['news_missing'], show_unv=False); print('已寫出：{}、{}'.format(md_p, card_p))
    if res['record']['結果'] == '空手': print('空手：圖卡那格要寫空手。')
    print('口播稿要出現的名稱：{}（口播稿、candidate-review、圖卡三個地方要一樣）'.format('、'.join(p['名稱'] for p in res['record']['入選']) or '無'))
    if res['record']['本人說好'] == '還沒': print('本人說好：還沒（本人說好以後，把時間填進 picks.json 再跑一次寫出）')
    if res['unverified']: print('沒核對：' + '；'.join(res['unverified']))
    return 0

def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__); sub = p.add_subparsers(dest='cmd')
    lp = sub.add_parser('查', aliases=['lookup']); lp.add_argument('--data', required=True); lp.add_argument('--事件', '--events', dest='events', action='store_true'); lp.add_argument('--全部', '--all', dest='all', action='store_true'); lp.add_argument('queries', nargs='*')
    cp = sub.add_parser('檢查', aliases=['check']); cp.add_argument('--data', required=True); g = cp.add_mutually_exclusive_group(required=True); g.add_argument('--picks'); g.add_argument('--review'); cp.add_argument('--script'); cp.add_argument('--json', action='store_true')
    wp = sub.add_parser('寫出', aliases=['write']); wp.add_argument('--data', required=True); wp.add_argument('--picks', required=True); wp.add_argument('--out', required=True); wp.add_argument('--script')
    args = p.parse_args(argv)
    if not args.cmd: p.print_help(sys.stderr); return 2
    try: return cmd_lookup(args) if args.cmd in ('查', 'lookup') else (cmd_check(args) if args.cmd in ('檢查', 'check') else cmd_write(args))
    except DataError as exc: print('錯誤：' + str(exc), file=sys.stderr); return 2
if __name__ == '__main__': sys.exit(main())
