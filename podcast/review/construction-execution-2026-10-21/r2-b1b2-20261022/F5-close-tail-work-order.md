Root FULL read/apply Pi corrected-F5 review（subject5e0..1e6）：REVISE，只剩C1/C2/C3。Root 已用原protocol真重現三案，實際managerCalls0/synthetic host-bus，source63cab718前後不變：
C1：close-window第6次jobs真改host-config bytes → Unref1、事後才UNKNOWN_PARTIAL（應Unref0）。
C2：同第6次jobs改Env+排真正PropertiesChanged callback → Unref1且RELEASED（應Unref0/HELD）。
C3：300歷史事件+foreignRef拒close → child送完整EVENTS+ERROR但durableHistoryJobs0。
Root同時已跑新portable152/trust49 PASS0skip，原manifest bound另用同實際80123bytes於0644fixture證oldbound拒/currentbound接受。實際開發WTmanifest0664原樣保留且正當拒，不改現場權限。

請你接續既有F5 ownership，先修C2/C3並補這三條同點反例；C1先交一個最小封閉設計檔（不先擴新機制），Root/Pi審清楚再做。
C1的full host fence必覆蓋最後完整bus reads，不能FENCE後又做整組未受host重驗/監測的可阻塞讀取。保留末端deadline/epoch/Refs/drain。若需有限被動watch/原RO FD的封閉資料proof，明列固定來源/parent-child custodied FD/wire flags、合法B3hardlink/restore、overflow/gap拒、關閉/GC/父子death真狀態；公開prepare API不可加caller path/unit/bus/expected/deadline/callback，不能另加driver/CLI、放寬原SOURCE28/Capture/Permit/Boundary。不要用有限次重複fence假稱原子化全世界；目標是原source已可觀測/持續drift反例真正Unref0。
C2：區分acquire預期UnitNew/PropertiesChanged、holding合法N/reload歷史、preUnref strict invalidation、postUnref自己的GC。service執行sticky不清，合法B3不能被毒化。
C3：所有成功/拒絕/fence-abort及post-fence response都要同sequence完整EVENTS/ERROR消費並durable，尤其300event拒close與300event fence後host拒，恰一次順序不丟；不能只記exception或只留child。已送Unref未知不可重送。
Root仍 owns G1 _ci_checkout_witness/_verify_ci checkout區塊/M1FAST常數與其G1tests；正修Pi G1-B1/B2，請保留不碰那些hunks。F6已Root/Pi/independent Claude三方窄source接受，不必再改capture。現在不重跑final22minmatrix、不動pins/VM/CI/部署。請checkpoint分開C1 design與C2C3增量source/raw新目錄，不覆寫既有before原件。

--- PI FULL REVIEW ---
# F5 corrections 窄複審

## 判定：REVISE

Subject：`5e0b93f..1e6cce5`，以本包 exact bytes 為準。原問題多數已修，但 **R3 的 close 後半段、R4 的已觀測 property drift、R5 的失敗分支完整 ledger** 尚未閉合。以下不是因 native／TTY／installed manager 缺件退件，也不要求把不可觀測的全外部世界原子化。

本 worker 僅使用 task_read/task_write，未跑命令、測試、VM、CI、安裝或改碼。已讀原 Pi／Claude 兩份全文、Root 採用 C1–C4、工單、corrected exact diff、systemd/trust/entry/capture/collector 完整 source、兩份完整 tests、兩份新報告及兩份 Root before JSON。下列新增反例是**靜態 consumer 追蹤與交 Root 實跑的測試規格**，不是本 worker 的實跑收據。

### Exact bytes（task_read 回報）

| 檔案 | SHA256 |
|---|---|
| `exact-F5-correction-diff.patch` | `f5ec77b7cca024764ed229e5ba0be54b67ae78d7742c2953415d766b41bb06ab` |
| `native_systemd.py` | `63cab7184111ac6ed0749de96b22e9e94360a6fdbe4f7274c48dc209c2368ce2` |
| `native_trust.py` | `16aa291d9134d4ce67a5e7c84448e3987f5cb6341411bce2b3847d343f857e3b` |
| `test_native_unit_reference.py` | `2c3bd857ee55ccfb7063addc0bf9f72f2b4d3a7d36b34555e363f1ceaacd353b` |
| `test_native_trust.py` | `a6976f773655ea1f4d4da79047ea26fda9a1e2e6216c7ea3a6807fee1fccf664` |
| `native_capture.py`（僅核 F5 audit 接線） | `f6916b61ea18279d1247f5624cc1c0325f46f49eb92439cc9ac703994535f47d` |
| `native_collector.py` | `2763e6785bdf6b8efa5721f8e1fd5bc414d64a8b70a7b3ced07bdd9f553bd3c2` |
| `native_entry.py` | `001ab9274bd9900d328248c604b2411f8762edae93888b2f7d5790aad593369a` |

