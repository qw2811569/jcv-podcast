## 裁定

- **SOURCE：REJECT**，三個新native產品檔不採用。
- **NORMAL：REJECT／證據未閉；native trial：NOT_RUN，維持0次。**
- hosted退休單檔可 **ACCEPT_NARROW**：僅dispatch-only、2472B及指定SHA，不代表native可行。

本次已讀所供四產品全文、工單、audit及逐次raw；0工具／執行／寫入／派工。SHA核對沿Root原件，不冒獨立重算。

## Root audit核定

### 1. P1：runtime入口依賴作者施工狀態——成立

`podcast-desktop-preflight.test.py::test_product_diff_allowlist`硬依14a base及「四產品＋工單」差分集合；workflow卻`fetch-depth: 1`。合法shallow checkout不保證有該object，即使加深，source-only採用／合版也未必符合作者workspace差分。

因此**真job正常路徑不可保證抵達supervisor**，不是12PASS能排除。保留原assert及dev1負件作construction證據；runtime scope contract改用**自己的Git fixture**，真跑合法差分、越界、untracked及缺base等cases。不得skip、吞bad object或continue-on-error；只補fetch-depth不夠。

### 2. P1：receipt正文無法由joblog還原——成立

supervisor只輸出六個stream chunks；完整receipt留在scratch，log只有path／bytes／SHA。YAML無正文出口，清場後便缺PID、snapshot、exit及cleanup原件。

selftest重建的是函式返回物件，只檢查log含chunk字串，並非從log還原。最小修正：**完整receipt也用閉合chunk協定輸出**；成功、nonzero、signal及exception路徑均保留。測試只能由實際capture log重建receipt／streams，核offset、bytes、SHA與結果。

### 3. P1：跨PGID／SID own descendants可漏清並抬綠——成立

Root的setpgrp靜態反例成立：孫程序換PGID、保SID，原PGID空；adopted `waited=0`未列failure，overall仍可能0。

範圍還包括**setsid逃出原SID**：現碼只認原session，沒有完整provenance追蹤。新增的「daemonized」test並未setpgrp／setsid，只證原PGID殘留清理。

最小修正須追蹤自有parent→child及PID/start ticks，涵蓋跨PGID/SID；有界TERM／KILL、逐一wait/reap並核終態。未知ownership不殺、不reap，但必須INCOMPLETE／非零；foreign child保留。`_safe_signal`回報的錯誤亦須納入cleanup failure，不能只靠最後原PGID空判綠。

### 4. 一般例外未finally清程序——成立，屬阻擋缺口

mkdir、stream open、監督I/O、raw或pins讀取在已launch後拋錯，finally仍只恢復handlers。early-Popen-failure test不能涵蓋。

需統一生命周期finally，保原primary exception、所有已啟direct／own descendants終態與已有raw；cleanup另帳，不遮primary。外層guest cgroup清場不能代supervisor的reap證明。

## 正例與最小下一scope

可保留：單P3 job、固定三組argv、直接Popen、新session、分組tmp及stream落檔方向；synthetic有限路徑確有PASS。**但shared repo cwd的import／fixture隔離仍只有摘要census，23檔pins不證整棵checkout唯讀。**

下一張具名整合方案只閉合：**construction/runtime分離、完整log出口、全own-tree cleanup／exception保全、具名共享寫入隔離證據**；加入真跨PGID/SID、foreign保留、一般例外及log-only roundtrip正負例，全部cases實跑，保原assert用途。

final為Python3.11.15／Node22.22.2、12tests、exit0；不是workflow3.12／24.13.1，更不是三真Node suites或native接受。

**原4dev＋1final已用、dev1 RED、全部REJECT與billing負件保留；不重跑、不自派、不問本人。修復同版source未受審前不消耗唯一trial；沒有真native原件，不簽PASS，也不升格required4／M1／formal。**