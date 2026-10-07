# 研究主線 seq 1–4 四週回顧：Claude 獨立研究原文

- 性質：獨立研究稿。**不是**共同簽核，也不是正式 review receipt；不寫入 index `reviews[]`，也不放到 `research-mainline-claude-0001-0004-<date>.md` 這個 canonical 路徑。
- 撰寫：Claude（claude-opus-5-5），2026-09-26(Sat) 00:34 +0800。沒有讀 Codex 的 memo。
- 讀取範圍：`/Users/chenkuichen/app/test/docs/self-media`，git HEAD `5752227dc5be4ddfe31ef1453d29f712f3a99b8c`。工作樹是髒的：`podcast/tools/lib/research-mainline-settlement-profile.mjs`、`podcast/episode-registry.json` 有未 commit 的修改，`podcast/tools/fixtures/research-mainline/` 還沒進 git。下文凡是依賴這些 bytes 的結論都會標出來。
- 唯讀證明：跑 checker 與 probe 前後各量一次 `git status --porcelain | shasum`，兩次相同（`7ba1cf08…` → `7ba1cf08…`）。唯一新寫的是 workspace 裡的本稿與 probe `four-week-claude-probe.mjs`（sha256 `362a0321c717cbc4736f8cd63805809d7dc2ad5637ed30c909aad46b2c33c5f0`），兩個都不在 repo 內。

## 結論

1. seq 1–4 **只有 1 筆股票 call**：EP54 奇鋐（3017），+5.376%，判定平手。四種 verdict：大中 0、中 0、平手 1、失準 0。五種 terminal：CLOSED_POSITIONS 1、CLOSED_CASH 1、MISSED_ISSUANCE 2、VOID_CALENDAR 0、VOID_SOURCE 0。機器算出的 `win_rate_pct` 是 `0`（0/1）。**分母只有 1，這個數字不能推出勝率，也不能說明策略有效或無效。**
2. EP56、EP58 連續漏發，是製作流程失敗，對選股規則的品質沒有提供任何資訊，因為根本沒有產生過 call。所以它們不能拿來支持 REVISE 選股規則，也不能讓 KEEP 被寫成「已驗證」。
3. 另一個容易漏看的事實：**seq 3 就算準時發行也拿不到資訊**。它的出場日 2026-09-25(Fri) 是中秋節，TWSE 休市，而當時的 v1 沒有週五休市規則（見 P1）。所以 seq 1–4 少掉的資訊，一部分來自執行失敗，一部分來自日曆設計本身。
4. 10/02 這題有兩個選項，交本人決定。不過兩個選項現在都有程式層的陷阱：
   - 選 A（維持 v2 BLOCK）：現行程式對 EP58 以後「沒有 issuance 的 VOID_CALENDAR」一律拒絕，唯一寫得進去的 terminal 是 `MISSED_ISSUANCE`（見 P5）。結果是日曆阻擋會被記成第三次製作失敗。
   - 選 B（新規則）：v2 validator 把 `closed_friday: BLOCK` 寫死了，任何 v2-contract policy 都改不動這一項，必須開新 contract 並改程式。另外 seq 5 一旦發行，1–4 review 必須在 10/02 freeze 之前完成。
5. REVISE 路徑有程式缺口：next policy 的 parent 必須是「區間內最後一筆實際發行」所用的版本，也就是 v1。parent 設成 v2 會被拒；改設 v1 雖然通過，但 active lineage 會變成 v3→v1，v2 amendment 從鏈上消失，EP58 被判定成 v1 時期（見 P3、P6）。
6. 三維分數：correctness 9、regression-safety 7、coverage 5，所以 **REJECT**（這是「現在能否簽出 1–4 正式 receipt」的判定，補件清單在最後）。

---

## Q1　seq 1–4 逐集

先確認 index 與原檔一致：`research-mainline-shadow-index.json`（sha256 `d4ac0958…827b`）的 entries 在 :24-73 共 4 筆 WEEKLY，sequence 1–4 連號；EP50 是 `PILOT`、sequence 0（:10-23）。依 v1.md:25、:58，EP50 不算四週時鐘。index 裡每筆 `issuance_ref`／`settlement_ref` 的 sha256 我都用 `shasum -a 256` 重算，全部相符（清單在「驗證」節）。

