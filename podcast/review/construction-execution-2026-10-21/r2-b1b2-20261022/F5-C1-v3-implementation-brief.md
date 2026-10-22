Root已 FULL read/apply Pi v3 design，明確ACCEPT_DESIGN，見下全文；Root採用v3及其引用前輪Pi§2–5唯一順序，不留v1/v2可選弱備案。你現在開始實作這個窄C1，ownership native_systemd.py/test_native_unit_reference.py及新raw/report；Root的G1/nativeTrust/MEMBERS/pins/VM/CI仍不動。
以source checkpoint8163cb3/9de4ced5為base，保留C2/C3/真C1 RED、所有原SOURCE28/canonical/Permit/Boundary/FD-CAS。公開prepare/check/close簽名不變。同SEQPACKET、SCM_RIGHTS exact2FD(single live queue+四seal RO map)、map<=1MiB/watch<=512/單reader/完整fixed namespace ancestry+inodes+缺失suffix/ctx.seenfreeze/SourceBootstrap全36 closure。真末端bus tail→TAIL→Root最後fullhost+freshmetadata→必要durable→commit→child非阻塞callback/control/queue/EAGAIN/deadline→一次ownUnref→原GC/reap。實作硬細節以Pi全文為準，包含sdev真major/minor、mask去重、memfd reopenRO、全部ancillaryFD清理、partial receive事件前綴不可掉。
請按語意位置保留原第6次hook與每個tail點反例，不能移掉讀取讓hook沒觸發當修通；rootAncestor真kernel0events反例也須新增完整ancestry後拒。新增持續FS/meta/bootstrap/policy/alias/parent/缺失層、300events/斷線/sink、NameOwner/property/Refs/job/deadline、watch/SCMflags/masks/fault與FD生命週期，無skip/expectedFailure。新watch資料不執行、不從path標籤open/addwatch、無新driver/CLI。inotify/metadata/proc有限觀測界線如Root/Pi設計，不誇原子全世界。
先交source/tests小checkpoint、exactdiff/newraw/firstsideeffect trace/各fail真狀態/仍欠native；不等你自行長matrix。Root/兩審+同點反例接受後Root整合重pin再給唯一final portable matrix凍結點；不碰VM/CI/部署。其他人同步工作，不回退他人。
Pi report SHA256 7feb18607ac7717601fbee2332335aa5d0c3751770f836873f9e1eabbc7225a0

--- ACCEPTED PI V3 DESIGN FULL ---
# F5-C1 v3 設計複審

## 判定：ACCEPT_DESIGN

審查主件：`packet/root-design-v3.md`，SHA256 `4a3a4231e238fb893275ac8228d6b8d722966f43908cbfeaf27f38fbdc6ee7c4`。
補充：`packet/author-design-v2.md`，SHA256 `39885101639465559005e5ad9a4cab4c4d914dc8be790c78f99e4ab9bba7eea4`。
前輪：`packet/previous-Pi-design-review.md`，SHA256 `fff82946138728768a54a15cba78a707d84209482a3aca550cb34ec2bdaa63ec`。

先依序讀完前輪 Pi、Root v3、作者 v2，再核對包內 kernel probe／收據、C2/C3 收據及兩份 native source。僅靜態審查；未執行命令、測試、VM 或 CI，也未取得 live host／metadata。

**規範解讀**：Root v3 及其明確採納的前輪 Pi §2–5 優先；作者 v2 僅保留未被覆寫的部分。不是批准兩套可選順序。尤其 v2 §1 的單回合、單 FD、事後 parent 讀 queue，以及「不可觀測只剩最後本地指令間隙」的說法，均已被 v3 取代；v2 acquisition-policy witness 與加 watch 後即關全部資料 FD 的作法亦不得覆蓋 v3／Pi 的 custody 要求。

## 1. 前輪最小充分設計已閉合

