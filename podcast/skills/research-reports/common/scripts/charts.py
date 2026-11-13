#!/usr/bin/env python3
"""報告用 inline SVG 圖表（配色、字型、標籤避讓都照報告設計系統）。

用法（擇一）：
  python3 charts.py spec.json > chart.svg
  from charts import bar_line, price_ma, range_bars, hbar   # 在 Python 裡直接拿 SVG 字串

spec.json 例：
  {"type":"bar_line","labels":["2025-10",...],"bars":[...],"line":[...],"bar_name":"月營收（億元）","line_name":"年增率（%）"}
  {"type":"price_ma","dates":[...],"close":[...],"ma":20,"levels":[{"name":"基準情境 186","value":186}]}
  {"type":"range_bars","items":[{"name":"DCF 三情境","low":73,"high":451,"mid":186}],"price":597,"unit":"元"}
  {"type":"hbar","labels":["外資","投信"],"values":[12345,-3210],"unit":"張"}

紀律：漲／正值用橘、跌／負值／虧損一律灰；圖內文字不壓線；單位寫進圖名或軸。
"""
from __future__ import annotations

import html
import json
import math
import sys

ORANGE, ORANGE2, INK, INK2, GREY, LINE, CARD, LOSS = "#E8500F", "#F0A26B", "#1A1714", "#3A352E", "#81796D", "#D5CCBA", "#EDE5D5", "#9A9286"
FONT = "JCV Sans, PingFang TC, Noto Sans TC, sans-serif"
NUMFONT = "JCV Minus, Gloock, JCV Serif, serif"
HALO = 'stroke="#F4EFE4" stroke-width="4" stroke-linejoin="round" paint-order="stroke"'  # 標籤描一圈底色，壓在線或柱上也讀得到
CW = 0.58  # 數字/拉丁字平均字寬（相對字級），用來估標籤寬度


def _esc(s):
    return html.escape(str(s), quote=True)


def _tw(s, size):
    return sum(size if ord(ch) > 0x2E7F else size * CW for ch in str(s))


def _fmt(v, nd=None):
    if v is None:
        return ""
    if nd is None:
        nd = 0 if (abs(v) >= 100 or float(v).is_integer()) else (1 if abs(v) >= 10 else 2)
    s = f"{abs(v):,.{nd}f}"
    return ("−" if v < 0 else "") + s


def _nice_ticks(lo, hi, n=5):
    if hi == lo:
        hi = lo + 1
    raw = (hi - lo) / n
    mag = 10 ** math.floor(math.log10(raw))
    step = min((m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= raw), default=raw)
    start = math.floor(lo / step) * step
    ticks, v = [], start
    while v <= hi + step * 0.001:
        ticks.append(round(v, 10))
        v += step
    if ticks[-1] < hi:
        ticks.append(ticks[-1] + step)
    return ticks


def _spread(ys, gap):
    """把標籤的 y 推開，最少相距 gap。ys: [(y, idx)]"""
    ys = sorted(ys)
    for i in range(1, len(ys)):
        if ys[i][0] - ys[i - 1][0] < gap:
            ys[i] = (ys[i - 1][0] + gap, ys[i][1])
    return {idx: y for y, idx in ys}


def _svg(w, h, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
            f'font-family="{FONT}" role="img">' + "".join(body) + "</svg>")


def _xlabels(xs, labels, y, size=15, min_gap=10):
    out, last_right = [], -1e9
    step = 1
    widths = [_tw(l, size) for l in labels]
    if labels:
        avg = sum(widths) / len(widths)
        span = (xs[-1] - xs[0]) / max(1, len(xs) - 1) if len(xs) > 1 else avg + min_gap
        step = max(1, math.ceil((avg + min_gap) / max(span, 1)))
    idx = list(range(0, len(labels), step))
    if idx and idx[-1] != len(labels) - 1 and len(labels) > 1:
        if xs[-1] - xs[idx[-1]] < (widths[-1] + widths[idx[-1]]) / 2 + min_gap:
            idx[-1] = len(labels) - 1
        else:
            idx.append(len(labels) - 1)
    for i in idx:
        left = xs[i] - widths[i] / 2
        if left < last_right + min_gap:
            continue
        out.append(f'<text x="{xs[i]:.1f}" y="{y}" font-size="{size}" fill="{GREY}" text-anchor="middle">{_esc(labels[i])}</text>')
        last_right = xs[i] + widths[i] / 2
    return out


