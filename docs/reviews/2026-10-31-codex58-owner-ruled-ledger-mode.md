# Codex-58b：R075 原卡入帳模式複審修正

狀態：準備交原 Claude 複審；同一 PR #68／`codex/58-owner-ruled-ledger`，base `release/p3-drive-flow-v3` (`2931452a`)。本輪沒有正式機、Drive、Notion 或 timer 寫入。原 c697d225 的 REVIEW_READY 已被 REQUEST CHANGES 取代，不能再用舊 101/101 或舊重放驗收新版。

## 既有對應物

本輪使用 codebase-memory `jcv-podcast-tools-release-v3`，generation `2026-10-30T22:35:53Z`，查到 `lib/forecast-role-stock-codes.mjs::extractForecastRoleStockCodes`；具名 freeze／verify／scoring／preflight coverage 為 `no_recorded_issue`，新增 helper 在此 index 未收錄，已直接讀 source。沒有依圖譜宣稱搜尋完整。

| 接縫 | 既有對應物／處置 |
|---|---|
| freeze／verify | 沿既有 CLI 加明確 `--source owner-ruled-card`，verify 不再看可編輯 snapshot.source 自動選路；同時驗 `biaotai-history.json.owner_ruled_cards` 的 snapshot SHA pin。未帶旗標的舊路徑保持原樣，既有 2931452a bytes parity 測試保留。 |
| 事前契約 | 沿 ep58 `下週族群風向/shot.mjs` 的 Q2–Q4 profile mapping／typed schema，從實際 scan-roster 與既有 versioned profile snapshots 建 `forecast-contracts.json`／`frozen-calls.json`；用既有 `check-forecast-contracts.mjs` 驗同序 exact 母體與 threshold grammar。開獎只交原 `compute-verdicts.mjs` 讀該凍結契約，不再在 helper 裡按 quadrant 猜尺。 |
| 卡面文字 | parse5 讀 quadrants／ranking 區塊，保留相鄰 inline spans，實跑既有 `extractForecastRoleStockCodes`；每個代號須在 roster。q-stock 代號／象限／順序 exact；本模式沒有 comparison 名單，q-peer 必須為空。HTML 不能靠 manifest 補缺字。 |
| 官方代號 | 同 TWSE t187ap03_L／TPEx mopsfin_t187ap03_O 兩端點；直接 HTTP fetch 保存回應，或消費附 SHA 的完整已存檔 fetch receipt。普通本機 `{url,rows}` 不再接受；原 body、HTTP status、final URL 與 SHA 都重驗。 |
| 錄音判定 | EP66 沒有契約，採 EP68 r3 S12／已公開卡②逐檔 `中／失準／平手` 原樣封存；`verdict_source: recorded`、兩原件 SHA 均入 canonical。官方價格只補錄音窗數值，不重新決定 verdict。 |
| 窗口與截止 | `episode-registry.json`＋`lib/market-closure.mjs`；特例是明確 `--recording-window-ruling` 輸入，驗同集／reveal episode／offset，程式不含 `ep === 'ep66'`。 |
| 計分母體 | 沿既有 `check-scoring-population.mjs`，補 `forecast_role_policy: quadrants-v2`、`card_evidence`、四詞 `expected_strip`、`hit_rate_pct`；settle 寫入前及 verify 均跑真 gate。 |
| 寫入恢復 | temp 目錄先寫完整 intent，以一次 rename 封存，再一次 rename 發布原件資料夾；各 canonical temp→rename，history 最後更新。持久化 journal 綁原命令／輸入 SHA，同命令可重跑恢復，已有相同 bytes 冪等，不覆寫外來 bytes。snapshot/history 未閉合時 verifier 拒絕。 |

## 公開介面

```bash
# EP66：只保存已播／已公開的判定
node podcast/tools/freeze-published-calls.mjs ep66 \
  --source owner-ruled-card --owner-ruling R075 \
  --card /approved/ep66/card.html --card-sha256 <sha256> \
  --roster /approved/ep66/roster.json --official-list /approved/official-fetches.json \
  --verdict-source recorded --recorded-verdicts /approved/recorded-verdicts.json \
  --recording-window-ruling /approved/cutoff.json
node podcast/tools/verify-published-calls.mjs ep66 --source owner-ruled-card
node podcast/tools/freeze-published-calls.mjs ep66 \
  --source owner-ruled-card --settle --official-prices /approved/official-prices.json

# EP68：首交易日 09:00 Asia/Taipei 前才能凍結；現在不開獎
node podcast/tools/freeze-published-calls.mjs ep68 \
  --source owner-ruled-card --owner-ruling R075 \
  --card /approved/ep68/card.html --card-sha256 <sha256> \
  --roster /approved/ep68/roster.json --official-list /approved/official-fetches.json \
  --verdict-source contract --scan-roster /approved/scan-roster.json \
  --contract-profiles /approved/ep58/forecast-contracts.json
node podcast/tools/verify-published-calls.mjs ep68 --source owner-ruled-card
node podcast/tools/check-forecast-contracts.mjs ep68
```

