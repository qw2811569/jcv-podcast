# F5-C1：close fence 最小封閉設計

**狀態**：設計提案，尚未實作，待 Root／Pi 審。

**範圍**：只處理 Pi corrected-F5 review 的 F5-C1，也就是 Root 第 6 次 jobs 讀取時真的修改 host-config bytes 的同點反例。C2／C3 已另行實作。

## 1. 問題（以現碼 `63cab718`／C2C3 後碼為準）

現在 close 的順序如下：

1. child 在 close 窗口內：`_prep_verify`（typed、Environment、Refs、jobs），兩次讀 N 都是 NoSuchUnit，再做 drain 和 ListJobs。
2. child 送出 **FENCE**。parent 完整 recheck：FS（held FD 與 inventory）、metadata、bootstrap、policy、idle、deadline。通過後回 `unref`。
3. child 執行 `_prep_release`：**再做一整次 `_prep_verify`**，再做 epoch、Refs、ListJobs，最後一次 drain 與 callback 檢查，然後 Unref。

第 3 步是一整組會阻塞、也會分派 signal 的同步讀取，而且在 host 重驗之後才發生。Root 的同點反例正落在這裡：第 6 次 ListJobs 時改了 config bytes，結果 Unref=1，事後才被判為 UNKNOWN_PARTIAL。

## 2. 設計目標與非目標

**目標**：讓**最後一次 host 重驗晚於 child 最後一次 bus 讀取**。這樣在原 source 可觀測範圍內、持續存在的 FS／metadata／bootstrap／policy 漂移，以及已收到的 bus 失效 signal，都會在 Unref 之前被拒絕（Unref=0）。

**非目標**：
- 不重複 fence 很多次，也不把整個外部世界宣稱成原子快照。
- 不新增 caller 參數、callback、driver、CLI、selector 或 transport。
- 不改 SOURCE28、Capture、Permit、Boundary、canonical，也不改交易的 CAS、FD、inode。

## 3. 協定（同一個 sealed child、同一條 SEQPACKET、同一個 sequence）

| # | 誰 | 動作 | 會做 bus 讀取嗎 |
|---|---|---|---|
| 1 | parent | 先寫 CLOSE_INTENT（現有），再送 `close` | — |
| 2 | child | drain，記下持有期的歷史；切換到 strict 與 closing（C2）；執行**唯一一次**完整 `_prep_verify`；兩次讀 N 為 NoSuchUnit；ListJobs 為空；最後再讀 epoch、Refs，加上 drain 與 callback 檢查。 | 是，這是**最後一批**完整 bus 讀取。 |
| 3 | child | 送出 `FENCE{observed, events}`，然後停住等待。 | 否 |
| 4 | parent | 依 §4 武裝 host 被動監聽，**再**做完整 `_recheck(acquire=False)`：held FD、inventory、fresh metadata、bootstrap、policy（合法的 INDEX_ADVANCE 照 C2 處理）、idle（原 `_RealReader._audit`）、deadline。最後讀取並檢查被動監聽的佇列，必須是空的。 | 否（只讀 host） |
| 5 | parent | 全部通過就送 `unref`，否則送 `abort`。`abort` 會讓 child 記為 HELD，Unref=0，事件完整寫入（C3）。 | — |
| 6 | child | **只做本地、非阻塞的檢查**：`bus.drain()`（只處理已在 socket 裡的訊息，不發 method call）、檢查 callback_error（C2／R4）、frozen deadline，然後送**一次** `UnrefUnit`。 | 否：沒有 method-call 讀取 |
| 7 | child | 送 UNREF_SENT，接著做原有的 GC 證明（後序 cookie、兩次 NoSuchUnit 加 jobs 與 epoch），最後 RELEASED。 | 是，但已在 Unref 之後 |
| 8 | parent | 收到 RELEASED 後，做事後的 FS 與監聽佇列檢查，然後 reap。這一步若失敗，記為 UNKNOWN_PARTIAL（不會重送）。 | 否 |

