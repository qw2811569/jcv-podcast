# C08 B1/B3 一次獨立覆核

**結論：REJECT。spec compliance：REJECT；task quality：REJECT。只有一項 material blocker：B3 已保留 revision 的歷史續接仍依賴可變的現行研究／writing brief。**

這不否定原 B1／d22／d24 修復，也不是 cap 重設或 foreign bytes 被洗白；是本人要求的新版歷史 context 續接正例未成立。失敗已保存，未補修、未派修、不開第二次 review。

## 身分、spec 與完整性

- 候選 root：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-c08-b1-b3-review-20261023`。
- HEAD `11e0117c149ac22b73984b2d023445261d4aca86`；direct parent `d91390529862a7a1cafe893c1c977aa6738c46d0`；package 的 native session 為 `session_01F2FuA8tiJ6Ssfsa5Vph4yw`。session 身分依既交 package，不另連 Cloud 驗證。
- spec：兄弟檔 `../C08-B1-B3-bounded-work-order.md`，包含 root 對 DESIGN_REVISE 的具體決定；不是原 R1 續修。已讀 `../C08-B1-B3-owner-approved/review-package.json`、所指 owner report.md/json、RED/GREEN 原始 streams 及兩個 drivers。
- `git diff --full-index --binary HEAD^ HEAD` 與原生完整 diff **逐 byte 相同**：206890 B／SHA256 `4233868903d4c9242c63cb14edf303633ee45bedd8104ac9a79bb194c646acec`。只兩個 source/test 與 17 個 native evidence 檔。
- 六 pins exact；四 readonly pins 相對 parent 不變。`pins-before.json`／`pins-after.json` 完全相同，candidate HEAD／乾淨 status 不變；candidate review tree 881 檔（25848536 B）及 controller input package 15 檔（239469 B）的 path+content aggregate 不變。未複製整樹／archive。
- 共用環境 check PASS revision84；physical cwd 為 P3 main，host 為 jcv-code-dev；候選 source/test 全程唯讀。新 fixture 只在 `/tmp`，僅在合成本地 repo 做 fixture 的 git init／origin 設定，不操作候選／main／整合 Git。

## 唯一 material blocker：H1，B3 歷史續接被 current packet／brief 閘住

位置均在 `podcast/tools/lib/podcast-web-session.mjs`：

1. L919–933 先 inspect 現行來源、強制 `packetId === webNormalPacketId(current core)`，尚未辨識既有 reservation／歷史 context。
2. L973 又要求既有 reservation 的原 packet；所以來源合法換版後，舊 packet 過不了前閘，新 packet 過不了後閘。
3. 即使越過上述路徑，L994–996 的 preflight 還從現行 root 讀 writing brief，只有歷史 SHA，未保存可供續接的 brief bytes。這是同一項歷史依賴問題，不另算第二 blocker。

獨立實測：`historical-resume.mjs`，真正 exported consumers、真 fixture producer／writing brief builder／checker，無 checker／runner 注入，Node **v24.13.1**。

| case | 真結果 |
|---|---|
| 控制：真 child SIGKILL 在 reserved 後，來源不變，另一 output 同 raw3 續接 | `CANDIDATE_STAGED_FOR_REVIEW`、resumed=true、budget_consumed=false；沿 winner request；reservation bytes 不變 |
| 反例：相同方式 SIGKILL，之後晚到研究＋真 build/write writing brief（checker=true）＋新 review | 現行 `SOURCE_READY`，新 packet 真正 `PACKET_STAGED`；以原 packet 續接 → `STALE_PACKET`；以新 packet 續接 → `REJECTED_PACKET_MISMATCH` |

反例只有 `r0.json`，reservation bytes 與整個 authority tree 在兩次拒絕後完全不變，readback 為 `LINEAGE_READ`、completed=[false,false]。沒有修改 authority/context/reservation/derived/receipt，也沒改 caller 的信任根；只透過真 producer 更新當前來源。這不是同帳號任意破壞攻擊，不應排除於本 API 的續接契約之外。

spec B3.5 要求 SIGKILL-after-reservation 精確續接、不另買；本次本人指示另明定按 winner reservation 與歷史 context 續接，晚到研究／staged／review 不得偷換。現行實作安全拒絕了偷換，但也讓合法歷史 revision 無法完成；只有恢復舊 current source 才可能通過，未完成要求。owner report 已揭露 current brief 依賴，**揭露不是本票 spec 豁免**。

最小完成條件：既有同 bytes／exact-parent reservation 的歷史續接，須在保留 guard／交易／已錄等邊界下，以 winner reservation 所綁的歷史 context 完成；不能要求晚到但合法的新研究／brief 倒退。本輪未實作或要求他人修補。

## 實測與 quality 判讀

全部原 stdout/stderr/argv/exit 都在本目錄；不是借作者 Node22 綠燈當本機證據。

| 項目 | Node24 結果 |
|---|---|
| 原 isolated driver：author suite，withWorkspace=true | 123/123，fail/cancel/skip/todo 全0，exit0 |
| 原 isolated driver：source-freeze＋web-session，withWorkspace=false | 33/33，fail/cancel/skip/todo 全0，exit0 |
| 原有限 attack driver：同 P 用盡 r0+r1 後換 binding＋anchor＋A | export/stage/readback/plan 全 `AUTHORITY_MIGRATION_REQUIRED`；原 r0+r1 保留，另一 A 無 reservation |
| 同 driver d22、d24：foreign derived＋receipt 重 hash | retry/r1/readback/plan 全 `LINEAGE_DERIVED_INVALID_PRESERVED`；raw3 未變，僅原 r0；合計0/3攻擊接受，exit0 |
| 獨立歷史續接控制／反例 | 控制通過、反例失敗，exit1；詳上節 |

suite 內實跑的 B1 固定選址／override／partial-after-anchor／unknown legacy／兩 process provision race、另一合法 subject r0 均通過。B2 exact-parent CAS、B4 真 selection→brief→freeze→writing prepare/promote→checker 正負例、default-off／guard／已錄／transaction 回歸皆通過。B3 14種 tamper×四出口、跨 process/output 新版 r0/r1、歷史 readback、winner race＋SIGKILL、legacy 具名依賴均通過；原第二 NOOP 會再走 validateLineage。這些有價值，但現有 SIGKILL 測試沒有在 crash 與續接之間合法重建研究／brief，歷史換版測試也只驗 readback／plan，未驗歷史 resume，故156綠不能覆蓋 H1。

source fallback 確認固定 A 的計算先於 binding 比對，provision 不由 consumer 自動呼叫；context 含 research bytes、merge base bytes/absence、prior_adopted、packet core／brief receipt，reservation 綁 digest；完成後由同一 builder 逐 byte 重建三種 derived evidence。未用 stale Graph2026-10-07 的缺節點推斷缺碼。

原 owner Node22.22.0 的三攻擊 RED 是3/3接受、exit1，GREEN是0/3、exit0；新測試檔對舊 source 的缺 export 載入 RED **不算行為 RED**。本輪未重跑舊 source／92原件／old G2。

## 執行誠實性、未驗限制

- `bootstrap-node-path.*`：最初固定 `/usr/bin/node` 不存在，exit127，尚未啟動 suites；改用現有 Node24 絕對路徑後只跑一次完整 direct suites。
- `historical-resume-harness-error.*`：初版 `node -e` 把 JSON 放在 argv[1]，被既有 import 的 isMain/realpath guard 拒絕，未到 reserve／SIGKILL，不算行為 RED。只修**本報告目錄自有 driver**為 `/tmp/*.mjs`，保留錯誤 streams 與原 driver hash，之後才得到上述真 SIGKILL 控制／反例。未改候選 source/test、未以修正候選重跑 review。
- 無模型／子代理／provider／network／credential／VM／部署呼叫。原 isolated launcher fixture 驗 pin，假 CLIs deny，子程序使用清空外界 keys 的環境；這是 fixture 環境隔離，不宣稱 OS 網路 sandbox。
- 同帳號全樹破壞、全鏈一致偽造、mount alias、跨 checkout 合併額度皆未額外驗證，不當作新 blocker，也不保證防禦。
- v1 缺歷史 context 的 `LEGACY_REVISION_CONTEXT_UNAVAILABLE`、authority 搬遷的 `AUTHORITY_MIGRATION_REQUIRED` 仍是具名依賴，未改舊 cap／bytes。新版不是全面禁用，控制正例成立。
- D1–D3／canonical／formal 各自待；沒有帳號/native web 接通或來源已採用宣稱。未做 fullCI、G1/G2、C14、staging／手機／正式／自然交付；原 R1 REJECT 不變。

**最終：REJECT。保存即止，零自動補修。**
