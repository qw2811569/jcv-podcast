# Claude 其他對話的「內部網頁渲染」：真實接法調查

日期：2026-10-09(Fri)～10-10(Sat) 台北時間。執行者：Claude Opus 5.5，`claude --print` 經 P1 `scripts/launch-claude.sh --local`（`ps` 實查 PPID），host `jcv-code-dev`，physical cwd `/home/chenkuichen/app/jcv-podcast`，共用頁 `check` = PASS rev 5。
本輪只寫本檔；沒有建立、修改任何 Doc／Artifact，沒有再派模型，沒有讀 token／credentials。

## 結論

1. 本人說的「其他對話生成內部網頁渲染」= **Claude Code 原生 `Artifact` 工具**發布本機 HTML 檔，平台回 `https://claude.ai/artifact/<短ID>`，標頭寫 `owned by you, private`。不是 Claude Docs。
2. 這條路**在這台 Linux 開發 VM 上已經成功 5 次**（下表），所以上一份 takeover 報告寫的「需要 macOS」只是官方 launcher 的寫法限制，不是帳號或工具做不到。
3. 原因：原生 `Artifact` 只在「真終端機」的互動 Claude 才有；`--print`（SDK 模式）沒有。官方 launcher 的互動模式用 macOS 版 `script -q /dev/null claude …` 語法，所以擋掉 Linux；P1 另有一支 task-local Linux 版改用 `script -q -e -c "<cmd>" /dev/null`，就跑得起來。
4. 本 session 是 `--print`，`Artifact` 不在，**不能在這裡用**；brief 也禁止本輪建立。
5. Creator 做出的 Claude Docs 頁是合法原生頁，但**載體跟本人在其他 repo 看到的不同**。要做到「跟其他 repo 一樣」，要另外把 `preview.html` 用 `Artifact` 發布（下方 recipe）。

## 1. 真查過的工具

| 查法 | 結果 |
| --- | --- |
| `ToolSearch "conversation search past chats history"` | 沒有 claude.ai 的過往對話搜尋工具。只回 WebSearch、Drive 搜尋、codebase 搜尋、Notion `memory-search`／`search-sessions`（那是 Notion AI agent 的 session，不是 Claude 對話；brief 也禁 Notion，未呼叫） |
| `ToolSearch "select:Artifact,ArtifactCheck,ArtifactData,ArtifactComments,conversation_search,recent_chats,memory"` | `No matching deferred tools found` |
| `ToolSearch "render widget visualize show_widget preview html"` | 只有 DesignSync、Notion attachment、WebFetch、Docs export；沒有 Artifact／render 工具 |
| 本 session 已載入的 | `mcp__claude_ai_Claude_Docs__batch／guide／update`（Docs，不是 Artifact） |

**限制**：本 session 讀不到 claude.ai 網頁版或手機上的對話歷史，只能讀本機 `~/.claude/projects/*.jsonl` 與本機檔案。

## 2. 本機 session 檔怎麼查

- `~/.claude/projects` 共 1.7 GB。沒有 cat 整份；用 Python 逐行只抽 `tool_use` 名稱、參數（字串截斷）、`tool_result` 前幾百字，以及每份的 `cwd／entrypoint／version`。
- 含 `Artifact`／`ArtifactData` 呼叫的 session：84 份。依 `cwd` 分：

| 機器 | entrypoint | 份數 | 最新 |
| --- | --- | --- | --- |
| Mac（cwd `/Users/…`） | `cli` | 75 | 2026-10-02 |
| Mac | `claude-vscode` | 3 | 2026-10-06 |
| **Linux 本機（cwd `/home/…`）** | `cli` | **3** | 2026-10-07 |
| **Linux 本機** | `claude-vscode` | **2** | 2026-10-09 |

- 5 份 Linux session 的 scratchpad `/tmp/claude-1001/<project>/<session>/` 都還在本機，`id -u` = 1001，可證明跑在這台 VM，不是從 Mac 同步來的檔。
- 唯一用到 Docs 的 session（`27eb8027`，Mac，`sdk-cli`）拿 Artifact ID 去 `mcp__claude_ai_Claude_Docs__read` → `is_error=True`「this doc is not shared with you … or no doc has this id」。證明 **Docs 工具讀不到 Artifact，兩者是不同載體**。
- 搜「主持人工作桌」：所有本機 session 都沒有命中。只代表本機紀錄裡沒有同名作品；正式查重仍要靠 `Artifact list`。

