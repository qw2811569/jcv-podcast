# 獨立跨 family 補件：F5-C1 容量 source gap 與 Root fixture 差分

- **審查者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。Root 與 Pi 是 OpenAI。
- **與前份報告的關係：**
  - `73a39a4` 的 `independent-F5-C1-narrow-review.md` 原文保留作歷史。
  - 但它的 ACCEPT 不涵蓋本文的 R1；在 R1 修好並另審之前，`70eaf241` 不算完整 C1 source 接受。
  - 本文只補這兩件事，不重做整包審查，也不把 N1–N6、T1／T2 升為 gate。

## A. 追補 R1：child ledger 的容量上限會吃掉 source gap marker

### 判定

對 `70eaf2413a682a059e0494da73c41759451162f50ce7332dc56c35a82c7fd690` 補一項 **REVISE（R1）**。我上一輪漏掉了這一點，Pi `085d30e9` 抓對了。

### 問題

- child 的 `_PrepWatch._add`（`native_systemd.py:2793`）對**整個 child ledger 的累計**設了 4096 筆上限，超過就拋 `SYSTEMD_JOB_CONFLICT`。這個累計包含持有期間的 job／manager 歷史。
- `_prep_watch_drain`（`:2954`）的 4096 上限則是**每次 drain 各自計數**。它在 `:2969` 加 `limit` marker、在 `:2976` 加 `parse` marker 時，同樣是透過 `watch._add`（`:3254`、`:3415`）寫入。
- 結果：ledger 一滿，第 4097 筆不論是事件還是 gap marker，都會在 `_add` 被拒，並拋出 `SYSTEMD_JOB_CONFLICT`。
  - source gap marker 從未被記錄；
  - 錯誤也被誤分類成 job 衝突，而不是 `PREP_WATCH_GAP`。
- 這不符合已接受的 v3 第 6 點（overflow 必須明列 source gap），也抵消了上一輪「gap marker 明示」修正的效果。
- 仍然是 fail-closed（Unref 0），所以不構成放行；但完整 ledger 與 gap 可見性的規格沒有達成。

### 我自己的實證

本 cloud 容器，`git archive 1ed519e`（source bytes 即 `70eaf241`），用**真的** `_prep_watch_drain` 加上**真的** child `_PrepWatch()._add`，只把 `_prep_inotify_read` 換成受控的 raw bytes。沒有 kernel 或 manager 參與。

| 案例 | 錯誤 | 已記錄筆數 | gap marker | 最後一筆 |
|---|---|---|---|---|
| 歷史 0 筆，接著 4097 筆合法 record | `SYSTEMD_JOB_CONFLICT` | 4096 | `[]` | cookie 4095 |
| 歷史 4095 筆，接著 1 筆合法 record 加 3 bytes 壞尾 | `SYSTEMD_JOB_CONFLICT` | 4096 | `[]` | cookie 71 |
| 對照：歷史 0 筆，同樣的合法 record 加壞尾 | `PREP_WATCH_GAP` | 2 | `parse`（offset 16、tailBytes 3） | 正確 |

前兩列與 Root 的 capacity actual before 逐欄一致。

### 最小修正方向（不新增 gate，由作者實作）

- 在 child `_add` 與 drain 之間協調剩餘容量，例如保留一個有界的 gap slot：
  - drain 的事件上限改為 `min(_PREP_WATCH_EVENTS_LIMIT, 剩餘容量 − 1)`；
  - 或在 `_add` 中為 `inotify-gap` marker 保留一格。
- 讓容量用盡時記下一個明確的 `limit` 或 capacity gap marker，並拋出 `PREP_WATCH_GAP`。
- 一般 job 歷史滿載時，原本的 `SYSTEMD_JOB_CONFLICT` 語意不變。
- 不放寬總上限，不改 canonical／journal authority。

### 驗證要求

