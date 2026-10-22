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
