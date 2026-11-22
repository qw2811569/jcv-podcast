# 10/28 Desktop 與原驗收門

2026-10-27；只讀核原件，未跑測試／模型／網路／環境操作。**舊 grouped `_unit` 缺陷已被後續修正取代；正式部署仍未通過。** 可獨立交桌面往返證據，不能因此宣稱原73／M2／正式排程完成。

路徑簡寫：`R2=/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024`；`A=R2/podcast/review/system-completion-2026-10-24`；`E=main/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022`；`D=main/podcast/review/system-completion-2026-10-26/desktop-ready`。main 為本 repo。

## 舊 B3 現況

- `A/progress.md:59`、`A/closeout-audit/current-authority-correction.json` 已明確撤回「cc910 仍是現行 bug」的判定。本次再讀 `E/latest-source6/foreign-runtime.stdout`：真 file-CAS 注入後 `managerCallsAfterForeignDrift=[]`、`nextManagerMutationStopped=true`，seq9 durable、foreign bytes/inode 保留；這是 private real-FS／synthetic-manager，非完整 native。
- 本次逐 byte 比對 R2 Native6＋SOURCE／NATIVE manifest 全8檔，均等 CI6 `ee1f967dab3a0c369d6616fac52178a30d437eaf`。`scripts/friday-operator/native_adapter.py:88` 使用 `closed_apply_table`，unit-file CAS 與 reference 各自成列，無舊 `def _unit`。不用再派原拆 `_unit` 修碼。
- `E/CI-sixth-native-consumer/final-ci-acceptance.json` 真四 required＋原 native CI consumer PASS，但欄位 `nativeApplyOrStagingOrFormalAccepted=false`。原 M2／B3 負件保留歷史效力；新整合不能借 CI6 替代自己同樹完整 CI。

## 必經與可分交

| 交付／門 | 對10/28的實際關係、owner及下一步 |
|---|---|
| Desktop 新集正常製作 | **必經且未閉**。Root／Cloud 串行 K→P0 reader/grant/STARTED→原研究 checker/guard/transaction→原 writing packet identity→raw3/lineage→B。K 最新 ERROR／final RED 待離線審，不能以舊 foundation 局部綠代接受。原生回件能力 probe 已提出一次；沿既有回件，不重問三步／Drive16。見 `D/work-plan.md`、`native-mailbox-flow.md`。 |
| 真 provider／Drive 往返 | 可先獨立核 bytes、SHA、IDs、同 run 與 UNKNOWN 恢復；Root／transport owner。現388B Doc／273B raw 雙端證據只證技術傳輸，formal write0，不證 Desktop 同 run 研究→續稿或原 consumer。不得繞開寫前 ownership。 |
| 最終 source／同樹 CI | **安裝／合併前必經**。Root整合、原Pi覆核、CI owner：原 calendar producer→own B/range→issuance→MISSED/STOCK 正常鏈與各 fence 仍須閉；新 Desktop／Apps／CI delta 同一最終 tree 跑 fast/friday-cards/bug45/operator、封件讀回。H1／focused／CI6 不代 H2。見 `remaining-normal-flow.md`、`D/ci-native-trial-plan.md`。 |
| 原 native 安裝與完整交易 | **正式接線必經，非週五才驗**。Root／P3安裝owner：fresh host、實體 `.git`、真 config/批准SHA、六 protected、原 producer lock、同 artifact；Root TTY／bootstrap／F5 fixture／批准 baseline digest／兩 fresh provider release review／INDEX_ADVANCE→apply→fresh restore→close。Done 仍是 COMMITTED→RESTORED→RELEASED。`E/native-stage-sixth-20261023/native-install-handoff.md` 只有當時缺件與 preflight，未 invoke native entry；host/缺repo 是10/23快照，不冒今日live。 |
| 73 #65/66/68–71、M2 正式門 | 保 SAME_TREE＋NATIVE_B3＋FORMAL：ignored碰撞、physical Git root、真 lease/FD/inode、禁止 clean filter、foreign index、rollback 保全均需完整 native caller 原件。K 的 writer mutex／transport journal 不是這些部署門。Root依 `A/closeout-audit/{report.md,matrix.json}` 逐ID掛證，不用一個新 helper 勾全案。 |
| P2／手機／本人採用／Notion | 真手機／可信actor／supervisor 由原P2 owner交同版 installed 鏈；這是手機交付門，不是獨立 Desktop draft 的先決。新正常集走原 `run-podcast-delivery-job.mjs` 採用／錄前／唯一Notion頁全文讀回，不能塞進僅episode65的 `ep65-flow-adapter.mjs` 或重開已錄集。本人真採用／手機與通知各留原件。 |
| 自然時窗與錄後 | 週三17:30／18:15錄前、真正通知及手機送達須當時原件；10/30 MISSED／週五21/22自然事件、錄後回饋可後驗，不能提前簽。也不應阻擋先交合格 future candidate；future 不進當日 inbox/正式通知。原73 #73 current receipt／完成通知門仍保。 |

## 真接縫與最小下一驗證

目前沒有證據需要再次修舊 Native6。當天的 source 接縫是 **原 producer→寫前持久 owner→自足 P0／同 reader→研究原 transaction→真 web writing packet→原 raw3 lineage consumer**；mailbox/codec 及真 Desktop 能力亦未實接。沿現串行 ownership 收斂，不平行改共享 helper、不啟舊 queue／排程。

正常 fixture／真 Drive／真 Desktop 可分層交證；要升正式，仍須最終 source 與 H2 接受後，在合法原安裝完成上述 native 全交易。原 file-CAS foreign 注入應在新最終 installed 版本保完整 Capture，證下一個 Load/Ref 前停且 foreign bytes/inode 原樣；不是只再跑 synthetic probe。現無新 source 修票／額度建議，舊 cap／RED 不重置。

`R2/deploy/systemd-user-formal/jcv-podcast@.service` 真呼 `run-temporary-vm-lane.mjs --mode production-vm`；該 reader 核 host/config/manifest pins。原 operator 的 OLD十 lanes 包含 author／recording，另加 Friday deadline，所以原 native 安裝門不能一概稱「只影響週五」。

權威順序：交付 board（10/27更新）→`A/progress.md`及上述 correction／真 E receipts→`A/closeout-audit/final-readiness-84ee/readiness.md` 的原 release 程序→本輪 D 真原件。Graph generation10/7，native檔 missing／tools excluded，依精確 source fallback；未重index。此檔不更新 board／progress／原73，也不把仍缺的正式原件寫成已通過。
