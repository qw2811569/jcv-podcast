# PR fast native CI：99筆失敗唯讀診斷

Node24.13.1實際為 **1879 tests＝1780 pass／99 fail，0 skipped/cancelled/todo，exit1**。99個`test at` blocks全部來自 `podcast/tools/post-close-trigger.test.mjs`。直接共通阻點是該檔的隔離fixture漏了baseline resolver新增的兩個literal dependency，流程在真shell的`date-window`先停。

同時必須保留**11筆witness狀態已被改動的原生反例**：6份既有bytes被替換、5個原本缺檔的狀態被新建，當中8筆明示已消費brief/staged不得改witness。這不是只換錯誤訊息的expectation drift。真production shell的前置錯誤寫入順序可解釋它；不能只補fixture後就宣告這條錯誤路徑也已安全。其範圍限本次不完整隔離source deployment；完整canonical部署同型fault與正式邊界尚未實測。

## 原件與PR身分

原本自動PR run `39970058021`／fast job `120470059543`／attempt1，runner148 `jcv-ci-1-p3`，14:36:17–14:41:18 UTC。不是新重投，也不是manual四required jobs的代品。原463405B log已核SHA `cc9d7b04414e5c47aad7a4847a906160737ba6aeaeb8dde9acd541f5f558c975`；沒有複製整份raw log。

只用本job既有 `actual-merge-git-commit-native.json` 與 `actual-merge-root-readback.json`：

- source H=`f121923dbff2d12d067d3d3b47c8538159008307`
- native checkout M=`b705e96484b33f6ab376da304eb0390d8313a308`
- parents=`ee1f967dab3a0c369d6616fac52178a30d437eaf`、H
- server tree U=`c98f4b6ef34b0a10e0a631ca814743128884f951`，等於既有receipt中的frozen T。

log`:185–188`與原生Git metadata只支持checkout commit／server tree身分；job完整row/seal witness仍skipped。本次按immutable `git show H:path`追source，沒有讀未接受working author，也沒有自行重查GitHub／其他job或其報告。

## 逐99筆分類

完整99筆case ID、名稱、test起點、真正assertion行號、actual/expected及直接vs共通source推論，均在 `diagnosis.json`，一筆不省略。

| 實際觀察 | 筆數 | 能證明／不能證明 |
| --- | ---: | --- |
| child exit2，原應為0或各故障保留碼 | 77 | 流程先停；不能視為原本想測的故障被正確處理 |
| phase實為date-window，原期望intake／registry／initialization | 8 | 預定分支未到 |
| 原witness bytes／缺檔狀態被BLOCKED/date-window改變 | 11 | 有真state mutation；是99的子集，不另加成110 |
| 原應有的late-start呼叫未出現，assert false | 2 | 目標呼叫未到 |
| status BLOCKED，原應PENDING_OFFICIAL_DATA | 1 | official-data pending分支未到 |
| 合計 | **99** | 不能以一個共通早拒替99個原目標assertions背書 |

首次visible fail在 `job.log:1535`，EP53週三raw-first case；詳細首block `:2386–2404`，`post-close-trigger.test.mjs:240`。Node唯一outer summary在`:2375–2382`；沒有重複計spec reporter重印的失敗，沒有與其他suite/job合計coverage。

## F1：隔離fixture的真import closure缺口

以下全是凍結H行號：

1. `post-close-trigger.test.mjs:23–44 setupFixtureDir` 建own tmp，只複製 `market-closure.mjs`、`resolve-market-baseline.mjs`等既有檔，沒有複製新增的closure／strategy兩個modules。
2. `:108–118 runTrigger` 對 `resolve-market-baseline.mjs`明確委派真native Node；不是fake parser把resolver包成成功。
3. 真 `post-close-trigger.sh:585–588` 在收料前呼叫resolver。`resolve-market-baseline.mjs:3 → lib/market-closure.mjs:1 → lib/closure-witness.mjs:4 → lib/research-mainline-strategy.mjs`；最後兩個檔在own tmp mirror缺失，H中兩檔本身存在。
4. ESM先解析import graph，尚未跑candidate日期規則就載入失敗。`research-mainline-strategy.mjs:1–2`只有node:crypto／node:util imports，這條literal chain最少缺兩個真檔。
5. shell把resolver非零／空stdout轉為date-window exit2。native case98的 `job.log:4641–4665`完整印出 `ERR_MODULE_NOT_FOUND closure-witness.mjs`，緊接date-window告警；11筆serialized witness與8筆phase assertions另外直接顯示date-window。

