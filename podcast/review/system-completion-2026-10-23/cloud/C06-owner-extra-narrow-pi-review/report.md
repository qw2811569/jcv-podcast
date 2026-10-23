# C06 本人額外核准窄票：一次同點複驗

## 結論

**ACCEPT_NARROW。Spec compliance：ACCEPT_NARROW；task quality：ACCEPT_NARROW。**

限 helper 修正與本次 bounded local consumer-shaped 證據：B1 空／disclosure canonical 的合法五筆＋CASH 現在可讀；原拒絕反例保留；補跑正常 research handoff→producer→builder→checker→context→source freeze→writing，以及真 delivery inspect 的 durable 無模型漏名負例。**未發現本範圍 material blocker。**

原 review thread：`f1b7c9ec-ccff-4a62-9db9-221b0adce723`。只執行這次本人明示核准的複驗；原初票與 R1 的 REJECT／負證據不改簽。沒有修 source、派工、第二 review 或後續自動修正。

## Identity 與 pins

- Native task：`task_e_6adb5dafdb648323b2ea86678c19f467`。
- Controller base／candidate HEAD：`749cda80b29674001696a21b7034d35461f8aa2c`，不冒 native 作者 commit。
- Candidate physical root：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-c06-owner-extra-review-20261023`。
- 完整 native diff：131519 bytes，SHA256 `c353b3f8100734bbcd491ed8b18843c07188b6be2ca87411af3cd3d55fd22244`；完整讀取，35 paths＝helper/test＋33 份作者報告／raw，沒有 C04 core 或 caller 擴檔。
- 先讀 package、work order、APPROVED receipt、作者 report/raw；owned 2 筆及 additional readonly 14 筆全符合。完整 subject SHA/bytes、HEAD、dirty status 見 `before-pins.json.gz`、`after-pins.json.gz`。候選受核原件及既有 WIP 保持不變。
- Node 實際 `v24.13.1`；cwd 為 candidate；host `jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。
- shared-context check PASS，revision 84，state SHA `a4c0e1ae6ab4498a5daa5a0eec080f766848939e27a0e9bfef0495cccec675d0`；僅確認環境，不操作 VM。

### Dependency preflight

既有 readonly `dependencies.mjs` SHA256 `ddd9e11ed580554224302a52348c7cfe417f8e0d98da731014264892cd4f7124` 符合 package。逐讀 hook，只有 `ajv`／`ajv/` 別名到既有 P3 main installed tree，其他 specifier 走 `nextResolve`。沒有 stub Ajv、修改 hook 或 install。

重核 candidate/main package/lock、installed/hidden lock：Ajv **8.20.0**，以及 fast-deep-equal 3.1.3、fast-uri 3.1.4、json-schema-traverse 1.0.0、require-from-string 2.0.2 一致。精確 pins 在 `dependency-pins.json`；真正 suites 與 children 也使用該 hook，沒有用舊 Node22 或舊 390 綠結果代替。

## B1–B5 結果

| 原點 | 本次結果 | 證據 |
|---|---|---|
| B1 | 已解，窄接受 | 完整真 manifest 的 packet-only 控制、canonical 空、disclosure-only，producer→bound reader→authorContext 均五筆＋獨立 CASH。canonical fixture formal bytes 未被 producer 改寫；comparison per-role populations／reason／receipts 重算，exact compare 仍有效。 |
| B2 | 原反例仍拒 | 原 14 probes 全 pass；刪第五筆在真 author／真 builder 早拒；duplicate、Wednesday parent、name/direction/window、空 receipts、raw/manifest 漂移、缺 raw、symlink 保留拒絕。owned comparison metadata／角色／raw 漂移負例亦 pass。 |
| B3 | 已驗同版 local chain | 真 research brief 綁 packet context；source freeze 後 writing checker/context 保同一 doc SHA、五筆／CASH。晚到 EP64 actual 不改 optional missing disposition；helper 原 late-canonical／late-actual 例 pass。真 writing checker＋context 對已綁 packet raw 漂移拒絕。 |
| B4 | 已補真執行 | 正常 EP66 caller plan **實際 execute**，內部 ref 傳 producer→真 builder CLI→write→真 checker→context，非 only plan。未啟用 EP52 即使 generated 存在仍不綁新 gate；原合法人工 ref 相關測試亦 pass。 |
| B5 | 已補真 durable 負例 | 正常 inspect（未注入 inspector/checker）發現至上缺漏，delivery early-return 前更新舊空 issues。staged script／writing brief SHA 與 sourceDigest 全吻合，模型／usage／round／attempt／guard／Notion 增量 0，其他 state keys 原值保全。 |

### B1：不忽略 gaps，不讀 ambient 補判