def bar_line(labels, bars, line=None, bar_name="", line_name="", width=936, height=360, highlight_last=True,
             bar_nd=None, line_nd=1):
    """柱：金額（灰褐，最後一根橘）；線：比率（橘，負值點灰）。左軸柱、右軸線。"""
    L, R, T, B = 64, 64 if line else 20, 46, 40
    pw, ph = width - L - R, height - T - B
    n = len(bars)
    bl = _nice_ticks(min(0, min(bars)), max(bars), 4)
    by = lambda v: T + ph - (v - bl[0]) / (bl[-1] - bl[0]) * ph
    slot = pw / n
    xs = [L + slot * (i + 0.5) for i in range(n)]
    body = []
    for t in bl:
        body.append(f'<line x1="{L}" x2="{L + pw}" y1="{by(t):.1f}" y2="{by(t):.1f}" stroke="{LINE}" stroke-width="1"/>')
        body.append(f'<text x="{L - 8}" y="{by(t) + 5:.1f}" font-size="14.5" fill="{GREY}" text-anchor="end">{_fmt(t, 0)}</text>')
    bw = max(4, slot * 0.62)
    for i, v in enumerate(bars):
        y0, y1 = by(max(v, 0)), by(min(v, 0))
        col = ORANGE if (highlight_last and i == n - 1) else ("#B9B0A0" if v >= 0 else LOSS)
        body.append(f'<rect x="{xs[i] - bw / 2:.1f}" y="{y0:.1f}" width="{bw:.1f}" height="{max(1, y1 - y0):.1f}" fill="{col}" rx="2"/>')
    if highlight_last and n:
        v = bars[-1]
        body.append(f'<text x="{xs[-1]:.1f}" y="{by(max(v, 0)) - 8:.1f}" font-size="15" font-family="{NUMFONT}" fill="{ORANGE}" text-anchor="middle" {HALO}>{_fmt(v, bar_nd)}</text>')
    if line:
        vals = [v for v in line if v is not None]
        ll = _nice_ticks(min(0, min(vals)), max(vals), 4)
        ly = lambda v: T + ph - (v - ll[0]) / (ll[-1] - ll[0]) * ph
        for t in ll:
            body.append(f'<text x="{L + pw + 8}" y="{ly(t) + 5:.1f}" font-size="14.5" fill="{GREY}">{_fmt(t, 0)}</text>')
        if ll[0] < 0 < ll[-1]:
            body.append(f'<line x1="{L}" x2="{L + pw}" y1="{ly(0):.1f}" y2="{ly(0):.1f}" stroke="{GREY}" stroke-dasharray="4 4" stroke-width="1"/>')
        pts = [(xs[i], ly(v)) for i, v in enumerate(line) if v is not None]
        body.append('<polyline fill="none" stroke="' + ORANGE + '" stroke-width="2.5" points="' + " ".join(f"{x:.1f},{y:.1f}" for x, y in pts) + '"/>')
        for i, v in enumerate(line):
            if v is None:
                continue
            body.append(f'<circle cx="{xs[i]:.1f}" cy="{ly(v):.1f}" r="3.6" fill="{ORANGE if v >= 0 else LOSS}"/>')
        lv = line[-1]
        if lv is not None:
            body.append(f'<text x="{xs[-1] - bw / 2 - 6:.1f}" y="{ly(lv) - 10:.1f}" font-size="15" font-family="{NUMFONT}" fill="{ORANGE if lv >= 0 else LOSS}" text-anchor="end" {HALO}>{_fmt(lv, line_nd)}%</text>')
    body += _xlabels(xs, labels, height - 12)
    lg = []
    if bar_name:
        lg.append(f'<rect x="{L}" y="12" width="14" height="14" fill="#B9B0A0" rx="2"/><text x="{L + 20}" y="24" font-size="15.5" fill="{INK2}">{_esc(bar_name)}</text>')
    if line and line_name:
        x0 = L + 20 + _tw(bar_name, 15.5) + 28
        lg.append(f'<line x1="{x0}" x2="{x0 + 22}" y1="19" y2="19" stroke="{ORANGE}" stroke-width="2.5"/><text x="{x0 + 28}" y="24" font-size="15.5" fill="{INK2}">{_esc(line_name)}</text>')
    return _svg(width, height, lg + body)


