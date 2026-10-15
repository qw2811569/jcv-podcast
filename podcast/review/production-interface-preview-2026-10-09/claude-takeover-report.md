# Claude 接手原生預覽：結果

**結果：pending native artifact。未建立、未發布、未取得 URL。** 本 Claude session 實查後確認自己沒有原生 `Artifact` 工具；跨 repo 成功案例全部走「互動式 Claude Code CLI 的原生 `Artifact` 工具」，這條路在本 host 被既有 launcher 擋下，本輪無權繞過。

- 執行者：Claude Opus 5.5（`claude-opus-5-5[1m]`），單人，未再派模型、未付費 API fallback
- host：`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`，physical cwd `/home/chenkuichen/app/jcv-podcast`
- 共用頁：`shared-context.py check` = `PASS`，revision 5，state SHA `f8f49f4d…df39`
- 日期：2026-10-09(Fri)

## 1. 本 session 實際能力（不是推論）

| 查核 | 實際結果 |
| --- | --- |
| 本 process 啟動方式（`ps -p $PPID`） | `claude --print --output-format json --permission-mode bypassPermissions --no-session-persistence`；上層 `timeout 900 bash /home/chenkuichen/app/test/scripts/launch-claude.sh --local …`，由 Pi `exec_bridge` 呼叫 |
| `ToolSearch select:Artifact,ArtifactCheck,ArtifactData` | `No matching deferred tools found` |
| `ToolSearch "artifact publish"` | 只回 Claude Docs `read` 與 Notion `create-attachment`，沒有 Artifact publish |
| Claude CLI 版本 | `2.1.294 (Claude Code)` |

`--print` 是 SDK 模式，原生 Artifacts 預設關閉；P1 launcher 第 113 行註解即寫明「Native CLI-only tools (such as Artifacts) can be absent in --print/SDK mode」。所以這次缺工具是**本 session 的模式限制**，不能推論帳號做不到。

## 2. 跨 repo 成功案例：真實 transport

| 案例 | 工具／參數 | 回執 | 狀態 |
| --- | --- | --- | --- |
| P4 課程講師頁 R123 | Claude 原生 `Artifact` 工具，`publish` 帶 `url` 就地更新；`read` 長網址無 path＋短網址 `path=index.html`＋專屬 `out_dir` | `/home/chenkuichen/app/jcv-courses/lecture/新手投資講座/完整備課網站驗收/2026-09-21-R123/native/native-receipt.json`：ID `145917dc-6c65-412d-a76b-b6b77d9a988a`、Version 96 `1789939414-6108`、wrapper 前 355＋後 15 bytes、core 逐 byte 等於來源 | 歷史（2026-09-20），報告寫「無 curl、無瀏覽器」 |
| P4 R123 cross-review | 同一原生 `Artifact read`，另一模型 session（`claude-fable-5-1`） | 同目錄 `native-receipt.cross-review.json` | 歷史 |
| P3 週三產業地圖 | 原生 CLI `Artifact` 工具 list → publish → read；Code 代建走 `launch-claude.sh --local --interactive <brief>`（macOS 真 TTY） | `podcast/wednesday-artifact.md` 第 21–31、58 行：ID `1c6b1176-c19e-40a8-bb2a-4ac1198bce5c`，Version 15 `1790765919-0763`，2026-09-30 | 歷史；只讀，未碰 |

兩份 P4 回執都沒記錄 host；來源路徑是舊 `docs/self-media/…` 版面，執行時的機器本輪無法從檔案證明。P3 紀錄與 P1 launcher 一致指向「互動式 CLI＋macOS TTY」。

**共同點：全部是互動式 Claude Code 的原生 `Artifact` 工具；沒有任何一例是 `--print`、Browser Bridge、Claude Docs MCP 或 HTTP 直傳。**

## 3. 目前可用路線逐一判定

