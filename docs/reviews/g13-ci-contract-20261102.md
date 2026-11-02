# G13 既有對應物與當版基準

- 基準 release `5b82bbb8`；本票主工作樹 dirty 保留，施工樹 `/mnt/data/worktrees/p3-g13-ci-contract`；node_modules 使用本樹 npm ci，沒有放寬 dependency 的 repo-local 斷言。
- CI：既有 `.github/workflows/podcast-ci.yml`、`package.json` 的 `test:ci`／`test:node`／`test:python` 與 `scripts/ci/test_p3_ci.py`。不新建 workflow，不移除現有 gate，不動機器／CI_ACCEPTANCE。拆 repo 前的 `verify:research` 與五個子命令均不在目前 P3 package 宣告，本票不另移植研究 corpus（不聲稱其目前 owner 已驗），P3 `verify:sector-relay` 與兩個 tracked-state commands 均保留。full 仍是完整 Node＋Python，fast 不冒充 full。
- 依賴：既有 dependency-contract 維持本 repo 來源、Ajv v8 與 Chromium API；版本經 public entry resolve 再讀 owner metadata，parse5 也真 parse/serialize。不要求未公開 package.json export；resolve 失敗直接紅。
- 日曆：既有 previous-friday.mjs／previous-friday-inventory.json／兩份 previous-friday suites。舊工具拆出與新工具加入造成 214 個 tracked path 漏分類、兩個分類漂移、一個 witness 改名；逐檔登記、無 scanner ignore。export-scorecard-source 與 lane-health 是單集欄位 consumer；Q3 固定前七天配對／完整分母、formal-reader 原料收集規則獨立記 own_rule。formal-reader 的既有獨立 Python 判定未改，不能把本票當作其與 JS resolver 的語意完全等價證明。
- 隔離：既有 test-isolated-runtime.mjs 動態從 package 讀 core；當版 61 core＋四個 extras 去重共64，WITH2／WITHOUT62。本票不改 runner，獨立完整 membership list 留存，移除過期硬數字；新成員真 child sentinel 正反例驗每個選中檔執行與失敗回傳，只證 scheduling，不代表業務 suite 本體通過。
- graph：jcv-podcast-tools-release-v3 generation 2026-10-30T22:35:53Z；測試檔 excluded、inventory stale，故改讀當版具名 source 與 tracked 全清單。
- baseline-local-deps.tap：242 項，230 pass／12 fail（CI9、dependency1、inventory2）；原 symlink deps 的額外2失敗保留在 baseline.tap，不算產品根因。

GitHub rulesets／release branch protection API 本輪均回 HTTP403（私人 repo plan feature 限制）；不宣稱已驗 GitHub 強制保護設定。此票 required 指現行 workflow 與 repo 指令的執行契約。以 YAML parser 對 baseline 與新 workflow 逐個比對，fast14＋app1 個既有 run command 完整保留；新增 G13 契約 step，無 gate 移除。自然 CI 上限5，無手動 rerun。

最終 focused：295/295 PASS；scripts/ci 8/8 PASS。額外完整本機 fast：865 項、864 pass、1 fail（production-notify-telegram 的同 key 兩則 deadline，實際1／預期2）；本票未修改該檔或 producer，原負件保留，不稱完整 fast 通過。


## CI 第一次自然負件與窄修

run 41390083504（head0f886f38）原 fast steps 全通過，新增契約 step 中 export-scorecard-source 的六例報 CARD_ZIP_INVALID。原實作依賴 OS unzip 的 -Z1／-tq，沒有宣告該 executable；本票不安裝 CI OS 套件，改用 P3 已採用的 Python zipfile 公開 API，仍驗完整 CRC、PNG entry 和所有 entry 路徑。無 unzip 的私有 PATH 正例、CRC corruption／absolute／backslash／dotdot／無 PNG／缺 Python 反例均真跑，不注入成功 stub。來源工具改動，因此 prod_deploy_needed=yes；不部署正式。

## 操作越界負件，尚待 owner 處置

為唯讀探查 CI 依賴而執行 gcloud compute ssh，CLI 自動更新 jcv-ci-1 的 instance SSH metadata，違反本票不改 CI 機器的限制。連線路徑已終止，未取得原 metadata 前值，沒有盲目覆寫其他 SSH 設定回退。收據：P3/.tmp/lanes-20261102/g13-ci-contract/ci-unzip-readonly.txt 與 ci-metadata-boundary-incident.json；協調檔已明記 INCIDENT，不能再宣稱整票 CI VM 零變更，也不能由程式／CI 綠燈代 owner 處置此事件。後續不再經 SSH／gcloud 操作 CI VM。
