# C08 原生回收與 Pi 交接

**候選已精準套入 integration，狀態 `APPLIED_NOT_ACCEPTED`。** 原生 session `session_01WMUanK3mCk1bCHnEzaNASp`；真 branch `claude/c08-web-normal-staging-6r1bfh`。本人回覆「已完成」另留 `native-user-completion-observation.json`，與真 Git 交付、source 接受分開。

完整 base `4007ccae9346d9bab18d9ca03f5e3fd75c13f62d` → code `b5b1b1baf6765c6a73f10865c57a90d8c7ac937a` → evidence `103bfee968ce398723728c4409a04098a7793ca2`，精確兩個 child commit；native commit message 的 Claude-Session 與原派工相符。6 source＋13 owner 證據，沒有其他 source 修改；31 owner readback、20 source checks、六份 context 136841 bytes 與 accepted base／local／native 全核。舊 optional/workorder/preflight 均保留。

- 完整 native diff：413639 bytes，SHA256 `f6e4a8b4ac7177dd48366f511eb03bd9ba8eaa1cc5786f0cb69454ceac910ae7`。
- Owner code-only 原 diff：141524 bytes，SHA256 `7b1508e8a2de544e4c87460ceeeb8fa1f1b79e76aa86fae66d16898806fedbdf`，與明示 `git diff --abbrev=7` 逐 byte 相同。Root 預設 abbrev8 初驗差 12 個 header bytes 的失敗與解釋已存 verification，沒有改寫原 diff。
- `native-root-recovery.json`：SHA256 `fb87864ecd6883d3b934a5dfa78a3a5469fa728b8e9e60a8087b1858e45fa64e`；19 個回收檔套入後再次逐 byte 核 native Git。

## 六個候選 after pins

- `podcast/tools/lib/podcast-web-session.mjs`：41917 bytes，SHA256 `af43a5779c3f143f27c6309912c39478245a32402baff40528fe5f43dd7d54f8`。
- `podcast/tools/lib/podcast-source-freeze.mjs`：7886 bytes，SHA256 `bfd573339d94c2094384b3c613d052198b968040fac1eb94192a2a204e939c7e`。
- `podcast/tools/run-podcast-author-job.mjs`：85115 bytes，SHA256 `9d20d1cd81c3990604e31f4638d714f2fca400ad4448a1e76c34ed3883c158dc`。
- `podcast/tools/lib/podcast-web-session.test.mjs`：62903 bytes，SHA256 `cb8a83414661119b3bbab98939fec12e6ada67675304ba6b3b72adaa29c1fadc`。
- `podcast/tools/lib/podcast-source-freeze.test.mjs`：16710 bytes，SHA256 `781daf353028b43afd52229c4e4f7025a576c4c2a0e03290e8f31fd6b4266fc4`。
- `podcast/tools/run-podcast-author-job.test.mjs`：144391 bytes，SHA256 `2bad44f47cfc12591bd628cd55cbc9527b922c2645c0440b3e9de548101f586f`。

## 原測試與實際路由

原工單命令的 `test-planned-command.stdout/stderr/exit` 全文保留：140 tests、139 pass、1 fail，exit 1；既有 author launcher fixture 在902/926行遇 `PODCAST_WORKSPACE_ROOT_UNSET`，不得說全綠。Base 對照只留 `base-author-raw-summary.txt` 摘要（122/121/1，同錯誤），不是 base 完整 TAP。

Owner 另用原 `test-isolated-runtime.mjs` 的 `verifyLauncherFixture`、`WITH_WORKSPACE_TESTS`、`isolatedEnvironment`，透過有限 `run-author-isolated.mjs` 只跑本票三檔：author123/123（明示 pinned launcher workspace）；兩新 helper17/17（無 workspace keys）；exit0，cancel/skip/todo全部0。三個真模型 CLI 的 guard 拒絕；這是 fixture launcher 路由，不是本機模型或 live P1。完整原件 `test-isolated-routing.stdout/stderr/exit` 已核 hash；root 沒有重跑測試。

## 給 Pi 的證據與未證邊界

- 週三/週五真 consumer 正例在新 web test758/824行；fixture639行走真 build/write brief、shared freeze/method、brief/staged checker、handoff、merge/selfreview。合成上游 raw 與研究/raw3 明確 `LOCAL SYNTHETIC`；stdout有 WED packet70／FRI65 originals markers。**沒有真完整 prepare CLI／native upstream 取料正例**，只驗 prepare 的 brief producer 部分。週五 selection 仍是既有 `stubVerifier`，兩事件 JSON 語意沒有在 staging 跑 `inspectFridayEventDocuments`，不能提升為完整研究 producer 驗收。
- 缺研究／freeze／writing prepare、改 method/brief/required input／packet、raw3/自審與 output alias 負例：test841/867/906/938行。答案/anchor/prose 是 fixture 合成文字，不是真 Claude 網頁作者交稿。
- Crash：963行四個 fault callback exception 邊界 reserved、raw:title、derived、receipt，留 reservation 後 exact resume/no second slot，外來 raw/reservation/r2 保全。這是同程序例外注入，**不是 abrupt kill／斷電／fsync 證明**。Race：1002行含同步兩個真 Node child processes，owner stdout顯示一贏一輸。
- 錄完（無audio）、binding、dangling/unreadable transactions、BUSY、跨日與actor/replay/EP65/comparison：1052/1085行；本票沒有動實際 EP65／v2。
- **共同額度仍有必須判斷的邊界**：1108行測試會先讓同 subject 在第二個隔離 root 成功 stage r0，之後傳兩個 roots 給 `planCanonicalCutover` 才回 `REJECTED_SECOND_COUNTER`。它沒有證明第二 root 的 staging 或未列出的 canonical consumer 不能耗第二份額度。Canonical consumer 不存在；單 root plan永遠 `WAITING_CANONICAL_LINEAGE_BINDING`。不能把 plan 的拒絕當 preventive global/shared budget enforcement。
- Freeze equivalence：freeze test183/201/242行；IMAP沒有 runtime fixture，只有 owner的抽取原碼相同敘述。Owner三種 mutation-check 只有 result 敘述，未另提供全文 stdout。Author test2447行驗原 caller與 C05 兩區塊 SHA，不改原 launcher測試。

新 thread 獨立 Pi 由 root 執行；一輪實作／一輪審查／最多一次同點修正，沒有 I3。D1/D2/D3、canonical binding、最終同樹 CI、native/formal仍各自待驗。完整 pins／argv／全文原件 SHA／測項索引在同名 JSON。Source只放 integration、evidence鏡像 main；未 stage/commit/push，未更動其他 owner。
