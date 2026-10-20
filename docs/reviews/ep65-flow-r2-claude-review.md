# EP65 R2 整合版真 Claude 工程複審

結論：**REJECT**（1 個 P1，其餘 P3 不擋）。R1 的兩個缺口都補上了：正常 tick 現在真的會跑每臂三步互審，ep65 新入口持鎖時也不會再被判成持有者已死。但 R2 新增的「Code 代管 sandbox 投影」（替 B 的 raw JSON 自審加 fence、delivery 在 review.md 尾巴附加說明）跟 flow 原本的 `prepareCandidateWorkspace` 擁有權檢查互相衝突。結果是：一臂審完以後，本人在手機按「重新檢查」一定拿到 409；而 tick 對已審過的臂又永遠不再重跑 gate。所以每臂的 gate 實際上只有一次機會，那一次沒成功或之後過期，自動流程和本人都沒有路可以完成選稿。

## 審查對象與 SHA

- 主機：jcv-code-dev（physical cwd `/home/chenkuichen/app/jcv-podcast.worktrees/ep65-flow-r2`）；shared check revision71／`7f5c6c51…` PASS；AGENTS.md 已讀。
- subject：`ep65-r2-integrated-review-subject.json` sha256 `f12c0487…c72c0`。
- 開審（11:04）跟結審（2026-10-18(Sun) 11:19:00 +0800）各核一次：23 檔 bytes／SHA 全部 exact；manifest 426 個 pin 逐檔 0 mismatch。跟基底 425 比，只多 `ep65-candidate-review.mjs`；有變動的是 consumer、distribution、flow、production-lock、delivery 五檔。
- 審查途中 HEAD 從 `6739e7b` 變成 `742910c`，這是主責的 commit，不是我動的。核過：commit 裡的 23 檔跟 subject 完全相同，另外多一個 `docs/ep65-cloud-audit.md`，不在 subject 也不是 runtime。
- R1 樹 `jcv-podcast.worktrees/ep65-flow` 的 HEAD 仍是 `6739e7b`，只有原本那個未追蹤的 `ep65-integration.md`，沒被動過。
- 原 gate helper 零修改：`lib/` 底下相對基底只改了 `production-lock.mjs`（holder regex）和它的 test；`recording-ready-check.mjs`、`delivery-evidence-core.mjs`、`delivery-evidence-read.mjs` 都沒動。
- 證據放在：`ep65-r2-review-sha.json`、`ep65-r2-review-focused-tests.log`、`ep65-r2-review-probe-gate-path.{mjs,out}`、`ep65-r2-review-probe-raw-json.{mjs,out}`。

## P1：審完的臂只有一次 gate 機會，P2 的 run_checks 跟 E 的投影互相矛盾（REJECT）

**root cause（兩件事疊在一起才變成死路）**

1. E 會在 sandbox 改寫 `ep65/cowork/review.md`，但 flow 不知道這件事。
   - B 交的是 raw JSON 自審時（B4 Skill 0.4 明文支援這種傳法），tick 會把它包成 fence 再寫回（`ep65-candidate-review.mjs:89-99`）。
   - delivery 內部 gate 沒過時會附加 Code 說明（`run-podcast-delivery-job.mjs:806`）；模型執行失敗時也會附加（`:912`）。
   - 這些改寫只記在 E 自己的 `review-producers/{arm}.json`。flow 的 `prepareCandidateWorkspace` 只認 `workspaces/{arm}.json` 裡的原件 SHA，所以把它們一律當成本人改稿，回 409（`ep65-flow.mjs:387`）。
   - P2 的 `run_checks`（`:568`）和 `render_card`（`:528`）都會先呼叫 prepare，所以審完以後這兩個入口都會撞 409。
   - 就算把 prepare 改成直接覆寫也沒用：review.md 被還原成 raw 之後 fence 就不見了，`$cowork_self_review` 的 digest 會變，delivery evidence 會判成「來源或提案與雙簽版本不同」，從此永遠 BLOCKED。
