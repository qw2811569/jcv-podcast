## 分帳裁定

| v1測試票 | SOURCE／FRAMEWORK |
|---|---|
| **K** | **REJECT** |
| **Raw** | **REJECT** |

僅依所供文字靜讀；0工具／執行／寫入／派工。`CAPTURE_COMPLETE_PROOF_ACCEPT`只表capture門結果，不代行為驗收。

- **K**：假authority非合法業務fixture；barrier只測自行寫入的probe。沒有真正呼叫四入口鏈，45項依source regex一律NOT_REACHED，不能證實際boundary。JSON十一項真呼叫可留局部觀察，不升格框架接受。另barrier逾時沒有必然kill／wait，且晚掛exit listener有漏接風險。
- **Raw**：dev跑reference、final才跑SUT，已違同一執行邏輯。記憶體Wire不是真HTTP／stdio；context、inventory、cleanup等status／counter硬填，修好產品也無法全綠。最外層捕例外後dev仍可能exit0，不能當golden成立。

兩票各 **dev1＋final1已用並停止**；舊source票及所有負件不變。

## v2 correction／tiny projection：ADOPT_WITH_MODIFICATIONS

必要最小修改：

1. **凍語義，不只凍59／14個ID。** 每項列權威來源SHA、操作、預期結果、實際可達條件及證據。禁止source文字樣式作行為oracle；修正無權威依據的regex要求不是降低門。

2. **每輪同時跑golden controls與SUT。** dev／final只可改證據輸出位置，不得改target、case集合、斷言或status。status由實際結果推導；框架錯任何stage都須非零。

3. **K用真fixture與真writer IO。** 原provision、跨process public鏈、測試側IO barrier；ACK必綁實際操作、PID及持久邊界。不能拿probe fsync代writer fsync。未抵達須附真嘗試及依賴斷點，不能預填45項NOT_REACHED。

4. **Raw用localhost HTTP＋真fake SDK子程序。** upload從provided URL實際GET已PUT的store；metadata／fetch取同store。constructor故障真啟動child，PID／退出／reap／pipes由OS採證，不填常數。auth只替effective-home事實，不替parser或成功結果。

5. **tiny projection封完整執行closure。** 不必全worktree，但須含合法Git／origin上下文、真imports及固定未接受產品bytes；不得靠缺依賴或假authority製造RED。封projection manifest／SHA，明列LOCAL證據，不稱Cloud。共同檔單owner。

6. **cleanup與封件獨立閉合。** spawn成功即受finally保護，預先掛exit收據；bounded timeout後真kill／wait。teardown前冷封trace、store、journal及完整streams；cleanup次錯不遮primary。archive實際回收，不只metadata。

### 新額度與開工邊界

**可以先source寫作、0launch。** 僅具名test／fixture owner範圍；syntax、import、probe等也不能偷跑。這是可採流程，不是本次派工。

v2 **每張獨立最多4dev＋final1方案可採**，須Root先封新scope、完整closure、controller及ledger，再GO；**不是舊票重設，也不是每checkpoint自動再得4＋1**。final完整終場後停版。

before baseline可有真EXPECTED_RED／NOT_REACHED；但golden必PASS、無HARNESS_ERROR。**框架窄採仍須逐項覆核；未達boundary不背書，產品接受仍要求全部必要boundary真達成。**