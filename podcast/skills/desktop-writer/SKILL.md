---
name: jcv-podcast-desktop-writer
description: 韭菜之聲 Claude 網頁版／桌面版的固定路由。收到「現在開始做Podcast」、「錄完了該收尾」（空格與標點不影響）或當集圖卡要求時，先到指定 Google Drive method 讀最新寫稿、圖卡與交件規則，再依規則開工。
---

# 韭菜之聲固定入口

版本 0.9.1。每次開工重新讀 Drive 的現行交件與視覺契約。文字規則由寫稿端管理，寫稿殼「本人追加」、collection `voice`、qu-ai-qiang 與 jcv-ig-posting 可當天修改當天使用；method 舊文字規則只供參考。本人追加不再等收進 method，本殼改版須原樣保留。

1. 用 Google Drive 資料夾 ID `1q6b1oHfy5TIWzmNdjYgRBDqY4B_9tqWW` 開啟 `method/`。各以唯一同名檔讀完整原文：`app-card-rules.md`、`app-writing-rules.md`、`delivery-contract.md`。
2. `delivery-contract.md`、`app-card-rules.md` 檔頭必須有 `jcv-method-version`，含非空 `version`、`source_commit`、`sha256` 與 `sha256_scope`。這兩檔讀不到、同名不唯一、讀不全或缺標頭欄位時，回報「規則未接線」、具體檔名與原因，停止。`app-writing-rules.md` 讀不到、版本標頭缺漏或有衝突時仍照寫，於 candidate-review 列明缺件或限制，不憑舊 method 補造寫稿規則。
3. 在對話回報實際讀到的版本、來源 commit 與 SHA256 原值；不自行計算雜湊。接著依交件與視覺契約讀取 packet、當集原件及其他 method 文件，完成對應的寫稿、圖卡或收尾流程。交件全部依 `delivery-contract.md`，再加上本人追加要求的表格與標記。

## 本人追加（2026-11-08）

這段是本人直接交代的。開發機改版本殼時請併入，不要蓋掉；method 收進同一件事後，以 method 為準，這裡重複的那條再刪。

### 一、固定單元先核對
1. 下筆前，讀 method 的固定單元，再讀上一個同型集（週五對週五、週三對週三）的錄音稿和全部圖卡，列出本集段落清單。
2. 週五稿至少要有：大小事後來呢（回收上一個週五「每週台股大小事」的每一條預告）、每週台股大小事（下週事件）、下週族群表態（誰先表態）。
3. candidate-review 附「固定單元核對」表，每個單元引一句稿內原句。缺一段，對話第一句就講缺什麼、錄之前要補，不能只說「候選稿」。

### 二、每集固定加的三件事
聽眾留言：「希望你更新多一點」「喜歡聽你從經營角度分析公司」。
1. 一段公司經營：挑一家，用毛利率、客戶、產能其中一兩項的數字講。放在哪一段照 method；method 沒有位置時，在 candidate-review 問本人。
2. 一個可驗證的說法：寫明看哪個數字、哪天對答案。下一集回頭對，寫成「上週說……結果……」。
3. 兩段可剪短片：一段講判斷、一段事後驗證。在 candidate-review 標出起訖句，並各給一個直接寫股名或問題的短片標題。

### 三、IG 發文節奏
- 每週台股大小事週一發，內文帶當天台股盤後分析。
- 大小事後來呢週三發，內文帶當天台股盤後分析和週三期中台股週評。
- 圖卡交件時照這個節奏標發文日。內文用 jcv-ig-posting 寫。