其餘大多數blocks只列數字assert而沒印child log；其共通根因是依同一setup／delegation／早期控制流程推得，machine JSON保留每筆`direct_module_error`、`direct_date_window`，沒有偽造每筆都直接印過module exception。由此可定位test自有source mirror的closure regression；不能稱H canonical repo少module，也不能宣告普通行情、休市業務規則或全部下游都無回歸。

## F2：前置錯誤先寫latest，再做來源保全分類

11筆實際mutation case IDs：**12、27、28、76、77、78、79、86、87、88、89**。其中12是EP59 retry provenance conflict（test`:410`）；27／28是missing／invalid witness加既有brief（`:679`）；其餘8筆是EP54兩個時刻×brief/staged×blocked/missing witness（`:1736–1749`）。最後8筆原assert明文要求「已被消費的 witness bytes／缺檔狀態不得被新 BLOCKED 覆寫」。

production shell可直接讀到的順序：

- `post-close-trigger.sh:77–79` 初始`RAW_FIRST_MODE=first-delivery`。
- `:587–588` baseline resolver故障呼叫`block_run`。
- `:228` 呼叫`write_witness`；`:125–132`以`os.replace`無條件寫run與latest witness。
- 原本保全既有brief/staged與missing/invalid witness的 `resolve_raw_first_mode:333–359`，直到`:714–716`才被呼叫。旁邊comment明說應在任何write_witness之前分類，但此錯誤分支在前。
- retry專用 `block_retry:288–298`刻意只記log/alert、不寫witness；本次尚未進到它。

因此module依賴缺失解釋「為何觸發」，source錯誤路徑順序解釋「為何已消費witness仍變」。11筆改動是本次真shell在own tmp內的原生觀察，不能只歸成expectation錯了。沒有對完整canonical source注入fault、沒有production/live操作；本報告不把這個條件式counterexample擴稱完整native安全漏洞，也不把F1 fixture修正視為F2已閉合。

## 未啟動的最窄工單

兩個提案均 **NOT_STARTED／NOT_DISPATCHED，0 I3**；沒有選定或寫入任何修法。

**F1：test literal closure。** Owner：post-close trigger fixture maintainer。唯一owned path `podcast/tools/post-close-trigger.test.mjs`。只補copy既有真 `lib/closure-witness.mjs`、`lib/research-mainline-strategy.mjs`，保留真resolver delegation、原fake downstream邊界、所有assertions／timeout。不得stub helper／回傳值或改成把date-window當新預期。

Done：原99個目標分支在完整literal closure下真走到原assertions，分別交回結果；不能用preflight綠燈替代。另保留F2 faulty-helper反例；正常fixture轉綠不代表錯誤路徑已安全。

**F2：preflight witness保全counterexample。** Owner：post-close runtime/error-path contract maintainer。未啟動候選paths僅 `podcast/tools/post-close-trigger.sh` 與該test。先界定完整immutable source下baseline/helper錯誤的適用性，保留這11筆原件與現有不改已消費witness契約；本輪不擴寫整個trigger或選修法。

Done：在完整module closure的有界本機helper失敗證據中，已交付brief/staged的既有witness bytes與missing狀態保持，無collector／release／model／上游呼叫；真終端失敗仍誠實留下診斷。任何未來獲另行接受的source修法不得弱化原assertions／門檻，也不自動授權新整合輪或CI重投。

## 限制與交付

Fast `test:ci`失敗後，runtime、browser、skill、historical phone、exporter、Python、admission及完整checkout witness steps全skipped；其中任何一項都不算已驗。這份是原自動PR run的補充負證據，不替代原manual矩陣、不混不同source的green、不升M2/native/staging/formal。

`diagnosis.json`保存全部99對應、6個H source pins／行號、原job/merge receipts SHA與上述兩工單；manifest只包自有新報告。未讀／覆蓋其他job報告，source／assert／workflow修改、tests重跑／fault injection、Pi／Cloud／model／network、Git mutation、CI取消／重投均0。
