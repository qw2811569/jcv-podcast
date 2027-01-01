#!/usr/bin/env node
// Table-driven end-to-end matrix test for JP-120 round 2:
// Real scan_biaotai.py -> auditA3Q1SectorConfirmation -> check-ma20-coverage.mjs -> check-biaotai-scan-capability.mjs
// Uses ONLY synthetic stock codes 9999 (假股甲), 9998 (假股乙), 9997 (假股丙).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

import { auditA3Q1SectorConfirmation } from './lib/q1-sector-confirmation.mjs'
import { buildSelectionPreflightReceipt, canonicalSha256, loadStrategyPolicyPins } from './preflight-new-call.mjs'

const toolsDir = path.dirname(fileURLToPath(import.meta.url))
const podcastDir = path.resolve(toolsDir, '..')
const a3PolicyPath = path.join(podcastDir, 'data', 'biaotai-selection-policy-a3-sector-first-r1-2026-08-23.json')
const q34PolicyPath = path.join(podcastDir, 'data', 'biaotai-policy-q34-r6-2026-08-09.json')
const taxonomyPath = path.join(podcastDir, 'data', 'sector-taxonomy.json')
const episodeTypesPath = path.join(toolsDir, 'episode-types.json')

const a3Policy = JSON.parse(fs.readFileSync(a3PolicyPath, 'utf8'))
const taxonomyRaw = fs.readFileSync(taxonomyPath, 'utf8')