| seq | 集 | 選股日 | 原事前主張（issuance 原文要點） | terminal | 可計 call |
|---|---|---|---|---|---|
| 1 | EP52 | 2026-09-04(Fri) | `CASH`：候選缺一週內可驗、足以支持 >10% 的量化催化；禾伸堂的 AI 占比只證明 Q2 組合改善（ep52 issuance:21-27） | `CLOSED_CASH`，窗口 09-07(Mon)→09-11(Fri)（ep52 settlement:13-20） | 0 |
| 2 | EP54 | 2026-09-11(Fri) | `STOCK` 3017 奇鋐，REVERSAL lane，前週 −5.60%；主張「營收持平但獲利率擴張」的組合位移沒被反映；催化 2026-09-16(Wed) 永豐金論壇；第二席留現金（ep54 issuance:21-90） | `CLOSED_POSITIONS`：entry 3255（09-14 open）、exit 3430（09-18 close）、+5.376344086%、平手（ep54 settlement:16-43） | 1 |
| 3 | EP56 | 2026-09-18(Fri) | **沒有事前主張**，不存在 issuance（index:57 `issuance_ref: null`） | `MISSED_ISSUANCE`（ep56 settlement:8-14） | 0 |
| 4 | EP58 | 2026-09-25(Fri) | **沒有事前主張**（index:67 `issuance_ref: null`） | `MISSED_ISSUANCE`（ep58 settlement:8-14） | 0 |

**分母**：股票 call 共 1 筆。EP52 的 CASH 依 v1.md:60 不進分母；兩筆 MISSED 沒有 call，也不進分母。

### 各集的資料來源 SHA

- **EP52**：issuance `d3568fca…f329`、settlement `f878c43c…e0`。source_refs 有 MAINLINE `3c98ae31…`、UNIVERSE `18bb83a9…`、CODEX_MEMO `819eb109…`、CLAUDE_MEMO `227f82ed…`、MUTUAL_REVIEW `4c9d48d5…`，全部已進 git 且乾淨。CASH settlement 的 `price_evidence_ref: null`、`source_refs: []`。
- **EP54**：issuance `90d324de…6333`、settlement `d143c9fd…83d6`。source_refs 有 MAINLINE `d1ca9074…`、UNIVERSE `f3a0e734…`、CATALYST `8ca3adcf…`、PEER `c9a537ee…`、MARKET `2300af58…`、CHIP `60c8b68f…`、三份 memo `6bd00bc6…`／`13a51466…`／`8c926134…`，全部已進 git 且乾淨。價格證據是 `ep56/reveal-daily.json` `b39bb92a…9790`，公司行動看 `ep56/reveal-scan-contract.json` `f7971d74…81b2`，兩個都已進 git。
- **EP56／EP58**：只有 settlement，sha 分別是 `b1d2b621…962e`、`7de18fa9…930a`。

### EP54 價格我用官方 raw 獨立重算過，不是只信 settlement

官方 raw 用 content-address 定位：
- `data/raw/3bf98858…642c.json`，TWSE MI_INDEX，`date=20260914`，3017 開盤 `3,255.00`
- `data/raw/02f2d000…8e8b.json`，`date=20260918`，3017 收盤 `3,430.00`

算出 (3430/3255−1)×100 = `5.3763440860`，與 settlement 相同。它落在 5–10% 含端點的平手區間（v1.md:53）。`reveal-scan-contract` 的 3017 列是 `corporate_action_flag:false`，另外 raw 的漲跌價差也跟前一天收盤對得上，所以 cash=0、factor=1 成立。

### 每集的限制

- **EP52**：候選池的 `coverage.statement` 自承是「兩份 memo 完成後補建的 pre-issuance canonical，不能冒充 memo 前的 discovery-first freeze」。也就是說，discovery-first 這件事沒有被證明。另外 CASH 週沒有任何機器量尺，policy 不評「空手對不對」，所以這週對勝率零貢獻。
- **EP54**：只有單腿。候選池 8 檔、深挖 2 檔（3017、1590）。失效條件 (2) 是「收盤跌破 3,100」，窗口內最低收盤是 09-15 的 3115，沒有觸發。條件 (1) 論壇展望、(3) 外資單日賣超，我**沒有驗**。
  - 口徑附註（**不是** verdict，也不能拿來改判）：同一週用 close→close 算，3017 是 3370→3430 = +1.78%；加權指數同口徑是 46,184.85→47,180.75 = +2.16%（官方 raw `c3b76c24…755b`、`02f2d000…8e8b`）。3017 的 +5.38% 主要來自 09-14 開盤就跳空 −3.41%（3255 對上一個收盤 3370），進場價因此偏低。同一檔股票同一週還出現兩個數字：研究主線 5.38%，reveal scan 1.78%。對外呈現時一定要標清楚是哪個口徑。
