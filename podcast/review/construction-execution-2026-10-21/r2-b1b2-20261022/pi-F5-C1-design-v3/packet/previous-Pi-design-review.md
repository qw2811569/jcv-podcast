# F5-C1 封閉 close 設計審

## 判定：REVISE

審查對象：`packet/F5-C1-close-fence-design.md`，SHA256 `75a654dd9be3eb2e793da6d797ecea99c09b87c5917b7be5fddd3be9bd8c3a54`。這不是 C1 實作驗收，也不替 C2/C3 或 native／CI 簽字。

已依序讀作者提案、`root-design-review.md`、`previous-Pi-review.md`，並核對 `original-C1-C4.md`、Root before JSON、C2/C3 報告及本包 systemd／entry／trust／unit-reference tests。僅靜態設計審，未執行任何命令。

Root before 收據確為原 `63cab718…`、synthetic manager/host authority、actualManagerCalls=0：C1 Unref=1 後 UNKNOWN_PARTIAL；C2 已接收失效仍 RELEASED；C3 收到300事件但 durableHistoryJobs=0。本包 `native_systemd.py` 是 `9de4ced5…`，不是原 before source；C2/C3 修正不等於 C1 已修。測試仍有 C1 `@unittest.expectedFailure`；應由作者移除，保留真正 RED 到修通，不能以 expected failure 作通過證據。

## 1. Root 的退件理由必要，但應限定到實際來源

同意 Root 四項要求，尤其：

- **parent-only queue 最後由 parent 事後讀，不是 pre-Unref fence。** parent 發送 `unref` 後發生的可持續檔案漂移，child 仍可在 mutation 前消費 kernel 證據；不可稱不可觀測。
- **目錄 watch 不是 inode watch。** 透過其他 hardlink 或原已開 FD 寫原 inode，不保證在被 watch 的 pathname parent 產生事件。須直接 watch custodied regular inode，並以 namespace watches 補 pathname replacement。
- `native_entry.verified_modules()` 的 bootstrap 及**整個** `_BOOTSTRAP_PROVENANCE.files` 都由磁碟重新驗證，確可被另一 root 流程改寫。不是只保護 native_systemd 或六個 native 檔，也不能只信 sealed child source。
- `/etc/jcv-podcast` 中任意事件不能只交 `_prep_policy_holding` 洗成合法 index advance。strict close 前可 durable 接受 advance；最終 frozen 窗口 policy 任何相關變動直接拒絕。
- 末端 epoch／Refs 查詢不能從 `_prep_release` 全刪、只剩舊 FENCE sample；NameOwnerChanged 只能補 epoch invalidation，不能替代沒有 change signal 的 Refs 讀取。

不把要求擴成遞迴 watch 全 repo、全 `/proc`、所有 vault release/CI 證據或整個 OS。prep 的完整 idle audit 保留原 `_RealReader._audit`；不另建較弱 scanner，不加 holder／RO-FD writer exemption。

## 2. 最小充分的固定來源集合

以下是**對現有 prep host/closure 前置條件**充分的有限集合；由同一 verified map、typed policy、原 hold 派生，不是 caller 可選清單。

### Root 保管的資料 FD（不必全部交 child）

1. 原四項 template、pin、config、manifest 的 file FD + dir FD，保留原 bytes、bound、custody signature、fresh-path 核對。
2. `trust.HOST_CONFIG_PATH` 的 frozen policy inode及完整 raw/witness，綁定最後已 durable 的 `ctx.seen`，不是 acquisition raw，也不是只 hash stable policy。
3. provenance 指定的 bootstrap inode及所有 `artifactRoot/name` inode：集合 exact 等於 verified bundle；綁原 raw SHA、size、完整 entry witness。包括 SOURCE.json、NATIVE-SOURCE.json、source/28 原件及六 native，不另掃任意 package。
4. 上述路徑的 no-follow namespace chain；所有現存 unit search layers、原 inventory 所涉及的 drop-in／`.wants`／`.requires`／`.upholds` 目錄。缺失 layer/缺失必要目錄則持有最近存在祖先及固定缺失 suffix。ancestor 可共享、同 inode 可去重，但不能丟掉 pathname 的多重綁定。

