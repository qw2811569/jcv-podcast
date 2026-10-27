# Same P0: metadata observation / true content promotion, Source-only

Root承接原P0 read-context closure與原Pi full B2 P1-B2-1；不是新execution票，不重設任何cap。原P0 4dev+uniqueFinal1仍全0，獨立T100／6goldens凍版，A與B2負件保。依已實讀的 producer→consumer 問題，只修一檔，0SUT。

你不是唯一工作者，保留他人工作。Cloud source input固定1ae227a46b86cbe6ed857f68d227bbe25c5aa33f是未接受selection5，不是採用決定。唯一owner：`podcast/tools/lib/podcast-native-read-context.mjs`，原42703B SHA e69f2b98b09c6cc86671c116cadf151d6e9bd8f16ef6ddd9b3bdceae7e6a989f。所有W/P/B/C/facade/errors/T/metadata/ref/package/AGENTS都唯讀，不加第二helper/public API。

## Real normal path / why

builder→episodeActualTranscript→readTranscriptAuthority→listTranscriptCandidates→episodeFileNames。最近published集無逐字稿權威／候選、卻有合法>32MiB WAV時，業務應繼續更早published actual；目前lstat經lookup→snapshotFile便fullbytes，錯誤以32MiB cap拒。不能提高cap、縮episodeFileNames語意、跳身份／global verify或關IMAP。完整reference含core/facade/errors、ABI與具名W/caller來源；全文先讀，不自行掃整tree。

## Frozen private semantics

1. metadata只持原FD、原ns/stat/dir/name，A snapshot `raw:null`、`ref:{path}`。regular/nlink1、before/after named-held完整ns、FD path都保；不是新baseline。borrowed own要另外建A wrapper、保W own.snapshot私有reference，不得把W snapshot.raw清null或借FD加入A owned fds。
2. 真read才私有ensureContent：先驗舊metadata，同一FD有限wholebytes＋EOF，前後仍等原ns；borrowed own另對原W snapshot/raw/custody。全部過才一次填raw與完整path/bytes/SHA，ns/stat不改、不重新pathname open、不把foreign新bytes補成baseline。
3. verifyFile總先核held/named regular/fullns/FD path。raw null不讀wholebytes，raw Buffer保全文比較與前後ns；其他型態typed firstpoison。statOptions/statOf bigint/throwIfNoEntry不改。
4. physical file/FD slot與content-byte charging分開：metadata仍占<=1024 physical files，目錄256/depth32及真持FD量保；首次內容按dev:ino只計一次總256MiB、每內容檔32MiB，空檔也有已計內容旗標。不能維持Set「已見立即return」而讓promotion漏計bytes。真正讀大WAV仍typed拒；只有metadata不得強制消費內容。
5. 所有raw消費點都顯式promotion：nativeReadSourceSnapshot回W一定full；readLease/readSync、pathname/FD readFileSync都ensureContent後才raw.length/copy/subarray/encode。open/makeLease/fstat/close只metadata。leases獨立virtual offset、wholebytes positional不移W borrowedFD OS cursor，close/reference/first poison/ambient生命週期不變。
6. own guard rename保兩層證明：W operation.owner.snapshot始終full且Buffer，A149原W raw↔receipt raw、A159–164同ownerFD實際wholebytes＋EOF／原ns雙證保。A168–170是另建A observed snapshot：若已full必保原bytes等於W原bytes；若raw:null仍核fd/ns/dir/oldref.path/ownSnapshot custody，不能虛構A內容，也不能從已搬舊path一般promotion。授權搬移只改A ref.path/mapkeys，fd/ns/stat/raw/leaseoffset不變；null維持到新path首次true read。W/P不需改。

## Source-only hard boundary

本單至多80 shell＋顯式external child命令，失敗亦計、逐次原文UTC/exit/child數列final；不以Python隱藏額度。讀bytes/hash/text編輯可以，**產品/AST/syntax/compile/import/probe/--help/suite全部0**。不得模型/子代理/Cloud重送/網路/browser/套件/CI/push/PR；不改tests／oracle。保所有原used/UNKNOWN/RED，未授SourceReady或GO。

正反case只描述不執行：大WAV metadata可過並找到更早actual、小候選第一次讀建立SHA重讀不重計、多leaseoffset；>32M真read/總256M/physical1024仍拒；metadata後inode/ns漂移、symlink/hardlink/FIFO、read中grow/truncate、ownreceipt/原bytes/renamechain錯均typed poison；guardrename前metadata/full/lease三狀態。

交付唯一產品fulldiff/bytes/SHA、全部actual commands、觸及函式、raw/ref消費點與0exec帳，Source-only後停。必要shared介面不足具名HELD，不加owner。Root/Pi全Source覆核與原封版suite/native/formal另各驗。
