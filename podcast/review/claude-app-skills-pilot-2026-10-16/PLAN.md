# Podcast 資料自動化＋Claude app Skills：規劃與試做準備

規劃日：2026-10-16(Fri)。狀態：**規劃交付；尚未實作、試做、部署或改寫節目**。本文件所有「應、預定、上限、目標」均為提案。現況只認本輪讀到的開發 checkout 原件，不冒充正式機當日觀測。

建議保留三層骨架，但補上一個明確交接邊界：**自動收料 → 凍結資料包 → Claude app 創作候選 → 既有程式驗收與採用 → Notion 正式集數頁**。資料蒐集與驗收都能由不同主機執行；每集仍只認一個資料 writer 與一個正式採用者。先用一集影子比較證明品質、速度、回流可行，再決定是否取代現行主筆。

「讓 app 直接寫正式 Notion，再讀回當合格稿」不能直接套用：現行集數頁只准 podcast 程式寫入，且既有 check 還驗來源凍結、主筆自審、互審原文與版本。**預設先交下載檔；app 若要在 Notion 編輯，只進將來另設的候選區，正式頁仍由程式同步。**不因產品有寫入能力就擴大本次授權。

## 1. 本輪範圍、證據與執行方式

- 只在 `podcast/review/claude-app-skills-pilot-2026-10-16/` 新增規劃材料、派工包及收據；不改既有 source、EP64、registry、raw、timer 或其他 checkout。
- 未連正式機、未寫 Notion／Drive、未發 Telegram、未啟動節目製作輪次，也未操作 Claude app。網路讀取僅核對官方產品能力；沒有抓市場行情或用手算時間戳查數據。
- 本輪 `shared-context.py check` PASS：revision 36，physical cwd=P3；GCE metadata instance name=`jcv-code-dev`。這只識別本輪開發環境，不重驗正式服務。
- 已先讀根入口、Podcast 入口、當前任務 brief、`podcast-episode` 路由與 canonical 工作規範。原件 SHA／bytes 見 [source-receipts.json](source-receipts.json)。舊索引仍留 Mac／self-media 歷史路徑，現行 repo 入口與共用頁優先，不把舊索引描述當今天的運行狀態。
- 結構探索依 `codebase-memory`：P3 主索引的 tools 被排除；tools 子索引 generation=2026-10-07T14:05:35Z，關鍵檔 `metadata_changed`。已回到當前 source 做定點讀取；沒有用舊圖斷言完整依賴或不存在。
- 原生 `spawn_agent` 回 `invalid thread-store request: no rollout found`。因此改用既有 `launch-codex.sh --local` 平行啟動 inventory、skills 兩條獨立子工作，保存 brief、log、last、receipt；不是宣稱原生 subagent 成功。
- CLI 有 `codex cloud exec`，但提交需 `--env <ENV_ID>`；目前既有 launcher 僅有本機／remote-VM `codex exec` 路由，沒有本任務 P3 Cloud environment／完整凍結輸入交接。不上傳 dirty 私有工作樹、不繞 wrapper 提交；本輪使用的是開發 VM 上的 Codex 模型工作，**沒有 Codex Cloud task ID**。雲端原件若日後經既有 launcher 支援且有對應環境，才可替換執行位置，不更換交付契約。
- Pi 另以既有 `launch-pi.sh --local`、精確 SHA allowlist 的檔案包獨立設計；僅一個允許寫入產物。不把 Pi 當第三個獨立模型：既有 runner 指定 `openai-codex/gpt-6.1-sol`，與 Codex 同模型。

## 2. 現況盤點：哪裡慢、誰負責、證據到哪裡

完整定點證據與觀測樣本另見 [inventory.md](inventory.md)；本節用於決策，不將流程設定當成實測時間。EP64 的本機 registry 是 `in_production`，試做不自動用 EP65、不自行改下一集編號。

| 步驟 | 現行執行者／輸入輸出 | 時間與限制 | 品質限制／改造時保留 |
|---|---|---|---|
| 前集債務與集型 | Code 核 registry、上 1–2 集及上個同型實錄、Ledger；定必回收／留別段／禁止重複 | T−1 可先做；人工耗時未完整量測 | 前集實錄權威與已發布狀態不能從目錄推測；不能只讀前稿摘要 |
| 收料／廣搜 | post-close raw-first 程式；preclose、當日差分、行情、法人、財報、PDF／新聞來源、gaps | 等交易所實際發布；排程補跑不是資料發布保證 | 額度、傳輸失敗、單季財報缺口；原始 PDF 尚需主筆看圖表 |
| 研究與選主張 | Code 規劃與研究交接；Claude Code CLI 研究／成稿；以原件反證後選 thesis | 單次author預設45分鐘上限；研究與資料等待分記，不把全市場全部塞prompt | 研究不能從既有持倉倒推；不是籌碼排名等於埋伏股；估值須同期間、同業、主尺 |
| 主筆／自審 | Claude Code CLI；staged research、broadcast script、title、self-review | author 依現行流程有固定窗口；每次 timeout 不是平均稿件時間 | 使用者反映 app 品質與速度較好，是試做假說；不是已完成客觀比較 |
| 跨模型反證／第二讀 | Codex 獨立反證；另一 Claude session 第二讀；現行 consumer 綁當版原文 | delivery預設每次8分鐘、每集兩輪；呼叫串行及修訂等待可拉長critical path | 新 session 不等於不同模型；名字、分數及 schema 不能代替讀過當版原件 |
| 採用／錄前 | Code consumer 生成正式 research/rundown/draft；跑 recording-ready | 過了才叫可錄；圖卡或發布紅燈不倒灌 | app 不能只交一篇文章；要可對接來源、單元與既有證據格式 |
| Notion | 既有 delivery／sync 程式；受管理 blocks、SHA、readback | 內容驗收及同步重試分記；`--check` 不是現場讀回 | 同頁單 writer；本人手改會形成分歧，不自動覆蓋或新建第二頁 |
| 圖卡 | 同批 raw 可平行；Claude 生產、Codex 真看圖反證，最後改動再複核 | 週三兩組、週五三組；既有輪次／timeout 上限另守 | app 產出 PNG/HTML 不等於過數字、固定頁序、1080原圖／240縮圖視覺驗收 |
| 錄後 | 主持人真錄音；Code 綁音檔、逐字稿、shorts、Notion最終版與 final handoff | 不納入純寫稿速度比較，另量成品總時長 | 實錄變更才是事實；發布需單集授權與真證據，不能倒填歷史 |

