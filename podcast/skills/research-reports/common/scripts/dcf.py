#!/usr/bin/env python3
"""三情境 DCF（FCFF）＋敏感度＋兩套獨立算法對帳＋四層驗證報告。

用法：
  python3 dcf.py dcf-input.json --out model/

輸入 JSON（金額單位統一用 unit，例如「億元」；股數用 shares_unit，例如「億股」）：
{
  "valuation_date": "2026-10-30",
  "unit": "億元", "shares_unit": "億股",
  "rules": {                                   ← 族群版：所有檔共用，不准逐檔改
    "forecast_years": 5, "tax_rate": 0.20,
    "risk_free": 0.016, "equity_risk_premium": 0.06, "pre_tax_cost_of_debt": 0.025,
    "terminal_growth": {"bear": 0.01, "base": 0.02, "bull": 0.025},
    "terminal_capex_to_dep": 1.1,              ← 終值年資本支出＝折舊×此比率
    "mid_year": false
  },
  "registered_overrides": [],                  ← 例外改規則必須登記：{"code","key","value","reason","approved_by"}
  "companies": [{
    "code": "3711", "name": "日月光投控",
    "price": 597, "price_as_of": "2026-10-30", "shares": 43.6,
    "net_debt": 1500, "minority_interest": 300,  ← 淨現金填負數
    "beta": 1.1, "debt_to_capital": 0.25,
    "base_year": "FY2025", "base_revenue": 6000,
    "dep_pct_rev": 0.10, "capex_pct_rev": 0.12, "nwc_pct_incremental_rev": 0.10,
    "history": {"ebit_margin": [0.06, 0.07, 0.08], "revenue_growth": [0.05, -0.1, 0.12]},
    "scenarios": {
      "bear": {"revenue_growth": [..N], "ebit_margin": [..N]},
      "base": {...}, "bull": {...}
    }
  }]
}
情境內也可覆寫 dep_pct_rev / capex_pct_rev / nwc_pct_incremental_rev（數值或長度 N 的串列）。

輸出：dcf-output.json、dcf-summary.md、sensitivity-<code>.csv、verify_report.json（四層）
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

RULE_KEYS = {"forecast_years", "tax_rate", "risk_free", "equity_risk_premium", "pre_tax_cost_of_debt",
             "terminal_growth", "terminal_capex_to_dep", "mid_year", "wacc", "valuation_date"}
SCEN = ["bear", "base", "bull"]
SCEN_ZH = {"bear": "保守", "base": "基準", "bull": "樂觀"}


def _series(v, n, name):
    if isinstance(v, (int, float)):
        return [float(v)] * n
    if isinstance(v, list) and len(v) == n:
        return [float(x) for x in v]
    raise ValueError(f"{name} 必須是數值或長度 {n} 的串列，收到 {v!r}")


def wacc_of(c, rules):
    ke = rules["risk_free"] + c["beta"] * rules["equity_risk_premium"]
    dv = c.get("debt_to_capital", 0.0)
    kd = rules["pre_tax_cost_of_debt"] * (1 - rules["tax_rate"])
    return (1 - dv) * ke + dv * kd, ke


def drivers(c, s, n):
    sc = c["scenarios"][s]
    return {
        "g": _series(sc["revenue_growth"], n, f"{c['code']}.{s}.revenue_growth"),
        "m": _series(sc["ebit_margin"], n, f"{c['code']}.{s}.ebit_margin"),
        "dep": _series(sc.get("dep_pct_rev", c["dep_pct_rev"]), n, "dep_pct_rev"),
        "capex": _series(sc.get("capex_pct_rev", c["capex_pct_rev"]), n, "capex_pct_rev"),
        "nwc": _series(sc.get("nwc_pct_incremental_rev", c["nwc_pct_incremental_rev"]), n, "nwc_pct_incremental_rev"),
    }


def value_a(c, rules, s, wacc=None, tg=None):
    """算法 A：逐年明細。"""
    n = rules["forecast_years"]
    t = rules["tax_rate"]
    w = wacc if wacc is not None else wacc_of(c, rules)[0]
    g_t = tg if tg is not None else rules["terminal_growth"][s]
    d = drivers(c, s, n)
    if w <= g_t + 0.01:
        raise ValueError(f"{c['code']} {s}：WACC {w:.4f} 與永續成長 {g_t:.4f} 太接近，終值發散")
    rev_prev = c["base_revenue"]
    rows, pv_sum = [], 0.0
    half = 0.5 if rules.get("mid_year") else 0.0
    for i in range(n):
        rev = rev_prev * (1 + d["g"][i])
        ebit = rev * d["m"][i]
        nopat = ebit * (1 - t)
        dep = rev * d["dep"][i]
        capex = rev * d["capex"][i]
        dnwc = (rev - rev_prev) * d["nwc"][i]
        fcff = nopat + dep - capex - dnwc
        df = 1 / (1 + w) ** (i + 1 - half)
        pv_sum += fcff * df
        rows.append({"year": i + 1, "revenue": rev, "ebit": ebit, "nopat": nopat, "dep": dep, "capex": capex,
                     "d_nwc": dnwc, "fcff": fcff, "discount_factor": df, "pv_fcff": fcff * df})
        rev_prev = rev
    last = rows[-1]
    rev_t = last["revenue"] * (1 + g_t)
    nopat_t = last["nopat"] * (1 + g_t)
    dep_t = last["dep"] * (1 + g_t)
    fcff_t = nopat_t + dep_t - dep_t * rules["terminal_capex_to_dep"] - (rev_t - last["revenue"]) * d["nwc"][-1]
    tv = fcff_t / (w - g_t)
    pv_tv = tv / (1 + w) ** (n - half)
    ev = pv_sum + pv_tv
    equity = ev - c["net_debt"] - c.get("minority_interest", 0.0)
    ps = equity / c["shares"]
    return {"wacc": w, "terminal_growth": g_t, "rows": rows, "tv": tv, "pv_tv": pv_tv, "pv_explicit": pv_sum,
            "ev": ev, "equity": equity, "per_share": ps, "tv_share_of_ev": pv_tv / ev if ev else None,
            "vs_price": (ps / c["price"] - 1) if c.get("price") else None}


def value_b(c, rules, s, wacc=None, tg=None):
    """算法 B：先算整條營收路徑，再用累乘折現（與 A 不共用迴圈），只回傳每股值供對帳。"""
    n = rules["forecast_years"]
    t = rules["tax_rate"]
    w = wacc if wacc is not None else wacc_of(c, rules)[0]
    g_t = tg if tg is not None else rules["terminal_growth"][s]
    d = drivers(c, s, n)
    revs = [c["base_revenue"]]
    for gi in d["g"]:
        revs.append(revs[-1] * (1 + gi))
    fc = [revs[k + 1] * (d["m"][k] * (1 - t) + d["dep"][k] - d["capex"][k]) - (revs[k + 1] - revs[k]) * d["nwc"][k]
          for k in range(n)]
    shift = (1 + w) ** 0.5 if rules.get("mid_year") else 1.0
    disc, acc = 1.0, 0.0
    for f in fc:
        disc /= (1 + w)
        acc += f * disc * shift
    g1 = 1 + g_t
    term_f = (revs[-1] * d["m"][-1] * (1 - t) * g1 + revs[-1] * d["dep"][-1] * g1 * (1 - rules["terminal_capex_to_dep"])
              - revs[-1] * g_t * d["nwc"][-1])
    acc += term_f / (w - g_t) * disc * shift
    return (acc - c["net_debt"] - c.get("minority_interest", 0.0)) / c["shares"]


def check_rules(spec):
    errs = []
    rules = spec["rules"]
    for k in ["forecast_years", "tax_rate", "risk_free", "equity_risk_premium", "pre_tax_cost_of_debt",
              "terminal_growth", "terminal_capex_to_dep"]:
        if k not in rules:
            errs.append(f"rules 缺 {k}")
    reg = {(o.get("code"), o.get("key")) for o in spec.get("registered_overrides", [])
           if o.get("reason") and o.get("approved_by")}
    for c in spec["companies"]:
        for k in RULE_KEYS & set(c):
            if (c["code"], k) not in reg:
                errs.append(f"{c['code']} 自帶規則欄位 {k}：族群內所有檔必須共用 rules；真的要例外，先登記到 registered_overrides（含 reason、approved_by）")
        for s in SCEN:
            if s not in c.get("scenarios", {}):
                errs.append(f"{c['code']} 缺 {s} 情境")
    return errs


def economic_flags(c, rules):
    flags = []
    hist = c.get("history", {})
    hm, hg = hist.get("ebit_margin"), hist.get("revenue_growth")
    for s in SCEN:
        d = drivers(c, s, rules["forecast_years"])
        if hm and max(d["m"]) > max(hm) + 0.05:
            flags.append(f"{SCEN_ZH[s]}：營益率最高 {max(d['m']):.1%}，高於歷史最高 {max(hm):.1%} 逾 5 個百分點")
        if hg and min(d["g"]) > max(hg):
            flags.append(f"{SCEN_ZH[s]}：每年成長率都高於歷史最好的一年 {max(hg):.1%}")
        if d["capex"][-1] < d["dep"][-1]:
            flags.append(f"{SCEN_ZH[s]}：末年資本支出低於折舊，等於假設產能萎縮")
    if not hm:
        flags.append("沒有提供歷史營益率，經濟假設無法對照歷史")
    return flags


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("input")
    ap.add_argument("--out", default="model")
    a = ap.parse_args()
    spec = json.loads(Path(a.input).read_text(encoding="utf-8"))
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    rules = spec["rules"]
    errs = check_rules(spec)
    if errs:
        print("\n".join("✗ " + e for e in errs))
        return 1

    result = {"valuation_date": spec.get("valuation_date"), "unit": spec.get("unit"), "rules": rules, "companies": []}
    verify = {"input_freshness": [], "formula_parity": [], "economic_assumptions": [], "presentation": [
        "由 render.py 的版面檢查與逐頁眼看負責；本檔不代簽"]}
    md = [f"# DCF 摘要（估值基準日 {spec.get('valuation_date')}，金額單位 {spec.get('unit')}）", "",
          "| 公司 | 現價 | 保守 | 基準 | 樂觀 | 基準隱含空間 | WACC | 終值占 EV（基準） |",
          "|---|---:|---:|---:|---:|---:|---:|---:|"]
    for c in spec["companies"]:
        w, ke = wacc_of(c, rules)
        cr = {"code": c["code"], "name": c["name"], "price": c.get("price"), "wacc": w, "cost_of_equity": ke, "scenarios": {}}
        for s in SCEN:
            r = value_a(c, rules, s)
            b = value_b(c, rules, s)
            diff = abs(r["per_share"] - b)
            verify["formula_parity"].append({"code": c["code"], "scenario": s, "algo_a": r["per_share"], "algo_b": b,
                                             "abs_diff": diff, "pass": diff < 1e-6 * max(1.0, abs(b))})
            cr["scenarios"][s] = r
        # 敏感度：基準情境，WACC ±1%、永續成長 ±0.5%
        dw = [-0.01, -0.005, 0, 0.005, 0.01]
        dg = [-0.005, -0.0025, 0, 0.0025, 0.005]
        g0 = rules["terminal_growth"]["base"]
        grid = []
        for x in dw:
            row = []
            for y in dg:
                try:
                    row.append(value_a(c, rules, "base", wacc=w + x, tg=g0 + y)["per_share"])
                except ValueError:
                    row.append(None)
            grid.append(row)
        cr["sensitivity"] = {"wacc": [w + x for x in dw], "terminal_growth": [g0 + y for y in dg], "per_share": grid}
        with open(out / f"sensitivity-{c['code']}.csv", "w", newline="", encoding="utf-8") as f:
            wr = csv.writer(f)
            wr.writerow(["WACC \\ g"] + [f"{g0 + y:.2%}" for y in dg])
            for x, row in zip(dw, grid):
                wr.writerow([f"{w + x:.2%}"] + ["" if v is None else f"{v:.2f}" for v in row])
        if c.get("price_as_of") != spec.get("valuation_date"):
            verify["input_freshness"].append(f"{c['code']} 股價日期 {c.get('price_as_of')} ≠ 估值基準日 {spec.get('valuation_date')}")
        verify["economic_assumptions"] += [f"{c['code']}：{x}" for x in economic_flags(c, rules)]
        sc = cr["scenarios"]
        md.append(f"| {c['name']} {c['code']} | {c.get('price', '')} | {sc['bear']['per_share']:.2f} | {sc['base']['per_share']:.2f} | "
                  f"{sc['bull']['per_share']:.2f} | {sc['base']['vs_price']:+.1%} | {w:.2%} | {sc['base']['tv_share_of_ev']:.1%} |")
        result["companies"].append(cr)
    if not verify["input_freshness"]:
        verify["input_freshness"].append("所有檔的股價日期等於估值基準日（股數、淨負債的日期請在 data-lock 另核）")
    md += ["", "情境值是假設的輸出，不是價格預測。終值占 EV 越高，結果越依賴遠期假設。", "",
           "## 規則（族群內所有檔共用）", "```json", json.dumps(rules, ensure_ascii=False, indent=1), "```"]
    if verify["economic_assumptions"]:
        md += ["", "## 需要說明的假設", *[f"- {x}" for x in verify["economic_assumptions"]]]
    (out / "dcf-output.json").write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "dcf-summary.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    (out / "verify_report.json").write_text(json.dumps(verify, ensure_ascii=False, indent=1), encoding="utf-8")
    print("\n".join(md[:4 + len(spec["companies"])]))
    bad = [p for p in verify["formula_parity"] if not p["pass"]]
    print(f"\n算法對帳：{len(verify['formula_parity']) - len(bad)}/{len(verify['formula_parity'])} 吻合；"
          f"需說明的假設 {len(verify['economic_assumptions'])} 條；輸出在 {out}/")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
