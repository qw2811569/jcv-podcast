# Drive feed 容量修復與覆核原件

工單 `P3-feed-capacity-20261105`，基底為正式 `5ab3e9ff9f8543238bd1729df225ffcca2f6fb37`，PR base 必須是 `recovery-base/p3-production-5ab3e9ff-20261104`。本頁記錄候選程式與唯讀預演；安裝、Claude exact-head ACCEPT、CI 及 release forward 另以協調檔及 `.tmp/feed-capacity/summary.md` 讀回，不能由此頁代證。未改 G15、正式程式、timer、packet 五欄及核心綁定。

## 收料與完整性

`read-drive-formal-inputs.mjs` 沿既有 Bridge operator 將 reader 送往正式機，只執行 Python 唯讀。首次執行既有 collector 固定 paths／bytes／完整 SHA，原件 bytes 留在正式程序內，回傳去除 base64 的計畫及原有 optional IG bindings。後續每個 chunk 上限 2 MiB，每批原始 bytes 上限 12 MiB、100 chunks；Bridge 輸出另有 18 MiB 硬上限。每批前後核 metadata 身分、registry／research brief anchors 與每個來源完整 SHA；全批完成後再核全部來源，最後在開發機依 offset 重組並核完整 SHA／bytes。任何一步失敗都不產生成功 snapshot。已讀到的失敗計畫、chunks 與 transport 收據保留，不盲重試。

研究原件硬上限為每檔 32 MiB／總計 128 MiB；卡料維持每檔 32 MiB／總計 96 MiB；合計最多 800 份。必要原件超限用 `SOURCE_CAPACITY_EXCEEDED: <path>` 失敗；缺件、symlink、引用 bytes/SHA 不合、跨批漂移各有具名錯誤。原 `SOURCE_CHANGED_DURING_READ`、selected transcript／registry／producer brief 綁定保留。逐字稿另外收取 selection 綁定的 transcript receipt 與該 receipt 的同集 JSON `episode_inputs`；不讀音檔、不執行 ASR、不抓全部歷史目錄。

整次 collection 上限 900 秒；wait 的子程序邊界配合為 915 秒。週三 15:35–16:30、週五 18:40–19:35 的既有絕對截止與跨截止處理未改；未知 transport 結果仍 STOP。這是分批 transport 的執行邊界，沒有延長 slot 或改 timer。

## Drive 完整列舉

2026-11-05(Thu) 實際 connector schema 的 `google_drive.list_folder` 僅接受 `url/top_k`，沒有 cursor。不能假造 `page_token`，也不能以 `search(item_type=document)` 冒充包含圖片、字型及 JSON 的整個 folder。因此本修復採有界擴列：100 → 200 → 400 → 800 → 1600。滿額頁只用來決定下一次掃描，不給任何上傳／更新／reuse 當完整清單；下次須包含前次全部 ID，且有進展，禁止重複 ID。

最後一輪必須小於請求上限、無 partial／truncated／incomplete／has_more／next token 等旗標，`complete` 若出現只能是 true。滿 1600、provider 默默限制在 100、ID 消失、錯誤／未知回覆都停止。這是實際介面可用的擴列，不宣稱 cursor 分頁。uploader 的既有 brief 由 `drive-cycle.py` 附加同一契約；事件 verifier 只接受同樣的序列，未完成擴列前禁止任何其他工具動作。既有同父同名唯一、原件 immutable、規則／routing note／唯一 packet 的既有同 ID 更新與 packet 最後讀回規則全部保留；不刪檔。

真實 inbox `1yA7vujHM3gEFxxR0d3P0OROc8j9doVuJ` 唯讀 `top_k=200` 回傳 155 筆（沒有完整性旗標），原結果在 `drive-inbox-readonly.json`。native adapter 的 100→200 執行結果另存 `native-listing.json`。144 份新原件 upload→metadata→raw readback→packet 的正例與缺最後一份 readback 的負例為離線 fixture，不是 live 上傳證據。本票 live Drive writes=0；未碰測試 inbox。