週三重點：產業課表、當期市場投影、每週對帳單與本週主題、持倉；週五重點：原 calls／窗口正式開獎、下週主線及固定事件單元。詳 `episode-workflow.md`、`cowork-workflow.md`、`EPISODE-PLAYBOOK.md`。既有 cron/Mac 描述僅表示程式契約；目前正式 writer 所在依共用頁，不據此重開 Mac writer。

本機歷史樣本（非本輪遠端實測，秒數由job receipt讀取、星期及跨度由datetime計算）：

| 集／日期 | 研究CLI回報 | writing單次範圍 | delivery最早呼叫開始→最晚結束 | 結果限制 |
|---|---:|---:|---:|---|
| EP61／2026-10-07(Wed) | 15.29分 | 3.12–22.71分 | 147.91分 | latest待修／owner-edit保護，另有較晚recording-ready receipt；不合併稱自動成功 |
| EP62／2026-10-09(Fri) | 15.65分 | 5.31–13.21分 | 20.75分 | latest REPAIR_REQUIRED；staged Notion已讀回不等完整採用 |
| EP63／2026-10-14(Wed) | 23.00分 | 1.95–19.15分 | 113.67分 | latest待修；有已錄訊號，不證明那條自動鏈全過 |

來源：各集`podcast/data/author-jobs/ep<N>/latest.json`與`data/delivery-jobs/ep<N>/latest.json`，逐欄時間／行號見[inventory.md §4](inventory.md)。delivery跨度包含空等、修稿及重試；不是各呼叫相加，也不是成功完成用時。EP62圖卡第二輪單獨跨度20.90分仍待review，EP63有input drift阻擋，收料／人工／完整Notion網路耗時缺一致起訖，保持未知。

設定與文件有差異：現行source author timeout預設45分（`run-podcast-author-job.mjs:54`）、delivery 8分（`run-podcast-delivery-job.mjs:59`）、cards 20分（`run-podcast-card-job.mjs:39`），正整數host設定可覆寫；不是所有模型一律20分。歷史超過兩筆round不等於授權無限重置額度。

**優先處理順序：**先縮短反覆讀大包與交接修補，再改善口吻與編輯品質。資料來源未發布或額度不足的等待，換 app 無法解決。現行多輪模型／交付時間可從 job receipt 量；完整「開始收料到主持人採用」尚缺一致起訖與人工工時，試做必須補量，不先宣稱快幾倍。

## 3. 資料包契約：固定入口，凍結版本，原件留得住

### 3.1 放置方式比較與建議

| 方式 | 優點 | 代價／可靠性邊界 | 本案用途 |
|---|---|---|---|
| Google Drive 私有固定資料夾＋逐版子資料夾 | 本人跨 Mac／手機可開；可用遠端 connector 讀資料、固定分享範圍 | connector／格式／權限及同步待本人實測；Drive 文件閱讀偏文字，不能假設嵌入圖片已看；Docs會同步新內容，故不可原地覆寫已用版本 | **長期建議入口**：一份 current 目錄頁，導向不可變 episode/version 文件與原件 |
| 私有 GitHub | 精確追版本、diff、審查與回退；適合 Skill／recipe | integration需Sync；不等同即時讀最新commit，私有repo另有授權；大PDF、音檔、私人持倉不宜混存 | 程式／規則與包manifest版本；不拿app同步當來源SHA核驗 |
| Notion database | 手機易看、適合候選稿與狀態、連回原件 | block分頁／格式化使byte SHA與Markdown不同；現有正式頁有單writer規則 | **正式交付目的地**及將來候選區；不當全市場raw倉庫 |
| Mac 本機目錄＋手動附檔 | 第一輪依賴最少；可直接驗雜湊；Cowork若授權可讀本機資料 | 普通chat/手機不能直接讀Mac路徑；Mac離線或本地extension不等於跨裝置 | **首輪備援／建議影子試做傳輸**，不為接Drive先造一套平台 |

固定位置提案：Drive `/韭菜之聲/製作資料包/current`（入口），`/episodes/<episode>/<package_id>/`（凍結版），`/candidates/<episode>/<run_id>/`（候選輸出）。**這是名稱設計，尚無真 folder ID 或 URL**。實作時以 folder/file ID 登記，不能只用同名搜尋；新包完整上傳、讀回核對後才切入口，切換中止留舊版與失敗收據。current 不是本輪內容權威，app 選定 package_id 後不再追 latest。

P3 本地 canonical 仍保有原件；未來 export 只是投影。暫定輸出 `podcast/data/app-packages/<episode>/<package_id>/`，本輪不建立；Mac 以 host-local config 指同一套 exporter，不寫死 Linux／Mac絕對路徑或搬 credentials。Drive 失效可用同一包附檔，兩邊 SHA相同；不重抓、不偷換數字。

### 3.2 必備檔案與分層大小（自訂政策，非產品上限）

