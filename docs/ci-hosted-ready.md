# P3 hosted CI 執行契約（JP-24）

兩條 base 各有 `fast`、`app-python313` 兩個 job（一次 CI 中各自執行的一組步驟），皆可準備在 `ubuntu-latest` 執行；沒有需要移出的 native step。實跑結果、耗時與 PR 連結由本票 `RESULT.md` 與 proof 保存，不以這份依賴盤點代證。

- `CI_HOSTED_AVAILABLE=true`、手動 `force_hosted=true` 或 fork PR／PR review 使用 hosted（GitHub 提供的一次性機器）。
- 變數未設、未要求 hosted 的同 repo PR、既有 push 分支及手動事件，仍使用 `[self-hosted,jcv-ci-1,jcv-podcast]`。保留原 runner、版本、6 分鐘 timeout、`needs` 與所有檢查命令。11/14 追加授權將逐步條件改為下述 paths／merge readiness 分流，不再宣稱未設變數時所有步驟無條件照舊。
- 新增的執行步驟僅在 hosted：設定 `TZ=Asia/Taipei`，讓原日曆斷言維持台北時間顯示，並執行 `playwright install-deps chromium`，補瀏覽器共享函式庫與其基礎字型；原 `playwright install chromium` 保留。圖卡指定的四種字型使用 repo 的 `podcast/card-kit/*.ttf`，既有 browser test 會核對實際載入與排版，不改字型斷言。
- Node 為原 `24.13.1`；fast 的 Python 為原 `3.12`，app 為原 `3.13`。npm 依賴由 lockfile 安裝，Python 測試使用標準函式庫，不引入 pip 套件。
- fast 必須完整 Git 歷史，因方法檔頁首驗證會讀祖先 body commit；保留 `fetch-depth: 0`、`persist-credentials: false`。app 的 shallow checkout 足夠。
- systemd、cgroup、`/home/chenkuichen/...`、`/mnt/data` 等字串出現在安裝模板／驗證器與負件中；CI 只讀 repo 檔案、驗 mock 或暫存 fixture，日曆測試會真實執行 `systemd-analyze calendar` 離線計算（hosted 映像已提供該工具），不需要 systemd daemon；沒有連正式機、安裝服務、真 runner 註冊、正式資料／Notion／模型／secret 呼叫。`scripts/ci/test_p3_admission.py` 將 native 呼叫替換成 mock；不是 native 驗收。
- `npm test` 全量 runtime suite 與真實 native／正式驗收是原先的獨立 gate，不納入或刪減為這次 hosted gate。
- fork PR 的兩個 job 的 fork PR／review 一律選 hosted，不使用 `pull_request_target`，沒有 self-hosted fallback。這是「未設變數照舊」的必要安全例外；其他可信事件不變。這只約束本 workflow 正常版本，不能代替 repository 級 runner access policy。

## 11/14 追加的省額度規則

| 事件／檔案 | 顯示的檢查 | 完整 fast | Python 3.13 |
| --- | --- | --- | --- |
| PR opened／synchronize／reopened，含 draft，改 runtime | fast | 跑 | 非 draft 且有 ready-to-merge label 才跑 |
| PR 只改純文件 | fast | 只跑語法 | 不跑 |
| ready-to-merge label／ready_for_review／核准 review | merge-syntax | 只跑語法，保留原 fast 結果 | 非 draft、改 runtime，而且有 label 或本次 review approved 才跑 |
| 其他 label 或未核准的 review | merge-syntax | 不分派工作 | 不跑 |
| push 到此 workflow 列出的 base | fast | 改 runtime 才跑，文件只跑語法 | 改 runtime 才跑 |
| workflow_dispatch | fast | 一律完整跑 | 一律跑 |

`merge-syntax` 是新增的輕量檢查名稱，不會把同一提交原來 `fast` 的紅燈改成綠燈。兩者仍使用原 fast job 的 setup 與六分鐘上限，沒有另開第三個 job。Python job 的依賴與 default／release 原有失敗處理差異保留。

