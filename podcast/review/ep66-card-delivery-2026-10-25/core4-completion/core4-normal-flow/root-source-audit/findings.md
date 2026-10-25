# EP66 core4 normal 候選：只讀 hostile source audit

**有阻source接受的護欄缺口；安全隔離的同版normal採證仍可由Root獨立控制後進行。** 本報不授權apply、不把normal窄通過當canonical root邊界已驗，不將proxy403當產品碼錯，也不以82 Node／5 Python摘要當真normal。只讀native five-product/four-test diff及必要同檔上下文，0測試、0產品修改、0apply、0模型。

版本：task `task_e_6add8f0d5bc48323866c2fcd0cbd82f4`，input seed `a77e5f2f9a70b8ce0d78eb5508d848b27085a0e6`。source.diff 23870B SHA `b42c79211a6e8d285e9b09b5b2a4ace31ec42dbf76f36270d2ff4a3726aecb3a`。native-inventory 34719B SHA `72aff5762665839d82783ec5ccb4ec5e03688cd72da027d4db7756a16506295d`；閱讀前重核候選bytes/SHA與inventory一致。下列行號均指`controller/native-author-originals/podcast/tools/`候選，不是main產品碼。

## F1 — P1：prepare的historicalReview沒有隔離／SHA鏈，閉市尾可由caller任填

`prepare-reveal-inputs.mjs:42–50`只驗`receipt.schema_version/mode/source_episode/air_date`四欄，沒有核既有replay isolation checker、physical root/marker、refetched_postclose path/SHA、receipt真時間或閉市證據。`verifiedClosureLastSession`只要是Friday前1–4日就覆蓋原`confirmedDualMarketClosure(...)`得出的尾。

具體靜態反例：EP66 air_date=10/23、原source window=10/19→23、Git84 helper已知有效尾22；caller提供同四欄receipt、`verifiedClosureLastSession:"2026-10-20"`仍通過:49，將lock尾變20。給19甚至使evaluation_window.start==end，因:80是在覆蓋前只驗原19<23。這不是已驗閉市證據導出。

同時沒有canonical root誤用review旗標的拒絕；`historicalReview` public API可在default/canonical root使用。`write:true`在:136–142真建立definition-lock（只擋既存target覆蓋，不能代替隔離門）。相應新增test `prepare-reveal-inputs.test.mjs:111–132`用只有四欄的stub receipt就正向通過，沒有wrong root、wrong closure proof/SHA、future/rebuilt-time反向覆蓋。

最小必要修正方向：接回既有隔離root與receipt驗證，核真closure authority與預期22相等，不能只用星期/相距天數；舊planned23保在source與派生lock，review end只由可信同版資料決定。無需改calls/threshold。

## F2 — P1：Python聲稱隔離，實際只驗receipt在當前module root

`scan_biaotai.py:2475–2477`的base就是傳入/physical module podcast root；:2540–2542只要求receipt.resolve的parent==base。canonical root同樣符合，且未要求receipt檔名、既有`.tmp/friday-replay-*`/marker/isolated-root checker。`main:5972–5973`只要求review flag搭配company-profile replay；未要求`--no-history-write`／`--no-policy-ledger-write`，也未將review輸出/authority path限定隔離root。

所以把自洽receipt放在canonical base就可開歷史放寬；不能聲稱「canonical root誤用review flag已拒」。這不是否定:2513–2521實際存在的caller intake SHA，或:2548–2553確有refetched_postclose SHA和built_at<=replay_built_at<=now；這些鏈檢查應保留，但與root隔離是不同門。

Root若只在已獨立核過的有限physical view、明示no-history/no-policy-ledger-write下採normal，是受控本機證據；它不會補足此source邊界的負例，不能採用成已安全的通用review入口。

## F3 — P1／真normal缺接縫：Python Q2仍排除本次人類確認

