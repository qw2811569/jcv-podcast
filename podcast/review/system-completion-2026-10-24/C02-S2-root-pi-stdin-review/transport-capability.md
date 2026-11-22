# 原 Pi 05a：stdin controller transport，可審未執行

PREPARED_NOT_RUN。僅 `once.py`＋本說明由本 agent ownership；沒有寫 Root release、actualstdin、sentinel、lock 或 runtime run outputs，0 Pi／MCP／模型／產品測試／source apply。Root 全文核 code 與 pins 後另具名 run。X/T/M 原作者／Pi 額度、source 接受和 normal／兩OS 門不因這個 metadata transport 增減或重設。

## Installed source 能力與缺口

- 既有 MCP bridge `/home/chenkuichen/.local/share/pi-mcp-bridge/21a5ca4d146c89f72271186a8da02fdf9f63d1c5/pi-bridge.mjs:59` 的 `spawn` 把整個 prompt 放單一 argv、stdin=`ignore`。本 helper 不修改或呼叫 bridge；長包避開這個單 argv 接線。
- 既有 `/home/chenkuichen/.local/bin/pi-gpt` 固定 `/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node`＋`/home/chenkuichen/.local/bin/pi --model openai-codex/gpt-6.1-sol`。Pi installed package=1.1.0。runtime六個實檔 SHA 在 once.py `RUNTIME_PINS` 全列，啟動前逐件核；不升級／安裝／改環境或讀憑證值。
- 以下行號以 `/home/chenkuichen/.local/lib/node_modules/@earendil-works/pi-coding-agent/dist/` 為前綴：`main.js:52–67` 完整UTF8讀stdin，再 `data.trim() || undefined`；723–732 非RPC讀stdin。`cli/initial-message.js:5–20` 無 fileArgs/positional 時只送這個stdin initialMessage，不加第二prompt。對應實際 bundled `bundle/chunks/chunk-OIM2DMFI.js` 也已純讀核到同一 readPipedStdin／buildInitialMessage 實作，並pin整chunk。
- `cli/args.js:90–101` 接 `--session`；108–125 接 no-tools；160–198 接 no-extensions/no-mcp/no-skills/no-prompt-templates/no-context-files。`main.js:426–437` 把 noTools 設 all；`core/sdk.js:148–160` empty allowed tools；`core/agent-session.js:193–196` empty allowlist連MCP也過濾。
- `core/session-manager.js:665–689` 指定path不存在／空檔仍可能 newSession；所以 helper 在 Popen 前硬拒 missing／empty／非physical regular／UUID或cwd不符，且需 Root seal 當前整檔 bytes/SHA。原session已純讀header核實 version3／id05a／cwd主repo，沒有新建。`session-manager.js:795–840` 現有session append message，helper只複讀新增公開user/assistant，原session不備份／覆寫。
- `modes/print-mode.js:80–109` JSON subscribe輸出原events、先session header後prompt；JSON mode CLI exit0本身不檢assistant error。`modes/json-event.js` message_update仍有text／thinking delta，所以本helper只存白名單metadata，從不存delta/partial/arguments。`core/agent-session.d.ts:47–109` 列明 agent_end/settled、entry、queue、compaction、retry、bash等事件；已按這版parser處理。`pi-agent-core/dist/agent-loop.js:152/182/207` agent_end.messages是本run的newMessages，非整個歷史。
- `bundle/cli-runtime.js` 的 setupCli 設 `process.title=pi`，會改 `/proc/PID/cmdline`。helper記真Popen argv，另只允實際exe為已pin Node，proc cmdline為精確wrapper expansion或原生pi title；後者不假稱仍是原argv。這不是能力probe，沒有執行Pi。

## 固定入口與 Root seal

只接受一個 positional owner：`M`、`T`、`X`。cwd固定主repo `/home/chenkuichen/app/jcv-podcast`；metadata helper實檔固定此RootR2目錄，不能copy換地方run。prompt只stdin；Popen argv固定：

```text
/home/chenkuichen/.local/bin/pi-gpt --mode json -p --session /home/chenkuichen/.pi/agent/sessions/--home-chenkuichen-app-jcv-podcast--/2026-10-23T05-28-27-509Z_05a23126-0698-47a3-a147-e0cd01493812.jsonl --no-tools --no-extensions --no-mcp --no-skills --no-prompt-templates --no-context-files
```

`--session-id`／新session／fileArgs／prompt argv／新增tools／自動第二Popen均沒有入口。`start_new_session=True`只建立此子程序自己的OS process group，供timeout/格式錯/出現tool或retry時終止自己；Pi仍是唯一原05a檔，不是新Pi session。

Root（非作者或本製備agent）在本目錄新建 `M/`、`T/`、`X/` 各自Root namespace，再寫：

1. `OWNER/actualstdin.txt` = release.prefix 的UTF8 bytes + 完整已sealed packet原byte + release.tail_marker 的UTF8 bytes。tail必非空白，最後一字不得是JS trim whitespace；packet恰一次。prefix要清楚本次是review而非實作，歷史工單的執行語態都是審查原件。
2. `OWNER/root-release.json` closed schema如下。必填真bytes/SHA；下例帶ROOT_FILLS及0值**只是格式，不能當可執行release**。packet限該owner原 `C02-S2-VS-original-R1-dispatch/OWNER/` 之physical regular檔，不可跨票。M/X填其真sealed長包。session_before只在前一票完成、05a無其他writer時封；helper讀整檔hash但不複製舊reasoning。

