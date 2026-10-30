# EP68 Drive agent 備料與收件

本路線在開發機取得正式 P3 原件，以 Codex agent 的 Google Drive 工具上傳；程式只產生本機檔案，不實作上傳認證。Skill 契約為 `665ba4f6` 的 desktop-writer 0.5.0。三份候選稿的接收、可錄、Notion、圖卡、發布各自驗收。

## 原料與執行位置

正式 registry 的 `active_episode`、`air_date`、`slot_type`、`status` 是當集權威。`read-drive-formal-inputs.mjs` 沿既有 `desktop-ready/bridge-exec.mjs` 的 operator terminal 執行純讀 Python；遠端先核 metadata 的 name/id/project，回傳原 bytes／SHA，結束前再核 registry 沒變。此路線不啟動 P3 lane、不寫正式檔案。

既有 Bridge operator 會在執行時讀 P1 `.env.local` 的 `AGENT_BRIDGE_REMOTE_*`、`AGENT_BRIDGE_DASHBOARD_PIN`，以原 token/PIN 換取 operator 連線；這是 EP67 與 Codex-14 已使用的認證通道。新工具不直接讀該設定、不複製認證，也不輸出值。這與禁止的 `live_auth`／讀 `auth.json` 路線不同；後者完全未使用。Bridge helper 為既有在地依賴，此 PR 不變更它。

正式原料分兩類：核心為當集研究原件；其餘 weekly-scorecard、週五 reveal、上一週五事件前瞻／published-calls／frozen-calls／forecast-contracts 有就傳，缺件列 gaps，不阻擋。sector-board 只在週三收取。PDF 隨 source map 取回，超過單檔4MiB／總量24MiB／800檔會列缺件，不靜默稱齊。只有 registry 的本集 `in_production` 且核心原件日期一致時產生可上傳 packet。最近實錄可得就帶；缺實錄保留警告，不拿交付稿冒充。

## 本機操作

以下 `TOOLS` 指 Claude 覆核過的本 PR source 的 `podcast/tools` 絕對路徑；未 merge 時可使用保留的稀疏工作樹，不要求切換 dirty 主樹。

```bash
node "$TOOLS/read-drive-formal-inputs.mjs" --bridge-exec "$BRIDGE" --out "$SNAPSHOT" --episode ep68 --air-date 2026-10-30 --slot fri
node "$TOOLS/prepare-drive-session.mjs" --snapshot "$SNAPSHOT" --out "$PACKET_DIR" --data-as-of 2026-10-30 --method-root /home/chenkuichen/app/jcv-podcast/podcast
```

核心研究清單優先讀正式 `<episode>/cowork/brief.research.json` 的 `required_inputs`。此清單也含方法與前集，並非全部都是當集研究；本工具取當集 `editorial-intake-sources/research/`、`cowork/staged/research-pack.md`、`research.md`、當集 `research_*`／`current_research_*`／`candidate_financial*`／`editorial_intake*` role 及所綁 `data/raw/`，逐檔驗 path／SHA／bytes；週報、reveal、events／calls 為補充。brief 存在但沒有 required research inputs 會列核心缺口，不靜默改走 fallback。brief 不存在時才用上述當集 research tree／staged research-pack／research.md 非空原件判準，不用 archive 舊稿代證。

五欄 `episode/air_date/slot/data_as_of/phase` 必須與正式 registry 與本次 writing 交料相符；research brief 的 episode/air_date/slot_type/phase=research 及若有 data_as_of 也須對上。錯集、傳輸失敗、原 bytes hash 或 brief 綁定 bytes 不符是 ERROR，立即停止，不當成 not-ready 重試。

| 當時條件 | 結果 | 本機 packet／agent 上傳 |
|---|---|---|
| 核心研究全齊，其他也齊 | READY，exit0 | 立即可交 |
| 核心研究全齊，其他缺 | READY_PARTIAL，exit0 | 立即交，START-HERE 列 gaps |
| 核心仍缺，尚未16:30 | NOT_READY，exit3 | 無 packet，wait 繼續 |
| 16:30 已有部分研究、核心尚缺 | READY_PARTIAL，exit0，core_ready=false | 交現有原件／packet，START-HERE 醒目列核心缺件 |
| 16:30 完全無研究原件 | STOPPED，exit3 | 無 packet／manifest，不更新 Drive；協調檔列 STOPPED／缺件 |

