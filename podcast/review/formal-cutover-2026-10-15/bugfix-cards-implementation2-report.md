PARTIAL — R3 REJECT — 本輪已封存，無雙方 ACCEPT

封存時間：2026-10-16(Fri) 22:39:08 +0800。最後一次 fresh Claude 工程 R3 判定 REJECT，launcher exit=0、tee exit=0，原始輸出完整保留於 bugfix-cards-final-r3-last.md（與 raw.log bytes 相同）。36 檔與9受保護來源在審查後仍與 pin 一致；沒有審後改源碼、未做未審小修、不開 R4。

必修缺陷（以獨立報告為準）：
1. R3-1 HIGH，run-podcast-card-job.mjs:866–887：研究 scope 尚在 REVIEW_REQUIRED/待修復時合法採用稿，wrapper 只 check scope 然後 INPUT_BLOCKED，研究原第2輪與完整 lane 都不可達。獨立反例對照組成功、採用組失敗。
2. R3-2 中高，run-podcast-card-job.mjs:943：stale guard lease 回收讀到 :948 才宣告的 leaseWritten，TDZ ReferenceError；連續 tick 都無法回收。此為本輪 L1 修補誤改造成的回歸，未在審後修改。

時鐘/inspector驗收缺口仍未補齊，不能把已通過 fixture 當成真主筆補寫→採用→研究/完整卡接續的單調時間自然流程。

保留已有局部成果：主責未接受 F1b；R2 NEW-1/L1與舊F1～F8反例、rescue保護已通過既有子集，但不能因此稱bug4全修。獨立R3 core231/231、rescue23/23；新增R3-1為1/2、R3-2為0/1。低嚴重度的收據刪除重開額度、import.attempts等值檢查缺失及ops呈現差異，詳R3報告。

最終原件：bugfix-cards-implementation2-review-r3-report.md、review-r3-raw.log、review-r3.exit、bugfix-cards-final-r3-last.md、bugfix-cards-final-source-pins.json、bugfix-cards-r3-final.patch、兩份pinned native fixture、所有RED/失敗/複審repro/log。正式、他人工作樹、真EP64、Notion/通知未操作；無commit/push/deploy。本工作樹staged source是被退件候選，不可當可部署版本。

以下保留釘版時施工報告，狀態以上方最終退件為準。

---

R3_CANDIDATE_ARCHIVED_REJECTED

bug4 同一邏輯任務最後 R3；非新三輪。更新 2026-10-16(Fri) 22:23:33 +0800。原 R1/R2 及主責退件在 /home/chenkuichen/app/jcv-podcast/podcast/review/formal-cutover-2026-10-15，保持原件唯讀。唯一 write root 為本工作樹，所以本次報告、patch、pin、review/exit/last 全在本工作樹同名 podcast/review 子目錄，沒有回寫主 checkout。

## 已撤回的錯誤歸屬
R2 brief「使用者最新明令只需研究卡、其餘永久 blocked」並非本人原話，是施工簡述誤歸屬，已撤回。主責未接受 F1b(b)。原要求是不依賴稿的卡先獨立出；合法採用稿後其餘兩組仍須原 producer 繼續。當前改為精確研究證據匯入完整 lane，不能將 partial proof 當整集完成。

## 最終候選
HEAD 4dfb7da9e6fffd529f9940cce5b04230d41c19d0，合成基底包含 rescue 8975c2e。最終 pin：bugfix-cards-implementation2-review-r3-source.json，36 檔；bundle SHA256 fbb7ba658194901ab3bb08906ff9d19abcd2efe0e1f25f3584605ee9db1f7437。救援 authority/run-child/author/delivery/tick/calendar 三檔等 9 個受保護來源全部 same_as_HEAD=true。未修改 production-recovery.md 的原有差分、舊 W calendar helper、正式或 EP64 內容。沒有 commit/push/deploy、真付費圖卡模型、真 Notion 或通知。

NEW-1：初次 owner bind 移到 session guard 內，重讀 marker、AUTHOR_CHILD_FAILED、18:30、child finished/group_gone 並核真 pgid。任何 completion producer 一律同條 admission。保留原 optional API，但不再允許它繞過終局失敗/guard。L1 lease wx 失敗在 finally 釋放自己取得的 guard；不刪別人的 guard。保留 F1 原反例。

F1b：owner 不改、不刪，研究 scope receipt/latest/log/usage 原件不寫。稿件須通過既有 inspectDeliveryEvidence 的當版完整採用/雙方原文/三階段執行/版本/快照等驗證。相同研究 scope 先走真 --check 驗原 producer/雙審/raw/nonce/來源，再在共用 card writer 內封存精確 research-import.json。完整 lane 在 data/card-jobs/ep*/full-episode 沿原 runCardJobInternal 執行；共用同把 writer，沒有新 timer/runner。保留 legacy latest，因研究回執綁它的 exact SHA；完整 lane 只製作剩餘兩組，審核與 gates 看全三組。shared source/process/visual/QA 原件先 wx archive，current 只准保留原 scope 的 additive extension；研究像素、HTML、card-data、canonical、原 raw reviews、receipt/usage 仍 exact。原來源延伸走既有 check-card-source-alignment --scope-extend 雙方收據，不洗 receipt。

