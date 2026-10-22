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
