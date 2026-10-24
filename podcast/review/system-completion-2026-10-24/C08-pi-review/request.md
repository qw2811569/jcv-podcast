延續原 C08 真覆核 thread。本人最新指示「繼續作業直到完成為止」已授權續修，原負件及輪次不刪，不放寬斷言。本次是新 native Codex Cloud candidate；請讀真原件、source、current callers並獨立覆核，不沿舊路徑判本次。

Candidate root: /home/chenkuichen/app/jcv-podcast.worktrees/p3-web-resume-r2-20261024
root output (只寫這裡的 review evidence，不改candidate source):
/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C08-pi-review

先讀 candidate 的 podcast/review/system-completion-2026-10-24/C08/review-package.json、source-seal.json、work-order.md、controller-verification.json、controller-native-verification.json、report.md，及 root output/root-pre-review-pins.json。seed c0628ea69c5f2c4d23ecd6937f433562c32adeb7，working diff確為 task_e_6adbff3da8d883238bd22b4b835a9bca native27paths，full398176B SHA eb3262d0bc2f85a15ba65044ac896aa78a80ff2f9d7a617edc95335ca497ebbe。source-only.diff六檔265021B/e4d8fdd1cc7995c7b3989b1bc3267beafbe36f3883c8500ab0ec9de3af7edcfe。root fresh15 pins已exact。

本次六檔：podcast/tools/lib/podcast-web-session.mjs/.test.mjs、lib/podcast-source-freeze.mjs/.test.mjs、run-podcast-author-job.mjs/.test.mjs（後兩個在tools直下）。請核真正原 caller 控制流、不只看export/test。採用前本機 Node24 focused author123/helpers33 全零skip通過；這只是本機fixture，不是真Claude/CI/native/formal。
Node /home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node
無需npm install。依賴用candidate現有mapping，不能修改lock/外部checkout。

重點：
1. H1 explicit historical research SHA：真SIGKILL→合法research+brief更新→跨process/output用原reservation/context/budget與blob續接。省略sources與explicit raw3都必可由原件derived_exact重建，不能重買模型、不能重置r0/r1或跨output唯一authority。
2. 對照controller-RED-explicit-historical.* 的原現象與 controller-GREEN-h1-explicit.*。作者raw/h1-green的journalBefore是在resume後讀且只首行，弱斷言已公開；必讀controller-h1-source-receipt-witness.mjs與其capture-before完整journal prefix驗證，不能借弱作者測試簽append-only。
3. 原三攻擊仍拒絕、原historical witness兩例、fresh current research/recorded/transaction guards不倒退，malformed raw3/self-review不可因歷史捷徑漏檢。
4. current C06/IMAP/method context必保；current-context-preserved receipt與真正source diff核對。正常週三/週五runAuthorJob及sharedfreeze/context／Fri selection→prepare/promote→checker路徑；author suite有模型/inspect/handofffixture注入，另B4/H1真builder/checker，要清楚分層。
5. 實作究竟只是僅H1改進或完整C08source局部可接受，範圍請清楚。所有六pins最後再核固定，禁止source補修或fullCI、financial calls、canonical寫入、deploy。寫 report.md、summary.json，保留實際argv/exit/stdout/stderr與新 witness。
先讀原件，必要時有針對性獨立執行，勿盲目重跑全季；可重用same pins已真focused原件，但至少獨立復核具名H1/攻擊或其他足以判定漏洞的cases。若REJECT，提供真counterexample與行號；若ACCEPT_NARROW也明列未完成真帳號/native/整合CI。共享環境fresh86 PASS，不碰CI HOLD/VM。
