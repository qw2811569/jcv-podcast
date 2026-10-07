# 145 項測試複核（Claude，唯讀）

日期：2026-09-26（Sat）　範圍：`docs/self-media/podcast/tools/` 的 `check-friday-events.test.mjs`、`run-podcast-author-job.test.mjs`、`run-podcast-delivery-job.test.mjs`
方法：三檔逐支讀完並對照產品碼；在 repo 外的隔離副本（`$TMPDIR/claude-audit-sbx.*`，只複製 `tools/*.mjs|json|sh`、`cowork-workflow.md`、`editorial-method.md`）改壞產品碼，看哪幾支測試會變紅（mutation）。repo 內沒有改任何檔。

## 結論

**145 項不算多，問題也不在數量。** 三檔合併跑只要 1.6 秒，真正值得處理的是「測試名稱宣稱守住、實際沒守住」的地方，不是重複。

| 處置 | 支數 | 說明 |
|---|---|---|
| keep | 134 | 不動 |
| merge | 8 → 3 | 同一條程式路徑的表格化合併、或把 2 條斷言併進兄弟測試；**不刪任何一列**。145 → 140 |
| delete | 0 | 找不到「刪了不會退化」又沒有其他測試接住的 case |
| rewrite | 3 | 41（delivery）、44（author）、8（author） |
| 補測試列（非新檔） | 4 | 其中一條正是「避免重講」的核心機械閘，現在零測試 |

選做（價值低）：delivery 7／13 併入重寫後的 41 表格（−2）、delivery 24／26 併成兩列表格（−1），做完是 137。

最重要的三件事：

1. **delivery 41 那兩列在測雜湊，不是在測執行順序。** 把產品碼的「三階段標籤」與「執行順序／退出碼」檢查整段拔掉（`run-podcast-delivery-job.mjs:278`、`:282`），145 項加上 `podcast-friday-drill.test.mjs` 13 項全綠，因為 `steps`、`timestamps` 兩列一改 `latest.json` 就先撞到 `:269` 的 accepted 雜湊檢查。
2. **「一件事只能有一個口播 marker」零測試。** 產品碼在 `check-friday-events.mjs:346`，把 `!== 1` 改成 `< 1`（容許同一事件出現兩次 marker，也就是同一件事講兩次），34 項全綠。這是「避免重講」唯一的機械檢查。
3. **author 44 名稱寫「真階梯」，實際用的是測試自己寫的仿製階梯。** 仿製版在研究階段就要求兩個事件檔（`run-podcast-author-job.test.mjs:115`），真實的 `run-cowork-handoff.mjs:146-149` 研究階段不檢查事件檔，要到 writing prepare 才由 promote 擋（`run-cowork-handoff.mjs:215-218`）。所以測試斷言的 `RESEARCH_REPAIR_REQUIRED`，依程式碼推論正式流程不會出現（推論，未用真 inspector 實跑）。

## 候選清單

路徑相對於 `docs/self-media/podcast/`。

