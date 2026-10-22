# G1：四個 CI job 的真 checkout witness

Root ownership：兩份 workflow、`scripts/ci/p3-checkout-witness.py`／其測試、`native_trust.M1_FAST_SHA256` 與 `_verify_ci` 的 checkout identity 區塊／G1測試。Claude 作者仍擁有其他 F5/F6 source/tests，互不回退。

原施工計畫 C1 明列保存 actual checkout merge commit/tree，PR merge SHA 不同時用完整 tree 對應，不要求錯誤字面相同。原 `_verify_ci` 卻把 API job source head 與 checkout commit 混為一欄；四個 job 也沒有輸出完整 checkout tree／native job context 的既有 step。不能事後把候選 Git tree 當作已觀察到的 checkout tree。

本次保留 Actions 預設 PR merge checkout、全部原 jobs／命令／tests／timeouts／negative gates。只在四 job 最後追加同一個唯讀 witness step：原生 `${{ job.check_run_id }}`、source event head、run/attempt/job name；actual Git HEAD、commit parents、tree；逐 tracked path/mode/type/blob/bytes/SHA256。檔案以 no-follow FD 實讀，blob SHA1 與原 Git blob 必同、execution bit/type 必符，保留 bounds 與前後 witness，所有 rows 及 seal 留原 job log。無 token、API、fetch、sudo、VM/controller 變更或測試包裝器。

GitHub 官方 context 文件： https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#job-context 。該欄是 **check run ID**，不能先假設等於 workflow job ID。已唯讀取舊 P3 fast job 119032228052，其 API `check_run_url` 尾碼確實相同；未來本版每個 job 仍由 Root 用實際 API 對映。修正後 verifier 直接將真 check_run_id 對應 API check_run_url，與 workflow job_id 分開驗證；兩種數字不同也能合法通過，不改寫任何觀察值。

原 M1 fast body 整段為新 step 的 exact prefix（原 SHA be1b6a0b50b3d92fcb145db598d2cb4aef7016351f560df3f58f4b286d7f18a0），新完整 body 仍由精確 SHA 固定，沒有刪減任何原檢查。`G1-CI-checkout-workflow-preparation.json` 保存 before/new 與 prefix equality。

CI envelope 的 `head` 忠實表示 actual checkout commit，API run/job 的 `head_sha` 仍必綁 source。修正後嚴格解析唯一原生 witness step 的完整 header／逐row／seal，所有context、projections、每列六欄、count/total/digest都要與原log及API一致；截斷、重複、跨step/job/attempt、bool當int均拒。direct checkout 原合法格式保留；PR merge 必有同一對真 parents（source 在其中）、明列 sourceHead、checkout/tree Ref 的 actual head/tree 全同，完整逐 row 與 approved source tree 全同，raw log 要有 source head／actual checkout head／tree／job ID。不是只用 parent 關係取代 tree equality。

驗證：五項真私有 Git/FS fixtures（regular/executable/symlink、real no-ff merge、錯身份/source、bytes/type/mode drift、bounds）及45項 trust contracts 全 PASS、0skip，六檔 source 前後不變；`G1-root-tests.json`／raw logs。此處的 CI envelopes 明標 SYNTHETIC，不代真 workflow。

Root/Pi／獨立 Claude 審此 exact source delta 與新增 F6 iterator；接受後才與 F5 corrected checkpoint 整合／repin／一次最後 portable matrix，再送實際四 job。同版 workflow 原生完成、全部步驟、merge/full-tree association、loaded50 和 cleanup 仍 pending；不能使用這份計畫或 unit tests 冒 CI 綠燈。
