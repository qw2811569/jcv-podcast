獨立Claude59df57c report Root已FULL讀，僅536c8b1e的窄REVISE：preflight/sink兩項與Root先交重合。其R3 reader-only與mask/EOF coverage已在你73a0c10新tests/12mutants結果關閉，勿為舊subject再重做；R4 sink visibility test隨目前sink修正補。Pi R1有效raw prefix解析丟失已另交，Root已真probe。請只收斂三個已確認source缺口＋相應回歸，不增加設計gate/新selector/原子世界；N1–N5均是nonblocking，不擴本輪。你的73來源helper未變536、3test補件與12mutantsRoot已讀並合，下一source checkpoint以exact新bytes交，仍勿長matrix/pin/CI/VM。

--- INDEPENDENT FULL ---
# 獨立跨 family 審查：F5-C1 v3 WIP 實碼（helper `536c8b1e…`）

## 判定：**REVISE（窄修）**

需要修兩項 source，兩項都是 Root 已交給作者、我也獨立重現的缺口：

- **R1**：Ref 之前沒有先試一次 watch 能否武裝；
- **R2**：拒絕分支的 sink failure 被吞掉。

另外要補兩個測試，把這兩項及 policy freeze 的 mutation 殺掉（R3／R4）。

其餘 v3 規格點（P1–P4、移交、單一 reader、尾段、兩階段 host 回合、ledger、FD 收尾），在這個 SHA 上我沒有找到確切的 producer／consumer 漏洞。

這**不是**新的設計 gate，也不重開 v3。source 接受也不等於 freeze、pin、CI、native、staging 或 formal。

## 1. Exact subject

- **審查者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。Root 與 Pi 是 OpenAI。
- **作者 checkpoint：** `eaaf6dc`（`8163cb3` → `eaaf6dc`）。

| 檔案 | sha256 |
|---|---|
| `native_systemd.py` | `536c8b1e898cf24a52a82f67d8a4c3d45219691f15f4b972bfaa439b50c549ab`（前版 `9de4ced5…`） |
| `test_native_unit_reference.py` | `1721e4e2fe8adf6c…`（前版 `c65439b4…`） |

- **Root 整合版 `1c8b929`：** 上面兩檔 bytes 相同。trust 為 `a8ab7605…`，相較作者分支只多了已接受的 `c685c1a` budget hunk（作者分支基於較早的 `8163cb3`，所以 trust 仍是 `16aa291d…`）。其他四個 native 檔不變。
- **本報告只針對 `536c8b1e`／`1721e4e2`。** 作者若之後再交 checkpoint，需另審，不混版接受。
- **實讀：**
  - Root v3 決定（`F5-C1-design-v3-root-decision.md`）與我的 P1–P4（`25a3b94`）；
  - 完整 helper 差分（+721／-163）與新增的 C1 測試；
  - Root 的 `F5-C1-root-source-feedback.md`、`F5-C1-wip-root-semantic.json`、`F5-C1-wip-root-gap-probes-corrected.json`，以及兩支 probe 原始碼；
  - `pi-F5-C1-source/packet` 只讀，沒有編輯。

## 2. 實跑

本 cloud 容器，`git archive 1c8b929` 的暫存副本，以非 root 的 uid 1001（`setpriv`）執行。沒有 cherry-pick，沒有碰 VM、CI 或 metadata。

- **`test_native_unit_reference.py`：** 81 個測試中 79 個通過。失敗的 2 個是 native 測試（`NativePrivateTests…start_stop`、`StagingServicePrepNativeTests…ref_check_close`），需要真 root 加 systemd user manager，屬於環境因素。所有 F5／C1 的 portable 測試都通過，0 skip。
- **Root 的兩支 probe 原樣重跑**，source 前後都是 `536c8b1e`，結果與 Root 的 corrected 版本一致：
  - 語意 probe：五個 pre-Unref 點（tail jobs、tail Refs、TAIL 後 config、commit 後 config、commit 後 property）都是 Unref 0、HELD、child 存活。舊的第 6 次 ListJobs 的注入時間點已在 Unref 之後（`unrefs_at_injection=1`），結果是 UNKNOWN_PARTIAL。它是 post-Unref 的正確分類，不能當成 pre-Unref regression，也不能當成同點 GREEN。
  - gap probe：
    - `watch_unavailable_before_prepare`：prepare 沒報錯，armAttempts=0，refCount=1，到 close 才 `PREP_WATCH_GAP`；
    - `journal_failure_during_refused_close`：只回 `REFERENCE_NOT_OWNED`，sinkFailures=1，pending 300，沒有 durable HELD。
- **我自己的 mutation**（只跑 `StagingServicePrep*`，每次都還原 source）：