## EP69、週五與日期口徑

預演原件位於本票隔離 worktree 的 `.tmp/feed-capacity/`：

- `ep69-v2.json`／`ep69-v2-transport.json`：正式唯讀 157 份，105,448,713 bytes，9 批，92.307 秒。`ep69-v2-comparison.json`：人工恢復 `manual-source-plan.json` 的 127 份必要原件 SHA／bytes 全部相同，mismatches=[]；第一輪漏五份 transcript provenance 的負件 `ep69-comparison.json` 保留。
- `ep69-v2-packet/readiness.json`：原 packet builder，`core_gaps=[]`、116 bound inputs，`DRYRUN_INCOMPLETE`。`--dryrun` 只建本地清單，沒有呼叫任何 Drive writer、lane 或正式寫入。此集現有卡料／非核心缺件照列，沒有宣稱整集齊備。
- `ep70-v2-plan.json`／transport：2026-11-06(Fri) 正式 registry 尚無對應集，具名 `REGISTRY_TARGET_MISSING: 2026-11-06 fri; waiting for upstream episode initialization`。未補造 registry、研究或行情；自然 slot 仍沿既有等待 upstream 流程。

族群榜 producer 使用數字 `episode=69`，原 checker 只接受 `ep69`，確為型別誤報。現在只接受同集的整數或 canonical `epN`，其他集與非 canonical 字串仍拒絕。EP69 另有真實日期差異：sector board `as_of=2026-11-04(Wed)`，已核週三對帳與 research `data_as_of=2026-11-03(Tue)`，所以以該 data date 建包時的 same-period gap 仍保留，不能因修 episode 誤報一起消掉。

容量讀回實測 92.307 秒，低於現有 3300 秒等待窗；完整唯讀預演（含 builder／原件比較／列舉）的耗時與輸出 SHA 記 `rehearsal-timing.json`。這不證明未執行的 live uploader 或尚未出現的 EP70 原料能在 19:35 前完成。live 上傳時間、模型 token／費用無資料時為 unknown，不能拿 fixture 耗時代入。

## Runtime manifest patch 與驗收

`podcast/review/drive-feed-capacity-2026-11-05/vm-runtime-manifest.patch` 只更新本票改到、原本已在正式 manifest 的 `package.json`、`formal-reader.py`、`drive-native-adapter.py` 三筆 SHA。沒有改 deploy/ 原檔、沒有加減 manifest rows，其他 pin 原 bytes 不變。對當前候選 bytes 的最小暫存原件包套用該 patch，再跑 `deploy/check-runtime-closure.py --root <tmp> --isolated`；收據 `patched-closure.json` 已為 exit=0／status=PASS：464 份正式 manifest files、七個 lane 只作 verify-only、feed=PASS（23 份 feed files）。暫存包結束刪除，沒有留下另一棵歷史工作樹。

未套 patch 的 `runtime-manifest.test.py` 預期僅 `test_manifest_only_install_runs_every_lane_verify_only_and_writer_checks` 因三筆 hash 不符而失敗，另外兩項 closure 測試已通過，整份 log 為 3 tests／1 named error；保留完整 log。必要回歸由工單 `finish` 實跑並綁同 head，新增 transport／reader／native-listing 測試已接入 `npm run -s test:ci`。CI 只容許此 manifest closure 負件，不能豁免其他測試，也不能自行套正式 manifest。

開發 feed 安裝只能在本票啟動後的 `claude: feed-capacity ACCEPT <exact SHA>`、該 head CI 符合上述門後執行，沿 `deploy/drive-feed-install.md` 與現有 installer。保留舊 pin、原 unit bytes／drop-ins／enabled-active 狀態及 state／lock；unit timer bytes 與原檔相同。讀回 next 必須是 2026-11-06(Fri) 18:40 Asia/Taipei。收到 `FORWARD_OK` 才另開 release merge commit PR、按 release bytes 重算 pin，保留 G15 並重新送審；不合併。
