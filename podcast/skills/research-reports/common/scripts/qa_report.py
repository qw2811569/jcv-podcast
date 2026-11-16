#!/usr/bin/env python3
"""報告文字面的機械檢查（不需要瀏覽器）。

用法：
  python3 qa_report.py report.html            # 檢查 HTML 成品
  python3 qa_report.py research.md notes.md   # 檢查底稿裡的日期與殘留標記

檢查項目（error＝必須修完才能交付；warn＝要人看過並在交付說明交代）：
  - 殘留的 {{…}} 佔位符、Markdown 記號（**粗體**、[連結](…)、# 標題）
  - 模型／審查流程字樣（Codex、Claude、LLM、對抗審查…；「第三方」不算）
  - 完整日期沒寫星期，或星期寫錯（程式算，不靠眼睛）
  - 每頁頁尾缺免責、表格沒有 colgroup、圖片檔不存在、引用外部網址資源
  - 分級卡的小市值防火牆（市值 < 門檻：不得給 A，且必須有 .firewall 警語）
  - 用戶點名的禁句；高風險措辭（保證、穩賺、目標價…）列 warn
"""
from __future__ import annotations

import html as htmllib
import json
import re
import sys
from datetime import date
from pathlib import Path

WEEKDAYS = "一二三四五六日"
SMALLCAP_YI = 50.0  # 億元；report-workflow-system §4 小市值防火牆

DATE_RE = re.compile(
    r"(?<![\d])(20\d{2})[-–/.](\d{1,2})[-–/.](\d{1,2})(?![\d])"
    r"(?P<wd>\s*[（(](?:星期|週|周)?(?P<w>[一二三四五六日天])[)）])?"
)
LLM_RE = re.compile(
    r"Codex|Qwen|GLM|\bLLM\b|Claude|ChatGPT|\bGPT-?\d|Gemini|Anthropic|OpenAI|"
    r"(?<!第)三方(?:審|對抗|簽)|雙簽|sign-?off|對抗審查|reviewer|審查模型|模型審查|AI ?生成",
    re.I,
)
MD_RE = re.compile(r"\*\*[^*\n]{1,80}\*\*|\]\((?:https?://|#)|(?m:^\s{0,3}#{1,6}\s)|`[^`\n]+`")
PLACEHOLDER_RE = re.compile(r"\{\{[^}]*\}\}|〔待填|TODO|TBD|XXX")
BANNED = ["先講結論", "四種賭法", "讓我們", "總而言之", "值得注意的是", "不難發現"]
RISKY = ["保證", "穩賺", "必漲", "必跌", "目標價", "買進", "賣出", "抄底", "無腦", "穩了"]


