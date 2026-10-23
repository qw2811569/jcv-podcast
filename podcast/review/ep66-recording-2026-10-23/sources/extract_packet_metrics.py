#!/usr/bin/env python3
"""EP66 Claude research: recompute packet SHA and extract the few fields the memo uses.
Run from repo root:  python3 -I podcast/review/ep66-recording-2026-10-23/sources/extract_packet_metrics.py
Reads only packet bytes; writes JSON to stdout. No network."""
import hashlib, json, os, statistics as st, sys

P = "podcast/review/ep66-recording-2026-10-23/packet"
man = json.load(open(f"{P}/source-manifest.json"))
out = {"manifest_sha256": hashlib.sha256(open(f"{P}/source-manifest.json", "rb").read()).hexdigest()}

ok, bad = 0, []
for f in man["files"]:
    b = open(f["packet_path"], "rb").read()
    if hashlib.sha256(b).hexdigest() == f["sha256"] and len(b) == f["bytes"]:
        ok += 1
    else:
        bad.append(f["path"])
out["packet_files_verified"] = {"ok": ok, "bad": bad, "total": len(man["files"])}

SRC = f"{P}/sources/formal-native"
mp = json.load(open(f"{SRC}/ep66/editorial-intake-sources/preclose/market-pack.provisional.json"))
rows = mp["rows"]
def net(r, k):
    return r["institutional_flows"].get(k, {}).get("net_ntd", 0)
mkt = {}
for m in ("twse", "tpex"):
    rs = [r for r in rows if r["market"] == m]
    first, last = rs[0], rs[-1]
    base = first["index_close"] - first["index_change_pts"]
    mkt[m] = {
        "baseline_close_2026-10-16": round(base, 2),
        "close_2026-10-22": last["index_close"],
        "window_return_pct": round((last["index_close"] / base - 1) * 100, 2),
        "foreign_net_ntd_100m_by_day": [round(net(r, "foreign_ex_dealer") / 1e8, 1) for r in rs],
        "trust_net_ntd_100m_by_day": [round(net(r, "investment_trust") / 1e8, 1) for r in rs],
        "foreign_net_sum_100m": round(sum(net(r, "foreign_ex_dealer") for r in rs) / 1e8, 1),
        "trust_net_sum_100m": round(sum(net(r, "investment_trust") for r in rs) / 1e8, 1),
        "daily_adv_dec": [(r["date"], r["breadth"]["advancing"], r["breadth"]["declining"]) for r in rs],
    }
out["market_pack"] = {"window": [mp["baseline_date"], mp["as_of"]], "validation": mp["validation"]["overall"],
                      "validation_errors": mp["validation"]["errors"], "markets": mkt}

sb = json.load(open(f"{SRC}/ep66/editorial-intake-sources/preclose/sector-board.preclose.json"))
ok_rows = [r for r in sb["rows"] if r["measures"].get("return_status") == "ok" and r["measures"].get("published_return_pct") is not None]
br = {}
for m in ("twse", "tpex", "all"):
    xs = [r["measures"]["published_return_pct"] for r in ok_rows if m == "all" or r["security"]["market"] == m]
    br[m] = {"n": len(xs), "adv": sum(x > 0 for x in xs), "dec": sum(x < 0 for x in xs),
             "adv_share_pct": round(100 * sum(x > 0 for x in xs) / len(xs), 1), "median_pct": round(st.median(xs), 2)}
codes = "6278 8210 3131 6526 8112 2330 2317 2382 3231 6669 2356 1303 3017 2308 2383 6274 6213 3037 8046 3189 1301 1326 6505 2408 2344 3105 2891 2886 2454".split()
idx = {r["security"]["stock_id"]: r for r in sb["rows"]}
stocks = {c: {"name": idx[c]["security"]["name"], "market": idx[c]["security"]["market"],
              "start_close": idx[c]["measures"]["start_close"], "end_close": idx[c]["measures"]["end_close"],
              "published_return_pct": idx[c]["measures"]["published_return_pct"],
              "return_basis": idx[c]["measures"]["return_basis"],
              "corporate_actions": idx[c]["measures"]["corporate_actions"]} for c in codes}
out["sector_board"] = {"window": sb["window"], "validation_label": "PASS_FULL_MARKET (per intake receipt)",
                       "breadth_week": br, "stocks": stocks}

raw = f"{SRC}/data/raw"
t86 = {"2026-10-19": "a74d657b9bda664c5e50996f61de5466354e53ca8856d66ff0493242d123fdf1",
       "2026-10-20": "9912a7f1bb07fae9b5c98b9058ace978f860686ae5a82966ca60e3db70dd6a82",
       "2026-10-21": "873d8c891baf2d633e67718f40733842d950ad442d6f488b2b0c9f9afcede989",
       "2026-10-22": "50f64fd44f68ced9bb95b5598d572a72801ef98b93d32859339b9d6b89c1267e"}
want = "2330 3231 2317 2382 6669 2356 1303 2308 1301 6505 2891 2886".split()
fl = {c: {"foreign_lots": [], "trust_lots": []} for c in want}
for day, sha in t86.items():
    d = json.load(open(f"{raw}/{sha}.json"))
    assert d["title"].startswith("115年10月"), d["title"]
    for r in d["data"]:
        c = r[0].strip()
        if c in fl:
            fl[c]["name"] = r[1].strip()
            fl[c]["foreign_lots"].append(int(r[4].replace(",", "")) // 1000)
            fl[c]["trust_lots"].append(int(r[10].replace(",", "")) // 1000)
for c in fl:
    fl[c]["foreign_sum"] = sum(fl[c]["foreign_lots"]); fl[c]["trust_sum"] = sum(fl[c]["trust_lots"])
out["twse_t86_lots"] = {"days": list(t86), "note": "shares//1000; T86 外陸資(不含外資自營商) and 投信", "stocks": fl}
json.dump(out, sys.stdout, ensure_ascii=False, indent=1)
