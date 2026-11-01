# G9：R24–R26 App 證據補查（2026-11-02）

結論：R24 交出可核的歷史 V3 全文工具回覆與本次五頁登入阻擋收據；目前完整服務本文／登入 viewer 仍未驗。R25 已將初始27份 answers 與現行能力表讀原 bytes 建索引，並補同步殼安裝副本0.8.0的開發端answers收據；三稿同輪、Notion保留區與App-side安裝自報仍缺原件。R26 未取得 A 區全文，能力單已交並收到 App 的 NOT_FOUND／跨 Project UNREADABLE 回單；A 差異核對維持未完成。

本票是文件交付，不能代原生頁、App 安裝、自然製稿、手機、Notion 或正式環境驗收。

## 範圍與既有對應物

- 依 PR [#84](https://github.com/qw2811569/jcv-podcast/pull/84) 的 R24–R26 與 `.tmp/lanes-20261102/common.md`。雖舊表 R25／R26 標 G8，本次明確 brief 指派 G9，本票只承接這三項。
- 基底 `release/p3-drive-flow-v3@9e78380049d2d0d3a46f5a05f774d016362c3717`；開發機 metadata 回 `jcv-code-dev`，physical cwd 是 P3，共用 revision121／state SHA 檢查 PASS。
- R24 沿原 Artifact URL、既有 Moli／Browser Bridge 與原冷封存，不新開模型、頁面或登入權限。R25 沿 dev-channel 的 answers／能力表。R26 沿原來源缺口及 requests 能力單，不另寫工具。
- codebase-memory 的 tools 索引 generation 為 `2026-10-30T22:35:53Z`；找到 `lib/drive-native-adapter.py::NativeDrive`、`receive-drive-drafts.py::ReadonlyDrive`。coverage 對新 mirror／dev-channel 檔顯示 missing，已直接讀指定 release Git 物件的 adapter、mirror、資料測試及 twse-fetch README；沒有把舊索引當今日完整性證明。本票讀寫 Drive 使用現有 connector。
- 目前交付看板的其他承諾由原 owner 接續；本票不改主看板或舊負件。

所有本次證據在 [g9-app-evidence-20261102/](g9-app-evidence-20261102/)。初始28份Drive原件後另加R26 App負件與R25同步收據，共30份，補件不回填初始查閱範圍。Drive 原檔索引含 ID、parent、bytes、完整 SHA256、原始 URL 及快照路徑，見 [drive-originals.json](g9-app-evidence-20261102/drive-originals.json)。這是具體讀取範圍，並非對全部 Drive／所有 Project 的存在性判決。

## R24：原生頁可讀範圍與受阻收據

### 目前唯讀結果

Moli 1.1.19 對五個既有 URL 都完成 exit0，但本文只有 `Sign in to view this page`。Markdown 模式沒有保存 HTTP status，不把它猜成 200。每頁各 151 bytes 的登入輸出、完成檔案時間與 SHA 留在 [current-viewer/receipt.json](g9-app-evidence-20261102/current-viewer/receipt.json)。

| 原頁 | 已有歷史原件 | 本次結果 |
| --- | --- | --- |
| [架構 V4](https://claude.ai/artifact/PXXQAqya2rNsS2xRrchb3N) | [delivery](g9-app-evidence-20261102/historical/architecture-depth-framing-20261029-delivery.json)：version `1793211450-ec90`，publish／version readback HTTP200；`fullStoredBodyVerified=false`、`signedInViewerVerified=false` | [登入頁](g9-app-evidence-20261102/current-viewer/architecture-moli.md)，無全文 |
| [素材首批 V1](https://claude.ai/artifact/FC5jm6w753naEP1tGb1Kj7) | [原回執](g9-app-evidence-20261102/historical/root-first-pilot-review-delivery.json)：version `1793122269-2c0f`，head 的12素材 exact；完整回讀截斷、`native_full_body_readback=NOT_PROVEN` | [登入頁](g9-app-evidence-20261102/current-viewer/pilot-moli.md)，無全文 |
| [比較／進度頁](https://claude.ai/artifact/SxZVR93FDkuZqocVgScT8G) | [V3回執](g9-app-evidence-20261102/historical/root-native-v3-readback.json)與下列全文工具回覆；V4 `1793185270-b06d` 的全文待驗沿既有看板保留 | [登入頁](g9-app-evidence-20261102/current-viewer/progress-moli.md)，未核目前版本或 V4 全文 |
| [Claude獨立架構報告](https://claude.ai/artifact/2bBXmAfMJMn9ZovXDEychN) | [delivery](g9-app-evidence-20261102/historical/claude-same-skill-architecture-20261028-delivery.json)：version `1793199822-c3b1`，publish／version200，全文／viewer皆false | [登入頁](g9-app-evidence-20261102/current-viewer/independent-moli.md)，無全文 |
| [架構診斷報告](https://claude.ai/artifact/WuirKwWJoqia4zNmHDhHNo) | [delivery](g9-app-evidence-20261102/historical/native-architecture-review-20261028-delivery.json)：version `1793197061-f897`，publish／version200，全文／viewer皆false | [登入頁](g9-app-evidence-20261102/current-viewer/diagnosis-moli.md)，無全文 |

[opencli doctor 原輸出](g9-app-evidence-20261102/current-viewer/opencli-doctor.txt)顯示 daemon 運行、extension not connected、connectivity failed。即使命令 exit0，也沒有可用的已登入 Browser Bridge。沒有重啟 daemon、安裝 extension、搬憑證或消耗舊模型／Artifact 額度。

### 可交出的歷史全文

比較頁 V3 的 [服務全文工具回覆](g9-app-evidence-20261102/historical/claude-native-v3-live-read.html)已從原冷封存逐檔核 SHA 取回。檔案 34,368 bytes／SHA256 `f4f02fb564996a5f64eb2e27e4f848eb0d40f2b873204e851394939219d3ed9e`，含原工具前綴與服務包裝。原回執記錄 V3 source 為33,346 bytes／SHA256 `6e150d5c88310c709362a49070c2bac2faea360ae9a60b002aa18b6ca45660b8`；兩者不是同一檔案，不混比。這是歷史版本服務回覆，不是本次取得的當前版本，也不是作者 HTML 冒充服務讀回。

原 `native-readback-continuation-20261028/report.md` 已冷退休，本票取回 [原報告](g9-app-evidence-20261102/historical/report.md)，其當時的模型拒件與剩餘額度未改。[archive-selected-readback.json](g9-app-evidence-20261102/archive-selected-readback.json)列7份取回原件的原路徑、bytes、SHA，全部與原 inventory 相等。封存來源為 private [Release](https://github.com/qw2811569/jcv-podcast/releases/tag/p3-archive-main-untracked-20261029) 的 asset `689643898`；本次串流只存指定7檔，未還原整棵歷史樹。

R24 文件補查完成；完整服務本文與登入 viewer 驗收仍 **BLOCKED_LOGIN_AND_BRIDGE_UNAVAILABLE**。下一步由既有原生頁／viewer owner 沿受支援已登入入口取完整本文，綁頁 ID／version 後才比對。頁面更新與原剩餘操作另由原 owner 判定，本票不動。

## R25：App 交件、Notion 與 Skill 分帳索引

本節結論只引用 dev-channel answers 與 [app-capabilities.md 原bytes](g9-app-evidence-20261102/drive/app-capabilities.md)，不引用本機安裝包、method manifest 或工程CI推定 App 成功。能力表為 v14，明記最後實測 `2026-11-02(Mon) 03:15 Asia/Taipei`、排程 session。完整原文保留原日期格式。

列 answers 得27份，低於100上限且回應無分頁／incomplete flag；27份全文與 raw bytes 全部讀回。這只覆蓋此時可列的直接子檔，不能證明其他目錄或 Project 沒有原件。

| 待證事項 | 原件實際說了什麼 | 本票判定與下一步 |
| --- | --- | --- |
| 三稿是否同一輪（T14／T27／T36） | [writer-led-reply](g9-app-evidence-20261102/drive-answers/ANS-20261101-writer-led-reply.md)說收件只收三稿，這是開發端回覆；[App reply-check](g9-app-evidence-20261102/drive-answers/ANS-20261101-writer-led-reply-app-check.md)明說「這次沒有可以實測的項目」 | **UNKNOWN_IN_THIS_SOURCE_SET**。未見同 EP/r 三稿、各原檔 ID／parent／bytes／SHA 及 producer→receive→Notion 同r鏈。由原 App／收稿 owner 收既有真交件回單，本票不重做設定或新造一輪 |
| Notion 保留區（T28–T32） | 能力表第四／五節明記可改 Notion、App唯一writer；App reply-check 明記這輪沒改 Notion | **UNKNOWN_IN_THIS_SOURCE_SET**。權能與分工不證頁尾／本人內容保全；仍缺同page前後完整 blocks、managed界線、type／order、>100 blocks cursor全鏈、替換與衝突／未知結果處理的原件。由原 App writer 沿既有頁讀回，不授權 VM 寫入 |
| 真正裝入的 Skill 版本（T14） | [開發端同步讀回answers收據](g9-app-evidence-20261102/drive-answers/ANS-20261102-g9-skill-sync-readback.md)：`jcv-podcast-desktop-writer/SKILL.md`原文版本0.8.0、1,242 bytes、SHA256 `17f37a2cfabf4699874b8553844f28d1848b83bcaa045f34268584a8a8400351`；收據明示由G9 Codex讀回開發機synced copy，非App回覆 | **synced installed=0.8.0**，來源為Claude Code同步副本的開發端answers收據。**App-side安裝self-report仍未見**，也不證任意排程session實際載入版本。殼會另讀method，不由method0.8.4或工具版本推定殼版本 |

審查補件：[同步讀回收據的Drive原檔](https://drive.google.com/file/d/1NRZ48Hb3k5_KVyPSgppvpSuduEMWg7Id/view)是本票新增的開發端Markdown證據文件，放在已明列的answers位置；不是把它改稱舊App回單。原bytes1,413／SHA256 `5c9620cf9a5a05aaf3a8871f7c613969a71f4c3114419788ddf85959d2c74f0b`，parent／MIME與本機文件核回一致，已寫WAKE_APP並明示不需安裝。R25在此仍只引用answers內明示的實讀結果，不從同步推定App自報或session實際載入。

### 已可承認的工具／回單範圍

| 回單原件 | 可以承認 | 不能由它承認 |
| --- | --- | --- |
| [tools-trial](g9-app-evidence-20261102/drive-answers/ANS-20261101-tools-trial.md) | App 執行既有 hello 工具的實測結果 | Skill 安裝、三稿或 Notion |
| [twse-fetch r3 App核回](g9-app-evidence-20261102/drive-answers/ANS-20261101-twse-fetch-r3-app-check.md) | v1.0.2原檔核對與Python實測、壞meta拒絕；受當輪資料可用性限制 | 每次官方網路必成功、A區已比完、實際Skill安裝 |
| [mirror-installed 開發回單](g9-app-evidence-20261102/drive-answers/ANS-20261101-blocked-data-mirror-installed.md)／[App核回](g9-app-evidence-20261102/drive-answers/ANS-20261101-blocked-data-mirror-installed-app-check.md) | 開發端宣告timer已裝；App核既有鏡像及未重傳歷史批次 | 自然首跑、法說2小時到達、手機或App Skill安裝 |
| [G6首輪核回](g9-app-evidence-20261102/drive-answers/ANS-20261102-g6-weekly-tools-app-check.md)／[r2核回](g9-app-evidence-20261102/drive-answers/ANS-20261102-g6-weekly-tools-r2-app-check.md) | v1.1.0／v1.1.1從鏡像重算、版本間比對及壞資料null路徑；MI_INDEX鏡像可讀 | App回單當時仍寫新週榜timer未安裝，不能用它代今日自然更新；不代正式或公開數字雙證 |
| [card-kit App核回](g9-app-evidence-20261102/drive-answers/ANS-20261101-card-kit-app-check.md) | 原文的模板出圖與缺字型限制 | 單集真圖包完整交件、Notion保全或手機可讀 |
| [vm-fire-test r2](g9-app-evidence-20261102/drive-answers/ANS-20261101-vm-fire-test-app-check-r2.md) | App實測叫醒及附文晚到的原結果 | 本人手機到達、採用、稿件或Skill安裝 |

以上維持「回單作者明示的測試結果」，未在本票重跑工具／行情或重驗其內數字。工程交付與 W07 下一個真製作／通知事件分帳。舊 `app-obligations.md` 各 native 缺口沒有被改綠。

## R26：A 區來源缺口與工具對照

### 查過的範圍

| 查法 | 結果與限制 |
| --- | --- |
| dev-channel 根、27份 answers、6份既有 requests | 未見 A 原文；可見工具回覆、mirror及其他能力單。requests 中無既有 A 能力單，故本票新建一張 |
| Drive全文搜尋「盤後分析教訓庫」 | 回11個候選，標題未見A原件；有EP68交代、twse-fetch README等引用候選。搜尋命中不代表已取得A全文 |
| Drive具名查詢 `name contains '教訓' or name contains 'lesson'` | 回1個無關 `lesson1.htm`，沒有目標 |
| Drive具名查詢 `name contains '盤後分析' or name contains '教訓庫'` | 空結果。兩次具名查詢無next_page_token；結論限可存取Drive，不擴及App目前／其他Project |
| P3具名文件與既有Codex-70／72記錄、指定release twse-fetch README | 找到要求沿用A的引用及既有SOURCE_GAP，未取得原文；不以替代SOP宣稱已找回 |

能力表第四節只實測「目前所在的 Project 可讀寫，讀不到其他 Project」。因此不能推論 Project 裡一定有A，也不能從Drive空搜尋推論不存在。精確缺項是：**A原件ID／位置、全文、原件明示版本／更新日期**。

### 能先列的工具側，與尚不能做的差異判定

基準是指定 release 的 [twse-fetch v1.0.2 README](https://github.com/qw2811569/jcv-podcast/blob/9e78380049d2d0d3a46f5a05f774d016362c3717/podcast/app-tools/twse-fetch/README-v1.0.2.md)；新版範圍只依 R25 所列App v1.1.1回單。本票沒有另抓行情。

| 對照項 | 已有工具側原件 | A側／差異結論 |
| --- | --- | --- |
| 端點與日期 | v1.0.2列MI_INDEX、BFI82U、T86、STOCK_DAY、期交所POST、櫃買最新日；完整年份／星期、日期不符null | **A_DIFF_NOT_VERIFIED**，無A條目可逐一比對 |
| 節流與錯誤 | README列序列請求、有限重試、WAF／robots不繞過、非法／缺值null | **A_DIFF_NOT_VERIFIED**，不能宣稱A所有坑均已覆蓋 |
| 法人金額與母體 | v1.0.2明列股數×收盤價粗估、四碼上市可配對母體與missing；App v1.1.1回單另列週四榜及排除欄位 | **A_DIFF_NOT_VERIFIED**，不拿工具口徑推定A口徑 |
| 鏡像與新版本 | v1.0.2壞meta拒絕；v1.1.1 App核回包含meta檔名SHA、缺raw、壞SHA及完整週比對 | **A_DIFF_NOT_VERIFIED**；工具實測不證已讀A |

### 能力單與接續

已放 [REQ-20261102-g9-lessons-a.md](REQ-20261102-g9-lessons-a.md) 到指定 dev-channel requests，Drive [原檔](https://drive.google.com/file/d/1lmTiRli1pwACarpg3FIf_xzpWqT9CcZP/view)，ID `1lmTiRli1pwACarpg3FIf_xzpWqT9CcZP`。原bytes1,978／SHA256 `fb414b60f1ac948a1e437ef7571727a32d94ed1b454a6d71c73835bfa113c1a8`，parent `1f4_uTk_gYNY7wRDLpeKOKCG9BgAMNr4t` 核回一致；已在協調檔寫 `codex:p3-g9-app-evidence WAKE_APP`，由原Claude沿既有機制叫醒。這不是已叫醒成功或App已處理的證明。

已收到 [ANS-20261102-g9-lessons-a.md 原bytes](g9-app-evidence-20261102/drive-answers/ANS-20261102-g9-lessons-a.md)（Drive ID `1tvErxiT2hGYIQ64caXrfE_u1oqel4t8k`）。App 明示這次為排程 session：目前韭菜之聲 Project 的 `project_info` 只有一份開發回報，`project_search` 與記憶只找到引用，沒有 A 原文，因此回 **NOT_FOUND**；其他 Project 無工具可列／可讀，回 **UNREADABLE**。App 另查 Drive、method 與 market-narrative，亦未交 A 全文。這是 App 自報的具體查閱範圍，本票只核回單原 bytes，未獨立進 App Project。回單推測 A「最可能」在另一 Project，不採為確定位置。

回單標查閱窗 `2026-11-02(Mon) 03:29～03:35 +0800`；provider 的 created／modified time 是 `2026-11-02(Mon) 03:31:00.736 +0800`，早於文內結束時間。兩種時間原樣分帳，不以回單文字補造平台時間。完整原文及 SHA 併入 Drive 索引；此為初始27份 answers 之後的具名補件，不回填原搜尋快照。

未要求本人補確認，未重做設定。下一步由原 Claude／盤後分析資料來源 owner 沿能讀原 Project 的既有入口提供 A 全文、位置與版本到既有交換區；本票不要求目前讀不到其他 Project 的 App 再查同一問題。取得全文後才續作「A條目→精確工具版本→差異／未覆蓋」表；在此之前維持 SOURCE_GAP／A_DIFF_NOT_VERIFIED，不新增工具功能。

## 本票驗證與交付界線

- 初始28份Drive原檔（27 answers＋能力表）及後續具名回單均驗decoded bytes等於回傳size，parent與MIME符合既有來源，逐檔SHA寫入索引；每份補件保留自身讀取範圍。
- 7份冷封存原件與原inventory的size／SHA全部相同；只取指定檔，不建整集或整工作樹副本。
- 5頁登入阻擋與Browser Bridge失敗原輸出保留；無新模型、無Notion寫入、無頁面改版、無正式操作。Drive寫入為本票已明列位置的兩份Markdown文件：requests的R26能力單，以及依審查補交answers的R25開發端同步讀回收據；均未改寫舊原件。
- 文件連結、SHA／bytes及差異範圍檢查完成後送draft PR；純 `docs/runbooks/**` 不在podcast-ci paths，不人為觸發CI，不把未觸發說成全綠。沒有行為改動，無需加產品測試。
- 收到本票啟動後原Claude exact head ACCEPT才用merge commit合release。文件不需安裝或正式部署，`prod_deploy_needed=no`。R24 viewer、R25三稿／Notion／App-side自報缺原件與R26 A全文來源各依上述owner續追，不隨docs合併變成已驗。