完整 lane 繼承研究 scope 已消耗的 episode attempts；不回零，拒絕 attempts/history/inheritance 倒退。scope round1→full round2；兩輪耗盡→既有 manual repair + 兩方真 nonce confirmation + 全體 gates，無第三次 draw。full subject CLI 為 --full-episode-subject epN。manual confirmation 計數在啟動前持久化，最多原上限；原 scope 費用分開 readonly，新 remaining_cards 另入帳，缺費用仍 null。

Rescue 整合：私有 rescueAuthority 在讀輸入前仍由 requireEp64CardAuthority 核驗；原 producerIsBusy/assertCurrent/afterChild 及原著保護保留。正常入口的週末 cutoff 保留，rescue 不是一般研究 bypass。

## 真 RED -> GREEN
- NEW-1: bugfix-cards-r3-admission-red.log 為正常成功流程 owner=true/永久截流；green 及 pinned-core 對同反例 owner=false。
- L1: bugfix-cards-r3-lease-red-final.log 在 baseline 真 ENOSPC 注入後 guard BUSY；green/pinned-core 可再取得 guard。
- F1b: bugfix-cards-r3-full-red-final.log，已通過真 adoption evidence、research scope VERIFIED 的 baseline 仍 FULL_EPISODE_IMPORT_REQUIRED。新 native manual/auto 接原 producer，三組 gates 成功。
- 所有初期失敗 logs 留存（包括缺第二目錄、缺 data-role、錯底色，以及 rescue 整合最初兩個回歸）；未將它們算 GREEN，沒有放寬 gate 或舊斷言。

## 最終實跑
- bugfix-cards-r3-pinned-core.log：213/213，exit 0，含原 runner、producer、cost、R1反例、NEW-1、L1、import與 rescue 23。
- bugfix-cards-r3-pinned-native-manual.log：1/1，exit 0。研究已成功、原兩輪已耗盡→runDeliveryJob 真採用與既有版本證據→full dispatcher 額度拒絕（0模型）→只補剩餘兩組→未完整審查不能綠→兩方 nonce confirmation→全三組 source/process/visual/browser QA/forecast gates→CARDS_VERIFIED。手動原件被追加 bytes 後 --check 拒絕。研究輸出/receipt/log/usage bytes 不變。
- bugfix-cards-r3-pinned-native-auto.log：1/1，exit 0。研究 round1→同樣稿件採用→完整 lane 只用剩餘 round2，原研究不重畫、不重買。
- bugfix-cards-r3-author-ledger-shape.log：既有 runAuthorJob 受控補寫成功、非零失敗及 writing source SHA 三條 3/3；原 author source :950 child terminal/:958 event/:968 AUTHOR_CHILD_FAILED/:1135 writing brief SHA 與 derived proof 對齊，沒有改 author。
- 兩份 native 保存 fixture bugfix-cards-r3-pinned-manual/、bugfix-cards-r3-pinned-auto/；實際 fixture tools 36/36 SHA 與最終 pin 相同。各自有全套 raw/receipt/source/圖片。舊 core223/browser37/R2證據仍在原目錄，但不作新 source 的簽字。

## 實跑限制（請 reviewer 實質裁決）
全部模型由明示 offline fixture 替換，簽名不代表真人/真模型看圖，未知價格保留。native 的 card renderer/producer/五 gates/disk/prod-lock 都是真程式；delivery 走真 runDeliveryJob、採用、signature/version/evidence checker 與真 recording-ready（合成稿預期未過，未進 Notion）。delivery 的 author inspector 注入 SELF_REVIEWED_DRAFT，沒有聲稱真稿已可錄。
本輪沿用 MISSED_ISSUANCE 原 fixture，研究卡 producer 的 now 為次日 00:30；delivery 使用其既有播出日 22:45 in-window clock port，然後 full card 為次日 00:40。這證明來源/採用/producer/額度/gates 接線與原件不變，不是按真實時鐘單調推進的整條正式 timer witness。沒有為繞過 delivery 截止改 author/delivery 原碼。若主責 F1b 必須此時間單調自然 witness 才收，這仍是驗收缺口，請直接 REJECT，不能隱匿此限制或宣稱全任務 ACCEPT。

本候選 source 已釘版停止修改。只送最後一次 fresh Claude 工程 R3；若 REJECT，封存 PARTIAL，不改碼補小修、不 R4。即使 Claude ACCEPT，仍待主責 final source SHA 接受，不能自行宣稱雙方 ACCEPT。