Python `owner_publication_confirmation:3306–3307`仍無條件跳過`recorded_at`台北日>=selection_week_end的證據。`main:6005–6011`照舊先呼叫`load_published_call_ledger(...selection_week_end=args.week_end)`與`latest_prior_published_q2_baseline(...)`，沒有傳historical review context；新flag只在:6066進company profile loader。`q2`來源重驗:4970–4971亦仍走原入口，baseline validator:4914也保舊cutoff。

這次真owner確認10/25、目標selection10/23、EP64 published_at=null：即使root/SHA/網路都正確，這份確認在Python loader必被排除。只有Node compute/check得到新owner-confirmed helper；scanner的Q2 continuation/cooldown仍未接受本次review所需人類事實，可能空baseline或後續拒收。這項結論由日期與控制流直接可得，不是本輪執行結果。

應把「本次retrospective review可用現在確認、保asof=false」有限傳至原Q2 producer/consumer與重驗鏈，保持default live cutoff。不要把published_at倒填、改舊owner時間、或再要求本人IG／發布確認。

## F4 — P1：Node的新owner入口未限review，且忽略較新撤回/未來時間

`lib/q2-publication-provenance.mjs:36–58`沒有historicalReview/root參數或隔離驗證；`compute-verdicts.mjs:1049–1050`與`check-scoring-population.mjs:159–162`default亦直接呼叫。它按episodeDir及檔名升冪，碰到第一個可用true就return，不依recorded_at取最新；`published:false`直接continue，因此較新的撤回不會阻止舊true。只用strictIsoDatetime驗格式，沒有recorded_at<=真now／相應review時點；未來的合法日期也能成為目前的owner-confirmed。只拒leaf symlink，沒有對確認檔的ancestor realpath作root內驗證。

本次Root真確認的內容、ledger SHA、逐ID四欄核對確有接入；helper也明留owner-confirmed、original_published_at=null與as_of_selection_proof=false，沒有冒成url_verified，這些成立。問題是新fallback會在default consumer及其他來源上生效，不只是本集有限review，且與原Python「最新確認／撤回有效」語義不同。需用同一有限review上下文與新舊/時間/路徑門，不是撤銷本次本人已發布事實。

## F5 — P2：新receipt錯型不能保證typed拒絕

Python :2543起未驗receipt為dict；JSON `[]`／`null`直接`.get`成AttributeError。`refetched_postclose`為非空字串/array時同樣不是既有DataAbort。新JS helper也直接讀任一JSON proof的欄位（null會TypeError），並不處理同目錄無效JSON。這些fail-closed但不是所稱typed guard，應在新邊界先作形狀拒絕，不讓正常caller拿不相關回執得到未分類例外。

## 已保留、未當新bug的部分

- 沒有review參數時，prepare對缺parent_population與錯window仍拒；既有`--check`只比既有start/end等欄，沒有因新增planned_end就必然讓舊lock失配。
- 原source calls/contracts仍逐ID/scored/profile/hash核對，prewrite重讀兩個source pins；未見此diff改forecast閾值、Q1/金融尺、排序算法或舊calls bytes。
- Python不帶historical flag時原observation/built_date gate還在；historical分支保原reported/observed/snapshot/built/now鏈的一部分，不可把它說成全無SHA/time檢查。
- 新owner-confirmed note沒有冒稱URL／事前已知。Root已接受本人發布事實；本報不把平台PNG/asof未驗變成未發布。
- 四個changed tests中，三個只有fixture/import closure補齊；唯一新行為test是prepare的23行。Python holiday suite及q2 helper tests未改，沒有這輪新增root/SHA/time/withdraw/live隔離反例。未跑任何測試。

graph先查`podcast-runtime-review`（index2026-10-07），coverage與符號可供定位但不覆此候選；scan/prepare/compute/check等metadata_changed已source fallback。新candidate只在native originals，未reindex。shared context fresh PASS revision91。後續source修正/補驗只能由Root依原作者工作安排，本agent不實作、不apply、不啟第二模型。
