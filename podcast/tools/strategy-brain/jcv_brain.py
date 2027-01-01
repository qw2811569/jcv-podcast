"""韭菜之聲 策略大腦：族群名單、08:45 鎖大盤、盤中高低點（只用 Python 標準函式庫，不叫任何模型）。

  python3 -I jcv_brain.py groups  --day 2026-12-31 --ep EP86 --out 夾      # 每週最後交易日收盤後：新名單＋舊三格，並排
  python3 -I jcv_brain.py grade   --list 夾/族群名單-….json --day 2027-01-08 # 下週最後交易日收盤後：對答案
  python3 -I jcv_brain.py open    --target 2027-01-04 [--us TSM=1.2,SOX=0.5,SPX=0.3]  # 開盤前：印出一筆可以鎖的預測
  python3 -I jcv_brain.py midday                                          # 10:00 到 11:25：印出兩筆可以鎖的預測

FinMind 金鑰讀 FINMIND_TOKEN、~/.fm/token 或 ~/.finmind_token。金鑰不會印出來。
規則 v1（2026-12-31 定，歷史考過；三個月內不改）：
  會動  ＝近 4 週、近 12 週「離大盤多遠」的名次平均，取前三個成分不重疊的族群。
  偏強弱＝成分股離 52 週高點多近＋月營收年增有沒有加速，名次平均，取前三和後三。
"""
import argparse, bisect, datetime as dt, hashlib, json, math, os, re, statistics as st, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

VERSION = "2026-12-31.1"
TPE = dt.timezone(dt.timedelta(hours=8))
URL = "https://api.finmindtrade.com/api/v4/data"
LIQ = 5e7          # 當天成交 5,000 萬以上才算
MIN_N = 3          # 一個族群至少三檔合格
CALLS = [0]
ALIAS = {"有線通訊設備(如電話機、傳真機)": "網通設備", "網路基礎設施": "資安與系統整合", "製藥/原材料": "新藥與原料藥", "中、西藥製劑": "製藥", "散熱片、風扇馬達、散熱模組": "散熱",
         "光學鏡片、鏡頭": "光學鏡頭", "玻璃纖維/玻纖布": "玻纖布", "顯示器模組": "面板模組", "銅箔基板": "CCL 銅箔基板", "電容器": "被動元件（電容）", "資訊聚合": "資料與數據服務"}


def token():
    t = os.environ.get("FINMIND_TOKEN", "").strip()
    for p in ("~/.fm/token", "~/.finmind_token"):
        if not t and os.path.exists(os.path.expanduser(p)):
            t = open(os.path.expanduser(p), encoding="utf-8").read().strip()
    if not t:
        sys.exit("沒有 FinMind 金鑰")
    return t


def fm(dataset, **p):
    q = urllib.parse.urlencode({"dataset": dataset, **p})
    last = ""
    for i in range(4):
        try:
            r = urllib.request.Request(f"{URL}?{q}", headers={"Authorization": f"Bearer {token()}"})
            CALLS[0] += 1
            d = json.loads(urllib.request.urlopen(r, timeout=120).read().decode("utf-8"))
            if d.get("status") == 200:
                return d["data"]
            last = str(d.get("msg"))[:80]
        except (OSError, ValueError) as e:
            last = f"{type(e).__name__} {getattr(e, 'code', '')}"
            if reason := getattr(e, "reason", None):
                last += f" {type(reason).__name__}: {str(reason)[:80]}"
        time.sleep(3 * (i + 1))
    raise RuntimeError(f"FinMind {dataset} 抓不到（{last}）")


def many(jobs):
    with ThreadPoolExecutor(5) as ex:
        return list(ex.map(lambda j: fm(j[0], **j[1]), jobs))


def pct_rank(d):
    """跟 pandas rank(pct=True) 一樣：同分取平均名次。"""
    v = sorted(d.values())
    return {k: (bisect.bisect_left(v, x) + bisect.bisect_right(v, x) + 1) / 2 / len(v) for k, x in d.items()}


def back(day, n):
    return str(dt.date.fromisoformat(day) - dt.timedelta(days=n))


def week_ends(days):
    w = {}
    for d in days:
        w[dt.date.fromisoformat(d).isocalendar()[:2]] = d
    return sorted(w.values())