所有 regular/directory FD 為 RO、CLOEXEC、no-follow；regular 沿既有 bounded reader。bootstrap/artifact 使用原 entry 的 root custody 與 witness，不套用四項 prep-private 的 ctime/nlink 放寬。strict 窗口一律不容許新 hardlink，即使 holding 的合法 B3 backup 已令 acquisition ctime 改變。

### 一個 inotify instance，兩種 watch 都要有

- **inode watches**：上述所有 regular files。mask 至少 MODIFY、ATTRIB、CLOSE_WRITE、DELETE_SELF、MOVE_SELF；不得對 regular watch 加 ONLYDIR。
- **namespace watches**：各相關 parent、現存 search layer、既有相關子目錄，以及路徑 ancestry／缺失 suffix 的存在邊界。mask 加 CREATE、DELETE、MOVED_FROM、MOVED_TO；directory 可 ONLYDIR。
- parent watch 非遞迴：`unitDirs` 頂層之外，pin drop-in、每個已存在依賴目錄也須各自武裝。不存在的 layer 不可略過；最近祖先中固定下一 component 的 CREATE/MOVED_TO 就拒絕，不動態採用新目錄作新 authority。
- namespace ancestry 只判與固定 component 有關的名字及自身變動；不要求 `/`、`/etc` 的無關 sibling 活動全拒。unit search 目錄內可採保守整目錄拒絕。bootstrap 與 policy 同 parent 時，兩個名字各保留語意，最終窗口均拒絕，不設 policy-only 例外。
- mask 還要判 overflow、IGNORED、UNMOUNT、自身移動/刪除；unknown wd、截斷/錯誤事件、watch失敗、不能建立 custody、queue不能讀至 EAGAIN 均拒絕。去重後 wd 可有多個固定 role；不可把重複 add_watch 回傳相同 wd 當覆蓋/漏項。

**武裝程序**：開固定 FD → 驗 witness → 加 watch → 再驗 FD及 fresh namespace/inventory → 全部完成後讀 queue。不能在建立 watch 的中途清空事件再視作乾淨。任一相關事件 sticky 拒絕；不能重設 baseline 接受它。

`/proc/self/fd/N` 是由已驗本機 FD 派生的綁定手段，不是「完全不解析路徑」的證明。必須用 fstat、FD flags、固定 watch membership/`fdinfo` 核實；inotify 的 anon_inode dev/ino 本身不足以證明 queue 相同。原 FD 與 fresh path 必須持續對上。symlink、意外 alias、同角色應不同卻共 inode、mount/FS 不支援所需語意等無法證明者拒絕；不能靠 JSON row 自稱 custody。

### 不擴張與真限制

- releaseRefs descriptor/baseline 的驗證仍是原 append-only index admission，不遞迴升格成 close 的 release gate；這些資料不產 Permit。
- inotify 並非所有寫入的通用證明，特別是 mmap 寫入、mount namespace 切換等不能只靠事件保證。最後 fresh pathname／FD bytes／inventory 重驗仍必須存在，用來抓末端同步讀取期間**持續存在**的漂移；unsupported source 不得假綠。
- GCE 的三個 identity 值是固定 link-local HTTP fresh observation，**沒有本包已證的被動 change feed**；不可把 HTTP socket/memfd 裡一份舊回覆當持續 freshness。後面的時序因此保留 bus tail 之後的真 fresh metadata。

## 3. 固定 FD 傳遞與權限（建議的最小內部 wire）

需要把 **同一個 live inotify queue 的讀取 custody 交 child**，不用把 root 檔案內容、vault dir FD 或任意 opener 交它。沿原 AF_UNIX/SEQPACKET，用 SCM_RIGHTS；不是新 transport、CLI 或公開 prepare 參數。

建議兩個 ancillary FD，順序 exact：

1. `watchQueue`：原 inotify instance，NONBLOCK/CLOEXEC。
2. `watchMap`：全封印 memfd 的 RO FD，僅固定 watches 的資料 manifest；WRITE/GROW/SHRINK/SEAL 四 seals。不得編譯/exec，不含 callback、bus/unit/path selector。

