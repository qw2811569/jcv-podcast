# 10/22 本輪收件：Git 已同步；R2 候選 REJECT

Git 圖的本機／遠端分岔已完成 merge 並推送 `0fc991e5bb5d517f790adc12b54345b51a86b205`，ahead0／behind0；原 22 份 dirty 檔與原收據的 bytes／inode 保全。備份分支 `backup/podcast-before-sync-20261022` 保留，沒有 force push。詳見 `git-sync/remote-final-readback.json` 與 `git-sync/preservation-current.json`。

Claude CLI 已由 2.1.301 更新至 2.1.306；本輪使用真正 `anthropic_cloud`，session `session_014ssXXWA8Muu1wDgc3uyMPS`，沒有本機推論。最終程式與報告為 `eaea2bf11ab4a7b8a22407b2893d100b4cb7fdfc`／tree `c918f167f43ae58482372d7a714d7004db6acd0f`，保留在 WIP 分支，未合 main／M2，未開新 PR／專用 CI／部署。

## 本輪實際修好的窄差分

- 原 new unit file CAS 後 foreign runtime 注入已轉綠：第一個 file outcome durable、root 獨立重播 HELD prefix、zero-I/O18、foreign bytes／inode 等身份原樣，後續 Load／Ref／Unref 皆零。見 `T1-final-unit-boundary.json`。
- 返回的 sealed INTENT `beforeSubject` 被竄改時，在第一個 Ref 前拒絕，manager calls=[]。見 `T1-checkpoint-2-intent-tamper.json`；adapter／transaction hash 與最後候選相同。
- 單 Ref／單 Unref、原 holder bus／FD／epoch／current props、fresh restore leg 與 root 逐步 accept 等工程已具體交回；私有 sealed helper 的 missing→Ref→Start／Stop→cached ABSENT→Unref／GC 正例也有原件。這些不代完整 native。

## 候選不能接受的兩項實證缺陷

Pi final 原件判 **REVISE**，root 已在同版用實際 caller／helper 重現，來源 bytes 未改。

1. **B1：root 沒核對真正執行的 referenceSpec。** action 仍是批准的 recording-preflight timer，backend spec 卻一致換成 postclose timer；root hook 放行，實際先送 `RefUnit(postclose)`，之後 predictor 才以 `REFERENCE_SPEC_INVALID` 拒絕。還缺 root 對有效 unit／Ref-Unref／leg／acquire pairing／GC／source／causes 的副作用前獨立比對。
2. **B2：讀 manager 後到 Unref 前未重驗期限。** helper 的合法 ListJobs 回覆期間令時間由 1.0 跨到 3.0，deadline=2.0；仍在 3.0 送出 Unref 並接受。需要在 `bus.unref(unit)` 緊前重驗期限。

見 `pi-T1-final/pi-review.md`、`T1-final-pi-counterexamples.py` 與 `T1-final-pi-counterexamples.json`。反例腳本 exit0 表示「兩個 bug 均成功重現」，不是產品 PASS。

## 尚未獲准的原生與來源界線

真 reader 的 C1 拒絕會擋住受控 N「file-only CAS 已完成、尚未 Ref」的完整 after-Boundary；原 PROPS12 的不適用欄位等值、loaded Environment／allLoadedPins、真正批准 baseline 也未證。沒有將 LoadUnit 改稱 getter、製造 loaded pins、改 Capture／SOURCE28 或重批 baseline。

SOURCE28 及 `nativeAllowed:false/formal:false` 保持；本候選未受接受，因此 **不重 pin NATIVE-SOURCE 或 runtime manifest**。不能把 synthetic manager、私有 helper 或本機 component 測試升格成 NativeSession／D1／D2／D3／正式寫入。

## 驗證收據

最後同版六套回歸已完成：adapter25、transaction31、capture29、canonical restore22、typed restore22、native元件110，全部 exit0／0 skip，source-before/after exact。逐檔命令、時間與 log SHA 保存在 `T1-final-receipt.json`；各套有重疊，不加成 unique 或完整 native。現有測試漏掉 B1／B2，額外的實際 consumer／helper 反例已重現，所以候選仍 REJECT。

前版 5172 的 typed7 曾 6過1失敗（`LEASE_KERNEL_LOCK_IDENTITY`）；同 source 單正例診斷97.679秒通過、events=[]，原因未重現，兩份原件保留，沒有放寬檢查或改稱環境問題。

本包已用完一輪施工及一次定點修正。依 `R2-remaining-work-order.md`／v2.1 的有界交付，本輪保存具體缺口封存，不再追加同題派工或 wrapper。後續須先處理 B1／B2 與必要反例；完整 native 的 C1／契約／baseline 另有其明確 gate。全 repo、whole B3／R2 仍未完工。
