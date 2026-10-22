# 獨立跨 family 窄複審：F5-C1 v3 三項窄修（`73a0c10` → `482a89e`）

## 判定：**ACCEPT_NARROW_C1_SOURCE**

只接受 helper `70eaf241…`／tests `1a7f68c2…` 的 C1 source。這**不是** freeze、repin、長 matrix、CI、native、staging 或 formal 的接受。也不重開 v3。

我上一輪（`59df57c`）提的 R1–R4 都已閉合，Pi `d8925b7d` 的 R1（raw prefix 被丟）也已閉合。我沒有找到新的 producer／consumer 漏洞。

有兩個 mutant 存活，對應的 source 是正確的，只是沒有測試覆蓋。列為非阻擋的測試補件（§4），可以搭下一次動到這兩個檔案的 push。

## 1. Exact subject

- **審查者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。Root 與 Pi 是 OpenAI。
- **commit：** `482a89eee4f092857139dbe1ba61f8a956aeba59`，parent 為 `73a0c10`，再往前是 `eaaf6dc`。

| 檔案 | `73a0c10` | `482a89e` |
|---|---|---|
| `native_systemd.py` | `536c8b1e…` | `70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690` |
| `test_native_unit_reference.py` | `43ecf22a…` | `1a7f68c237d10bfa8c61d07de64fa44840b355700ac6f60a33466ecc594d4e81` |

- `73a0c10` 相對 `eaaf6dc` 只改了測試（+26 行），source 仍是 `536c8b1e`。
- `73a0c10` → `482a89e` 在 `scripts/` 下只動這兩個檔案（source +108／−23，tests +120），其餘是報告與 raw。
- 作者附的 `raw/f5-c1-v3-narrow/f5-c1-v3-narrow-vs-73a0c10.patch`（sha256 `3a1d843e…`，330 行）與 `git diff 73a0c10 482a89e` 這兩檔的輸出**逐 byte 相同**。
- **實讀：** 完整 source 與測試差分、作者的 `F5-C1-v3-narrow-fix-report.md`、Root 提供的 gap／batch／semantic after 原件。

## 2. 實跑

本 cloud 容器，`git archive 482a89e` 的暫存副本，以非 root 的 uid 1001 執行。沒有 cherry-pick，沒有碰 VM 或 CI。跑完已清除。

- **`test_native_unit_reference.py`：** 89 個測試中 87 個通過，0 skip，0 xfail。失敗的 2 個是 native 測試（需要真 root 加 systemd user manager），屬於環境因素，與上一輪相同。
- **Root 的兩支 probe（`1c8b929` 版）原樣重跑於 `70eaf241`**，source 前後都不變，結果與 Root 的 after 原件一致：
  - **gap probe：**
    - watch 武裝失敗的案例：prepare 就以 `PREP_WATCH_GAP` 拒絕，armAttempts=1，Ref=0，Unref=0。
    - 拒絕分支的 journal 寫入失敗：回 `PREP_SINK_GAP`，sinkFailures=1，pending=300，state HELD_REQUIRES_OWNER，Unref=0，child 存活，durable 到 `CLOSE_INTENT` 為止。
  - **語意 probe：**
    - 五個 pre-Unref 點都是 Unref 0、HELD、child 存活；
    - 舊的第 6 次 ListJobs 注入點在 Unref 之後（`unrefs_at_injection=1`），維持 UNKNOWN_PARTIAL。
- **我自己對三項修正的 mutation**（14 個，只跑 `StagingServicePrep*`，每次都還原 source）：
  - **12 個被殺：**

| 類別 | 被殺的 mutant |
|---|---|
| probe | 不做 probe；probe 不核 fdinfo；probe 不關 FD |
| `_keep_held` | 吞掉 sink failure；sinkGap 計數錯 |
| post-Unref | sink failure 誤用 `PREP_SINK_GAP` 而非 `PREP_UNKNOWN_PARTIAL` |
| parse | 丟棄 prefix；沒有 parse marker |
| 同一 batch | gap 後截斷剩餘事件；沒有 gap marker；超過上限時沒有 marker |
| reader-only policy freeze | 即上一輪的 M2 |

  - **2 個存活：** 見 §4。

## 3. 三項修正的閉合核對

### 3.1 Ref 之前的 probe（關閉我的 R1）

- **位置：** `_acquire` 中，`_recheck(acquire=True)` 之後、`REF_ATTEMPTED` 與送出 ref 之前（`native_systemd.py:4182-4183`）。
- **做法：** `_watch_probe()` 用同一組 ctx、host 與 provenance 執行 `_prep_arm_watch`、drain、fdinfo verify、seal，最後在 `finally: probe.close()` 關掉所有 probe FD。
- **失敗時：** 走原本 pre-Ref 的 `except → _refuse`，teardown 並 reap，結果 Ref=0。
- probe 不移交、不保留，close 時仍會另外武裝真正的 watch。
- 正常路徑仍只有一次 Ref 與一次 Unref，close 後 inotify FD 數為 0；這些斷言都在既有測試中。

