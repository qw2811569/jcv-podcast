# TOOL-20261113-roles-adopted｜分工採用與待上線盤點

分工已收進可審查的 repo 候選，app 可繼續依本人定案做稿及自驗；本輪沒有把候選稱作正式已上線。本人不用重做 app 設定；接下來由 release owner（負責審核並切換執行版本的人）整合規則，需正式機操作的項目另依 JP-18 取得具體授權。這張單沒有部署、改權限、讀新秘密或叫醒 app。

查核：2026-11-13(Fri)，Asia/Taipei。shared-context PASS revision 131；本輪僅開發機 jcv-code-dev。正式機現況以既有收據及 JP-7／JP-8 記錄為限，沒有即時登入驗證，所以「尚無上線證據」不能解讀為「一定沒裝」。

## 已完成與實際交付範圍

- 從本輪 fetch 的 `origin/release/p3-drive-flow-v3`（`987275587a50ef29cfc0056573ad52cbba5f4387`）另建 `/mnt/data/worktrees/p3-roles-adopted-20261113`，branch `tool/20261113-roles-adopted`。沒有在主樹或巡檢器來源改碼。
- 分工原件完整留在 [roles-source-20261113.md](roles-source-20261113.md)，6785 bytes，SHA256 `9d177b9d3bc0ef600bf841ff1e735c404e9b2adc22e7082e8225c69a2727f6bf`，與 connector raw bytes 相同。來源是 [Drive 分工頁](https://drive.google.com/file/d/1bRiBBQYUaoY0lvwG7SHzZUt4bVpM2a-5/view)。
- `AGENTS.md`、`CLAUDE.md` 與 `podcast/cowork-workflow.md` 加常駐讀序，後續沿該候選工作的開發端先判三方邊界；`delivery-contract.md` 收進三方範圍、app 五步驗收、規則先行、缺件不擋稿及總覽試辦；`app-writing-rules.md` 移除與新分工衝突的 SHA／PASS 禁令。
- method 按既有離線程序 stamp 為 **0.8.11 候選**，正文 commit `05dcc1d40b316b1f9f7b754857ec98ec97013652`。來源權威及裁示 pins 沒有放寬，shell 仍 0.9.0。28 項既有來源測試全過，checker PASS（3 method、13 source、12 ruling），不是正式功能測試或獨立模型複審。
- **版本整合限制**：release 基底仍是 0.8.8；本單 0.8.11 不包含另支 0.8.9 的盤中／盤後五條與 START-HERE 程式，也不包含 #122 的收單附帶心跳段落。數字較大不代表已吸收兩票。release owner 必須保留這兩份正文再整合、重新 stamp；不能將本單的整份舊基底文件蓋過它們，也不能只升版本號說兩票已上線。
- 不直接改 Drive method。既有 method README 規定由 feed 的既有 ID／before 計畫更新與 raw 讀回，不能手動上傳跳過。此次 Drive 寫入僅指定 ACK、heartbeat、ANS。

## 分工頁與現行規定的衝突／落差

| 分工頁條款 | 現行規定或實作 | 本輪處理與尚待事項 |
|---|---|---|
| 第三節，app 收稿、算 SHA／bytes、判驗收 | 能力表第五／六節、app-writing-rules 自審段與 delivery-contract 禁止作者填 SHA／bytes／PASS；VM 獨佔驗收 | 候選明文由 app 自驗，程式另做事後封存；能力表由 app 下次改版，不由開發端改寫它的實測紀錄。 |
| 第三節，驗收寫在 candidate-review | 同一檔不能包含自己的最終雜湊而仍維持那個雜湊；交件輪次不覆寫，delivery.json schema 不收 SHA／PASS | review 列其他原件驗值，自身 final SHA／bytes 在檔外交件回報；維持 delivery.json 四頂層欄位及三真 ID，不改 consumer schema。若修訂就開新輪。 |
| 第二節 1，正式沒交料也做完 | packet 欄位缺失原本只回待接線；正式 reader 的 required brief、錄前 canonical gates 仍會 STOP／BLOCKED | app 缺件繼續可獨立內容、不借舊集 packet；正式程式依原保護停下。這不是矛盾性通過：能寫稿與正式可錄是兩個結果。正式 gate 是否採 app 等價契約留另案，未改程式。 |
| 第二節 2，規則先在 app 生效 | 舊 dev-channel 說先寫入 method 再做，method 更新需 feed pin 與讀回 | 候選改成 app 先採本人裁示；repo／Drive 放料仍各有版本與收據，app 不等上線。 |
| 第一節，開發只交工具／規則，不碰當集 | cowork-workflow 仍有歷史 Code 主筆／上游研究分工；R077 曾准開發端緊急製作 | 三處入口加 app 流程優先條款，舊分工不再當日常內容代工依據。本人明示的單次例外仍只在其範圍適用，不由本單擴大。 |
| 第一節，正式定時無模型、接鏡像／放料／大檔 | 本輪本機 systemctl 證 feed、mirror、weekly-market 仍在開發機；#122 每新單啟一次模型；大檔 raw 上傳缺無模型 file-reference 轉換 | 這是目標與已裝流程的實質差距，文件不能代遷移；本輪未停現有服務或搬到正式。#122 的模型只用於開發收單，不是「正式已無模型」。 |
| 第三節，整套檢查交 app 跑 | 目前 app 已有 check-fixed-units 1.0.1，整套依賴尚未打包 | 明列「正式檢查未跑」與實跑範圍；另一張 app-acceptance-kit 負責工具包，本單不代它實作或驗收。 |
| 第四節，總覽程式同步 | app 是候選稿 Notion 單一 writer；程式尚無核准的總覽寫入接線 | 保留另單可行性／data-cache 快照退路；未授權程式寫 Notion。仍需三個連續交易日對帳，不能現在降 app 排程。 |
| 第一節，以 Drive 10 MB 說明音檔讀不到 | 這是能力表所載 app 實測限制，不是所有 Drive 客戶端一律限制 | 原件與能力表保留；不從本輪開發 connector 的能力反推 app 已能下載大音檔，也不以此宣布 ASR 依賴解除。 |

不變：不能代本人確認交易、持倉、錄音或發布；IG 每篇仍等本人對該篇回「發」。app 的自驗通過不能替代正式 native 原件、獨立審查、本人採用或發布證明。開發端既有事後封存不擋稿。

## 目前「改好、還沒上線」及容易混淆的項目

下表覆蓋本單三個例子、最新部署候選、分工頁四張工作與已知 runtime 差距。PR 狀態本輪經 GitHub connector 查核；測試數字若來自他票，以下明列為原交付紀錄，不冒稱本輪重跑。沒有可比的部署耗時收據，所以不承諾「幾分鐘上線」；「生效時間」以真實觸發／讀回條件表達。

| 項目／目前狀態 | 卡在哪一步 | 要誰做什麼 | 動作完成後何時生效 |
|---|---|---|---|
| **寫稿規則 0.8.9，開發完成未整合** | 本機 `ebc8285187130b9e733a359b476f2f0e30fce56a`，未 push／PR／Drive method；含五條盤中盤後規則與 START-HERE | release owner 審 `/mnt/data/worktrees/p3-market-views-20261112` 的六檔窄差異，與 0.8.10／本單對齊，依 feed 安裝／raw readback 更新 | 切換後下一個合法 feed slot 更新 method，Drive 原件核回且 app 重讀時生效；不是 merge 當下。實際完成時間未知。 |
| **本單分工／method 0.8.11，候選完成** | 待同版審查、整合與 feed 放料；無獨立模型覆核，因本單禁止再派模型 | release owner 保留 0.8.9／0.8.10 內容後重 stamp 並沿原流程交審；app 不等它即可照本人裁示 | 常駐指引在採用該 repo 版本的新輪生效；app method 在既有 feed 真送達並重讀後生效。正式 runtime 不因這次文件更新而切換。 |
| **錄前檢查 #123／#127，已合 release** | 正式是否已裝需 native 核實；JP-7 歷史現裝為 2f7dde62，不能拿 release HEAD 當現裝 | 部署 owner 使用下列 JP-8 窄包，或另核完整升版範圍；不再重新造第三套預檢包 | 安裝驗回後下一次合法預檢才採新版；只有 app 三稿仍可能缺舊 canonical gates，不因此保證可錄。 |
| **JP-8／#129 窄版預檢＋controller，包已備好** | #129 已合到 `base/p3-prod-2f7dde62`，不是已部署；正式操作另案授權 | 本人批准具名部署票後，部署 owner 核正式 before／排空／新回退包，再照 `.tmp/deploy-preflight-narrow-20261112/RUNBOOK.md` 封版操作 | 正式安裝、pins／verify-only／回退保護核回後，下一次預檢生效。操作與排空耗時未知；不能照 JP-7 的舊日期窗口執行。 |
| **#125 同日 prepare STOP 續跑，已合 release** | 開發 feed 尚在歷史 pin 6f468eac；本輪未核安裝新 pin；不是正式 runtime 的功能 | 開發 feed owner 依 runbook 核原 STOP、剩餘額度／checker、更新 immutable source；不能刪 lock 或 state | 在允許的同日窗口依受控入口一次續行，或下一合法 slot 採新 source 後生效；原料未齊仍不能成功。 |
| **JP-15／#130 P1 明確路徑設定，已合 default** | base 是 `migration/podcast-standalone-20261007`，不是 release；已裝 feed／mirror 未切，host 設定仍需 owner 核 | release owner 把同版窄修整合到實際部署線並帶齊新 helper；部署 owner 核既有 workspace/envFile 接線，不移秘密 | 對應固定程式切換並於下一次正常執行驗回後生效；GitHub 合併 default 不會更新既有 pin。 |
| **#117 app 校對／proposal relay，候選未完正式驗收** | open draft；原文列 L3／same-head CI／真流程待驗，最新 head `0398c033`；relay 仍依賴開發端模型入口，與分工的正式獨立目標有差距 | 原 postrecord owner 先對齊正式無模型 ASR→app→固定 validator 路徑，再依原審查／部署門完成；不可把舊測試當最新接受 | 同版核准與啟用後下一個合法新錄音 job 才可能生效；需真音檔→校對→原頁 fresh readback，期限未知。 |
| **圖卡原件收件／可重出工具 #90 已在 release，正式效果待證** | delivery-contract 明列統一部署及首份真收件為門；不是已收所有 PNG | receiver／release owner 核既有安裝與真圖卡收據；app 交原 card-data／README，缺件不混入三稿完整性 | 正式 consumer 實收當輪原件並核回後；能重出候選不等於 app 成品或 IG 發布。 |
| **#118 完整新版中 formal-reader／固定單元／健康期限等差異** | 有些開發 feed 已採 6f468eac，正式最新安裝未即時核；JP-7 列完整升版額外範圍，JP-8 不包含它們 | release owner 分流正式 reader／health 與開發 feed／method，不把 JP-8 窄包當整包部署 | 各端對應 pin 與下一次自然流程分別核回；整體時程未知。#119 融資程式在 release 不代表各已裝 mirror 已採。 |
| **vm-wakeup／#122，開發收單已在跑，未合併** | open draft；本輪開發 timer enabled/active，現有自然工作即本單；app-check／手機及 repo 合併是不同門 | 原 poller owner 完成 same-head 審查／CI／整合；app 另驗自身送單與手機。不要再報成「timer 尚未啟用」 | 開發每兩分鐘巡檢已生效；新單排隊後單次模型處理。閒置無定時 Drive 心跳、不會喚醒關機 VM；不是待正式部署項。 |
| **限動圖每日鏡像，尚未做成自動管道** | 11/12 單 PNG raw 相同已驗，但未有每日程式／timer；無模型 file-reference upload 介面未接 | transport owner 提供同 connector 受支援的無模型上傳入口，再由工具 owner 接不覆蓋／讀回／每日排程；改每日啟模型需另授權 | 介面、程式及 timer 實跑後下一次每日時段生效；目前沒有排定時間，也不能稱「只差部署」。 |
| **每集放料恢復，仍阻塞，沒有修好** | [本日 packet 回單](https://drive.google.com/file/d/1U1clUMaigdc6dUpj_KfC0jvAW3fTstwB/view)：EP71 prepare 缺 research brief 立即 STOP，同日再啟 ALREADY_STOPPED；正式 producer 原因未查 | 本人批准正式端具名查修後，由原 packet owner 修 producer／等待分類／失敗狀態發布；本單不動該單或重跑 feed | 修好及切 pin 後要以合法自然 slot 真料交付核回，才算恢復。當下無完成時間；app 照分工不等。 |
| **app-acceptance-kit 與 hub-sync-by-program，另單待辦** | 分工頁已開單；本輪未取得這兩張的完成／部署原件，不能寫成已改好 | 各單 owner 分別交可在 app 跑的檢查包、總覽可行性／快照退路；本單不替其他 worker 執行 | 工具在 app 真跑才生效；總覽還需程式真跑與三個連續交易日一致，之後 app 才降排程。日期未知。 |

### 31 張現存 OPEN PR 的逐張核對

OPEN 不是「全都改好待部署」。本輪完整搜尋回 31 張，低於 topn=100；列表與 exact head 保存在 [roles-inventory-20261113.json](roles-inventory-20261113.json)。舊 stack 沿既有 R22 的擱置／接續分類，不重新合併、關單或重置額度。下表每張列 owner／下一步；沒有另列時，生效時間均為**未知且未排程**，因尚未滿足該列前置，不能承諾部署後多久完成。

| PR／exact head 前八碼 | 項目 | owner／卡點與下一步；何時生效 |
|---|---|---|
| [#122](https://github.com/qw2811569/jcv-podcast/pull/122) `3bf1e5d9` | dev-channel：無模型巡檢與新單單次 Codex 回單 | 原 poller owner；開發收單已啟用，待 same-head 審查／CI／repo 整合與 app 採用分帳；不是正式待部署。 |
| [#117](https://github.com/qw2811569/jcv-podcast/pull/117) `0398c033` | feat(postrecord): 改由 app 校對、持久 relay 與正式 proposal inbox | 原 postrecord owner；候選待審／CI／真流程與部署，還有開發 relay 依賴，見上表。 |
| [#110](https://github.com/qw2811569/jcv-podcast/pull/110) `9178c524` | P3-feed-capacity-20261105: 讓 2026-11-06(Fri) 18:40 的自動 feed 不靠人工放料，也能讀回完整正式原料並放上 Drive | 原 feed owner；內容曾由 #113 forward release，不再把來源 PR 當缺整合；自然供料阻塞另見 packet 單。 |
| [#109](https://github.com/qw2811569/jcv-podcast/pull/109) `cc7810fe` | P3-postrecord-independence: 補接可恢復的正式端 RSS 音檔、ASR、閱讀投影與 app 單一 Notion writer 交接／讀回工具 | 原 postrecord owner；內容已由 #114 forward release，後續 #115／#117 演進；原 OPEN 不等於缺部署或待重合。 |
| [#108](https://github.com/qw2811569/jcv-podcast/pull/108) `efac79ba` | test(cards): 補 EP50／EP52 原始 HTML 的遠端字型拒絕反例（#104） | G12／原審查 owner；歷史遠端資源反例已交，待 exact-head 審查；授權對應仍未全結，不是單獨 runtime 部署包。 |
| [#107](https://github.com/qw2811569/jcv-podcast/pull/107) `c78dcd38` | fix: 提供可變對帳單預覽誤入 source pins 的精確恢復包 | 原 release owner；可變預覽 pin 根因已由 #111 進 release，原恢復包不重套；當前正常流程另驗。 |
| [#106](https://github.com/qw2811569/jcv-podcast/pull/106) `451eab27` | P3-97-confirmation-owner: 修復既有 #97 第一項：無法解析的 IG confirmation 原件若明示別集 EP，不得因所在目錄相同而借用 shortcode。 | 原 ledger owner；指定內容已由 #114 forward release；#97 剩餘缺口保留，不重合來源票或改帳本。 |
| [#105](https://github.com/qw2811569/jcv-podcast/pull/105) `08aea497` | chore: 接入共用工單規則，保留 repo 專屬設定 | 原流程 owner；repo 共用工單規則候選，CLI 本輪凍結，不能以本單解除；不是節目正式 runtime 部署。 |
| [#84](https://github.com/qw2811569/jcv-podcast/pull/84) `31a16902` | docs: 對齊11/02 Podcast真正未完工作與續作分組 | 原主控／release owner；backlog 文件需對照新單更新，非待啟用功能，不能把舊清單當部署包。 |
| [#82](https://github.com/qw2811569/jcv-podcast/pull/82) `ade7dbe9` | feat(skills): Claude App 個股／族群完整研究 skill | G8／app owner；R22 已記 #92 取代、勿 merge #82；研究 skill 原件的 app 安裝／實測另帳。 |
| [#70](https://github.com/qw2811569/jcv-podcast/pull/70) `70a4a32a` | docs: 策略連續性稽核與 EP60 history 恢復缺件方案 | 策略／歷史 owner；稽核與恢復方案，不是已完成的資料修復；原 patch WITHHELD，先決定採用範圍。 |
| [#39](https://github.com/qw2811569/jcv-podcast/pull/39) `e1dee9d3` | feat(ci): P3 兩條平行 ephemeral slots（source only） | CI／P2 owner；雙 slot source-only，原 R27 native 前置未證；需既有資源／CAS／原生兩 job 驗收，不能直接部署。 |
| [#32](https://github.com/qw2811569/jcv-podcast/pull/32) `f121923d` | Podcast 研究供料、寫稿規範與 EP66 交付（CI 未通過） | 原主控；舊 source 必要 CI 未通過且原額度／REJECT 保留，擱置，不列為可上線成品。 |
| [#31](https://github.com/qw2811569/jcv-podcast/pull/31) `5b0d8c23` | deploy prep: 將 FinMind 研究 guard 疊在正式 EP64 head | 原研究／release owner；舊 FinMind guard stack，R22 擱置；需核後續 release 語意與當前 pin／期限，不直接套舊包。 |
| [#29](https://github.com/qw2811569/jcv-podcast/pull/29) `ee1f967d` | 修正 P3 Friday 原生邊界與 CI 驗證流程 | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#28](https://github.com/qw2811569/jcv-podcast/pull/28) `4a382a41` | 修正 EP65 CI：真原件回歸與隔離瀏覽器 | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#27](https://github.com/qw2811569/jcv-podcast/pull/27) `b82328dc` | 修復週五圖卡結算與通知／狀態頁回執接線 | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#26](https://github.com/qw2811569/jcv-podcast/pull/26) `5e5f82dc` | test(friday): 將固定部署工具與完整交易接上專用 CI | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#25](https://github.com/qw2811569/jcv-podcast/pull/25) `19e30636` | fix(podcast): resume accepted candidate adoption after busy guard | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#23](https://github.com/qw2811569/jcv-podcast/pull/23) `31eb7c95` | fix(podcast): retain writer receipts beyond normal history cap | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#22](https://github.com/qw2811569/jcv-podcast/pull/22) `a28a299e` | fix: preserve card evidence through decoder and attestation recovery | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#20](https://github.com/qw2811569/jcv-podcast/pull/20) `f468696e` | fix(podcast): integrate admission repairs and production units verification | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#19](https://github.com/qw2811569/jcv-podcast/pull/19) `34975bbb` | 週五三組圖卡獨立出卡與 21:00／22:00 告警 | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#18](https://github.com/qw2811569/jcv-podcast/pull/18) `3c86ba80` | fix(podcast): 補既有告警與 postclose units 接線驗證入口 | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#17](https://github.com/qw2811569/jcv-podcast/pull/17) `e20acb7d` | 修復主筆失敗後圖卡接續與休市 checkpoint | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#16](https://github.com/qw2811569/jcv-podcast/pull/16) `05e80e06` | 恢復 EP64 正式計分與受控修訂，保留藏卡與 VOICE 修正 | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#15](https://github.com/qw2811569/jcv-podcast/pull/15) `8609a9b9` | fix(podcast): accept receipted post-recording card scopes | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#14](https://github.com/qw2811569/jcv-podcast/pull/14) `7a306177` | fix(podcast): unify card discovery for evidence namespaces | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#13](https://github.com/qw2811569/jcv-podcast/pull/13) `5f547e61` | 接通 EP65 雙候選稿手機流程與凍結圖卡預覽 | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#12](https://github.com/qw2811569/jcv-podcast/pull/12) `4b143cef` | fix(podcast): exclude Firstory receipts from audience and QA scopes | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |
| [#10](https://github.com/qw2811569/jcv-podcast/pull/10) `36824d14` | fix(podcast): add reviewed EP64 repair and publication eligibility guards | 原主控／原票 owner；R22 擱置的歷史 stack，需先核現行 V3 語意差異與原驗收／額度，未有新方案不重跑、不整包 merge；沒有上線時間。 |

## 開發端目前做不到、以及真正需要的依賴

1. **不能只靠本輪上傳成功，就提供每日無模型大檔 writer。** 固定 app-server 缺受支援 file-reference 轉換；互動 connector 的本機檔案轉換可用是另一條路。不得增加模型排程、OAuth、key 或 rclone 來冒充同一路完成。
2. **不能把開發排程搬到正式並當作已驗收。** JP-18 限本輪開發機；涉及正式機、花錢、權限／秘密或刪資料均另需本人具體批准。這張規範單可以完成 repo 候選，沒有觸發這些操作，也不以外部單據授新權。
3. **不能在本單交付整套 app 驗收包或總覽自動同步。** 原頁已拆成 app-acceptance-kit／hub-sync-by-program 兩票，未核實完成，不能用 method 宣告代替可執行工具。此處列依賴，不搶做其他票。
4. **不能以 app 的三稿契約宣稱現行正式 canonical gate 自動全過。** #123 已列舊 checker 額外要 audience／research／rundown／draft／兩方研究等原件；本單不補造。app 能做稿、本人能讀稿決定是否錄音，與程式的正式可錄證明分開。
5. **不能承諾上線只需固定分鐘數。** 現有多條部署線、待審版本與正式 live 未查，沒有計時基準。加快路徑是按表分開規則放料、開發 pin、正式窄包、缺介面／未實作四類，讓 owner 做具體下一步；不可把所有 OPEN PR 一起合併。

## 根目錄瘦身提案

由 Claude app 主導寫稿端版面，可規劃把已回覆且配對的 REQ／TOOL／ACK／ANS 移到各自所屬資料夾下的 `archive/<月份>/<單號>/`；入口保留未完成單、規則與現況索引。先確認巡檢器的原 ID 去重、baseline／known_keys 與既有回單關聯，在 archive 後不會把舊單當新單。原檔 ID、配對與歷史失敗需保留。**本輪不搬、不刪任何 Drive 檔案，也不替 app 改版面。**

## 查核原件與驗證界線

- 三個相關前單已從 connector 原檔閱讀：[0.8.9 回單](https://drive.google.com/file/d/1OFcqk590Rk4tv6L8zs1ffM8ipvyqboW2/view)、[限動 PNG 回單](https://drive.google.com/file/d/100TRnDn1_n1bAewvtDNL6uJzbxE5qu4t/view)、[packet 回單](https://drive.google.com/file/d/1U1clUMaigdc6dUpj_KfC0jvAW3fTstwB/view)。能力表原 ID `1hlrmFkuOijJxxQ7foskPQqriR0SJTOJF` 仍有舊兩條，沒有由本輪改寫。
- 本輪 GitHub connector 讀 OPEN 31 張、CLOSED 93 張；OPEN 全列上表，CLOSED 用於核對最近整合／替代。GitHub PR 內容是作者與系統紀錄，不等於本輪重新跑 CI 或正式驗回。未對所有歷史分支／未提交改動做完整審計，不能聲稱清單涵蓋所有隱藏工作。
- [JP-7 部署盤點](deploy-prep-20261112.md) 是歷史包與版本證據；最新 #129 已提供原計畫所缺窄包，所以不再把「窄包還沒建」當現行阻點。#130 已合 default，也不能說它已在 release。
- 本機唯讀 `systemctl --user list-timers/show` 證開發 vm-wakeup／feed／blocked-data-mirror／weekly-market enabled/active；這只證服務狀態。沒有用 timer active 代每集資料已送達。正式機服務未查；無新模型、無外部行情查詢、無當集內容操作。
- 原件分工頁 byte_equal=true；method 來源既有 28 tests 在修改前後均通過，最後 checker PASS 0.8.11；`git diff --check` 通過。本單只改規範與證據，不新增鏡像／ASR／驗收工具程式。
- ACK 已由指定 `--verify-ack-job` exit 0／byte_equal=true：350 bytes，SHA256 `783d9cec4e7ddd1e7c5b51ba14fb12530c99e49f2c11e6e276416d28ae6eb3ad`。heartbeat 原 ID metadata 的名稱／parent／MIME 已核，保留 ID 更新；JSON 精確 search 漏列與前單同類，沒有另建同名檔。
- ANS 上傳後另跑指定 `--verify-delivery-job`，由獨立原 bytes 收據核 ACK／heartbeat／ANS。本文不預填該驗證成功，也不把 repo 候選當正式上線。launcher 用量／費用本輪未有結算來源，保持 unknown。