- **EP54 證據保存**：重播用的 3 個 TWSE raw 放在 `podcast/data/raw/`，而這個目錄被 `podcast/.gitignore:28` 排除。2026-08-26 的 `raw-backup-receipt.json` 也不包含這兩個 hash（`grep -c` 都是 0）。所以換一個乾淨 clone，EP54 settlement 無法重播，只會 fail closed。
- **EP56**：settlement 的 `settled_at` 是 2026-09-19T09:17Z，但 git 第一次收錄是 `a7ec5e5`（2026-09-25 23:38 +0800）。09-19 這個登記時間只有檔案自己寫的時間戳支撐。
- **EP58**：`settled_at` 是 2026-09-25T16:00:13.648Z，換成台北時間是 09-26 00:00:13，比截止晚 13 秒，符合 `check-research-mainline-strategy.mjs:146-149` 的「截止後才可登記」。
- **沒有倒填**：EP56、EP58 的事前主張是空的，我沒有用任何今天或事後的股價去推「當時該選什麼」。

---

## Q2　連續漏發對 KEEP／REVISE 代表什麼

### 1. 規則品質和執行失敗要分開算

| seq | 選股規則有沒有被執行 | 對規則品質的資訊量 |
|---|---|---|
| 1 | 有，產出 CASH | 只看得出規則願意空手，看不出命中率 |
| 2 | 有，產出 1 檔 | 1 筆平手 |
| 3、4 | 沒有 | 零 |

四週裡規則只被執行兩次，只產出 1 筆可計 call。

### 2. 契約的決策空間也對不上

`review.decision.action` 只允許 `KEEP`／`REVISE`（lib:1614），兩者都是針對 policy 的動作，沒有「修製作流程」這個選項。

- 如果因為漏發而 REVISE，改到的是從沒被測過的選股規則。這是拿執行問題去改策略，也是在 n=1 上 overfit。
- 如果寫 KEEP，rationale 必須明講「規則未被檢驗，不是有效」。v1.md:63 已經寫明四週 review 是流程節奏，不是勝率證成。

### 3. seq 3 就算有發行，當時也拿不到資訊

P1 用官方休市表 `tools/fixtures/research-mainline/twse-holiday-schedule-2026.json` 重算（sha `7644c1a8…2117`，與測試常數 `OFFICIAL_CALENDAR_SHA256` 相同；**這個 fixture 目錄沒進 git**）：
- selection 09-18 的 v1 窗口，出場日 09-25(Fri) 的 `trading=false`。
- v1.md:50-51 對找不到出場價的情況，只允許 fail closed 成 `VOID_*`。

所以就算 EP56 準時發行，最可能的結果也是 VOID，而不是一筆 verdict。這是依文件推出的結論，不是在推測選股結果。seq 4 在 v2 下本來可以產生資訊（09-29(Tue)→10-02(Fri)），它的損失才是純粹的執行失敗。

### 4. 治理缺口：漏發本身不會觸發檢討

四週 gate 只在「後面有一筆 issuance_ref 不為 null 的 entry」時才啟動（lib:1757-1758）。P4 的實測：
- seq 5 以無 issuance 的 MISSED 收尾 → `completed_groups: []`，不要求 review。
- seq 5 有 issuance → `第 5 次 freeze 前缺四週 review`。

換句話說，一條每週都漏發的管線永遠不會被要求檢討。連續兩次漏發（EP56、EP58）已經滿足鐵律升級門檻「≥2 次獨立失守」。應該另外補一個 Friday 截止前會主動紅燈的 runner 或 timer，並接上 CLI／CI／timer。這屬於流程修補，不是 policy REVISE。

### 5. 要簽正式 review receipt，還缺這些

依 lib:1498-1605、:1446-1488 與 v1.md:61：

1. `review_evidence_refs` 的四個 canonical 路徑檔（lib:97-102），path 和 SHA 都不能共用：
   - `research-mainline-codex-0001-0004-<date>.md`
   - `research-mainline-claude-0001-0004-<date>.md`
   - `research-mainline-mutual-0001-0004-<date>.md`
   - `research-mainline-signoff-0001-0004-<date>.json`
   現在一個都不存在，本稿不算其中任何一個。
