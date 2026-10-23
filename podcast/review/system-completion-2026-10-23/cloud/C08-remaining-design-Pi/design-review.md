# C08 B1／B3 獨立設計檢視

## 結論：DESIGN_REVISE

這是新提案的只讀設計檢視，不是原唯一 R1 複審、新修正票、第二 R1 或 I3。**原 REJECT 保留，沒有 source ACCEPT。** 未跑 tests／G1／G2，未呼叫模型或子代理，未操作 network／VM／正式環境，未修改 source、test、舊原件或其他人的 dirty。只新增本目錄的兩份報告。

B1 的「由 physical root 固定選址、provision 與 staging 分離」能在限定信任模型下封住原換址反例；但目前算法的 repo 邊界、舊 authority 接續與首次 provision 定義尚不足以施工。B3 的驗證方向正確，卻漏了歷史 merge base、envelope 的 prior_adopted，以及跨 output root 可讀的歷史 packet／research。僅把 completeSelfReview 加進 validateLineage，還不能逐 byte 重建全部 derived。

### 本次依據及限制

physical cwd／repo：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023`。host：`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。共用環境本機 check：PASS、revision 84；未據此做環境操作。

只讀使用者指定三份文件及 `podcast/tools/lib/podcast-web-session.mjs`；行號均指本次 fresh helper。沒有用 stale graph 的 missing 作判據；沒有讀 test、其他 import 實作或歷史 fixture 原件。因此不能宣稱四個 readonly 檔的呼叫相容性或 merge 內部行為已驗。下述 merge 相依是 helper 明確傳入的參數，不猜測其他模組內部。

| 檔案 | SHA256 |
| --- | --- |
| `cloud/C08-remaining-scope-proposal.md` | `76244ec65aaf15ee243c35997bc216feb9402f7cc487dc7858df5ce922d1cc70` |
| `cloud/C08-R1-rejected-next-work-order.md` | `ffb9a628ed2ae17b6b6786ac1c5ce0486a22bbc2ea3d0c47162f6c5f4ebe330e` |
| `cloud/C08-U27-web-normal-R1/pi-r1-review/report.md` | `d51a07bde08ea01ce54a0ee8ecc363ea972f1ecf6ffa7de3d000fbbf0d59b5e9` |
| `podcast/tools/lib/podcast-web-session.mjs` | `19491a6d1bd49cdb3af396eca8745d7199818194678aef426f81b3619aabd034` |

前三項相對於 `podcast/review/system-completion-2026-10-23/`。這是設計閱讀版本識別，不是下一票 source pins 或舊原件 integrity 重驗。

## B1：可以關原反例，但須先固定三項契約

### 1. physical root 必須是唯一 namespace 輸入

現行 :314–347 從 podcast 內 binding 的 authority_root 選址，:308–309 又把批准文字放入 binding_id；只能證明 JSON 自洽。提案若在**讀 binding 之前**由程式算出唯一位置，並拒絕任何不相等的 authority_root，原 B1「A 用盡後改 binding＋anchor 指向 B」就不能換 counter。這是條件性設計判斷，不是重跑反例的結果。

最窄算法應具體寫成：

- `P = realpath(podcastDir)`；只接受已核定的直接 `R/podcast` 結構。
- `R = dirname(P)`、`B = dirname(R)`，`A = B/.jcv-podcast-state/web-normal-authorities/sha256(UTF-8(P))`。明定使用 canonical 絕對字串、完整 digest，不混入 episode、批准人／時間、packet、outputRoot 或程式安裝位置。
- 驗證 R 的受支持 repo 身分及 layout；不符合就具名未 provision／layout invalid，**不能改用向上搜尋另一個 repo 的 parent**。`.git` directory 與 worktree 的 `.git` file 都要有明確規則。repo 檢查是准入條件，不是第二套選址來源。
- `MODULE_REPO_ROOT`（:68、:109）只能沿用作保護／拒絕重疊，不能拿來算 A；換安裝目錄可以影響安全准入，但不能產生新的額度位置。

提案目前「所屬 repo 的上一層」仍有歧義：若每次以最近 `.git`／Git discovery 推 repo root，同一 P 下新增巢狀 repo 或改變 discovery 結果就可能選到另一 B，雖然 hash(P) 沒變仍重買。固定直接結構並在 layout 不符時拒絕，才符合「同 physical root 永遠同一路徑」。不得為任意 fixture root 增加可選 state base／authority override。

