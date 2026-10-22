# F5-C1 close fence 封閉設計 v2（依 Root 初審收斂）

- **狀態**：設計提案，**尚未實作**，待 Pi 給 ACCEPT_DESIGN 或 REVISE。
- **前版**：`F5-C1-close-fence-design.md` v1（`75a654dd…`）保留，不覆寫。
- **與 v1 的差異**：撤回 v1 的弱備案（「只把讀取搬到 FENCE 前，不做監測」）。v1 由 parent 讀取 watch 的作法，以及 `/etc/jcv-podcast` 的 policy 特例也一併撤回。
- **適用範圍**：只限既有 sealed prep library 的 `close()`。不新增 CLI、driver 或 caller override；`prepare_staging_deadline_fixture(capture_policy)`、`check()`、`close()` 的簽名都不變。
- **契約不變**：在 Unref 之前，已觀測到的 foreign Refs、epoch、property 變更或 host drift 必須拒絕；不能用事後 GC 失敗來代替事前拒絕。

## 1. 最終順序（唯一一次 mutation 前，最後的 host 檢查與 bus 讀取都在 child 內）

符號說明：**P** 是 parent（root），**C** 是 sealed child（owner）。W 是 inotify instance。

| # | 誰 | 動作 |
|---|---|---|
| 1 | P | `_recheck(acquire=False)`；合法的 releaseRefs advance 在這裡驗證，寫入 INDEX_ADVANCE 後才採用。接著寫 CLOSE_INTENT，送 `close`。 |
| 2 | C | drain，記下持有期的歷史；切換到 strict 與 closing（C2）。做完整 `_prep_verify`（typed、Environment、Refs、jobs）、兩次讀 N 為 NoSuchUnit、ListJobs 為空。送 `FENCE{observed, events}` 後停住。 |
| 3 | P | **從此進入 index 凍結**（§4）。依 §2 建立 W，加入固定 watch 集合，並核對每個 watch 的身分（§3）。 |
| 4 | P | W 武裝之後，做完整 host recheck：held FD 與 inventory、missing layer、fresh metadata、`_BOOTSTRAP_RECHECK`、policy（**只接受 raw 完全不變**）、idle（原 `_RealReader._audit`）、frozen deadline。任何一項不符就送 `abort`（Unref=0）。 |
| 5 | P | 用 `sendmsg` 送 `{'op':'unref','sequence':n,'watch':<固定 watch 清單>}`，以 `SCM_RIGHTS` 附上 W（只附這一個 fd）。P 之後**不再讀** W 的佇列，直到 C 回覆為止。 |
| 6 | C | 驗收收到的 fd（§3 的 child 端驗證）；任何不符都拒絕，Unref=0。 |
| 7 | C | **真正的末端 bus 讀取，保留原樣**：`GetNameOwner`（epoch）、`Refs`（必須恰為 `[sender]`）、`ListJobs`（必須為空），再 `drain()` 並檢查 callback_error。這段時間內的 host 變動，由 #3 起已武裝的 W 涵蓋。 |
| 8 | C | 本地檢查 frozen deadline，然後 **非阻塞地 `read(W)`**：必須回 `EAGAIN`，也就是佇列為空。若有任何事件（含 `IN_Q_OVERFLOW`、`IN_IGNORED`、未知 wd）或讀取錯誤，就拒絕，Unref=0，事件內容寫入 ERROR。 |
| 9 | C | 緊接著送**唯一一次** `UnrefUnit`。#8 到 #9 之間沒有任何 I/O，只有本地操作。 |
| 10 | C | 送 UNREF_SENT，然後做原有的 GC 證明（cookie 後序、exact UnitRemoved、兩次 NoSuchUnit、jobs、epoch）。關閉 W 的 child 副本，送 RELEASED。 |
| 11 | P | 收到 UNREF_SENT 或 ERROR 之後才讀 W 的剩餘事件，作為事後紀錄：Unref 之後的 host 事件以 `postUnrefHostEvents` 寫入 journal，不影響已經送出的 Unref。之後依原規則做 RELEASED／UNKNOWN_PARTIAL、FS 檢查與 reap，最後關閉 P 的 W。 |

**為什麼最後檢查在 child**：W 是 parent 在 recheck **之前**就武裝的同一個 inotify instance，由 child 在自己的最後一次 bus 讀取之後、Unref 之前讀取。parent 在 #5 之後不讀佇列，所以不會跟 child 搶事件；同一個 inotify 實例的事件只會被讀走一次。

**不可觀測的範圍**只剩 #8 的 `read` 之後到 #9 的 Unref 之間，這段只有本地指令。這就是 Pi 說的「最後一條指令之後」的界線，不是把已知前提改名成 residual。