2. `review.policy_ref` 必須綁 **v1**（`43f188b3…5307`），不能綁目前 active 的 v2。P2 實測綁 v2 會丟 `review.policy_ref 必須精確綁住 reviewed cohort 使用的同一 policy bytes/version`，因為區間內實際發行過的只有 v1。
3. metrics 必須精確等於：`{closed_positions:1, closed_cash:1, missed:2, void_calendar:0, void_source:0, stock_calls:1, large_hits:0, hits:0, ties:1, misses:0, win_rate_pct:0}`。P2 KEEP 用這組會通過；把 EP50 併進去（stock_calls=2）會丟 `review.metrics.stock_calls 應為 1`。
4. `reviewed_at` 必須晚於 2026-09-25T16:00:13.648Z，並早於 seq 5 的 `issued_at`（lib:1706、:1789）。
5. **signoff 無法驗真偽**：validator 只檢查兩人三維都是 `=== 10` 以及 `decision === 'LGTM'`（lib:1476-1479），沒有綁定 reviewer 身分或交付物 hash。任何人手寫一份 JSON 都能過。要避免假簽 10/10，必須另外附 launch log 或交付檔 hash 當 provenance，而且 mutual review 裡雙方要逐條引用對方原文（鐵律 12）。
6. 尚缺的獨立證據：
   - EP56、EP58 漏發的根因時間線：哪一步沒跑、該由誰觸發、為什麼沒有警報。settlement 的 reason 只記了事實，沒有記原因。
   - EP54 用到的 3 個官方 raw 要進可重驗的保存。
   - 若 decision 是 REVISE，要先修下面 Q3 講的 lineage 缺口。

---

## Q3　2026-10-02(Fri) 選股、10-09(Fri) 休市：兩個選項的影響（交本人決定，本輪不改 policy）

先看事實。P1 用 v2 resolver 算 selection 10-02，得到 `THROW 2026-10-09(Fri) TWSE 休市：v2 沒有週五休市的結算規則，必須 BLOCK 交裁決（VOID_CALENDAR 或新 policy）`。對應程式是 lib:296-313；policy v2:23 寫的是 `closed_friday: "BLOCK"`。第二份獨立來源是 `ep58/上週大小事開獎/twse-holiday-schedule.json`（sha `7fefe785…a390`，**沒進 git**），內容寫「國慶日為10月10日適逢星期六，於10月9日（星期五）補假」。下一個週五 slot 預期是 EP60，但 `episode-registry.json` 目前還沒登錄 ep59–ep62。

### 選項 A：維持 v2，週五休市照樣 BLOCK，seq 5 不發行

- **比較尺**：所有持股 cohort 都維持「該週首個交易日開盤→同週五收盤」，不會多出「週四收盤」這種新尺。但要注意，v2 本來就接受 4 個交易日的週，只要休的是週一就行（09-29→10-02、10-27→10-30，見 P1）。所以 A 保住的只是「出場端一致」，持有天數本來就有 4 天和 5 天兩種。
- **四週時鐘**：seq 5 仍然佔一個號。index 要求 WEEKLY 連號（lib:1426-1428），v1.md:59 也禁止跳過。所以 5–8 區塊最多只剩 3 週能發行。
- **程式陷阱**：`check-research-mainline-strategy.mjs:151-152` 對 ep≥58 且沒有 issuance 的 `VOID_CALENDAR`／`VOID_SOURCE` 直接拒絕，理由是「尚無具來源證據的 writer」。P5 實測：ep60 VOID_CALENDAR 被丟、MISSED_ISSUANCE 通過；想走「有 issuance 再 VOID」也不行，因為 v2 issuance 在 resolver 階段就 BLOCK 了。所以在現行程式下選 A，seq 5 **只能被記成 MISSED_ISSUANCE**，把日曆阻擋誤記成製作失敗，汙染執行失敗的統計。要誠實地選 A，必須先補一個附官方日曆 bytes 的無 issuance VOID_CALENDAR writer。
- **review 截止日**：seq 5 沒有 issuance，gate 就不觸發（P4），1–4 review 的截止會順延到 seq 6 freeze。seq 6 的選股日 10-09 本身就是休市日，v2 窗口算出來是 10-12→10-16（P1）。
- **重複性**：2026 官方日曆共有 9 個週五休市：02-13、02-20、02-27、04-03、05-01、06-19、09-25、10-09、12-25（P1）。A 等於每年固定約 9 週（約 17%）結構性作廢，今年剩下的還有 12-25。