- **固定兩階段**：完整 typed／Environment／Refs／jobs 與雙 N NoSuchUnit → Root 完整 fence／watch 移交 → WATCH_READY → 真末端 ListJobs／drain／epoch／Refs／drain → TAIL → Root 最後完整 host、真 fresh metadata、bootstrap、frozen policy、原 idle audit、identity／deadline → 必要事件 durable → 唯一 commit。child 其後僅做固定非阻塞 callback／control／watch 與 custody／deadline 檢查，再一次 own Unref；不得再次呼叫原 `_prep_release` 的整組同步驗證。
- **固定來源集合**：四 held files、最後 durable accepted policy、bootstrap 及 verified bundle 全部 36 個 closure members、unit search／drop-in／dependency namespaces，均由既有 hold／policy／provenance 派生。直接 inode watch 補 hardlink／既有可寫 FD 寫入；完整固定 ancestry 和缺失 suffix 補換樹／缺失層建立。不是遞迴監測全 OS。
- **policy freeze**：比較基準是最後已 durable 的 `ctx.seen` raw／witness；acquisition 原件另留。freeze 後連合法 index advance 也拒絕，沒有吞掉 bootstrap 變更的 policy-parent 特例。
- **wire／custody**：同原 SEQPACKET、兩個 SCM_RIGHTS FD（原 live queue、四封印 RO map）、固定 schema／prepId／sequence、typed canonical bounded bindings。map 不開檔、不加 watch、不執行、不產 authority。移交前後有明確單 reader；queue 同一性的根據是 verified sender 的原 FD custody 路徑，不是 anon_inode 或 fdinfo 自證。
- **拒絕與存證**：armed 期間事件 sticky；overflow／unknown wd／IGNORED／UNMOUNT／解析或 custody gap 均拒絕。operation accumulator 保留每個已收 chunk，durable cursor 去重；sink failure 不發 commit、不假稱完整。已證未 mutation 的存活 holder 保留真 connection；失聯／死亡／已嘗試 mutation 按階段如實標示 LOST 或 UNKNOWN_PARTIAL，不重送、不 re-Ref、不續期。

因此，前輪要求的來源、時序、資料 FD、ledger 與失敗生命週期沒有剩餘設計阻擋項。以下屬落實已選設計的硬驗收，不要求重開方案。

## 2. 接受的有限觀測邊界

Root 已書面選擇：真末端 Refs 之後仍有一次完整 Root host 回合；沒有 Refs change feed，不能把該查詢後才新增的 foreign Ref 原子鎖住。metadata／proc／locks／cgroups 在最後 fresh sample 後未由可靠 feed 暴露的變更，以及 inotify 不涵蓋的 mmap／mount 類變化，也不能宣稱持續監測。

這不豁免任何已回傳 foreign Ref／epoch 漂移、已接收 signal、最後對應 sample 前持續存在的 drift，或 child 最後 drain 已能取得的相關事件。這些皆須 Unref=0；不能交給事後 GC 洗成成功。最後 local check 後的新競態才是明列殘餘，不要求不同來源互相最後或全世界原子快照。

## 3. 實作硬驗收

