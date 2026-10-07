# 研究主線拒簽續作：一次修訂，不把分歧藏成現金或漏發

這是對 `ep60-mainline-omission-repair-2026-09-27.md` 第三項未完缺口的後續修復。獨立 Claude 實作反證留在 workspace `.tmp/podcast-mainline-revision-design/implementation-review.md`，它先判 **REJECT**，實際找出四條反例；Code 已依反例改程式。本文只證明接線與隔離 fixture，不宣稱 EP60 自然排程、真模型或公開圖卡已完成。

## 交付行為

- v1 雙方簽同 SHA，原路發行；只有模型正常結束、各自實際 append 段落零簽名，才算具名拒簽。錯 SHA、多簽、代簽、改前文一律硬停，不取得修訂資格。
- 真拒簽才開唯一一次 r2：保留 v1 提案與互審 exact bytes；Claude 寫 `research-mainline-decision-r2-<date>.json`，Claude、Codex 依序在 `research-mainline-mutual-review-r2-<date>.md` 後簽同版 SHA。r2 mutual 的固定 header 釘 v1 提案與拒簽互審 SHA；issuance 若成立，釘 r2 mutual 而非 v1。
- r2 只能沿用 v1 候選池與 `evidence_as_of`；已引用來源不能換 bytes。新增來源只有 **v1 互審開始前**已存在、直到拒簽仍為相同 bytes、且在互審點名的來源可用；互審 stage 自己造檔或 r2 當場造檔都不准發行。候選池外股票仍由正式 validator 擋。
- 拒簽時點名但 r2 **沒有引用**的檔只是「可用的原版 SHA」紀錄，不是整晚凍結的活躍依賴。其他編輯 lane 可修改；若 r2 真引用，必須同時等於拒簽當時 SHA 與當下 bytes。v1 已引用的來源、v1 提案／互審／候選池，以及 r2 已引用的來源仍受 stage snapshot 保護。這是 Claude 第三輪覆核找到的根因，不靠個別檔名例外。
- r2 再拒簽或 23:00 後不能啟動剩餘模型時，報 `DECISION_DISPUTED`，重跑不買 r3；不改成 CASH。隔天依既有規則登記 `MISSED_ISSUANCE`，但預檢通知保留雙方分歧與 v1／r2 證據路徑，不說成忘記選股。
- r2 提案者可用唯讀 `node tools/run-research-mainline-job.mjs --check-inputs --revision --episode ep<N>` 在 stage 結束前修 closed schema／來源錯誤；正式 writer 之後再驗一次。互審引述舊簽名需加引用前綴或 fenced code；檢查器不把引用算簽名。

## 反證與驗收

- Claude witness `W1–W4` 原先各自證明 SHA undefined、舊簽名誤判、拒簽後造來源仍發行、隔天分歧名稱消失；修後同四支**預期轉紅**，因它們斷言的是缺陷仍存在。`W5` 23:00 不再買模型維持綠。這不是 4 個產品測試失敗，而是負例已不能重現；正式新正例／負例納入 `run-research-mainline-job.test.mjs` 與 `research-mainline-preflight.test.mjs`。
- 主要固定測試含：兩邊任一方拒簽、r2 成功雙簽、r2 再拒與重跑零模型、23:00 時限、代簽／錯 SHA、候選池與來源保護、r2 CLI 自查、週六通知保留爭議。
- 第三輪根因反例 P8a／P8b／P8neg 已轉為正式測試：點名的既存檔在 r2 producer stage 中、或兩次 run 之間被其他 lane 編修且 r2 未引用，應能發行；r2 實際引用改版檔必須擋住。另補本 lane 自己的 r2 輸出提及與 v1 fenced 簽名解析。
- Claude 第四輪以 9/9/7 REJECT 指出兩個真正的缺口：拒簽 stage 自寫來源可能混入 pin，以及重跑 pin／r2 引用檔在互審中變版缺少正式測試。修後，互審前一次盤點 `ep<N>/` 與 `data/` 合格來源的 exact SHA，拒簽時只收盤點中同版且點名的來源；不對未引用檔施加整晚凍結。EP58 與 data 實測盤點 2,249 檔、1,106,316,462 bytes，約 1,111 ms（此機單次測量，非 SLA）。兩方互審 stage 自寫檔、重跑偷渡、已引用檔互審中漂移均有正式負例；`ownOutputs` 死碼已移除，測試不再冒稱覆蓋它。
- 第五輪 Claude 10/9/8 REJECT 指出盤點不重建需獨立跨 run 負例，以及單一旁支檔 EACCES／消失不該阻擋正常 v1 雙簽。現在單檔讀取失敗只讓該檔失去 r2 資格，目錄層級錯誤仍停；新增「拒簽 stage 造檔 → 下一 run 才完成互審」與「單檔不可讀、之後恢復」正式測試。
- 真模型輸出、未來週五自然排程、以及 EP60 卡片語意與節目口播是否一致，仍需當集實際回執；schema PASS 不能代替內容判斷。

