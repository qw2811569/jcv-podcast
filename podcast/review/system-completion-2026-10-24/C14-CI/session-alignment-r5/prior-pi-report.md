# C14 R4：六 fixture／累積十二 source 獨立覆核

## REJECT

R4 已修正前輪「兩個 pack 的 rows 全空」，但六個 canonical pack 的 **session_dates 仍停在10/01，as_of／rows 卻是10/22**，原 canonical consumer 六路全部拒絕。這是剩餘 source 日期一致性缺陷，不是 marker harness 問題；不能以 nonempty6GREEN 或部分 suite 綠接受 source。

本次續全案 thread `f689ba75-f693-47c3-b2ff-f1aa9e46657c`，是新的獨立工程覆核，不沿用 ACCEPT_PLAN，不把前輪十二檔或本票六檔稱為 accepted。

## 環境與 subject

- Shared context：revision87、state SHA `9c027d8d04f7b01f4acc9df13573b73b7831e655f4b5446b0b11c44bc70da737`，已讀並實跑 check 得 PASS。CI admission 已恢復，不沿舊 HOLD；本次未操作CI／VM。
- Physical candidate／repo：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-c14-row-retention-r4-20261024`；host：`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。
- Accepted root：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024`，實查 HEAD `f709ca7c283e6e49c60012bdeb39e01574895d62`。
- Base f709；前兩 task 的十二檔僅明示 UNACCEPTED startingpoint `09f6d41b`；seed `43b8a981257f1b0492f691e497b477cfd75a7c55`；新 frozen seal `07104272fb477ad5b6a42d36c97865f6fef529a6`。
- 真 Cloud task `task_e_6adc15725bd88323bdd2b7b44ac026ff` READY；full.diff 189734 bytes／SHA `f420af1c85d8d6de8866143448da2722763158ecb026f72aabc58a11a6c6be35`。

## R4-R1：六個真反例 → 同一原契約 → 六 exact 修正位置

候選下證據根目錄：`podcast/review/system-completion-2026-10-24/C14-CI/row-retention-r4/`。

| 路 | 可修 exact source path（相對 candidate） | current 正確／canonical 錯誤處 | 原始反例 |
|---|---|---|---|
| 0 | `podcast/tools/friday-card-scope.test.mjs` | 82／88 | `controller-helper-green-data/0/actual-canonical-consumer.json` |
| 1 | `podcast/tools/friday-legacy-usage-accounting.test.mjs` | 52／58 | `controller-helper-green-data/1/actual-canonical-consumer.json` |
| 2 | `podcast/tools/friday-recovery-busy.test.mjs` | 48／54 | `controller-helper-green-data/2/actual-canonical-consumer.json` |
| 3 | `podcast/tools/friday-recovery-launcher.test.mjs` | 48／54 | `controller-helper-green-data/3/actual-canonical-consumer.json` |
| 4 | `podcast/tools/friday-recovery-render.test.mjs` | 48／54 | `controller-helper-green-data/4/actual-canonical-consumer.json` |
| 5 | `podcast/tools/lib/friday-runtime-resources.test.mjs` | 48／54 | `controller-helper-green-data/5/actual-canonical-consumer.json` |

六路均核對 aggregate、各路反例、receipt.source／sourceSha256、canonical 原 bytes／length／hash，沒有只讀 aggregate 結論：

```text
canonical.as_of = 2026-10-22
canonical.rows = TWSE/TPEX，date均2026-10-22，ordinary_share，400/800
canonical.session_dates = [2026-09-29, 2026-09-30, 2026-10-01]
current.session_dates = [2026-10-19, 2026-10-20, 2026-10-21, 2026-10-22]
actual consumer = 0 PASS / 6 FAIL
```

六份 canonical raw 都為565 bytes，SHA `0616966a656e0e835c9f3e0cf3c88d8831b937a55733f9cbbdb850fe9712ccad`；與各 receipt／反例 pin 相符。raw並非 reviewer重建的「預期輸出」。

**原契約：**未修改的 `podcast/tools/lib/hybrid-quadrant-selection.mjs:61–74`，`bothMarketsAdvancingSharePct()` 要求 session_dates 非空、唯一且尾日等於 asOf；不滿足即拋出：

```text
hybrid quadrant selection: market-pack session_dates 必須唯一且尾日為 2026-10-22
```

該 module 約395–425行的真 authority flow，會先依 scan／已確認雙市場休市決定 marketAsOf，再呼叫同一 consumer；不是新造更嚴的 reviewer 契約。既有 `hybrid-quadrant-selection.test.mjs:232–260` 已有 session tail 負例。完整 Friday closure 允許 airday10/23／market10/22，不代表可以混入9月底／10月初 sessions。

**source 原因：**六個 helper 對 current pack 直接由 preclose.completed_sessions 設新 sessions；但處理 canonical／存在時的 recording pack，只做舊 `session_dates.filter(day <= '2026-10-22')`。先前日期替換只換10/02→10/23，過濾後留下09/29、09/30、10/01。R4 新增 retainedMarketRows／synthetic:true，沒有同步重建 canonical sessions；重封 SHA 也不能修正日期。

**反例可信度：**已讀 `actual-canonical-consumer-six.mjs`，它只讀前一次六 helper 實際輸出的 canonical-pack，不 regen 或更改 fixture data；直接 import 原 `bothMarketsAdvancingSharePct`，以 episode60／asOf10/22呼叫。原 command exit1、stdout 六路錯誤與 aggregate／各路 JSON 一致。reviewer 未再執行該腳本。

### 有界整合修正要求

同一票一起修表中六個 helper，不拆六張小票，也不只改斷言：

1. current、canonical，以及存在時 recording pack，使用同一份合法 last-complete sessions（本例10/19–10/22），讓 session尾日、as_of、雙市場rows一致；保留airday10/23、空delta.rows／new_sessions與exact closure recheck。
2. 保住 TWSE／TPEX ordinary-share兩列、breadth50、synthetic標記、原raw／parentrefs／SHA／bytes／freeze閉合；不修改 production consumer或放寬日期gate，不造10/23行情。
3. **六路一次整合驗證**：復用實際 helper 輸出，同時驗原nonempty／refs正例及原 canonical consumer 回50；保留 stale-tail／duplicate-session／假當日行情／receipt漂移負例與原測試斷言。不能只檢查 rows 非空，也不能只做 regex日期替換證明。

這是既有 source 合法輸入的修補，不要求新架構或另外跑六輪昂貴 browser。是否另具名 Cloud 修正由 root處理；本 reviewer沒有自行修碼。

## Provenance／累積十二檔

- 十二檔 disk bytes 均吻合 source-pins12、frozen Git blobs與base hashes；seed十二檔逐 byte等於前輪 UNACCEPTED seal，09f6d41b startingpoint與seed也相符。
- 對完整189734-byte native diff逐hunk在記憶體套用至seed：48 paths exact，其中六source與42作者原件；沒有把作者原件重寫成controller檔。六source外的另外六paths保持前輪sealed startingpoint exact。
- 本票每個 source diff 都只有 retainedMarketRows／current rows／canonical rows與synthetic標記；imports、test body與原正負assertions未改。base→seal的非review變更集合正好unique12，不擴增production範圍。
- 17 protected pins吻合，包括兩shared fixture、workflow、baseline/retry、production consumer／rendered-text guard／calendar／package／trust policy。
- M1依原job parser scope與newline正規化，SHA仍 `a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`。
- 累積另六檔未變：前輪F1完整imports與F2獨立seed12RED→candidate12GREEN、witness bytes／missing／blocked保持、model／producer0的窄結論保留；不因R4新反例抹掉，也不轉成整個C14接受。
- Skill同命令移既有required Friday、四required commands、SOURCE28／native36／原45min job／50min loaded的原契約與claims均保留。本輪未取得最終同版CI證明。

## 原始測試分層，不以綠蓋紅

| 證據 | 可主張／不可主張 |
|---|---|
| Seed六個實際helper | 原stdout 0/6，current／canonical rows均0。 |
| 作者helper probe | Node **22.22.2**，6/6；不能稱作者Node24成功。 |
| 作者direct六檔 | Node22.22.2，30tests／17pass／13fail／exit1；缺browser原失敗保留。兩份command metadata各實列六source pins，與candidate相符，不沿前輪「漏pins」猜測。 |
| Controller實際helper | Node24.13.1，6/6，兩pack各2rows、空delta、refs閉合；probe沒驗session_dates，所以不是完整closure。 |
| 真canonical consumer | 同六份既有輸出，0/6；與上述nonempty6/6可同時成立。 |
| Controller direct六檔 | 覆核期間自然完成：02:23:07Z→02:30:49Z，Node24.13.1、exact六source argv、原2700s guard、30tests／30pass／0fail／0skip／exit0、無controller timeout。已核sourceHead07104272／source及protected pins、原footer、stdout21945 bytes／SHA `f40a0487931ac859dd12024b68eef914fd3d2e5e71fc54638893fd93b0c4dc12`／空stderr；另封 `direct-six-observation.json`。這30案沒有否認既有輸出在原consumer的session反例；不重跑、不等待、不可由此接受source。 |
| 舊完整Friday | 唯一原輪806tests／805pass／1fail／0skip／exit1；本票未重跑。 |
| 舊單次isolation | 1/1、exit0；不能覆蓋原full Friday rendered-text 2000ms guard RED，不稱flake或歸咎ASR。 |

最初marker harness-r0只接受字串，把合法synthetic:true誤判；已核對原r0與窄修bool的harness。**此自有harness false RED，與原consumer的session真RED是兩件事**，不能混算或用前者否認後者。

本機targeted tests／單案／helper probe與最終同版CI分開；保留最後H2四required一次完整驗收界線。本source仍REJECT，不以「等CI」拖延source判定，也不把local綠當CI或formal。

## Wrapper歷史更正

已讀 accepted root `C14-CI-pi-review/root-wrapper-history-clarification.json`：root原話是**可能**TimeoutExpired的預防提醒，並非曾出現exception。實際僅SIGSTOP ownwrapper，先封Node Z／kernel256→exit1，再SIGCONT，wrapper正常exit1／空stderr；**本輪沒有實際TimeoutExpired**。

前份報告誤讀這個條件句；本報告明確更正，不編造exception raw、不修改舊報告。此metadata更正不是新source R1，不影響六個日期反例。

## 交付與限制

- `diagnostic-results.json`：完整native diff逐hunk／48paths match、17protected、六份raw反例／source行號及read receipts。
- `source-before-pins.json`／`source-after-pins.json`：首末十二個frozen source與immutable refs均未變。覆核期間他人提交證據，candidate HEAD／branch由07104272移至 `809575dbdce57b6681f5e8318a1cd68f76767981`；差異159 paths全在podcast/review，無source變動。完整ref drift另列，沒有冒稱所有refs未變，也沒有替他人checkout／reset；判定subject始終為07104272的十二個pins。
- `summary.json`／`direct-six-observation.json`／`evidence-manifest.json`：判定、最後direct run觀察與證據hash。
- 全量inventory僅表示讀bytes／hash，**不是每份長log每行都完成語意審查**。語意範圍為本票六helper改動／原consumer／既有session負例／probe與loader／marker兩版／作者與controller的commands及對應footer、累積未改六檔的前輪窄結論。
- 只用標準庫靜態讀取／Git唯讀查核；沒有import candidate、跑tests／browser／fullFriday／CI、開模型／agent／Claude、graph／reindex、安裝、signal或部署。唯一新寫本目錄交付，未覆寫prompt、舊報告、原raw或其他人的edits。
- **sourceAdopted／nativeAccepted／stagingAccepted／formalAccepted／fullC14Accepted皆false。**