```json
{
  "schema": "C02-S2-root-pi-stdin-review-release/v1",
  "decision": "ROOT_NAMED_RUN_ONCE",
  "owner": "T",
  "at_utc": "ROOT_FILLS_CURRENT_UTC",
  "helper_sha256": "10ad4fcd0e1e52f9887aacf9ac933d5cff92e29e03a07b6cb9c66c776833a8aa",
  "packet": {
    "path": "/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C02-S2-VS-original-R1-dispatch/T/revision2/controller/pi-r1-recheck/supplied-text-full-r1-recheck.txt",
    "bytes": 424669,
    "sha256": "651229d011b95be3fb4075b5dc6daefa045361173e2aeb0cb5a86000f44b4283"
  },
  "actualstdin": {
    "bytes": 0,
    "sha256": "ROOT_FILLS_EXACT_RAW_STDIN_SHA256"
  },
  "effective": {
    "bytes": 0,
    "sha256": "ROOT_FILLS_EXACT_ECMASCRIPT_TRIM_UTF8_SHA256"
  },
  "prefix": "ROOT_FILLS_EXACT_THIS_REVIEW_PREFIX\n",
  "tail_marker": "\nROOT_FILLS_NONBLANK_END_MARKER",
  "session_before": {
    "bytes": 0,
    "sha256": "ROOT_FILLS_CURRENT_COMPLETE_SESSION_BYTES_SHA256"
  },
  "timeout_seconds": 1800
}
```

helper精確模擬ECMAScript trim（包括FEFF，沒有Python strip額外的0085/001C等），驗actualstdin raw與effective兩組bytes/SHA、整packet composition、release pin與self SHA。stdin.raw保存真傳輸原bytes；effective只記pin不另造prompt。runtime、session與Root seal未符就HELD，不呼叫模型。

Root逐票具名授權後，唯一run命令是 `python3 <本目錄>/once.py T`（M/X換owner）。本製備者沒有執行這個命令；不是請求新模型或授權本人重做設定。

## 一次性、同一 writer 與失敗保全

- 全owner共用 `same05a-writer.lock`，O_EXCL且記own inode；不搶／刪stale或別人的lock，不碰P3 production locks。finally只在當前路徑仍是自己的dev+inode時unlink。不同owner依序沿同05a，不能平行跑。
- Root seal/preflight通過後，`OWNER/submit-once.json` O_EXCL再建立`OWNER/run/`；sentinel永不清、不自重試。缺release／pin不符等未armed的preflight只有公開negative且0Popen；已armed即使Popen/CLI/格式失敗亦不清sentinel。外部手動Pi不受此metadata lock管理，Root須保同session單writer；session_before pin/final新user唯一檢查也會拒混入。
- 每run最多一個Popen、無MCPcall；Root需填1–7200秒明確timeout。Pi若發auto_retry／summarization retry／willRetry、toolcall/execution、追加queue或未知格式，helper保公開負件並終止自己的OS group，0第二submit。沒有改native重試設定。此為事件被觀察後停止，不虛稱可控制provider未公開的內部HTTP行為。
- run保存input pins/stdin.raw、popen.json的argv/cwd/PID/UTC/ns/Python、Node實際exe/proc觀察、public-events.ndjson、session-public.ndjson、report.md/envelope.json/completion-receipt.json。stdout/stderr原bytes只在RAM讀與計SHA/bytes，**沒有raw stdout/stderr落盤／print**。若異常中斷未drain完整，receipt的EOF flags明列，不把prefix hash稱完整raw。
- public NDJSON只含已知eventtype、計數、model/provider/stopReason/errorMessage/usage、公開assistant text與user文字hash；thinking、所有deltas、partial、tool arguments、compaction summary、queue內容與unknown payload不落盤。runtime stderr只存hash/bytes，不複製其未知內容。原生Pi自己的session仍照原機制寫入；helper不另抄其中reasoning。
- CLI0只是其中一門。需一個session header／agent_start／agent_end、last assistant非空且stopReason=stop／無errorMessage／固定model/provider／toolcall和execution皆0／無parser錯；同session dev+inode+原整段bytes+header exact、新增恰一user text hash/bytes等effective stdin、新增恰一assistant text等最後report，才是 `COMPLETED_REVIEW_NOT_SOURCE_ACCEPTANCE`。合法review文字判REJECT仍可完成review；不因此宣告產品或source ACCEPT。
- error／length／aborted／CLI非0／缺agent_end／缺user pin／未知輸出／append drift均HELD negative。失敗也核並保session before/after metadata與能合法擷取的公開append；缺件原值保，不補report/Done。report只保存最後完整assistant.text原bytes，不把delta拼成假完成報告。

## 本輪純靜態檢查與 pins

觀察UTC：2026-10-24T20:14:17.461608+00:00。

- `once.py`：32094B／SHA256 `10ad4fcd0e1e52f9887aacf9ac933d5cff92e29e03a07b6cb9c66c776833a8aa`／650行，完整code就是同目錄原件，供Root全文審。
- Python `compile(source, path, 'exec')`／`ast.parse`只在RAM；沒有import/執行helper、沒有pycache、沒有Pi/version/help probe。
- release範例JSON roundtrip PASS；trailing whitespace／CR／末行newline靜態PASS；AST僅一個Popen，沒有shell=True。
- 這些只證metadata source可解析，不是transport live PASS或模型review。Root核pin後另具名run；本目錄此時只有兩份prep原件，沒有grant/sentinel/run。
