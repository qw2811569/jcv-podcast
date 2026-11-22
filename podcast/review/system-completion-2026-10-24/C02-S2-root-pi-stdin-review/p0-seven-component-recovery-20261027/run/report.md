本輪 **0工具／執行／寫入／派工**。原七Source全文仍在有效context；以下依正文靜態覆核，未重算SHA、查raw或跑Source。

## 裁定：ADOPT_MODS；不授整體SourceReady或launch

除Root已知的兩個W recovery窗口外，另有 **兩項必要P1**。

### P1-1：外層builder／checker pathname讀取仍是P0 blocker

**不是因為P前置缺料診斷未持源，而是W真正接受鏈仍直接使用這些讀口。**

一條確實可達的觸發：

1. W `beginNativeResearchPreparation()` 執行 `capturePreparationIndustryMap(entry)`，已釘住 `brief.research.json` 原件或absence。
2. 隨後直接呼叫 `buildCoworkBrief(...)`。
3. builder開頭無條件執行：
   ```js
   fs.readFileSync(path.join(root, episodeArg, 'cowork/brief.research.json'), 'utf8')
   ```
4. 在capture後、該open前，把原leaf換成FIFO：這次pathname open沒有NONBLOCK，可卡在後續 `ctx.guard()` **之前**。換成foreign regular則會先讀foreign bytes，再由後置檢查拒收。

因此，**六mechanics已安全，不等於整次build/check已安全**。materialize中的第二次builder，以及真正 `checkCoworkBrief()` 重建expected，仍有同類接線缺口。W稍後重新capture required inputs不能補此前的實際讀取。

**最小具名修法：**

- 為native build/check提供同一個**私有、readonly、固定業務範圍的讀取context**：finite bytes、明確absence及必要directory inventory，由held descriptors建立並持續驗證。
- 接入 `buildCoworkBrief` 與 `checkCoworkBrief` 的native分支；上述research-brief population讀取、receipt／JSON讀取及實際可達callee都必須使用它。
- discovery階段需要的新來源須由該固定context安全開啟並持有，不能先pathname讀完再把結果「簽入」。
- 不增加第七個寫mechanic，不接受caller提供reader callback，不用全域fs替換，也不改legacy業務判準。

**確認必涉及的owner：**
- `podcast/tools/lib/podcast-native-writer.mjs`
- `podcast/tools/build-cowork-brief.mjs`
- `podcast/tools/check-cowork-brief.mjs`

後者目前非owner，需Root具名擴權。其餘callee不能宣稱零修改：例如builder明示呼叫的contract、witness、curriculum、shared-research等讀取鏈，須依實際context接線封closure；本包未供其全文，我不猜其內部已安全。**只修上述一個readFileSync仍不足關帳。**

### P1-2：W／P的packet inventory沒有持續守到接受／返回

**W：`packetSnapshot()`／`checkPacketSnapshot()`；P：`packetSnapshot()`。**

- W雖逐層 `scope.list()`，回傳的packet只保留file snapshots；`checkPacketSnapshot()`沒有保存及重驗各層names／directory generation。
- P的packet頂層及遞迴直接使用 `fs.readdirSync()`，沒有使用已有的 `ReadScope.list()` inventory保持機制。

**可達窗口：**某層枚舉完成後、Q驗證或最終接受／返回前，並行加入新的regular member。已讀file identities均不變；Q只看到先前收集的members，因此仍可能通過，W／P也沒有最後inventory檢查攔住它。

**窄修：**packet頂層及所有files子目錄保存完整names／generation，跨Q與最終接受／返回重驗。W將其納入packet freshness checks；P使用並保留既有inventory機制。不能只再掃一次、卻不保持跨整次交易的觀察。

## 逐元件結論

| 元件 | Source結論 |
|---|---|
| **W** `podcast-native-writer.mjs` | **ADOPT_MODS**：上述兩P1；兩個已知recovery窗口另帳HELD。原created intent fd保留、正常guard後置release的修正成立。 |
| **P** `podcast-native-phases.mjs` | **ADOPT_MODS**：packet inventory P1。原P1-3已實修：authority、own request／完整history、非cancelled active／intent與inventory均持至返回，並核W回件對應held bytes。 |
| **Q** `podcast-native-research-packet.mjs` | **ACCEPT_NARROW_COMPONENT**：限經W驗證的request／writer輸入下，純bytes驗證、actual brief／method推導與完整member union；不代IO或業務checker。 |
| **M/build** `build-cowork-brief.mjs` | native **write分支窄採**；整個native builder仍 **ADOPT_MODS**，受P1-1阻擋。 |
| **M/bound** `bound-method-snapshots.mjs` | **ACCEPT_NARROW_COMPONENT**：native分支使用W finitebytes；既存manifest驗證也未落回pathname `readBoundMethodSnapshots()`。 |
| **M/freeze** `podcast-source-freeze.mjs` | **ACCEPT_NARROW_COMPONENT**：native首次freeze／brief／IMAP讀取及method分支已接held-byte view；native錯誤後不unlink。 |
| **第7 helper** `industry-map-binding.mjs` | **ACCEPT_NARROW_COMPONENT**：限所供readonly scope、四cap及W具名handoff接線，不代未供的IMAP業務callee。 |

### 第7 helper的具體判斷

- **同heldScope成立：**active native的 `consume:false` resolver確實返回原entry binding並驗原scope；不是另開scope或重新以hash採權。metadata描述的舊缺口不再套用這份正文。
- **三role handoff成立：**固定parent/file descriptors或真absence；核parent full generation、原leaf generation、held wholebytes及讀後generation，最後才移交。
- **active生命週期成立：**PID／registration generation／contract相符才重用；release移除registry並關own descriptors。
- 移交後三role不再由helper持續核驗，是**明確交棒給W**，不是helper單獨證明後續穩定。供示W已先安裝對應facts與namespace guards；未見額外必要的handoff blocker。
- W有primary時會保住原error；這不擴簽一般secondary-cleanup audit完成。

626B補丁所示「guard缺失改UNKNOWN」方向成立，但未核新pin；未供的cleanup-only候選不預簽。原負件、凍結T與退休額度不變；產品 **4dev＋唯一final1仍全0**。