1. **保留原反例並按語意點注入**：原 C1 同點先維持真 RED，移除 expectedFailure／skip；不能因刪讀取讓第六次 hook 不再觸發而假綠。遍歷最後 jobs／epoch／Refs、TAIL 等待、最後 Root sample、commit 到 final queue 各點；持續 FS／metadata drift 必須在各自保證窗口內 Unref=0。後來無 feed 的變化則如實標示邊界，不寫成已覆蓋。
2. **真 kernel namespace／inode 證據**：`ancestor-kernel-counterexample.json` 與 probe 相符：只 watch inode＋immediate directory，換未 watch ancestor 可 fresh-path 不同但 events=0。這只是舊集合不足的本機收據，不是 v3 通過證據。新增完整 ancestry 後須真證同種換樹被拒；另驗別名寫入、同 bytes 換 inode、missing layer、drop-in／dependency 變更、strict 新 hardlink。固定 ancestor 只過濾相關下一 component；無關 sibling 不應全域毒化。武裝前後 witness／fresh inventory 重驗、全體武裝完成後 drain，不可中途清空事件重設 baseline。
3. **fdinfo／mask／去重**：`wd`、`ino`、`sdev`、mask 按 kernel 格式解析；尤其 `sdev` 是 kernel encoded device，不能直接與 Python `st_dev` 整數比較，須用實際 major／minor 對證。相同 wd 保留所有 binding，合併 mask，防重複 add_watch 默默覆蓋。核 kernel 持久 event mask，不把 IN_ONLYDIR／IN_MASK_ADD 等操作 flag 當持久 mask；regular 不加 ONLYDIR。不得把 `/proc/self/fd/N` 綁定手段誤作全程無路徑解析的保證。
4. **map／ancillary FD**：map≤1MiB、去重 watch≤512；超界拒絕，不能截掉 closure 或 bindings。map 在 memfd 傳送，不塞進既有 32768-byte control packet；讀取、hash、canonical schema 與實際 size 都要 bounded／exact。四 seals 不會把 O_RDWR 變 O_RDONLY，`dup()` 也不會；須從本機已持有 map FD 安全 reopen RO 並重驗，再移交，不能從 map 的 path label 開檔。recvmsg 用 MSG_CMSG_CLOEXEC；先登記所有實際收到的 ancillary FDs，之後即使 TRUNC／CTRUNC、錯 cmsg、FD 數／state／sequence／JSON 不符，也全部清掉。不能只清預期前兩個。
5. **時序與完整存證**：最後 Root 回合必須真的呼叫 fresh metadata、完整 bootstrap／closure recheck、held FD bytes／fresh namespace／inventory、seen-policy exact、原 `_RealReader._audit`；不是 cached FENCE 或較弱 scanner。等待、drain 和 durable writes 均受 frozen deadline；無限事件不能導致續期。final drain 不清 callback error、不提前設 gc。每個失敗分支檢查已收事件前綴、恰一次 durable、明確 source／sink gap；不得沿用現 source 的 `_final` 區域 accumulator 丟前綴，或 swallow journal failure 而當完整。
6. **狀態、GC、FD**：保留 C2 sticky invalidation、C3 300 筆歷史及原 cookie 後序／雙非 loading NoSuchUnit／零 jobs／epoch 證明。檢查唯一 Ref／唯一 own Unref、parent／child death、timeout、commit 後失聯、GC／落盤失敗；已送或不能證未送不得標成安全 HELD。輔助 FD 在 send／receive／ACK／abort／teardown 各路徑關閉；刻意維持的原 holder FD 另列基線。用原真 collector 驗無新增 writer／audit exemption，不以「零 FD」為由殺 holder。

## 4. 證據現況與後續命令

包內 `native_systemd.py` 仍為 `9de4ced5d0e0d2c23e3f1b06680b5a73abe9b885314b68dfda7e808cd70f24ee`，尚無 v3 實作。`C2-C3-root-after.json` 是 synthetic manager／host、actualManagerCalls=0、nativeAccepted=false：C1 仍 Unref=1／UNKNOWN_PARTIAL；C2 拒絕且 Unref=0；C3 durableHistoryJobs=300。不能將後兩項當作 C1 已修。

由主責於批准的非正式 checkout、nonzero owner，在實作後執行前輪既有驗收命令：

```sh
python3 -I -B scripts/friday-operator/test_native_unit_reference.py PureTests StagingServicePrepPureTests StagingServicePrepCustodyTests
python3 -I -B scripts/friday-operator/test_native_trust.py
```

另須跑上述新增 kernel／SCM_RIGHTS／時序／ledger／FD 案；本包未提供新增測試的實作或精確 selectors，不臆造命令。source 實作、原反例修通收據、獨立兩審、長 matrix、CI／native 均仍 pending，但不因此把已閉合的設計再判 RED。

**本 ACCEPT_DESIGN 僅接受窄 C1 設計，不授 operator-release、freeze／repin、長 matrix、CI、VM、部署或正式服務操作，也不改 SOURCE28／Capture／Permit／Boundary。**


--- NORMATIVE ROOT V3 ---
# C1 v3：Root 採納的有限 close 契約與 v2 補件

依 Pi `pi-F5-C1-design/review.md`（v1設計REVISE，內文§2–5提出具體順序）及作者8163cb3的v2。這份是Root可審設計決定，仍待Pi/獨立Claude針對此版本明確ACCEPT_DESIGN；不是native簽字。

Root採用Pi的**固定兩階段時序**：完整bus/Environment/Nabsence → 第一次Root full host fence與watch移交 → 保留真正末端jobs/epoch/Refs/drain/deadline → TAIL回Root → 最後一次Root完整host/真fresh metadata/bootstrap/固定policy/原idle audit/identity/deadline → 已收事件durable → 唯一commit → child只做非阻塞callback/control/watch到EAGAIN與deadline → 一次ownUnref → 原後序GC/雙NoSuch/完整ledger與reap。最後host回合之後不再發bus method／HTTP／Root往返；不是無限交替fence。