新增 parent packet exact keys：

```
{schema:"friday-native-staging-service-prep-watch/v1",
 op:"watch", prepId:P, sequence:S, mapBytes:B, mapSha256:H}
```

manifest exact keys：

```
{schema:"friday-native-staging-service-prep-watch-map/v1",
 prepId:P, sequence:S,
 watches:[{wd:W, dev:D, ino:I, mask:M,
           bindings:[{role:R, path:A, names:L}]}]}
```

R 僅 `held-file|policy-file|bootstrap-file|closure-file|namespace`；A 只作已派生 provenance 的診斷 label，child **不從 A 開檔、加 watch或選 authority**；inode watch 的 L=[]，namespace L 是 parent 生成的固定 component 名單（整目錄模式固定為 ["*"]，不可解釋為 glob 路徑）。numeric 非 bool、正確範圍、集合去重、sorted canonical、bounded size；binding/count exact 對應 parent 此次私有 manifest。H 是傳輸綁定，不是由 hash 自行建立 authority。

child 回覆沿原 child envelope/identity/conn，加新 kind `WATCH_READY`，其額外 keys exact 為 `{watchMapSha256:H,events:E}`；parent 驗同 prepId、sequence、PID/startTicks、source seals、原 connection。其他原消息保持其 exact schema；`TAIL`（見下）額外 keys 與 FENCE 相同。後續 GO/abort 保持原 `{op,sequence}`，不接受 caller expected/deadline。

接收用 recvmsg + MSG_CMSG_CLOEXEC，拒 MSG_TRUNC/MSG_CTRUNC、非 SOL_SOCKET/SCM_RIGHTS、FD個數不等於2、錯 state/sequence/多餘 packet；錯誤時也要關掉**所有已接收到的** ancillary FD。watchMap 有固定總 bound，超界拒絕而非截斷；實作須明列 bound，不能隱藏縮短 closure。

**單一 reader**：移交前只 parent 讀；送 watch 後 parent 不再消費 queue，child 驗 map/FD、先 drain，再 ACK。ACK 前後不得有兩個 reader；parent 可保留不讀的 duplicate 到結束，以核 FD custody，但不可把 child 已吃掉的事件當成空隊列正例。child 只允許 read/poll/fstat/核 map，不 add/remove watch；inotify FD 技術上有改 watch 能力，RO是 sealed code 的封閉用途，不是 POSIX O_RDONLY 對其安全性的保證。root files/dirs 原 FD 一直由 parent hold。

## 4. 建議的最後時序：一次固定 tail + 最後 host 回合

這不是批准原97行提案；以下供作者改寫成具體設計。採有限兩階段 host 握手，不反覆直到世界靜止。

