# EP66｜U30 上週五「下週誰先表態」五檔回收：內部草段

**狀態：`INTERNAL_MANUAL_DRAFT_NOT_PUBLIC_SETTLEMENT`**

這份是內部人工整理，不是正式開獎、不是公開母體確認、不是結算。它不串進 `broadcast-script.md`、`EP66-口播稿.txt`、`title-and-description.md`，也不當作 EP64 當時已公開這五檔的證據。不寫「幾中幾」「判中」「失準」。

- 本人原話（U30）：「腳本裡下週誰先表態怎麼沒有對這週的命中」。
- 親代：**EP64（2026-10-16 週五）**，不是最近的週三 EP65。依 `podcast/review/system-completion-2026-10-23/cloud/EP66-U30-prior-call-audit/audit.md`（4,810 bytes，SHA `4559205b3bb79b16f828ee013fcf51dfbabd6a8ac193acbd7b0bf33c8f601983`）與 `audit.json`（34,195 bytes，SHA `41126dca06bfe38d438aa9d7f5670cd5b05d97ed77112405887764e858b89d35`）。本檔只轉寫 audit 已核的內容，沒有新抓 IG、FinMind 或任何網路資料。
- EP64 主線埋伏格是 CASH（零檔股票），已在正式口播第二段回收。CASH 跟下列五檔不是同一個分母，CASH 不能代替五檔的責任。

## 具名缺口（三項都未解）

| 代碼 | 缺什麼 | 為什麼擋 |
|---|---|---|
| `U30_PUBLIC_MOTHER_UNVERIFIED` | EP64 當時公開卡面逐張內容／SHA 與發布版本未核。`published-calls.json` 的 `published_at=null`、URL／版本皆空；`frozen-calls.json` 仍標「FROZEN — 尚未對外發布」；EP64 口播原話是「另外三格的早版榜還沒齊，名單等今晚籌碼掃描定案，放在卡片上」；本機 PNG 四張 SHA 與 formal assets 全部不等；IG 讀取：開發機程式回 HTTP 429（取得失敗，不是未發布），Cloud 代理 CONNECT 403（請求未到 IG）。 | 無法確認聽眾當時看到的是這五檔、這個方向。不猜貼文 ID、不拿本地 PNG 當公開版、不重問本人 IG 連結。 |
| `U30_Q2_Q3_TAIEX_TOTAL_RETURN_MISSING` | Q2（台表科）、Q3（勤誠、弘塑）的判定尺是「個股還原報酬 − 加權**報酬**指數」；留存 market pack 只有加權**價格**指數。 | 不能以價格指數代替報酬指數算超額報酬。 |
| `U30_FORMAL_WINDOW_SETTLEMENT_MISSING` | EP64→EP66 的 definition-lock／reveal／正式結算不在留存包（包內 definition-lock 是 EP62→EP64）；原 call 宣告窗口 10/19–10/23，終點 10/23 遇颱風休市，合法日曆結算未由正式 producer 核定；Q4 需要正式 reveal row 的六位小數 adj_pct。 | 下表價格只是研究觀察，不是正式窗口或正式結算。 |

## 逐檔：原方向、規則、可核價格、未定結果

價格觀察：2026-10-16(Fri) 收盤 → 2026-10-22(Thu) 收盤，還原總報酬，期間無除權息事件；來源 `packet/sources/formal-native/ep66/editorial-intake-sources/preclose/sector-board.preclose.json`（audit.json 各列 json_pointer）。這個觀察窗與合約正式窗口是否一致，屬 `U30_FORMAL_WINDOW_SETTLEMENT_MISSING`。

| 個股 | 原方向（`frozen-calls.json` 行） | 原 profile 與判定尺 | 10/16→10/22 研究價格 | 現在能說的 | 未定 |
|---|---|---|---|---|---|
| 台表科 6278 | 已發動 · 追高別上（L87） | `quadrants-v2.q2-no-chase@2`：超額報酬 ≤ 0 算中；> 0 算失準；無平手帶 | 298.5 → 290.5，−2.680067% | 個股本身四日下跌 | 超額報酬需加權報酬指數（缺）；公開母體（缺）；正式窗口（缺） |
| 勤誠 8210 | 雙賣，流出要避（L105） | `quadrants-v2.q3-flow-out@1`：超額 < −2pp 中；−2～+2 平手；> +2 失準 | 834 → 764，−8.393285% | 個股本身四日下跌 | 同上三項 |
| 弘塑 3131 | 雙賣，流出要避（L123） | 同上 | 2190 → 1985，−9.360731% | 個股本身四日下跌 | 同上三項 |
| 達發 6526 | 看戲別當佈局（L141） | `quadrants-v2.q4-divergence-avoid@3`：個股還原報酬 < 5% 中；5～10%（含端點）平手；> 10% 失準 | 783 → 778，−0.638570% | 研究數值低於 5%（只是數值比較） | 公開母體（缺）；正式窗口與六位小數 reveal row（缺） |
| 至上 8112 | 看戲別當佈局（L159） | 同上 | 84.1 → 83.8，−0.356718% | 研究數值低於 5%（只是數值比較） | 同上 |

## 事件條件（另外三件，不屬五檔計分，正式口播已處理）

- 鴻海 10/20 凱基會議：MOPS 附件仍八月簡報；10/16→22 244→245，相對加權約 +2.68pp；原 10/23 checkpoint 遇休市。正式口播第二段已講。
- 穩懋 Q3 法說改登記 10/28 14:00，三條件（毛利率 ≥30%、Q4 營收季增、股價勝櫃買）結果未出；原 draft 價窗 10/23→27 與 event-register checkpoint 10/26 的歷史矛盾照留。
- 台積電站回 2550＋外資一天轉買超：外資 10/21 買超成立、台積電 10/22 收 2385 未成立，維持不升級。

## 之後要做才能公開回收

1. 取得 EP64 當時公開版本（逐張卡面＋SHA 或同版發布簽認），解除 `U30_PUBLIC_MOTHER_UNVERIFIED`。
2. 正式 producer 依原合約與合法日曆核窗口、補加權報酬指數與 Q4 reveal row，解除另外兩項。
3. 三項都解除後，才由主筆在下一個合適的週五第二段逐檔講原方向、結果與是否改判；在那之前，本檔不進口播、標題、圖卡或公開報告。
