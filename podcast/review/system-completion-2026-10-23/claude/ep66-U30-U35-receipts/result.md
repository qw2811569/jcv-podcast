# EP66-U30-U35 Claude 雲端補稿收據

狀態：**GTC_CONTENT_UPDATED_U30_SOURCE_GAP_PENDING_ROOT_REVIEW**。manual candidate；formal／owner_adopted／recorded／published／system_recording_ready 全部 false。不是 I3，沒有重設 R0／R1／I2、formal attempts、usage、nonce、guard 或 state。U33 未開工（root 稿後另接）。

- exact base：`2bced0aaf63d1878036e3b07c71ec8411b79af16`（full 40 已核，HEAD＝base 起工）。
- branch：`claude/ep66-chapter-two-revision-bjrbl7`。commit SHA 見 Git（本檔在該 commit 內，不自我雜湊）。
- before pins：8 原檔＋22 required sources，30／30 bytes＋SHA 相符（`before-pin-check.txt`）。

## 改了什麼

| 檔 | 動作 |
|---|---|
| `broadcast-script.md` | 只改第二段電源那一塊（MD 51–89）：加柏林 10/21 DSX POD、14 天的兩個前提、2027 年初是目標、800VDC 輸入介面層級、台灣夥伴名單與光寶未列名邊界、過去→現在→剩餘瓶頸、生意與客戶的條件影響；三問各補一句；800V 電流重算刪成一句機制。第一段、第三段、開收尾、持倉、排序、改判點逐 byte 不動。 |
| `EP66-口播稿.txt` | 既有 formatter 從 MD 重產（byte 相同）；before formatter 對 base MD 重產 base TXT 亦 byte 相同。 |
| `candidate-review.md` | 34,201 bytes 前綴原樣（SHA `fb62e9f5…16f1`），追加第 12 節：來源分層、變更位置、U35 因果對照、U30 五檔逐筆＋三具名缺口、current 四問（綁新 MD／TXT／title／sources SHA）、機械檢查。 |
| `title-and-description.md` | 標題不動；描述加一條柏林 bullet；資料日期加 DSX 口徑；內部備查電流算例加註口播不再唸。免責留描述。 |
| `recording-guide.md` | 補稿說明、長度估計、發音四列、圖卡對照一列、U30／U34／DSX 邊界；原日曆與 formal 欠件照留。 |
| `sources.json` | 原鍵不動，追加 `ticket_EP66_U30_U35`（22 份輸入 path／bytes／SHA、兩個官方 URL、讀取層：root／Pi 已讀，Claude 本 session 未網讀；非 source-freeze）。 |
| `U30-prior-calls-internal-draft.md`（新） | `INTERNAL_MANUAL_DRAFT_NOT_PUBLIC_SETTLEMENT`；五檔原方向、規則、10/16→22 研究價格、未定；不進口播。 |
| `author-result.json`、`repair-result.json` | 未改。 |

## 檢查（cwd `podcast/`，argv／stdout／stderr／exit 在 `checks/`）

- final：cowork-style（MD＋TXT）0；lint MD 0；lint TXT 0；humanizer（MD＋TXT）0；repetition（MD）0。
- 第一個失敗保留於 `checks/iter1/`：lint MD／TXT 各 exit 1，[雙重否定] 兩項，改正文兩句後過；checker 未改。
- `checks/iter2-title/`：title humanizer exit 1（我新加的「不等於」），改字後 0。
- title cowork-style／lint 仍 exit 1，唯一 finding 為描述免責句；`checks/base-title/` 證明 base 同樣 exit 1。依 2026-09-12 裁示保留，不刪免責、不放寬 checker。
- projection：`projection/before.json`、`after.json`、`formatter.mjs`。

## U30 具名缺口（未解）

`U30_PUBLIC_MOTHER_UNVERIFIED`、`U30_Q2_Q3_TAIEX_TOTAL_RETURN_MISSING`、`U30_FORMAL_WINDOW_SETTLEMENT_MISSING`。五檔（台表科 6278、勤誠 8210、弘塑 3131、達發 6526、至上 8112）未判中／失準；Q4 兩檔研究數值低於 5% 只是數值，不宣判。

## 未跑

full CI、npm install、VM、音檔、ASR、新 API／FinMind、網路 refresh、模型或其他 agent、Notion、Artifact、發布、`check-recording-ready.mjs`、Friday checker。本票 Claude 網路呼叫 0、模型呼叫 0。

## 證據

`scope-diff.patch`（owned 檔完整 diff）、`scope-diff-stat.txt`、`status-porcelain.txt`（提交前 owned 以外 0 變動）、`result.json`（before／after 每檔 bytes／SHA）。