### 選項 B：本人裁決新規則（例如出場週五休市時，改用該週最後一個交易日收盤）

- **比較尺**：該週會變成 10-05 開盤→10-08 收盤，4 個交易日，但 10%／20% 門檻不變。窗口更短、門檻一樣，所以更難達標，verdict 與 5 日週不可直接比。開獎 metric 名稱也不能再沿用 `first_trading_day_open_to_friday_close_return_pct`，四週回顧至少要把這種週標記出來。
- **實作量**：v2 validator 要求 `calendar_contract` 與常數 exact 相等，而常數裡的 `closed_friday` 就是 `BLOCK`（lib:22-30、:527-529）。所以不論 AMENDMENT 還是 REVISION，只要是 v2 contract 都改不了這一項。必須開新 contract version，並改 resolver、settlement、profile、renderer 和測試。而且只能向後生效：authority 登錄前的 issuance 會被拒（check:242-244）。
- **四週時鐘**：seq 5 可以成為有資訊的一週。但它一發行，gate 就要求 1–4 review 先完成，且 `reviewed_at < issued_at`（lib:1771-1791，P4）。也就是 10-02 之前要跑完雙 memo、互審、雙 10/10 signoff，時程很緊。
- **走法差異**：B 若走 AMENDMENT（v3 以 v2 為 parent），review 決定 KEEP，lineage 會是乾淨的 v3→v2→v1。B 若併進 REVISE，就會撞上下一段講的 parent 陷阱。

### REVISE 的 parent 陷阱（兩個選項都要知道）

- lib:1730-1733 要求 `nextPolicy.revision.parent_policy_ref.version === lastIssuance.policy_ref.version`。區間內最後一筆 issuance 是 EP54，用的是 v1。
- P3 實測：parent=v2 被丟 `next policy 必須以前一 policy 為 parent`；parent=v1 通過。
- P6 在 OS temp 目錄實測：以 v1 為 parent 的 v3，lineage 是 `["…-v3","…-v1"]`，EP58 被判定為 `research-mainline-shadow-v1` 時期。v2 amendment 和它的 authority 從此不再被驗。
- 如果有人照 parent v1 的內容去起草 v3，週一開盤規則會被靜默恢復。10-26(Mon) 那週就會再撞到週一休市（P1：v1 entry 10-26 `trading=false`）。

### 我的傾向（不代替本人決定）

10-02 這週我傾向 A，但前提是先補好 VOID_CALENDAR writer，否則等於假標成製作失敗。長期要不要採用 B 規則，留到 1–4 review 一併討論。理由是 B 要改 contract 和程式，還要在 6 天內跑完完整互審，趕工出錯的風險比少一週資料更大。

---

## Q4　Codex 可能的盲點或反例

**主要盲點：「兩檔樣本」這個前提本身就錯了**，brief 也帶著這個前提。seq 1–4 WEEKLY 只有 1 檔（3017）。「兩檔」只會在把 EP50 pilot 的 6223 旺矽（+4.56%、失準，`ep50/research-mainline-shadow-settlement.json`）併進來時才出現。這違反 v1.md:25、:58，而且 checker 會擋：P2 把 stock_calls 設成 2，得到 `THROW review.metrics.stock_calls 應為 1`。如果 Codex 寫出「0/2」或「兩檔都沒中」，就是把 pilot 混進正式 cohort。就算寫成正確的 0/1，也只能報成「n=1，不可解讀」，不能寫成「勝率 0%」。

**其他反例檢查**：

- **把 MISSED 當合法空手**，例如寫「4 週中 3 週空手，策略偏保守」。這是錯的。EP58 settlement 的 reason 明寫「不追認為 CASH，不補造 STOCK」；lib:1221 寫「它與 CASH 完全不同」；v1.md:44 規定 CASH 必須留下空手理由和被淘汰的候選，而 MISSED 兩者都沒有。
- **把平手 +5.38% 說成「差一點命中」或「方向對」**。同週 close→close 3017 是 +1.78%，落後加權的 +2.16%。+5.38% 主要來自週一跳空低開的進場價。這是口徑附註，不是改判，但足以反駁「方向對」的敘事。
- **用漏發去 REVISE 選股規則**：見 Q2 第 2 點。
- **在 REVISE 草稿裡把 parent 設成 v2**：checker 會紅。反過來設成 v1，則會造成 Q3 講的 lineage 靜默分叉。