def universe():
    best = {}
    for r in fm("TaiwanStockInfo"):
        k = str(r["stock_id"])
        if r["type"] in ("twse", "tpex") and r["industry_category"] != "Index" and re.fullmatch(r"\d{4}", k) and k[:2] not in ("00", "91"):
            key = (r["industry_category"] != "其他", r["date"])
            if k not in best or key > best[k][0]:
                best[k] = (key, r["stock_name"])
    return {k: v[1] for k, v in best.items()}


def themes(codes):
    s = {}
    for r in fm("TaiwanStockIndustryChain"):
        if r["stock_id"] in codes and not re.search("其他|通路|系統整合|服務|檢測設備|材料及設備", r["sub_industry"]):
            s.setdefault((r["industry"], r["sub_industry"]), set()).add(r["stock_id"])
    named = {}
    for (a, b), g in sorted(s.items()):
        if 5 <= len(g) <= 60:
            named[b if b not in named else f"{a}/{b}"] = g
    keep = []
    for n in sorted(named, key=lambda k: (-len(named[k]), k)):
        if all(len(named[n] & named[k]) / min(len(named[n]), len(named[k])) < 0.6 for k in keep):
            keep.append(n)
    return {k: named[k] for k in keep}


def closes(day):
    return {r["stock_id"]: (float(r["close"]), float(r["Trading_money"])) for r in fm("TaiwanStockPriceAdj", start_date=day) if r["close"] > 0}


def pick(order, mem, n=3):
    out = []
    for g in order:
        if all(len(mem[g] & mem[o]) / min(len(mem[g]), len(mem[o])) < 0.5 for o in out):
            out.append(g)
        if len(out) == n:
            break
    return out


