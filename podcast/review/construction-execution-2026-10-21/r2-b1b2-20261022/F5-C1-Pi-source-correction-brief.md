Pi source窄審REVISE d8925b7d，Root已FULL讀/apply。R2與Root已交sinkgap相同；新增R1僅存證parser有效prefix丟失，Root用actual _prep_watch_drain真重現valid(cookie71)+3badbytes後received=[]，不是宣稱kernel日常會傳半record。請和現有兩Root修正/三coverage一併窄修；不重開v3、無新nativegate。Root原preflightRef1與sink300收據已先交，本包再附完整Pi與batchactualbefore。只交small source/tests checkpoint/new raws，勿長matrix/pin/VM/CI。

--- PI FULL ---
# F5-C1 v3 窄 source 複審

## 判定：REVISE

只需修下列 **R1／R2 存證錯誤路徑**，並補齊已知測試義務；不重開已接受的有限觀測設計。

審查 subject：作者 `eaaf6dc1c71bc70cbd7d1e410a39a6f9071c3599` 的包內 bytes：

| 檔案 | SHA256 |
|---|---|
| `packet/native_systemd.py` | `536c8b1e898cf24a52a82f67d8a4c3d45219691f15f4b972bfaa439b50c549ab` |
| `packet/test_native_unit_reference.py` | `1721e4e2fe8adf6c5c2cb32cbc810a88469b5616bbb14718600c98ff682c9fe7` |
| `packet/f5-c1-v3-wip-vs-8163cb3.patch` | `d8c204469dd25494a4e97b05e7f7ffb3d3fd6818998a4b853a77b6e3a292f590` |

已先讀完 accepted Root v3（`4a3a4231…`）及 Pi v3（`7feb1860…`），再核 source、tests、差分、WIP、獨立設計審查與 Root 收據／semantic probe。以下是靜態控制流判讀，**未自行執行測試或命令**，沒有 live VM／metadata／manager 觀測。原 Root `c685` trust／workflow budget 不在此次重審範圍。

## R1 — 同一 raw batch 的解析錯誤會丟掉已成功解碼的前綴

**位置：** `scripts/friday-operator/native_systemd.py` 的 `_prep_inotify_events`、`_prep_watch_drain`；consumer 為 parent `close()` 的 `_ledger.append` 及 child `_prep_child_protocol`／`_prep_final_local` 的 `watch._add`。

`_prep_inotify_events(raw)` 先把整個 batch 解碼至區域 `out`，成功才 return。`_prep_watch_drain` 必須等這個呼叫完成，才開始 `add(event)`。因此一個完整有效 event 後接截斷 header、超出剩餘 bytes 的 name length 或不可解碼名稱，會直接丟出 `PREP_WATCH_GAP`，**連前面已解碼的有效 event 都沒有進 accumulator**。後續 ERROR → `_final` → `_keep_held` 無法補回該前綴。這違反已接受 v3 的「chunk 中途錯仍保留已收前綴」，不是要求把損壞尾端猜成事件。

最小診斷輸入（交主責實跑，非本 worker 已跑）：讓 `_prep_inotify_read` 在既有 final-drain fault seam 回傳

```python
struct.pack('iIII', known_wd, _IN_MODIFY, 71, 0) + b'\x01\x00\x00'
```

目前 parser 已建立 cookie=71 的區域 event，卻在尾端拋錯而沒有任何 `add`。現有 `test_c1_real_ignored_and_injected_queue_gaps_refuse` 的 truncated 案只有三個壞 bytes，未驗有效前綴，所以抓不到此錯誤。這是既有 gap 處理契約的 fault-injection 缺口；不宣稱真 kernel 平常會回傳半個 record。

**unknown wd／gap bits 必須精確區分：** 若整個 batch 可解碼，現碼確實先 `add(event)` 再呼叫 `_prep_watch_relevant`，所以 unknown wd／overflow／UNMOUNT 前的 event 和該 gap event **已保留**，不能指稱這種前綴也被清掉。它會立即拋錯，該 raw batch 後面的 events 則不再入帳；`PREP_WATCH_GAP` 是來源不完整的拒絕原因，不能將此 ledger 稱作完整 drain。

