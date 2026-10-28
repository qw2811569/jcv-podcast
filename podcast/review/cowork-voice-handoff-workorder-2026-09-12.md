# 工單：把口吻校準接進排程流程（B＋C）

**開單**：Cowork，2026-09-12(Sat)　**執行**：Codex／Claude Code
**期限**：2026-09-16(Wed) 16:33 之前（正式排程 `trig_01MdbaS6jd2FfFLD9NXCPvp5` 下次啟動）
**本人裁示**：B＋C 一起做。

---

## 為什麼要開這張單

線上排程任務的 current prompt（唯讀讀回，非文件轉述）指定的入口只有：

> 「固定入口為該資料夾 current 的 `cowork-workflow.md` 與 `editorial-method.md`；先完整讀兩檔」
> 「原料只從同集已驗 brief 讀」
> 「讀前集 review 與既有錯誤帳」

`persist_session: false`，每次全新 session、無任何對話記憶。實查結果：

| 入口 | 提及口吻校準產物 |
|---|---|
| `cowork-workflow.md` | 0 次 |
| `editorial-method.md` | 0 次 |
| `voice-profile-奎叔.md`（brief 已綁） | 0 次 |
| `audience-and-tone.md`（brief 已綁） | 0 次 |
| `build-cowork-brief.mjs` 綁的 `review/` 路徑 | 只有 `error-ledger.jsonl` |

`voice-profile-奎叔.md` mtime 2026-09-10 16:41，查不到「拒唸／一字定調／歸母淨利反推／回看上一集／口吻層／詞庫」任一關鍵詞。

**結論：2026-09-16 16:33 的新 session 會用與 EP54 完全相同的資訊寫 EP55。** 2026-09-11 的 31 項口吻裁決、v2 詞庫與回看流程全部不在它的可達範圍內。

另外請一併修正：`cowork-workflow.md` 現行文字寫「Cowork 承接…**本人在原對話選定的口吻**」。新 session 沒有「原對話」，該句目前指向不存在的載體，必須改成指向落檔路徑。

---

## Cowork 已完成（不需 Code 動手）

已升格到專案根層，皆為**新檔，未覆蓋任何既有檔**：

| 路徑 | bytes | SHA-256（前 16） |
|---|---|---|
| `voice-lexicon-奎叔.md` | 6287 | `7151ccd7d79cbc1a` |
| `pre-write-transcript-review.md` | 5068 | `8e0832b142553c64` |
| `tools/script-vs-delivery.py` | 4064 | `862f95df81fddc01` |
| `tools/voice-edit-verify.py` | 2928 | `314ad3a48b57fda6` |
| `tools/voice-lexicon-attribution.py` | 2257 | `ee8494eb1e69332a` |

三支工具已從專案根層實跑通過。`review/ep53-full-replay-20260910/` 下的同名檔已標記為歷史副本。

---

## B · 請 Code 執行

**B1 — `build-cowork-brief.mjs` 綁定新增兩份**

照 2026-09-12 剛加那七份規範的同一做法（path／SHA／bytes 驗證，缺檔或內容變動判紅），research 與 writing 兩階段、wed 與 fri 兩型皆綁：

- `voice-lexicon-奎叔.md`
- `pre-write-transcript-review.md`

**B2 — `cowork-workflow.md` 修正指向**

現行段落（2026-09-11(Fri) 那段）寫「Cowork 承接已確認主題與本人在原對話選定的口吻」。建議改為：

> 口吻結論已落檔：詞庫見 `voice-lexicon-奎叔.md`，寫稿前的比對程序見 `pre-write-transcript-review.md`，完整裁決與證據見 `review/ep53-full-replay-20260910/review.md` §13.13、§13.18。**新 session 沒有先前對話，一律以這些檔為準，不得宣稱「依原對話口吻」。**

並把兩份加入該節的每階段讀序。

---

## C · 請 Code 執行

