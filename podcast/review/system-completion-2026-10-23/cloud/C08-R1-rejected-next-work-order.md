# C08 唯一 R1 退回後的剩餘工單（未啟動）

狀態：**REJECT／NEXT_WORK_ORDER_ONLY**。本輪實作、唯一 R1 與整合 I1／I2 額度已用完，沒有第二 R1／I3；保存本檔不構成新派工、修正、驗收或額度重置。本檔只交接未關閉邊界，不執行以下驗證。C08 未取得 source 接受，C14 不得將它升為 final accepted tree。

## 原裁定與保全

權威原件：`C08-U27-web-normal-R1/pi-r1-review/report.md`，Pi 原 thread `1c9c0a84-2952-4d86-b36f-7f26fe2c2200`。同目錄 `decision.json`、`G1.*`、`G2.*`、`witnesses.json`、`integrity-before.json`／`integrity-after.json` 保留；不改原 verdict、streams 或反例。

- G1：Node 24.13.1，author 123／123 withWorkspace、helpers 25／25 withoutWorkspace，共 148／148，exit0、skip／cancel／todo 皆0。這不是 B1／B3 已關閉。原 planned workspace 失敗不改判；owner Cloud Node22 的 direct22／22、isolated148／148各有原件，不與 Pi 通過數相加。
- G2：五組，三過、兩失敗，exit1。反例沿真 consumer、無 checker／runner 注入，但原料為 owner LOCAL SYNTHETIC fixture；不是正式主筆或帳號實測。
- 四檔 readonly、六檔完整 pins、初票與 R1 共92原件均前後 `changed=[]`。native diff 191417 bytes、SHA256 `7991d0a7a6ae7cef46ea425d627fe50330db0f9e8527e180a40be1cb31af69a6` 與 owner 八份原件吻合。以原 integrity 清單為準，不在本票產新 pins。

## 必須修掉的兩個 source blocker

**B1，高：同一 subject 還能靠自述 binding 換一套 authority。**
`podcast-web-session.mjs:307–345` 只有 binding／anchor 互算 SHA、`approved_by` 非空。`G2.stdout` 的 `B1_READBACK` 證明：同一 physical podcast root、episode／date／subject，A 已用 r0／r1、餘額0，caller 另選 binding＋anchor 指向另一隔離 authority 後，仍能成功新 r0，plan 餘額變1；舊 reservations／hash 完整保留也不能使這次重買合法。

下一票要由程式受核來源固定 subject→authority 信任綁定，使 staging caller 不能以另選 JSON／root／自述批准者另起 counter；只鎖固定檔名或自洽 SHA 不足。root 先指定可信 provision 入口及不可由 staging caller 替換的綁定依據，再交實作。這是本地程式信任邊界，不要求完成 D1–D3、OS 權限隔離或另造帳號平台；owner 揭露 reprovision 限制不能代替契約。

**B3，高：derived 自審可被換內容後重 hash 洗成有效。**
`podcast-web-session.mjs:614–621` 只對 script／title 與當前 derived bytes 重算 receipt；:704–707、:714–722 於完成後直接 NOOP。`B3_READBACK` 與 `witnesses.json` d22／d24 的兩個反例：

1. raw3 不變，merged 加 `FOREIGN REVIEW NOT FROM RAW3`，再更新 receipt 的 merged SHA。
2. raw3 不變，envelope 四問改成 `FOREIGN AUTHOR ANSWER NEVER IN RAW3`，再更新 receipt 的 envelope SHA。

兩者仍回 NOOP、LINEAGE_READ、canonical WAITING，並可提交新 r1。下一票須將 merged review、envelope.self_review／review_append，逐項綁回 immutable candidate-review 原件及唯一 fence；只准程式依既有契約補 metadata，不能認 caller 重算的 derived hash 為主筆內容權威。retry／r1／readback／plan 都須驗同一來源關係；保存 foreign bytes 的同時必須阻擋，不能以 NOOP 承認有效。