2. tick 不會補跑 gate。同一個 subject 只要已經有 `accepted`、`awaiting_revision` 或 `attempts>=2`，tick 就直接 `continue`（`ep65-candidate-review.mjs:178`）。整個流程裡，tick 只在付費互審後緊接著跑一次 `flow gate`（`:196-197`）。這一次如果丟出例外，比如 `FLOW_BUSY_NO_LOCK_STEAL`，就只回 PROGRESS（`:199-202`），之後沒有任何自動重跑。

**可達反例**（合成 fixture，但用的是原 runDeliveryJob、原 handleRequest 和原 checker，不是 native）

- `ep65-r2-review-probe-raw-json.out`：B 走 raw JSON，內部 gate 以替身判成成功，狀態到 `CANDIDATE_REVIEWED`。這時 review.md 只多了 fence，沒有 Code 說明。本人按 run_checks 拿到 `409 WORKSPACE_OWNER_EDIT_PRESERVED:ep65/cowork/review.md`。這是決定性的，每次都會發生，跟時間點無關。
- `ep65-r2-review-probe-gate-path.out` p1：一般情況是內部 gate 因為合成資料不足而沒過，review.md 同時被加了 fence 和 Code 說明，run_checks 一樣 409。
- 同一份 out 的 p2：在最後一步模型呼叫時，讓 flow `.writer` 被別人拿著，模擬本人剛好在 P2 對 A 按 run_checks 或算圖。tick 的 gate 回 `FLOW_BUSY_NO_LOCK_STEAL`。下一個 tick 回 `NO_PENDING_REVIEWABLE_CANDIDATE`，模型呼叫次數沒增加，checks 停在 `NOT_RUN`。本人再按 run_checks 也還是 409。

**影響**

`eligible()` 要求兩臂的 gate 都是當版（`ep65-flow.mjs:485-488`）。只要任一臂的那一次 tick gate 沒成功，或者之後過期（例如部署讓 `checkerTreeSha` 變了），`propose/confirm_selection`、自動採用和正式頁全部到不了。

錄音日 15:00–23:00 本人會在手機上操作，P2 的 run_checks、算圖、focus、改稿都會拿 `.writer`，所以 tick gate 撞鎖是正常操作就可能發生的事。發生之後，自動流程和本人都沒有路可走，只剩在正式機手動跑 `node podcast/tools/ep65-flow.mjs gate --root … --arm B`（CLI 的 gate 不經過 prepare）。但這個救法沒寫進 operations，又是錄音日的正式機人工操作，所以不能拿來把嚴重度降級。

順帶一提，B 審完以後要算族群榜預覽，也會因為同一個原因被 prepare 擋下。這點是讀程式碼推出來的：合成包沒有 sector-board，probe 在更前面就被 `FOCUS_FROZEN_SOURCE_MISSING` 擋住，沒有實際走到 prepare。

**最小修法**（本審不施工）

1. tick 遇到已審過、但 `gateCurrent` 不成立的臂時，改成只重跑原本的 `flow gate`。這是純 checker，不付費、不 prepare，也不改候選。
2. `prepareCandidateWorkspace`（或 run_checks／render_card 的呼叫端）在 `workspaces/{arm}.json` 的 subjectSha 等於當版、而且 `review-producers/{arm}.json` 的 projection SHA 完全相符時，不要重寫 review.md 和 support。另一個做法是讓 prepare 直接寫出跟 E 相同的 fence 投影，並把 Code 說明的 SHA 納入 managed 清單。
3. 補 focused test：raw JSON B 審完後跑 run_checks 必須能產出 gate receipt；tick gate 被 `FLOW_BUSY` 擋掉後，下一個 tick 要零模型呼叫並補上 gate。

## P3（不擋）