1. **restore 已完成，仍 holding**：原 parent full recheck；正常 index advance 先 INDEX_ADVANCE fsync/readback，才更新 seen。保留 acquisition witness。CLOSE_INTENT durable。
2. **凍結 close**：武裝 §2 全集合；policy raw/witness 凍結為 seen，之後連合法新 index 都拒絕。child 先 non-strict drain 合法 N/reload 歷史，再 strict+closing；不清 sticky service execution error。
3. child 做唯一一次完整 expected/Environment/Refs/jobs verification，兩次 N NoSuchUnit，drain，送原 FENCE；parent 收完整 events，做完整 host/metadata/bootstrap/policy exact/idle/deadline/source/identity recheck。
4. parent 移交 watchQueue/map；child WATCH_READY 後 parent 發固定 `unref` **只代表進入末端驗證，尚不是略過驗證的 mutation 許可**。所有 watches 從武裝一直連續有效。
5. **保留真正末端 bus tail**：child 在原 connection 做 ListJobs=[]，drain，再讀 epoch、Refs==[own sender]，再 drain、callback_error、identity、frozen deadline。不要重做整套 typed verification，不因讀過 FENCE sample 而刪這個 tail。NameOwnerChanged 的固定 owner match 須在此之前已同步安裝，來源/header/arg0 exact；epoch 或任何 closing invalidation sticky 拒絕。完成後 child 送 `TAIL{observed,events,原conn/identity}`，等待最後 GO。
6. **最後 host 回合晚於所有 bus method reads**：parent 收 TAIL，核 observed/identity，真 fresh metadata，原 bootstrap recheck、held FD bytes/fresh namespace/inventory、frozen policy exact、完整原 idle audit、frozen deadline。不再 admission index。任何在末端 jobs/epoch/Refs 同步讀取中持續造成的 config/metadata/bootstrap/policy 漂移都在這裡拒絕。相關 queue 由 child 留存，parent 不讀。
7. parent 將已收到 FENCE/WATCH_READY/TAIL events 按原序 durable（可用已有 CLOSE_INTENT 記錄承載此 operation 的增量事件；不能重複記一次），檢 deadline、identity 後只發一次 final `{op:"commit",sequence:S}`；任一失敗發 `{op:"abort",sequence:S}`。這兩種是固定新增內部終態命令，錯 state/schema 均拒絕。
8. **child 最後非阻塞段**：驗原 source seals/identity、parent PID仍原值、control 無 EOF/HUP；drain bus → 檢 sticky callback/epoch invalidation → 將 watch queue 完整讀至 EAGAIN → 驗 watches/membership及 control → frozen deadline。任何事件/overflow/gap拒絕，傳完整 ledger，保持 own Ref/原 bus，Unref=0。沒有新的 method-call／HTTP／host recheck／等待 ACK。清舊 removed 後才切 gc，設 mutation-attempted，再**一次**原 own UnrefUnit；不得在這前面把 closing 事件標成 own GC。
9. 原 UNREF_SENT 與後序 exact UnitRemoved（同 epoch/sender/path、cookie > Unref reply）、兩次非 loading NoSuchUnit、零 jobs/epoch，全部保留。post-Unref host/watch/ledger/GC failure 為 UNKNOWN_PARTIAL，不補 Unref、不 re-Ref。RELEASED durable及正常 reap 後才成功。

**重要的取捨須寫明，不能用第二回合偷偷宣稱原子化：** tail 的 Refs 是最後一筆真 Refs 查詢，不是早期完整 sample；其後仍有固定 host 回合。foreign Ref 在該最後查詢之後才新增、又沒有 signal，無法被 inotify/NameOwnerChanged觀測。這是真正的跨來源邊界殘餘；若 Root 要求「Refs查詢後不能有 host IPC/同步讀取」，則本包現有來源無法同時保證 metadata-after-final-bus-read，須先明確選擇契約，不能靠無限交替 recheck 解決。不能一方面要求兩來源彼此最後，一方面稱兩者已原子化。

我不接受作者把**整組**末端 epoch/Refs 刪除的較弱方案；上述保留末端 tail，且不豁免查詢已回傳 foreign Ref、已接收 signal或可交給 child 的 host queue。最後 host 回合也受原 timeout/deadline 約束，不新增 caller 可選等待/續期。建議作者把這個不可同時線性化的界線納入修訂設計，由 Root 明確核其契約；本輪不因此先給 ACCEPT_DESIGN。

## 5. 保證邊界、拒絕 ledger、death 與 FD

