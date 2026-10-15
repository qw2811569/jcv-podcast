# EP61 Claude 歷史審查整理＋當版證據差異

本檔是本機 Claude Code 在 2026-10-07 依原 round-5 Claude memo 重新整理的歷史紀錄，不是新版審查，也不是 ACCEPT。原文全字保存在 `/home/chenkuichen/app/test/.tmp/podcast-repo-priority-20261007/pre-window-adopted-research-claude.md` 與 `data/delivery-jobs/ep61/round-5`；舊 ACCEPT 綁的是窗口修訂前的快照，不沿用到當版。當版 acceptance 由原 delivery program 的同版 Claude／Codex 真互審另行產生。不代 Codex 判定，未重抓行情。

## 原 round-5 紀錄（摘要）

- HOLD-02：canonical audience-brief 改成「2026-09-21(Mon) 已確認買進聯茂、目前是否持有本輪未確認」，原 memo 判為已修。這裡只保留：用的是歷史原買進日，目前部位狀態仍未確認，不推成續抱或已賣。staged 舊檔與 promotion 收據仍指舊 sha 的出處缺口，原 memo 已交 Code。
- 25 倍：三家「現價約為 Q2 年化速度兩倍」是固定 25 倍假設下的敏感度，Q2 年化是近似速度，不是 forward forecast。反例保留：Q2 若是低基期，產品組合、稼動率、新產能都可能讓盈利快增；30 倍時要求下降。
- 成本因果：Q2 毛利率上升不能確診原料成本沒漲，Q3 下滑也不能單獨確診是成本。九月營收與毛利守門只是 checkpoint，不保證歸母 EPS 翻倍（費用、業外、稅率、股數仍影響）。
- 口吻：原 22 句聲線候選逐句 KEEP，原件留在 round-5 `voice-candidates.json`。

## 當版證據差異

- 第一段窗口：當版稿與標題檔第一段只用 late-start 真凍結的 2026-10-05、10-06 兩日資料，不含 10-07；第二段 CCL 個股價格才用 10-07 收盤，標題檔「資料日期」已分開揭露。原 memo 寫時第一段仍是三日口徑，所以原文對第一段的數字核對不適用當版。
- research.md 第 38 行仍寫「本包採 10/07 收盤為口播截點」，與當版第一段兩日口徑不一致；研究包第一段兩日數字要由研究 lane 補 frozen 附錄後重綁（cowork/review.md 窗口修訂段已交 Code）。這是新互審前要先齊的支援檔，不由本檔修。
- 第三段：當版只講「今天我小買了光寶科」，只涵蓋 2026-10-07，不補股數、成本、理由。
- 口吻候選：新版 24 句候選另行重算並全 KEEP（見 cowork/review.md 末段）；原 22 句與新 24 句原件各自保存。必要的日期窗口揭露是資料口徑，不算作者自保旁白，不能為了減旁白刪掉。
- 25 倍與成本因果的限制在 research-codex.md 與當版稿用語一致（稿說「如果用二十五倍來算」、不說合理價）；是否仍成立由新互審判定。

## 不涵蓋

不判定新版可錄、不改公稿與工具、不寫機械 review JSON、不動 selfreview、不同步 Notion。


Code 核對補註：上文「現價約為 Q2 年化速度兩倍」的比較項，是在共同 25 倍假設下，由現價反推的未來一年每股盈利要求；現價本身不與 Q2 盈利直接相比。此補註由 Code 提供，Claude 上文原字保留，當版雙方另審。
