# 個股／族群完整研究：Claude App skills

兩個給 Claude App（claude.ai）用的 skill，產出韭菜之聲「個股完整研究」與「族群完整研究」報告：

- `jcv-stock-report`：單一公司或兩檔對照
- `jcv-sector-report`：產業、族群、類股、供應鏈（2–5 檔平權）

## 來源

- 研究方法：`jcv-self-media` 的 `research/PLAYBOOK.md` v1.10，改寫成 `common/references/research-method.md`
- 報告形狀：同 repo 的 `stock-reports/report-workflow-system.md`，改寫成 `common/references/report-rules.md`
- 版型：2026-07-20 日月光 3711、2026-08-10 高功率電感族群兩份成品的 CSS 合併成 `common/assets/report.css`
- `common/scripts/validate_ledger.py` 直接複製自 `research/scripts/research/validate_ledger.py`（只改檔頭用法說明）

## 結構

```
common/            兩個 skill 共用
  assets/          report.css、skeleton.html、fonts/（思源黑體 variable／宋體 Heavy 子集＋Gloock，OFL）、img/（封面、logo）
  references/      研究方法、報告規則、設計系統、資料來源、文風範本
  scripts/         env_check、tw_data、dcf、charts、render、qa_report、validate_ledger
stock/SKILL.md     個股版入口
sector/SKILL.md    族群版入口
build_zips.py      組成 dist/jcv-stock-report.zip、dist/jcv-sector-report.zip
```

字型子集：Big5 常用字＋全部上市、上櫃、興櫃公司基本資料用到的字＋符號，共 6,911 字（`common/assets/fonts/charset.txt`）。要擴字時，用 fontTools `pyftsubset --text-file=charset.txt --flavor=woff2` 對 Google Fonts 的 Noto Sans TC／Noto Serif TC variable font 重新切。

## 更新流程

1. 改 `common/` 或 `*/SKILL.md`
2. `python3 build_zips.py`
3. 把兩個 zip 放到 Drive，附 sha256
4. 本人在 claude.ai → Customize → Skills 刪掉舊版、上傳新 zip（App 需開啟 Code execution and file creation；要直接抓台股資料需開網路存取）

`dist/` 不進版控。

## R20 離線檢查與 PDF 降級

- `python3 common/scripts/env_check.py --offline`：不連網、不安裝，只查既有字型、套件與 Chromium。網路一律標未測，最高 READY-WITH-GAPS；Chromium 與 WeasyPrint 都不可用時 NOT-READY。一般 env_check 也不再偷偷安裝套件／瀏覽器。
- FinMind 只經 P3 工作區的共用研究閘。獨立技能包若沒有核准的共用閘，仍可查交易所和集保，但不直連 FinMind；需要 FinMind 時請用已核准的工作區入口，或沿用有日期的原件。
- `python3 common/scripts/render.py report.html --engine weasyprint --no-install --expect-pages 2`：確定走現有 WeasyPrint；預設完全禁止 pip／Chromium 安裝（`--no-install` 是相容旗標），但 HTML 資源仍須自行保持本機相對路徑。
- 預設 `--engine auto`：Playwright 缺失或 Chromium 啟動失敗都轉 WeasyPrint；明確 `--engine chromium` 則失敗，不偷偷改引擎。
- WeasyPrint 僅 PDF，沒有瀏覽器版面量測、preview、PNG、contact 或圖片版 PDF。請求圖片成品會 exit 1 並寫 QA；PDF-only 可成功，但每頁須另開 PDF 目視檢查，不能把 error 0 當成整份報告交付完成。
- 頁數以 PDF 文字層實際頁數核驗；無文字層或錯頁數回錯。缺 pypdf 時明列未驗，指定 `--expect-pages` 則拒絕通過。
- 開發驗證：`python3 common/scripts/test_offline_render.py`。真 WeasyPrint PDF 與離線 audit 原件在 G8 交付收據，不以 mock 代真輸出；app 仍須獨立實測。

以上沿用 PR #82 `ade7dbe9` 的 renderer／診斷／zip builder，沒有另建第二套報告流程。

Python 依賴列在 ZIP 根目錄 `requirements.txt`，由 app 明確安裝；renderer 不跑任何安裝或二進位下載。先找容器現有 system google-chrome，然後才試已存在的 Playwright browser。封面新 SVG、字型重製與 logo 無損重編碼的來源／授權見 `common/assets/PROVENANCE.json`。ZIP 固定時間與檔案模式，重建不受 source mtime 影響。

為控制 App ZIP 大小，宋體依 design-system 的 Heavy 標題用途固定 wght=900；黑體保留400–900 variable。charset.txt 的原6503字 cmap不變，原先408個無字形的字元未補造；其餘字仍須看預覽，不能把charset清單當字型覆蓋證明。