| # | 處置 | 位置 | 測試 | 證據 | 保留／做法 |
|---|---|---|---|---|---|
| 1 | merge（表格，3→1） | author.test `:629` `:653` `:677` | 跨 window AUTHORING／既有 AUTHOR_GROUP_ALIVE／PREPARING 子程序活著 | 三支走同一個分支 `run-podcast-author-job.mjs:396-413`；fixture（spawn detached child）與斷言形狀相同，只差 `prior.status`。mutation：從清單拿掉 `PREPARING` 只紅 24；拿掉 `AUTHOR_GROUP_ALIVE` 只紅 23；拿掉 `AUTHORING` 紅 20／22／47 | 合成一支三列表格，**三列都要保留**（每列是清單裡某個值唯一的守衛），各列保留原本的 inspect 值（守先後順序） |
| 2 | merge（摺疊） | author.test `:1173` → `:1184` | 48「writing prepare 失敗：marker 留著」 | 48 的輸入與 49 前半段完全一樣（handoffCode=9、16:30）。48 獨有的只有 `handoffs===1`、`marker 存在` 兩條斷言。mutation「prepare 失敗就清 marker」紅 12 支（48–54、56–59），不是只靠 48 守 | 把這兩條斷言放進 49 第一段後刪掉 48 |
| 3 | merge（同情境） | author.test `:1184` + `:1350` | 49 暫時失敗後同窗恢復／59 恢復後清旗標 | 同一組輸入（16:30 失敗、16:40 成功），斷言不同：49 守研究模型不重叫、marker 清掉；59 守 `writing_prepare_pending` 與舊錯誤清掉、18:30 NOOP | 合成一支，兩邊斷言都留。與 #2 一起做，48/49/59 → 1 支 |
| 4 | merge（摺疊） | author.test `:1221` → `:1337` | 51 跨窗仍失敗不可跳過 prepare | mutation「跨 window 不重跑 prepare」（`:693` 只在同窗改成 WRITING_PREPARE_REQUIRED）紅 50／51／56／57／58，不是只有 51。跨窗時不讀 `prepare_retries`（`:435` 需要 sameWindow），所以 51 的 18:30 那一跳和 58 的 18:30 走同一條路 | 把 51 的 `marker 存在` 斷言加到 58 的 18:30 那一跳，刪掉 51 |
| 5 | rewrite | delivery.test `:855` | 41 recording evidence binds actual review sequence | 探針印出六列各自的失敗原因：`steps`、`timestamps` 都是「採用收據內容改動」（`:269` 雜湊），不是 `:282` 的「互審執行時序或退出碼不符」。mutation D1（拔 `:282`）、D2（拔 `:278`）→ delivery 46 項＋drill 13 項全綠 | 這兩列改完後要重算 `accepted_sha256`（跟 16／17 的做法相同），每列斷言預期的 issue 文字，再加一列 `labels`（把 model_steps 倒序）。已驗：這個寫法在原始碼上綠，在 D1 下變紅 |
| 6 | rewrite | author.test `:1114`（fixture `:112-123`） | 44 兩事件檔缺：研究輪不過真階梯 | fixture `:115` 在研究階段就要事件檔；真 inspector 研究階段不看事件檔（`check-cowork-staged.mjs`、`check-cowork-brief.mjs`、`run-cowork-handoff.mjs` grep 事件檔名 0 筆），設計寫明由 writing prepare 驗（`build-cowork-brief.mjs:1665`、`cowork-workflow.md:10`）。fixture 註解 `:110-111` 說「與 inspectCoworkHandoff 同一階梯」言過其實 | 仿製階梯拿掉 `:115` 的 Friday 事件檔條件；fake handoff 在缺事件檔時回非 0（模仿 promote BLOCK）；斷言 `PREPARE_FAILED`、研究模型不重叫、next_action 點名 promote。或改成用真 `inspectCoworkHandoff`＋真 handoff 跑一支 |
| 7 | rewrite（搬層） | author.test `:416` | 8 本機 Claude launcher 的 opt-in JSON 模式 | 它測的是主 repo 的 `scripts/launch-claude.sh`，路徑寫死 `import.meta.dirname/../../../..`。self-media 不在主 repo 的 `docs/self-media` 底下時就會紅：隔離副本實測 `No such file or directory`，exit 127。hosted CI 是獨立 checkout，只是前一步已經紅了，還沒跑到這支。主 repo 沒有任何測試碰 `CLAUDE_LOCAL_OUTPUT_FORMAT`，所以不是重複 | 搬到主 repo 的 launcher 測試；self-media 這邊只保留 author 29 已有的 `CLAUDE_LOCAL_OUTPUT_FORMAT=json` env 斷言（`:758`） |
| 8 | 補列 | friday.test `:351` 的表格 | —（缺） | mutation M2（`check-friday-events.mjs:346` 容許重複 marker）→ 34 項全綠 | 加一列 `duplicate-marker`：同一個 `event-review:<id>` 在第二段出現兩次 → BLOCKED `/exact 一個/` |
| 9 | 補列 | friday.test `:519` 表格或新列 | —（缺） | mutation M3（拔 `:739` forward `broadcast 必須是 true`）→ 34 項全綠。cowork-workflow `:139` 明寫 forward 不受 broadcast 放寬 | 加一列 forward `broadcast:false` → BLOCKED |
| 10 | 補列 | friday.test `:334` 表格 | —（缺） | mutation M4（拔 `:613-616` legacy_stance_basis）→ 34 項全綠 | 加一列刪掉 `legacy_stance_basis` → BLOCKED |
| 11 | 補列 | delivery.test `:855` 表格 | —（缺） | mutation D3（拔 `:273-276` 週五主筆／第二讀／跨模型角色檢查）→ 全綠 | 重寫後的 41 表格加一列：改 `review_roles` 並重新簽名 → `/角色紀錄不符/` |
| 12 | 選做 merge | delivery.test `:254` `:425` → `:855` | 7 快照被改／13 讀入契約被改 | 都是「DELIVERED 後竄改一個檔 → evidence 不過」。D4（拔快照檢查）只紅 7，所以列不能丟 | 併成 41 表格的兩列，**保留原本的 issue 訊息斷言**。7 要用 ep58 fixture |
| 13 | 選做 merge | delivery.test `:605` `:643` | 24 REJECT 空 issues／26 JSON 壞掉 | 同一個 `valid` 判斷（`run-podcast-delivery-job.mjs:572-578`），分別守不同的 conjunct（issues 長度 vs parse） | 兩列表格；不合併也無害 |