const RUNNER_PY = `
import json, os, shutil, sys, tempfile, urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo
import importlib.util

class _FakeDateTime(datetime):
    @classmethod
    def now(cls, tz=None):
        fixed = datetime(2026, 8, 21, 18, 0, 0, tzinfo=ZoneInfo("Asia/Taipei"))
        return fixed.astimezone(tz) if tz is not None else fixed.replace(tzinfo=None)

repo_root = Path(sys.argv[1])
out_root = Path(sys.argv[2])
mode = sys.argv[3]
bad_table = sys.argv[4]
bad_kind = sys.argv[5]
layout = sys.argv[6]
assert layout in ("twse", "tpex"), layout

spec = importlib.util.spec_from_file_location("scan_mod", repo_root / "podcast/tools/scan_biaotai.py")
SCAN = importlib.util.module_from_spec(spec)
sys.modules["scan_mod"] = SCAN
spec.loader.exec_module(SCAN)

# 20 trading days ending Friday 2026-08-21; mid-week corruption day is 2026-08-19 (Wed)
days = []
cur = date(2026, 7, 27)
while cur <= date(2026, 8, 21):
    if cur.weekday() < 5:
        days.append(cur)
    cur += timedelta(days=1)
assert len(days) == 20, len(days)
action_start, week_start, week_end, price_start = days[0], date(2026, 8, 17), date(2026, 8, 21), date(2026, 8, 14)
bad_day = date(2026, 8, 19)
bad_ymd = SCAN.compact(bad_day)
roc_bad_slash = f"{bad_day.year - 1911}/{bad_day.month:02d}/{bad_day.day:02d}"
roc_bad_cn = f"{bad_day.year - 1911}年{bad_day.month:02d}月{bad_day.day:02d}日"
roc_bad_compact = f"{bad_day.year - 1911}{bad_day.month:02d}{bad_day.day:02d}"
bad_val = "--" if bad_kind == "dash" else ("註3" if bad_kind == "note" else "")

case_dir = out_root / mode
cache = case_dir / "cache"
ep_dir = case_dir / "ep48"
cache.mkdir(parents=True, exist_ok=True)
ep_dir.mkdir(parents=True, exist_ok=True)
reg_path = case_dir / "episode-registry.json"
reg_path.write_text(json.dumps({
    "schema_version": 1,
    "active_episode": "ep48",
    "episodes": {
        "ep47": {"episode": 47, "air_date": "2026-08-19", "weekday": "wed", "slot_type": "wed", "previous_published_episode": "ep46", "status": "published", "exception": None},
        "ep48": {"episode": 48, "air_date": "2026-08-21", "weekday": "fri", "slot_type": "fri", "previous_published_episode": "ep47", "status": "in_production", "exception": None},
    },
}))
hist_path = case_dir / "history.json"
hist_path.write_text(json.dumps({"schema_version": 1, "weeks": [], "called_in": {}}))
empty_ledger_path = case_dir / "tpex-corporate-actions.json"
empty_ledger_path.write_text(json.dumps({"covered_from": None, "covered_to": None, "events": {}}))

def write_json(name, obj):
    (cache / name).write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")

# Company maps (exact as-of 2026-08-21)
if layout == "twse":
    write_json("twse_ind.json", [
        {"出表日期": "1150821", "公司代號": "9999", "公司簡稱": "假股甲", "產業別": "24", "已發行普通股數或TDR原股發行股數": "100000000"},
        {"出表日期": "1150821", "公司代號": "9997", "公司簡稱": "假股丙", "產業別": "24", "已發行普通股數或TDR原股發行股數": "100000000"},
    ])
    write_json("tpex_ind.json", [
        {"Date": "1150821", "SecuritiesCompanyCode": "9998", "CompanyAbbreviation": "假股乙", "SecuritiesIndustryCode": "24", "IssueShares": "100000000"},
    ])
else:
    write_json("twse_ind.json", [
        {"出表日期": "1150821", "公司代號": "9999", "公司簡稱": "假股甲", "產業別": "24", "已發行普通股數或TDR原股發行股數": "100000000"},
    ])
    write_json("tpex_ind.json", [
        {"Date": "1150821", "SecuritiesCompanyCode": "9998", "CompanyAbbreviation": "假股乙", "SecuritiesIndustryCode": "24", "IssueShares": "100000000"},
        {"Date": "1150821", "SecuritiesCompanyCode": "9997", "CompanyAbbreviation": "假股丙", "SecuritiesIndustryCode": "24", "IssueShares": "100000000"},
    ])
write_json("twse_newlisting.json", {"fields": ["公司代號", "公司簡稱", "股票上市買賣日期"], "data": []})

# Benchmarks (2026-07 & 2026-08)
for month, qday in (("202607", price_start), ("202608", week_end)):
    fmt_rows = [[f"{d.year - 1911}/{d.month:02d}/{d.day:02d}", "1", "1", "1", "20000.00", "0"] for d in days if d.strftime("%Y%m") == month]
    write_json(f"fmtqik_{month}_asof_{SCAN.compact(qday)}.json", {"stat": "OK", "date": SCAN.compact(qday), "fields": ["日期", "成交股數", "成交金額", "成交筆數", "發行量加權股價指數", "漲跌點數"], "data": fmt_rows})
    write_json(f"tpexindex_{month}_asof_{SCAN.compact(qday)}.json", {"stat": "ok", "date": SCAN.compact(qday), "tables": [{"title": "日成交量值指數", "fields": ["日期", "成交張數", "成交金額", "成交筆數", "指數", "漲跌"], "data": fmt_rows}]})

# Daily prices & flows for all 20 trading days
mi_fields = ["證券代號", "證券名稱", "成交股數", "成交筆數", "成交金額", "開盤價", "最高價", "最低價", "收盤價", "漲跌(+/-)", "漲跌價差"]
tpexq_fields = ["代號", "名稱", "收盤", "漲跌", "開盤", "最高", "最低", "均價", "成交股數", "成交金額(元)"]
t86_fields = ["證券代號", "證券名稱", "外陸資買進股數(不含外資自營商)", "外陸資賣出股數(不含外資自營商)", "外陸資買賣超股數(不含外資自營商)", "外資自營商買進股數", "外資自營商賣出股數", "外資自營商買賣超股數", "投信買進股數", "投信賣出股數", "投信買賣超股數"]
insti_fields = ["代號", "名稱", "外資買進股數", "外資賣出股數", "外資及陸資(不含外資自營商)-買賣超股數", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12", "投信-買賣超股數"]

when_days = {
    "history": days[5],
    "start": price_start,
    "mid": bad_day,
    "end": week_end,
}
twse_col_idx = {"close": 8, "open": 5, "high": 6, "low": 7, "shares": 2, "turnover": 4}
tpex_col_idx = {"close": 2, "open": 4, "high": 5, "low": 6, "shares": 8, "turnover": 9}

for i, d in enumerate(days):
    cd = SCAN.compact(d)
    p = f"{100.0 + i * 0.1:.2f}"
    hi = f"{101.0 + i * 0.1:.2f}"
    r9999 = ["9999", "假股甲", "5000000", "1000", "500000000", p, hi, p, p, "+", "0.10"]
    r9998 = ["9998", "假股乙", p, "0.10", p, hi, p, p, "5000000", "500000000"]
    r9997_twse = ["9997", "假股丙", "5000000", "1000", "500000000", p, hi, p, p, "+", "0.10"]
    r9997_tpex = ["9997", "假股丙", p, "0.10", p, hi, p, p, "5000000", "500000000"]
    if d == bad_day and bad_table == "mi_index":
        r9999 = r9999[:-1] if bad_kind == "short" else (r9999[:4] + [bad_val] + r9999[5:])
    if d == bad_day and bad_table == "daily_quotes":
        r9998 = r9998[:-1] if bad_kind == "short" else (r9998[:8] + [bad_val] + r9998[9:])
    if bad_table.startswith("quote:"):
        _, q_mkt, q_col, q_when = bad_table.split(":", 3)
        if d == when_days[q_when]:
            if q_mkt == "twse":
                ci = twse_col_idx[q_col]
                r9999 = r9999[:ci] + [bad_val] + r9999[ci + 1:]
            else:
                ci = tpex_col_idx[q_col]
                r9998 = r9998[:ci] + [bad_val] + r9998[ci + 1:]
    if bad_table.startswith("notrade_bad_shares:"):
        _, q_mkt, q_when = bad_table.split(":", 2)
        if d == when_days[q_when]:
            if q_mkt == "twse":
                r9999 = ["9999", "假股甲", "註3", "0", "0", "--", "--", "--", "--", " ", "0.00"]
            else:
                r9998 = ["9998", "假股乙", "---", "---", "---", "---", "---", "---", "註3", "0"]
    if bad_table.startswith("notrade_with_volume:"):
        _, q_mkt = bad_table.split(":", 1)
        if d == bad_day:
            if q_mkt == "twse":
                r9999 = ["9999", "假股甲", "6000", "1", "600000", "--", "--", "--", "--", " ", "0.00"]
            else:
                r9998 = ["9998", "假股乙", "---", "---", "---", "---", "---", "---", "6000", "600000"]
    if bad_table.startswith("multi_bad:"):
        _, q_mkt, q_variant = bad_table.split(":", 2)
        if d == bad_day:
            if q_mkt == "twse":
                if q_variant == "3":
                    r9999 = r9999[:4] + ["--", r9999[5], "壞高", r9999[7], "註3"] + r9999[9:]
                else:
                    r9999 = r9999[:5] + ["註3", r9999[6], "壞低"] + r9999[8:]
            else:
                if q_variant == "3":
                    r9998 = r9998[:2] + ["註3", r9998[3], r9998[4], "壞高", r9998[6], r9998[7], r9998[8], "--"]
                else:
                    r9998 = r9998[:4] + ["註3", r9998[5], "壞低"] + r9998[7:]
    if bad_table.startswith("all_quote:"):
        _, q_mkt, q_when = bad_table.split(":", 2)
        if d == when_days[q_when]:
            if q_mkt == "twse":
                r9999 = r9999[:8] + [bad_val] + r9999[9:]
                r9997_twse = r9997_twse[:8] + [bad_val] + r9997_twse[9:]
            else:
                r9998 = r9998[:2] + [bad_val] + r9998[3:]
                r9997_tpex = r9997_tpex[:2] + [bad_val] + r9997_tpex[3:]
    mi_rows = [r9999, r9997_twse] if layout == "twse" else [r9999]
    tpexq_rows = [r9998] if layout == "twse" else [r9998, r9997_tpex]
    write_json(f"mi_{cd}.json", {"stat": "OK", "date": cd, "tables": [{"title": "每日收盤行情(全部(不含權證、牛熊證、可展延牛熊證))", "fields": mi_fields, "data": mi_rows}]})
    write_json(f"tpexq_{cd}.json", {"stat": "ok", "date": cd, "tables": [{"title": "上櫃股票行情", "fields": tpexq_fields, "data": tpexq_rows}]})
    if d >= week_start:
        f9999 = ["9999", "假股甲", "200000", "0", "200000", "0", "0", "0", "100000", "0", "100000"]
        f9997_twse = ["9997", "假股丙", "200000", "0", "200000", "0", "0", "0", "100000", "0", "100000"]
        f9998 = ["9998", "假股乙", "200000", "0", "200000", "0", "0", "0", "0", "0", "0", "0", "0", "100000"]
        f9997_tpex = ["9997", "假股丙", "200000", "0", "200000", "0", "0", "0", "0", "0", "0", "0", "0", "100000"]
        f9997_otc = ["9997", "假股丙", "100000", "0", "100000", "0", "0", "0", "0", "0", "0", "0", "0", "50000"]
        f9999_otc = ["9999", "假股甲", "100000", "0", "100000", "0", "0", "0", "0", "0", "0", "0", "0", "50000"]
        if d == bad_day and bad_table == "t86":
            f9999 = f9999[:-1] if bad_kind == "short" else (f9999[:4] + [bad_val] + f9999[5:])
        if d == bad_day and bad_table == "tpex_insti":
            f9998 = f9998[:-1] if bad_kind == "short" else (f9998[:4] + [bad_val] + f9998[5:])
        t86_rows = [f9999, f9997_twse] if layout == "twse" else [f9999]
        insti_rows = [f9998, f9997_otc] if layout == "twse" else [f9998, f9997_tpex, f9999_otc]
        write_json(f"t86_{cd}.json", {"stat": "OK", "date": cd, "fields": t86_fields, "data": t86_rows})
        write_json(f"tpexinsti_{cd}.json", {"stat": "ok", "date": cd, "tables": [{"title": "三大法人買賣明細資訊", "fields": insti_fields, "data": insti_rows}]})

# Corporate actions: TWSE TWT49U + TWT49UDetail, TPEx prepost + exDailyQ
twt_fields = ["資料日期", "股票代號", "除權息前收盤價", "除權息參考價", "權值+息值", "權/息", "詳細資料"]
twt_row = [roc_bad_cn, "9999", "100.00", "98.00", "2.00", "權息", f"9999,{roc_bad_compact}"]
if bad_table.startswith("twt49u_master:"):
    _, row_kind, col_key = bad_table.split(":", 2)
    twt_row[5] = row_kind
    if bad_kind == "short":
        twt_row = twt_row[:-1]
    else:
        col_map = {"before": 2, "ref": 3, "val": 4, "kind": 5}
        twt_row[col_map[col_key]] = bad_val
write_json(f"twse_exright_{SCAN.compact(action_start)}_{SCAN.compact(week_end)}.json", {
    "stat": "OK", "strDate": SCAN.compact(action_start), "endDate": SCAN.compact(week_end),
    "fields": twt_fields, "data": [twt_row],
})

det_fields = ["(每股配發現金股利)除息", "A. 按普通股股東持股比例每千股無償配股", "按股東持股比例每千股認購", "每股認購金額"]
det_row = ["2.00 元／股", "0 股", "0 股", "0 元／股"]
if bad_table == "twt49u_detail":
    det_row = det_row[:-1] if bad_kind == "short" else [bad_val, "0 股", "0 股", "0 元／股"]
write_json(f"twse_exright_detail_9999_{roc_bad_compact}.json", {"stat": "OK", "fields": det_fields, "data": [det_row]})

prepost_tables = ("tpex_prepost_full_window", "tpex_prepost_ok", "tpex_prepost_exdailyq_outage")
prepost_row = {
    "SecuritiesCompanyCode": "9998", "ExRrightsExDividendDate": roc_bad_compact,
    "CashDividend": bad_val if bad_table in prepost_tables else "1.0",
    "StockDividendRatio": "0",
    "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0",
}
if bad_table in prepost_tables and bad_kind == "short":
    del prepost_row["CashDividend"]
prepost_rows = [prepost_row]
if bad_table == "tpex_prepost_full_window":
    prepost_rows.insert(0, {
        "SecuritiesCompanyCode": "00999B", "ExRrightsExDividendDate": "1150727",
        "CashDividend": "0", "StockDividendRatio": "0",
        "SubscriptionRatioToNewSharesIssued": "0", "SubscriptionPricePerShare": "0",
    })
write_json("tpex_prepost.json", prepost_rows)

ex_fields = list(SCAN.TPEX_EXDAILYQ_FIELDS)
ex_row = [roc_bad_slash, "9998", "1.0", "0", "0", "0", "0", "0"]
ex_peer = ["115/08/18", "9998", "1.0", "0", "0", "0", "0", "0"]
if bad_table == "tpex_exdailyq":
    ex_row = ex_row[:-1] if bad_kind == "short" else (ex_row[:2] + [bad_val] + ex_row[3:])
ex_cache = f"tpex_exdailyq_{SCAN.compact(action_start)}_{SCAN.compact(week_end)}.json"
if bad_table not in ("tpex_prepost_full_window", "tpex_prepost_exdailyq_outage"):
    write_json(ex_cache, {
        "stat": "ok", "date": f"{SCAN.compact(action_start)}~{SCAN.compact(week_end)}",
        "tables": [{"title": "", "totalCount": 2, "fields": ex_fields, "data": [ex_peer, ex_row]}],
    })

# Serve week_end directly from cache without hitting the network (and simulate exDailyQ failure when requested)
orig_json = SCAN.OfficialFetcher.json
def offline_json(self, source, url, cache_name, *args, **kwargs):
    if bad_table == "tpex_prepost_exdailyq_outage" and cache_name == ex_cache:
        raise RuntimeError("synthetic exDailyQ outage")
    if kwargs.get("bypass_cache"):
        kwargs["bypass_cache"] = False
    return orig_json(self, source, url, cache_name, *args, **kwargs)

def block_net(*args, **kwargs):
    raise AssertionError("network disabled in matrix test")

argv = [
    "scan_biaotai.py", "--episode", "ep48",
    "--week-start", week_start.isoformat(), "--week-end", week_end.isoformat(),
    "--price-start", price_start.isoformat(),
    "--selection-policy", str(repo_root / "podcast/data/biaotai-selection-policy-a3-sector-first-r1-2026-08-23.json"),
    "--policy", str(repo_root / "podcast/data/biaotai-policy-q34-r6-2026-08-09.json"),
    "--episode-registry", str(reg_path),
    "--episode-types", str(repo_root / "podcast/tools/episode-types.json"),
    "--output-dir", str(ep_dir), "--cache-dir", str(cache),
    "--history", str(hist_path), "--no-history-write", "--no-policy-ledger-write",
]
orig_fetch_actions = SCAN.fetch_corporate_actions
def isolated_fetch_actions(fetcher, a_start, w_end, *, ledger_path=None):
    return orig_fetch_actions(fetcher, a_start, w_end, ledger_path=empty_ledger_path)

with patch.object(SCAN, "datetime", _FakeDateTime), patch.object(SCAN.OfficialFetcher, "json", offline_json), patch.object(SCAN, "fetch_corporate_actions", isolated_fetch_actions), patch.object(urllib.request, "urlopen", block_net), patch.object(SCAN.time, "sleep"), patch.object(sys, "argv", argv):
    rc = SCAN.main()
assert rc == 0, f"scan exited {rc}"
print(str(ep_dir / "biaotai-scan.json"))
print(str(reg_path))
`

