# Trading calendar sources v2（工程候選契約）

狀態：**source-only engineering contract，待 root 合版及正式採用**。本文不構成投資判斷、正式政策簽核、歷史日曆改寫或 EP66 可發布證明。

## 邊界

v2 在既有 TWSE annual raw（原 bytes/SHA 不變）旁，加入一次性臨時休市來源。每個 generation 必須同時綁定：

* annual raw 的 repo-relative path、原 bytes、SHA-256，以及既有 annual parser 驗出的年度；只有 64 位 hex 不構成來源證據；
* TWSE 當次官方 PDF raw、PDF 原生抽取 UTF-8 bytes，及各自 SHA-256；
* TPEx 當次官方 detail JSON raw、由該 JSON 解出的正文 UTF-8 bytes，及各自 SHA-256；
* issuer、market、affected date、`FULL_DAY`、發布/取回時間、官方 URL、公告 ID、路徑及 byte count；
* previous generation（首代為 `null`）。

本次只接受 `TWSE_CLOSURE_PDF`（TWSE）與 `TPEX_CLOSURE_JSON`（TPEx）。URL 僅是描述資料；信任來自 bounded regular-file bytes、固定公告身分、hash、可抽取正文及雙市場一致語意。CNA、銀行、owner 敘述、HTML 假 PDF、單一市場或不可抽取資料都不能成為 witness。

## 寫入與消費

CLI 必須同時收到 repo-relative manifest path 與 expected manifest SHA。physical root、manifest、annual、raw、text、previous generation、bundle root、lock、target 與 temp 的每個祖先及末端都不得是 symlink 或逃出 root；dangling symlink 也拒絕。未知旗標、錯 hash、錯 issuer/date/scope、缺市場均在任何 mkdir、lock、temp 或 append 前拒絕，寫前在鎖內再驗來源與 generation。通過後建立 canonical JSON，其 SHA 即 generation；只以 create-only hard link寫入 `data/calendar-source-bundles/<generation>.json`，不建立 mutable `latest`。相同輸入為 inode 不變的 no-op；同 generation 不同 bytes 視為損毀。

鎖順序固定為：既有 post-close `producer.lock`（若該 producer 已持有）→既有 `.production-tick.lock`（若 caller 需要）→ calendar source directory lock →既有 per-episode mainline lock→settlement lock。caller 不得反向取得、刪除 busy lock、推測 stale owner或清 state。manifest/raw/text 與 previous generation 必須在 calendar lock 內 fresh 驗證後才能 append；consumer 亦須以 expected generation 讀取，不能掃目錄猜最新版。

## Fail closed 與相容性

annual 與已驗雙市場臨時公告衝突時，公告只形成 source exception，不合成 annual row，不產生 10/23 零報價、CASH、發行或結算。最後完整 session 必須另由同窗 `market-pack` 的 `as_of/session_dates/rows/source_evidence`、TWSE＋TPEx raw receipts、資料完整度與真 checker 證明；公告本身不能證明 10/22 pack 完整。

reader 每次依 generation 讀取時必須重新驗 annual、raw、text、descriptor 與 raw→text 關係；adapter 只接受該 reader 當次驗證的物件身分，薄物件、自算 SHA、直接或 spread 偽造都拒絕。舊 v2/v3 parser、policy raw replay、選股/評分/entry/exit 語意保持不變，且不默讀新 bundle。若既有 strategy/brief/issuance 無法明確 pin generation，必須回 `CONTRACT_AUTHORITY_REQUIRED`；不得改 expected schema、重簽 policy，或把 fixture 當正式權威。

已核的靜態日期事實可讓既有預設 API 將 `2026-10-23` 對應最後完整日 `2026-10-22`；它不是零行情推定，也不代表 source bundle 已接入 consumer。現有 CLI、typed validator、append-only generation 與 opt-in closure adapter 是 fixture 可驗的前向能力。正式排程傳參、market-pack 完整日、scanner/reveal、mainline job，以及 C03 獨佔 brief build/pin 尚須各 owner 在同版接線；完成以前整體狀態維持 partial。本輪也不宣稱已完成所有 production writer 的跨程序 fresh-pin fencing。

## v3 YearView 前向 profile

`closure-bundle/v3` 的 `TWSE_CALENDAR_YEAR_VIEW_KNOWN_EXCEPTIONS/v1` 是獨立、明確選用的年度 view；它不改寫或偽裝上述 v2 generation。其 canonical generation 包含 2026 年 scope、`source_as_of`、`EXPLICIT_KNOWN_FACTS_NOT_FUTURE_COMPLETENESS` inventory、annual ref，以及 2026-10-23 `FULL_DAY` 的 TWSE／TPEx raw、text、retrieval 與 extraction refs。兩 issuer 的 publication 都是 date-only（`at:null`）；retrieval 原字串保留微秒精度。

前向 consumer 必帶 `episode-calendar-source-binding/v1`，明列 purpose、episode、registry、實際 calendar demand range、effective v3 policy／authority refs、bound time與 source cutoff。必須滿足 caller demand ⊆ binding range ⊆ YearView scope，且全部來源可用及 binding 完成時間 ≤ cutoff ≤ decision ≤ issuance。`research-mainline-shadow-issuance-v4` 只能引用自身 binding 及相同的非空 generation；不能以 legacy annual、recording-only bundle 或 `G=null` fallback。

每一個 protected effect 都須在實際 initiation 緊鄰處重新讀取 binding、YearView 與其全部 refs。驗證不能跨越 fetch、model、browser、CLI 或其他 await；source drift 是 typed fatal error，不能轉為 optional business failure。相同 generation 是 inode 不變的 no-op，新增 generation／binding 使用同一實體 calendar bank lock與 create-only 寫入。
