# 獨立跨 family 設計審：F5-C1 close fence（作者 `602e09b`，97 行）

## 判定：**REVISE**（與 root 初審一致），並提出一個最小但足夠的封閉設計（§3），可直接交作者實作

- 只審設計，**不**簽 F5 source 或 NativeSession。
- 審查對象：`602e09b:podcast/review/construction-cloud-2026-10-22/F5-C1-close-fence-design.md`，SHA256 `75a654dd9be3eb2e793da6d797ecea99c09b87c5917b7be5fddd3be9bd8c3a54`。也讀了 root 在派工訊息中附上的 C1 初審全文（root 分支的對應檔尚未推送）。
- 審查者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`，與 root 和 Pi（OpenAI）不同 family。只做靜態審查，沒有實作或實跑。

我接受的方向：把完整的 expected／Environment／jobs 讀取移到最終 host fence 之前，並用有界、唯讀的 inotify 被動監聽涵蓋後段。

我不接受的有四點：
1. 監聽只由 parent 持有，最後一次佇列檢查發生在送 `unref` 之前，留下 IPC 加 child 末端處理的空窗；
2. 只監聽 parent 目錄，透過 hardlink 或既有可寫 FD 寫入原 inode 時偵測不到；
3. 把 bootstrap 說成「不是持續可寫的 host 狀態」；
4. 在 close fence 中允許 `/etc/jcv-podcast` 的事件。

另外，把末端的 Refs 與 epoch 讀取提前到 FENCE 之前，再把之後的空窗標為「不可觀測殘餘」，等於把契約明列的前置拒絕改名成殘餘，與 root 的要求衝突。

## 1. 與作者提案的具體衝突

| # | 作者提案 | 問題 | 第一個受影響的點 |
|---|---|---|---|
| D1 | 監聽只在 parent。parent 在 #4 讀完佇列後送 `unref`，child 在 #6 不讀佇列就 Unref。 | #5（IPC）到 #6（drain 到 Unref）之間的 host 漂移只能在事後（#8）記為 UNKNOWN_PARTIAL。這就是 root 所說的「parent-only watch 在送 unref 之後才讀，無法在 child Unref 前攔截後段」。 | 唯一 mutation `UnrefUnit` |
| D2 | 末端的 epoch 與 Refs 讀取移到 #2；#6 不再做任何 method-call。Refs 的空窗列為殘餘。 | 原契約是「已觀測的 foreignRefs 或 epoch 漂移在 Unref 前拒絕」。#2 到 #6 之間包含 parent 完整的 recheck（metadata HTTP、四次 audit 等），可能長達數秒。把這段標為殘餘就是改名，不是封閉。 | Unref 前的 Refs 證據 |
| D3 | 只監聽 parent 目錄。 | inotify 的目錄事件經由 dentry 的 parent 傳遞，透過**另一個目錄裡的 hardlink**，或透過以別名開啟的既有可寫 FD 修改同一個 inode，被監聽的目錄收不到事件。B3 custody 本身就會在 vault 建立 hardlink。 | 持有檔案 bytes 被改，卻沒有事件 |
| D4 | 「metadata 與 bootstrap 不是持續可寫的 host 狀態」，所以 #4 之後不監聽。 | bootstrap 檔與 `/opt/jcv-podcast/friday-operator/<artifact>/` 內的檔案，都可能被其他 root 流程改寫。`_BOOTSTRAP_PROVENANCE` 已經提供固定的集合與 witness，可以直接監聽。（GCE metadata 的 instance 身分在實例執行期間不會改變，只能 fresh 讀取，可以接受為外部殘餘。） | #4 之後 artifact 被換，卻沒有事件 |
| D5 | 在 close 中，`/etc/jcv-podcast` 的事件不直接 abort，而是再跑一次 `_prep_policy_holding`。 | 同一目錄裡也有 `friday-bootstrap.json`。提案沒有寫明以精確檔名分辨，可能把 bootstrap 的變動交給只檢查 policy 的流程處理。而且不需要這個特例：合法的 index 推進應在 fence 開始前處理完畢。 | bootstrap 漂移被當成 policy 事件 |
| D6 | 「沒有 watch 的 missing unit search layer」沒有說明。 | inventory 中為 ABSENT 的 layer，若在 close 期間被建立並放入 shadow fragment，沒有監聽會看到。 | shadow 出現卻沒有事件 |
| D7 | 提案的退路是「只搬讀取，不加監聽」。 | root 已明確不採用，我也不建議。 | — |

## 2. 必須保留的原則（作者提案中正確、應保留的部分）

- 監聽只在 close 窗口內武裝；持有期間的合法 B3 hardlink 仍交給 S2 的 `_prep_custody` 處理。
- 遇到 overflow、未知 wd、`IN_IGNORED`、讀取錯誤，一律 abort，結果是 HELD／Unref=0。
- 監聽用的 FD 是 `O_RDONLY|O_DIRECTORY|O_NOFOLLOW` 與 `anon_inode:inotify`，不是 repo writer，不需要任何 writer 例外。
- 在所有結束路徑上關閉 FD。
- 以 C2 的 strict／closing 處理 PropertiesChanged／UnitNew／UnitRemoved，並以 `NameOwnerChanged` 訂閱補強 epoch。
- GC 證明沿用後序 cookie 加兩次 NoSuchUnit，不重送 Unref。

## 3. 最小但足夠的封閉設計（建議作為 C1 的實作規格）

### 3.1 監聽集合（全部由已驗的 policy、`_BOOTSTRAP_PROVENANCE` 與 held custody 推導，caller 不能選）

每一項都先以 no-follow 方式開啟 RO FD，核對 `(dev, ino)` 等於 custody 或 provenance 的 witness，再用 `inotify_add_watch("/proc/self/fd/<fd>")` 綁定**該 inode 本身**，不經路徑解析。

| 類 | 對象 | mask |
|---|---|---|
| F（檔案 inode） | template、pin、config、manifest 這四個 held FD；host policy 檔；bootstrap 檔；artifact closure 中的每個檔案 | `IN_MODIFY｜IN_ATTRIB｜IN_CLOSE_WRITE｜IN_DELETE_SELF｜IN_MOVE_SELF` |
| D（目錄） | F 類每個檔案的 parent 目錄（含 `/etc/jcv-podcast` 與 artifact 目錄）；每個存在的 unitDir；inventory 中的每個 drop-in、`.wants`、`.requires`、`.upholds` 目錄 | `IN_CREATE｜IN_DELETE｜IN_MOVED_FROM｜IN_MOVED_TO｜IN_ATTRIB｜IN_DELETE_SELF｜IN_MOVE_SELF｜IN_ONLYDIR` |
| A（缺席 layer） | 每個在 inventory 中為 ABSENT 的 unitDir，取其**最近的現存祖先目錄** | `IN_CREATE｜IN_MOVED_TO｜IN_DELETE_SELF｜IN_MOVE_SELF｜IN_ONLYDIR`。任何事件都 abort。 |

- watch 的總數有固定上限（遠小於 256）。
- 任何 `inotify_add_watch` 失敗都是 abort。
- **prepare 階段（Ref 之前）**先做一次武裝的可行性測試，隨即關閉，避免到 close 時才發現無法武裝。這次測試不跨越持有期間。

### 3.2 close 順序（同一個 sealed child、同一個 SEQPACKET）

| 步驟 | 誰 | 動作 |
|---|---|---|
| c0 | parent | 持有期的 `_recheck`：合法的 releaseRefs 推進**只在這裡**驗證，先 durable 寫入再採用。之後 index 凍結。 |
| c1 | parent | 依 §3.1 **武裝監聽**。 |
| c2 | parent | strict fence recheck：held FD 的 bytes、ino、mtime 必須等於 acquisition；同時建立 **close baseline signature（含 ctime）**；inventory、policy 必須 raw 完全等於 c0 採用的狀態；bootstrap recheck；fresh metadata；idle。接著讀佇列，必須為空。寫入 CLOSE_INTENT（包含 watch 清單 `(kind, path, dev, ino, mask)`）。 |
| c3 | parent | 送 `close`，並以 **SCM_RIGHTS** 把同一個 inotify FD 交給 child。child 核對 `readlink` 為 `anon_inode:inotify`，且是 `O_NONBLOCK`。 |
| c4 | child | strict／closing；唯一一次完整的 `_prep_verify`；N 兩次 NoSuchUnit；ListJobs 為空；drain 加 callback。持有期間 service job 的 sticky 錯誤**不清除**。 |
| c5 | child | 送 `FENCE{observed, events}`，然後等待。 |
| c6 | parent | 完整 recheck，與 c2 相同，持有 FD 的 signature 比對 close baseline **並包含 ctime**；讀佇列必須為空。失敗就送 `abort`，記為 HELD、Unref=0。 |
| c7 | parent | 送 `unref`，然後等待（不讀佇列，所以同一時間只有一個讀者）。 |
| c8 | child | **真正末端的 bus 讀取**：`GetNameOwner` 必須等於 epoch；Refs Get 必須恰為 `[own sender]`；drain 加 callback；frozen deadline。接著 **non-blocking 讀 inotify 佇列，必須為空**。全部通過才送**一次** `UnrefUnit`；任一項不過就 ERROR，Unref=0，連線保留。 |
| c9 | child | UNREF_SENT（附帶 c8 讀到的事件數為 0），接著做原 GC 證明與 RELEASED。 |
| c10 | parent | 讀佇列（事後檢查）；有事件就記為 UNKNOWN_PARTIAL，不重送；之後 reap，關閉所有監聽 FD。 |

**結果：**
- c8 的 epoch、Refs、deadline、drain 都是真正的末端檢查，D2 解除；
- c8 讀佇列之後只剩 `UnrefUnit` 這一個 syscall，沒有 IPC 或 I/O 空窗，D1 解除；
- 在 c4 或 c8 讀取期間注入的持續漂移，會被 c6（若為持續性）或 c8 的佇列（若為事件）攔下。
- 只有一個 inotify FD；parent 與 child 輪流讀，不會同時讀；兩邊都要求為空；所有讀到的事件都經 ERROR、UNREF_SENT 或 journal 完整 durable。

### 3.3 仍可明列的殘餘（不是改名的前置條件）

- c8 讀完佇列到 `UnrefUnit` syscall 之間的指令級空窗。
- Refs 沒有 change signal，且在 c8 讀取之後的極短空窗內加入又撤離的 foreign ref（ABA）。這延續 v2 §5，已存在的 foreign ref 則**會**被 c8 拒絕。
- GCE metadata 身分：只能 fresh 讀取，無法監聽；但實例執行期間不會改變。

### 3.4 Fail-closed 與保全

- 下列任一情況都是 Unref=0／HELD，或（若已送 Unref）UNKNOWN_PARTIAL，不自動續期或重送：overflow、未知 wd、`IN_IGNORED`、`IN_UNMOUNT`、讀取錯誤、`(dev, ino)` 不符、FD 被換、SCM_RIGHTS 失敗、child 收到的 FD 型別不對、epoch 過期。
- parent 或 child 死亡、timeout 照原規則記為 LOST／UNKNOWN_PARTIAL。
- 不對外推廣「忽略 ctime」：在 fence 內，持有 FD 一律以含 ctime 的 close baseline 比對。
- 監聽 FD 與為了監聽而開的目錄／檔案 FD，在所有路徑都要關閉，並以 FD 數量測試證明不洩漏。

## 4. 必須補的測試（不能用 `expectedFailure` 或 skip 讓已知 RED 通過）

1. root C1 同點反例：在 c4 每一次 bus 讀取（包括第 6 次 ListJobs）期間修改 config bytes → c6 拒絕，Unref=0。
2. 在 c8 的 `GetNameOwner`／Refs 讀取期間修改 template／pin／manifest／bootstrap／artifact → c8 讀到佇列事件，Unref=0。
3. 經**另一目錄的 hardlink** 修改 config 的 inode，以及經既有的可寫 FD 修改（不改路徑）→ F 類 watch 偵測，拒絕。
4. 建立原本缺席的 unit layer 並放入 shadow fragment；把 parent 目錄換掉；用 rename 換掉 policy 或 bootstrap → 拒絕。
5. close 期間 policy 合法地追加 releaseRefs → **拒絕**（index 已凍結）。持有期間做同樣的事 → INDEX_ADVANCE 被採用，之後的 close 得到 RELEASED。
6. synthetic bus：在 c6 到 c8 之間加入 foreign Ref → c8 拒絕；在 c8 前 `NameOwnerChanged` → 拒絕；service 的 PropertiesChanged → 拒絕。
7. overflow、未知 wd、SCM_RIGHTS 失敗、FD 型別錯誤 → 拒絕。
8. 合法的「持有 → B3 hardlink 與 N job → restore → close」→ RELEASED，原 GC 後序 cookie 成立。
9. 真 collector 的 proc_audit：parent 與 child 的 inotify FD 和 RO 目錄 FD 都不算 writer；所有失敗路徑 FD 數量不變。
10. **native 義務**：真 kernel 上讀取或 atime 更新是否會觸發 `IN_ATTRIB`；在真 staging 上實際武裝 watch 集合。這些都 pending。

## 5. 結論

**REVISE。** 依 §3 的規格實作即可滿足 root 初審的 1–4 點，不需要原子化整個外部世界，也不新增 caller selector、driver 或 CLI，不改 SOURCE28、canonical、Permit 或 Boundary。

需要 root 與 Pi 決定的設計選擇只有一項：是否同意以 SCM_RIGHTS 把 inotify FD 交給 child，讓 child 在 Unref 前做最後一次讀取。若不同意，就無法消除 c7 到 c8 的 IPC 空窗，而那正是 root 拒絕的較弱方案。

本設計審不簽 F5 source、NativeSession、operator-release 或 staging。
