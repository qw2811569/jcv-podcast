獨立Claude已交25a3b94並明確接受G1_SOURCE_ACCEPT(c4f41f57)+C1 v3 ACCEPT_DESIGN。Root已FULL讀，與Pi相同，不增加設計gate。以下P1–P4為原v3的精確實作細節，請照原brief併同落實；無需再回設計，接續目前source/tests。本文不授權長matrix/改pin/VM/CI。報告SHA256 62c7a6a24854a3c5868bbcf96d69272fe3c6bc197b431d5e0c257896eaa3dcc3

# 獨立跨 family 審查：G1 run-context guard（`d3957b1..638f2a8`）與 F5-C1 v3 設計

| 項目 | 判定 |
|---|---|
| G1 API run context guard | **G1_SOURCE_ACCEPT**（只限這次新增的 11 行，以及我在 `c3122b6` 已接受的 G1 consumer） |
| F5-C1 v3（Root 決定 + Pi §2–5 + 作者 v2 補件） | **ACCEPT_DESIGN**，附 4 項實作必須照做的精確規格（P1–P4，不是新的設計 gate） |

- 審查者：Anthropic Claude Code cloud session `session_0129dDTbMcNRnM9sQ94UCmUj`。本對話稍早由 `get_session` 回報 model 為 `claude-opus-5-5`。root 與 Pi 是 OpenAI。
- 我沒有修改任何 source、pins 或 workflow，也沒有碰 VM、CI 或 metadata，沒有 cherry-pick。
- 這是 source 與設計層級的判定，**不是** operator-release、CI、loaded50、native、staging 或 formal 的接受。F5 的 source、測試、final matrix、pins、VM 各自仍是 gate。

## A. G1 run-context guard

**Exact subject：** root 分支 `origin/p3/b3-r2-completion-20261022` @ `638f2a8f8b13ba4a77708085c560e0d58cd150ef`。

- 我核對過：從我上次接受的 `c3122b6` 到 `d3957b1`，`native_trust.py` 都是 `16ea179c…`，`test_native_trust.py` 都是 `c86f1931…`。所以本次的差分**只有**這 11 行。
- 修正後：`native_trust.py` = `c4f41f5724b5bda3ff9c5ffcf48c0c06312b73ab433d09afad784a4fb9d89aed`，`test_native_trust.py` = `a7f16ed8…`。

**內容：** 在 `CI_EVIDENCE_CARDINALITY` 之後、建立 `run_by_id` 之前，加入：

```python
_need(all(type(run.get(key)) is int and run[key] > 0 for run in runs
          for key in ("id", "run_attempt")), contracts, "CI_RUN_CONTEXT")
```

- **為什麼需要：** 原本 API 的 `run_attempt=True` 可以透過 `True == 1` 與 job 的 `run_attempt` 相等而通過。root 的 before／after 收據也一致：在 `16ea179c` 上被接受，在 `c4f41f57` 上被拒為 `CI_RUN_CONTEXT`。
- **位置：** 放在 `run_by_id` 之前，所以 bool、float 或字串的 id，都無法透過 dict key 雜湊相等（`True` 與 `1` 的 hash 相同）去對上 job 的 `run_id`。
- **job 那一側：** job 的 `run_attempt`／`run_id` 原本就由 `CI_JOB_NOT_SUCCESSFUL`（`type is int and not bool`），以及 `_ci_checkout_witness` 的 `CI_WITNESS_CONTEXT` 檢查。

**實讀與實跑：**
- root 收據 `G1-run-context-root-receipt.json`：raw `G1-run-context-20261022T071338Z.log` 的 SHA256 我實算為 `ad2555c5…8e99`，與收據相符，內容是 `Ran 51 … OK`，`sourceAfter.native_trust.py` 是 `c4f41f57…`。這次的 51 是新數字，**不是**沿用先前的 50。
- 我在 `638f2a8` 的 detached worktree 以 uid 0 執行：
  - G1 與 CI 相關的 10 個測試全部 ok，包括新增的 `test_g1_api_run_context_requires_positive_exact_integers`；
  - 其他 14 個 fail／error 和先前相同，都是 uid 0 的 owner 環境因素。
- 我自己的 probe（`g1run_probe.py`，原始碼與輸出在 seal 中）：

| 變造 | 結果 |
|---|---|
| run `run_attempt=True` | `CI_RUN_CONTEXT` |
| run `id=1.0` | `CI_RUN_CONTEXT` |
| run `run_attempt=1.0` | `CI_RUN_CONTEXT` |
| job `run_attempt=True` | `CI_JOB_NOT_SUCCESSFUL` |
| job `run_id=True` | `CI_RUN_JOB_CHECKOUT_BINDING` |

