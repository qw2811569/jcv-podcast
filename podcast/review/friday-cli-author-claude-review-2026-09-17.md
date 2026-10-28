# Friday CLI 接線反讀（只讀複審）

- 反讀者：Claude（本機 CLI，只讀，未改任何 production 檔）
- 當下：2026-09-17(Thu) 15:34 CST／Taipei 2026-09-17(Thu)。上一輪 stdout 寫 Wednesday 是我的錯字，本份以 Thursday 為準。
- 根：`/Users/chenkuichen/app/test`；被審檔住 `docs/self-media/podcast/`（gitignored，`git status` 看不到，所有證據用檔案系統與實跑取得）
- 唯一寫入：本檔 ＋ `/Users/chenkuichen/app/test/.tmp/cowork-no-vm-20260917/witness-delivery-ignores-author-marker.mjs`（tmpdir fixture，跑完自刪）

---

## 0. 先回答 root 指名的兩個問題

### 0.1 「不把 author marker 加進 inspectCoworkHandoff」— 我前輪的建議錯，root 對，我撤回

我上一輪建議「inspect 與 consumer 兩處都加」。root 的反駁成立，我具體驗過自鎖路徑：

`run-podcast-author-job.mjs` 在 `openTransaction()`（:381、:435）**之後**還要再呼叫 `inspect` 四次（:405 取鎖後重驗、:424 研究輪後、:448 prepare 後、:471 寫稿輪後）。若 `inspectCoworkHandoff` 認 marker 而回 `AUTHOR_TRANSACTION_BLOCKED`：

- :424 的結果不在 `['RESEARCH_REQUIRED','RESEARCH_REPAIR_REQUIRED']`（:425）也不是 `WRITING_PREPARE_REQUIRED`（:433）、不是 `SELF_REVIEWED_DRAFT`（:451），會一路掉到 :473 `observed.state !== 'SELF_REVIEWED_DRAFT'`，status 寫成 `AUTHOR_TRANSACTION_BLOCKED` 直接 return。
- 也就是主筆一開交易就把自己的下一次 inspect 判死，**且 marker 留著、window 額度已用掉**，第二個 window 進來 `ownMarker=true` 接手後同樣在第一次 inspect 後死掉。永久卡住。

所以：**ACCEPT，marker 不得進 `inspectCoworkHandoff`**。正確落點是各 consumer 自己在進場前 lstat 一次（cards 就是這樣做的），這跟 inspect 無關。

### 0.2 `source_register` 是不是硬寫 ep54 — 不是，確認由 published Friday chain 推導

`check-friday-events.mjs:388 previousFridaySource()`：從 `contract.registry.previous_published_episode` 開始，沿 registry 的 `previous_published_episode` 往回走，每一跳都驗 entry 存在、`entry.episode < contract.episode`、`status === 'published'`，第一個 `slot_type === 'fri'` 的就是來源，路徑 `${cursor}/event-forward-register.json`（:422）。有環偵測（:398）、走到底沒有就 `找不到上一個 published Friday`。

全檔唯一硬寫的集號是 `LEGACY_EP48_PATH = 'ep48/每週台股大小事/calendar.json'`（:36），只在 `cursor === 'ep48'`（:418）生效，那是 EP48 凍結的舊 calendar 檔名，屬既有 legacy 分支。**沒有任何 ep54 硬寫**。`:524` 再把 `review.source_register.path` 與這個推導值做 exact 比對，`:530` 比 SHA。

---

## 1. P1（兩條；第一條在我審的過程中被 root 現場修掉了，下面留雙側證據）

### P1-1 ✅ 已修（15:33 現場落地）：delivery lane 原本沒讀 author marker

**原狀況**：`run-podcast-card-job.mjs:112-118` 會 lstat `cowork/author-transaction.json` 並回 `AUTHOR_TRANSACTION_BLOCKED`；`run-podcast-delivery-job.mjs` 整支對這個檔零引用。marker 自己的內文寫的是「所有 consumer 停止消費 staged」（`run-podcast-author-job.mjs:363` markerBody.note），delivery 是 consumer，而且它會採用 canonical、寫 Notion、燒兩輪付費互審。

**root 原本的理由「guard 本來就擋 delivery 寫入」只在主筆執行中成立**。可達的反例是 `AUTHOR_CHILD_FAILED`：主筆子程序把整份稿寫完才撞 45 分鐘 timeout（`runAuthorChild` 回 code 124），於是