B2 已限本地 source 關閉：同 bytes 新 ID 的 r0/null、r1/exact-parent 為 NOOP，錯 parent／舊 CAS 拒絕且 authority 不變。B4 已限合成真 producer 關閉：沿 `promoteFridayEvents(write:false)` 語意及 pair 驗證；真 selection CLI→research brief/checker/freeze→writing prepare CLI（promoted）→checker→packet/r0成立。advisory transcript GAP、reconcile skipped 保留，不稱 native／完整 research 取料或可錄。

## 所有權與啟動依賴

| 責任 | 下一票範圍／依賴 |
| --- | --- |
| root／整合主責 | 先裁定下一票合法範圍、額度及接受路徑，再固定完整 base／六 pins／authority provision 信任來源。根據原件做 source 採用或排除；Git、C14 manifest／selector／freeze及回收由 root 唯一負責。本檔沒有給出任何新輪次。 |
| 一位實作者 | 若下一票合法開啟，僅處理 `lib/podcast-web-session.mjs` 與其 `.test.mjs` 的 B1／B3。不得另平台、另 counter、actor／replay 旁路，或改 native／canonical／EP65 權威。 |
| readonly 界線 | `lib/podcast-source-freeze.mjs`、其 test、`run-podcast-author-job.mjs`、其 test 四檔維持原 pins；C05、raw3／source freeze、guard、transaction、nonce、已錄事實、既有失敗與全部原件不動。若新方案需要碰 readonly 檔，先由 root 改清楚下一票範圍，不能趁修 bug 偷擴。 |
| 獨立覆核者 | 只在合法新票與新凍結 source 已確定後驗 B1／B3及原 B2／B4與 guards；不得在本 thread 追加第二 R1／I3。覆核來源需含完整 streams、正負例及不變清單，不以 owner 自述採用。 |

D1 `WAITING_PRIVATE_DRIVE_IDENTITY`、D2 `WAITING_WEB_SOURCE_READ`、D3 `WAITING_RAW3_TRANSPORT`、canonical `WAITING_CANONICAL_LINEAGE_BINDING` 仍各自等待；它們不能解釋或豁免 B1／B3，也不能因本地 source 修好就一併轉綠。

## 下一票最低正負驗收（本票不執行）

| 組 | 至少必須保留的正例與反例／結果 |
| --- | --- |
| B1 同一信任綁定 | 同 binding 跨 output roots、同 bytes 新 ID、重建 writing brief／packet、漏列 plan roots 都共用原 r0→r1 cap；r1 後任何新 r0 拒絕，舊 authority／journal／reservations hash 不變。 |
| B1 真剩餘反例 | 完整重現 A r0/r1 後，在同 physical root／episode/date/subject 換自述 binding＋anchor＋authority 的情境；必須在新 reservation 前拒絕，不得 plan 餘額回1。對另一合法、程式 provision 的 subject，首次 r0 仍能成功；不能用全面禁用偽造修復。 |
| B2 不回歸 | 原 r0/null、r1/exact-parent 同 bytes retry NOOP；r0 非null、r1 null／全0／舊CAS都拒絕，錯 parent 不消耗預算、不改 authority。 |
| B3 正例 | pristine raw3 的既有合法自審，retry／readback／plan與 exact-parent r1 仍能讀回同版；metadata 補全不改主筆答案、anchor或散文原件。 |
| B3 兩個未關閉反例 | d22／d24兩種 foreign 自審＋receipt重 hash，各在 retry／r1／readback／plan全部阻擋，不能回承認有效的 NOOP／LINEAGE_READ，不能完成新 r1；raw3、原 authority、預算與原件保留。原十種 tamper 矩陣全部保留，先前已拒絕的八種不能退步。 |
| B4 不回歸 | 保留真 selection／brief／freeze／writing prepare／promote／checker 鏈正例；缺任一事件檔、錯 schema/date/roster/register、合法 staged 另一版、canonical/staged與writing不同版，均在 packet／reservation前拒絕，output空、authority不變。只報 local synthetic。 |
| 程序與保護 | 兩 process 跨 output root 只產一份 reservation；SIGKILL-after-reservation精確續接、不重買、retry NOOP。保留 off-default、raw3 exact bytes、已錄／guard／transaction／EP65分流；不把這些當斷電全 durability。四 readonly 維持原 pins；新票兩個允許改動的檔案先封定新 pins，驗證時六檔前後一致；92舊原件不變。 |

