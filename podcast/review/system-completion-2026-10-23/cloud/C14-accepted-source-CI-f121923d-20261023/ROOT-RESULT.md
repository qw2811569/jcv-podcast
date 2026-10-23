# C14 accepted subset：必要 CI 未通過

凍結來源 H `f121923dbff2d12d067d3d3b47c8538159008307`、T `c98f4b6ef34b0a10e0a631ca814743128884f951`。root 結論 **REJECT：required jobs 已有真失敗**。C06 extra 的窄 source 接受仍成立；它不是整合 CI、B3 native 或正式上線接受。

## 本人已授權的一次 source CI

| run | job | 名稱 | 已回收原生結果 |
|---|---|---|---|
|39970356054|120471084575|fast|16:20:05Z queued／runner0／null；無終局 log|
|39970356054|120471084014|friday-cards|FAILURE，788 tests／733 pass／55 fail，runner150|
|39970356054|120471084348|bug45|SUCCESS，1118／1118，0 fail／skip，runner154|
|39970361264|120471105354|friday-operator|FAILURE，Native trust contracts，runner151|

四個 jobs 各 attempt1，完整 log／metadata 原件在對應 job-ID 目錄。operator 的56 methods 中，報告為10 failure＋6 error，11個 distinct affected methods；不能把重複 report blocks 算成不同缺陷。後續14套與最終 witness step 沒執行。bug45 的 checkout witness step 成功是該 job 的觀察，root 沒用它代簽四份完整 row／seal。

## 自動 PR CI 與 root 重疊派送

同 H 的 push 早已觸發 PR workflow；root 手動送出前漏查造成重疊，責任與原件保留在 `root-dispatch-overlap-disclosure.json`。沒有用取消、rerun 或改 H 重置這件事，沒有開 I3。以下與原手動矩陣分列，不能拼綠燈：

| 自動 run | job | 名稱 | 原生結果 |
|---|---|---|---|
|39970058021|120470059543|fast|FAILURE，1879 tests／1780 pass／99 fail，runner148|
|39970058021|120470059856|friday-cards|FAILURE，runner149；此補充 job 未另取 full log|
|39970058021|120470060095|bug45|SUCCESS，1118／1118，runner153|
|39970058002|120470049384|friday-operator|FAILURE，runner157，16:16:08Z完成；Native trust contracts仍拒CI_M1_FAST_DRIFT|

PR fast 原生 checkout log 的 merge commit M 為 `b705e96484b33f6ab376da304eb0390d8313a308`；server Git metadata 的 parents 為 base `ee1f967dab3a0c369d6616fac52178a30d437eaf` 與 H，U=T 已核。這個 server binding 不是後續被 skipped 的完整 CI seal。

## 只讀診斷與尚未啟動的修補

- Friday：54個 case 在 synthetic 日期改為10/23後，仍帶普通交易日 postclose 輸入，被真 builder/checker 擋下；另1個 isolated preview copylist 漏兩層 imports。具體四 test/fixture paths 與正反例在 `../C14-friday-CI-failure-readonly-20261023/REPORT.md`。未走到的原 assertions 不算通過；不放寬休市規則／validator。
- Operator：H 的 fast job 加入 Skill step，與受保護 M1 body 不同，真 `native_trust._verify_ci` 先拒 `CI_M1_FAST_DRIFT`；正式 `verify_release` 也呼叫此 gate。故不能全歸測試 fixture。候選僅研究 workflow 中 Skill 檢查的擺放，須保 protected M1／native trust／SOURCE 與原 assertions，見 `../C14-operator-CI-failure-readonly-20261023/REPORT.md`；尚未選定 placement 或實作。
- Fast：99個 failure blocks 都在 post-close-trigger test。F1 是 isolated copylist 漏 imports；F2 獨立保留11個 witness state 實際改動，其中8個 explicit consumed 保全 cases。當下不完整 deployment 的錯誤路徑先寫 latest，再遇 import failure；完整 canonical/native 適用範圍未實驗。不能把未來 F1 轉綠當成 F2 關閉。詳 `../C14-fast-CI-failure-readonly-20261023/REPORT.md`。

三份報告皆純讀凍結 source／真 logs，root 已逐 manifest 接受為診斷，**source 修補0、測試重跑0、Cloud／Pi補修0、I3=0**。新的修補工單均 NOT_DISPATCHED。

## 完成界線

H/T／原 SOURCE28／native36／Permit／job45／loaded50 不變；source branch 保持凍結。本輪沒有四 required jobs 全通，因此不做新的完整 source archive／server readback，不解鎖 B3/native、staging、正式切換或自然通知驗收。沒有為本輪開 staging、部署或改正式 writer。CI runner 本輪確有執行 jobs，排隊不能推論 VM outage。

C04/C05 事件 R1、C08 最後 extra 仍 REJECT；未採 source、既有 C08 WIP 保全、額度不重置。未啟動缺口工單分別在 `../C04-C05-event-runtime-R1-rejected-next-work-order.md`、`../C08-owner-extra-historical-resume-rejected-next-work-order.md`。人工 EP66 TXT 保護照舊，不倒灌新的錄音門檻。

結果另存獨立 evidence ref，parent H；該 ref 的報告與新圖解網站內容是 H 之後的交付證據，不稱它們受到 H 的 CI 背書。帳號設定本人仍「尚未完成／不確定」；網站發布不代表本人帳號設定、Google Drive 或私人交換區已接通。

16:13:43Z bounded watcher checkpoint 已保留原生 metadata／逐檔 SHA，見 `watcher-checkpoint-20261023/REPORT.md` 與 `watcher-checkpoint.json`。只結束自己的唯讀 observer，兩 jobs 自然執行，沒有取消。15:59 runner156 busy 是較早快照；最新 auto operator 已由原生 runner157 開始執行，不能把舊快照當目前所有 runner 狀態。

root在16:20:05Z只做一次最後metadata讀回：manual fast仍queued／runner0／null；auto operator已terminal failure，job120470049384的full原生log另收回job-ID資料夾，Native trust contracts仍拒CI_M1_FAST_DRIFT。這不改原手動矩陣或root REJECT，也沒有追加poll loop／source修補。
