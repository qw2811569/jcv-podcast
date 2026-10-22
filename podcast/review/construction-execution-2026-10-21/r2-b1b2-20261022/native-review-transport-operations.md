# Native review transport（操作準備，尚未執行）

2026-10-22：只依已接受 native_trust a8ab7605 與現行 P2 launch-codex.sh 的實際 consumer／launcher 作操作準備。沒有新 runtime helper、schema 或 gate，也沒有 VM／權限變更；完整同樹 CI 與真 staging baseline 仍待完成。

- staging 的 vaultRoot 必須 root-owned **0700**，candidate 子目錄也必須 0700；不能為模型讀檔放寬這些權限。native refs 都由 staging 原入口讀回。
- Codex local review 要求真實 `bash /home/chenkuichen/app/jcv-agent-bridge/scripts/launch-codex.sh --local <subjectRef.path>`、native exit0、當版 report/raw refs 與 target/tree/planDigest/round；目前互動主責與 Pi 的 source 審查沒有這一份 operator-release launcher 原件，不能補造。
- 模型 reviewer 若在開發機執行，使用同主機自己的憑證與既有 launcher。可以在開發機建立**明確標示的只讀 transport 副本**供檢視；如果契約要相同 absolute path，先查該開發機路徑未被占用，再由 root 建立獨立目錄及 exact-byte subject 副本。這不是 staging vault，也不在開發機建立假的 host policy／跑 native entry。不能修改 staging vault 0700、轉交憑證，或把開發機執行記成 staging 執行。Subject、原 Capture、CI／source 引用的 bytes/SHA 與資料來源都須保留；缺少的原件不得由摘要補造。實作前仍以 native 讀回與 launcher 的真可讀性驗證。
- `launch-codex.sh` 會讀單一可讀的 brief 檔內容，再組裝共用 context；保留原 subject 路徑 argv 與 raw exit，輸出先經現有 redactor。派工使用 ephemeral session 與 `CODEX_LAST_MESSAGE`，不額外保留大份對話。模型最終報告與 launcher 原件另由 root 依**真實結果**封存回 staging vault；source-only review 不能升格。
- Claude 要新建獨立 Cloud review session：官方 CLI 2.1.306 的 `claude --model <實際請求值> --cloud <brief contents>`，原 PTY／native exit0，建立 brief 已包含 subject SHA、target、tree、planDigest、round。取得同 session 真 message ACK、實際 served model、anthropic_cloud metadata，以及 delivered Git report／full diff；Root binding 必須晚於這些原件，review session 不能是作者 session。
- 以上兩份 review 必須讀實際 baseline／unit bytes／plan／同樹完整 CI，且明確接受 operator-release。現有 Root/Pi/Claude 的 code 窄審全部保留為 source-only，不能改標籤湊雙簽。若任何一步沒有真原件，保留缺項並停在該 gate，不另造 launcher 或放寬驗證。

最後實作時依新最終 HEAD/tree 與 fresh staging policy 組裝；本頁不預先決定未觀察的 vault 路徑、owner/config、unit 狀態或 source current HEAD。