`b1-consumer.mjs`／`b1-disclosure.mjs` 使用原 EP66 完整 manifest：50073 bytes，SHA256 `56a97617e0c1413f313b732e69386501bcfd430a9a8d90b2d0cf1e2cdb6f4ab8`；只把四份宣告的實際 raw 放 own `/tmp`，每份按 manifest 核 bytes/SHA。

兩支各有 packet-only 可讀控制，再構造空或 disclosure canonical；原 packet、CASH issuance 不改。兩分支最終 reader/context 都接受原五個 ID，不增 disclosure 為股票義務；producer 前後 canonical fixture hash 不變。

- 空 canonical generated：8558 bytes，SHA `1a300c818eb78adff4814b48b1aca1cbbb373617ffa17be603c68aaf4c0fbc4f`。
- disclosure generated：8580 bytes，SHA `9db8cf87228fb29f4d4aa896e8d422c89d673c8cee03fb8f64ee241439a50bb5`。
- comparison 的三個 canonical source roles 及 per-role ID populations 被收入 source receipts；reader 按已綁 receipts 重建完整 comparison／reason／gap。沒有刪 gap 或放寬 whole-value exact comparison。
- 新 helper 八個 tests 實跑包含 comparison population 造假、原件漂移、壞親代 identity 的負例。source 真漂移仍拒，未把壞 source 稱版本差異。

作者原 RED exit1→GREEN exit0 確有原件；本次另以 Node24 現場重跑兩個合法 consumer 正例，不只採作者聲明。

## 正常 caller／writing 的真執行與 fixture 邊界

`normal-chain.mjs` 使用既有 `build-cowork-brief.test.mjs` 的具名 fixture constructors：base docs、post-close witness、intake、news、shared research、staged research headings；不是注入被測 helper 或手造簡化 brief。

實際執行順序包含：

1. 真 `executeCoworkHandoffPlan`，原 recording guards／step ordering 不改。
2. 真 witness CLI、真 selection-validation CLI、真 prior-debt CLI。
3. 真 builder CLI 內部明示 ref 並寫 research brief；真 checker PASS，104 inputs。
4. 真 authorContext 取得五筆／CASH；沒有本集 forecast、沒有 selection-validation issuance。以 brief 的完整 required section headings 寫合法 staged 研究包，真 research staged checker PASS。
5. 真 `freezeBoundMethods`＋既有 source-freeze receipt；保原 research SHA。
6. 新 EP64 actual 檔在 freeze 後才到；真 writing handoff 執行 research staged check、真 event promotion、真 builder CLI；真 checker PASS，107 inputs。writing typed index 與 research 完全一致、generated SHA 不變，parent actual 仍是 frozen optional/unconsumable。

外圍 fake ports 僅 `prepare-cowork-materials` 的採集輸入／`prepare-shared-research` 的發布 transport／advisory `script-vs-delivery.py`；raw/intake/news/shared fixture 在 own tmp 事先備妥。selection verifier、producer、builder、checker、context、freeze、event promotion、staged checker **沒有 stub**。

真 packet 的 EP64 原五筆／原句／profile/window、四 raw bytes 與完整 manifest 保全。為了符合舊 builder 原 schema，只在**合成 canonical fixture** forecast 補 `parent_population:'published-calls.json'` 宣告；不改 packet、任何 ID 或評分尺。其他歷史 validation 週期是明標合成空 fixture，不是重新裁定正式歷史人口或市場事實。

為讓 producer 真使用 packet，同時滿足正常 builder 既有 formal parent 契約，canonical frozen-calls 在 producer **之後、builder 之前**由 fake collector 補到（原 bytes）。它沒有改選已產 packet context。writing 後到的 actual 測試則確實在 source freeze 之後；「研究後才出現完整 ambient canonical」另外由原 late-canonical bounded probe／新 helper 第七例驗證，不把其時序冒充成上述 caller 的時序。

`frozen-source-negative.mjs` 在這份完整 fixture 的已綁 raw 暫加空白，真 writing checker 回 `manifest/source drift`、真 authorContext 拒絕，再恢復 own fixture bytes。不修改 candidate。

## B5：不是只有欄位存在

同份合法 research／writing fixture 寫四名正文，漏原第五筆 `EP64-8112` 至上。真 `inspectCoworkHandoff` 回 `WRITING_REVIEW_REQUIRED`，errors 含具名漏開獎。再建立舊 state 的 `review_issues:[]`，呼叫真 `runDeliveryJob`，不注入 inspector。

durable state 實際更新為：

