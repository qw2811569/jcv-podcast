# C08 DT0／DT2：桌面主筆 Skill 安裝包與雲端能力核對

狀態分三層，各自獨立：

| 層次 | 狀態 | 證據 |
|---|---|---|
| Skill 安裝包 | `BUILT_NOT_INSTALLED` | 本目錄 `jcv-podcast-desktop-writer.zip`，155079 bytes，SHA256 `0b7da908a037a88ea2b05ef9ce75a9f0733a5cb2f58f74555d62d6ed7f3778c1`；三次 build 同 bytes |
| 雲端 session 能力 | `native_cloud_capability` | [native-capabilities-cloud.json](native-capabilities-cloud.json)，只代表本 cloud session 與它讀得到的帳號列表 |
| Claude 桌面 | `native_desktop_not_verified` | 沒有桌面、folder 或 Remote Control 工具；OS／app 版本／計畫／授權 folder／connector 權限／手機全記 unknown |

基底 `f45927330d1322c8ed2171130e67f6b97c6d4584`，branch `claude/desktop-writer-skill-ofntij`。未安裝或覆寫帳號 Skill，未修改導覽 Artifact，未讀憑證，未請主持人做任何操作。

## 只讀能力核對（DT0 雲端部分）

- **帳號 Skill**：`ListSkills` 可讀；已啟用 19 個，沒有任何 podcast Skill（`podcast`／`jcv`／`韭菜`／`desktop-writer` 查詢 0 筆）。repo 的 `.claude/skills/podcast-episode` 是 Claude Code 從 checkout 載入，不是帳號 Skill。
- **安裝 Skill**：本 session 沒有上傳／安裝工具 → `TOOL_MISSING`。安裝要由具原生 `Customize > Skills` 的後續受控操作進行。
- **Projects**：沒有工具 → `TOOL_MISSING`。
- **Connectors**：Google Drive、Notion 在 org 層 connected，但 `enabledInChat:false`，本 session 不能呼叫；沒有 podcast 專用 connector。
- **Artifact**：可列 51 份，導覽 `JwKwfRgV3kDdDZZMWNjYeC` 存在，未讀、未改；可用類型 Dashboard／Design／Design System／Docs／Slides。列得出來不代表 runtime、收件或手機已接。
- **排程**：6 個；唯一帶 Mac folder 綁定的「韭菜之聲｜週三週五研究與寫稿」已停用。那只是排程設定上的紀錄，不能證明今天桌面已授權該 folder，也不能證明它跟 VM `ROOT` 是同一顆磁碟。

## 交付內容（DT2）

| 檔案 | 用途 |
|---|---|
| `podcast/skills/desktop-writer/SKILL.md` | 路由加編輯指引。兩句口令先要程式給的 session packet 與同版 source-manifest；缺了回「待接線」，對不上回 `BLOCKED`；規則都指回 canonical 副本，不另訂規則 |
| `podcast/skills/desktop-writer/references/delivery-contract.md` | 交換區 inbox／outbox、session packet 欄位、三原件、與既有收件程式的落差；標 `PROPOSED_PRODUCER_NOT_IMPLEMENTED` |
| `podcast/skills/desktop-writer/references/source-manifest.json` | 把 8 份 canonical 全檔、owner-rulings R043／R044／R045／R069 四行，以及上游 desktop-contract 的 path／bytes／SHA 都釘在基底版本 |
| `podcast/tools/build-desktop-writer-skill.py` | 離線 builder：`--source-root ROOT --output NEW.zip [--receipt NEW.json]` |
| `podcast/tools/build-desktop-writer-skill.test.py` | 17 項直接測試 |