同一 P 的 symlink 入口應 realpath 到同一 A；不同 checkout／worktree 的 P 本來不同，不自動視為同額度。若需求是搬移 P 或跨 checkout 仍承接已用額度，這個算法單獨做不到，須另有本人明確批准的遷移，不能冒稱已解決。同 inode 掛載別名也不能只靠路徑 hash 宣稱已消除；未提供受核 alias 支援時應拒絕／列不支援，不自動另 provision。

### 2. provision 是獨立 create-once 動作，不是新一份自述 JSON

最窄可在 helper 內提供獨立 controller provision export，不必先新建平台或 CLI。它不接受 authorityRoot／stateBase 選項；staging／export／readback／plan 都不可呼叫它。`enabled:true` 或 `approved_by` 不代表 provision 授權；控制者的批准／執行責任須在下一票寫明。

固定 A 的存在與完整狀態才是本地信任錨；binding 是核對／稽核材料，不能選 A 或另算 subject 目錄。批准文字變更只能拒絕或照原件核對，不能改 authority_binding_id 而避開既有 subject。既有 subject／reservation 仍須驗原 binding identity；不能以「換 id 後視為空白」兼容。

必須補的 create-once 規則：

- 對 A 的完整祖先逐層驗真目錄、非 symlink、無受保護 root 重疊；不能先以 recursive mkdir 穿過 caller 別名。既有 resolveStagingRoot／stagingDir 可重用，但 provision 建目錄前與後都要明確驗證。
- 競爭初建只允許一個不可覆寫的初始化結果；既有完全相同設定只重讀，不重寫。衝突、非空未知目錄、partial provision 都 fail closed；不可見 anchor 不等於從未用過。
- 定義中斷點、設定完成的發布順序及精確續接材料。任一 reader 在初始化未完成時只能 WAITING／INVALID；不能先看到「空額度可用」再補錨點。不要把 fsync 單檔宣稱成斷電全 durability。
- 明說 staging API 不是 OS 身分隔離；能任意改寫 host state 的人仍可破壞它。create-once 的安全主張以受控 provision、非惡意主機狀態管理為邊界，不能宣稱由自述 approved_by 證明控制者身分。

### 3. 舊 authority／遷移／恢復不是首次 provision

目前持久來源位於 caller 曾選的隔離 root；新 A 不必然就是原位置。提案一方面禁止已用 subject 搬遷，一方面改固定位置，尚未定義如何讓 pristine 舊版合法讀回。

最窄合法方案是**先分流，不自動遷移**：

1. 真正新、可由 controller 核明未用過的 P／subject：才可 create-once。檔案不存在本身不能證明從未消耗。
2. 既有 authority 已在 A 且 identity／內容可核：只讀沿用。
3. 已用 authority 在其他位置、binding 矛盾、舊 authority 缺失或存在多份候選：具名 migration/recovery required，原件、額度、journal 不動；不得 provision 空 A，亦不得 fallback 信任舊 binding 的任意指標。

若下一票要求接續第 3 類，root 必須先請本人批准一項精確離線遷移：唯一來源清單／identity、原 subject＋reservation＋raw3＋derived＋receipt＋journal 的完整 readback、同一 cap、固定 A 的 create-once 發布、失敗保留兩端、舊 consumer 停用及搬移前後核對。不能用重新 reserve、重寫 binding_id／receipt 或重新生成 derived 來冒充原件搬移；若格式需變，須先明列可接受的遷移格式及來源證據。當前「已用不搬遷」仍有效時只能停在第 3 類，不能偷偷加入 migration。

恢復只可用可核的原 authority／完整備份精確還原；遺失 counter 不能由 output packet、最新 research 或「沒有 reservation」推回零。新 hash 路徑、改 approved_at、重新安裝程式都不是恢復方法。

## B3：raw3 是作者權威，但不是所有 derived 的完整輸入

### 實際重建依賴