---

## 驗證紀錄（實際跑過的指令與關鍵輸出）

```text
$ node podcast/tools/check-research-mainline-strategy.mjs --all
PASS research-mainline strategy mode=all episodes=ep50,ep52,ep54,ep56,ep58 required_fridays=4 entries=5 reviews=0
$ node podcast/tools/check-research-mainline-strategy.mjs ep52|ep54|ep56|ep58      → 四個都 PASS，rc=0
$ node podcast/tools/check-research-mainline-strategy.mjs --reveal ep54|ep56|ep58
PASS … reveal=ep54 source=ep52 settlement=CLOSED_CASH
PASS … reveal=ep56 source=ep54 settlement=CLOSED_POSITIONS
PASS … reveal=ep58 source=ep56 settlement=MISSED_ISSUANCE
（前後 git status --porcelain | shasum 相同）

$ node -e '… data/raw/<sha>.json 找 3017 列 …'
2026-09-14(Mon) raw.date=20260914 … ["3017","奇鋐",…,"3,255.00"(開盤),…,"3,310.00"(收盤),…]
2026-09-18(Fri) raw.date=20260918 … ["3017","奇鋐",…,"3,345.00"(開盤),…,"3,430.00"(收盤),…]
return_pct 5.3763440860
TAIEX close-to-close 2026-09-11(Fri)->2026-09-18(Fri) pct= 2.1563
3017 close-to-close 3370->3430 pct= 1.7804

$ node .tmp/ep58-correction-review/four-week-claude-probe.mjs   （sha256 362a0321…c5f0）
P1 closed Fridays in 2026 (9): 2026-02-13 … 2026-09-25 2026-10-09 2026-12-25
P1 v2 window selection=2026-09-18 … THROW 2026-09-25(Fri) TWSE 休市 …
   v1 window entry=2026-09-21(Mon) trading=true exit=2026-09-25(Fri) trading=false
P1 v2 window selection=2026-10-02 … THROW 2026-10-09(Fri) TWSE 休市 …
P1 v2 window selection=2026-10-09 selection_day_trading=false: OK {"entry_date":"2026-10-12","exit_date":"2026-10-16"}
P2 counts={"CLOSED_POSITIONS":1,"CLOSED_CASH":1,"MISSED_ISSUANCE":2,"VOID_CALENDAR":0,"VOID_SOURCE":0} stock_calls=1 verdicts={"大中":0,"中":0,"平手":1,"失準":0}
P2 KEEP review with machine metrics: OK {"win_rate_pct":0,"stock_calls":1}
P2 KEEP review but policy_ref=v2: THROW review.policy_ref 必須精確綁住 reviewed cohort 使用的同一 policy bytes/version…
P2 KEEP review that folds EP50 pilot in: THROW review.metrics.stock_calls 應為 1
P3 REVISE next policy parent=v2: THROW next policy 必須以前一 policy 為 parent，禁止回寫舊 cohort
P3 REVISE next policy parent=v1: OK
P4 seq5 terminal without issuance (MISSED), no review row: OK {"completed_groups":[]}
P4 seq5 has issuance_ref, no review row: THROW WEEKLY sequence 1-4 已連續 CLOSED；第 5 次 freeze 前缺四週 review
P5 ep60 no-issuance VOID_CALENDAR: THROW ep60 無 issuance 的 VOID_CALENDAR 尚無具來源證據的 writer，不得作為發行替代
P5 ep60 no-issuance MISSED_ISSUANCE: OK
P6 lineage from active v3(parent=v1): OK {"lineage":["research-mainline-shadow-v3","research-mainline-shadow-v1"],"ep58_effective":"research-mainline-shadow-v1"}
```

probe 的第一版在 P4 組錯了 index（issuance 與 settlement 同時是 null，被 index validator 擋下，那次不算數），已改成「seq 5 帶 MISSED settlement」後重跑，上面是重跑的結果。P2–P6 的 review 和 policy 都是記憶體裡組出來的 synthetic 物件，證明的是 validator 的行為，不代表任何人已寫出這些檔。

### Read-only SHA（重算日 2026-09-26）

