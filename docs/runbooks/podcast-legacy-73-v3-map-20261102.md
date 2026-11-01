# R23：原73項、P0／H2與V3逐項對照

核對：2026-11-02(Mon) 03:37:42 +0800（Asia/Taipei）；release 固定為 `962237cde1241fa0ecbf9797c502176628bec8bc`。G10 只交文件，舊 PR 關單由原 Claude 決定。

原73項沒有新增關閉。9項歷史窄驗整列保留；3項由新路徑履行限定的傳輸／source契約，14項由新路徑承接但仍欠原件，21項舊路徑凍結，26項仍欠證據。分類是今天的責任映射，不改原帳狀態、不把9/73當完成率，也不以舊P0 REJECT一概阻擋已授權V3。

## 原件與狀態讀法

- **L0**：[保留Git物件的原73帳](https://github.com/qw2811569/jcv-podcast/blob/84ee22d780edcc1f1f0a15dc93d5d7c6d4645458/podcast/review/system-completion-2026-10-23/legacy-ledger-source.json)。本輪逐ID/title/status比對R2原 `legacy/bug-ledger-original.json`，73筆完全相同。
- **L1**：R2現存 `closeout-audit/matrix.json` 的逐ID/native gate映射；實際絕對路徑／bytes／SHA在[機械收據](podcast-old-pr-map-20261102.json)，不重建全歷史副本。
- **V0**：本表固定release的Git原碼。沿Skill0.8.0→三份帶版本method→DT1 packet／原件→單一app寫稿／Notion→outbox三md＋delivery.json→NativeDrive/discover/tick→receive-only候選／SHA／diagnostics；圖卡獨立cards/rN。送審前已接最新#90 merge，method0.8.6與圖卡README/card-data自動收件、render-received-cards source已合；正式部署／真EP68重出仍另驗。三稿與圖卡輪次分開，不因圖卡缺件擋稿。
- **V1**：Codex68 r5正式原生三稿dryrun與SHA核回摘要；只證已測傳輸，不是新自然slot或自動四檔producer。
- **V2**：Codex69 r2正式b31af620部署完成收據，同版CI成功；保存全套Node294/Python5既有負件，不用「新增0」冒全綠。
- **V3**：Codex60 r10 EP66入帳／EP68凍結原件；W05/W06後續EP70不預簽。
- **V4**：Codex70 r3模板23檔／開發feed重釘／timer完成收據，及[#84清單](https://github.com/qw2811569/jcv-podcast/pull/84) R01–R27／L6／W項。T86週四榜仍NOT_DONE_AUDITED，R14另接；G組新PR未merge的不當完成證據。
- **V5**：lane-6 `app-obligations.md` T14/T27–32/T36與現行method；它是舊缺件清單，真app回單由R25核，不以舊UNKNOWN否定後來新證。
- **C0/C1/C2**：共用CI_ACCEPTANCE、Codex10r2回退、Codex11診斷；本票核既有原件，未做新native。

「新路徑已履行」只簽本列寫出的窄範圍；「凍結」表示舊caller／架構不再要求重建，缺陷及原義務沒有被改綠。若復用舊路徑，先恢復它原本全部門。所有列的舊native gates／C包與原status完整列在機械收據。

## 73項逐條映射

| 原ID／問題 | 舊狀態 | V3分類與既有對應物 | 還缺什麼／下一owner | 證據 |
|---|---|---|---|---|
| 01 T86無資料寫進快取後永久命中 | 已驗證 | **保留歷史已驗**；T86缺值快取原窄驗保留；新每週四榜另R14 | 資料owner另驗週產物，不把cache已驗延伸成週榜完成 | L0/V4 |
| 02 author用窗後缺受控補寫入口 | 已部署待驗證 | **舊路徑凍結**；程式author受控補寫由單一app寫稿接替 | app同r修訂與本人採用由R25/W07；不重啟舊author | V0/V5 |
| 03 staged稿改版後Notion無安全重同步 | 已部署待驗證 | **舊路徑凍結**；R074後Notion節目頁由app更新 | 同頁受管正文與尾區保全、未知先讀回仍R25/W07 | V0/V5 |
| 04 author transaction使獨立研究卡及全卡接續互卡 | 待部署 | **新路徑承接／仍欠證據**；DT1備料／app內容／DT3收件分工，圖卡不當三稿阻擋 | R12/R13補真card-data往返；不代舊transaction全部native | V0/V4 |
| 05 休市checkpoint與公告句可帶交易反應漏網 | 待部署 | **仍欠證據**；現行drive-cycle按日曆slot，舊checkpoint語意另保 | 日曆owner逐核休市公告原正反例；slot成功不代checkpoint | V0/L1 |
| 06 lane故障告警及Telegram通知TIMEOUT | 待部署 | **仍欠證據**；lane-health與production-notify仍為既有工具 | R01修source誤報、R04盤unit；Telegram到端另W07 | V4/V5 |
| 07 postclose首跑早於官方齊料且重試不足 | 待部署 | **仍欠證據**；postclose供料與wait-drive-session保留 | 官方齊料／首跑重試與自然W03逐收據；不以timer active結案 | V0/V4 |
| 08 首輪驗收工具Python3.10不接受terminal Z | 已驗證 | **保留歷史已驗**；Python3.10 terminal Z原工具窄驗保留 | 日期解析工具歷史驗收，不延伸為本版完整CI | L0 |
| 09 同集公司組合與論點重播未受全稿gate約束 | 已部署待驗證 | **仍欠證據**；editorial-method全稿重複規則／script-repetition仍有覆蓋限制 | app原稿＋自審＋原件互審，語意重播不能只靠機械PASS | V0/V5 |
| 10 Firstory存證被多份圖卡分類器誤判 | 已部署待驗證 | **仍欠證據**；Firstory存證是歷史材料；V3三稿收件不掃成carousel | EP64 classifier／五gate仍舊負件；R16核合法舊登記 | L1/V4 |
| 11 宣告路徑藏卡、VOICE-05舊manifest失配與forecast四項BLOCK | 已部署待驗證 | **仍欠證據**；新app-card-rules供卡型規範、原凍結圖件保留 | 藏卡／VOICE／forecast子項逐驗，R16/L6不可用模板代簽 | V0/L1 |
| 12 錄後全新圖卡scope無baseline，binding無法接受 | 待部署 | **舊路徑凍結**；新app出圖與card-data交件不自動改錄音binding | 原音訊＋新scope合法adaptation仍由binding owner收原件 | L1/V0 |
| 13 ASR開場缺口、越界幻覺與候選尚未升格 | 施工中 | **仍欠證據**；ASR／音訊候選沿既有authority，不因三稿收件自動升格 | 本人聽校與合法binding／同頁採用原件待音稿owner | L1/V5 |
| 14 CASH文案、縮圖負號、字型及價格窗呈現 | 施工中 | **新路徑承接／仍欠證據**；card-kit模板／五字型23份raw交付已做 | CASH／負號／價格窗及真card-data成品逐張驗，R12/R13/W06 | V4 |
| 15 hosted CI用罄且P3缺獨立fallback runner | 已驗證 | **保留歷史已驗**；P3專用fallback runner歷史窄驗保留 | 不代#39兩slot或當輪完整CI | L0/C0 |
| 16 依本人裁示移除發稿時序審查並恢復正式計分 | 已部署待驗證 | **新路徑承接／仍欠證據**；R065及EP66／EP68入帳有真收據 | 原EP64分母與時序子驗收留存；R16/O02、W05/W06分帳 | V3/V4 |
| 17 週五三組圖卡22:00交付與21:00卡點告警 | 施工中 | **新路徑承接／仍欠證據**；三組卡由app設計／出圖，VM沿模板與收件 | R12/R13、真週五21/22告警與手機W06/W07仍欠 | V0/V4 |
| 18 手機編輯全文、三組圖卡與按鈕用途；正式flow接線仍缺 | 施工中 | **舊路徑凍結**；EP65雙候選手機adapter不再是V3寫稿入口 | 新app手機／通知／本人採用仍W07；P2舊安全門不抹除 | V0/V5 |
| 19 gcloud失效使CI停止，提前告警不足且錯稱runner21可用 | 未開始 | **仍欠證據**；專CI／launcher沿既有環境入口，失效帳號與runner分開判 | CI/P2 owner補真故障告警到端，不由網站成功代證 | C0/V4 |
| 20 P3 Codex capacity中斷未被既有retry/resume涵蓋 | 未開始 | **新路徑承接／仍欠證據**；drive-cycle僅pre-execution at-capacity且無item才換模型 | 真中斷／UNKNOWN恢復仍需原receipt；不重置source額度 | V0 |
| 21 共用頁autosync被收據來源symlink擋住，兩端revision漂移 | 已驗證 | **保留歷史已驗**；shared-context autosync歷史窄驗保留，本輪rev121 check PASS | 本輪沒有環境變更或重新驗全部VM | L0/C0 |
| 22 EP65診斷收據缺內容SHA／失敗run時序綁定，native_read_verified語意過強 | 待部署 | **新路徑承接／仍欠證據**；V3 consumer以三稿SHA／sourceVersion產唯讀診斷 | 舊EP65失敗run綁定未逐native重驗，舊native_read_verified不搬用 | V0/V1 |
| 23 EP65分發收據缺provider身分，fake與live上傳證據無法區分 | 待部署 | **新路徑承接／仍欠證據**；receive明列CLAUDE_APP_DECLARED_NOT_INDEPENDENTLY_VERIFIED／DRYRUN_TRANSPORT_ONLY | Codex68真dryrun只證transport；同r producer／app provenance R25/W07 | V0/V1/V5 |
| 24 EP65分發output guard只保護執行樹，換worktree可指向canonical | 待部署 | **新路徑承接／仍欠證據**；candidateRoot／podcastDir重疊檢查取代舊分發入口 | 舊跨worktree guard未由新路徑自動補native，workspace owner核實 | V0/L1 |
| 25 Claude app尚缺從真凍結包到可讀原料的已驗證入口 | 施工中 | **新路徑已履行（傳輸窄範圍）**；DT1／method／DT3已有程式與真三原件SHA讀回 | 只承認已讀原料／三稿傳輸；新自然feed、四檔producer及採用R25/W03/W07 | V0/V1/V4 |
| 26 只改EP65 review交付物時CI不觸發 | 待部署 | **仍欠證據**；本版CI觸發與required gates由現行workflow定義 | L6-CI-CONTRACT/G13核review-only檔案該不該觸發，不沿舊EP65假設 | V4 |
| 27 EP65手動採用未保存current receipt，Notion同步永久缺件 | 待部署 | **舊路徑凍結**；receive-only不呼叫舊EP65 confirm→程式Notion | app同r頁面回單由R25/W07；零Notion呼叫不代頁面成功 | V0/V5 |
| 28 EP65 rollback未撤銷採用權威，舊confirm可重觸Notion | 待部署 | **舊路徑凍結**；舊adoption rollback／confirm程式Notion退出V3 | 原rollback權威負件保留；app未知寫入讀回由R25 | V0/V5 |
| 29 production lock漏登EP65活writer，誤報持有者已死 | 待部署 | **新路徑承接／仍欠證據**；正式receive lock＋consumer production lock沿既有guard | 舊EP65活writer分類不能借新lock簽完，正式owner分開核 | V0/V1 |
| 30 EP65雙候選真互審缺producer，prearm攔住唯一既有入口 | 待審 | **舊路徑凍結**；雙候選互審producer／prearm不再是單一app製稿路徑 | 新三稿candidate-review仍須真同r原件R25/W07 | V0/V5 |
| 31 合法PROMOTED退休preimage後，reviewed-repair resume仍誤拒來源 | 已部署待驗證 | **仍欠證據**；舊PROMOTED退休resume專屬EP64 repair | 保R6 STOP；R16/O02核相容，不藉新候選收件重試 | L1/V4 |
| 32 手機未存稿仍可render/focus，自己把buffer變stale後不能儲存 | 待部署 | **舊路徑凍結**；舊手機render/focus頁不用於V3正文編輯 | 新app未存稿／修訂與採用證據由R25/W07；舊缺陷不改已驗 | V0/V5 |
| 33 雙斜線URL可繞過手機頁登入外殼與CSP | 待部署 | **舊路徑凍結**；舊手機HTTP/CSP路由由P2 owner保留 | V3不提供該頁不能證雙斜線URL修復；P2若復用須原正反例 | L1/V5 |
| 34 NOT_RENDERED佔位卡仍載壞圖與422原圖頁 | 待部署 | **舊路徑凍結**；舊NOT_RENDERED手機佔位頁不作V3圖卡交付 | R13真HTML/PNG／手機實看另驗；不把無此頁當舊422已修 | V4/V5 |
| 35 Code自有review投影寫入與記帳間崩潰，r1永久409 | 待部署 | **舊路徑凍結**；Code managed review projection改為app自審原稿 | 新receive原件落盤／ack恢復需真故障證據；R25/W04 | V0/V5 |
| 36 已審候選pure-gate重試漏核完整managed review SHA | 待部署 | **舊路徑凍結**；舊accepted pure-gate改為V3三原稿sourceVersion診斷 | 沒有舊managed review採用SHA全鏈native簽字 | V0/L1 |
| 37 Skill0.4正式封包被intake舊版及method-map契約拒絕 | 待部署 | **新路徑已履行（source契約）**；Skill0.8薄殼讀三份帶版本method；delivery.json取代舊0.4 intake | source契約已換，不宣稱app裝版；R25/O04與自然W03分驗 | V0/V5 |
| 38 凍結方法與Skill只比交集，漏方法仍可收候選 | 待部署 | **新路徑已履行（source契約）**；薄殼要求三method唯一完整＋version/source_commit/SHA；producer不再比舊交集 | 自然feed送對版本仍R10/W03、app安裝R25；舊交集缺陷凍結非改綠 | V0/V4/V5 |
| 39 durable已提交但目錄未建立，recovery誤恢復十timer | 已驗證 | **保留歷史已驗**；durable提交恢復十timer原operator窄驗保留 | 與PR #39兩slot是不同編號空間，不相互代證 | L0 |
| 40 outer hold記target HEAD，restore卻要求oldHead無法還原 | 已驗證 | **保留歷史已驗**；outer hold/restore HEAD原窄驗保留 | 新正式部署以自己的rollback receipt驗收 | L0/V2 |
| 41 候選已落盤但state未存時register錯回NOOP，假200後永久stale | 待部署 | **舊路徑凍結**；舊EP65 register EXACT_NOOP不作V3候選註冊 | 新discover保存原稿／ack重試需同r故障原件，W04 | V0/V5 |
| 42 context換版後exact r0重登409，delivery誤報author capture BLOCKED | 待部署 | **舊路徑凍結**；舊context r0重登author capture改為獨立cards/rN與稿rN | V3不同輪不覆寫，仍須真producer同r，R25/W07 | V0/V5 |
| 43 候選檔rename前崩潰遺留tmp，合法重試永久409 | 待審 | **舊路徑凍結**；舊EP65候選rename tmp不再走該註冊入口 | 新receive中斷恢復不可由舊局部測試代證，W04 | V0/V5 |
| 44 同版HTML/Chrome/fonts在正式重繪PNG不等核准封包，exact gate中止 | 已驗證 | **保留歷史已驗**；正式重繪與核准圖PNG不等時exact gate中止原窄驗保留 | EP66原PNG不可repo重算；新R13重出不得冒稱同圖exact | L0/V4 |
| 45 合法4–16MiB PDF通過reading卻在A末端pin被4MiB上限誤擋 | 待部署 | **新路徑承接／仍欠證據**；V3 feed有每檔32MiB／總量界線；舊A末端pin不作新入口 | 仍缺合法4–16MiB原件穿越新完整鏈native；不要拿273B canary代證 | V0/L1 |
| 46 新run-only operator可沿用未含當版來源的舊R2 gates | 已驗證 | **保留歷史已驗**；run-only operator不能沿舊gate的原窄驗保留 | 不授權重用過期descriptor執行O03 | L0/C1 |
| 47 run-only正式流程缺新plan與descriptor的受審追加入口 | 已驗證 | **保留歷史已驗**；新plan／descriptor受審追加入口原窄驗保留 | 未來O03封新head與operator再審，原額度不重置 | L0/C1 |
| 48 provider binary 64MiB上限拒絕已下載rclone，分發constructor無法開始 | 待部署 | **舊路徑凍結**；原rclone分發constructor已由native Apps transport取代 | 不以繞開binary證舊64MiB bug已修；新transport上限依原件 | V0/V1 |
| 49 手機圖卡preview只驗producer SHA格式，替代producer與legacy可通過 | 待部署 | **舊路徑凍結**；舊手機producer preview SHA不作V3出圖真實性證據 | R13封輸入／輸出SHA，公開圖核實R11/R17，手機W07 | V4/V5 |
| 50 正式無像素decoder，舊RGBA收據與file bytes fallback不可比而卡scope | 施工中 | **仍欠證據**；舊正式decoder／scope原件不由card-kit替代 | EP64 release recovery與像素驗證仍需binding／圖卡owner | L1/V4 |
| 51 錯送author r1先落不可變capture，污染後續合法r0/r1 | 待部署 | **舊路徑凍結**；舊author r1 capture不再作新app交稿入口 | V3 rN不可覆寫，真同r producer回單由R25 | V0/V5 |
| 52 weekly更正決議可從凍結包外sandbox混入圖卡 | 待部署 | **仍欠證據**；R065計分及forecast原件仍受凍結契約 | 週更更正不得sandbox混入；策略owner接R18/L6歷史帳 | L1/V3/V4 |
| 53 Friday雙審署名可與launcher provider互換而錯升格 | 待部署 | **仍欠證據**；新candidate-review是app自審，不冒原Friday兩provider雙簽 | 原署名／launcher provenance gate未驗不綠，內容owner另收真審 | L1/V0 |
| 54 Friday三組已完成仍被普通入口阻擋，隔日又退legacy路由 | 待部署 | **新路徑承接／仍欠證據**；V3完整三稿最大數值r由tick選；圖卡獨立 | 舊Friday完成→普通入口／隔日路由未逐證，新自然W04/W06 | V0/V5 |
| 55 新writer收據內嵌近1MiB request超讀限，提交後永久卡住 | 待部署 | **舊路徑凍結**；舊EP65 writer內嵌request大收據不作V3原稿格式 | 新immutable原件與receipt成長上限另驗，不藉退出證修好 | V0/L1 |
| 56 FROZEN續接把失敗release簽核原件凍死，合法cap內補簽無入口 | 施工中 | **仍欠證據**；原FROZEN／release雙審失敗原件保留 | 合法cap內補簽仍依原repair owner；R16不重置舊次數 | L1/V4 |
| 57 P2專CI guardian fixture依賴已有session目錄，空HOME使前置磁碟檢查失敗 | 待部署 | **仍欠證據**；P2 guardian空HOME磁碟fixture由P2 owner負責 | 新V3收稿與#39 boot均不能代P2 same-source/native CI | L1/C0 |
| 58 手機adapter detached子程序未接Bridge關機回收 | 待部署 | **舊路徑凍結**；舊手機detached adapter不是V3 app入口 | P2若仍保留須shutdown/reap原件；W07新手機證據分帳 | L1/V5 |
| 59 FROZEN續接的finally自動還timer漏fresh writer/dirty/runtime核驗 | 施工中 | **仍欠證據**；原FROZEN finally restore與fresh dirty/writer檢查保留 | 新部署完成收據只簽其範圍，不代舊finally所有故障窗 | L1/V2 |
| 60 writer收據正常累積超上限，下一合法操作永久409 | 待部署 | **舊路徑凍結**；舊writer receipts累積409不作單一app製稿契約 | 原負件封存；V3候選receipt容量與復原若需另封具體票 | L1/V0 |
| 61 phase6部署入口漏驗aggregate與雙review的R6輪次及runAllowed | 施工中 | **仍欠證據**；原phase6 aggregate/R6/runAllowed native門保留 | 新正式v3d與EP66補章不是phase6完整交易證明 | L1/V2 |
| 62 futureFriday legacy成功呼叫漏用量欄位，下一筆永久UNSETTLED | 待部署 | **仍欠證據**；future-Friday usage／UNSETTLED仍原交易義務 | W06真週五與收據usage另驗，不能借三稿source簽完 | L1/V4 |
| 63 companion凍結把合法取料失敗收據當必有raw，拒絕整包 | 待部署 | **新路徑承接／仍欠證據**；V3 packet保留missing/gaps，缺raw不補造 | 舊companion凍結失敗與自然partial仍需各自原件，W03/W04 | V0/V4 |
| 64 compute-verdicts隔離fixture漏Friday新靜態閉包，專CI 36例在匯入前失敗 | 待部署 | **仍欠證據**；舊compute-verdicts閉包修復只留歷史特定suite綠 | 現版仍有L6-FIXTURE-CLOSURE等負件，G11逐名修，不能抄舊1115綠 | L1/V4 |
| 65 部署adapter漏ignored碰撞預檢，ff覆寫或rollback刪除本機原件 | 待審 | **仍欠證據**；ignored碰撞B3原native門與新部署receipt分帳 | NATIVE_B3／FORMAL保留；未證新工具等價不關原73 | L1/V2 |
| 66 部署Git runner繼承GIT環境，寫入偏離已驗physical root | 待審 | **仍欠證據**；physical Git root/GIT環境B3原native門保留 | 原root/protected/index證據由native owner收，不拿manifest exact代 | L1/V2 |
| 67 候選互審accepted但採用中斷，後續tick只gate而永不接續零模型採用 | 待部署 | **新路徑承接／仍欠證據**；tick對未ack selection重試；DELIVERED只收原件、不再自動Notion | source恢復存在，舊accepted adoption未證；真slot W04與採用W07 | V0/V5 |
| 68 Friday coordinator的lease狀態回報不等於實際flock／marker所有權 | 施工中 | **仍欠證據**；真flock/marker/Permit/Capture的B3門保留 | 未有原完整COMMITTED→RESTORED→RELEASED，不用mutex局部綠代 | L1/V2 |
| 69 部署唯讀Git status仍執行repo-local clean filter，可產生寫入副作用 | 施工中 | **仍欠證據**；repo-local clean filter副作用是原native安裝風險 | 舊Native6後續窄修與原REJECT分版本，完整真caller仍待證 | L1/V2 |
| 70 部署後以planned index還原Git快取，會蓋掉新出現的外來staged內容並誤報成功 | 施工中 | **仍欠證據**；foreign staged/index保全原門保留 | 新v3d部署完成不代原外來注入完整Capture／restore測例 | L1/V2 |
| 71 rollback的update-index --refresh帶路徑會更新entries，刪檔時回滾失敗且外來未stage內容被擅自stage | 施工中 | **仍欠證據**；rollback update-index原外來內容保全門保留 | 未見原最終installed完整交易同版證，native owner接 | L1/V2 |
| 72 Friday scope投影遺失主線漏發結算，圖卡通知漏掉MISSED語意 | 待審 | **新路徑承接／仍欠證據**；structured scorecard供料在release，舊MISSED結算不等於該export | W06/策略owner核真漏發語意與通知原receipt | V0/V4 |
| 73 Future Friday完成通知與ops圖卡顯示仍只指向legacy收據 | 待審 | **仍欠證據**；新candidate state／公開stamp各有原件，非舊future-Friday完成通知 | W06/W07收真正current receipt與手機到端；不得提前結案 | L1/V2/V5 |

## P0／H2：分版本與責任接縫

| 原工作／既有對應物 | 今天已履行／凍結的範圍 | 還缺的證據與owner |
|---|---|---|
| K→P0 writer/reader/grant/STARTED→研究transaction→writing packet→raw3 lineage→B；原work-plan | 舊prototype不採；K/P0/Raw source REJECT、FINAL RED與額度原樣保留。V3改為DT1已驗packet＋method供料，單一app原md交件，DT3只收候選，沒有重新啟動這條舊研究寫入鏈。 | 本票未宣稱P0修好。需要重用P0時，先證一個真producer→consumer正常鏈與相同ledger／FD／inode；原root／Pi及source owner重新封具體方案，不重送舊cap。 |
| P0七operation source／共享resource accounting | 原32命令票可見下限34、先前至少98>80等負件不重置；未採source。 | writeOnce inode／首次poison／reserve-before-open／同operation ledger等原門不因V3 transport存在而關；新路線若不使用該prototype不以其REJECT阻擋獨立備料／收件。 |
| 舊H1 native supplemental | 40388198750/job121801950854為歷史窄收，H1 1/1用完。 | 不代原H2 required4、完整source、staging／formal／手機，CI owner保原收據。 |
| H2 accepted K/P/Raw/B/mailbox最終T＋required4 | 舊H2 disposition仍NOT_RUN／source未接受；該未接受stack凍結。新V3 release已有自己的同版CI與正式v3d部署V1/V2，並已另PR85合default。 | **不把V3 fast/app-python313當舊required4完成，也不以舊H2 NOT_RUN否定V3已授權部署收據。** 原H2若復用須final tree、head/base/merge checkout一致、全部required與native cleanup；現行required範圍由G13核，不任意削門。 |
| 原73 #65/#66/#68–71、SAME_TREE/NATIVE_B3/FORMAL | 後續Native6窄修不覆寫最早REJECT；V3部署／manifest驗收按V2自身範圍承認。 | 原真TTY/bootstrap/Permit/Capture、foreign bytes/inode、INDEX_ADVANCE→apply→fresh restore→close仍未被新V3收稿代證；要關舊ID逐一收同版caller證據。 |
| DT1／DT3、三步設定與Drive交換 | 程式、method、正式三原稿傳輸／本輪部署已有V1/V2/V4原件，不再要求本人重做已完成設定。 | R10版本pin、R25真安裝／同r四檔producer、W03自然feed、W04自然receive、W07Notion／手機／本人採用分責任續行。 |
| 舊程式Notion／EP65雙臂手機 | R074／R075與現行method確立單一app writer；#48已刪、author/delivery在claude-app SKIPPED。 | app頁面保留區、>100blocks cursor、未知write readback等義項仍要真回單；不由程式零Notion呼叫代證，也不恢復舊writer。 |
| Friday與公開發布 | EP66補章／EP66&68入帳及模板成品已有窄證。 | W05/W06自然rollover／收盤開獎、W07手機／通知，R11/R16/R17/O02公開版本／歷史章各自驗；沒有未來報酬可提前簽。 |

原P0/H2來源精確path與SHA見機械收據 `P0`／`H2`。本文件不更新原ledger、main/R2/K2、不派source／模型、不重開原有限工單。舊門與新路徑各自記帳；source存在、CI綠、timer active、原件收件、canonical、Notion、可錄、本人採用與已發布均是不同證據。

## 驗收、失敗與回退

本票Done是73個ID唯一、保留9個原已驗、逐列有既有對應物／來源／待證與owner，並把P0/H2凍結與新V3窄交付說清楚。任何將舊REJECT／UNKNOWN改PASS、把新helper一次勾全案、漏ID或重建已停舊流程都退件。文件若映射錯，只修本dated projection；不刪原負件、不改原status。下一步由Claude exact SHA覆審，僅合docs PR。
