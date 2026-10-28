REJECT

**Blocker：R066 把 Claude 寫的派工規格記成「本人逐字原話」。** 工程內容沒問題，錯的是出處標記。

- 這三條規格是 Claude 主控 session 自己寫的派工 brief，本人沒有說過。
  - 原文在 `~/.claude/projects/-home-chenkuichen-app-jcv-podcast/0f9f8cb5-….jsonl` 第 12228 行，是 assistant 的 tool_use，時間 2026-10-11(Sun) 11:08:59 CST。
  - 派工檔是 scratchpad 的 `codex-r065-fix-shortpool.md`，11:09:02 寫入。檔內自述：「這不符本人意思，是 Claude 派工漏寫」。
- 本人最後一次輸入是 10:16:50 回答選項（「你打得説明我看不懂，我就是要換規則，提升勝率」「不設底線」）。從那時到 log 結尾 11:29，本人沒有再打任何字。
- 「池不足時照現行規則」也是 Claude 寫進第二輪 brief（`data/biaotai-review/2026-10-11-r2/brief.md:10`）的解讀。本人原話只有「不要留空格」。
- Codex 的「使用者」其實是 launcher 派工，它把這份派工當成本人原話。所以 `owner-correction-brief.md` 標題「本人補充原話」和「本對話使用者修正規格」都寫錯了出處。

**為什麼要擋：** `build-cowork-brief.mjs:1901` 的規則是：`owner_words_verbatim: true` 而且沒有 `source_type` 的那筆，可以當本人原話引用。EP63／EP64 的 brief 一綁上這個檔，寫稿端就能把 Claude 寫的句子當成本人原話放進稿件或 review，跟 R034 被誤標是同一種錯。ledger 只能往後追加（append-only，舊行不得改寫），這筆一旦 commit，錯標就永遠刪不掉。

**最低修法（趁還沒 commit、也還沒有真 brief 消費）：**
1. 把 `decisions/owner-rulings.jsonl` 還原成 `before/` 那份：63 行、SHA `732e7fed…` = HEAD。
2. 照 R049 格式重新 append R066：
   - `owner_words_verbatim: false`
   - `source_type: "claude-correction"`
   - `owner_words: "（無。本筆只更正 R065 的 operationalized 席次不足解釋，不代記本人新話）"`
   - `operationalized`、`supersedes: "R065"`、`scope` 照現在不改
   - topic 裡的簡體「现行」改成「現行」
3. 證據檔改寫出處：說明來源是 Claude 主控派工（附時間與上面的 log 位置），不是本人原話。另外附上本人相關原話「不要留空格」。
4. 重算 `candidate.sha256` 和 readback，再送審。

不建議改成「追加 R067 去更正 R066」：R066 那句錯標會永遠留在檔裡，依同一條規則仍然可以被當原話引用。

如果要讓「0–1 檔照舊」成為本人裁決，需要用白話問本人一次。不問的話，標成 `claude-correction` 也能先生效，本人之後可以推翻。

**其他項目我獨立核對過，都通過：**
- **12 檔 SHA：** 現在的檔案全部對得上 `candidate.sha256`。原 10 檔和上輪一致；`candidate-r1.sha256` 檔本身 SHA 是 `f2044d8a7cf4d09e2d4ede30d368d97602d8b59a33927e86e471905629e014db`，吻合。
- **前 63 行沒動：** 前 52204 bytes 和 `before/` 逐 byte 相同。R065 沒改 status，也沒回填 `superseded_by`。
- **operationalized 只改一處：** 只把「每格每週固定 2 檔不留空」換成新的席次不足條款，其餘排序、生效日、資格、冷卻、①、背景對照、EP62 凍結、q3 shadow v1 全部逐字保留。多加的「或其他既有gate」只會更嚴，不是放寬。
- **owner_words 與證據檔：** 兩者逐字相等。問題只在出處，不在文字。
- **consumer：**
  - `build-cowork-brief.mjs:1335` 對 EP>=55 綁整個檔；依 `:1904` 的規則，執行版本以 supersedes 鏈的最後一筆為準，所以 R066 會成為現行版本。
  - 目前還沒有 ep63／ep64 的 brief。
  - EP62 的兩份 brief 仍綁 `be85e774…`，mtime 是 10-09，沒被改。
  - `build-cowork-brief.mjs` 和 `decisions/README.md` 都沒動。
- **綁定測試重跑：** 「A 裁決原件」2/2 PASS，SHA `5d51c77b…`、54224 bytes。測試只寫 tmp 目錄，跑完 repo 狀態不變。
- **保護檔：** 281 檔獨立重算，0 漂移。

這一輪我沒有修改任何檔案。目前候選（被退）的 `candidate.sha256` 檔本身 SHA 是 `641fdcaecf1119ebb0581f43097cc8089aecd1caec61f27d63544dd72e16e3d9`。