`ready=true` 表示這輪可交料；資料完整性另看 `status/core_ready/core_gaps/other_gaps`。`START-HERE-EP68.md` 必須列本輪所有 gaps 的具名原件，要求 Claude app 如實列未讀到、不補造。

週五不列 sector-board 的依據：`podcast/cowork-workflow.md:40` 說週三固定族群定調、週五不套用；`:64` 的 sector-board 綁定明定「僅週三／Friday N/A」。`podcast/tools/build-cowork-brief.mjs` 的 `slotInputPaths` 週三列 sector_board，週五則列 reveal_scan、reveal_daily、verdicts、frozen／parent calls，沒有 sector_board。本 PR 同步移除正式 reader 的週五直接／brief 跟隨收取清單，及 builder 的週五必備檢查。

`wait-drive-session.py` 從2026-10-30(Fri)15:35台北起，每5分鐘透過既有唯讀通道查料，含16:30最後一查；核心齊即返回 READY／READY_PARTIAL manifest。截止固定16:30，晚啟動也不延長。跨過截止的單次唯讀取得完成後直接判定，不再等5分鐘；每次取得有195秒 timeout、builder 30秒 timeout，錯誤立即停止。每輪獨立收據在 `<root>/<UTC>/`，ready.json／stopped.json 保留缺件。本工具無 Drive 寫入／模型呼叫／排程功能。測試用合成 collector 配真 builder 驗證上述可上傳本機封包；本票沒有實際上傳 inbox。

## 上傳（只由 Codex agent 做）

固定 inbox：`1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ`；method：`1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW`。拒絕測試 inbox `1VU0wOKFfaPaPNpw1IZ3250recfAehnoV`、outbox 及其他目的地。演練只寫 `_dryrun-20261029`：`1lxGit_nmxJlCJLGUStGBbEFN8jRNrMDF`。

1. 讀 manifest，確認 `ready=true`、`status=READY|READY_PARTIAL`、`dryrun=false`、ep68、每個 local bytes／SHA 與目的 ID。資料原件以原 MIME 上傳，`file_uri` 使用本機絕對路徑，不轉 Google Docs。
2. 原件採 episode＋來源路徑＋內容 SHA 命名。同名檔為零才 upload；唯一同名檔先讀回，bytes相同才 reuse；多個或 bytes不同即 STOP，不覆寫原件、不以再 upload 解衝突。
3. method 五檔列在 `method_candidates`：列資料夾定位唯一現存同名檔，raw SHA 相同就略過，確實不同才 update **同一 ID**，保留舊 raw 備份。缺檔或同名多份則 STOP，不建立猜測入口。
4. `START-HERE-EP68.md` 是唯一說明入口，原件全數驗證後建立或更新同一 ID；先備份舊內容，絕不建立第二個同名說明檔。說明列出本集實際原件名稱與本輪全部 gaps／core_gaps；核心未齊的到期交料須保留醒目警告。舊 EP67 原件保留。
5. packet 固定更新既有 **`1YEcdoJaBGS0y0ZJY_8fFv-9AvKdiUINt`**。先列完整 inbox，確認恰有一個 `session-packet.json` 且 ID／parent／MIME正確，備份舊 EP67 raw。所有原料、method、說明驗證後，最後才 update 此 ID。五欄以外不加資訊，永不新增第二個 packet。
6. 每筆 write 後先 metadata 核 ID／parent／name／MIME，再 `fetch(download_raw_file=true)`，用真正 raw bytes 比對完整 SHA256／size；記 intent→ID→讀回 SHA 收據。signed download URL／base64 不寫 log。API 回錯或 timeout 結果未知時先查同名與原 ID，不盲目重送 mutation。

