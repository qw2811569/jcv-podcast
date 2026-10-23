# C08 B1／B3 本人核准窄票：native Cloud 實作報告

狀態：`IMPLEMENTED_PENDING_INDEPENDENT_REVIEW`。只是實作交件，不是接受、不是 final freeze。原 R1 REJECT 與 cap 保留；沒有開 R1／R2／I3；沒有派任何 subagent／模型／reviewer。之後由 controller 取回 native commit 與完整 diff，Pi 獨立覆核一次，零自動補修。

## 基底與 pins

- 分支 `claude/c08-b1-b3-web-session-cvehsm`，從 `origin/claude/c08-u27-web-normal-r1-mqyysy` fetch 後在**精確** `d91390529862a7a1cafe893c1c977aa6738c46d0` 建立（初始 cloud checkout 是 p3 整合 HEAD `bb4c4a2`，未使用）。修改前 HEAD 與六 pins 全數吻合。
- Node `v22.22.0`、git `2.43.0`。
- 修改後：四個 readonly pins bytes／SHA 不變；只改兩檔：

| 檔 | before | after |
| --- | --- | --- |
| `podcast/tools/lib/podcast-web-session.mjs` | 57060 / `19491a6d…d034` | 77489 / `f932840c…3a93`（+349 −87） |
| `podcast/tools/lib/podcast-web-session.test.mjs` | 100788 / `ab554d17…7172` | 139720 / `f08315fd…4e7f`（+540 −25） |

完整前後 pins 見 `report.json`。舊 92 份原件、原 REJECT、streams、driver 未動；新 evidence 只在本目錄。

## B1 固定選址與受控 provision

- `resolveFixedAuthorityRoot`：`P=realpath(podcastDir)` 必須是直接的 `R/podcast`；`R/.git` 是 regular file 或 directory（symlink 拒）；`git rev-parse --show-toplevel`（清掉 `GIT_*`）的 realpath 必須等於 R；`git config --local remote.origin.url` 正規化（只認 github.com 的 https／ssh／git／scp 形式）後精確等於 `qw2811569/jcv-podcast`。不往上另找 repo，不用 MODULE_REPO_ROOT。`A=dirname(R)/.jcv-podcast-state/web-normal-authorities/sha256(UTF-8(P))`。
- consumer（export／stage／readback／plan 共用 `resolveLineageAuthority`）：先算 A；無 binding 且無 A → `WAITING_WEB_NORMAL_AUTHORITY_BINDING`；無 binding 但 A 已存在 → `AUTHORITY_PARTIAL_INITIALIZATION`；v1 binding 或 `authority_root≠A` → `AUTHORITY_MIGRATION_REQUIRED`；v2 binding／anchor 都要 exact bytes。全部在任何 packet／journal／reservation 之前。
- `provisionWebNormalAuthority({ podcastDir, approvedBy, approvedAt })`：controller 專用，其他入口不呼叫；不收任何可選 A（`PROVISION_OPTION_REFUSED`）。順序：layout → 既有 binding（他處／v1 → `AUTHORITY_MIGRATION_REQUIRED`，不建空 A；不同設定 → `AUTHORITY_PROVISION_CONFLICT`；同設定 → 唯讀 `AUTHORITY_ALREADY_PROVISIONED`）→ dirname(R) 祖先不得有 `.git` → A 必須不存在或為空（有 anchor → `AUTHORITY_PARTIAL_INITIALIZATION`；其他 → `AUTHORITY_ROOT_NOT_EMPTY_UNKNOWN`）→ mkdir → O_EXCL anchor（失敗 → `AUTHORITY_PROVISION_RACE_LOST`）→ O_EXCL binding。不刪、不覆寫、不重建。
- `REFUSED_OVERRIDES` 另加 `stateBase`、`repoRoot`。

## B3 immutable revision context 與唯一生成器

