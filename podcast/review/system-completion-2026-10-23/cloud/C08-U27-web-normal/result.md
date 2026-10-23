# C08-U27-WEB-NORMAL-1｜Cloud owner 實作結果

**狀態：IMPLEMENTED_REVIEWABLE_STAGING_PENDING_INDEPENDENT_PI。** 這是 accepted full base 上一輪、可 review 的預設關閉 staging 工程；不是 ACCEPTED／ADOPTED／READY，也不是 native web 接通、帳號 installed、recording-ready、formal 或 canonical 主筆切換。D1／D2／D3 與 canonical binding 各自仍是具名 WAITING。

## Git

| 項目 | 值 |
|---|---|
| repo／branch | `qw2811569/jcv-podcast`／`claude/c08-web-normal-staging-6r1bfh` |
| accepted full base（branch 起點） | `4007ccae9346d9bab18d9ca03f5e3fd75c13f62d` |
| code commit（6 檔） | `b5b1b1baf6765c6a73f10865c57a90d8c7ac937a` |
| 完整 diff | `git diff 4007ccae… b5b1b1ba…`；`C08-diff-from-base.patch`（141524 bytes，sha256 `7b1508e8a2de544e4c87460ceeeb8fa1f1b79e76aa86fae66d16898806fedbdf`） |
| 規模 | 6 files，+2254／−49；只改 3 production＋3 direct test |

證據 commit 是 code commit 的子 commit（加入本目錄）；未 merge、未開 PR。

## 開工前 pin readback

開工時 HEAD 等於 base。manifest 31 項（4 個預定新檔 absent、2 個 owned 既有檔、14 個唯讀 source context、6 個 context 文件、C05/C06 與 C03 root receipt、C03 與 C05 source pins）都以 `git cat-file` 與工作樹 bytes 讀回，bytes／sha256／blob 全部相符。到 code commit 時唯讀 context 都沒變，改到的只有 6 個 owned 路徑（逐項值見 `pin-readback.json`）。六份 context 文件已全文讀過（兩份 audit JSON 只當歷史脈絡）。C03 pins 沒有變動。

## 實作

- **`lib/podcast-source-freeze.mjs`**：從 author job 原 closure 逐行抽出 `freezeResearchSources`。錯誤字串、收據欄位與順序、`freezeBoundMethods`、IMAP refs、rollback 責任都不變；錯誤類別、safeFile、fingerprint、record 與 `sourceFreezeFile` 改由 caller 注入，所以檢查時點也不變。另外新增唯讀的 `inspectSourceFreeze`：缺 freeze 時回 `WAITING_SOURCE_FREEZE`，不會補凍結。
- **`run-podcast-author-job.mjs`**：只改成 import 共用 helper，並移除不再使用的 import。C05 `ensurePublicContext`／`publicContextIdentity` 區塊與 `readPublicReleaseContext` 和 base 逐位元相同，由測試 pin 住。
- **`lib/podcast-web-session.mjs`**：
  - 預設關閉，寫檔入口一律要求 `enabled === true`；tick、inbox、author、handoff 都沒有 import 它。
  - output root 必須是明示的絕對真目錄：拒絕 symlink 與 alias，不可與 podcast root 或本 repo 重疊，不可在任何 git 工作樹內，也不可與 caller 指定的受保護 root 重疊。
  - podcast root 全程唯讀，不取 guard。
  - 來源只認原 producer 的 brief、freeze、方法快照，以及真 `inspectCoworkHandoff` 回報的狀態。研究階段要週三 1 件、週五 3 件，未齊就回 `WAITING_RESEARCH`；尚未 writing prepare 回 `WAITING_WRITING_PREPARE`。
  - packet 逐件 SHA／bytes readback，packet_id 由內容決定。
  - raw3 的 exact bytes 不可變。程式只補 `schema_version`、`episode`、`sources` 三個完整性欄；主筆已填的值不同就拒絕，四問、anchor、lessons、reviewed_at、findings 與散文都必須由主筆提供。
  - 合併沿用原 `mergeReviewMarkdown`，preflight 走真 `checkStagedContent`。
  - normal lineage 的 subject 是 `normal-author:<ep>:<date>:<slot>`。O_EXCL reservation：r0 之後只能有一次 exact-parent r1。同 bytes 重送不論 request ID 都回 NOOP；r2、錯 parent、舊 parent、競收輸家一律拒絕，不覆寫既有檔案。
  - crash 後保留 reservation、原件與 journal，以同一份原件精確續接；外來改動或損壞的 lineage 保留現場並 fail closed。
  - 產出只有可 review 的 `cowork-inbox/1` envelope plan 與收據，claims 全部為 false。
  - `planCanonicalCutover` 永遠回 `WAITING_CANONICAL_LINEAGE_BINDING`；遇到同 subject 的第二個 counter 回 `REJECTED_SECOND_COUNTER`。
  - 帶 actor 或 replay 一律拒收；EP65 回 `GAP_EP65_ORIGINAL_COMPARISON_ROUTE_ONLY`，非 EP65 的 comparison 回 `GAP_COMPARISON_UNSUPPORTED`。
  - native 申報只做分類，一律維持 WAITING。