## 3. 成功呼叫（最小必要片段；作品 ID 截短，不公開舊作品）

**P4 `6e96c797`（VS Code，`/home/chenkuichen/app/jcv-courses`，v2.1.292，2026-10-09 21:19 台北）——互動網頁＋讀回本人勾選**

```
Artifact {"action":"quickstart","intent":"other","design_systems":false}
Artifact {"file_path":"/tmp/claude-1001/…/scratchpad/picker/imap-chart-picker.html",
          "icon":"chart","description":"…圖表候選：看動畫、多選…","capabilities":{"db":{}}}
  → Published … at https://claude.ai/artifact/DVHi… (Version 1, version id 1791552139-…)
    Stored — contract 0.2.75 · capabilities db · readable by only you.
ArtifactData {"action":"get","url":"…/DVHi…","collection":"picks","doc_id":"current"}
  → {"codes":["A3","B1",…],"updatedAt":"2026-10-09T15:17:45Z"}   ← 本人在頁面上的選擇被讀回
```

**P2 `6cade0d6`（VS Code，`/home/chenkuichen/app/jcv-agent-bridge`，2026-10-09 00:45 與 12:18 台北）**

```
Artifact {"file_path":"/tmp/claude-1001/…/agent-account-decision.html","icon":"lock","description":"…"}
  → Published … at https://claude.ai/artifact/B4PX… (Version 1)
```

**P1 `c15f8b07`（`cli`，`/home/chenkuichen/app/test`，v2.1.289，2026-10-08 00:09 台北）——就地更新＋私密讀回**

```
Artifact {"action":"list","limit":50,"scope":"mine"}          → 35 published artifacts…
Artifact {"action":"read","url":"…/BjFe…"}                   → owned by you, private …
Artifact {"action":"read","url":"…/BjFe…","path":"index.html"} → File saved … sha256 …
Artifact {"action":"publish","url":"…/BjFe…","file_path":"…/architecture.html","label":"四 repo 實況與 SSH 入口"}
  → Published … (Version 3, version id 1791392681-…)
```

同案回執 `/home/chenkuichen/app/test/.tmp/repo-retirement-20261008/native-update-receipt.json` 記錄：外框前綴 355 bytes、後綴 15 bytes（`\n</body></html>`），去掉後跟本機原檔逐 byte 相同；`no authenticated browser render`（沒用瀏覽器實看）。

**證據限制**：以上是工具回傳的原文，不是 session 自稱成功。但本輪沒有開瀏覽器看那些頁面，也沒有呼叫 `Artifact read` 重驗（本 session 沒這工具）。

## 4. Linux 上怎麼開出有 `Artifact` 的 Claude

**(a) 本人自己的 VS Code Remote 對話**（`entrypoint=claude-vscode`，P2／P4 最近兩次就是這樣）：Claude Code 擴充在 VS Code 裡本來就有真終端機，直接有 `Artifact`／`ArtifactData`。

**(b) 代理代建：P1 task-local adapter** `/home/chenkuichen/app/test/.tmp/repo-architecture-artifact-20261006/launch-claude-artifact.sh`。`c15f8b07` 的實際啟動（Codex session 2026-10-07T16:09:47Z 原文）：`exec_command({cmd:"… bash .tmp/repo-architecture-artifact-20261006/launch-claude-artifact.sh .tmp/repo-retirement-20261008/brief-native-preflight.md", tty:true})`，之後用 `write_stdin` 往同一個終端機送下一份 brief。另兩次 Linux `cli`（`f99ec490`、`65b2e0df`）的 brief 開頭同樣是 launcher 注入段落，但啟動指令本輪沒逐一核。重點行：

```bash
source scripts/launch-preflight.sh; source scripts/lib/compose-agent-brief.sh
# 拒絕 identity handoff；要求 Linux、TTY、單一可讀 brief
artifact_brief="$(compose_agent_brief_file "$1")"          # 照樣注入鐵律＋共用頁
artifact_cli=(claude --ax-screen-reader --permission-mode acceptEdits
  --model claude-opus-5-5 --effort xhigh "$artifact_brief")
SHELL=/bin/bash CLAUDE_CODE_ARTIFACT_AUTO_OPEN=0 script -q -e -c "$artifact_command" /dev/null 2>&1 |
  bash scripts/redact-secrets-stream.sh                     # 輸出照樣 redaction
```

