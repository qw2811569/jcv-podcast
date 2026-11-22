本輪 **0工具／執行／寫入／派工**；未重算SHA、核磁碟原件或實跑。

## ACCEPT_NARROW：可交Root執行既定完整14case的dev1

限產品 `podcast/tools/material_review_mvp.py`、供件pin **`8a228c30…9337316`**，以及已接受的 **`ROOT_CONTROLLED_OFFLINE_PILOT_ONLY`**。不是final／pilot一次授完，更不是正式部署接受。

### 三項修正Source成立

- **P1-1：**`_directory_chain()`（diff新增段）從`/`逐段FD-relative、NOFOLLOW／NONBLOCK開啟並持有祖先；`build_view()`、`_load_catalog()`、`write_view()`三入口已接線，收尾重新核named-held identity。未再以完整pathname直接跨祖先開啟。
- **P1-3：**`_markdown()`已投影摘要、tags、身份notes、五關聯雙邊原句／日期／限制、查詢結果及待查；輸入文字用縮排文字區塊呈現，不執行HTML。M12的`<br>`仍是原片段。
- **P1-4：**relations loop已拒重複ID、未知item引用、少於兩份或重複observation；驗讀label由實際通過的checks產生。具名日期欄位遞迴核嚴格日期格式，語意驗證仍明標false。

原有有限read＋EOF、regular／nlink1、來源before/after generation、指定range／line／quote receipts、distinct-path容量帳、URL-only未讀、future排除search與候選未採身份均保留。**本次未見阻擋已封catalog及14case流程的新具體P1。**

### Root執行條件

1. 執行前真核產品／凍tests／catalog pins；tests維持`a9faf4d5…`，不得為綠改oracle。
2. 先完整dev1，保存argv、環境、UTC、stdout／stderr／exit及負件；結果回讀後才進後續門。before1已用，dev2＋unique final1／pilot1總額不變。
3. 真pilot前由Root備妥並核實具名private parent與排他控制；工具不代建缺失祖先。
4. foreign既有物或已觀察identity漂移即拒；失敗不清foreign、不自動retry。首次取樣替換窗口仍按原scope明列，**未修成race-safe**。
5. final／pilot另驗4原件、34 observations、12素材／5關聯、來源前後及兩輸出；不能以14case綠代真料核對。

### 語意與能力限制

REL04只證候選／交付文字差異；M07仍是假說；EP64保存draft不等於實錄。REL01–03不倒填known-at，REL05不代PNG或發布驗證。

公開函式的任意畸形輸入、一般cleanup錯誤保主因、跨全交易來源freshness與crash durability，**未在此窄採中獲通用保證**。原生頁／UI及成效另驗；無人工baseline，省時仍UNKNOWN。不新增本人逐筆批准，不外推P0／native／formal。