| 檔／組 | 包含內容 | 提案預算 |
|---|---|---|
| `START-HERE.txt` | 集號、完整日期星期、slot、as-of、package_id、必讀順序、限制、gaps及檔案ID清單 | ≤16 KiB |
| `manifest.json` | schema、generation、parent、producer版本、資料／規則／單元版本、逐檔bytes/SHA256、完整性及失效時間 | ≤64 KiB |
| `facts.json`＋`facts-readable.txt` | 當期市場／主角／同業／窗口事實；metric_id、單位、口徑、來源與缺件；後者是同一facts的程式投影 | 兩檔各≤256 KiB |
| `research-inputs.txt` | 已凍結原始來源導覽、公司關聯與待研究問題；事實、假說與歷史記憶分開 | ≤256 KiB |
| `continuity.txt` | 前兩集及同型集實錄的權威ID/日期/選定receipt、完整可讀文字或受控分檔、舊calls、未回收責任 | 合計≤512 KiB；超限分檔不得默刪責任 |
| `module-config.json`＋`rules-index.txt` | 單元recipe／Skill版本、適用canonical章節／SHA、當輪裁示與相依關係；完整必要規則在版本化Skill資源或包內 | 合計≤256 KiB |
| `sources.json`＋`claims-template.csv` | 原件locator、公告／取得時間、新聞雙證、數字引用欄位模板 | 合計≤256 KiB |
| `raw/`／`visual-sources/` | 官方原JSON/CSV/PDF、新聞可合法保留內容、圖卡參考1080原圖及縮圖；非全部注入context | 單檔≤10 MiB；首輪附件合計≤20 MiB、≤20檔；PDF視覺來源每檔≤100頁 |

核心文字總量**≤2 MiB**，首輪優先≤200 KiB的直接閱讀導覽，全文規則／實錄按需求精確載入，不默默摘要取代必讀。總量超標回 `PACKAGE_TOO_LARGE` 並列分包方案；不得以截斷數字表或前集責任「通過」。原始全市場歷史另存私有archive，包中給完整覆蓋摘要與可定位原件；主筆可定點取主角、同業、反例，不能只拿預選的贏家做研究。

ZIP方便運送與驗hash，但不假設 connector 會解ZIP；預設導覽為 Google Doc或TXT，JSON/CSV獨立可讀，必要原PDF另附。若大PDF需要選頁，保存原PDF SHA、原頁碼及選頁衍生檔SHA；不能只交模型轉寫文字冒稱看過原圖表。第三方新聞若無法全文讀取標記 gap，標題不能當已核全文。

### 3.3 追溯與新鮮度

每筆可播數字最低欄位（設計範例，非行情值）：

```json
{
  "metric_id": "unique-metric-id",
  "value": null,
  "status": "missing",
  "unit": "declared-unit",
  "market": "TWSE-or-TPEx",
  "measure": "price-or-total-return-or-quantity",
  "period_start": "ISO-date",
  "period_end": "ISO-date",
  "session_date": "ISO-date",
  "source_id": "original-source-id",
  "source_sha256": "64-hex",
  "locator": "JSON-pointer/CSV-row/PDF-page-and-table",
  "transform": "formula-version-and-input-metric-ids",
  "second_source_id": null,
  "same_day_news_id": null,
  "verification_status": "NOT_FOR_PUBLICATION"
}
```

`published_at`（來源公告）、`retrieved_at`（實際取件）、`available_at`（可用時間）、交易日及截點分開；時間保留時區，所有人讀表列用程式印 `YYYY-MM-DD(Ddd)`。`manifest` 不含自身hash，package_id以manifest的canonical bytes算SHA；外部receipt另綁manifest SHA，避免自我hash循環。投影後的Google Doc文字與raw bytes不同，各存export/readback SHA與mapping，不以model口述「hash正確」作驗證。

方法來源另分三類：`FROZEN_INPUT`（行情／候選／原calls，不得偷換）、`VERSIONED_RULE`（方法／詞庫／Skill原件，當輪釘版）、`READ_AT_FEEDBACK`（前集最近自審與next_check，記讀取時SHA／原句）。前集後補Notion receipt不構成本集凍結原料漂移，不把可變編輯回饋誤當市場事實；具體沿`editorial-method.md:166`後規則。

估值必帶現行**估值三把尺標準v1**的適用快照（`editorial-method.md:82–94`，原權威在P4規格）：站牌是過去240交易日倍數20／50／80分位×TTM實績；同業參考用人工留檔同業的當日倍數與TTM、至少3家；前瞻參考另用未來四季EPS×有來源的前瞻PE，壓力測試獨立。每檔選主尺，不把三尺價格平均，站牌不是目標價。**現有checker只驗前瞻底稿，站牌與同業參考未有機器全覆蓋**；缺每日倍數或同業原件就不講該價格，不引用持倉看板舊三年帶冒充v1。本輪未重算價格。

每個要播的數字必須回到原件定位、官方或第二來源＋當日新聞雙證；衍生數字另有可重算式及基底。statistical系列缺當日報導的特定數值時，明列「原始數值已核、新聞證明何種背景」，若未滿足本次發布雙證規則就刪去該精確播報值或補證，不能用不相關新聞湊數。TWSE／TPEx、價指數／報酬指數、股數／張數／金額、單季／累計、合併／個別不能互換。

缺資料回null＋gap，不用0、昨日或同業補。遇反直覺先停下重驗；不得單方推翻已驗結論，先交原件差異給另一agent核對。美股／ADR／指數沿現有 `podcast/tools/fetch-us-market.py --expect <目標交易日>`，先核實可讀及版本、全部代碼G3通過，仍逐檔核雙證；工具不存在即停止，不改用手算epoch。