`--recorded-verdicts` 格式：`{episode,reveal_episode,section,items:[{code,verdict}],recording:{file,sha256},reveal_card:{file,sha256}}`。兩原件另存 bytes；卡②須同序逐檔唯一點名且判定一致。`--recording-window-ruling`：`{ruling_id:"R075",episode:"EP66",reveal_episode:"EP68",cutoff_offset_days:-1,source:"EP68 r3 S12"}`；此 offset 是由 registry 下一週五往前一天，不寫死日期或集號。

`--official-list`：`{sources:[{market,url,fetch_receipt_base64,fetch_receipt_sha256}]}`，receipt 是完整 Moli JSON 或直接 fetch 保存的 `{status:200,final_url,body_base64,redirect_chain:[]}`；body_base64 是官方 JSON 原始 bytes。未給本旗標時實抓兩個官方端點，不用自填 rows。

PNG 除同集／同 SHA manifest 外，另需 `--reviewer-attestation`：`{episode,card_sha256,reviewer,reviewed_at,statement,forecast_role_html}`。statement 必須為 `I inspected the PNG and transcribed every forecast-role stock code and name`；轉錄 HTML 須包含 forecast role 與 q-stock 象限／名單。它是明示 reviewer 證詞，不是假稱 OCR 或 manifest 證明；本輪真原件走 HTML 路徑，沒有替真 PNG 補造審閱人。

四項 R075 waiver 仍只有 `card-qa.config`、`card_observation_week_marker`、`card_finalization_gap_marker`、`scan_week_window_validator`。沒有追加 forecast-role 或 parity 豁免。平台 `published_at` 仍 null；本人發布確認與平台獨立證明分列。

## 本輪實件與驗證原件

位於開發機 `/home/chenkuichen/app/jcv-podcast/.tmp/codex58/`：

- `58b-01` 至 `58b-10` 的 red／green logs：CLI seams 的 TDD；覆蓋 routing、卡面／PNG證詞、fetch receipts、forecast-role parity、recorded 判定、scoring gate、中斷恢復、registry ruling、typed contracts。沒有跑全套 npm test。
- `58b-real-replay-final.json`：新版 source import closure、真 EP66／EP68 原卡、原 r3 稿、兩市場原 fetch receipts 與原 registry/history 的離線重放。原件封存在 `58b-replay-final/podcast/`；程式 pin 與最終測試另見 `58b-review-packet.json`。
- EP66 HTML SHA `b5cfad2f0324945cdb6a78e9a499d30d67c920513c84a2dd8e333cac57810357`；名單 6902／1714／6139／2439／3227。卡②與 r3 原件逐檔判定保存為四中一失準，亞翔失準；沒有重算門檻。
- r3 稿 SHA `9c0d325e97014a245794bdee938ea96fcef40d650e926fc9c0cbbb67a6a59d5a`；卡②取同份 EP68 原 HTML。錄音窗由 ruling＋registry 算得 `2026-10-22(Thu)→2026-10-29(Thu)`。
- EP68 HTML SHA `be5baef1133e8e585b49bc294406260865b54e746c45be024eb937d371d9dd4b`；4979→q3-flow-out@1、6805／2355→q4-divergence-avoid@3。契約窗 `2026-11-02(Mon)–2026-11-06(Fri)`；`frozen_at` 為實際本輪時間，不倒填成發布時間。
- `58b-focused.log`、`58b-runtime-tests.log`、`58b-closure.json` 為 focused／runtime 閉包收據；測試數以最終摘要為準，不能沿舊 101/101。

EP66 的判定輸出為 EP68/scoring-population.json，已跑既有 card-first gate。EP68 是尚未發生的 EP70 開獎，現在只凍結契約、不造未來 scoring；實際 EP70 population gate 留待正常 rollover／觀察窗完成，future fixture 的 typed contract gate 另有測試。這不是 EP70 正式開獎完成。

## 交審與正式邊界

本輪只追加 #68 source commit／交原 Claude 對話複審，未自行另開 Claude。原 CI 41197511196 queued 為已用第 1/3 次，新 head 推送的 CI 另記原帳；不 cold-wake、不重送充次數，依 brief 等 2026-11-01(Sun)08:00 額度。

正式安裝／入帳必須等 Claude 再審通過，沿 Codex49 timer-only、雙 manifest pin、硬失敗回退與真 native receipts。operator 必須帶本輪新 flag／fetch receipt／recorded packet／scan-roster／profile 原件；不能再照舊 c697d225 命令重算 EP66。本地凍結不是正式機凍結，deadline 前的正式寫入仍由原 owner 在複審通過後完成。
