# Phase II＋B：私有產品 Source-only Cloud 工單（Root 派工前草案）

狀態：`PREPARED / NOT_DISPATCHED / UNADOPTED / READY_UNTESTED`。本檔是 Root 審閱後派給**一個真 Codex Cloud 作者**的工作指令；本次 metadata 準備沒有提交 Cloud，沒有 Source、測試、模型或 CI 執行。不是 R actual execution、不是 Source acceptance、不是 ownership handoff、不是執行 GO。你不是唯一作者；只改以下九個 owner，保留其他作者／main／R2／K2／P0／獨立 T／舊 cap 與全部負件。

## 入口與不可變依賴

實際 cwd 是 Root 所給 seed 的 Cloud checkout；所有所需參照必須能在該 checkout 讀到，**不要使用舊文件中的開發機絕對路徑**。先讀本工單，以及同樹 `podcast/review/system-completion-2026-10-26/desktop-ready/cloud/desktop-phase2-b-product-source-only-preparation/reference-contract/index.json` 與 `expected-inputs.json`，逐一讀其 mandatory references 全文。

唯一 P0 私有上游 input commit：`bd3406f9da2e8836993f8f8c7dcbc2597b2a4664`，tree `9cfe396fb966bc5838fcdb1154266c363470ac63`，dependency `5a353ce4d435b9415000db6fa9ec4c89e3d36886`。W 是 106240B／SHA256 `b3a99aaab18f8b0f984c20c5bf39187e62046aaaf72ed91ca06adb91edf36edd`。這是 **WAIT_ROOT_FULL_SOURCE_PI_REVIEW 的未接受依賴**，不可稱 accepted K/P0 或接替舊 owner。preliminary seed 只在此 input 上加入只讀參照／獨立 T3；沒有任何 R 產品修改。

Root／Pi `triad/parallel-source-preparation-order/report.md` 已允許私有 Source-only 準備先行。它只解除「任何寫碼都等 K」的排程限制；K、P0、獨立 T 真接受與停止作者、完整 Source 覆核、新 Root 執行 GO 仍是 R 執行／採用／handoff 硬門。任何上游 delta 都令本 candidate 保持未採，須重釘依賴並覆核 exact delta；不套用舊相容性結論，不覆寫 BEFORE 或 failed tree。

## 九個產品 owner（封閉 allowlist）

1. `podcast/tools/lib/podcast-native-writer.mjs`：在現有 P0/K 真實機制上接 ABI 的 Phase II v5；保全部 v3/v4、原 fixed fd／intent／guard／mutex 與既有合法流程。
2. `podcast/tools/lib/podcast-native-phases.mjs`：薄 phase coordinator／public read/state；research 保既有 Q 與 P0 正常流程，writing 依 ABI 接 W，不先拿外層 P mutex。
3. **NEW** `podcast/tools/lib/podcast-native-lineage-validation.mjs`（L）：抽取同一原純 lineage／derive／merge body；無 IO／clock／W／P／Inbox imports，原 Inbox merge 出口以 re-export 保留。
4. **NEW** `podcast/tools/lib/podcast-research-transaction.mjs`（T）：從原 Inbox 抽出實際 research transaction body，legacy/native 共用；legacy DI 留在 legacy lexical closure；native 沒有 caller targets/checker/callback/approved。
5. `podcast/tools/lib/podcast-web-session.mjs`：保 legacy public ABI／原 checker 與 manifest；唯一新增 checked internal export `runWebNativeDomain({domainHandle})`，只 dispatch prepare-writing/stage-writing-raw3。
6. `podcast/tools/run-podcast-inbox-job.mjs`：共用原 research T；按完整 B ABI 新增 `consumeNativeAuthorCandidate`，共享一個原 private writing body，不能另造 transaction 或 generic public envelope API。
7. `podcast/tools/run-podcast-delivery-job.mjs`：僅原 plan 所需固定 lineage／guard／stage→canonical 接線 hunk；不改日期、錄前保護、正式寫入／Notion／通知政策，不讓 B 自動交付。
8. `podcast/tools/run-podcast-production-tick.mjs`：僅原 plan native policy 的一次有界 step／已驗 candidate consumer 接線；保 production lock 釋放與原 inbox default DISABLED。尚缺真 mailbox caller／ABI 時具名報 HELD，不偽造 module 或成功回件。
9. `podcast/tools/run-cowork-handoff.mjs`：**僅固定 mechanics 接線 hunk**；保原 producer、role、business checks、legacy public options／DI／outcomes，不改全檔政策。