def price_ma(dates, close, ma=20, levels=None, width=936, height=360, events=None):
    """收盤價（墨色）＋ MA（橘虛線）＋水平參考線（情境值、成本線…，標籤自動避讓）。"""
    levels = levels or []
    L, R, T, B = 64, 150 if levels else 24, 30, 40
    pw, ph = width - L - R, height - T - B
    n = len(close)
    mav = [None] * n
    for i in range(ma - 1, n):
        mav[i] = sum(close[i - ma + 1:i + 1]) / ma
    allv = close + [l["value"] for l in levels]
    tk = _nice_ticks(min(allv), max(allv), 5)
    y = lambda v: T + ph - (v - tk[0]) / (tk[-1] - tk[0]) * ph
    xs = [L + pw * i / max(1, n - 1) for i in range(n)]
    body = []
    for t in tk:
        body.append(f'<line x1="{L}" x2="{L + pw}" y1="{y(t):.1f}" y2="{y(t):.1f}" stroke="{LINE}" stroke-width="1"/>')
        body.append(f'<text x="{L - 8}" y="{y(t) + 5:.1f}" font-size="14.5" fill="{GREY}" text-anchor="end">{_fmt(t, 0)}</text>')
    lab = _spread([(y(l["value"]), i) for i, l in enumerate(levels)], 19)
    for i, l in enumerate(levels):
        col = l.get("color", GREY)
        body.append(f'<line x1="{L}" x2="{L + pw}" y1="{y(l["value"]):.1f}" y2="{y(l["value"]):.1f}" stroke="{col}" stroke-width="1.4" stroke-dasharray="6 5"/>')
        body.append(f'<text x="{L + pw + 8}" y="{lab[i] + 5:.1f}" font-size="14.5" fill="{col if col != GREY else INK2}">{_esc(l["name"])}</text>')
    body.append('<polyline fill="none" stroke="' + INK + '" stroke-width="2" points="' + " ".join(f"{xs[i]:.1f},{y(v):.1f}" for i, v in enumerate(close)) + '"/>')
    mp = [(xs[i], y(v)) for i, v in enumerate(mav) if v is not None]
    if mp:
        body.append('<polyline fill="none" stroke="' + ORANGE + '" stroke-width="2" stroke-dasharray="7 5" points="' + " ".join(f"{a:.1f},{b:.1f}" for a, b in mp) + '"/>')
    for ev in events or []:
        if ev["date"] in dates:
            i = dates.index(ev["date"])
            body.append(f'<line x1="{xs[i]:.1f}" x2="{xs[i]:.1f}" y1="{T}" y2="{T + ph}" stroke="{ORANGE2}" stroke-width="1.2"/>')
            body.append(f'<text x="{xs[i] + 5:.1f}" y="{T + 14}" font-size="14" fill="{INK2}">{_esc(ev["name"])}</text>')
    body.append(f'<circle cx="{xs[-1]:.1f}" cy="{y(close[-1]):.1f}" r="4" fill="{INK}"/>')
    body += _xlabels(xs, dates, height - 12)
    lg = [f'<line x1="{L}" x2="{L + 22}" y1="14" y2="14" stroke="{INK}" stroke-width="2"/><text x="{L + 28}" y="19" font-size="15.5" fill="{INK2}">收盤價</text>',
          f'<line x1="{L + 100}" x2="{L + 122}" y1="14" y2="14" stroke="{ORANGE}" stroke-width="2" stroke-dasharray="7 5"/><text x="{L + 128}" y="19" font-size="15.5" fill="{INK2}">MA{ma}</text>']
    return _svg(width, height, lg + body)