- 新 reservation 前，在 lineage 內寫 content-addressed、write-once 的 `contexts/<sha256>.json`（`podcast-web-normal-revision-context/v2`）與 `blobs/<sha256>`：packet core（自證 packet_id）、subject 身分、歷史 research exact bytes＋收據、merge base（`cowork/review.md`）exact bytes 或明確 `absent`、兩份 prior_adopted SHA／null、writing brief 收據。全部從 podcast root 真來源讀，research／brief 必須仍等於 inspect 當下 core 的收據。
- reservation／receipt／subject 升為 `podcast-web-normal-lineage/v2`，reservation 綁 `context_digest`。
- `buildRevisionDerived(raw3, context, reservation)` 重用原 `completeSelfReview`＋`mergeReviewMarkdown`；stage 先用 draft 做 preflight，O_EXCL 勝者決定後**重新驗 authority，再以勝者 reservation＋勝者 context** 生成 derived（不沿用輸家 observed_at、request、現行 research／staged／review）。
- `validateLineage`（retry、r1 前置、readback、plan、競爭後第二 NOOP 共用）：先驗每個 reservation 的 context（檔名＝digest＝綁定、exact 序列化、core→packet_id、research／brief 收據、merge base／research blob 重 hash），完成的 revision 由 raw3＋context＋reservation 逐 byte 重建 merged／envelope／receipt 比對。驗證全在 NOOP journal／LINEAGE_READ／承認 cap／新 reservation 之前。
- v1（`podcast-web-normal-staging/v1`）subject／reservation：不認證、不遷移、不改寫；stage／readback／plan 回 `LEGACY_REVISION_CONTEXT_UNAVAILABLE`，plan 照列原 `shared_cap`。

## 測試與證據（本目錄）

| 檔 | 內容 | exit |
| --- | --- | --- |
| `RED-attack-matrix-d913.*` | 新 driver 對 d913 原 source（scratch worktree，未入證據）重放三個原攻擊 | 1（3／3 被接受） |
| `GREEN-attack-matrix.*` | 同 driver 對新 source | 0（0／3 被接受） |
| `RED-new-tests-on-d913-source.*` | 新測試檔放進 d913 worktree 跑 | 1（tests 1、fail 1：載入即缺 `provisionWebNormalAuthority` export；這不是逐例行為 RED） |
| `GREEN-direct-suites.*` | pinned 隔離 driver 跑三個 direct suites | 0 |

RED（d913）實測：B1 換 binding＋anchor 後新 r0 `CANDIDATE_STAGED_FOR_REVIEW`、readback `LINEAGE_READ`、plan `WAITING_CANONICAL_LINEAGE_BINDING`；d22／d24（raw3 未動）retry `NOOP_SAME_INTENT`、r1 `CANDIDATE_STAGED_FOR_REVIEW`、readback `LINEAGE_READ`、plan WAITING。GREEN：B1 四出口 `AUTHORITY_MIGRATION_REQUIRED`、另一 root 零 reservation；d22／d24 四出口 `LINEAGE_DERIVED_INVALID_PRESERVED`，只有原 r0。

GREEN direct suites（實際數字，未借舊 148）：
- withWorkspace=true `run-podcast-author-job.test.mjs`：tests 123、pass 123、fail 0、cancelled 0、skipped 0、todo 0。
- withWorkspace=false `podcast-source-freeze.test.mjs`＋`podcast-web-session.test.mjs`：tests 33（web-session 30、source-freeze 3）、pass 33、fail 0、cancelled 0、skipped 0、todo 0。

