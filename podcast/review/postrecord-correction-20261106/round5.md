# PR #117 第五輪：app 校對候選

程式版本 `8a04e1de1285dadb3d2a95ee24521f64926726de`，工具分類 metadata 後修於 `db09ae0bab866322d88fd07f5b1e4f2157fa2f21`（runtime 程式不變）。依本人 2026-11-07(Sat) brief，在指定分支 merge release `6f468eac`，merge commit `57cd0c75`；沒有 rebase 或 force push。這是 REVIEW_READY 候選，不是獨立 reviewer 接受、正式部署或 live app／Notion 完成。

## 結果與接線

- 正式 worker 不叫模型：封存 request／input／instructions，停 WAITING_CORRECTION；只收指定 inbox 的 proposal，再由固定 validator、builder／projection／consumer-check 及原 append-only consumer 寫原頁。正式 runtime 拒絕 launcher route；原 launcher 只保留離線備援 seam。
- 開發 relay 使用既有 Bridge operator protocol，只能呼叫固定 P3 list／receipt／deliver endpoint；read receipt 唯讀，deliver 只建立該 job 的 proposal／receipt，不改 worker state 或其他 P3 資料。
- Drive 用原生 Apps tools 上傳原檔，逐份驗 parent／name／MIME 與 raw SHA；REQ 最後刊出，再由既有 launch-claude.sh 叫指定 app trigger。答案原 bytes 原封傳回 inbox；開發不寫 Notion。
- 同集每步 intent／receipt、native flock、累計 attempts／間隔跨 session 保留。unknown 不重送；預設一集一次 wake，只有明確非200且 operator 明確帶原 request_id，才可在既定上限／間隔內重叫。未回應、schema 壞、全退、來源改動均具名停住並告警；通知未知也不重發。
- 專名進單一 transcript-proper-names.json（含「估值三把尺」）；否定序列相同的短修字可接受，數字有增減仍標記退回。疑似聽錯數字不改但要 uncertain。
- 所有 enabled／correction.enabled／notion_append_enabled 為 false；relay timer 無 Install target。未改 availability.json、帳本、work-order 或 P2；沒有 SSH、正式連線、真 Drive、真 app、真 Notion、安裝或 merge PR。

## 同版驗證

最終數字及逐份 log SHA 見 [round5-verification.json](round5-verification.json)；原始 console 保留在本工作樹 `.tmp/round5/`。程式 source bytes／SHA 見 [round5-source.json](round5-source.json)。測試時已固定 source，後續報告 commit 不改程式。

| 實跑 | 結果 |
|---|---|
| Node 核心：validator、fake Bridge protocol、真 builder／projection、postrecord boundary | 96/96 PASS |
| 真 sync CLI 全檔（fake Notion API，沿原 sync 程式） | 121/121 PASS；與核心合計217/217，原 consumer console 保留 |
| Python `test_postrecord_*.py`（含19個 app／native adapter／告警測試） | 88/88 PASS |
| 原 Drive native adapter fixtures | 15/15 PASS |
| manifest-only／runtime manifest tests | closure PASS，469檔、0 hash 不符；3/3 PASS |
| package test:ci 相同檔案清單，`--test-concurrency=1` | 895/895 PASS |
| 全 Node，`--test-concurrency=4` | 5277/5307 PASS、29 FAIL；其中工具分類錯誤已修、註冊 gate 2/2，其他失敗名稱與既有負件相同；沒有宣稱全套綠燈 |
| 全 Python discovery | 378 run：372 PASS、5 ERROR、1 SKIP；5個錯誤名稱與第三輪相同，兩個測試檔和合入後基準原 bytes 相同 |

fake launcher 是實際 child process，但只執行 fixtures/fake-app-wake.py；不載模型或 RemoteTrigger。測試包含正常完整往返、app timeout、壞 JSON／跨集／全退、跨 tick／重啟只叫一次、明確非200的間隔／上限、unknown wake／upload／delivery 不重送、晚到 proposal 拒收、錄音時段延後、input SHA 漂移、Drive raw／metadata 不符、通知未知不重發及三次失敗上限。fake Bridge 的 deliver 真的走正式 inbox module；fixed validator／builder／projection 沒有 stub。

保留負件，不倒改為成功：

1. 首次 postrecord 68票有1個 runtime fixture 仍選 launcher，已修 fixture 明驗正式拒絕 launcher、app route 通過。
2. 首次完整測試期間發現新增專名靜態 import 使手動隔離 builder 缺資料檔。改成只在 makeRequest 讀清單；builder／bundle consumer 不增加無關啟動依賴。16個 builder 失敗已在固定版本核心96票重驗通過；舊 npm test 停掉後重跑完整 Node／Python，不把未完成舊 run 算通過。
3. 一次88票 postrecord在施工改 source 時正確觸發 SOURCE_CHANGED，保留 log；固定 source 後88/88通過，未削弱 source drift 門。
4. 首次預設併發 test:ci 為893/895，兩筆未修改通知計時測試失敗。原通知檔單獨33/33、整組單工895/895，未改通知 source／test 或省測試；原負件保留。
5. 工具分類盤點曾誤列一個 `.test.mjs`，機械 gate 拒絕；只刪分類中的測試項，兩項工具註冊 gate 重驗2/2通過，不削弱檔案掃描。
6. Python全套5個既有歷史原件缺失錯誤不冒稱綠燈；本輪只比對既有負件及合入後測試 bytes，未新增完整 baseline checkout 或回填歷史原件。Node負件詳見驗證 JSON。

## EP70 原件離線重播

只讀現有本機 audio.srt、request.json、app-proposal/proposal.json，並附同一 EP70 r4 fixture 原稿及新專名清單。742 cue、79筆提案：**75收、4退、25 uncertain**；改字 distance102／分母7577＝1.34618%。四筆全是 PROTECTED_SPAN，數字增減仍擋。原 bytes SHA、request 調整與輸出見 [round5-ep70-offline.json](round5-ep70-offline.json)。這不是重新叫 app，也不倒改原實測73收／6退收據；完整私人原稿／proposal 不進 git。

## 部署與未證明

正式需部署 worker、inbox endpoint、校對 rules／validator、專名 JSON 與更新 manifest；原 large-v3／s2tw／builder／projection／append-only 閉包沿既有 runtime。開發需 relay、Bridge transport、既有 Drive adapter／app-server client、ws dependency、relay service／timer／設定候選。逐檔清單與操作界線見 [runbook](../../../docs/runbooks/podcast-postrecord-transcript.md)。沒有改正式設定或安裝任何 unit。

仍需同 head 的獨立 L3 review、GitHub CI、另案正式部署／啟用與真 RSS 原音→正式 large-v3→app→inbox→fixed validator→原 Notion 全頁 fresh readback。Bridge host-local 環境 credentials、正式 operator 權限、Drive資料夾與 app 自然回覆都未在本輪 live 驗證。app 路線已裁定，不重問；只有正式部署／啟用時點、或提高預設一次 wake 的限制才需另有本人授權。