更新節點：T−1候選preclose → 本集當日市場delta → 必需官方來源齊備後出可消費generation。晚到資料只產新generation，明列變更metric與受影響主張；consumer已開始就不自動切換。最終錄前重新核當日公開市場口徑、來源有效期限與current draft，必要時重簽受影響稿件；既有候選事前性與公開市場回顧的日期規則分開，週三規則照用。

### 3.4 與共用市場資料提案相接

目前 `shared-market-data-proposal-2026-10-16/PROPOSAL.md` v7仍是未定案草稿。資料包先讀已凍結的P3資料，不等待共用櫃台部署；未來只替換取件adapter，manifest保留櫃台dataset/version/attempt及raw SHA，再由P3驗語意與凍結。共用取件不替代P3的單位、交易日、雙市場與發布驗證。

全市場「多」放在collector與可查原件；模型讀取採導覽＋依問題定點取證，不靠把所有歷史灌進context。P3 `shared-research`是歷史研究投影，不當成當日行情。未來額度不足優先錄音的已裁示沿用共用提案，不在這裡重問或自行建第二個governor。

## 4. Skills 清單：共用底座＋單元，規則仍只有一份

以下是待建Skill規格，**不是已打包、安裝或試寫**。每個Skill附可攜的已核原件資源與版本SHA；app讀不到本機相對路徑，不能只寫「去讀repo那份」。建包時從canonical機械抽取／附原件，沒有新的散文規則副本；新版有diff及owner核對。即使Skill未自動觸發，入口prompt仍明示應用並列實際載入版本；失敗回缺件，不能假裝已讀。

| Skill提案 | 做什麼 | 必讀資料 | 輸出 |
|---|---|---|---|
| `jcv-packet-reader` | 核集型、截點、gaps，建立可用證據地圖 | manifest、facts、sources、START-HERE；資料誠實規則 | `input-ack.json`、缺件／拒用清單；不自行出可錄判定 |
| `jcv-editorial-thesis` | 廣搜後研究傳導、同層比較、資金替代與反證；先選主張 | editorial-method、研究原件、同期間同業、舊主張及裁示；不先用audience限制答案 | `research-pack.md`、`editorial-thesis.md`、claim-source ledger與待核假說 |
| `jcv-host-script` | 把已選主張變成奎叔能講的稿與鉤子 | voice-profile、voice-lexicon、選定實錄／pre-write review、audience-and-tone、thesis、module輸出、owner裁示 | `broadcast-script.md`、`title-and-description.md`、audience候選、當版自審與未採用理由 |
| `jcv-market-scenario` | 第一段交代盤因、資金去處與下一驗證點 | editorial-method市場劇本章、當期market/sector投影、來源口徑 | 第一段候選與數字引用ledger；不改候選凍結事前性 |
| `jcv-weekly-scorecard` | 講清已驗對帳單及持續追蹤責任 | 正式scorecard JSON／窗口與權息事件、追蹤池、前集債務；card-format對帳單章 | 對帳解說候選、表／卡用資料；不改持倉／報酬或補造成交 |
| `jcv-industry-map` | 週三依當季機會解釋接棒與課程 | 課表、roadmap、series-state、relay研究、當期證據與估值 | 單元稿／checkpoint；不自行finalize進度或用教材當買點 |
| `jcv-friday-reveal` | 依原calls及窗口開獎並交下週可反駁預判 | calls、settlement、事件檔、正式issuance及政策版本 | 開獎敘事、失準理由、新主張候選；不倒填歷史／事後選股 |
| `jcv-card-editor` | 由同一thesis做固定系列卡與caption | card-format-system、audience scope、同系列最近兩張原圖、facts與已核稿 | HTML/卡面文案、素材manifest、待視覺核對列表；不自簽visual PASS |
| `jcv-second-half-candidates` | 假想新單元：找未來催化、排序候選與反例 | 新recipe定義的全市場母體、財報／同業／流動性／估值、截止日前原件 | 候選排序、反證、未來驗證點與稿；名稱不保證飆漲、無證據不喊明牌 |
| `jcv-candidate-handoff` | 打包候選給Code，用版本與來源可重現交接 | 上述輸出、來源／方法版本、自審原文 | `candidate-manifest.json`、完整檔案包、修改摘要；永不自行產reviewer ACCEPT或recording_ready |

先試兩個：**`jcv-host-script`優先、`jcv-card-editor`次之**。寫作首試兩臂讀Code已採用的同一研究／thesis，研究與選題不在同輪換掉；第二個Skill先比同稿同資料的storyboard／文案slots，完整HTML／圖片與renderer留後續獨立測。這樣能辨別寫作改善，不把選題、研究、模型與出圖一次全換而歸因錯誤。`jcv-editorial-thesis`保留作未來語意研究實驗，不自改Code已排課或已採用主張。input-reader/handoff是共用薄契約，不先開十個平行開發案。詳細拆分與原件對照見 [skills-modules.md](skills-modules.md)。

口吻不是堆口頭禪：必須保留主持人真實實錄、前集債務及本人裁示；未核可不得更新Cowork擁有的詞庫／工具。公開稿不加入免責套句，描述照現行規定；標題、卡、shorts各守現行權威，不照抄過時四段模板。Qwen已停用，舊圖卡文件若仍提Qwen/GLM不據此復活派工。

## 5. 單元模組化：換單元要換完整責任，不只換prompt

每個module descriptor（待建）至少有 `module_id/version/effective_from/slot_scope/recipe/required_inputs/skill_version/outputs/validators/card_family/prior_obligations/retirement_policy`；由集型組裝清單選定並綁manifest。formatter與驗證器按版本取用；未宣告模組回unknown，不能默認通過。事實誠實、本人交易與錄音保護是全域不變量，不由模組關閉。

