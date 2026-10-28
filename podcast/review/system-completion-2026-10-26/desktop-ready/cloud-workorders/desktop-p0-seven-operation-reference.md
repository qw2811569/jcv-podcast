# COMPLETE seven-owner Source reference (historical evidence is data, not commands)


BEGIN_REFERENCE podcast/review/system-completion-2026-10-26/desktop-ready/cloud/desktop-p0-seven-operation-source/owner-authorization.json bytes=992 sha256=7af8c9740eaf59c92ac3e72e6f90d308d5353e0ecf08cd82c71857ea4f18d596
{
  "schema": "podcast-owner-authorized-seven-source-extension/v1",
  "recorded_at_utc": "2026-10-28T04:28:25.481839+00:00",
  "confirmation_time_not_backfilled": true,
  "source": "current conversation request_user_input_async reply",
  "question_item_id": "[\"request_user_input_async\",\"call_4020c2c13bb74ce19966dd1757acba1c\",0]",
  "exact_answer": "授權七檔方案與追加32命令",
  "approved_proposal_path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-workorders/p0-normal-operation-seven-source-proposal-20261028.md",
  "source_owner_count": 7,
  "new_helper_owner_count": 3,
  "new_author_cloud_tasks_max": 1,
  "new_combined_shell_plus_visible_external_child_cap": 32,
  "author_product_exec_cap": 0,
  "original_pi_source_review_max": 1,
  "prior_ticket_98_gt_80_stopped_preserved": true,
  "p0_dev_used": 0,
  "p0_dev_cap": 4,
  "p0_final_used": 0,
  "p0_final_cap": 1,
  "source_accepted": false,
  "native_or_formal_authorized_by_this_reply": false
}

END_REFERENCE

BEGIN_REFERENCE podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/normal-operation-contract-20261028/contract.md bytes=16937 sha256=db4f4877012d74e8eb4837414c81222c74552cc124b41296a67149bf82fdb741
# P0 單一正常 operation 交接契約（Root封定）

狀態：**SEALED_NORMAL_OPERATION_CONTRACT_DIRECTION_ONLY。** Root已折入原Pi一次ADOPT_MODS的四項補約；未授 Source 施工或 GO。原草稿與pins／0exec原件保留，不覆寫。 本文件只封 producer→consumer 與必要 owner，不修改產品／測試，不建立新票。原 `task_e_6ae0ea6c2e8c832384f9fab7bcdf2c4b` 的 Source REJECT／98>80 停票、凍結 T、P0 dev4＋final1 尚全 0 均保留。

依據為[原 Pi 根因／最小順序裁定](../../../../triad/p0-shared-resource-root-diagnosis/report.md)、[Root 停票裁定](../../../../cloud/desktop-p0-shared-resource-source/root-source-disposition.json)及兩份獨審。四份 candidate 原文、四個既有 Git blob、六份權威回執的實核 bytes／SHA 在 [pins.json](pins.json)；下文行號只指該母體，不代表 main 已採用。沒有執行 Source，也沒有把靜態拒項改記為實跑失敗。

## 1. 完整正常線與共同不變量

`W 最早 mint L → 真 permit 一次綁定 → authority／admission → 三 role／IMAP → A／P 共用 → materialize／freeze → intent 合法退休 → guard archive → 子 scope／既有 child 收尾 → 最初 owner 最後退休 L`

L 是 process-local opaque 資源帳，無 pathname、reader callback、approved flag 或可調 cap；它不授予讀寫／authority。真正 authority、mutex permit、held FD／namespace 仍由原 owner 核驗。固定上限沿原 ABI：單檔 32MiB、同 operation distinct content high-water 合計 256MiB、physical files 1024、held directories 256、depth32；不加新資源類型或 Node loader 框架。

最初 owner 建立唯一 operation identity、PID、generation 及 L。真正 permit record 與私有子 scope 必須核同一組 identity，不能只保存 operation/generation 而沒有 consumer。standalone 公開 P read 由 P 建唯一 owner及私有read-operation token；token登記identity、PID、generation、active與root，W具名readonly內部入口逐項核後借同L建立自己的FileScope，仍完整驗writerRef／authority／history。token不能通過checkPermit或取得寫入權。W mutex內兩個P正常call site直接進共用packet-read內部body，nested W沿原真permit與同L。P最後關子scope、撤銷standalone token並退休L；不以scope形狀或裸ledger作憑證。任何支路不得以省略 permit、重建 context 或換 generation 另 mint。

所有 open、whole-byte allocation、業務 read／write 前均先核共享 first poison；原 optional-absence／業務拒絕分類沿舊規則，不把正常 ENOENT 一律升成 critical。真正 critical／resource 錯由捕獲它的 owner 依原 typed 邊界分類一次，登記為同一 L 的 first poison，保原 instance／family／cause。sibling 再進入時重拋同一原物件。poison 後只可做必要純收尾；不能為了 close 清除 poison、重建 intent、回滾未知後態或繼續業務 IO。

## 2. 階段交接表

| 階段／真位置 | Producer 的責任 | Consumer／收尾的必要條件 |
|---|---|---|
| W `withNativeWriterMutex:284`、`FileScope`／`inContext:344` | 第一個 FileScope／root／lock 之前 mint L；所有祖先、lock 及來源 open 前 reserve；held/named identity 核後 commit；permit 只綁一次 | `checkPermit` 除既有 root／mutex 核驗外，核該 operation 的 private L 綁定。lock busy／pre-permit 失敗也由最初 owner 收尾，不另 mint |
| authority：W `352–359` → web-session `452–489` | W 以同 L 持 binding／anchor、同 generation bytes；固定 root／staging metadata 檢查保持原順序 | 改接原 web-session 同檔 pure bytes body，消除 `readRegularIn:191/204/210` 再 open／whole-read；保 WAITING／partial／legacy migration／invalid／BOUND 各狀態，DTO 不是授權 |
| admission：W `655–692` → episode-contract `433–497` | W 以同 L 持 registry／types 的原 bytes、refs、generation | 原 episode-contract 同檔抽 bytes 入口，共用所有 registry/types 驗證與 contract 組裝；不再以 `/proc/self/fd` 交原 `readJson:19–40` 無界重讀；保原 SHA、date/status/marker 規則 |
| 三 role／IMAP：W capture；IMAP `240–334` | W 三 role 原 held／named／absence 雙證沿 L 交 handoff；IMAP 自有 open 各自 reserve／commit | IMAP 只關自己 descriptors；借 W 的 FD 不加入 descriptors。active key／PID／generation／contract 與完整 handoff 比對維持；不能重讀 pathname 當原觀察 |
| IMAP explicit schema：IMAP `9–14` → prepare `13–15` | 固定 16149B schema 的讀取、配置及解析沿同 L；原 SHA pin 必核 | 第一次 `dateLabel` helper require 就會觸發 eager schema read，早於 BindingReadScope；必移除這個 eager explicit IO 接縫，不能只改之後 validPacket caller。一般 module loader 讀碼維持既有 closure |
| A：`snapshotFile:359–389`、`ensureContent:337–357` | 非 own open 前 reserve；一次真 commit 同步本地 physical 記錄；metadata 保 `raw:null`；首次內容 promotion 前核舊 generation | wholeBytes／guard rename 全走同 L charge；真 allocation length 必與已核同 generation size 一致。A 不重購 slot、不讀無關大 WAV、不在 open 失敗留下 reservation |
| P：`prepareNativePhasePacket:217–266`、`readNativePhasePacket:193`、`heldWriterState:134` | 兩個正常內部 packet read 與 nested W 走私有同 operation 入口；public API 形狀不變 | prepare 內 P／W 均借原 L；standalone P 及其 W read 只用 P owner 的一帳。packet inventory 與 source guards 持續至最終正常返回檢查，不能只保 materialize 前 snapshot |
| W own output：`writeOnce:395–426`／`writePreparationBytes:1422–1466` | `O_EXCL` 前 reserve file；真 created identity 後 commit；新增／增長內容及 same-FD readback 在 allocation/read 前 charge | own 不豁免 quota；charge 不可隱性新增未 commit inode。保原 O_EXCL、fsync、namespace before→effect→after 及原 Buffer whole-byte 雙證 |
| freeze／intent：W `1628–1655`、`finishPhase:981–1008`、`notePreparationIntentRetired:1416` | 先完成 SOURCE_FROZEN after-state／packet 雙證，再唯一合法 unlink；由 W 留原 held inode／size／mtime 及完整 retired ns | 已證 own-retired FD 的 nlink0 只在這條原 custody 續讀，不對一般 nlink1 來源放寬、不刷新 baseline。quota只接已commit physical identity與實際allocation length計high-water，不自行要求nlink1、不接退休authority；W固定退休closure核錯FD／generation，保持 absence、same-FD whole bytes、guard archive 與最後 guard |
| 所有正常／錯誤出口：W `323–333/378–393`、A `525–537`、IMAP `188–193`、P `94` | 原 owner 逐一撤銷未 commit reservation、關自有 FD、撤銷 active handles／ambient tokens；必要時沿原 child 協定關 pipe、核 EOF、wait/reap 與清場 | IMAP capture → W FileScope → A 自有FD（原 `closePreparationContext`）及各 P scope 保原收尾順序；借用 FD 不重關。一次 close 失敗仍嘗試其餘收尾。最初 owner 最後 retire L；primary 不被 secondary 蓋掉 |

## 3. 最小私有 API 契約草案

以下是**待核約的行為簽名**，不是新增 export 或已存在實作；由必要 owner 在原檔共用規則，public W 十 API／P 三 API 保持原形。

| 私有行為 | 具名輸入／輸出與拒絕條件 |
|---|---|
| mint／borrow／assert-operation | 只由最初 owner mint。借用須核 opaque handle、owner operation/PID/generation、active 及真 permit 或既有 standalone read custody；caller JSON 或 quota handle 本身不能取得 authority |
| P packet-read internal body／W readonly internal entry | P抽同一同步packet-read body，固定接已驗args、P scope與opaque operation custody。mutex內兩個call site傳真permit；standalone P註冊私有read-token，W核登記identity／PID／generation／active／root後只借同L作完整readonly驗證。註冊／借用／撤銷是具名internal ABI，不新增public caller欄位、不造ambient fallback；token不能通過write checkPermit。 |
| reserve(kind, known-held-custody?) → reservation | 每次真 open 前由將 open 的 owner 呼叫；未知 identity 保守預留新 slot。只有原 owner 已持有並核同 generation 的真 identity 可用內部重用路徑，不用 dev:ino 猜來源；cap 邊界不得因 local countFile 重購同一已 commit slot |
| commit(reservation, held-identity) | 由 open owner 核原 named/held custody 後一次 commit；reservation 必屬同 L／kind／operation。依真 physical identity 去重，不更新來源 baseline；失敗仍關真 FD、撤銷未 commit reservation |
| cancel(reservation) | 由建立 reservation 的 scope 在 open 未成功或 commit 未成立時於 finally 撤銷；poison 狀態仍允許這項純收尾。只取消 speculative token，不退還已 commit file／directory／content high-water |
| charge(committed-identity, original-generation, allocation-length) | 由實際 allocation/read owner 在 effect 前呼叫；owner 先核 held/named 與舊 generation，帳再核已 commit identity、實際配置長度、單檔與剩額。不能用當下較小 size charge 卻以舊大 size 配置。重讀不重購，增長計增量，縮小與 close 不退款，零長度仍有已計身份 |
| record-first-poison(error)／assert-healthy | 所有 A/W/IMAP/P critical producer 都寫同 L；後續 consumer 在 effect 前讀同 L。保第一個真正 typed 物件；不能僅有 `poison:null`／getter 而 producer 仍 `fail(null)` |
| cleanup／retire-owner | cleanup 可帶 poison 操作 reservation／自有 FD；retire 只有最初 owner 可做，且在所有子 scope／既有 child／reservation 收尾之後。即使留下 secondary，也要完成可完成的 retirement；primary 仍為 first poison，無 primary 才沿既有 typed close error 帶第一 secondary 作 cause |

合法 intent 退休的例外證據由 W 原 private preparation record 生產並核驗，quota不接退休例外，且不得自行要求nlink1；只接已commit identity與allocation length。一般scope仍強制來源nlink1。W固定退休讀回closure用原private snapshot／FD／unlink後完整retired ns逐次核custody、nlink0、absence與whole bytes。無可流通退休authority，不新增caller `retired:true`、nlink0 flag或公開參數。失敗取消 reservation 與 source/FD 關閉須 finally 保障；不得依賴會因 poison 先拒的正常 `resourceState()` 才能執行 cleanup。

## 4. 純 bytes 接縫與必要 owner

本輪只**提名七個最小 Source scope**：既有 A／W／P／IMAP，加 `podcast/tools/lib/podcast-web-session.mjs`、`podcast/tools/lib/episode-contract.mjs`、`podcast/tools/prepare-industry-map.mjs`。`packet-v1.schema.json` 只讀且 pin 不變，不因納帳改 schema。這是必要 owner 提案，尚未授權這七檔施工。

三個純 bytes 接縫都只接受同步、已持有的 Buffer／原固定 labels，必核輸入型別及原 closed domain／canonical 規則，不改動輸入、不得以外來完成 DTO 跳過驗證。helper 不核 filesystem generation，也不宣稱 Buffer 自帶 custody；前後同代、same-FD、named/held、pin、L charge 與首次 poison 都由呼叫它的 W／IMAP owner 在 IO 邊界保證。需要 metadata 檢查的 legacy wrapper仍在原位置做，不塞進 pure helper 或以 caller boolean 代證。

1. **web-session 同檔共用原規則。** 先由已核 binding Buffer、既有固定 location 解析／驗 canonical binding，產生內部 DTO；再以同代 anchor Buffer 完成原互綁驗證。legacy wrapper 保原 IO／missing／partial／migration／staging checks，native W 保原 held metadata checks，兩者調同一純驗證 body。DTO 無 reader、budget、approved flag，不能改 fixed root，不自帶 filesystem authority；禁止複製 `bindingDocument`／exactKeys／canonical-byte 規則。
2. **episode-contract 同檔分 IO 與驗證。** bytes 入口接 W 已核 registry/types 兩份 Buffer、原 episodeArg 與原 source path labels；labels 不被打開。legacy `loadEpisodeContract` 讀入後亦呼同 body，共用完整 validateType／validateRegistryEntry、auto resolution、SHA 與組裝；保原 `EpisodeContractError` 及 native critical error 邊界。UTF8解碼與SHA精確沿原readJson語意：以原UTF8 source字串做JSON.parse與createHash.update(source)，不能順手改成raw Buffer SHA而漂移舊receipts；raw custody pins與domain receipt SHA分帳。完成後 DTO exports 不可代替這個入口驗證。
3. **prepare-industry-map 最小 schema 接縫。** 移除module top-level explicit schema讀取／解析／compile，dateLabel不觸發schema初始化。schema-bytes驗證／compile body由原檔共用，native只能接IMAP同L有限讀、核固定pin的Buffer；legacy沿原功能取得schema，native缺Buffer立即拒，無fallback。native每operation仍完成schema custody／charge／pin，不能用先前legacy或另一operation的validator cache跳過；若重用編譯結果，不得混用規則或可變Ajv errors狀態。Ajv規則與業務輸出不改，不擴大成通用module loader。需要明確的內部純bytes入口／延後初始化；僅在 IMAP 後段加 charge 無法補回前面 eager allocation。

## 5. 靜態核約與之後的正常驗收條件

以下是 review matrix，**本輪全部未執行**，不是新增測試結果或 Source 採用。

| 要證明的真正常流程 | 必核 producer→consumer／負件 | 完成證據要求 |
|---|---|---|
| 一條乾淨合法 Wed IMAP preparation → frozen 成功 | 最早 W、authority、admission、schema、三 role、IMAP、A、P 到最後收尾同一 L；無 stub／略過 guard | 先完整 Source／runtime closure 核准，再依原 T／Root dev1 門取得正常原件；局部 typeof／invalid-root 不替代 |
| 已有 SOURCE_FROZEN packet 重用與 standalone P read | P 225／266／193／W nested 134 不重 mint，保 public ABI | 分別可核原 branch／operation trace，不能拿 diagnostic 分支綠代正常支路 |
| intent 唯一合法退休後可正常 archive／return | 原 W held nlink0／retired ns／absence／whole bytes 都通；一般 nlink0／foreign drift 仍拒 | 原 after-state 保留；不重建 intent、不提前 release／fresh baseline，不把清理失敗變成製作成功 |
| 首次 open、own write、metadata→content 與 exact cap 邊界 | 每個真 open 前 reserve；commit 一次；allocate 的確切 length 先 charge；open／identity失敗無殘 reservation | 對照真 call sites 與凍 oracle；不弱化 assertion、不以 source 不同版本拼 suite |
| shared critical 發生後 sibling 停止、cleanup仍完 | first poison 有 producer；sibling 真 IO delta0；未commit取消、已commit不退款；close 保 primary／cause | 原獨立 drift／typed／cleanup assertions仍保；純拒絕 case 不代正常線 |
| held packet inventory與既有 child 完整收尾 | inventory 到最後return檢查不中斷；每個child按原close／EOF／wait-reap；未讀bytes／partial不冒成功 | 具名正常原件，不用 stub、controller exited 或空 diff 代 native 完成 |

## 6. Root／原 Pi補約裁定與停止點

Root採原Pi ADOPT_MODS：七個必要owner與私有交接方向成立；P readonly token／真permit分流、退休證據留W不交quota、schema每operation核pin／charge及cache邊界、episode-contract原UTF8／SHA語意已折入本版。至此只封正常operation交接，不代表完整callee閉包或Source已證，不授Source執行額度。不得由作者自行新增權限或第八owner。原Pi回執為CLI0／bothEOF／原session append verified／0tools；本版由Root據具體補約機械整合，沒有再買Source覆核。

核約不等於重開原停票。若後續要施工，Root 必須先依現有授權範圍作明確 Source／owner／command ledger 裁定；原 98>80、UNKNOWN 舊用量與負件保留，不能把本文件當新80額度。完整 Source／closure 審查後才有原 Root dev1，凍 T 不改、P0 dev4＋final1 仍全0；required4／H2／73native／formal／手機／自然製稿未通過。

文件作者交回後已停：作者0產品／test／runtime改動、0SUT／AST／compile／import／probe／suite、0模型／Cloud／再派工／網路；只讀具名檔與既有Git物件，沒有工作樹副本。Root另以原05a完成1次0工具契約方向覆核（非Source接受）；該模型執行獨立記於原Pi回執，不冒本輪全部0模型。離線MVP的12素材／34引用／14case為獨立已交成果，不代此契約或完整Desktop驗收。

原件：[草稿](report.md)、[原Pi ADOPT_MODS](../../../../triad/p0-normal-operation-contract-20261028/report.md)、[原Pi CLI／session回執](../../../../triad/p0-normal-operation-contract-20261028/completion-receipt.json)。

END_REFERENCE

BEGIN_REFERENCE podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/normal-operation-contract-20261028/root-seal-v2.json bytes=2580 sha256=32d3708dc832840ed446833e88074daf4123fdf3ee4593c4ac1f24dda7260008
{
  "schema": "podcast-p0-normal-operation-contract-root-seal/v1",
  "at_utc": "2026-10-28T02:46:52.047539+00:00",
  "decision": "ADOPT_MODS_FOLDED_SEALED_CONTRACT_DIRECTION_ONLY",
  "draft": {
    "path": "podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/normal-operation-contract-20261028/report.md",
    "sha256": "0998ba9c8b55e7ec5751d6dcc4b0bb57280aa3c35a991073356220dbe0b0731a"
  },
  "sealed_contract": {
    "path": "podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/normal-operation-contract-20261028/contract.md",
    "bytes": 16937,
    "sha256": "db4f4877012d74e8eb4837414c81222c74552cc124b41296a67149bf82fdb741"
  },
  "original_pi": {
    "report_path": "podcast/review/system-completion-2026-10-26/desktop-ready/triad/p0-normal-operation-contract-20261028/report.md",
    "report_sha256": "8f18da84e072df936d502613b8b2ac0368ffb20d1757ec7172a209795ac892d8",
    "exit": 0,
    "bothEOF": true,
    "session_append_verified": true,
    "tool_calls": 0,
    "new_session": false
  },
  "folded_modifications": [
    "P mutex true-permit and standalone registered read-token custody; no public caller option",
    "W retains private retired-intent proof; quota only committed identity/allocation not nlink authority",
    "schema no eager IO/dateLabel initialization; per-operation custody/charge/pin despite validator cache",
    "episode-contract UTF8 source-string JSON.parse and SHA semantics preserved"
  ],
  "seven_source_owners_proposed": true,
  "source_authorized": false,
  "source_accepted": false,
  "new_source_command_budget": 0,
  "previous_source_ticket": "REJECT_SOURCE_AND_COMMAND_CAP_STOPPED_98_GT_80",
  "original_p0_dev_used": 0,
  "original_p0_final_used": 0,
  "T_changed": false,
  "native_or_formal_accepted": false,
  "additional_source_review_bought": 0,
  "revision": 2,
  "prior_seal_preserved": {
    "path": "podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/normal-operation-contract-20261028/root-seal.json",
    "contract_v1_path": "podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/normal-operation-contract-20261028/contract-v1.md",
    "contract_v1_sha256": "ecc54959227129628b3e5aa582ca0e38e7177dd4eb28df721019146767a5bfcb",
    "correction": "Clarify worker0model versus Root1original-Pi-direction-review; no behavioral or Source change"
  },
  "root_direction_review_model_calls_this_turn": 1
}

END_REFERENCE

BEGIN_REFERENCE podcast/review/system-completion-2026-10-26/desktop-ready/triad/p0-normal-operation-contract-20261028/report.md bytes=3027 sha256=8f18da84e072df936d502613b8b2ac0368ffb20d1757ec7172a209795ac892d8
**裁定：ADOPT_MODS。**七個必要owner範圍與正常線方向成立；補入下列私有交接定義後，足以封本次normal-operation契約，**不代表Source接受、施工授權或完整callee閉包已證**。本輪0工具／執行／寫入／派工。

### 1. P→nested W：明分兩種custody

在`podcast-native-phases.mjs`抽同一packet-read內部body，固定接受已驗args、P scope及opaque operation custody；public三API不新增欄位。

- **mutex內：**P兩個正常call site直接進內部body；nested W沿原真permit、同L，不再呼無permit的public入口。
- **standalone：**P最早mint唯一operation／L，建立私有read-operation token；W具名readonly內部入口驗token的登記identity、PID、generation、active及root，借同L建立自己的FileScope，仍完整驗writerRef／authority／history。
- token只能共享readonly operation，**不能通過`checkPermit`、取得寫入權或冒mutex持有**。P最後關子scope、撤銷token並退休L。禁止以scope物件形狀或裸ledger作憑證。

跨module接線須明列為具名internal ABI，不算新增public caller選項；其註冊／借用／撤銷不能由caller JSON完成。沿用同步body，不另造ambient fallback。

### 2. retired intent：證據留W，不交quota裁權

最小方案是不把「退休例外」傳入ledger。

W原private preparation record保存原snapshot、FD及unlink後完整retired ns；只有固定退休讀回closure可用它，逐次核原custody、nlink0、absence與whole bytes。一般來源仍由原scope強制regular／nlink1。

ledger只接**已commit physical identity與實際allocation length**計high-water，不自行要求nlink1，也不接受`retired:true`。如此不需新增可流通退休authority；錯FD／錯generation由W在charge前拒絕，原baseline不刷新。

### 3. schema：延後初始化成立，補cache邊界

`prepare-industry-map.mjs`移除top-level explicit schema讀取／解析／compile；`dateLabel`不觸發schema初始化。

同檔共用schema-bytes驗證／compile body：
- legacy wrapper依原規則取得bytes；
- native只能吃IMAP同L有限讀、核固定pin的Buffer，缺bytes立即拒，無fallback。
- native每operation仍須完成該schema custody／charge／pin；不能以先前legacy或其他operation的validator cache跳過。可重用編譯結果，但不得混用規則或可變Ajv errors狀態。

一般Node loader不納新框架。

### 4. 另兩pure-bytes接縫

`podcast-web-session.mjs`兩階段原規則抽取及metadata順序成立；DTO不得替代固定root／staging檢查。

`episode-contract.mjs`共用原registry／types驗證成立；**UTF8解碼與SHA須保持原`readJson`語意**，不要順手改成另一種raw-byte摘要而漂移既有receipts。labels只呈現、不開檔。

以上補約不新增P1或額度。98>80停票不可重開；Root另裁後續command治理，本文件不給新80。仍須完整Source／closure接受後才到原dev1；凍T及dev4＋final1全0保留。
END_REFERENCE

BEGIN_REFERENCE podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/normal-operation-contract-20261028/pins.json bytes=5259 sha256=988324d964d004b989cb0fba10c71647ad858abd117b32208104dd2ccaa563b3
{
  "schema": "podcast-p0-normal-operation-contract-pins/v1",
  "at_utc": "2026-10-28T02:37:10.115940+00:00",
  "scope": "READONLY_CONTRACT_DRAFT_ONLY_NO_SOURCE_AUTHORIZATION",
  "source_input": "8f38f2cd690e8cffc854cde3cb9836df0f95dd5a",
  "candidate_tree": "e03c0d4ceb4e5cdd50ddc11d404310b8a4d63b45",
  "sources": [
    {
      "role": "unadopted_candidate",
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud/desktop-p0-shared-resource-source/native/podcast/tools/lib/podcast-native-writer.mjs",
      "logical_path": "podcast/tools/lib/podcast-native-writer.mjs",
      "bytes": 114805,
      "sha256": "a1399681a43fdd617aa6499c82de7fb1521de8d6283fd7547864d6525c97f6ff"
    },
    {
      "role": "unadopted_candidate",
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud/desktop-p0-shared-resource-source/native/podcast/tools/lib/podcast-native-phases.mjs",
      "logical_path": "podcast/tools/lib/podcast-native-phases.mjs",
      "bytes": 22456,
      "sha256": "c324784ae404b9166d12036891a73f523c14b9589020e348241112ef0e76c53d"
    },
    {
      "role": "unadopted_candidate",
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud/desktop-p0-shared-resource-source/native/podcast/tools/lib/industry-map-binding.mjs",
      "logical_path": "podcast/tools/lib/industry-map-binding.mjs",
      "bytes": 26231,
      "sha256": "6d56d85c14a8849dda0de83b41907e13d95fd2704eb7102c0c854df1b478bfc2"
    },
    {
      "role": "unadopted_candidate",
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud/desktop-p0-shared-resource-source/native/podcast/tools/lib/podcast-native-read-context.mjs",
      "logical_path": "podcast/tools/lib/podcast-native-read-context.mjs",
      "bytes": 49272,
      "sha256": "c53ff7b200263567aa3564522797bf21f87e208ab659e2b993ed948da6683a95"
    },
    {
      "role": "existing_input_git_blob",
      "logical_path": "podcast/tools/lib/podcast-web-session.mjs",
      "blob": "e393604c27f28803d410658c07ff2c7bd0fd305c",
      "bytes": 81241,
      "sha256": "24ce301aa18e06041ebb9b55f04f7f06d0d71d25a3df3758f8d755384bea356f"
    },
    {
      "role": "existing_input_git_blob",
      "logical_path": "podcast/tools/lib/episode-contract.mjs",
      "blob": "2f28aeb40d84afc0e21656084ae1beecb16395f7",
      "bytes": 20552,
      "sha256": "56c22150b9e2e84c0895f588716e06c8d90769f859929fbc95769cc4f459a7c4"
    },
    {
      "role": "existing_input_git_blob",
      "logical_path": "podcast/tools/prepare-industry-map.mjs",
      "blob": "70f8323ac33c4bd11435661a97badc2486613ef2",
      "bytes": 19869,
      "sha256": "2dfe3c5ea71378f4402f28d9da9255d6fbf7ec32be61fd2220ac636cff25754c"
    },
    {
      "role": "existing_input_git_blob",
      "logical_path": "podcast/tools/schema/packet-v1.schema.json",
      "blob": "ddcf23a41b3d5441bc6467ab937602b50f6e9403",
      "bytes": 16149,
      "sha256": "d15c36781bd3e0e18808134844599945e1342690779e371753ae7db127f8eaac"
    }
  ],
  "authorities": [
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/triad/p0-shared-resource-root-diagnosis/report.md",
      "bytes": 3112,
      "sha256": "95b08eec643dd72f40dd11210e4bb06c1c3fb1b2f7704846321e45f6978d7ded"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud/desktop-p0-shared-resource-source/root-source-disposition.json",
      "bytes": 3190,
      "sha256": "49aad4bafcb07135698a0f5d76adbdd9d171f499662d9d8dc398fd2cd1180a3d"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/shared-resource-independent-a/report.md",
      "bytes": 8572,
      "sha256": "c87bad03423c97a8e423846682b9de44e5779fbf009cb61f6b170c3cbb783868"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/shared-resource-independent-wp-imap/report.md",
      "bytes": 7751,
      "sha256": "3e582395a8d48453d3076a5a50baf2c372f4ef2306a7ea396da76c8c898b80d6"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/shared-resource-normal-seam-map/report.md",
      "bytes": 3683,
      "sha256": "69b1ce940c4ee71f9f68a264668d46edea28d6ce9fda70371106dd026a481867"
    },
    {
      "path": "podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/shared-resource-normal-seam-map/pins.json",
      "bytes": 2420,
      "sha256": "a902a0364fa6ec15e9f43b6a3f30b9ff6e2011867ac2e2cd8ee863c627a6ec39"
    }
  ],
  "protected_before": {
    "head": "61be6aef29358dc57aba4f2d418f32c22cb59350",
    "index_path": "/home/chenkuichen/app/jcv-podcast/.git/index",
    "index_sha256": "fb75e69dea5c745b887f6261739c857223b626d1d379c7d5c71d9798aa764aa5"
  },
  "graph_boundary": {
    "project": "jcv-podcast-temp-review",
    "generation": "2026-10-07T03:37:38Z",
    "source_coverage": "excluded or not_tracked; parent coverage checked; exact text/Git-blob fallback used",
    "absence_claim": false
  },
  "source_authorization": false,
  "source_accepted": false,
  "go_allowed": false
}

END_REFERENCE

BEGIN_REFERENCE podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/read-context-a/abi-v1.json bytes=9099 sha256=437abcf1f55a7e84b8b5416463697d0513a334e9a2a7828915cc11cb7b61d13a
{
  "schema": "podcast-private-native-read-context-abi/v1",
  "status": "FROZEN_INTERFACE_SOURCE_ONLY_HELD_UNTESTED",
  "scope": "private draft only; no public caller input or authority; research bound replay=false resume=false",
  "imports": {
    "facade": "default fs from './podcast-native-read-fs.mjs' in lib; '../lib/podcast-native-read-fs.mjs' is not used by tools: tools use './lib/podcast-native-read-fs.mjs'",
    "context": "named exports from lib/podcast-native-read-context.mjs",
    "facadeInternalDispatch": "nativeReadFsCall(method,args): private facade dispatch only, no handle mint or public reader callback"
  },
  "exports": {
    "createNativeReadContext": "({podcastDir,episodeArg,assertFresh,ownedFiles,ownedDirectories,namespaces})->opaque frozen null-prototype handle. W/P internal mint only. W passes existing creatingFiles, scope.createdDirs, namespaces Map references; P uses private empty Maps. Root and code-relative podcast root both anchored and mutable data verified. Initial recording-completed.json absence is seeded.",
    "enterNativeReadContext": "(handle,{podcastDir,episodeArg,phase:'research'})->opaque restore token; exact root/episode/PID/live generation; strict LIFO; same-context nesting only. Entry calls original synchronous business body in try/finally, rejects thenable body results before leave. No async work may be spawned in fixed body.",
    "leaveNativeReadContext": "(token)->undefined; strict token/PID/context/entry-generation/LIFO; restores ambient only, never closes or releases observed resources. Preserve primary by try/catch/finally cleanup in fixed entry.",
    "hasNativeReadContext": "()->boolean; current synchronous ambient selection only; used only for same original in-process market checker core",
    "assertNativeReadContext": "(handle)->undefined; original assertFresh and all held paths/files/absence/inventory checked; own reentrancy suppresses only its recursive context check, not outer W guard/source checks; poison rethrows first branded object",
    "releaseNativeReadContext": "(handle)->undefined; rejects active ambient scope; closes only context-owned FDs, retires all leases, never disk cleanup; W borrows own FDs without double-close; release failure cannot replace caller primary",
    "nativeReadSourceSnapshot": "(handle,relative)->private W-compatible held snapshot {fd,raw,stat,ns,dir,parent,name,ref}; relative beneath podcastDir. Reuses same descriptor/whole bytes first observed through facade, no pathname read-then-adopt. W must not add FD to scope.resources or close it.",
    "isNativeReadContextError": "(error)->boolean via module-private WeakSet. Native unsafe IO/options/capacity/freshness errors and original assertFresh errors are branded and poison the context. Every business catch rethrows same object before conversion, false, missing, or result accumulation. Initial observed ENOENT is ordinary missing and recorded absence; later disappear/replacement is branded."
  },
  "facade": {
    "outsideContext": "every method call delegates original node:fs dynamically; no node:fs/global/process monkey patch",
    "nativeSupported": ["existsSync", "lstatSync", "statSync", "realpathSync", "realpathSync.native", "readdirSync", "readFileSync", "openSync", "readSync", "fstatSync", "closeSync"],
    "path": "absolute/relative string, Buffer, or file URL with no NUL; lexical containment in pinned podcast root or pinned code podcast root; exact held ancestors permitted for metadata only; symlink/FIFO/nonregular/nlink!=1 typed fail before content read; no live fallback",
    "statOptions": "undefined or {bigint:boolean,throwIfNoEntry:boolean}; stats retain isFile/isDirectory/isSymbolicLink methods; throwIfNoEntry:false returns undefined only for recorded initial absence",
    "realpathOptions": "undefined, encoding string, or {encoding}; returns pinned lexical path string or Buffer for encoding:'buffer'; native alias identical safe semantics",
    "readdirOptions": "undefined, encoding string, or {encoding,withFileTypes:boolean}; no recursive enumeration; returns whole held names or Dirent-compatible objects with name,parentPath,path and type predicate methods; encoding:'buffer' supported",
    "readFileOptions": "undefined, encoding string/null, or {encoding,flag}; flag only read-only r/rs or equivalent nonmutating numeric read flags. Path reads return whole snapshot; FD reads consume lease offset to EOF. Buffer raw or Buffer encoding semantics; caller receives byte copy",
    "openOptions": "path, flags r/rs or numeric O_RDONLY with O_NOFOLLOW/O_NONBLOCK/O_CLOEXEC/O_SYNC; optional mode accepted only numeric (read-only and unused); no mutation flags or directory FD opens",
    "fdLease": "unique monotonic virtual negative integer per open, never OS FD and never reused; scoped to original context/PID. close retires lease only; no underlying held FD close. fstat binds same snapshot. readSync supports Buffer/TypedArray/DataView positional form and {buffer,offset,length,position} or buffer+options; explicit numeric/bigint position does not advance offset; null/undefined position advances independent lease offset; readFileSync(fd) consumes remaining offset. Invalid/closed/foreign lease typed fail before IO. All reads copy bytes from held snapshot after before/after generation checks; held FD offset stays untouched",
    "unsupported": "any other function, async IO, promises, write/mutation method, path/options variant: typed native error before actual IO; constants and immutable values delegated"
  },
  "observations": {
    "secureRead": "directory-by-directory held ancestor lookup via /proc/self/fd; O_NOFOLLOW|O_NONBLOCK; regular nlink1; safe finite size; explicit-position complete bytes plus EOF; bigint dev/ino/mode/uid/gid/nlink/size/mtimeNs/ctimeNs full generation and named/held identity before and after; paths and all held resources rechecked on each operation and outer assert",
    "absence": "remember first absent component and held ancestor generation; later appearance accepted only exact W scope.createdDirs identity and W creatingFiles same FD/inode own O_EXCL facts. Pending own writes may pass freshness while same inode is held but cannot be read until own.snapshot verified. No isOwn boolean, pathname latest bytes, or same-SHA adoption",
    "inventory": "each actual readdir retains complete names plus full generation and every entry type; before/after check, retained until release. W-owned directory mutations calibrated only against W namespaces exact generation/names from real own operation. Directory generation changes without such exact fact are critical",
    "capacity": "private safety caps only, actual legal-domain compatibility HELD for Root: file 32MiB; distinct dev/ino first-read whole bytes total256MiB; 1024 distinct regular dev/ino; 256 all held directories including ancestors/enumerated directories; depth32 from belonging fixed root. Both roots/discovery/runtime/policy/schema/packet-source share counters, same physical file not recounted, each path observation retained, nlink1 checked before dedup. Exceed typed capacity, no truncate/fallback"
  },
  "wiring": {
    "builder": "B buildNativeCoworkBrief({context,podcastDir,episodeArg,phase:'research'}) enters same handle and dispatches original buildCoworkBrief; original export receives no new reader input",
    "checker": "C checkNativeCoworkBrief({context,podcastDir,episodeArg,phase:'research'}) enters same handle and dispatches original checkCoworkBrief; expected build uses original builder under same ambient handle",
    "W": "mint before first builder discovery; reuse for required inputs, materialize second build, checker/expected, packet acceptance, SOURCE_FROZEN, own intent retirement and guard release; leave entry ambient each time; release last at transaction success or failure without disk cleanup; preserve original branded primary",
    "P": "readonly no-source diagnosis under existing writer mutex only; own empty Maps; finally release; initial ordinary missing can produce original WAITING_SOURCE; branded errors never become WAITING_SOURCE"
  },
  "nonexecutedExamples": {
    "normal": "W creates context, builder readFileSync(source,'utf8') captures held whole bytes, leave retains FD; W nativeReadSourceSnapshot returns same fd/bytes; W O_EXCL output with validated own maps calibrates prior absence; second builder/checker/expected use same context; every assert passes only if exact retained observations and own facts match; release at end",
    "negative": "After original source captured, foreign swaps path to same-byte inode/FIFO/symlink or adds a name to enumerated directory. Next read/outer assert throws one branded critical object and poisons context; B/C catch rethrow same object; later reads cannot succeed; no FIFO content open without NONBLOCK, no WAITING_SOURCE, no release-time disk cleanup. These are descriptions only, no execution."
  },
  "execution": {"nodeSut":0,"pythonSut":0,"ast":0,"syntax":0,"compile":0,"import":0,"probe":0,"suite":0,"cloud":0,"ci":0,"model":0,"devUsed":0,"finalUsed":0}
}

END_REFERENCE

BEGIN_REFERENCE podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/read-context-a/abi-v1-locator-addendum.json bytes=2476 sha256=f38090672499796f08403296ac1a1c81c1684f1e0a9edf118af5d6833a7ab9a9
{
  "schema": "podcast-private-native-read-context-locator-addendum/v1",
  "baseAbiSha256": "437abcf1f55a7e84b8b5416463697d0513a334e9a2a7828915cc11cb7b61d13a",
  "reason": "Root Source review: unrelated legal fixture creation above fixed roots must not poison a transaction whose roots and observed data are unchanged.",
  "exactSemanticDelta": {
    "pureLocator": "Directory strictly above every fixed podcast root and not directly observed through facade metadata/enumeration/absence is an addressing ancestor. Keep FD, named/held isDirectory, original dev/ino/mode/uid/gid, exact readlink path, current named/held nlink>=1 and matching. Do not compare its unrelated children mtimeNs/ctimeNs/size/nlink against old values; safe directory open also uses identity for this role.",
    "dataDirectories": "Fixed roots themselves, all within-root held directories, all nearest absence parents, all actual inventories and any directly observed ancestor metadata remain full nanosecond generation. Complete enumerated names remain retained. Only W validated own operation previous-chain calibrates an already observed data directory. No late replacement of a data baseline.",
    "firstDirectObservation": "If a former pure locator is first directly requested for stat/realpath/exists metadata, establish its initial data generation under unchanged original inode/path/permissions. This is a first data observation, never a refresh of an existing data baseline. Subsequent changes are critical. Above-root readdir/open/readFile are unsupported before target IO.",
    "unchanged": "Opaque handles, exports, fixed entry ABI, caps and all-held-directory counting, bytes/FD lease/poison/catch/error identity, own facts, release and all execution gates remain unchanged. Original abi-v1.json is retained byte exact."
  },
  "nonexecutedExamples": {
    "legalParallel": "Create /tmp/unrelated-fixture while pinned /tmp/product/podcast and every observed file/within-root directory remain unchanged: the pure /tmp locator must retain identity and permit the transaction; no probe executed.",
    "negative": "Replace the pinned podcast root/observed within-root directory, add a name to an enumerated directory, change an absence parent, or alter ancestor inode/path/permissions: still branded critical and poison; no probe executed."
  },
  "execution": {"sut":0,"ast":0,"syntax":0,"import":0,"probe":0,"suite":0,"devUsed":0,"finalUsed":0},
  "status": "SOURCE_ONLY_HELD_UNTESTED"
}

END_REFERENCE

BEGIN_REFERENCE podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/read-context-corrections/typed-error-addendum.json bytes=3946 sha256=99a9b122e411e6162e6fa8e2cdc9e3979cd73afe9e730f55af57aaad34740093
{
  "schema": "podcast-private-native-read-context-typed-error-addendum/v1",
  "status": "FROZEN_INTERFACE_SOURCE_ONLY_HELD_UNTESTED_UNADOPTED",
  "baseAbi": {
    "path": "metadata/read-context-a/abi-v1.json",
    "sha256": "437abcf1f55a7e84b8b5416463697d0513a334e9a2a7828915cc11cb7b61d13a",
    "retainedByteExact": true
  },
  "locatorAddendumSha256": "f38090672499796f08403296ac1a1c81c1684f1e0a9edf118af5d6833a7ab9a9",
  "ownership": {
    "newProductOwnerNumber": 44,
    "module": "podcast/tools/lib/podcast-native-errors.mjs",
    "content": "Only the original NativeWriterError and NativePhaseError class definitions, moved byte-for-byte from W and P; no IO, clock, W/P import, callback or factory.",
    "imports": "W imports and re-exports NativeWriterError; P imports and re-exports NativePhaseError; context imports both directly from the same pure module, without a context-to-W/P cycle.",
    "publicSurface": "Original W ten and P three public exports remain the same names. Public constructor identity is the same shared constructor used by context; original class name, code, critical:true and complete cause behavior are unchanged."
  },
  "firstBoundary": {
    "fail": "Context first fail constructs a real NativeWriterError using an existing Writer-family code and a detail beginning with the original NATIVE_READ_* reason, then brands that object and stores first poison.",
    "ownershipCode": "NATIVE_WRITER_OWNERSHIP_UNKNOWN for NATIVE_READ_SOURCE_DRIFT, NATIVE_READ_SOURCE_UNSAFE and NATIVE_READ_RECORDING_MARKER_PRESENT; unbranded raw IO exceptions also become this typed family with original thrown value as cause and NATIVE_READ_IO_FAILED detail.",
    "preparationCode": "NATIVE_WRITER_PREPARATION_INVALID for context arguments/lifetime/LIFO, unsupported paths/options/IO, capacity, invalid leases and pending own-write contract violations; original NATIVE_READ_* reason remains in detail.",
    "identity": "An existing actual NativeWriterError, actual NativePhaseError or already WeakSet-branded object remains the same object. In particular the original Writer guard SourceCritical instance is not wrapped. No code string or caller-set critical flag substitutes for instanceof.",
    "cause": "A new wrapper retains the complete original error or thrown value as cause. A fail with an explicit cause passes it unchanged to the original constructor. All existing business catches continue rethrowing the identical branded object.",
    "firstPoison": "After first poison, all subsequent context rejection uses that first instance. Initial recorded ENOENT remains the existing ordinary missing observation."
  },
  "bufferPath": {
    "accepted": "Buffer paths must roundtrip through UTF-8 decoding and UTF-8 encoding with identical bytes before target IO.",
    "rejected": "A lossy UTF-8 Buffer is first-boundary NativeWriterError NATIVE_WRITER_PREPARATION_INVALID with NATIVE_READ_PATH_UNSUPPORTED detail; it must never become a different U+FFFD pathname."
  },
  "unchanged": "No facade/B/C/Q/M/IMAP/T edits; no new caller input, context export, authority, error flag, callback, gate relaxation or early context release. Original ABI and negative receipts remain intact.",
  "nonexecutedExamples": {
    "normal": "A Writer guard throws an actual NativeWriterError instance. Context brands and poisons with that same instance; B/C/P/W catches rethrow it unchanged. No example is executed.",
    "negative": "A first unsafe FIFO observation fails as real NativeWriterError NATIVE_WRITER_OWNERSHIP_UNKNOWN. A raw OS error is its typed primary cause. A lossy Buffer path is typed preparation-invalid before target IO. No example is executed."
  },
  "execution": {"nodeSut":0,"pythonSut":0,"ast":0,"syntax":0,"compile":0,"import":0,"probe":0,"suite":0,"network":0,"model":0,"cloud":0,"ci":0,"delegation":0,"devUsed":0,"finalUsed":0},
  "projectionOrSealAllowed": false,
  "rootAndOriginalPiReviewRequired": true
}

END_REFERENCE

BEGIN_REFERENCE podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/shared-resource-independent-a/report.md bytes=8572 sha256=c87bad03423c97a8e423846682b9de44e5779fbf009cb61f6b170c3cbb783868
# A/shared-resource 獨立靜態覆核：REJECT_SOURCE_SEAM

範圍：A 全文與 W/P/IMAP 的 quota producer→consumer、permit 綁定及收尾 API。非四 owner 全域覆核，非原 Pi 簽字，非 suite/native/合法域接受。維持 HELD／UNADOPTED／UNTESTED／noGO。

已讀 Root `cloud-workorders/desktop-p0-shared-resource-source.md` 與原 Pi `triad/p0-shared-resource-direction/report.md`。Source 位於 `desktop-ready/cloud/desktop-p0-shared-resource-source/native/podcast/tools/lib/`。以下行號均為本次 candidate，未採舊 draft 行號。

## 實核 pins

| Source | bytes | SHA256 |
|---|---:|---|
| podcast-native-read-context.mjs | 49272 | c53ff7b200263567aa3564522797bf21f87e208ab659e2b993ed948da6683a95 |
| podcast-native-writer.mjs | 114805 | a1399681a43fdd617aa6499c82de7fb1521de8d6283fd7547864d6525c97f6ff |
| podcast-native-phases.mjs | 22456 | c324784ae404b9166d12036891a73f523c14b9589020e348241112ef0e76c53d |
| industry-map-binding.mjs | 26231 | 6d56d85c14a8849dda0de83b41907e13d95fd2704eb7102c0c854df1b478bfc2 |

tree `e03c0d4ceb4e5cdd50ddc11d404310b8a4d63b45` 為 Root 提供的 candidate identity；本覆核實核上述四檔 bytes/SHA，不冒稱另行驗證完整 Git tree 或 delivery metadata。codebase-memory coverage 四檔均 not_tracked；本結論依具名 Source read/rg。

## P1-A1：shared first poison 沒有 producer，callee 可繼續使用同帳

**位置：**A 24–70、73–95；W 271–281/364–368；P 41–54；IMAP 165–186。

RESOURCE_LEDGERS state 有 poison 欄位，resourceState 34 會讀取；但 reserve/commit/cancel/charge/release 所有資源失敗都呼 `fail(null, ...)`，沒有將錯誤寫入該 ledger state。A `poison(state,error)` 的 state 是 A read context，而非共用帳。W/P/IMAP guards 也沒有檢查同帳 first poison 的 API。

**可達後果：**在仍有效的同一 W permit callback 中捕獲子 scope 的容量錯後，下一個較小讀取仍可 reserve/charge；A 已 poisoned 時 sibling W/IMAP/P 也未因共用帳自動停止。錯誤本身確實先建立真 NativeWriterError/PREPARATION_INVALID 並 brand，但持續 first-poison 契約未成立。

**最小 owner：A + W/P/IMAP guard 接口。**資源契約錯須 poison 真正 ledger；A/子 scope 的 critical 亦須沿同帳保原 instance/cause。後續 guard、reserve、commit、charge 在 IO 前重拋該同一原物件。退休/純 cleanup 另容許帶 poison 完成，不可為了能收尾清掉 poison。

## P1-A2：own 新檔未預留，charge 可直接突破 physical-file cap

**位置：**A chargeNativeResourceContent 60–65；W writeOnce 395–426，尤其 400/411；W writePreparationBytes 1422–1466，尤其 1436/1455。

兩個真 O_EXCL own-file open 都沒有 reserve/commit。readHeldFile 隨後呼 charge；A 65 對未出現在 files Map 的新 dev:ino 直接 set，僅查 file bytes/total bytes，完全沒有 files.size 上限。

**可達後果：**帳內已登記 1024 physical files 時，上述 own 新檔仍先被打開；其小內容讀回可把 Map 增為 1025，不必觸發容量拒絕。不是只有 metadata bookkeeping 不精確，而是已封的 open/file bound 沒有約束真 own 路徑。

**最小 owner：W + A ledger API。**具名 own open 前 reserve，真 created/held identity 核後 commit；charge 不得藉未登記 inode 隱性購買新 file slot。保原 O_EXCL/own before→effect→after 事實；不可把 own 當豁免，也不可用 inode 去重刷新來源 baseline。

## P1-A3：P 同一 writer operation 的 packet read 支路重新 mint quota

**位置：**P prepareNativePhasePacket 217–225/264–266；P readNativePhasePacket 193–209；P heldWriterState 134；W inContext 344–348。

prepare 218 取得真 permit 的 ledger，pending/diagnostic scope 有共享；但 225 與 266 在同一 live permit callback 內呼 public readNativePhasePacket。該函式 194 無條件 `new ReadScope()`，另 mint phase-read ledger；heldWriterState 134 又無 permit 呼 W readNativeWriter，W 346 另 mint writer-read ledger。

**可達後果：**同一外層 operation 有仍持有資源/已用額度，內部 packet/W read 卻從新帳起算。各 scope 即使個別小於 256MiB，也不構成同 operation 的 distinct-byte/physical 資源總界線。

**最小 owner：P/W 私有交接。**public 三 API 形狀不變；將內部 packet read 抽為接受真既有私有 permit/ledger 的具名實作，外層 standalone 才 mint，prepare 兩個內部 call 必沿 218 的帳，內部 W state read 亦沿該 permit。不能增加 public caller budget 參數或自行換帳。

## 其他精確未滿足項，不升格為已接受新 bytes

1. **A 375–381/320–324 重複購 slot。**snapshotFile preopen reserve/commit 後，countFile 因 local physical 尚未標記再次 reserve/commit；剛 commit 第 1024 個 physical file 時會第二次 reserve 而誤拒。一次真 commit 應同步登記 local physical；不能減少 cap 或假設永遠碰不到邊界。
2. **A 339–352 promotion 的讀前 ns 仍缺。**342 新取 before 後，350 allocation/read 以前沒有核 before 對原 ns；352 才讀後拒絕。原 FD/舊 ns 仍保，未見錯誤新 bytes 被回傳，但工單要求的 allocation/read 前門沒有補。
3. **A 24–35 operation/generation 只是儲存。**opaque WeakMap/PID/active 與 reservation.record.state 身份確有保護；operation 與 Symbol generation 沒有 consumer 驗證。W 315–316 在 action 318 前一次把 ledger 寫入真 PERMITS，未見後續改綁，且原 permit ownership 仍核。不能把純 quota handle 當 pathname/寫入授權；跨 operation 配錯 genuine handle 的拒絕契約仍未實作。
4. **A 375–376 open 失敗留下 reservation。**此處沒有對 fs.openSync 失敗 cancel；A 525–535 關 FD 後，standalone ledger release 67–70 遇 outstanding reservation 只 fail，不 retire。共享 owner 最終 release 也會遇該剩餘 reservation。這與「子 scope 不退款」不同：未 open 成功的 speculative reservation 應由其 caller 正確撤銷；已 commit counter/high-water 不可退款。最終 owner 必須能完成退休並保 primary。
5. **IMAP whole 的 allocation 引數與 charge 事實不同。**109–112 以 fd 當下 stat 計額，卻用呼叫者保存的 size 配置；read 133 傳的是 file.stat.size。若原大檔在 checkFile 後縮小，charge 可以核過小 current size，然後仍按舊大 size 配置，讀後拒 drift 不能補回配置前門。這是 ledger API 與 allocation consumer 的精確接縫；需同核 allocation length/舊 generation，不以 current fstat 的小 size 代證舊 size 配置已受限。本條只核這個接縫，未擴大覆核全部 IMAP。

## 可窄採的靜態改進

- W 290 在最早 FileScope/root/lock 前 mint，同 ledger 經真 permit 315 交 W inContext 346，再交 IMAP 1286 與 A 1512；不是等 builder 之後才有預算。
- A ledger 無 IO、path、reader callback、approved flag 或 adjustable limits；真正 authority/permit/held identity 仍由原 owner 負責。
- A 308–317 每次 wholeBytes allocation 前 charge，guard rename 213 也走此處，上一輪 rename 漏 content 帳已補。
- A metadata wrapper raw:null/ref:path 保留；W own.snapshot 仍 Buffer；whole getter 545、readSync 617、readFile 683/690 都先 promotion。大 WAV 的純 metadata 不因此讀全文。
- guard rename 保 W 原 owner bytes 與同 FD 全文/EOF 雙證，A raw 為 Buffer 仍比原 bytes，null 僅驗 metadata custody；只搬 path/maps，不更新舊 ns/stat；lease offset 獨立。
- charge 以 dev:ino high-water 增量計，縮小不退款，空檔有 Map entry，verify 重讀不重購額；但須連同 P1-A2 的未 commit key 問題修正。
- A/P/IMAP 子 scope 的 ownsResourceLedger=false 時不主動 retire；W mutex 323–333 原則上在準備期/scope/FD 收尾後才 retire。pending reservation 與 first-poison 收尾仍有上述缺口。

## 0exec 與停止點

本作者僅執行 Source/工單/原 Pi 原件的文字讀取、rg、wc、sha256sum、coverage metadata 查詢與本報告寫入；沒有載入/解析/執行 repository Source。Source/SUT、AST、syntax、compile、import、probe、tests、模型、Cloud、再派工均 0；未修改任何 Source、T、ref、index 或看板。僅本目錄 report 與 0exec ledger 為新輸出。

這是靜態拒項與精確接縫證據，不是實跑失敗收據。固定 caps 仍不證合法 EP≥63 Wed IMAP 域成功；Root/原 Pi 完整 Source/closure 與原 suite 門全部保留。

END_REFERENCE

BEGIN_REFERENCE podcast/review/system-completion-2026-10-26/desktop-ready/local-products/desktop-p0-normal-product/metadata/shared-resource-independent-wp-imap/report.md bytes=7751 sha256=3e582395a8d48453d3076a5a50baf2c372f4ef2306a7ea396da76c8c898b80d6
# shared-resource W/P/IMAP 獨立 Source 覆核

結論：**REJECT，3 個具名 P1**。其中 SR-WP-01 會在無 foreign mutation 的正常 freeze／完整 recovery 收尾，合法退休 intent 後立即拒絕；其餘為真正常呼叫鏈的共享帳缺口。另列 own-write open 前預留缺口，未以未驗證的第 1025 檔成功路徑追加 P1。這是 Source 推導，沒有產品執行；SourceInput `8f38f2cd690e8cffc854cde3cb9836df0f95dd5a` 與 Cloud 候選仍 **HELD／UNTESTED／UNADOPTED**，不授 projection／seal／SourceReady／GO。舊負件不覆寫。

## SR-WP-01：合法退休 intent 的 nlink=0 被 quota 拒絕

位置：新 W `readHeldFile:75–77`、`unlinkChecked:447–455`、`freshPreparation:1220–1224`、`notePreparationIntentRetired:1416–1420`；新 A `chargeNativeResourceContent:60–65`。

**乾淨正常觸發**：prepare/materialize 完成，freeze 的完整 SOURCE_FROZEN after-state 已核；finishPhase 對原 intent 做唯一合法 unlink。W:453 unlink 後，:454 先以原 inode／size／mtime 等核 own retirement，明確要求 held intent nlink=0，保存其新完整 ns。隨後 :455 正常 ctx.guard → freshPreparation。:1220–1222 的退休證據通過，:1224 仍讀取同一 held FD 比對原 whole bytes。

新 readHeldFile 在 allocation 前無條件把該 FD 的 fstat 交 charge；A:62 要求 nlink=1，因而拒絕這個已證明合法的 nlink=0 FD，拋真正 Writer `NATIVE_WRITER_PREPARATION_INVALID`／`NATIVE_READ_CAPACITY regular file <=32MiB`。不需大檔、競態、非法輸入或超額。正常線在 guard archive 前就被阻斷；實體 SOURCE_FROZEN／intent 已退休的後態必須保留，不可 rollback 或重建 intent。

**修正界線**：quota 只應計原同 physical file high-water／有限讀取；保留 W 對該唯一 own-retired FD 的原 identity／retired ns／whole-byte 證據。不能對一般來源放寬 nlink1，也不能為躲過失敗提早關 context、略過 guard 或重新採 baseline。

## SR-WP-02：authority 實際 callee 仍繞過 fixed ledger

位置：新 W `inContext:352–359`；原 input 的 `podcast-web-session.mjs:452–489`／`readRegularIn:160–222`（具名 Git blob／SHA 見 pins）。

每次正常 W inContext 直接呼 resolveLineageAuthority。真 callee 在 :466／486 另呼 readRegularIn 讀 binding／anchor；後者 :191／204 直接 open 祖先與 file，:210 仍 fs.readFileSync(fd)，沒有 reserve、charge、32MiB 或共享剩額限制。W 先做自己的 bounded binding／anchor read，不會把 callee 改成同一 held FD，也不能保證後一次 pathname lookup 還是同 inode／size。真 helper 這一段每次正常流程都執行；若兩次觀察間檔案變大／替換，helper 可在 W 最後 unchanged 拒絕之前先做無界 allocation。不能以事後 identity 拒絕代證 allocation 前界線。

resolveFixedAuthorityRoot 的 gitRead 輸出有自己的 64KiB 上限，這不是本項所指的無界內容讀；問題是 resolveLineageAuthority → readRegularIn 的真 node:fs 路徑。P public reader 內的 heldWriterState 又呼 W.readNativeWriter，同樣進此 callee。

**修正界線**：先由 Root／原 Pi 封真 callee 的接縫與必要 owner／ABI，不擅加第五 owner；不能只看 W 直接 read 有 cap 就宣告首次讀閉包完成。

## SR-WP-03：P 的正常 packet reader 另開帳，nested W 再另開帳

位置：新 P `readNativePhasePacket:193–202`、`heldWriterState:134`、`prepareNativePhasePacket:217–225／266`；W `inContext:344–347`。

prepare 已取得真 permit 與其 resourceLedger，pending／diagnostic scopes 確實共享；但正常 materialize 後 :266 與既有 SOURCE_FROZEN 重用 :225 仍直接呼 public readNativePhasePacket。該函式 :194 無條件 new ReadScope()，mint 新 phase-read ledger。它的 heldWriterState 再以 undefined permit 呼 W.readNativeWriter，W 又 mint writer-read ledger。standalone public packet reader 也因此至少拆成 P 與 nested W 兩個帳。

這不是未知 caller 或偽造 budget 參數；是既有正常 prepare／recovery／重用與 public standalone reader 的真鏈。各局部讀有界，不等於同一 operation 的 distinct files／bytes／poison／最後 owner 同帳。P 新增的 permit 傳遞只修了 diagnostic 分支，沒有修 public packet reader 與其兩個正常內部 call site。

**修正界線**：保原 public caller ABI，用真 operation 的私有接線讓內部 packet read 與 nested W 沿同帳；standalone 只能有一個最後 owner，子 scope 不另 mint／退休父帳。

## 另列待整合：W 自有新檔沒有自己的 open 前 reservation

位置：新 W `writeOnce:395–411`、`writePreparationBytes:1434–1455`；A `reserveNativeResource:37–45`／`chargeNativeResourceContent:60–65`。

正常 journal／guard owner／packet materialize 都走這兩個 O_EXCL writer。它們在 W:400／1436 直接 fs.openSync，沒有先 reserve file slot；到同 FD readback 才 charge。charge 只核單檔 bytes／總 bytes，直接 state.files.set 新 dev:ino，沒有 files.size cap，也不要求已 commit 的 reservation。

這兩個正常 writer 本身沒有工單要求的 reservation→identity→commit；不能把真 own write 當成 quota 例外。其他 guard 可能因重新 reserve 已有檔案而更早拒絕，因此本報不宣稱已證明第 1025 個自有新檔能成功完成，也不據此另加一個 P1。後續 Source 修正仍須核這兩個入口在 open 前保守 reserve、held identity 後 commit，並保原 namespace／same-FD readback，不靠無關 guard 或退款／換帳代替。

## 已核但不外推接受的部分

- W 最早 FileScope 前 mint、private permit record 一次存同 ledger；W 子 FileScope／三 role pin／IMAP capture／A mint 直接傳同 handle 的方向成立。IMAP native capture 的新 BindingReadScope 仍保原 held/named generation、whole EOF、active scope/handoff 與三 role 雙證；W 借來的 handoff FD 沒加入 IMAP descriptors，子 scope owns=false 不退休父帳。legacy resolver／業務輸出沒有列在這次具名 delta 變更 body；本報不代整個 legacy 執行驗收。
- P 直接 ReadScope read 已在 reserve／identity commit／charge 後才有限 positional allocation＋EOF；close 仍嘗試剩餘 FD、保原 primary，無 primary 才以真正 NativePhaseError 包首次 secondary 作 cause。這不能代證 SR-WP-03 的全鏈同帳。
- recovered packet 持續 callback W:1531 與 freeze callback :1636 保留；own guard rename before→effect→minimal after→parent/self receipts→full guard／owner whole bytes 與完整 ns 的原鏈未被刪除。但 SR-WP-01 使正常 intent 退休後到不了完整成功返回。
- A ledger 定義有 poison:null／resourceState 檢查，resource failures 卻 fail(null)，未見把首錯寫回該 resource state；此交叉疑點已報 Root，留給 A core 獨審整合，不以本 W/P/IMAP 報再簽全帳 first-poison 成立。

## 證據／執行界線

先讀具名工單與原 Pi direction；讀四份真 native Source 的本任務接線及 four-owner diff，另直接從既有 input Git object 讀 authority callee，沒有新副本。whole native.diff 160847B／SHA90fee09b…5bf 實核，四份 Source SHA／bytes 實核；未把 delivery 自述當成 closure 證據。

Node/Python SUT、AST、syntax、compile、import、probe、suite、網路、模型工具、Cloud、CI、再派工全 0；只有強制 shared-context 環境 metadata check 1 次，PASS revision106。只寫本目錄 report／pins／0exec；不改 Source、tests、frozen T、ref、index、看板或額度。原 dev4＋unique final1 本 reviewer 仍全 0，舊 REJECT 保留。此票交回即停。

END_REFERENCE

BEGIN_WHOLE_SOURCE podcast/tools/lib/podcast-native-writer.mjs bytes=114805 sha256=a1399681a43fdd617aa6499c82de7fb1521de8d6283fd7547864d6525c97f6ff
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual as equal } from 'node:util'
import { NativeWriterError } from './podcast-native-errors.mjs'
export { NativeWriterError } from './podcast-native-errors.mjs'
import { hasExactKeys, parseNativeJson } from './podcast-native-json.mjs'
import { loadEpisodeContract } from './episode-contract.mjs'
import { buildNativeCoworkBrief, writeCoworkBrief } from '../build-cowork-brief.mjs'
import { checkNativeCoworkBrief } from '../check-cowork-brief.mjs'
import {
  createNativeReadContext, assertNativeReadContext, releaseNativeReadContext,
  nativeReadSourceSnapshot, isNativeReadContextError,
  createNativeResourceLedger, releaseNativeResourceLedger, reserveNativeResource,
  commitNativeResource, cancelNativeResource, chargeNativeResourceContent,
} from './podcast-native-read-context.mjs'
import { freezeResearchSources } from './podcast-source-freeze.mjs'
import { boundMethodRolesFor } from './bound-method-roles.mjs'
import {
  captureNativeIndustryMapBinding, assertNativeIndustryMapSnapshot,
  handoffNativeIndustryMapPreparation, releaseNativeIndustryMapSnapshot,
} from './industry-map-binding.mjs'
import { validateNativeResearchPacket } from './podcast-native-research-packet.mjs'
import {
  AUTHORITY_ANCHOR_FILE, AUTHORITY_BINDING_FILE,
  normalSubject, resolveFixedAuthorityRoot, resolveLineageAuthority, resolveStagingRoot,
} from './podcast-web-session.mjs'

const REQUEST_KEYS = ['schema', 'request_id', 'episode', 'air_date', 'slot_type', 'mode']
const REF_KEYS = ['schema', 'owner_id', 'request_id', 'request_sha256', 'authority_binding_id', 'subject_id']
const FILE_KEYS = ['path', 'bytes', 'sha256']
const CANCEL_KEYS = ['schema', 'reason']
const INTENT_KEYS = ['schema', 'operation', 'writer_ref', 'request', 'observed_at', 'previous_record_ref', 'cancel']
const RECORD_KEYS = ['schema', 'request_ref', 'writer_ref', 'state', 'sequence', 'event_ref', 'cancel', 'observed_at']
const EVENT_KEYS = ['schema', 'owner_id', 'request_sha256', 'sequence', 'previous_ref', 'state', 'observed_at', 'transition']
const ACTIVE_KEYS = ['schema', 'owner_id', 'request_id', 'record_ref']
const RECORD_V4_KEYS = [...RECORD_KEYS, 'previous_record_ref', 'phase_ref', 'packet_ref', 'grant_packet_ref', 'provider_ref']
const INTENT_V4_KEYS = ['schema', 'operation', 'writer_ref', 'request', 'observed_at', 'previous_record_ref', 'preparation', 'phase_ref', 'packet_ref', 'provider_ref', 'cancel']
const V4_STATES = ['SOURCE_FROZEN', 'GRANTED', 'STARTED', 'CANCELLED']
const SHA = /^[a-f0-9]{64}$/u
const REQUEST_ID = /^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u
const FILE_IDENTITY = ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeMs', 'ctimeMs', 'nlink']
const PERMITS = new WeakMap()
const PREPARATIONS = new WeakMap()
let generation = 0

const fail = (code, detail = '', cause) => { throw new NativeWriterError(code, detail, cause) }
const unknown = (detail = '', cause) => fail('NATIVE_WRITER_OWNERSHIP_UNKNOWN', detail, cause)
const critical = (error, code) => error instanceof NativeWriterError || isNativeReadContextError(error)
  ? error : new NativeWriterError(code, error?.message ?? String(error), error)
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
const digest = value => sha(Buffer.from(JSON.stringify(canonical(value)), 'utf8'))
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8')
function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child)
    Object.freeze(value)
  }
  return value
}
const copy = value => freeze(structuredClone(value))
const timestamp = () => new Date().toISOString()
const fdPath = fd => `/proc/self/fd/${fd}`
const childPath = (dir, name) => `${fdPath(dir.fd)}/${name}`
const sameIdentity = (a, b) => FILE_IDENTITY.every(key => a[key] === b[key])
const regular = stat => stat.isFile() && stat.nlink === 1

function closeFd(fd, primary) {
  try { fs.closeSync(fd) }
  catch (error) { if (!primary) throw critical(error, 'NATIVE_WRITER_CLOSE_FAILED') }
}
function readHeldFile(fd, size, resourceLedger) {
  if (resourceLedger) chargeNativeResourceContent(resourceLedger, fs.fstatSync(fd, { bigint: true }))
  const raw = Buffer.alloc(size)
  let offset = 0
  while (offset < size) {
    const count = fs.readSync(fd, raw, offset, size - offset, offset)
    if (count === 0) unknown('write readback incomplete')
    offset += count
  }
  if (fs.readSync(fd, Buffer.alloc(1), 0, 1, size) !== 0) unknown('write readback size')
  return raw
}

// Use data properties only: getters, symbols and hidden own keys cannot disappear
// during cloning and thereby turn an invalid wire object into a valid one.
function fields(value, required, allowed, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(code)
  const keys = Reflect.ownKeys(value)
  if (keys.some(key => typeof key !== 'string' || !allowed.includes(key)) ||
      required.some(key => !keys.includes(key))) fail(code)
  const entries = keys.map(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) fail(code)
    return [key, descriptor.value]
  })
  return Object.fromEntries(entries)
}
function ownWire(value, keys, validate, code) {
  const result = fields(value, keys, keys, code)
  validate(result, code)
  return freeze(result)
}
function options(value, required, allowed, code) {
  return fields(value, required, allowed, code)
}
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}
function validTimestamp(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString() === value
}
function validateRequest(value, code = 'NATIVE_WRITER_REQUEST_INVALID') {
  if (!hasExactKeys(value, REQUEST_KEYS) || value.schema !== 'podcast-native-writer-request/v1' ||
      typeof value.request_id !== 'string' || !REQUEST_ID.test(value.request_id) ||
      !Number.isSafeInteger(value.episode) || value.episode <= 0 || !validDate(value.air_date) ||
      !['wed', 'fri'].includes(value.slot_type) || !['normal', 'future-prepare'].includes(value.mode)) fail(code)
}
function validateRef(value, code = 'NATIVE_WRITER_REF_INVALID') {
  if (!hasExactKeys(value, REF_KEYS) || value.schema !== 'podcast-native-writer-ref/v1' ||
      typeof value.request_id !== 'string' || !REQUEST_ID.test(value.request_id) ||
      ['owner_id', 'request_sha256', 'authority_binding_id', 'subject_id'].some(key =>
        typeof value[key] !== 'string' || !SHA.test(value[key]))) fail(code)
}
function validateCancel(value, code = 'NATIVE_WRITER_CANCEL_INVALID') {
  if (!hasExactKeys(value, CANCEL_KEYS) || value.schema !== 'podcast-native-writer-cancel/v1' ||
      typeof value.reason !== 'string' || !value.reason.trim() || [...value.reason].length > 500) fail(code)
}
function validateFileRef(value) {
  if (!hasExactKeys(value, FILE_KEYS) || typeof value.path !== 'string' ||
      !path.isAbsolute(value.path) || path.resolve(value.path) !== value.path || value.path.includes('\0') ||
      !Number.isSafeInteger(value.bytes) || value.bytes <= 0 || typeof value.sha256 !== 'string' || !SHA.test(value.sha256)) unknown('file ref')
}
function parse(snapshot) {
  try { return parseNativeJson(snapshot.raw, { code: 'NATIVE_WRITER_JSON_INVALID' }) }
  catch (error) { throw critical(error, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN') }
}
function refMatches(value, snapshot) {
  validateFileRef(value)
  if (!equal(value, snapshot.ref)) unknown('derived file ref')
}
function assertRoot(input) {
  if (typeof input !== 'string' || !path.isAbsolute(input) || path.resolve(input) !== input ||
      input.includes('\0') || path.basename(input) !== 'podcast') fail('NATIVE_WRITER_PODCAST_ROOT_INVALID')
  return input
}
function platform() {
  if (process.platform !== 'linux' || ['O_NOFOLLOW', 'O_DIRECTORY', 'O_NONBLOCK'].some(key =>
    typeof fs.constants[key] !== 'number')) fail('NATIVE_WRITER_PLATFORM_UNSUPPORTED')
}

// Node has no openat binding. Linux's own descriptor namespace gives the same
// anchored parent lookup; every application ancestor remains open and verified.
// Absolute names are used only in refs and readback identity checks.
class FileScope {
  constructor(resourceLedger) { platform(); this.resourceLedger = resourceLedger; this.dirs = new Map(); this.resources = []; this.createdDirs = new Map() }
  verifyDir(dir) {
    const held = fs.fstatSync(dir.fd)
    const named = fs.lstatSync(dir.parent ? childPath(dir.parent, dir.name) : '/')
    if (!held.isDirectory() || !named.isDirectory() || held.nlink < 1 ||
        held.dev !== dir.dev || held.ino !== dir.ino || named.dev !== dir.dev || named.ino !== dir.ino ||
        fs.readlinkSync(fdPath(dir.fd)) !== dir.path) unknown('directory identity')
  }
  verify() { for (const dir of this.dirs.values()) this.verifyDir(dir) }
  dir(absolute, { create = false, guard = () => {} } = {}) {
    if (typeof absolute !== 'string' || !path.isAbsolute(absolute) || path.resolve(absolute) !== absolute || absolute.includes('\0')) unknown('directory path')
    if (this.dirs.has(absolute)) {
      this.verify()
      return this.dirs.get(absolute)
    }
    const parent = absolute === '/' ? null : this.dir(path.dirname(absolute), { create, guard })
    const name = absolute === '/' ? '' : path.basename(absolute)
    const file = parent ? childPath(parent, name) : '/'
    let named, created = false
    try { named = fs.lstatSync(file) }
    catch (error) {
      if (error.code !== 'ENOENT' || !create) throw error
      guard(); this.verify()
      if (this.preparation) trackPreparationNamespace(this.preparation, parent)
      // Never adopt an EEXIST race while creating a journal ancestor.
      fs.mkdirSync(file, { mode: 0o700 })
      const own = fs.lstatSync(file)
      if (!own.isDirectory() || own.isSymbolicLink()) unknown('created directory identity')
      this.createdDirs.set(absolute, { dev: own.dev, ino: own.ino, mode: own.mode, uid: own.uid, gid: own.gid })
      if (this.preparation) advancePreparationNamespace(this.preparation, parent, name, true, own)
      created = true
      guard(); this.verify()
      fs.fsyncSync(parent.fd)
      named = fs.lstatSync(file)
    }
    if (named.isSymbolicLink() || !named.isDirectory() || named.nlink < 1) unknown('directory alias')
    let fd, primary, reservation = reserveNativeResource(this.resourceLedger, 'directory')
    try {
      fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      const stat = fs.fstatSync(fd), after = fs.lstatSync(file)
      if (!stat.isDirectory() || stat.dev !== named.dev || stat.ino !== named.ino ||
          after.dev !== stat.dev || after.ino !== stat.ino || !after.isDirectory() ||
          fs.readlinkSync(fdPath(fd)) !== absolute) unknown('directory drift')
      const dir = { fd, path: absolute, name, parent, dev: stat.dev, ino: stat.ino }
      commitNativeResource(this.resourceLedger, reservation, stat); reservation = null
      this.resources.push(fd); this.dirs.set(absolute, dir); fd = undefined
      if (created) { guard(); this.verify(); fs.fsyncSync(dir.fd); this.verifyDir(dir) }
      return dir
    } catch (error) { primary = error; throw error }
    finally { if (reservation) cancelNativeResource(this.resourceLedger, reservation); if (fd !== undefined) closeFd(fd, primary) }
  }
  optionalDir(absolute) {
    try { return this.dir(absolute) }
    catch (error) { if (error.code === 'ENOENT') return null; throw error }
  }
  exists(dir, name) {
    this.verify()
    try { fs.lstatSync(childPath(dir, name)); return true }
    catch (error) { if (error.code === 'ENOENT') return false; throw error }
  }
  list(dir) {
    this.verify()
    const entries = fs.readdirSync(fdPath(dir.fd)).sort()
    this.verify()
    return entries
  }
  read(dir, name, { optional = false, keep = false } = {}) {
    this.verify()
    const file = childPath(dir, name), absolute = path.join(dir.path, name)
    let named
    try { named = fs.lstatSync(file) }
    catch (error) { if (optional && error.code === 'ENOENT') return null; throw error }
    if (!regular(named)) unknown('non-regular or aliased file')
    let fd, primary, reservation = reserveNativeResource(this.resourceLedger, 'file')
    try {
      // A FIFO substitution between lstat and open cannot block the process.
      fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
      const before = fs.fstatSync(fd)
      if (!regular(before) || !sameIdentity(named, before) || fs.readlinkSync(fdPath(fd)) !== absolute) unknown('file identity')
      commitNativeResource(this.resourceLedger, reservation, before); reservation = null
      chargeNativeResourceContent(this.resourceLedger, before)
      const raw = readHeldFile(fd, before.size, this.resourceLedger), after = fs.fstatSync(fd), current = fs.lstatSync(file)
      if (!regular(after) || !regular(current) || !sameIdentity(before, after) ||
          !sameIdentity(after, current) || raw.length !== after.size || raw.length === 0) unknown('file drift')
      this.verify()
      const snapshot = { dir, name, stat: after, ns: fullIdentity(fs.fstatSync(fd, { bigint: true })), raw, ref: freeze({ path: absolute, bytes: raw.length, sha256: sha(raw) }) }
      if (keep) { snapshot.fd = fd; this.resources.push(fd); fd = undefined }
      return snapshot
    } catch (error) { primary = error; throw error }
    finally { if (reservation) cancelNativeResource(this.resourceLedger, reservation); if (fd !== undefined) closeFd(fd, primary) }
  }
  unchanged(snapshot) {
    this.verify()
    const stat = fs.lstatSync(childPath(snapshot.dir, snapshot.name))
    if (!regular(stat) || !sameIdentity(snapshot.stat, stat)) unknown('file changed')
    if (snapshot.fd !== undefined && !sameIdentity(snapshot.stat, fs.fstatSync(snapshot.fd))) unknown('held file changed')
    if (snapshot.ns && (snapshot.ns !== fullIdentity(fs.lstatSync(childPath(snapshot.dir, snapshot.name), { bigint: true })) || snapshot.fd !== undefined && snapshot.ns !== fullIdentity(fs.fstatSync(snapshot.fd, { bigint: true })))) unknown('file generation changed')
  }
  close(primary) {
    let cleanup
    for (const fd of this.resources.reverse()) {
      try { fs.closeSync(fd) } catch (error) { cleanup ??= error }
    }
    this.resources.length = 0; this.dirs.clear(); this.createdDirs.clear()
    if (!primary && cleanup) throw critical(cleanup, 'NATIVE_WRITER_CLOSE_FAILED')
  }
}

function checkPermit(root, permit) {
  const held = permit !== null && typeof permit === 'object' ? PERMITS.get(permit) : null
  if (!held || !held.active || held.root !== root || held.pid !== process.pid ||
      !Number.isSafeInteger(held.generation) || held.generation <= 0) fail('NATIVE_WRITER_MUTEX_PERMIT_INVALID')
  try {
    held.scope.verify()
    const stat = fs.fstatSync(held.fd), named = fs.lstatSync(childPath(held.dir, 'worker.lock'))
    if (!regular(stat) || !regular(named) || stat.dev !== held.dev || stat.ino !== held.ino ||
        named.dev !== held.dev || named.ino !== held.ino || fs.readlinkSync(fdPath(held.fd)) !== held.lock) fail('NATIVE_WRITER_MUTEX_PERMIT_INVALID')
  } catch (error) { throw critical(error, 'NATIVE_WRITER_MUTEX_PERMIT_INVALID') }
  return held
}

export async function withNativeWriterMutex(input, action) {
  let scope, fd, primary, held, permit, resourceLedger
  try {
    const { podcastDir } = options(input, ['podcastDir'], ['podcastDir'], 'NATIVE_WRITER_PODCAST_ROOT_INVALID')
    const root = assertRoot(podcastDir)
    if (typeof action !== 'function') fail('NATIVE_WRITER_MUTEX_ACTION_INVALID')
    resourceLedger = createNativeResourceLedger(Object.freeze({ kind: 'writer-mutex' }))
    scope = new FileScope(resourceLedger); scope.dir(root)
    const dir = scope.dir(path.join(root, 'data', 'author-jobs'), { create: true })
    const lock = path.join(dir.path, 'worker.lock'), namedPath = childPath(dir, 'worker.lock')
    let before
    try { before = fs.lstatSync(namedPath) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
    if (before && !regular(before)) fail('NATIVE_WRITER_MUTEX_INVALID')
    scope.verify()
    const lockReservation = reserveNativeResource(resourceLedger, 'file')
    try { fd = fs.openSync(namedPath, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600) }
    catch (error) { cancelNativeResource(resourceLedger, lockReservation); throw error }
    const stat = fs.fstatSync(fd), named = fs.lstatSync(namedPath)
    if (!regular(stat) || !regular(named) || stat.dev !== named.dev || stat.ino !== named.ino ||
        before && (before.dev !== stat.dev || before.ino !== stat.ino) || fs.readlinkSync(fdPath(fd)) !== lock) fail('NATIVE_WRITER_MUTEX_INVALID')
    commitNativeResource(resourceLedger, lockReservation, stat)
    const child = spawnSync('/usr/bin/flock', ['-n', '-E', '75', '3'], {
      stdio: ['ignore', 'ignore', 'pipe', fd], encoding: 'utf8', timeout: 5000,
      killSignal: 'SIGKILL', maxBuffer: 65536,
    })
    if (child.error) throw critical(child.error, 'NATIVE_WRITER_MUTEX_FAILED')
    if (child.status === 75) return freeze({ status: 'AUTHOR_WORKER_BUSY' })
    if (child.status !== 0) fail('NATIVE_WRITER_MUTEX_FAILED', child.stderr || String(child.status))
    if (!Number.isSafeInteger(generation + 1)) fail('NATIVE_WRITER_MUTEX_FAILED', 'generation exhausted')
    permit = Object.freeze({})
    held = { root, fd, dir, lock, scope, resourceLedger, dev: stat.dev, ino: stat.ino, pid: process.pid, generation: ++generation, active: true, handles: new Set() }
    PERMITS.set(permit, held)
    checkPermit(root, permit)
    return await action(permit)
  } catch (error) { primary = critical(error, 'NATIVE_WRITER_MUTEX_FAILED'); throw primary }
  finally {
    let preparationCleanup
    if (held) {
      for (const handle of held.handles) {
        const preparation = PREPARATIONS.get(handle)
        if (preparation) { preparation.active = false; try { closePreparationContext(preparation.ctx, primary) } catch (error) { preparationCleanup ??= error } }
        PREPARATIONS.delete(handle)
      }
      held.handles.clear(); held.active = false; PERMITS.delete(permit)
    }
    let cleanup = preparationCleanup
    if (fd !== undefined) { try { fs.closeSync(fd) } catch (error) { cleanup = error } }
    try { scope?.close(primary || cleanup) } catch (error) { cleanup ??= error }
    if (resourceLedger) { try { releaseNativeResourceLedger(resourceLedger) } catch (error) { cleanup ??= error } }
    if (!primary && cleanup) throw critical(cleanup, 'NATIVE_WRITER_CLOSE_FAILED')
  }
}

function withPermit(root, permit, action) {
  if (permit === undefined) return withNativeWriterMutex({ podcastDir: root }, action)
  checkPermit(root, permit)
  return action(permit)
}

function inContext(root, permit, action) {
  const heldPermit = permit === undefined ? null : checkPermit(root, permit)
  const resourceLedger = heldPermit?.resourceLedger ?? createNativeResourceLedger(Object.freeze({ kind: 'writer-read' }))
  const ownsResourceLedger = heldPermit === null
  const scope = new FileScope(resourceLedger); let retained = false
  let primary
  try {
    const rootDir = scope.dir(root)
    const location = resolveFixedAuthorityRoot({ podcastDir: root })
    const binding = scope.read(rootDir, AUTHORITY_BINDING_FILE, { optional: true, keep: true })
    if (!binding) fail('NATIVE_WRITER_AUTHORITY_WAITING')
    parse(binding)
    const authorityDir = scope.dir(location.authority_root)
    const anchor = scope.read(authorityDir, AUTHORITY_ANCHOR_FILE, { keep: true })
    parse(anchor)
    const authority = resolveLineageAuthority({ podcastDir: root })
    scope.unchanged(binding); scope.unchanged(anchor)
    if (authority.status !== 'AUTHORITY_BOUND' || authority.root !== location.authority_root ||
        typeof authority.binding_id !== 'string' || !SHA.test(authority.binding_id)) fail('NATIVE_WRITER_AUTHORITY_WAITING', authority.status)
    const ctx = { root, rootDir, scope, authority, authorityDir, base: path.join(authority.root, 'native-writer'), permit, checks: [], retain: () => { retained = true } }
    ctx.guard = () => {
      if (permit !== undefined) checkPermit(root, permit)
      scope.unchanged(binding); scope.unchanged(anchor)
      for (const check of ctx.checks) check()
      if (ctx.readContext) assertNativeReadContext(ctx.readContext)
    }
    ctx.guard()
    return action(ctx)
  } catch (error) { primary = critical(error, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'); throw primary }
  finally { if (!retained) { closePreparationContext({ scope, preparationEntry: scope.preparation }, primary); if (ownsResourceLedger) releaseNativeResourceLedger(resourceLedger) } }
}

export function nativeWriterResourceLedger(permit) { return checkPermit(PERMITS.get(permit)?.root, permit).resourceLedger }

function closePreparationContext(ctx, primary) {
  let cleanup
  const entry = ctx.preparationEntry ?? ctx.scope.preparation, capture = entry?.industryMapCapture
  const readContext = entry?.readContext ?? ctx.readContext
  if (capture?.active) {
    capture.active = false
    try { releaseNativeIndustryMapSnapshot({ snapshotHandle: capture.snapshot_handle }) } catch (error) { cleanup = error }
  }
  try { ctx.scope.close(primary || cleanup) } catch (error) { cleanup ??= error }
  if (readContext) {
    if (entry) entry.readContext = null
    ctx.readContext = null
    try { releaseNativeReadContext(readContext) } catch (error) { cleanup ??= error }
  }
  if (!primary && cleanup) throw critical(cleanup, 'NATIVE_WRITER_CLOSE_FAILED')
}

function writeOnce(ctx, dir, name, value, { keep = false } = {}) {
  const body = jsonBytes(value), file = childPath(dir, name)
  let fd, primary
  try {
    ctx.guard()
    fd = fs.openSync(file, fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600)
    const created = fs.fstatSync(fd)
    if (!regular(created) || fs.readlinkSync(fdPath(fd)) !== path.join(dir.path, name)) unknown('new file identity')
    ctx.guard(); fs.writeFileSync(fd, body)
    ctx.guard(); fs.fsyncSync(fd)
    ctx.guard(); fs.fsyncSync(dir.fd)
    const written = fs.fstatSync(fd)
    if (!regular(written) || written.dev !== created.dev || written.ino !== created.ino ||
        written.mode !== created.mode || written.size !== body.length) unknown('write drift')
    const generation = keep ? fullIdentity(fs.fstatSync(fd, { bigint: true })) : null
    ctx.guard()
    const raw = readHeldFile(fd, written.size, ctx.scope.resourceLedger)
    const after = fs.fstatSync(fd), named = fs.lstatSync(file)
    if (!raw.equals(body) || !regular(after) || !regular(named) ||
        !sameIdentity(written, after) || !sameIdentity(after, named)) unknown('write readback')
    if (keep && (generation !== fullIdentity(fs.fstatSync(fd, { bigint: true })) ||
        generation !== fullIdentity(fs.lstatSync(file, { bigint: true })))) unknown('created file generation')
    ctx.guard()
    const snapshot = { dir, name, stat: after, raw,
      ref: freeze({ path: path.join(dir.path, name), bytes: raw.length, sha256: sha(raw) }) }
    if (keep) {
      snapshot.fd = fd; snapshot.ns = generation; ctx.scope.unchanged(snapshot)
      ctx.scope.resources.push(fd); fd = undefined
    }
    return snapshot
  } catch (error) { primary = critical(error, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN'); throw primary }
  finally { if (fd !== undefined) closeFd(fd, primary) }
}
function syncExisting(ctx, snapshot) {
  let current, primary
  try {
    ctx.guard(); ctx.scope.unchanged(snapshot)
    current = ctx.scope.read(snapshot.dir, snapshot.name, { keep: true })
    if (!equal(snapshot.ref, current.ref) || !sameIdentity(snapshot.stat, current.stat)) unknown('durability readback')
    ctx.guard(); fs.fsyncSync(current.fd)
    ctx.guard(); fs.fsyncSync(snapshot.dir.fd)
    const after = ctx.scope.read(snapshot.dir, snapshot.name)
    if (!after.raw.equals(snapshot.raw) || !sameIdentity(snapshot.stat, after.stat)) unknown('durability drift')
  } catch (error) { primary = error; throw error }
  finally {
    if (current?.fd !== undefined) {
      const index = ctx.scope.resources.indexOf(current.fd)
      if (index >= 0) ctx.scope.resources.splice(index, 1)
      closeFd(current.fd, primary)
    }
  }
}
function unlinkChecked(ctx, snapshot, beforeUnlink, preparationEntry = null) {
  if (preparationEntry && preparationEntry.intent.snapshot !== snapshot) unknown('preparation retirement target')
  ctx.guard(); beforeUnlink()
  const current = ctx.scope.read(snapshot.dir, snapshot.name)
  if (!sameIdentity(snapshot.stat, current.stat) || !snapshot.raw.equals(current.raw)) unknown('unlink target drift')
  ctx.guard(); beforeUnlink()
  fs.unlinkSync(childPath(snapshot.dir, snapshot.name))
  if (preparationEntry) notePreparationIntentRetired(preparationEntry)
  ctx.guard(); fs.fsyncSync(snapshot.dir.fd)
  if (ctx.scope.exists(snapshot.dir, snapshot.name)) unknown('unlink readback')
}

function exactNames(actual, expected) {
  if (!equal(actual, [...expected].sort())) unknown('journal inventory')
}
function journal(ctx) {
  const baseDir = ctx.scope.optionalDir(ctx.base)
  if (!baseDir) return null
  const names = ctx.scope.list(baseDir)
  if (names.some(name => !['requests', 'active.json', 'intent.json'].includes(name))) unknown('namespace contents')
  return baseDir
}
const sequenceName = sequence => `${String(sequence).padStart(8, '0')}.json`
function ownerDirs(ctx, requestId, create = false) {
  if (typeof requestId !== 'string' || !REQUEST_ID.test(requestId)) unknown('request directory')
  const flags = { create, guard: ctx.guard }
  const requests = ctx.scope.dir(path.join(ctx.base, 'requests'), flags)
  const owner = ctx.scope.dir(path.join(requests.path, requestId), flags)
  const events = ctx.scope.dir(path.join(owner.path, 'events'), flags)
  const records = ctx.scope.dir(path.join(owner.path, 'records'), flags)
  return { requests, owner, events, records }
}
function boundRef(ctx, writerRef, request) {
  validateRef(writerRef, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  const subject = normalSubject({ episode: `ep${request.episode}`, airDate: request.air_date, slotType: request.slot_type })
  if (writerRef.request_id !== request.request_id || writerRef.request_sha256 !== digest(request) ||
      writerRef.authority_binding_id !== ctx.authority.binding_id || writerRef.subject_id !== subject.id) unknown('request / authority / subject binding')
}

// Load every immutable record and event belonging to this request, deriving each
// path from its role. No mutable active pointer selects a historical record.
function loadHistory(ctx, requestId, expectedRef) {
  const dirs = ownerDirs(ctx, requestId)
  exactNames(ctx.scope.list(dirs.owner), ['request.json', 'events', 'records'])
  const recordNames = ctx.scope.list(dirs.records), eventNames = ctx.scope.list(dirs.events)
  if (recordNames.length < 1 || recordNames.length > 5) unknown('record count')
  const expectedNames = Array.from({ length: recordNames.length }, (_, index) => sequenceName(index + 1))
  exactNames(recordNames, expectedNames); exactNames(eventNames, expectedNames)
  const requestSnapshot = ctx.scope.read(dirs.owner, 'request.json'), request = parse(requestSnapshot)
  validateRequest(request, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  if (request.request_id !== requestId) unknown('request directory identity')
  let writerRef
  const records = [], events = []
  for (let sequence = 1; sequence <= recordNames.length; sequence++) {
    const recordSnapshot = ctx.scope.read(dirs.records, sequenceName(sequence)), record = parse(recordSnapshot)
    const eventSnapshot = ctx.scope.read(dirs.events, sequenceName(sequence)), event = parse(eventSnapshot)
    const v3 = record.schema === 'podcast-native-writer-record/v3'
    const state = sequence === 1 ? 'PREPARING' : record.state
    if (!(v3 ? hasExactKeys(record, RECORD_KEYS) : hasExactKeys(record, RECORD_V4_KEYS)) ||
        v3 !== (sequence <= 2 && state === (sequence === 1 ? 'PREPARING' : 'CANCELLED')) ||
        !v3 && (record.schema !== 'podcast-native-writer-record/v4' || !V4_STATES.includes(state)) || record.sequence !== sequence || !validTimestamp(record.observed_at)) unknown('record schema')
    boundRef(ctx, record.writer_ref, request)
    if (!writerRef) writerRef = record.writer_ref
    else if (!equal(writerRef, record.writer_ref)) unknown('writer chain')
    refMatches(record.request_ref, requestSnapshot); refMatches(record.event_ref, eventSnapshot)
    if (!hasExactKeys(event, EVENT_KEYS) || event.schema !== (v3 ? 'podcast-native-writer-event/v3' : 'podcast-native-writer-event/v4') ||
        event.owner_id !== writerRef.owner_id || event.request_sha256 !== writerRef.request_sha256 ||
        event.sequence !== sequence || event.state !== state || event.observed_at !== record.observed_at) unknown('event schema / record binding')
    if (sequence === 1) {
      if (record.cancel !== null || event.previous_ref !== null ||
          !hasExactKeys(event.transition, ['request_ref']) || !equal(event.transition.request_ref, requestSnapshot.ref)) unknown('preparing transition')
    } else if (v3) {
      validateCancel(record.cancel, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
      if (!hasExactKeys(event.transition, ['cancel', 'previous_record_ref']) ||
          !equal(event.transition.cancel, record.cancel) || !equal(event.previous_ref, events[0].snapshot.ref) ||
          !equal(event.transition.previous_record_ref, records[0].snapshot.ref) || record.observed_at < records[0].value.observed_at) unknown('cancelled transition')
      refMatches(event.previous_ref, events[0].snapshot)
      refMatches(event.transition.previous_record_ref, records[0].snapshot)
    } else {
      const previousRecord = records.at(-1), previousEvent = events.at(-1)
      if (!equal(record.previous_record_ref, previousRecord.snapshot.ref) ||
          !equal(event.previous_ref, previousEvent.snapshot.ref) ||
          !hasExactKeys(event.transition, ['operation', 'previous_record_ref', 'phase_ref', 'packet_ref', 'provider_ref', 'cancel']) ||
          !equal(event.transition.previous_record_ref, previousRecord.snapshot.ref) ||
          !equal(event.transition.phase_ref, record.phase_ref) || !equal(event.transition.packet_ref, record.packet_ref) ||
          !equal(event.transition.provider_ref, record.provider_ref) || !equal(event.transition.cancel, record.cancel) ||
          record.observed_at < previousRecord.value.observed_at) unknown('v4 transition')
      refMatches(record.previous_record_ref, previousRecord.snapshot); refMatches(event.previous_ref, previousEvent.snapshot)
      const priorState = previousRecord.value.state
      const operation = event.transition.operation
      if (!(state === 'SOURCE_FROZEN' && priorState === 'PREPARING' && operation === 'prepare-research' ||
            state === 'GRANTED' && priorState === 'SOURCE_FROZEN' && operation === 'grant-research' ||
            state === 'STARTED' && priorState === 'GRANTED' && operation === 'start-research' ||
            state === 'CANCELLED' && ['SOURCE_FROZEN', 'GRANTED'].includes(priorState) && operation === 'cancel-prestart')) unknown('illegal phase transition')
      validatePhaseRef(record.phase_ref, record.writer_ref)
      if (!equal(record.phase_ref.packet_ref, record.packet_ref)) unknown('phase packet mismatch')
      if (state !== 'SOURCE_FROZEN' && (!equal(record.phase_ref, previousRecord.value.phase_ref) ||
          !equal(record.packet_ref, previousRecord.value.packet_ref))) unknown('phase changed')
      if (state === 'SOURCE_FROZEN' && (record.grant_packet_ref !== null || record.provider_ref !== null || record.cancel !== null)) unknown('source frozen refs')
      if (state === 'GRANTED' && (!equal(record.grant_packet_ref, record.packet_ref) || record.provider_ref !== null || record.cancel !== null)) unknown('granted refs')
      if (state === 'STARTED' && (!equal(record.grant_packet_ref, record.packet_ref) || record.provider_ref === null || record.cancel !== null)) unknown('started refs')
      if (state === 'CANCELLED' && (record.provider_ref !== null || record.cancel === null || !equal(record.grant_packet_ref, previousRecord.value.grant_packet_ref))) unknown('cancelled refs')
      if (state === 'CANCELLED') validateCancel(record.cancel, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
      if (state === 'STARTED') validateProviderRef(record.provider_ref, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
    }
    records.push({ snapshot: recordSnapshot, value: record })
    events.push({ snapshot: eventSnapshot, value: event })
  }
  if (expectedRef && !equal(writerRef, expectedRef)) fail('NATIVE_WRITER_REF_INVALID')
  exactNames(ctx.scope.list(dirs.owner), ['request.json', 'events', 'records'])
  exactNames(ctx.scope.list(dirs.records), expectedNames); exactNames(ctx.scope.list(dirs.events), expectedNames)
  for (const snapshot of [requestSnapshot, ...records.map(item => item.snapshot), ...events.map(item => item.snapshot)]) ctx.scope.unchanged(snapshot)
  const latest = records.at(-1)
  return { dirs, request, requestSnapshot, writerRef, records, events, record: latest.value, recordSnapshot: latest.snapshot }
}
function readPointer(ctx, baseDir) {
  const snapshot = ctx.scope.read(baseDir, 'active.json', { optional: true })
  if (!snapshot) return null
  const value = parse(snapshot)
  if (!hasExactKeys(value, ACTIVE_KEYS) || value.schema !== 'podcast-native-writer-active/v3' ||
      typeof value.owner_id !== 'string' || !SHA.test(value.owner_id) || typeof value.request_id !== 'string' || !REQUEST_ID.test(value.request_id)) unknown('active schema')
  validateFileRef(value.record_ref)
  return { snapshot, value }
}
function pointerMatches(pointer, history) {
  if (!pointer || pointer.value.owner_id !== history.writerRef.owner_id || pointer.value.request_id !== history.request.request_id ||
      !equal(pointer.value.record_ref, history.records[0].snapshot.ref)) unknown('active preparing pointer')
}
function readIntent(ctx, baseDir) {
  const snapshot = ctx.scope.read(baseDir, 'intent.json', { optional: true, keep: true })
  if (!snapshot) return null
  const value = parse(snapshot)
  const v4 = value.schema === 'podcast-native-writer-intent/v4'
  if (!(v4 ? hasExactKeys(value, INTENT_V4_KEYS) : hasExactKeys(value, INTENT_KEYS)) ||
      !(v4 ? ['prepare-research', 'grant-research', 'start-research', 'cancel-prestart'].includes(value.operation)
        : value.schema === 'podcast-native-writer-intent/v3' && ['reserve', 'cancel'].includes(value.operation)) ||
      !validTimestamp(value.observed_at)) unknown('intent schema')
  validateRequest(value.request, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  boundRef(ctx, value.writer_ref, value.request)
  if (v4) {
    validateFileRef(value.previous_record_ref)
    if (value.operation === 'prepare-research') {
      if (!hasExactKeys(value.preparation, ['phase', 'output_root']) || value.preparation.phase !== 'research' ||
          typeof value.preparation.output_root !== 'string' || !path.isAbsolute(value.preparation.output_root) ||
          [value.phase_ref, value.packet_ref, value.provider_ref, value.cancel].some(item => item !== null)) unknown('prepare intent')
    } else {
      if (value.preparation !== null) unknown('transition intent preparation')
      validatePhaseRef(value.phase_ref, value.writer_ref); validatePacketRef(value.packet_ref)
      if (!equal(value.phase_ref.packet_ref, value.packet_ref)) unknown('intent phase packet')
      if (value.operation === 'start-research') { validateProviderRef(value.provider_ref); if (value.cancel !== null) unknown('start intent cancel') }
      else if (value.provider_ref !== null) unknown('prestart provider')
      if (value.operation === 'cancel-prestart') validateCancel(value.cancel, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
      else if (value.cancel !== null) unknown('prestart cancel')
    }
    return { snapshot, value }
  }
  if (value.operation === 'reserve') {
    if (value.previous_record_ref !== null || value.cancel !== null) unknown('reserve intent')
  } else {
    validateFileRef(value.previous_record_ref)
    validateCancel(value.cancel, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN')
  }
  return { snapshot, value }
}
function intentMatches(intent, history, operation) {
  if (!intent || intent.value.operation !== operation || !equal(intent.value.writer_ref, history.writerRef) ||
      !equal(intent.value.request, history.request) || intent.value.observed_at !== history.record.observed_at) unknown('intent history binding')
  if (operation === 'cancel' && (history.record.state !== 'CANCELLED' ||
      !equal(intent.value.previous_record_ref, history.records[0].snapshot.ref) || !equal(intent.value.cancel, history.record.cancel))) unknown('cancel intent history binding')
  if (operation === 'reserve' && history.record.state !== 'PREPARING') unknown('reserve after-state')
}
function stableHistory(ctx, history) {
  for (const snapshot of [history.requestSnapshot, ...history.events.map(item => item.snapshot), ...history.records.map(item => item.snapshot)]) ctx.scope.unchanged(snapshot)
  exactNames(ctx.scope.list(history.dirs.owner), ['request.json', 'events', 'records'])
  const expected = history.records.map((_item, index) => sequenceName(index + 1))
  exactNames(ctx.scope.list(history.dirs.events), expected); exactNames(ctx.scope.list(history.dirs.records), expected)
}
function stableFiles(ctx, history) {
  for (const snapshot of [history.requestSnapshot, ...history.events.map(item => item.snapshot), ...history.records.map(item => item.snapshot)]) ctx.scope.unchanged(snapshot)
}

// Only a new reservation examines all owners. A completed historical NOOP never
// follows a newer owner's mutable active pointer or repeats current admission.
function scanJournal(ctx, baseDir) {
  if (readIntent(ctx, baseDir)) unknown('pending global intent')
  const requestsDir = ctx.scope.dir(path.join(ctx.base, 'requests'))
  const names = ctx.scope.list(requestsDir)
  if (!names.length || names.some(name => !REQUEST_ID.test(name))) unknown('empty or unknown owners')
  const histories = names.map(name => loadHistory(ctx, name))
  const preparing = histories.filter(item => item.record.state !== 'CANCELLED')
  const pointer = readPointer(ctx, baseDir)
  if (preparing.length > 1 || preparing.length !== Number(Boolean(pointer))) unknown('orphan or multiple owners')
  if (pointer) {
    const active = histories.find(item => item.request.request_id === pointer.value.request_id)
    if (!active || active.record.state === 'CANCELLED') unknown('terminal active pointer')
    pointerMatches(pointer, active)
    for (const history of histories) stableHistory(ctx, history)
    return { histories, active, pointer }
  }
  for (const history of histories) stableHistory(ctx, history)
  return { histories, active: null, pointer: null }
}
function existingRequest(ctx, requestId) {
  const requestsDir = ctx.scope.optionalDir(path.join(ctx.base, 'requests'))
  if (!requestsDir || !ctx.scope.exists(requestsDir, requestId)) return null
  return loadHistory(ctx, requestId)
}

function admission(ctx, request) {
  // Let the original contract helper validate the real registry and type bytes;
  // its explicit source paths refer to our already verified regular descriptors.
  const registry = ctx.scope.read(ctx.rootDir, 'episode-registry.json', { keep: true })
  const tools = ctx.scope.dir(path.join(ctx.root, 'tools'))
  const types = ctx.scope.read(tools, 'episode-types.json', { keep: true })
  parse(registry); parse(types)
  const contract = loadEpisodeContract({ podcastDir: ctx.root, episodeArg: 'auto',
    episodeRegistryPath: fdPath(registry.fd), episodeTypesPath: fdPath(types.fd) })
  ctx.scope.unchanged(registry); ctx.scope.unchanged(types)
  if (contract.sources.episodeRegistry.sha256 !== registry.ref.sha256 || contract.sources.episodeTypes.sha256 !== types.ref.sha256) unknown('contract source drift')
  if (request.episode !== contract.episode || request.air_date !== contract.registry.air_date ||
      request.slot_type !== contract.registry.slot_type) fail('NATIVE_WRITER_REQUEST_INVALID')
  if (!['planned', 'in_production'].includes(contract.registry.status)) fail('NATIVE_WRITER_EPISODE_INACTIVE')
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date())
  const day = Object.fromEntries(parts.map(item => [item.type, item.value]))
  const today = `${day.year}-${day.month}-${day.day}`
  if (request.mode === 'normal' && request.air_date !== today) fail('NATIVE_WRITER_NORMAL_DATE_INVALID')
  if (request.mode === 'future-prepare' && request.air_date <= today) fail('NATIVE_WRITER_FUTURE_DATE_INVALID')
  const markers = [['recording-binding.json'], ['cowork', 'recording-completed.json'],
    ['cowork', 'author-transaction.json'], ['cowork', 'inbox-transaction.json']]
  const check = () => {
    const freshParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
    const freshDay = Object.fromEntries(freshParts.map(item => [item.type, item.value])); const currentDay = `${freshDay.year}-${freshDay.month}-${freshDay.day}`
    if (request.mode === 'normal' && request.air_date !== currentDay || request.mode === 'future-prepare' && request.air_date <= currentDay) fail('NATIVE_WRITER_ADMISSION_BLOCKED')
    ctx.scope.unchanged(registry); ctx.scope.unchanged(types)
    for (const relative of markers) {
      const directory = ctx.scope.optionalDir(path.join(ctx.root, `ep${request.episode}`, ...relative.slice(0, -1)))
      if (directory && ctx.scope.exists(directory, relative.at(-1))) fail('NATIVE_WRITER_ADMISSION_BLOCKED')
    }
  }
  check()
  ctx.checks.push(check)
  return contract
}
function result(history, status) {
  return freeze({ status, writer_ref: copy(history.writerRef), state: history.record.state, observed_at: history.record.observed_at })
}

function finishReservation(ctx, baseDir, history, intent, pointer, resync = false) {
  intentMatches(intent, history, 'reserve'); pointerMatches(pointer, history)
  const unchanged = () => {
    stableHistory(ctx, history)
    ctx.scope.unchanged(intent.snapshot); ctx.scope.unchanged(pointer.snapshot)
    if (!equal(readIntent(ctx, baseDir)?.value, intent.value) || !equal(readPointer(ctx, baseDir)?.value, pointer.value)) unknown('reserve cleanup binding')
  }
  unchanged()
  if (resync) {
    for (const snapshot of [history.requestSnapshot, history.events[0].snapshot, history.records[0].snapshot, pointer.snapshot]) syncExisting(ctx, snapshot)
  }
  unchanged()
  unlinkChecked(ctx, intent.snapshot, unchanged)
}
function finishCancellation(ctx, baseDir, history, intent, resync = false) {
  intentMatches(intent, history, 'cancel')
  const pointer = readPointer(ctx, baseDir)
  if (pointer) pointerMatches(pointer, history)
  const unchanged = () => {
    stableHistory(ctx, history); ctx.scope.unchanged(intent.snapshot)
    if (!equal(readIntent(ctx, baseDir)?.value, intent.value)) unknown('cancel cleanup intent')
    const current = readPointer(ctx, baseDir)
    if (pointer) {
      if (!current || !sameIdentity(pointer.snapshot.stat, current.snapshot.stat) || !equal(pointer.value, current.value)) unknown('cancel cleanup pointer')
    } else if (current) unknown('foreign pointer during cleanup')
  }
  unchanged()
  if (resync) {
    // A complete after-state can establish its durability on exact recovery;
    // partial events/records cannot reach this path and are never reconstructed.
    syncExisting(ctx, history.events[1].snapshot); syncExisting(ctx, history.records[1].snapshot)
  }
  unchanged()
  if (pointer) unlinkChecked(ctx, pointer.snapshot, unchanged)
  const released = () => {
    stableHistory(ctx, history); ctx.scope.unchanged(intent.snapshot)
    if (!equal(readIntent(ctx, baseDir)?.value, intent.value) || readPointer(ctx, baseDir)) unknown('cancel cleanup release')
  }
  released()
  unlinkChecked(ctx, intent.snapshot, released)
}

export async function requestNativeWriter(input) {
  try {
    const args = options(input, ['podcastDir', 'request'], ['podcastDir', 'request', 'permit'], 'NATIVE_WRITER_REQUEST_INVALID')
    const root = assertRoot(args.podcastDir)
    const request = ownWire(args.request, REQUEST_KEYS, validateRequest, 'NATIVE_WRITER_REQUEST_INVALID')
    const requestSha = digest(request)
    return await withPermit(root, args.permit, permit => inContext(root, permit, ctx => {
      let baseDir = journal(ctx)
      if (baseDir) {
        const intent = readIntent(ctx, baseDir)
        const prior = existingRequest(ctx, request.request_id)
        if (prior) {
          if (prior.writerRef.request_sha256 !== requestSha) fail('NATIVE_WRITER_REQUEST_CONFLICT')
          if (intent) {
            // A reserve is resumable only once its complete own after-state and
            // active pointer already exist. No missing journal bytes are made up.
            const pointer = readPointer(ctx, baseDir)
            finishReservation(ctx, baseDir, prior, intent, pointer, true)
          } else if (prior.record.state !== 'CANCELLED') {
            const scanned = scanJournal(ctx, baseDir)
            if (!scanned.active || !equal(scanned.active.writerRef, prior.writerRef)) unknown('own preparing owner')
          }
          return result(prior, 'WRITER_REUSED')
        }
        if (intent) unknown('pending global intent')
        const scanned = scanJournal(ctx, baseDir)
        if (scanned.active) return freeze({ status: 'WRITER_BUSY', model_counter: 0 })
        ctx.checks.push(() => { for (const history of scanned.histories) stableHistory(ctx, history) })
      }
      admission(ctx, request)
      ctx.guard()
      if (!baseDir) baseDir = ctx.scope.dir(ctx.base, { create: true, guard: ctx.guard })
      if (readIntent(ctx, baseDir) || readPointer(ctx, baseDir)) unknown('reservation pre-state changed')
      const subject = normalSubject({ episode: `ep${request.episode}`, airDate: request.air_date, slotType: request.slot_type })
      const writerRef = freeze({ schema: 'podcast-native-writer-ref/v1', owner_id: crypto.randomBytes(32).toString('hex'),
        request_id: request.request_id, request_sha256: requestSha, authority_binding_id: ctx.authority.binding_id, subject_id: subject.id })
      const at = timestamp()
      const intentSnapshot = writeOnce(ctx, baseDir, 'intent.json', { schema: 'podcast-native-writer-intent/v3', operation: 'reserve',
        writer_ref: writerRef, request, observed_at: at, previous_record_ref: null, cancel: null })
      const intentCheck = () => ctx.scope.unchanged(intentSnapshot)
      ctx.checks.push(intentCheck)
      // The global intent is durable and read back before any request directory.
      const dirs = ownerDirs(ctx, request.request_id, true)
      const requestSnapshot = writeOnce(ctx, dirs.owner, 'request.json', request)
      const eventSnapshot = writeOnce(ctx, dirs.events, sequenceName(1), { schema: 'podcast-native-writer-event/v3',
        owner_id: writerRef.owner_id, request_sha256: requestSha, sequence: 1, previous_ref: null,
        state: 'PREPARING', observed_at: at, transition: { request_ref: requestSnapshot.ref } })
      const recordSnapshot = writeOnce(ctx, dirs.records, sequenceName(1), { schema: 'podcast-native-writer-record/v3',
        request_ref: requestSnapshot.ref, writer_ref: writerRef, state: 'PREPARING', sequence: 1, event_ref: eventSnapshot.ref, cancel: null, observed_at: at })
      const activeSnapshot = writeOnce(ctx, baseDir, 'active.json', { schema: 'podcast-native-writer-active/v3',
        owner_id: writerRef.owner_id, request_id: request.request_id, record_ref: recordSnapshot.ref })
      const history = loadHistory(ctx, request.request_id, writerRef)
      ctx.checks.splice(ctx.checks.indexOf(intentCheck), 1)
      finishReservation(ctx, baseDir, history, { snapshot: intentSnapshot, value: parse(intentSnapshot) },
        { snapshot: activeSnapshot, value: parse(activeSnapshot) })
      return result(history, 'WRITER_RESERVED')
    }))
  } catch (error) { throw critical(error, 'NATIVE_WRITER_REQUEST_INVALID') }
}

export function readNativeWriter(input) {
  try {
    const args = options(input, ['podcastDir', 'writerRef'], ['podcastDir', 'writerRef', 'permit'], 'NATIVE_WRITER_REF_INVALID')
    const root = assertRoot(args.podcastDir)
    const writerRef = ownWire(args.writerRef, REF_KEYS, validateRef, 'NATIVE_WRITER_REF_INVALID')
    if (args.permit !== undefined) checkPermit(root, args.permit)
    return inContext(root, args.permit, ctx => {
      const history = loadHistory(ctx, writerRef.request_id, writerRef)
      const baseDir = journal(ctx)
      if (!baseDir) unknown('missing own namespace')
      if (history.record.state !== 'CANCELLED') pointerMatches(readPointer(ctx, baseDir), history)
      const intent = history.record.state === 'CANCELLED' ? null : readIntent(ctx, baseDir)
      if (intent && history.record.state === 'PREPARING') {
        if (intent.value.schema === 'podcast-native-writer-intent/v4') {
          if (intent.value.operation !== 'prepare-research' || !equal(intent.value.writer_ref, writerRef) ||
              !equal(intent.value.request, history.request) || !equal(intent.value.previous_record_ref, history.recordSnapshot.ref)) unknown('preparing phase intent')
        } else intentMatches(intent, history, 'reserve')
      } else if (intent && !equal(intent.value.writer_ref, writerRef)) unknown('foreign pending intent')
      ctx.guard()
      const value = { status: 'WRITER_READ', writer_ref: copy(history.writerRef), request: copy(history.request),
        state: history.record.state, sequence: history.record.sequence, request_ref: copy(history.requestSnapshot.ref),
        event_ref: copy(history.events.at(-1).snapshot.ref), record_ref: copy(history.recordSnapshot.ref), observed_at: history.record.observed_at }
      if (history.record.schema === 'podcast-native-writer-record/v4') Object.assign(value, {
        schema: 'podcast-native-writer-read/v4', phase_ref: copy(history.record.phase_ref), packet_ref: copy(history.record.packet_ref),
        grant_packet_ref: copy(history.record.grant_packet_ref), provider_ref: copy(history.record.provider_ref) })
      return freeze(value)
    })
  } catch (error) { throw critical(error, 'NATIVE_WRITER_OWNERSHIP_UNKNOWN') }
}

export async function cancelNativeWriter(input) {
  try {
    const args = options(input, ['podcastDir', 'writerRef', 'cancel'], ['podcastDir', 'writerRef', 'cancel', 'permit'], 'NATIVE_WRITER_CANCEL_INVALID')
    const root = assertRoot(args.podcastDir)
    const writerRef = ownWire(args.writerRef, REF_KEYS, validateRef, 'NATIVE_WRITER_REF_INVALID')
    const cancel = ownWire(args.cancel, CANCEL_KEYS, validateCancel, 'NATIVE_WRITER_CANCEL_INVALID')
    return await withPermit(root, args.permit, permit => inContext(root, permit, ctx => {
      const baseDir = journal(ctx)
      if (!baseDir) unknown('missing journal')
      const history = loadHistory(ctx, writerRef.request_id, writerRef)
      if (history.record.state === 'CANCELLED') {
        if (!equal(history.record.cancel, cancel)) fail('NATIVE_WRITER_CANCEL_CONFLICT')
        const intent = readIntent(ctx, baseDir)
        if (intent && equal(intent.value.writer_ref, history.writerRef)) { if (history.record.schema === 'podcast-native-writer-record/v4') finishPhase(ctx, baseDir, history, intent); else finishCancellation(ctx, baseDir, history, intent, true) }
        return result(history, 'WRITER_REUSED')
      }
      if (history.record.schema === 'podcast-native-writer-record/v4') {
        if (history.record.state === 'STARTED') unknown('started writer cannot cancel')
        const pending = readIntent(ctx, baseDir)
        if (pending) unknown('pending prestart transition')
        admission(ctx, history.request); pointerMatches(readPointer(ctx, baseDir), history)
        const source = history.records.find(row => row.value.state === 'SOURCE_FROZEN')
        if (!source) unknown('cancel research not frozen')
        const packet = packetSnapshot(ctx, history, history.record.phase_ref, source.value.observed_at)
        ctx.checks.push(() => checkPacketSnapshot(ctx, packet))
        cleanupRetiredPreparationGuard(ctx, baseDir, history, packet)
        ctx.checks.push(() => assertPreparationGuardAbsent(ctx, history))
        const completed = transition(ctx, baseDir, history, 'cancel-prestart', 'CANCELLED', {
          phase_ref: history.record.phase_ref, packet_ref: history.record.packet_ref, provider_ref: null,
          grant_packet_ref: history.record.grant_packet_ref }, cancel)
        finishPhase(ctx, baseDir, completed.history, completed.intent)
        return result(completed.history, 'WRITER_CANCELLED')
      }
      const scanned = scanJournal(ctx, baseDir)
      if (!scanned.active || !equal(scanned.active.writerRef, writerRef)) unknown('cancel foreign owner')
      pointerMatches(scanned.pointer, history)
      const at = timestamp()
      const intentSnapshot = writeOnce(ctx, baseDir, 'intent.json', { schema: 'podcast-native-writer-intent/v3', operation: 'cancel',
        writer_ref: writerRef, request: history.request, observed_at: at, previous_record_ref: history.records[0].snapshot.ref, cancel })
      const appendCheck = () => {
        stableFiles(ctx, history)
        ctx.scope.unchanged(intentSnapshot); ctx.scope.unchanged(scanned.pointer.snapshot)
      }
      ctx.checks.push(appendCheck)
      const eventSnapshot = writeOnce(ctx, history.dirs.events, sequenceName(2), { schema: 'podcast-native-writer-event/v3',
        owner_id: writerRef.owner_id, request_sha256: writerRef.request_sha256, sequence: 2, previous_ref: history.events[0].snapshot.ref,
        state: 'CANCELLED', observed_at: at, transition: { cancel, previous_record_ref: history.records[0].snapshot.ref } })
      writeOnce(ctx, history.dirs.records, sequenceName(2), { schema: 'podcast-native-writer-record/v3', request_ref: history.requestSnapshot.ref,
        writer_ref: writerRef, state: 'CANCELLED', sequence: 2, event_ref: eventSnapshot.ref, cancel, observed_at: at })
      const terminal = loadHistory(ctx, writerRef.request_id, writerRef)
      ctx.checks.splice(ctx.checks.indexOf(appendCheck), 1)
      finishCancellation(ctx, baseDir, terminal, { snapshot: intentSnapshot, value: parse(intentSnapshot) })
      return result(terminal, 'WRITER_CANCELLED')
    }))
  } catch (error) { throw critical(error, 'NATIVE_WRITER_CANCEL_INVALID') }
}

const PACKET_REF_KEYS = ['packet_id', 'manifest_ref']
const PROVIDER_REF_KEYS = ['kind', 'run_id']
const PHASE_REF_KEYS = ['schema', 'owner_id', 'request_sha256', 'phase', 'packet_ref', 'parent_phase_receipt_ref']
const fullIdentity = stat => ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeNs', 'ctimeNs', 'nlink'].map(key => String(stat[key])).join(':')
const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0
function validatePacketRef(value, code = 'NATIVE_WRITER_PACKET_INVALID') {
  if (!hasExactKeys(value, PACKET_REF_KEYS) || typeof value.packet_id !== 'string' || !SHA.test(value.packet_id)) fail(code)
  validateFileRef(value.manifest_ref)
}
function validatePhaseRef(value, writerRef) {
  if (!hasExactKeys(value, PHASE_REF_KEYS) || value.schema !== 'podcast-native-phase-ref/v1' || value.phase !== 'research' ||
      value.parent_phase_receipt_ref !== null || !SHA.test(value.owner_id) || !SHA.test(value.request_sha256) ||
      writerRef && (value.owner_id !== writerRef.owner_id || value.request_sha256 !== writerRef.request_sha256)) unknown('phase ref')
  validatePacketRef(value.packet_ref)
}
function validateProviderRef(value, code = 'NATIVE_WRITER_PROVIDER_INVALID') {
  if (!hasExactKeys(value, PROVIDER_REF_KEYS) || value.kind !== 'claude-native' ||
      typeof value.run_id !== 'string' || !/^[A-Za-z0-9._:-]{1,200}$/u.test(value.run_id)) fail(code)
}
function safeRelative(relative) {
  if (typeof relative !== 'string' || relative.includes('\0') || relative.includes('\\') || path.isAbsolute(relative) ||
      relative.split('/').some(part => !part || part === '.' || part === '..')) unknown('source relative path')
  return relative
}
function heldSource(ctx, relative) {
  safeRelative(relative)
  if (ctx.readContext) return nativeReadSourceSnapshot(ctx.readContext, relative)
  const dir = ctx.scope.dir(path.dirname(path.join(ctx.root, relative)))
  return ctx.scope.read(dir, path.basename(relative), { keep: true })
}
function outputDirectory(ctx, outputRoot) {
  let root
  try { root = resolveStagingRoot({ outputRoot, podcastDir: ctx.root, protectedRoots: [ctx.authority.root, path.dirname(ctx.root)] }) }
  catch (error) { throw new NativeWriterError('NATIVE_WRITER_PREPARATION_INVALID', 'isolated output root', error) }
  return ctx.scope.dir(root)
}
function packetRootFor(phaseRef) {
  validatePhaseRef(phaseRef)
  const root = path.dirname(path.dirname(phaseRef.packet_ref.manifest_ref.path))
  if (phaseRef.packet_ref.manifest_ref.path !== path.join(root, phaseRef.packet_ref.packet_id, 'manifest.json')) unknown('packet location')
  return root
}
function packetSnapshot(ctx, history, phaseRef, expectedTime = null) {
  validatePhaseRef(phaseRef, history.writerRef)
  const outputRoot = packetRootFor(phaseRef); outputDirectory(ctx, outputRoot)
  const directory = ctx.scope.dir(path.join(outputRoot, phaseRef.packet_ref.packet_id)), inventories = []
  const observe = dir => {
    const generation = fullIdentity(fs.fstatSync(dir.fd, { bigint: true })), names = ctx.scope.list(dir)
    if (generation !== fullIdentity(fs.fstatSync(dir.fd, { bigint: true }))) unknown('packet inventory changed during enumeration')
    inventories.push({ dir, generation, names }); return names
  }
  const verifyInventories = () => {
    for (const item of inventories) {
      if (fullIdentity(fs.fstatSync(item.dir.fd, { bigint: true })) !== item.generation ||
          !equal(ctx.scope.list(item.dir), item.names) ||
          fullIdentity(fs.fstatSync(item.dir.fd, { bigint: true })) !== item.generation) unknown('packet inventory drift')
    }
  }
  exactNames(observe(directory), ['files', 'manifest.json'])
  const manifest = ctx.scope.read(directory, 'manifest.json', { keep: true })
  refMatches(phaseRef.packet_ref.manifest_ref, manifest)
  const parsed = parse(manifest)
  if (expectedTime !== null && parsed.core?.observed_at !== expectedTime) unknown('original preparation time')
  const files = ctx.scope.dir(path.join(directory.path, 'files')), members = [], snapshots = [manifest]
  const visit = (dir, relative = '') => {
    for (const name of observe(dir)) {
      safeRelative(name)
      const file = childPath(dir, name), stat = fs.lstatSync(file)
      const relativePath = relative ? relative + '/' + name : name
      if (stat.isDirectory() && !stat.isSymbolicLink()) visit(ctx.scope.dir(path.join(dir.path, name)), relativePath)
      else {
        const snapshot = ctx.scope.read(dir, name, { keep: true }); snapshots.push(snapshot)
        members.push({ path: relativePath, bytes: snapshot.raw })
      }
    }
  }
  visit(files); verifyInventories()
  let checked
  try { checked = validateNativeResearchPacket({ request: history.request, writerRef: history.writerRef,
    phaseRef, manifestBytes: manifest.raw, memberSnapshots: members }) }
  catch (error) { throw new NativeWriterError('NATIVE_WRITER_PACKET_INVALID', 'complete research packet', error) }
  verifyInventories()
  for (const snapshot of snapshots) ctx.scope.unchanged(snapshot)
  const byPath = new Map(members.map(item => [item.path, item.bytes]))
  for (const item of checked.members) {
    const source = heldSource(ctx, item.path)
    if (!source.raw.equals(byPath.get(item.path))) unknown('packet source drift')
    snapshots.push(source)
  }
  verifyInventories()
  return { checked, outputRoot, snapshots, phaseRef, packetRef: phaseRef.packet_ref, verifyInventories }
}
function checkPacketSnapshot(ctx, packet) {
  packet.verifyInventories()
  for (const snapshot of packet.snapshots) ctx.scope.unchanged(snapshot)
  packet.verifyInventories()
}
function finishPhase(ctx, baseDir, history, intent, preparationEntry = null) {
  const record = history.record, previous = history.records.at(-2)
  if (!previous || intent.value.schema !== 'podcast-native-writer-intent/v4' ||
      !equal(intent.value.writer_ref, history.writerRef) || !equal(intent.value.request, history.request) ||
      !equal(intent.value.previous_record_ref, previous.snapshot.ref) || intent.value.observed_at !== record.observed_at ||
      intent.value.operation !== history.events.at(-1).value.transition.operation) unknown('phase complete intent')
  if (intent.value.operation === 'prepare-research') {
    if (previous.value.state !== 'PREPARING' || record.state !== 'SOURCE_FROZEN' || intent.value.preparation?.output_root !== packetRootFor(record.phase_ref) ||
        [intent.value.phase_ref, intent.value.packet_ref, intent.value.provider_ref, intent.value.cancel].some(value => value !== null)) unknown('prepare after-state')
  } else if (!equal(intent.value.phase_ref, record.phase_ref) || !equal(intent.value.packet_ref, record.packet_ref) ||
      !equal(intent.value.provider_ref, record.provider_ref) || !equal(intent.value.cancel, record.cancel)) unknown('intent after refs')
  const packet = packetSnapshot(ctx, history, record.phase_ref, history.records.find(row => row.value.state === 'SOURCE_FROZEN').value.observed_at)
  const unchanged = () => { stableHistory(ctx, history); checkPacketSnapshot(ctx, packet); ctx.scope.unchanged(intent.snapshot) }
  unchanged()
  for (const item of [history.events.at(-1).snapshot, history.recordSnapshot]) syncExisting(ctx, item)
  let beforeRetire = unchanged
  if (record.state === 'CANCELLED') {
    const pointer = readPointer(ctx, baseDir)
    if (pointer) { pointerMatches(pointer, history); unlinkChecked(ctx, pointer.snapshot, unchanged) }
    const released = () => {
      unchanged()
      if (readPointer(ctx, baseDir) !== null) unknown('cancel cleanup release')
    }
    released()
    beforeRetire = released
  } else pointerMatches(readPointer(ctx, baseDir), history)
  unlinkChecked(ctx, intent.snapshot, beforeRetire, preparationEntry)
}
function transition(ctx, baseDir, history, operation, state, refs, cancel = null, existingIntent = null) {
  const at = existingIntent?.value.observed_at ?? timestamp(), sequence = history.records.length + 1
  const previousRecord = history.recordSnapshot, previousEvent = history.events.at(-1).snapshot
  const value = { schema: 'podcast-native-writer-intent/v4', operation, writer_ref: history.writerRef,
    request: history.request, observed_at: at, previous_record_ref: previousRecord.ref, preparation: null,
    phase_ref: refs.phase_ref, packet_ref: refs.packet_ref, provider_ref: refs.provider_ref, cancel }
  const intent = existingIntent ?? (() => { const snapshot = writeOnce(ctx, baseDir, 'intent.json', value); return { snapshot, value } })()
  if (intent.value.operation !== operation || !equal(intent.value.writer_ref, history.writerRef) ||
      !equal(intent.value.previous_record_ref, previousRecord.ref)) unknown('original transition intent')
  const pointer = readPointer(ctx, baseDir); pointerMatches(pointer, history)
  const hold = () => { stableFiles(ctx, history); ctx.scope.unchanged(intent.snapshot); ctx.scope.unchanged(pointer.snapshot) }
  ctx.checks.push(hold)
  const event = writeOnce(ctx, history.dirs.events, sequenceName(sequence), {
    schema: 'podcast-native-writer-event/v4', owner_id: history.writerRef.owner_id,
    request_sha256: history.writerRef.request_sha256, sequence, previous_ref: previousEvent.ref, state, observed_at: at,
    transition: { operation, previous_record_ref: previousRecord.ref, phase_ref: refs.phase_ref,
      packet_ref: refs.packet_ref, provider_ref: refs.provider_ref, cancel } })
  writeOnce(ctx, history.dirs.records, sequenceName(sequence), {
    schema: 'podcast-native-writer-record/v4', request_ref: history.requestSnapshot.ref, writer_ref: history.writerRef,
    state, sequence, event_ref: event.ref, cancel, observed_at: at, previous_record_ref: previousRecord.ref,
    phase_ref: refs.phase_ref, packet_ref: refs.packet_ref,
    grant_packet_ref: state === 'SOURCE_FROZEN' ? null : state === 'CANCELLED' ? refs.grant_packet_ref : refs.packet_ref,
    provider_ref: refs.provider_ref })
  ctx.checks.splice(ctx.checks.indexOf(hold), 1)
  return { history: loadHistory(ctx, history.request.request_id, history.writerRef), intent }
}
function preparation(root, handle, permit) {
  let held
  try { held = checkPermit(root, permit) }
  catch (error) { throw new NativeWriterError('NATIVE_WRITER_PREPARATION_INVALID', 'live preparation permit required', error) }
  const entry = handle && typeof handle === 'object' ? PREPARATIONS.get(handle) : null
  if (!entry || !entry.active || entry.root !== root || entry.pid !== process.pid || entry.permit !== permit ||
      entry.generation !== held.generation || !held.handles.has(handle)) fail('NATIVE_WRITER_PREPARATION_INVALID')
  return entry
}
function invalidatePreparation(handle, primary) {
  const entry = PREPARATIONS.get(handle)
  if (!entry) return
  entry.active = false; PREPARATIONS.delete(handle); PERMITS.get(entry.permit)?.handles.delete(handle)
  closePreparationContext(entry.ctx, primary)
}
function acquirePreparationGuard(entry) {
  const ctx = entry.ctx, cowork = ctx.scope.dir(path.join(ctx.root, `ep${entry.history.request.episode}`, 'cowork'))
  ctx.guard()
  if (ctx.scope.exists(cowork, '.session-lock')) fail('NATIVE_WRITER_ADMISSION_BLOCKED', 'episode writer guard occupied')
  ctx.guard(); fs.mkdirSync(childPath(cowork, '.session-lock'), { mode: 0o700 })
  ctx.scope.createdDirs.set(path.join(cowork.path, '.session-lock'), fs.lstatSync(childPath(cowork, '.session-lock')))
  advancePreparationNamespace(entry, cowork, '.session-lock', true, fs.lstatSync(childPath(cowork, '.session-lock')))
  ctx.guard()
  fs.fsyncSync(cowork.fd)
  const directory = ctx.scope.dir(path.join(cowork.path, '.session-lock'))
  const token = crypto.randomUUID(), owner = writePreparationBytes(entry, path.join(directory.path, 'owner'), null, { cowork, directory, token }).snapshot
  entry.episodeGuard = { cowork, directory, owner, token, released: false }
  checkPreparationGuard(entry)
  ctx.guard()
}
function guardIdentity(stat) { return { dev: stat.dev, ino: stat.ino } }
function preparationGuardReceipt(entry) {
  const guard = entry.episodeGuard, ctx = entry.ctx
  const receipt = parse(guard.owner)
  if (!hasExactKeys(receipt, ['schema', 'writer_ref', 'intent_ref', 'token', 'owner_identity', 'directory_identity', 'parent_identity', 'intent_identity']) ||
      receipt.schema !== 'podcast-native-preparation-guard/v1' || !equal(receipt.writer_ref, entry.writerRef) || typeof receipt.token !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(receipt.token) || receipt.token !== guard.token) unknown('native guard receipt')
  for (const [key, stat] of [['owner_identity', guard.owner.stat], ['directory_identity', guard.directory],
    ['parent_identity', guard.cowork]]) {
    const identity = receipt[key]
    if (!hasExactKeys(identity, ['dev', 'ino']) || !Number.isSafeInteger(identity.dev) || !Number.isSafeInteger(identity.ino) ||
        !equal(identity, guardIdentity(stat))) unknown('native guard inode binding')
  }
  validateFileRef(receipt.intent_ref)
  if (!hasExactKeys(receipt.intent_identity, ['dev', 'ino']) ||
      !Number.isSafeInteger(receipt.intent_identity.dev) || receipt.intent_identity.dev < 0 ||
      !Number.isSafeInteger(receipt.intent_identity.ino) || receipt.intent_identity.ino <= 0) unknown('native guard historical intent identity')
  ctx.scope.unchanged(guard.owner)
  if (!readHeldFile(guard.owner.fd, guard.owner.raw.length, ctx.scope.resourceLedger).equals(guard.owner.raw)) unknown('native guard held bytes')
  exactNames(ctx.scope.list(guard.directory), ['owner'])
  return receipt
}
function checkPreparationGuard(entry) {
  if (!entry.episodeGuard) return
  const receipt = preparationGuardReceipt(entry)
  if (entry.historicalPrepareIntent) {
    // This is a derived retired artifact ref, never a claim that its old fd or
    // inode still exists. The current intent must remain independently absent.
    if (!equal(receipt.intent_ref, entry.historicalPrepareIntent.ref)) unknown('retired prepare intent reference')
  } else if (!equal(receipt.intent_ref, entry.intent.snapshot.ref) ||
      !equal(receipt.intent_identity, guardIdentity(entry.intent.snapshot.stat))) unknown('native guard live intent binding')
}
function assertPreparationGuardAbsent(ctx, history) {
  const cowork = ctx.scope.dir(path.join(ctx.root, `ep${history.request.episode}`, 'cowork'))
  if (ctx.scope.exists(cowork, '.session-lock')) unknown('unreleased or foreign preparation guard')
}
function cleanupRetiredPreparationGuard(ctx, baseDir, history, packet) {
  const cowork = ctx.scope.dir(path.join(ctx.root, `ep${history.request.episode}`, 'cowork'))
  if (!ctx.scope.exists(cowork, '.session-lock')) return
  if (history.record.state !== 'SOURCE_FROZEN' || history.record.schema !== 'podcast-native-writer-record/v4' ||
      history.records.length !== 2 || ctx.scope.exists(baseDir, 'intent.json')) unknown('retired guard cleanup prestate')
  const directory = ctx.scope.dir(path.join(cowork.path, '.session-lock'))
  exactNames(ctx.scope.list(directory), ['owner'])
  const owner = ctx.scope.read(directory, 'owner', { keep: true })
  const entry = { ctx, root: ctx.root, history, writerRef: history.writerRef,
    episodeGuard: { cowork, directory, owner, token: parse(owner)?.token, released: false }, namespaces: new Map() }
  const receipt = preparationGuardReceipt(entry)
  // Recreate only the historical bytes under the original serializer/order.
  // writer_ref order comes from the retained native receipt; request and first
  // record refs come from their actual immutable history artifacts. Nothing is
  // published, reopened as an intent, or given a fictional held descriptor.
  const value = { schema: 'podcast-native-writer-intent/v4', operation: 'prepare-research', writer_ref: receipt.writer_ref,
    request: history.request, observed_at: history.record.observed_at, previous_record_ref: history.records[0].snapshot.ref,
    preparation: { phase: 'research', output_root: packet.outputRoot }, phase_ref: null, packet_ref: null, provider_ref: null, cancel: null }
  const raw = jsonBytes(value)
  entry.historicalPrepareIntent = { ref: freeze({ path: path.join(baseDir.path, 'intent.json'), bytes: raw.length, sha256: sha(raw) }) }
  checkPreparationGuard(entry)
  trackPreparationNamespace(entry, cowork); trackPreparationNamespace(entry, baseDir)
  const packetRoot = path.join(packet.outputRoot, packet.packetRef.packet_id)
  for (const snapshot of packet.snapshots) if (snapshot.ref.path.startsWith(packetRoot + path.sep)) trackPreparationNamespace(entry, snapshot.dir)
  const hold = () => {
    checkPermit(ctx.root, ctx.permit); stableHistory(ctx, history); checkPacketSnapshot(ctx, packet)
    pointerMatches(readPointer(ctx, baseDir), history)
    if (ctx.scope.exists(baseDir, 'intent.json')) unknown('new intent during retired guard cleanup')
    checkPreparationInputFacts(entry); checkPreparationGuard(entry)
  }
  const previousPreparation = ctx.scope.preparation
  ctx.checks.push(hold); ctx.scope.preparation = entry
  try {
    ctx.guard()
    releasePreparationGuard(entry)
    ctx.guard(); assertPreparationGuardAbsent(ctx, history)
  } finally {
    const index = ctx.checks.indexOf(hold)
    if (index >= 0) ctx.checks.splice(index, 1)
    ctx.scope.preparation = previousPreparation
  }
}
function recoverPreparationGuard(entry) {
  const ctx = entry.ctx, cowork = ctx.scope.dir(path.join(ctx.root, `ep${entry.history.request.episode}`, 'cowork'))
  if (!ctx.scope.exists(cowork, '.session-lock')) unknown('complete preparation guard missing')
  const directory = ctx.scope.dir(path.join(cowork.path, '.session-lock'))
  exactNames(ctx.scope.list(directory), ['owner'])
  const owner = ctx.scope.read(directory, 'owner', { keep: true }), receipt = parse(owner)
  entry.episodeGuard = { cowork, directory, owner, token: receipt.token, released: false }
  checkPreparationGuard(entry)
}
function releasePreparationGuard(entry) {
  const guard = entry.episodeGuard
  if (!guard || guard.released) return
  const ctx = entry.ctx; ctx.guard(); checkPreparationGuard(entry)
  exactNames(ctx.scope.list(guard.directory), ['owner'])
  const released = ctx.scope.dir(path.join(guard.cowork.path, '.session-lock-released'), { create: true, guard: ctx.guard })
  trackPreparationNamespace(entry, released)
  trackPreparationNamespace(entry, guard.directory)
  if (ctx.scope.exists(released, guard.token)) unknown('guard archive occupied')
  ctx.guard()
  const oldPath = guard.directory.path, newPath = path.join(released.path, guard.token)
  const oldOwnerPath = path.join(oldPath, 'owner'), newOwnerPath = path.join(newPath, 'owner')
  const previous = entry.namespaces.get(oldPath), before = preparationNamespaceSnapshot(entry, guard.directory)
  const beforeStat = fs.fstatSync(guard.directory.fd, { bigint: true })
  const sourceParent = entry.namespaces.get(guard.cowork.path), targetParent = entry.namespaces.get(released.path)
  const directoryOwn = ctx.scope.createdDirs.get(oldPath), ownerOwn = entry.creatingFiles?.get(oldOwnerPath)
  const ownerRef = guard.owner.ref
  if (oldPath !== path.join(guard.cowork.path, '.session-lock') || guard.directory.parent !== guard.cowork ||
      !previous || !sourceParent || !targetParent || entry.namespaces.has(newPath) || ctx.scope.dirs.has(newPath) ||
      previous.generation !== before.generation || !equal(previous.names, before.names) || !equal(before.names, ['owner']) ||
      fullIdentity(beforeStat) !== before.generation ||
      fullIdentity(fs.lstatSync(childPath(guard.cowork, '.session-lock'), { bigint: true })) !== before.generation ||
      guard.owner.dir !== guard.directory || guard.owner.name !== 'owner' || ownerRef.path !== oldOwnerPath ||
      directoryOwn && ['dev', 'ino', 'mode', 'uid', 'gid'].some(key => String(directoryOwn[key]) !== String(beforeStat[key])) ||
      ownerOwn && (ownerOwn.fd !== guard.owner.fd || ownerOwn.snapshot !== guard.owner) ||
      ctx.scope.createdDirs.has(newPath) || entry.creatingFiles?.has(newOwnerPath)) unknown('guard rename prestate')
  fs.renameSync(childPath(guard.cowork, '.session-lock'), childPath(released, guard.token))
  ctx.scope.dirs.delete(oldPath)
  Object.assign(guard.directory, { path: newPath, parent: released, name: guard.token })
  ctx.scope.dirs.set(newPath, guard.directory)
  // No full guard runs against the old generation after this own rename.
  // The owner file is unchanged; only the moved directory's ctime may differ.
  const afterStat = fs.fstatSync(guard.directory.fd, { bigint: true })
  if (!afterStat.isDirectory() ||
      ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeNs', 'nlink'].some(key => afterStat[key] !== beforeStat[key]) ||
      fullIdentity(fs.lstatSync(childPath(released, guard.token), { bigint: true })) !== fullIdentity(afterStat) ||
      fs.readlinkSync(fdPath(guard.directory.fd)) !== newPath || ctx.scope.exists(guard.cowork, '.session-lock')) unknown('guard rename directory afterstate')
  ctx.scope.unchanged(guard.owner)
  if (fs.readlinkSync(fdPath(guard.owner.fd)) !== newOwnerPath ||
      !readHeldFile(guard.owner.fd, guard.owner.raw.length, ctx.scope.resourceLedger).equals(guard.owner.raw) ||
      fullIdentity(fs.fstatSync(guard.owner.fd, { bigint: true })) !== guard.owner.ns ||
      fullIdentity(fs.lstatSync(childPath(guard.directory, 'owner'), { bigint: true })) !== guard.owner.ns) unknown('guard rename owner afterstate')
  const next = preparationNamespaceSnapshot(entry, guard.directory)
  if (next.generation !== fullIdentity(afterStat) || !equal(next.names, before.names)) unknown('guard rename namespace afterstate')
  advancePreparationNamespace(entry, guard.cowork, '.session-lock', false)
  advancePreparationNamespace(entry, released, guard.token, true, fs.fstatSync(guard.directory.fd))
  const sourceAfter = entry.namespaces.get(guard.cowork.path), targetAfter = entry.namespaces.get(released.path)
  if (sourceAfter.previous !== sourceParent || targetAfter.previous !== targetParent) unknown('guard rename parent chain')
  guard.owner.ref = freeze({ ...ownerRef, path: newOwnerPath })
  if (directoryOwn) { ctx.scope.createdDirs.delete(oldPath); ctx.scope.createdDirs.set(newPath, directoryOwn) }
  if (ownerOwn) { entry.creatingFiles.delete(oldOwnerPath); entry.creatingFiles.set(newOwnerPath, ownerOwn) }
  next.previous = previous
  next.operation = { kind: 'preparation-guard-rename', from: oldPath, to: newPath, before: beforeStat, after: afterStat,
    directoryOwn, owner: { from: oldOwnerPath, to: newOwnerPath, fd: guard.owner.fd, ns: guard.owner.ns, raw: guard.owner.raw,
      ref: ownerRef, snapshot: guard.owner, own: ownerOwn },
    sourceParent: { before: sourceParent, after: sourceAfter }, targetParent: { before: targetParent, after: targetAfter } }
  entry.namespaces.delete(oldPath); entry.namespaces.set(newPath, next)
  guard.released = true
  ctx.guard(); fs.fsyncSync(guard.cowork.fd)
  ctx.guard(); fs.fsyncSync(released.fd)
  ctx.scope.unchanged(guard.owner); ctx.guard()
}
function freshPreparation(entry) {
  preparation(entry.root, entry.handle, entry.permit)
  const ctx = entry.ctx
  checkPreparationInputFacts(entry)
  if (entry.readPins) for (const pin of entry.readPins.values()) refreshPreparationReadPin(entry, pin)
  if (entry.privateReadPins) for (const pin of entry.privateReadPins.values()) refreshPreparationReadPin(entry, pin)
  if (entry.intentRetired) {
    if (ctx.scope.exists(entry.baseDir, 'intent.json') ||
        entry.intentRetired.ns !== fullIdentity(fs.fstatSync(entry.intent.snapshot.fd, { bigint: true }))) unknown('retired preparation intent drift')
  } else ctx.scope.unchanged(entry.intent.snapshot)
  if (!readHeldFile(entry.intent.snapshot.fd, entry.intent.snapshot.stat.size, ctx.scope.resourceLedger).equals(entry.intent.snapshot.raw)) unknown('held intent bytes')
  if (entry.appending) stableFiles(ctx, entry.history); else stableHistory(ctx, entry.history)
  pointerMatches(readPointer(ctx, entry.baseDir), entry.history)
  for (const snapshot of entry.sources.values()) ctx.scope.unchanged(snapshot)
  for (const snapshot of entry.outputs) ctx.scope.unchanged(snapshot)
  if (entry.episodeGuard) checkPreparationGuard(entry)
}
function preparationNamespaceSnapshot(entry, dir) {
  const scope = entry.ctx.scope
  scope.verifyDir(dir)
  const before = fullIdentity(fs.fstatSync(dir.fd, { bigint: true })), names = scope.list(dir)
  if (before !== fullIdentity(fs.fstatSync(dir.fd, { bigint: true })) ||
      !equal(names, scope.list(dir))) unknown('preparation namespace changed during read')
  scope.verifyDir(dir)
  return { dir, generation: before, names }
}
function trackPreparationNamespace(entry, dir) {
  entry.namespaces ??= new Map()
  if (!entry.namespaces.has(dir.path)) entry.namespaces.set(dir.path, preparationNamespaceSnapshot(entry, dir))
}
function advancePreparationNamespace(entry, dir, name, added, ownStat = null) {
  const old = entry.namespaces?.get(dir.path)
  if (!old) return
  const expected = new Set(old.names)
  if (added ? expected.has(name) : !expected.has(name)) unknown('own namespace operation shape')
  if (added) {
    const named = fs.lstatSync(childPath(dir, name))
    if (!ownStat || named.dev !== ownStat.dev || named.ino !== ownStat.ino || named.mode !== ownStat.mode) unknown('own namespace new inode')
    expected.add(name)
  } else {
    if (entry.ctx.scope.exists(dir, name)) unknown('own namespace removal readback')
    expected.delete(name)
  }
  const next = preparationNamespaceSnapshot(entry, dir)
  if (!equal(next.names, [...expected].sort())) unknown('foreign namespace mutation during own effect')
  next.previous = old
  next.operation = { name, added, own: added ? guardIdentity(ownStat) : null }
  entry.namespaces.set(dir.path, next)
}
function checkPreparationInputFacts(entry) {
  for (const expected of entry.namespaces?.values() ?? []) {
    const current = preparationNamespaceSnapshot(entry, expected.dir)
    if (current.generation !== expected.generation || !equal(current.names, expected.names)) unknown('preparation namespace generation drift')
  }
  for (const pin of Object.values(entry.preparationFacts ?? {})) refreshPreparationReadPin(entry, pin)
  if (entry.industryMapCapture?.active) assertNativeIndustryMapSnapshot({
    snapshotHandle: entry.industryMapCapture.snapshot_handle, binding: entry.industryMapBinding })
}
function capturePreparationIndustryMap(entry) {
  const episode = `ep${entry.history.request.episode}`, ctx = entry.ctx
  const cowork = ctx.scope.dir(path.join(ctx.root, episode, 'cowork'))
  entry.creatingFiles ??= new Map(); entry.readPaths = new Set([
    `${episode}/cowork/industry-map-consumed.json`, `${episode}/cowork/brief.research.json`, `${episode}/cowork/source-freeze.json`])
  entry.readPins = new Map()
  for (const relative of entry.readPaths) entry.readPins.set(relative, pinPreparationReadPath(entry, relative))
  entry.preparationFacts = { marker: entry.readPins.get(`${episode}/cowork/industry-map-consumed.json`),
    research_brief: entry.readPins.get(`${episode}/cowork/brief.research.json`), source_freeze: entry.readPins.get(`${episode}/cowork/source-freeze.json`) }
  trackPreparationNamespace(entry, cowork)
  ctx.scope.preparation = entry; ctx.preparationEntry = entry
  ctx.checks.push(() => checkPreparationInputFacts(entry))
  const contract = { episode: entry.history.request.episode, episodeArg: episode,
    slotType: entry.history.request.slot_type, registry: { air_date: entry.history.request.air_date } }
  const captured = captureNativeIndustryMapBinding({ podcastDir: ctx.root, contract, resourceLedger: ctx.scope.resourceLedger })
  if (!hasExactKeys(captured, ['binding', 'snapshot_handle'])) unknown('industry map capture shape')
  entry.industryMapCapture = { snapshot_handle: captured.snapshot_handle, active: captured.snapshot_handle !== null }
  entry.industryMapBinding = captured.binding === null ? null : copy(captured.binding)
  ctx.guard()
  if (captured.snapshot_handle !== null) {
    const observations = {}
    for (const [role, pin] of Object.entries(entry.preparationFacts)) observations[role] = {
      parent_fd: cowork.fd, file_fd: pin.snapshot?.fd ?? null }
    handoffNativeIndustryMapPreparation({ snapshotHandle: captured.snapshot_handle, observations })
    ctx.guard()
  } else if (captured.binding !== null) unknown('industry map binding without held capture')
}
function pinPreparationReadPath(entry, relative) {
  if (!entry.readPaths.has(relative) && !entry.privateReadPaths?.has(relative)) unknown('unlisted preparation read')
  const ctx = entry.ctx, parts = safeRelative(relative).split('/')
  let dir = ctx.rootDir
  for (let index = 0; index < parts.length; index++) {
    const name = parts[index]
    if (!ctx.scope.exists(dir, name)) return { path: relative, absent: { dir, parts: parts.slice(index) } }
    if (index < parts.length - 1) dir = ctx.scope.dir(path.join(dir.path, name))
    else return { path: relative, snapshot: entry.sources.get(relative) ?? ctx.scope.read(dir, name, { keep: true }) }
  }
  unknown('empty preparation read')
}
function refreshPreparationReadPin(entry, pin) {
  const ctx = entry.ctx
  if (pin.snapshot) { ctx.scope.unchanged(pin.snapshot); return }
  let { dir, parts } = pin.absent
  for (let index = 0; index < parts.length; index++) {
    const name = parts[index], absolute = path.join(dir.path, name)
    if (!ctx.scope.exists(dir, name)) { pin.absent = { dir, parts: parts.slice(index) }; pin.pending = null; return }
    const named = fs.lstatSync(childPath(dir, name))
    if (index < parts.length - 1) {
      const created = ctx.scope.createdDirs.get(absolute)
      if (!created || !named.isDirectory() || named.isSymbolicLink() || named.dev !== created.dev || named.ino !== created.ino) unknown('foreign preparation ancestor appeared')
      dir = ctx.scope.dir(absolute)
    } else {
      const own = entry.creatingFiles.get(absolute)
      if (!own || !regular(named) || named.dev !== own.stat.dev || named.ino !== own.stat.ino ||
          named.mode !== own.stat.mode || named.uid !== own.stat.uid || named.gid !== own.stat.gid ||
          !regular(fs.fstatSync(own.fd)) || fs.fstatSync(own.fd).dev !== own.stat.dev || fs.fstatSync(own.fd).ino !== own.stat.ino) unknown('foreign preparation leaf appeared')
      if (own.snapshot) { ctx.scope.unchanged(own.snapshot); pin.snapshot = own.snapshot; pin.pending = null }
      else pin.pending = own
      return
    }
  }
}
function initializePreparationReadView(entry) {
  const episode = `ep${entry.history.request.episode}`, methods = new Set(boundMethodRolesFor(episode))
  entry.readPaths = new Set(entry.brief.required_inputs.map(item => item.path))
  for (const relative of [`${episode}/cowork/brief.research.json`, `${episode}/cowork/source-freeze.json`, `${episode}/cowork/method-snapshots/manifest.json`,
    ...entry.brief.required_inputs.filter(item => methods.has(item.role)).map(item => `${episode}/cowork/method-snapshots/${item.sha256}.bin`)]) entry.readPaths.add(relative)
  const previous = entry.readPins
  entry.readPins = new Map()
  for (const relative of [...entry.readPaths].sort(compareText)) entry.readPins.set(relative, previous.get(relative) ?? pinPreparationReadPath(entry, relative))
  initializePreparationIndustryMap(entry)
}
function initializePreparationIndustryMap(entry) {
  const episode = `ep${entry.history.request.episode}`, date = entry.history.request.air_date
  const binding = entry.industryMapBinding
  if (binding === null) return
  const receiptInput = entry.brief.required_inputs.find(item => item.role === 'industry_map_freeze_receipt')
  if (!receiptInput) unknown('industry map receipt absent from actual brief')
  const receiptSnapshot = entry.sources.get(receiptInput.path)
  if (!receiptSnapshot) unknown('industry map receipt not held')
  const packetPath = `${episode}/cowork/industry-map-packet.json`
  const markerPath = `${episode}/cowork/industry-map-consumed.json`
  entry.privateReadPaths = new Set([markerPath, packetPath, `${episode}/cowork/brief.writing.json`])
  entry.privateReadPins = new Map()
  for (const relative of entry.privateReadPaths) {
    if (!entry.readPins.has(relative)) entry.privateReadPins.set(relative,
      relative === markerPath ? entry.preparationFacts.marker : pinPreparationReadPath(entry, relative))
  }
  const pinFor = relative => entry.readPins.get(relative) ?? entry.privateReadPins.get(relative)
  if (!entry.industryMapCapture?.active || binding.episode !== episode || binding.marketTradeDate !== date ||
      binding.packetPath !== packetPath || binding.receiptPath !== receiptInput.path || binding.receiptSha256 !== sha(receiptSnapshot.raw)) unknown('industry map held cap and source mismatch')
  if (binding.state === 'ready') {
    const packetInput = entry.brief.required_inputs.find(item => item.role === 'industry_map_packet')
    const snapshot = entry.sources.get(packetPath)
    if (!packetInput || packetInput.path !== packetPath || !snapshot || sha(snapshot.raw) !== binding.packetSha256) unknown('industry map held packet mismatch')
  } else if (binding.state !== 'deferred' || binding.packetSha256 !== null || pinFor(packetPath).snapshot) unknown('industry map held deferral mismatch')
  const marker = pinFor(markerPath).snapshot, expectedMarker = { schema: 'imap.consumed/v1', ...binding }
  if (marker && !equal(parse(marker), expectedMarker)) unknown('industry map consumed marker drift')
  const briefs = [pinFor(`${episode}/cowork/brief.research.json`).snapshot, pinFor(`${episode}/cowork/brief.writing.json`).snapshot]
  if (!marker && briefs.some(Boolean)) unknown('industry map consumed marker missing')
  for (const snapshot of briefs.filter(Boolean)) if (!equal(parse(snapshot).industry_map, binding)) unknown('industry map existing brief edition drift')
  const freezeSnapshot = pinFor(`${episode}/cowork/source-freeze.json`).snapshot
  if (freezeSnapshot && briefs[0]) {
    const refs = parse(briefs[0]).required_inputs.filter(item => ['industry_map_packet', 'industry_map_freeze_receipt'].includes(item.role))
    if (!equal(parse(freezeSnapshot).input_refs, refs)) unknown('industry map existing source freeze drift')
  }
  if (!equal(entry.brief.industry_map, binding)) unknown('industry map proposed brief differs from held proof')
  entry.industryMapBinding = copy(binding); entry.industryMapMarker = { path: markerPath, bytes: jsonBytes(expectedMarker) }
}
function writePreparationResearchBrief(entry, bytes) {
  const ctx = entry.ctx, relative = `ep${entry.history.request.episode}/cowork/brief.research.json`
  if (entry.industryMapBinding === null) return writePreparationBytes(entry, path.join(ctx.root, relative), bytes)
  const directory = ctx.scope.dir(path.join(ctx.root, 'data/industry-map'), { create: true, guard: ctx.guard })
  trackPreparationNamespace(entry, directory)
  ctx.guard()
  if (ctx.scope.exists(directory, '.import-lock')) fail('NATIVE_WRITER_ADMISSION_BLOCKED', 'industry map importer occupied')
  ctx.guard(); fs.mkdirSync(childPath(directory, '.import-lock'), { mode: 0o700 })
  ctx.scope.createdDirs.set(path.join(directory.path, '.import-lock'), fs.lstatSync(childPath(directory, '.import-lock')))
  advancePreparationNamespace(entry, directory, '.import-lock', true, fs.lstatSync(childPath(directory, '.import-lock')))
  const lock = ctx.scope.dir(path.join(directory.path, '.import-lock'))
  ctx.guard(); fs.fsyncSync(directory.fd)
  // No catch/finally mutation after a SourceCritical: a failed own transaction
  // retains the importer lock and all evidence instead of releasing authority.
  const marker = writePreparationBytes(entry, path.join(ctx.root, entry.industryMapMarker.path), entry.industryMapMarker.bytes)
  entry.sources.set(entry.industryMapMarker.path, marker.snapshot)
  const made = writePreparationBytes(entry, path.join(ctx.root, relative), bytes)
  ctx.guard(); exactNames(ctx.scope.list(lock), [])
  ctx.guard(); fs.rmdirSync(childPath(directory, '.import-lock'))
  ctx.scope.dirs.delete(lock.path)
  advancePreparationNamespace(entry, directory, '.import-lock', false)
  ctx.guard(); fs.fsyncSync(directory.fd)
  ctx.guard(); return made
}
function preparationReadView(entry) {
  const files = []
  for (const pin of entry.readPins.values()) {
    refreshPreparationReadPin(entry, pin)
    if (pin.pending) unknown('preparation read while own leaf incomplete')
    const snapshot = pin.snapshot
    if (snapshot && !readHeldFile(snapshot.fd, snapshot.raw.length, entry.ctx.scope.resourceLedger).equals(snapshot.raw)) unknown('preparation view held bytes')
    files.push(Object.freeze({ path: pin.path, bytes: snapshot ? Buffer.from(snapshot.raw) : null }))
  }
  return Object.freeze({ files: Object.freeze(files), industry_map: entry.industryMapBinding === null ? null : copy(entry.industryMapBinding) })
}
function notePreparationIntentRetired(entry) {
  const snapshot = entry.intent.snapshot, stat = fs.fstatSync(snapshot.fd)
  if (entry.intentRetired || stat.nlink !== 0 ||
      ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeMs'].some(key => stat[key] !== snapshot.stat[key])) unknown('own intent unlink identity')
  entry.intentRetired = { ns: fullIdentity(fs.fstatSync(snapshot.fd, { bigint: true })) }
}
function writePreparationBytes(entry, absolute, bytes, guardOwner = null) {
  const ctx = entry.ctx
  let body = guardOwner ? null : Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
  freshPreparation(entry)
  const dir = ctx.scope.dir(path.dirname(absolute), { create: true, guard: ctx.guard }), name = path.basename(absolute)
  trackPreparationNamespace(entry, dir)
  const existing = ctx.scope.read(dir, name, { optional: true, keep: true })
  if (existing) {
    if (guardOwner) unknown('native guard owner already exists')
    if (!existing.raw.equals(body)) unknown('preparation leaf conflict')
    return { changed: false, snapshot: existing }
  }
  let fd, primary
  try {
    ctx.guard(); fd = fs.openSync(childPath(dir, name), fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600)
    const created = fs.fstatSync(fd)
    if (!regular(created) || fs.readlinkSync(fdPath(fd)) !== absolute) unknown('created preparation file')
    const own = { fd, stat: created, snapshot: null }
    entry.creatingFiles?.set(absolute, own)
    advancePreparationNamespace(entry, dir, name, true, created)
    if (guardOwner) {
      if (absolute !== path.join(guardOwner.directory.path, 'owner') || guardOwner.directory.parent !== guardOwner.cowork ||
          guardOwner.directory.name !== '.session-lock') unknown('native guard owner target')
      body = jsonBytes({ schema: 'podcast-native-preparation-guard/v1', writer_ref: entry.writerRef,
        intent_ref: entry.intent.snapshot.ref, token: guardOwner.token, owner_identity: guardIdentity(created),
        directory_identity: guardIdentity(guardOwner.directory), parent_identity: guardIdentity(guardOwner.cowork),
        intent_identity: guardIdentity(entry.intent.snapshot.stat) })
    }
    ctx.guard(); fs.writeFileSync(fd, body)
    ctx.guard(); fs.fsyncSync(fd)
    ctx.guard(); fs.fsyncSync(dir.fd)
    const written = fs.fstatSync(fd), generation = fullIdentity(fs.fstatSync(fd, { bigint: true }))
    if (!regular(written) || written.dev !== created.dev || written.ino !== created.ino || written.size !== body.length) unknown('preparation write identity')
    ctx.guard(); const raw = readHeldFile(fd, written.size, ctx.scope.resourceLedger)
    const after = fs.fstatSync(fd), named = fs.lstatSync(childPath(dir, name))
    if (!regular(after) || !regular(named) || !sameIdentity(written, after) || !sameIdentity(after, named) ||
        generation !== fullIdentity(fs.fstatSync(fd, { bigint: true })) || generation !== fullIdentity(fs.lstatSync(childPath(dir, name), { bigint: true })) || !raw.equals(body)) unknown('preparation same-fd readback')
    ctx.guard()
    const snapshot = { dir, name, stat: after, ns: generation, raw, fd,
      ref: freeze({ path: absolute, bytes: raw.length, sha256: sha(raw) }) }
    own.snapshot = snapshot
    ctx.scope.resources.push(fd); fd = undefined; entry.outputs.push(snapshot)
    return { changed: true, snapshot }
  } catch (error) { primary = error; throw error }
  finally { if (fd !== undefined) closeFd(fd, primary) }
}
function captureSource(entry, relative, expected) {
  if (entry.sources.has(relative)) {
    const old = entry.sources.get(relative); entry.ctx.scope.unchanged(old)
    if (expected && (old.raw.length !== expected.bytes || sha(old.raw) !== expected.sha256)) unknown('source receipt conflict')
    return old
  }
  const snapshot = heldSource(entry.ctx, relative)
  if (expected && (snapshot.raw.length !== expected.bytes || sha(snapshot.raw) !== expected.sha256)) unknown('source receipt drift')
  entry.sources.set(relative, snapshot); return snapshot
}

export function beginNativeResearchPreparation(input) {
  try {
    const args = options(input, ['podcastDir', 'writerRef', 'outputRoot', 'permit'], ['podcastDir', 'writerRef', 'outputRoot', 'permit'], 'NATIVE_WRITER_PREPARATION_INVALID')
    const root = assertRoot(args.podcastDir), writerRef = ownWire(args.writerRef, REF_KEYS, validateRef, 'NATIVE_WRITER_REF_INVALID'), held = checkPermit(root, args.permit)
    return inContext(root, args.permit, ctx => {
      const baseDir = journal(ctx); if (!baseDir) unknown('missing journal')
      const history = loadHistory(ctx, writerRef.request_id, writerRef), pending = readIntent(ctx, baseDir)
      const output = outputDirectory(ctx, args.outputRoot)
      let recovered = null
      if (history.record.state !== 'PREPARING') {
        if (history.record.state !== 'SOURCE_FROZEN' || !pending || pending.value.operation !== 'prepare-research') unknown('preparation state')
        if (pending.value.preparation.output_root !== output.path) fail('NATIVE_WRITER_PREPARATION_INVALID')
        recovered = packetSnapshot(ctx, history, history.record.phase_ref, pending.value.observed_at)
        if (!equal(pending.value.writer_ref, writerRef) || !equal(pending.value.previous_record_ref, history.records[0].snapshot.ref) ||
            history.record.observed_at !== pending.value.observed_at) unknown('complete preparation recovery')
      } else {
        if (pending) unknown('partial preparation intent')
        pointerMatches(readPointer(ctx, baseDir), history); admission(ctx, history.request)
      }
      const handle = Object.freeze({}), entry = { active: true, handle, root, writerRef: copy(writerRef), outputRoot: output.path,
        ctx, baseDir, history, permit: args.permit, generation: held.generation, pid: process.pid,
        observedAt: pending?.value.observed_at ?? timestamp(), intent: pending, sources: new Map(), outputs: [],
        creatingFiles: new Map(), namespaces: new Map(), readContext: null,
        materialized: recovered ? { phase_ref: copy(history.record.phase_ref), packet_ref: copy(history.record.packet_ref) } : null,
        recovery: Boolean(recovered), appending: false }
      ctx.checks.push(() => {
        if (entry.appending) stableFiles(ctx, entry.history); else stableHistory(ctx, entry.history)
        pointerMatches(readPointer(ctx, baseDir), entry.history)
      })
      capturePreparationIndustryMap(entry)
      if (!recovered) {
        entry.readContext = createNativeReadContext({ podcastDir: root, episodeArg: `ep${history.request.episode}`,
          assertFresh: ctx.guard, ownedFiles: entry.creatingFiles, ownedDirectories: ctx.scope.createdDirs, namespaces: entry.namespaces,
          resourceLedger: ctx.scope.resourceLedger })
        // The context is a child of the writer transaction and shares its non-refundable ledger.
        ctx.readContext = entry.readContext
        const brief = buildNativeCoworkBrief({ context: entry.readContext, podcastDir: root, episodeArg: `ep${history.request.episode}`, phase: 'research' })
        ctx.guard()
        if (!equal(brief.industry_map ?? null, entry.industryMapBinding)) unknown('builder differs from original held industry map capture')
        entry.brief = brief; entry.briefBytes = jsonBytes(brief)
        for (const item of brief.required_inputs) captureSource(entry, item.path, item)
        initializePreparationReadView(entry)
        ctx.checks.push(() => { for (const snapshot of entry.sources.values()) ctx.scope.unchanged(snapshot) })
        const value = { schema: 'podcast-native-writer-intent/v4', operation: 'prepare-research', writer_ref: writerRef,
          request: history.request, observed_at: entry.observedAt, previous_record_ref: history.recordSnapshot.ref,
          preparation: { phase: 'research', output_root: output.path }, phase_ref: null, packet_ref: null, provider_ref: null, cancel: null }
        const snapshot = writeOnce(ctx, baseDir, 'intent.json', value, { keep: true })
        entry.intent = { snapshot, value: parse(snapshot) }
        ctx.scope.unchanged(snapshot)
        if (!equal(entry.intent.value, value)) unknown('durable preparation readback')
      } else {
        entry.packet = recovered; for (const snapshot of recovered.snapshots) entry.outputs.push(snapshot)
        ctx.checks.push(() => checkPacketSnapshot(ctx, recovered))
        recoverPreparationGuard(entry)
      }
      PREPARATIONS.set(handle, entry); held.handles.add(handle)
      ctx.checks.push(() => freshPreparation(entry)); ctx.retain(); ctx.guard()
      return Object.freeze({ preparation_handle: handle, observed_at: entry.observedAt, intent_ref: copy(entry.intent.snapshot.ref) })
    })
  } catch (error) { throw critical(error, 'NATIVE_WRITER_PREPARATION_INVALID') }
}

export async function materializeNativeResearchPreparation(input) {
  let entry, handle
  try {
    const args = options(input, ['podcastDir', 'preparationHandle', 'permit'], ['podcastDir', 'preparationHandle', 'permit'], 'NATIVE_WRITER_PREPARATION_INVALID')
    handle = args.preparationHandle; entry = preparation(assertRoot(args.podcastDir), handle, args.permit)
    const ctx = entry.ctx; ctx.guard()
    if (entry.materialized) return copy(entry.materialized)
    acquirePreparationGuard(entry)
    const episode = `ep${entry.history.request.episode}`
    const methodRoles = new Map()
    const mechanics = Object.freeze({
      assertFresh: () => { ctx.guard(); return preparationReadView(entry) },
      writeResearchBrief: bytes => {
        if (!Buffer.from(bytes).equals(entry.briefBytes)) unknown('original brief payload changed')
        const made = writePreparationResearchBrief(entry, entry.briefBytes)
        entry.sources.set(`${episode}/cowork/brief.research.json`, made.snapshot); return made.changed
      },
      ensureMethodDirectory: () => { ctx.guard(); ctx.scope.dir(path.join(ctx.root, episode, 'cowork/method-snapshots'), { create: true, guard: ctx.guard }); ctx.guard() },
      writeMethodSnapshot: input => {
        const args = fields(input, ['role', 'bytes'], ['role', 'bytes'], 'NATIVE_WRITER_PREPARATION_INVALID')
        const source = methodRoles.get(args.role)
        if (!source || !Buffer.from(args.bytes).equals(source.raw)) unknown('original method role/bytes')
        const relative = `${episode}/cowork/method-snapshots/${sha(source.raw)}.bin`
        const made = writePreparationBytes(entry, path.join(ctx.root, relative), source.raw); entry.sources.set(relative, made.snapshot)
      },
      writeMethodManifest: bytes => {
        let value
        try { value = parseNativeJson(Buffer.from(bytes), { code: 'NATIVE_WRITER_PACKET_INVALID' }) } catch (error) { throw critical(error, 'NATIVE_WRITER_PACKET_INVALID') }
        if (value.episode !== episode || value.brief_sha256 !== sha(entry.briefBytes) || !Array.isArray(value.inputs)) unknown('method manifest binding')
        const allowed = new Set(boundMethodRolesFor(episode))
        const expected = entry.brief.required_inputs.filter(item => allowed.has(item.role)).map(item => ({ role: item.role, source_path: item.path, sha256: item.sha256, bytes: item.bytes, snapshot_path: `${episode}/cowork/method-snapshots/${item.sha256}.bin` })).sort((a, b) => compareText(a.role, b.role))
        if (!equal(value.inputs, expected)) unknown('complete method role population')
        for (const item of value.inputs) { const source = methodRoles.get(item.role); if (!source || item.sha256 !== sha(source.raw) || item.bytes !== source.raw.length || item.source_path !== entry.brief.required_inputs.find(row => row.role === item.role).path || item.snapshot_path !== `${episode}/cowork/method-snapshots/${item.sha256}.bin`) unknown('method manifest member') }
        const relative = `${episode}/cowork/method-snapshots/manifest.json`, made = writePreparationBytes(entry, path.join(ctx.root, relative), Buffer.from(bytes)); entry.sources.set(relative, made.snapshot)
      },
      writeSourceFreeze: bytes => {
        const raw = Buffer.from(bytes); let value
        try { value = parseNativeJson(raw, { code: 'NATIVE_WRITER_PACKET_INVALID' }) } catch (error) { throw critical(error, 'NATIVE_WRITER_PACKET_INVALID') }
        if (value.schema_version !== 'podcast-source-freeze/v1' || value.episode !== episode || value.air_date !== entry.history.request.air_date || value.brief_research_sha256 !== sha(entry.briefBytes)) unknown('source freeze binding')
        const relative = `${episode}/cowork/source-freeze.json`, made = writePreparationBytes(entry, path.join(ctx.root, relative), raw); entry.sources.set(relative, made.snapshot)
      },
    })
    ctx.guard(); const built = buildNativeCoworkBrief({ context: entry.readContext, podcastDir: ctx.root, episodeArg: episode, phase: 'research' }); ctx.guard()
    if (!jsonBytes(built).equals(entry.briefBytes)) unknown('producer changed after begin')
    for (const item of built.required_inputs) methodRoles.set(item.role, captureSource(entry, item.path, item))
    writeCoworkBrief({ podcastDir: ctx.root, brief: built }, mechanics); ctx.guard()
    const checked = checkNativeCoworkBrief({ context: entry.readContext, podcastDir: ctx.root, episodeArg: episode, phase: 'research' }); ctx.guard()
    if (!checked.ok) unknown('original research checker rejected')
    const registry = parse(ctx.scope.read(ctx.rootDir, 'episode-registry.json', { keep: true }))
    const safeFile = (base, relative) => {
      if (base !== ctx.root) unknown('freeze source root')
      const snapshot = captureSource(entry, relative); ctx.scope.unchanged(snapshot); return fdPath(snapshot.fd)
    }
    freezeResearchSources({ root: ctx.root, episode, entry: registry.episodes[episode], windowId: 'NATIVE_P0', attempt: 1,
      sourceFreezeFile: path.join(ctx.root, episode, 'cowork/source-freeze.json'), safeFile,
      fingerprint: (base, relative) => { if (base !== ctx.root) unknown('fingerprint root'); return sha(captureSource(entry, relative).raw) }, record: () => {} }, mechanics)
    ctx.guard()
    const reference = relative => { const snapshot = captureSource(entry, relative); return { path: relative, bytes: snapshot.raw.length, sha256: sha(snapshot.raw) } }
    const methodRef = reference(`${episode}/cowork/method-snapshots/manifest.json`)
    const methods = parseNativeJson(entry.sources.get(methodRef.path).raw, { code: 'NATIVE_WRITER_PACKET_INVALID' })
    const sources = built.required_inputs.map(({ role, path, bytes, sha256, producer_lane }) => ({ role, path, bytes, sha256, producer_lane })).sort((a, b) => compareText(a.role, b.role))
    const manifest = { schema: 'podcast-native-phase-packet/v1', phase: 'research', owner_ref: entry.writerRef,
      core: { episode, air_date: entry.history.request.air_date, slot_type: entry.history.request.slot_type, mode: entry.history.request.mode,
        observed_at: entry.observedAt, research_brief: reference(`${episode}/cowork/brief.research.json`), writing_brief: null,
        source_freeze: reference(`${episode}/cowork/source-freeze.json`), method_manifest: methodRef, method_inputs: methods.inputs, sources, research_stage: [] }, parent_phase_receipt_ref: null }
    const packetId = digest(manifest), packetRoot = path.join(entry.outputRoot, packetId)
    const wanted = new Map()
    for (const item of [manifest.core.research_brief, manifest.core.source_freeze, methodRef, ...methods.inputs.map(row => ({ path: row.snapshot_path, bytes: row.bytes, sha256: row.sha256 })), ...sources]) {
      const value = { path: item.path, bytes: item.bytes, sha256: item.sha256 }
      if (wanted.has(item.path) && !equal(wanted.get(item.path), value)) unknown('conflicting packet role')
      wanted.set(item.path, value)
    }
    for (const item of [...wanted.values()].sort((a, b) => compareText(a.path, b.path))) {
      const source = captureSource(entry, item.path, item)
      writePreparationBytes(entry, path.join(packetRoot, 'files', item.path), source.raw)
    }
    const manifestBytes = jsonBytes(manifest), manifestPath = path.join(packetRoot, 'manifest.json')
    const publication = writePreparationBytes(entry, manifestPath, manifestBytes)
    const packetRef = freeze({ packet_id: packetId, manifest_ref: copy(publication.snapshot.ref) })
    const phaseRef = freeze({ schema: 'podcast-native-phase-ref/v1', owner_id: entry.writerRef.owner_id,
      request_sha256: entry.writerRef.request_sha256, phase: 'research', packet_ref: packetRef, parent_phase_receipt_ref: null })
    entry.packet = packetSnapshot(ctx, entry.history, phaseRef, entry.observedAt)
    entry.materialized = { phase_ref: phaseRef, packet_ref: packetRef }
    ctx.guard(); return copy(entry.materialized)
  } catch (error) { const primary = critical(error, 'NATIVE_WRITER_PREPARATION_INVALID'); if (entry) invalidatePreparation(handle, primary); throw primary }
}

export async function freezeNativeResearchPacket(input) {
  let entry, handle
  try {
    const args = options(input, ['podcastDir', 'writerRef', 'phaseRef', 'preparationHandle', 'permit'], ['podcastDir', 'writerRef', 'phaseRef', 'preparationHandle', 'permit'], 'NATIVE_WRITER_PREPARATION_INVALID')
    handle = args.preparationHandle; entry = preparation(assertRoot(args.podcastDir), handle, args.permit)
    if (!entry.materialized || !equal(entry.writerRef, args.writerRef) || !equal(entry.materialized.phase_ref, args.phaseRef)) fail('NATIVE_WRITER_PREPARATION_INVALID')
    const ctx = entry.ctx; ctx.guard()
    const packet = packetSnapshot(ctx, entry.history, args.phaseRef, entry.observedAt); checkPacketSnapshot(ctx, packet)
    ctx.checks.push(() => checkPacketSnapshot(ctx, packet))
    let after = entry.history
    if (!entry.recovery) {
      entry.appending = true
      const completed = transition(ctx, entry.baseDir, entry.history, 'prepare-research', 'SOURCE_FROZEN', {
        phase_ref: args.phaseRef, packet_ref: args.phaseRef.packet_ref, provider_ref: null }, null, entry.intent)
      after = completed.history; entry.history = after; entry.appending = false
    }
    // Keep every source and the original episode guard fresh through full
    // after-state acceptance and the exact own intent unlink. Only that known
    // unlink calibrates the held intent's nlink/ctime for guard release.
    finishPhase(ctx, entry.baseDir, after, entry.intent, entry)
    releasePreparationGuard(entry)
    ctx.guard()
    const result = freeze({ status: 'NATIVE_RESEARCH_SOURCE_FROZEN', writer_ref: copy(entry.writerRef), phase_ref: copy(after.record.phase_ref), packet_ref: copy(after.record.packet_ref), observed_at: after.record.observed_at })
    invalidatePreparation(handle); return result
  } catch (error) { const primary = critical(error, 'NATIVE_WRITER_PREPARATION_INVALID'); if (entry) invalidatePreparation(handle, primary); throw primary }
}

async function advanceWriter(input, start) {
  const required = start ? ['podcastDir', 'writerRef', 'packetRef', 'providerRef'] : ['podcastDir', 'writerRef', 'packetRef']
  const args = options(input, required, required, start ? 'NATIVE_WRITER_PROVIDER_INVALID' : 'NATIVE_WRITER_PACKET_INVALID')
  const root = assertRoot(args.podcastDir), writerRef = ownWire(args.writerRef, REF_KEYS, validateRef, 'NATIVE_WRITER_REF_INVALID')
  const packetRef = ownWire(args.packetRef, PACKET_REF_KEYS, validatePacketRef, 'NATIVE_WRITER_PACKET_INVALID')
  const providerRef = start ? ownWire(args.providerRef, PROVIDER_REF_KEYS, validateProviderRef, 'NATIVE_WRITER_PROVIDER_INVALID') : null
  return withNativeWriterMutex({ podcastDir: root }, permit => inContext(root, permit, ctx => {
    const baseDir = journal(ctx); if (!baseDir) unknown('missing journal')
    let history = loadHistory(ctx, writerRef.request_id, writerRef)
    if (!equal(history.record.packet_ref, packetRef)) fail('NATIVE_WRITER_PACKET_CONFLICT')
    const source = history.records.find(row => row.value.state === 'SOURCE_FROZEN'); if (!source) unknown('research not frozen')
    const packet = packetSnapshot(ctx, history, history.record.phase_ref, source.value.observed_at)
    ctx.checks.push(() => checkPacketSnapshot(ctx, packet))
    const pending = readIntent(ctx, baseDir), operation = start ? 'start-research' : 'grant-research'
    if (history.record.state !== 'SOURCE_FROZEN') assertPreparationGuardAbsent(ctx, history)
    if (pending) {
      const finalState = start ? 'STARTED' : 'GRANTED'
      if (history.record.state !== finalState || pending.value.operation !== operation || start && !equal(history.record.provider_ref, providerRef)) unknown('partial transition')
      finishPhase(ctx, baseDir, history, pending)
    }
    if (!start && ['GRANTED', 'STARTED'].includes(history.record.state)) return freeze({ status: 'WRITER_REUSED', writer_ref: copy(writerRef), packet_ref: copy(packetRef), observed_at: history.records.find(row => row.value.state === 'GRANTED').value.observed_at })
    if (start && history.record.state === 'STARTED') {
      if (!equal(history.record.provider_ref, providerRef)) fail('NATIVE_WRITER_PROVIDER_CONFLICT')
      return freeze({ status: 'WRITER_REUSED', writer_ref: copy(writerRef), observed_at: history.record.observed_at })
    }
    admission(ctx, history.request); pointerMatches(readPointer(ctx, baseDir), history)
    if (history.record.state !== (start ? 'GRANTED' : 'SOURCE_FROZEN') || readIntent(ctx, baseDir)) unknown('transition prestate')
    cleanupRetiredPreparationGuard(ctx, baseDir, history, packet)
    ctx.checks.push(() => assertPreparationGuardAbsent(ctx, history))
    const done = transition(ctx, baseDir, history, operation, start ? 'STARTED' : 'GRANTED', {
      phase_ref: history.record.phase_ref, packet_ref: packetRef, provider_ref: providerRef })
    finishPhase(ctx, baseDir, done.history, done.intent)
    return start ? freeze({ status: 'WRITER_STARTED', writer_ref: copy(writerRef), observed_at: done.history.record.observed_at })
      : freeze({ status: 'WRITER_GRANTED', writer_ref: copy(writerRef), packet_ref: copy(packetRef), observed_at: done.history.record.observed_at })
  }))
}
export async function grantNativeWriter(input) { try { return await advanceWriter(input, false) } catch (error) { throw critical(error, 'NATIVE_WRITER_PACKET_INVALID') } }
export async function startNativeWriter(input) { try { return await advanceWriter(input, true) } catch (error) { throw critical(error, 'NATIVE_WRITER_PROVIDER_INVALID') } }

END_WHOLE_SOURCE

BEGIN_WHOLE_SOURCE podcast/tools/lib/podcast-native-phases.mjs bytes=22456 sha256=c324784ae404b9166d12036891a73f523c14b9589020e348241112ef0e76c53d
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { NativePhaseError } from './podcast-native-errors.mjs'
export { NativePhaseError } from './podcast-native-errors.mjs'
import * as writer from './podcast-native-writer.mjs'
import { buildNativeCoworkBrief, CoworkBriefError } from '../build-cowork-brief.mjs'
import {
  createNativeReadContext, assertNativeReadContext, releaseNativeReadContext,
  nativeReadSourceSnapshot, isNativeReadContextError,
  createNativeResourceLedger, releaseNativeResourceLedger, reserveNativeResource,
  commitNativeResource, cancelNativeResource, chargeNativeResourceContent,
} from './podcast-native-read-context.mjs'
import { isDeepStrictEqual as equal } from 'node:util'
import { AUTHORITY_BINDING_FILE, AUTHORITY_ANCHOR_FILE, resolveFixedAuthorityRoot, resolveStagingRoot } from './podcast-web-session.mjs'
import { parseNativeJson } from './podcast-native-json.mjs'
import { validateNativeResearchPacket } from './podcast-native-research-packet.mjs'

const SHA = /^[a-f0-9]{64}$/u
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const fail = (code, detail = '', cause) => { throw new NativePhaseError(code, detail, cause) }

function fields(value, required, code) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(code)
  const keys = Reflect.ownKeys(value)
  if (keys.length !== required.length || keys.some(key => typeof key !== 'string' || !required.includes(key))) fail(code)
  for (const key of keys) { const descriptor = Object.getOwnPropertyDescriptor(value, key); if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) fail(code) }
  return value
}
function root(value) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || path.resolve(value) !== value || path.basename(value) !== 'podcast' || value.includes('\0')) fail('NATIVE_PHASE_ROOT_INVALID')
  return value
}
function safeRelative(value) {
  if (typeof value !== 'string' || value.startsWith('/') || value.includes('\0') || value.split('/').some(part => !part || part === '.' || part === '..')) fail('NATIVE_PHASE_PACKET_INVALID')
  return value
}
const signature = stat => ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeNs', 'ctimeNs', 'nlink'].map(key => String(stat[key])).join(':')
class ReadScope {
  constructor(resourceLedger) { this.ownsResourceLedger = resourceLedger === undefined; this.resourceLedger = resourceLedger ?? createNativeResourceLedger(Object.freeze({ kind: 'phase-read' })); this.dirs = new Map(); this.files = []; this.fds = []; this.byPath = new Map(); this.inventories = [] }
  verify() {
    for (const dir of this.dirs.values()) {
      const held = fs.fstatSync(dir.fd), named = fs.lstatSync(dir.parent ? `/proc/self/fd/${dir.parent.fd}/${dir.name}` : '/')
      if (!held.isDirectory() || !named.isDirectory() || held.dev !== dir.dev || held.ino !== dir.ino || named.dev !== dir.dev || named.ino !== dir.ino || fs.readlinkSync(`/proc/self/fd/${dir.fd}`) !== dir.path) fail('NATIVE_PHASE_PACKET_INVALID', 'ancestor generation')
    }
    for (const file of this.files) {
      if (signature(fs.fstatSync(file.fd, { bigint: true })) !== file.generation ||
          signature(fs.lstatSync(`/proc/self/fd/${file.dir.fd}/${file.name}`, { bigint: true })) !== file.generation) fail('NATIVE_PHASE_PACKET_INVALID', 'file generation')
    }
    for (const item of this.inventories) {
      if (signature(fs.fstatSync(item.dir.fd, { bigint: true })) !== item.generation ||
          !equal(fs.readdirSync(`/proc/self/fd/${item.dir.fd}`).sort(), item.names)) fail('NATIVE_PHASE_PACKET_INVALID', 'directory inventory changed')
    }
  }
  directory(absolute) {
    if (typeof absolute !== 'string' || !path.isAbsolute(absolute) || path.resolve(absolute) !== absolute || absolute.includes('\0')) fail('NATIVE_PHASE_PACKET_INVALID')
    if (this.dirs.has(absolute)) { this.verify(); return this.dirs.get(absolute) }
    const parent = absolute === '/' ? null : this.directory(path.dirname(absolute)), name = absolute === '/' ? '' : path.basename(absolute)
    const namedPath = parent ? `/proc/self/fd/${parent.fd}/${name}` : '/'
    const before = fs.lstatSync(namedPath)
    if (!before.isDirectory() || before.isSymbolicLink()) fail('NATIVE_PHASE_PACKET_INVALID', 'directory')
    const reservation = reserveNativeResource(this.resourceLedger, 'directory'); let fd
    try { fd = fs.openSync(namedPath, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) }
    catch (error) { cancelNativeResource(this.resourceLedger, reservation); throw error }
    this.fds.push(fd)
    const after = fs.fstatSync(fd), named = fs.lstatSync(namedPath)
    if (after.dev !== before.dev || after.ino !== before.ino || named.dev !== after.dev || named.ino !== after.ino || fs.readlinkSync(`/proc/self/fd/${fd}`) !== absolute) fail('NATIVE_PHASE_PACKET_INVALID', 'directory swap')
    commitNativeResource(this.resourceLedger, reservation, after)
    const dir = { path: absolute, parent, name, fd, dev: after.dev, ino: after.ino }; this.dirs.set(absolute, dir); this.verify(); return dir
  }
  read(absolute) {
    if (this.byPath.has(absolute)) { this.verify(); return Buffer.from(this.byPath.get(absolute).raw) }
    const dir = this.directory(path.dirname(absolute)), name = path.basename(absolute), file = `/proc/self/fd/${dir.fd}/${name}`
    this.verify(); const named = fs.lstatSync(file, { bigint: true })
    if (!named.isFile() || named.nlink !== 1n) fail('NATIVE_PHASE_PACKET_INVALID', 'regular file required')
    const reservation = reserveNativeResource(this.resourceLedger, 'file'); let fd
    try { fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) }
    catch (error) { cancelNativeResource(this.resourceLedger, reservation); throw error }
    this.fds.push(fd)
    const before = fs.fstatSync(fd, { bigint: true }), generation = signature(before)
    if (generation !== signature(named) || fs.readlinkSync(`/proc/self/fd/${fd}`) !== absolute || before.size > BigInt(Number.MAX_SAFE_INTEGER)) fail('NATIVE_PHASE_PACKET_INVALID', 'file identity')
    commitNativeResource(this.resourceLedger, reservation, before); chargeNativeResourceContent(this.resourceLedger, before)
    const size = Number(before.size), raw = Buffer.alloc(size); let offset = 0
    while (offset < size) { const count = fs.readSync(fd, raw, offset, size - offset, offset); if (!count) fail('NATIVE_PHASE_PACKET_INVALID', 'incomplete bytes'); offset += count }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, size) !== 0 || signature(fs.fstatSync(fd, { bigint: true })) !== generation || signature(fs.lstatSync(file, { bigint: true })) !== generation) fail('NATIVE_PHASE_PACKET_INVALID', 'readback drift')
    const snapshot = { fd, dir, name, generation, raw: Buffer.from(raw) }
    this.files.push(snapshot); this.byPath.set(absolute, snapshot); this.verify(); return raw
  }
  list(absolute) {
    const dir = this.directory(absolute); this.verify()
    const generation = signature(fs.fstatSync(dir.fd, { bigint: true })), names = fs.readdirSync(`/proc/self/fd/${dir.fd}`).sort()
    if (signature(fs.fstatSync(dir.fd, { bigint: true })) !== generation) fail('NATIVE_PHASE_PACKET_INVALID', 'directory enumeration drift')
    this.inventories.push({ dir, generation, names }); this.verify(); return names
  }
  close(primary) { let secondary; for (const fd of this.fds.reverse()) { try { fs.closeSync(fd) } catch (error) { secondary ??= error } } this.fds=[]; if (this.ownsResourceLedger) try { releaseNativeResourceLedger(this.resourceLedger) } catch (error) { secondary ??= error }; if (!primary && secondary) throw new NativePhaseError('NATIVE_PHASE_PACKET_INVALID', 'packet close failed', secondary) }
}
function intentFile(state) { return path.join(path.dirname(path.dirname(path.dirname(state.request_ref.path))), 'intent.json') }
function pendingIntent(scope, state) {
  try { return parseNativeJson(scope.read(intentFile(state)), { code: 'NATIVE_PHASE_PACKET_INVALID' }) }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
}
function cloneFrozen(value) {
  const copy = structuredClone(value); const freeze = item => { if (item && typeof item === 'object') { Object.values(item).forEach(freeze); Object.freeze(item) } }; freeze(copy); return copy
}
function requireWriter(name) {
  if (typeof writer[name] !== 'function') fail('NATIVE_PHASE_WRITER_API_UNAVAILABLE', name)
  return writer[name]
}
function heldWriterState(args, scope, permit) {
  const ref = fields(args.writerRef, ['schema', 'owner_id', 'request_id', 'request_sha256', 'authority_binding_id', 'subject_id'], 'NATIVE_PHASE_PACKET_INVALID')
  if (typeof ref.request_id !== 'string' || !/^\d{8}T\d{6}Z-[a-z0-9]{6,32}$/u.test(ref.request_id)) fail('NATIVE_PHASE_PACKET_INVALID', 'writer request path')
  scope.directory(args.podcastDir)
  const binding = parseNativeJson(scope.read(path.join(args.podcastDir, AUTHORITY_BINDING_FILE)), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  const location = resolveFixedAuthorityRoot({ podcastDir: args.podcastDir }); scope.verify()
  const anchor = parseNativeJson(scope.read(path.join(location.authority_root, AUTHORITY_ANCHOR_FILE)), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  if (binding.authority_root !== location.authority_root || binding.binding_id !== ref.authority_binding_id ||
      anchor.binding_id !== ref.authority_binding_id || anchor.authority_root !== location.authority_root) fail('NATIVE_PHASE_PACKET_INVALID', 'held authority binding')
  const base = path.join(location.authority_root, 'native-writer'), owner = path.join(base, 'requests', ref.request_id)
  if (!equal(scope.list(owner), ['events', 'records', 'request.json'])) fail('NATIVE_PHASE_PACKET_INVALID', 'held owner inventory')
  const requestPath = path.join(owner, 'request.json'), request = parseNativeJson(scope.read(requestPath), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  const recordNames = scope.list(path.join(owner, 'records')), eventNames = scope.list(path.join(owner, 'events'))
  const expected = Array.from({ length: recordNames.length }, (_, index) => String(index + 1).padStart(8, '0') + '.json')
  if (!recordNames.length || recordNames.length > 5 || !equal(recordNames, expected) || !equal(eventNames, expected)) fail('NATIVE_PHASE_PACKET_INVALID', 'held history inventory')
  for (const name of recordNames) { scope.read(path.join(owner, 'records', name)); scope.read(path.join(owner, 'events', name)) }
  const recordPath = path.join(owner, 'records', recordNames.at(-1)), eventPath = path.join(owner, 'events', eventNames.at(-1))
  const record = parseNativeJson(scope.read(recordPath), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  const event = parseNativeJson(scope.read(eventPath), { code: 'NATIVE_PHASE_PACKET_INVALID' })
  if (record.state !== 'CANCELLED') {
    scope.list(base)
    scope.read(path.join(base, 'active.json'))
    try { scope.read(path.join(base, 'intent.json')) } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  scope.verify()
  const state = writer.readNativeWriter({ podcastDir: args.podcastDir, writerRef: ref, ...(permit === undefined ? {} : { permit }) })
  scope.verify()
  const matches = (value, absolute) => {
    fields(value, ['path', 'bytes', 'sha256'], 'NATIVE_PHASE_PACKET_INVALID')
    const held = scope.byPath.get(absolute)
    if (!held || value.path !== absolute || value.bytes !== held.raw.length || value.sha256 !== sha(held.raw)) fail('NATIVE_PHASE_PACKET_INVALID', 'W returned a different held original')
  }
  matches(state.request_ref, requestPath); matches(state.record_ref, recordPath); matches(state.event_ref, eventPath)
  if (!equal(state.writer_ref, ref) || !equal(state.request, request) || !equal(record.writer_ref, ref) ||
      !equal(record.request_ref, state.request_ref) || !equal(record.event_ref, state.event_ref) ||
      state.state !== record.state || state.sequence !== record.sequence || state.observed_at !== record.observed_at ||
      event.state !== record.state || event.sequence !== record.sequence || event.observed_at !== record.observed_at ||
      event.owner_id !== ref.owner_id || event.request_sha256 !== ref.request_sha256) fail('NATIVE_PHASE_PACKET_INVALID', 'held W state binding')
  if (state.schema === 'podcast-native-writer-read/v4') for (const key of ['phase_ref', 'packet_ref', 'grant_packet_ref', 'provider_ref']) {
    if (!equal(state[key], record[key])) fail('NATIVE_PHASE_PACKET_INVALID', 'held W phase binding')
  }
  scope.verify(); return state
}
function packetSnapshot(args, state, scope) {
  const { stagingRoot, phaseRef } = args
  fields(phaseRef, ['schema', 'owner_id', 'request_sha256', 'phase', 'packet_ref', 'parent_phase_receipt_ref'], 'NATIVE_PHASE_PACKET_INVALID')
  const packetRef = phaseRef.packet_ref
  fields(packetRef, ['packet_id', 'manifest_ref'], 'NATIVE_PHASE_PACKET_INVALID')
  if (!SHA.test(packetRef.packet_id)) fail('NATIVE_PHASE_PACKET_INVALID')
  fields(packetRef.manifest_ref, ['path', 'bytes', 'sha256'], 'NATIVE_PHASE_PACKET_INVALID')
  const packetDir = path.join(stagingRoot, packetRef.packet_id), manifestPath = path.join(packetDir, 'manifest.json')
  if (packetRef.manifest_ref.path !== manifestPath) fail('NATIVE_PHASE_PACKET_INVALID')
  const manifestBytes = scope.read(manifestPath)
  if (manifestBytes.length !== packetRef.manifest_ref.bytes || sha(manifestBytes) !== packetRef.manifest_ref.sha256) fail('NATIVE_PHASE_PACKET_INVALID')
  const manifest = parseNativeJson(manifestBytes, { code: 'NATIVE_PHASE_PACKET_INVALID' })
  let observedAt
  if (state.schema === 'podcast-native-writer-read/v4') {
    if (!equal(state.phase_ref, phaseRef)) fail('NATIVE_PHASE_PACKET_INVALID', 'original frozen phase')
    const recordPath = path.join(path.dirname(state.request_ref.path), 'records/00000002.json')
    const frozen = parseNativeJson(scope.read(recordPath), { code: 'NATIVE_PHASE_PACKET_INVALID' })
    if (frozen.schema !== 'podcast-native-writer-record/v4' || frozen.state !== 'SOURCE_FROZEN' || !equal(frozen.phase_ref, phaseRef)) fail('NATIVE_PHASE_PACKET_INVALID', 'original frozen record')
    observedAt = frozen.observed_at
  } else {
    const pending = pendingIntent(scope, state)
    if (!pending || pending.schema !== 'podcast-native-writer-intent/v4' || pending.operation !== 'prepare-research' ||
        !equal(pending.writer_ref, args.writerRef) || !equal(pending.request, state.request) || pending.preparation?.output_root !== stagingRoot) fail('NATIVE_PHASE_PACKET_INVALID', 'original preparation intent')
    observedAt = pending.observed_at
  }
  if (manifest.core?.observed_at !== observedAt) fail('NATIVE_PHASE_PACKET_INVALID', 'original intent time')
  const memberSnapshots = [], filesRoot = path.join(packetDir, 'files')
  const visit = (directory, relative = '') => {
    const dir = scope.directory(directory); scope.verify()
    for (const name of scope.list(dir.path)) {
      safeRelative(name); const relativePath = relative ? relative + '/' + name : name
      const target = path.join(directory, name), stat = fs.lstatSync(`/proc/self/fd/${dir.fd}/${name}`)
      if (stat.isDirectory() && !stat.isSymbolicLink()) visit(target, relativePath)
      else memberSnapshots.push({ path: relativePath, bytes: scope.read(target) })
    }
  }
  const packetDirectory = scope.directory(packetDir)
  if (!equal(scope.list(packetDirectory.path), ['files', 'manifest.json'])) fail('NATIVE_PHASE_PACKET_INVALID', 'packet inventory')
  visit(filesRoot); scope.verify(); return { manifestBytes, memberSnapshots }
}

export function readNativePhasePacket(input) {
  const scope = new ReadScope(); let primary
  try {
    const args = fields(input, ['podcastDir', 'writerRef', 'phaseRef', 'stagingRoot'], 'NATIVE_PHASE_INPUT_INVALID')
    root(args.podcastDir)
    resolveStagingRoot({ outputRoot: args.stagingRoot, podcastDir: args.podcastDir, protectedRoots: [path.dirname(args.podcastDir)] })
    const state = heldWriterState(args, scope)
    const snapshot = packetSnapshot(args, state, scope)
    const checked = validateNativeResearchPacket({ request: state.request, writerRef: args.writerRef, phaseRef: args.phaseRef, ...snapshot })
    scope.verify()
    const result = cloneFrozen({ status: 'NATIVE_PHASE_PACKET_READ', writer_ref: args.writerRef, phase_ref: args.phaseRef, packet_ref: args.phaseRef.packet_ref, manifest: checked.manifest })
    scope.verify(); return result
  } catch (error) {
    if (isNativeReadContextError(error)) { primary = error; throw error }
    primary = error instanceof NativePhaseError || error instanceof writer.NativeWriterError ? error : new NativePhaseError('NATIVE_PHASE_PACKET_INVALID', 'packet read failed', error)
    throw primary
  } finally { scope.close(primary) }
}

export async function prepareNativePhasePacket(input) {
  try {
    const args = fields(input, ['podcastDir', 'writerRef', 'phase', 'outputRoot'], 'NATIVE_PHASE_INPUT_INVALID')
    root(args.podcastDir); if (args.phase !== 'research') fail('NATIVE_PHASE_NOT_AUTHORIZED')
    resolveStagingRoot({ outputRoot: args.outputRoot, podcastDir: args.podcastDir, protectedRoots: [path.dirname(args.podcastDir)] })
    return await writer.withNativeWriterMutex({ podcastDir: args.podcastDir }, async permit => {
      const resourceLedger = writer.nativeWriterResourceLedger(permit)
      const state = writer.readNativeWriter({ podcastDir: args.podcastDir, writerRef: args.writerRef, permit })
      const scope = new ReadScope(resourceLedger); let pending, primary
      try { pending = pendingIntent(scope, state) } catch (error) { primary = error; throw error } finally { scope.close(primary) }
      if (state.state !== 'PREPARING') {
        if (!['SOURCE_FROZEN', 'GRANTED', 'STARTED'].includes(state.state) || !state.phase_ref || packetRoot(state.phase_ref) !== args.outputRoot) fail('NATIVE_PHASE_PACKET_INVALID', 'phase output conflict')
        if (!pending) {
          const checked = readNativePhasePacket({ podcastDir: args.podcastDir, writerRef: args.writerRef, phaseRef: state.phase_ref, stagingRoot: args.outputRoot })
          return cloneFrozen({ status: 'NATIVE_RESEARCH_PACKET_READY', writer_ref: args.writerRef, phase_ref: state.phase_ref, packet_ref: state.packet_ref, observed_at: checked.manifest.core.observed_at, air_date: state.request.air_date })
        }
        if (state.state !== 'SOURCE_FROZEN' || pending.operation !== 'prepare-research') throw new writer.NativeWriterError('NATIVE_WRITER_OWNERSHIP_UNKNOWN', 'partial phase transition')
      } else {
        if (pending) throw new writer.NativeWriterError('NATIVE_WRITER_OWNERSHIP_UNKNOWN', 'pending preparation')
        const diagnosticScope = new ReadScope(resourceLedger); let context, diagnosticPrimary
        try {
          const observedState = heldWriterState(args, diagnosticScope, permit)
          if (!equal(state, observedState)) fail('NATIVE_PHASE_PACKET_INVALID', 'diagnostic writer changed under mutex')
          context = createNativeReadContext({ podcastDir: args.podcastDir, episodeArg: `ep${state.request.episode}`,
            assertFresh: () => diagnosticScope.verify(), ownedFiles: new Map(), ownedDirectories: new Map(), namespaces: new Map(), resourceLedger })
          try {
            const brief = buildNativeCoworkBrief({ context, podcastDir: args.podcastDir, episodeArg: `ep${state.request.episode}`, phase: 'research' })
            if (!Array.isArray(brief.required_inputs) || !brief.required_inputs.length) fail('NATIVE_PHASE_SOURCE_INVALID')
            assertNativeReadContext(context)
          } catch (error) {
            if (isNativeReadContextError(error) || error instanceof NativePhaseError || error instanceof writer.NativeWriterError) throw error
            // Only the original business missing-input error and the same
            // context's retained initial absence may become WAITING_SOURCE.
            const marker = ' 缺檔或無法讀取：', at = error instanceof CoworkBriefError ? error.message.indexOf(marker) : -1
            if (at >= 0) {
              const relative = error.message.slice(at + marker.length).split('（')[0]
              safeRelative(relative); let missing = false
              try { nativeReadSourceSnapshot(context, relative) }
              catch (observed) { if (isNativeReadContextError(observed) || observed.code !== 'ENOENT') throw observed; missing = true }
              assertNativeReadContext(context)
              if (missing) return cloneFrozen({ status: 'WAITING_SOURCE', writer_ref: args.writerRef, state: state.state, phase: 'research', observed_at: state.observed_at, air_date: state.request.air_date, issues: [error.message] })
            }
            throw error
          }
        } catch (error) { diagnosticPrimary = error; throw error }
        finally {
          let cleanup
          try { diagnosticScope.close(diagnosticPrimary) } catch (error) { cleanup = error }
          if (context) { try { releaseNativeReadContext(context) } catch (error) { cleanup ??= error } }
          if (!diagnosticPrimary && cleanup) throw cleanup
        }
      }
      const begun = requireWriter('beginNativeResearchPreparation')({ podcastDir: args.podcastDir, writerRef: args.writerRef, outputRoot: args.outputRoot, permit })
      const made = await requireWriter('materializeNativeResearchPreparation')({ podcastDir: args.podcastDir, preparationHandle: begun.preparation_handle, permit })
      readNativePhasePacket({ podcastDir: args.podcastDir, writerRef: args.writerRef, phaseRef: made.phase_ref, stagingRoot: args.outputRoot })
      const frozen = await requireWriter('freezeNativeResearchPacket')({ podcastDir: args.podcastDir, writerRef: args.writerRef, phaseRef: made.phase_ref, preparationHandle: begun.preparation_handle, permit })
      return cloneFrozen({ status: 'NATIVE_RESEARCH_PACKET_READY', writer_ref: args.writerRef, phase_ref: frozen.phase_ref, packet_ref: frozen.packet_ref, observed_at: frozen.observed_at, air_date: state.request.air_date })
    })
  } catch (error) {
    if (isNativeReadContextError(error) || error instanceof NativePhaseError || error instanceof writer.NativeWriterError) throw error
    fail('NATIVE_PHASE_PREPARATION_FAILED', 'research preparation failed', error)
  }
}
function packetRoot(phaseRef) { return path.dirname(path.dirname(phaseRef.packet_ref.manifest_ref.path)) }

END_WHOLE_SOURCE

BEGIN_WHOLE_SOURCE podcast/tools/lib/industry-map-binding.mjs bytes=26231 sha256=6d56d85c14a8849dda0de83b41907e13d95fd2704eb7102c0c854df1b478bfc2
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { createRequire } from 'node:module'
import { createNativeResourceLedger, releaseNativeResourceLedger, reserveNativeResource,
  commitNativeResource, cancelNativeResource, chargeNativeResourceContent } from './podcast-native-read-context.mjs'
// Keep historical/Friday portable consumers independent of IMAP schema/Ajv.
// Node 24 require(esm) preserves the synchronous checker API; load only on use.
const require = createRequire(import.meta.url)
const helper = name => (...args) => require('../prepare-industry-map.mjs')[name](...args)
const contained = helper('contained'), read = helper('read'), write = helper('write')
const validPacket = helper('validPacket'), dateLabel = helper('dateLabel')
const protectEpisode = helper('protectEpisode'), withIndustryMapLock = helper('withIndustryMapLock')

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const json = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const present = (root, relative) => Boolean(fs.lstatSync(contained(root, relative), { throwIfNoEntry: false }))
const fail = reason => { throw Error(`IMAP_BINDING_${reason}`) }

const descriptorPath = descriptor => `/proc/self/fd/${descriptor}`
const generation = stat => [stat.dev, stat.ino, stat.mode, stat.uid, stat.gid,
  stat.size, stat.nlink, stat.mtimeNs, stat.ctimeNs].map(String).join(':')
const regular = stat => stat.isFile() && stat.nlink === 1n
const directoryIdentity = stat => [stat.dev, stat.ino, stat.mode, stat.uid, stat.gid].map(String).join(':')

// Private to the fixed IMAP resolver. Descriptors and namespace observations
// remain held until the complete business result has been verified.
class BindingReadScope {
  constructor(resourceLedger) {
    this.ownsResourceLedger = resourceLedger === undefined
    this.resourceLedger = resourceLedger ?? createNativeResourceLedger(Object.freeze({ kind: 'industry-map' }))
    this.descriptors = []; this.directories = new Map(); this.files = new Map()
    this.absent = []; this.listings = []
    this.transferredFiles = new Set(); this.transferredNamespaces = new Set()
  }
  open(podcastDir) {
    if (process.platform !== 'linux' || !fs.constants.O_NOFOLLOW || !fs.constants.O_NONBLOCK || !fs.constants.O_DIRECTORY) fail('READ_SCOPE_UNSUPPORTED')
    this.root = path.resolve(podcastDir)
    let parent = null
    for (const name of ['/', ...this.root.split('/').filter(Boolean)]) {
      const absolute = parent ? path.join(parent.path, name) : '/'
      const named = parent ? `${descriptorPath(parent.fd)}/${name}` : '/'
      const before = fs.lstatSync(named, { bigint: true })
      if (!before.isDirectory() || before.isSymbolicLink()) fail('READ_SCOPE_PARENT')
      const reservation = reserveNativeResource(this.resourceLedger, 'directory')
      let fd
      try { fd = fs.openSync(named, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) }
      catch (error) { cancelNativeResource(this.resourceLedger, reservation); throw error }
      this.descriptors.push(fd)
      const held = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(named, { bigint: true })
      if (!held.isDirectory() || generation(before) !== generation(held) || generation(held) !== generation(after)
        || fs.readlinkSync(descriptorPath(fd)) !== absolute) fail('READ_SCOPE_PARENT_DRIFT')
      commitNativeResource(this.resourceLedger, reservation, held)
      parent = { fd, path: absolute, named, stat: held }
      this.directories.set(absolute, parent)
    }
    this.rootDirectory = parent
  }
  parts(relative) {
    if (typeof relative !== 'string' || !relative || path.isAbsolute(relative)
      || relative.includes('\\') || relative.includes('\0') || relative.split('/').some(part => !part || part === '.' || part === '..')) fail('PATH_ESCAPE')
    return relative.split('/')
  }
  named(dir, name) { return `${descriptorPath(dir.fd)}/${name}` }
  stat(dir, name) {
    this.checkDirectory(dir)
    const namespace = generation(fs.fstatSync(dir.fd, { bigint: true }))
    try { return fs.lstatSync(this.named(dir, name), { bigint: true }) }
    catch (error) {
      if (error.code !== 'ENOENT') throw error
      if (namespace !== generation(fs.fstatSync(dir.fd, { bigint: true }))) fail('READ_SCOPE_NAMESPACE_DRIFT')
      this.absent.push({ dir, name, namespace }); return null
    }
  }
  directory(parts) {
    let dir = this.rootDirectory
    for (const name of parts) {
      const absolute = path.join(dir.path, name), cached = this.directories.get(absolute)
      if (cached) { this.checkDirectory(cached); dir = cached; continue }
      const before = this.stat(dir, name)
      if (!before) return null
      if (!before.isDirectory() || before.isSymbolicLink()) fail('READ_SCOPE_PARENT')
      const named = this.named(dir, name)
      const reservation = reserveNativeResource(this.resourceLedger, 'directory')
      let fd
      try { fd = fs.openSync(named, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) }
      catch (error) { cancelNativeResource(this.resourceLedger, reservation); throw error }
      this.descriptors.push(fd)
      const held = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(named, { bigint: true })
      if (!held.isDirectory() || generation(before) !== generation(held) || generation(held) !== generation(after)
        || fs.readlinkSync(descriptorPath(fd)) !== absolute) fail('READ_SCOPE_PARENT_DRIFT')
      commitNativeResource(this.resourceLedger, reservation, held)
      dir = { fd, path: absolute, named, stat: held }; this.directories.set(absolute, dir)
    }
    return dir
  }
  leaf(relative) {
    if (this.files.has(relative)) return this.files.get(relative)
    const parts = this.parts(relative), name = parts.pop(), dir = this.directory(parts)
    if (!dir) { this.files.set(relative, null); return null }
    const stat = this.stat(dir, name)
    if (!stat) { this.files.set(relative, null); return null }
    if (!regular(stat)) fail('READ_SCOPE_NOT_REGULAR')
    const file = { dir, name, stat, path: path.join(dir.path, name), fd: null, raw: null }
    this.files.set(relative, file); return file
  }
  present(relative) { return Boolean(this.leaf(relative)) }
  whole(fd, size) {
    if (size < 0n || size > BigInt(Number.MAX_SAFE_INTEGER)) fail('READ_SCOPE_SIZE')
    const stat = fs.fstatSync(fd, { bigint: true }); chargeNativeResourceContent(this.resourceLedger, stat)
    const bytes = Buffer.alloc(Number(size))
    let offset = 0
    while (offset < bytes.length) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, offset)
      if (count === 0) fail('READ_SCOPE_SHORT_READ')
      offset += count
    }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, offset) !== 0) fail('READ_SCOPE_TRAILING_BYTES')
    return bytes
  }
  read(relative) {
    const file = this.leaf(relative)
    if (!file) return null
    if (file.fd === null) {
      this.checkFile(file)
      const reservation = reserveNativeResource(this.resourceLedger, 'file')
      try { file.fd = fs.openSync(this.named(file.dir, file.name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) }
      catch (error) { cancelNativeResource(this.resourceLedger, reservation); throw error }
      this.descriptors.push(file.fd)
      this.checkFile(file)
      commitNativeResource(this.resourceLedger, reservation, fs.fstatSync(file.fd, { bigint: true }))
      file.raw = this.whole(file.fd, file.stat.size)
    }
    this.checkFile(file)
    return Buffer.from(file.raw)
  }
  list(relative) {
    const dir = this.directory(this.parts(relative))
    if (!dir) { const error = Error(`ENOENT: ${relative}`); error.code = 'ENOENT'; throw error }
    this.checkDirectory(dir)
    const namespace = generation(fs.fstatSync(dir.fd, { bigint: true }))
    const names = fs.readdirSync(descriptorPath(dir.fd)).sort()
    this.checkDirectory(dir)
    const after = fs.readdirSync(descriptorPath(dir.fd)).sort()
    if (!isDeepStrictEqual(names, after) || namespace !== generation(fs.fstatSync(dir.fd, { bigint: true }))) fail('READ_SCOPE_NAMESPACE_DRIFT')
    this.listings.push({ dir, names, namespace }); return names
  }
  checkDirectory(dir) {
    const held = fs.fstatSync(dir.fd, { bigint: true }), named = fs.lstatSync(dir.named, { bigint: true })
    if (!held.isDirectory() || !named.isDirectory() || named.isSymbolicLink()
      || directoryIdentity(held) !== directoryIdentity(dir.stat) || directoryIdentity(named) !== directoryIdentity(dir.stat)
      || fs.readlinkSync(descriptorPath(dir.fd)) !== dir.path) fail('READ_SCOPE_PARENT_DRIFT')
  }
  checkFile(file) {
    this.checkDirectory(file.dir)
    const named = fs.lstatSync(this.named(file.dir, file.name), { bigint: true })
    if (!regular(named) || generation(named) !== generation(file.stat)) fail('READ_SCOPE_FILE_DRIFT')
    if (file.fd !== null) {
      const held = fs.fstatSync(file.fd, { bigint: true })
      if (!regular(held) || generation(held) !== generation(file.stat)
        || fs.readlinkSync(descriptorPath(file.fd)) !== file.path) fail('READ_SCOPE_FILE_DRIFT')
    }
  }
  verify() {
    for (const file of this.files.values()) if (file && !this.transferredFiles.has(file.path)) {
      this.checkFile(file)
      if (file.fd !== null && !this.whole(file.fd, file.stat.size).equals(file.raw)) fail('READ_SCOPE_BYTES_DRIFT')
      this.checkFile(file)
    }
    for (const { dir, name, namespace } of this.absent) {
      if (this.transferredFiles.has(path.join(dir.path, name))) continue
      this.checkDirectory(dir)
      try { fs.lstatSync(this.named(dir, name)); fail('READ_SCOPE_ABSENCE_DRIFT') }
      catch (error) { if (error.code !== 'ENOENT') throw error }
      if (!this.transferredNamespaces.has(dir.path)
        && namespace !== generation(fs.fstatSync(dir.fd, { bigint: true }))) fail('READ_SCOPE_NAMESPACE_DRIFT')
    }
    for (const { dir, names, namespace } of this.listings) {
      this.checkDirectory(dir)
      if (!isDeepStrictEqual(names, fs.readdirSync(descriptorPath(dir.fd)).sort())
        || namespace !== generation(fs.fstatSync(dir.fd, { bigint: true }))) fail('READ_SCOPE_NAMESPACE_DRIFT')
      this.checkDirectory(dir)
    }
    for (const dir of this.directories.values()) this.checkDirectory(dir)
    for (const file of this.files.values()) if (file && !this.transferredFiles.has(file.path)) this.checkFile(file)
  }
  close(hasPrimary) {
    let secondary
    for (const descriptor of this.descriptors.reverse()) try { fs.closeSync(descriptor) } catch (error) { secondary ??= error }
    if (this.ownsResourceLedger) try { releaseNativeResourceLedger(this.resourceLedger) } catch (error) { secondary ??= error }
    if (!hasPrimary && secondary) throw secondary
  }
}

const NATIVE_BINDINGS = new WeakMap()
const ACTIVE_NATIVE_BINDINGS = new Map()
const nativeKey = (root, episode) => JSON.stringify([root, episode])
const minimalContract = contract => ({ episode: contract.episode, episodeArg: contract.episodeArg,
  slotType: contract.slotType, registry: { air_date: contract.registry.air_date } })
const HANDOFF_NAMES = Object.freeze({
  marker: 'industry-map-consumed.json',
  research_brief: 'brief.research.json',
  source_freeze: 'source-freeze.json',
})

function nativeFields(input, keys) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) fail('NATIVE_SNAPSHOT_ARGUMENT')
  const actual = Reflect.ownKeys(input)
  if (actual.length !== keys.length || actual.some(key => typeof key !== 'string' || !keys.includes(key))) fail('NATIVE_SNAPSHOT_ARGUMENT')
  const result = {}
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(input, key)
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) fail('NATIVE_SNAPSHOT_ARGUMENT')
    result[key] = descriptor.value
  }
  return result
}
function nativeEntry(handle) {
  const entry = handle && NATIVE_BINDINGS.get(handle)
  if (!entry || !entry.active || entry.pid !== process.pid) fail('NATIVE_SNAPSHOT_INVALID')
  const registered = ACTIVE_NATIVE_BINDINGS.get(entry.key)
  if (!registered || registered.entry !== entry || registered.generation !== entry.generation) fail('NATIVE_SNAPSHOT_INVALID')
  return entry
}
function ownedBinding(binding) {
  const value = structuredClone(binding)
  const freeze = item => {
    if (item !== null && typeof item === 'object') {
      for (const child of Object.values(item)) freeze(child)
      Object.freeze(item)
    }
    return item
  }
  return freeze(value)
}

// This capability retains the exact read transaction across the native builder.
// Public/legacy resolve calls still close their independent read transaction.
export function captureNativeIndustryMapBinding(input) {
  const keys = input && Object.hasOwn(input, 'resourceLedger') ? ['podcastDir', 'contract', 'resourceLedger'] : ['podcastDir', 'contract']
  const { podcastDir, contract: suppliedContract, resourceLedger } = nativeFields(input, keys)
  const contract = ownedBinding(minimalContract(suppliedContract))
  const root = path.resolve(podcastDir), key = nativeKey(root, contract.episodeArg)
  if (ACTIVE_NATIVE_BINDINGS.has(key)) fail('NATIVE_SNAPSHOT_ALREADY_ACTIVE')
  if (!industryMapEnabled(contract)) return Object.freeze({ binding: null, snapshot_handle: null })
  if (typeof contract.episodeArg !== 'string' || !/^ep[1-9][0-9]*$/u.test(contract.episodeArg)) fail('NATIVE_SNAPSHOT_EPISODE')
  const scope = new BindingReadScope(resourceLedger)
  let retained = false, hasPrimary = false
  try {
    scope.open(podcastDir)
    const binding = ownedBinding(resolveBinding(scope.root, contract, false, scope))
    scope.verify()
    const handle = Object.freeze({}), result = Object.freeze({ binding: ownedBinding(binding), snapshot_handle: handle })
    if (ACTIVE_NATIVE_BINDINGS.has(key)) fail('NATIVE_SNAPSHOT_ALREADY_ACTIVE')
    const entry = { active: true, pid: process.pid, scope, binding, key, generation: Symbol('native-industry-map'),
      contract, episode: contract.episodeArg, handedOff: false }
    NATIVE_BINDINGS.set(handle, entry)
    ACTIVE_NATIVE_BINDINGS.set(key, { entry, generation: entry.generation })
    retained = true
    return result
  } catch (error) { hasPrimary = true; throw error }
  finally { if (!retained) scope.close(hasPrimary) }
}

export function assertNativeIndustryMapSnapshot(input) {
  const { snapshotHandle, binding } = nativeFields(input, ['snapshotHandle', 'binding'])
  if (snapshotHandle === null && binding === null) return
  const entry = nativeEntry(snapshotHandle)
  if (!isDeepStrictEqual(binding, entry.binding)) fail('NATIVE_SNAPSHOT_BINDING_DRIFT')
  entry.scope.verify()
}

// W installs its own continuous namespace/file guards before this fixed handoff.
// The supplied descriptors are observations, never paths or write permission.
export function handoffNativeIndustryMapPreparation(input) {
  const { snapshotHandle, observations } = nativeFields(input, ['snapshotHandle', 'observations'])
  const entry = nativeEntry(snapshotHandle)
  if (entry.handedOff) fail('NATIVE_SNAPSHOT_ALREADY_HANDED_OFF')
  const supplied = nativeFields(observations, Object.keys(HANDOFF_NAMES))
  const scope = entry.scope, coworkPath = path.join(scope.root, entry.episode, 'cowork')
  const parent = scope.directories.get(coworkPath)
  if (!parent) fail('NATIVE_SNAPSHOT_PARENT_MISSING')
  scope.verify()
  const transferred = []
  for (const [role, name] of Object.entries(HANDOFF_NAMES)) {
    const { parent_fd: parentFd, file_fd: fileFd } = nativeFields(supplied[role], ['parent_fd', 'file_fd'])
    if (!Number.isSafeInteger(parentFd) || parentFd < 0
      || (fileFd !== null && (!Number.isSafeInteger(fileFd) || fileFd < 0))) fail('NATIVE_SNAPSHOT_DESCRIPTOR')
    const heldParent = fs.fstatSync(parent.fd, { bigint: true }), observedParent = fs.fstatSync(parentFd, { bigint: true })
    if (!observedParent.isDirectory() || generation(observedParent) !== generation(heldParent)
      || fs.readlinkSync(descriptorPath(parentFd)) !== coworkPath) fail('NATIVE_SNAPSHOT_PARENT_DRIFT')
    const relative = `${entry.episode}/cowork/${name}`
    if (!scope.files.has(relative)) fail('NATIVE_SNAPSHOT_UNOBSERVED_ROLE')
    const original = scope.files.get(relative), namedPath = scope.named(parent, name)
    if (!original) {
      if (fileFd !== null) fail('NATIVE_SNAPSHOT_ABSENCE_DRIFT')
      try { fs.lstatSync(namedPath); fail('NATIVE_SNAPSHOT_ABSENCE_DRIFT') }
      catch (error) { if (error.code !== 'ENOENT') throw error }
    } else {
      if (fileFd === null || original.fd === null) fail('NATIVE_SNAPSHOT_DESCRIPTOR')
      scope.checkFile(original)
      const held = fs.fstatSync(fileFd, { bigint: true }), named = fs.lstatSync(namedPath, { bigint: true })
      if (!regular(held) || !regular(named) || generation(held) !== generation(original.stat)
        || generation(named) !== generation(original.stat)
        || fs.readlinkSync(descriptorPath(fileFd)) !== original.path) fail('NATIVE_SNAPSHOT_FILE_DRIFT')
      if (!scope.whole(fileFd, held.size).equals(original.raw)) fail('NATIVE_SNAPSHOT_BYTES_DRIFT')
      const after = fs.fstatSync(fileFd, { bigint: true }), afterNamed = fs.lstatSync(namedPath, { bigint: true })
      if (!regular(after) || !regular(afterNamed) || generation(after) !== generation(original.stat)
        || generation(afterNamed) !== generation(original.stat)) fail('NATIVE_SNAPSHOT_FILE_DRIFT')
    }
    const afterParent = fs.fstatSync(parentFd, { bigint: true })
    if (!afterParent.isDirectory() || generation(afterParent) !== generation(heldParent)
      || fs.readlinkSync(descriptorPath(parentFd)) !== coworkPath) fail('NATIVE_SNAPSHOT_PARENT_DRIFT')
    transferred.push(path.join(coworkPath, name))
  }
  scope.verify()
  for (const absolute of transferred) scope.transferredFiles.add(absolute)
  scope.transferredNamespaces.add(coworkPath)
  entry.handedOff = true
}

export function releaseNativeIndustryMapSnapshot(input) {
  const { snapshotHandle } = nativeFields(input, ['snapshotHandle'])
  if (snapshotHandle === null) return
  const entry = NATIVE_BINDINGS.get(snapshotHandle)
  if (!entry || entry.pid !== process.pid) fail('NATIVE_SNAPSHOT_INVALID')
  if (!entry.active) return
  nativeEntry(snapshotHandle)
  ACTIVE_NATIVE_BINDINGS.delete(entry.key)
  entry.active = false
  const scope = entry.scope
  entry.scope = null
  scope.close(false)
}

export function industryMapEnabled(contract) {
  return Number(contract.episode) >= 63 && contract.slotType === 'wed'
    && dateLabel(contract.registry.air_date).endsWith('(Wed)')
}

export function deferIndustryMap({ podcastDir, episode, expectedDate, reason }) {
  dateLabel(expectedDate)
  return withIndustryMapLock(podcastDir, root => {
    protectEpisode(root, episode, 'freeze')
    // A refused/corrupt existing edition or consumed state needs repair, never a downgrade.
    for (const name of ['industry-map-packet.json', 'industry-map-consumed.json', 'brief.research.json', 'brief.writing.json']) {
      if (read(root, `${episode}/cowork/${name}`)) return
    }
    if (read(root, `${episode}/cowork/industry-map-deferred.json`)) return
    write(root, `${episode}/cowork/industry-map-deferred.json`, json({
      schema: 'imap.deferred/v1', episode, marketTradeDate: expectedDate,
      marketTradeDateLabel: dateLabel(expectedDate), reason,
      rankingClaims: 'deferred', cacheFallback: false,
    }), true)
  })
}

// Read-only checks validate the edition. A writer sets the durable marker under
// the importer lock before opening packet bytes for actual consumption.
export function resolveIndustryMapBinding({ podcastDir, contract, consume = false }) {
  if (!consume && typeof podcastDir === 'string') {
    const root = path.resolve(podcastDir), registered = ACTIVE_NATIVE_BINDINGS.get(nativeKey(root, contract.episodeArg))
    if (registered) {
      const entry = registered.entry
      if (!entry.active || entry.pid !== process.pid || entry.generation !== registered.generation
        || entry.scope.root !== podcastDir || !isDeepStrictEqual(minimalContract(contract), entry.contract)) fail('NATIVE_SNAPSHOT_CONTRACT_DRIFT')
      entry.scope.verify()
      return ownedBinding(entry.binding)
    }
  }
  if (!industryMapEnabled(contract)) return null
  if (consume) return withIndustryMapLock(podcastDir, root => resolveBinding(root, contract, consume))
  const scope = new BindingReadScope()
  let hasPrimary = false
  try {
    scope.open(podcastDir)
    const binding = resolveBinding(scope.root, contract, false, scope)
    scope.verify()
    return binding
  } catch (error) { hasPrimary = true; throw error }
  finally { scope.close(hasPrimary) }
}

function resolveBinding(root, contract, consume, scope = null) {
  const episode = contract.episodeArg, date = contract.registry.air_date
  const packetPath = `${episode}/cowork/industry-map-packet.json`
  const consumedPath = `${episode}/cowork/industry-map-consumed.json`
  const deferredPath = `${episode}/cowork/industry-map-deferred.json`
  const markerBytes = (scope ? scope.read(consumedPath) : read(root, consumedPath)), marker = markerBytes ? JSON.parse(markerBytes) : null
  const existingBriefs = ['research', 'writing'].map(phase => (scope ? scope.read(`${episode}/cowork/brief.${phase}.json`) : read(root, `${episode}/cowork/brief.${phase}.json`)))
  if (existingBriefs.some(Boolean) && !marker) fail('CONSUMED_MARKER_MISSING')
  let binding, receipt
  if (marker?.state === 'deferred' || (!(scope ? scope.present(packetPath) : present(root, packetPath)) && !marker)) {
    const bytes = (scope ? scope.read(deferredPath) : read(root, deferredPath))
    if (!bytes) fail('FREEZE_OR_DEFERRAL_MISSING')
    receipt = JSON.parse(bytes)
    if (receipt.schema !== 'imap.deferred/v1' || receipt.episode !== episode || receipt.marketTradeDate !== date
      || receipt.marketTradeDateLabel !== dateLabel(date) || receipt.rankingClaims !== 'deferred' || receipt.cacheFallback !== false) fail('DEFERRAL_INVALID')
    if ((scope ? scope.present(packetPath) : present(root, packetPath))) fail('DEFERRED_EDITION_CHANGED')
    binding = { state: 'deferred', episode, marketTradeDate: date, packetPath, packetSha256: null,
      receiptPath: deferredPath, receiptSha256: hash(bytes), requiredScenarios: [] }
  } else {
    // Freeze receipts are append-only. Once consumed, only the marker's exact
    // receipt is legal, including when new reuse receipts have been emitted.
    const directory = 'data/industry-map/receipts'
    const paths = marker ? [marker.receiptPath] : (scope ? scope.list(directory) : fs.readdirSync(`${root}/${directory}`).sort())
      .filter(name => name.startsWith(`${episode}-freeze-`) && name.endsWith('.json')).map(name => `${directory}/${name}`)
    for (const candidatePath of paths) {
      if (typeof candidatePath !== 'string' || !candidatePath.startsWith(`${directory}/${episode}-freeze-`)) fail('RECEIPT_PATH')
      const bytes = (scope ? scope.read(candidatePath) : read(root, candidatePath))
      if (!bytes) fail('RECEIPT_MISSING')
      const candidate = JSON.parse(bytes)
      if (candidate.schema === 'imap.consumer-receipt/v1' && candidate.episode === episode && candidate.mode === 'freeze'
        && candidate.expectedMarketTradeDate === date && candidate.marketTradeDate === date
        && candidate.plan?.report === 'ready' && candidate.plan?.action === 'freeze-new'
        && candidate.candidate?.status === 'ok' && Object.values(candidate.candidate?.checks ?? {}).length === 4
        && Object.values(candidate.candidate.checks).every(value => value === true)
        && candidate.candidate.packetSha256 === candidate.packetSha256 && candidate.candidate.releaseId === candidate.releaseId
        && candidate.candidate.marketTradeDate === date) {
        receipt = candidate
        binding = { state: 'ready', episode, marketTradeDate: date, packetPath, packetSha256: candidate.packetSha256,
          receiptPath: candidatePath, receiptSha256: hash(bytes), requiredScenarios: candidate.requiredScenarios ?? [] }
        break
      }
    }
    if (!binding) fail('FREEZE_RECEIPT_INVALID')
  }
  const expectedMarker = { schema: 'imap.consumed/v1', ...binding }
  if (marker && !isDeepStrictEqual(marker, expectedMarker)) fail('CONSUMED_SHA_DRIFT')
  // Existing research/writing editions must be identical even before a new
  // phase is built; never rebind a writing brief from a later research receipt.
  for (const bytes of existingBriefs.filter(Boolean)) {
    const brief = JSON.parse(bytes)
    if (!isDeepStrictEqual(brief.industry_map, binding)) fail('BRIEF_EDITION_DRIFT')
  }
  const sourceFreeze = (scope ? scope.read(`${episode}/cowork/source-freeze.json`) : read(root, `${episode}/cowork/source-freeze.json`))
  if (sourceFreeze && existingBriefs[0]) {
    const refs = JSON.parse(existingBriefs[0]).required_inputs.filter(input => ['industry_map_packet', 'industry_map_freeze_receipt'].includes(input.role))
    if (!isDeepStrictEqual(JSON.parse(sourceFreeze).input_refs, refs)) fail('SOURCE_FREEZE_REFS_DRIFT')
  }
  if (consume && !marker) write(root, consumedPath, json(expectedMarker), true)
  if (binding.state === 'ready') {
    const bytes = (scope ? scope.read(packetPath) : read(root, packetPath))
    if (!bytes || hash(bytes) !== binding.packetSha256) fail('PACKET_SHA_DRIFT')
    const packet = JSON.parse(bytes)
    if (!validPacket(packet) || packet.marketTradeDate !== date || packet.releaseId !== receipt.releaseId
      || packet.coverage.directions !== 20 || packet.coverage.repriced !== 20 || packet.coverage.notRepriced.length
      || packet.directions.length !== 20 || packet.directions.some(d => d.close.date !== date)
      || packet.judgment.sha256 !== receipt.judgmentSha256 || packet.rubric.sha256 !== receipt.rubricSha256
      || !binding.requiredScenarios.every(s => packet.directions.some(d => d.representative.code === s.code && d.scenarios.some(x => x.id === s.id && x.adopted)))) fail('PACKET_INVALID')
  }
  return binding
}

END_WHOLE_SOURCE

BEGIN_WHOLE_SOURCE podcast/tools/lib/podcast-native-read-context.mjs bytes=49272 sha256=c53ff7b200263567aa3564522797bf21f87e208ab659e2b993ed948da6683a95
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual as equal } from 'node:util'
import crypto from 'node:crypto'
import { NativeWriterError, NativePhaseError } from './podcast-native-errors.mjs'

const CONTEXTS = new WeakMap(), TOKENS = new WeakMap(), ERRORS = new WeakSet(), MISSING = new WeakSet()
const RESOURCE_LEDGERS = new WeakMap(), RESOURCE_RESERVATIONS = new WeakMap()
const LEASES = new Map(), STACK = []
const CODE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const CAPS = Object.freeze({ file: 32 * 1024 * 1024, bytes: 256 * 1024 * 1024, files: 1024, directories: 256, depth: 32 })
const KEYS = ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeNs', 'ctimeNs', 'nlink']
let ambient = null, nextGeneration = 0, nextEntryGeneration = 0, nextLease = -1
const fdPath = fd => `/proc/self/fd/${fd}`
const childPath = (dir, name) => `${fdPath(dir.fd)}/${name}`
const generation = stat => KEYS.map(key => String(stat[key])).join(':')
const identity = (a, b) => a.dev === b.dev && a.ino === b.ino && a.mode === b.mode && a.uid === b.uid && a.gid === b.gid
const regular = stat => stat.isFile() && stat.nlink === 1n
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

// Private, process-local resource accounting shared by every native reader in
// one writer operation.  It deliberately carries no paths or authority.
export function createNativeResourceLedger(operation) {
  if (operation === null || typeof operation !== 'object') fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'resource operation')
  const handle = Object.freeze(Object.create(null))
  RESOURCE_LEDGERS.set(handle, { operation, pid: process.pid, generation: Symbol('native-resource-ledger'), active: true,
    files: new Map(), directories: new Set(), bytes: 0, reservations: new Set(), poison: null })
  return handle
}
function resourceState(handle) {
  const state = handle && typeof handle === 'object' ? RESOURCE_LEDGERS.get(handle) : null
  if (!state || !state.active || state.pid !== process.pid) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'resource ledger lifetime')
  if (state.poison) throw state.poison
  return state
}
export function reserveNativeResource(handle, kind) {
  const state = resourceState(handle)
  if (!['file', 'directory'].includes(kind)) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'resource kind')
  const used = kind === 'file' ? state.files.size : state.directories.size
  const pending = [...state.reservations].filter(item => item.kind === kind).length
  const cap = kind === 'file' ? CAPS.files : CAPS.directories
  if (used + pending >= cap) fail(null, 'NATIVE_READ_CAPACITY', kind === 'file' ? '1024 regular files' : '256 held directories including ancestors')
  const reservation = Object.freeze(Object.create(null)), record = { state, kind, active: true }
  state.reservations.add(record); RESOURCE_RESERVATIONS.set(reservation, record); return reservation
}
export function commitNativeResource(handle, reservation, stat) {
  const state = resourceState(handle), record = RESOURCE_RESERVATIONS.get(reservation)
  if (!record || !record.active || record.state !== state) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'resource reservation')
  record.active = false; state.reservations.delete(record); RESOURCE_RESERVATIONS.delete(reservation)
  const key = `${stat.dev}:${stat.ino}`
  if (record.kind === 'file') state.files.set(key, Math.max(state.files.get(key) ?? 0, 0))
  else state.directories.add(key)
}
export function cancelNativeResource(handle, reservation) {
  const state = resourceState(handle), record = RESOURCE_RESERVATIONS.get(reservation)
  if (!record || !record.active || record.state !== state) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'resource reservation')
  record.active = false; state.reservations.delete(record); RESOURCE_RESERVATIONS.delete(reservation)
}
export function chargeNativeResourceContent(handle, stat) {
  const state = resourceState(handle)
  if (!stat?.isFile?.() || stat.nlink !== 1n && stat.nlink !== 1 || stat.size < 0 || BigInt(stat.size) > BigInt(CAPS.file)) fail(null, 'NATIVE_READ_CAPACITY', 'regular file <=32MiB')
  const key = `${stat.dev}:${stat.ino}`, size = Number(stat.size), prior = state.files.get(key) ?? 0, delta = Math.max(0, size - prior)
  if (!Number.isSafeInteger(size) || state.bytes + delta > CAPS.bytes) fail(null, 'NATIVE_READ_CAPACITY', '256MiB total')
  state.files.set(key, Math.max(prior, size)); state.bytes += delta
}
export function releaseNativeResourceLedger(handle) {
  const state = resourceState(handle)
  if (state.reservations.size) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'outstanding resource reservation')
  state.active = false; RESOURCE_LEDGERS.delete(handle)
}

function poison(state, error) {
  if (!(error instanceof NativeWriterError) && !(error instanceof NativePhaseError)) {
    error = new NativeWriterError('NATIVE_WRITER_OWNERSHIP_UNKNOWN', `NATIVE_READ_IO_FAILED ${error?.message ?? String(error)}`, error)
  }
  ERRORS.add(error)
  if (state) state.poison ??= error
  return state?.poison ?? error
}
function fail(state, code, detail = '', cause) {
  const family = ['NATIVE_READ_SOURCE_DRIFT', 'NATIVE_READ_SOURCE_UNSAFE', 'NATIVE_READ_RECORDING_MARKER_PRESENT'].includes(code)
    ? 'NATIVE_WRITER_OWNERSHIP_UNKNOWN' : 'NATIVE_WRITER_PREPARATION_INVALID'
  throw poison(state, new NativeWriterError(family, detail ? `${code} ${detail}` : code, cause))
}
export function isNativeReadContextError(error) { return error !== null && typeof error === 'object' && ERRORS.has(error) }
function live(handle, { poisoned = true } = {}) {
  const state = handle && typeof handle === 'object' ? CONTEXTS.get(handle) : null
  if (!state || state.pid !== process.pid || !state.active) fail(state, 'NATIVE_READ_CONTEXT_INVALID', 'handle/PID/lifetime')
  if (poisoned && state.poison) throw state.poison
  return state
}
function guarded(state, action) {
  try { return action() }
  catch (error) { if (MISSING.has(error)) throw error; throw poison(state, error) }
}
function canonicalRoot(value) {
  return typeof value === 'string' && path.isAbsolute(value) && path.resolve(value) === value && !value.includes('\0') && path.basename(value) === 'podcast'
}
function rootFor(state, absolute) {
  const roots = state.roots.filter(root => absolute === root || absolute.startsWith(root + path.sep)).sort((a, b) => b.length - a.length)
  if (!roots.length) {
    if (state.roots.some(root => root.startsWith(absolute === '/' ? '/' : absolute + path.sep))) return null
    fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', absolute)
  }
  const root = roots[0], relative = path.relative(root, absolute)
  if (relative && relative.split(path.sep).length > CAPS.depth) fail(state, 'NATIVE_READ_CAPACITY', 'depth32')
  return root
}
function absolutePath(state, value) {
  let file = value
  if (file instanceof URL) {
    if (file.protocol !== 'file:') fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'URL scheme')
    try { file = fileURLToPath(file) }
    catch (error) { fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'file URL', error) }
  } else if (Buffer.isBuffer(file)) {
    const decoded = file.toString('utf8')
    if (!Buffer.from(decoded, 'utf8').equals(file)) fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'lossless UTF8 Buffer required')
    file = decoded
  }
  if (typeof file !== 'string' || !file || file.includes('\0')) fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'path type/NUL')
  const absolute = path.resolve(file)
  rootFor(state, absolute)
  return absolute
}
function missing(state, absolute, syscall) {
  const error = new Error(`ENOENT: no such file or directory, ${syscall} '${absolute}'`)
  Object.assign(error, { code: 'ENOENT', errno: -2, syscall, path: absolute }); MISSING.add(error)
  return error
}
function ownDirectory(state, absolute, named) {
  const fact = state.ownedDirectories.get(absolute)
  return fact && named.isDirectory() && !named.isSymbolicLink() && String(fact.dev) === String(named.dev) && String(fact.ino) === String(named.ino)
}
function checkOwnFile(state, absolute, fact, parent = null) {
  if (!fact || !Number.isInteger(fact.fd) || !fact.stat) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'unproven own file')
  const dir = parent ?? directory(state, path.dirname(absolute))
  verifyDirectory(state, dir)
  const held = fs.fstatSync(fact.fd, { bigint: true }), named = fs.lstatSync(childPath(dir, path.basename(absolute)), { bigint: true })
  if (!regular(held) || !regular(named) || !identity(held, named) ||
      String(held.dev) !== String(fact.stat.dev) || String(held.ino) !== String(fact.stat.ino) ||
      String(held.mode) !== String(fact.stat.mode) || String(held.uid) !== String(fact.stat.uid) || String(held.gid) !== String(fact.stat.gid) ||
      fs.readlinkSync(fdPath(fact.fd)) !== absolute) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own descriptor identity')
  return held
}
function namespaceChainMatches(fact, initialGeneration, initialNames) {
  let change = fact
  const chain = []
  while (change.generation !== initialGeneration) {
    if (!change.previous || !change.operation || chain.length > CAPS.files + CAPS.directories) return false
    chain.push(change); change = change.previous
  }
  if (initialNames !== null && !equal(change.names, initialNames)) return false
  for (const step of chain.reverse()) {
    const names = new Set(step.previous.names), { name, added, own } = step.operation
    if (step.operation.kind || typeof name !== 'string' || name.includes('/') || typeof added !== 'boolean' || (added ? !own || names.has(name) : !names.has(name))) return false
    if (added) names.add(name); else names.delete(name)
    if (!equal([...names].sort(), step.names)) return false
  }
  return true
}
function calibrateDirectory(state, dir, current) {
  const fact = state.namespaces.get(dir.path)
  if (!fact || !fact.dir || fact.dir.path !== dir.path || !Array.isArray(fact.names) || fact.generation !== generation(current) ||
      !namespaceChainMatches(fact, dir.generation, dir.names)) return false
  const owner = fs.fstatSync(fact.dir.fd, { bigint: true })
  if (!owner.isDirectory() || !identity(owner, current) || generation(owner) !== fact.generation || fs.readlinkSync(fdPath(fact.dir.fd)) !== dir.path) return false
  const names = fs.readdirSync(fdPath(dir.fd)).sort()
  if (!equal(names, fact.names) || generation(fs.fstatSync(dir.fd, { bigint: true })) !== fact.generation) return false
  dir.big = current; dir.stat = fs.fstatSync(dir.fd); dir.generation = fact.generation
  if (dir.names !== null) dir.names = [...fact.names]
  return true
}
function applyPreparationGuardRenames(state) {
  for (const [destination, fact] of state.namespaces) {
    const operation = fact.operation
    if (operation?.kind !== 'preparation-guard-rename') continue
    const dir = state.dirs.get(operation.from)
    if (!dir) continue
    const from = path.join(state.root, state.episode, 'cowork', '.session-lock')
    const parentPath = path.join(path.dirname(from), '.session-lock-released'), token = path.basename(destination)
    const owner = operation.owner, source = operation.sourceParent, target = operation.targetParent
    if (operation.from !== from || operation.to !== destination || destination !== path.join(parentPath, token) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(token) ||
        state.dirs.has(destination) || dir.parent?.path !== path.dirname(from) ||
        !fact.previous || fact.previous.generation !== generation(operation.before) || fact.generation !== generation(operation.after) ||
        !equal(fact.names, ['owner']) || !equal(fact.previous.names, fact.names) || !identity(dir.big, operation.before) ||
        !namespaceChainMatches(fact.previous, dir.generation, dir.names) ||
        ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeNs', 'nlink'].some(key => operation.before[key] !== operation.after[key]) ||
        source?.after?.previous !== source?.before || target?.after?.previous !== target?.before ||
        state.namespaces.get(path.dirname(from)) !== source?.after || state.namespaces.get(parentPath) !== target?.after ||
        source?.after?.operation?.name !== '.session-lock' || source.after.operation.added !== false ||
        target?.after?.operation?.name !== token || target.after.operation.added !== true ||
        String(target.after.operation.own?.dev) !== String(operation.after.dev) || String(target.after.operation.own?.ino) !== String(operation.after.ino) ||
        !namespaceChainMatches(source.after, source.before.generation, source.before.names) ||
        !namespaceChainMatches(target.after, target.before.generation, target.before.names) ||
        state.ownedDirectories.get(destination) !== operation.directoryOwn || !operation.directoryOwn || state.ownedDirectories.has(from) ||
        !owner || owner.from !== path.join(from, 'owner') || owner.to !== path.join(destination, 'owner') ||
        state.ownedFiles.get(owner.to) !== owner.own || !owner.own || state.ownedFiles.has(owner.from) ||
        owner.own.fd !== owner.fd || owner.own.snapshot !== owner.snapshot || owner.snapshot.ns !== owner.ns ||
        owner.snapshot.ref.path !== owner.to || owner.ref.path !== owner.from || !owner.snapshot.raw.equals(owner.raw)) {
      fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own guard rename receipt')
    }
    const previousParent = dir.parent, nextParent = directory(state, parentPath)
    const held = fs.fstatSync(dir.fd, { bigint: true }), named = fs.lstatSync(childPath(nextParent, token), { bigint: true })
    const writerHeld = fs.fstatSync(fact.dir.fd, { bigint: true })
    if (!held.isDirectory() || !named.isDirectory() || named.isSymbolicLink() || !identity(dir.big, held) ||
        generation(held) !== fact.generation || generation(named) !== fact.generation || generation(writerHeld) !== fact.generation ||
        fs.readlinkSync(fdPath(dir.fd)) !== destination || fs.readlinkSync(fdPath(fact.dir.fd)) !== destination ||
        !equal(fs.readdirSync(fdPath(dir.fd)).sort(), fact.names)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own guard rename held directory')
    const ownerHeld = fs.fstatSync(owner.fd, { bigint: true }), ownerNamed = fs.lstatSync(childPath(dir, 'owner'), { bigint: true })
    if (!regular(ownerHeld) || !regular(ownerNamed) || generation(ownerHeld) !== owner.ns || generation(ownerNamed) !== owner.ns ||
        fs.readlinkSync(fdPath(owner.fd)) !== owner.to || !wholeBytes(state, owner.fd, ownerHeld).equals(owner.raw) ||
        generation(fs.fstatSync(owner.fd, { bigint: true })) !== owner.ns ||
        generation(fs.lstatSync(childPath(dir, 'owner'), { bigint: true })) !== owner.ns ||
        generation(fs.fstatSync(dir.fd, { bigint: true })) !== fact.generation) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own guard rename unchanged owner')
    const files = [...state.files].filter(([absolute]) => absolute.startsWith(from + path.sep))
    const observations = [...state.observations].filter(([absolute]) => absolute === from || absolute.startsWith(from + path.sep))
    for (const [absolute] of state.dirs) if (absolute.startsWith(from + path.sep)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'unexpected guard descendant directory')
    for (const [absolute, snapshot] of files) {
      if (absolute !== owner.from || snapshot.dir !== dir || snapshot.fd !== owner.fd || snapshot.ns !== owner.ns ||
          snapshot.ref.path !== absolute || snapshot.ownSnapshot !== owner.snapshot ||
          snapshot.raw !== null && (!Buffer.isBuffer(snapshot.raw) || !snapshot.raw.equals(owner.raw)) ||
          snapshot.raw === null && Reflect.ownKeys(snapshot.ref).some(key => key !== 'path') ||
          state.files.has(owner.to)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own guard rename observed owner')
    }
    for (const [absolute, item] of observations) {
      const suffix = absolute.slice(from.length), relocated = destination + suffix
      if (state.observations.has(relocated) || item.kind === 'directory' && item.dir !== dir ||
          item.kind === 'file' && (absolute !== owner.from || item.snapshot !== state.files.get(absolute)) ||
          item.kind === 'absent' && (!suffix || !absolute.endsWith(path.join(...item.parts)) ||
            path.join(item.dir.path, ...item.parts) !== absolute || item.pending && item.pending !== owner.own)) {
        fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own guard rename observation custody')
      }
    }
    // Only already-held observations move; their bytes/full file generation do
    // not change. The old names become absence proven by the same parent remove.
    state.dirs.delete(from)
    Object.assign(dir, { path: destination, name: token, parent: nextParent, big: held, stat: fs.fstatSync(dir.fd), generation: fact.generation })
    if (dir.names !== null) dir.names = [...fact.names]
    state.dirs.set(destination, dir)
    for (const [absolute, snapshot] of files) {
      snapshot.ref = Object.freeze({ ...snapshot.ref, path: owner.to })
      state.files.delete(absolute); state.files.set(owner.to, snapshot)
    }
    for (const [absolute, item] of observations) {
      const suffix = absolute.slice(from.length), parts = suffix ? suffix.slice(1).split(path.sep) : []
      const relocated = item.kind === 'absent' ? { ...item, path: destination + suffix, dir, parts } : item
      state.observations.set(destination + suffix, relocated)
      state.observations.set(absolute, { kind: 'absent', path: absolute, dir: previousParent, parts: ['.session-lock', ...parts], previous: item, rename: fact })
    }
    if (!state.observations.has(from)) state.observations.set(from, { kind: 'absent', path: from, dir: previousParent, parts: ['.session-lock'], rename: fact })
  }
}
function verifyDirectory(state, dir) {
  const held = fs.fstatSync(dir.fd, { bigint: true }), named = fs.lstatSync(dir.parent ? childPath(dir.parent, dir.name) : '/', { bigint: true })
  if (!held.isDirectory() || !named.isDirectory() || named.isSymbolicLink() || held.nlink < 1n ||
      named.nlink < 1n || held.nlink !== named.nlink || !identity(dir.big, held) || !identity(held, named) ||
      fs.readlinkSync(fdPath(dir.fd)) !== dir.path) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'directory identity')
  // An ancestor above all fixed roots only locates our named next component.
  // Its unrelated children may change; roots and actual data observations do
  // retain the complete generation, including size/nlink and nanosecond times.
  if (dir.locator && !dir.direct) return
  if (generation(held) !== generation(named)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'directory named generation')
  if (generation(held) !== dir.generation && !calibrateDirectory(state, dir, held)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'directory generation')
  if (dir.names !== null) {
    const names = fs.readdirSync(fdPath(dir.fd)).sort()
    if (!equal(names, dir.names) || generation(fs.fstatSync(dir.fd, { bigint: true })) !== dir.generation) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'complete directory inventory')
  }
}
function directory(state, absolute) {
  const old = state.dirs.get(absolute)
  if (old) { verifyDirectory(state, old); return old }
  if (state.dirs.size >= CAPS.directories) fail(state, 'NATIVE_READ_CAPACITY', '256 held directories including ancestors')
  const parent = absolute === '/' ? null : directory(state, path.dirname(absolute)), name = absolute === '/' ? '' : path.basename(absolute)
  if (state.dirs.size >= CAPS.directories) fail(state, 'NATIVE_READ_CAPACITY', '256 held directories including ancestors')
  const file = parent ? childPath(parent, name) : '/'
  const locator = !state.roots.some(root => absolute === root || absolute.startsWith(root + path.sep))
  if (parent) verifyDirectory(state, parent)
  const named = fs.lstatSync(file, { bigint: true })
  if (!named.isDirectory() || named.isSymbolicLink() || named.nlink < 1n) fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'directory required')
  const reservation = reserveNativeResource(state.resourceLedger, 'directory')
  let fd
  try { fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK) }
  catch (error) { cancelNativeResource(state.resourceLedger, reservation); throw error }
  state.fds.push(fd)
  const held = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(file, { bigint: true })
  if (!held.isDirectory() || !after.isDirectory() || !identity(named, held) || !identity(held, after) || held.nlink < 1n || held.nlink !== after.nlink ||
      !locator && (generation(named) !== generation(held) || generation(held) !== generation(after)) || fs.readlinkSync(fdPath(fd)) !== absolute) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'ancestor open')
  commitNativeResource(state.resourceLedger, reservation, held)
  const dir = { fd, path: absolute, name, parent, big: held, stat: fs.fstatSync(fd), generation: generation(held), names: null, locator, direct: false, dev: Number(held.dev), ino: Number(held.ino) }
  state.dirs.set(absolute, dir)
  if (parent) verifyDirectory(state, parent)
  return dir
}
function observedDirectory(state, absolute) {
  const dir = directory(state, absolute)
  if (dir.locator && !dir.direct) {
    // This is the first data observation of an otherwise addressing-only FD.
    // No previously observed root/data generation is ever refreshed here.
    const first = fs.fstatSync(dir.fd, { bigint: true })
    verifyDirectory(state, dir)
    dir.direct = true; dir.big = first; dir.stat = fs.fstatSync(dir.fd); dir.generation = generation(first)
    verifyDirectory(state, dir)
  }
  return dir
}
function wholeBytes(state, fd, stat) {
  if (!regular(stat) || stat.size < 0n || stat.size > BigInt(CAPS.file) || stat.size > BigInt(Number.MAX_SAFE_INTEGER)) fail(state, 'NATIVE_READ_CAPACITY', 'regular file <=32MiB')
  chargeNativeResourceContent(state.resourceLedger, stat)
  const raw = Buffer.alloc(Number(stat.size)); let offset = 0
  while (offset < raw.length) {
    const count = fs.readSync(fd, raw, offset, raw.length - offset, offset)
    if (!count) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'incomplete whole bytes')
    offset += count
  }
  if (fs.readSync(fd, Buffer.alloc(1), 0, 1, raw.length) !== 0) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'whole EOF')
  return raw
}
function countFile(state, stat) {
  const key = `${stat.dev}:${stat.ino}`
  if (state.physical.has(key)) return
  const reservation = reserveNativeResource(state.resourceLedger, 'file')
  commitNativeResource(state.resourceLedger, reservation, stat); state.physical.add(key)
}
function contentCharge(state, stat) {
  const key = `${stat.dev}:${stat.ino}`
  if (state.content.has(key)) return null
  const size = Number(stat.size)
  if (!Number.isSafeInteger(size) || size < 0 || state.bytes + size > CAPS.bytes) fail(state, 'NATIVE_READ_CAPACITY', '256MiB total')
  return { key, size }
}
function verifyFile(state, snapshot) {
  const held = fs.fstatSync(snapshot.fd, { bigint: true }), named = fs.lstatSync(childPath(snapshot.dir, snapshot.name), { bigint: true })
  if (!regular(held) || !regular(named) || generation(held) !== snapshot.ns || generation(named) !== snapshot.ns || fs.readlinkSync(fdPath(snapshot.fd)) !== snapshot.ref.path) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'regular file generation/path')
  if (snapshot.raw !== null && !Buffer.isBuffer(snapshot.raw)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'snapshot content state')
  if (snapshot.raw !== null && (!wholeBytes(state, snapshot.fd, held).equals(snapshot.raw) || generation(fs.fstatSync(snapshot.fd, { bigint: true })) !== snapshot.ns || generation(fs.lstatSync(childPath(snapshot.dir, snapshot.name), { bigint: true })) !== snapshot.ns)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'held whole bytes')
}
function ensureContent(state, snapshot) {
  verifyFile(state, snapshot)
  if (snapshot.raw !== null) return snapshot
  const before = fs.fstatSync(snapshot.fd, { bigint: true })
  const charge = contentCharge(state, before)
  if (snapshot.borrowed &&
      (state.ownedFiles.get(snapshot.ref.path) !== snapshot.own || snapshot.own?.fd !== snapshot.fd || snapshot.own?.snapshot !== snapshot.ownSnapshot ||
        snapshot.ownSnapshot?.fd !== snapshot.fd || snapshot.ownSnapshot?.ref?.path !== snapshot.ref.path ||
        snapshot.ownSnapshot?.ns !== snapshot.ns || !Buffer.isBuffer(snapshot.ownSnapshot?.raw))) {
    fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own content custody')
  }
  const raw = wholeBytes(state, snapshot.fd, before)
  const held = fs.fstatSync(snapshot.fd, { bigint: true }), named = fs.lstatSync(childPath(snapshot.dir, snapshot.name), { bigint: true })
  if (!regular(held) || !regular(named) || generation(before) !== snapshot.ns || generation(held) !== snapshot.ns || generation(named) !== snapshot.ns ||
      fs.readlinkSync(fdPath(snapshot.fd)) !== snapshot.ref.path || snapshot.borrowed &&
        (snapshot.ownSnapshot?.fd !== snapshot.fd || snapshot.ownSnapshot?.ref?.path !== snapshot.ref.path ||
          snapshot.ownSnapshot?.ns !== snapshot.ns || !Buffer.isBuffer(snapshot.ownSnapshot?.raw) || !snapshot.ownSnapshot.raw.equals(raw))) {
    fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'content promotion')
  }
  if (charge) { state.content.add(charge.key); state.bytes += charge.size }
  snapshot.raw = raw
  snapshot.ref = Object.freeze({ path: snapshot.ref.path, bytes: raw.length, sha256: sha(raw) })
  return snapshot
}
function snapshotFile(state, absolute, dir, name, named) {
  if (!regular(named)) fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'regular nlink1 source required')
  const own = state.ownedFiles.get(absolute)
  let fd, stat, ns, ownSnapshot = null, borrowed = false
  if (own) {
    const current = checkOwnFile(state, absolute, own, dir)
    if (!own.snapshot) fail(state, 'NATIVE_READ_OWN_WRITE_PENDING', absolute)
    const original = own.snapshot
    if (original.fd !== own.fd || original.ref?.path !== absolute || original.ns !== generation(current) || !Buffer.isBuffer(original.raw)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own verified snapshot')
    fd = original.fd; stat = original.stat; ns = original.ns; ownSnapshot = original; borrowed = true
    countFile(state, current)
  } else {
    const reservation = reserveNativeResource(state.resourceLedger, 'file')
    fd = fs.openSync(childPath(dir, name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    state.fds.push(fd)
    const before = fs.fstatSync(fd, { bigint: true })
    if (!regular(before) || generation(before) !== generation(named) || fs.readlinkSync(fdPath(fd)) !== absolute) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'first descriptor identity')
    commitNativeResource(state.resourceLedger, reservation, before)
    countFile(state, before)
    ns = generation(before); stat = fs.fstatSync(fd)
  }
  const current = fs.fstatSync(fd, { bigint: true }), after = fs.lstatSync(childPath(dir, name), { bigint: true })
  if (!regular(current) || !regular(after) || generation(current) !== ns || generation(after) !== ns) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'first snapshot readback')
  countFile(state, current)
  const snapshot = { fd, raw: null, stat, ns, dir, parent: dir, name, borrowed, own, ownSnapshot, ref: Object.freeze({ path: absolute }) }
  state.files.set(absolute, snapshot); verifyFile(state, snapshot)
  return snapshot
}
function verifyAbsence(state, observation) {
  let dir = observation.dir
  verifyDirectory(state, dir)
  for (let index = 0; index < observation.parts.length; index++) {
    const name = observation.parts[index], absolute = path.join(dir.path, name)
    let named
    try { named = fs.lstatSync(childPath(dir, name), { bigint: true }) }
    catch (error) {
      if (error.code === 'ENOENT') {
        if (observation.pending) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'own pending leaf disappeared')
        return
      }
      throw error
    }
    if (index < observation.parts.length - 1) {
      if (!ownDirectory(state, absolute, named)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'foreign absent ancestor appeared')
      dir = directory(state, absolute)
    } else {
      if (ownDirectory(state, absolute, named)) {
        state.observations.set(observation.path, { kind: 'directory', dir: directory(state, absolute) })
        return
      }
      const own = state.ownedFiles.get(absolute)
      checkOwnFile(state, absolute, own, dir)
      if (own.snapshot) {
        const snapshot = snapshotFile(state, absolute, dir, name, named)
        state.observations.set(observation.path, { kind: 'file', snapshot })
      } else observation.pending = own
      return
    }
  }
}
function lookup(state, absolute) {
  const old = state.observations.get(absolute)
  if (old) {
    if (old.kind === 'absent') {
      verifyAbsence(state, old)
      const updated = state.observations.get(absolute)
      if (updated !== old) return updated
      if (old.pending) fail(state, 'NATIVE_READ_OWN_WRITE_PENDING', absolute)
      return old
    }
    if (old.kind === 'directory') verifyDirectory(state, old.dir)
    else verifyFile(state, old.snapshot)
    return old
  }
  if (state.roots.some(root => root === absolute || root.startsWith(absolute === '/' ? '/' : absolute + path.sep))) {
    const result = { kind: 'directory', dir: observedDirectory(state, absolute) }; state.observations.set(absolute, result); return result
  }
  const root = rootFor(state, absolute), parts = path.relative(root, absolute).split(path.sep)
  let dir = directory(state, root)
  for (let index = 0; index < parts.length; index++) {
    const name = parts[index], current = path.join(dir.path, name)
    verifyDirectory(state, dir)
    let named
    try { named = fs.lstatSync(childPath(dir, name), { bigint: true }) }
    catch (error) {
      if (error.code !== 'ENOENT') throw error
      const result = { kind: 'absent', path: absolute, dir, parts: parts.slice(index) }; state.observations.set(absolute, result); return result
    }
    if (named.isSymbolicLink()) fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'symlink')
    if (index < parts.length - 1 || named.isDirectory()) {
      dir = directory(state, current)
      if (index === parts.length - 1) { const result = { kind: 'directory', dir }; state.observations.set(absolute, result); return result }
    } else {
      const snapshot = snapshotFile(state, current, dir, name, named), result = { kind: 'file', snapshot }
      state.observations.set(absolute, result); return result
    }
  }
  fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', absolute)
}
function verify(state) {
  if (state.poison) throw state.poison
  if (state.checking) return
  state.checking = true
  try {
    const freshness = state.assertFresh()
    if (freshness && typeof freshness.then === 'function') fail(state, 'NATIVE_READ_CONTEXT_INVALID', 'asynchronous freshness guard')
    applyPreparationGuardRenames(state)
    for (const dir of state.dirs.values()) verifyDirectory(state, dir)
    for (const file of state.files.values()) verifyFile(state, file)
    for (const item of state.observations.values()) if (item.kind === 'absent') verifyAbsence(state, item)
    for (const dir of state.dirs.values()) verifyDirectory(state, dir)
  } catch (error) { throw poison(state, error) }
  finally { state.checking = false }
}
export function createNativeReadContext({ podcastDir, episodeArg, assertFresh, ownedFiles, ownedDirectories, namespaces, resourceLedger }) {
  if (!canonicalRoot(podcastDir) || typeof episodeArg !== 'string' || !/^ep[1-9]\d*$/u.test(episodeArg) || typeof assertFresh !== 'function' ||
      !(ownedFiles instanceof Map) || !(ownedDirectories instanceof Map) || !(namespaces instanceof Map)) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'internal mint arguments')
  if (ambient !== null || process.platform !== 'linux' || ['O_NOFOLLOW', 'O_NONBLOCK', 'O_DIRECTORY'].some(key => typeof fs.constants[key] !== 'number')) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'platform/ambient mint')
  if (!Number.isSafeInteger(nextGeneration + 1)) fail(null, 'NATIVE_READ_CAPACITY', 'context generation exhausted')
  const ownsResourceLedger = resourceLedger === undefined
  if (ownsResourceLedger) resourceLedger = createNativeResourceLedger(Object.freeze({ kind: 'read-context' }))
  else resourceState(resourceLedger)
  const handle = Object.freeze(Object.create(null)), state = { handle, root: podcastDir, episode: episodeArg, roots: [...new Set([podcastDir, CODE_ROOT])], pid: process.pid, generation: ++nextGeneration,
    active: true, assertFresh, ownedFiles, ownedDirectories, namespaces, dirs: new Map(), files: new Map(), observations: new Map(), fds: [], physical: new Set(), content: new Set(), bytes: 0, leases: new Set(), checking: false, currentEntryGeneration: 0, poison: null }
  state.resourceLedger = resourceLedger; state.ownsResourceLedger = ownsResourceLedger
  CONTEXTS.set(handle, state)
  try {
    guarded(state, () => {
      directory(state, podcastDir); directory(state, CODE_ROOT)
      for (const relative of ['recording-binding.json', 'cowork/recording-completed.json', 'cowork/author-transaction.json', 'cowork/inbox-transaction.json']) {
        const marker = lookup(state, path.join(podcastDir, episodeArg, relative))
        if (marker.kind !== 'absent') fail(state, 'NATIVE_READ_RECORDING_MARKER_PRESENT', relative)
      }
      verify(state)
    })
    return handle
  } catch (error) {
    try { releaseNativeReadContext(handle) } catch {}
    throw error
  }
}
export function assertNativeReadContext(handle) { const state = live(handle); guarded(state, () => verify(state)) }
export function enterNativeReadContext(handle, { podcastDir, episodeArg, phase }) {
  const state = live(handle)
  if (podcastDir !== state.root || episodeArg !== state.episode || phase !== 'research' || ambient && ambient !== state) fail(state, 'NATIVE_READ_CONTEXT_INVALID', 'entry binding/cross transaction')
  assertNativeReadContext(handle)
  if (!Number.isSafeInteger(nextEntryGeneration + 1)) fail(state, 'NATIVE_READ_CAPACITY', 'entry generation exhausted')
  const token = Object.freeze(Object.create(null)), previous = ambient
  const record = { state, pid: process.pid, generation: state.generation, entryGeneration: ++nextEntryGeneration,
    previousEntryGeneration: state.currentEntryGeneration, depth: STACK.length, previous, active: true }
  state.currentEntryGeneration = record.entryGeneration
  TOKENS.set(token, record); STACK.push(token); ambient = state
  return token
}
export function leaveNativeReadContext(token) {
  const record = token && typeof token === 'object' ? TOKENS.get(token) : null
  if (!record || !record.active || record.pid !== process.pid || !record.state.active || record.generation !== record.state.generation ||
      record.entryGeneration !== record.state.currentEntryGeneration || STACK.at(-1) !== token || record.depth !== STACK.length - 1 || ambient !== record.state) fail(record?.state ?? ambient, 'NATIVE_READ_CONTEXT_INVALID', 'restore token/LIFO')
  STACK.pop(); ambient = record.previous; record.state.currentEntryGeneration = record.previousEntryGeneration
  record.active = false; TOKENS.delete(token)
}
export function hasNativeReadContext() { return ambient !== null }
export function releaseNativeReadContext(handle) {
  const state = live(handle, { poisoned: false })
  if (ambient === state || STACK.some(token => TOKENS.get(token)?.state === state)) fail(state, 'NATIVE_READ_CONTEXT_INVALID', 'release while entered')
  state.active = false
  for (const id of state.leases) LEASES.delete(id)
  state.leases.clear()
  let cleanup
  for (const fd of state.fds.reverse()) { try { fs.closeSync(fd) } catch (error) { cleanup ??= error } }
  state.fds.length = 0; state.files.clear(); state.dirs.clear(); state.observations.clear()
  if (state.ownsResourceLedger) { try { releaseNativeResourceLedger(state.resourceLedger) } catch (error) { cleanup ??= error } }
  if (cleanup) throw poison(state, cleanup)
}
export function nativeReadSourceSnapshot(handle, relative) {
  const state = live(handle)
  return guarded(state, () => {
    if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || relative.includes('\0') || relative.includes('\\') || relative.split('/').some(part => !part || part === '.' || part === '..')) fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'source relative path')
    verify(state)
    const absolute = path.join(state.root, relative), item = lookup(state, absolute)
    if (item.kind === 'absent') { verify(state); throw missing(state, absolute, 'open') }
    if (item.kind !== 'file') fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'source file required')
    ensureContent(state, item.snapshot); verify(state); return item.snapshot
  })
}

function options(state, input, allowed) {
  if (input === undefined || input === null) return {}
  if (typeof input !== 'object' || Array.isArray(input) || Reflect.ownKeys(input).some(key => typeof key !== 'string' || !allowed.includes(key))) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED')
  const result = {}
  for (const key of Reflect.ownKeys(input)) {
    const value = Object.getOwnPropertyDescriptor(input, key)
    if (!value || !Object.hasOwn(value, 'value')) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'accessor')
    result[key] = value.value
  }
  return result
}
function encoding(state, value, { buffer = false } = {}) {
  if (value === undefined || value === null) return null
  if (buffer && value === 'buffer') return 'buffer'
  if (typeof value !== 'string' || !Buffer.isEncoding(value)) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'encoding')
  return value
}
function encoded(bytes, format) { return format === null || format === 'buffer' ? Buffer.from(bytes) : bytes.toString(format) }
function readFlags(state, flags = 'r') {
  if (flags === 'r' || flags === 'rs' || flags === 'sr') return
  const allowed = fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK | (fs.constants.O_CLOEXEC ?? 0) | (fs.constants.O_SYNC ?? 0)
  if (!Number.isSafeInteger(flags) || flags < 0 || flags > 0x7fffffff || (flags & ~allowed) !== 0) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'read-only flags')
}
function statOptions(state, value) {
  const result = options(state, value, ['bigint', 'throwIfNoEntry'])
  if (result.bigint !== undefined && typeof result.bigint !== 'boolean' || result.throwIfNoEntry !== undefined && typeof result.throwIfNoEntry !== 'boolean') fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'stat options')
  return result
}
function leaseRecord(state, id) {
  const held = LEASES.get(id)
  if (!held || !held.active || held.state !== state || held.pid !== process.pid) fail(state, 'NATIVE_READ_FD_INVALID', 'closed/foreign lease')
  return held
}
function lease(state, id) {
  const held = leaseRecord(state, id)
  verifyFile(state, held.snapshot); return held
}
function makeLease(state, snapshot) {
  if (!Number.isSafeInteger(nextLease - 1)) fail(state, 'NATIVE_READ_CAPACITY', 'lease generation exhausted')
  const id = nextLease--, held = { state, snapshot, pid: process.pid, active: true, offset: 0 }
  LEASES.set(id, held); state.leases.add(id); return id
}
function statOf(state, item, value) {
  const stat = fs.fstatSync(item.kind === 'file' ? item.snapshot.fd : item.dir.fd, { bigint: value.bigint ?? false })
  return stat
}
function positionValue(state, input) {
  if (input === undefined || input === null) return null
  if (typeof input === 'bigint') {
    if (input < 0n || input > BigInt(Number.MAX_SAFE_INTEGER)) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'position')
    return Number(input)
  }
  if (!Number.isSafeInteger(input) || input < 0) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'position')
  return input
}
function readLease(state, args) {
  const held = leaseRecord(state, args[0]); let target, value
  if (ArrayBuffer.isView(args[1])) {
    target = args[1]
    if (args[2] !== null && typeof args[2] === 'object') value = options(state, args[2], ['offset', 'length', 'position'])
    else value = { offset: args[2], length: args[3], position: args[4] }
  } else {
    value = options(state, args[1], ['buffer', 'offset', 'length', 'position']); target = value.buffer
    if (!ArrayBuffer.isView(target)) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'read buffer required')
  }
  const buffer = Buffer.from(target.buffer, target.byteOffset, target.byteLength), offset = value.offset ?? 0, length = value.length ?? buffer.length - offset
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 0 || offset + length > buffer.length) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'buffer bounds')
  const position = positionValue(state, value.position), start = position ?? held.offset
  ensureContent(state, held.snapshot)
  const count = Math.min(length, Math.max(0, held.snapshot.raw.length - start))
  if (count) held.snapshot.raw.copy(buffer, offset, start, start + count)
  if (position === null) held.offset = start + count
  verifyFile(state, held.snapshot); return count
}
function dirent(name, parentPath, kind) {
  return Object.freeze({ name, parentPath, path: parentPath,
    isFile: () => kind === 'file', isDirectory: () => kind === 'directory', isSymbolicLink: () => false,
    isBlockDevice: () => false, isCharacterDevice: () => false, isFIFO: () => false, isSocket: () => false })
}
function validateCall(state, method, args) {
  if (method === 'closeSync') { leaseRecord(state, args[0]); return }
  if (method === 'fstatSync') { statOptions(state, args[1]); leaseRecord(state, args[0]); return }
  if (method === 'readSync') {
    leaseRecord(state, args[0]); let target, value
    if (ArrayBuffer.isView(args[1])) {
      target = args[1]
      value = args[2] !== null && typeof args[2] === 'object' ? options(state, args[2], ['offset', 'length', 'position']) : { offset: args[2], length: args[3], position: args[4] }
    } else {
      value = options(state, args[1], ['buffer', 'offset', 'length', 'position']); target = value.buffer
    }
    if (!ArrayBuffer.isView(target)) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'read buffer required')
    const offset = value.offset ?? 0, length = value.length ?? target.byteLength - offset
    if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 0 || offset + length > target.byteLength) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'buffer bounds')
    positionValue(state, value.position); return
  }
  if (method === 'readFileSync') {
    const value = typeof args[1] === 'string' ? { encoding: args[1] } : options(state, args[1], ['encoding', 'flag'])
    encoding(state, value.encoding); readFlags(state, value.flag)
    if (typeof args[0] === 'number') leaseRecord(state, args[0])
    else if (rootFor(state, absolutePath(state, args[0])) === null) fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'above-root content read')
    return
  }
  if (method === 'openSync') {
    readFlags(state, args[1])
    if (args[2] !== undefined && !Number.isInteger(args[2])) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'mode')
    if (rootFor(state, absolutePath(state, args[0])) === null) fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'above-root file open')
    return
  }
  if (method === 'existsSync') { absolutePath(state, args[0]); return }
  if (method === 'statSync' || method === 'lstatSync') { statOptions(state, args[1]); absolutePath(state, args[0]); return }
  if (method === 'realpathSync' || method === 'realpathSync.native' || method === 'readdirSync') {
    const isList = method === 'readdirSync'
    const value = typeof args[1] === 'string' ? { encoding: args[1] } : options(state, args[1], isList ? ['encoding', 'withFileTypes'] : ['encoding'])
    encoding(state, value.encoding, { buffer: true })
    if (isList && value.withFileTypes !== undefined && typeof value.withFileTypes !== 'boolean') fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'Dirent')
    const absolute = absolutePath(state, args[0])
    if (isList && rootFor(state, absolute) === null) fail(state, 'NATIVE_READ_PATH_UNSUPPORTED', 'above-root enumeration')
    return
  }
  fail(state, 'NATIVE_READ_IO_UNSUPPORTED', String(method))
}
function dispatch(state, method, args) {
  if (method === 'readSync') return readLease(state, args)
  if (method === 'closeSync') {
    const held = lease(state, args[0]); held.active = false; LEASES.delete(args[0]); state.leases.delete(args[0]); return
  }
  if (method === 'fstatSync') {
    const value = statOptions(state, args[1]), held = lease(state, args[0])
    return fs.fstatSync(held.snapshot.fd, { bigint: value.bigint ?? false })
  }
  if (method === 'readFileSync') {
    const value = typeof args[1] === 'string' ? { encoding: args[1] } : options(state, args[1], ['encoding', 'flag'])
    const format = encoding(state, value.encoding); readFlags(state, value.flag)
    if (typeof args[0] === 'number') {
      const held = lease(state, args[0]); ensureContent(state, held.snapshot)
      const bytes = held.snapshot.raw.subarray(held.offset)
      held.offset = held.snapshot.raw.length; return encoded(bytes, format)
    }
    const absolute = absolutePath(state, args[0]), item = lookup(state, absolute)
    if (item.kind === 'absent') throw missing(state, absolute, 'open')
    if (item.kind !== 'file') fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'readFile regular source')
    ensureContent(state, item.snapshot)
    return encoded(item.snapshot.raw, format)
  }
  if (method === 'openSync') {
    readFlags(state, args[1])
    if (args[2] !== undefined && !Number.isInteger(args[2])) fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'mode')
    const absolute = absolutePath(state, args[0]), item = lookup(state, absolute)
    if (item.kind === 'absent') throw missing(state, absolute, 'open')
    if (item.kind !== 'file') fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'read lease regular source')
    return makeLease(state, item.snapshot)
  }
  if (method === 'existsSync') return lookup(state, absolutePath(state, args[0])).kind !== 'absent'
  if (method === 'statSync' || method === 'lstatSync') {
    const value = statOptions(state, args[1]), absolute = absolutePath(state, args[0]), item = lookup(state, absolute)
    if (item.kind === 'absent') {
      if (value.throwIfNoEntry === false) return undefined
      throw missing(state, absolute, 'stat')
    }
    return statOf(state, item, value)
  }
  if (method === 'realpathSync' || method === 'realpathSync.native') {
    const value = typeof args[1] === 'string' ? { encoding: args[1] } : options(state, args[1], ['encoding'])
    const format = encoding(state, value.encoding, { buffer: true }), absolute = absolutePath(state, args[0]), item = lookup(state, absolute)
    if (item.kind === 'absent') throw missing(state, absolute, 'realpath')
    return format === 'buffer' ? Buffer.from(absolute) : format === null ? absolute : Buffer.from(absolute).toString(format)
  }
  if (method === 'readdirSync') {
    const value = typeof args[1] === 'string' ? { encoding: args[1] } : options(state, args[1], ['encoding', 'withFileTypes'])
    const format = encoding(state, value.encoding ?? 'utf8', { buffer: true })
    if (value.withFileTypes !== undefined && typeof value.withFileTypes !== 'boolean') fail(state, 'NATIVE_READ_OPTIONS_UNSUPPORTED', 'Dirent')
    const absolute = absolutePath(state, args[0]), item = lookup(state, absolute)
    if (item.kind === 'absent') throw missing(state, absolute, 'scandir')
    if (item.kind !== 'directory') fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'directory enumeration')
    const dir = item.dir; verifyDirectory(state, dir)
    const before = dir.generation, entries = fs.readdirSync(fdPath(dir.fd)), names = [...entries].sort()
    if (generation(fs.fstatSync(dir.fd, { bigint: true })) !== before) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'directory enumeration generation')
    if (dir.names !== null && !equal(dir.names, names)) fail(state, 'NATIVE_READ_SOURCE_DRIFT', 'directory names')
    dir.names = names
    const results = entries.map(name => {
      const resultName = encoded(Buffer.from(name), format)
      if (!value.withFileTypes) return resultName
      const named = fs.lstatSync(childPath(dir, name), { bigint: true })
      if (named.isSymbolicLink() || !named.isDirectory() && !regular(named)) fail(state, 'NATIVE_READ_SOURCE_UNSAFE', 'enumerated entry type')
      return dirent(resultName, absolute, named.isDirectory() ? 'directory' : 'file')
    })
    verifyDirectory(state, dir); return results
  }
  fail(state, 'NATIVE_READ_IO_UNSUPPORTED', String(method))
}
// Only the module-local facade uses this dispatch; it mints no authority and
// never accepts a context or a caller-supplied read callback.
export function nativeReadFsCall(method, args) {
  const state = ambient
  if (!state) fail(null, 'NATIVE_READ_CONTEXT_INVALID', 'facade dispatch outside context')
  live(state.handle)
  return guarded(state, () => {
    validateCall(state, method, args)
    verify(state)
    let result
    try { result = dispatch(state, method, args) }
    catch (error) { if (MISSING.has(error)) verify(state); throw error }
    verify(state); return result
  })
}

END_WHOLE_SOURCE

BEGIN_WHOLE_SOURCE podcast/tools/lib/podcast-web-session.mjs bytes=81241 sha256=24ce301aa18e06041ebb9b55f04f7f06d0d71d25a3df3758f8d755384bea356f
// C08-U27-WEB-NORMAL-1：預設關閉的 Claude web normal staging helper。
//
// 邊界（不是 native web 接通、不是 canonical 主筆切換）：
//   - 沒有任何 tick／inbox／author job import 這支；每個會寫檔的入口都要 enabled === true，
//     而且只寫 caller 明示、已存在、與 podcast root／repo／受保護 root 都不重疊的隔離 output root。
//   - podcast root 一律唯讀：不取 writer guard、不寫 staged／review／inbox／source-freeze，
//     缺有效凍結回 WAITING_SOURCE_FREEZE，不替正在製作的原料先凍結。
//   - 來源只認原 producer 已落地的 brief／source-freeze／method snapshot 與真 checker 狀態；
//     研究階段（週三 1 件、週五 3 件）沒過就 WAITING_RESEARCH，寫稿三原件不能代替研究。
//   - raw3（broadcast-script.md、title-and-description.md、candidate-review.md）exact UTF-8
//     bytes 不可變。程式只代算 SHA、補 schema／episode／sources 完整性欄、用原 mergeReviewMarkdown
//     合併唯一 fence；四問、anchor、lessons、reviewed_at、blocking_findings 與散文由主筆交。
//   - normal budget：穩定 subject = episode＋air_date＋slot＋normal-author，r0 → 一次 exact-parent r1。
//     request／session／packet／content 都不是額度鍵；O_EXCL reservation 決定唯一贏家，
//     crash 保留 reservation／原件／journal 精確續接，不刪、不重建、不 reset。
//   - 額度只在固定 authority（B1）：P=realpath(podcastDir) 必須是同一 repo 的直接 R/podcast（R/.git 為 regular
//     file／directory、git top-level 精確為 R、origin 正規化為 qw2811569/jcv-podcast），
//     A=dirname(R)/.jcv-podcast-state/web-normal-authorities/sha256(UTF-8(P)) 由程式算出，不收任何 override。
//     consumer 先算 A 再核 binding.authority_root；不等即 AUTHORITY_MIGRATION_REQUIRED，不跟隨舊指標。
//     只有獨立 controller 入口 provisionWebNormalAuthority 會建立 anchor→binding（O_EXCL、不覆寫）；
//     export／stage／readback／plan 從不呼叫它。partial、衝突、非空未知 A 一律具名 fail closed，不刪、不重建。
//     caller 的 outputRoot 只放 packet 副本，不能另起 counter。P 搬遷／掛載別名／跨 checkout 合併額度不支援。
//     這是程式選址與受控 provision 的邊界，不是同 OS 帳號任意改檔的防護。
//   - 新 reservation 前（B3）在 A 內寫 content-addressed、write-once revision context（packet core、歷史 research
//     與 merge base exact bytes、prior_adopted、writing brief），reservation 綁 context digest。已完成 revision
//     每次 retry／r1 前置／readback／plan 都經同一唯讀驗證器：以已驗 raw3＋context＋reservation 經唯一生成器
//     （原 completeSelfReview＋mergeReviewMarkdown）逐 byte 重建 merged／envelope／receipt；缺檔、漂移、
//     外來改動後重算 receipt 都保留現場 fail closed，不重算壞收據、不重產。
//   - v1（R1 前）lineage 沒有可認證 context：不改寫、不遷移，只回 LEGACY_REVISION_CONTEXT_UNAVAILABLE，
//     保留原 cap／bytes，不再 reserve。
//   - 週五：SOURCE_READY 前唯讀重跑原 promote-friday-events 驗證（write:false），staged 與 canonical
//     必須是同一對且 writing brief 綁同一 bytes；checker／verifier／inspect 不接受注入。
//   - 產出只是可 review 的 envelope／plan 與候選收據，不標 ACCEPTED／ADOPTED／READY；
//     canonical 切換須沿用同一 lineage，缺 binding 證據時一律 WAITING_CANONICAL_LINEAGE_BINDING。
//   - D1–D3 native 依賴沒有實作驗證器，任何申報（Artifact、GitHub sync、CLI fixture、actor code）
//     都只回對應 WAITING，不升格。
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

import { loadEpisodeContract } from './episode-contract.mjs'
import { AUTHOR_TRANSACTION_RELATIVE } from './podcast-author-policy.mjs'
import { COWORK_SELF_REVIEW_FENCE_TAG, COWORK_SELF_REVIEW_SCHEMA_VERSION } from './cowork-editorial-review.mjs'
import { inspectSourceFreeze } from './podcast-source-freeze.mjs'
import { inspectCoworkHandoff } from '../run-cowork-handoff.mjs'
import { checkCoworkBrief } from '../check-cowork-brief.mjs'
import { checkCoworkStaged, checkStagedContent } from '../check-cowork-staged.mjs'
import { INBOX_SCHEMA_VERSION, mergeReviewMarkdown } from '../run-podcast-inbox-job.mjs'
import { FRIDAY_EVENT_FILES, promoteFridayEvents } from '../promote-friday-events.mjs'

export const WEB_NORMAL_STAGING_SCHEMA = 'podcast-web-normal-staging/v1'
export const WEB_NORMAL_PACKET_SCHEMA = 'podcast-web-normal-packet/v1'
export const WEB_NORMAL_ENABLED_BY_DEFAULT = false
export const RAW3_FILES = Object.freeze(['broadcast-script.md', 'title-and-description.md', 'candidate-review.md'])
export const NORMAL_REVISION_CAP = 1
export const NATIVE_DEPENDENCIES = Object.freeze({
  D1: 'WAITING_PRIVATE_DRIVE_IDENTITY',
  D2: 'WAITING_WEB_SOURCE_READ',
  D3: 'WAITING_RAW3_TRANSPORT',
})
export const CANONICAL_BINDING_WAITING = 'WAITING_CANONICAL_LINEAGE_BINDING'
export const AUTHORITY_BINDING_FILE = 'web-normal-authority-binding.json'
export const AUTHORITY_BINDING_SCHEMA = 'podcast-web-normal-authority-binding/v2'
export const LEGACY_AUTHORITY_BINDING_SCHEMA = 'podcast-web-normal-authority-binding/v1'
export const AUTHORITY_ANCHOR_FILE = 'authority.json'
export const AUTHORITY_ANCHOR_SCHEMA = 'podcast-web-normal-authority/v2'
export const AUTHORITY_BINDING_WAITING = 'WAITING_WEB_NORMAL_AUTHORITY_BINDING'
export const AUTHORITY_MIGRATION_REQUIRED = 'AUTHORITY_MIGRATION_REQUIRED'
export const AUTHORITY_REPO_IDENTITY = 'qw2811569/jcv-podcast'
export const AUTHORITY_STATE_DIR = '.jcv-podcast-state'
export const AUTHORITY_NAMESPACE = 'web-normal-authorities'
// v2 lineage（subject／reservation／receipt）與 revision context；v1 原件沿用 WEB_NORMAL_STAGING_SCHEMA。
export const WEB_NORMAL_LINEAGE_SCHEMA = 'podcast-web-normal-lineage/v2'
export const WEB_NORMAL_CONTEXT_SCHEMA = 'podcast-web-normal-revision-context/v2'
export const LEGACY_CONTEXT_UNAVAILABLE = 'LEGACY_REVISION_CONTEXT_UNAVAILABLE'
const AUTHORITY_SCOPE = 'web normal staging budget authority; canonical consumer not enabled'
const AUTHORITY_BINDING_KEYS = ['schema', 'binding_id', 'podcast_root', 'repo_root', 'repo_identity', 'authority_root', 'approved_by', 'approved_at', 'scope', 'canonical_consumer_enabled']
const AUTHORITY_ANCHOR_KEYS = ['schema', 'binding_id', 'podcast_root', 'authority_root']
const LEGACY_RESERVATION_KEYS = ['schema', 'subject_id', 'subject_key', 'authority_binding_id', 'revision', 'parent_digest', 'raw3_digest', 'raw3', 'packet_id', 'observed_at', 'reserving_request_id']
const RESERVATION_KEYS = ['schema', 'subject_id', 'subject_key', 'authority_binding_id', 'revision', 'parent_digest', 'raw3_digest', 'raw3', 'packet_id', 'context_digest', 'observed_at', 'reserving_request_id']
const CONTEXT_KEYS = ['schema', 'subject_id', 'subject_key', 'authority_binding_id', 'packet_id', 'core', 'research', 'merge_base', 'prior_adopted', 'writing_brief']
const PRIOR_ADOPTED_FILES = ['broadcast-script.md', 'title-and-description.md']
const COMPLETION_EVENTS = new Set(['CANDIDATE_STAGED', 'RESUMED_COMPLETE', 'NOOP_SAME_INTENT'])
// 這些入口只走原 checker；注入替代 checker／verifier／inspect 或另指 authority 都是繞過，不收。
const REFUSED_OVERRIDES = ['briefChecker', 'stagedChecker', 'inspect', 'verifySelectionValidation', 'authorityRoot', 'stagingRoot', 'stateBase', 'repoRoot']
const WRITING_READY_STATES = new Set(['WRITING_REQUIRED', 'WRITING_REVIEW_REQUIRED', 'SELF_REVIEWED_DRAFT'])
const RESEARCH_WAIT_STATES = new Set(['RESEARCH_REQUIRED', 'RESEARCH_REPAIR_REQUIRED'])
const PREPARE_WAIT_STATES = new Set(['WRITING_PREPARE_REQUIRED', 'WRITING_BINDING_BLOCKED'])
const PROTECTED_STATES = new Set(['RECORDED_PROTECTED', 'RECORDING_STATE_BLOCKED', 'INBOX_TRANSACTION_BLOCKED', 'SKIPPED'])
const MODULE_REPO_ROOT = path.resolve(import.meta.dirname, '../../..')
const SHA_RE = /^[a-f0-9]{64}$/u
const CLAIMS = Object.freeze({ accepted: false, adopted: false, ready: false, recording_ready: false, canonical: false, published: false })

const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const stableSha = value => sha(Buffer.from(JSON.stringify(value), 'utf8'))
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8')

export class WebSessionError extends Error {
  constructor(code, detail = '') { super(detail ? `${code} ${detail}` : code); this.name = 'WebSessionError'; this.code = code }
}
const fail = (code, detail) => { throw new WebSessionError(code, detail) }
const within = (root, candidate) => {
  const relative = path.relative(root, candidate)
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
}

// ---- isolated output root ----

// 只接受 caller 先建立好的絕對真目錄：每層 lstat 拒 symlink，realpath 必須等於字面路徑，
// 與 podcast root、本 repo、caller 指定的受保護 root 互不包含，也不能是同一 inode 的掛載別名。
export function resolveStagingRoot({ outputRoot, podcastDir, protectedRoots = [] }) {
  if (typeof outputRoot !== 'string' || !path.isAbsolute(outputRoot) || outputRoot.includes('\0') ||
      outputRoot.split(/[\\/]/u).includes('..')) fail('STAGING_ROOT_NOT_ABSOLUTE', String(outputRoot))
  const lexical = path.resolve(outputRoot)
  let current = path.parse(lexical).root
  for (const part of lexical.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part)
    let stat
    try { stat = fs.lstatSync(current) } catch (error) { fail('STAGING_ROOT_MISSING', `${current} ${error.code ?? ''}`) }
    if (stat.isSymbolicLink()) fail('STAGING_ROOT_SYMLINK', current)
    if (!stat.isDirectory()) fail('STAGING_ROOT_NOT_DIRECTORY', current)
  }
  const real = fs.realpathSync(lexical)
  if (real !== lexical) fail('STAGING_ROOT_ALIAS', lexical)
  // 其他 repo／worktree 內一律拒絕：staging 不得落在任何 git 工作樹裡（含本 repo 以外的 checkout）。
  for (let dir = real; ; dir = path.dirname(dir)) {
    if (lexists(path.join(dir, '.git'))) fail('STAGING_ROOT_INSIDE_REPOSITORY', dir)
    if (path.dirname(dir) === dir) break
  }
  const realStat = fs.statSync(real)
  const guarded = [podcastDir, MODULE_REPO_ROOT, ...protectedRoots].map(value => {
    if (typeof value !== 'string' || !value) fail('PROTECTED_ROOT_INVALID', String(value))
    const resolved = path.resolve(value)
    try { return fs.realpathSync(resolved) } catch { return resolved }
  })
  for (const root of guarded) {
    if (within(root, real) || within(real, root)) fail('STAGING_ROOT_OVERLAPS_PROTECTED', `${real} ~ ${root}`)
    try {
      const stat = fs.statSync(root)
      if (stat.dev === realStat.dev && stat.ino === realStat.ino) fail('STAGING_ROOT_OVERLAPS_PROTECTED', `${real} inode ${root}`)
    } catch (error) { if (error instanceof WebSessionError) throw error }
  }
  return real
}

// staging root 內的子目錄：逐層 lstat，已存在者必須是真目錄，缺的才 mkdir（不 recursive 跟隨別名）。
function stagingDir(stagingRoot, relativeParts) {
  let current = stagingRoot
  for (const part of relativeParts) {
    if (!part || part === '.' || part === '..' || part.includes('/') || part.includes('\\')) fail('STAGING_UNSAFE_PATH', relativeParts.join('/'))
    current = path.join(current, part)
    try { fs.mkdirSync(current, { mode: 0o700 }) } catch (error) { if (error.code !== 'EEXIST') throw error }
    const stat = fs.lstatSync(current)
    if (stat.isSymbolicLink() || !stat.isDirectory()) fail('STAGING_UNSAFE_PATH', current)
  }
  return current
}

function readRegularIn(root, file) {
  if (process.platform !== 'linux' || ['O_DIRECTORY', 'O_NOFOLLOW', 'O_NONBLOCK'].some(key =>
    typeof fs.constants[key] !== 'number')) fail('STAGING_READ_UNSUPPORTED', process.platform)
  if (typeof root !== 'string' || typeof file !== 'string' || !path.isAbsolute(root) || !path.isAbsolute(file) ||
      root.includes('\0') || file.includes('\0') || path.resolve(root) !== root || path.resolve(file) !== file ||
      !within(root, file) || root === file) fail('STAGING_UNSAFE_PATH', String(file))
  const descriptors = [], directories = []
  const directoryFlags = fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK
  const sameFile = (left, right) => ['dev', 'ino', 'mode', 'uid', 'gid', 'size', 'mtimeMs', 'ctimeMs', 'nlink']
    .every(key => left[key] === right[key])
  const regular = stat => stat.isFile() && stat.nlink === 1
  const verifyDirectories = () => {
    for (const directory of directories) {
      const held = fs.fstatSync(directory.fd)
      const named = fs.lstatSync(directory.named)
      if (!held.isDirectory() || !named.isDirectory() || held.nlink < 1 ||
          ['dev', 'ino', 'mode', 'uid', 'gid'].some(key => held[key] !== directory.stat[key] || named[key] !== directory.stat[key]) ||
          fs.readlinkSync(`/proc/self/fd/${directory.fd}`) !== directory.path) fail('STAGING_UNSAFE_PATH', file)
    }
  }
  let primary
  try {
    // Walk from / so a symlink above root cannot redirect the descriptor walk.
    // Linux's descriptor namespace anchors each child lookup to its held parent.
    let currentPath = '/', parent = null
    for (const part of ['', ...path.dirname(file).slice(1).split('/').filter(Boolean)]) {
      const named = parent === null ? '/' : `/proc/self/fd/${parent}/${part}`
      if (parent !== null) currentPath = path.join(currentPath, part)
      verifyDirectories()
      const before = fs.lstatSync(named)
      if (!before.isDirectory() || before.isSymbolicLink()) fail('STAGING_UNSAFE_PATH', file)
      const fd = fs.openSync(named, directoryFlags)
      descriptors.push(fd)
      const held = fs.fstatSync(fd), after = fs.lstatSync(named)
      if (!held.isDirectory() || held.nlink < 1 || !after.isDirectory() ||
          ['dev', 'ino', 'mode', 'uid', 'gid'].some(key => held[key] !== before[key] || after[key] !== held[key]) ||
          fs.readlinkSync(`/proc/self/fd/${fd}`) !== currentPath) fail('STAGING_UNSAFE_PATH', file)
      directories.push({ fd, named, path: currentPath, stat: held })
      parent = fd
    }
    verifyDirectories()
    const named = `/proc/self/fd/${parent}/${path.basename(file)}`
    const before = fs.lstatSync(named)
    if (!regular(before)) fail('STAGING_UNSAFE_PATH', file)
    const fd = fs.openSync(named, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    descriptors.push(fd)
    // A swapped FIFO must be rejected before any read, rather than waiting for a writer.
    const held = fs.fstatSync(fd)
    if (!regular(held) || !sameFile(before, held) || fs.readlinkSync(`/proc/self/fd/${fd}`) !== file) fail('STAGING_UNSAFE_PATH', file)
    verifyDirectories()
    const bytes = fs.readFileSync(fd)
    const after = fs.fstatSync(fd), current = fs.lstatSync(named)
    if (!regular(after) || !regular(current) || !sameFile(held, after) || !sameFile(after, current) ||
        bytes.length !== after.size) fail('STAGING_UNSAFE_PATH', file)
    verifyDirectories()
    return bytes
  } catch (error) { primary = error; throw error }
  finally {
    let cleanup
    for (const fd of descriptors.reverse()) {
      try { fs.closeSync(fd) } catch (error) { cleanup ??= error }
    }
    if (!primary && cleanup) throw cleanup
  }
}

// 不可變寫入：O_EXCL 建檔＋fsync；已存在時 bytes 必須逐位元相同，否則保留現場 fail closed。
function writeOnce(file, bytes) {
  try {
    const fd = fs.openSync(file, 'wx', 0o600)
    try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
    return 'written'
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const stat = fs.lstatSync(file)
    if (stat.isSymbolicLink() || !stat.isFile() || !fs.readFileSync(file).equals(bytes)) fail('FOREIGN_MUTATION_PRESERVED', file)
    return 'existing'
  }
}

function appendJournal(dir, event) {
  const file = path.join(dir, 'journal.jsonl')
  try { const stat = fs.lstatSync(file); if (stat.isSymbolicLink() || !stat.isFile()) fail('STAGING_UNSAFE_PATH', file) }
  catch (error) { if (error instanceof WebSessionError || error.code !== 'ENOENT') throw error }
  fs.appendFileSync(file, `${JSON.stringify({ ...event, at: new Date().toISOString() })}\n`, { mode: 0o600 })
}

// ---- read-only source inspection ----

function podcastRegular(root, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || relative.includes('\\') ||
      relative.split('/').some(part => !part || part === '.' || part === '..')) fail('SOURCE_GAP_UNSAFE_PATH', String(relative))
  let current = root
  for (const part of relative.split('/')) {
    current = path.join(current, part)
    const stat = fs.lstatSync(current)
    if (stat.isSymbolicLink()) fail('SOURCE_GAP_SYMLINK', relative)
  }
  if (!fs.lstatSync(current).isFile()) fail('SOURCE_GAP_NOT_FILE', relative)
  return fs.readFileSync(current)
}

function lexists(file) {
  try { fs.lstatSync(file); return true } catch (error) { return error.code !== 'ENOENT' }
}

function receiptFor(root, relative, role = null) {
  const bytes = podcastRegular(root, relative)
  return { ...(role ? { role } : {}), path: relative, sha256: sha(bytes), bytes: bytes.length }
}

// mutation 前的分流：EP65 與 comparison 不在本 helper；actor／replay 不得改變身分或 root 模式。
function routeGate({ episode, mode, actor, replay }) {
  if (actor !== undefined) return { status: 'ACTOR_OVERRIDE_REFUSED', errors: ['staging 不收 actor；不得用 code／cowork／trusted actor 改變現行 role guard'] }
  if (replay !== undefined && replay !== false) return { status: 'REPLAY_REFUSED', errors: ['staging 不走 replay root 模式'] }
  if (episode === 'ep65') return { status: 'GAP_EP65_ORIGINAL_COMPARISON_ROUTE_ONLY', errors: ['EP65 只走原兩臂比較／本人採用入口；staging 不初始化、修復或採用'] }
  if (mode !== 'normal') return { status: 'GAP_COMPARISON_UNSUPPORTED', errors: [`mode=${String(mode)}；非 EP65 comparison 沒有已核契約`] }
  return null
}

function refuseOverrides(options) {
  const named = REFUSED_OVERRIDES.filter(key => options[key] !== undefined)
  return named.length ? { status: 'OVERRIDE_REFUSED', errors: [`不接受 ${named.join('、')}；只走原 checker 與固定 authority binding`],
    native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } } : null
}

// 週五研究三件中的兩事件：唯讀重跑原 promote（write:false）同一套 pair／schema／roster／source_register
// 驗證；只有 staged 與 canonical 已是同一對（idempotent）才算 writing prepare 已升格。
// writing brief 必須綁同一份 canonical bytes；缺件、不同版或 binding 不符都在 packet 前擋下。
function inspectFridayEventPair(root, episode, sources) {
  let promotion
  try { promotion = promoteFridayEvents({ podcastDir: root, episodeArg: episode, write: false }) }
  catch (error) { return { status: 'SOURCE_GAP_FRIDAY_EVENT_CONTRACT', errors: [error.message] } }
  if (promotion.state !== 'idempotent') {
    return { status: promotion.state === 'would_promote' ? 'WAITING_WRITING_PREPARE' : 'WAITING_RESEARCH',
      errors: [`Friday 事件 pair state=${promotion.state}；staged 與 canonical 尚非已升格的同一對`] }
  }
  const pair = []
  for (const [index, name] of FRIDAY_EVENT_FILES.entries()) {
    const role = ['event_review_verdicts', 'event_forward_register'][index]
    const canonical = receiptFor(root, `${episode}/${name}`, role)
    const bound = sources.filter(input => input.role === role)
    if (bound.length !== 1 || bound[0].path !== canonical.path || bound[0].sha256 !== canonical.sha256 || bound[0].bytes !== canonical.bytes) {
      return { status: 'SOURCE_GAP_FRIDAY_EVENT_BINDING', errors: [`writing brief role=${role} 未 exact 綁定 canonical ${canonical.path} ${canonical.sha256}`] }
    }
    pair.push(canonical)
  }
  return { status: 'FRIDAY_EVENT_PAIR_BOUND', pair, promotion_state: promotion.state }
}

export function inspectWebNormalSource({ podcastDir, now = new Date(), mode = 'normal', actor, replay, ...overrides }) {
  const refused = refuseOverrides(overrides)
  if (refused) return { schema: WEB_NORMAL_STAGING_SCHEMA, read_only: true, ...refused }
  const briefChecker = checkCoworkBrief, stagedChecker = checkCoworkStaged, inspect = inspectCoworkHandoff
  const root = fs.realpathSync(path.resolve(podcastDir))
  const contract = loadEpisodeContract({ podcastDir: root, episodeArg: 'auto' })
  const episode = contract.episodeArg
  const entry = contract.registry
  const base = { schema: WEB_NORMAL_STAGING_SCHEMA, episode, air_date: entry.air_date, slot_type: entry.slot_type,
    read_only: true, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } }
  const routed = routeGate({ episode, mode, actor, replay })
  if (routed) return { ...base, ...routed }
  // guard／author 交易：lexists 即擋（含 dangling symlink 或讀不到），不讀內容決定放行。
  if (lexists(path.join(root, episode, 'cowork', '.session-lock'))) {
    return { ...base, status: 'GUARD_BUSY', errors: ['writer guard 持有中；staging 不讀半寫來源、不搶鎖'] }
  }
  if (lexists(path.join(root, episode, AUTHOR_TRANSACTION_RELATIVE))) {
    return { ...base, status: 'AUTHOR_TRANSACTION_BLOCKED', errors: [`${episode}/${AUTHOR_TRANSACTION_RELATIVE} 存在`] }
  }
  const observed = inspect({ podcastDir: root, episodeArg: episode, now, briefChecker, stagedChecker })
  if (PROTECTED_STATES.has(observed.state)) return { ...base, status: observed.state, errors: observed.errors ?? [], next_action: observed.next_action }
  if (observed.state === 'INPUT_BLOCKED') return { ...base, status: 'WAITING_SOURCE', errors: observed.errors ?? [] }
  if (RESEARCH_WAIT_STATES.has(observed.state)) return { ...base, status: 'WAITING_RESEARCH', handoff_state: observed.state, errors: observed.errors ?? [] }
  if (PREPARE_WAIT_STATES.has(observed.state)) return { ...base, status: 'WAITING_WRITING_PREPARE', handoff_state: observed.state, errors: observed.errors ?? [] }
  if (!WRITING_READY_STATES.has(observed.state)) return { ...base, status: 'SOURCE_GAP_UNEXPECTED_STATE', handoff_state: observed.state, errors: observed.errors ?? [] }

  const freeze = inspectSourceFreeze({ podcastDir: root, episode, entry })
  if (freeze.status !== 'SOURCE_FREEZE_VALID') return { ...base, status: freeze.status, errors: freeze.errors }
  // 研究階段原件：週三 1、週五 3，exact 集合，真檔 readback。
  const researchFiles = entry.slot_type === 'fri' ? ['research-pack.md', ...FRIDAY_EVENT_FILES] : ['research-pack.md']
  const researchStage = []
  for (const name of researchFiles) {
    try { researchStage.push(receiptFor(root, `${episode}/cowork/staged/${name}`, 'research_stage')) }
    catch (error) { return { ...base, status: 'WAITING_RESEARCH', errors: [`研究階段原件 ${name}：${error.message}`] } }
  }
  let writingBrief
  try {
    const bytes = podcastRegular(root, `${episode}/cowork/brief.writing.json`)
    writingBrief = { receipt: { path: `${episode}/cowork/brief.writing.json`, sha256: sha(bytes), bytes: bytes.length }, value: JSON.parse(bytes) }
  } catch (error) { return { ...base, status: 'WAITING_WRITING_PREPARE', errors: [error.message] } }
  const brief = writingBrief.value
  if (brief.episode !== episode || brief.phase !== 'writing' || brief.air_date !== entry.air_date || brief.slot_type !== entry.slot_type) {
    return { ...base, status: 'SOURCE_GAP_BRIEF_IDENTITY', errors: ['writing brief episode／phase／date／slot 不符'] }
  }
  // brief 收據逐件 readback：缺檔、路徑越界或 bytes／SHA 漂移即 SOURCE_GAP，不補造。
  const sources = []
  for (const input of brief.required_inputs ?? []) {
    let actual
    try { actual = receiptFor(root, input.path, input.role) }
    catch (error) { return { ...base, status: 'SOURCE_GAP', errors: [`role=${input.role} ${error.message}`] } }
    if (actual.sha256 !== input.sha256 || actual.bytes !== input.bytes) {
      return { ...base, status: 'SOURCE_GAP_DRIFT', errors: [`role=${input.role} path=${input.path} brief=${input.sha256}/${input.bytes} actual=${actual.sha256}/${actual.bytes}`] }
    }
    sources.push(actual)
  }
  const researchPack = researchStage[0]
  if (!sources.some(input => input.role === 'staged_research_pack' && input.sha256 === researchPack.sha256)) {
    return { ...base, status: 'WAITING_RESEARCH', errors: ['writing brief 未綁定現行 staged research-pack；研究採用後須重跑 writing prepare'] }
  }
  let fridayEvents = null
  if (entry.slot_type === 'fri') {
    const checked = inspectFridayEventPair(root, episode, sources)
    if (checked.status !== 'FRIDAY_EVENT_PAIR_BOUND') return { ...base, status: checked.status, errors: checked.errors }
    fridayEvents = { promotion_state: checked.promotion_state, canonical: checked.pair }
  }
  return {
    ...base, status: 'SOURCE_READY', handoff_state: observed.state,
    core: {
      episode, air_date: entry.air_date, slot_type: entry.slot_type,
      research_brief: freeze.research_brief, writing_brief: writingBrief.receipt,
      source_freeze: freeze.freeze, method_manifest: freeze.method_manifest,
      research_stage: researchStage, sources, ...(fridayEvents ? { friday_events: fridayEvents } : {}),
    },
  }
}

// ---- fixed lineage authority ----

const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  JSON.stringify(Object.keys(value)) === JSON.stringify(keys)

export function authorityBindingId({ podcastRoot, repoRoot, repoIdentity, authorityRoot, approvedBy, approvedAt }) {
  return stableSha({ schema: AUTHORITY_BINDING_SCHEMA, podcast_root: podcastRoot, repo_root: repoRoot, repo_identity: repoIdentity,
    authority_root: authorityRoot, approved_by: approvedBy, approved_at: approvedAt })
}

// origin 身分：只認 github.com 的 https／ssh／git／scp 形式，去掉 .git 與結尾斜線後取 owner/repo（大小寫保留）。
export function normalizeOriginIdentity(url) {
  const value = String(url ?? '').trim()
  const match = /^(?:https?|ssh|git):\/\/(?:[^@/\s]+@)?github\.com(?::\d+)?\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/iu.exec(value) ??
    /^(?:[^@/\s]+@)?github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/iu.exec(value)
  return match ? `${match[1]}/${match[2]}` : null
}

// git 只讀查詢：清掉 GIT_* 環境，避免 GIT_DIR／GIT_WORK_TREE 改變選址。失敗回 null。
function gitRead(repoRoot, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')))
  const timeoutMs = 5000, maxOutputBytes = 64 * 1024
  let child
  try {
    child = spawnSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'],
      timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: maxOutputBytes })
  } catch { return null }
  return !child.error && child.status === 0 && child.signal === null && typeof child.stdout === 'string'
    ? child.stdout.replace(/\r?\n$/u, '') : null
}

// B1 固定選址：只由 P 推出 R 與 A；不向上另找 repo、不用 MODULE_REPO_ROOT、不收 stateBase／authority override。
export function resolveFixedAuthorityRoot({ podcastDir }) {
  if (typeof podcastDir !== 'string' || !podcastDir || podcastDir.includes('\0')) fail('AUTHORITY_LAYOUT_INVALID', String(podcastDir))
  let podcastRoot
  try { podcastRoot = fs.realpathSync(path.resolve(podcastDir)) } catch (error) { fail('AUTHORITY_LAYOUT_INVALID', `${podcastDir} ${error.code ?? ''}`) }
  if (path.basename(podcastRoot) !== 'podcast') fail('AUTHORITY_LAYOUT_INVALID', `${podcastRoot} 不是 <repo>/podcast`)
  const repoRoot = path.dirname(podcastRoot)
  let stat
  try { stat = fs.lstatSync(path.join(repoRoot, '.git')) } catch { fail('AUTHORITY_REPO_INVALID', `${repoRoot}/.git 不存在`) }
  if (stat.isSymbolicLink() || !(stat.isFile() || stat.isDirectory())) fail('AUTHORITY_REPO_INVALID', `${repoRoot}/.git 必須是 regular file 或 directory`)
  const top = gitRead(repoRoot, ['rev-parse', '--show-toplevel'])
  let topReal = null
  try { topReal = top ? fs.realpathSync(top) : null } catch { topReal = null }
  if (topReal !== repoRoot) fail('AUTHORITY_REPO_INVALID', `git top-level=${top} ≠ ${repoRoot}`)
  const origin = gitRead(repoRoot, ['config', '--local', '--get', 'remote.origin.url'])
  if (normalizeOriginIdentity(origin) !== AUTHORITY_REPO_IDENTITY) fail('AUTHORITY_REPO_IDENTITY_MISMATCH', `origin=${origin} 不是 ${AUTHORITY_REPO_IDENTITY}`)
  const authorityRoot = path.join(path.dirname(repoRoot), AUTHORITY_STATE_DIR, AUTHORITY_NAMESPACE, sha(Buffer.from(podcastRoot, 'utf8')))
  return { podcast_root: podcastRoot, repo_root: repoRoot, repo_identity: AUTHORITY_REPO_IDENTITY, authority_root: authorityRoot }
}

function bindingDocument(location, approvedBy, approvedAt) {
  const bindingId = authorityBindingId({ podcastRoot: location.podcast_root, repoRoot: location.repo_root, repoIdentity: location.repo_identity,
    authorityRoot: location.authority_root, approvedBy, approvedAt })
  return {
    binding: { schema: AUTHORITY_BINDING_SCHEMA, binding_id: bindingId, podcast_root: location.podcast_root, repo_root: location.repo_root,
      repo_identity: location.repo_identity, authority_root: location.authority_root, approved_by: approvedBy, approved_at: approvedAt,
      scope: AUTHORITY_SCOPE, canonical_consumer_enabled: false },
    anchor: { schema: AUTHORITY_ANCHOR_SCHEMA, binding_id: bindingId, podcast_root: location.podcast_root, authority_root: location.authority_root },
  }
}

const authorityResult = (status, errors) => ({ status, errors: [].concat(errors), writes: 0, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } })

// 唯一額度 authority（consumer 端）：先算固定 A，再讀 P 內 binding 與 A 內 anchor 互綁。
// 本函式不建立、不修復、不改指；partial、指向他處或 v1 binding 都在任何寫入前回具名狀態。
export function resolveLineageAuthority({ podcastDir, stagingRoot = null, protectedRoots = [] }) {
  let location
  try { location = resolveFixedAuthorityRoot({ podcastDir }) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return authorityResult(error.code, error.message) }
  const { podcast_root: podcastRoot, authority_root: fixedRoot } = location
  const file = path.join(podcastRoot, AUTHORITY_BINDING_FILE)
  let stat
  try { stat = fs.lstatSync(file) } catch (error) {
    if (error.code !== 'ENOENT') return authorityResult('AUTHORITY_BINDING_INVALID', error.message)
    if (lexists(fixedRoot)) return authorityResult('AUTHORITY_PARTIAL_INITIALIZATION', `${fixedRoot} 已存在但 ${AUTHORITY_BINDING_FILE} 未發佈；不自動刪除或重建`)
    return authorityResult(AUTHORITY_BINDING_WAITING, `${AUTHORITY_BINDING_FILE} 不存在；未經 controller provision 前不寫 packet、不保留額度`)
  }
  if (stat.isSymbolicLink() || !stat.isFile()) return authorityResult('AUTHORITY_BINDING_INVALID', `${AUTHORITY_BINDING_FILE} 必須是 regular file`)
  let binding, bindingBytes
  try { bindingBytes = readRegularIn(podcastRoot, file); binding = JSON.parse(bindingBytes) }
  catch (error) { return authorityResult('AUTHORITY_BINDING_INVALID', error.message) }
  if (binding?.schema === LEGACY_AUTHORITY_BINDING_SCHEMA) return authorityResult(AUTHORITY_MIGRATION_REQUIRED, 'v1 binding 指向舊 authority；搬遷不在本票，舊原件不動')
  if (binding?.authority_root !== fixedRoot) {
    return authorityResult(AUTHORITY_MIGRATION_REQUIRED, `binding authority_root=${binding?.authority_root} ≠ 固定 ${fixedRoot}；不跟隨舊指標`)
  }
  const expected = bindingDocument(location, binding.approved_by, binding.approved_at)
  if (!exactKeys(binding, AUTHORITY_BINDING_KEYS) || typeof binding.approved_by !== 'string' || !binding.approved_by.trim() ||
      !Number.isFinite(Date.parse(binding.approved_at)) || !bindingBytes.equals(jsonBytes(expected.binding))) {
    return authorityResult('AUTHORITY_BINDING_INVALID', 'binding schema／root／repo／binding_id／scope／canonical_consumer_enabled 不符')
  }
  let authorityRoot
  try {
    authorityRoot = resolveStagingRoot({ outputRoot: fixedRoot, podcastDir: podcastRoot,
      protectedRoots: [...protectedRoots, location.repo_root, ...(stagingRoot ? [stagingRoot] : [])] })
  } catch (error) {
    if (!(error instanceof WebSessionError)) throw error
    return authorityResult('AUTHORITY_BINDING_INVALID', `authority_root ${error.message}`)
  }
  let anchorBytes
  try { anchorBytes = readRegularIn(authorityRoot, path.join(authorityRoot, AUTHORITY_ANCHOR_FILE)) }
  catch (error) { return authorityResult('AUTHORITY_BINDING_INVALID', `${AUTHORITY_ANCHOR_FILE}：${error.message}`) }
  if (!anchorBytes.equals(jsonBytes(expected.anchor))) return authorityResult('AUTHORITY_BINDING_INVALID', `${AUTHORITY_ANCHOR_FILE} 未與 binding 互綁`)
  return { status: 'AUTHORITY_BOUND', root: authorityRoot, binding_id: binding.binding_id }
}

// 受控 provision（只給 controller；export／stage／readback／plan 不呼叫）。不接受可選 A。
// 順序：核 layout／安全祖先 → 建空 A → O_EXCL anchor → O_EXCL binding。已完成同設定只重讀；
// 衝突、partial、非空未知 A、指向他處的既有 binding 都回具名錯誤，不刪、不覆寫、不建空 A。
export function provisionWebNormalAuthority({ podcastDir, approvedBy, approvedAt, faults = null, ...options }) {
  const named = Object.keys(options)
  if (named.length) return authorityResult('PROVISION_OPTION_REFUSED', `不接受 ${named.join('、')}；A 只由 P 推出`)
  if (typeof approvedBy !== 'string' || !approvedBy.trim() || typeof approvedAt !== 'string' || !Number.isFinite(Date.parse(approvedAt))) {
    return authorityResult('AUTHORITY_PROVISION_INVALID', 'approvedBy／approvedAt 必須是非空字串與 ISO 時間')
  }
  let location
  try { location = resolveFixedAuthorityRoot({ podcastDir }) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return authorityResult(error.code, error.message) }
  const { podcast_root: podcastRoot, repo_root: repoRoot, authority_root: fixedRoot } = location
  const { binding, anchor } = bindingDocument(location, approvedBy, approvedAt)
  const bindingFile = path.join(podcastRoot, AUTHORITY_BINDING_FILE)
  if (lexists(bindingFile)) {
    let existing, bytes
    try { bytes = readRegularIn(podcastRoot, bindingFile); existing = JSON.parse(bytes) }
    catch (error) { return authorityResult('AUTHORITY_BINDING_INVALID', error.message) }
    if (existing?.schema === LEGACY_AUTHORITY_BINDING_SCHEMA || existing?.authority_root !== fixedRoot) {
      return authorityResult(AUTHORITY_MIGRATION_REQUIRED, `既有 binding 指向 ${existing?.authority_root}；不建空 A、不搬遷`)
    }
    if (!bytes.equals(jsonBytes(binding))) return authorityResult('AUTHORITY_PROVISION_CONFLICT', '既有 binding 與本次設定不同；不覆寫')
    const bound = resolveLineageAuthority({ podcastDir: podcastRoot })
    return bound.status === 'AUTHORITY_BOUND' ? { ...bound, status: 'AUTHORITY_ALREADY_PROVISIONED', writes: 0 } : bound
  }
  // 安全祖先：dirname(R) 來自 realpath，本身無 symlink；往上不得有任何 .git，state 不落工作樹。
  for (let dir = path.dirname(repoRoot); ; dir = path.dirname(dir)) {
    if (lexists(path.join(dir, '.git'))) return authorityResult('AUTHORITY_STATE_INSIDE_REPOSITORY', dir)
    if (path.dirname(dir) === dir) break
  }
  for (let dir = fixedRoot; dir !== path.dirname(repoRoot); dir = path.dirname(dir)) {
    if (!lexists(dir)) continue
    const stat = fs.lstatSync(dir)
    if (stat.isSymbolicLink() || !stat.isDirectory()) return authorityResult('AUTHORITY_STATE_UNSAFE_PATH', dir)
  }
  if (lexists(fixedRoot)) {
    const names = fs.readdirSync(fixedRoot)
    if (names.includes(AUTHORITY_ANCHOR_FILE)) return authorityResult('AUTHORITY_PARTIAL_INITIALIZATION', `${fixedRoot} 已有 anchor 但 binding 未發佈；不自動完成或重建`)
    if (names.length) return authorityResult('AUTHORITY_ROOT_NOT_EMPTY_UNKNOWN', `${fixedRoot} 含未知項目 ${names.sort().join('、')}`)
  }
  let authorityRoot
  try {
    stagingDir(path.dirname(repoRoot), [AUTHORITY_STATE_DIR, AUTHORITY_NAMESPACE, path.basename(fixedRoot)])
    authorityRoot = resolveStagingRoot({ outputRoot: fixedRoot, podcastDir: podcastRoot, protectedRoots: [repoRoot] })
  } catch (error) { if (!(error instanceof WebSessionError)) throw error; return authorityResult('AUTHORITY_STATE_UNSAFE_PATH', error.message) }
  const exclusive = (file, bytes) => {
    const fd = fs.openSync(file, 'wx', 0o600)
    try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  }
  try { exclusive(path.join(authorityRoot, AUTHORITY_ANCHOR_FILE), jsonBytes(anchor)) }
  catch (error) { if (error.code !== 'EEXIST') throw error; return authorityResult('AUTHORITY_PROVISION_RACE_LOST', '另一 provision 已發佈 anchor；保留現場，完成後重讀') }
  faults?.('anchor')
  try { exclusive(bindingFile, jsonBytes(binding)) }
  catch (error) { if (error.code !== 'EEXIST') throw error; return { ...authorityResult('AUTHORITY_PROVISION_CONFLICT', 'binding 在 anchor 後被另一方發佈；保留現場'), writes: 1 } }
  return { status: 'AUTHORITY_PROVISIONED', root: authorityRoot, binding_id: binding.binding_id, writes: 2, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } }
}

// ---- packet export ----

function packetFiles(core) {
  const seen = new Map()
  const add = item => { if (item && !seen.has(item.path)) seen.set(item.path, { path: item.path, sha256: item.sha256, bytes: item.bytes }) }
  add(core.research_brief); add(core.writing_brief); add(core.source_freeze)
  if (core.method_manifest) { add(core.method_manifest); for (const input of core.method_manifest.inputs) add(input) }
  for (const item of core.research_stage) add(item)
  for (const item of core.sources) add(item)
  return [...seen.values()].sort((a, b) => a.path.localeCompare(b.path, 'en'))
}

export function webNormalPacketId(core) {
  return stableSha({ schema: WEB_NORMAL_PACKET_SCHEMA, core })
}

export function exportWebNormalPacket({ enabled = WEB_NORMAL_ENABLED_BY_DEFAULT, podcastDir, outputRoot, protectedRoots = [], ...options }) {
  if (enabled !== true) return { status: 'DISABLED_BY_DEFAULT', writes: 0 }
  const stagingRoot = resolveStagingRoot({ outputRoot, podcastDir, protectedRoots })
  const root = fs.realpathSync(path.resolve(podcastDir))
  const source = inspectWebNormalSource({ podcastDir: root, ...options })
  if (source.status !== 'SOURCE_READY') return { ...source, writes: 0 }
  // packet 也是輸出：未具固定 authority 前零寫入。
  const authority = resolveLineageAuthority({ podcastDir: root, stagingRoot, protectedRoots })
  if (authority.status !== 'AUTHORITY_BOUND') return authority
  const { core } = source
  const packetId = webNormalPacketId(core)
  const dir = stagingDir(stagingRoot, [core.episode, 'packets', packetId])
  const files = []
  for (const item of packetFiles(core)) {
    // 單次讀取→比對收據→寫副本→副本 readback；讀到的 bytes 與 inspect 當下不同即 drift。
    const bytes = podcastRegular(root, item.path)
    if (sha(bytes) !== item.sha256 || bytes.length !== item.bytes) fail('SOURCE_GAP_DRIFT', item.path)
    const parts = ['files', ...item.path.split('/')]
    const target = path.join(stagingDir(dir, parts.slice(0, -1)), parts.at(-1))
    writeOnce(target, bytes)
    const copy = readRegularIn(stagingRoot, target)
    if (sha(copy) !== item.sha256 || copy.length !== item.bytes) fail('PACKET_READBACK_MISMATCH', item.path)
    files.push({ ...item, packet_path: parts.join('/') })
  }
  const manifest = {
    schema: WEB_NORMAL_PACKET_SCHEMA, packet_id: packetId, staging_only: true,
    provenance: 'program readback of existing producer artifacts under podcast root; not native web transport',
    core, files, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS },
  }
  writeOnce(path.join(dir, 'manifest.json'), jsonBytes(manifest))
  return { status: 'PACKET_STAGED', packet_id: packetId, episode: core.episode, file_count: files.length,
    manifest_path: path.join(dir, 'manifest.json'), native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } }
}

// 從 staging root 讀回 packet：manifest 自證 packet_id，所有副本逐件 SHA／bytes readback。
export function readWebNormalPacket({ stagingRoot, episode, packetId }) {
  if (!SHA_RE.test(String(packetId ?? ''))) fail('PACKET_ID_INVALID', String(packetId))
  const dir = path.join(stagingRoot, episode, 'packets', packetId)
  let manifest
  try { manifest = JSON.parse(readRegularIn(stagingRoot, path.join(dir, 'manifest.json'))) }
  catch (error) { if (error instanceof WebSessionError) throw error; fail('PACKET_NOT_FOUND', `${episode}/${packetId}`) }
  if (manifest.schema !== WEB_NORMAL_PACKET_SCHEMA || manifest.packet_id !== packetId || webNormalPacketId(manifest.core) !== packetId ||
      manifest.core?.episode !== episode) fail('PACKET_MANIFEST_DRIFT', packetId)
  const expected = packetFiles(manifest.core)
  if (JSON.stringify(expected.map(({ path: p, sha256, bytes }) => [p, sha256, bytes])) !==
      JSON.stringify(manifest.files.map(({ path: p, sha256, bytes }) => [p, sha256, bytes]))) fail('PACKET_MANIFEST_DRIFT', 'file list')
  for (const item of manifest.files) {
    const bytes = readRegularIn(stagingRoot, path.join(dir, ...item.packet_path.split('/')))
    if (sha(bytes) !== item.sha256 || bytes.length !== item.bytes) fail('PACKET_READBACK_MISMATCH', item.path)
  }
  return manifest
}

// ---- raw3 + self-review ----

function fenceRegex() { return new RegExp('```' + COWORK_SELF_REVIEW_FENCE_TAG + '[ \\t]*\\r?\\n([\\s\\S]*?)```', 'gu') }

export function raw3Digest(raw3) {
  return stableSha(RAW3_FILES.map(name => [name, sha(raw3[name]), raw3[name].length]))
}

function normalizeRaw3(raw3) {
  if (!raw3 || typeof raw3 !== 'object' || Array.isArray(raw3)) fail('RAW3_SHAPE', 'raw3 必須是 object')
  const names = Object.keys(raw3).sort()
  if (JSON.stringify(names) !== JSON.stringify([...RAW3_FILES].sort())) fail('RAW3_FILE_SET', `需恰為 ${RAW3_FILES.join('、')}，實際 ${names.join('、') || '（空）'}`)
  const out = {}
  for (const name of RAW3_FILES) {
    const value = raw3[name]
    const bytes = Buffer.isBuffer(value) ? Buffer.from(value) : typeof value === 'string' ? Buffer.from(value, 'utf8') : null
    if (!bytes || !bytes.length) fail('RAW3_CONTENT', `${name} 必須是非空 UTF-8`)
    let text
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) } catch { fail('RAW3_CONTENT', `${name} 不是合法 UTF-8`) }
    if (text.startsWith('﻿')) fail('RAW3_CONTENT', `${name} 不得以 BOM 開頭`)
    if (!text.trim()) fail('RAW3_CONTENT', `${name} 不得為空白`)
    out[name] = bytes
  }
  return out
}

// candidate-review.md：唯一 fence 是主筆自審 JSON，fence 外散文是 review_append。
// 程式只補 schema_version／episode／sources 三個完整性欄；主筆已寫的值不同就拒絕，不覆蓋。
export function completeSelfReview({ reviewText, episode, research, script, title }) {
  const blocks = [...reviewText.matchAll(fenceRegex())]
  if (blocks.length !== 1) fail('SELF_REVIEW_FENCE', `candidate-review.md 需唯一 ${COWORK_SELF_REVIEW_FENCE_TAG} fence，實際 ${blocks.length}`)
  let review
  try { review = JSON.parse(blocks[0][1]) } catch (error) { fail('SELF_REVIEW_JSON', error.message) }
  if (!review || typeof review !== 'object' || Array.isArray(review)) fail('SELF_REVIEW_JSON', '頂層必須是 object')
  if (JSON.stringify(review).includes('`')) fail('SELF_REVIEW_JSON', 'self_review 內不得含 backtick')
  for (const key of ['reviewed_at', 'answers', 'lessons', 'blocking_findings']) {
    if (!Object.hasOwn(review, key)) fail('SELF_REVIEW_AUTHOR_FIELD_MISSING', `${key} 必須由主筆提供，程式不代填`)
  }
  const fill = (key, value) => {
    if (review[key] === undefined) review[key] = value
    else if (review[key] !== value) fail('SELF_REVIEW_INTEGRITY_MISMATCH', `${key}=${JSON.stringify(review[key])}，應為 ${JSON.stringify(value)}`)
  }
  fill('schema_version', COWORK_SELF_REVIEW_SCHEMA_VERSION)
  fill('episode', episode)
  const actual = { research: sha(research), script: sha(script), title: sha(title) }
  if (review.sources !== undefined && (review.sources === null || typeof review.sources !== 'object' || Array.isArray(review.sources))) fail('SELF_REVIEW_INTEGRITY_MISMATCH', 'sources 必須是 object')
  const sources = { ...(review.sources ?? {}) }
  for (const [key, value] of Object.entries(actual)) {
    const claimed = sources[key]?.sha256
    if (claimed !== undefined && claimed !== value) fail('SELF_REVIEW_INTEGRITY_MISMATCH', `sources.${key}.sha256 不是本版原件`)
    sources[key] = { ...(sources[key] ?? {}), sha256: value }
  }
  review.sources = sources
  const prose = reviewText.replace(fenceRegex(), '').trim()
  // 只有標題列不算散文；review_append 原樣保留主筆全文（含標題），程式不改寫。
  if (!prose.split(/\r?\n/u).some(line => line.trim() && !/^#{1,6}\s/u.test(line))) {
    fail('SELF_REVIEW_PROSE_MISSING', 'candidate-review.md 需主筆散文（稿錄回看、採用理由、缺件）')
  }
  return { selfReview: review, reviewAppend: prose }
}

// ---- normal durable lineage（只在固定 authority root）----

export function normalSubject({ episode, airDate, slotType }) {
  const key = `normal-author:${episode}:${airDate}:${slotType}`
  return { key, id: sha(Buffer.from(key, 'utf8')) }
}

function lineagePaths(authorityRoot, subject, episode, create = true) {
  if (!create) {
    const dir = path.join(authorityRoot, episode, 'normal-lineage', subject.id)
    return { dir, reservations: path.join(dir, 'reservations'), revisions: path.join(dir, 'revisions') }
  }
  const dir = stagingDir(authorityRoot, [episode, 'normal-lineage', subject.id])
  return { dir, reservations: stagingDir(dir, ['reservations']), revisions: stagingDir(dir, ['revisions']) }
}

function readJsonIfPresent(root, file) {
  try { fs.lstatSync(file) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
  try { return JSON.parse(readRegularIn(root, file)) }
  catch (error) { if (error instanceof WebSessionError) throw error; fail('LINEAGE_UNREADABLE_PRESERVED', file) }
}

function realDirectory(file) {
  const stat = fs.lstatSync(file)
  if (stat.isSymbolicLink() || !stat.isDirectory()) fail('STAGING_UNSAFE_PATH', file)
}

function onlyEntries(dir, allowed) {
  if (!lexists(dir)) return []
  realDirectory(dir)
  const names = fs.readdirSync(dir).sort()
  for (const name of names) if (!allowed(name)) fail('LINEAGE_FOREIGN_ENTRY_PRESERVED', path.join(dir, name))
  return names
}

function subjectDocument(subject, identity) {
  return { schema: WEB_NORMAL_LINEAGE_SCHEMA, subject_key: subject.key, subject_id: subject.id,
    episode: identity.episode, air_date: identity.air_date, slot_type: identity.slot_type, authority_binding_id: identity.authority_binding_id,
    cap: { revisions: ['r0', 'r1'], max_revision: NORMAL_REVISION_CAP, rule: 'r0 then one exact-parent r1; r2 rejected' },
    budget_scope: 'single fixed authority lineage shared with any future canonical consumer; output roots hold copies only; not a canonical allowance',
    canonical_binding: CANONICAL_BINDING_WAITING }
}

function receiptDocument(reservation, { reservationSha, envelopeSha, mergedSha }) {
  return {
    schema: WEB_NORMAL_LINEAGE_SCHEMA, status: 'CANDIDATE_STAGED_FOR_REVIEW',
    subject_id: reservation.subject_id, subject_key: reservation.subject_key, authority_binding_id: reservation.authority_binding_id,
    revision: reservation.revision, parent_digest: reservation.parent_digest, raw3_digest: reservation.raw3_digest, raw3: reservation.raw3,
    packet_id: reservation.packet_id, context_digest: reservation.context_digest,
    reservation_sha256: reservationSha, envelope_sha256: envelopeSha, merged_review_sha256: mergedSha,
    budget: { cap_max_revision: NORMAL_REVISION_CAP, consumed_through: reservation.revision, remaining_revisions: NORMAL_REVISION_CAP - reservation.revision },
    canonical_binding: CANONICAL_BINDING_WAITING, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS },
    note: '可 review 候選與 staging 額度證據；不是採用、可錄或 canonical 額度。',
  }
}

function raw3Metadata(raw3) {
  return Array.isArray(raw3) && raw3.length === RAW3_FILES.length && raw3.every((item, index) =>
    exactKeys(item, ['name', 'sha256', 'bytes']) && item.name === RAW3_FILES[index] && SHA_RE.test(item.sha256) && Number.isInteger(item.bytes) && item.bytes > 0)
}

// reservation 原件：exact key／順序／序列化 bytes、raw3 metadata 自證 digest、r0 parent=null、r1 parent=r0。
// v1（無 context_digest）只辨識、不認證：標 legacy，保留原 cap／bytes，由呼叫端回 LEGACY_REVISION_CONTEXT_UNAVAILABLE。
function loadReservations(root, paths, subject, identity) {
  const found = [], bytes = []
  let legacy = false
  for (const name of onlyEntries(paths.reservations, name => /^r[01]\.json$/u.test(name) || (name.startsWith('.') && name.endsWith('.tmp')))) {
    if (name.startsWith('.')) continue
    const file = path.join(paths.reservations, name)
    const value = readJsonIfPresent(root, file)
    const raw = readRegularIn(root, file)
    if (value?.schema === WEB_NORMAL_STAGING_SCHEMA) {
      if (!exactKeys(value, LEGACY_RESERVATION_KEYS) || `r${value.revision}.json` !== name) fail('LINEAGE_RESERVATION_INVALID_PRESERVED', name)
      legacy = true; found[value.revision] = value; bytes[value.revision] = raw
      continue
    }
    if (!exactKeys(value, RESERVATION_KEYS) || !raw.equals(jsonBytes(value)) || value.schema !== WEB_NORMAL_LINEAGE_SCHEMA ||
        value.subject_id !== subject.id || value.subject_key !== subject.key || value.authority_binding_id !== identity.authority_binding_id ||
        `r${value.revision}.json` !== name || !SHA_RE.test(value.raw3_digest ?? '') || !raw3Metadata(value.raw3) ||
        stableSha(value.raw3.map(item => [item.name, item.sha256, item.bytes])) !== value.raw3_digest ||
        !SHA_RE.test(value.packet_id ?? '') || !SHA_RE.test(value.context_digest ?? '') || !Number.isFinite(Date.parse(value.observed_at)) ||
        !(value.reserving_request_id === null || typeof value.reserving_request_id === 'string')) fail('LINEAGE_RESERVATION_INVALID_PRESERVED', name)
    found[value.revision] = value; bytes[value.revision] = raw
  }
  if (found[0] && found[0].parent_digest !== null) fail('LINEAGE_RESERVATION_INVALID_PRESERVED', 'r0 parent')
  if (found[1] && (!found[0] || found[1].parent_digest !== found[0].raw3_digest)) fail('LINEAGE_RESERVATION_INVALID_PRESERVED', 'r1 parent')
  return { found, bytes, legacy }
}

// ---- immutable revision context（B3）----

const receiptOf = item => ({ path: item.path, sha256: item.sha256, bytes: item.bytes })
const sameReceipt = (a, b) => exactKeys(a, ['path', 'sha256', 'bytes']) && a.path === b?.path && a.sha256 === b?.sha256 && a.bytes === b?.bytes

// 新 reservation 前從真來源（podcast root）讀：research／merge base exact bytes、prior_adopted、writing brief。
// 不從待驗 derived 反抄；research 與 brief bytes 必須仍等於 inspect 當下 core 的收據。
function captureRevisionContext({ root, core, packetId, subject, identity }) {
  const researchItem = core.research_stage[0]
  const research = podcastRegular(root, researchItem.path)
  if (sha(research) !== researchItem.sha256 || research.length !== researchItem.bytes) fail('SOURCE_GAP_DRIFT', 'research-pack 在 inspect 後變動')
  const brief = podcastRegular(root, core.writing_brief.path)
  if (sha(brief) !== core.writing_brief.sha256 || brief.length !== core.writing_brief.bytes) fail('SOURCE_GAP_DRIFT', 'writing brief 在 inspect 後變動')
  const mergeRelative = `${core.episode}/cowork/review.md`
  const mergeBase = lexists(path.join(root, mergeRelative)) ? podcastRegular(root, mergeRelative) : null
  const priorAdopted = Object.fromEntries(PRIOR_ADOPTED_FILES.map(name => {
    const relative = `${core.episode}/cowork/staged/${name}`
    return [name, lexists(path.join(root, relative)) ? sha(podcastRegular(root, relative)) : null]
  }))
  const document = {
    schema: WEB_NORMAL_CONTEXT_SCHEMA, subject_id: subject.id, subject_key: subject.key, authority_binding_id: identity.authority_binding_id,
    packet_id: packetId, core, research: receiptOf(researchItem),
    merge_base: mergeBase ? { path: mergeRelative, sha256: sha(mergeBase), bytes: mergeBase.length } : { path: mergeRelative, absent: true },
    prior_adopted: priorAdopted, writing_brief: receiptOf(core.writing_brief),
  }
  const bytes = jsonBytes(document)
  return { document, bytes, digest: sha(bytes), research, mergeBase, writingBrief: brief }
}

function writeRevisionContext(paths, context) {
  const blobs = stagingDir(paths.dir, ['blobs'])
  for (const bytes of [context.research, context.mergeBase, context.writingBrief].filter(Boolean)) writeOnce(path.join(blobs, sha(bytes)), bytes)
  writeOnce(path.join(stagingDir(paths.dir, ['contexts']), `${context.digest}.json`), context.bytes)
}

function readBlob(root, paths, receipt, label) {
  const file = path.join(paths.dir, 'blobs', receipt.sha256)
  if (!lexists(file)) fail('LINEAGE_CONTEXT_MISSING_PRESERVED', `blobs/${receipt.sha256} (${label})`)
  const bytes = readRegularIn(root, file)
  if (sha(bytes) !== receipt.sha256 || bytes.length !== receipt.bytes) fail('LINEAGE_CONTEXT_INVALID_PRESERVED', `blobs/${receipt.sha256} (${label})`)
  return bytes
}

// context 唯讀驗證：檔名＝digest＝reservation 綁定、exact 序列化、packet core 自證 packet_id、
// research／brief 收據等於 core、merge base 與 research 歷史 bytes 重 hash。
function loadRevisionContext(root, paths, reservation, subject, identity) {
  const label = `r${reservation.revision} context ${reservation.context_digest}`
  const file = path.join(paths.dir, 'contexts', `${reservation.context_digest}.json`)
  if (!lexists(file)) fail('LINEAGE_CONTEXT_MISSING_PRESERVED', label)
  const bytes = readRegularIn(root, file)
  let document
  try { document = JSON.parse(bytes) } catch { fail('LINEAGE_CONTEXT_INVALID_PRESERVED', label) }
  const core = document?.core
  const researchItem = core?.research_stage?.[0]
  const merge = document?.merge_base
  const mergePath = `${identity.episode}/cowork/review.md`
  const mergeOk = merge && (merge.absent === true ? exactKeys(merge, ['path', 'absent']) && merge.path === mergePath
    : exactKeys(merge, ['path', 'sha256', 'bytes']) && merge.path === mergePath && SHA_RE.test(merge.sha256) && Number.isInteger(merge.bytes))
  const priorOk = exactKeys(document?.prior_adopted, PRIOR_ADOPTED_FILES) &&
    PRIOR_ADOPTED_FILES.every(name => document.prior_adopted[name] === null || SHA_RE.test(String(document.prior_adopted[name])))
  if (sha(bytes) !== reservation.context_digest || !exactKeys(document, CONTEXT_KEYS) || !bytes.equals(jsonBytes(document)) ||
      document.schema !== WEB_NORMAL_CONTEXT_SCHEMA || document.subject_id !== subject.id || document.subject_key !== subject.key ||
      document.authority_binding_id !== identity.authority_binding_id || document.packet_id !== reservation.packet_id ||
      !core || typeof core !== 'object' || webNormalPacketId(core) !== reservation.packet_id ||
      core.episode !== identity.episode || core.air_date !== identity.air_date || core.slot_type !== identity.slot_type ||
      !researchItem || !sameReceipt(document.research, researchItem) || !sameReceipt(document.writing_brief, core.writing_brief) ||
      !mergeOk || !priorOk) fail('LINEAGE_CONTEXT_INVALID_PRESERVED', label)
  return {
    document, digest: reservation.context_digest,
    research: readBlob(root, paths, document.research, 'research'),
    mergeBase: merge.absent === true ? null : readBlob(root, paths, merge, 'merge_base'),
    writingBrief: readBlob(root, paths, document.writing_brief, 'writing_brief'),
  }
}

// 唯一 deterministic 生成器：已驗 raw3＋context＋（勝者）reservation → merged／envelope bytes。
// 重用原 completeSelfReview 與 mergeReviewMarkdown；主筆四問／anchor／lessons／時間／findings／散文逐字保留，
// 只補原契約 metadata（schema／episode／sources、request_id、brief、prior_adopted）。
function buildRevisionDerived({ raw, context, reservation }) {
  const { core } = context.document
  const research = context.research.toString('utf8')
  const script = raw['broadcast-script.md'].toString('utf8'), title = raw['title-and-description.md'].toString('utf8')
  const completed = completeSelfReview({ reviewText: raw['candidate-review.md'].toString('utf8'), episode: core.episode, research, script, title })
  let merged
  try {
    merged = mergeReviewMarkdown({ existing: context.mergeBase ? context.mergeBase.toString('utf8') : '', episode: core.episode,
      selfReview: completed.selfReview, reviewAppend: completed.reviewAppend,
      requestId: `web-normal-${reservation.subject_id.slice(0, 12)}-r${reservation.revision}`, observedAt: reservation.observed_at })
  } catch (error) { fail('SELF_REVIEW_MERGE_REJECTED', error.message) }
  const envelope = {
    schema_version: INBOX_SCHEMA_VERSION, request_id: reservation.reserving_request_id, episode: core.episode, air_date: core.air_date,
    phase: 'writing', brief_sha256: context.document.writing_brief.sha256, prior_adopted: { ...context.document.prior_adopted },
    files: { 'broadcast-script.md': script, 'title-and-description.md': title },
    self_review: completed.selfReview, review_append: completed.reviewAppend,
  }
  return { completed, research, merged, mergedBytes: Buffer.from(merged, 'utf8'), envelope, envelopeBytes: jsonBytes(envelope) }
}

// 只有最後一行可能是 crash 半行（沒有換行結尾）；其他行壞掉就是外來改動。
function readJournal(root, dir) {
  const file = path.join(dir, 'journal.jsonl')
  if (!lexists(file)) return []
  const text = readRegularIn(root, file).toString('utf8')
  const lines = text.split('\n')
  const tail = lines.pop()
  const events = lines.map(line => { try { return JSON.parse(line) } catch { fail('LINEAGE_UNREADABLE_PRESERVED', file) } })
  if (tail) { try { events.push(JSON.parse(tail)) } catch { /* crash 半行保留不解讀 */ } }
  return events
}

// 同一唯讀驗證器：retry、r1 前置、readback、plan 都走這裡。每個 v2 reservation 先驗自己綁的 context；
// 完成（receipt 存在、journal 記完成、或已有 r1）的 revision 以 raw3＋context＋reservation 經唯一生成器
// 逐 byte 重建 merged／envelope／receipt 比對；未完成的只驗已落地 raw，其餘由 writeOnce 續接比對。
function validateLineage(root, paths, subject, identity) {
  const state = { reservations: [], completed: [false, false], receipts: [], reservationBytes: [], contexts: [], journal: [], legacy: false }
  if (!lexists(paths.dir)) return state
  onlyEntries(paths.dir, name => ['subject.json', 'reservations', 'revisions', 'contexts', 'blobs', 'journal.jsonl'].includes(name))
  onlyEntries(path.join(paths.dir, 'contexts'), name => /^[a-f0-9]{64}\.json$/u.test(name))
  onlyEntries(path.join(paths.dir, 'blobs'), name => SHA_RE.test(name))
  const subjectFile = path.join(paths.dir, 'subject.json')
  const subjectPresent = lexists(subjectFile)
  state.journal = readJournal(root, paths.dir)
  const { found, bytes, legacy } = loadReservations(root, paths, subject, identity)
  const subjectBytes = subjectPresent ? readRegularIn(root, subjectFile) : null
  let subjectLegacy = false
  if (subjectBytes && !subjectBytes.equals(jsonBytes(subjectDocument(subject, identity)))) {
    try { subjectLegacy = JSON.parse(subjectBytes)?.schema === WEB_NORMAL_STAGING_SCHEMA } catch { subjectLegacy = false }
    if (!subjectLegacy) fail('LINEAGE_SUBJECT_INVALID_PRESERVED', subjectFile)
  }
  if (legacy || subjectLegacy) {
    // v1 原件沒有可認證的歷史 context：不重建、不改寫、不遷移，只回報已用 cap。
    return { ...state, legacy: true, reservations: found, reservationBytes: bytes }
  }
  if (found.some(Boolean) && !subjectPresent) fail('LINEAGE_SUBJECT_MISSING_PRESERVED', subjectFile)
  onlyEntries(paths.revisions, name => /^r[01]$/u.test(name) && Boolean(found[Number(name.slice(1))]))
  for (const reservation of found.filter(Boolean)) {
    state.contexts[reservation.revision] = loadRevisionContext(root, paths, reservation, subject, identity)
  }
  for (const reservation of found.filter(Boolean)) {
    const n = reservation.revision
    const dir = path.join(paths.revisions, `r${n}`)
    onlyEntries(dir, name => ['raw', 'derived', 'receipt.json'].includes(name))
    onlyEntries(path.join(dir, 'raw'), name => RAW3_FILES.includes(name))
    onlyEntries(path.join(dir, 'derived'), name => ['review.merged.md', 'envelope.json'].includes(name))
    const receiptFile = path.join(dir, 'receipt.json')
    const finished = lexists(receiptFile) || Boolean(n === 0 && found[1]) ||
      state.journal.some(event => COMPLETION_EVENTS.has(event?.event) && event.revision === n)
    const raw = {}
    for (const item of reservation.raw3) {
      const file = path.join(dir, 'raw', item.name)
      if (!lexists(file)) { if (finished) fail('LINEAGE_COMPLETED_MISSING_PRESERVED', `r${n}/raw/${item.name}`); continue }
      const back = readRegularIn(root, file)
      if (sha(back) !== item.sha256 || back.length !== item.bytes) fail('RAW3_READBACK_MISMATCH', `r${n}/${item.name}`)
      raw[item.name] = back
    }
    if (!finished) continue
    const derived = {}
    for (const name of ['envelope.json', 'review.merged.md']) {
      const file = path.join(dir, 'derived', name)
      if (!lexists(file)) fail('LINEAGE_COMPLETED_MISSING_PRESERVED', `r${n}/derived/${name}`)
      derived[name] = readRegularIn(root, file)
    }
    if (!lexists(receiptFile)) fail('LINEAGE_COMPLETED_MISSING_PRESERVED', `r${n}/receipt.json`)
    let rebuilt
    try { rebuilt = buildRevisionDerived({ raw, context: state.contexts[n], reservation }) }
    catch (error) { if (!(error instanceof WebSessionError)) throw error; fail('LINEAGE_DERIVED_INVALID_PRESERVED', `r${n} 無法由 raw3＋context 重建：${error.message}`) }
    if (!derived['review.merged.md'].equals(rebuilt.mergedBytes)) fail('LINEAGE_DERIVED_INVALID_PRESERVED', `r${n}/derived/review.merged.md`)
    if (!derived['envelope.json'].equals(rebuilt.envelopeBytes)) fail('LINEAGE_DERIVED_INVALID_PRESERVED', `r${n}/derived/envelope.json`)
    const expected = jsonBytes(receiptDocument(reservation, { reservationSha: sha(bytes[n]),
      envelopeSha: sha(rebuilt.envelopeBytes), mergedSha: sha(rebuilt.mergedBytes) }))
    if (!readRegularIn(root, receiptFile).equals(expected)) fail('LINEAGE_RECEIPT_INVALID_PRESERVED', `r${n}/receipt.json`)
    state.completed[n] = true
    state.receipts[n] = JSON.parse(expected)
  }
  state.reservations = found
  state.reservationBytes = bytes
  return state
}

function writeSubject(paths, subject, identity) {
  // validateLineage 已核既有 subject 的 exact bytes；這裡只在缺檔時 O_EXCL 建立，存在者 writeOnce 再比一次。
  writeOnce(path.join(paths.dir, 'subject.json'), jsonBytes(subjectDocument(subject, identity)))
}

function completeRevision({ authorityRoot, paths, reservation, raw, derived, faults }) {
  const dir = stagingDir(paths.revisions, [`r${reservation.revision}`])
  const rawDir = stagingDir(dir, ['raw'])
  for (const name of RAW3_FILES) {
    writeOnce(path.join(rawDir, name), raw[name])
    faults?.(`raw:${name}`)
  }
  for (const name of RAW3_FILES) {
    const back = readRegularIn(authorityRoot, path.join(rawDir, name))
    const expected = reservation.raw3.find(item => item.name === name)
    if (sha(back) !== expected.sha256 || back.length !== expected.bytes) fail('RAW3_READBACK_MISMATCH', name)
  }
  const derivedDir = stagingDir(dir, ['derived'])
  const { mergedBytes, envelopeBytes } = derived
  writeOnce(path.join(derivedDir, 'review.merged.md'), mergedBytes)
  writeOnce(path.join(derivedDir, 'envelope.json'), envelopeBytes)
  faults?.('derived')
  const receipt = receiptDocument(reservation, {
    reservationSha: sha(readRegularIn(authorityRoot, path.join(paths.reservations, `r${reservation.revision}.json`))),
    envelopeSha: sha(envelopeBytes), mergedSha: sha(mergedBytes) })
  writeOnce(path.join(dir, 'receipt.json'), jsonBytes(receipt))
  faults?.('receipt')
  return receipt
}

export function stageWebNormalRaw3({
  enabled = WEB_NORMAL_ENABLED_BY_DEFAULT, podcastDir, outputRoot, protectedRoots = [], packetId, raw3,
  parentDigest = null, requestId = null, now = new Date(), mode = 'normal', actor, replay, faults = null, ...overrides
}) {
  if (enabled !== true) return { status: 'DISABLED_BY_DEFAULT', writes: 0 }
  const stagingRoot = resolveStagingRoot({ outputRoot, podcastDir, protectedRoots })
  const refused = refuseOverrides(overrides)
  if (refused) return { ...refused, writes: 0 }
  const root = fs.realpathSync(path.resolve(podcastDir))
  const source = inspectWebNormalSource({ podcastDir: root, now, mode, actor, replay })
  if (source.status !== 'SOURCE_READY') return { ...source, writes: 0 }
  // 額度 namespace 只有固定 authority；缺 binding 在 packet 讀取、journal、reservation 之前回 WAITING。
  const authority = resolveLineageAuthority({ podcastDir: root, stagingRoot, protectedRoots })
  if (authority.status !== 'AUTHORITY_BOUND') return authority
  const { core } = source
  const subject = normalSubject({ episode: core.episode, airDate: core.air_date, slotType: core.slot_type })
  const identity = { episode: core.episode, air_date: core.air_date, slot_type: core.slot_type, authority_binding_id: authority.binding_id }
  const reject = (status, errors) => ({ status, subject_id: subject.id, authority_root: authority.root, errors: [].concat(errors), budget_consumed: false,
    native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } })
  // 1. packet 必須是本 output root 內、與現行來源同版的那一份；舊包不消耗額度。packet 只是副本。
  let packet
  try { packet = readWebNormalPacket({ stagingRoot, episode: core.episode, packetId }) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  // 2. 先正規化 raw3 並識別 exact-intent winner。既有 reservation 必須先由
  // validateLineage 綁回 immutable historical context；只有新 reservation 才用現行 source。
  // 這保留所有新請求的 current-source integrity gate，同時避免合法的 historical receipt
  // 在研究更新後被錯拿 current research 驗證。
  let raw
  try { raw = normalizeRaw3(raw3) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  const digest = raw3Digest(raw)
  const paths = lineagePaths(authority.root, subject, core.episode, false)
  const validate = () => validateLineage(authority.root, paths, subject, identity)
  let state
  try { state = validate() }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  // v1 lineage 沒有可認證的歷史 context：保留原 cap／bytes，不 NOOP、不續接、不再 reserve。
  if (state.legacy) return reject(LEGACY_CONTEXT_UNAVAILABLE, 'v1 reservation／subject 沒有 revision context；不遷移、不改寫、不再 reserve')
  const { reservations } = state
  const noopResult = (current, revision) => {
    appendJournal(paths.dir, { event: 'NOOP_SAME_INTENT', revision, raw3_digest: digest, request_id: requestId })
    return { status: 'NOOP_SAME_INTENT', subject_id: subject.id, authority_root: authority.root, revision, raw3_digest: digest,
      budget_consumed: false, receipt: current.receipts[revision], native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS } }
  }
  // 3. 同一 logical intent（同 bytes）不論 request ID 都是同一 revision；但 parent 仍須 exact（r0=null、r1=r0），
  //    錯／null／舊 parent 即使 bytes 相同也拒絕，不以 NOOP 或續接繞過 CAS。
  const sameIndex = reservations.findIndex(item => item?.raw3_digest === digest)
  let reservation = sameIndex >= 0 ? reservations[sameIndex] : null
  let target
  if (reservation) {
    target = reservation.revision
    const expectedParent = target === 0 ? null : reservations[0].raw3_digest
    if (parentDigest !== expectedParent) {
      return reject(target === 0 || parentDigest === null ? 'REJECTED_WRONG_PARENT' : 'REJECTED_STALE_PARENT',
        `同一原件 r${target} 的 parent 必須 exact 為 ${expectedParent}；同 bytes 重送不略過 CAS`)
    }
    if (reservation.packet_id !== packetId) {
      return reject(state.completed[target] ? 'STALE_PACKET' : 'REJECTED_PACKET_MISMATCH', '同一原件已綁另一 packet；不重綁')
    }
    if (state.completed[target]) return noopResult(state, target)
  } else if (!reservations[0]) {
    if (packetId !== webNormalPacketId(core)) return reject('STALE_PACKET', `packet ${packetId} 不是現行來源版本 ${webNormalPacketId(core)}`)
    if (parentDigest !== null) return reject('REJECTED_WRONG_PARENT', 'r0 不得帶 parent')
    target = 0
  } else if (!reservations[1]) {
    if (!state.completed[0]) return reject('RESERVATION_INCOMPLETE_RESUME_REQUIRED', 'r0 reservation 未完成；以同一 r0 原件續接，不能改送新內容')
    if (parentDigest !== reservations[0].raw3_digest) return reject(parentDigest === null ? 'REJECTED_WRONG_PARENT' : 'REJECTED_STALE_PARENT', `r1 parent 必須 exact 等於 r0 ${reservations[0].raw3_digest}`)
    target = 1
  } else return reject('REJECTED_REVISION_CAP', 'normal lineage 已用 r0＋r1；r2 拒絕，新 ID／session／packet／content／output root 不重設')
  if (!reservation && packetId !== webNormalPacketId(core)) {
    return reject('STALE_PACKET', `packet ${packetId} 不是現行來源版本 ${webNormalPacketId(core)}`)
  }
  // 4. context：續接既有 reservation 只用它自己保存的 context；新 reservation 才從現行真來源擷取。
  let context = reservation ? state.contexts[target] : null
  if (!context) {
    try { context = captureRevisionContext({ root, core, packetId, subject, identity }) }
    catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  }
  const draft = reservation ?? { subject_id: subject.id, revision: target, observed_at: now.toISOString(), reserving_request_id: requestId }
  let derived
  try { derived = buildRevisionDerived({ raw, context, reservation: draft }) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  if (Object.hasOwn(derived.completed.selfReview, 'voice_revision')) {
    return reject('GAP_VOICE_REVISION_UNSUPPORTED', 'voice-only revision 需在同集 cowork/ 內比對原稿；staging 不寫 podcast root')
  }
  // 真 consumer preflight：context 綁定的 writing brief、research 歷史 bytes、合併後 review 走 checkStagedContent。
  const briefBytes = context.writingBrief
  const preflight = checkStagedContent({ root, brief: JSON.parse(briefBytes), phase: 'writing', research: derived.research,
    script: raw['broadcast-script.md'].toString('utf8'), title: raw['title-and-description.md'].toString('utf8'), reviewText: derived.merged, now })
  if (preflight.errors.length) {
    appendJournal(lineagePaths(authority.root, subject, core.episode).dir, { event: 'PREFLIGHT_REJECTED', raw3_digest: digest, request_id: requestId, errors: preflight.errors.slice(0, 20) })
    return reject('REJECTED_PREFLIGHT', preflight.errors)
  }
  // 5. context（content-addressed write-once）→ reservation：authority 內 O_EXCL 唯一贏家；
  //    輸家同 bytes 視為同一 intent，不同 bytes 拒絕且不覆寫。
  lineagePaths(authority.root, subject, core.episode)
  writeSubject(paths, subject, identity)
  let noop = Boolean(reservation)
  if (!reservation) {
    try { writeRevisionContext(paths, context) }
    catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
    const candidate = {
      schema: WEB_NORMAL_LINEAGE_SCHEMA, subject_id: subject.id, subject_key: subject.key, authority_binding_id: authority.binding_id,
      revision: target, parent_digest: target === 0 ? null : reservations[0].raw3_digest, raw3_digest: digest,
      raw3: RAW3_FILES.map(name => ({ name, sha256: sha(raw[name]), bytes: raw[name].length })),
      packet_id: packetId, context_digest: context.digest, observed_at: draft.observed_at, reserving_request_id: requestId,
    }
    faults?.('before-reserve')
    try {
      // 'existing' = 同一呼叫者以逐位元相同的 reservation 重放：仍是同一 intent，不另計額度。
      noop = writeOnce(path.join(paths.reservations, `r${target}.json`), jsonBytes(candidate)) === 'existing'
    }
    catch (error) {
      if (!(error instanceof WebSessionError)) throw error
      const winner = readJsonIfPresent(authority.root, path.join(paths.reservations, `r${target}.json`))
      if (winner?.raw3_digest !== digest) {
        appendJournal(paths.dir, { event: 'RACE_LOST', revision: target, raw3_digest: digest, winner_digest: winner?.raw3_digest ?? null, request_id: requestId })
        return reject('RACE_LOST_PRESERVED', `r${target} 已由另一 consumer 保留；不覆寫、不另計額度`)
      }
      noop = true
    }
    if (!noop) appendJournal(paths.dir, { event: 'RESERVED', revision: target, raw3_digest: digest, request_id: requestId })
    faults?.('reserved')
    // 同 bytes 的贏家可能已由另一 consumer 完成：重新驗一次 authority 現況（含勝者 context），不憑記憶判斷。
    try { state = validate() }
    catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
    if (state.completed[target]) return noopResult(state, target)
    reservation = state.reservations[target]
    // 勝者 reservation＋其 context 重新生成：不沿用本呼叫者的 observed_at、request 或現行 research／staged／review。
    try { derived = buildRevisionDerived({ raw, context: state.contexts[target], reservation }) }
    catch (error) { if (!(error instanceof WebSessionError)) throw error; return reject(error.code, error.message) }
  }
  let receipt
  try {
    receipt = completeRevision({ authorityRoot: authority.root, paths, reservation, raw, derived, faults })
  } catch (error) {
    if (!(error instanceof WebSessionError)) throw error
    appendJournal(paths.dir, { event: 'RESUME_BLOCKED', revision: reservation.revision, error: error.message, request_id: requestId })
    return reject(error.code, error.message)
  }
  appendJournal(paths.dir, { event: noop ? 'RESUMED_COMPLETE' : 'CANDIDATE_STAGED', revision: reservation.revision, raw3_digest: digest, request_id: requestId })
  return {
    status: 'CANDIDATE_STAGED_FOR_REVIEW', resumed: noop, subject_id: subject.id, authority_root: authority.root, revision: reservation.revision,
    raw3_digest: digest, context_digest: reservation.context_digest, budget_consumed: !noop, receipt, native: { ...NATIVE_DEPENDENCIES }, claims: { ...CLAIMS },
  }
}

// ---- lineage readback / cutover planning ----

// readback 只認固定 authority；同一驗證器，任何完成後漂移都 throw 具名錯誤（原件保留）。
export function readNormalLineage({ podcastDir, episode, airDate, slotType }) {
  const subject = normalSubject({ episode, airDate, slotType })
  const authority = resolveLineageAuthority({ podcastDir })
  const empty = { subject_id: subject.id, subject_key: subject.key, reservations: [], receipts: [], journal: [] }
  if (authority.status !== 'AUTHORITY_BOUND') return { ...empty, status: authority.status, errors: authority.errors }
  const identity = { episode, air_date: airDate, slot_type: slotType, authority_binding_id: authority.binding_id }
  const state = validateLineage(authority.root, lineagePaths(authority.root, subject, episode, false), subject, identity)
  if (state.legacy) {
    return { ...empty, status: LEGACY_CONTEXT_UNAVAILABLE, authority_root: authority.root, authority_binding_id: authority.binding_id,
      reservations: state.reservations.filter(Boolean), journal: state.journal,
      errors: ['v1 lineage 沒有可認證 revision context；原 cap／bytes 保留，不承認為 LINEAGE_READ、不遷移'] }
  }
  return { ...empty, status: 'LINEAGE_READ', authority_root: authority.root, authority_binding_id: authority.binding_id,
    reservations: state.reservations.filter(Boolean), receipts: state.receipts.filter(Boolean),
    completed: state.completed, journal: state.journal }
}

// 切換規劃從固定 authority 讀共同 0→1 上限；不靠 caller 列 root。列出的 output root 若自帶舊式
// per-root lineage 就是第二個 counter，直接拒絕。本票沒有 canonical consumer：結果永遠是具名 WAITING。
export function planCanonicalCutover({ podcastDir, stagingRoots = [], episode, airDate, slotType }) {
  const subject = normalSubject({ episode, airDate, slotType })
  const base = { subject_id: subject.id, subject_key: subject.key, canonical_consumer_enabled: false, claims: { ...CLAIMS } }
  const authority = resolveLineageAuthority({ podcastDir })
  if (authority.status !== 'AUTHORITY_BOUND') return { ...base, status: authority.status, errors: authority.errors }
  const foreign = stagingRoots.filter(root => lexists(path.join(root, episode, 'normal-lineage')))
  if (foreign.length) return { ...base, status: 'REJECTED_SECOND_COUNTER', roots: foreign, authority_root: authority.root,
    errors: ['output root 內另有 normal lineage；切換不得初始化或承認第二個 counter'] }
  let lineage
  try { lineage = readNormalLineage({ podcastDir, episode, airDate, slotType }) }
  catch (error) { if (!(error instanceof WebSessionError)) throw error; return { ...base, status: error.code, authority_root: authority.root, errors: [error.message] } }
  if (lineage.status === LEGACY_CONTEXT_UNAVAILABLE) {
    const used = lineage.reservations.length ? lineage.reservations.at(-1).revision : null
    return { ...base, status: LEGACY_CONTEXT_UNAVAILABLE, authority_root: authority.root,
      shared_cap: { max_revision: NORMAL_REVISION_CAP, reserved_through: used, remaining_revisions: used === null ? null : NORMAL_REVISION_CAP - used },
      errors: lineage.errors }
  }
  if (!lineage.reservations.length) return { ...base, status: 'WAITING_CANDIDATE_LINEAGE', authority_root: authority.root, errors: [] }
  const last = lineage.reservations.at(-1).revision
  return {
    ...base, status: CANONICAL_BINDING_WAITING, authority_root: authority.root, authority_binding_id: authority.binding_id,
    shared_cap: { max_revision: NORMAL_REVISION_CAP, reserved_through: last, remaining_revisions: NORMAL_REVISION_CAP - last },
    reservation_digests: lineage.reservations.map(item => ({ revision: item.revision, raw3_digest: item.raw3_digest, parent_digest: item.parent_digest })),
    receipt_sha256: lineage.receipts.map(item => ({ revision: item.revision, sha256: sha(jsonBytes(item)) })),
    requirement: '未來 canonical consumer 必須逐位元匯入同一 authority／subject／reservation／receipt 並共用此 0→1 上限；不可複製 raw 後另起額度。',
    errors: ['canonical lineage binding 證據不存在；本票不啟用 canonical consumer'],
  }
}

// native 申報分類：本票沒有 D1–D3 驗證器，任何申報只記錄、不升格。
export function classifyNativeEvidence(claims = []) {
  const notes = []
  for (const claim of [].concat(claims)) {
    const kind = claim?.kind ?? String(claim)
    const reason = {
      artifact_demo: 'Artifact 示範沒有 runtime 讀寫證據',
      github_sync: 'GitHub 同步不是 raw3 回寫 transport',
      cli_fixture: 'CLI fixture 不是 native web session',
      actor_code: 'actor:code 不是 web 身分或主筆授權',
      replay: 'replay 不是 native 收件',
      session_url: 'session URL／visible model 只是申報',
    }[kind] ?? '未知申報'
    notes.push({ kind, accepted: false, reason })
  }
  return { ...NATIVE_DEPENDENCIES, canonical_success: false, evidence: notes }
}

END_WHOLE_SOURCE

BEGIN_WHOLE_SOURCE podcast/tools/lib/episode-contract.mjs bytes=20552 sha256=56c22150b9e2e84c0895f588716e06c8d90769f859929fbc95769cc4f459a7c4
import { createHash } from 'node:crypto'
import fs from './podcast-native-read-fs.mjs'
import { isNativeReadContextError } from './podcast-native-read-context.mjs'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'

export class EpisodeContractError extends Error {
  constructor(message) {
    super(message)
    this.name = 'EpisodeContractError'
    this.code = 'EPISODE_CONTRACT_INVALID'
  }
}

function fail(message) {
  throw new EpisodeContractError(message)
}

function readJson(file, label) {
  let source
  try {
    source = fs.readFileSync(file, 'utf8')
  } catch (error) {
    if (isNativeReadContextError(error)) throw error
    fail(`${label} 無法讀取：${error.message}`)
  }
  let value
  try {
    value = JSON.parse(source)
  } catch (error) {
    if (isNativeReadContextError(error)) throw error
    fail(`${label} JSON 解析失敗：${error.message}`)
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${label} 根節點必須是 object`)
  }
  return {
    value,
    sha256: createHash('sha256').update(source).digest('hex'),
  }
}

function closedObject(value, label, { required = [], allowed = required } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${label} 必須是 object`)
  }
  for (const key of required) {
    if (!Object.hasOwn(value, key)) fail(`${label} 缺必要欄位 ${key}`)
  }
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key))
  if (unknown.length) fail(`${label} 有 schema 未宣告欄位：${unknown.join('、')}`)
}

function nonEmptyString(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(`${label} 必須是非空字串`)
}

function stringArray(value, label, { nonEmpty = false } = {}) {
  if (!Array.isArray(value)) fail(`${label} 必須是陣列`)
  if (nonEmpty && value.length === 0) fail(`${label} 必須是非空陣列`)
  value.forEach((item, index) => nonEmptyString(item, `${label}[${index}]`))
  if (new Set(value).size !== value.length) fail(`${label} 不得重複`)
}

function validateManifestArtifacts(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${label} 必須是 object`)
  }
  if (!Object.keys(value).length) fail(`${label} 不得為空`)
  for (const [key, child] of Object.entries(value)) {
    nonEmptyString(key, `${label} role`)
    if (typeof child === 'string') {
      nonEmptyString(child, `${label}.${key}`)
      const placeholders = [...child.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1])
      const unknown = placeholders.filter((placeholder) => ![
        'episode', 'air_date', 'window_end',
      ].includes(placeholder))
      if (unknown.length) {
        fail(`${label}.${key} 有不支援的 placeholder：${[...new Set(unknown)].join('、')}`)
      }
    }
    else validateManifestArtifacts(child, `${label}.${key}`)
  }
}

export function staticManifestDescriptorMatches(actual, expected) {
  if (typeof expected !== 'string' || !expected.includes('{window_end}')) {
    return isDeepStrictEqual(actual, expected)
  }
  if (typeof actual !== 'string') return false
  const escaped = expected
    .split('{window_end}')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('(20\\d{2}-\\d{2}-\\d{2})')
  const match = actual.match(new RegExp(`^${escaped}$`))
  if (!match) return false
  try {
    actualWeekday(match[1])
    return true
  } catch (error) {
    if (isNativeReadContextError(error)) throw error
    return false
  }
}

function validateDynamicManifestArtifacts(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${label} 必須是 object`)
  }
  for (const [role, config] of Object.entries(value)) {
    nonEmptyString(role, `${label} role`)
    closedObject(config, `${label}.${role}`, {
      required: ['since_episode'],
      allowed: ['since_episode'],
    })
    if (!Number.isInteger(config.since_episode) || config.since_episode < 1) {
      fail(`${label}.${role}.since_episode 必須是正整數`)
    }
  }
}

function validateType(type, key) {
  const label = `episode-types.types.${key}`
  const fields = [
    'id',
    'expected_weekday',
    'segment_roles',
    'required_artifact_roles',
    'prohibited_artifact_roles',
    'producer_artifacts',
    'manifest_artifacts',
    'dynamic_manifest_artifacts',
  ]
  closedObject(type, label, { required: fields, allowed: fields })
  nonEmptyString(type.id, `${label}.id`)
  if (type.id !== key) fail(`${label}.id 必須等於 key「${key}」`)
  if (!['wed', 'fri'].includes(type.expected_weekday)) {
    fail(`${label}.expected_weekday 只能是 wed 或 fri`)
  }
  stringArray(type.required_artifact_roles, `${label}.required_artifact_roles`, { nonEmpty: true })
  stringArray(type.prohibited_artifact_roles, `${label}.prohibited_artifact_roles`)

  if (!Array.isArray(type.segment_roles) || type.segment_roles.length !== 3) {
    fail(`${label}.segment_roles 必須恰有 3 段`)
  }
  const segmentFields = ['n', 'role_id', 'heading_lint_any_of', 'note']
  type.segment_roles.forEach((segment, index) => {
    const segmentLabel = `${label}.segment_roles[${index}]`
    closedObject(segment, segmentLabel, { required: segmentFields, allowed: segmentFields })
    if (!Number.isInteger(segment.n) || segment.n < 1 || segment.n > 3) {
      fail(`${segmentLabel}.n 必須是 1..3`)
    }
    nonEmptyString(segment.role_id, `${segmentLabel}.role_id`)
    stringArray(segment.heading_lint_any_of, `${segmentLabel}.heading_lint_any_of`, { nonEmpty: true })
    nonEmptyString(segment.note, `${segmentLabel}.note`)
  })
  const numbers = type.segment_roles.map((segment) => segment.n).sort()
  if (numbers.join(',') !== '1,2,3') fail(`${label}.segment_roles 段號必須 exact 1、2、3`)
  const roleIds = type.segment_roles.map((segment) => segment.role_id)
  if (new Set(roleIds).size !== roleIds.length) fail(`${label}.segment_roles role_id 不得重複`)

  if (!Array.isArray(type.producer_artifacts) || type.producer_artifacts.length === 0) {
    fail(`${label}.producer_artifacts 必須是非空陣列`)
  }
  const producerFields = ['id', 'lane', 'canonical_files']
  type.producer_artifacts.forEach((artifact, index) => {
    const artifactLabel = `${label}.producer_artifacts[${index}]`
    closedObject(artifact, artifactLabel, { required: producerFields, allowed: producerFields })
    nonEmptyString(artifact.id, `${artifactLabel}.id`)
    if (!['recording', 'release'].includes(artifact.lane)) {
      fail(`${artifactLabel}.lane 只能是 recording 或 release`)
    }
    stringArray(artifact.canonical_files, `${artifactLabel}.canonical_files`, { nonEmpty: true })
  })
  const producerIds = type.producer_artifacts.map((artifact) => artifact.id)
  if (new Set(producerIds).size !== producerIds.length) {
    fail(`${label}.producer_artifacts id 不得重複`)
  }
  // recording lane 可以為空：例如週三錄音不必等任何盤後 producer。
  // release lane 仍須非空，否則完整交付沒有可追蹤的資料產物。
  if (!type.producer_artifacts.some((artifact) => artifact.lane === 'release')) {
    fail(`${label}.producer_artifacts 必須至少有一個 release lane artifact`)
  }
  validateManifestArtifacts(type.manifest_artifacts, `${label}.manifest_artifacts`)
  validateDynamicManifestArtifacts(type.dynamic_manifest_artifacts, `${label}.dynamic_manifest_artifacts`)
  const manifestRoles = [
    ...Object.keys(type.manifest_artifacts),
    ...Object.keys(type.dynamic_manifest_artifacts),
  ].sort()
  const requiredRoles = [...type.required_artifact_roles].sort()
  if (JSON.stringify(manifestRoles) !== JSON.stringify(requiredRoles)) {
    fail(`${label}.required_artifact_roles 必須與 static＋dynamic manifest roles exact equality`)
  }
  const prohibitedOverlap = type.prohibited_artifact_roles.filter((role) => manifestRoles.includes(role))
  if (prohibitedOverlap.length) {
    fail(`${label}.prohibited_artifact_roles 與 manifest roles 衝突：${prohibitedOverlap.join('、')}`)
  }
}

const WEEKDAY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

function actualWeekday(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) fail(`air_date 必須是 YYYY-MM-DD：${isoDate}`)
  const date = new Date(`${isoDate}T12:00:00+08:00`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate) {
    fail(`air_date 不是有效日期：${isoDate}`)
  }
  return WEEKDAY[date.getUTCDay()]
}

function validateException(exception, label) {
  const fields = ['reason', 'original_slot', 'replaces', 'counts_as_episode', 'next_normal_slot']
  closedObject(exception, label, { required: fields, allowed: fields })
  for (const field of ['reason', 'original_slot', 'replaces', 'next_normal_slot']) {
    nonEmptyString(exception[field], `${label}.${field}`)
  }
  if (typeof exception.counts_as_episode !== 'boolean') {
    fail(`${label}.counts_as_episode 必須是 boolean`)
  }
}

function validateReleasePreflightException(exception, label) {
  const fields = [
    'waiver_id',
    'kind',
    'scope',
    'expected_failure_id',
    'owner',
    'expires_on',
    'reason',
  ]
  closedObject(exception, label, { required: fields, allowed: fields })
  for (const field of ['waiver_id', 'owner', 'reason']) nonEmptyString(exception[field], `${label}.${field}`)
  if (exception.kind !== 'manual_production') {
    fail(`${label}.kind 只能是 manual_production`)
  }
  if (exception.scope !== 'mark_published_only') {
    fail(`${label}.scope 只能是 mark_published_only`)
  }
  if (exception.expected_failure_id !== 'production_receipt') {
    fail(`${label}.expected_failure_id 只能是 production_receipt`)
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(exception.expires_on)) {
    fail(`${label}.expires_on 必須是 YYYY-MM-DD`)
  }
  const expires = new Date(`${exception.expires_on}T12:00:00Z`)
  if (Number.isNaN(expires.getTime()) || expires.toISOString().slice(0, 10) !== exception.expires_on) {
    fail(`${label}.expires_on 不是有效日期：${exception.expires_on}`)
  }
}

function validateRegistryEntry(entry, key, types) {
  const label = `episode-registry.episodes.${key}`
  const fields = [
    'episode',
    'air_date',
    'weekday',
    'slot_type',
    'previous_published_episode',
    'status',
    'exception',
    'release_preflight_exception',
  ]
  closedObject(entry, label, {
    required: fields.filter((field) => field !== 'release_preflight_exception'),
    allowed: fields,
  })
  const keyMatch = key.match(/^ep(\d+)$/)
  if (!keyMatch || entry.episode !== Number(keyMatch[1])) {
    fail(`${label}.episode 必須與 key ${key} 一致`)
  }
  nonEmptyString(entry.air_date, `${label}.air_date`)
  if (!WEEKDAY.includes(entry.weekday)) fail(`${label}.weekday 不合法：${entry.weekday}`)
  const computedWeekday = actualWeekday(entry.air_date)
  if (entry.weekday !== computedWeekday) {
    fail(`${label}.weekday=${entry.weekday} 與 ${entry.air_date} 實際 ${computedWeekday} 不一致`)
  }
  if (!Object.hasOwn(types, entry.slot_type)) {
    fail(`${label}.slot_type=${entry.slot_type} 在 episode-types 不存在`)
  }
  if (!/^ep\d+$/.test(entry.previous_published_episode)) {
    fail(`${label}.previous_published_episode 必須是 ep<N>`)
  }
  if (!['planned', 'in_production', 'published', 'cancelled'].includes(entry.status)) {
    fail(`${label}.status 不合法：${entry.status}`)
  }
  if (entry.exception !== null) validateException(entry.exception, `${label}.exception`)
  if (entry.release_preflight_exception != null) {
    validateReleasePreflightException(entry.release_preflight_exception, `${label}.release_preflight_exception`)
  }
  const expected = types[entry.slot_type].expected_weekday
  if (entry.weekday !== expected && entry.exception === null) {
    fail(`${label} 實際 weekday=${entry.weekday} 偏離 ${entry.slot_type} 的 ${expected}，必須有 exception`)
  }
}

function renderValue(value, replacements) {
  if (typeof value === 'string') {
    return value.replaceAll('{episode}', replacements.episode).replaceAll('{air_date}', replacements.airDate)
  }
  if (Array.isArray(value)) return value.map((item) => renderValue(item, replacements))
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, renderValue(child, replacements)]),
  )
}

export function assertLegacySegmentProjection(manifest, contract) {
  if (!Object.hasOwn(manifest, 'segment_contract')) return
  const actual = JSON.stringify(manifest.segment_contract)
  const expected = JSON.stringify(contract.legacySegmentProjection)
  if (actual !== expected) {
    fail('manifest.segment_contract 只是 legacy projection，必須與 canonical episode type exact projection 完全一致')
  }
}

export function legacySegmentProjectionForType(type) {
  if (!type || !Array.isArray(type.segment_roles)) {
    fail('canonical episode type 缺 segment_roles')
  }
  return type.segment_roles.map((segment) => ({
    n: segment.n,
    must_include: [...segment.heading_lint_any_of],
    note: segment.note,
  }))
}

export function buildManifest(contract) {
  const artifacts = renderValue(contract.type.manifest_artifacts, {
    episode: String(contract.episode),
    airDate: contract.registry.air_date,
  })
  for (const [role, config] of Object.entries(contract.type.dynamic_manifest_artifacts)) {
    if (contract.episode < config.since_episode) continue
    artifacts[role] = {
      status: 'planned',
      scope_id: role,
      since_episode: config.since_episode,
    }
  }
  return {
    schema_version: 1,
    episode: contract.episode,
    slot: contract.slotType,
    artifacts,
    contract_ref: {
      episode: contract.episodeArg,
      slot_type: contract.slotType,
      type_sha256: contract.sources.episodeTypes.sha256,
      registry_sha256: contract.sources.episodeRegistry.sha256,
    },
  }
}

// 驗收契約的版本身分：本集集型定義，加上本集 registry 中會影響驗收的欄位（不含 status，避免別的
// 狀態更新被當成契約漂移）。備援 runner 開工時釘住，check-fixed-units 的 verdict 帶同一個值，
// 兩邊不同就不採用那次 verdict（Codex R9 N1：只比集數／集型／播出日，改 episode-types 仍會錯放行）。
// dependencies：驗收另外讀到的 registry 內容（例如週五的前集候選列），由 lib/acceptance-identity.mjs 統一給。
export function contractIdentity(contract, dependencies = {}) {
  const { status: _status, ...registry } = contract.registry
  return createHash('sha256').update(stableJson({
    episode: contract.episodeArg, slot_type: contract.slotType, type: contract.type, registry, dependencies,
  })).digest('hex')
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value ?? null)
}

export function assertManifestMatchesContract(manifest, contract) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    fail('manifest 根節點必須是 object')
  }

  const expected = buildManifest(contract)
  for (const field of ['schema_version', 'episode', 'slot']) {
    if (!isDeepStrictEqual(manifest[field], expected[field])) {
      fail(
        `manifest.${field} 與 canonical contract 漂移：` +
          `expected=${JSON.stringify(expected[field])} actual=${JSON.stringify(manifest[field])}`,
      )
    }
  }

  closedObject(manifest.contract_ref, 'manifest.contract_ref', {
    required: Object.keys(expected.contract_ref),
    allowed: Object.keys(expected.contract_ref),
  })
  for (const field of Object.keys(expected.contract_ref)) {
    if (manifest.contract_ref[field] !== expected.contract_ref[field]) {
      fail(
        `manifest.contract_ref.${field} 與 canonical contract 漂移：` +
          `expected=${expected.contract_ref[field]} actual=${String(manifest.contract_ref[field])}`,
      )
    }
  }

  if (!manifest.artifacts || typeof manifest.artifacts !== 'object' || Array.isArray(manifest.artifacts)) {
    fail('manifest.artifacts 必須是 object')
  }
  const actualRoles = Object.keys(manifest.artifacts).sort()
  const expectedRoles = Object.keys(expected.artifacts).sort()
  if (!isDeepStrictEqual(actualRoles, expectedRoles)) {
    fail(
      'manifest.artifacts role keys 必須與 canonical contract exact equality：' +
        `expected=${expectedRoles.join(',')} actual=${actualRoles.join(',')}`,
    )
  }

  for (const role of Object.keys(contract.type.manifest_artifacts)) {
    if (!staticManifestDescriptorMatches(manifest.artifacts[role], expected.artifacts[role])) {
      fail(`manifest.artifacts.${role} 與 canonical static descriptor 漂移`)
    }
  }

  for (const [role, config] of Object.entries(contract.type.dynamic_manifest_artifacts)) {
    if (contract.episode < config.since_episode) continue
    const actual = manifest.artifacts[role]
    if (!actual || typeof actual !== 'object' || Array.isArray(actual)) {
      fail(`manifest.artifacts.${role} 必須是 planned placeholder 或 materialized object`)
    }
    if (actual.status === 'planned' && !isDeepStrictEqual(actual, expected.artifacts[role])) {
      fail(`manifest.artifacts.${role} planned placeholder 與 canonical contract 漂移`)
    }
  }

  return true
}

export function loadEpisodeContract({
  podcastDir,
  episodeArg,
  episodeTypesPath: explicitEpisodeTypesPath,
  episodeRegistryPath: explicitEpisodeRegistryPath,
}) {
  const episodeTypesPath = explicitEpisodeTypesPath
    ? path.resolve(explicitEpisodeTypesPath)
    : path.join(podcastDir, 'tools', 'episode-types.json')
  const episodeRegistryPath = explicitEpisodeRegistryPath
    ? path.resolve(explicitEpisodeRegistryPath)
    : path.join(podcastDir, 'episode-registry.json')
  const episodeTypes = readJson(episodeTypesPath, 'episode-types.json')
  const episodeRegistry = readJson(episodeRegistryPath, 'episode-registry.json')

  closedObject(episodeTypes.value, 'episode-types.json', {
    required: ['schema_version', 'types'],
    allowed: ['schema_version', 'types'],
  })
  if (episodeTypes.value.schema_version !== 1) fail('episode-types.json schema_version 必須是 1')
  closedObject(episodeTypes.value.types, 'episode-types.types', {
    allowed: Object.keys(episodeTypes.value.types),
  })
  if (!Object.keys(episodeTypes.value.types).length) fail('episode-types.types 不得為空')
  for (const [key, type] of Object.entries(episodeTypes.value.types)) validateType(type, key)

  closedObject(episodeRegistry.value, 'episode-registry.json', {
    required: ['schema_version', 'active_episode', 'episodes'],
    allowed: ['schema_version', 'active_episode', 'episodes'],
  })
  if (episodeRegistry.value.schema_version !== 1) fail('episode-registry.json schema_version 必須是 1')
  if (!/^ep\d+$/.test(episodeRegistry.value.active_episode)) {
    fail('episode-registry.active_episode 必須是 ep<N>')
  }
  closedObject(episodeRegistry.value.episodes, 'episode-registry.episodes', {
    allowed: Object.keys(episodeRegistry.value.episodes),
  })
  for (const [key, entry] of Object.entries(episodeRegistry.value.episodes)) {
    validateRegistryEntry(entry, key, episodeTypes.value.types)
  }
  if (!Object.hasOwn(episodeRegistry.value.episodes, episodeRegistry.value.active_episode)) {
    fail(`episode-registry.active_episode=${episodeRegistry.value.active_episode} 不在 episodes`)
  }

  const resolvedEpisodeArg = episodeArg === 'auto' ? episodeRegistry.value.active_episode : episodeArg
  if (!/^ep\d+$/.test(String(resolvedEpisodeArg ?? ''))) {
    fail(`集號要寫成 ep<N> 或 auto，收到「${String(resolvedEpisodeArg ?? '')}」`)
  }
  const registry = episodeRegistry.value.episodes[resolvedEpisodeArg]
  if (!registry) fail(`episode registry 裡 ${resolvedEpisodeArg} 不存在；禁止 fallback 奇偶或目錄名`)
  const type = episodeTypes.value.types[registry.slot_type]

  const contract = {
    episode: registry.episode,
    episodeArg: resolvedEpisodeArg,
    slotType: registry.slot_type,
    registry,
    type,
    sources: {
      episodeTypes: { path: episodeTypesPath, sha256: episodeTypes.sha256 },
      episodeRegistry: { path: episodeRegistryPath, sha256: episodeRegistry.sha256 },
    },
  }
  contract.legacySegmentProjection = legacySegmentProjectionForType(type)
  return contract
}

END_WHOLE_SOURCE

BEGIN_WHOLE_SOURCE podcast/tools/prepare-industry-map.mjs bytes=19869 sha256=2dfe3c5ea71378f4402f28d9da9255d6fbf7ec32be61fd2220ac636cff25754c
#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import Ajv2020 from 'ajv/dist/2020.js'
import { planImport } from './lib/industry-map-import-plan.mjs'

const RELEASE = /^[0-9]{8}-[0-9]{4}-[0-9a-f]{8}$/u
const HASH = /^[0-9a-f]{64}$/u
const schema = JSON.parse(fs.readFileSync(new URL('./schema/packet-v1.schema.json', import.meta.url)))
// The producer's schema constrains inherited types inside allOf/then.
const validate = new Ajv2020({ strict: true, strictTypes: false, allErrors: true }).compile(schema)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const jsonBytes = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
const consumedFiles = ['cowork/industry-map-deferred.json', 'cowork/brief.research.json', 'cowork/brief.writing.json',
  'cowork/staged/research-pack.md', 'cowork/source-freeze.json', 'cowork/industry-map-consumed.json',
  'research.md', 'research-codex.md', 'research-claude.md', 'draft.md']

export function dateLabel(value) {
  if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(value)) throw new Error('IMAP_INVALID_DATE')
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error('IMAP_INVALID_DATE')
  return `${value}(${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getUTCDay()]})`
}

function reference(packet, bytes) {
  return { releaseId: packet.releaseId, packetSha256: digest(bytes), marketTradeDate: packet.marketTradeDate }
}

// Reject symlink components even when they point inside the root. Reads and writes
// remain in this consumer's physical podcast directory.
export function contained(root, relative) {
  const target = path.resolve(root, relative)
  if (!target.startsWith(`${root}${path.sep}`)) throw new Error('IMAP_PATH_ESCAPE')
  let current = root
  for (const part of path.relative(root, target).split(path.sep)) {
    current = path.join(current, part)
    if (fs.existsSync(current) || fs.lstatSync(current, { throwIfNoEntry: false })) {
      if (fs.lstatSync(current).isSymbolicLink()) throw new Error('IMAP_SYMLINK_REFUSED')
    }
  }
  return target
}

export function read(root, relative) {
  const target = contained(root, relative)
  return fs.existsSync(target) ? fs.readFileSync(target) : null
}

export function write(root, relative, bytes, immutable = false) {
  const target = contained(root, relative)
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 })
  const temporary = `${target}.${randomUUID()}.tmp`
  fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600 })
  try {
    if (immutable) {
      try { fs.linkSync(temporary, target) } catch (error) {
        if (error.code !== 'EEXIST' || !fs.readFileSync(target).equals(bytes)) throw new Error('IMAP_IMMUTABLE_CONFLICT')
      }
    } else fs.renameSync(temporary, target)
  } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary) }
}

export function validPacket(packet) {
  if (!validate(packet)) return false
  try {
    if (packet.marketTradeDateLabel !== dateLabel(packet.marketTradeDate)) return false
    dateLabel(packet.evaluationDate)
    dateLabel(packet.judgment.approvedAt)
    if (packet.baselineRef) dateLabel(packet.baselineRef.marketTradeDate)
    for (const direction of packet.directions) dateLabel(direction.close.date)
    return new Set(packet.directions.map(d => d.directionId)).size === packet.directions.length
      && new Set(packet.directions.map(d => d.representative.code)).size === packet.directions.length
  } catch { return false }
}


// Importer and brief consumer serialize through the same lock; never steal it.
export function withIndustryMapLock(podcastDir, action) {
  const root = fs.realpathSync(podcastDir)
  const cache = contained(root, 'data/industry-map')
  fs.mkdirSync(cache, { recursive: true, mode: 0o700 })
  const lock = contained(root, 'data/industry-map/.import-lock')
  try { fs.mkdirSync(lock, { mode: 0o700 }) } catch { throw new Error('IMAP_IMPORT_LOCKED') }
  try { return action(root) } finally { fs.rmdirSync(lock) }
}

export function protectEpisode(root, episode, mode) {
  if (mode !== 'freeze') return
  for (const relative of ['recording-binding.json', 'cowork/recording-completed.json']) {
    if (fs.lstatSync(contained(root, `${episode}/${relative}`), { throwIfNoEntry: false })) throw new Error('IMAP_RECORDED_PROTECTED')
  }
  const registry = read(root, 'episode-registry.json')
  if (registry && ['recorded', 'published'].includes(JSON.parse(registry).episodes?.[episode]?.status)) throw new Error('IMAP_RECORDED_PROTECTED')
}

function readFrozen(root, episode) {
  const bytes = read(root, `${episode}/cowork/industry-map-packet.json`)
  if (!bytes) return null
  const packet = JSON.parse(bytes)
  if (!validPacket(packet)) throw new Error('IMAP_FROZEN_INVALID')
  return { packet, bytes, ref: reference(packet, bytes) }
}

function isConsumed(root, episode) {
  return consumedFiles.some(name => read(root, `${episode}/${name}`) !== null)
}

export function sshReader(command, { runner = spawnSync } = {}) {
  return runner('ssh', ['-F', '/dev/null', '-i', path.join(os.homedir(), '.ssh/jcv-imap-reader'),
    '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes', '-o', 'StrictHostKeyChecking=yes',
    '-o', 'ConnectTimeout=10', '-o', 'HostKeyAlias=compute.6713727124463636319',
    '-o', 'GlobalKnownHostsFile=/dev/null',
    '-o', `UserKnownHostsFile=${path.join(os.homedir(), '.ssh/google_compute_known_hosts')}`,
    '-o', 'ClearAllForwardings=yes', 'jcv-imap-reader@34.80.207.76', command],
  { encoding: null, timeout: 20000, maxBuffer: 5 * 1024 * 1024 })
}

export function fetch(reader, command) {
  const result = reader(command)
  if (result.error || result.status !== 0) {
    const diagnostic = String(result.stderr || '')
    const reason = result.error?.code === 'ETIMEDOUT' ? 'timeout'
      : /401|Permission denied|unauthorized/iu.test(diagnostic) ? 'unauthorized'
        : /403|IMAP_READER_DENIED|forbidden/iu.test(diagnostic) ? 'forbidden' : 'network'
    throw new Error(reason)
  }
  const bytes = Buffer.from(result.stdout || '')
  if (/^\s*</u.test(bytes.toString('utf8'))) throw new Error('login-html')
  return bytes
}

function parse(bytes) {
  try { return JSON.parse(bytes) } catch { throw new Error('http') }
}

function assertVerified(remote) {
  if (!remote || remote.candidate.status !== 'ok' || !Object.values(remote.candidate.checks).every(Boolean)) {
    throw new Error('IMAP_UNVERIFIED_WRITE')
  }
}

function remoteCandidate(root, reader, { requiredScenarios, requiredDirections, expectedRubricSha256 }) {
  const latest = parse(fetch(reader, 'latest'))
  if (!RELEASE.test(latest.releaseId ?? '') || latest.releaseId.length !== 22
    || !HASH.test(latest.packetSha256 ?? '') || latest.packetSha256.length !== 64) throw new Error('http')
  try { dateLabel(latest.marketTradeDate) } catch { throw new Error('http') }
  // Pin the discovered release. Never fetch release/packet via mutable current.
  const manifest = parse(fetch(reader, `release ${latest.releaseId}`))
  const bytes = fetch(reader, `packet ${latest.releaseId}`)
  const packet = parse(bytes)
  const status = parse(fetch(reader, 'status'))
  const actualSha = digest(bytes)
  const version = read(root, `data/industry-map/versions/${actualSha}.json`)
  if (version && (!version.equals(bytes) || digest(version) !== actualSha)) throw new Error('IMAP_CACHE_CORRUPT')
  const schemaValid = validPacket(packet)
    && manifest.schema === 'imap.public-release/v1'
    && packet.releaseId === latest.releaseId && manifest.releaseId === latest.releaseId
    && packet.marketTradeDate === latest.marketTradeDate && manifest.marketTradeDate === latest.marketTradeDate
    && manifest.files?.['packet.json']?.bytes === bytes.length
    && manifest.judgment?.sha256 === packet.judgment?.sha256
    && manifest.judgment?.bundleId === packet.judgment?.bundleId
    && manifest.judgment?.approvedAt === packet.judgment?.approvedAt
    && manifest.rubric?.sha256 === packet.rubric?.sha256 && manifest.rubric?.version === packet.rubric?.version
    && (!expectedRubricSha256 || packet.rubric?.sha256 === expectedRubricSha256)
    && manifest.coverage?.directions === packet.coverage?.directions
    && manifest.coverage?.repriced === packet.coverage?.repriced
    && JSON.stringify(manifest.coverage?.notRepriced) === JSON.stringify(packet.coverage?.notRepriced)
  const coverageComplete = schemaValid && packet.coverage.directions === 20
    && packet.coverage.repriced === 20 && packet.coverage.notRepriced.length === 0
    && packet.directions.length === 20 && packet.directions.every(d => d.close.date === packet.marketTradeDate)
    && requiredDirections.every(code => packet.directions.some(d => d.representative.code === code))
  const requiredScenariosPresent = schemaValid && requiredScenarios.every(({ code, id }) =>
    packet.directions.some(d => d.representative.code === code && d.scenarios.some(s => s.id === id && s.adopted)))
  const normalizedStatus = status.schema !== 'imap.status/v1' ? 'unknown'
    : status.activeReleaseId !== latest.releaseId || latest.statusReleaseId !== latest.releaseId ? 'stale'
      : status.status === 'normal' && latest.status === 'normal' && status.reasonCode === 'OK'
        && status.consecutiveFailures === 0 ? 'ok'
        : status.status === 'stale' ? 'stale' : status.status === 'stopped' ? 'failed' : 'unknown'
  return { packet, bytes, candidate: { releaseId: latest.releaseId, packetSha256: latest.packetSha256,
    marketTradeDate: latest.marketTradeDate,
    judgmentSha256: HASH.test(packet.judgment?.sha256 ?? '') ? packet.judgment.sha256 : '0'.repeat(64),
    status: normalizedStatus, cached: Boolean(version), checks: {
      shaMatch: actualSha === latest.packetSha256 && actualSha === manifest.files?.['packet.json']?.sha256,
      schemaValid, coverageComplete, requiredScenariosPresent,
    } } }
}

export function industryMapNotYet(expectedDate, now = new Date()) {
  dateLabel(expectedDate)
  if (!Number.isFinite(now.getTime())) throw new Error('IMAP_INVALID_CLOCK')
  const policy = JSON.parse(fs.readFileSync(new URL('./lib/industry-map-policy.json', import.meta.url)))
  const cutoff = new Date(`${expectedDate}T${policy.deferAfterTaipei}:00+08:00`)
  if (!Number.isFinite(cutoff.getTime())) throw new Error('IMAP_INVALID_POLICY')
  return now < cutoff
}

export function prepareIndustryMap({ podcastDir = path.join(import.meta.dirname, '..'), episode, mode,
  expectedDate, expectedJudgmentSha256 = null, expectedRubricSha256 = null,
  requiredScenarios = [], requiredDirections = [], reader = sshReader, localReaderDetails = null, now = new Date() } = {}) {
  if (!/^ep[0-9]+(?:-imap-dryrun)?$/u.test(episode ?? '')) throw new Error('IMAP_INVALID_EPISODE')
  dateLabel(expectedDate)
  if (!['prefetch', 'freeze'].includes(mode)) throw new Error('IMAP_INVALID_MODE')
  for (const sha of [expectedJudgmentSha256, expectedRubricSha256]) {
    if (sha !== null && (typeof sha !== 'string' || sha.length !== 64 || !HASH.test(sha))) throw new Error('IMAP_INVALID_HASH')
  }
  if (!requiredDirections.every(code => /^[0-9]{4}$/u.test(code))
    || !requiredScenarios.every(s => /^[0-9]{4}$/u.test(s.code) && typeof s.id === 'string' && s.id.length > 0)) {
    throw new Error('IMAP_INVALID_REQUIREMENTS')
  }
  const root = fs.realpathSync(podcastDir)
  if (reader !== sshReader) {
    for (let ancestor = root; ; ancestor = path.dirname(ancestor)) {
      if (fs.existsSync(path.join(ancestor, '.git'))) throw new Error('IMAP_LOCAL_READER_REQUIRES_ISOLATED_ROOT')
      if (path.dirname(ancestor) === ancestor) break
    }
  }
  const readerIdentity = reader === sshReader
    ? { kind: 'ssh', destination: 'jcv-imap-reader@34.80.207.76', hostKeyAlias: 'compute.6713727124463636319' }
    : localReaderDetails ?? { kind: 'injected-test', sha256: digest(Buffer.from(reader.toString())) }
  // Before the deadline, inspect without creating directories, locks or receipts.
  // A qualified candidate is revalidated under the existing importer lock below.
  if (mode === 'freeze' && industryMapNotYet(expectedDate, now)
    && !readFrozen(root, episode) && !isConsumed(root, episode)) {
    protectEpisode(root, episode, mode)
    let candidate = null, fetchError = null
    try { candidate = remoteCandidate(root, reader, { requiredScenarios, requiredDirections, expectedRubricSha256 }).candidate }
    catch (error) {
      if (error.message.startsWith('IMAP_')) throw error
      fetchError = ['unauthorized', 'forbidden', 'timeout', 'http', 'login-html', 'network'].includes(error.message) ? error.message : 'network'
    }
    const availability = planImport({ mode, episode: { id: episode, frozen: null, consumed: false },
      expected: { marketTradeDate: expectedDate, judgmentSha256: expectedJudgmentSha256 }, latest: null, candidate, fetchError })
    if (availability.report !== 'ready') return { status: 'IMAP_NOT_YET', retryable: true,
      expectedMarketTradeDate: expectedDate, expectedMarketTradeDateLabel: dateLabel(expectedDate),
      retryAfter: 'next-post-close-or-author-tick', plan: { ...availability, report: 'not-yet' } }
  }
  return withIndustryMapLock(root, () => {
    protectEpisode(root, episode, mode)
    const frozen = readFrozen(root, episode)
    const localLatest = read(root, 'data/industry-map/latest.json')
    const latest = localLatest ? parse(localLatest) : null
    const episodeState = { id: episode, frozen: frozen?.ref ?? null, consumed: isConsumed(root, episode) }
    let remote = null, fetchError = null
    if (!episodeState.consumed) {
      try { remote = remoteCandidate(root, reader, { requiredScenarios, requiredDirections, expectedRubricSha256 }) }
      catch (error) {
        if (error.message.startsWith('IMAP_')) throw error
        fetchError = ['unauthorized', 'forbidden', 'timeout', 'http', 'login-html', 'network'].includes(error.message)
          ? error.message : 'network'
      }
    }
    protectEpisode(root, episode, mode)
    // A consumer may have started while the reader was running. Recheck before any writes.
    episodeState.consumed = isConsumed(root, episode)
    const plan = planImport({ mode, episode: episodeState,
      expected: { marketTradeDate: expectedDate, judgmentSha256: expectedJudgmentSha256 },
      latest, candidate: remote?.candidate ?? null, fetchError })
    if (mode === 'freeze' && !frozen && !episodeState.consumed && plan.report !== 'ready'
      && industryMapNotYet(expectedDate, now)) return { status: 'IMAP_NOT_YET', retryable: true,
        expectedMarketTradeDate: expectedDate, expectedMarketTradeDateLabel: dateLabel(expectedDate),
        retryAfter: 'next-post-close-or-author-tick', plan: { ...plan, report: 'not-yet' } }
    // A different existing edition requires an explicit new revision. The
    // planner permits unconsumed replacement; this I/O entry point cannot prove
    // that a reader outside the importer lock has not already opened the file.
    if (plan.action === 'freeze-new' && frozen && !frozen.bytes.equals(remote.bytes)) {
      throw new Error('IMAP_FROZEN_REVISION_REQUIRED')
    }
    if (plan.writeVersion) {
      // Pi's consumed repair rule assumes caller-verified bytes. Never bypass I/O checks.
      assertVerified(remote)
      write(root, `data/industry-map/versions/${remote.candidate.packetSha256}.json`, remote.bytes, true)
    }
    if (plan.updateLatest || plan.action === 'freeze-new') {
      assertVerified(remote)
      const version = read(root, `data/industry-map/versions/${remote.candidate.packetSha256}.json`)
      if (!version || !version.equals(remote.bytes)) throw new Error('IMAP_VERSION_MISSING')
    }
    if (plan.action === 'freeze-new') write(root, `${episode}/cowork/industry-map-packet.json`, remote.bytes, true)
    if (plan.updateLatest) write(root, 'data/industry-map/latest.json', jsonBytes(reference(remote.packet, remote.bytes)))
    const acceptedRemote = ['cache-only', 'freeze-new'].includes(plan.action)
    const selected = mode === 'freeze' ? readFrozen(root, episode)
      : acceptedRemote ? { packet: remote.packet, ref: reference(remote.packet, remote.bytes) } : frozen
    const receipt = { schema: 'imap.consumer-receipt/v1', observedAt: new Date().toISOString(),
      host: os.hostname(), physicalRoot: fs.realpathSync(path.join(root, '..')), podcastRoot: root,
      episode, mode, expectedMarketTradeDate: expectedDate, expectedMarketTradeDateLabel: dateLabel(expectedDate),
      releaseId: selected?.ref.releaseId ?? null, packetSha256: selected?.ref.packetSha256 ?? null,
      marketTradeDate: selected?.ref.marketTradeDate ?? null,
      marketTradeDateLabel: selected ? dateLabel(selected.ref.marketTradeDate) : null,
      judgmentSha256: selected?.packet.judgment.sha256 ?? null, rubricSha256: selected?.packet.rubric.sha256 ?? null,
      candidate: remote ? { ...remote.candidate, marketTradeDateLabel: dateLabel(remote.candidate.marketTradeDate) } : null,
      consumed: episodeState.consumed, plan, requiredScenarios, requiredDirections,
      plannerSha256: digest(fs.readFileSync(new URL('./lib/industry-map-import-plan.mjs', import.meta.url))),
      consumerSha256: digest(fs.readFileSync(new URL('./prepare-industry-map.mjs', import.meta.url))),
      reader: readerIdentity,
      schemaSha256: digest(fs.readFileSync(new URL('./schema/packet-v1.schema.json', import.meta.url))),
      recordingReadyVerified: false }
    const receiptPath = `data/industry-map/receipts/${episode}-${mode}-${randomUUID()}.json`
    write(root, receiptPath, jsonBytes(receipt), true)
    return { ...receipt, receiptPath }
  })
}

function main() {
  const args = process.argv.slice(2), options = {}, scenarios = [], directions = []
  const names = { '--episode': 'episode', '--mode': 'mode', '--expected-date': 'expectedDate',
    '--podcast-dir': 'podcastDir', '--expected-judgment-sha': 'expectedJudgmentSha256',
    '--expected-rubric-sha': 'expectedRubricSha256', '--reader': 'readerPath' }
  while (args.length) {
    const flag = args.shift(), value = args.shift()
    if (!value || value.startsWith('--')) throw new Error('IMAP_INVALID_ARGUMENTS')
    if (flag === '--required-scenario') {
      const separator = value.indexOf(':')
      if (separator < 1 || separator === value.length - 1) throw new Error('IMAP_INVALID_REQUIREMENTS')
      scenarios.push({ code: value.slice(0, separator), id: value.slice(separator + 1) })
    } else if (flag === '--required-direction') directions.push(value)
    else if (names[flag] && !(names[flag] in options)) options[names[flag]] = value
    else throw new Error('IMAP_INVALID_ARGUMENTS')
  }
  if (options.readerPath) {
    const executable = fs.realpathSync(options.readerPath)
    options.reader = command => spawnSync(executable, [command],
      { encoding: null, timeout: 20000, maxBuffer: 5 * 1024 * 1024 })
    options.localReaderDetails = { kind: 'local', path: executable, sha256: digest(fs.readFileSync(executable)) }
    delete options.readerPath
  }
  const result = prepareIndustryMap({ ...options, requiredScenarios: scenarios, requiredDirections: directions })
  console.log(JSON.stringify(result))
  if (result.status === 'IMAP_NOT_YET') process.exitCode = 75
  else if (!['ready', 'preview-only'].includes(result.plan.report)) process.exitCode = 2
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try { main() } catch (error) {
    console.error(JSON.stringify({ status: 'blocked', error: error.message.startsWith('IMAP_') ? error.message : 'IMAP_IMPORT_FAILED' }))
    process.exitCode = 2
  }
}

END_WHOLE_SOURCE

IMMUTABLE_SCHEMA_RECEIPT {"path": "podcast/tools/schema/packet-v1.schema.json", "bytes": 16149, "sha256": "d15c36781bd3e0e18808134844599945e1342690779e371753ae7db127f8eaac", "owner": false}

BEGIN_IMMUTABLE_SUPPORT podcast/tools/lib/podcast-native-errors.mjs bytes=460 sha256=6ab9a8e2e7c8ea7fca05ff89337d5873203b0b2a8f78d3e8a4d1ec0e06ed0b11
export class NativeWriterError extends Error {
  constructor(code, detail = '', cause) {
    super(detail ? `${code} ${detail}` : code, { cause })
    this.name = 'NativeWriterError'
    this.code = code
    this.critical = true
  }
}

export class NativePhaseError extends Error {
  constructor(code, detail = '', cause) {
    super(detail ? `${code} ${detail}` : code, { cause }); this.name = 'NativePhaseError'; this.code = code; this.critical = true
  }
}

END_IMMUTABLE_SUPPORT