### 名稱相似但不可合併（有代表性的幾組）

- friday 23（`:498` EP48 legacy 沿用）vs 33（`:666` nonlegacy 沿用）：產品碼分兩個分支（`check-friday-events.mjs:549-566` 讀 `local_date`／`local_date_end`、linked_call 強制 null；`:569-584` 讀 `date`／`stance`）。只保留一支，另一個分支就沒人守。
- friday 34（`:687` 0 件 forward → 允許 0 件 review）：M1（拒絕空 review）時 29／31／32 也會紅，但那是因為 `seriesFixture` 剛好用了空事件，屬於順帶覆蓋。34 是這條規則唯一的具名擁有者，保留。
- friday 30（`:642`，checker 端「上一個 Friday 未 published → BLOCK」）vs author 39（`:1028`，runner 叫模型前 `WAITING_SOURCE`、零模型、不凍結）：規則相同，守的是不同入口，一個防錄前放行，一個防先付費。
- friday 7／8／9／18（`:276` `:288` `:298` `:425`）：分別守 broadcast=false 不用 marker、false 不可有 marker、只念結果＋判斷就放行、順序錯了要擋。這四支合起來才是「四欄研究不等於全部口播」的規則，互不重疊。
- author 20（`:601`）vs 47（`:1147`）：都走 `sameWindow && !alive` → INTERRUPTED，但 20 的 inspect 是 WRITING_BINDING_BLOCKED，守的是「狀態檢查必須排在缺料／漂移等待之前」（`:382-383` 的註解就是這個舊事故）。
- author 42（`:1083`）vs 43（`:1096`）：第一段相同，第二跳分別是同窗 16:50 和新窗 18:30，守的路徑不同。
- author 50（`:1202`）vs 58（`:1337`）：mutation A5（上限改成 3）兩支都會紅；50 另外守「新窗會重置計數」，58 另外守「第二窗也有上限」。
- author 37（`:969`）vs delivery 3 的 Friday 分支（`:160-167`）：同一套 Friday 編輯規則，一邊寫進主筆 prompt，一邊寫進 reviewer prompt。消費的人不同，兩邊都留。

## 脆弱或測錯層級

1. **#5、#6、#7**，理由見上表。
2. **prompt 字眼 regex**（author 36 `:897`、37 `:969`；delivery 3 `:129`、12 `:367`、28 `:670`）：它們測的是寫死在產品碼裡的規則改寫版，不是 canonical 本身。以「現金第一」為例，規則原文在 `editorial-method.md:110`，另外還有兩份手寫改寫：`run-podcast-author-job.mjs:290`、`run-podcast-delivery-job.mjs:528`。改 editorial-method，這些測試照樣全綠，prompt 卻已經跟規範不同步。消費端是 LLM，沒辦法做確定性驗證，所以 prompt 文字已經是能機械觀察的最後一層。**現在不刪**，但不要再加新的 regex。長期做法：把 Friday 規則改寫收成一個 export 常數，測試改成斷言「每個 prompt 都包含常數裡的每一條」。這樣改一處就好，測試也不用在三處各抄一份原句。author 36 裡檢查結構的部分（role token 必須是真的已綁 role、builder 錨點存在、prompt 不出現 root 檔名、legacy 原句不變）有鑑別力，保留。
3. **friday 24（`:519`）釘住了容易誤導的錯誤訊息**：非法日期 `2026-09-31` 觸發的是「date 必須晚於…」、「checkpoint 不得早於事件日期」（`check-friday-events.mjs:736-737`，一個 issue 包兩種原因）。測試本身有鑑別力（拔掉 `isIsoDate` 就紅），只是把訊息的歧義一起鎖住了。這是產品訊息品質的問題，不列入這張單。
4. 「只驗 helper 卻宣稱 natural run」：除了 44，沒找到。author 16／17／31 用的是真 `inspectCoworkHandoff`，delivery 39 真的 spawn `check-recording-ready.mjs`，author 13 用真 OS 子程序。這些都在名稱宣稱的那一層。