| Mutant | 結果 | 被哪個測試殺掉／說明 |
|---|---|---|
| M3：fdinfo 不比 mask | KILLED | `…kernel_fdinfo_membership…` |
| M5：control EOF 但 proc 仍活時不判 LOST | KILLED | `…chunk_disconnect…keep_true_state` |
| M6：接收錯誤時不關已收的 FD | KILLED | `…scm_rights_and_map_faults…close_received_fds` |
| M7：namespace 事件不依名稱過濾 | KILLED | `…unrelated_sibling_activity…` |
| M8：commit 後不 drain queue | KILLED | 27 個 subtest 失敗 |
| M9：sdev 直接與 st_dev 比 | KILLED | 大量測試失敗 |
| M10：只 watch 直接 parent，不往上走祖先鏈 | KILLED | `…after_commit…notified_drift` |
| M12：child 不核 fdinfo | KILLED | — |
| M13：尾段不核 Refs | KILLED | — |
| M14：忽略 NameOwnerChanged | KILLED | — |
| **M1：拿掉 `IN_MASK_ADD`** | **SURVIVED** | 等價 mutant，見 §4 C1 |
| **M2：`_recheck_frozen` 不核 policy raw／witness** | **SURVIVED** | 見 R3 |
| **M11：`_keep_held` 不吞 sink failure** | **SURVIVED** | 見 R4 |

## 3. 必修（REVISE）

### R1：Ref 之前沒有 watch 可行性測試（Root 回饋 1，已重現）

- **問題：** `_prep_arm_watch` 只在 `close()` 被呼叫（`native_systemd.py:4261`），`_acquire`（`:4100-4125`）在送出 ref 前沒有武裝過。如果環境無法武裝（watch 上限、fdinfo 不可讀、sdev 編碼不同、祖先 FS 不支援等），會先成功 Ref，等到 close 才發現無法 Unref，最後變成 HELD_REQUIRES_OWNER。這違反已接受的 Pi §3.1：「Ref 之前武裝一次可行性測試，隨即關閉」。
- **最小修正：** 在 `_acquire` 中 `self._recheck(acquire=True)` 之後、`REF_ATTEMPTED` 與送 ref 之前，加入：
  ```python
  probe = _prep_arm_watch(self._ctx, self._host)
  try: _prep_watch_verify(probe.fd, list(probe.watches.values()))
  finally: probe.close()
  ```
  - 失敗時走既有的 pre-Ref `_refuse`，Ref=0。
  - probe 不移交、不當成持有期的 watch；close 時仍重新武裝真正的 watch。
- **驗證：**
  - 負例：patch 讓 `_prep_arm_watch` 拋錯，應在 prepare 時就拒絕，`refCount=0`、`REFUSED`、inotify FD 數為 0。
  - 正例：既有的正常 prepare → close 路徑仍是唯一一次 Ref 與一次 Unref，close 後 inotify FD 數為 0。

### R2：拒絕分支吞掉 sink failure（Root 回饋 2，已重現）

- **問題：** `_keep_held`（`:4078-4085`）寫著 `except Exception: pass`。在 300 筆已收事件加 foreign Ref 的拒絕分支，HELD journal 寫入失敗時，外層只看到 `REFERENCE_NOT_OWNED`，pending prefix 沒有被明示。這不符合 v3 第 6 點與 Pi §3／§6「未落盤的部分要明列為 sink gap」。
- **最小修正：**
  - 保留 HELD／Unref 0／child 存活，保留 `_ledger`／`_durable` 原樣，不改 canonical record。
  - 只讓 sink failure 在外層可見，例如在 fixture 上記下 `sinkGap={'pending': len(self._ledger) - self._durable, 'error': <原錯誤>}`，或拋出帶原錯誤 chain 的明確例外。
  - 不改成 RELEASED，不殺 holder，不重新 Ref 或 Unref。
  - 同一個寫法也套用在 pre-Ref 的 `_refuse`（`:4087-4090`，影響較小，因為還沒 Ref）。
  - post-Unref 的不確定狀態仍維持 UNKNOWN_PARTIAL。
- **驗證：** Root gap probe 的第二案改為斷言：sink gap 可見、pending=300、state HELD、Unref 0、child 存活。這個新斷言就能殺 M11。

### R3：policy reader-only freeze 缺少能殺 M2 的測試（作者自列的 coverage）

- **現況：** `test_c1_index_is_frozen_after_the_close_starts` 是在尾段寫入 policy，這會被 inotify 先抓到，所以就算拿掉 `_recheck_frozen` 的 raw／witness 比對，測試仍然通過。
- **要求：** 需要一個 inotify 看不到、只有 Root reader 會看到的變化，例如 patch `trust._read_regular`，讓它回傳合法的 index advance。斷言兩個回合（FENCE 之後、TAIL 之後）都拒為 `PREP_POLICY_DRIFT`，Unref 0。

### R4：sink 可見性的測試（隨 R2）

見 R2 的驗證。

## 4. 作者自列 coverage 的對照