const TWT49U_MASTER_CASES = ['權', '息', '權息'].flatMap((rowKind) => [
  { id: `twt49u_master:${rowKind}:row`, badStock: '9999', kinds: ['short'], expectExcluded: true, expectCount: 1 },
  { id: `twt49u_master:${rowKind}:before`, badStock: '9999', kinds: ['dash', 'blank'], expectExcluded: true, expectCount: 1 },
  { id: `twt49u_master:${rowKind}:ref`, badStock: '9999', kinds: ['dash', 'blank'], expectExcluded: true, expectCount: 1 },
  { id: `twt49u_master:${rowKind}:val`, badStock: '9999', kinds: ['dash', 'blank'], expectExcluded: true, expectCount: 1 },
])

const QUOTE_MATRIX_CASES = ['twse', 'tpex'].flatMap((mkt) =>
  ['close', 'high', 'shares', 'turnover'].flatMap((col) =>
    ['history', 'start', 'mid', 'end'].map((when) => ({
      id: `quote:${mkt}:${col}:${when}`,
      badStock: mkt === 'twse' ? '9999' : '9998',
      kinds: col === 'close' || col === 'high' ? ['note', 'blank'] : ['note'],
      expectExcluded: true,
      expectCount: 1,
      expectNullAdv: true,
      expectNullWeekHigh: true,
      expectNullStartClose: col === 'close' && when === 'start',
      expectNullEndClose: col === 'close' && when === 'end',
      expectNullReturns: col === 'close' && (when === 'start' || when === 'end'),
    })),
  ),
)

