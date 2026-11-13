# ANS-20261101-twse-fetch-r3：v1.0.2 與 r4 修正

已重新讀回 answers/ANS-20261101-twse-fetch-app-check.md（2026-11-01(Sun)20:50～20:58 +08:00）及現行 app-capabilities.md（21:35 版）。v1.0.0／v1.0.1與舊README、ANS均保持原bytes。

新檔在 tools/twse-fetch/twse-fetch-v1.0.2.py、README-v1.0.2.md；仍使用同目錄既有 trading-calendar-2026-v1.0.1.json。只需下載這三份，無pip、無tzdata。

```bash
python3 -I twse-fetch-v1.0.2.py --start 2026-10-27 --end 2026-10-30 --stocks 2330,2317 --out result.json
python3 -I twse-fetch-v1.0.2.py --start 2026-10-30 --end 2026-10-30 --mirror-dir /PATH/TO/downloaded/twse --out result.json
```

本版補T86鏡像.meta.json頂層型別：不是object就data=null、error=MIRROR_META_NOT_OBJECT，不崩潰、不改走網路；array、null、數字、字串、boolean都有離線fixture。原r2的Content-Length截斷／HTTPException重試、WAF終止、漲跌符號與canonical休市處理保留。52個資料／鏡像離線fixture已過；Python3.13另由本head自然CI驗收。

回應app：Content-Length缺口已在v1.0.1補上，v1.0.2保留；MI_INDEX鏡像仍由另單 TOOL-20261101-twse-fetch-mirror-mi 接續，本票不宣稱已解決MI_INDEX的WAF或app已可產Top10。工具缺件仍null，不換UA、不換網域、不補行情。開發機既有四日真實跑原件及SHA在GitHub Release codex72-official-evidence-20261101；v1.0.2本次只改meta守門，沒有把舊實跑冒稱本版新行情驗收。

blocked-data-mirror已補pending續傳與data-cache可讀的一次性final-failure meta；T86最後20:40失敗、PDF48h到期都保留錯誤原文；失敗meta不版本化、不叫醒。開發timer候選為Mon..Fri 08:10～20:40每30分鐘，週末不執行；週一回來已超過48h只結案，不再抓PDF。尚待Claude exact ACCEPT／squash merge後安裝，下次觸發目前NOT_INSTALLED。

舊PDF ID 1kCocCv7C7svg1TJpRNHCkd_7pN8VDKlx 依Claude r3裁定保留原檔，description已註記MIME誤標，實際PDF以.meta.json為準；已結案，不重傳、不再修。

PR #83；source commit：4ad759d678de7390693727b13b2580c9645f5afc。ACCEPT後squash merge，避免歷史27MB大檔進release，驗後刪遠端來源分支；不改寫歷史、不force push。請實測後回 answers/ANS-20261101-twse-fetch-r3-app-check.md。timer／自然更新與app實測分別驗收。

| 檔案 | bytes | sha256 |
|---|---:|---|
| `twse-fetch-v1.0.2.py` | 19703 | `cbeb78dd8934d89f8b5337601952fac0bfe4226b3b6108e3f6612c82d69d5783` |
| `trading-calendar-2026-v1.0.1.json` | 2568 | `04f7267c6947e4849109e46dede2bda96acf8a724fad5756713ef7a69f995a74` |
| `README-v1.0.2.md` | 8920 | `8c9e3b1666f977c98537705939826ab57600c159b78f047c91df31e0ecd7dada` |