逐檔上傳不是 Drive 多檔交易。packet 最後才更新可避免新集提早曝光；不宣稱跨工具 atomic，已讀取舊 packet 的 Claude session 也不會自動換集。任何失敗保留現場與收據，不刪檔、不自行重寫 packet 回退，交主控處理。

## 收件（只有 readonly Drive）

```bash
python3 "$TOOLS/receive-drive-drafts.py" --episode ep68 \
  --broadcast-script-id "$SCRIPT_ID" --title-and-description-id "$TITLE_ID" \
  --candidate-review-id "$REVIEW_ID" --revision-folder-id "$REVISION_FOLDER_ID" \
  --output-root /home/chenkuichen/app/jcv-podcast/podcast/review/drive-writing
```

輸入以 Claude 回報的三個檔案 ID 為主。缺 ID／讀取失敗／格式或來源標記異常都只警告，其他檔照存；清單只做一次旁證，不據此換 ID。每輪寫新的 `podcast/review/drive-writing/<episode>/<UTC>/`、receipt、warnings。保留原 bytes，不改 canonical／registry／Notion，不主張已錄或發布。readonly app-server client 沿 EP67 的既有實證，無 model turn、新 OAuth、token 檔讀取或 Drive mutation。演練加 `--dryrun`，不可標三稿到齊。

## 計時與退回

預備 timer 在2026-10-30(Fri)15:35台北啟動，晚於 postclose 15:30首格；原料輪詢截止16:30，不再等到17:35。15:30／16:30來自 `deploy/systemd-user-formal/jcv-podcast-{postclose,author}.timer`，是排程依據，不是資料已備好證據。外層 RuntimeMaxSec=5400 含 agent 驗證及上傳時間，不延長16:30原料等待線。timer **先不執行**，Claude 審 source 與 brief 後才能啟用。完全無研究原件時不換現有EP67 packet，明報 STOPPED；不能說EP68已可寫。

選用 launcher：`/home/chenkuichen/app/test/scripts/launch-codex.sh`。依 P3 AGENTS 的「P1/P2只經顯式workspace設定呼叫」、README.md:7，及目前 `.podcast-local.json` 的 `workspaceRoot=/home/chenkuichen/app/test`；共用頁 revision112 指定現有 wrapper／redaction，但 P2 的維護 owner 不能代替 P3 本機設定切換。兩檔內容不同，不能按檔案時間判權威。本票不改外部 checkout。

`.tmp/drive-session/timer-command.sh` 用 `env -i` 明設 HOME=/home/chenkuichen、PATH 包含已存在的 `/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin`（本機 `/usr/bin/node` 不存在）和 `.local/bin`，以及 `CODEX_LAST_MESSAGE=/home/chenkuichen/app/jcv-podcast/.tmp/drive-session/ep68/last-message.md`。清掉 user manager 繼承的 provider overrides；既有 wrapper 用 HOME 定位現有 CLI 設定與 shared context、注入 preamble、local／ephemeral 派工，stdout/stderr 都走原 `redact-secrets-stream.sh`。CLI `-o` 直接寫最終檔，不經 stream redactor；brief 限定最終輸出非秘密狀態、收據路徑與缺件，不能放憑證／signed URL。本機登入與工具可用性仍需執行當下原件，沒有讀 token／新 OAuth。

Codex-15b 的兩個一次性 `systemd-run --user --wait --pipe --collect` transient service（無 timer）已驗：真 wrapper 的 CLI `--version` exit0；合成 provider 經真 wrapper 的 HOME／PATH／cwd、shared context／preamble、`-o` 最終檔寫入、stdout/stderr 合成字串 redaction 全過。收據 `.tmp/codex15b/launcher-receipt.json`、`launcher-preflight.log`、`launcher-version.log`；這是 transient 環境與無模型接線驗證，不證明真模型或 Drive 上傳成功。只有實際上傳後的 raw readback 才能報上傳完成。

回退是保持新入口未啟用；若已啟用，只停這個 transient unit，保留 Drive 原件及本機候選稿。無部署、merge、force 或正式 timer 變更。