本輪原始收據摘要：

```text
node --test tools/run-research-mainline-job.test.mjs tools/lib/research-mainline-preflight.test.mjs
ℹ tests 58 / pass 58 / fail 0

node --test /Users/chenkuichen/app/test/.tmp/podcast-mainline-revision-design/witness/witness.test.mjs
W1–W4 ✖（預期：這四支在斷言舊缺陷仍存在） / W5 ✔（23:00 保護仍有效）
W2 ISSUED（舊簽名引文不再使真正雙簽失敗）
W3 SOURCE_DRIFT（拒簽後才造來源，不得發行）
W4 Saturday MISSED_RECORDING_REQUIRED + writer_status DECISION_DISPUTED + v1/r2 路徑

node --test /Users/chenkuichen/app/test/.tmp/podcast-mainline-revision-design/witness/probes.test.mjs
P1abs/P1rel/P2/P3/P4 均 ISSUED（絕對／相對既存來源、晚補未引用、lane 自己的 state 均不假漂移）
P5 DECISION_INPUT_READY → ISSUED；P6 未依 brief 引用舊簽名仍硬停；P7 未關 fence 仍不把簽名冒充有效

node --test /Users/chenkuichen/app/test/.tmp/podcast-mainline-revision-design/witness/r3-probes.test.mjs
P8ctl ISSUED；P8a ISSUED；P8b MODEL_STAGE_FAILED → ISSUED；P8neg DECISION_INPUT_INVALID
ℹ tests 4 / pass 4 / fail 0

cd docs/self-media && npm run test:podcast-runtime -- --test-reporter=dot
ℹ tests 849 / pass 849 / fail 0 / skipped 0

node tools/run-podcast-card-job.mjs --check
EP58 ALREADY_VERIFIED；friday_carousel、weekly_taiwan_watch、weekly_event_review 各 4/4；
process_settlement MISSED_ISSUANCE（圖卡完成與研究主線漏發仍分開顯示）
```

程式當版 SHA-256：`research-mainline-job.mjs` `d587efd419e7a0114a6cee1b251ce08fc6f1b3c1d400deeab56a80575e49cdce`；`run-research-mainline-job.test.mjs` `5ee689ed5aacf7eb3304a703402957815cb8a21a9c0a3568e532559278b47354`；`research-mainline-preflight.mjs` `96ad05395d02cd878e338c83d61d91828d4daa3b03d446825766626fea6d6bea`；`production-notify.mjs` `afb41e7164dbff70dfd1534107ae3251055e98e87d42bc7996016e9463fe8826`；`run-research-mainline-job.mjs` `87063806ea23e2d43c4d822d605c78925839d681871221e4850eec94480e010b`。

Claude 第四輪獨立覆核：workspace `.tmp/podcast-mainline-revision-design/root-model-review.md`（9/9/7 REJECT）；第五輪在 `.tmp/podcast-mainline-revision-design/closure-review.md` 的末節（10/9/8 REJECT）。修後第六輪定向複驗 `.tmp/podcast-mainline-revision-design/final-signoff.md` 給 **correctness／regression-safety／coverage 10/10/10**，且用影子碼 mutation 證明「重跑重建盤點」與「單檔讀取錯誤阻斷 v1」會各讓正式測試轉紅。**這只代表 static／fixture 閉環**；EP59／EP60 自然排程、真模型與實際選股／圖卡相互一致尚未驗，不能稱 live-ready。

非阻擋覆蓋補件：`data/` 路徑若在 v1 互審前存在、拒簽點名、r2 真引用，應補正式正例；現在負例已防錯發，缺正例可能讓未來重構「少發」而非「錯發」。

此 self-media 工作樹目前有大量其他未追蹤檔，本輪未代使用者將整個工作樹加入 git 或推送；本機排程讀的是目前本機檔案。若需發布到另一台主機，應先清點整組新模組的傳遞依賴，再做獨立提交，不能只提交本頁列出的四支程式。

## 不碰範圍

未修改 episode registry、已錄作品、過往 issuance／settlement、持倉或任何當集投資判斷；沒有替模型選股或自動把分歧改成 CASH。候選池要換或三輪以上修訂，需另有明確裁決，不由 runner 猜。