web-session 新增 8 例（原 22 例保留並改為經 provision 建立 authority；原本「同一 P 重新 provision 換新 authority」的段落改成每段一份 fixture）：
- B1 固定選址：無 `.git`、外層 repo、`.git` symlink、origin 不符／非 github host、非 `podcast` 名稱都拒；symlink 別名與 `GIT_DIR` 不改變 A；provision override 全拒且不建 A。
- B1 provision：同設定 ALREADY、不同設定 CONFLICT、移走 binding 後重 provision 為 PARTIAL（不重置）、anchor 後中斷的 partial（四入口＋重 provision 皆 PARTIAL、bytes 不動）、非空未知 A、既有 v1／他處 v2 binding（MIGRATION_REQUIRED、不建 `.jcv-podcast-state`、舊原件不動）。
- B1 provision 兩真 process 競跑：恰一個 PROVISIONED，另一個具名不寫，之後 consumer 正常 r0。
- B1 同點攻擊：r0＋r1 後換自述 binding＋anchor＋authority → export／stage／readback／plan 全 `AUTHORITY_MIGRATION_REQUIRED`；同 A 換 binding_id＋改 anchor → fail closed；還原後仍 `REJECTED_REVISION_CAP`；另一合法 subject 正常 r0。
- B3 攻擊矩陣 14 例 × 四出口全拒且 authority tree 不變：d22、d24、review_append／prior_adopted／observed_at 改後重 hash receipt、context 原地改、context 缺、research blob 改、merge base／core／writing brief／research 收據整條重 hash、raw3 改、reservation context_digest 換。每例攻擊前先驗同版 pristine LINEAGE_READ／WAITING／NOOP。
- B3 新版 pristine r0／r1：兩個真 child process、兩個 output root；跨 output 同 bytes exact-parent NOOP；重建 current research／review.md／staged 稿後仍按歷史 context `LINEAGE_READ`，derived 的 prior_adopted／brief／request／observed_at 與 context／reservation 一致並過原 validator。
- B3 勝者續接：輸家已擷取 context 後，hook 內 review.md 換版、勝者 reserve 後 crash；輸家續接用勝者的 request／observed_at／context merge base；之後第二 NOOP。SIGKILL-after-reservation：換內容拒、同 bytes 換 output 續接不另買，用被殺 child 的時間與 request。
- B3 legacy v1：v1 形狀 r0 → stage 同 bytes／新 r1、readback、plan 全 `LEGACY_REVISION_CONTEXT_UNAVAILABLE`，原 cap 照列，tree 不變。

原 B2（r0/null、r1/exact-parent 同 bytes NOOP；錯／舊 parent 不消耗）與 B4（真 selection→brief→freeze→writing prepare→promote→checker→packet／r0 正例與週五反例）原測試照跑通過。

Driver：`run-author-isolated.mjs` 複製自 `cloud/C08-U27-web-normal/run-author-isolated.mjs`（與派工 pinned 文字相同），只把 import 深度從 `../../../../tools` 改成 `../../../../../tools`（本目錄深一層）；未改受測 import／checker、未 skip。`c08-b1b3-attack-matrix.mjs` 是新的獨立有限矩陣 driver，不是 review，也不是舊 G2。

未執行：npm install、full CI、任何網路（market／FinMind／ASR／Notion／VM／deploy）、模型／launcher、G1／G2、final freeze、真機 provision。測試與 driver 結束後 `~/.jcv-podcast-state` 不存在、真 podcast root 無 binding 檔。

## 缺口與具名依賴（未解鎖）

- `AUTHORITY_MIGRATION_REQUIRED`：已用 v1／他處 authority 搬進固定 A 不在本票，兩端原件都不動。
- `LEGACY_REVISION_CONTEXT_UNAVAILABLE`：v1 lineage 沒有可認證歷史 context；保留 cap／bytes，不再 reserve；不假造舊版來源可驗。
- 同 OS 帳號同時刪掉 A 與 binding 再 provision 可得新零額度；依 B1.5 這是任意檔案破壞，不在程式選址邊界內。
- 完全一致地重寫 context＋blob＋reservation＋derived＋receipt（例如每處都換 prior_adopted）可自洽，沒有外部 anchor 時偵測不到；破壞 core↔packet_id、research／brief 收據或 derived 重建的整條重 hash 都會被拒（已測）。
- bind mount 等掛載別名得到不同 realpath P、不同 A，不支援；symlink 別名同一 A（已測）。
- runtime 需 git binary；缺 git → `AUTHORITY_REPO_INVALID`（fail closed）。origin 只認 github.com 形式，proxy／mirror URL 一律 `AUTHORITY_REPO_IDENTITY_MISMATCH`。
- 續接未完成 reservation 時仍以現行 podcast root 的 brief／checker 跑 preflight（brief SHA 必須等於 context）；若現行來源已變，續接 fail closed 而不完成（cap 保留、不另買）。
- race 輸家的 orphan context 留在 `contexts/`（content-addressed、不被引用、不被信任）。
- 新測試檔在 d913 上的 RED 是模組載入失敗，不是逐例行為；行為 RED 是攻擊矩陣。
- fixture 全為 LOCAL SYNTHETIC（本地 `git init`＋origin 設定，無網路、無 commit），不是帳號／native／formal。
- D1–D3、canonical 切換、C14 最終同樹 CI／staging／手機／正式部署／自然交付都不因本票解鎖；正式 VM／Mac 設定仍須另核原生狀態。