以下 production 路徑相對 `scripts/friday-operator/`，用函式及語句定位，不編造行號。

## 仍未關閉的三條 consumer 路徑

### F5-C1／P1 — R3 close fence 仍在完整最終 bus reads 之前

**位置：** `native_systemd.py::_prep_child_protocol` 的 `send('FENCE', ...)`／`_prep_release`，以及 `StagingDeadlineFixture.close` 的 FENCE 分支。

目前實際順序：

1. child `_prep_verify`、兩次 N NoSuchUnit、drain／ListJobs；
2. child 發 FENCE；parent 重驗 host FS／metadata／bootstrap／policy／idle／deadline，回 `unref`；
3. child 才進 `_prep_release`，**重新做一整次 `_prep_verify`**（typed properties、完整 Environment、Refs、jobs），再做額外 epoch／Refs／ListJobs／drain；
4. 單次 Unref；parent 收 RELEASED 後才再次 `_prep_host_check`。

所以報告所稱「child finished its final boundary」不成立：FENCE 後仍有整組可阻塞、可 dispatch 的同步讀取。這段期間持續存在的 host 漂移仍不會在 Unref 前被核對；它只會把送出 Unref 後的結果改成 UNKNOWN_PARTIAL。READY 的新 host-after 確實修好了，但不能因此連 close 一起簽 closed。

**最小同點反例：** 沿 `StagingServicePrepCustodyTests` 正例 prepare 後才包 `self.bus.jobs`，如現有 R4 測試計數，在第 **6** 次 close-window jobs（FENCE 回覆後、最後 pre-Unref ListJobs）真改 `host-config.json` bytes；保留 bus cached properties／Environment、epoch、Refs、零 jobs、deadline。source 路徑會送 Unref=1，之後 parent host check 才拒絕。應驗 Unref=0 且 connection 保持。同點也可換成 metadata／bootstrap witness 持續漂移。

**為何現測未抓到：** `test_close_fence_refuses_observable_host_drift_before_the_unref` 只在第 **1** 次 jobs 漂移，當然落在 FENCE 前；未覆蓋第 4–6 次的後半段。

**窄修界線：** 把完整 expected／Environment／jobs 邊界與 host fence 的實際順序閉合；不能在聲稱完成 fence 後又做一組完整、未受 host 重驗／監測涵蓋的讀取。保留最後 frozen deadline／epoch／Refs／drain 檢查，對其間可觀測的持續漂移需有受控 fence／監測拒絕，不是刪掉末端檢查來湊順序，也不是允許 caller callback／新 driver。此反例不涉及最後一條指令之後不可觀測的 ABA。

### F5-C2／P1 — R4 job callback 修了，但已收到的 PropertiesChanged 仍可以 RELEASED

**位置：** `_PrepWatch.load`、`_prep_release` 最後 ListJobs 到 Unref 之間。

最後 ListJobs 後現在確有 drain、epoch／Refs 重讀、再次 drain、callback_error 與 deadline 檢查；原 Root 的 sticky job callback 反例已被 source 修掉。然而 `_PrepWatch.load` **不論 strict 與否都只 `_add`**。最後完整 typed sample 之後已收到 service PropertiesChanged，不會設 callback_error，也沒有重新比對被改的 property／Environment。

**最小反例（synthetic bus，真 production protocol）：** 沿 `test_signal_already_received_in_the_last_pre_unref_read_refuses_the_unref`，把第 6 次 jobs 注入改為：

```python
bus.env.append('X=1')
bus.queue('load', 'PropertiesChanged', m._PREP_SERVICE,
          m._load_object_path(m._PREP_SERVICE),
          'org.freedesktop.systemd1.Service')
```

ListJobs 仍回 `[]`，host files、deadline、epoch、own Refs 保持。隨後 drain 真把 signal 交給 `_PrepWatch.load`，但它只記事件；後面沒有 typed Environment read。結果可以是 Unref=1、正常 GC、RELEASED，且 RELEASED.events 甚至包含這個已觀測訊號。

應驗 Unref=0、無 RELEASED、實際 connection 保持。這是**程式已接收的 PropertiesChanged 被忽略**，不是要求原子觀測任意外部變化。真 adapter 的 `subscribe_load` 會傳 interface，但略過 changed-values body；不能以略過了 body 就把已收到的 invalidation 當乾淨。

