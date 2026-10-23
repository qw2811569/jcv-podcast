# EP65 人工稿與圖卡交付

本輪已補齊族群榜，更正對帳單：英業達「持倉」改為「已下車」。固定九檔的成員、順序、股價及所有報酬完全保留。圖片已重畫，root 與獨立 Codex worker 均實開原圖／縮圖；對帳單另實開 footer 原尺寸裁圖，沒有裁切。

- [更正後每週對帳單](ep65/每週對帳單/EP65-每週對帳單-2026-10-20.jpg)：績效 10/13→10/20；持倉更新至 10/21。英業達已賣出，仍留固定名單追蹤。
- [本週族群榜，同口播版](ep65/本週族群榜/EP65-本週族群榜-2026-10-20.jpg)：基期 10/16，涵蓋 10/19、20 兩個交易日。
- [10/21 盤後補充榜](sector-card-work/supplement-20261021/EP65-本週族群榜-2026-10-21.jpg)：同基期，涵蓋三個交易日；獨立補充，未倒灌既有稿。
- [可直接念的口播稿](ep65/EP65-口播稿.txt)、[完整段落稿](ep65/draft.md)、[研究與第一手來源](ep65/research.md)、[錄音速查](ep65/錄音前速查.md)。本輪稿件正文與指紋未變。

本人確認賣奇鋐、英業達、買南亞且仍有緯創，已 append 到主 repo 的 holdings-disclosure-ledger.json，保留本人逐字原話。10/21 是確認當下現況、自該日起採用，trade_date:null，明寫不代表 10/21 成交。沒有補猜成交價、日期、張數、比重或損益；奇鋐、南亞不因此加入固定追蹤池。10/20 歷史解析結果保留。

本輪重現入口是 [refresh-disclosure.mjs](card-corrections/refresh-disclosure.mjs)，再跑 [render-scorecard.mjs](card-corrections/render-scorecard.mjs)。後者僅將三個分組前空白 15px 改為 6px，字級、80px 列高及全部 renderer QA 門檻不變，讓更新說明與 footer 同留 250px 安全區。現有 collector 仍將揭露日綁績效 endDate，重抓 10/20 對帳資料後須接此明確 10/21 投影，不能聲稱只改 ledger 就會自動修正舊窗口。

本輪實際驗證：

- [對帳單原 verifier](card-corrections/verify-scorecard.json) 完整 PASS；官方價格 9/9 相符，JSON／CSV／HTML 的報酬及揭露一致。
- [Render QA](card-corrections/render-scorecard.json)：九列、零 overflow、footer 留 250px；[root 實看](card-corrections/root-visual-qa.json)及[獨立持倉反證](card-corrections/independent-owner-state-review.md)保留。
- 20 日榜缺的七份官方 raw 已由既有 Bridge 唯讀取回 exact bytes、逐 SHA 核對；20／21 日完整 sector-board 與 return-basis 都 PASS。21 日兩市三日 full market-pack PASS，沿既有「有限交叉驗」限制，不將未校準的法人金額驗證稱為完成。來源與圖卡 SHA 見 [20 日 QA](sector-card-work/qa-20261020.json)、[21 日 QA](sector-card-work/qa-20261021.json)。
- [Audience brief preflight](card-corrections/audience-brief-check.log)及[兩組製程收據](card-corrections/card-process-check.log) PASS；已宣告兩個實際 carousel scopes。
- Pi 當輪真 launcher 回報 [ACCEPT_CARD_DATA](pi-cards/pi-review.md)，exit 0、groupGone、lockReleased。Pi 只核文字與收據，沒有聲稱實看 JPG；圖片由 root／worker 實看。Pi 與 Codex 同模型家族，沒有偽作 Claude 或跨家族簽字。

錄音稿由 Codex 依本人明示替代已無額度的 Claude，既有兩個真 Codex Cloud 任務平行反證；Pi 全文 ACCEPT_SCRIPT 與最後差分 ACCEPT_DELTA 原文仍在 [全文審查](pi-final/pi-review.md)、[差分審查](pi-delta/pi-review.md)。口語 lint／script-focus 已 PASS，有效字速估約 17.3 分鐘。稿採 10/20 凍結大盤與族群、10/13→20 對帳單、10/21 個股補充；本輪新抓的 21 日完整榜另存，不改原稿窗口。

這是人工稿與圖卡交付。先前自動 check-recording-ready 的 BLOCKED 結果沒有被本輪取代；21 日原料現已在 review 補齊，但原有作者／交付簽章、postclose 及其他上游正式綁定仍未完成。完整 release、錄音完成、Notion 同步與公開發布均未宣告。正式機本輪僅讀取來源，沒有寫入或啟動正式 job；EP64 已錄已發布原件不動。

當版指紋在 [delivery-manifest.json](delivery-manifest.json)。舊錯標圖片與舊 manifest 保存在 card-corrections/history/pre-disclosure-sync，不列為 current 成品。除了本輪新增的持倉 ledger，原有 tracked dirty patch SHA 仍為 469de6481fefdc33c3ada9448689a9df337d9ea86be8e3ec25d7a79c781f6a7e。其他施工工程狀態照原報告，不用圖卡交付回填工程或正式上線完成。


2026-10-21 本人後續直接確認已錄完。已依 cowork-workflow.md 的一般停止聲明契約，在正式 ep65/cowork/recording-completed.json 原子新增本人原話與實際觀測時間，既有status CLI讀回 RECORDED_PROTECTED；音訊binding、registry與發布未改。此項為本次確認後新增的runtime保護，不回造錄前通過。原生回讀見 [正式停止收據](../construction-execution-2026-10-21/resume-20261021/formal-recording-stop-result.json)。
