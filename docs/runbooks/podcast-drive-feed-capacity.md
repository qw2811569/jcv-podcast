# Drive feed 容量修復與覆核原件

> **JP-38（2026-12-12）容量上限更新**：配合真實集數成長（EP78 實傳研究原件 158.82 MiB、EP79 114.12 MiB），研究原件總量上限由 `128 MiB` 調高為 `256 MiB`（`formal-reader.py` `MAX_TOTAL`）、前端分塊計畫合計上限由 `224 MiB` 調高為 `352 MiB`（`read-drive-formal-inputs.mjs` `MAX_TOTAL`，研究 256＋圖卡 96）、`resume_prepare` snapshot 上限由 `400 MiB` 調高為 `480 MiB`（`drive-cycle.py`）；單檔 `32 MiB`、合計 `800` 份、圖卡 `96 MiB` 與超限 fail-closed 皆不變，並新增研究／圖卡逾 80% 非停機預警與超限 `SOURCE_CAPACITY_EXCEEDED` 含 MiB 數的 C-P4-08 告警。以下為原 `P3-feed-capacity-20261105` 歷史紀錄。

工單 `P3-feed-capacity-20261105`，基底為正式 `5ab3e9ff9f8543238bd1729df225ffcca2f6fb37`，PR base 必須是 `recovery-base/p3-production-5ab3e9ff-20261104`。本頁記錄候選程式與唯讀預演；安裝、Claude exact-head ACCEPT、CI 及 release forward 另以協調檔及 `.tmp/feed-capacity/summary.md` 讀回，不能由此頁代證。未改 G15、正式程式、timer、packet 五欄及核心綁定。

## 收料與完整性

`read-drive-formal-inputs.mjs` 沿既有 Bridge operator 將 reader 送往正式機，只執行 Python 唯讀。首次執行既有 collector 固定 paths／bytes／完整 SHA，原件 bytes 留在正式程序內，回傳去除 base64 的計畫及原有 optional IG bindings。後續每個 chunk 上限 2 MiB，每批原始 bytes 上限 12 MiB、100 chunks；Bridge 輸出另有 18 MiB 硬上限。每批前後核 metadata 身分、registry／research brief anchors 與每個來源完整 SHA；全批完成後再核全部來源，最後在開發機依 offset 重組並核完整 SHA／bytes。任何一步失敗都不建立最終 snapshot 路徑；原錯誤／部分 bytes 留在 `-plan.json`／`-batch-N.json`，另外寫不含 base64 的 `-error.json` witness。wait 只認 plan 階段 closed/exit1 的精確 REGISTRY_TARGET_MISSING，不從錯誤 snapshot 取資料。已讀到的失敗計畫、chunks 與 transport 收據保留，不盲重試。

研究原件硬上限為每檔 32 MiB／總計 128 MiB；卡料維持每檔 32 MiB／總計 96 MiB；合計最多 800 份。先收 research brief 的 required_inputs 及選定實錄／其綁定收據，再收 supplements、glob 與 brief context，避免 optional 搶走必要原件預算。optional 超限保留 `<path>:capacity` gap 並繼續，必要原件超限用 `SOURCE_CAPACITY_EXCEEDED: <path>` 失敗；缺件、symlink、引用 bytes/SHA 不合、跨批漂移各有具名錯誤。原 `SOURCE_CHANGED_DURING_READ`、selected transcript／registry／producer brief 綁定保留。逐字稿另外收取 selection 綁定的 transcript receipt 與該 receipt 的同集 JSON `episode_inputs`；不讀音檔、不執行 ASR、不抓全部歷史目錄。

整次 collection 最長 900 秒，但自然 slot 的 collector timeout 取 min(915 秒, cutoff-now)，同時將剩餘毫秒傳給 Node 的整輪 budget；19:35(Fri)／16:30(Wed) 不再啟動正式讀取。截止時若已有本次同集完整 snapshot，只用它完成既有本地 partial readiness（最長 30 秒）；沒有就停止，不以舊集／錯誤／未完成 snapshot 續包。未知 transport timeout 仍 STOP，不重送。timer 與 cutoff 未改。

