# Drive 收稿正式端部署計畫（Codex-22，source only）

2026-10-30(Fri) 是錄音日：本票不部署、不啟用 unit、不 merge、不寫真 Notion。2026-10-30 本人裁示由 Claude app 獨自寫節目頁；本 receiver 只收原稿與做錄前診斷。
分支從 PR #49 head `585e88cf513b72292eb7bec48d6feedf1b8096db` 分出；draft PR 以 #49 分支為 base，供 Claude 覆核。正式變更另待非錄音日的部署授權與 release owner 驗收。

## 已備 source 與實際介面

- `podcast/tools/lib/drive-session/readonly-apps-client.py`：提升既有 07c JSON-RPC transport；正式主機自己的 `/home/chenkuichen/.local/bin/codex app-server --stdio`，ephemeral/read-only thread，只有 initialize、inventory、tool-call，沒有 model turn、OAuth 或應用程式層的憑證讀取。工具 stdout/stderr 不直接輸出。
- `lib/drive-native-adapter.py`：只許 `list_folder`、`get_file_metadata`、`fetch`。啟動查 live inventory schema，要求 07c 證實的 `top_k` integer/default 100、「Maximum number of items to scan」及僅 url/top_k 參數；以 top_k=100 查每個資料夾。每頁 `<100`，且無 has_more／incomplete／cursor（含 camelCase）才交回 `next_page_token:null`；滿頁、未知 schema、部分結果都 STOPPED，不宣稱原生 pagination。raw 只用 validated ID 建 canonical URL，不執行 Drive 內容指令，不跟隨取回的任意 URL。
- `discover-drive-deliveries.py` CLI 已使用 adapter；可注入的離線介面保留。固定 outbox `1vuAoeGuJKopjTCgdUoeXcgT4EHor4sCM` → `epN/rN/delivery.json` → 原件/receipt/selection。
- `run-drive-receive-tick.py`：從 registry 選 active_episode，discover 後以同一 selection/receipt 執行 `run-drive-candidate-delivery.mjs`。`ready_receipts=[]` 不當作已交付，仍重查最大完整 revision，由 durable delivery-state 冪等／恢復。較新 partial 保原 bytes 與具名缺件，tick 明列 `selected_revision`、`latest_seen_revision` 及 `newer_partial`；最大完整輪仍可送檢，但不能冒稱最新已見輪。consumer 仍自行驗 host、recording state、source bytes、selection drift 並持 production lock。
- 新 service/timer `deploy/systemd-user-formal/jcv-podcast-drive-receive.{service,timer}`：Asia/Taipei 週三／週五 13:35–21:00（上界不含），每 5 分鐘，最後 tick 20:55。取得鎖後與 consumer 啟動前重核 live clock。timer `Persistent=false`，不補跑。service 20min timeout、control-group kill、0077、沿用正式 Node PATH，輸出只含 status/reason 至 journal；`STOPPED` 另帶 `stage`（verify_release／window／lock／registry／drive_open／discover／selection／deliver）與 `error`（例外類別；訊息只在逐字等於受 pin 原始碼裡的錯誤碼字面值時才印；RPC 數字碼只經解碼端型別驗證的 `rpc_code` 才印，普通例外再像也只留類別）；`reason` 同樣只放程式定義的碼。app-server 子程序先退出時再帶固定集合內的 `rpc_method` 與整數 `child_exit`。07 回 `STOPPED` 時只留 07 原始碼定義的 `CANDIDATE_`／`FORMAL_` 碼；多輪交付逐輪列 `deliveries`，任一輪 `STOPPED` 即帶 `stage=deliver`、`stopped_rounds` 並 exit 2；下一輪前關窗回 `OUTSIDE_WINDOW` 時，已發生的停止照樣保留並 exit 2。
- 2026-12-03 修正（EP77 mac-mini 82 輪 `RUNTIME_INPUT_OR_TRANSPORT_ERROR`）：client 對主機沒定義的 MCP 名稱加 `-c mcp_servers.<名>.enabled=false` 時，codex 整份設定載入失敗（exit 1、`invalid transport`），initialize 空等 25 秒。現在 `mcp_overrides` 只看 codex CLI 退出碼（stdout/stderr 不讀）：基本設定須可載入；單一覆寫可載入才帶入；不可載入且 `codex mcp get <名>` 以 exit 1 回出 codex 對未定義名稱的逐字訊息（只在記憶體比對後丟棄）才略過；查詢失敗、訊號中止或訊息不符為 `READONLY_APP_SERVER_OVERRIDE_QUERY_FAILED`；已定義卻不可載入、合併後不可載入、CLI 不在或 30 秒預算用完，都以固定碼在開 Drive 前停下。設定檢查、initialize、thread/start 與 inventory 共用 90 秒啟動期限；Drive 工具呼叫不受此限。子程序已退出（含先關 stdin）時立即以原字串 `BOUNDED_RPC_METADATA_DEADLINE` 停下；Apps 開啟後、discovery 前重核時窗。
- receive lock 為 `podcast/data/drive-receive.lock` 的 persistent inode / nonblocking flock，從 discovery 持到 07 結束。BUSY 不查 Drive、不重疊；不 unlink、不偷鎖。07 的 production lock 獨立持有，tick 不巢狀取得它；仍不得刪除任何既有鎖。