**最小修正：** 改成逐筆產出／記錄，或錯誤攜回已解碼前綴；在拒絕前把前綴交給原 `add`，並明列 source gap（至少區分 parse／unknown-wd／overflow／limit，指出未處理尾端；可沿用現有 events dict，無需擴 authority）。可解碼 batch 遇 unknown wd 時，保留剩餘已解碼 events，或明確標示該尾段未入帳；不得默稱全部收到的事件已落盤。保留界限與拒絕，不繼續至 Unref。

**驗收：** 同 batch 的 `valid + unknown-wd + valid`、`valid + overflow + valid`、`valid + malformed-tail`；另驗 event-limit 路徑。核 parent 與 child 路徑：有效前綴逐序、恰一次 durable，source gap 可辨識，Unref=0、child 存活、close-only FDs 關閉。無法解析的尾端只記 gap，不捏造事件。

## R2 — `_keep_held` 吞掉第二個 journal failure，caller 看不到 sink gap

**位置：** 同檔 `StagingDeadlineFixture._keep_held` 的 `except Exception: pass`，及 `_child_refused`／`close()` 的拒絕 consumer。

可直接沿既有 producer／consumer 重現：

1. 準備 HELD fixture，排入 300 筆 holding history，再加 foreign Ref。
2. child close 拒絕，EVENTS／ERROR 經 `_final` 把 300 筆送入 parent `_ledger`。
3. 只讓此時 `_PrepJournal.append` 寫 `HELD` 時失敗（例如 write／fsync 故障）。
4. `_record` 正確沒有推進 `_durable`，但 `_keep_held` 把失敗完全吞掉；`_child_refused` 仍只向 caller 拋 `REFERENCE_NOT_OWNED`。

結果是 physical holder 仍保留、Unref=0，這部分正確；但拒絕原因和對外狀態無法辨識 **這次拒絕的 ledger 尚未 durable**。註解「缺一筆記錄就代表 journal failure」不能替代可辨識的 sink gap：這條路徑連檔案都可能沒有建立，不能從完整 hash-chain 前綴區分尚未寫入與 sink 失敗。持久化仍未完成，卻只回原業務拒絕。現有 phase-fault 案會讓 fallback HELD 通常成功，未覆蓋此二次失敗。

**最小修正：** 保留目前 physical state、opaque fixture、pending ledger 和 durable cursor；不要釋放 holder 或重送 Unref。讓 `_keep_held` 回報／保存具體 sink failure，呼叫端在例外上明確帶出 `PREP_JOURNAL`／sink-gap 與原拒絕原因（或等效可讀診斷），不能僅 `pass`。sink 壞掉不要求奇蹟落盤，更不要求另一套 sink；但不能聲稱 ledger 完整。若日後可寫，補記 gap／pending 時仍須恰一次，不能覆寫失敗 append 留下的檔案。

**驗收：** 業務拒絕後 HELD append 失敗、precommit 第二筆 CLOSE_INTENT 與 fallback HELD 都失敗、Unref 後 UNKNOWN_PARTIAL fallback 也失敗。檢查 caller 可讀 sink-gap、原原因保留、`_durable` 不虛增、pending 前綴不丟、無 commit（precommit 案）、不二次 Unref、正確 HELD／UNKNOWN_PARTIAL，而不是僅 assertRaises 任意 Exception。

## 已核對且不另開 gate 的部分