包內共 12 檔：`SKILL.md`、`references/source-manifest.json`、`references/delivery-contract.md`，以及 `references/canonical/` 下的 `cowork-workflow.md`、`editorial-method.md`、`EPISODE-PLAYBOOK.md`、`audience-and-tone.md`、`production-guideline.md`、`pre-write-transcript-review.md`、`voice-profile-奎叔.md`、`voice-lexicon-奎叔.md`、`owner-rulings-excerpt.jsonl`。逐檔 SHA 與原 path 見 [desktop-skill-result.json](desktop-skill-result.json) 的 `build.files`。

### Builder 的拒絕規則

- canonical 缺檔回 `CANONICAL_MISSING`；canonical 改過或 manifest 的 hash 是舊的回 `CANONICAL_DRIFT`。不退回去讀最新版，要在受審 commit 裡重新釘版才能 build。
- owner-rulings 按 id 取原行：缺 id 回 `EXTRACT_ID_MISSING`，原行被改回 `EXTRACT_DRIFT`。後面新增無關裁示不會讓已釘的行失效。
- manifest 帶 episode／air_date／slot，或 SKILL／delivery-contract 寫死集號或日期，回 `EPISODE_CONTRACT_INVALID`。
- `..`、symlink（root、目錄、檔案）、escape 路徑、超過 2 MiB 的單檔或超過 16 MiB 的總量、`.env`／金鑰類檔名、看起來像憑證的內容，以及 Skill 原始目錄裡沒列在 manifest 的檔（例如殘留副本或 outbox 資料），一律拒絕。
- 輸出要是新的 `.zip`，以 exclusive create 寫入：已存在、位於 Skill 原始目錄內、上層目錄不存在，或目錄裡已有三原件／`submission.json`，都拒絕且不碰原檔。
- 固定檔序、1980-01-01 時間戳、0444 權限、deflate level 9。同 bytes 在同一個 zlib（本次 1.3）下產出同一個 zip。

### 測試

`python3 podcast/tools/build-desktop-writer-skill.test.py` → `Ran 17 tests … OK`。流程是真 build → zip inspect（CRC、檔序、時間、權限）→ 逐檔重算 SHA 並與 repo 原 bytes 比對 → 再 build 一次 bytes 相同 → 暫存 root 與真 repo root 產出相同的 zip；負例涵蓋上面每一條拒絕規則。route 與安裝格式測試只驗結構（frontmatter、兩句口令、連結、契約關鍵詞、沒寫死集數），**不把語意品質當 PASS**。

## 仍缺、需他線接手

1. **帳號安裝與讀回**：本 session 沒有工具。要由後續受控操作安裝這個 zip，再用 `ListSkills` 讀回 name／版本；在那之前維持 `BUILT_NOT_INSTALLED`。
2. **桌面原生觸發與 folder 讀寫**（DT0 桌面部分）：全部 unknown。
3. **session packet 與交換區 producer**（DT1／DT3）：目前沒有程式會寫 `inbox/session-packet.json`，Skill 會如實回「待接線」。`podcast-ops-status.mjs` 必須帶 `--episode`，不能代替。git 裡的 `episode-registry.json` 寫的是 `active_episode: ep62`，落後正式環境；這也是 Skill 不從 repo 推定當集的原因。
4. **收件相容**（DT1）：`ep65-app-intake.py` 寫死 `SKILL='jcv-ep65-app-writer'` 和它的版本清單，會拒收這個 zip。舊版自審契約要模型自己填三原件 SHA；本 Skill 禁止這樣做，要由程式端 adapter 計算。
5. **CI**：新測試還沒接進 `podcast-ci.yml`，那是 root（DT7）的範圍，本輪未改。
6. **Cowork 檔**：R036 的五檔已由 R045 改了維護責任；本輪兩者都沒動，只把 R045 原行當唯讀摘錄放進包裡。repo 裡沒有其他缺的 Cowork 原件。

本輪沒有改 EP65 的 Skill、formatter、intake、flow、exporter，也沒有改 producer 責任文字（現行主筆仍是 CLI）、root profile、owner-rulings、formal、Notion、錄音或已發布 Artifact。