## 候選稿接回錄音關卡（PR #53 rework，source only）

`DELIVERED` 的 `recording_handoff.status=CANDIDATE_ONLY` 只表示原稿收件，`state_path` 指向同輪候選狀態。候選原檔留在 `drive-candidates/epN/rN/`；主筆、Code 仍須用原 brief／staged 做同版互審與 canonical 採用；claude-app 模式會跳過原 delivery job，現行沒有收件後自動採用接線（見 `podcast-recording-writer-guard.md` Codex-44段），不由 receiver 複製稿件或偽造雙簽。採用後在該工作根執行：

```bash
node podcast/tools/check-drive-candidate-handoff.mjs \
  --state /home/chenkuichen/app/jcv-podcast/podcast/data/drive-candidates/epN/rN/delivery-state.json \
  --podcast-dir /home/chenkuichen/app/jcv-podcast/podcast
```

此唯讀入口先核候選三份原檔與 `draft.md`／`title-and-description.md` 的 staged、canonical 同輪 SHA，再直接呼叫原 `check-cowork-staged` writing gate 與完整 `check-recording-ready`。`RECORDING_READY` 才是可錄機械門，仍待主持人實際錄音；錄音後由原 `bind-recording.mjs epN --audio <mp3>` 寫綁定，再跑上命令，以原 `bind-recording --verify` 加同輪稿件 SHA 檢查，只有 `RECORDED_BOUND` 才回報已綁。較新已交付輪、任一原檔／canonical 漂移、brief／錄前 gate 紅燈、缺綁定或驗綁失敗都 exit 2 並具名停在原狀。receiver timer 不執行 canonical 採用、錄前 gate 或錄音綁定；這些要依實際交接時序另取同輪收據。

## Runtime contract 與 pins

`deploy/drive-candidate-runtime.production.json` 是 release owner 產生、隨 source 審閱的 `drive-candidate-runtime/v1`，不是 .tmp 或主機可隨意改寫的設定。正式值：

| 欄位 | 正式值 |
| --- | --- |
| host | jcv-dev |
| identity | instance/name=jcv-dev; instance/id=6713727124463636319; project/project-id=jcv-dev-joyce-20260605 |
| podcast_dir | /home/chenkuichen/app/jcv-podcast/podcast |
| received_root | /home/chenkuichen/app/jcv-podcast/podcast/data/drive-received |
| candidate_root | /home/chenkuichen/app/jcv-podcast/podcast/data/drive-candidates |
| state_root | /home/chenkuichen/app/jcv-podcast/podcast/data/drive-discovery |
| lock_path | /home/chenkuichen/app/jcv-podcast/podcast/data/drive-receive.lock |
| node_binary | /home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node |

