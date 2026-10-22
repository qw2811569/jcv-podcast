P3窄操作準備工單：只完成native operator-release真雙review的transport/launcher順序。你擁有且只可寫podcast/review/construction-cloud-2026-10-22/native-release-review-transport-6dbfd95.md；你不是唯一工作者，保留其他人的修改。禁止production code/tests/pins變更，禁止VM/metadata/Root環境動作，不能批准還沒觀察的baseline。
固定來源6dbfd958b15e9caa116cb55dcdbc94f8466c13f2/tree d335096b9ef9245b5066b49448a28c6843c3de61，以native git fetch+archive讀實際source。Native6與舊e35完全相同；完整source7413 rows/821238692bytes/tar.gz286077986bytes SHA c76e12442f107eda741123449f4a6417e92669ce740edc42bb762aa84741485b，manifest507 e6cb5011…、SOURCE28 6e78ef80…、NATIVE-SOURCE36 0a551f83…不變。第四輪CI仍跑，run39776747044/39776747153；不可作CI已綠或staging已允許。本單目的是提前準備，避免真RootTTY3600s期間才找必要contract。
沿既有staging-first-baseline-operator-sequence與staging-seed-fixed-source-operations，不重做它們。不需要新framework/driver/schema/幫忙wrapper。只靜態追實際native_trust/native_entry、既有CODEX/Claude native launch contract。
請交：
1 NativeSubject實際exact keys/Refs、何時生成與Root-binding；local Codex argv必須真 bash /home/chenkuichen/app/jcv-agent-bridge/scripts/launch-codex.sh --local <subjectRef.path>，JSON subject本身有哪些field足以讓真正reviewer知道交付格式/accepted scope？不能塞額外schema key。哪些真正raw/report facts Root可封裝、哪些model必須實際回報？
2 在Dev用自己憑證跑localCodex，Stage vault0700保留；Dev另建相同absolute path的readonly exact-byte transport副本供subject/所有Refs。來源/傳輸映射要如何保持可審？不能假裝Dev是Stage或放寬Stage vault。Root原件SHA/FD/custody不可換。
3 新建獨立Claude Cloud review（排除你0129及既有014作者/審查session），official CLI2.1.306真PTY、creation brief already subjectSHA/target/tree/planDigest/round、request/servedmodel/API session metadata與ACK/delivered Git report/native statuses的exactschema必備欄位。現有code review不能冒operator approval。Cloud無Stage FS；用獨立evidence-only Git branch傳公開可review真原件（目標sourcebranch6db仍凍結），brief附原absoluteRef.path ->git傳輸path和fullSHA，模型fetch真bytes；若consumer不允許此transport，請指出exact source拒絕點，不能虛構成功。所有model evidence須真實可回收。
4 最小先後順序：可在RootTTY前prepare的source/CI資料、哪些必須等freshStagebefore/subject、review時限與sameRootTTY holderclose責任；剩餘實際缺項明列UNKNOWN，不捏造ID/receipt/基線。
只交一份操作表與source精確行號，錯誤請具體窄修；不再設新gate，不做實作或大包測試。自行commit/push此doc並回報commit。
以下是Root先前操作準備原文（未執行）：
# Native review transport（操作準備，尚未執行）

2026-10-22：只依已接受 native_trust a8ab7605 與現行 P2 launch-codex.sh 的實際 consumer／launcher 作操作準備。沒有新 runtime helper、schema 或 gate，也沒有 VM／權限變更；完整同樹 CI 與真 staging baseline 仍待完成。

- staging 的 vaultRoot 必須 root-owned **0700**，candidate 子目錄也必須 0700；不能為模型讀檔放寬這些權限。native refs 都由 staging 原入口讀回。
- Codex local review 要求真實 `bash /home/chenkuichen/app/jcv-agent-bridge/scripts/launch-codex.sh --local <subjectRef.path>`、native exit0、當版 report/raw refs 與 target/tree/planDigest/round；目前互動主責與 Pi 的 source 審查沒有這一份 operator-release launcher 原件，不能補造。
- 模型 reviewer 若在開發機執行，使用同主機自己的憑證與既有 launcher。可以在開發機建立**明確標示的只讀 transport 副本**供檢視；如果契約要相同 absolute path，先查該開發機路徑未被占用，再由 root 建立獨立目錄及 exact-byte subject 副本。這不是 staging vault，也不在開發機建立假的 host policy／跑 native entry。不能修改 staging vault 0700、轉交憑證，或把開發機執行記成 staging 執行。Subject、原 Capture、CI／source 引用的 bytes/SHA 與資料來源都須保留；缺少的原件不得由摘要補造。實作前仍以 native 讀回與 launcher 的真可讀性驗證。
- `launch-codex.sh` 會讀單一可讀的 brief 檔內容，再組裝共用 context；保留原 subject 路徑 argv 與 raw exit，輸出先經現有 redactor。派工使用 ephemeral session 與 `CODEX_LAST_MESSAGE`，不額外保留大份對話。模型最終報告與 launcher 原件另由 root 依**真實結果**封存回 staging vault；source-only review 不能升格。
- Claude 要新建獨立 Cloud review session：官方 CLI 2.1.306 的 `claude --model <實際請求值> --cloud <brief contents>`，原 PTY／native exit0，建立 brief 已包含 subject SHA、target、tree、planDigest、round。取得同 session 真 message ACK、實際 served model、anthropic_cloud metadata，以及 delivered Git report／full diff；Root binding 必須晚於這些原件，review session 不能是作者 session。
- 以上兩份 review 必須讀實際 baseline／unit bytes／plan／同樹完整 CI，且明確接受 operator-release。現有 Root/Pi/Claude 的 code 窄審全部保留為 source-only，不能改標籤湊雙簽。若任何一步沒有真原件，保留缺項並停在該 gate，不另造 launcher 或放寬驗證。

最後實作時依新最終 HEAD/tree 與 fresh staging policy 組裝；本頁不預先決定未觀察的 vault 路徑、owner/config、unit 狀態或 source current HEAD。