**窄修界線：** 在最後 expected sample 至 Unref 的 strict 窗口處理這類 invalidation，不能只檢 job／manager callback_error。須區別 acquisition 可預期的 UnitNew／PropertiesChanged、自己的 post-Unref GC UnitRemoved 與 pre-Unref 未解釋漂移；不要永久毒化合法持有期 N／reload 歷史，也不要清空 sticky service-execution refusal。

### F5-C3／P1 — R5 超128事件成功路徑已修，close 拒絕路徑卻仍把已接收 ledger 丟掉

**位置：** `_PrepWatch.take` → `_prep_child_protocol.events/refuse` → `StagingDeadlineFixture._final` → `close` 的 ERROR／FENCE-abort 分支 → `_keep_held`。

child 現會送完整 EVENTS chunks，parent `_final` 也會合併。然而 close 收到 ERROR 時只執行：

```python
self._keep_held('HELD_REQUIRES_OWNER', message['error'])
```

`_keep_held` 的 `_record` 沒有 events 參數，落盤 `events=[]`。child `take()` 已把 cursor 推到底，這些事件不會再送。FENCE host 拒絕分支也只把 `fence_events` 留在區域變數，沒有寫入 HELD；只有成功進 UNREF_SENT 才落盤。

**最小 custody 反例（不需 sink 故障）：**

1. prepare 成功後，不先 check；
2. queue 300 筆合法持有期事件（可直接沿現有 long-ledger fixture：N Start/Stop 加其他 job history），保持最終零 jobs、N absent；
3. 加 foreign Ref，呼 close；
4. child 先以 non-strict drain 記下歷史，接著 `_prep_verify` 拒 foreign Ref，透過 EVENTS + ERROR 送完整 300 筆；
5. parent `_final` 收齊後只寫 HELD，所有 durable records 中仍找不到這 300 筆，Unref=0。

應驗拒絕後原順序 300 筆完整且恰一次 durable，不能把 events 只留在將來無法再釋放的 child 記憶體。再測 300 筆經 FENCE 後 host check 拒絕的分支。正常成功 CHECK／close 的 chunk 正例必須保留。

另同一 consumer 的後半段：parent 回 `unref` 後用 `_receive` 而非 `_final`。若 child 的 pre-Unref 拒絕帶超128筆事件，第一則 EVENTS 會被誤當非 UNREF_SENT 而進 UNKNOWN_PARTIAL，連完整 ERROR 都未消費。修 ledger 拒絕路徑時請一起驗同 sequence 的 chunked ERROR；不要因此重送 Unref。

## 原 findings 逐項狀態

| 原項 | 本輪窄結論與依據 |
|---|---|
| R1／Claude S1 | **closed（source）**。只在六種既有 directive 容許 `%i`，CPUQuota 的百分號只容許 `N%`；Environment、其他 specifier／`%%`／尾 `%` 仍拒。test 直接讀 tracked template，沒有要求改模板。模板 raw 本身未封在本包，實際原件 SHA 不另簽。 |
| Root manifest >64KiB | **closed（source）**。`_prep_host` 對 config／manifest 使用同 closure `trust.MAX_DOCUMENT=64MiB`，bound 存入 held item；template／pin 仍64KiB；size、原 FD bytes、mtime／inode 與 fresh path 保留。不是縮 manifest／SOURCE28。已有真 repo manifest 正例與超界、truncate、drift 負例 source；Root corrected 實跑待回。 |
| R2 | **closed（F5接線 source）**。`_prep_context` 取同 pinned map 的 native_capture；`_prep_idle` 真呼 `_RealReader._audit({})`，沿原 collector proc/fd／kernel／cgroup consumer，沒有 self／holder／RO-FD whitelist，也不吞 audit gap。`type(b) is NativeBackend` 的舊 self skip 不適用 `_RealReader`。另核 producer 與 runtime inode locks、marker，沒有 lease exemption。真 writable repo FD、tool argv、runtime flock、gap 負例已補。F6 streaming receiver 僅作接線核對，不重開既有窄接受。 |
| R3 | **部分 closed**：READY 收回後完整 `_recheck(acquire=True)`，能拒持續的 FS／metadata／bootstrap／policy drift；**close 未關，見 F5-C1**。 |
| R4 | **原 job callback 子例 closed**：最後 jobs 後確實 drain／重讀 epoch及Refs／再drain／callback_error／deadline，原短命 job、epoch、foreignRefs、越期限測試有對應。**可觀測 property drift 仍未關，見 F5-C2**。 |
| R5／Claude S3 | **N合法歷史子例 closed**：non-strict N job／reload 只記錄，service job 仍 sticky 拒；close 先 drain 歷史再 strict，要求兩次 N absent、零 jobs。未清除真 callback_error。**完整 durable ledger 未全關，見 F5-C3**。 |
| R6／Claude S5／Root NOBASE、CANDIDATEBASE | **closed（C2窄 index scope）**：RELEASE_KEYS exact、schema/id/staging、baselineRef 三欄，兩層 namespace 拒絕及 root-custody reader 的 bytes/SHA。index witness 在 INDEX_ADVANCE durable 後才推 seen，初始 private witness保留；非releaseRefs drift、刪除／重綁仍拒。這不替代正常 plan/CI/reviews/timewindow gate，亦不發 Permit。 |
| R7／Root artifact namespace | **closed（source）**：獨立 `_validate_artifact_ref` 在 `_open_regular` 前拒第一段 prep namespace；test 用 reader sentinel 驗 `_verify_artifact` pre-read拒絕，正常 artifacts path保留。 |
| R8／Root childExit0卻HELD | **closed（原 sink state缺陷）**：RELEASED append 已包 catch，立即 UNKNOWN_PARTIAL、附 handle、teardown，不再留下 HELD／重送；UNREF_SENT failure同樣鎖 partial。READY/CHECK/CLOSE_INTENT 的 write/fsync faults 按副作用位置保留 held或owner-required。新增測試未涵蓋 readback fault，但同 append 例外亦走相同 catch；不冒已實測。 |
| Claude S2／Root hardlink ctime | **closed（source）**。prep私有 `_prep_custody` 排除ctime/nlink，仍綁 dev/ino/mode/uid/gid/size/mtime＋原FD bytes＋fresh path/parent。全域 `_stat_signature` 未放寬。真 hardlink／unlink 後 check-close 正例，bytes／mtime／換inode 負例已有；合法 backup 不再永久毒化。 |
| Claude S4 | **closed（prepare post-Ref handle）**。post-ref receive／READY host-after／journal 失敗附 `exc.fixture`，測試不再讀私有 `_PREP_HELD` 取回 handle；不允許 JSON重建authority。 |