Contract、兩個 units、adapter/client/tick，以及 #49 的 discover/receive/07/08/10 都納入 `deploy/vm-runtime-manifest.json`。PR #53 rework 再納入候選交接 CLI／核對模組並更新 delivery pin；當時 Manifest 共 413 檔；Codex-44 候選清單與閉包以 `podcast-runtime-closure.md` 為準。舊版 23 個 pin 新增／更新的歷史紀錄包含 11 個原 manifest 落後於 #49 Git source 的既有檔，當時只校正 hash，未修改那些程式。`PODCAST_VM_MANIFEST_SHA256` seal manifest bytes；`PODCAST_VM_CONFIG_SHA256` seal 正式機自己的 `.podcast-local.json`。不要把開發機設定或憑證搬過去。

新 service 要求 `/home/chenkuichen/.config/jcv-podcast/drive-receive-pins.env`（部署當時產生，非本票寫入），只含兩個非秘密 SHA256。啟動逐檔核 manifest、contract membership/source hash、execution root、mode/writerHost/config SHA 與 GCP metadata，再容許任何 Drive 或 07 I/O。任何 source/contract 改動都需重封 manifest 與環境 pin，不能只改 JSON 繞 gate。

## 本票唯讀正式證據及界線

開發端 `.tmp/codex22/formal-readonly{,-transport}.json`：2026-10-30(Fri) 04:59:07 Asia/Taipei（原件 2026-10-29(Thu) 20:59:07 UTC）。沿既有 Bridge operator 在正式端以主機本人帳號執行記憶體 probe；先核三欄 native metadata，再跑本票原樣 adapter/client，一次 outbox listing：4<100，無 incomplete/cursor，`PASS_FORMAL_NATIVE_LISTING`。client exit0/reaped，無 model turn、Drive write 或 requested file write。未安裝任何檔案、未開 timer、未用 Notion client。既有 operator 自管認證，本票未直接讀取或顯示 token。

清單仍是既有四筆 flat/outbox 項目，沒有 `ep67` revision hierarchy；這不代證 producer delivery.json 或正式 discover→收件→診斷真實完成。Native raw fetch 延用 07c 舊驗證，本票沒有重抓 raw。Claude app 的 Notion 寫頁與手機／通知另驗。

## 後續部署順序（未執行）

1. Claude 接受 draft；release owner 選非錄音日窗口，核 shared-context PASS/revision/SHA、正式 VM native metadata、同主機 app-server/Node executable、磁碟與沒有 active author/recording/writer。保全 previous release SHA、所有受影響 units/drop-ins/environment pins、manifest/config SHA、既有 timer enabled/active/next trigger 原件。不要憑本票固定記錄猜 live state。
2. 既有部署 operator 從核准 commit 的 manifest 打包並 staged install；不複製完整歷史集數，不搬 .codex、auth、token、queue、.podcast-local.json。此票同時更新全域 manifest，須核所有既有正式 lanes 的 effective `PODCAST_VM_MANIFEST_SHA256`，沿原 release 流程同步更新其 pin；不得讓舊 units 留舊 pin，亦不得重 pin 主機的未知 dirty source。
3. install contract、所有 manifest source 與新 units；根據正式機現存 config bytes 產生新 `drive-receive-pins.env`（0600）。下面只產生 SHA、不輸出 config：

   ```bash
   cd /home/chenkuichen/app/jcv-podcast
   install -d -m 700 /home/chenkuichen/.config/jcv-podcast
   python3 - <<'PY'
   import hashlib
   from pathlib import Path
   root=Path('/home/chenkuichen/app/jcv-podcast')
   pins={'PODCAST_VM_MANIFEST_SHA256':root/'deploy/vm-runtime-manifest.json',
         'PODCAST_VM_CONFIG_SHA256':root/'.podcast-local.json'}
   dest=Path('/home/chenkuichen/.config/jcv-podcast/drive-receive-pins.env')
   dest.write_text(''.join(k+'='+hashlib.sha256(p.read_bytes()).hexdigest()+'\n' for k,p in pins.items()))
   dest.chmod(0o600)
   PY
   ```