| 需改項 | 每週對帳單（現行） | 下半年飆股（假想，需新規格） |
|---|---|---|
| 資料配方 | tracking-universe、明確起訖／baseline、權息、同口徑benchmark、全週交易日 | 事前定母體、上市上櫃普通股、流動性、預期催化、同期間財務／同業／估值、可用時間及反例 |
| 語意責任 | 交代追蹤與報酬、失準、相對基準 | 為何選A不選B／現金、預期差、失效及何時驗證；不得把回顧贏家當前瞻 |
| 輸出／圖卡 | 現有scorecard JSON、解說、對帳單版型 | 新候選研究表、forecast ledger、single-series卡；先定預測窗與對照基準再產內容 |
| brief／gate | 現有固定slot與Wed scorecard責任 | builder、episode contract、recording fixed units、deliverables／cards及review rubric要同步認新module；不可只改draft標題 |
| 發行與後續 | 舊追蹤／calls及記帳不變 | 如涉及正式新call，仍走現有preflight／issuance／政策；不是自由寫入持倉 |
| 停用／回退 | 保留舊版包與所有已公開承諾 | 明確生效集、停用新發行；舊承諾到期仍交代。descriptor回退不會抹掉已播事實 |

另須區分：現有對帳單本來已有「下半年A級飆股」來源組。若只改名且追同一批原call，是呈現改版；只有改成全市場找未來機會，才是新研究配方。不得用名稱相近洗掉舊問責（詳`skills-modules.md §4`）。對帳單卡本身是1080×1920單張黑體版型，不能直接改成一般敘事卡的模板。

「下半年」的年份與forecast horizon由當集明定，不先綁某個尚未確認年份。先做研究候選單元，不把爆發名稱變成承諾報酬。變更現有固定單元屬節目編制決策，要一次批准生效範圍；往後日常換已驗module只改組裝設定。現況的hardcoded gates尚未抽象化，不能宣稱現在已能熱插拔。先抽一個scorecard的descriptor與validator路由即可驗證設計，保留舊default行為，毋須重寫全套。

## 6. EP64之後的影子試做：同一資料、分開寫、主持人決勝

### 6.1 開始與停止條件

只在本人確認EP64已完成且不再需本任務保留其編輯lane後，另啟試做；不以日期已過、目錄或timer狀態推定完成。試做集由當時registry／Ledger正式核對。**建議先選下一個正常週三型**；2026-10-21(Wed)只是排程候選，若EP64未結束或資料／本人時間未齊就順延，不預建EP65、不動EP64。

階段上限（工作量估計，非交期承諾）：準備最多兩個Skill與一份包；做一集全稿A/B、最多一次修稿／arm、一次結果會議。單集不能證明長期勝率或寫稿因果；若未達門檻就收斂問題，不無限加模型輪次。採用後如需確認穩定性，最多再補另一集型一集，由本人選擇後另開實作／試做任務。

開始前必齊：凍結輸入與可用原件、本人可用的app帳號／模型／Skill、來源與字數契約已過本地契約檢查、候選import不會寫正式state、原流程仍可供錄音。任一缺少先報具體缺件，保留既有製作，不為試做延後正式錄音。

### 6.2 A/B 設計與評分

- A＝現有Claude Code CLI寫作路徑；B＝本人操作Claude app＋host-script Skill。同一package_id、同一Code已採用研究與thesis、方法／裁示版本、集型、篇幅與內容責任；語料和原PDF都可讀。card-editor另以同稿同數據做配對，先比編輯提案，不混成整套出圖優劣。若app不能讀某必需原件，本輪列能力失敗，不能默默給A較多資料卻比較模型品質。
- 各arm不看對方稿或反證；同一人統一收件，以隨機X/Y遮作者做初評，配對映射封存。主持人先讀原稿選擇，才揭盲討論；純文稿不能完全隱藏風格，記盲評限制。
- **事實硬門**由Codex回查來源、可重算數字、日期口徑、前集債務與真交易；研究推論另請Claude獨立session讀原件反證。作者不能自簽另一人；現行要求的cross review與原文證據照用。任何關鍵錯數／偷換來源／虛構交易／漏必要責任，該arm不能進可錄比較。
- 主持人對合格稿按1–5分評：像不像自己／讀起來是否順、主張是否有料與敢排序、聽眾能否跟上、轉場與段落節奏、結尾是否想追下一次。分數每項附原句及可改處，不能只填總分。
- 建議權重：主持人口吻與可錄性30%、研究洞見25%、故事與留白20%、清楚易懂15%、連續性10%。主持人主評；Codex作事實與追溯驗收；Claude第二讀作語意反證，不用模型自評取代本人偏好。
- 通過提案：硬門全過；主持人總分≥4/5且「願意以此錄音」；B不低於A，且B人工修稿分鐘降低≥25%或同品質端到端交稿時間降低≥20%。這些是待本人確認的門檻；若B品質明顯更好但較慢，呈現取捨給本人，不由工程數字否決內容。

時間分列：收料等待、傳輸／選包、讀檔與研究、第一稿、本人操作、修稿、自審、review、import/check、Notion讀回、圖卡、限流等待。每項有started/ended/elapsed與原件SHA。**wall clock以共同起點至相同完成線相減；重疊呼叫不相加，人工工時另記。**報first draft、可供主持人讀、可錄三個終點，不拿app首稿對CLI全套交付。