| 輸出 | helper 可見的 exact 輸入 | 目前保存缺口／最窄依賴 |
| --- | --- | --- |
| self_review／review_append | raw candidate-review 唯一 fence／外文、episode、research、raw script/title（:447–477） | raw3 有 reservation SHA；歷史 research 沒有由 authority 自足取得的入口。不能用目前 staged research。 |
| review.merged.md | completed selfReview／reviewAppend、**當時 cowork/review.md 或不存在**、episode、固定 mergeLabel、reservation.observed_at（:732–737） | packetFiles :352–359 沒有明定 merge base；不能假設 required_inputs 一定包含它，也不能假設 mergeReviewMarkdown 忽略 existing。須存當時 exact bytes／absence 並綁定。 |
| envelope.json | schema、reservation request ID、episode/date、phase、**當時 writing_brief SHA**、**當時兩個 prior_adopted SHA／null**、raw script/title、completed review（:780–789） | brief 在 packet core 有 receipt，但 prior_adopted 直接讀當時 staged 檔，未明確綁 reservation；不能取當前 staged 值或直接信任 derived 值。 |
| receipt.json | 原 reservation bytes SHA、**預期** envelope／merged bytes SHA、固定 receiptDocument（:523–532、:619–621） | 現在以現場 derived 反推 expected receipt，正是重 hash 漏洞；須先有上列完整 expected bytes。 |

`completeSelfReview` 只補 schema_version／episode／sources；其餘作者欄位及可容許的額外欄位要沿原契約保留，不因修 B3 自創正規化。散文依原函式的 fence 移除＋trim 語意重建，不另承諾輸出等於未處理 raw 散文 bytes。merged／envelope 的序列化、key 插入順序、換行、merge label、observed_at 均須沿原生成邏輯，不只做 JSON 語意相等。

### 歷史 research／packet：提案尚未足夠

reservation 現在僅綁 packet_id（:60、:751–755）。packet 的核心與檔案 receipts 已由 id 綁定，且 export 會保存 exact 副本（:375–395）；這是可重用的資料來源，**但 packet 副本在 output root，不在 authority**。readNormalLineage／plan 沒有 outputRoot／packet locator；跨 output root 也不能猜哪份舊 packet，或靠 caller 列 roots 才查到已用額度。

新格式最窄可以讓 authority 具有 content-addressed、write-once 的 revision context／來源副本，且 reservation 固定 context digest。內容至少包括：

1. 可驗 packet core／manifest 與所需來源 receipts；packet_id 必須精確等於 reservation.packet_id，歷史身份必須與 subject 相同。
2. 歷史 `core.research_stage[0]` 指向的研究原件 exact bytes／SHA／length／role／path。研究來源只依當時 packet，不能讓 caller 另選「看似同角色」的檔案。brief／source-freeze receipt 仍沿該 packet 保留；完整 packet 副本可重用，但不是新做一套 producer。
3. 當時 merge base 的 exact bytes 或明確不存在；當時 prior_adopted 的兩個 SHA／null，並在首次受核生成時由真檔取得。若採來源快照，須能證明該 tuple 是該次快照的結果，不從被驗 envelope 抄回。
4. 由 context 或原 reservation 得到 writing brief SHA、episode/date、request ID、observed_at；不能讓 derived 檔回填這些期望值。

context 必須在 reservation 發布前已不可變可讀，reservation 以 digest 綁它；中斷後只按已發布 reservation 的 context 精確續接。沒有贏得 reservation 的暫存 context 不是另一份額度；不可覆蓋勝者。也可採等價的不可變 manifest 設計，但只把 context digest 填進可重 hash 的 completion receipt 不足。

對既有 v1：reservation 的 packet_id 足以約束找回的原 packet，但 helper 目前沒有權威定位入口，merge base／prior_adopted 更不保證可由 packet 還原。exact dependency 是**該次原 packet＋research bytes、歷史 merge base／absence、歷史 prior_adopted 的受核證據**。缺任一項只能具名歷史 context unavailable、保原 bytes／cap，不能以目前檔案補造，也不能從 foreign derived 反向證明來源。若原歷史材料確實存在，下一票才能明列其取得及一次受控封存方式。要求 pristine 舊版仍可讀，不能只用「全部 legacy 拒絕」交差；root 須先確認此正例材料是否足夠。

### 出口與恢復順序

最窄是把生成及驗證共用的 deterministic derived builder 留在 helper，輸入 raw3、已驗 context、原 reservation；validateLineage 不再只驗 current derived 的 hash。