**對現碼的唯一行為改動**：

- `_prep_release` 在 FENCE 之後**不再**重做完整 `_prep_verify`，也不再做 epoch、Refs、ListJobs 這些 method call。這些全部移到 #2，也就是 FENCE 之前。
- 末端保留的 drain、callback 檢查、deadline 都是本地操作。

這樣一來，Pi 要求保留的末端 epoch 與 Refs 檢查，就成為「最後一批讀取」的一部分。它們之後的漂移，以下列方式處理：

- **epoch**：#2 之前加訂閱 `org.freedesktop.DBus` 的 `NameOwnerChanged`（arg0=`org.freedesktop.systemd1`），只用於 closing 窗口。收到就是 callback refusal，#6 的 drain 與 callback 檢查會拒絕。
- **Refs**：Refs 沒有 change signal。foreign RefUnit 或 UnrefUnit 若恰好發生在 #2 之後、#6 之前，就是**明列的不可觀測殘餘**。不過 Unref 只會移除自己的 sender 那一個引用，不會釋放別人的；之後的 GC 證明也要求後序 exact UnitRemoved，所以 foreign ref 只會讓 GC 證明失敗（記為 UNKNOWN_PARTIAL），不會變成假的 RELEASED。
- **service properties**：C2 的 closing 窗口裡，PropertiesChanged、UnitNew、UnitRemoved 都會拒絕，#6 的 drain 也會處理到。

## 4. 被動監聽（有限、封閉、只由 parent 持有）

| 項目 | 規格 |
|---|---|
| 機制 | Linux inotify，透過 ctypes 呼叫 libc 的 `inotify_init1(IN_NONBLOCK|IN_CLOEXEC)`。整個 close 期間只建立一個實例，**只由 parent 持有**，不傳給 child。 |
| 固定來源（全部取自已驗證的 policy 與已 hold 的 custody，caller 不能指定） | (a) template、pin、config、manifest 已持有的 **parent 目錄 FD**，用 `inotify_add_watch("/proc/self/fd/<dirFd>")` 綁到被 custody 的那個 inode 本身，不經路徑解析，沒有 swap race；(b) 每一層存在的 `unitDirs` 目錄，以及 pin 的 drop-in 目錄，同樣先 open（no-follow）再經 `/proc/self/fd` 綁定，並核對 `(dev,ino)` 與 inventory row 相同；(c) host policy 檔的 parent 目錄 `/etc/jcv-podcast`。 |
| Mask | `IN_MODIFY|IN_ATTRIB|IN_CLOSE_WRITE|IN_MOVED_FROM|IN_MOVED_TO|IN_CREATE|IN_DELETE|IN_DELETE_SELF|IN_MOVE_SELF`，加上 `IN_ONLYDIR`。 |
| Wire flags | 只開 RO 的目錄 FD（`O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC`）。不新增任何對 repo 可寫的 FD，所以原 proc_audit 不會把它判為 writer（inotify fd 的 target 是 `anon_inode:inotify`，不在 repo 內）。 |
| 判定 | 武裝到 #4 最後讀佇列之間，只要對被監聽目標出現**任何**事件，就送 `abort`（Unref=0）。`IN_Q_OVERFLOW`、`IN_IGNORED`、讀取錯誤、出現未知的 wd 也一律 `abort`。 |
| 合法 B3 hardlink 與 restore | close 依 C4 規定在原 restore 完成之後才進行，所以 close 窗口裡**不應該**有合法的 B3 FS 活動。若真的發生（例如 backup link 讓 pin 的 nlink／ctime 改變，觸發 `IN_ATTRIB`），結果就是 Unref=0 並記為 HELD（保守處理，不清除）。持有期間不武裝監聽，所以持有期的合法 hardlink 繼續由 S2 的 `_prep_custody` 處理。 |
| policy 合法的 index advance | `/etc/jcv-podcast` 若有事件，**不**直接 abort。改為在 #4 末段**再跑一次** `_prep_policy_holding`：結果是合法 append-only advance 就先寫 INDEX_ADVANCE 再繼續，否則 abort。由於監聽是在第一次 recheck 之前武裝的，這次 recheck 之後佇列必須只剩這類 policy 事件，其餘任何事件都 abort。 |
| metadata 與 bootstrap | 不是檔案監聽的對象。#4 的完整 recheck 裡做 fresh metadata 讀取和 `_BOOTSTRAP_RECHECK`，順序排在佇列最後檢查之前。 |
| 關閉與生命週期 | 監聽在 #4 武裝，在 #5 之後或任何結束路徑（RELEASED、HELD、LOST、UNKNOWN_PARTIAL、teardown）由 parent 關閉。parent 死亡時 inotify 隨 process 消失；child 死亡照原規則記 LOST。監聽 fd 不寫進 journal，只記錄 watch 清單 `(path, dev, ino)` 與最後讀到的 event 數。 |

