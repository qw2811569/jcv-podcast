# 主持人工作桌互動預覽：原生 Artifact 發布報告

日期：2026-10-10(Sat) 00:09 台北。執行者：Claude Opus 5.5，互動式 Claude Code 2.1.295（真 TTY `pts/4`，不是 `--print`），host `jcv-code-dev`，physical cwd `/home/chenkuichen/app/jcv-podcast`，共用頁 `check` = PASS rev 5。

## 結論

- 已發布：**https://claude.ai/artifact/88573xh9ugy9PDRmTT1R7A**
- 標題「韭菜之聲｜主持人工作桌・互動預覽」，Version 1（version id `1791562115-bbbd`），平台回 `owned by you, private`。
- 讀回的頁面裡，原檔 29,113 bytes 原封不動出現 1 次，SHA-256 與原檔相同。平台在前後各加一段外框，所以整份檔案不是 byte-identical，但原檔內容沒被改。
- 沒驗：本人在瀏覽器裡看到的畫面、實際點擊。本 session 沒有 render／截圖工具。

## 1. 成功路線

| 步驟 | 呼叫 | 結果 |
| --- | --- | --- |
| 工具面 | 原生 `Artifact` 工具直接可用；`ToolSearch select:ArtifactCheck` | `Artifact` 有 list／quickstart／publish／read；`ArtifactCheck` 不存在 |
| 查重 | `Artifact list scope=mine limit=200`、`scope=all limit=200` | 兩次都是 40 件、全部 `(mine)`、沒有翻頁提示、同名 0 件 |
| 範本 | `Artifact quickstart intent=other design_systems=false` | 唯讀；沒有適用範本，走一般頁面 |
| 發布 | `Artifact publish file_path=preview.html title=… icon=microphone description=… label=介面預覽首版`，不帶 `capabilities` | `Published … at https://claude.ai/artifact/88573xh9ugy9PDRmTT1R7A (Version 1, version id 1791562115-bbbd)` |
| 讀 metadata | `Artifact read url=…` | `owned by you, private`；`no contract pin · no runtime capabilities declared` |
| 讀頁面檔 | `Artifact read url=… path=index.html out_dir=native-html-readback` | 29,483 bytes，sha256 `5a54268b…68ef0` |

發布前原檔 SHA-256 重驗 = `74509480a723c3c9466c003132ed34b4c9f59571c3f4a2571364376761390fd5`，29,113 bytes；發布後再驗一次，沒變。

## 2. 同名查重

- 完全同名：0 件。
- 排除的相似作品：「韭菜之聲｜主持人工作桌・介面預覽與使用說明」（`AXvyPJNY…`，那是 Docs 說明頁，標題不同，沒碰）；週三、課程作品標題都不同，沒碰。
- 限制：工具註明「其他組織分享來的作品不會列出」。這不影響本人自己擁有的作品查重。

## 3. 私密與讀回

- 私密：metadata 標頭原文「owned by you, private」。標頭裡提到的分享選項（anyone with the link、email 邀請）只是在描述 Share 選單**可以**開什麼，本輪沒開，工具也沒有分享權限。
- 頁面檔比對（`native-html-readback/body-compare.json`）：
  - 原檔完整 bytes 在讀回檔中出現 **1** 次。
  - 前綴 355 bytes：平台自己的 `<!doctype html><html><head>`＋charset／viewport meta＋一段基本樣式＋`<body>`。
  - 後綴 15 bytes：`\n</body></html>`。
  - 前綴＋原檔＋後綴 = 讀回檔（逐 byte 相符）；中間那段 SHA-256 = 原檔 SHA-256。
  - 平台轉換：原檔自己也有 `<!doctype>`／`<html>`／`<head>`，所以送出去的頁面有兩個 doctype。瀏覽器會忽略內層那個，`<title>` 照樣被讀到（gallery 標題就是它）。這是外框造成的結構差異，不是內容被改。
- 內容檢查（讀回檔）：`<title>` 正確；四個頁籤 今日製作／錄後與逐字稿／我怎麼使用／任務與分工 與四個對應區塊都在；四個情境選項 ask／review／ready／blocked；DEMO 警語橫幅、「互動預覽 · 未連正式系統」標籤、示範交易表單警語、reset 按鈕都在；沒有外部 `http(s)` 資源，script 沒有 `fetch`／XHR／WebSocket。

## 4. 沒驗的範圍

- **本人瀏覽器裡的實際畫面**：沒驗。本 session 沒有 `ArtifactCheck` 或截圖工具，也沒有登入 claude.ai 的瀏覽器；不能宣稱「畫面正常」。
- **原生點擊**：沒驗。四頁籤切換、情境切換、示範表單、reset 都沒在 claude.ai 的 viewer 裡點過。
- 同目錄的 `preview-test-result.json`、`*.png` 是**本機檔案**的離線 Playwright 結果，不是平台上的這個作品，不能當成原生測試。
- 平台 viewer 的沙箱限制（例如不跑 `alert()`）對這頁沒影響：頁面用的是 `<dialog>.showModal()` 和自己的 toast，沒有用 alert／confirm／prompt。但 `<dialog>` 在 viewer 裡會不會正常跳出，要實際點才知道。
- 手機寬度、深色模式：原檔只有淺色版（body 有明確背景色，外框也設 `color-scheme:light`），所以預期深色模式下仍顯示淺色，但這是讀碼推論、沒實看；手機版版面也沒實看。

## 5. 沒做的事

- 沒改 `preview.html`、Docs 說明頁（`4d33d293-…`）、週三／課程作品、SPEC、EP、runtime、locks、registry、Notion、排程、GCP、正式 VM。
- 沒操作分享、沒帶 `capabilities`、沒讀或搬 credentials、沒再派模型、沒建 server。
- 寫入的只有本目錄的 `native-html-receipt.json`、`native-html-readback/`（`index.html`、`metadata-read.txt`、`body-compare.json`）、`native-status.json` 的 `status`／`artifact_*`／`sharing_readback`／`body_readback`／`render_readback` 欄位、本報告。`native_doc`、`claude_takeover` 等歷史欄位原樣保留。

## 6. 之後要更新這個作品

- 同一個 Claude Code 對話：用同一個 `file_path` 再 publish，網址不變。
- 別的對話：先 `Artifact read url=https://claude.ai/artifact/88573xh9ugy9PDRmTT1R7A`，再帶 `url` publish。**不要不帶 `url` 發布**，那會另開一個同名作品。
