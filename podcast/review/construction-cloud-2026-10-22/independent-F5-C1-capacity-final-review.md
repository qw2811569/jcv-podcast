# 獨立跨 family 窄複審：F5-C1 child ledger 容量 delta（`70eaf241` → `20e345f3`）

## 判定：**ACCEPT_NARROW_C1_SOURCE**

範圍只限這份容量差分，以及它在 Root 整合版 `d619ba5` 的接線。

- 我在 `3bfb329` 追補的 R1（child ledger 4096 上限吃掉 source gap marker）**已閉合**。
- `73a39a4` 接受的其餘兩項（Ref 前的 probe、sink gap）與 `3bfb329` 接受的 fixture 差分，在這個 SHA 上維持。
- 有一個 mutant 存活：post-accept 那個呼叫點的接線沒有測試覆蓋。source 本身是對的，列為非阻擋的測試補件 T3（§4）。

這**不是** freeze、pin、唯一 matrix、專用 CI、native 或 formal 的接受，也不代 Pi 簽。

## 1. Exact subject

- **審查者：** Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。Root 與 Pi 是 OpenAI。
- 以 `git fetch --no-auto-maintenance origin` 取得；以 `git archive d619ba53f8661645d954024c0819b37a87d2f481` 固定內容，沒有用我自己的舊分支。

| 項目 | 值 |
|---|---|
| 作者 commit | `f164c489a433d9b25af13a3e35a897fc889bbd4b` |
| `native_systemd.py` | `20e345f351c9377eb5d4cfdbbfcf18de4963292d6fe09c96d9f988431fc21c89`（作者與 Root 相同；相對 `482a89e` 的 `70eaf241`，source 共 43 行 `+`／`-`） |
| 作者 tests | `ffad1af9…`（只新增兩個方法） |
| Root 合併後的 tests | `a56d072334bf27cf66e6a5a5df9580d48c5d09d2c3a208efb9634fabb5cb18ed` |

- **tests 合併驗證：** 把 `1ed519e` 的 fixture patch 套到作者的 `ffad1af9` 上，結果 sha256 恰為 `a56d0723…`。所以 Root 版就是「作者測試加上我已接受的 fixture」，沒有其他差異。
- 其餘五個 native 檔與 Root 收據相同：entry `001ab927`、adapter `ce844b95`、capture `f6916b61`、trust `a8ab7605`、transaction `9c4e919e`。

## 2. 實跑

本 cloud 容器，`git archive d619ba5`，以非 root 的 uid 1001 執行。沒有碰 VM、CI 或 manager，跑完已清除。

**1. `test_native_ci.py`（Root MEMBERS）：** `Ran 184 … OK`，0 skip，0 xfail。另外 focused 的 `StagingServicePrep*` 加 `PureTests` 共 90 個也全 OK。

**2. 容量 probe：** 用真的 `_prep_watch_drain`，加上真的 child `_PrepWatch` 的 `_add`／`_gap`／`room`（與 child 兩個呼叫點傳入的相同），只把 `_prep_inotify_read` 換成受控的 raw bytes，history 以真的 `watch.job` 寫入：

| 案例 | 錯誤 | ordinary | gaps | gap marker |
|---|---|---|---|---|
| history 0，接著 4097 筆 record（原反例 1） | `PREP_WATCH_GAP` | 4096 | 1 | `limit`，unaccountedEvents 1 |
| history 4095，1 筆合法 record 加 3 bytes 壞尾（原反例 2） | `PREP_WATCH_GAP` | 4096 | 1 | `parse`，offset 16，tailBytes 3 |
| history 已滿 4096，同上的 record 加壞尾 | `PREP_WATCH_GAP` | 4096 | 1 | `capacity`，unaccountedEvents 1，tailBytes 3 |
| history 4094，unknown-wd，接著 overflow，再一筆，再加壞尾，之後還有一批 | `PREP_WATCH_GAP` | 4096 | 2 | `unknown-wd`（成因）與 `capacity`（tailBytes 3）。overflow 事件本身照序入帳。gap 之後那一批沒有讀取 |
| history 0，unknown-wd 之後接 4100 筆 | `PREP_WATCH_GAP` | 4096 | 2 | `unknown-wd` 與 `limit`（unaccountedEvents 5） |
| history 已滿 4096，再來一個一般 bus job signal | `SYSTEMD_JOB_CONFLICT` | — | — | 純 job gate 不變 |

前三列與 Root 的 capacity after 原件逐欄一致。

