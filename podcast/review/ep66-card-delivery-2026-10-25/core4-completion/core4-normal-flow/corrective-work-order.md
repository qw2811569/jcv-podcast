# EP66 normal flow：本輪一次具體修正

EXECUTE本輪修正，沿本人最新「我就有發，別在那邊拖磨」完成原四張；發布事實已接受，不再問IG／同一確認。原task `task_e_6add8f0d5bc48323866c2fcd0cbd82f4` 的PARTIAL、82 Node／5 Python、三個scanner錯誤與所有原件保留，不改綠、不歸零。Root已核目前CLI／Conversation client沒有可證同task follow-up寫入route，因此用**本輪一個指定修正task**延續同一實作線，不冒稱已回到原session，不重置其他舊票。

本單以第一個Cloud的五產品／四測試真native blobs為起點；Root不手改產品碼。你是本輪修正作者，其他代理仍在整理資料，你不是獨占codebase，保留別人的原件。不要新派模型、加開Claude、改正式機／服務或公開平台。

## 已取得的真正常證據與資料

- Root已用native五產品原bytes，在真隔離root＋no-history/no-policy-ledger下跑原fullscanner：exit0／雙市場價量法人／20session及股本等gate PASS，original protected SHA前後相同。這只是第一段，selected-prefix/finalization仍PENDING，當時history基線較舊，不冒完整成果。
- 真FinMind selected-prefix已由Root在同機RAM使用既有憑證跑原CLI，gate PASS；完整response records、request descriptors及hash已提供，**沒有token／憑證檔**。另真取原Q2台表科6278＋0050，同樣只提供公開歷史response資料。
- 新data-v2為139件純data，含20session價量／法人／兩monthly price indices／公司行動與ledger／原master raw／原EP64五檔、卡／本人確認／正式history與policy-ledger／正式EP64 scan。第一輪兩個缺policy亦補齊。原preclose、真10/25 built_at postclose與replay receipt全部不改。
- data檔位於 `correction-inputs/runtime-data/`，每檔relative path與SHA在 `runtime-data-v2-manifest.json`；你可由repo source建立有限實體replay root，再copy data。不要把controller絕對路徑當Cloud路徑。不要再依賴被proxy403擋的官方HTTP，已有真正公開原回應可正常回放。
- `preflight-data-001/native-preflight-receipt.json` 是舊first-pass的真資料來源，不可把整份receipt貼給新scan。用既有 `replayEvaluationsFromSourceEvidence` 及 `buildSelectionPreflightReceipt` 對新scan重新算／驗，只採新prefix實際消費的真response keys；未知stock缺raw必保持UNKNOWN，可列清單讓Root同機補，不可造PASS evaluator／mock。原native查詢與Cloud replay要分帳。

## 必須一次接完的五項缺口

Root源碼審及原Pi初審完整原文已附，必讀；Pi初審因工具限制未讀全部caller的範圍負件也保，不冒完整source review已通過。

1. **prepare的隔離與閉市鏈。** 現有historicalReview只驗四個receipt字串，信任caller填20／19也能從23導出錯誤甚至零長有效窗。public API與CLI都須沿既有隔離checker驗physical root／marker／receipt path與SHA／preclose→postclose SHA及真時間鏈，拒canonical root，在write前重驗。有效尾由可信閉市解析結果及pins導出；caller只能與結果比對，不能自選。R2既有confirmed closure23→22與提供的calendar是真基線，保planned23／effective22兩欄，派生後重驗start<end，不改原calls／contracts bytes。
2. **Python隔離與實際no-write。** receipt.parent==base不等於已隔離；新旗標要核真replay root、固定receipt／marker與原鏈、output/cache/history/policy等實際路徑，強制no-history-write及no-policy-ledger-write，在不應有mutation前拒canonical誤用。普通live exact-date不放寬；保22日原觀測及25日真重建，不改日期騙驗收。
3. **Python Q2／cooldown整條消費本人確認。** 目前loader在historical context消費前仍把10/25 recorded_at對10/23 cutoff排除，Root真scan的Q2 baseline全null。把經驗證的review context有限傳到ledger→baseline→重驗與相關consumer；明確看到原EP64母體、6278與這次confirmation refs。default live cutoff保留，review明記owner-confirmed／not-asof，不把本人發布事實回推unknown，也不倒填source_published_at。
4. **Node owner finder有限模式與最新狀態。** 不能在compute/check default全域自動吃proof。只在經驗證的本次review context消費；拒future、ancestor symlink／root escape。按真recorded_at處理最新確認／撤回，不能用檔名第一個true壓過新false；有衝突或壞資料依既有typed契約處理。從同一份raw bytes驗內容與算SHA，避免驗一份回另一份。逐欄核referenced calls的ID／code／name／quadrant，不能因JSON object key順序不同錯拒。owner-confirmed不得升url-verified或事前已知。
5. **JSON與測試完整。** null／array／wrong nested refetched_postclose／invalid JSON等須typed拒絕，不能AttributeError／TypeError。現Python holiday五測試未覆新旗標，三個Node改動只補imports；補有意義正反例，不能用四欄stub receipt證明真隔離／closure。

## 範圍與不可更動

沿原work-order七個source及對應tests；優先改原五產品、新增必要guard tests。可重用既有isolation／calendar／source-replay helper，不另造通用writer、吞錯wrapper或第二模型controller。若確有同正常流程必需caller，向Root提供精確位置，不偷擴改其他票。

Q1仍為真FROZEN CASH零股票；Q2–Q4沿原fullscan排序／選位與原preflight，不能手挑。完整母體五檔不刪輸家、不加CASH假列。原金融尺／大中規則、raw/adj口徑、門檻與policy全部不改。TAIEX開獎用發行量加權股價報酬指數，16→22=-2.270825%；其他priceindex／0050 preflight目的不同，不能混用。

## 這版必交

先跑真資料正常入口，然後必要正反測試；修改引發新失敗可在同task修復，不因Root自設小輪數停在半路，也不換一串新task。封版後只重跑必要suite及同版normal一次；保全部實際command／版本／UTC／stdout／stderr／exit，不能只有自述測試數。

最終必有：真EP64 direct及previous-window同母體／planned23-effective22；真20session雙市場scanner且Q2明示消費owner proof；原selected-prefix replay/重驗／second pass；合法reveal／五檔verdict／selection finalization；能由原renderer吃的card-data／draft projection，或足夠精確且已驗的產生入口。不得用typed BLOCK／空Q2來源／另一集fixture作正常成功。

new data若只因Cloud缺同機憑證或網路不能現抓，不能要求搬憑證；沿已提供的真raw／原public replay API。剩餘缺件只交具名raw/stock/date清單與精確正常命令，Root可在同版本機補實跑；不得偽造下游產物或宣稱完整成功。

全部normal輸出、來源rootrel map／hash／執行原件與source diff都放非ignored `podcast/review/ep66-card-delivery-2026-10-25/core4-completion/core4-normal-flow/cloud-correction-delivery/`，能由native full diff取回。不要只放.gitignored .tmp；不要帶secret、native thinking、browser安裝或音檔。

Root會用既有本機Chromium出四張1080／四張240、同一Claude實看，原Pi在修後同版複驗。source／normal／四圖／正式工程分帳；本單不開正式writer、不部署、不把舊票失敗改綠。