- staged script SHA `5d0e47004c007a26ca9f0b92f3b99d6578cdfa9b6b81a999e0e3bf6cdb931c58`；
- writing brief SHA `321ccb71a846fd8c4d532b1ddbb2a9ee6d9b2b207a889db2ae28bc781972e104`；
- source SHA `fc5007cd48225761a712cdcc3c62064cf81e01135d00bfe44e7b57a18b188f9f`，另用真 `sourceDigest(deliveryInputs(...))` exact assert；
- `checked_call_count:5`，issues 具名至上，非前次空 issues。

模型、guard、Notion ports 若被碰就 throw 並計數；實際全部 0。rounds、usage history、attempts 未變，扣除兩個診斷欄位後整份 state exact equal。沒有 model review／adoption／Notion，也未假造 self-review。

**限制：**這是預期退回的漏稿，原 staged checker 同時還報缺 outlook marker／缺 model self-review fence；這些沒有被放寬或補造，仍原樣回傳。證明的是正常 inspect 退回前保存當版欠帳，不是四名稿可錄，也不是整稿所有檢查已通。舊 state 此例沒有 accepted adoption，故證明增量 0，不冒充實跑接受歷史的所有組合。

## Tests／task quality／原件

### 一次七檔相關 suites

完整 argv、Node、cwd、hook env 見 `commands.json`、`suite.command`。只跑一次，非 fullCI，也沒有另跑 C03/C08/G1G2。

結果：**395 tests / 395 pass / 0 fail / 0 cancelled / 0 skipped / 0 todo，exit 0**。包含最後 owned helper 的 **8/8** 和受影響真 consumer tests。完整 stdout lossless 在 `suite.stdout.gz`；原未壓縮 bytes/SHA 見 `compressed-raw.json`，stderr 空。不借作者 Node22 的 8/8 或歷史 390/390。

### 其他 bounded runs

- 原 14 probes：14 pass、0 fail，exit0。
- 原真 builder：baseline checker ok；刪第五筆在真 builder 早拒，exit0。只在自有 derivative driver 捕捉同一例外，原拒絕目的／斷言未放寬。
- B1 完整 manifest 空／disclosure consumer：各 exit0，逐段 assertions 通過。
- 正常 chain／durable：最後 exit0；不能只看 exit，已核 `NORMAL_CHAIN_PASS`、`DURABLE_PASS` 的逐項 assertions 與 state。
- legacy no-opt-in：generated 存在、真 builder/checker ok，未新增 generated receipt。
- frozen-source：真 checker/context 拒絕漂移，exit0。

### 合法 fixture 修復（不是產品 RED）

五次 setup 的 driver／streams／exits／result 原文完整封在 `setup-history.json.gz`，逐檔有 bytes/SHA：

1. 原 Sep04 非休市 fixture 套到 Oct23，不符合 candidate 已知休市 intake。
2. 休市 fixture 缺 session_dates、日期 label、exact closure recheck／MOPS recheck。
3. 合成 EP64 scanner 缺既有 R065 policy／seat metadata。
4. canonical fixture forecast 缺舊 builder 必要的 parent_population 宣告。
5. 正常 chain 已 PASS；durable source digest 因 fixture 缺 review.md 而 null。

只修 own driver 的合法 setup，不改 source、原五筆人口、guard 或 assertion；所有既有拒絕仍執行。最後 review.md 明寫未聲稱模型自審，保留 staged checker 的拒絕，而不是補假簽字。

第一次完整綠 chain／frozen-source raw 另封 `pre-argv-capture.json.gz`；只補 runner 的 command/cwd/env 記錄後，原 assertions 原樣再跑這兩支 bounded drivers，仍 exit0、關鍵 digests 相同。七檔 suites 沒有重跑，這不是另一修正／review 輪。

作者坦白未完整重現的 chain／durable 空缺，本次已以 bounded fixture 補證；因此 task quality 只在本票窄範圍接受，不把作者不完整的 raw 冒充原已完成。

## 範圍與交付

新 evidence 僅本目錄（<=262144 bytes），fixtures 只 own `/tmp`。`normal-chain-fixture.json.gz` 保 selected 實際 brief／staged／state／generated／native packet 及全 fixture pins；其他合成資料由具名 driver 重建，不複製 candidate source 整樹。setup 失敗的 own tmp 已清除；final own fixture 路徑留在 result。

source/test/native 原件及 main/integration 唯讀；只核 candidate pins，不對其他線 docs dirty 做 rollback。沒有 network/provider/model/subagent/credentials/Notion/VM/Git mutation/npm install/fullCI。新 helper 用 current source fallback，未用 stale graph absence 判缺。

**未宣稱：**真 EP66 formal 供料／公開 proof／命中率、帳號往返、native 實錄、整稿完整可錄、真模型互審採用、Notion 交付、正式部署或全面系統完工；完整 future/traversal 等原矩陣也不因測試名稱而自動認定全覆蓋。root 是否採用候選另由 root 決定。