def groups(a):
    D = a.day
    tr = {r["date"]: float(r["price"]) for r in fm("TaiwanStockTotalReturnIndex", data_id="TAIEX", start_date=back(D, 400), end_date=D)}
    if D not in tr:
        sys.exit(f"{D} 沒有大盤資料：不是交易日，或 17:30 前資料還沒公布")
    W = week_ends(tr)[-54:]
    names = universe()
    T = themes(names)
    P = dict(zip(W, many([("TaiwanStockPriceAdj", dict(start_date=d)) for d in W])))
    C = {d: {r["stock_id"]: float(r["close"]) for r in x if r["close"] > 0 and r["stock_id"] in names} for d, x in P.items()}
    M = {d: {r["stock_id"] for r in x if r["close"] > 0 and r["Trading_money"] >= LIQ and r["stock_id"] in names} for d, x in P.items()}
    if len(M[D]) < 300:
        sys.exit(f"{D} 只有 {len(M[D])} 檔合格，全市場股價還沒齊，先不出名單")
    del P
    X = {}
    for p, d in zip(W, W[1:]):
        mk = (tr[d] / tr[p] - 1) * 100
        X[d] = {}
        for g, s in T.items():
            m = s & M[p]
            r = [x for x in ((C[d][k] / C[p][k] - 1) * 100 for k in m if k in C[d] and k in C[p]) if abs(x) < 100]
            if len(m) >= MIN_N and r:
                X[d][g] = sum(r) / len(r) - mk
    def far(g, n, need):
        v = [abs(X[d][g]) for d in W[-n:] if g in X[d]]
        return sum(v) / len(v) if len(v) >= need else None
    mem = {g: s & M[D] for g, s in T.items() if len(s & M[D]) >= MIN_N}
    allg = {g: (far(g, 4, 4), far(g, 12, 10)) for g in T}
    r4 = pct_rank({g: v[0] for g, v in allg.items() if v[0] is not None})
    r12 = pct_rank({g: v[1] for g, v in allg.items() if v[1] is not None})
    move = {g: (r4[g] + r12[g]) / 2 for g in mem if g in r4 and g in r12}
    # 月營收年增率：近 3 個月平均減近 12 個月平均。上個月的營收 12 日起才算已知
    y, m, dd = map(int, D.split("-"))
    k0 = y * 12 + m - 1 - (1 if dd >= 12 else 2)
    rv = {}
    ms = [f"{(k0 + 1 - i) // 12}-{(k0 + 1 - i) % 12 + 1:02d}-01" for i in range(25)]
    for x in many([("TaiwanStockMonthRevenue", dict(start_date=q)) for q in ms]):
        for r in x:
            rv.setdefault(r["stock_id"], {})[r["revenue_year"] * 12 + r["revenue_month"] - 1] = float(r["revenue"])
    def acc(c):
        z = rv.get(c, {})
        def yo(k):
            return max(-1.0, min(3.0, z[k] / z[k - 12] - 1)) if k in z and z.get(k - 12) else None
        a3 = [v for v in map(yo, range(k0 - 2, k0 + 1)) if v is not None]
        a12 = [v for v in map(yo, range(k0 - 11, k0 + 1)) if v is not None]
        return sum(a3) / len(a3) - sum(a12) / len(a12) if len(a3) >= 2 and len(a12) >= 8 else None
    def near(c):
        v = [C[d][c] for d in W[-52:] if c in C[d]]
        return C[D][c] / max(v) if len(v) >= 40 and c in C[D] else None
    na, ra = {}, {}
    for g, s in mem.items():
        n = [v for v in map(near, s) if v is not None]
        r = [v for v in map(acc, s) if v is not None]
        if n: na[g] = sum(n) / len(n)
        if r: ra[g] = sum(r) / len(r)
    q1, q2 = pct_rank(na), pct_rank(ra)
    power = {g: (q1[g] + q2[g]) / 2 for g in mem if g in q1 and g in q2}
    mo = sorted(move, key=lambda g: (-round(move[g], 9), -len(mem[g]), g))
    po = sorted(power, key=lambda g: (-round(power[g], 9), -len(mem[g]), g))
    pw = sorted(power, key=lambda g: (round(power[g], 9), -len(mem[g]), g))
    new = {"會動": pick(mo, mem), "偏強": pick(po, mem), "偏弱": pick(pw, mem)}
    prev = W[-2]
    wk = lambda c: (C[D][c] / C[prev][c] - 1) * 100 if c in C[D] and c in C[prev] else None
    mk = (tr[D] / tr[prev] - 1) * 100
    raw = {r["stock_id"]: float(r["close"]) for r in fm("TaiwanStockPrice", start_date=D) if r["close"]}
    old, days = old_boxes([d for d in sorted(tr) if prev < d <= D], M[D], wk, mk, raw)
    def card(g):
        s = sorted(mem[g], key=lambda c: -(wk(c) or 0))
        return {"族群": g, "俗名": ALIAS.get(g, g), "檔數": len(s), "這週離大盤": round(X[D].get(g, float("nan")), 1), "近4週平均離大盤": round(far(g, 4, 1) or 0, 1),
                "離52週高點": round((na.get(g, float("nan")) - 1) * 100), "成分": [[c, names[c], round(wk(c) or 0, 1)] for c in s]}
    out = {"version": VERSION, "ep": a.ep, "基準日": D, "上週收盤": prev, "大盤這週": round(mk, 2), "產生時間": dt.datetime.now(TPE).isoformat(timespec="seconds"),
           "新名單": {k: [card(g) for g in v] for k, v in new.items()}, "舊四格": old, "法人算到": days[-1] if days else None,
           "候選備用": {"會動": pick(mo, mem, 8), "偏強": pick(po, mem, 6), "偏弱": pick(pw, mem, 6)},
           "對答案用": {"可比族群": {g: sorted(mem[g]) for g in sorted(move)}}}
    for b in old.values():
        for r in b: r["名稱"] = names.get(r["代號"], "")
    os.makedirs(a.out, exist_ok=True)
    base = os.path.join(a.out, f"族群名單-{a.ep}-{D}")
    out["sha"] = ""
    out["sha"] = hashlib.sha256(json.dumps(out, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    json.dump(out, open(base + ".json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    open(base + ".md", "w", encoding="utf-8").write(page(out))
    print(page(out)); print(f"\nFinMind {CALLS[0]} 次")


def old_boxes(days, liq, wk, mk, raw):
    """舊四格的後三格，照 12/24 檢驗反推的四句話。偷偷埋伏要產業理由和事件，由寫稿端選，這裡只列過得了籌碼條件的。"""
    F = {}; have = []
    for d, x in zip(days, many([("TaiwanStockInstitutionalInvestorsBuySell", dict(start_date=d)) for d in days])):
        if x: have.append(d)
        for r in x:
            i = {"Foreign_Investor": 0, "Foreign_Dealer_Self": 0, "Investment_Trust": 1}.get(r["name"])
            if i is not None and r["stock_id"] in liq:
                F.setdefault(r["stock_id"], [0.0, 0.0])[i] += (r["buy"] - r["sell"]) / 1000
    o = {"偷偷埋伏（只過籌碼條件）": [], "追高別上": [], "流出要避": [], "看戲別當佈局": []}
    for c, (f, t) in F.items():
        w = wk(c)
        if w is None or c not in raw: continue
        e = w - mk; amt = raw[c] * 1000 / 1e8
        row = {"代號": c, "這週": round(w, 1), "贏大盤": round(e, 1), "外資張": round(f), "投信張": round(t), "外資億": round(f * amt, 1), "投信億": round(t * amt, 1)}
        if f > 0 and abs(e) <= 3: o["偷偷埋伏（只過籌碼條件）"].append((-f * amt, row))
        if e >= 15 and not (f > 0 and t > 0): o["追高別上"].append((-e, row))
        if f < 0 and t < -f * 0.1: o["流出要避"].append(((f + min(t, 0)) * amt, row))
        if f * t < 0 and min(abs(f), abs(t)) >= max(abs(f), abs(t)) / 2: o["看戲別當佈局"].append((-(abs(f) + abs(t)) * amt, row))
    return {k: [r for _, r in sorted(v, key=lambda z: (z[0], z[1]["代號"]))[:5]] for k, v in o.items()}, have


def page(o):
    s = [f"# {o['ep']} 下週族群：新舊兩份名單", "", f"基準：{o['基準日']} 收盤。這週從 {o['上週收盤']} 算起，大盤含股利 {o['大盤這週']:+.2f}%。法人算到 {o['法人算到']}。", "", "## 新名單（用族群算）", ""]
    for k, tip in (("會動", "下週離大盤最遠的，不分漲跌"), ("偏強", "三強對三弱，比誰贏"), ("偏弱", "")):
        s += [f"**{k}**" + (f"（{tip}）" if tip else ""), "", "| 族群 | 檔數 | 這週離大盤 | 近 4 週平均離大盤 | 離 52 週高點 | 這週漲跌前五檔 |", "|---|---|---|---|---|---|"]
        for g in o["新名單"][k]:
            s.append(f"| {g['俗名']} | {g['檔數']} | {g['這週離大盤']:+.1f} 點 | {g['近4週平均離大盤']:.1f} 點 | {g['離52週高點']}% | " + "、".join(f"{n} {w:+.1f}%" for _, n, w in g["成分"][:5]) + " |")
        s.append("")
    s += ["## 舊四格（用個股籌碼挑，每格前五）", "", "| 格子 | 股票 | 這週 | 贏大盤 | 外資 | 投信 |", "|---|---|---|---|---|---|"]
    for k, v in o["舊四格"].items():
        for r in v:
            s.append(f"| {k} | {r['名稱']} {r['代號']} | {r['這週']:+.1f}% | {r['贏大盤']:+.1f} | {r['外資張']:+,} 張（{r['外資億']:+.1f} 億） | {r['投信張']:+,} 張（{r['投信億']:+.1f} 億） |")
    return "\n".join(s + ["", "備用族群：" + "；".join(k + " " + "、".join(ALIAS.get(g, g) for g in v[3:]) for k, v in o['候選備用'].items()) + "。", "", f"規則 {o['version']}，指紋 {o['sha'][:12]}"])


def grade(a):
    o = json.load(open(a.list, encoding="utf-8")); B, D = o["基準日"], a.day
    if D <= B: sys.exit("對答案的日子要晚於基準日")
    sha = o["sha"]; o["sha"] = ""
    if hashlib.sha256(json.dumps(o, ensure_ascii=False, sort_keys=True).encode()).hexdigest() != sha:
        sys.exit("名單檔被改過，指紋對不上，不對答案")
    tr = {r["date"]: float(r["price"]) for r in fm("TaiwanStockTotalReturnIndex", data_id="TAIEX", start_date=B, end_date=D)}
    if B not in tr or D not in tr: sys.exit("大盤資料不齊")
    p, q = closes(B), closes(D); mk = (tr[D] / tr[B] - 1) * 100
    def ex(s):
        r = [x for x in ((q[c][0] / p[c][0] - 1) * 100 for c in s if c in p and c in q) if abs(x) < 100]
        return sum(r) / len(r) - mk if r else None
    pool = [abs(v) for v in map(ex, o["對答案用"]["可比族群"].values()) if v is not None]
    med = st.median(pool)
    g = {k: [(x["族群"], ex([c[0] for c in x["成分"]])) for x in v] for k, v in o["新名單"].items()}
    val = lambda k: [v for _, v in g[k] if v is not None]
    if not (val("會動") and val("偏強") and val("偏弱")): sys.exit("有一格全部沒有資料")
    s, w = st.mean(val("偏強")), st.mean(val("偏弱"))
    r = {"ep": o["ep"], "基準日": B, "結算日": D, "大盤": round(mk, 2), "一半族群離大盤": round(med, 2),
         "會動": [{"族群": n, "離大盤": None if v is None else round(v, 2), "中": None if v is None else abs(v) > med} for n, v in g["會動"]],
         "偏強平均": round(s, 2), "偏弱平均": round(w, 2), "強贏弱": s > w, "version": VERSION, "list_sha": sha}
    print(json.dumps(r, ensure_ascii=False, indent=1))


# ---- 08:45：只看美股收盤。係數用 2023-11-28 到 2026-12-31 共 750 天算好，不每天重算 ----
OPEN_W = {"0": 0.20760290113572727, "TSM": 0.14174415472253715, "SOX": 0.1829346285046162, "SPX": 0.522880006029602}
US_OFF = {"2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24"}  # 紐約證交所 2027 休市日
US = {"TSM": "TSM", "SOX": "^SOX", "SPX": "^GSPC"}


def closed(day):
    """證交所休市表。回傳休市名稱，沒休市回空字串；讀不到回 None。"""
    if dt.date.fromisoformat(day).weekday() >= 5: return "週末"
    try:
        u = f"https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?response=json&queryYear={int(day[:4]) - 1911}"
        j = json.loads(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read().decode("utf-8"))
        rows = [r for r in j["data"] if r[0] == day]
        if not j["data"] or not str(j["data"][0][0]).startswith(day[:4]): return None
        return next((r[1] for r in rows if "開始交易" not in r[1] and "最後交易" not in r[1]), "")
    except Exception:
        return None


def open_(a):
    T = a.target; now = dt.datetime.now(TPE); h = closed(T)
    if h: sys.exit(f"休市：{T} {h}")
    tw = sorted(r["date"] for r in fm("TaiwanStockPrice", data_id="TAIEX", start_date=back(T, 25), end_date=back(T, 1)))
    p = tw[-1]; miss = []; v = {}; bar = {}
    if a.us:
        v = {k: float(x) for k, x in (i.split("=") for i in a.us.split(","))}
        if set(v) != set(US): sys.exit("--us 要三個都給：TSM、SOX、SPX")
    else:
        for k, c in US.items():
            r = {x["date"]: float(x["Close"]) for x in fm("USStockPrice", data_id=c, start_date=back(p, 15), end_date=back(T, 1))}
            d1 = max(d for d in r if d < T); d0 = max(d for d in r if d < p)
            v[k] = (r[d1] / r[d0] - 1) * 100; bar[k] = d1
        y = dt.date.fromisoformat(T) - dt.timedelta(days=1)
        while y.weekday() >= 5 or str(y) in US_OFF: y -= dt.timedelta(days=1)
        if len(set(bar.values())) > 1 or max(bar.values()) < str(y):
            miss.append(f"美股最新一根是 {bar}，不是 {y}：查是美股休市還是資料還沒更新")
    z = OPEN_W["0"] + sum(OPEN_W[k] * v[k] for k in US); u = 1 / (1 + math.exp(-z)); up = u > 0.5
    rec = {"id": f"open-{T.replace('-', '')}-taiex", "made_at": now.isoformat(timespec="seconds"), "author": "開盤前鎖定", "source": "pre_open", "kind": "index_dir",
           "target": "TAIEX", "claim": "up" if up else "down", "prob": round(min(0.99, max(0.5, max(u, 1 - u))), 2), "horizon": 1, "target_date": T,
           "reason": f"台股 {p} 收盤後美股累計：台積電 ADR {v['TSM']:+.2f}%、費半 {v['SOX']:+.2f}%、標普 {v['SPX']:+.2f}%；公式 {VERSION}"}
    print(json.dumps({"lock": rec, "warn": miss, "holiday_checked": h is not None, "late": now >= dt.datetime.fromisoformat(T + "T08:58:00+08:00")}, ensure_ascii=False))


# ---- 盤中：今天的高點、低點過了沒。係數用 620 天五秒指數算好 ----
MID = {"10:25": {"mu": (0.523, 1.285, 0.176), "sd": (0.306, 0.874, 1.615), "hi": (0.69, -1.612, 0.382, -0.075), "lo": (0.618, 1.455, 0.433, 0.162)},
       "11:15": {"mu": (0.522, 1.404, 0.173), "sd": (0.301, 0.948, 1.685), "hi": (1.384, -2.069, 0.544, 0.1), "lo": (1.267, 1.952, 0.409, -0.007)}}


def mid_calc(px, pc, hm):
    h, l, c = max(px), min(px), px[-1]
    x = ((c - l) / (h - l) if h > l else 0.5, (h - l) / pc * 100, (c / pc - 1) * 100); m = MID["10:25" if hm < "10:50" else "11:15"]
    f = lambda w: 1 / (1 + math.exp(-(w[0] + sum(b * (v - u) / s for b, v, u, s in zip(w[1:], x, m["mu"], m["sd"])))))
    return h, l, c, x, f(m["hi"]), f(m["lo"])


def midday(a):
    now = dt.datetime.fromisoformat(a.now) if a.now else dt.datetime.now(TPE); D, hm = str(now.date()), f"{now:%H:%M}"
    if not "10:00" <= hm <= "11:25": sys.exit(f"現在 {hm}，只在 10:00 到 11:25 做")
    R = [r for r in fm("TaiwanStockEvery5SecondsIndex", data_id="TAIEX", start_date=D) if "09:00:05" <= r["time"] <= f"{now:%H:%M:%S}"]
    if not R: sys.exit("今天沒有五秒指數：休市或資料還沒來")
    t = R[-1]["time"][:8]
    if (now - dt.datetime.fromisoformat(f"{D}T{t}+08:00")).total_seconds() > 600: sys.exit(f"五秒指數停在 {t}，延遲超過 10 分鐘，不鎖")
    pc = float(max((r for r in fm("TaiwanStockPrice", data_id="TAIEX", start_date=back(D, 20), end_date=back(D, 1))), key=lambda r: r["date"])["close"])
    h, l, c, x, ph, pl = mid_calc([float(r["price"]) for r in R], pc, t[:5]); out = []
    for k, p, ref, w in (("index_high", ph, h, "高"), ("index_low", pl, l, "低")):
        rec = {"id": f"midday-{D.replace('-', '')}-{'high' if w == '高' else 'low'}", "made_at": now.isoformat(timespec="seconds"), "author": "盤中高低點", "source": "intraday", "kind": k,
               "target": "TAIEX", "claim": "passed" if p > 0.5 else "not_passed", "prob": round(min(0.99, max(0.5, max(p, 1 - p))), 2), "horizon": 1, "target_date": D,
               "high" if w == "高" else "low": ref, "reason": f"{t[:5]} 加權 {c:,.2f}，在早盤區間的 {x[0]:.0%} 位置；到現在最{w} {ref:,.2f}；區間 {x[1]:.2f}%；公式 {VERSION}"}
        out.append(rec)
    print(json.dumps({"lock": out, "asof": t, "now": c, "high": h, "low": l, "chg_pct": round(x[2], 2)}, ensure_ascii=False))


def main():
    P = argparse.ArgumentParser(); S = P.add_subparsers(dest="cmd", required=True)
    g = S.add_parser("groups"); g.add_argument("--day", required=True); g.add_argument("--ep", required=True); g.add_argument("--out", default="out")
    g = S.add_parser("grade"); g.add_argument("--list", required=True); g.add_argument("--day", required=True)
    g = S.add_parser("open"); g.add_argument("--target", required=True); g.add_argument("--us", default="")
    g = S.add_parser("midday"); g.add_argument("--now", default="")
    a = P.parse_args(); {"groups": groups, "grade": grade, "open": open_, "midday": midday}[a.cmd](a)


if __name__ == "__main__":
    main()
