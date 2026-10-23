# 2026-10-23 P3 原生 Codex Cloud 派工與回收

狀態：三條真 Cloud 已提交；回收與來源輕審續記於 `dispatch.json` 與各票 `*-source-review.md`。本機 controller 本身不計作 Cloud 工作者。

## 固定基底與入口

- Repo：`qw2811569/jcv-podcast`。
- Source branch：`p3/b3-r2-completion-20261022`。
- 本輪 local／`git ls-remote` exact HEAD：`ee1f967dab3a0c369d6616fac52178a30d437eaf`。
- 真 environment：`jcv-p3-review`／`6ad1968ccfd48191988f35f28ba7b8a8`。ID 取自本 repo 既有原生派工回執，不從 `cloud list` 的 null 欄位猜值。
- `preflight.json` 與 `baseline-*.stdout`、`shared-context.stdout` 保存本輪 environment／host／branch readback；shared-context revision 84 PASS。
- P3 repo 無本地 `scripts/launch-codex.sh`；沿本 repo 既有 `r2-completion-20261022/dispatch.py` 的原生 `codex cloud exec` 已驗入口，不改外部 launcher／checkout。

## 真工單

| 工單 | 真 task ID／URL | 所有權 | 預算 |
|---|---|---|---|
| O1-deadline | [task_e_6adae54a3a788323b6d5fae65747d87a](https://chatgpt.com/codex/tasks/task_e_6adae54a3a788323b6d5fae65747d87a) | deadline module 與其 direct tests | 1 實作 + 1 針對修正上限，Cloud attempts=1 |
| O2-news | [task_e_6adae5507a6083238276edbebe7ba02e](https://chatgpt.com/codex/tasks/task_e_6adae5507a6083238276edbebe7ba02e) | news collector、direct tests、必要小 helper／tests | 同上 |
| C02-holiday-calendar | [task_e_6adae66e06fc8323a559e24c835d82dd](https://chatgpt.com/codex/tasks/task_e_6adae66e06fc8323a559e24c835d82dd) | calendar prepare、獨立 direct tests、必要小 helper／tests | 同上 |

完整精確工單為 `O1-deadline-prompt.md`、`O2-news-prompt.md`、`C02-holiday-calendar-prompt.md`；SHA、提交時刻與原始 stdout／stderr 路徑見 `dispatch.json`、`*-submit.json`。均附本人更正：今天要錄 EP66，EP65 已發布且受保護；新功能用 EP66 或未錄新集驗收，不靠刪 hardcoded EP65 保護偷開新集。

## 回收方式與驗收層次

在 P3 root 執行：

```bash
python3 podcast/review/system-completion-2026-10-23/cloud/dispatch.py readback
```

此命令只對上述已取得的真 IDs 各讀一次原生 `status` 與 `diff --attempt 1`，以 UTC 時戳保存完整 stdout／stderr／exit／hash；不 submit、不套 patch、不 merge。`dispatch.py submit` 看到已有 dispatch 即拒絕重送。

`review-source.py O1-deadline`／`O2-news` 先驗所有權、對固定工程候選跑 `git apply --check`，只在本 cloud 目錄重建 touched files 並跑 `node --check`。這是範圍／語法檢查；不等同新行為 suite 或 native／手機／正式環境驗收。root 另外判定是否收件與整合；controller 不修改候選實作、不啟 dedicated CI／staging、不操作正式機、Notion、已錄稿或選股政策。

pending 的空 diff 為未完成，不能當作成功。來源不符、無環境、原生提交失敗均保存原錯誤且不換 repo 借環境、不猜 ID、不無限重試。
