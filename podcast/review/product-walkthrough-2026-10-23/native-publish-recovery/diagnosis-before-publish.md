# 原生 Artifact 發佈修復｜發佈前診斷

- 日期：2026-10-23
- 執行：Anthropic Cloud，session_018JGmaUSTdwc5VDcEZGAmBY，分支 `claude/product-walkthrough-artifact-896hgw`
- cwd：`/home/user/jcv-podcast`
- Claude Code：2.1.309
- permission mode：unknown（工具未回報）
- 原始紀錄：`raw/source-extract.txt`、`raw/artifact-tool-pre-publish.md`

## 原件

| 項目 | 值 |
| --- | --- |
| commit | b522eaba7ee2ce4fe7d3bfd6d69c0202feb8c2ad（僅存在於 origin/claude/p3-b3-r2-native-source-0tu08o） |
| 路徑 | podcast/review/product-walkthrough-2026-10-23/product-walkthrough.html |
| git blob | ba3885b1df3c2df5265ea604978d9f90403193e6 |
| bytes | 45582 |
| SHA256 | 65105c2f9968302251041a5b4b6ce8d94787376ef36a3701b4b5b17f0a4b1044 |
| title | 韭菜之聲工作台｜成品導覽 |
| runtime | 無 `window.claude`；外部資源只有 Google Fonts |

取得方式：`git fetch` 該分支後 `git show <commit>:<path>` 寫入 session scratchpad（`/tmp/claude-0/.../scratchpad/product-walkthrough.html`），未 cherry-pick/merge、未安裝或跑測試。工作樹不放原件副本。

## 既有 Artifact 檢查

`Artifact list`（scope=all）49 筆，無同名或本成品；PaXFXZa1gVENN8WeiCzkGg、BjFe9fbV8ZAhgrTKVd5SH1、F4WNWxURfU5eY6UrakZ7xu 為不同成品，不覆寫。無可回收對象 → 新建。

## 發佈計畫

1. 本檔與 raw/ 先 commit/push（checkpoint）。
2. `Artifact publish`：`file_path`=scratchpad 原件（逐 byte 與 65105 相同），`icon`=一般字，`description` 一句；不帶 `url`、`type_url`、`capabilities`、`files`、`edits`、`pin`、`force`。
3. `Artifact read` 新 url，拿 raw readback；拆出 wrapper 外的核心與原件比對 bytes/SHA256，分開記錄 wrapper。
4. 若出現確認提示、拒絕或帳號不支援：保存原文、不重試、commit/push blocker。不改政策、不用 bypass、不偽造 consent。
