# C08 web 主入口：授權與 staging 工單 delta

**D0 工程授權已具備，可以先做預設關閉的共用接線；canonical 主筆尚未切換。** Root 依完整 U24 的三方合作要求，合併 U27「claude網頁版」，確認前向 web 合作工程與可 review 候選已有授權，不因本機 markdown 舊分工再向本人重問。本文件只修原 audit 的 D0 解讀，原 audit／反例／原句全部保留。

授權依據是 root 本輪合併解讀：U24 所引「系統之後讓我的Claude…使用，程式做出來就應該腳本、程式與Claude三方配合」，加上 U27「claude網頁版」。前者是 root 提供的節錄，不冒充完整逐字訊息，也不補造已生效的本人主筆裁示。現行 local Claude Code launcher、canonical writer 與 guard 保持，直到新 same-source/native 驗收及受控切換；本票不啟用 formal。

## 最小可執行範圍

同一工單 `C08-U27-WEB-NORMAL-1`，由 root 指派一位 P3 producer/inbox staging owner。**上限 3 個 production 檔、3 個直接測試檔**；不改 role／guard／tick／既有 inbox 的現行行為、不改 policy/workflow，不抽新 provider、不建第二套收件或排程。

| 精確檔案 | 允許範圍與順序 |
|---|---|
| 新 `podcast/tools/lib/podcast-web-session.mjs` | 可先實作 isolated candidate helper：真來源 packet／展開原件、raw3 exact bytes、自審 preflight、normal durable 0→1 lineage；沿既有 `checkStagedContent`／`mergeReviewMarkdown` 與 envelope schema。預設不接 tick、不投 live inbox、不呼叫模型或 provider。 |
| 新 `podcast/tools/lib/podcast-source-freeze.mjs` | **等 C05/C06 接受後**，從新 full base 抽原 `freezeResearchSources`，沿 `freezeBoundMethods`；不改既有凍結語意。staging 只能寫隔離 root，或唯讀既有有效 freeze；缺 freeze 不可先凍結正在製作的來源。 |
| `podcast/tools/run-podcast-author-job.mjs` | **等同一上游接受後序列處理**，僅改用上述共用 helper，維持原 caller／role／launcher／額度／交易／回執語意，不動上游 `ensurePublicContext`。 |

直接測試：新 `podcast/tools/lib/podcast-web-session.test.mjs`、新 `podcast/tools/lib/podcast-source-freeze.test.mjs`，及既有 `podcast/tools/run-podcast-author-job.test.mjs`。一輪實作、至多一次定點修正；超範圍封具名缺口交 root。

**不可現在派共寫 author job。** 該檔 `ensurePublicContext` 已屬真 Codex Cloud `task_e_6adafe217d48832390b22f1dd2e6d8d0` 的 C05/C06 owner。root 接受並整合該票、給出新 full-base commit／來源 pins 後，才序列抽 freeze；不得用原 audit 舊 HEAD 開工、覆蓋或自行拼未接受的上游碼。Skill 0.4／Artifact V3 的 `session_01Ny2L6c9ryY22QAxgkS4PCw` 是另一 owner，本票不改其檔。

## 候選交付契約

1. **預設關閉可驗。** 現有 tick 不 import／呼叫新 helper，無自動掃件、live inbox envelope drop、active staged/canonical/source-freeze 寫入。staging output 必須是明示隔離 root，不能 alias 真來源／當集／formal root。
2. **來源沿真 producer。** 核真 brief、source-freeze、method manifest 與 required-input bytes，輸出可讀原件與程式計算的 manifest。缺有效 freeze 回擬定狀態 `WAITING_SOURCE_FREEZE`；缺已採研究回 `WAITING_RESEARCH`。週三 research 一件、週五三件及原 writing prepare 不省略；寫稿 raw3 不能替代研究階段。
3. **raw3 保真。** `broadcast-script.md`、`title-and-description.md`、`candidate-review.md` 保留 exact UTF8 bytes 與程式 SHA/bytes。程式只填完整性／來源欄、嵌唯一合法 self-review fence；answer、anchor、lessons、reviewed_at、findings／review prose 由實際主筆真交，不代造。
4. **normal 額度共用。** 穩定 subject 綁 episode／normal-author 工作，immutable r0→一次 exact-parent r1。新 session/request/package/content hash 不重設；同 bytes retry 為 NOOP，r2 拒絕；partial/crash 保留原 reservation／receipt 恢復。staging budget 是候選證據，不宣稱已取得 canonical 額度；受控切換須沿用／核入同一 frozen lineage 與 budget receipt，不另開第二個可重買的 counter。
5. **只交可 review 計畫。** 產既有 schema envelope／plan 及原件回執，不標 `ACCEPTED`／`ADOPTED`／`READY` 或可錄／發布。當前 normal inbox 仍受原 role guard；不得以 `actor:'code'`、`replay` 或 EP65 trusted-candidate 權限繞過。

