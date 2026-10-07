# 每週對帳單自動產製驗收

驗收日期：2026-09-08(Tue)。本機實跑已完成；未公開 IG／Notion，未操作任何交易。

## 使用者入口

- [固定入口](../每週對帳單.html)：最近交付的圖卡、本輪狀態與完整對帳日期。
- [EP53 圖卡](../ep53/每週對帳單/EP53-每週對帳單-2026-09-08.jpg)：2026-09-01(Tue) → 2026-09-08(Tue)，1080×1920。
- 機械產線與命令只維護在 [episode-workflow.md](../episode-workflow.md)；本檔保留本次驗收事實。

## 根因與實際修復

原週二排程只準備 preclose，沒有呼叫對帳單的收集、驗證和出圖。新入口 `run-weekly-scorecard.mjs` 在週二獨立執行，不等稿件或音檔。失敗仍保留上一張卡並顯示本輪狀態；補跑沿用封存原料，已有成品只重驗。來源異動時保留原件並列待複核。

配股是第二個真實阻塞：緯穎 2026-09-02(Wed) 除權不能當現金股利處理。Claude Code 補官方事件、配股政策與面額的完整原件封存；verifier 從封存 bytes 重建兩個窗口的事件集合和報酬。測試覆蓋漏事件、重複事件、超過截止日、來源改動及新集降版繞過；未知公司行動會停止，不猜數字。已發布 EP51 的原件未重寫。

## 真實執行證據

1. 正式 CLI 產出 `CARD_READY`：兩市場官方價 9／9、JSON／CSV／HTML 9／9，完整週窗；[交付收據](../ep53/weekly-scorecard-delivery.json) 綁七份資料與 HTML／JPG 的 SHA。
2. 相同 CLI 再跑為 `EXISTING_VERIFIED`，不重抓、不換成品。
3. 將本輪剛產出的 JPG 移到可恢復備份，再用真 runner、真 child CLI 與 Chromium 補圖：collector **0 次**、renderer **1 次**；七份 raw 與 HTML SHA 全不變，JPG 本次也相同。正式圖與先前目視過的預覽同 SHA，另看過全圖、240px 縮圖與底部安全區。
4. 先備份原五窗 plist，再只 reload `com.jiucai.podcast.postclose`。安裝後真實檢查輸出：

   ```text
   PASS post-close scheduler repo + installed: Tue 18:30 + 20:30 retry, Wed 15:01, Thu 18:30, Fri 15:30 + 17:30 retry, absolute Node argv
   ```

5. `launchctl kickstart` 於 2026-09-08(Tue) 21:51 實跑；讀回 `state=not running`、`runs=1`、`last exit code=0`。當日日誌 21:51:15 記錄卡完成，preclose 104 個候選只重驗，沒有重收，也沒有寫錄音日 witness。
6. 根 agent 最後重跑出圖、排程、公司行動與版本門七組單測，**135／135** 通過。這是本次相關測試，沒有宣稱整個髒工作樹的全庫測試已綠。

這證明已安裝且本機實跑成功；下一次自然定時觸發、2026-09-09(Wed) 的 Cowork 自動交稿仍要按當日回執驗證。Cowork 原訂週三／週五 16:30、18:30 未改動。Mac 須維持可執行排程的狀態。

## 互審與保留界線

本輪也接通[半年週三課綱](../industry-map-roadmap.md)：2026-09-09(Wed) 起先進封裝連三週深入，估值三把尺每週跟著案例使用；2026-12-09(Wed) 排光通訊／矽光子，2027-01-20(Wed) 排被動元件，保留至2027-02-24(Wed)的25週總長。課表是教學進度，沒有預排換股日。

Cowork 的真研究名單解析已讀回 EP53 十檔台股＋AMKR 海外官方參照；研究池、當週同層、估值範圍、追蹤與已揭露持倉取聯集，海外資料缺口明示。課表與文字課綱逐格不合即停止；單把估值尺停用也會點名。延期不當作完成，前課未完成不會因日期跨週而靜默跳過。

最後呼叫路徑檢查補上正式 Wednesday handoff → `prepare-industry-map-week --prepare --write` → materials → brief，且先驗當日 witness。既有 research brief／staged 保留，進度門失敗就停止供料；依真 Claude 最後互審建議，每一步前都重新檢查消費來源，並補 witness、課次準備、materials 三個中途出現 brief 的測試。root 實跑此入口及課綱消費端七組 **223／223** 通過，另用真 CLI＋stub children 證明 EP55 六步接線，沒有假造未來市場資料。整週停播目前只有停止報缺課，尚未實作自動順延；不能把前課未完成寫成已教。brief 仍綁完整估值原件，當週逐尺投影已由程式產生。

EP53 正式 pending state 已透過 `--prepare --write` 刷新，`--status` 讀回 prepared / W01 / complete=false，EP51 AI伺服器已講歷史保留。錄音 `--check` 目前仍待2026-09-09(Wed)真正的市場、動能與稿件，不用假資料清空此門檻。原生 Artifact 尚待 Claude 下次重新投影，沒有把更新檔案冒充更新原生 Artifact。

使用 `podcast-episode` 的窗口／固定版型規範，依 `dispatch-agents`、`spec-preflight` 分工給三條真 Claude Opus CLI，再由 Codex 與獨立子 agent 反證。Codex 已讀 Claude 原文並逐條接受／反駁，修正官方原件閉合、系統檔案鎖、程式來源清單和失敗預覽；沒有代對方簽名。

本輪原始互審、修復測試和 plist 備份位於 workspace `.tmp/podcast-automation-20260908/`：`capital-review.md`、`capital-independent-review.md`、`claude-runner-review.md`、`codex-runner-r2.md`、`live-repair-witness.json`、`discussion.md`、`claude-handoff-final-review.md`、`codex-curriculum-final.md`；執行回執另在 podcast `.tmp/weekly-scorecard/` 與 `.tmp/post-close/`。保留小型證據，不複製影音或資料庫。

收據明示本機字型 bytes／瀏覽器 runtime 沒有釘版，所以本次 JPG 可重現不等於跨環境像素保證。歷史 `total_return_adjusted` 欄名仍沿舊相容介面，實際方法是現金留存、配股增股數，沒有假設股利再投資。上市同日權息拆分等已辨識但尚未支援的情境會停止；減資、分割等目前只有大幅價差守衛，並非全部公司行動的完整清冊，仍有未辨識事件的覆蓋限制。

公司行動四份官方原件已內嵌封存；價格端點仍是在收集當下交叉核對，verifier 尚未封存並獨立重建全部價格來源。每週 JSON 約884KB，先保留完整可追溯證據，不把萃取行冒充精確官方原件。

另查到歷史卡的景碩累計報酬以申報現金而非實際官方息值計算，兩位小數會有差異：EP49 26.02% 應為25.98%，EP51 31.89% 應為31.86%。這是內部已核實的待公開更正事項；歷史原件保留，沒有更動持倉ledger或對外發布。今天EP53已使用官方息值。

回退備份：`.tmp/podcast-automation-20260908/frozen-runner-final.SHNeRa/installed-before.plist`（SHA `eadb2b7bb479787303c1ccaa2edb5c580a86b344bd838b89729d910840167b8a`）。本次 installed plist SHA 為 `3545daf5ee9c6e7e16db01f2fec38c11c2190345c9944242a0ab7d237697cf62`。此備份只回退排程時窗；程式仍使用本機工作樹，不能冒稱它同時回退程式版本。