```text
4281b668…a996  data/strategy-evaluation/research-mainline-shadow-v1.md
d4ac0958…827b  data/strategy-evaluation/research-mainline-shadow-index.json
43f188b3…5307  data/strategy-evaluation/research-mainline-shadow-policy-v1.json
d19777d6…a171  data/strategy-evaluation/research-mainline-shadow-policy-v2.json
d5e4054f…e3d1  data/strategy-evaluation/research-mainline-shadow-v2-amendment-authority-2026-09-25.json
dbc18e87…db8 / 22923f47…6e7  ep50 issuance / settlement（PILOT，不計）
d3568fca…f329 / f878c43c…be0  ep52 issuance / settlement
90d324de…6333 / d143c9fd…83d6  ep54 issuance / settlement
(absent)      / b1d2b621…962e  ep56 settlement
(absent)      / 7de18fa9…930a  ep58 settlement
b39bb92a…9790  ep56/reveal-daily.json          f7971d74…81b2  ep56/reveal-scan-contract.json
3bf98858…642c / 02f2d000…8e8b / c3b76c24…755b  data/raw TWSE 09-14 / 09-18 / 09-11（gitignored）
7644c1a8…2117  tools/fixtures/research-mainline/twse-holiday-schedule-2026.json（untracked）
7fefe785…a390  ep58/上週大小事開獎/twse-holiday-schedule.json（untracked）
8153cb91…e895  tools/lib/research-mainline-strategy.mjs
4e7176dc…da5b  tools/check-research-mainline-strategy.mjs
773c1143…41b8  tools/lib/research-mainline-lineage.mjs
cb227a3e…84e6  tools/lib/research-mainline-price-evidence.mjs
3d79de5e…ba55  tools/lib/research-mainline-settlement-profile.mjs（工作樹有未 commit 修改）
9ac64240…9d0c  episode-registry.json（工作樹有未 commit 修改）
```

### 文件與程式不一致（順帶發現）

v1.md:18 寫「settlement profile 會拒絕 v2 policy_ref」，但工作樹的 `research-mainline-settlement-profile.mjs:45-46、:64、:79` 已經接受 v2。這段修改還沒 commit（`git diff` 為 +22/−6），所以 HEAD 版本與文件一致，工作樹版本與文件不一致。等這個 diff 落地後，文件要同步更新。

---

## 三維分數與判定（對象：現在能否據此簽出 seq 1–4 正式 review receipt）

- **correctness 9**：settlement 數字、metrics 與 verdict 邊界都經官方 raw 和 checker 雙重驗證，都是對的。扣分原因是 v1.md:18 與工作樹程式不一致；而且機器輸出的 `win_rate_pct: 0` 以 n=1 呈現，如果照原樣對外說，會變成誤導性的事實陳述。
- **regression-safety 7**：
  - REVISE 只能以 v1 為 parent，會讓 v2 從 lineage 消失（P3、P6）。
  - 選 A 時，seq 5 只能被寫成 MISSED，錯誤分類（P5）。
  - 漏發不觸發四週 gate（P4）。
  - EP54 重播依賴 gitignored、沒有備份收據的 raw；官方日曆 fixture 也沒進 git。
- **coverage 5**：只有 1 筆 call；4 週中 2 週零資訊，其中 seq 3 連日曆都擋；Codex memo、互審、signoff 都不存在；漏發根因時間線不存在。

**判定：REJECT。** 補件清單：

1. Codex 獨立 memo，以及雙方各自放到 canonical 路徑的 memo。本稿只是草稿來源。
2. mutual review 逐條原文互引，必須回應本稿 P1–P6 每一條，明確 concede 或 refute。
3. EP56、EP58 漏發根因時間線，加上一支 Friday 截止前主動紅燈的 runner，並接上 CLI／CI／timer。
4. 本人對 10-02 選 A 或 B 的裁決。選 A 要先補附日曆證據的無 issuance VOID_CALENDAR writer；選 B 要做新 contract、resolver 與測試，並附 authority。
5. 任何 REVISE 之前，先修 lib:1730-1733 的 parent 規則，讓 active AMENDMENT 鏈能當 parent，避免 v2 被丟出 lineage。
6. `data/raw` 裡 3 個 TWSE raw 以及官方日曆 fixture 的可重驗保存。
7. v1.md:18 與 profile 現況對齊。
8. signoff 附 provenance（launch log 或交付 hash）。validator 只驗「數字等於 10」，驗不出是不是真的有人簽。