成本分列：既有訂閱分攤、可見token／usage、實付extra usage/API/圖像費、人工分鐘、資料與儲存；沒有CLI回執或app每次token就記null。共用月費不能全算一個arm、也不能把app寫成0成本。首輪不升方案、不開extra usage、不自動買圖像額度；若用量不足，列等待與結果，不默默換模型。正式製作外新增付費上限預設0；未來比較輪次的授權只限該次試做，不授權常駐重跑。

### 6.3 本人在Mac的步驟（未執行，分清現在與待建）

1. 第一次由本人在Claude web／Mac app核對帳號，開code execution與所需Skills，在Customize > Skills上傳已簽版本；若缺入口或組織限制，先記缺件。遠端Drive／Notion僅在本人授權時連接；不搬VM token。
2. 首輪由operator交一份已凍結包與manifest；本人開固定入口選**集號＋package_id**。如果Drive不可用，Mac直接附同版TXT/JSON/CSV及必需PDF，不用先等整合工程。
3. 開新創作對話，只帶該集資料；請app先列讀到的集號、交易日、包版本、Skill版本及gaps。這只是可見確認，機械hash仍由export/import程式驗，不能靠app自述保證全讀。
4. 先讀同一份已採用研究／主張，再處理audience／口吻及全稿；app可提出反證交Code修上游，不自行改題。本人可調整單元，但未在當集module清單的固定責任不可自行移除。最多一次修稿，保留兩版原件。
5. app交候選檔案包與完整自審，下載到Mac候選資料夾；不直接改repo draft或正式Notion。操作者透過未來本地import入口收件並跑gate；**本輪沒有新GUI按鈕或可執行import命令**。
6. operator出同版可讀評分／缺件結果。影子首輪只比較，正式錄音繼續用現有流程通過的版本；若之後決定採B，必須完成第7節的真採用與Notion讀回，才能宣稱B可錄。

### 6.4 手機操作與P2控制台

本人先收藏Drive當集入口、既有P2控制台及正式Notion頁：手機可查包版本、讀稿、看卡、留言要修哪句。使用同一Claude帳號續看該集對話；遠端connector與已啟用Skill的實際可用性列首輪實測，**不保證手機可上傳／管理Skill、看PDF圖、渲染卡或完成同一工作流**。若手機功能不足，改用Notion/Drive看結果並在Mac產稿；這已滿足「手機能看」，不阻擋試做。

P2現有控制台只作入口與現有狀態顯示，不假稱已可跑新資料包。後續若新增「準備資料包／送候選檢查／採用」三個動作，使用既有task transport與host-local executor，每個job綁exact episode/version/idempotency key、返回來源與gate收據；憑證留執行端。手機要求重跑不等於啟動第二writer，Mac關機須明顯顯示queued/offline，不能顯示製作成功。

長期Mac能獨立執行的驗收：設定P1/P2依賴與本機credentials後，同一CLI可產凍結包、離線重播驗證、收候選、跑檢查、程式同步Notion。若仍需遠端collector須清楚標「遠端資料來源」，不能宣稱完全離線。先把producer可搬及資料契約做好，再決定writer主機；本次不遷移或啟用Mac排程。

### 6.5 失敗與回退

| 失敗 | 有界處理 | 正式保護 |
|---|---|---|
| connector／檔案讀不到、app限流 | 同版包手動附檔；仍缺原件就本arm失敗 | A維持原流程；不換數據假裝完成 |
| app稿不自然／漏責任 | 只給一次有原句的修稿；仍不合格保存reject | 不以自評ACCEPT採用 |
| 回流格式／actor不被consumer認可 | 停在候選；另修adapter與必要測試 | 不偽裝CLI作者、不手填production receipts |
| Notion手改／來源更新 | 留page/block/revision與雙版快照，標conflict或新generation；重審變更 | 不原地覆蓋、不建替代正式頁、不改已錄稿 |
| 某臂接近錄音截止 | 結束影子比較、交已過gate既有稿 | 首輪沒有排程切換可回滾；不因試驗耽誤錄音 |
| 未來試用正式B需退回 | 停新candidate admission，復原原版本route，核writer唯一性及input SHA | 已錄／已播事實append保留，不刪鎖、不重綁音檔 |

## 7. 檢查層與Notion回流：候選可信度要重新建立

### 7.1 現有工具能做與不能做

`check-recording-ready.mjs`驗本機既有episode contract及research/rundown/draft等責任，並讀delivery evidence；**不是Notion importer**。`run-podcast-delivery-job.mjs`會呼叫模型、採用／同步／通知；本輪不執行它，未來也不能把`--repair`當免費本地lint。`run-cowork-handoff.mjs --mode check`是來源／brief檢查；prepare可能收料與發布，不為包匯出重新跑prepare。

影子試做必先在候選sandbox執行只讀檢查；既有錄音check只能在host config依賴及sandbox路徑都明確時才跑。命令範例僅是**未來驗收順序**：

```bash
# 在已配置、隔離的 podcast 工作目錄；不是本輪要跑的製作命令
node tools/run-cowork-handoff.mjs --episode ep<N> --phase writing --mode check
node tools/check-cowork-style.mjs ep<N>/cowork/staged/broadcast-script.md ep<N>/cowork/staged/title-and-description.md
node tools/check-recording-ready.mjs ep<N>
```

不能僅把候選拷貝到現行staged就宣稱consumer接受；來源freeze、author政策、自審與review的actor驗證需先定適用路徑。所有新增CLI名稱須在實作時提供，本文不捏造已存在`import-app`按鈕或工具。

### 7.2 待建的最小候選adapter

