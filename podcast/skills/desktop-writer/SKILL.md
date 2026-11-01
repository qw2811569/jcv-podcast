---
name: jcv-podcast-desktop-writer
description: 韭菜之聲 Claude 網頁版／桌面版的固定路由。收到「現在開始做Podcast」、「錄完了該收尾」（空格與標點不影響）或當集圖卡要求時，先到指定 Google Drive method 讀最新寫稿、圖卡與交件規則，再依規則開工。
---

# 韭菜之聲固定入口

版本 0.8.0。本殼只負責路由；每次開工重新讀 Drive，規則不存於本 Skill。

1. 用 Google Drive 資料夾 ID `1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW` 開啟 `method/`。各以唯一同名檔讀完整原文：`app-card-rules.md`、`app-writing-rules.md`、`delivery-contract.md`。
2. 三檔檔頭都必須有 `jcv-method-version` 標頭，含非空 `version`、`source_commit`、`sha256` 與 `sha256_scope`。讀不到、同名不唯一、讀不全、缺標頭或欄位時，回報「規則未接線」、具體檔名與原因，停止。不得憑記憶、對話舊規則或舊 Skill 副本開工。
3. 在對話回報三檔讀到的版本、來源 commit 與 SHA256 原值；不自行計算雜湊。接著依三份規則讀取 packet、當集原件及其他 method 文件，完成對應的寫稿、圖卡或收尾流程。交件全部依 `delivery-contract.md`。