官方 `scripts/launch-claude.sh` 第 113–125 行的互動分支用 `/usr/bin/script -q /dev/null claude …`（macOS BSD 語法），Linux 的 util-linux `script` 不吃這個寫法，所以才擋 `uname != Darwin`。差別只在這一行。

## 5. 跟 creator（Claude Docs）方向比對

| | Creator 已做 | 本人在其他 repo 看到的 |
| --- | --- | --- |
| 載體 | Claude Docs，doc `4d33d293-…`，rev 9 | 原生 Artifact HTML 頁 |
| 網址樣式 | `https://claude.ai/code/artifact/<uuid>`（工具 ack 原文） | `https://claude.ai/artifact/<短ID>` |
| 內容 | 區塊文件＋Docs widget 改寫（情境切換、表單、勾選，reload 即消失） | 原 HTML／CSS／JS 原樣跑；可選 `capabilities.db` 讓本人的選擇被 `ArtifactData` 讀回 |
| 私密讀回 | 讀不到分享範圍（`native-status.json` 已誠實寫 unverified） | `Artifact read` 標頭直接寫 `owned by you, private` |
| 跟 `preview.html` 一致 | 否（改寫） | 去外框後可逐 byte 比對 |

判定：**方向部分一致**——Docs 頁是真的原生頁，保留即可，不要刪也不要重建。但它不是本人說的「跟其他 repo 一樣的內部網頁」。要補上的是另一個載體，`native-status.json` 的 `artifact_*` 欄位目前是 null，正好留給它；兩個載體分欄記，不要混。

## 6. 給 creator／主責的可執行 recipe（本輪未執行）

前提：由有 `Artifact` 的 session 執行——(a) 本人在 VS Code Remote 開 P3 對話，或 (b) launcher 主責 Codex 用 Linux PTY adapter 代建。(b) 等同另一支 launcher，要由 Codex 或本人核可；長期作法是把官方 `launch-claude.sh` 的互動分支補一條 Linux `script -q -e -c` 路徑（P1 檔案，本輪不改）。

1. 查重：`Artifact {"action":"list","scope":"mine","limit":50}`，找標題「韭菜之聲｜主持人工作桌・互動預覽」（`preview.html` 的 `<title>`）。有就改走第 3 步的 `url` 就地更新，沒有才新建。
2. （可選）`Artifact {"action":"quickstart","intent":"other","design_systems":false}`；P2／P4 都是先跑這個再 publish，不套範本就做一般頁。
3. 發布：`Artifact {"file_path":"/home/chenkuichen/app/jcv-podcast/podcast/review/production-interface-preview-2026-10-09/preview.html","icon":"…","description":"韭菜之聲主持人工作桌介面預覽（DEMO，未接正式後端）"}`。
   - `preview.html` 是 29,113 bytes、沒有外部 `http(s)` 資源，可直接發；P4 曾發過 6.7 MB 的單檔，大小不成問題。
   - 頁面是純 DEMO、沒有後端，**不要帶 `capabilities`**。除非本人要「勾完能被讀回」，那才帶 `{"db":{}}` 並改頁面寫入 collection。
   - 無人看螢幕時設 `CLAUDE_CODE_ARTIFACT_AUTO_OPEN=0`。
4. 原文記下回傳的 `Published … at https://claude.ai/artifact/<id> (Version N, version id …)` 和 `readable by only you`，不要自己組網址。
5. 讀回：先 `Artifact {"action":"read","url":"<url>"}` 取標頭（owner／private／version），再 `Artifact {"action":"read","url":"<url>","path":"index.html"}` 取存檔，切掉前 355、後 15 bytes（每次都要實量，不要假設），比對 `preview.html` 的 SHA-256 `74509480a723c3c9466c003132ed34b4c9f59571c3f4a2571364376761390fd5`。
6. 回執寫進 `native-status.json` 的 `artifact_id／artifact_url／artifact_version／sharing_readback／body_readback`；Docs 的 `native_doc` 欄位不動。

## 7. 沒做的事

- 沒有建立、更新、刪除任何 Artifact 或 Doc，沒有改 creator 的檔案。
- 沒有開瀏覽器驗證任何舊頁，沒有公開或分享任何舊作品；報告裡的作品 ID 已截短。
- 沒有改 P1／P2／P4、SPEC、EP、registry、排程、GCP、正式 VM、Notion。
- 讀過一份 Codex 本機 session（`~/.codex/sessions/2026/10/06/rollout-…01a11165….jsonl`），只抽出啟動 Claude 的指令片段，用來確認 adapter 怎麼被叫起來；沒讀其他內容。