**明確的保證界線**：不放行任何已回傳foreignRefs／epoch漂移、已收到signal、最後Root sample前持續存在的FS／metadata／bootstrap／policy漂移，或child末端queue已可取得的事件。末端Refs真查詢後有固定一次Root host回合，沒有Refs change feed可把未被查到的後來新增引用原子鎖住；不宣稱Refs與全host同時線性化。最後metadata/proc sample後未被監測來源暴露的變化，也不宣稱持續原子涵蓋。這是對有限觀測與操作的如實界定，沒有更改原SOURCE28/Capture/Permit/Boundary、放行已觀測drift或豁免來源。Unref仍只移自己的引用，GC不得被借作已知foreignRefs的前置豁免。

v2大部分固定集合可沿用，必要補件如下：

1. 保留Pi§2所有**inode + namespace ancestry**。Root已在真Linux private temp實證：只watch file inode與immediate unit directory，rename未watch的ancestor再在原路徑裝新subtree，freshPath已不同而events=0。故所有固定相關路徑的祖先component都要有閉合namespace監測；依固定下一名稱過濾，不能watch `/`／`/etc` 無關sibling而讓一般背景活動毒化。缺失layer以最近存在祖先＋固定suffix證據，不動態採新authority。bootstrap完整36檔closure、host policy、四heldfiles及相關unit/drop-in/dependencydirs全部依同verified map/原FD/provenance派生，無caller selector。

2. policy的freeze基準是最後**durable accepted `ctx.seen` raw/witness**，不是 acquisition `_CapturePolicy._private` 的舊raw/witness。acquisition原件永久保留。合法index在holding／close起始先durable採用；finalclose窗口任何相關policy事件都拒，不設整個`/etc/jcv-podcast` policy特例。

3. 沿Pi§3：同原SEQPACKET用SCM_RIGHTS傳watchQueue與四封印的唯讀watchMap memfd；fixed schema/version/prepId/sequence/bytes/hash與bounded canonical集合；path只diagnostic，child不可據此open/addwatch/選authority。必要上限map<=1MiB、去重watch<=512；不截斷closure。接收MSG_CMSG_CLOEXEC、檢NONBLOCK/CLOEXEC/fdinfo typed set/masks、額外FD/CTRUNC/TRUNC皆拒，錯誤也關所有receivedFD。相同wd可有多role/binding，mask合併後以實際kernel fdinfo核，不把IN_ONLYDIR等操作flag當一定持久mask。anon_inode的dev/ino或fdinfo集合本身不能單獨聲稱同OFD；同queue保證來自原opaque W、固定verified sender程式把該FD經原peer/sequence-bound SCM_RIGHTS直接移交，並保留可核的descriptor/flags/membership/custody路徑。不得讓JSON資料自造authority或替換queue。

4. NameOwnerChanged固定service name與來源/header/arg0需核；property/job/manager sticky按C2區分acquire、holding、closing與ownGC，不清原service執行錯誤。child一直是queue唯一reader（移交後parent不搶讀）；有界完整drain到EAGAIN，任何相關event/overflow/unknownwd/IGNORED/UNMOUNT/截斷/錯誤拒，不洗掉armed期間事件。

5. inotify非mmap/mount變化的通用證明；最後Root fresh path／FD bytes／inventory與真正fresh metadata/原完整idle仍保留，不能用舊回覆memfd或少數fixture rows取代。每個末端同步讀取的持續drift由TAIL後Root sample抓；commit後到child最後queue的可通知drift由child攔Unref0。未有可靠變更來源的最後sample之後競態是明列限制，禁止冒全面已證。

6. 全握手、拒絕、chunk中途錯、sink failure的operation accumulator逐序保留，已durable去重，未落盤/overflow明確sink或source gap；先完成必要durable才commit。已證未Unref維持真HELD connection；child死亡LOST；已送或未知UNKNOWN_PARTIAL，不重送/重Ref/續期/finally假cleanup。輔助FD在各錯誤路徑關閉，原holder需要繼續持有的FD如實列出。C1測試保持真RED，不用skip/expectedFailure。

請Pi以此v3＋作者v2明確給ACCEPT_DESIGN/REVISE，只抓確切未閉合設計，不再要求兩個不同來源都互相最後、不可實現的原子快照。通過後作者只實作這個既有prep協定內的窄C1，Root/兩審/同點反例接受後才freeze/repin/唯一完整matrix/CI/native。


--- NORMATIVE PREVIOUS PI SECTIONS 2-5 ---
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