const NOTRADE_BAD_SHARES_CASES = ['twse', 'tpex'].flatMap((mkt) =>
  ['start', 'mid', 'end'].map((when) => ({
    id: `notrade_bad_shares:${mkt}:${when}`,
    badStock: mkt === 'twse' ? '9999' : '9998',
    kinds: ['note'],
    expectExcluded: true,
    expectCount: 1,
    expectNullAdv: true,
    expectNullWeekHigh: true,
    expectNullStartClose: when === 'start',
    expectNullEndClose: when === 'end',
    expectNullReturns: when === 'start' || when === 'end',
    expectField: '成交股數',
  })),
)

const MULTI_BAD_QUOTE_CASES = ['twse', 'tpex'].flatMap((mkt) => [
  {
    id: `multi_bad:${mkt}:3`,
    badStock: mkt === 'twse' ? '9999' : '9998',
    kinds: ['note'],
    expectExcluded: true,
    expectCount: 3,
    expectNullAdv: true,
    expectNullWeekHigh: true,
  },
  {
    id: `multi_bad:${mkt}:2`,
    badStock: mkt === 'twse' ? '9999' : '9998',
    kinds: ['note'],
    expectExcluded: true,
    expectCount: 2,
    expectNullAdv: true,
    expectNullWeekHigh: true,
  },
])