## 測試

規劃命令（原樣）：`node --test podcast/tools/lib/podcast-web-session.test.mjs podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/run-podcast-author-job.test.mjs`

- **原樣執行：exit 1，140 個測試中 139 pass、1 fail。** 失敗的是既有 pinned local-launcher 測試（`run-podcast-author-job.test.mjs:902`），原因是 `PODCAST_WORKSPACE_ROOT_UNSET`，base 上同一測試也以同樣原因失敗（`base-author-raw-summary.txt`）。該測試沒有被刪除、跳過、改名或放寬。**整組不算 green。**
- **既有 isolated runtime routing：exit 0，140/140。** 用 `test-isolated-runtime.mjs` 的匯出函式，照 `runtimeGroups()` 分兩組：author 檔帶 workspace，123/123；兩個新檔不帶 workspace keys，17/17。只跑這三檔，不是 full core。driver 是 `run-author-isolated.mjs`。
- 完整 stdout／stderr／exit 都在 `test-planned-command.*` 與 `test-isolated-routing.*`。
- 凍結等價測試的 mutation check：三種語意改動（created_by、移除 rollback、drift 改成 return false）都讓測試變紅；helper 已還原（sha256 `bfd573339d94c2094384b3c613d052198b968040fac1eb94192a2a204e939c7e`）。
- 沒有做的事：npm install、full CI、network、FinMind、VM／remote、模型或 launcher 呼叫。

Fixture 為 **LOCAL SYNTHETIC**：上游 raw producer 的輸出逐字複製自 `build-cowork-brief.test.mjs` 的 fixture builders；之後全部走真 producer 與真 consumer。週五 selection validation 用的是既有 brief 測試同一個 `stubVerifier`。

## 具名限制

1. 正向路徑只有本地合成的 EP58 週三／週五 fixture，沒有使用 native 或正式來源包。
2. 週五兩份事件 JSON 的語意驗證不在 staging 重跑；staging 只做 bytes readback 與 writing brief 綁定，語意驗證屬原 promote／inbox 路徑。
3. 凍結等價測試沒有 IMAP 綁定的 fixture；IMAP 分支由抽出碼與原碼逐字相同來保證。
4. 帶 `voice_revision` 的稿回 `GAP_VOICE_REVISION_UNSUPPORTED`。
5. 原樣命令在沒有 `PODCAST_WORKSPACE_ROOT` 的容器內不是 green，經 routing 才是 green。
6. `planCanonicalCutover` 只能看到傳入的 staging roots，本票沒有 canonical consumer。
7. envelope 的 `request_id` 可能是 null；它只是 plan，從不投入 live inbox。

## 下一步

由 root 對 code commit 的完整 diff 做獨立 Pi review：一次 review，最多一次同點修正。不做 I3／integration3；D1–D3 與 canonical binding 維持 WAITING。