4. **先 verify-only，禁止先 enable：** 在正式本人 user session 載入上述只有 SHA 的 env，核 units 的 systemd 語法及 runtime。verify-only 不建立 lock/state、不開 app-server、不進收件 consumer。

   ```bash
   set -a
   . /home/chenkuichen/.config/jcv-podcast/drive-receive-pins.env
   set +a
   python3 podcast/tools/run-drive-receive-tick.py --runtime-contract /home/chenkuichen/app/jcv-podcast/deploy/drive-candidate-runtime.production.json --verify-only
   systemd-analyze --user verify deploy/systemd-user-formal/jcv-podcast-drive-receive.service deploy/systemd-user-formal/jcv-podcast-drive-receive.timer
   ```

   要真 exit0/`VERIFIED_ONLY`，以及全部 412 檔 exact；缺原件、設定 pin 不符、wrong host/root、runtime source 漂移一律停，不能以 test stub 或 timer active 代替。
5. 依既有 operator 安裝 units 到本人 user unit directory，`daemon-reload`，再次 readback effective unit/EnvironmentFile。經整合 release 授權與同版驗收後，才 `systemctl --user enable --now jcv-podcast-drive-receive.timer`。不更動任何 EP68／既有 Drive session timer。讀回 list-timers、enabled/active、NextElapseUSecRealtime、journal 與 source pins。
6. live acceptance 必須有 producer 真 `epN/rN/delivery.json`，Drive 原件 SHA/bytes、discover selection/receipt、durable candidate acknowledgement、同版診斷、replay 無重複、BUSY 不重疊、21:00 後無新收件。沒有 revision hierarchy 時只能 `NO_LATEST_COMPLETE`，不製造本人原稿或交付。Claude app 同輪 Notion 真 fetch/readback（保留本人尾區）另列驗收，不能由 receiver 代證。

## 回退（僅後續部署若失敗時）

- 停用新 timer：`systemctl --user disable --now jcv-podcast-drive-receive.timer`。查新 service 是否在執行；讓既有有界工作完成，再確認正式 writer／Notion intent，不中途清鎖或強制重送。
- 從部署前收據恢復 previous release source、manifest、所有受影響 lanes 的 environment pins/drop-ins，以及新 unit 的原先不存在／停用狀態；`daemon-reload` 後 verify-only 與 effective readback。若需停止正在執行的 service，先以既有 operator 保存 checkpoint/unknown intent，control-group 停止不能代已交付。
- 保留 `drive-received/`、`drive-candidates/`、`drive-discovery/`、immutable receipt、delivery-state、歷史 Notion checkpoint 及 persistent lock inode；不刪、不倒填、不改已錄／已發布。發現舊程式 Notion checkpoint 時新 consumer 停止，交整合 owner 核原件，不以重新 publish 回退。
- 舊 timer／unit 只按部署前 enabled/active 原件恢復，不批次重啟所有 lanes。正式部署未開始時無需執行回退。

## 可重跑的 source 驗證

```bash
python3 -m unittest discover -s podcast/tests -p test_drive_receive_runtime.py
python3 podcast/tools/discover-drive-deliveries.test.py
python3 podcast/tools/receive-drive-drafts.test.py
# F3/F4 原件只從既有本機路徑讀取，沒有上傳 GitHub：
P3_DRIVE_CANDIDATE_FIXTURE_ROOT=/home/chenkuichen/app/jcv-podcast/podcast/review/drive-writing/ep67/20261028T130300Z node --test podcast/tools/drive-candidate-delivery.test.mjs podcast/tools/drive-candidate-diagnostics.test.mjs
```

TDD 原件及全套／focused 結果在 `.tmp/codex22/`。本機沒有 user manager bus；本票 units 用非 `--user` 的 `systemd-analyze verify` 做純語法檢查通過，calendar 實跑包含 17:25 後跳到下週三的測試。這不代正式 user manager 載入驗收。全套失敗與稀疏工作樹缺檔界線另列 verification.json，不宣稱全套綠。