- **時序符合 v3：** FENCE → Root 完整 host／arm／移交 → WATCH_READY → 真 jobs／epoch／Refs／drain → TAIL → Root 最後完整 host／identity → durable CLOSE_INTENT → 唯一 commit → child local checks → 一次 own Unref。`close-order-trace.log` 的 #27 tail Refs、#30 host、#31 durable、#32 commit、#33 local drain、#34 Unref 相符。沒有在最後 host 與 Unref 之間偷加同步 Get／HTTP 回合。
- **固定集合／custody：** `_prep_arm_watch` 由四 held FD、最後 durable `ctx.seen`、bootstrap provenance 全部 closure entries、unitDirs 和 inventory directories 派生。祖先逐層 no-follow，固定 next-name 過濾，missing layer 停最近存在祖先；持有資料 FD 至 close 結束，armed 後重驗 held／inventory／fresh paths。迴圈不截 closure，超 512 watches／1MiB map 拒絕。測試 fixture 僅一個 closure member；這不是全 36 members 的 native 證據，但 source 沒有硬編成只監測該單檔。
- **wire：** 原 SEQPACKET 移交 live queue＋四 seals 的 O_RDONLY map；先登記所有 ancillary FD，再拒 TRUNC／CTRUNC／不符 packet，錯誤關所有 received FDs。typed fdinfo 比 wd 集合、ino、mask、解碼後 sdev major/minor；同 wd 多 binding 和 `IN_MASK_ADD` 保留。map path 僅 label，不據此 open／add watch。queue 身分依 verified sender custody，不把 anon_inode 當 OFD 自證。parent 只在 handoff 前 drain，之後 child 單 reader。
- **末端／GC：** `_recheck_frozen` 真呼叫 bootstrap recheck、policy reader 對 seen raw/witness、fresh metadata、held files／inventory 及原 idle audit。child local 有 source seals/hash、parent、control poll、sticky bus callback、watch 到 EAGAIN／membership、deadline；GC 旗標不提前開。唯一 own Unref、後序 cookie、雙 non-loading NoSuchUnit、零 jobs／epoch 保留。已知未送拒絕維持 HELD；送出或不能證未送使用 UNKNOWN_PARTIAL，不重送／re-Ref。close-only watch FD 的正常／拒絕清理有明確路徑；原 holder FD 刻意保留不是洩漏判據。
- **ledger 正常路徑：** `_final` 每收 chunk 就加入 operation ledger，`_record` 只在 append 成功後推 durable cursor；C3 的多 chunk prefix 不再只存在區域 accumulator。阻擋項是 R1 的 raw parser 前綴及 R2 的 sink 可辨識性，不否定此改進。

## 原反例及收據的正確解讀

Root `root-semantic-probe.py` 明設 `umask(022)`，且 probe 與結果相符；最初 0664 fixture setup 拒絕不是 production finding。

`root-semantic-result.json` 的 `legacy_jobs_6_config` 明列 `unrefs_at_injection=1`：第六次 ListJobs 已在 GC 後序，不能再把它當 pre-Unref C1 未修。五個非 legacy 點（tail jobs、tail Refs、TAIL 後、commit config、commit propertySignal）全部真觸發，皆 injection 時 Unref=0、最後 Unref=0、HELD_REQUIRES_OWNER、childAlive=true。這支持語意點修正，不是刪 hook 假綠。

Root portable 原 log SHA `22b727c8…` 與收據一致，174 tests OK、無 skip；source 六檔 before/after 相同。作者 pure/custody 原 log 為 62 OK。兩者是**既有包內結果，不是本 worker 實跑**；真私有 FS／inotify／SCM_RIGHTS 與 synthetic host authority／bus／manager 必須分開。新 tests 配舊 source 的 parent_alive TypeError 不是語意 RED。本判定不推翻已修通 C1 的這些正向證據。

## 作者正在補的測試義務（不是新增設計）

1. **EOF 但 proc 還活著：** 強制 control EOF、`poll() is None`，驗 `_receive` → PREP_LOST → LOST，不得用 thread 同時退出代替 EOF 判斷；保留已收到的 chunk 前綴。殺 `eof-not-lost`。
2. **真正不同 mask 的聯集：** 同 inode 先後用不同 event masks，真 fdinfo 為 union，移除 `IN_MASK_ADD` 必須失敗。目前兩個 namespace bindings 都用同一 `_PREP_DIR_MASK`，不足以殺 `no-mask-add`。只改測試 seam，不新增 production mask selector。
3. **reader-only frozen policy：** 最後 Root reader 回傳 raw／witness drift，但真 FS 不變、無 inotify 事件，且 arm 檢查已完成，必須由最後 `_recheck_frozen` 拒絕。殺 `policy-not-frozen`，不能靠 watch 旁路變綠。
4. **no-fdinfo：** 新測試已涵蓋 inode／device／mask／少 wd／多 wd；checkpoint 報告五 subtests 已殺，舊 `mutation-wip.log` 的存活數字是新增測試之前。仍需同一最終 bytes 的全量 mutation 重跑，不能沿用舊 61／62 tests 結果當最終接受。