- §4 最後 host sample 後到 child 最後 queue read，kernel 已排入的檔案事件仍須 Unref=0；不是事後 UNKNOWN_PARTIAL。最後 local check 之後才出現、尚未被接收/觀測的 bus/FS 競態才是有限殘餘。mmap 等無通知變更、遠端 identity 在最後 HTTP sample 後改變、proc/lock/cgroup 在最後 idle audit 後改變，不能由此宣稱持續原子監測；原 full idle 與 fresh metadata不可被刪除或用 fixture row 替換。若契約要超過此界線，缺的是可信 change source，不是多一個 boolean。
- 所有成功/ERROR/abort/傳FD失敗/TAIL拒絕/commit後 pre-Unref拒絕/GC失敗/teardown 路徑，保留已收 bus及watch ledger。parent 應在 operation accumulator 中逐 chunk保留，不讓 `_final` 在下一個 receive/解析失敗時丟掉已收前綴。已 durable 的 chunk用 cursor/sequence去重；不能以各路徑 `events=[]` 掩蓋。
- watch overflow只能記「收到 overflow、其後有缺口」並拒絕，不可聲稱還原了 kernel已丟事件。inotify合併事件也不是每一次 write 的完整歷史。ledger保證的是每個**實際收到**事件，不是不存在的源頭全歷史。
- journal故障不能保證 durable完整：保留本機未落盤 accumulator/opaque handle，明示 sink gap，禁止發 commit或宣稱成功；禁止 swallow後假裝 durable。突然 parent死亡未落盤的資料也不能宣稱已存證。
- 已證 mutation未發、child仍活：HELD_REQUIRES_OWNER，保持原 connection，不 finally close bus/kill。超時但不能證未發、commit後失聯或任何 mutation-attempted：UNKNOWN_PARTIAL。已證 child死亡記 LOST並說明階段；不能以 process exit0取代 release證明。parent EOF/HUP/death令child結束自身 connection只算 LOST，不是假正常 close，也不能重建handle或維生續期。
- FD生命週期包括 sendmsg失敗、recvmsg格式錯誤、ACK前後、abort、timeout、parent/child death、GC/落盤失敗。close-only輔助watch/map/新開ROFD每次結束即關；原hold/control/source/bus若仍須實體held則是刻意保管、須列明，不能拿「零FD」為理由殺holder。終態reap/teardown才關原custody。驗FD差額應區分正常存續holder基線與真正洩漏。

## 6. 交作者與 Root 的驗收

先補修訂設計及上述 Refs/metadata 時序界線，再實作；Pi沒有授實作之外的 operator-release/native/CI/部署。

由主責在批准的非正式 checkout、nonzero owner執行（本 worker未跑）：

```
python3 -I -B scripts/friday-operator/test_native_unit_reference.py PureTests StagingServicePrepPureTests StagingServicePrepCustodyTests
python3 -I -B scripts/friday-operator/test_native_trust.py
```

新增測試至少：

1. 移除 C1 expectedFailure；原第6次注入先證RED。改時序後仍保留同點證據，另外按**語意位置**遍歷每個最後 jobs/epoch/Refs、TAIL等待、commit接收、final drain/queue位置；不能刪第6次讀取令hook從未觸發而當修通。
2. 真config/template/pin/manifest/policy/bootstrap及每個closure member持續漂移；同點metadata fixture drift也須在Unref前被fresh reader拒絕。特別驗parent送commit後、child最後queue前的真寫入。
3. 原inode透過其他hardlink、原可寫FD寫入；rename同bytes換inode、parent/ancestor swap、missing search layer建立、drop-in/依賴目錄後段變更；單獨證明direct inode watch作用。mmap/unsupported mount的能力邊界不可冒充已覆蓋。
4. 正常holding B3 backup、N歷史、restore後close成功；strict中新增hardlink拒絕。合法index先durable再freeze成功；freeze後合法index亦拒；同policy parent的bootstrap變動不能被index特例吞掉。
5. 末端foreignRefs/epoch/property/job callback/越期、watch overflow/unknownwd/IGNORED/UNMOUNT/FDswap、SCM_RIGHTS缺多錯FD與CTRUNC；每案Unref計數/原connection真仍在/完整拒絕ledger。
6. 300筆歷史加後段strict事件，所有握手拒絕、chunk中途斷線、sink write/fsync/readback故障；檢真journal順序、恰一次及缺口狀態，不只看exception。
7. 各階段parent/child death、timeout；原後序GC cookie負例；唯一Ref/唯一ownUnref、不重送、不續期。真collector確認新增FD均不成writer且無audit exemption；結束FD差額無洩漏。

缺件：修訂C1設計、C1實作、相應raw tests/FD custody及inotify能力證據；本包無可用metadata被動變更來源，也無本輪native收據。不要因此現在開VM、跑native selectors或重跑最終matrix。Root實作/整合與另一Claude獨立review角色保留；Pi此件只有設計審。
