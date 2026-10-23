# Artifact publish / readback 原始結果（2026-10-23）

## publish

呼叫：`Artifact` action 省略（publish），`file_path`=scratchpad/product-walkthrough.html（45582 bytes，SHA256 65105c2f…4b1044），`icon`="guide"，`description`="韭菜之聲工作台的互動式成品導覽，展示版，尚未連正式資料。"；無 url/type_url/capabilities/files/edits/pin/force。

**沒有出現任何確認提示或 permission prompt**，直接回傳：

> Published /tmp/claude-0/-home-user-jcv-podcast/bacb9542-bccb-50a4-b9f5-e5e3c4c99652/scratchpad/product-walkthrough.html at https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC (Version 1, version id 1792723564-ca5a) Icon: "guide".
>
> ... This artifact is private: only its owner and the people the owner has given access can open the link. You cannot change sharing; that is done from the page's Share menu. ...

Watch 背景通知（非本案成功條件）：

> Not watching Artifact: "韭菜之聲工作台｜成品導覽" (wake subscription not registered) — mint_failed ... publishing and reading still work.

## read（無 path）header 原文

> [Artifact 914131ca-ff45-4016-b72f-3860f91c74c9 (version 1792723564-ca5a) — owned by you, private (...)；raw HTML follows]
> [Stored for the live version, as the artifact service holds it: no contract pin · no runtime capabilities declared.]

## read（path=index.html）

> File saved: ".../scratchpad/artifact-files/914131ca-ff45-4016-b72f-3860f91c74c9/index.html" (46128 bytes, "text/html", sha256 ec7441c5b0a61fe45043d2c5b90d966d4a38f8e5771bfc25e642516631e3e80a) — "index.html" from version 1792723564-ca5a.

## 比對（python -I，逐 byte）

| 部分 | bytes | SHA256 |
| --- | --- | --- |
| readback 全檔 | 46128 | ec7441c5b0a61fe45043d2c5b90d966d4a38f8e5771bfc25e642516631e3e80a |
| tool wrapper 前綴（`readback-wrapper-prefix.html`） | 531 | bdfa9db9d7c9b0e44f73f2df956c17310614a07299c21c98edcbe1ea3092adb2 |
| **核心**（offset 531 起） | **45582** | **65105c2f9968302251041a5b4b6ce8d94787376ef36a3701b4b5b17f0a4b1044** |
| tool wrapper 後綴（`readback-wrapper-suffix.html`） | 15 | 75927c062dd5e067be29e56d121e356bfe76692a2ea6a640fa77db2320118b8e |

531 + 45582 + 15 = 46128。原件在 readback 中只出現 1 次，`core == source` 為 True。wrapper 即 quickstart 所述的發佈 skeleton（doctype/head/reset style/body）。