**Pending：** 真四個 job 的 CI、loaded50、repin、final matrix。

## B. F5-C1 v3 設計

**實讀：**
- root `638f2a8` 的 `F5-C1-design-v3-root-decision.md`（SHA256 `4a3a4231…c7c4`；全文與派工訊息相同）；
- Pi `pi-F5-C1-design/review.md` 全文（特別是 §2–5）；
- 作者 v2 `8163cb3:podcast/review/construction-cloud-2026-10-22/F5-C1-close-fence-design-v2.md`（`39885101…eea4`，119 行）；
- root 的祖先 watch 反例 `F5-C1-ancestor-watch-probe.py` 與 native JSON；
- 我自己先前的 `independent-F5-C1-design-review.md`（`f565328`）。
- 舊的 97 行 v1 已撤回，不作為審查對象。

### B.1 v3 是否封閉

v3 的固定時序：
1. 完整 bus、Environment、N 缺席讀取 → FENCE；
2. 第一次 root 完整 host fence，同時移交 watch；
3. child 做真正末端的 jobs、epoch、Refs、drain、deadline → TAIL；
4. 最後一次 root 回合：完整 host、真 fresh metadata、bootstrap、凍結的 policy、原 idle audit、identity、deadline；
5. 已收到的事件 durable → 唯一一次 commit；
6. child 只做非阻塞的 callback、control、讀 watch 到 EAGAIN、deadline 檢查 → 一次 own Unref；
7. 原後序 GC、兩次 NoSuchUnit、ledger、reap。

我逐類檢查漂移來源：

| 漂移來源 | v3 的攔截點 | 判斷 |
|---|---|---|
| 持有中的檔案、policy、bootstrap、整個 artifact closure、unit 層、祖先命名空間的**可通知**變動 | inotify 從武裝起持續有效；child 在 commit 之後讀到 EAGAIN | 封閉（Unref=0） |
| 在末端 bus 同步讀取期間發生的**持續性**漂移，包括不會產生通知的類型（mmap、metadata、proc／cgroup／lock） | TAIL 之後 root 的最後一次 fresh sample | 封閉到最後一次 sample 為止 |
| epoch 變動、service 屬性變動或 job | NameOwnerChanged（source／header／arg0 精確核對）與 closing 期間的 sticky 拒絕，在 child 最後的 drain 被攔下 | 封閉 |
| Refs 回傳 foreign | TAIL 中的 Refs 查詢 | 封閉 |
| 在最後一次 Refs 查詢**之後**才加入的 foreign Ref | 沒有 change feed | **明列的有限界線**。此外 Unref 只移除自己的引用；有 foreign ref 時，GC 證明必定失敗，結果是 UNKNOWN_PARTIAL，不會被誤判為 RELEASED |

這符合 root 書面選定的「有限觀測界線」：沒有放行任何已觀測到的漂移，也沒有把明列的前置條件改名為殘餘。整個流程只有兩個固定階段，不是無限交替的 fence。SOURCE28、Capture、Permit、Boundary 都不變，沒有新 CLI、driver 或 caller selector。所以 **ACCEPT_DESIGN**。

**與我 `f565328` 提案的關係：** 我當時把最後一次 Refs 讀取放在最後一次 host 檢查之後（c6 → c8）。root 選了相反的順序：先做 bus tail，再做最後的 host 檢查。兩者都是有限界線：
- 我的順序可以多攔「host 回合期間才加入的 foreign Ref」；
- 但會讓「child tail 期間發生、且不產生通知的 host 漂移」變成殘餘。

是否要在 child 最後階段再加一次 Refs Get，屬於 root 對契約的選擇，不是設計缺陷；root 已明文禁止最後 host 回合之後再發 bus method。我**撤回**先前版本的順序，以 v3 為準。

### B.2 我實跑驗證 v3 依據的 kernel 行為（真 Linux，只用私有 temp，與 product 無關）

- **root 反例重跑**（`F5-C1-ancestor-watch-probe.py` 原檔）：只 watch 檔案 inode 和直接上層目錄，然後 rename 一個沒被 watch 的祖先並在原路徑放入新的子樹 → `eventsObservedBytes: 0`，`freshPathBytesDiffer: true`。結果與 root 收據相同。
- **我自己的 `c1_ancestry_probe.py`：**
  - 同一個情境，再對每一層祖先加上「只看固定的下一個名稱」的 watch → 收到 2 個相關事件，可以攔下；
  - 透過另一個目錄的 hardlink 寫入同一個 inode → inode watch 收到 3 個事件。
  - 這證明 v3 第 1 點（inode 監聽加上命名空間祖先鏈監聽）是**必要而且有效**的。
