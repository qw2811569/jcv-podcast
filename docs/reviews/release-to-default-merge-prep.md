# release 合回預設分支：準備（JP-82，JP-74 清單第 6 項）

查核時間：2026-11-25（三）11:50 起（Asia/Taipei），開發機 jcv-code-dev。
基準：release `e87d9e54`、預設分支 `93b58b24`、整合分支 `4110c65b`。

## 結論

**PR 準備好了，但現在還不能合。** 草稿 PR 是 [#177](https://github.com/qw2811569/jcv-podcast/pull/177)，沒有衝突。要等 v8 部署驗收過、JP-81 和本票進 release 後補齊一次、CI 綠，才由本人按 **Create a merge commit**（真的合併，保留兩邊歷史）。

- 直接合會有 40 個檔衝突，**全部是假衝突，真衝突 0**。JP-74 昨天算是 34 個，release 又進了 6 個 PR，所以變多。
- 所以另開一支整合分支 `integration/release-to-default-20261125`，先把衝突解完。結果＝release 的內容，加上預設分支獨有的 `docs/data-archive/2026-11-22.md`，沒有別的差異。
- 這次合併不碰 `podcast/data`、`podcast/ep*`、registry，也不會刪掉預設分支現有的任何檔。

## 合併前條件（全部成立才按）

1. **v8 部署驗收過**。目標 `800456ec`，說明見 `docs/reviews/p3-next-deploy-target-v8.md`，實際操作卡是開發機 `.tmp/deploy-p3-800456ec-v8/RUNBOOK.md`（不進 Git）。沒過就不合，PR 留草稿。判準照操作卡訂，下面兩項都有收據才算過：
   - 操作卡第 7 節「要看到」的全部：`DEPLOYED_VERIFIED`；正式機的 release_sha 是 `800456ec`；原本 active 的 6 支排程都有 NEXT；`jcv-podcast-postrecord.timer` 仍 inactive；沒有 `transcript-drive`、`tuesday-scorecard` 這兩支；`jcv-podcast@release.service`（排程，不是 Git 的 release 分支）在 resume 之後自然跑一次，`Result=success`、`ExecMainStatus=0`。
   - 操作卡第 7.1 節「要看到」的全部：錄音預檢已換成週三、週五 18:52 與 21:20，active 仍剛好 6 支。只有 `DEPLOYED_VERIFIED`、沒換排程，不算過。

   第一個錄音日 21:20 的自然結果（7.1 節最後一段）不列為這次合併的條件；本人要等也可以。
2. **JP-81、JP-82 都已進 release**。JP-81 收 `.gitignore` 和交付看板（JP-74 第 3、4 項），JP-74 規定第 6 項排在它後面；不等的話，合併後第 7 項會卡在看板。
3. **整合分支補齊到當時的 release 最新版**（見「補齊」）。現在的 #177 只到 `e87d9e54`，不含本文件和 JP-81。
4. **補齊後的同一個 commit，CI 的 `fast` 和 `app-python313` 都綠**。草稿 PR 只會自動跑 `fast`；`app-python313` 要另外手動觸發，只按 Ready for review 不會跑到它（那時只跑很短的 `merge-syntax`）。

**按之前由 Assistant 再核一次**（補齊當天和按的當天可能不同天）。先更新本機記錄，再看兩邊都已包含在整合分支裡：

```bash
git -c gc.auto=0 fetch origin migration/podcast-standalone-20261007 release/p3-drive-flow-v3 integration/release-to-default-20261125
git merge-base --is-ancestor origin/migration/podcast-standalone-20261007 origin/integration/release-to-default-20261125 && echo DEFAULT_OK
git merge-base --is-ancestor origin/release/p3-drive-flow-v3 origin/integration/release-to-default-20261125 && echo RELEASE_OK
git rev-parse origin/integration/release-to-default-20261125
gh pr view 177 --json headRefOid --jq .headRefOid
gh run list --workflow podcast-ci.yml --branch integration/release-to-default-20261125 --event workflow_dispatch --limit 1 --json databaseId,headSha,conclusion
```

要看到 `DEFAULT_OK`、`RELEASE_OK`，而且後面三條的 SHA 相同、`conclusion` 是 `success`；再用 `gh run view <databaseId> --json jobs` 確認 `fast` 和 `app-python313` 都是 success，不是 skipped。少一個就先重新補齊，不要按。

注意範圍：v8 只裝到 `800456ec`。release 在它之後的 commit 會一起進預設分支，現在只有 `e87d9e54`（JP-79，只改 3 份文件）。

## 本人要按的那一步

條件都成立後，打開 [#177](https://github.com/qw2811569/jcv-podcast/pull/177)：

1. 按 **Ready for review**（草稿不能合併），等 `merge-syntax` 變綠。真正的測試是上面條件 4 那一輪，不是這個。
2. 按合併按鈕旁的箭頭，選 **Create a merge commit**，再確認。

**不要按 Squash，也不要按 Rebase。** Squash 會把整批 commit 壓成一個，兩邊失去共同歷史，以後又會冒出假衝突。模擬過：同樣是之後在 release 改一行，用 merge commit 合是 0 衝突，用 Squash 合是 1 衝突。

按完請 Assistant 核對 #177 自己的合併 commit（不看分支最新一筆，因為之後可能有別的 PR 進來）：

```bash
git -c gc.auto=0 fetch origin migration/podcast-standalone-20261007
gh pr view 177 --json mergeCommit,headRefOid --jq '.mergeCommit.oid, .headRefOid'
git log -1 --format=%P <上一條第一行的 SHA>
```

最後一條要印出兩個編號，第二個等於上一條第二行的 headRefOid。只有一個，或第二個不對，代表不是用 merge commit 合的（可能按成 Squash 或 Rebase）：不要 force push 補救，先停下來回報。用舊 PR 對過這個判法：#85 是 merge commit，兩個編號、第二個等於它的 head；#143 是 Squash，只有一個。

這次合併只會多跑一次 CI：workflow 沒有排程、沒有部署步驟。開發機的 P3 排程跑釘版資料夾（依據 JP-74 第二、四節），正式機另案部署，都不會跟著變。

## 補齊（合併當天，請 Assistant 叫做的人照這個做）

為什麼要補：release 還會進 JP-81、JP-82，整合分支不會自己跟上。**不能走一般的 Herdr 票合併**，因為 Herdr 把每張票 squash 進 release，合併歷史會不見；JP-48（#150）就是這樣，分支裡明明有 merge commit `d766fa0d`，進 release 變成單一 parent 的 `875085f5`。

在一個新的 worktree 裡，把下面存成檔案（例如 `catch-up.sh`）用 `bash catch-up.sh` 跑。任何一條不符就停，不會跑到 push：

```bash
set -euo pipefail
B=migration/podcast-standalone-20261007
R=release/p3-drive-flow-v3
I=integration/release-to-default-20261125
stop() { echo "STOP：$1"; exit 1; }
git -c gc.auto=0 fetch origin "$B" "$R" "$I"
git switch --detach "origin/$I"
git -c gc.auto=0 merge --no-ff -m "merge: 補齊到 release 最新版" "origin/$R" || stop "補齊有衝突"
git merge-base --is-ancestor "origin/$B" HEAD || stop "預設分支有新 commit，先看內容"
extra=$(git diff --name-status --no-renames "origin/$R" HEAD)
[ "$extra" = "$(printf 'A\tdocs/data-archive/2026-11-22.md')" ] || stop "和 release 的差別不是只有封存索引：$extra"
gone=$(git diff --name-only --no-renames --diff-filter=D "origin/$B" HEAD)
[ -z "$gone" ] || stop "會刪掉預設分支的檔：$gone"
echo "CHECKS_OK $(git rev-parse HEAD)"
git push origin "HEAD:refs/heads/$I"
gh workflow run podcast-ci.yml --ref "$I"
```

這段演練過（抽出文件裡的原文，本票分支代替未來的 release，拿掉 fetch、push、觸發 CI 三行，跑完移除暫存 worktree）：正常會到 `CHECKS_OK`；預設分支多一個 commit、release 少一個檔、補齊有衝突，三種都會 `STOP`，不會跑到 push。照下面的做法加一行、改清單後，預設分支多一個 commit 的情況也能到 `CHECKS_OK`。

停在「預設分支有新 commit」時：先看內容。確定要保留，就在腳本的 merge 那行下面加一行，再把允許清單改成當時逐檔核過的預設分支獨有檔，重跑整支腳本（不要在 worktree 手動併，腳本一開頭會切回去）：

```bash
git -c gc.auto=0 merge --no-ff -m "merge: 併入預設分支新 commit" "origin/$B" || stop "併預設分支有衝突"
```

停在「會刪掉預設分支的檔」時，逐檔確認是 release 的票刻意刪的才放行。停在衝突就回報，不要自己選邊。

push 是一般 push，不用 force。補齊後 #177 會自動更新，`fast` 自動跑，最後一行補跑 `app-python313`。

## merge-tree 結果

只算不合；都在本機跑。

| 試算 | 結果 |
|---|---|
| `git merge-tree --write-tree origin/migration/podcast-standalone-20261007 origin/release/p3-drive-flow-v3` | exit 1，40 個檔衝突（29 個內容衝突、11 個兩邊都新增），共同祖先停在 11/1 的 `9e783800` |
| 同上，改成 `-X ours`（衝突以 release 為準，release 放前面） | exit 0；結果樹 `7ad386c3`，和 release 只差 `docs/data-archive/2026-11-22.md`（＋25 行） |
| 預設分支 ← 整合分支 `4110c65b` | exit 0，0 衝突，結果樹也是 `7ad386c3`；改 55 檔、新增 44 檔、刪 0 |
| 補齊：整合分支 ← 模擬的 release 新 commit | exit 0，0 衝突 |
| 補齊：整合分支 ← JP-81 施工中的分支 `bad470ec`（`.gitignore`、看板、容量退休文件） | exit 0，0 衝突 |
| 合完之後再同步（merge commit） | exit 0，0 衝突 |
| 合完之後再同步（如果按成 Squash） | exit 1，1 衝突 |

### CI（整合分支 `4110c65b`）

| 觸發 | `fast` | `app-python313` |
|---|---|---|
| 開草稿 PR 自動跑（[45543246747](https://github.com/qw2811569/jcv-podcast/actions/runs/45543246747)） | success（完整版） | skipped（草稿不跑） |
| 手動觸發（[45543275710](https://github.com/qw2811569/jcv-podcast/actions/runs/45543275710)） | success（完整版） | success |

GitHub 判定 #177：`MERGEABLE`、`CLEAN`、草稿。

### 為什麼都是假衝突

- 逐檔比雜湊：40 個衝突檔在預設分支上的版本，**每一個 release 歷史裡都出現過**，release 現在的是後來的版本。所以每個都以 release 為準，不會丟掉預設分支的內容。
- 兩邊都有但內容不同的檔共 55 個，其中 2 個的預設分支版本不在 release 歷史裡：`AGENTS.md`（release 只多一行 Playwright 說明）、`podcast/tools/dev-channel-tools.test.py`（release 把 CI 時限由 6 改 20 分，JP-47）。這 2 個沒有衝突，自動合併的結果等於 release 版，都是 release 較新。
- 預設分支獨有的檔只有 #169 的封存索引，已保留。
- 根源：#143（release → 預設）和 #150（預設 → release）都被 squash。#143 的結果 `f8aa2aad` 和來源 `5fb9cac0` 兩棵樹完全相同，內容進來了，歷史沒進來。

### 40 個衝突檔怎麼解

全部取 release 版，沒有一個需要手動改：

- `.github/workflows/podcast-ci.yml`
- `deploy/`：`install-drive-feed.py`、`vm-runtime-manifest.json`
- `docs/reviews/JP-6-recording-preflight.md`
- `podcast/method/`：`app-card-rules.md`、`app-writing-rules.md`、`delivery-contract.md`、`source-manifest.json`
- `podcast/skills/desktop-writer/SKILL.md`
- `podcast/tests/test_postrecord_transcript.py`
- `podcast/tools/`：`check-desktop-writer-sources.test.py`、`ci-workflow-shape.test.mjs`、`drive-agent-route.test.py`、`drive-cycle.py`、`drive-cycle.test.py`、`drive-native-adapter.test.py`、`drive-session.test.mjs`、`finmind-research-guard.test.mjs`、`friday-flow.test.py`、`install-drive-feed.test.py`、`lib/drive-native-adapter.py`、`lib/drive-session/formal-reader.py`、`lib/drive-session/formal-reader.test.py`、`podcast-recording-preflight.mjs`、`podcast-recording-preflight.test.mjs`、`podcast-recording-preflight.app-candidate.test.mjs`、`podcast-recording-preflight.auto-inputs.test.mjs`、`postrecord-boundary.mjs`、`prepare-drive-session.mjs`、`previous-friday-inventory.json`、`read-drive-formal-inputs.mjs`、`read-drive-formal-inputs.test.mjs`、`run-postrecord-transcript.py`、`run-temporary-vm-lane.test.mjs`、`sync-transcript-to-notion.mjs`、`sync-transcript-to-notion.test.mjs`、`wait-drive-session.py`、`wait-drive-session.test.py`
- `scripts/ci/`：`test_ci_budget_workflow.py`、`test_hosted_routing.py`

## release 多出來的 200 個 commit 是什麼

69 個主線節點，其餘是各 PR 內部的小 commit。

| 期間 | 節點 | 內容 |
|---|---|---|
| 11/2 | 16 | #86–#95、#98–#103：G1–G17 收尾（告警、週榜、圖卡收件、IG 巡查、舊流程退場） |
| 11/5–11/8 | 8 | #111、#113–#115、#118–#121：feed 容量、週五流程、逐字稿程式寫頁尾、保證金上傳、podcast-episode 備援 |
| 11/11–11/17 前段 | 14 | #108、#122、#123、#125、#127、#128、#133、#135、#137、#139–#142、#144：JP-2、3、7、34、35、37、38、39 和同期窄修 |
| 11/17 後段–11/18 | 8 | #145–#151、#153：JP-42、44、47、48、52、54 和同期窄修 |
| 11/19–11/23 | 17 | #152、#154–#168、#170：JP-51、53、55、56、58、59、60、63–70、72、73 |
| 11/24–11/25 | 6 | #171–#176：JP-74–79（盤點、部署包、補文件、部署控制器、錄音預檢、v8） |

前三列 38 個節點的內容，11/17 已經由 #143 進過預設分支，只是歷史沒進。真正新的是後三列 31 個節點，合起來就是 #177 的 99 個檔、＋10378／−272。

## 合併後：主工作目錄（JP-74 第 7 項）

第 7 項要本人另外勾，本票沒做。照 `docs/reviews/jp74-p3-uncommitted-inventory.md` 第 24 行與第 74–79 行，順序是：

1. 確認 #177 已由本人合併，而且**看板、codex56 報告、`owner-directive.md` 都已在預設分支**。只在 release 不算，不然更新後看板段落會從主工作目錄消失。
2. 第 5 項的 3 筆可丟檔最晚在這裡處理（另外勾）。
3. **同一步內**做完：還原 `SKILL.md` 和看板、移走 2 份本機副本、更新到最新預設分支。
4. **`SKILL.md` 不能提早還原**。還原後到更新前，緊急備案會用到 11/13 以前的舊版：沒有 R077 流程，還會引到錯的集號。

今天唯讀比對過，會擋住更新的正好是這 4 個檔：

| 主工作目錄的檔 | 和整合分支比 | 怎麼處理 |
|---|---|---|
| `.claude/skills/podcast-episode/SKILL.md` | 相同（`e8a280ac`） | 和更新同一步還原 |
| `docs/superpowers/plans/2026-10-23-podcast-delivery-board.md` | 不同，等 JP-81 | JP-81 進來後先核對沒有少段落，再還原 |
| `docs/reviews/2026-10-31-codex56-ledger-retry.md` | 不同，本機少文末一行 | 移走本機那份，不要蓋回來 |
| `podcast/review/system-completion-2026-10-26/desktop-ready/owner-directive.md` | 相同（`dac6a1c0`） | 移走本機那份 |

## 如果要反悔

- 合併前：關掉 #177 就好，release 和預設分支都沒動過。
- 合併後：**先停下來問本人，不要自己撤。** 撤回只能從最新的預設分支開分支做，PR 的 base 也是預設分支，由本人合。**不能走一般 Herdr 票，也不要在 release 上跑 `git revert`**：Herdr 票會合進 release，等於撤錯分支。模擬過，同一個撤回在 release 上不會有衝突、直接套上去，拿掉 99 個檔的新內容（約 1 萬行），沒有東西會擋。

## 本票自己的失誤

- **開工第一個 `git fetch` 沒關自動整理，觸發了一次背景 gc（清沒人指到的舊物件）**，JP-74 說過第 13 項決定前先別跑。可能刪掉沒有 ref、又超過兩週的鬆散物件，刪了哪些沒有紀錄。事後查：JP-74 有列編號的 7 個舊 commit 都在，`git fsck --connectivity-only` 沒有缺件；另外 22 個沒列編號，無法逐一核對。之後會觸發整理的指令（fetch、commit、merge）都加了 `-c gc.auto=0`。
- 模擬和演練用的幾個 commit 沒有任何 ref 指到，只留在本機物件庫，不影響分支。

## 審查

第 2 輪（Claude，唯讀，審 `67437633`）：0 blocker、1 major、3 minor，全部已改。major 是撤回那段沒寫要在預設分支做，照一般 Herdr 票會撤到 release（第 1 輪就在，第 2 輪才抓到，已用模擬證實）；minor 是 v8 判準少兩項、合併後核對看錯對象、按之前沒再核一次。第 1 輪五條確認都修好。

第 1 輪（Claude，唯讀，審 `f5083e5a`）：0 blocker、1 major、4 minor，全部已改。major 是按完合併後的核對沒先 fetch，會誤報按成 Squash；minor 是補齊檢查擋不住 push、v8「驗收過」沒判準、沒寫怎麼核同一個 commit 的 CI、JP-74 出處行號不全。審查者獨立重算了整合 commit 的樹與 parent、真衝突 0、節點與 PR 號，都相符；`merge-tree` 本身在它的權限裡跑不了。啟動器不收任務單的 `--tools` 與 `dontAsk`，改用它接受的 `--permission-mode plan`。

## 沒做、沒證明

- 沒有合併、沒有按 Ready for review、沒有 push 預設分支或 release、沒有 force push、沒碰正式機。
- v8 部署還沒做，驗收結果不知道。
- CI 綠只證明 `4110c65b`；補齊後 head 會變，要重看。
- 主工作目錄的更新步驟沒有演練，只做了唯讀比對。
- GitHub 上的分支保護設定讀不到（方案不支援，HTTP 403），所以按錯 Squash 不會被系統擋。
