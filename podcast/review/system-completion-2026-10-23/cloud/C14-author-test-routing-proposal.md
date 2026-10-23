# C14 author test routing proposal

結論：沿用既有 isolated runtime router 與 pinned launcher snapshot，現在沒有 runtime／test／CI 改動需求。`test:ci`、`test:bug45` 未直接列 author 是事實，但不足以判必跑 CI 漏測。這份只證當前 source 接線，尚無本次 final same-tree CI 執行證據。

## 真正的必跑路徑

`.github/workflows/podcast-ci.yml:45,69–70` 的 `fast` job 直接執行 `npm run test:podcast-runtime:isolated`，沒有該 step 的條件排除；該 script 執行 `node podcast/tools/test-isolated-runtime.mjs`。router:120–125 讀 `test:podcast-runtime` 的 exact file list，再加固定 extras、保序去重。當前 core 62 檔、合計 66 檔，author 恰一次。

router:129–134 的 filter 是完整二分：withWorkspace 3 檔、其餘 63 檔；沒有 omit author。:240 真正呼叫 `runner(process.execPath, argv, …)`，有 workspace 組的 source-derived argv 為：

```text
--test --test-concurrency=2
podcast/tools/run-podcast-author-job.test.mjs
podcast/tools/run-research-mainline-job.test.mjs
podcast/tools/podcast-recording-deadline.test.mjs
```

沒有 test-name-pattern／exclude／skip argv；Node 會收到整份 author suite。這是 source 推導，沒有在本單啟動 child 或 CI。超時未啟動組回 124，child 非零亦不轉成功。

## workspace 與新增 cases

router:81–107 驗七個 launcher 檔及 manifest，manifest anchor 為 1398 bytes／SHA256 `b73d666d9350be7b6e7945a1410b3b63a8db457a6ae35fd2ad7f613e5da34056`。:203–225 只把已驗的記憶體 bytes 複製到臨時 workspace；:137–159 為該組明確注入 `PODCAST_WORKSPACE_ROOT`、空 `PODCAST_ENV_FILE`、隔離 HOME／受控 PATH，不繼承外層 provider env。這是既有 C01 snapshot fixture，不能當目前外部 P1 launcher 或 live 模型驗收。

同一 `run-podcast-author-job.test.mjs` 的 :1300 合法同窗重用、:1318 outer 合法但 inner episode／air_date 外來時 refresh 並阻止外來正文、:1346 新 window 再 capture，均隨整檔進上述 argv。既有 :902 launcher case 仍保留兩次 `spawnSync`、四個 assertions：JSON exit=0／result=OK，預設 exit=0／stdout=TEXT；`--local`、brief bytes、cwd、10 秒 timeout、MODEL_HANDOFF_* 刪除語義原樣。

## 原失敗不改判

Cloud 原 `C05-C06-R1/direct-suites.stdout` 為 80838 bytes，SHA256 `a8ad46d90789731161198e2b12c66e40ab302b1cdbba030e8c15f58911527bcf`。其 330 tests／329 pass／1 fail／0 skip，exit=1；唯一失敗 :902，在 :926 `resolveWorkspaceRoot` 拋 `PODCAST_WORKSPACE_ROOT_UNSET`。直接三 suite 的環境缺件仍為 FAIL；不能以本 source 分析改寫成已跑過 isolated CI。原 stdout／stderr／exit／result.json 保留，逐檔 pins 見同名 JSON。

## 後續驗證與 ownership

先等 C05/C06 R1 Pi 與 C08 唯一 author owner 完成序列工作，由 root 凍結完整 source SHA。維持現有 routing，不為此改 author.test、package 或 router。由 C01／root 在已核准環境實跑既有 isolated runtime，保存 step／exit、source SHA、launcher manifest pin 與完整 TAP；核對上述 cases 及原 launcher case 都實際出現、0 fail／0 skip，並區分未執行／環境拒絕。最後四個 required jobs 必須在同一凍結樹完整通過，不能拼不同版本的綠燈。

本單只新增兩份 proposal；沒有 suite／模型／網路／CI 操作，也沒有環境、Git 或 source 寫入。精確 source hashes 與前後一致性見 JSON。若後續要抽離 launcher case，技術上可完整搬移且只縮小未使用的 author fixture setup；但不是當前必要工單，且 `.integration.test.mjs` 仍會被 `test:node` 的 `*.test.mjs` 收入，不能靠改名假隔離或漏掉原四個 assertions。
