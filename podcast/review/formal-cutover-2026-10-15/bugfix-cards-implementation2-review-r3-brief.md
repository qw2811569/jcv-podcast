你是全新獨立 Claude 工程施工 reviewer，這是同一 bug4 的最後 R3，R1 REJECT、R2 REJECT；禁止再派 agent。不施工、不改 source/test；只可在下列 root 的 podcast/review/formal-cutover-2026-10-15 寫 bugfix-cards-implementation2-review-r3-report.md 與必要新 repro/log。所有 exec 顯式 cwd=root，不能碰舊 bugfix-batch、主 checkout、他人 worktree 或正式機，不 commit/push/deploy，不碰真 EP64、不叫真圖卡模型/Notion/通知。
root=/home/chenkuichen/app/jcv-podcast.worktrees/bugfix-deploy-candidate
先核 pwd/AGENTS/shared-context check；讀本工作樹 INDEX，graph 若無此 worktree 就用 bounded source。既有 P2 launcher 的 runtime root 只讀，任何讀寫範圍以本 brief 為準。
請先讀外部原件（唯讀）：
/home/chenkuichen/app/jcv-podcast/podcast/review/formal-cutover-2026-10-15/bugfix-cards-implementation2-parent-r2-review.md
同目錄 bugfix-cards-implementation2-parent-answer.md、upstream-note.md、review-r2-report.md。
再讀本 root 下本 review 目錄的 bugfix-cards-implementation2-report.md、bugfix-cards-implementation2-review-r3-source.json、bugfix-cards-r3-final.patch。
R2 原 brief 把主責有限ownership簡述寫成「使用者最新明令只需研究卡，其餘永久blocked」是錯誤歸屬，已撤回。使用者原要求是不依賴稿的卡獨立出，未授權合法採用稿後永遠停掉完整 producer。主責 F1b(b) 從未 ACCEPT，不可忽略此回歸。請審真正 F1b 出口、預算、全三組完整審核，不能把研究 partial proof 當整集完成。
最終 source 36 檔（原32+full import helper/test+admission test+full native fixture），HEAD4dfb7da，已合 rescue immutable8975c2e。pin中的9個受保護來源 same_as_HEAD。run-podcast-card-job 保留 rescueAuthority 入口、producerIsBusy/assertCurrent、afterChild，真救援23測試在 core中。run-child/inheritedFd/authority 不改，不混未接受W calendar build/promote/check差分。source pin後停止改碼，請開始/結束重核 SHA。
必審：
1. 獨立 R2 NEW-1、L1。首次綁 owner 現在持 session guard，重讀 marker/18:30/終局失敗/真child ended，不論 completion producer。optional hook 不得截走正常成功 author；guard-lease wx失敗釋自己guard。原 F1反例保持。
2. 主責F1b。真 adoption/version/兩方原文/真步驟證據通過後，研究精確 proof 匯入原 dispatcher，研究 receipt/history/pixels 不變；剩兩組用原lane，不是永久next_action。原 legacy readonly，full-episode同worker子收據繼承已消耗兩輪，cost保留未知，不能reset或新第三輪。scope round1→full round2 或耗盡→原manual repair兩方nonce確認→全三組 gates。全三組未經完整審查仍拒。
3. 原 R1 F1～F8、F5 copy/原 source/gates/成本及救援合成保護不能回歸。新 shared archive 只准 additive extension：勿讓import放寬research的舊scope、raw簽名、canonical、source/QA配置或budget。惡意改預算／receipt／raw／adoption的具體反例有價值。
4. 報告公開列出時鐘/inspector限制，請不要漏看：native沿用MISSED fixture卡片now次日00:30；runDeliveryJob使用播出日22:45的in-window clock port，full卡次日00:40；真runDeliveryJob/採用/signature/version/evidence checker/recording gate，但author inspector注入SELF_REVIEWED_DRAFT。這是工程接線fixture，不是單調真時鐘正式timer witness。如不滿足使用者「真自然流程」必要驗收，請直接REJECT，不能因其明說限制就自動免除。可以找更強 bounded repro，但不允許施工或擴成新平台。
驗證：pinned-core213/213；pinned-native-manual1/1、auto1/1，兩份保存fixture tools36/36 pin一致，author既有ledger shape3/3。原RED logs（NEW-1/L1/F1b）與初期失敗全留，本地報告列路徑。模型為offline合成，不能稱真模型實看或正式完成。優先定點新source/反例，不重開整套28分鐘QA。若要跑native，用單一新路徑 R3_FIXTURE_SAVE=<此review目錄的新fixture名字>；不可覆蓋既有證據。全套browser37/旧core223的R2證據不簽新碼。
輸出第一行 ACCEPT 或 REJECT；必修須有來源行號、具體觸發/反例、最小修法與實跑限制。保存本root的 bugfix-cards-implementation2-review-r3-report.md，stdout印完整結論供wrapper留bugfix-cards-final-r3-last.md。若REJECT，施工者必封存PARTIAL、不修、不R4；若ACCEPT仍待主責SHA接受，不代主責簽字。
