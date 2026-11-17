# TOOL-20261117-writing-rules-to-app

本單只在開發機的獨立 worktree 產出候選修改。依據本輪 brief 與 Drive 原單 `1Q0pWJ5nWqzXgXvsefS_1d-jmfX6Qa6HZ`；base `fad1ce342d102ce6eb67c7d036fc61746adbd429`。ACK 已由原 poller 驗證 bytes 相同；shared-context revision 139 PASS。

## 執行與驗收

- U1：voice-profile、voice-lexicon、editorial-method、app-writing-rules 與寫稿殼只調整規則歸屬及路由，不複製 app 文字規則。寫稿殼「本人追加」整段 bytes 保留；資料研究、固定單元、來源雙證及交件契約保留。三張舊單的文字收編要求撤回，不改歷史交付。復原用本單 commit 差異反向套回，不動 runtime。
- U2：lint-deliverable 與 cowork-style 的文字診斷改為 warning/review。日期、格式及來源完整性仍可失敗。提供明示本機 voice-profile 輸入，不假設能讀 app collection。正件為含舊禁句的稿 exit 0 並留警告；負件為錯星期、壞內部邊界、來源指紋失配仍非零。密度原已是 review，維持。
- U3：repo/CI projection checker 對 app-writing-rules 缺件、無標頭及漂移只警告；delivery-contract 與 app-card-rules 繼續必驗。更新版本與真實 source_commit、hash。寫稿殼只調開工路由，不改本人追加。正負 fixture 核上述分工，不改實際集數資料。
- U4：保留 Drive 分工頁原 bytes，第一節另交候選修訂；ANS 列依賴與完整 patch。外層明示的遠端寫入範圍只有 ACK、heartbeat、ANS，不覆寫 method／分工頁、不碰 app、不部署。本機檢查通過不等於 app 採用或正式生效。

## 已核現況

圖索引排除 podcast/tools，因此以本工作樹來源搜尋核 producer/consumer。lint-deliverable 被錄前及圖卡 checker 以退出碼消費；cowork-style 被 staged checker 消費。drive-cycle 的三份新 method 原已允許缺件，缺件只列 gap；byte readback 與 existing-ID 保護不是文字規則，不放寬。repo checker 原先要求三檔全部有標頭及 hash。

release 的 method 已是 0.8.10，指定「交易所倍數未必還原」段落只一份，本單不再刪。repo 寫稿殼只有本人追加第一至三節，app 現行第一至十二節未收進 repo；本單不補造、不用舊殼覆蓋 app。三張舊單的未合併工作樹不在本單修改範圍。

驗收原始輸出放本工作樹 `.tmp/writing-rules-proof/`；結果與後續依賴由本單 ANS 回報。沒有新增跨模型或 agent。