const ALL_QUOTE_ABORT_CASES = ['twse', 'tpex'].flatMap((mkt) =>
  ['history', 'start', 'mid', 'end'].map((when) => ({
    id: `all_quote:${mkt}:${when}`,
    marketLabel: mkt === 'twse' ? 'TWSE MI_INDEX' : 'TPEx dailyQuotes',
  })),
)

const CASES = [
  { id: 'mi_index', badStock: '9999', kinds: ['short', 'dash', 'blank'], expectExcluded: true, expectCount: 1 },
  { id: 'daily_quotes', badStock: '9998', kinds: ['short', 'dash', 'blank'], expectExcluded: true, expectCount: 1 },
  ...QUOTE_MATRIX_CASES,
  ...NOTRADE_BAD_SHARES_CASES,
  { id: 'notrade_with_volume:twse', badStock: '9999', kinds: ['dash'], expectExcluded: false, expectCount: 0, expectMetricsDriftOk: true },
  { id: 'notrade_with_volume:tpex', badStock: '9998', kinds: ['dash'], expectExcluded: false, expectCount: 0, expectMetricsDriftOk: true },
  ...MULTI_BAD_QUOTE_CASES,
  { id: 't86', badStock: '9999', kinds: ['short', 'dash', 'blank'], expectExcluded: true, expectCount: 1, expectNullPersistence: true },
  { id: 'tpex_insti', badStock: '9998', kinds: ['short', 'dash', 'blank'], expectExcluded: true, expectCount: 1, expectNullPersistence: true },
  ...TWT49U_MASTER_CASES,
  { id: 'twt49u_master:息:kind', badStock: '9999', kinds: ['dash', 'blank'], expectExcluded: true, expectCount: 1 },
  { id: 'twt49u_detail', badStock: '9999', kinds: ['short', 'dash', 'blank'], expectExcluded: true, expectCount: 1 },
  { id: 'tpex_exdailyq', badStock: '9998', kinds: ['short', 'dash', 'blank'], expectExcluded: true, expectCount: 1 },
  // 涵蓋整段回看窗的 prepost（不打 exDailyQ，直接走主線）：單檔壞格全程 exit 0、只排除 9998
  { id: 'tpex_prepost_full_window', badStock: '9998', kinds: ['short', 'dash', 'blank'], expectExcluded: true, expectCount: 1, expectTpexSource: 'TPEx tpex_exright_prepost' },
  { id: 'tpex_prepost_ok', badStock: '9998', kinds: ['short', 'dash', 'blank'], expectExcluded: false, expectCount: 1, expectSuperseded: 'TPEx exDailyQ' },
  // 整張表抓不到，照舊停（exDailyQ 故障退回未核對，MA20 正式核對維持 exit 1）
  { id: 'tpex_prepost_exdailyq_outage', badStock: '9998', kinds: ['short', 'dash', 'blank'], expectExcluded: true, expectCount: 1, expectMa20Exit: 1, note: '整張表抓不到，照舊停' },
]

