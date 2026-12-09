#!/usr/bin/env python3
"""開工前檢查執行環境：能不能排版、字型在不在、資料網站連不連得到。

用法：python3 env_check.py
最後一行印 READY / READY-WITH-GAPS / NOT-READY，並列出要本人在 App 設定裡開的東西。
"""
from __future__ import annotations

import argparse
import importlib
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
from market_transport import finmind_opener, is_finmind, open_official

HOSTS = [
    ("FinMind（股價、財報、法人、融資）", "https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockInfo&data_id=2330"),
    ("證交所 open data", "https://openapi.twse.com.tw/v1/exchangeReport/BWIBBU_ALL"),
    ("櫃買中心 open data", "https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O"),
    ("集保 open data", "https://opendata.tdcc.com.tw/getOD.ashx?id=1-5"),
    ("公開資訊觀測站", "https://mopsov.twse.com.tw/mops/web/index"),
]


def probe(url):
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "JCV-Research-Skill/1.0"}, method="GET")
        opener = finmind_opener() if is_finmind(url) else open_official
        with opener(req, timeout=12) as r:
            r.read(256)
            return True, str(r.status)
    except Exception as e:  # noqa: BLE001
        return False, str(e).splitlines()[0][:90]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true", help="不連網、不安裝，只檢查本機能力")
    a = ap.parse_args(argv)
    gaps, fatal = [], []
    print(f"python {sys.version.split()[0]}")
    for f in ["NotoSansTC-jcv.woff2", "NotoSerifTC-jcv.woff2", "Gloock.ttf"]:
        ok = (ROOT / "assets" / "fonts" / f).exists()
        print(f"字型 {f}: {'OK' if ok else '缺'}")
        if not ok:
            fatal.append(f"skill 內字型 {f} 不見了，請重新上傳 skill")
    try:
        importlib.import_module("PIL")
        print("Pillow: OK")
    except ImportError:
        gaps.append("沒有 Pillow：縮圖總覽與圖片版 PDF 不能做（pip install Pillow）")
    import render
    have_pw = render.import_playwright()
    print(f"python playwright: {'OK' if have_pw else '無'}")
    engine = None
    if have_pw:
        from playwright.sync_api import sync_playwright
        try:
            with sync_playwright() as p:
                b, engine = render.launch(p)
                b.close()
            print(f"Chromium: OK（{engine}）")
        except Exception as e:  # noqa: BLE001
            print(f"Chromium: 失敗 {str(e)[:120]}")
    if not engine:
        try:
            importlib.import_module("weasyprint")
            print("WeasyPrint: OK（未驗實際 PDF 輸出）")
        except Exception as exc:
            fatal.append(f"Chromium 與 WeasyPrint 都不可用：{type(exc).__name__}；目前無 PDF 輸出引擎")
        gaps.append("沒有可用的 Chromium：render.py 會改用 WeasyPrint 降級輸出（版面量測關閉），只支援 PDF、沒有 PNG／preview；交付前要逐頁眼看 PDF")
    node = shutil.which("node")
    print(f"node: {subprocess.run([node, '-v'], capture_output=True, text=True).stdout.strip() if node else '無'}")
    net_ok = 0
    if a.offline:
        gaps.append("離線檢查：網路未測，不能視為資料來源可用")
        print("網路: SKIPPED（--offline；未發請求）")
    for name, url in ([] if a.offline else HOSTS):
        ok, msg = probe(url)
        net_ok += ok
        if not ok and "FINMIND_MAINTENANCE" in msg:
            print(f"網路 {name}: 維護中（未送出請求）")
            gaps.append("FinMind 維護中；本輪未測 FinMind。")
        else:
            print(f"網路 {name}: {'OK' if ok else '連不到'}（{msg}）")
    if not a.offline and net_ok < 3:
        gaps.append("程式執行環境連不到台股資料網站。請本人到 Claude App「設定 → 功能（Capabilities）→ 程式執行與檔案建立」"
                    "開啟網路存取，允許網域至少加入：api.finmindtrade.com、openapi.twse.com.tw、www.tpex.org.tw、"
                    "opendata.tdcc.com.tw、mopsov.twse.com.tw（或選全部網域）。沒開的話只能靠網頁搜尋取數，"
                    "數字層級降為〔單源／媒體〕，報告要標 ACCEPTED-PARTIAL。")
    status = "NOT-READY" if fatal else ("READY-WITH-GAPS" if gaps else "READY")
    for x in fatal + gaps:
        print("・" + x)
    print(status)
    return 0 if status != "NOT-READY" else 1


if __name__ == "__main__":
    sys.exit(main())