- **同 bytes retry：** :701 驗所有 completed revisions，先比 expected merged／envelope／receipt，再進 :722 NOOP。不能先寫 :705 的 NOOP journal。
- **新 r1：** 同一驗證必須在 :723–730 選額度、:743 preflight journal、:760 reservation 之前完成；r0 foreign 不得提交 r1。
- **readback：** :814 由 authority 的歷史 context 驗證，才可 :815 LINEAGE_READ。不可要求新傳 checker、目前 research 或 caller 指定舊 roots。
- **plan：** :831 的 readback 使用同一驗證，才可 :835 回共同 cap／canonical WAITING。第二 counter 拒絕也可先行，不能因 canonical 本來 WAITING 就省驗 derived。
- **競爭後／中斷續接：** :775 再驗勝者；:777 的第二條 NOOP 路徑也必須完整驗。未完成 revision 雖可暫缺 raw／derived，但續接時所有已存在 bytes 必須和勝者 context 的 expected bytes 比對，缺來源就停止、不補造、不 reset reservation。

另有必須隨 B3 收斂的具體競爭依賴：merged 在 :732–737、reservation 決勝前就用本呼叫的 observedAt 生成；:770 改用 winner reservation 後未重建 merged，:780 也重新讀目前 priorAdopted。新 builder 應在選定／讀回**最終勝者 reservation 及其 context 後**產生寫入 bytes；不然雙 process／SIGKILL 續接可能混用時間或 staged 狀態，無法符合新逐 byte 驗證。這是 source 推導的風險，未執行 repro。

驗證失敗保留 foreign derived、raw3、authority、reservation 及預算，不能重新寫 receipt「修好」它。對未完成 reservation，保存而拒絕不等於額度歸零。原 B2 parent CAS、B4 producer/checker、guards／nonce／已錄事實均不因這項設計而放寬。

## 最少檔案與 fixture 邊界

**就程式架構而言，兩個 source/test 檔可以容納新格式修法：**

1. `podcast/tools/lib/podcast-web-session.mjs`：固定選址、獨立 provision export、immutable context 保存／驗證、共用 builder、四出口及 race/resume 順序。
2. `podcast/tools/lib/podcast-web-session.test.mjs`：合法 repo/podcast fixture、create-once／舊狀態拒絕、context／舊版正例、原 B1／B3 全出口反例及既有 guards 回歸。

不需要改四個 readonly producer／author 檔、source-freeze 契約或引入新平台。新 context／packet 副本是未來隔離 runtime 的資料檔，不代表本輪授權新增或改寫任何舊 runtime 原件。

但「只改兩檔即能完成全部驗收」**現在不能保證**：

- 若 controller 需要可操作的獨立 provision CLI，而不接受 helper export 的受控呼叫，最少第三檔可限定為 `podcast/tools/provision-web-normal-authority.mjs`（建議名稱，尚未建立）；只包裝固定選址與 create-once，不收可任選 authority path。不必順帶增加服務／設定平台。是否需要 CLI 先由 root 明定。
- 若沿原 G2 driver 依舊用可換址 binding／任意 fixture layout，它便不再是新契約的合法正例。原 G2 原件不能改；未來須另有獲准的新 driver 或新 test 能真正覆蓋同 physical root 原攻擊。不能借修改舊 G2 原件偽造相容。本輪沒有讀／驗 fixture source，不能指定它的修改行號。
- 若四個 readonly 檔的既有 tests 或外部 consumer 依賴舊 exported binding/provision 行為，先核真呼叫點再決定；不憑未讀 source 宣稱必須擴它們。可維持舊 audit 計算函式供呼叫相容，但 resolver 不可再採它選址。不可為 readonly fixture 特設旁路。
- 已用舊 authority 的遷移及歷史 context 缺證不是增加一個 test 檔可解決；要的是本人批准與原件，不是第三個程式平台。不能為維持兩檔口號偷擴 scope。

## root 最少下一步（本輪不執行）

1. 在提案／待裁示工單寫死 R/podcast 結構與 A 的字串算法、repo 身分准入、controller provision 入口；明確選「helper export」或額外窄 CLI。
2. 盤點需接續的舊 authority 是否已在 A、是否消耗過；若不在，先選維持具名等待或請本人明確批准精確遷移，不可先建空 A。列出 pristine 歷史正例的 packet／research／merge base／priorAdopted 證據是否存在。
3. 封定新 reservation/context 契約及歷史來源取得方式、缺證拒絕碼、race／crash 順序；指定 fresh fixture 和新驗收載體，不改舊原件。
4. 補齊上述設計後才請本人裁示是否另給額外一次實作＋一次獨立覆核、零自動補修的窄票；本報告不授權施工、驗收或 C14 final freeze。

D1–D3、canonical、C14 同樹 CI、staging／手機／正式交付仍各自待驗。本設計判斷不能轉成任何 source 或部署接受。