def _strip_tags(s: str) -> str:
    s = re.sub(r"<(script|style)\b.*?</\1>", " ", s, flags=re.S | re.I)
    s = re.sub(r"<!--.*?-->", " ", s, flags=re.S)
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.I)
    s = re.sub(r"</(p|div|h\d|li|tr|td|th|section)>", "\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    return htmllib.unescape(s)


def _in_identifier(text: str, start: int, end: int) -> bool:
    """report_id、檔名、網址裡的日期不算敘事日期。"""
    if end < len(text) and re.match(r"[-_][A-Za-z0-9]", text[end:end + 2]):
        return True
    if end < len(text) and re.match(r"\.(md|json|jsonl|html|pdf|png|jpg|csv|xlsx)\b", text[end:end + 6]):
        return True
    if start > 0 and text[start - 1] in "-_/":
        return True
    for m in re.finditer(r"https?://\S+", text[max(0, start - 300):end + 5]):
        s0 = max(0, start - 300) + m.start()
        if s0 <= start and s0 + len(m.group(0)) >= end:
            return True
    return False


def check_dates(text: str, where: str):
    errors = []
    for m in DATE_RE.finditer(text):
        if _in_identifier(text, m.start(), m.end()):
            continue
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        try:
            real = date(y, mo, d)
        except ValueError:
            errors.append(f"{where}：不存在的日期 {m.group(0)}")
            continue
        want = WEEKDAYS[real.weekday()]
        got = m.group("w")
        ctx = text[max(0, m.start() - 12):m.end() + 4].replace("\n", " ")
        if not got:
            errors.append(f"{where}：日期缺星期 {m.group(0).strip()} → 應為 {real.isoformat()}（星期{want}）｜…{ctx}…")
        elif (got if got != "天" else "日") != want:
            errors.append(f"{where}：星期寫錯 {m.group(0).strip()} → 實際是星期{want}")
    return errors


def lint_text(text: str, where: str):
    errors, warns = [], []
    for m in PLACEHOLDER_RE.finditer(text):
        errors.append(f"{where}：殘留佔位符 {m.group(0)[:40]}")
    for m in MD_RE.finditer(text):
        errors.append(f"{where}：Markdown 記號外漏 {m.group(0)[:40]}")
    for m in LLM_RE.finditer(text):
        ctx = text[max(0, m.start() - 10):m.end() + 10].replace("\n", " ")
        errors.append(f"{where}：模型／審查流程字樣「{m.group(0)}」｜…{ctx}…")
    errors += check_dates(text, where)
    for w in BANNED:
        if w in text:
            errors.append(f"{where}：禁句「{w}」")
    for w in RISKY:
        n = text.count(w)
        if n:
            warns.append(f"{where}：高風險措辭「{w}」×{n}（確認不是在喊單；否定或引述用法可保留）")
    return errors, warns


def _pages(src: str):
    """以 <section class="page …"> 切頁。"""
    parts = re.split(r"(?=<section\b[^>]*class=\"[^\"]*\bpage\b)", src)
    return [p for p in parts if re.match(r"<section\b[^>]*class=\"[^\"]*\bpage\b", p)]


def lint_html(path: Path, smallcap: float = SMALLCAP_YI):
    src = path.read_text(encoding="utf-8")
    errors, warns = [], []
    body = re.sub(r"<!--.*?-->", "", src, flags=re.S)
    pages = _pages(body)
    if not pages:
        errors.append("找不到 <section class=\"page\">；版面必須一頁一個 section")
    for i, pg in enumerate(pages, 1):
        where = f"第 {i} 頁"
        cls = re.match(r"<section\b[^>]*class=\"([^\"]*)\"", pg).group(1).split()
        text = _strip_tags(pg)
        e, w = lint_text(text, where)
        errors += e
        warns += w
        special = "cover" in cls or "back" in cls
        if "投資建議" not in text:
            errors.append(f"{where}：缺免責字樣（頁尾或封面須有「不構成投資建議／非投資建議」）")
        if not special:
            if 'class="foot"' not in pg:
                errors.append(f"{where}：缺頁尾 .foot")
            if 'class="sechead"' not in pg:
                warns.append(f"{where}：缺 §N 節頭 .sechead")
            n_dash = text.count("——")
            if n_dash > 3:
                warns.append(f"{where}：破折號 {n_dash} 次，偏多")
            n_notis = len(re.findall(r"不是[^，。；\n]{1,30}[，,]?\s*(?:而)?是", text))
            if n_notis > 2:
                warns.append(f"{where}：「不是…是…」句式 {n_notis} 次，超過 2 次")
        for t in re.findall(r"<table\b[^>]*>.*?</table>", pg, flags=re.S):
            if "<colgroup" not in t:
                errors.append(f"{where}：表格沒有 <colgroup>（必須 table-layout:fixed＋colgroup）")
        for g in re.finditer(r"<div\b[^>]*class=\"[^\"]*\bgradecard\b[^\"]*\"[^>]*>", pg):
            tag = g.group(0)
            mc = re.search(r"data-mcap=\"([\d.,]+)\"", tag)
            gr = re.search(r"data-grade=\"([A-D][+−-]?)\"", tag)
            code = re.search(r"data-code=\"([^\"]+)\"", tag)
            label = code.group(1) if code else "?"
            if not mc or not gr:
                errors.append(f"{where}：分級卡 {label} 缺 data-mcap 或 data-grade，防火牆無法檢查")
                continue
            mcap = float(mc.group(1).replace(",", ""))
            seg_end = pg.find('class="gradecard', g.end())
            seg = pg[g.end(): seg_end if seg_end > 0 else len(pg)]
            if mcap < smallcap:
                if gr.group(1).startswith("A"):
                    errors.append(f"{where}：{label} 市值 {mcap:g} 億元 < {smallcap:g} 億元，不得給 A 級")
                if 'class="firewall"' not in seg:
                    errors.append(f"{where}：{label} 市值 {mcap:g} 億元 < {smallcap:g} 億元，缺 .firewall 流動性／籌碼集中度警語")
    # 頁題同構：所有頁題用同一個句型
    titles = [_strip_tags(t).strip() for t in re.findall(r"<h1\b[^>]*class=\"[^\"]*pagetitle[^\"]*\"[^>]*>(.*?)</h1>", body, flags=re.S)]
    if len(titles) >= 4:
        shapes = {re.sub(r"[^，。、？！：；]", "", t) for t in titles}
        if len(shapes) == 1:
            warns.append(f"頁題同構：{len(titles)} 個頁題都是「{shapes.pop() or '無標點'}」句型，換幾種寫法")
    base = path.parent
    for ref in re.findall(r"(?:src|href)=\"([^\"]+)\"", body) + re.findall(r"url\(['\"]?([^'\")]+)", body):
        if ref.startswith("data:") or ref.startswith("#"):
            continue
        if re.match(r"https?://", ref):
            warns.append(f"引用外部資源 {ref[:60]}（離線渲染可能缺圖，改放進 assets/）")
            continue
        if not (base / ref).exists():
            errors.append(f"找不到檔案 {ref}（相對於 {base}）")
    return errors, warns


def main(argv):
    if not argv:
        print(__doc__)
        return 2
    all_e, all_w = [], []
    for a in argv:
        p = Path(a)
        if p.suffix.lower() in (".html", ".htm"):
            e, w = lint_html(p)
        else:
            text = p.read_text(encoding="utf-8")
            e = check_dates(text, p.name)
            w = []
        all_e += e
        all_w += w
    print(json.dumps({"errors": all_e, "warnings": all_w}, ensure_ascii=False, indent=1))
    print(f"\nQA：error {len(all_e)}、warn {len(all_w)}", file=sys.stderr)
    return 1 if all_e else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