**epoch 與 Refs**：
- 末端的同步讀取原樣保留在 #7，位於 W 已武裝之後、#8 之前。
- 另在 #2 之前訂閱 `NameOwnerChanged`（`org.freedesktop.systemd1`），只用於 closing 窗口；收到就是 sticky callback refusal，#7 的 drain 會拒絕。
- 已收到的 property 或 service signal 由 C2 處理。

## 2. 固定 watch 集合（只從已驗證的來源推導，caller 不能選）

| 類別 | 來源 | 綁定方式 | mask |
|---|---|---|---|
| held 檔案 inode | template、pin、config、manifest，從 `_prep_hold` 已持有的 RO FD 取得 | `inotify_add_watch("/proc/self/fd/<heldFd>")`，綁定那個 inode 本身。**經由別的 hardlink 或既有可寫 FD 修改這個 inode，也會觸發**（inotify 事件屬於 inode）。 | `IN_MODIFY|IN_ATTRIB|IN_CLOSE_WRITE|IN_DELETE_SELF|IN_MOVE_SELF` |
| held 檔案的 parent 目錄 | `_prep_hold` 已持有的 dirFd | `/proc/self/fd/<dirFd>` | `IN_CREATE|IN_DELETE|IN_MOVED_FROM|IN_MOVED_TO|IN_ATTRIB|IN_DELETE_SELF|IN_MOVE_SELF|IN_ONLYDIR` |
| host policy | `/etc/jcv-podcast/friday-host.json` 與其目錄 | 以 no-follow O_RDONLY 開啟；`(dev,ino)` 必須等於 `capture_policy._private['witness']` 的 dev/ino | 檔案用 inode mask；目錄用目錄 mask |
| bootstrap 與 artifact closure | `_BOOTSTRAP_PROVENANCE`：bootstrap 檔、`artifactRoot`，以及 `files` 下每個檔案（全部，不排除） | no-follow O_RDONLY；`(dev,ino)` 必須等於 provenance witness 的前兩欄（`native_entry._signature`） | 同上。這是可被其他 root 流程改寫的 host 檔案，**列入**監測。 |
| unit 搜尋層（存在的） | `policy['unitDirs']` 中 inventory row 為目錄的層，加上 inventory 已列出的 drop-in 目錄與 `.wants`／`.requires`／`.upholds` 目錄 | no-follow O_RDONLY；`(dev,ino)` 必須等於 inventory row | 目錄 mask |
| unit 搜尋層（不存在的） | inventory row 為 `ABSENT` 的層 | 對**最深的已存在祖先**做 no-follow 逐層 open 並核對 `(dev,ino)`。要求自該祖先以下的路徑元件仍不存在，並監測它的 `IN_CREATE|IN_MOVED_TO|IN_ATTRIB|IN_DELETE_SELF|IN_MOVE_SELF`。若祖先下其他無關名稱的事件也觸發 abort，這是保守的 fail closed。 | 目錄 mask |
| journal namespace | **不監測**。journal 位於 vault，在 #3 到 #9 之間不寫 journal。 | — | — |

**上限**：watch 總數最多 512 個，超過即拒絕（`PREP_FILES_UNSUPPORTED`）。

**資源**：`inotify_add_watch` 失敗（例如 ENOSPC 或 max_user_watches 不足）直接拒絕。所有輔助開啟的 FD 都是 `O_RDONLY|O_NOFOLLOW|O_CLOEXEC`，`add_watch` 完就關閉；watch 會留在 W 上，W 由 inode 持有。

**不增加 writer 嫌疑**：W 的 target 是 `anon_inode:inotify`，不在 repo 內；輔助 FD 都是唯讀、短暫存在。原 `proc_audit` 不會因此看到新的 writer，也不需要任何 writer exemption。

## 3. watch 身分與 FD custody 的 fail closed

**parent 端（#3）**：
- 每次 `add_watch` 的結果（wd、目標 `(dev,ino)`、mask）都記錄成固定清單，並依照 §2 的來源驗證。
- 清單寫入 CLOSE_INTENT 之後的 FENCE 段紀錄（伴隨 #5 的訊息，最終寫入 UNREF_SENT 或 HELD 紀錄）。

**child 端（#6）**：
- `SCM_RIGHTS` 剛好收到一個 fd；`readlink(/proc/self/fd/N) == 'anon_inode:inotify'`。
- 解析 `/proc/self/fdinfo/N` 中每一行 `inotify wd:… ino:… sdev:… mask:…`，集合必須**完全等於**訊息中的固定清單：wd、ino、dev（sdev 換算）、mask 都要一致，不能多也不能少。
- 有任何多出的 fd，或附帶資料被截斷，都拒絕。