- **C1 mask union（M1）：** 在目前的 source 中，mask 只依 inode 型別固定為 `_PREP_FILE_MASK` 或 `_PREP_DIR_MASK`（`:2861-2864`），同一個 inode 每次都加同一個 mask，所以拿掉 `IN_MASK_ADD` 是**等價 mutant**，不是 source 缺口。P1 已由 `IN_MASK_ADD` 加 fdinfo 精確比對落實。若要測，可以在測試中 patch 角色 mask 使其不同，再驗 fdinfo 等於聯集；或在 source 註明「同型別 mask 固定，聯集即本身」。兩種做法擇一即可，不需要新增 gate。
- **C2 EOF 但 proc 仍活：** 在這個 SHA 上，M5 已被現有測試殺掉。作者的新測若是另一個語意點，以作者下一個 checkpoint 為準。
- **C3 reader-only policy freeze：** 即 R3。

## 5. 逐點核對（無確切漏洞）

- **固定來源與祖先鏈：**
  - 四個 held 檔透過原 FD；policy 對 `ctx['seen']`（`_read_regular` 的 7 欄 witness 順序一致）；bootstrap 加 36 檔 closure 用 entry 的 8 欄 witness，含 ctime。
  - 每條路徑從 `/` 起以 `O_NOFOLLOW` 逐層開啟，每層只對固定的下一個名稱判斷。
  - 缺席的 layer 由最近的現存祖先 watch 固定名稱；unit dirs 與已盤點的 drop-in／dependency dir 用 `['*']`。
  - 武裝之後再核 held、inventory、`fresh()`。
- **FD 與 fdinfo：**
  - queue 是 `NONBLOCK|CLOEXEC`；child 檢查 `anon_inode:inotify`、四個 seal、`O_RDONLY`、`CLOEXEC`。
  - fdinfo 的 wd 集合、ino、mask 精確相等；sdev 以 `>>20`／`&0xfffff` 解碼（P2 落實，M9 被殺）。
- **同一個 queue、封印的 map：**
  - 在原 SEQPACKET 上恰好傳兩個 SCM_RIGHTS FD，`MSG_CMSG_CLOEXEC`。
  - TRUNC、CTRUNC、外來 cmsg、FD 數量不對，一律拒絕並關閉所有已收的 FD。
  - map 是 canonical、有上限（≤1 MiB、≤512 wd），只當資料使用，child 不據此開檔。
  - 一般指令若夾帶 FD 也會拒（P4 落實）。
- **唯一 reader：** parent 只在移交前 drain 一次，之後只保留不讀取的副本，到 close 結束才關閉。child 在接收後與 commit 後各 drain 到 EAGAIN；gap bits、未知 wd、事件超過上限都拒。
- **NameOwner、property、job、deadline：** match rule 與 callback 核 sender、path、arg0；closing 與 own GC 的區分沿用 C2。尾段依序核 jobs、epoch、Refs、drain、callback、deadline。
- **兩階段 Root 回合：** `_recheck_frozen` 在 FENCE 後與 TAIL 後各執行一次：policy 只認 `seen`，加上 bootstrap 重驗、真實 fresh metadata、`_prep_host_check`、deadline。最後一次之後沒有任何 method call、HTTP 或往返。
- **Ledger 與 cursor：** 事件到達時就併入 `_ledger`，只有 append 成功才推進 `_durable`。commit 之前 `CLOSE_INTENT` 必須先 durable，失敗就 abort，結果是 HELD。
- **GC 與 FD 收尾：** 成功或拒絕時，`host_watch` 在 parent 端關閉，child 端關閉 `received`。post-Unref 失敗一律 UNKNOWN_PARTIAL，不重送。

## 6. 非阻擋觀察（可選）

- **N1：** `_prep_arm_watch` 對 policy 與 closure 是**先核 bytes 再 `add`**（`:3099-3111`）。改成先 `add` 再核，可以把「核完到武裝之間」的變化也納入 queue。policy witness 沒有 ctime，所以只在 policy 上有理論價值；這屬於 v3 已列明的有限邊界。
- **N2：** `_prep_inotify_events` 用 strict UTF-8 解碼（`:2890`）。被 watch 的祖先目錄（`/`、`/etc`、`<HOME>`）裡若出現非 UTF-8 的無關檔名，會被拒為 `PREP_WATCH_GAP`。這是 fail-closed 的可用性問題，可改成 bytes 比對。
- **N3：** 繁忙祖先目錄（例如 `<HOME>`）的無關事件會計入 4096 上限並進入 ledger，也只影響可用性。
- **N4：** child 的 `wait()` 上限是 timeout+2，也就是 32 s（`:3379`）。Root 最後一次 host 回合（36 檔 hash 加 metadata）若超過這個時間，會以 Unref 0、HELD 結束，仍是 fail-closed。native 驗收時應記錄實際耗時。
- **N5：** NameOwnerChanged 的 callback 沒有再核 interface／member，只依賴 match rule。可加 `sd_bus_message_is_signal`。

## 7. Pending

- 作者的 R1–R4 窄修與下一個 checkpoint（另審 exact SHA）。
- Pi 的 source 簽字。
- 之後才是 freeze／repin、完整 matrix、CI、native、staging。