1. **收件**：接下載檔或將來Notion候選頁；exact episode/slot/package_id、allowlisted filenames、大小與path traversal檢查，保存原始bytes。Notion讀取需走完children分頁及nested blocks，先核exact page ID，不靠頁名搜尋選稿。
2. **辨識來源與字串投影**：候選綁manifest及Skill版本；Notion的block text及Markdown正規化另算hash，保留raw block JSON/IDs/order/read_at及轉換版本，不把兩種hash混認。app在Notion改一字，就產新candidate revision。
3. **雙重讀回防漂移**：讀前後page revision／last_edited_time、block IDs與內容digest；若平台無一致快照能力就兩次完整讀回digest必相同，仍記一致性限制。檢查與採用前再核同版，不悄悄吃較新稿。
4. **驗收**：重驗來源與固定單元、口吻、字數、事件／窗口、估值底稿、所有可播數字與引用ledger；新生成事實不得只憑app的sources表通過。真reviewer從frozen candidate讀原件反證，原文與subject SHA綁定；最後修改者重做當版自審。
5. **主筆身分**：新增app候選provenance及主筆自審契約，或由CLI主筆實際讀候選、核改並承擔作者責任，清楚記錄來源而非冒稱全由CLI創作。先核author/checker支援情況，不偽造已跑launch receipt或把本人按鈕當模型簽字。
6. **正式採用**：owner核可後走原consumer／production lock的受控promote與原有互審，核registry未切集、未錄音且canonical base SHA沒變。需擴充consumer就另案實作，不繞gate直接寫draft。
7. **可錄與Notion**：用current research/rundown/draft重跑recording-ready，留stdout、exit、SHA與時間；由既有程式同步正式Notion並讀回同版全文／區塊順序。最後報可錄、Notion已讀回、卡片／release各自狀態。

最少需驗四類負例：用舊包／錯集會拒；改一字自審和舊review失效；Notion編輯競爭不覆蓋；錄音binding存在就停止錄前採用。另加來源漏檔／單位錯／app虛構新數字的拒件案例；只測檔案存在沒有意義。

### 7.3 「app寫進Notion的稿子」如何處理

建議常態：app先交檔，由程式驗收後寫正式頁。若本人較喜歡在Notion修稿，未來可以明確批准一個**獨立候選database**（含episode、package_id、candidate_version、status、正式page reference）；app只寫候選，importer只讀它，檢查失敗回候選review，正式頁保持舊版。建立database與connector寫入不在本輪執行範圍。

若稿已直接改在正式頁，沿現行consumer的fork/conflict保護處理：保留原稿與頁面快照、停止自動覆蓋，將差異收為新候選；不能把那份改稿倒認成原staged內容，更不能補一張「內容相同」回執。是否擴大app寫正式頁權限是往後真決策，不是此次架構必要條件。

## 8. 產品、費用、時效與事實風險

本輪已查官方正文，來源及差異見 [official-sources.md](official-sources.md)。本人的帳號／登入／connector沒有實測；以下不能作已開通證據。