def range_bars(items, price=None, unit="元", width=936, row=56, price_name="現價"):
    """區間條（football field）：每列一個方法的低–高區間，基準值標點，現價畫直線。"""
    L, R, T = 210, 40, 46
    pw = width - L - R
    vals = [v for it in items for v in (it["low"], it["high"])] + ([price] if price else [])
    tk = _nice_ticks(min(0, min(vals)), max(vals), 5)
    x = lambda v: L + (v - tk[0]) / (tk[-1] - tk[0]) * pw
    height = T + row * len(items) + 36
    body = []
    for t in tk:
        body.append(f'<line x1="{x(t):.1f}" x2="{x(t):.1f}" y1="{T - 6}" y2="{height - 30}" stroke="{LINE}" stroke-width="1"/>')
        body.append(f'<text x="{x(t):.1f}" y="{height - 10}" font-size="14.5" fill="{GREY}" text-anchor="middle">{_fmt(t, 0)}</text>')
    for i, it in enumerate(items):
        cy = T + row * i + row / 2
        neg = it["high"] < 0
        body.append(f'<text x="{L - 14}" y="{cy + 6:.1f}" font-size="16.5" font-weight="700" fill="{INK}" text-anchor="end">{_esc(it["name"])}</text>')
        body.append(f'<rect x="{x(it["low"]):.1f}" y="{cy - 11:.1f}" width="{max(2, x(it["high"]) - x(it["low"])):.1f}" height="22" rx="6" fill="{LOSS if neg else ORANGE2}" opacity="0.9"/>')
        body.append(f'<text x="{x(it["low"]) - 6:.1f}" y="{cy + 5:.1f}" font-size="14.5" font-family="{NUMFONT}" fill="{INK2}" text-anchor="end" {HALO}>{_fmt(it["low"])}</text>')
        body.append(f'<text x="{x(it["high"]) + 6:.1f}" y="{cy + 5:.1f}" font-size="14.5" font-family="{NUMFONT}" fill="{INK2}" {HALO}>{_fmt(it["high"])}</text>')
        if it.get("mid") is not None:
            body.append(f'<rect x="{x(it["mid"]) - 2:.1f}" y="{cy - 15:.1f}" width="4" height="30" fill="{INK}"/>')
    if price is not None:
        body.append(f'<line x1="{x(price):.1f}" x2="{x(price):.1f}" y1="{T - 18}" y2="{height - 30}" stroke="{ORANGE}" stroke-width="2.5"/>')
        lbl = f"{price_name} {_fmt(price)} {unit}"
        anchor = "end" if x(price) + _tw(lbl, 15.5) > width - 4 else "start"
        dx = -6 if anchor == "end" else 6
        body.append(f'<text x="{x(price) + dx:.1f}" y="{T - 22}" font-size="15.5" font-weight="700" fill="{ORANGE}" text-anchor="{anchor}" {HALO}>{_esc(lbl)}</text>')
    return _svg(width, height, body)


def hbar(labels, values, unit="", width=936, row=44, nd=0):
    """橫向正負條：正值橘、負值灰，數值標在條尾外側。"""
    L, R, T = 150, 110, 10
    pw = width - L - R
    lo, hi = min(0, min(values)), max(0, max(values))
    span = (hi - lo) or 1
    x = lambda v: L + (v - lo) / span * pw
    height = T + row * len(values) + 10
    body = [f'<line x1="{x(0):.1f}" x2="{x(0):.1f}" y1="{T - 4}" y2="{height - 4}" stroke="{INK}" stroke-width="1.5"/>']
    for i, (lb, v) in enumerate(zip(labels, values)):
        cy = T + row * i + row / 2
        x0, x1 = sorted([x(0), x(v)])
        body.append(f'<text x="{L - 14}" y="{cy + 6:.1f}" font-size="16.5" font-weight="700" fill="{INK}" text-anchor="end">{_esc(lb)}</text>')
        body.append(f'<rect x="{x0:.1f}" y="{cy - 12:.1f}" width="{max(1.5, x1 - x0):.1f}" height="24" rx="4" fill="{ORANGE if v >= 0 else LOSS}"/>')
        tx, anc = (x1 + 8, "start") if v >= 0 else (x0 - 8, "end")
        if v < 0 and x0 - 8 - _tw(_fmt(v, nd) + unit, 15.5) < L - 4:
            tx, anc = x(0) + 8, "start"
        body.append(f'<text x="{tx:.1f}" y="{cy + 6:.1f}" font-size="15.5" font-family="{NUMFONT}" fill="{ORANGE if v >= 0 else LOSS}" text-anchor="{anc}" {HALO}>{_fmt(v, nd)}{_esc(unit)}</text>')
    return _svg(width, height, body)


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    spec = json.load(open(sys.argv[1], encoding="utf-8"))
    kind = spec.pop("type")
    fn = {"bar_line": bar_line, "price_ma": price_ma, "range_bars": range_bars, "hbar": hbar}[kind]
    sys.stdout.write(fn(**spec))
    return 0


if __name__ == "__main__":
    sys.exit(main())