### 3.2 Sink gap 必須明示（關閉我的 R2／R4、Pi R2）

- `_keep_held` 與 `_refuse` 改呼叫 `_sink_failed`（`:4117-4141`），拋出 `PREP_SINK_GAP`。若狀態是 UNKNOWN_PARTIAL，則拋 `PREP_UNKNOWN_PARTIAL`。
- 例外帶有：
  - `raise … from` 串接原 sink error；
  - `.reason`：原本的拒絕原因；
  - `.sinkGap`：`stage`、`state`、`reason`、`sinkError`、`durableEvents`、`pendingReceivedEvents`；
  - `.fixture`：同一個 opaque handle。
- 同一份資訊也可經 `fixture.sink_gap` 讀取。
- **保留不變：**
  - `_ledger`／`_durable` 原樣，pending prefix 不丟；
  - 真實狀態與連線保留；
  - 不送任何 Ref 或 Unref，也不重送。
- **調用點逐一核對：** `_keep_held` 的 15 個調用點中，凡是之後接著 `raise`／`_fail` 的，現在改由 sink 例外直接拋出，已帶 `fixture`。close 中所有呼叫 `_keep_held` 的路徑都先關了 `host_watch`。唯一需要在 `_keep_held` 之後做清理的 RELEASED 記錄失敗路徑，已改成 `try … finally: self._teardown(reap=False)`（`:4394-4395`）。pre-Ref 的 `_refuse` 失敗時，也先 teardown 並設為 REFUSED，再拋出。

### 3.3 已解碼的 prefix 與 source gap 明示（關閉 Pi R1）

- `_prep_inotify_events` 遇到短 header、長度超界或名稱無法解碼時，回傳**已解碼的 prefix**，再附一個 `parse` gap marker（offset、tailBytes），不猜測 tail 的內容。
- `_prep_watch_drain` 對每個已解碼事件，都先 `add` 進 ledger 再判斷：
  - **overflow、unmount、ignored、unknown-wd：** 先記事件，再緊接著記 gap marker；同一 batch 剩下的已解碼事件仍照序記錄。
  - **超過事件上限：** 記一個 `limit` marker，含 unaccountedEvents 與 tailBytes。
  - 出現 gap 就停止讀取，並拒為 `PREP_WATCH_GAP`，不宣稱已完整 drain。
- Root 的 batch after 原件（四種情況的 receivedEvents 順序）與這段程式碼的行為一致。
- **journal 端：** marker 是一般的 dict，會經 `_final`／`_record` 的游標進入 record。若 record 超過 1 MiB 等原因導致寫入失敗，現在會以 `PREP_SINK_GAP` 呈現，不會無聲消失。

## 4. 非阻擋：兩個存活 mutant（source 正確，缺測試）

- **T1：** 把 pre-Ref `_refuse` 中的 `_sink_failed` 改成吞掉例外，測試仍全過。這條 source 是正確的（我上一輪 R2 要求同樣套用，已落實），只是沒有測試覆蓋。建議補測：在 probe 或 BEFORE 失敗的同時讓 REFUSED 記錄寫入失敗，斷言 `PREP_SINK_GAP`、Ref=0、已 reap。
- **T2：** 拿掉 RELEASED 記錄失敗路徑中的 `try/finally teardown`，測試仍全過。建議補測：讓 RELEASED 記錄與緊接的 UNKNOWN_PARTIAL 記錄都寫入失敗，斷言 `PREP_UNKNOWN_PARTIAL`、已 teardown（control FD 已關）、Unref=1 且沒有重送。

兩者都是 fail-closed 路徑上的覆蓋缺口，不影響本次判定。

## 5. 其他非阻擋觀察

- **N6：** `_watch_probe` 的 drain 以 `lambda _event: None` 丟棄 probe 期間收到的事件。若因此拒絕（`SYSTEMD_FILES_CHANGED`），REFUSED 記錄中看不到觸發的那幾個 inotify 事件。這發生在 Ref 之前，且只是武裝到 drain 之間的極短窗口，所以不阻擋。若要保留證據，可改為併入 `self._ledger`。
- 我上一輪的 N1–N5 依約維持為非阻擋。已接受的有限邊界，不要求原子世界。

## 6. Pending

- Pi 對 `482a89e` 的簽字。
- Root 真整合的 portable 結果（作者的 CI112 不含 Root MEMBERS，不能合併計算）。
- 之後由 Root 進行 freeze／repin、唯一完整 matrix、CI、native、staging。缺少這些只是 pending，不構成 source 缺陷。