既有可核入口如下，只是下一票可選的原基準，**現在不跑**；新票若改動合法測試數，報實際值，不倒填148或拼其他版本。root 需先核定當版 source／pin及driver指向，才可沿原具體 argv 覆核：

```text
node podcast/review/system-completion-2026-10-23/cloud/C08-U27-web-normal/run-author-isolated.mjs podcast/tools/lib/podcast-web-session.test.mjs podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/run-podcast-author-job.test.mjs
node podcast/review/system-completion-2026-10-23/cloud/C08-U27-web-normal-R1/pi-r1-review/G2.mjs
```

## Done／Reject／Rollback

**Done：** 合法新票有固定信任來源與 exact source；B1／B3兩個原反例在全出口均拒絕且正例仍通；B2／B4與 guards 全保留；原件／readonly／pins完整，獨立覆核 ACCEPT，root 明確接受該版 source。這最多解開相應 source gate；外部 D1–D3、canonical 切換、C14 四項同樹 CI、staging／手機／正式完成線各自另驗。

**Reject：** 換 caller 自述 authority 仍能重開 r0；改 derived 自審後重 hash 能被承認或提交 r1；只多做 SHA 自洽、型態檢查或 blanket disable；漏測任一出口／原反例；以 fixture、owner 綠燈或外部缺口解釋 source 缺陷；動保護原件、reset預算／nonce、擴 readonly、skip 反例，任一項即退回，不開自動補修輪。

**Rollback：** 本票沒有程式或 runtime mutation，無需部署回滾。下一票若失敗，保留負例與候選，不寫 ACCEPT／正式狀態、不觸 writer／鎖／nonce。root 若需在 C14 先驗其他已接受工作，須另定排除 C08 的 source 樹，先核每檔當前 SHA再 CAS 移除該未接受 delta／依賴；禁止整樹 restore、覆蓋他人改動、刪原件或借舊收據。回到舊可用 source 不代表 C08 完工，也不能重置本輪額度。

## C14 現在必須阻止的動作

1. 不把 rejected C08 的 active code／candidate pins列入最終「已接受」source freeze、runtime manifest、正式封版包或部署；四檔未漂移與 G1 148/148 不能代替 source 採用。原 rejected diff／review可作負證據保存在完整 Git 封存，不能冒充可執行 accepted code。
2. `C14-C08-closure-addendum.md` 的 shared freeze VM pin／author重pin、兩新 tests selector原本就以 C08 接受為前提，現在沒有解鎖；不因產物已回收就採用。它仍沒有 Friday entry inbound，不往 Friday inventory 增加無關 helper；新方案若改 imports，接受後再做 exact delta audit。
3. 不用這個含未接受 C08 的樹啟動／採認為最後四項 required 綠 CI；即使另有診斷綠燈，不能簽成 final。先定唯一 accepted source、必要 pins，再凍結 H/T，四 job 真實 M/U／完整 rows/seals 必須同樹，不能拼舊版；之後才做一次 archive/readback。
4. 不為解鎖 C14 弱化 SOURCE28、native36、Permit、job45／loaded-service50，或改成「測試通過即 source 接受」。沿 `C14-final-freeze-procedure.md` 的原順序；舊稿的日期／candidate描述是歷史快照，不回寫成最新成功。

本檔獨立放在 `cloud/`，未寫入接近512KiB上限的 C08 R1目錄。只新增這一份工單；沒有 code／Git／測試／模型／CI／VM／main／status／requirements／PR／nonce／原件改動，也沒有新派工或接受判定。

原始文件 SHA256：R1 report `d51a07bde08ea01ce54a0ee8ecc363ea972f1ecf6ffa7de3d000fbbf0d59b5e9`；C14 freeze procedure `40cacfb6afb7b6b1dd8b48d14334e589c09c26d96cea68d032b5a5a73dffa330`；C14 C08 addendum `ea41d5c69e4f2529ece7584fea66e616a44990b81f8067b391f98460fc88df7c`。