## 必跑集合與省時

| 集合 | 內容 | 本機 wall（Apple M4、node v24.13.1） |
|---|---|---|
| 改 Friday 流程必跑 | 這三檔 + `promote-friday-events.test.mjs`（17）+ `podcast-friday-drill.test.mjs`（13）= 175 項 | 1.76s |
| 只跑這三檔 | 145 項 | 1.62–1.69s（跑 4 次） |
| 用名稱挑子集（`--test-name-pattern='Friday\|週五\|EP58\|事件\|退稿\|上一個'`） | 30 項 | 0.38s，**但連 check-friday-events 自己的 34 項都會漏掉一部分** |
| CI／nightly | `npm test` 全套（不變） | 未測（brief 限制不跑大套件） |

建議：**不要切 Friday 子集。** 省下的約 1.3 秒，換來的是按名字挑測試的漏網風險。上面第一列就是最小必跑集合，它比 145 還多 30 項，因為 promote（staged→canonical 升格）和 drill（delivery evidence）也在 Friday 路徑上。

## 原始輸出與每檔耗時

每檔單獨跑，`node --test --test-reporter=tap <file>`：

| 檔案 | case | pass/fail | wall | 各 test duration 加總 | 最慢的幾支 |
|---|---|---|---|---|---|
| check-friday-events.test.mjs | 34 | 34/0 | 0.22s | 133ms | 每支都 ≤ 9.1ms |
| run-podcast-author-job.test.mjs | 65 | 65/0 | 1.63s | 1522ms | #1 trigger shell 525ms、#8 launcher 342ms、#13 真子程序 128ms |
| run-podcast-delivery-job.test.mjs | 46 | 46/0 | 1.61s | 1506ms | #46 CLI lock（`cpSync` 整個 tools）365ms、#41 121ms |

三檔合跑：`ℹ tests 145 / pass 145 / fail 0`，duration_ms 1645。
成本結構：最慢 4 支約 1.36s，佔 test duration 加總 3.16s 的 43%，而且都是真的 spawn 子程序或 shell，這正是它們的價值所在。其餘 141 支平均每支約 13ms。**真正的成本是閱讀和維護，不是執行時間。** 上面的合併能省掉兩次 detached spawn（約 60ms），加上幾十行重複的 spawn 樣板。

隔離副本的 baseline：friday 34/0、delivery 46/0、author 64/1。唯一紅的是 #8（副本不在主 repo 底下，見候選 #7），所以 author 各 mutation 結果都要扣掉 #8 這一支來看。

Mutation 紀錄（每次都驗過替換命中 1 次，跑完用 `.bak` 還原；最後 `cmp` 確認副本與原檔 byte 相同）：