## 範圍、證據與驗收交接

- 保留固定 staging identity、唯一 service／3600s deadline、同 installed verified map 的真 `_CapturePolicy`、原 sealed-reference-child discriminator、原 timer allowlist／missing branch。沒有新 CLI／driver／任意 callback。C1 真 root TTY/runpy 固定語句、C3 真遠未來 fixture／N GC、C4 restore-close 預留窗口仍由 Root native 驗收；缺 transcript 不算 source bug。
- `root-before-reachability.json` 確實記錄舊模板／80123-byte manifest拒絕，以及 NOBASE／CANDIDATEBASE被放行；`root-before-review-counterexamples.json` 記錄原 false READY、callback已衝突仍Unref1、childExit0而HELD、hardlink及artifact反例。本包沒有 corrected Root 重測收據，不能宣稱它們已實跑轉綠。
- 作者新報告的 unit_reference 是 **59 ran／57 OK／2 FAIL／0skip，exit1**，不是整份PASS；其他計數與 mutation 結果僅是作者陳述，raw logs未在本包。portable tests 的 root／metadata／spawn／identity／trust reader 等 synthetic seams 明確，不當真 manager／完整 installed bootstrap 成功。
- Root 的 G1 `_verify_ci` consumer／新 M1完整body SHA屬另一包。本包作者 trust 沒那個差分，不視作衝突，也不在本輪替它簽字。F6 不重開。SOURCE28／canonical／Permit／coverage／CAS 不要求變更；本輪未取得獨立 transaction全文，不冒替其另簽。

**建議 Root：** 先新增並實跑 F5-C1～C3 同點反例，再修該幾條原 consumer。修後在非零 owner／批准的非正式 checkout 跑以下 targeted selectors（本 worker未執行）：

```text
python3 -I -B scripts/friday-operator/test_native_unit_reference.py PureTests StagingServicePrepPureTests StagingServicePrepCustodyTests
python3 -I -B scripts/friday-operator/test_native_trust.py
```

補驗最後 pre-Unref jobs／property／drain 的每個相關注入位置，並檢查真 durable journal，而非只看 exception/status。Root同步重跑原 before probes，保留 raw／exit／source前後SHA。獨立 Claude 窄複審後，等 Root 整合 exact freeze／repin／MEMBERS 指令，**整份最後 matrix 只跑一次**；不要現在跑 root/native selectors、重跑22分鐘矩陣或藉此操作VM。

本判定只為 Pi/OpenAI source 窄複審，不是獨立跨 family 簽字；即使三項修後改為 ACCEPT_NARROW_F5_CORRECTIONS，也仍非 operator-release／Permit／native／CI／staging／formal／部署授權。