原 plan R 表曾含 Q；後採完整 ABI 明定 Q unchanged，並新增 T。因此這九檔以 **T 取代 Q 的可改 owner**；`podcast-native-research-packet.mjs` 是唯讀 pure validator，不得成為第十檔。所有其他 Source、native M／mailbox／codec／Apps SDK／Skill、formal、registry、package、原 producer helper／checker、controller、test／expected／Root metadata 一律唯讀。不新增其他 helper、公用泛型 IO/effect/callback、第二 authority/journal 或 stub。必要 caller／ABI／owner 缺口先交 Root：具名檔案、真 caller→consumer、缺的 exact keys／hunk、已完成差異，回 `HELD_SOURCE_DEPENDENCY`；不得擅補或用假成功讓正常鏈可達。

## 命令硬上限：本票作者最多 40，所有 Source 執行為零

作者最多 **40 次 shell command invocation（成功、失敗、Git 及 metadata 命令都計入）**。第 1 次就建立逐次 ledger，記 sequence／exact command／UTC／exit／purpose；保留原 Cloud 平台工具呼叫原件。`sh -c`／heredoc／腳本不隱藏內部命令：每個執行的子程序亦計入 40，逐一列出；不要用批次腳本洗額度。純 shell 內建讀文字／重導寫檔也占該 invocation。reserve 足夠額度交 full diff／pins／ledger；不因 rebase、重啟或 metadata 錯誤歸零。若額度不足，封存差異與具體缺項，停該票。

只允許 shell 讀檔／逐段 `sed`／`rg`、Git 本地 read/diff/add/commit、文字編輯、SHA256／byte counts 與 metadata 回件。metadata-only Python 若用，只能讀／寫 bytes、JSON 與 pins；不得 import、載入或呼叫任何 repository Source／tests／controller，也不得用 parser/AST/compile 模擬驗證。Node、Python Source execution、AST、syntax（含 `--check`）、compile、import、probe、suite、fixture/controller/bootstrap/capture/admission、安裝／build 全部 **0**。不得啟動服務／provider／其他模型或 Cloud task／子作者、網路請求、CI／PR／push／deploy／publish／正式寫入；既有這個 Cloud 作者本身不誤記成「模型零」，限制是作者**不得另啟**。

此 40 是 Source-only 控制面上限，**不是** dev/final 次數。原 R「建議 4 dev＋unique final 1」仍未授 launch；本票沒有可用的產品／test 執行額度。原 K／P0／Raw／old T／CI 的 UNKNOWN、RED、退休與已用額度全部永久保留。本工單不得新增、重置、退款、借用任何舊 dev/final。即使全部 Source 完成，也停在 READY_UNTESTED。

## 必讀的完整契約與原碼

以 reference-contract/index.json 的完整 bytes／SHA 封版為準，不以摘要代替：原 `desktop-phase2-b-mailbox-current-plan.md`；Root ABI addendum **JSON 62777B／951229629d631786b0778df2a76e537b7a0e6c0deea50ea53f5ee2edde1307ce** 與 MD 全文；B consumer addendum **10122B／4b23a6c8bfc70291c8d8392016752f7a6db01e27da63d2b25b027652f86b6c9a** 全文；原 Pi ABI／T／排程報告；全部 P0 原 Root contract／正常案例／typed policy／selectors（已在上游 seed）；T3 三檔全文與原 24 cases／observable map／revision3 Root disposition。

T3 三檔只是凍結的獨立 Source 參照，沒有 BEFORE／framework execution 接受：test `d0aebb6cfb67bc321cf0a7c53ce4d37940847998016985fbbaf5d18fd153aa72`、fixture `f521b21359529723a972a2534a5b72cdf7571c628357725b0859a71771be0963`、worker `7ef053fe84a1b430625de138e86832e669cf73e80c895867a14ad1b1c104f395`。24 IDs、2 goldens 與 full failure-boundary assertions 都是唯讀，作者不調測試／oracle／expected。舊 P0 W10 allowlist 不改；Phase II W15 與 exports assertion 的未來 test 演進仍由 Root 另封，不得自行改舊 assertion 或用它阻止新 ABI。

reference-contract/original-source/ 內封入原 commit `253d09f412787dada6f40c2c589a89b42096596b` 的具名完整檔案，作原 body／helper／business 規格參照；不是恢復舊版本或重寫已有 P0/K。當前實際 canonical Source 仍以 bd3406 上游為底。

## 必須能從實碼追通的同一正常鏈