| id | 改動 | 變紅 |
|---|---|---|
| M1 | `check-friday-events.mjs:617` 拒絕空 review | friday 29／31／32／34 |
| M2 | `:346` 容許重複 marker | **無** |
| M3 | `:739` 不驗 forward broadcast | **無** |
| M4 | `:613-616` 不驗 legacy_stance_basis | **無** |
| A1 | `run-podcast-author-job.mjs:396` 拿掉 PREPARING | author 24 |
| A2 | 拿掉 AUTHOR_GROUP_ALIVE | author 23 |
| A3 | 拿掉 AUTHORING | author 20／22／47 |
| A4 | `:693` 跨窗不重跑 prepare | author 50／51／56／57／58 |
| A5 | `:436` 上限改成 3 | author 50／58 |
| A6 | prepare 失敗時清 marker | author 48–54、56–59（12 支） |
| A7 | prepare 成功後不清 pending 旗標 | author 29／42／43／59 |
| D1 | `run-podcast-delivery-job.mjs:282` 拔執行順序／退出碼檢查 | **無**（另跑 friday-drill 13 項也全綠） |
| D2 | `:278` 拔三階段標籤檢查 | **無** |
| D3 | `:275` 拔週五角色檢查 | **無** |
| D4 | 拔快照檢查 | delivery 7 |

## 風險與下一步

- **#8 是「避免重講」的核心機械閘，卻零測試。** `broadcast=false` 那一側（不播就不能留 marker）有測試，同一件事講兩次那一側沒有。優先補。
- #5 與 #11 補上之前，「錄前證據有綁互審順序與角色」這句話沒有測試撐腰。雖然改 `latest.json` 會被雜湊擋住，但產品碼若在寫 accepted 的時候就寫錯了順序或角色（例如 `:665` 附近），雜湊會把錯誤一起簽進去，只剩 `:273-282` 能擋，而這段目前沒人守。
- #6 另有一個產品層面的觀察，要另外判斷，不在這張單：依程式碼推論，正式流程裡主筆漏交事件檔時，runner 會用純程式重試 prepare（每窗 2 次），不會回頭請主筆補交事件檔，最後得由 Code 介入。這是設計選擇還是缺口，要另案用真 inspector 實跑確認。
- hosted CI（jcv-self-media）最近 5 次的結論都是 failure。最新一次（run 36156193461，2026-09-25）是在 `npm test` 的前一步紅的（`FAIL: ep50 settlement 官方價格證據未通過回讀：…ep52/definition-lock.json 不存在或不是一般檔案`），其餘 4 次紅在哪一步沒有逐一查。所以至少最新這次，這 145 項在 hosted CI 上**沒有執行**。這跟這三檔的產品碼無關，不列入候選表；但「CI 全跑」這個集合目前實際上沒在跑，#7 那支在 hosted CI 一定會紅的事也就一直沒被發現。
- 下一步：先補 #8–#11 和重寫 #5，這些都是加列或改列，測試數不增加；接著做 #6、#7；合併 #1–#4 放最後，因為它們只改善可讀性。每一步都拿上表對應的 mutation 驗牙：先確認改完在原始碼上是綠的，再確認對應的 mutation 會讓它變紅。

## 我反駁 Codex 的地方

1. **「刪同 input／assertion／失敗模式的重複」這個判準方向對，但照做只能刪 5 支，約 3%，治不了用戶的疑慮。** 用戶覺得 145 太多，背後真正的問題是「數字大不代表有守住」。這次最有價值的發現全都在另一類：名稱宣稱有守、實際沒守（#5、#6），以及檢查存在但沒測試（#8–#11）。只做去重，測試數會變小，這些洞一個都不會補上。
2. **「上一輪 PASS」連最低門檻都不算。** D1／D2／D3／M2／M3／M4 六個 mutation 在 145 項下全綠。PASS 分不出「檢查在」和「檢查被拔掉」。所以 PASS 不只是「數量不是品質證據」，它本身在這六處就沒有鑑別力。
3. **brief 說 145 是「Friday 原稿避免重講及交付流程」的測試，這個框架高估了。** author 65 支裡，直接跟 Friday 事件或上一個 Friday 有關的約 7 支（35–40、44），週三專屬 5 支（3–6、29），其餘約 53 支是兩天共用的排程、鎖、重試、收據機制。真正守「避免重講」的只有 friday 7／8／9／18、author 37、delivery 3 的 Friday 分支。而其中最關鍵的「一件事一個 marker」反而沒有測試（M2）。
4. **合併要寫成「表格化、保留每一列」，不能寫成「刪掉其中幾支」。** A1／A2／A3 顯示 22／23／24 各自是清單裡某一個值唯一的守衛。如果 brief 的「刪減」被照字面執行、刪掉三支中的兩支，就會少守兩個值，而剩下那支照樣會綠。