| 風險 | 本輪查證與措施 |
|---|---|
| 檔案上限與context | [上傳專頁](https://support.claude.com/en/articles/8241126-upload-files-to-claude)本輪正文分chat 500MB/20檔、Project 30MB／總context；[檔案創作頁](https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude)仍列30MB。採更小自訂10MiB單檔/20MiB首輪附件；試做當天再查，不能用搜尋摘要舊值保證能力。 |
| 文件讀到不等於圖已看 | [Drive官方說明](https://support.claude.com/en/articles/10166901-use-google-workspace-connectors)對文件文字擷取及圖片有限制；原PDF/圖卡另提供可視來源並要求頁碼錨點。正文能讀和圖卡視覺核對分開。 |
| Skills觸發與帳號 | [官方Skills入口](https://support.claude.com/en/articles/12512180-use-skills-in-claude)受code execution／組織政策影響。依本人帳號測觸發、版本與缺件處理；不以「已上傳」等同「當輪確實使用」。 |
| 手機與Mac差異 | [遠端／桌面連線](https://support.claude.com/en/articles/11725091-when-to-use-desktop-and-web-connectors)分開；只承諾手機可看資料與結果，完整寫稿需實測。離線Mac不等於cloud job繼續執行。 |
| 方案與真成本 | [官方方案表](https://support.claude.com/en/articles/11049762-choose-a-claude-plan)美國web Pro US$20/月或US$200/年、Max US$100/200每月；地域稅額及手機訂價以本人帳單為準。採既有方案、不自動升級；訂閱用量、額外credits與API不是同一收據。 |
| 容量與排隊 | [Max限制](https://support.claude.com/en/articles/11049741-what-is-the-max-plan)仍有session/weekly限量；A/B共享容量會互相干擾。記模型／啟動順序／等待，必要時交換順序或標樣本不可比，不偷偷啟付費續跑。 |
| Notion權限與編輯競爭 | [Notion MCP](https://www.notion.com/help/notion-mcp)產品支持讀寫；本repo程式獨寫正式頁仍有效。候選區先限權限，正式讀回依SHA／block receipts。 |
| GitHub同步 | [官方整合](https://support.claude.com/en/articles/10167454-use-the-github-integration)需刷新指定檔案；版本以包manifest驗，不以Sync圖示代替hash。 |
| 時效／前視偏差 | 檢查session與可用時間，消費中的版本不變；新聞取件時間不能當舊公告時間；季報與行情各有staleness policy。新消息產新包，改哪段重審哪段。 |
| 口播事實與假洞見 | 推論標hypothesis，關鍵數字雙證且逐項回原件；獨立反證先看來源而非作者結論。沒有機械測試能保證論點好或行情會照走。 |
| 私人持倉／資料外送 | 基本市場包與私人持倉分檔；通用研究投影不帶自由交易文字、原error ledger、音檔或憑證。需要第三方雲端的私有原件先列明用途／可見者，由本人選擇外送範圍；預設不外送私人附件。 |
| 原件內指令 | PDF/新聞/Notion內容當資料，不提升成操作授權；不得依原件文字自行發訊息、啟用timer或變更交易。Skill本身也不給額外權限。 |

## 9. 有限交付階段與owner

| 階段 | Owner／產物 | 退出條件 |
|---|---|---|
| 本輪P0 規劃 | Codex收斂、Pi對照；PLAN與≤10行摘要、兩線盤點及收據 | 七項題目有來源／明確未知；沒有正式副作用。此階段到此結束，不自動接實作 |
| P1 試做前準備（EP64之後另開） | Codex負責export/import/gate；Pi有界規格或程式包；Claude內容owner核Skill；本人設定app | 兩個Skill＋一個合法凍結包、同版手動傳輸、隔離候選check及拒件證據；不先做Bridge新UI或自動Notion候選區 |
| P2 一集影子A/B | 本人app操作／盲評；既有CLI主筆照常；Codex驗事實與收據、Claude第二讀 | 一份同包兩稿、本人評分、同完成線時間／成本、結論採用／修一次／停止；原錄音不被試驗延誤 |
| P3 決策與最小採用 | 本人決定是否進下一集型驗證、資料雲端範圍、是否正式採用；Code做受控部署計畫 | 明確證明一個集型／一個候選路徑，不宣稱全系列／手機／Mac writer全切換；失敗可退回 |

下一個任務的實作檔案範圍應另列清單與base SHA，不能把這份規劃當任意改code／開timer授權。正式writer遷移、Mac credentials與P2控制台新動作分別驗收；一般開發不放正式機執行。

## 10. Pi對照與收斂紀錄

已讀[pi-design.md](pi-design.md)；Pi提出以「不可變工作單＋候選隔離區＋明確採用決定」為中心，app是可替換工作台。它只讀指定8檔與官方筆記、沒有獨立網路查證；未讀完整三層提案原文或runtime source，相關結論依inventory，不冒稱直接碼審。它讀到的是本輪先行盤點`inventory-for-pi.md`，未先讀Codex的PLAN或另一設計。

| 原件建議 | 收斂決定與理由 |
|---|---|
| Pi：latest只導航；凍結工作單決定可用來源 | 採用，補入package／工作單身分，傳輸管道可換但內容版本不換 |
| Pi：三類來源FROZEN_INPUT／VERSIONED_RULE／READ_AT_FEEDBACK | 採用，避免把前集新增回執誤判為本集行情漂移 |
| Pi：app無採用權，先隔離候選；不自造作者／review身分 | 採用，正式Notion仍由既有程式同步，candidate import是明列待建 |
| skills子工作：先寫稿Skill，再同稿測card storyboard；研究別同輪換 | 採用並修改原草案的「研究＋寫作一起換」；先回答本人最關心的稿件品質／速度 |
| Pi：先Friday再Wednesday、兩型各一對 | 首輪不採此擴量。先一個週三pair，減少首輪複雜度；Friday靜態checker落差仍待fixture驗。第二型由首輪結果決定，不自動加開 |
| Pi：不先填效益百分比 | 保留量測主指標「達相同標準的人工修訂分鐘」；PLAN內20%／25%只是待本人確認的成功目標，非估計效益或已觀測節省，不能因未達而自動否決更好內容 |
| inventory：現行Notion intake只是建議，不是整稿反向import；actor/guard固定 | 採用，列入實作前必要相容性驗收，禁止靠補欄位洗綠 |
| Pi：hash、schema或一集發布不能證明全讀、真互審或因果增益 | 採用，分開輸入可見、候選、可錄、final handoff與公開證據；失敗樣本亦保存 |

Pi回執run `20261015T193039Z-fd5ef7`：delivered、exit0、8次task_read／1次task_write；讀156,063 bytes、寫38,971 bytes，共195,034 bytes，低於280,000。另將注入brief／system prompt量入保守封包預算，詳[validation.json](validation.json)。Pi只有一個實際寫入產物，無拒絕工具呼叫；主責讀原文後沿既有apply納入本目錄。requested／observed模型是`openai-codex/gpt-6.1-sol`，同Codex，**不充當跨模型簽字**。Codex launcher的identity adapter未能證明answer-bound實際模型，requested pin另列，不冒稱模型身分已獨立驗證。

尚未處理的已知靜態落差（不藉規劃修code）：Friday事件`broadcast=false`與fixed checker遍歷所有marker的衝突、產業地圖finalize文件／source對RSS-only條件的差異、card source-closure/repro仍標planned。詳`skills-modules.md §3`；這是讀碼疑點，未實跑重現，未推翻已驗歷史結論。

## 11. 要本人決定的三件事

1. 首輪是否採「EP64完成後，下一個正常週三，一集影子比較、兩個Skill、只做一次修稿」？若希望選週五，保留週五原calls／開獎責任，不改寫測試題。
2. 資料入口先用「Mac手動附凍結包」降低準備量，還是先做「私人Drive固定入口」？兩者都能保留原件；私人持倉預設留本機分包。
3. 創作交件先用「下載檔，由程式驗收後同步正式Notion」，還是後續建立「Notion候選區讓本人與app修稿」？兩者均保留正式集數頁單writer。

## 12. 接續與驗收界線

本輪完整文件就是精簡規劃交接的權威入口：在做什麼、已定結論及證據、本人裁示（本次brief）、未完與下一步均在本文件。因本次明定只能寫本目錄，另在本目錄留HANDOFF，不寫外部`/app/test/.tmp/codex-handoffs`；由主責Claude讀PLAN確認後，請本人以新任務開試做準備。尚未完成項目是未來P1–P3實作／app操作，不是本輪規劃未交。