- `:396-401` status＝`AUTHOR_CHILD_FAILED`、throw
- catch 的 regex `/^AUTHOR_(GROUP_ALIVE|CHILD_FAILED)$/` 命中，不覆寫
- finally `:507` 條件只排除 `AUTHOR_GROUP_ALIVE`，所以**guard 被釋放**
- marker 仍在，inspect 卻已經是 `SELF_REVIEWED_DRAFT`

**witness（同一支腳本，修前修後兩側）**：

```
# 修前（15:33 之前的 run-podcast-delivery-job.mjs）
author status        = AUTHOR_CHILD_FAILED
marker present       = true
writer guard held    = false
inspect state        = SELF_REVIEWED_DRAFT
delivery status      = WRITING_REVIEW_REQUIRED
paid models 派出     = ["launch-claude.sh"]      ← 付費模型真的被派出去

# 修後（現行 tree）
delivery status      = AUTHOR_TRANSACTION_BLOCKED
paid models 派出     = []
```

腳本：`.tmp/cowork-no-vm-20260917/witness-delivery-ignores-author-marker.mjs`（用真 `runAuthorJob` ＋真 `acquireGuard/releaseGuard` ＋ stub runner／notionClient，fixture 在 tmpdir）。

**現行修法我複核過，接受**：`run-podcast-delivery-job.mjs:154-158`，放在 `NOT_DUE` 之後、`inspect()` 與 `acquire()` 之前，`ENOENT` 以外的 error 往上拋（fail closed），形狀跟 cards 那支一致。

### P1-2 ❌ 未修：`com.jiucai.podcast.author` 沒有安裝，明天 09-18(Fri) 這條 lane 一次都不會跑

「永遠無法觸發」這一類，我找到一個真的。

```
$ ls ~/Library/LaunchAgents/ | grep jiucai
com.jiucai.course-preview.plist
com.jiucai.podcast.cards.plist
com.jiucai.podcast.postclose.plist
com.jiucai.podcast.recording-refresh.plist     ← 沒有 author

$ launchctl list | grep jiucai
-	0	com.jiucai.podcast.postclose
-	0	com.jiucai.podcast.recording-refresh
-	0	com.jiucai.podcast.cards               ← 沒有 author
```

全 repo（排除 `.tmp/` 與 job log）對 `com.jiucai.podcast.author` / `podcast-friday-author-trigger` 的引用只有 plist 自己那兩行，沒有任何 installer、runbook 或 `cowork-workflow.md` 段落提到要 `cp` ＋ `bootstrap`。對照組：`com.jiucai.podcast.cards.plist` 是**逐 byte 相同的複本**放在 `~/Library/LaunchAgents/`（`diff` 無輸出）並已 load。

`podcastAuthorRole` 從 `air_date >= '2026-09-18'` 起把週五主筆判給 `claude-code`，同一天 `acquireGuard` 也會用 `AUTHOR_ROLE_BLOCKED` 擋掉 Cowork actor（`cowork-session-guard.mjs:127-129`）。所以**若明天沒先裝上這支 plist，結果是週五兩邊都不寫：Cowork 被政策擋，本機 job 沒人叫它**。

補法（root 自己執行，我沒動）：
```bash
cp /Users/chenkuichen/app/test/docs/self-media/podcast/tools/com.jiucai.podcast.author.plist \
   ~/Library/LaunchAgents/com.jiucai.podcast.author.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.jiucai.podcast.author.plist
launchctl list | grep com.jiucai.podcast.author
mkdir -p ~/Library/Logs/jiucai-podcast
# 乾跑（今天是 Thu，預期 NOT_DUE、零寫入）
node docs/self-media/podcast/tools/run-podcast-author-job.mjs --check
```

---

## 2. P2（不擋出貨，但建議這一輪一起收）

### P2-1 P1-1 的修法沒有牙：delivery 那道新 gate 零測試

`run-podcast-delivery-job.test.mjs` 對 `AUTHOR_TRANSACTION` / `author-transaction` 的引用數＝**0**；修法落地前後測試數都是 16/16 綠，等於把 `:154-158` 三行刪掉，整套仍全綠。對照 cards 那支有真 witness（`run-podcast-card-job.test.mjs:243-245`：寫 `{}` 進 marker → 斷言 `AUTHOR_TRANSACTION_BLOCKED`）。