paths 篩選直接使用真 Git diff。只有 `README.md`、`INDEX.md`、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md`、`LICENSE`、`docs/` 下 `.md`／`.rst`（排除 `docs/podcast/`）及 `.github/ISSUE_TEMPLATE/*.md` 被視為純文件。Podcast 方法檔、skill Markdown、`docs/podcast/` 引擎契約、`.tmp/**` 及其他路徑一律完整檢查。rename 同時檢查刪除的舊路徑與新路徑；缺 Git 祖先、空集合或新分支一律升回完整檢查。沒有在 workflow 層忽略文件，因此每次 PR push 都會有 fast 回報，不會因 paths-ignore 留下一個永遠 pending 的 fast。

輕量檢查讀 package JSON 及 CI Python 自身的語法，再檢查變更中的 Python／JSON／JS／shell；不 import producer、不寫 bytecode、資料或集目錄。

concurrency 的基底 group 使用 `${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}`，PR 新 push／手動事件取消舊 run。label／核准等 metadata 事件使用額外的 `-metadata` group，只會取消舊 metadata，不能取代 running 或 pending 的完整 fast。兩組可並行；merge-syntax 結果不代替原 fast。新 push 不會跨組取消已開始的舊 metadata，這項界線與用量影響列在 RESULT。push 使用 `cancel-in-progress: false` 並加 `run_id` 尾碼，因 GitHub 即使不取消正在跑的工作，預設仍會替換同 group 的 pending run；唯一尾碼才讓不同 push 都保留。[GitHub concurrency 規則](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#concurrency)

兩條 base 的原 job／check 名稱為 `fast`、`app-python313`。11/14 只讀 branch API 回報兩條 base 的 `protected=false`、required_status_checks 的 contexts／checks 空、enforcement off；rulesets／effective-rules API 因私有方案回 403，原件與界線在 RESULT。未改 branch protection。將來若另設 required checks，`merge-syntax` 不能代替 `fast`；須注意 skip／缺失 check 與要求的 check 名稱是否一致，本票不替本人改保護規則。

月用量用 GitHub 原生 run／PR metadata 去重計算「CI 看得到的不同 head 更新數／PR」，第一次開 PR 的 head 也算一次；不是 Git commit 數，也不冒稱看得到路徑篩掉的所有 push。每個 job 向上取整計費，預估明列文件比例、每 PR 一次合併準備的假設、未知的提早貼 label／重複核准與其他 repo 使用量。實測與可重算數字在 RESULT。

## 每個 step 的依賴盤點

盤點依據：default `8ceef5a87eb070ff410f29fe7e4caf4b7f58f08a`；release `987275587a50ef29cfc0056573ad52cbba5f4387`。保留兩條 base 原本不同的命令。完整路徑仍沿用 default 的 success 條件與 release 的 `!cancelled()`（前面失敗仍執行後續檢查）；另加本人授權的 scope 條件。表中 step 為追加省額度分流前的依賴基線，新增 scope／syntax 步驟見上節。

### default

| Job / step | 內容 | 必要依賴／環境邊界 |
| --- | --- | --- |
| fast / 1 | actions/checkout@v4 | Git；fast 完整歷史／app shallow；不保留認證 |
| fast / 2 | actions/setup-node@v4 | Node 24.13.1；npm cache |
| fast / 3 | actions/setup-python@v5 | Python 3.12 |
| fast / 4 | Claude app Skill authority drift and package regressions | Python 標準庫、repo method／skill 正本、Git 祖先 commit |
| fast / 5 | Dev-channel official-data offline fixtures | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 6 | npm ci --ignore-scripts --no-audit --no-fund | npm registry、package-lock.json；無 install scripts |
| fast / 7 | Install Chromium for the real browser regressions | lockfile 內 Playwright、Chromium download；hosted 先補 OS dependencies |
| fast / 8 | npm run -s test:ci | Node、npm modules、真 Chromium、card-kit 字型／HTML；其餘用 repo／temp fixture |
| fast / 9 | python3 -m unittest test_backtest_biaotai_q34 test_biaotai_issued_shares_mutation test_biaotai_offic | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 10 | Runtime manifest closure and manifest-only lane verification | Python＋Node、repo deploy manifest 與來源；temp manifest-only install／verify-only，無服務安裝 |
| fast / 11 | R075 owner ruled ledger and deployed legacy byte parity | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 12 | Claude app deadline writer guard regression | Node；PODCAST_WORKSPACE_ROOT 指向 runner.temp 無模型工作區 |
| fast / 13 | Claude app recording writer guard regressions | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 14 | Hermetic Drive candidate originals and prior Friday lookup | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 15 | EP68 Drive packet readiness regressions | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 16 | P3 CI admission guards | Python 標準庫、repo service 模板；native／pwd／token 都 mock，無真 systemd 操作 |
| app-python313 / 1 | actions/checkout@v4 | Git；fast 完整歷史／app shallow；不保留認證 |
| app-python313 / 2 | actions/setup-node@v4 | Node 24.13.1 |
| app-python313 / 3 | actions/setup-python@v5 | Python 3.13 |
| app-python313 / 4 | Dev-channel app Python 3.13 offline fixtures | Python 3.13、Node；離線 temp fixture，無 npm／瀏覽器／外部帳號 |

### release

| Job / step | 內容 | 必要依賴／環境邊界 |
| --- | --- | --- |
| fast / 1 | actions/checkout@v4 | Git；fast 完整歷史／app shallow；不保留認證 |
| fast / 2 | actions/setup-node@v4 | Node 24.13.1；npm cache |
| fast / 3 | actions/setup-python@v5 | Python 3.12 |
| fast / 4 | Claude app Skill authority drift and package regressions | Python 標準庫、repo method／skill 正本、Git 祖先 commit |
| fast / 5 | Research skill offline diagnostics and fallback contracts | Python 標準庫、repo research package；離線 fallback fixture，無 live model／PDF renderer |
| fast / 6 | Dev-channel official-data offline fixtures | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 7 | npm ci --ignore-scripts --no-audit --no-fund | npm registry、package-lock.json；無 install scripts |
| fast / 8 | Install Chromium for the real browser regressions | lockfile 內 Playwright、Chromium download；hosted 先補 OS dependencies |
| fast / 9 | npm run -s test:ci | Node、npm modules、真 Chromium、card-kit 字型／HTML；其餘用 repo／temp fixture |
| fast / 10 | python3 -m unittest test_backtest_biaotai_q34 test_biaotai_issued_shares_mutation test_biaotai_offic | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 11 | Runtime manifest closure and manifest-only lane verification | Python＋Node、repo deploy manifest 與來源；temp manifest-only install／verify-only，無服務安裝 |
| fast / 12 | G15 app raw route and mechanical successor regressions | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 13 | R075 owner ruled ledger and deployed legacy byte parity | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 14 | Claude app recording writer guard regressions | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 15 | Hermetic Drive candidate originals and prior Friday lookup | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 16 | EP68 Drive packet readiness regressions | Python／Node（依命令）、repo 原件＋temp／mock fixture；無正式資料或外部 runtime |
| fast / 17 | P3 CI admission guards | Python 標準庫、repo service 模板；native／pwd／token 都 mock，無真 systemd 操作 |
| fast / 18 | P3 CI dependency calendar and isolation contracts | Node、npm modules、真 Chromium、card-kit 字型／HTML；其餘用 repo／temp fixture |
| app-python313 / 1 | actions/checkout@v4 | Git；fast 完整歷史／app shallow；不保留認證 |
| app-python313 / 2 | actions/setup-node@v4 | Node 24.13.1 |
| app-python313 / 3 | actions/setup-python@v5 | Python 3.13 |
| app-python313 / 4 | Dev-channel app Python 3.13 offline fixtures | Python 3.13、Node；離線 temp fixture，無 npm／瀏覽器／外部帳號 |

## 可重現驗證

`python3 -m unittest discover -s scripts/ci -p 'test_*.py'` 直接讀 workflow 的 `runs-on` scalar，用 Node 評估其布林運算，涵蓋 variable true／false／缺值、dispatch true／false、push、同 repo PR、fork PR。兩個 job 都檢查，並確認輸入預設關閉、hosted 安裝有條件、6 分鐘上限保留。

真 hosted：`gh workflow run podcast-ci.yml --ref <head-branch> -f force_hosted=true`。不設 repo 變數。真預設路徑另以同 SHA 的 dispatch false／PR run 核對 labels、steps、結論與耗時。靜態證明不代替真 GitHub run。

## 其他現役 base

`recovery-base/p3-production-5ab3e9ff-20261104` 還被 PR #107、#110 使用，其兩個 job 的舊路由仍可能將 fork 排到 self-hosted，也未補 hosted dependencies；需要相同修正。依本票範圍只盤點、不開第三個 PR。其他歷史 stacked base 另列於 RESULT，不把兩條主要 base 修正宣稱為所有舊分支已完成。

回復方式：各 PR 單獨 revert 即恢復原 workflow；不需改 visibility、variables、secrets、runner 或正式環境。

首次 hosted 實跑發現 calendar 顯示依賴機器時區，UTC 下同測試失敗，`TZ=Asia/Taipei` 下通過；不改原測試斷言。兩條 base 的 hosted 設定皆補此環境依賴。