| 路線 | 判定 | 根據 |
| --- | --- | --- |
| 本 session 原生 `Artifact` 工具 | 不可用 | 第 1 節 ToolSearch 實查無此工具 |
| `launch-claude.sh --local --interactive` | 本 host 被擋 | P1 `scripts/launch-claude.sh` 第 115–117 行：`uname -s != Darwin` 或非 TTY 即 `--interactive requires macOS, a TTY, one readable brief file`；前次 Pi 實跑 exit 1 已記於 `native-status.json` |
| 直接在本 host 跑互動式 `claude` | 未嘗試（禁止） | brief 明令不繞 launcher、不偽裝 uname；Linux 上互動 CLI 是否提供 `Artifact` 工具**未驗證** |
| Claude Docs MCP（`mcp__claude_ai_Claude_Docs__*`） | 不符本契約，未建立 | 官方 guide 實讀：上傳檔案要靠 Artifact 工具的 `upload_asset`（本 session 沒有）；Docs 是區塊式文件，widget 內的勾選／輸入「reload 即消失」，不能承載原 HTML 的 CSS／JS；**不能用名稱查找**（"no lookup by name here"），無法完成同名作品查重；**沒有任何 docs 工具能讀分享範圍**（"no docs tool shares a doc or shows who has access"），private 無法原生讀回。拿它建一份 Doc 等於把 HTML 改寫成另一種東西，違反「上傳既有 HTML」與 private 讀回 |
| Browser Bridge（opencli） | 不可用 | 前次 `opencli doctor` 未連線、無 profile（`native-status.json`）；本輪未重跑 |
| Notion `create-attachment` HTML embed | 不適用 | 那是 Notion 頁不是 Claude Artifact，且 brief 禁止寫 Notion |

## 4. 同名作品查重

**未完成。** 本 session 沒有能列出本人 Artifacts 的工具（原生 `Artifact list` 不在、Docs MCP 不支援名稱查找）。所以「韭菜之聲｜主持人工作桌・互動預覽」是否已存在仍是未知；未知就不建，避免重複。週三產業地圖與課程 Artifact 均未讀、未改。

## 5. 要完成需要的具體條件（擇一）

1. **本人在 Mac 真 TTY 跑既有入口**（已批准、已有成功紀錄的路）：在 P1 workspace 根目錄執行
   `bash scripts/launch-claude.sh --local --interactive /home/chenkuichen/app/jcv-podcast/podcast/review/production-interface-preview-2026-10-09/claude-native-prompt.md`
   ——但 Mac 端的檔案路徑要換成 Mac 上的 P3 副本，`preview.html` 需在同目錄。
2. **P2／Codex 擴充 launcher**（本輪不改外部 repo，只提需求）：讓 `--interactive` 在 Linux 開發 VM 上以真 pty 跑，前提是先在 Linux 實測互動 CLI 有 `Artifact` 工具；或提供一個不關閉 Artifacts 的非互動入口。這屬共用 launcher，owner 是 Codex（共用頁「AI 分工」）。
3. 由本人在 claude.ai 網頁上傳 `preview.html` 並貼本目錄 `claude-native-prompt.md`（純手動，非本 session 可做）。

任一路線成功後，回執要含：同名查重結果、actual ID、平台完整 URL、version、owned by you／private、正文讀回（記 wrapper 與 core 是否等於來源 SHA，見下）。

## 6. 來源固定值（供下一位對照讀回）

- `preview.html`：29,113 bytes，SHA-256 `74509480a723c3c9466c003132ed34b4c9f59571c3f4a2571364376761390fd5`（本輪 `sha256sum` 實算）。平台會加 wrapper（P4 前例為前 355＋後 15 bytes），讀回要先切 wrapper 再比 core，不可直接比整檔
- 本機 Playwright 測試與截圖（`preview.test.cjs`、`*.png`）只證明本機 render，不是原生互動驗收

## 7. 本輪沒有做的事

- 沒有建立／更新任何 Artifact 或 Doc，沒有產生任何 URL
- 沒有改 SPEC、EP 稿、registry、排程、GCP、正式 host、Notion
- 沒有讀取或搬動 credential／token，沒有繞 launcher，沒有偽裝 uname
- 四頁籤、DEMO 警語、使用說明、互動能力的**原生**驗證都未做（沒有原生作品可驗）
