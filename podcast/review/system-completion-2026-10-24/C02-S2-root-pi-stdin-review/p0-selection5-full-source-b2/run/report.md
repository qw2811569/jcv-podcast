本輪 **0工具／執行／寫入／派工**。依本包十檔全文靜態覆核，未重算pins、查raw或實跑。

## 裁定：REJECT——一項B2與A facade的實際接縫P1

### P1-B2-1：逐字稿列檔的metadata查詢會意外全文讀取無關大檔

**路徑／行段：**
- `podcast/tools/lib/transcript-tiers.mjs`：`episodeFileNames()`，`readdirSync(...).filter()`內對**每個名稱**呼叫 `lstatSync()`。
- 已供A `podcast-native-read-context.mjs`：`dispatch(stat/lstat)`→`lookup()`→`snapshotFile()`，對regular leaf立即全文讀取並套32MiB上限。

原業務只想辨識第一層哪些是regular files，再由 `transcriptCandidateTiers()`圈候選；native facade卻把metadata查詢變成所有regular files的內容消費。

**合法可達觸發：**

1. 最近published集尚無逐字稿權威／候選，builder依法應繼續找更早的published actual。
2. 該集第一層有合法、與逐字稿無關的音檔，例如大於32MiB的WAV。
3. `readTranscriptAuthority()`無pointer後呼 `episodeFileNames()`；對WAV作lstat即被facade強制全文捕獲，拋capacity critical。
4. builder無法繼續尋找更早已選定的逐字稿。

這是**由呼叫鏈可推導的合法輸入拒收**，不是宣稱現場已有該檔或容量實測失敗。

**最小修正：**在具名A接縫區分安全metadata觀察與內容snapshot：lstat／stat保留held identity／generation，但不因此讀取無關file全文；首次真正內容讀取時才建立wholebytes／EOF並計內容容量，且必須對上先前原inode／generation。不能提高cap掩蓋、跳過身份檢查，或任意縮減原 `episodeFileNames()`公開語意。需Root具名跨owner處理，B2不得自行擴權。

## 其餘本包觀察

- `check-editorial-intake.mjs`、curriculum、bound tracking、shared-research讀取、event scope重算、候選解析、supplemental驗證及checkpoint calendar讀口，均使用facade；所見相關catch會先原物件重拋品牌critical，未洗成普通缺料／gaps／BLOCKED。
- curriculum仍跑完整課表／roadmap／估值／registry檢查，沒有形狀stub；bound tracking不重建掛載外canonical。
- fixed builder使用的是 `resolveMaterialCandidates()`，不是async `prepareCoworkMaterials()`；supplemental使用validator，不是governed collector。因此不能僅因同檔存在network／write函式，就指控本條native線已執行它們。
- 本包沒有新增ambient mint／leave／release；交易生命週期仍依A，A原兩P1不由此消除。
- 未供的 `market-closure`、`editorial-intake`、calendar parser等callee不預簽。IMAP正常成功與完整IO閉包仍待後包及整合核驗。

固定selection5繼續 **HELD／UNTESTED／UNADOPTED／noGO**；原T100、產品4dev＋final1全0及舊負件全部保留。