**C1 — 寫稿前的固定動作（加進 Cowork 步驟，排在寫稿之前）**

> 寫稿前先跑 `python3 tools/script-vs-delivery.py <最近一集有逐字稿的集號>`。
> 把四項輸出（開場是生活還是進盤／他跳過的段落／**他自己加的段落**／數字對不上的）摘要三到五行寫進本集 `cowork/review.md`，並依第一項決定本集開場寫法。
> **注意**：錄音日當天上一集逐字稿通常尚未產出，規則是用最近一集「已經有逐字稿」的，不是機械地集號減一；實際比對哪一集要寫進 review。
> 缺檔只記缺件，**不阻擋寫稿**。

**C2 — 只改口吻的修訂一律先驗**

> 任何「只改口吻、不動事實」的修訂，交付前跑 `python3 tools/voice-edit-verify.py <原稿> <修訂稿>`。
> 四項硬檢查（阿拉伯數字集合／中文數字集合／標題結構／event marker）任一不符即不得交付。

**C3 — 兩支工具的維護歸屬**

`tools/` 下三支 Python 由 Cowork 開發，請 Code 接管維護與測試（比照既有 `tools/*.test.mjs` 的做法決定是否補測）。

---

## D · 同批請一併處理的兩件事

**D1 — `check-cowork-style.mjs` 禁詞表兩處誤判**

以 15 組成對集（同集 `draft.md` 與逐字稿一起看）實測：

| 詞 | 稿錄皆有 | 稿無錄有（自發） | 稿有錄無（拒唸） | 結論 |
|---|---|---|---|---|
| 先講清楚 | 1 | **0** | 2 | 列 error **正確**，本人親自確認不喜歡 |
| 醜話講在前面 | 0 | **0** | 2 | 列 error **正確** |
| 一句話版本 | 0 | **0** | 1 | 列 error **正確** |
| **老實說** | 0 | **2**（EP31、EP42） | 1 | **誤判，請移出 error** |
| **坦白講** | 0 | **1**（EP36） | 0 | **誤判，請移出 error** |

建議新增禁詞（資料證明，非推測）：`各位好`（稿 13 集、實錄 0 次；本人一律講「大家好」，15 集自發）、`我手上`（稿 7 集、實錄 0 次）。完整清單見 `voice-lexicon-奎叔.md` C 區。

**D2 — 口吻 gate 目前攔不住 EP54 那類問題**

實測：拿本人退回的 EP54 版本（65 個粗體、口吻層 6.8／萬）跑 `check-cowork-style.mjs`，結果 `ok: true`、exit 0。原因是 `ok` 只看 `severity === 'error'`，而粗體與 `不是…而是` 都是 `review` 級。

建議：公開口播稿的粗體升為 error（那是文件排版，不是給人唸的）；口吻密度維持 review 但**把數值印出來**，讓寫稿端看得到離本人自然值多遠。密度演算法可直接沿用 `tools/voice-edit-verify.py`。

---

## E · 需要本人裁示，Code 與 Cowork 都不自行決定

固定收尾的免責落差。15 組成對集中有 11 集錄音收尾完整（抓得到「買進就漲停」，排除 ASR 截斷），但：

| 套語 | 稿子寫 | 實際唸 |
|---|---|---|
| 祝大家買進就漲停，賣出就跌停 | 10 集 | 10 集 |
| 以上都是觀念分享、非投資建議，我不報明牌 | 11–12 集 | **0 集** |
| 用散戶視角，與大戶座談 | 7 集 | **0 集** |
| 一起發揮韭菜之力 | 7 集 | **0 集** |

`production-guideline.md` 的 `DISCLAIMER-ONCE` 要求收尾留一次免責，但成品音檔沒有。兩條路由本人選：改成他唸得下去的一句，或確認免責置於節目描述／平台欄位即可。**寫稿端不自行增刪合規句。**