建議照 cards 的形狀補一支，斷言兩件事而不只是 status 字串：marker 在時 `runDeliveryJob` **零模型派工**、且 `data/delivery-jobs/<ep>/latest.json` 沒有被建立／attempts 沒有 ++。

### P2-2 `cards_protected` 是自我宣告，可以跟真正的 consumer 路徑脫鉤

`run-podcast-author-job.mjs:270` 把 `cards_protected: cardsProtected === true` 寫進收據，但 `transactionMarker` 是可注入的（:241），而 cards（`run-podcast-card-job.mjs:113`）與 delivery（`:155`）兩邊都**硬寫** `'cowork/author-transaction.json'`。注入別的路徑 → 主筆把 marker 寫去別處、兩個 consumer 都看不到，收據照樣印 `cards_protected: true`。

目前只能從 process 內注入（CLI 沒有這個旗標），所以是 P2 不是 P1。最小修法：把 marker 相對路徑從 `run-podcast-author-job.mjs` export 出去，兩個 consumer 改 import 同一個常數，注入點就自然消失了 —— 這樣「宣告」與「被驗的那條路徑」是同一個 binding，不需要再靠 `cards_protected` 這個欄位自證。

### P2-3 `cowork-workflow.md` 的 Cowork guard 步驟區塊沒有就地標註週五例外

檔頭裁定段講了「Cowork 不取 guard／guard CLI 的 Cowork actor 在生效週五會被明確擋下」，但下面那個 `node tools/cowork-session-guard.mjs --episode ep<N> --acquire` 的 bash 區塊（cowork-workflow.md 第 91 行附近）沒有任何就地 caveat。Cowork session 照步驟跑會拿到 `AUTHOR_ROLE_BLOCKED`。

這是 fail closed 且訊息可讀（`週五主筆是本機 Claude Code；Cowork 本輪只取讀回報，不取得寫入鎖`），所以不是 P1，但那段是 Cowork 每輪照著唸的地方，值得補一行。

---

## 3. 逐檔 ACCEPT（附我實際驗過的證據）

### `tools/run-podcast-author-job.mjs`
- **付費不重複**：`callModel` 在 spawn 前就落地 `status='AUTHORING'` ＋ `model_calls++` ＋ `persist()`（:376-381），鎖不當證據。`readState()` 對壞 JSON 拋 `AUTHOR_STATE_INVALID`（:257-265）而不是回 null —— root 講的「不再當作不存在」我確認落地了，測試 `壞掉的 durable state 不當作空窗重付費` 有牙（斷言 `models.length === 0`）。
- **detached group**：`waitGroupGone` 從程序外用 `process.kill(-pgid, 0)` 觀測（:103-109），`group_gone === false` 時 finally 的 `:507` 條件會保留 guard，實跑測試（`process group 未消失`）斷言 `.session-lock/owner` 還在、`.session-lock-released` 不存在。這是端到端 witness 不是 source assertion。
- **defaultSleep 無 unref**（:48）確認。`runAuthorChild` 的 timeout timer 有 unref，但 `ChildProcess` handle 沒 unref，event loop 不會提早收掉，receipt／release 寫得到。
- **prepare 不會跟自己搶鎖**：`run-cowork-handoff.mjs` 全檔零 `acquireGuard`（grep 確認），`runHandoffStep` 顯式帶 `--podcast-dir <絕對路徑>` 且 `cwd: podcastDir`（:147-152），不落在 `ep<N>/cowork`，不會讓 release 因 lock 目錄多檔而拒絕。無死鎖。
- **退稿訊號 exact 對齊**：`pendingCodeRejection`（:155-171）算 `deliveryInputs(root, ep)` 刪掉 `review.md` 再 digest，跟 delivery 端 `:186-190` 產 `input_sha256` 的算法逐步相同（含保留 `$cowork_self_review` 這個衍生欄位）。delivery 的 `note()` append 會改 review.md bytes 但不會改 `$cowork_self_review`（backtick 被轉成 `&#96;`，:176），所以驗收失敗類的 append **不會**假冒成新退稿 —— 測試 `錄前驗收類的 review.md 追加不是退稿訊號` 有 baseline 斷言（先證完整訊號真的會被認出來，否則零鑑別力），這支我認可。
- **消費禁用來源**：`deliveryInputs:49` 只收 `optional_inputs` 裡 `consumable === true` 的，brief 文字（:157、:203）也明寫 `consumable:false 不得開啟`。兩側一致。
- **覆寫已錄**：取鎖前（:293）與取鎖後（:408）各驗一次 `RECORDED_PROTECTED/RECORDING_STATE_BLOCKED/SKIPPED`，取鎖後那次多收 `INBOX_TRANSACTION_BLOCKED`。錄完路徑零 state 寫入（測試斷言 `data/author-jobs` 整個目錄不存在）。
- brief 內 `node tools/check-cowork-brief.mjs --check`、`check-cowork-style.mjs <兩個檔>`、`run-cowork-handoff.mjs --mode check`、`python3 tools/script-vs-delivery.py --latest-before <ep>` 我逐一確認檔案存在且旗標可解析（`check-cowork-brief.mjs:286/291`、`check-cowork-style.mjs:7`、`script-vs-delivery.py:284`）。相對 `tools/...` 配上 brief 開頭「以下相對路徑均以 ${root} 為根，不是 workspace 根」，語義自洽。

