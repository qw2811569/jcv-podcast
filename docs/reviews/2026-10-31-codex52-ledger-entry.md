# Codex-52：裁示已記錄，EP66／EP68 入帳停止

2026-10-31(Sat) 狀態為 **STOPPED**。R075 記錄本人「直接記進開獎總帳」原話：名單入帳不等 IG 確認、晚發照計分。這次未改既有 gate、卡片或正式總帳，未補填發布時間；裁示與缺件分開記錄。

## 正式讀回

透過既有 SSH key 與已釘選的 Google Compute host alias 連正式 `jcv-dev`；native metadata 核 instance id `6713727124463636319`、project `jcv-dev-joyce-20260605`。兩端 shared-context revision 116／state SHA 一致、check PASS；未開啟 token 檔。正式讀回、命令和 exit code 見 [preflight](../../podcast/review/ledger-entry-2026-10-31/prod-preflight.json) 與 [gates](../../podcast/review/ledger-entry-2026-10-31/prod-gates.json)。

| 項目 | 本輪真實結果 |
| --- | --- |
| EP66 freeze | exit 2：`ep66/ 底下找不到族群風向卡`；正式沒有該 HTML 與四份 canonical。未安裝原件或產生 snapshot。 |
| EP66／EP68 verify | 各 exit 2：缺 `published-calls.json`，沒有 PASS。 |
| EP70 preview | exit 1：`episode registry 裡 ep70 不存在；禁止 fallback 奇偶或目錄名`。未改 registry，尚未走到 EP68 名單消費。 |
| history | EP60、66、68 週行仍缺；正式 SHA 前後同為 `df5232c78020072c11d851692735a4171ff418cbae39c091fa694d9f2ca26e14`。 |
| 正式寫入 | 0；相關 canonical 檔存在性與 SHA 前後相同。11/1 試放、feed／receive timer 未操作。 |

## 原件與阻擋原因

EP66：直接讀保留 Git 物件 `39a2f65aa3cf218d81b1e67bdba5c6662ec7abe5`，找回原 HTML 與 card-data，沒有複製工作樹。HTML SHA `b5cfad2f0324945cdb6a78e9a499d30d67c920513c84a2dd8e333cac57810357` 與原 ZIP manifest 相同；ZIP 38 張 PNG 全部驗 SHA，並目視卡③／④。名單是 Q2 `6902`、Q3 `1714,6139`、Q4 `2439,3227`；Q1 不選股。[ZIP 核驗](../../podcast/review/ledger-entry-2026-10-31/ep66-zip-verification.json)

原 card-data 釘 `ep66/selection-finalization.json` SHA `8c906752a27791bf8036f8eb59fed79b08c40251a87cc13b329e5b7e277c0838`，正式缺該檔、scan 與契約。`freeze-published-calls.mjs` 的 hybrid 權威鏈要求讀回定案檔；`lib/finalization-gap.mjs` 的逐卡特例只列 EP60。正式唯讀呼叫既有特例函式回「ep66 沒有本人授權的定案缺口」——這是**程式白名單尚未涵蓋 EP66**，不是否定本人的 R075 授權。本票沒有增加 acceptance 檔或改白名單。

EP68：r3〈下禮拜的排序〉與 `calls/editorial-order.json` 的原稿 SHA 相符；依序為現金、台光電、組裝、電源、載板。卡④與候選 `calls/published-calls.json` 則為華星光 `4979`、富世達 `6805`、敬鵬 `2355`。這是不同用途的兩份母體，不把編輯排序默認轉成卡④計分名單；依任務「錄音稿、卡面逐檔一致，不一致就 STOP」停止升格。候選仍有 selected-prefix preflight PENDING，沒有以候選封包代正式發行。[逐項對照與 SHA](../../podcast/review/ledger-entry-2026-10-31/source-comparison.json)

EP66 卡面觀察週為 2026-10-27(Tue)–2026-10-30(Fri)；本票要求按錄音的 2026-10-22(Thu)→2026-10-29(Thu) 計價。這項口徑也必須由既有契約明確接上，未擅改卡面週窗。未將原卡數字檢查的 80% 試算寫成正式勝率；本輪僅唯讀跑現有 `calls-stats`，其報表未含 EP66→EP68 新結算。

EP60：正式 scan／frozen／forecast／published 均在，history 缺行。既有 `scan_biaotai.py` 在完整成功掃描後寫週行，沒有只匯入原 scan 的 CLI；本票未重跑歷史選股、未手造 history，另列接續。

## 兩個接續選項

1. **維持現行工具**：先按已釘 SHA 找回 EP66 原定案檔、scan、契約與發行原件，沿原工具補登；把 EP68 錄音口徑與卡④名單的用途、計分母體對齊，再驗 freeze／verify。EP70 到既有正常 rollover 時補 registry 後重跑 preview。此路不增加豁免，但原件找不回就繼續保留缺口。
2. **另開有界補登 PR**：針對這兩集的原件 SHA、錄音口徑及 R075 設計明確補登入口，保存真實補登時間，區分晚發與缺事前契約，並用原 consumer 驗證；需要新增範圍授權後才實作。本票不改 gate、不回填事前凍結，也不假稱已有正式勝率。

兩案均不需要再次確認 IG 是否發布；裁示已持續適用。