## Drive 完整列舉

2026-11-05(Thu) 實際 connector schema 的 `google_drive.list_folder` 僅接受 `url/top_k`，沒有 cursor。不能假造 `page_token`，也不能以 `search(item_type=document)` 冒充包含圖片、字型及 JSON 的整個 folder。因此本修復採有界擴列：100 → 200 → 400 → 800 → 1600。滿額頁只用來決定下一次掃描，不給任何上傳／更新／reuse 當完整清單；下次須包含前次全部 ID，且有進展，禁止重複 ID。

最後一輪必須小於請求上限、無 partial／truncated／incomplete／has_more／next token 等旗標，`complete` 若出現只能是 true。滿 1600、provider 默默限制在 100、ID 消失、錯誤／未知回覆都停止。exact-N=100/200/400/800 folders 也會因下次掃描無進展而保守停止，這是已知介面限制；安裝前須讀回 inbox 與本票 target folders 的實際筆數，遇到這些 exact-N 要明列。這是實際介面可用的擴列，不宣稱 cursor 分頁。uploader 的既有 brief 由 `drive-cycle.py` 附加同一契約；事件 verifier 只接受同樣的序列，未完成擴列前禁止任何其他工具動作。既有同父同名唯一、原件 immutable、規則／routing note／唯一 packet 的既有同 ID 更新與 packet 最後讀回規則全部保留；不刪檔。

真實 inbox `1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ` 唯讀 `top_k=200` 回傳 155 筆（沒有完整性旗標），原結果在 `drive-inbox-readonly.json`。native adapter 的 100→200 執行結果另存 `native-listing.json`。144 份新原件 upload→metadata→raw readback→packet 的正例與缺最後一份 readback 的負例為離線 fixture，不是 live 上傳證據。本票 live Drive writes=0；未碰測試 inbox。

## EP69、週五與日期口徑

預演原件位於本票隔離 worktree 的 `.tmp/feed-capacity/`：

- `ep69-v2.json`／`ep69-v2-transport.json`：正式唯讀 157 份，105,448,713 bytes，9 批，92.307 秒。`ep69-v2-comparison.json`：人工恢復 `manual-source-plan.json` 的 127 份必要原件 SHA／bytes 全部相同，mismatches=[]；第一輪漏五份 transcript provenance 的負件 `ep69-comparison.json` 保留。
- `ep69-v2-packet/readiness.json`：原 packet builder，`core_gaps=[]`、116 bound inputs，`DRYRUN_INCOMPLETE`。`--dryrun` 只建本地清單，沒有呼叫任何 Drive writer、lane 或正式寫入。此集現有卡料／非核心缺件照列，沒有宣稱整集齊備。
- `ep70-v2-plan.json`／transport：2026-11-06(Fri) 正式 registry 尚無對應集，具名 `REGISTRY_TARGET_MISSING: 2026-11-06 fri; waiting for upstream episode initialization`。未補造 registry、研究或行情；自然 slot 仍沿既有等待 upstream 流程。

族群榜 producer 使用數字 `episode=69`，原 checker 只接受 `ep69`，確為型別誤報。現在只接受同集的整數或 canonical `epN`，其他集與非 canonical 字串仍拒絕。EP69 另有真實日期差異：sector board `as_of=2026-11-04(Wed)`，已核週三對帳與 research `data_as_of=2026-11-03(Tue)`，所以以該 data date 建包時的 same-period gap 仍保留，不能因修 episode 誤報一起消掉。

R1 容量讀回實測 92.307 秒、整輪唯讀 100.425 秒；R2 重跑結果另記收據，不能把 reader 耗時當上傳耗時。完整唯讀預演（含 builder／原件比較／列舉）的耗時與輸出 SHA 記 `rehearsal-timing.json`。這不證明未執行的 live uploader 或尚未出現的 EP70 原料能在 19:35 前完成。live 上傳時間、模型 token／費用無資料時為 unknown，不能拿 fixture 耗時代入。