### `tools/run-podcast-author-job.test.mjs`
實跑 **22/22 綠**（root 的 brief 寫 18，現行是 22，應該是這幾輪補上去的）。有牙的地方：fixture 的 `inspect` 是從真實檔案推導狀態（不是回傳值擺拍），所以「child 沒寫兩事件檔」真的走不過研究關；`退稿訊號四個條件各自 fail closed` 先跑 baseline 確認完整訊號會觸發；`真 guard 競爭` 用真 `acquireGuard/releaseGuard` 並斷言封存目錄只多一把自己的 token。

### `tools/run-podcast-delivery-job.mjs`
16/16 綠。`inspectDeliveryEvidence:117-120` 新增的週五角色斷言是**收緊**不是放寬，而且用 `podcastAuthorRole(entry)` 當條件，EP55（air_date < 09-18）不受影響，不追改已錄集。Claude 被誠實標成 `same-model-second-read`、只有 Codex 是 `cross-model-independent-review`，prompt 文字（:225）也同步寫明「不得宣稱模型獨立」。這條符合鐵律 17 的精神。

### `tools/cowork-session-guard.mjs`
27/27 綠。`actor` allowlist（:126）＋ 週五 cowork 封鎖（:127-129）落在 `mkdirSync(lockDir)` **之前**，被擋時不會留下任何 lock 殘骸。release 仍是 rename-to-archive、非空目的目錄靠 POSIX rename 天然排他（:224-235），rename 後再驗一次 owner 並可原樣搬回（:238-248）。這支沒有被這一輪改動弱化。

全 repo grep：guard CLI（會走 `actor` 預設 `cowork`）只有 `cowork-workflow.md` 給 Cowork 用；Code 側三條 lane（delivery／inbox／author）全部走 JS API 並顯式帶 actor。**沒有任何 Code 路徑會誤觸 `AUTHOR_ROLE_BLOCKED`**，不存在自鎖。

### `tools/lib/podcast-author-policy.mjs`
六行，`slot_type === 'fri'` ＋ ISO 日期 regex ＋ `air_date >= '2026-09-18'` 字串比較（ISO 字典序＝時序，正確）。回 `'claude-code'`／`'cowork'` 兩值，三個 caller（guard／author／delivery）語義一致。檔頭註明「workflow ownership, not an OS permission boundary」，跟 `cowork-workflow.md` 的措辭對得上，沒有冒稱權限隔離。

### `tools/podcast-friday-author-trigger.sh`
- `/usr/bin/lockf` 在本機存在（`/usr/bin/flock` 不存在，Darwin 分支正確）。`lockf [-s] [-t seconds] fd` 是 man page 記載的 fd 形式，`-k` 隱含，鎖掛在 fd 9 的 open file description 上，子程序退出後父 shell 仍持有 → 鎖有效。這是 man page 明講的 "lock inside a shell script" 用法。
- `set -uo pipefail`（**刻意不帶 -e**）讓 `LOCK_RC=$?` 拿得到 lockf 的退出碼；`$?` 緊接在 `fi` 之後，屬於 if 內實際執行的那條分支，沒有踩到「$? 是誰的」那個坑。
- symlink / 非 regular file 的 lock 路徑先擋掉（:6）才 `exec 9>>`。
- 沒有 `cd`，`PODCAST_DIR` 用 `BASH_SOURCE` 推導，不會打到別人的工作樹。