同一真 request → 原 P0 begin durable intent／原 producers held-fd／完整 Q＋P read → SOURCE_FROZEN consume SAME begin intent → 另一 OS grant/start → **同 provider** 研究回件 → 原 T pre/postchecker＋guard/marker 真採用 → W research receipt/event/record/full readback → own cleanup → 原 writing prepare/export/read 的 **同一 P1 ID＋原 manifest bytes** → 原 raw3 r0（及合法 exact-parent r1）→ L 全件 lineage → COMPLETE → B 真驗 current candidate。grant 永指 P0、current packet 是 P1，沒有第二 grant/start／provider／writer。完整合法正常流程要能成功，不能只會拒絕。

W／P／Web／T 的 closed keys、返回 shape、fixed method tables、逐 operation refs、receipt、v5 record16/read17/event8/transition10/intent15 全照 Root JSON。v3/v4 原 history 不倒改、不塞 null 或另開 namespace；P phase state12 與 research/writing reader 都完整驗原 authority／parent／packet 全件。

W-only WeakMap 同一空 frozen handle 綁 PID／physical root／writer／permit generation／operation／cursor／inflight；每個真 leaf 效果前與 await 後，都 fresh check 並透過同 held fd／parent 做實際 IO。拒 forged/clone/expired/reentry/out-of-order 時，整個 causal invocation 含 async descendants 零效果，不用 detached promise 偷跑。所有 exact NOOP 先完整只讀重驗，0新 handle／intent／producer／event／record／status writes。

T seal 不等於 W accepted；guard／marker 必須跨 W research receipt→event→record→完整核回，才進私有 `R_W_ACCEPTED_VERIFIED` 並 controlled finalize。完整 own cleanup-only recovery 必須真可完成、0 producer／0 re-adopt／0 duplicate event；部分或 foreign evidence UNKNOWN 保全，不按 absence／PID／age 重建。SourceCritical／structured UNKNOWN 保**同一實例與 cause**，先 poison／throw，再談任何 catch/finally；不 rollback/status/stage/release/archive/成功 append，不讓 cleanup 次錯遮主錯。只有私有判定 ordinary failure＋全 target 真 own before/after 才能 fixed rollback，仍 HOLD。

raw r0/r1 在首次 reservation 前用合法原 request_id；r1 exact r0 parent、同 writer/P1/root 與 cap，r2 拒；舊不合法 immutable history 只能 WAITING，不重 ID／envelope／counter。COMPLETED NOOP 只認完成所釘 exact revision＋parent＋reserving ID＋raw bytes＋context＋lineage＋provider＋root，不誤採歷史 r0。

B closed input 只有 `{podcastDir,writerRef,packetRef,stagingRoot}`；同原 W outer mutex＋checked readonly permit，shared original Inbox writing body 不重拿 mutex。先真 COMPLETED／P1／completion／latest original A lineage／原 derived envelope **完整 bytes**，再套真日期／15–23／active／recording／content 門。future、not-due、old-ID、business rejected 都零寫；normal 真接原 Inbox ACCEPTED targets/result；NOOP 驗原 immutable result＋current after，包含 status/journal 零寫。B 不自動 delivery／Notion／通知。原 A 真 raw content/self-review 拒絕先行；valid complete → B 採用是 Root 已裁可達路徑，不能偽造 blocked-completion 或補造 lineage 來湊負例。

Tick 尚未具名真 native M ABI／caller 時保 HELD；不能用本票寫 M／SDK／Skill、啟 native、造 run/session attestation 或宣稱手機／自然排程／週三真可用。全部 Source 本輪不執行，未驗 runtime closure／upstream full gates 仍是實際限制。

## 交付與停止條件

以 seed commit 作唯一 before，交一個只含九 owner 差異的本地 candidate commit（可不足九檔，但不得第十檔）。交完整 native `git diff --binary`、實際 touched paths／mode／before/after bytes/SHA、全部 40 內命令 ledger、producer→consumer 呼叫定位與 exact ABI 對照、每個剩餘 HELD 與依賴。不得交僅 summary、stub 測試綠、空 diff 或平台 READY 代完整產品；無法完成就保留實際 partial diff，明列缺項。

回件 metadata 由 Cloud final 原文／Root 指定接件保存；不要為寫回件新增第十個 Source、改 Root reference bundle 或提交 PR。若平台強制產 PR 文字，只能填 `UNADOPTED / READY_UNTESTED / NO TEST EXECUTION`，不啟實際 PR／push。

完成（或 HELD／40用滿／任一未知執行）後立即停編輯與所有 Source 命令，交原件給 Root；Root 原 Pi 讀 exact full Source 並完成 K/P0/T gates 後才可另封 execution plan。這張 Source-only 工單本身沒有任何執行 GO。
