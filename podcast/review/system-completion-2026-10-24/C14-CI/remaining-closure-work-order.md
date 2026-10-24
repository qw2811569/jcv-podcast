# C14 下一窄票：五份 duplicated sealedFutureResearch 的合法休市輸入

狀態：具名 RED 已保存，PROPOSED，不 submit；root 合版判斷後才送。
Owner：下一真 Codex Cloud author；controller 僅派工與驗證。與其他工作者並行，不覆蓋他人、不動 main/controller/其他branch。
依賴：本輪七source候選 b7b32f9fc72bdb0a3cd9bdd6caec879521761bda 未接受；下一 exact seed 必須由 root 判採用後明定commit且push可讀。原 task_e_6adbfedb80188323b25d39a15d5f4b54 READY/full.diff 與原負件保全。

最小新增 source allowlist：
- podcast/tools/friday-legacy-usage-accounting.test.mjs：sealedFutureResearch:29 -> buildCoworkBrief:50，3原cases。
- podcast/tools/friday-recovery-busy.test.mjs：sealedFutureResearch:25 -> buildCoworkBrief:46，1原case。
- podcast/tools/friday-recovery-launcher.test.mjs：sealedFutureResearch:25 -> buildCoworkBrief:46，3原cases。
- podcast/tools/friday-recovery-render.test.mjs：sealedFutureResearch:25 -> buildCoworkBrief:46，2原cases。
- podcast/tools/lib/friday-runtime-resources.test.mjs：sealedFutureResearch:25 -> buildCoworkBrief:46，1原case。

真 counterexample：native-author/friday-full.stdout逐10個COWORK_BRIEF_BLOCKED由真builder/checker拒絕same-day market source、新sessions/rows非空與缺精確recheck。全部case/frames見remaining-closure-failures-author.json，五個immutable source SHA與精確seam節錄見remaining-closure-source.json。本機相同候選full Friday footer另由controller-verify/friday原件補充，不與Cloud環境混算。

只修五個synthetic seams，按真producer/checker契約將10/23臨時休市輸入重建為10/22最後完整市場資料、preclose cutoff、零postclose新sessions/rows、before/after10/22與requiredClosureRecheck精確字串；先改內容後repin所有來源SHA/bytes。保年度calendar原件不變、不假稱年度calendar包含臨時休市；不能變production validator/policy或目標assertions，也不改任一paid/model/provider邊界。

正例：原10case真走過build/check並走完原legacy settled/live-child/missing-usage、producerbusy、reviewernonzero/unknown/live、renderresume兩role、scannerhistory安全目標assertions。負例：假10/23市場、stalepreclose、缺精確recheck與receiptbytes/SHA漂移仍由真checker拒絕；ordinary-session原coverage保持。

Done：Node24.13.1與可用Chrome環境下上述五檔及原完整test:friday-cards同候選通過、0skip，原assertion不削弱；保rawstdout/stderr/exit/Node/runtime/dependency/sourcepins，若Cloud環境缺browser保明確負件而不假綠，controller依原真browser驗證。不重跑GitHub CI/部署/staging/正式；root合版後才同H四required與其他矩陣。
拒收：刪/skip/改expected、回寫原負件、放寬closure/生產gate、importstub/fakehelper、整檔覆蓋已採用source、把setup成功當目標安全分支已測。
Rollback：未採用則棄用新候選diff，原b7source與所有歷史證據不回寫；採用後回退由root依精確commit處理。

後續：本機完整Friday揭示額外20個被遮蔽failure；root已在新30負件上另授權5+2 fixture窄票。此舊5-only提案未submit，新權威工單/seed2acae2b7位於p3-c14-ci-closure-r3-20261024的C14-CI/closure-followup。