**拒絕條件**：overflow、未知 wd、`IN_IGNORED`（watch 被移除）、讀取錯誤、fd 被替換、fdinfo 不符、別名（`(dev,ino)` 與來源不符）、祖先層被替換，以及 NameOwnerChanged 代表的 stale epoch，一律拒絕，Unref=0。

## 4. close 期間凍結已接受的 index

- 合法的 releaseRefs advance 只在 holding 時的 `check()` 或 close 一開始的 recheck（#1）驗證，先寫入 durable INDEX_ADVANCE 才採用。
- 從 #3 起，host policy 檔或其目錄的**任何**事件都直接拒絕（沒有 policy 特例），#4 的 policy recheck 也只接受 raw 與 witness 完全不變。
- 同一目錄下 bootstrap 檔的變動因此不會被當成 policy 事件放過。
- v1 對 `/etc/jcv-podcast` 的 policy-only 例外**撤回**。

## 5. 失敗路徑與保全（不變式）

**狀態判定**：
- #8 之前任何失敗 → child 回 ERROR，`unrefSent:false`，記為 HELD_REQUIRES_OWNER，連線保持實際持有。
- #9 之後任何失敗 → UNKNOWN_PARTIAL，不重送、不重 Ref、不續期。
- parent 或 child 死亡、timeout → LOST 或 UNKNOWN_PARTIAL，照原規則；不做 finally 假清理。

**其他不變式**：
- service 執行造成的 sticky 錯誤不清除。
- 合法 B3 hardlink 造成的 ctime/nlink 改變，只在 holding 階段被接受（S2 的 `_prep_custody`）。strict close 依 C4 在原 restore 完成之後才開始，所以 close 窗口中**任何** inode 事件（含 `IN_ATTRIB`）都拒絕；ctime 的寬鬆不推廣到 close。
- 所有已接收的事件，包括拒絕路徑上的 W 事件內容（#8 讀到的事件與 #11 的事後事件），都完整寫入 journal（沿用 C3 機制）。
- **FD 生命週期**：P 在 #11 或任何結束路徑關閉自己的 W；C 在 #10、拒絕或程序結束時關閉副本。測試會驗證 FD 數量不洩漏。

## 6. 驗收測試（實作時加入；C1 同點測試現在保留真實 RED）

**每一個 close 末端讀取點**（child close 窗口的第 1 到最後一次 jobs，以及 #7 的 GetNameOwner 與 Refs 讀取期間）都注入以下漂移，結果都必須是 **Unref=0**：
- 持續的 FS 漂移：config、template、pin、manifest 的 bytes，`IN_ATTRIB`，inode 替換；
- 經由**另一個 hardlink** 或已開啟的可寫 FD 寫入同一個 inode（別名）；
- bootstrap 與 artifact 檔變動；
- policy 檔變動，包含合法 advance（在 close 期間一律拒絕）；
- metadata 漂移（在 #4）；
- missing layer 被建立，或祖先目錄被替換；
- parent 目錄被替換。

**bus 側**：
- foreign Ref 出現在 #7 的 Refs 讀取，或 epoch 在 #7 讀取時改變：拒絕。
- NameOwnerChanged 或 service PropertiesChanged 落在 #7 的 drain：拒絕。

**W 本身**：
- overflow（SYNTHETIC：先塞滿佇列）、未知 wd、`IN_IGNORED`、fd 被替換或 fdinfo 不符：都拒絕。

**正例**：
- 合法流程 holding → restore → close：holding 期間的 hardlink、N job 與 reload 都記錄，close 得到 RELEASED；GC 證明的後序 cookie 照舊驗證。
- 原 `proc_audit` 把 parent 與 child 持有的 W 和 RO FD 都判為非 writer：用真的 collector 跑。

**其他**：
- 所有失敗路徑的 durable 事件與 FD 數量都要驗證。
- 不使用 `expectedFailure` 或 `skip`。

## 7. 請 Pi 判斷

1. 由 child 在末端讀取 W、parent 不讀，這個順序與所有權是否足夠。
2. §2 的固定集合是否就是最小但足夠的範圍。特別是兩點：用 inode watch 處理別名；missing layer 用祖先監測加上路徑元件不存在的雙重證據。
3. `SCM_RIGHTS` 附帶的 fd 與 fdinfo 驗證，是否算是「從原 Root hold 推導出的純資料 FD 證據」，而不是新的 transport 或 caller override。

需要說明的是：SCM_RIGHTS 是在同一條既有的 control socket 上傳遞，沒有新增任何 socket，也不是 caller 可以選擇的通道。