R1／R2 的新回歸亦需納入同一輪。保留 C2 sticky service invalidation、C3 300 筆歷史與語意 injection assert；不加 skip／expectedFailure。

## 主責後續驗收

在批准的非正式 checkout、nonzero owner、fixture umask 022，先執行：

```sh
python3 -I -B scripts/friday-operator/test_native_unit_reference.py PureTests StagingServicePrepPureTests StagingServicePrepCustodyTests
python3 -I -B scripts/friday-operator/test_native_ci.py
```

再依既有 `root-semantic-probe.py` 的兩個位置參數（repo、全新輸出路徑）重跑五點，存 source/test 前後 hashes；重跑作者全量 mutations。包內未提供 mutation runner 本體或三個新 tests 的最終 selectors，缺這些資訊，故不臆造命令。

**本次沒有 source 修改；唯一交付為本 review。** 修正後須提供新 exact source/tests、R1／R2 診斷及 mutation 收據供窄複審。長 matrix、真 sd-bus／TTY／實際 filesystem sdev、CI 與 native 各自仍 pending；本審不授 freeze／repin、VM、部署、operator-release，也不擴 Capture／Permit／SOURCE28 或新增 driver／CLI。不因沒有 Refs change feed、最後 metadata/proc sample 後殘餘或 mmap／mount 能力界線重開方案。


--- ROOT ACTUAL R1 ---
{
  "at": "2026-10-22T07:57:00.217060+00:00",
  "sourceSha256": "536c8b1e898cf24a52a82f67d8a4c3d45219691f15f4b972bfaa439b50c549ab",
  "scope": "actual _prep_watch_drain with controlled raw input; synthetic fault seam, no kernel/manager acceptance",
  "actualManagerCalls": 0,
  "results": [
    {
      "case": "valid_only",
      "rawBytes": 16,
      "rawSha256": "f25644bcb0432885134c721f4d79b11d490f360a574bdcc84de240559d3a00ed",
      "error": "SYSTEMD_FILES_CHANGED",
      "receivedEvents": [
        {
          "signal": "inotify",
          "wd": 1,
          "mask": 2,
          "cookie": 71,
          "name": ""
        }
      ]
    },
    {
      "case": "valid_then_malformed_tail",
      "rawBytes": 19,
      "rawSha256": "740b16d62e7d36ccfe041e1b5da7660c61c3dabf696b715d139f3e281687e498",
      "error": "PREP_WATCH_GAP",
      "receivedEvents": []
    },
    {
      "case": "valid_unknown_valid",
      "rawBytes": 48,
      "rawSha256": "f1e63675bb4019b732c919559af4b9f2ab8828ef64f5b6b1ec7939d06527629d",
      "error": "PREP_WATCH_GAP",
      "receivedEvents": [
        {
          "signal": "inotify",
          "wd": 1,
          "mask": 2,
          "cookie": 71,
          "name": ""
        },
        {
          "signal": "inotify",
          "wd": 9,
          "mask": 2,
          "cookie": 72,
          "name": ""
        }
      ]
    },
    {
      "case": "valid_overflow_valid",
      "rawBytes": 48,
      "rawSha256": "7aedb27b801135408947f6a0fe7d380ac8af332a24891d69734fb6fc637969dc",
      "error": "PREP_WATCH_GAP",
      "receivedEvents": [
        {
          "signal": "inotify",
          "wd": 1,
          "mask": 2,
          "cookie": 71,
          "name": ""
        },
        {
          "signal": "inotify",
          "wd": -1,
          "mask": 16384,
          "cookie": 72,
          "name": ""
        }
      ]
    }
  ]
}