已由 11/4 真實原始收據計算 `historical-upload-timing.json`：144 份研究 75,734,210B，完成時間 2026-11-04(Wed) 17:39:53.443 → 17:48:27.084，跨度 513.641 秒，143 個完成間隔平均 3.592 秒。31 份卡料 33,410,295B 最早完成為 17:23:13.653；最後 packet exact readback 17:53:11.277，整個可觀察 envelope 為 1797.624 秒（29 分 57.624 秒）。這不是完整首次 call 起算：readback batch 只沿用 upload at，無獨立讀回起訖；人工作業及模型停頓也混在 envelope。

僅在「EP70 也是 175 份 raw originals、API／模型情況與該日相似」的參考情境，用上述 envelope 加 R1 唯讀 100.425 秒，為 1898.049 秒（31 分 38 秒），18:40 起約在 2026-11-06(Fri) 19:11:38；不是上界或完成保證。EP70 原件數／大小、實際上傳及 raw-readback rate、模型等待未量到，**expected Friday total=unknown，尚未證明可在 19:35 前全交付**。原 uploader 每模型 5400 秒及僅 pre-execution capacity 可換模型的規則未改。

EP70 正常由週四 18:30 postclose 的 ensure-production-episode.mjs --write 建立（Claude 6648518686 查證）；今天早上的缺 registry 是預期狀態，不能當作明日必失敗或已可用。依 r2 於 2026-11-05(Thu) 18:45 後再經既有 operator 唯讀預演，寫 EP70_CHECK；若仍無登記，立即寫 STOPPED reason=EP70_REGISTRY_MISSING_AFTER_POSTCLOSE，不等到明天。

## Runtime manifest patch 與驗收

`podcast/review/drive-feed-capacity-2026-11-05/vm-runtime-manifest.patch` 只更新本票改到、原本已在正式 manifest 的 `package.json`、`formal-reader.py`、`drive-native-adapter.py` 三筆 SHA。沒有改 deploy/ 原檔、沒有加減 manifest rows，其他 pin 原 bytes 不變。對當前候選 bytes 的最小暫存原件包套用該 patch，再跑 `deploy/check-runtime-closure.py --root <tmp> --isolated`；收據 `patched-closure.json` 已為 exit=0／status=PASS：464 份正式 manifest files、七個 lane 只作 verify-only、feed=PASS（23 份 feed files）。暫存包結束刪除，沒有留下另一棵歷史工作樹。

未套 patch 的 `runtime-manifest.test.py` 預期僅 `test_manifest_only_install_runs_every_lane_verify_only_and_writer_checks` 因三筆 hash 不符而失敗，另外兩項 closure 測試已通過，整份 log 為 3 tests／1 named error；保留完整 log。必要回歸由工單 `finish` 實跑並綁同 head，新增 transport／reader／native-listing 測試已接入 `npm run -s test:ci`。CI 只容許此 manifest closure 負件，不能豁免其他測試，也不能自行套正式 manifest。

開發 feed 安裝只能在本票啟動後的 `claude: feed-capacity ACCEPT <exact SHA>`、該 head CI 符合上述門後執行，沿 `deploy/drive-feed-install.md` 與現有 installer。保留舊 pin、原 unit bytes／drop-ins／enabled-active 狀態及 state／lock；unit timer bytes 與原檔相同。讀回 next 必須是 2026-11-06(Fri) 18:40 Asia/Taipei。收到 `FORWARD_OK` 才另開 release merge commit PR、按 release bytes 重算 pin，保留 G15 並重新送審；不合併。

## r4 同票接續（2026-11-05(Thu)）

依 PR #110 留言 6648927619 只修三點：缺 research brief 記 missing gap，reader 成功回 snapshot，由原 builder 回 `NOT_READY` 等待；brief 存在但不可讀／超限仍失敗，收件順序不變。Bridge plan 錯誤行僅移除尾端 `\r` 再精確比對，前後多字仍不得當 waiting。verifier 層新增兩筆不同名稱但相同 ID 的閒置列負例；移除 adapter 的 duplicate-ID guard 後該負例確實失敗，原件 `mutation-r4.json`。

