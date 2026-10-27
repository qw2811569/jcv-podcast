# Same P0：native earliest-read shared resources，四owner Source-only

Root／原Pi `p0-shared-resource-direction` 已 ADOPT_MODS。修共同first-read接縫，不換票重設任何已用額度。原P0 dev4＋unique final1仍全0；原T100／11selectors／6goldens凍；原A/B2/B3/C REJECT、舊Source cap及負件保全。Source input只是未接受候選，不能執行。

## 唯一四個Source owner

1. `podcast/tools/lib/podcast-native-read-context.mjs`（A）：44784B／8af3721c23132c54b85c50147115305221c0c01e5161f08cfd66c8cad1407549。
2. `podcast/tools/lib/podcast-native-writer.mjs`（W）：112625B／5e16cfc6c48ec3da77ab33be6825912b14002b2522aee6234f1b8de8116d2b5f。
3. `podcast/tools/lib/industry-map-binding.mjs`（IMAP）：以exact source input的原blob為準。
4. `podcast/tools/lib/podcast-native-phases.mjs`（P）：21269B／e516f18b7c85d99e7a8d6c96fdb08421bbff7fe1d4f0e185333461169c859d90。

你不是唯一工作者，不回退他人。不改任何第五Source、errors/facade/B/C/Q/M、MVP、tests/oracle、public W十API/P三API、packet/manifest/schema、policy歷史、package、workflows、AGENTS或環境。可新增自己metadata交付目錄；不做Source tree複製。

Input：8f38f2cd690e8cffc854cde3cb9836df0f95dd5a／tree6820d267123dc5127b8eba3e611cc359b010e503，parent1ae，1670Source/44owners/61,287,987B。僅W/P/A/selection四候選overlay；其餘1666及T exact。selection root傳遞與W/P舊P1修正都保，不是已接受Source。完整參照contract包含四owner全文、原ABI補充與原Pi方向；全部讀完。

## 已核真實呼叫順序

`withNativeWriterMutex`先new FileScope／root／lock，再mint permit；`inContext`另開FileScope，先讀authority binding/anchor/history；`capturePreparationIndustryMap`先三role W FileScope.read(fs.readFileSync)，再native IMAP BindingReadScope.whole(Buffer.alloc(size))；A context到之後才mint。P public ReadScope也有同類首次whole allocation。只補IMAP或只A不能封首次讀取。

## 最小實作契約

- 純quota ledger放既有A module（可新增具名private exports供W/IMAP/P），沒有IO、pathname授權、reader callback、approved flag、可調limits或新journal/authority。opaque WeakMap-backed handle綁operation／PID／不可混用generation。固定32MiB/content file、256MiB distinct bytes、1024 physical files、256 dirs、原depth32；保持原容量/合法域分帳，不提高常數。
- W最早FileScope建構即mint；真permit公開前一次私有綁定，inContext在任何read前沿同ledger。不得讓caller注入/改綁/換帳買新額度。standalone readonly scope自行mint/只退休自己帳。若需私有permit→resource映射，只能first-bind不可覆蓋，不能讓quota mapping替代W原PERMITS/ownership權限。
- 每次file/directory open前保守預留slot，held/named身份核後再commit去重；不能先open第1025個再拒。speculative reservation與已承諾counter分清，不能藉失敗/close/refund/換gen恢復已用額度。有真既有held identity才可dedupe；dev:ino去重不准接受新內容或刷新baseline。
- 每次whole allocation/read之前核file上限與共享剩額，有限同FD positional read＋whole EOF，前後仍核原generation。W/P原unbounded read先於業務JSON驗證也要受控；不能先配置/讀完才核。content以同physical dev:ino high-water或保守增量計，空檔也有已計狀態；verify/重讀不重購額。合法own write若讀新內容或增長須先charge，不因own豁免，也不因此把真own rename誤判foreign。
- W FileScope、IMAP native capture/active scope/handoff、A readonly context及真同operation的P scope沿同帳。IMAP legacy resolver業務不改；native standalone capture可自己mint/退休，W則必傳私有genuine handle。P public reader standalone同規則有界，同operation則用真permit/context既有私有帳；不新增public caller budget參數。
- A metadata/content分離保：stat/lstat/open/fstat/close不讀無關大WAV；真read才ensureContent。補已知三口：所有wholeBytes（含guardrename owner）集中charge；非ownFD open前reserve；promotion allocation/read前也核舊ns。W own.snapshot.raw永遠Buffer，A wrapper可null/full；既有wholebytes雙證、lease offset、borrowedFD ownership、ownrename只搬path/maps與原ns/stat不rebaseline全部保。
- resource契約/capacity錯沿真正共享NativeWriterError `NATIVE_WRITER_PREPARATION_INVALID`；unsafe/ownership drift仍原UNKNOWN分類。先真constructor再brand並存first poison，原真正Writer/Phase錯保instance/cause；同帳後續guard/callee不得繞poison。新錯誤class、出口洗錯、丟cause皆拒。
- 子scope close只關自有FD，不退款/退休共享帳；owner最後在A/IMAP/P等既有收尾後退休。cleanup secondary不遮primary，不重複關借FD，不刪foreign/鎖、不rollback未知後態。原intent退休/namespace before→effect→after、packet inventory直到return、原P close typed cause保。

## 執行與交付

作者 **0 SUT／AST／syntax／compile／import／probe／--help／suite／模型／再派工／Cloud retry／CI**。Python stdlib純read/bytes/hash/文字編輯及Git metadata可；不能載入repository Source。至多80個shell＋實際external child（失敗/Git/metadata亦計），保完整原文/UTC/exit與child計數，不藏在heredoc；保留native工具原件。Git可用Trace2記自身children，metadata trace不得含secret；不push或開GitHub PR。平台patch交件metadata可記原件，但不可當真PR或擅觸CI。

交唯一四owner完整diff、每檔bytes/SHA、函式/資源producer→consumer及ownership/lifetime表、已知剩餘缺口、完整command帳與0exec。Source-only交付後停止，不以READY或靜態描述冒正常綠。必要owner/ABI缺項先具名回Root，不加第五Source或stub。

原Pi明拒先行DIAGNOSTIC_ONLY順序例外：joint Source修完＋Root/原Pi完整Source與closure凍結後，才原dev1。真EP≥63 Wed IMAP、兩OS、全部100IDs/6goldens與原後續門保，不降成EP58或關IMAP。