## 5. 仍明列的殘餘（不宣稱原子化）

- **host 端**：#5 送出 `unref` 之後，到 #6 的 Unref 之前，這段只有 IPC 加本地檢查，期間 FS 被寫入算是不可觀測的殘餘。事後 #8 監聽佇列若不是空的，記為 UNKNOWN_PARTIAL，不會重送。
- **Refs**：沒有 change signal，見 §3。由於 Unref 只動自己的引用，GC 證明也必須嚴格符合，這個殘餘不會產生假的 RELEASED。
- **metadata 與 bootstrap**：在 #4 最後讀取之後才發生的變化不可觀測。這兩者都不是持續可寫的 host 狀態。

## 6. 實作與測試計畫（等設計審通過後才做）

**Source**：只改 `native_systemd.py` 的 F5 prep 段：
- `_prep_release` 拆成兩段：FENCE 前的「最後讀取」，與 FENCE 後的「本地 drain、callback、deadline、Unref」。
- 新增 `_PrepHostWatch`（inotify 的 ctypes 包裝，固定來源）。
- `close()` 的 FENCE 分支改為：先武裝監聽，再 recheck，最後檢查佇列。

**測試**：

| 測試 | 預期 |
|---|---|
| Root C1 同點：第 6 次以及每一次 close 窗口的 jobs 讀取都改 config | Unref=0，記為 HELD；把現有的 `expectedFailure` 改為正式測試 |
| template、pin、manifest 的 bytes、inode、ATTRIB 漂移 | 都是 Unref=0 |
| `/etc/jcv-podcast` 的合法 index advance（SYNTHETIC host） | 先寫 INDEX_ADVANCE，仍然得到 RELEASED |
| 其他非法漂移 | abort |
| overflow（SYNTHETIC 佇列） | abort |
| watch FD 被換掉，或 dev/ino 不符 | abort |
| `NameOwnerChanged` 進入 closing 窗口 | Unref=0 |
| 結束路徑 | 監聽 fd 一定關閉，FD 數量不洩漏 |
| 原 proc_audit 看到 parent 的 inotify 與目錄 FD | 不算 writer（真的 RO FD，經真的 collector 檢查） |
| 收到 RELEASED 後佇列不是空的 | UNKNOWN_PARTIAL，不重送 |

**需要審的取捨**：
- (a) 用 inotify 這種被動監聽，是否接受為「有限、封閉的 RO 證據」。
- (b) close 窗口內任何 FS 事件一律 abort 的保守設計，會不會影響 C4 預留的 restore 加 close 流程。依 C4，close 在 restore 之後才開始，所以預期不受影響。
- (c) Refs 的殘餘是否接受。

若 (a) 不接受，最小替代方案是：只把完整讀取搬到 FENCE 前（§3 的唯一行為改動），不加監聽。這樣可以修掉 Root 第 6 次讀取的同點反例，但 #4 recheck 與 #6 之間的 FS 漂移只能在事後判為 UNKNOWN_PARTIAL。