`pre-finish-r4.json` 的 19 組工單 checks 全部 exit 0；reader 8、adapter 15、drive-cycle 33、wait 15、Node feed 57 tests 通過。`patched-scratch-suite.json` 七組全過，含 runtime-manifest 3/3；本輪 patch 已依 reader bytes 重算，仍只三筆 pin，deploy/ 原件未動。未套 patch 的 `runtime-manifest-r4-unpatched.log` 仍僅上述具名 closure test 失敗。全程 `PYTHONDONTWRITEBYTECODE=1`；finish 前以 Git NUL paths 核 ignored files，除 `.tmp/`、`node_modules/` 外為空。

本輪 EP69 live 重讀於 plan 階段以 `SOURCE_REFERENCE_BINDING_MISMATCH: episode-registry.json` 停止（`ep69-r4-plan.json`／transport／error witness），未放寬舊 brief 的 registry 綁定、未盲重送。前輪正式唯讀 `rehearsal-timing-r2.json` 保留：157 份 105,448,713B，reader 88.934 秒，整輪 114.292 秒，127 份必要原件全同、`core_gaps=[]`。本輪另以該保留正式原件 bytes 在暫存目錄執行現版 reader＋builder，127 份全同且 `core_gaps=[]`（`ep69-r4-preserved-result.json`）；這是離線重播，不能代稱新的 live 成功。

r4 指定不重跑 EP70_CHECK；另一 lane 的 2026-11-05(Thu) 21:05 收據位於主工作樹 `.tmp/feed-capacity/ep70-check/result.json`，registry 有 ep70、缺 `ep70/cowork/brief.research.json`。`brief-timing.json` 查明正常排程要到 2026-11-06(Fri) 15:30 起才產 brief，其餘原料今晚未驗。Drive／正式寫入及 lane executions 均為 0；週五 live upload 耗時仍 unknown，未宣稱已證明趕上 cutoff。

## release forward（2026-11-05(Thu)）

依 21:51 的 `FORWARD_OK`，以 `release/p3-drive-flow-v3` 的 `2816dcc3df1b516c21af46c9775f68f14350be5a` 為第一 parent，將已 ACCEPT 且已安裝開發 feed 的 `9178c524c05fc5f63559b255a20833d494f03b96` 用 merge commit 帶入獨立分支。這支 PR 不合併、不部署，開發 feed 維持原 ACCEPT SHA。worker setup 的 AGENTS／CLAUDE／.jcv metadata 不帶入 release。

package 衝突保留 release 的 historical-verdict-rulers 測試，再接上新 feed suites；reader 衝突保留 G15 的前週五來源與 owner-ruled-card 分流，selected transcript 收件維持本票先收必要原件的順序且不重複。G15 card-materials 模組與 reader 的 card collection 區段逐 byte 相同；prepare-drive-session 除數字 episode 相容修正外，G15 的 priorInputsReady 核心門不變。G15 wait 負例保留 STOPPED／零 packet／缺前週五檔名斷言，讀取次數依既已核准的截止行為改為 11 次，且精確驗證每五分鐘至截止前的完整序列；截止仍沿最後完整 snapshot 作本地判定。

本分支直接按 release 當下 bytes 更新 `deploy/vm-runtime-manifest.json` 的 package、reader、adapter 三筆 pin，其他 rows 不變。上面的 `vm-runtime-manifest.patch` 保留為 PR #110／recovery base 的歷史交付原件，不適用本 release 分支，也沒有拿它覆蓋 G15 pins。21 組本機 checks 全部 exit 0，含 runtime-manifest 3/3、Friday route 回歸；第一輪 wait 舊次數負件保留於 `.tmp/feed-capacity/forward-check-15-attempt-1.log`，修正後收據為 `forward-check.json`。PR 原生 CI 與 Claude exact-head ACCEPT 另讀回，不以這些本機結果代證。
