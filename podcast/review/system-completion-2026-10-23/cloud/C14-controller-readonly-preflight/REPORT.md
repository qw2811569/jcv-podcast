# C14 controller 唯讀準備

狀態：PREPARATION_ONLY_NOT_FINAL_FREEZE_OR_CI_ACCEPTANCE。這張只讀本機 exporter、指定 Git object、現有 workflow／witness 與 gh help；沒有 dispatch、API、CI、log 下載、archive、測試或 Git mutation。所有原件只新增在本目錄，未改前份 C14 report。

## 這次可確認的 Git reader

export-frozen-source.py:14 的硬編 WT 為 /home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022，實際 physical root 與 git top-level 相同。origin 是 https://github.com/qw2811569/jcv-podcast.git；此 WT 與 integration 的 git-common-dir 都是 /home/chenkuichen/app/jcv-podcast/.git。

指定已存在的 85fb27079441e92135b4d77e3b37083032fa4652 可被同 repo 解析為 commit，tree 是 b8817340bafa998a87790ae3ece5ee6bc04dc67c，該 object type 為 tree。完整 argv／stdout／stderr／exit、bytes／SHA 在 local-readback.json。沒有讀 HEAD、列全樹或 blobs，也沒有跑 exporter。

這只消除「舊 WT 不存在、不同 repo，或指定已知 object 無法解析」的疑慮。它不能證明尚未產生的 final H/T 可用，更不是 final seal。原 FINAL_GIT_READER_BINDING_UNVERIFIED 縮成 final H/T 形成後還須在同一 WT 重核 repo identity 及 H/T 的實際 binding；保留 FINAL_FREEZE_INPUT_NOT_YET_CREATED。

## 本機 CLI 與現行 workflows

/usr/bin/gh（physical path 相同）版本 2.95.0（2026-06-17）。gh workflow run --help 與 gh run view --help 都 exit 0，原始輸出、stderr 與 receipt 各自保留。沒有 gh auth、remote query 或 gh api；不需要額外 api help 才能建立以下 CLI 模板。

兩個 workflow 都有 workflow_dispatch，沒有 inputs。podcast-ci.yml:54、friday-operator-ci.yml:27 是實際入口。gh --ref help 支援 branch/tag，模板因此用 <FROZEN_REF_POINTING_TO_H>；不將 raw H 寫成這張已驗的 --ref 語法。模板中的 ref 必須在最後執行前以真遠端證據確認指向 H。

| Workflow | push／PR filters | 現行 required jobs／witness |
| --- | --- | --- |
| podcast-ci | push branches 只含 main、migration/podcast-standalone-20261007；push 與 PR paths 含 tools、tests、desktop-writer、明列內容權威、scripts、deploy、package/lock 與本 workflow（:7–54） | fast :67（checkout :72–75、witness :130–134）；friday-cards :137（checkout :141–144、witness :160–164）；bug45 :167（checkout :171–174、witness :190–194） |
| friday-operator-ci | 同兩個 push branches；push 與 PR paths 含 scripts/friday-operator、tools、tests、scripts/ci、deploy、package/lock、兩 workflow（:4–27） | friday-operator :33（checkout :37–40、witness :225–229） |

PR 沒有另列 branch restriction；兩者皆仍有 paths 限制。單純 push integration branch 不符合現有 push branches。這張沒有聲稱遠端 default branch workflow 註冊、ref、token 權限或 scheduler 狀態已可用。podcast-ci 有 per-ref concurrency／cancel-in-progress；切勿把模板當重複 dispatch 的指示。podcast-ci 的 runner 可由 CI_HOSTED_AVAILABLE 選 hosted，必須保留真 job 的 native runner readback，不從設定推定已在專屬 runner 執行。

目前 podcast-ci.yml 為 8702 bytes、SHA256 1658970eccf62b110f1e2bedbc5cecca3805c3a397769e93bae93635f9348ea5；舊程序的 workflow 行號與 SHA 是歷史 snapshot，本張用這次 fresh source，不回寫舊文件。friday-operator workflow 與 checkout witness 指紋仍與舊程序所列相同；各檔原件指紋／限定摘錄在 source-readback.json。

## 後續命令與原始證據界線

command-templates.json 給出精確 argv：final H 的本機 type/commit/tree 重核；兩 workflow 各自一次 dispatch；帶 run／attempt 的完整 JSON metadata；四個真 job ID 各自的 --attempt／--job／--log。它們全是未執行模板，run ID、job ID、attempt、H/T/M/U 都留 placeholder。兩 workflow 的 run ID 可不同。

gh workflow run help 只保證「若可用」回傳 run URL，沒有保證一定回 ID；回傳缺失時不能猜。workflow run --json 的含義是從 STDIN 讀 inputs，不是輸出 metadata。gh run view --json 的本機 allowlist 包含 attempt、conclusion、databaseId、event、headBranch、headSha、jobs、status、url、workflowName 等；沒有獨立 top-level check_run_id。Actions job ID 與 witness 的 check-run ID 分開記，不宣稱相等。原生 check metadata 的具體回收仍須等真 run/job，這張沒有 API endpoint 或假的 ID。

完整 log 模板使用 --log，保留未過濾 stdout／stderr／native exit 與 bytes／SHA；--log-failed 不能取代完整證據。gh help 明說 ZIP association 可能失敗，會 fallback 逐 job API，亦可能出現 UNKNOWN STEP；這些限制不能靠 help 消除。--log 是原生 gh 完整 log stdout，不宣稱為未轉換的 server ZIP。若 final gate 要求 server 原 payload 的 bytes/SHA，其下載仍是未執行的具名缺口。

gh run view --exit-status 的 exit 0 可是 pending 或 passed，不能單靠 exit 判成功。最後必須核明 status=completed、conclusion=success、每個 required job 的原生 success 與完整 witness。這張沒有檢查認證、dispatch、run 存在、check-run 對應、log 取得或 job 成功。

## 必須原樣核對的 witness

scripts/ci/p3-checkout-witness.py:99–121 核 repo、四個 job slug、正整數 run/attempt/check-run ID、source H、physical checkout、實際 M/tree U/parents。只允許 M=H，或 M 恰有兩個 parents 且 H 在其中；不代表 U=T。

:141–152 輸出 p3-ci-checkout/v1（repository、job、run_id、attempt、check_run_id、sourceHead、checkoutHead、parents、tree）、全部 P3_TREE_ROW（path、mode、type、blob、bytes、sha256），以及 p3-ci-tree-seal/v1（同身分＋entries、bytes、rowsSha256）。四 job 要對同一 H、同一實際 M/U 與完整 rows/seals；witness 在 job 最後，前段失敗沒有輸出時，留下該 job 缺口。

最後 artifact A 與 CI M/U 的完整 tree/rows 關係仍須 root 決定並核實；不能因 H 為 merge parent 就把 H archive 說成已測 merge bytes。本張沒有解壓、下載或新建任何大包。

SOURCE28、native36、Permit、job45／loaded50 原契約保持。四個 job source timeout 都是 45 分，operator :83 仍 assert loaded RuntimeMaxUSec=50*60*1000000；沒有讀 live service 或改時限。依 parent 本次明示，C06 R1 與 C08 仍 REJECT，這張不改接受狀態、不做 source 修復、repin、freeze、CI 或部署。C04 adapter 亦不因這份準備取得接受。

本目錄 artifact-sha256.json 登記本票小型原件的實際 bytes／SHA（不自我雜湊），總量受 65536-byte cap 控制。