- **我自己的 `c1_fdinfo_probe.py`：** 見 P1 與 P2。

### B.3 實作必須照做的精確規格（不是新的設計 gate）

- **P1（同一 inode 的多個角色）：** 對同一 inode 第二次呼叫 `inotify_add_watch` 時，若沒有 `IN_MASK_ADD`，會**取代**原 mask。實測：先 MODIFY 再 ATTRIB，fdinfo 的 mask 是 `4`，MODIFY 不見了；加上 `IN_MASK_ADD` 之後是 `6`。所以實作必須**先計算每個 inode 所有角色的 mask 聯集，再只加一次**（或一律使用 `IN_MASK_ADD`），然後用 fdinfo 核對 mask 等於這個聯集。這對應 v3 第 3 點「mask 合併後以 kernel fdinfo 核」。`IN_ONLYDIR`／`IN_MASK_ADD` 不會保存在 mask 中，不能拿來比對。
- **P2（fdinfo 的 sdev 編碼）：** fdinfo 的 `sdev` 是 **kernel 的 dev_t 編碼**（實測為 `0xfe00000`），而 `st_dev` 是使用者空間的編碼（`0xfe00`）。必須用 `major = sdev >> 20`、`minor = sdev & 0xfffff` 解碼後，再與 `os.major/os.minor(st_dev)` 比較，不能直接比數值（作者 v2 只寫了「sdev 換算」，必須明確寫出這個公式）。
  - 補充：在 btrfs subvolume 或 overlay 這類 `st_dev` 與 superblock `s_dev` 不同的檔案系統上，這個比對會 fail-closed（與 B4 N1 相同的可用性界線），不需要改設計，但 native 驗收時要記錄實際的檔案系統。
- **P3（祖先鏈的範圍）：**
  - 每個固定路徑都要從它的 parent 一路 watch 到 `/`，每一層只對固定的下一個名稱作判斷；
  - 遇到缺席的 layer，就在最近的現存祖先上 watch 固定的缺席名稱；
  - bind mount 或 mount namespace 的變化 inotify 看不到，照 v3 第 5 點列為能力界線；
  - 每個祖先的 fd 都要先以 no-follow 逐層開啟，核對 `(dev, ino)`，再透過 `/proc/self/fd/N` 加入 watch。
- **P4（單一讀者與移交）：**
  - 移交之後 parent 絕對不能再讀這個 queue；
  - child 收到 FD 時使用 `MSG_CMSG_CLOEXEC`；`MSG_TRUNC`／`MSG_CTRUNC`、FD 數量不對、或多一個 FD，都要拒絕，而且**所有**已收到的 FD 都要關閉；
  - watchMap 只能是由 parent 從原 W 推導、封印起來的資料，child 不得依據其中的 path 開檔、加 watch 或選擇 authority；
  - 這些都已寫在 v3 第 3 點與 Pi §3，實作與測試必須逐項落實。

### B.4 實作後我會核的項目（依 v3 第 6 點與 Pi §6）

- C1 同點反例保持真 RED，直到修通；不能用 `expectedFailure` 或 skip。
- 按**語意位置**在每個末端讀取點注入漂移：第 6 次 jobs、epoch／Refs、TAIL 的等待期間、commit 的接收、最後的 queue 讀取。
- hardlink 或可寫 FD 的別名寫入、祖先 rename、缺席 layer 被建立。
- 凍結 index 之後的合法推進必須被拒；`/etc/jcv-podcast` 中的 bootstrap 變動不能被 policy 規則吞掉。
- overflow、未知 wd、IGNORED、UNMOUNT、SCM_RIGHTS 的多或少 FD、CTRUNC。
- 多個 chunk 的 ledger 保持恰好一次，sink 故障。
- parent 或 child 在各個階段死亡。
- 唯一一次 Ref、唯一一次 own Unref；原後序 cookie。
- 真 collector 判定新增的 FD 都不是 writer，且沒有 FD 洩漏。

## C. 結論

- **G1_SOURCE_ACCEPT**：`native_trust.py` `c4f41f57…`、`test_native_trust.py` `a7f16ed8…`。
- **F5-C1 v3：ACCEPT_DESIGN**，作者可依 v3 加上 P1–P4 實作窄 C1。F5 的 source 仍要再審；final matrix、pins、VM、native 都各自仍是 gate。