function runScan(workDir, mode, badTable, badKind, layout = 'twse') {
  const res = spawnSync('python3', ['-B', '-c', RUNNER_PY, path.resolve(podcastDir, '..'), workDir, mode, badTable, badKind, layout], { encoding: 'utf8' })
  assert.equal(res.status, 0, `${mode} scan failed:\n${res.stdout}\n${res.stderr}`)
  const lines = res.stdout.trim().split('\n')
  return { scanPath: lines.at(-2), regPath: lines.at(-1) }
}

async function writeCapabilityScanCopy(scanDoc, scanPath) {
  const dir = path.dirname(scanPath)
  const firstPassName = 'selection-first-pass.json'
  const firstPassRaw = fs.readFileSync(scanPath, 'utf8')
  fs.writeFileSync(path.join(dir, firstPassName), firstPassRaw)
  const asOf = scanDoc.metadata.market_as_of_date
  const endExclusive = new Date(`${asOf}T00:00:00Z`)
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1)
  const endExclusiveStr = endExclusive.toISOString().slice(0, 10)
  const strategyPolicyPins = await loadStrategyPolicyPins(scanDoc, scanPath)
  const firstPassScan = JSON.parse(firstPassRaw)
  const benchKey = 'finmind:TaiwanStockPrice:0050'
  const startDate = `${Number(asOf.slice(0, 4)) - 1}${asOf.slice(4)}`
  const benchDesc = { dataset: 'TaiwanStockPrice', data_id: '0050', start_date: startDate, end_date: endExclusiveStr }
  const benchRec = { kind: 'http_response', http_status: 200, ok: true, raw_body: JSON.stringify({ data: [] }) }
  const sourceHashes = { ...firstPassScan.selection_preflight.source_hashes, [benchKey]: canonicalSha256(benchRec) }
  const requestHashes = { [benchKey]: canonicalSha256(benchDesc) }
  const sourceEvidence = {
    contract_version: 'selected-prefix-source-evidence-v1',
    external_keys: [benchKey],
    request_descriptors: { [benchKey]: benchDesc },
    response_records: { [benchKey]: benchRec },
  }
  const receipt = await buildSelectionPreflightReceipt({
    scan: firstPassScan,
    scanRaw: firstPassRaw,
    asOfDate: asOf,
    endDateExclusive: endExclusiveStr,
    evaluateStock: async () => { throw new Error('unexpected candidate evaluation') },
    sourceHashes,
    requestHashes,
    sourceEvidence,
    firstPassSnapshotPath: firstPassName,
    strategyPolicyPins,
    generatedAt: '2026-08-21T10:00:00.000Z',
  })
  const capDoc = structuredClone(scanDoc)
  capDoc.selection_preflight = receipt
  capDoc.validation.selected_prefix_preflight_gate = 'PASS'
  const capPath = `${scanPath}.cap.json`
  fs.writeFileSync(capPath, JSON.stringify(capDoc))
  return capPath
}