### `tools/com.jiucai.podcast.author.plist`
內容本身正確：`WorkingDirectory=/Users/chenkuichen/app/test` 與 job 的 `workspaceRoot = path.resolve(ROOT,'../../..')` 解出來是同一個目錄；`scripts/launch-claude.sh` 在那底下存在。`StartCalendarInterval`（週五 16:30／18:30）＋ `StartInterval 600` 併用會兩者都生效，配合 job 自己的 window 判斷與 lockf 互斥沒有問題。log 落 `~/Library/Logs/jiucai-podcast/`（不依賴會被清的 `.tmp`），與 cards／postclose 同習慣。**問題只在它沒被安裝，見 P1-2。**

### `tools/run-podcast-card-job.mjs` 的 marker 分支
`:112-118` 位置正確（`NOT_DUE` 之後、任何原料讀取與付費輪次之前），`ENOENT` 以外的 error 也回 BLOCKED（fail closed），且有真測試（`:243-245`）。ACCEPT。

### `cowork-workflow.md` 最上方 Friday 裁定
與程式逐條對得上：16:30／18:30 兩窗對 `AUTHOR_WINDOWS`；「原料尚未就緒不消耗主筆輪次」對 `WAITING_SOURCE` 不 ++attempt 的分支（:412-417，有測試）；「持有同集 writer guard 涵蓋整輪子程序」「只有確認子程序已結束才正常釋鎖」對 `waitGroupGone` ＋ finally 條件；「自審由實際主筆填寫，Code 不代簽」對 `validateCoworkSelfReview` 的唯一 fence 強制（`lib/cowork-editorial-review.mjs:128-133`，兩個 block 直接判紅）＋ delivery `note()` 的 backtick 轉義；「SELF_REVIEWED_DRAFT 不等於可錄」對 job 收據 `:487` 的 next_action 措辭。**沒有找到文件宣稱得比程式多的地方。**

---

## 4. 沒找到的（明列，避免被讀成「我沒查」）

逐項查過、**沒有**找到反例：死鎖（parent guard × prepare × 子模型）、錯集（`loadEpisodeContract('auto')` ＋ release 禁 `auto`）、假自審（fence 唯一性 ＋ sources SHA 綁定 ＋ Code 不代簽）、覆寫已錄（前後雙驗 ＋ 零 state 寫入）、消費 `consumable:false`、放寬既有 gate（這輪只有收緊）。

「永遠無法觸發」找到一個，但落在**安裝**不在程式：P1-2。

---

## 5. 實跑紀錄（全部在本機，真指令真輸出）

```
tools/run-podcast-author-job.test.mjs        tests 22  pass 22  fail 0
tools/run-podcast-delivery-job.test.mjs      tests 16  pass 16  fail 0
tools/run-podcast-card-job.test.mjs          tests 22  pass 22  fail 0
tools/run-podcast-production-tick.test.mjs   tests  6  pass  6  fail 0
tools/cowork-session-guard.test.mjs          tests 27  pass 27  fail 0
tools/run-cowork-handoff.test.mjs            tests 46  pass 46  fail 0
tools/check-friday-events.test.mjs           tests 27  pass 27  fail 0
tools/promote-friday-events.test.mjs         tests 16  pass 16  fail 0
```

`run-podcast-delivery-job.mjs` 在我審到一半時（mtime 2026-09-17 15:33:41）被改動並補上了 P1-1 的 gate；上面兩側 witness 就是修前／修後同一支腳本跑出來的，不是我事後補寫的結論。

---

## 6. 結論

- 程式層 **ACCEPT**，條件是 P2-1（給 delivery 那道新 gate 補一支有牙的測試）跟著這一輪收。
- 出貨前**必做** P1-2：裝上並 bootstrap `com.jiucai.podcast.author.plist`，跑 `--check` 確認今天回 `NOT_DUE`。不做的話明天 09-18(Fri) 週五稿兩邊都不會有人寫。
- 我前輪「inspect 與 consumer 兩處都加 marker」的建議撤回，理由見 §0.1；root 的判斷正確。
