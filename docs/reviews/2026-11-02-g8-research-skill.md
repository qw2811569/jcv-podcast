# G8／PR #92：R20 開發機驗證與 O04 邊界

原件：PR #84 R20／O04；PR #82 head `ade7dbe9bbe470c56c7be2573acacab2b2c2687d`。本票從最新 release 開支，沿用 #82 的整個 `podcast/skills/research-reports/`（release 原先尚無），修原 renderer、診斷、兩份入口、packaging與資產，沒有第二套流程。#82 原作者的研究方法內容與其他計算腳本保持原 bytes，資產與包裝依下方 Claude round1 修正；本票不代替研究方法與外部數字的審查。

## 既有對應物與發現

- `common/scripts/env_check.py`：原檢查會間接安裝 Playwright／Chromium、沒有離線開關，且無 Chromium 時未核 WeasyPrint。現 `--offline` 不探網、不安裝；一般診斷也不安裝，缺兩種引擎回 NOT-READY。
- `common/scripts/render.py`：原本只有 Playwright 匯入失敗才進 WeasyPrint，Chromium 啟動失敗直接拋出。現 auto 捕捉啟動失敗進既有 `render_weasy`；可指定引擎與禁止安裝。
- 同一 renderer 原 fallback 不量測版面、不產圖片，卻仍提示看 preview、忽略 `--expect-pages`。現明列 PDF-only；請求 PNG／contact／圖片版 PDF 但沒產出會失敗，頁數與文字層另外驗。
- 共用 `build_zips.py`、字型／CSS、文字 QA 沿用；正反例接原 `podcast-ci`，不加 CI runner 或變更資源。
- codebase-memory 的 release/tools 索引 generation 2026-10-30，coverage 對三個目標路徑為 missing；已回讀 exact Git source，不拿舊 graph 作完備性證據。

## 可重跑驗證

`python3 podcast/skills/research-reports/common/scripts/test_offline_render.py`：19 個 renderer／診斷測試（含真 WeasyPrint 圖片框尺寸；無 native 依賴的 CI 會明確 skip 該項）＋1個ZIP重建測試，包括沒有套件／引擎／字型、已有 Chromium、啟動失敗 fallback、PDF 頁數／空白文字／模型殘留／圖片缺件。這些 unit fixture 不冒充真引擎。

本輪真引擎收據在原開發工作樹 `.tmp/lanes-20261102/g8-research-skill/`：

- `env-offline.log`／`env-audit.json`：現有 Chromium，READY-WITH-GAPS，網路未測；audit 拒 socket 及未准 subprocess，無安裝。
- `pdf/report.html`、`pdf/exports/report.pdf`、`pdf/exports/render-qa.json`、`pdf/native-readback.json`／`pdf/page-{1,2}.png`：現有 WeasyPrint 真輸出 2 頁、中文字可抽取，尺寸 810×1145.25 pt（1080×1527 CSS px），逐頁目視正常。簡單排版 smoke 不證明所有研究圖表／複雜模板均相容；沒有自動 layout QA。
- `chromium.log`／`chromium-audit.json`／`chromium/`：同 renderer 真 Chromium 正常路徑與 PNG／contact。
- `r1-*`／`r2-*`：audit 最初誤拒系統函式庫查找的負件；准許本機 ldconfig／gcc／ld 後重驗，不是忽略網路錯誤。`chromium-r1*` 保留 fixture 沒用到 Gloock 而字型 gate 拒絕的真負件，後改 fixture 實際使用 Gloock，沒弱化 gate。
- `packages/`：沿原 builder 產兩個候選 ZIP；尚未發布、未安裝。不覆蓋 #82 已交的舊包。

## app 與 O04

Drive 能力表 2026-11-02(Mon) 03:15 已證一般 Chrome／Playwright，但未證研究 skill 離線與 WeasyPrint。本票各交一張 `REQ-20261102-research-skill-{offline-env,pdf-fallback}.md`，寫結果、不貼執行程式，交後 WAKE_APP。app 實測／人工安裝／手機收到不由開發測試代證。

O04 僅在 `ANS-20261102-research-skill-install.md` 交安裝步驟；本人手動上傳不代做。正式機、Notion、IG 零操作；prod_deploy_needed=no。等原 Claude 對 exact SHA ACCEPT 才 merge commit 合 release；不把本文件或本機綠當覆核簽字。

## Claude round 1 CHANGES 的修正

預設 renderer 完全移除 pip／playwright install 呼叫，使用現有 system Chrome，Python 依賴改列 requirements.txt；env_check 對 WeasyPrint 任意 Exception 都 fail closed。zip 固定 ZipInfo 時間與屬性；兩份中文字型依 charset.txt 重新 subset，保全 cmap，黑體保留400–900 variable、宋體依設計Heavy用途固定900；logo 僅 lossless 重編碼、逐 pixel 相同。無來源可核的舊 JPEG 不隨包，新封面為本票直接繪製幾何 SVG（CC0-1.0，非外部攝影），來源與重製收據見 assets/PROVENANCE.json。G10 已完成後，G8 依原Claude明令在其 mapping MD／JSON 追加 #82 被 #92 取代的 R20 followup，原分類／差異數保留，不再 merge #82。新版封面資產／預設路徑須重跑真引擎及 ZIP 重建比對；r1 原件保留。

R2 真新資產驗證另見 `r2/`：不帶 no-install 的預設入口、WeasyPrint、Chromium PDF／PNG／contact 與真 launch 故障注入全部實跑。`r2-image-overflow/` 留下 PDF 頁數／抽字雖過但 WeasyPrint 忽略 HTML 圖片寬高而裁圖的負件；已啟用 presentational_hints，真 PDF image bbox 驗 40 CSS px＝30 pt，兩頁重看，沒有把機械綠當視覺綠。兩包約3.57MB，同份source重建SHA相同。

app 回單已讀回（`ANS-20261102-research-skill-{offline-env,pdf-fallback}-r2.md`）：兩支 script SHA 精確等於 PR82 原件，獨立重現舊版 installer／fallback 缺陷，並不等於新版 app 驗收；排程 session 掛載舊版也不代本人手動安裝／採用。其 PDF 僅提供 SHA、沒有 raw，保留為缺原件，另以單一能力單請回既有 PDF 或如實報遺失，禁止重建冒充原件。回單另指出診斷的 Mozilla UA；已改成明示 JCV-Research-Skill 的 client identity，遵守 dev-channel 不偽裝瀏覽器／不繞 WAF。此修改不發外部探測，新增離線 mock 正反例；原 app 回單與 source hash comparison 留本票 r2 原件。
