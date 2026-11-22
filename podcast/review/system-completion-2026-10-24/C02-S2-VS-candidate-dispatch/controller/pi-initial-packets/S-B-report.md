**裁定：REJECT；source存在實質缺陷及大段未實作，原Done亦INCOMPLETE。** 本次僅 supplied-text 初審，未使用工具，不授施工、重跑或追加budget。

## 一、真raw與窄進展

- Node22真結果：77 tests／76 PASS／1 FAIL／0 skip。首次RED是reveal copied fixture缺`lib/friday-copy-amendment.mjs`，**未到新bound scanner／release guard**。
- 三個owned tests未改；舊fake scanner／runner成功不能抵新正常鏈或actual spawn。
- 保留舊同步exports，另建guarded async入口，方向符合契約。
- release dry／actual分別呼叫`runChild`及startGuard，等待未包leaf；reveal在target leaf內refresh source，也沒有再nested leaf。
- Python已重導部分output/history/ledger/cache，但這只是部分stage接線。

## 二、原owner內一次R1修正map

### 1．F07：完成真guarded run-slot，不以拒絕代實作

`runSlotShellGuarded:1206–1221`對所有mutating run一律拋`BOUND_CHILD_PORT_REQUIRED`。這是安全停止，**不是正常port完成**。

在既有`run-slot.mjs`內完成具名async branch：

- first／final Python start、resume-only-final各自經K3真spawn＋同步PID bookkeeping。
- `buildCommands`每個source-dependent mutating child／iteration，包括background及catch，逐次lastfresh；typed critical不得轉BACKGROUND_FAILED後繼續。
- leaf只保護同步start/bookkeeping，隨即釋放再await。
- 舊`runSlotShell/main/runSlot`同步值與runner契約保留；plan/status/dry的零寫語義不能靠空leaf宣稱已證。

### 2．F08-E01：Python stage尚未完整隔離

`scan_biaotai.py:5947–5965`：

- `resolve()`後才`is_symlink()`無法拒原symlink入口，且先mkdir才驗。
- history／ledger從`__file__`鄰居讀取，忽略caller原選定來源及封存版本。
- 沒有真Node verifier/context seam、最小pinned input view或Node canonical promotion。

R1須在原兩個runner/scanner檔內完成：首次write前真Node核context；保留registry/types/policy/company profiles/replay等必要真讀並封pins；所有scan JSON/MD、history、policy append、cache/raw/curl落點均只能owned stage，逐實際write列證。不能只重導四個args便推論全覆蓋，也不能copy全WT。

Node驗真stage結果後，各原canonical群lastfresh同步promotion＋每target own companion；不改scanner math、history經濟或造行情。

### 3．F08-E02～E06：目前仍缺主要effects

以下都必在原`run-slot.mjs`完成，而非只列pending：

- first→真selected-prefix preflight→final；resume先驗原first-pass immutable bytes，只final，不重買first。
- marker在核scan／receipt／first-pass／own B後fresh append-once。
- manifest與`writeProductionReceipt`所有實際targets逐列守護。
- capability→MA20→mainline真gates後才registration，保原locks、cache/index/readback；不得因cache缺失重跑已登記scanner。
- 各catch先辨typed source；source已invalid不得restore canonical／marker／index或再寫production receipt。普通錯誤restore亦只限own exact preimage、source仍valid並在fresh同步群內。

每payload pair、partial/resume與較早合法effects分開採證，不能把canonical改叫diagnostic。

### 4．F09：reveal的驗證太晚且不完整

`prepareRevealInputs`在existing/check/preview返回**之後**才驗calendar；bound既有definition-lock因此可繞過own-source核驗。

修正：

- 原operation先解析source，再驗target/source各自own descriptor；selectionDate目前被parse但未被函式消費，須真比target B。
- 比對descriptor profile/generation與各自handle；完整ref及purpose/range沿原契約。
- `source_profile`＋range相同不能證同admitted bank；核五input及相關來源full refs。**不同E的B不應被要求相同，含per-E links的G raw也不能當共同bank等號。**
- source/target的check、existing/noop及bound residue皆須唯讀核來源，不補檔、不ambient換PIN。
- 最後保snapshot/contracts及實際採用來源重讀，再同步wx/link；補definition-lock own companion及partial拒消費。
- 保原published/scored/窗口/價格與Friday-copy規則，不借target receipt替source作證。

### 5．F43：release transport及matching branch未閉合

`run-podcast-release-job.mjs:153`丟掉已解析episode/date；`guardedContext`未比較descriptor generation與handle，亦未核B.selection_date等operation關係。

須：

- 真傳入四flags並在原release plan選E後逐項比對；`--check`目前忽略提供的root/context，也須正確唯讀處理。
- dry前驗真context；dry失敗actual start=0；actual前另一次lastfresh，不能借dry token。
- 下游必到matching guarded run-slot並實際成功，不以無條件拒絕結案。
- 保REVIEW_REQUIRED exit3是原正常待審，不當source failure；K3 cleanup/cause及child typed失敗不能壓成普通BLOCKED字串。

### 6．共同required routing與typed傳遞

run-slot只看`--calendar-source-json`選branch；其他source flags或owned residue仍可能進舊sync mutating路。release/reveal也缺required residue routing。

補完整branch判定、flags重複/缺值/type、closed full triple及physical ABS核驗。public入口亦不得繞過bound義務。`mainGuarded`等只輸message／exit的處理須保真name/code/critical/cause；不得靠stderr字串冒authority或吞成普通retry。

## 三、具名唯讀外owner缺port／依賴

- **S-A**：`collect-market-pack.mjs`、`check-market-pack.mjs`、`promote-draft.mjs`、`collect-editorial-intake.mjs`的真bound caller/checker ports，不能由S-B修或省context跑legacy。
- **V**：同subject合法issuance-v4／B/G及其完整checker資料，供registration/release正常整合。
- **唯讀、owner不得猜**：`preflight-new-call.mjs`的selected-prefix receipt路徑；`lib/research-mainline-preflight.mjs`的same-subject v4支援，本包未證完整閉合。
- `lib/strategy-evaluation-loop.mjs`、`lib/production-receipt.mjs`唯讀；S-B可在owned caller包住其同步effects，但須定位全部真targets，不能假定一次wrapper覆全。
- fixture缺件涉及`check-definition-lock.mjs`及其`lib/friday-copy-amendment.mjs`真closure；只在owned test補真依賴，不改外部checker或弱assert。

不能盲塞flags給尚未接profile的child；缺port具名交Root協調，不另造平台。

## 四、正常與雙process必交證據

正常須真Python first／preflight／final及resume、stage→canonical pair、marker／manifest／receipt／registration；release真dry→actual及matching guarded child。V資料未到的完整整合保持pending，不能以WAITING/AUTHORITY_REQUIRED或手寫issuance代成功；可用frozen fixture完成的正常ports仍必證。

各原11groups展actual iteration/phase/catch：A在leaf外barrier，B另一OS process改bound own ref，A下一真spawn/write counter=0；保存PID/start、barrier、actual error/cause、callback及bytes/SHA/inode/missing態。晚phase只要求新增delta0，保此前合法budget/effects，另列stage與own-lock cleanup。

全部靜態修齊後僅由Root在原R1／整合budget具名release；新run首RED仍停。舊source-before不可回填，須新封final-before／executed／after／delivered同版。

**S-B未接受；K2、92、43rows/90groups、same-version fullK2/C14/CI及fullS2/native/formal全部held。**
