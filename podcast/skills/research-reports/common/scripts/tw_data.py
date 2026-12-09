#!/usr/bin/env python3
"""台股資料抓取（FinMind 共用閘與證交所／櫃買中心／集保 open data），每份資料都附來源紀錄。

用法：
  python3 tw_data.py snapshot 3711 --start 2023-01-01 --asof 2026-10-30 --out data/
  python3 tw_data.py fetch TaiwanStockMonthRevenue 3711 --start 2024-01-01 --out data/
  python3 tw_data.py windows data/3711 --asof 2026-10-30      # 只重算籌碼窗口

snapshot 會存：price、per、month_revenue、income（單季）、balance、cashflow（累計！）、
institutional（股，摘要換成張）、margin、foreign_holding、dividend、tdcc_latest（集保最新一週）、
company_basic（交易所基本資料，含已發行股數），以及 manifest.json（每檔的網址、抓取時間、筆數）。
最後印一份摘要：最新收盤、本益比、最新月營收年增、法人 5／20 日淨買賣（張）、融資變化、外資持股變化、千張大戶占比。

已知陷阱（寫報告前務必看）：
  - FinMind 損益表是「單季」；現金流量表是「年初累計」，要自己相減成單季。
  - 法人買賣超單位是「股」，÷1000 才是「張」。
  - 外資持股比例含策略性股東，跟盤面買賣超對不上時只做對帳說明，不硬湊。
  - 集保分級歷史（每週）FinMind 免費版拿不到；open data 只有最新一週。要看趨勢得另查集保網站，查不到就標「查不到」。
  - 證交所 openapi 的日期是民國年（1151030＝2026-10-30）。
FinMind 只經 P3 共用閘，需有核准入口與可用額度；不直連。不隨包提供憑證。
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path
from market_transport import finmind_opener, is_finmind, open_official

FINMIND = "https://api.finmindtrade.com/api/v4/data"
UA = {"User-Agent": "Mozilla/5.0 (research-report-skill)"}
SNAP = [
    ("price", "TaiwanStockPrice"),
    ("per", "TaiwanStockPER"),
    ("month_revenue", "TaiwanStockMonthRevenue"),
    ("income", "TaiwanStockFinancialStatements"),
    ("balance", "TaiwanStockBalanceSheet"),
    ("cashflow", "TaiwanStockCashFlowsStatement"),
    ("institutional", "TaiwanStockInstitutionalInvestorsBuySell"),
    ("margin", "TaiwanStockMarginPurchaseShortSale"),
    ("foreign_holding", "TaiwanStockShareholding"),
    ("dividend", "TaiwanStockDividend"),
]


def _now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _get(url, timeout=40, retries=2):
    last = None
    finmind_source = is_finmind(url)
    for k in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers=UA)
            opener = finmind_opener() if finmind_source else open_official
            with opener(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if getattr(e, "no_retry", False):
                raise
            last = e
            time.sleep(1.5 * (k + 1))
    if finmind_source:
        raise RuntimeError(f"FinMind 抓取失敗：{type(last).__name__}") from None
    raise RuntimeError(f"抓取失敗 {url}：{last}")


def finmind(dataset, data_id=None, start=None, end=None):
    q = {"dataset": dataset}
    if data_id:
        q["data_id"] = data_id
    if start:
        q["start_date"] = start
    if end:
        q["end_date"] = end
    if os.environ.get("FINMIND_TOKEN"):
        q["token"] = os.environ["FINMIND_TOKEN"]
    url = FINMIND + "?" + urllib.parse.urlencode(q)
    d = json.loads(_get(url))
    if d.get("status") != 200:
        raise RuntimeError(f"FinMind {dataset}：{d.get('status')} {d.get('msg')}")
    shown = url.replace(q.get("token", "∅"), "***") if "token" in q else url
    return d.get("data", []), {"url": shown, "publisher": "FinMind（整理自證交所／櫃買／公開資訊觀測站）",
                               "source_tier": "official", "accessed_at": _now(), "dataset": dataset}


def roc_to_iso(s):
    s = str(s).strip()
    if len(s) == 7 and s.isdigit():
        return f"{int(s[:3]) + 1911:04d}-{s[3:5]}-{s[5:]}"
    if len(s) == 8 and s.isdigit():
        return f"{s[:4]}-{s[4:6]}-{s[6:]}"
    return s


def zh_date(iso):
    """2026-10-30 → 2026-10-30（星期五），報告裡的完整日期一律帶星期。"""
    y, m, d = (int(x) for x in iso[:10].split("-"))
    return f"{iso[:10]}（星期{'一二三四五六日'[date(y, m, d).weekday()]}）"


def company_basic(code):
    out = []
    for url, market in [("https://openapi.twse.com.tw/v1/opendata/t187ap03_L", "上市"),
                        ("https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O", "上櫃"),
                        ("https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_R", "興櫃")]:
        try:
            rows = json.loads(_get(url))
        except Exception as e:  # noqa: BLE001
            out.append({"market": market, "error": str(e)})
            continue
        for r in rows:
            if str(r.get("公司代號", r.get("SecuritiesCompanyCode", ""))).strip() == code:
                return {"market": market, "row": r, "meta": {"url": url, "publisher": "證交所／櫃買中心 open data",
                                                             "source_tier": "official", "accessed_at": _now()}}
    return {"market": None, "row": None, "errors": out}


def tdcc_latest(code):
    url = "https://opendata.tdcc.com.tw/getOD.ashx?id=1-5"
    raw = _get(url, timeout=90).decode("utf-8-sig")
    rows = [r for r in csv.DictReader(io.StringIO(raw)) if r.get("證券代號", "").strip() == code]
    return rows, {"url": url, "publisher": "臺灣集中保管結算所 open data（最新一週）", "source_tier": "official", "accessed_at": _now()}


def save(out_dir: Path, name, rows, meta, manifest):
    (out_dir / f"{name}.json").write_text(json.dumps({"_meta": meta, "data": rows}, ensure_ascii=False), encoding="utf-8")
    manifest[name] = {**meta, "rows": len(rows) if isinstance(rows, list) else 1}


def _load(d: Path, name):
    p = d / f"{name}.json"
    return json.loads(p.read_text(encoding="utf-8"))["data"] if p.exists() else []


def windows(d: Path, asof: str):
    """以交易日為準的 5D／20D 窗口（PLAYBOOK：日頻取 as-of 往前 N 個交易日）。"""
    price = [r for r in _load(d, "price") if r["date"] <= asof]
    days = sorted({r["date"] for r in price})
    s = {"asof": asof, "last_trading_day": days[-1] if days else None}
    if not days:
        return s
    last = [r for r in price if r["date"] == days[-1]][0]
    s["close"] = last["close"]
    closes = [next(r["close"] for r in price if r["date"] == x) for x in days]
    if len(closes) >= 20:
        s["ma20"] = round(sum(closes[-20:]) / 20, 2)
        s["vol_ratio_5d_vs_20d"] = round(
            (sum(r["Trading_Volume"] for r in price if r["date"] in days[-5:]) / 5) /
            max(1, sum(r["Trading_Volume"] for r in price if r["date"] in days[-20:]) / 20), 2)
    per = [r for r in _load(d, "per") if r["date"] <= asof]
    if per:
        s["per"] = {"date": per[-1]["date"], "PER": per[-1]["PER"], "PBR": per[-1]["PBR"], "dividend_yield": per[-1]["dividend_yield"]}
    inst = [r for r in _load(d, "institutional") if r["date"] <= asof]
    for n in (5, 20):
        if len(days) >= n:
            win = set(days[-n:])
            agg = {}
            for r in inst:
                if r["date"] in win:
                    agg[r["name"]] = agg.get(r["name"], 0) + (r["buy"] - r["sell"])
            s[f"inst_net_lots_{n}d"] = {k: round(v / 1000) for k, v in agg.items()}
            s[f"window_{n}d"] = f"{zh_date(days[-n])}～{zh_date(days[-1])}，{n} 個交易日"
    mg = [r for r in _load(d, "margin") if r["date"] <= asof]
    if len(mg) >= 21:
        s["margin_balance_change_20d_lots"] = mg[-1]["MarginPurchaseTodayBalance"] - mg[-21]["MarginPurchaseTodayBalance"]
    fh = [r for r in _load(d, "foreign_holding") if r["date"] <= asof]
    if len(fh) >= 21:
        s["foreign_ratio_change_20d_pct"] = round(fh[-1]["ForeignInvestmentSharesRatio"] - fh[-21]["ForeignInvestmentSharesRatio"], 2)
        s["foreign_ratio"] = fh[-1]["ForeignInvestmentSharesRatio"]
    mr = _load(d, "month_revenue")
    if mr:
        cur = mr[-1]
        prev = [r for r in mr if r["revenue_year"] == cur["revenue_year"] - 1 and r["revenue_month"] == cur["revenue_month"]]
        s["month_revenue"] = {"period": f"{cur['revenue_year']}-{cur['revenue_month']:02d}", "revenue_100m": round(cur["revenue"] / 1e8, 2),
                              "yoy_pct": round((cur["revenue"] / prev[0]["revenue"] - 1) * 100, 1) if prev and prev[0]["revenue"] else None}
    td = _load(d, "tdcc_latest")
    if td:
        lv = {r["持股分級"]: r for r in td}
        if "15" in lv:
            s["tdcc_over_1000_lots_pct"] = float(lv["15"]["占集保庫存數比例%"])
            s["tdcc_date"] = roc_to_iso(td[0]["資料日期"])
    return s


def snapshot(code, start, asof, out):
    d = Path(out) / code
    d.mkdir(parents=True, exist_ok=True)
    manifest = {}
    fails = []
    for name, ds in SNAP:
        try:
            rows, meta = finmind(ds, code, start, asof)
            save(d, name, rows, meta, manifest)
            print(f"  ✓ {name:16s} {len(rows):5d} 筆")
        except Exception as e:  # noqa: BLE001
            fails.append(f"{name}: {e}")
            print(f"  ✗ {name:16s} {e}")
            if getattr(e, "no_retry", False):
                manifest["_finmind"] = {
                    "status": "FINMIND_MAINTENANCE" if "FINMIND_MAINTENANCE" in str(e) else "BLOCKED",
                    "reason": str(e),
                }
                break
        time.sleep(0.4)
    try:
        cb = company_basic(code)
        save(d, "company_basic", cb.get("row"), cb.get("meta", {"error": cb.get("errors")}), manifest)
        print(f"  ✓ company_basic    {cb.get('market')}")
    except Exception as e:  # noqa: BLE001
        fails.append(f"company_basic: {e}")
    try:
        rows, meta = tdcc_latest(code)
        save(d, "tdcc_latest", rows, meta, manifest)
        print(f"  ✓ tdcc_latest      {len(rows):5d} 筆")
    except Exception as e:  # noqa: BLE001
        fails.append(f"tdcc_latest: {e}")
        print(f"  ✗ tdcc_latest      {e}")
    manifest["_failures"] = fails
    (d / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    summ = windows(d, asof)
    (d / "summary.json").write_text(json.dumps(summ, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(summ, ensure_ascii=False, indent=1))
    if fails:
        print(f"\n{len(fails)} 項抓取失敗：這些欄位在 coverage matrix 標 explicitly-unavailable 並寫明試過哪裡，或改用網頁查證補。")
    return 0 if not fails else 3


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    a1 = sub.add_parser("snapshot")
    a1.add_argument("code")
    a1.add_argument("--start", default=f"{date.today().year - 3}-01-01")
    a1.add_argument("--asof", default=date.today().isoformat())
    a1.add_argument("--out", default="data")
    a2 = sub.add_parser("fetch")
    a2.add_argument("dataset")
    a2.add_argument("code", nargs="?")
    a2.add_argument("--start")
    a2.add_argument("--end")
    a2.add_argument("--out", default="data")
    a3 = sub.add_parser("windows")
    a3.add_argument("dir")
    a3.add_argument("--asof", default=date.today().isoformat())
    a = ap.parse_args()
    if a.cmd == "snapshot":
        return snapshot(a.code, a.start, a.asof, a.out)
    if a.cmd == "fetch":
        try:
            rows, meta = finmind(a.dataset, a.code, a.start, a.end)
        except Exception as error:
            if not getattr(error, "no_retry", False):
                raise
            print(error, file=sys.stderr)
            return 3
        d = Path(a.out) / (a.code or "_all")
        d.mkdir(parents=True, exist_ok=True)
        m = {}
        save(d, a.dataset, rows, meta, m)
        print(f"{len(rows)} 筆 → {d / (a.dataset + '.json')}")
        return 0
    print(json.dumps(windows(Path(a.dir), a.asof), ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