Normal 不強制 A/B；EP65 comparison、兩臂 gate、nonce 本人採用、每臂額度、舊 RED 與拒收 C08-R1 v2 完全不動。本 staging helper 不初始化、修復或採用 EP65；其他集 comparison 繼續具名 GAP。

## Native 依賴不阻本地候選工程，也不冒充接通

下列是待實作的具名 WAITING 語意，本輪沒有執行或宣稱 native 成功：

| 依賴 | 擬定狀態 | 缺的真證據 |
|---|---|---|
| D1 | `WAITING_PRIVATE_DRIVE_IDENTITY` | 指定 private folder/config metadata 位置、同帳號 identity／ACL readback；不讀或搬憑證。 |
| D2 | `WAITING_WEB_SOURCE_READ` | 真 Claude web session／connector 讀指定展開來源與同版 packet，不能只看到 zip 名稱、Artifact 或 GitHub sync。 |
| D3 | `WAITING_RAW3_TRANSPORT` | 一個支援的真 native tool 經既有可信 transport 交 raw3，程式完整 bytes/hash readback；不能假定 connector/GitHub 自動寫回，不能長期交主持人搬檔／核 SHA。 |

D1–D3 缺時維持 off，不先改 role 或建立新 Drive/HTTP 收件平台。若日後沿 P2，仍須原顯式 workspace／trusted actor／native middleware 證據；本票不改外部 checkout 或 Notion writer。

## 驗收與停止點

正測：隔離 root 的真 brief/freeze/required inputs→packet 原件 bytes→raw3／真自審 validator；r0 同版重送與 exact-parent r1 逐筆 readback；原 author caller 抽 helper 前後語意一致。不得用 `okBrief` 代替真來源驗收。核既有 source／writer／guard 不變、只寫指定候選 output、不啟 launcher/model/network/tick。

負測：來源／method／raw3／selfreview tamper、跨集/root/date/slot、輸出 alias 均 fail closed；新 ID 或重包不能得 r2，錯 parent／競收／partial crash 不多耗額或覆寫 lineage；D1–D3 缺、假 actor 或只有 Artifact/GitHub read sync 不得變 canonical success，錄完／交易保護保持。

預計直接測試命令（**本輪未執行**）：

```sh
node --test podcast/tools/lib/podcast-web-session.test.mjs podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/run-podcast-author-job.test.mjs
```

Done：在接受後的新 full base，三個 production 檔與直接測試交出可 review、預設關閉的 packet/raw3/budget，原 author 行為不變，native 缺口具名 WAITING。這只核 staging 工程；新 same-source＋D1–D3 真 native 收讀／交稿／原 inbox/source/gates readback 接受後，root 另以受控切換審查 writer/tick 變更，不在本票上 formal。

Reject：與活躍 Cloud owner 共寫、把 U27 單獨當已生效主筆裁示、actor 繞過、額度重置、放寬 source/gate、第二平台、動 EP65/舊 RED/v2、無原件宣稱 native/formal。Rollback：不啟用；必要時只在新 accepted full base 撤本票 helper/import，保留上游 `ensurePublicContext`、所有 immutable 候選／額度／freeze／反例；不刪鎖、不改已錄史。

本輪只新增本 md/json，未重開 source 探索、probe、模型、network 或 Git。原 audit pins：md `a7229e8c98a7d8c0dd1b4cd922779cfdebd134d49911d6986413dc8ea33112e8`；json `a33b45066ad7e392a79c1dd2569a23d541070774b00e8e3ab5ac139e2990b078`。
