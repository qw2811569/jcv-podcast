本輪僅文靜讀，**0工具／執行／寫入／派工**；未重算pins或反向重建SHA。

## 裁定：ADOPT_MODS—尚非PREDEV_SOURCE_READY_CONDITIONAL

承認v4 cancel單hunk：`finishPhase()`在intent unlink前再次核active仍absent，已補所述released-poststate窗口。不是只憑主控宣告接受；供示呼叫次序確實使用`beforeRetire = released`。

正常鏈的整體呼叫次序成立：P同一async mutex callback保permit，begin→materialize→public reader→freeze；grant／start另取mutex。known-own append以`appending`切換至`stableFiles`，再更新history，未見必然因自己append而拒收的舊問題。但仍有以下必要阻點。

### P1-1．begin關原intent fd後，重新採入pathname inode

**W：`beginNativeResearchPreparation()`，`writeOnce()`後緊接`readIntent()`。**

```js
writeOnce(ctx, baseDir, 'intent.json', value)
entry.intent = readIntent(ctx, baseDir)
```

`writeOnce()`已關原O_EXCL fd，返回snapshot也被丟棄。其後若被換成**同bytes foreign inode**，`readIntent()`會持有新inode，value equality仍過；後續`freshPreparation()`只證新採入者穩定。

須保留**原created intent fd／snapshot**至handle結束，直接以它建立`entry.intent`並核named continuity，不能靠pathname重開重新取得ownership。這直接阻斷「消費SAME begin intent」的接受。

### P1-2．mechanics前後guard不能保護中間的阻塞／foreign pathname讀取

具體位置：

- `podcast-source-freeze.mjs`：首次`fs.readFileSync(sourceFreezeFile, 'utf8')`；
- `bound-method-snapshots.mjs`：`regularWithin()`後的brief／method source pathname `readFileSync()`，以及`verifySnapshot()`。

即使前後`assertFresh()`都在，regular被換FIFO仍可在中間阻塞；先讀foreign後才拒收亦不等於held-source讀取。W已有held source bytes，不應讓native分支另外走未受保護的pathname讀取。

須在**既定三producer／固定mechanics範圍內**接閉這些native讀取；不加泛型reader callback、不改legacy業務判準。至少完整核`readBoundMethodSnapshots`等被呼callee的實際讀取路徑，不能以前後guard替代。

### P1-3．public P full reader未保持W／authority快照跨整次讀取

**P：`readNativePhasePacket()`。**

`writer.readNativeWriter()`返回時已關自己的authority／history descriptors；P的`ReadScope`之後主要持packet檔，v4另讀固定record2，但沒有把這次W讀出的request／current event／record及authority binding／anchor連續持有至返回。

因此packet讀取期間W／authority改變，P仍可能返回`NATIVE_PHASE_PACKET_READ`。後續freeze重驗能保護那條呼叫鏈，**不能補獨立public reader自身的完整讀契約**。

須用既有readonly descriptor機制綁住相關原件，核它們確為W回件所指bytes／identity並保持至返回；不另造authority或新增writer。

### P1-4．per-episode guard在SOURCE_FROZEN接受前已釋放

**W：`freezeNativeResearchPacket()`先`releasePreparationGuard(entry)`，才`transition()`。**

rename至`.session-lock-released`後，原固定guard名稱已空出，legacy producer／author可取得它；此時W尚未完成SOURCE_FROZEN event／record及完整驗回。持有已搬走的owner inode不等於仍排他持有原guard。

須把guard保留至SOURCE_FROZEN完整接受及原intent安全退休，再作own guard release；同步校準fresh checks，不能為避免自變更誤拒而提前解除排他。

## 邊界

完整after-state recovery有獨立readonly materialize分支，方向承認；但P1-1及guard連續性未閉，不簽整條正常／recovery接受。Q目前仍為純驗證，未要求它接管IO或authority。

K窄採保留。獨立T BEFORE尚未接受；產品**4dev＋唯一final1仍全0**。本裁定不授執行、不改tests／oracle，也不重置任何舊HARNESS／UNKNOWN／退休額度。