async function runCheckers(scanPath, regPath) {
  const scanDoc = JSON.parse(fs.readFileSync(scanPath, 'utf8'))
  const a3 = auditA3Q1SectorConfirmation({ scan: scanDoc, selectionPolicy: a3Policy, taxonomyRaw })
  const ma20 = spawnSync(process.execPath, [path.join(toolsDir, 'check-ma20-coverage.mjs'), 'ep48', '--scan', scanPath], { encoding: 'utf8' })
  const capScanPath = await writeCapabilityScanCopy(scanDoc, scanPath)
  const cap = spawnSync(process.execPath, [
    path.join(toolsDir, 'check-biaotai-scan-capability.mjs'), 'ep48',
    '--scan', capScanPath, '--policy', q34PolicyPath, '--selection-policy', a3PolicyPath,
    '--episode-registry', regPath, '--episode-types', episodeTypesPath,
  ], { encoding: 'utf8' })
  return { scanDoc, a3, ma20, cap }
}

test('全官方表 × 少一格/--/空白 週中壞格端到端矩陣（掃描 → A3 → MA20 → capability）', async () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jp120-matrix-'))
  try {
    /** @type {Record<string, Record<string, any>>} */
    const baselines = {}
    for (const layout of ['twse', 'tpex']) {
      const base = runScan(workDir, `baseline_${layout}`, 'none', 'none', layout)
      const baseCheck = await runCheckers(base.scanPath, base.regPath)
      assert.deepEqual(baseCheck.a3.errors, [], `baseline_${layout} A3 errors`)
      assert.equal(baseCheck.ma20.status, 0, baseCheck.ma20.stdout + baseCheck.ma20.stderr)
      assert.equal(baseCheck.cap.status, 0, baseCheck.cap.stdout + baseCheck.cap.stderr)
      assert.equal(baseCheck.scanDoc.metadata.unreadable_cells_count, 0)
      assert.equal(baseCheck.scanDoc.metadata.generated_at_asia_taipei, '2026-08-21T18:00:00+08:00')
      baselines[layout] = Object.fromEntries(baseCheck.scanDoc.evidence.map((r) => [r.stock_id, r]))
    }

    for (const c of CASES) {
      const layout = c.badStock === '9998' ? 'tpex' : 'twse'
      const baseById = baselines[layout]
      for (const kind of c.kinds) {
        const mode = `${c.id.replaceAll(':', '_')}_${kind}`
        const { scanPath, regPath } = runScan(workDir, mode, c.id, kind, layout)
        const { scanDoc, a3, ma20, cap } = await runCheckers(scanPath, regPath)
        assert.deepEqual(a3.errors, [], `${mode} A3 errors`)
        assert.equal(cap.status, 0, `${mode} capability failed:\n${cap.stdout}\n${cap.stderr}`)
        assert.equal(ma20.status, c.expectMa20Exit ?? 0, `${mode} ma20 unexpected exit ${ma20.status}:\n${ma20.stdout}\n${ma20.stderr}`)
        assert.equal(scanDoc.metadata.unreadable_cells_count, c.expectCount, `${mode} unreadable_cells_count`)

        if (c.expectTpexSource) {
          assert.equal(scanDoc.metadata.corporate_action_coverage.tpex_source, c.expectTpexSource, `${mode} tpex_source`)
          assert.equal(scanDoc.metadata.corporate_action_coverage.tpex_covers_window, true, `${mode} tpex_covers_window`)
        }

        if (c.id === 'tpex_exdailyq' && kind === 'short') {
          assert.equal(scanDoc.metadata.unreadable_cells[0].date, '2026-08-19', `${mode} should keep parsed date`)
        }
        if (c.expectSuperseded) {
          assert.equal(scanDoc.metadata.unreadable_cells[0].superseded_by, c.expectSuperseded, `${mode} superseded_by`)
        }

        const byId = Object.fromEntries(scanDoc.evidence.map((r) => [r.stock_id, r]))
        assert.ok(byId[c.badStock], `${mode} ${c.badStock} must remain in evidence`)
        if (c.expectExcluded) {
          assert.equal(byId[c.badStock].status.label, '資料不全', `${mode} ${c.badStock} should be 資料不全`)
          assert.equal(byId[c.badStock].status.trigger, false, `${mode} ${c.badStock} must not trigger`)
        } else {
          assert.notEqual(byId[c.badStock].status.label, '資料不全', `${mode} ${c.badStock} must not be excluded`)
          if (!c.expectMetricsDriftOk) {
            assert.deepEqual(byId[c.badStock].metrics, baseById[c.badStock].metrics, `${mode} ${c.badStock} metrics match baseline`)
          }
        }
        if (c.expectNullAdv) {
          assert.equal(byId[c.badStock].metrics.avg_daily_volume_lots, null, `${mode} ${c.badStock} avg_daily_volume_lots must be null`)
          assert.equal(byId[c.badStock].metrics.avg_daily_turnover_ntd, null, `${mode} ${c.badStock} avg_daily_turnover_ntd must be null`)
          if (c.expectCount === 1) {
            const expectedRaw = kind === 'blank' ? '' : (kind === 'dash' ? '--' : '註3')
            assert.equal(scanDoc.metadata.unreadable_cells[0].raw_value, expectedRaw, `${mode} raw_value must be ${JSON.stringify(expectedRaw)}`)
          }
        }
        if (c.expectField) {
          assert.equal(scanDoc.metadata.unreadable_cells[0].field, c.expectField, `${mode} field must be ${c.expectField}`)
        }
        if (c.expectNullPersistence) {
          assert.equal(byId[c.badStock].metrics.persistence, null, `${mode} ${c.badStock} persistence must be null`)
        }
        if (c.expectNullWeekHigh) {
          assert.equal(byId[c.badStock].price.week_high, null, `${mode} ${c.badStock} week_high must be null`)
        }
        if (c.expectNullStartClose) {
          assert.equal(byId[c.badStock].price.start_close, null, `${mode} ${c.badStock} start_close must be null`)
        }
        if (c.expectNullEndClose) {
          assert.equal(byId[c.badStock].price.end_close, null, `${mode} ${c.badStock} end_close must be null`)
        }
        if (c.expectNullReturns) {
          assert.equal(byId[c.badStock].metrics.raw_return_pct, null, `${mode} ${c.badStock} raw_return_pct must be null`)
          assert.equal(byId[c.badStock].metrics.adjusted_return_pct, null, `${mode} ${c.badStock} adjusted_return_pct must be null`)
          assert.equal(byId[c.badStock].metrics.excess_pct_points, null, `${mode} ${c.badStock} excess_pct_points must be null`)
        }
        for (const sid of ['9999', '9998', '9997']) {
          if (sid === c.badStock) continue
          if (c.id === 'tpex_prepost_exdailyq_outage' && sid === '9997') {
            // exDailyQ 故障時，整個上櫃市場的 corporate_action_verified=false（JP-118）
            assert.equal(byId[sid].gates.corporate_action_verified, false, `${mode} ${sid} should be unverified during outage`)
            assert.equal(byId[sid].gates.quadrant_1_2.price_stage, 'UNKNOWN', `${mode} ${sid} price_stage should be UNKNOWN during outage`)
            const { price_state: _psA, display_bucket: _dbA, ...actualRest } = byId[sid].metrics
            const { price_state: _psB, display_bucket: _dbB, ...baseRest } = baseById[sid].metrics
            assert.deepEqual(actualRest, baseRest, `${mode} unaffected ${sid} non-stage metrics drift`)
            continue
          }
          assert.deepEqual(byId[sid].metrics, baseById[sid].metrics, `${mode} unaffected ${sid} metrics drift`)
        }
      }
    }

    // 整張行情表全壞（2 市場 × 4 天）必停，不得當休市或完整日放行
    for (const ac of ALL_QUOTE_ABORT_CASES) {
      const mode = ac.id.replaceAll(':', '_')
      const layout = ac.id.includes(':tpex:') ? 'tpex' : 'twse'
      const res = spawnSync('python3', ['-B', '-c', RUNNER_PY, path.resolve(podcastDir, '..'), workDir, mode, ac.id, 'note', layout], { encoding: 'utf8' })
      assert.notEqual(res.status, 0, `${mode} all-unreadable quote table must abort`)
      const output = `${res.stdout}\n${res.stderr}`
      assert.ok(output.includes(ac.marketLabel), `${mode} missing market label in: ${output}`)
      assert.ok(output.includes('註3') && output.includes('共 2 格'), `${mode} missing unreadable summary in: ${output}`)
    }

    // Negative controls: stripping markers on corrupted 權息 row MUST make checkers fail
    const twtBad = runScan(workDir, 'neg_twt49u_master_val_dash', 'twt49u_master:權息:val', 'dash', 'twse')
    const twtDoc = JSON.parse(fs.readFileSync(twtBad.scanPath, 'utf8'))
    twtDoc.metadata.corporate_action_coverage.unverified_stocks = []
    const negTwtPath = path.join(workDir, 'neg-twt.json')
    fs.writeFileSync(negTwtPath, JSON.stringify(twtDoc))
    assert.notEqual(spawnSync(process.execPath, [path.join(toolsDir, 'check-ma20-coverage.mjs'), 'ep48', '--scan', negTwtPath], { encoding: 'utf8' }).status, 0)

    const a3NegDoc = structuredClone(JSON.parse(fs.readFileSync(twtBad.scanPath, 'utf8')))
    const negRow = a3NegDoc.evidence.find((r) => r.stock_id === '9999')
    negRow.gates.liquidity_at_least_50m = true
    negRow.gates.close_at_least_5 = true
    negRow.gates.corporate_action_verified = true
    negRow.metrics.excess_pct_points = null
    const a3NegRes = auditA3Q1SectorConfirmation({ scan: a3NegDoc, selectionPolicy: a3Policy, taxonomyRaw })
    assert.ok(a3NegRes.errors.some((e) => e.includes('缺有效 excess_pct_points')), `expected excess_pct_points error, got: ${a3NegRes.errors}`)
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true })
  }
})
