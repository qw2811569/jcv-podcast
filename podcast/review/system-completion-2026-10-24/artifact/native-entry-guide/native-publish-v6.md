# 原生 Artifact 發佈與讀回：Version 6（Root 具名放行 commit 4d14babe）

## 發佈前 fresh read
- path index.html：292482 B，sha256 `cdabdac7db8ca6bf49519ba75d14aea714dcb7b9aa3c63ae8824bd94641d6220`，version `1792771998-0c27`（與 V5 讀回相同，無他人新內容）。
- url 標頭：`914131ca-ff45-4016-b72f-3860f91c74c9 (version 1792771998-0c27) — owned by you, private ...`；`contract 0.2.89 · capabilities downloads`；`{"downloads":{}}`。
- 發佈檔：本目錄 `native-entry-guide.html`，310094 B，sha256 `780d4d4255ab0f813d87e213be403b06c38e94daba714215d6f9edc4c0e76755`，與 `git show 4d14babe:…` 相同。

## publish（url 原網址；未傳 capabilities／contract／icon／force／edits，沿用已存宣告）
```
Published /home/user/jcv-podcast/podcast/review/system-completion-2026-10-24/artifact/native-entry-guide/native-entry-guide.html at https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC (Version 6, version id 1792855186-7307)

Stored — contract 0.2.89 (newest 0.2.90) · capabilities downloads · readable by only you.
...
This artifact is private: only its owner and the people the owner has given access can open the link. You cannot change sharing; that is done from the page's Share menu. ...
```
沒有 downloads 或其他 warning。之後通知：wake subscription 未註冊（mint_failed），未宣稱有訂閱。contract 停在 0.2.89（工具提示有 0.2.90，未升級）。

## read path index.html
```
File saved: ".../scratchpad/post6/index.html" (310640 bytes, "text/html", sha256 03956ebeacb8d7edd40ddf077bd2f156b4ac5faa998873837c0f1d9c52d504f8) — "index.html" from version 1792855186-7307. ...
```
本目錄 `native-readback-v6.html` 即此檔；與 url 讀取時工具另存的完整 HTML 逐 byte 相同（cmp）。

## read（url，無 path）標頭
```
[Artifact 914131ca-ff45-4016-b72f-3860f91c74c9 (version 1792855186-7307) — owned by you, private (from the page's Share menu the user's plan and organization allow: anyone with the link — ...); 303.4KB total — full HTML saved to .../tool-results/artifact-914131ca-1792855186-7307.html — ... (version 1792855186-7307: 310,640 bytes, 1,312 lines; ...)]
[Stored for the live version, as the artifact service holds it: contract 0.2.89 · capabilities downloads — ...]
<artifact-stored-declaration>
{"downloads":{}}
</artifact-stored-declaration>
```

## list（mine，limit 2）
```
- (mine) 韭菜之聲工作台｜成品導覽 — https://claude.ai/artifact/JwKwfRgV3kDdDZZMWNjYeC — updated 2026-10-24
```

## 讀回核對
- 前 531 B 與既有發佈外框相同；結尾 `\n</body></html>`。
- core 310094 B，sha256 `780d4d42…6755`，與 commit 4d14babe 原件逐 byte 相同。
- 頁內 ZIP 解出 160116 B，sha256 `99cc87d371131cc51a12ebe6d11eb5490640b19c47c3c4f1b4b4e9895c915f5c`。
- title 仍為「韭菜之聲工作台｜成品導覽」；private；分享未動；capabilities 仍只有 downloads。

## 未驗
- 登入 claude.ai 的原生 viewer 內實際點按與存檔確認視窗。
- Claude 手機 App／真機。
- 本頁不代表自動製稿、同時只跑一個、Notion、通知或排程已接通；未建立排程、未送訊息、未改帳號。