- 上表兩個案例改為：`PREP_WATCH_GAP`，恰好一個 gap marker，所有已解碼事件依序保留，並維持 Unref 0、HELD、child 存活。
- 原本「純 job 歷史超過上限即 `SYSTEMD_JOB_CONFLICT`」的負例保留。
- 新 source 到時，請 Root 給 exact bytes，我只審這一段容量 delta。

## B. Root test-only commit `1ed519e`：**ACCEPT_FIXTURE_DELTA**

### Subject

- commit `1ed519efc6ed96d22eb50cd198f32a6a11e6797a`，parent `4346261`。
- 在 `scripts/` 下只改 `test_native_unit_reference.py`：`1a7f68c2…` → `79d11a06301901ba528caa13dc8a047e1d45c58f13c91b95f905e97026ed409e`，`+`／`-` 共 39 行，其餘是 raw 與收據。
- production source 不變，`native_systemd.py` 仍是 `70eaf241`。沒有放寬 FD limit。

### 逐點核對

1. **只清自己的東西。**
   - 舊的 `stop_children` 會清空**整個** `m._PREP_HELD`，等於掃到其他 fixture；而且只結束 synthetic child，沒關 fixture 自己的 holder、source、journal 與 parent FD。
   - 新的 `cleanup_children(children, fixtures)` 由每次 `setUp` 綁定**當次**的 list：
     - 先結束自己的 synthetic child；
     - 再只把自己的 fixture 從 `_PREP_HELD` 移除；
     - 只有 `_host['held']` 非空時才呼叫 production 的 `_teardown(reap=False)`，所以已 teardown 的不會再關一次；
     - 不掃描其他 fixture，也不碰 production 物件。
   - 巢狀 subtest 再呼叫 `setUp` 時，各自登記自己的 cleanup。
   - `prepare()` 在例外時只收 `exc.fixture`，也就是同一個 opaque handle。
2. **時機在斷言之後。** `addCleanup` 在測試本體與斷言之後才執行，不影響 HELD、child 存活、Unref 0 這些斷言。
3. **parse-gap 測試沒有被放寬。**
   - 新斷言從 durable 事件中挑出 `cookie==71` 與所有 `inotify-gap`，要求恰為「事件加一個 parse marker」。由於所有 gap marker 都被挑進來，exactly-once 仍成立。
   - child 一側另外要求真 kernel 的無關 sibling 事件必須出現在 ledger 中。
   - 這修正了舊斷言「整個 ledger 只能有 2 筆」的錯誤要求：環境中真實發生的無關事件，本來就應該被完整記錄。
   - 只做寫入與 unlink 的 sibling 事件 cookie 為 0，不會與 71 混淆。

### 實跑

本 cloud 容器，uid 1001。

| 項目 | 結果 |
|---|---|
| `test_native_ci.py` | `Ran 182 … OK` |
| `test_native_unit_reference.py` | 89 個中 87 個 PASS，失敗的 2 個是需要真 root／systemd 的 native 測試（環境因素） |
| FD 計數：同一個 process 重複跑 6 個 `test_c1_*` 四輪，舊 fixture（`4346261` 版） | 4 → 607 → 1207 → 1807 → 2407，每輪約洩漏 600 個，Root 所說的晚段 EMFILE 成因得到重現 |
| 同上，新 fixture | 4 → 5 → 5 → 5 → 5，穩定 |
| 用新測試殺 parse mutant：丟 prefix／沒有 marker／marker 記兩次 | 全部被 `test_c1_watch_gap_prefix_is_durable_once_on_parent_and_child_paths` 殺掉，exactly-once 斷言仍有效 |

### 判定

**ACCEPT_FIXTURE_DELTA**，只限這份 test-only 差分。它不涵蓋 §A 的 R1，也不是 freeze、pin、CI 或 native 的接受。

## Pending

- 作者的 R1 容量窄修，待 exact bytes 後另審。
- Pi 簽字。
- 之後由 Root 進行 freeze／repin、唯一 matrix、CI、native。