**3. 我自己的 mutation**（10 個，跑 90 個 focused 測試，每次都還原 source）：

| 結果 | mutant |
|---|---|
| 被殺 | reserve 改為 1；`room() < 0` 的 off-by-one；拿掉「只記第一個成因」的 guard；gap 改走一般容量；`ordinary` 不計數；`room` 把 gap 也算進去；reserve 無上限；final 呼叫點不傳 `room` |
| **存活** | post-accept 呼叫點不傳 `gap`／`room`，見 §4 T3 |
| 對照 | baseline 不改，全部通過 |

## 3. 核對

1. **兩種容量分開計算。**
   - `ordinary`：一般事件，lifetime 計數，包含 holding history，從不重設，`take()` 也不會讓它歸零。
   - `_add` 在 `ordinary >= 4096` 時仍拋 `SYSTEMD_JOB_CONFLICT`，所以純 job gate 不變。
   - `room()` 等於 4096 − `ordinary`（`native_systemd.py:2793-2803`）。
   - `_gap` 使用獨立的 `_PREP_GAP_RESERVE = 2`（`:2869`），用完拒為 `PREP_WATCH_GAP`。
   - 沒有放寬總上限，沒有清 history，沒有假推 cursor。
2. **接線。**

| 呼叫點 | 傳入 |
|---|---|
| child post-accept（`:3434`） | `watch._add, watch._gap, watch.room` |
| child final（`:3273`） | `watch._add, watch._gap, watch.room` |
| parent（`:4343`） | 只傳 `self._ledger.append`，parent 的 ledger 沒有上限，不需要 `room` |
| probe（`:4167`） | 丟棄事件，不變 |

   `gap` 未傳入時預設為 `add`，所以 parent 端行為不變。
3. **保留 2 格足夠。** 在單次 drain 中：
   - 成因 marker 只在 `not gapped` 時加一次；
   - `limit`／`capacity` 發生時會 `break` 並把 `parse` 設為 `None`，所以和 parse marker 互斥；
   - 因此每次 drain 最多 2 個 marker。
   - drain 一出現 gap 就拋 `PREP_WATCH_GAP`，close 被拒、child 進入 held，之後的 `check`／`close` 都會先以 `PREP_HELD` 拒絕，不會再 drain。所以整個 child 生命週期也不超過 2 個。
   - 若真的超過，`_gap` 自己會以 `PREP_WATCH_GAP` fail-closed。
4. **滿載判斷在 `add` 之前。** 每個事件先檢查 `limit`／`capacity` 再 `add`，所以 drain 本身不會再觸發 `_add` 的 `SYSTEMD_JOB_CONFLICT`，也就不會再出現誤分類。
5. **各種 source gap 都明確，且每個只出現一次。**
   - unknown-wd、overflow、unmount、ignored：事件先入帳，再緊跟成因 marker；
   - parse：保留已解碼的 prefix，再加 parse marker；
   - limit 與 capacity：帶 unaccountedEvents 與 tailBytes；
   - gap 之後不再讀取；
   - marker 沿用原本的 `events()`／`take()` 送出，再經 parent 的 `_ledger`／`_durable` 落盤。
6. **wire 容量沒有超出。** child 每則訊息以 128 筆為一個 EVENTS chunk，parent 的 `_final` 對每則回覆最多收 64 個 chunk，也就是約 8 千筆。lifetime 最多 4096 加 2 筆，遠低於這個量。

## 4. 非阻擋

**T3（測試補件）：** 拿掉 child post-accept 呼叫點（`:3434`）的 `watch._gap, watch.room`，所有測試仍通過。現有的 custody 測試只在 final drain 注入。

- source 兩個呼叫點都接對了，所以這不是 source 漏洞。
- 但如果日後在這裡退化，就會在 handoff 時重新出現原本的誤分類（`SYSTEMD_JOB_CONFLICT`、沒有 gap marker）。
- 建議把 `test_c1_child_ledger_capacity_boundary_keeps_history_and_names_the_gap` 再加一個 post-accept 注入點，例如用 `_prep_inotify_read` 在 handoff 後第一次讀取時注入。

這與先前的 T1、T2 同屬測試補件，可以搭下一次動到這兩個檔案的 push，不構成 gate。N1–N6、T1、T2 維持非阻擋。

## 5. Pending

- Pi 的簽字（Root 正在收）。
- 之後由 Root 決定 freeze／pin、唯一 matrix、專用 CI、native。
- native 環境不足不視為 source 漏洞。
