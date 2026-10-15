# EP61 Notion 同步前 Codex 非主筆核對

總判定：**PASS**（本機原件／凍結 before 快照的同步前驗證；41 項檢查全過）。

本次任務：Claude 準備，Codex 核對。只讀 EP61 原件及參照檔，僅在 `data/notion-transcript-sync/ep61/codex-verify/` 寫核對檔；未呼叫 Notion API，未 apply，未修改來源或既有乾跑檔。

## 1. PASS：canonical 對上既有 SRT 產出世代

- `ep61/ep61-逐字稿.notion.md` SHA-256：`5200a3d63dd7220d53dc27ce10476b4658defe266b493bd2debb7ac277260779`，與派工值相符。
- canonical 對 `ep61/ep61-逐字稿.md` 的全部 506 句、順序、字句及分鐘時間碼完全相同，投影零增刪改。逐一對上 `ep61/transcript-timing.json` 與依原 SRT／既有修正表獨立重算的 cues。
- **原始 SRT 是 507 cues，不宣稱原始 SRT 與 canonical 未經轉換。** 既有 builder 收斂 `06:22`／382.82 秒的連續相同句「前三個月,」1 筆，證據在 `ep61/collapsed-cues.json`。並套用既有 global 專名規則：新興→欣興 2 次、音樂達→英業達 1 次、偽創→緯創 6 次。除此之外未發現新增、刪除或變造字句；時間口徑為原 SRT start 向下取整到秒，精確 start/end 另逐項對 timing 核對。
- 收斂有原件／工具／收據支持，**不證明該重複為 ASR 幻覺，也不代替人工聽校**；這是既有生成稿的閱讀投影核對。
- heading 寫明「正式上架音檔，非錄音母帶」「ASR 初稿未聽校」；前置廣告 0–27.44 秒的 7 cues 全部標示「非主持人口播」。主持人第一 cue 精確 start 為 27.44 秒，閱讀版顯示 `[00:27]`。
- 證據：`ep61/published-audio/asr-large-v3/ep61-firstory.srt`、`ep61/ep61-逐字稿.md`、`ep61/transcript-timing.json`、`ep61/collapsed-cues.json`、`ep61/published-audio-source.json`。

## 2. PASS：Notion 閱讀版

- heading＋空行＋506 個時間碼正文行；無 ASR 疑點表、SHA、審核／驗收／同步紀錄、製作註記、刪除線或內部註解。
- heading 與 `ep60/ep60-逐字稿.notion.md` 格式相同；0 支短影音，未將候選當成已驗標記。
- 唯讀 `node tools/build-transcript-reading-projection.mjs ep61 --check` PASS；重新產生的預期內容與現存 canonical exact bytes 相符。
- 證據：`ep61/ep61-逐字稿.notion.md`、`ep60/ep60-逐字稿.notion.md`；依據 `cowork-workflow.md:158`。

## 3. PASS：before 既有內容完整保留，無額外頁尾／既有逐字稿

- exact page ID `3f241c31-5276-817d-a139-f9510510ec62`；before 標題與乾跑計畫一致。全頁為 68 個頂層 blocks，含節目描述、分隔線、標題與三段口播；第 41 個 quote 有 2 個口播子區塊，合計 70 個 blocks。
- 頁尾第 66–68 blocks 為「第三段｜持倉動作」、小買光寶科段與節目收尾，與 staged 原稿結尾相符；後方沒有額外手改註記或既有時間碼逐字稿。
- **不宣稱全頁從未手改。** 前面已有與 staged 稿不同的措辭及 quote 子區塊，全部保留，不用 staged 稿覆蓋或修復它們。本項 PASS 意味快照無待取代的逐字稿或不明追加頁尾，且既有所有修訂均被保護；無法僅從快照判定每句修改者身分。
- 68 筆前綴 entries 的 id、type、順序、payload SHA 與完整子樹 SHA 全部獨立重算相符。
- prefix snapshot 檔 SHA-256：`c10efbd619ce9b3bee9490d9552d20c9b6900bad677b54b1de4b14c093b4d0d5`。
- prefix entries SHA-256：`95e2bc57937b8df59546f4d9a5a2a8ef1274b6c34c613ea88d7123d92b454a08`。
- 依現有工具的 1999 Unicode code point 上限，獨立分割為 1 個 heading_1＋6 個 paragraph；7 blocks 重新合成與 canonical bytes 完全相同。append-only 保留 68，delete/archive 均 0。程式 HTTP 邊界只允許 GET 與 append children；apply 前 fresh-fetch 比對固定前綴，漂移即停止。
- 證據：`data/notion-transcript-sync/ep61/notion-append-before-page.json`、`notion-append-before-blocks.json`、`notion-append-before-prefix-trees.json`、`notion-append-prefix.json`、`notion-append-only-check-summary.json`；原始碼 `tools/sync-transcript-to-notion.mjs:1598`、`:1659`、`:308`。

## 4. PASS：authority／selection 同一 SRT 世代

- generation 1 的 authority 對 selection SHA／bytes 完全相符；selection 的 `ep61/ep61-逐字稿.md` SHA／bytes、provenance receipt SHA 全部實檔一致。
- receipt 所列 SRT、音檔、修正表、producer、episode input 與 outputs 的 SHA／bytes 全數相符。SRT SHA：`4de053882256c8ed0274a3bba9520924f97415b9fde82b41d3437572413c58b5`。
- selection／receipt 都為 `asr_draft`，review evidence 為 null，未冒稱人工聽校。
- 證據：`ep61/transcript-authority.json`、`ep61/transcript-selection.g1.json`、`ep61/transcript-receipt.json`。

## 下一步與驗收界線

本次核對完成，無需修稿。Claude 可接續用既有同步程式的 append-only 模式與上述固定 prefix snapshot hash 執行 apply；程式仍須以當次 live fresh-fetch 驗 prefix 未漂移，並完成寫後全文、順序、block 數及前綴讀回。**本核對不代表 Notion 已同步，不代表音檔聽校、行情數字已驗或整集發布驗收。**

明細與重跑入口：同目錄 `verification.json`、`verify.py`；執行 `python3 data/notion-transcript-sync/ep61/codex-verify/verify.py` 僅更新此核對目錄，其他檔案只讀。

核對時間：2026-10-10T11:48:46.838550+08:00；日期：2026-10-10(Sat)。