- `state.attempts++` 發生在每次呼叫前的候選重驗之前（`run-podcast-delivery-job.mjs:541`，對照 `:471`）。如果本人在第一次呼叫前一刻送出 r1，或剛好錄完，就會用掉一輪額度卻零模型呼叫。原流程遇到 `unchanged()` 也是一樣的行為，所以只記錄不擋。
- 任何部署只要改到 tools，尚未審的臂就會一直卡在 `RUNTIME_DRIFT`，因為 install 只會補缺檔、不會更新已存在的檔。已審的臂如果經 CLI 重跑 gate，會變成新的 owner checker 搭配舊的 sandbox/tools 副本。恢復程序沒有文件。
- B 的 `review_roles.author` 保留 `claude-code` 這個 ABI。明確的平台宣告放在 `accepted.candidate_author_source`，受 `accepted_sha256` 保護，但沒有任何 gate 要求這個欄位存在。在「原 gate helper 不改」的限制下可以接受；下游的 Notion 或收據不得把 `review_roles.author` 讀成 B 的作者。
- 測試裡 sandbox 的 `inspect`（inspectCoworkHandoff）和 `acquire` 都是替身。真實的 inspect、guard 在 sandbox 上能不能走到 `SELF_REVIEWED_DRAFT`，要等真包才能驗。讀程式碼看，它們不依賴 workspace root，也不讀 author-jobs，沒看到結構性的阻擋。

## 已核、沒有發現問題

- 真正的呼叫鏈：正式 tick → delivery CLI → `runDeliveryJob(ROOT)` → prearm comparison → `runEp65CandidateReviewTick` → sandbox 版 `runDeliveryJob(candidateReview)`。launcher 用的是 owner 的 workspaceRoot 加原本的 `launch-claude.sh`／`launch-codex.sh`，三步收據交給原 evidence reader 驗。測試 fixture 裡內部 gate 不是替身時，`checkRecordingReady` 確實會讀到互審證據，而且沒有出現「缺當版交付／缺三階段」，代表 R1 P1 的「缺 producer」已經關閉。recording gate 用到的 commands 也不需要 workspace root。
- 每個 tick 最多只付費一臂。付費失敗後同一 tick 不會改派另一臂。前一輪子程序還活著就等待。r0 和 r1 共用兩輪額度，不會重置；NOOP 不會再買一次意見。
- 每次付費呼叫前、採用前、tick gate 前，都會重驗原 package proof、當版 subject、整份來源 bytes、owner registry、錄完與 author busy 標記、physical exact sandbox，並拒絕 symlink 和 hardlink。
- B 的自審只取自 importer 收下的原件；raw JSON 只做原樣 fence，由原 validator 判定，Code 不補 SHA、答案、時間或簽字；只有散文、沒有 schema 就回 BLOCKED，並明講要 r1。reviewer 不能改有綁定的輸入（`DELIVERY_BOUND_CANONICAL`），候選正文也不會被偷改。
- candidate 模式：拒絕 repair 和未授權實驗；在 Notion 之前就回傳；finally 不呼叫 reconcile；不開 notionClient、不發通知、不寫 delivery-receipt。外層狀態 `EP65_CANDIDATE_REVIEW_PROGRESS` 在 production-notify 判成 null，不會發「可錄」通知，也不是 DELIVERED。
- 選稿 nonce 驗了用途，focus 和未知 nonce 被拒時不會先消耗掉。手動和自動採用都經同一個 transaction 寫 `adoption-current`。rollback 會先撤銷權威、清掉 selection、proposals 和相關 replay，保留歷史 receipt；不同 receipt 會被拒；current IO 失敗或還原失敗時保留 guard。holder 只認 basename 是 node 的 `ep65-flow(-adapter).mjs`，拒絕 shell 和 `.bak`，PID 重用仍由原本的 lstart 檢查擋下。
- CI 的 push 和 PR paths 已含 pilot 目錄，fast CI 也跑 E、Skill、ledger 的測試。Skill 0.4 的模板經原 validator 和 E 供應器驗過（合成）；原 11 個 refs、PR9 和 map 都封存不變。

## 測試與未驗

- 本審自跑（全部合成，詳見 `ep65-r2-review-focused-tests.log`）：`ep65-candidate-review.test.mjs` 13/13；consumer 的 R2／rollback 篩選 6/6；`production-lock.test.mjs` 11/11；`ep65-app-skill-contract.test.py` 2/2，全部 exit 0。外加上面兩個 probe。
- 沒有重跑完整 npm test 和 delivery 的 84 案，那兩項以主責和 E 的 log 為準。沒有 native 模型、真 EP65 包、真雙稿或本人選稿；沒有操作 VM、正式機、Notion、CI，也沒有 commit 或 push。
- 範圍：只是有限的 source 判定。不簽 native，不簽部署，也不代表內容 ACCEPT。
