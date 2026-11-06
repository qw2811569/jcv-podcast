# PR #117 第二輪：真資料及真模型驗證

開發機 jcv-code-dev；shared-context PASS revision 123。沿指定 head `6e7b790e9980ec4a43c7b7872c0be186d5a48fd9` 續作，完整統計、SHA 與短 diff 見 [round2.json](round2.json)。本輪不連正式機、不部署／merge、不寫 Notion／Drive，也未改原 EP66／69 SRT、校對表或排程。

## 協定與固定門檻

模型只收 pin 過的獨立指令＋精簡 cue 行及名字字串陣列；request.json 留在 controller。v2 回傳不含 SHA、offset、evidence。程式唯一定位後綁 offset／SHA；一般詞只受短幅度門，專名 to 必須含名單詞，conversion 僅裝置→設備、指令碼→腳本。JSON／schema／coverage／錯集／零有效 patch／比例異常走原三次 dispatch 退避，耗盡才失敗通知；單筆錯誤保留原文、標記、列拒件。只容忍一層 code fence，同 cue 允許多筆 uncertain。來源漂移、未知中斷及 writer 前重驗仍 fail closed。

歷史 EP60–63，加讀取時凍結的 EP66／69，去除 marker 後修改率 1.61%–4.19%，見 [calibration-round2.json](calibration-round2.json)。0.3% 下限低於最低歷史值約五倍；12% 上限保留約 2.9 倍餘裕，也高於第一輪約 7% 的含候選／marker 統計。patch length 16、distance 10、cue distance 12 維持保守上限。機械門只驗異常，不證明修字正確。

## 真表重播

每集只讀本輪凍結快照，依原 cue 套人工 pairs，再以 SequenceMatcher 取最小差異並補唯一定位上下文；不加舊 global 表，marker 不算修字，純 uncertain 不算人工改字。接受率分母是實際定位的最小 patches；EP66 有一條原表零命中（「這是三個不同的力成碑。」），另列原件，不算接受。

| 集數 | 接受／提案 | 接受率 | 被擋 |
|---|---:|---:|---|
| ep69 | 130/132 | 98.48% | cue 18 過→空 (PROTECTED_SPAN)；cue 624 桌→週 (PROTECTED_SPAN) |
| ep66 | 149/151 | 98.68% | cue 431 紅白→鴻佰 (PROTECTED_SPAN)；cue 515 博友草→不會有好 (PROTECTED_SPAN) |

四筆拒件涉及金融方向、期間、中文數字（佰）或新增否定，不為達標放寬。合計接受 279/283＝98.59%，超過 85% 目標。

重播命令（輸入與產物保持私人，不含 repo 成品）：

```sh
python3 podcast/tools/replay-asr-correction.py --repo "$PWD" --private-root /home/chenkuichen/app/jcv-podcast/.tmp/transcript-correction/pilot --run-prefix unique-replay
```

## 各一次全新模型呼叫

2026-11-06(Fri) 14:13 起，兩集各一次 `launch-codex.sh --local`，gpt-6.1-sol／high，從 CODEX_LAST_MESSAGE 收純結果，沒有因校驗結果重叫模型。原始 brief 只有固定指令與精簡輸入；既有 launcher 仍自動加共用環境／資料誠實前文，此限制未繞過。一般 launcher 不是正式無工具／私有 HOME seam 的驗收。

| 集數 | 接受／丟棄 | 人工表召回 | 人工未命中但列 uncertain | 秒 | total tokens |
|---|---:|---:|---:|---:|---:|
| ep69 | 117/2 | 104/132＝78.79% | 24/28 | 211.219 | 69,199 |
| ep66 | 139/0 | 121/151＝80.13% | 26/30 | 194.535 | 74,570 |

召回按「最終接受結果」與人工改字的最小 edit span 精確比對，先把台／臺統一；不把 uncertain 算修正，也不把人工表當聲學真相。合計 225/283＝79.51%。EP69 列 48 處待確認，另 1 筆 uncertain 因同 cue 的「超偉」出現兩次，保留兩處原文標記；EP66 列 37 處待確認。兩集真 builder→projection→--check→consumer-check 均 4/4 exit 0。

EP69 被丟 2 筆：cue175 四房→市場（碰中文四）、cue624 本桌→本週（新增期間詞）；EP66 被丟 0 筆。完整未命中人工表清單與原因保留於統計／私人 comparison，不拿 schema 成功代表內容全對。

token 只拿到 CLI 的 tokens used 總數；input／cached／output tokens、費用與帳務來源皆 unknown。每集 provider 呼叫 1、人工介入 0；root 另做以下文字判讀。

## 人工表之外的全部接受改動

下列 32 處逐條列出。31 處依專名、明示轉換規則或上下文判為合理候選；1 處與人工答案不一致記錯。**本輪沒有逐項回聽音檔，不能當作 31 處已獲聲學證實，也沒有寫回正式成品。**

| 集數／cue | 額外改動 | 判斷 |
|---|---|---|
| ep69/58 | 貴→櫃 | 櫃買指數語境，合理 |
| ep69/60 | 猜→財 | 聯發科財測語境，合理 |
| ep69/183 | 優勢→有史以 | 固定用語有史以來，合理候選 |
| ep69/236 | 貴→櫃 | 櫃買指數語境，合理 |
| ep69/237 | 貴→櫃 | 櫃買指數語境，合理 |
| ep69/460 | 貴→櫃 | 櫃買／超跌語境，合理 |
| ep69/460 | 點→跌 | 櫃買／超跌語境，合理 |
| ep69/695 | 新→欣 | 與南電並列公司欣興，合理 |
| ep69/729 | 濟→期 | 人工表是同季；模型改同期，與人工答案不一致，記錯且未採納 |
| ep69/759 | 濟→營 | 經營者語境，合理 |
| ep69/761 | 裝置→設備 | 明示 OpenCC 白名單，合理 |
| ep69/766 | 裝置→設備 | 明示 OpenCC 白名單，合理 |
| ep69/783 | 裝置→設備 | 明示 OpenCC 白名單，合理 |
| ep69/820 | 裝置→設備 | 明示 OpenCC 白名單，合理 |
| ep69/846 | 裝置→設備 | 明示 OpenCC 白名單，合理 |
| ep69/869 | 贊助→佔住 | 應收／存貨佔住現金語境，合理候選 |
| ep66/1 | 眾賽斯社會→韭菜之聲 | 節目名韭菜之聲，合理 |
| ep66/6 | 指令碼→腳本 | 明示 OpenCC 白名單，合理 |
| ep66/11 | 貴→櫃 | 櫃買指數語境，合理 |
| ep66/13 | 再→在 | 在撐盤的同音字，文字合理；未聽音判口誤 |
| ep66/191 | 偽→緯 | 公司緯創，合理 |
| ep66/193 | 偽→緯 | 公司緯創，合理 |
| ep66/195 | 偽→緯 | 公司緯創，合理 |
| ep66/200 | 偽→緯 | 公司緯創，合理 |
| ep66/201 | 偽→緯 | 公司緯創，合理 |
| ep66/209 | 偽→緯 | 公司緯創，合理 |
| ep66/273 | 新→欣 | 與南電／景碩並列公司欣興，合理 |
| ep66/539 | 給→改 | 原本花零件的錢改花電源系統，合理候選；未聽音證明 |
| ep66/621 | 展→短 | 縮短到14天語境，合理候選；未更動互動或天數 |
| ep66/622 | 偽→緯 | 公司緯創，合理 |
| ep66/624 | 偽→緯 | 公司緯創，合理 |
| ep66/628 | 偽→緯 | 公司緯創，合理 |

## Launcher owner 與正式驗收前提

wrapper 的 stdout 必須是純 JSON；現有 launcher 混有前文／log，本輪透過 CODEX_LAST_MESSAGE 取結果。controller 只傳私有 HOME 與最小環境，wrapper 必須自行解決 provider-only host-local 認證，強制無工具／唯讀及 redaction，不能依賴 controller 繼承 writer 憑證。正式供應位置、依賴閉包及 pin 程序沿 [runbook](../../../docs/runbooks/podcast-postrecord-transcript.md)。未滿足前仍不得開正式校對；本輪真模型及本機 consumer 成功不代正式音檔→Notion 全頁 readback。

完整逐字稿、模型輸出、request、accepted bundle、consumer 成品、失敗 log 皆只留 `/home/chenkuichen/app/jcv-podcast/.tmp/transcript-correction/pilot/`。原資料 SHA 在 round2.json；原檔可能由另一輪校對繼續更新，本輪不回寫。全套測試與 CI 結果另見 round2-verification.json。

## 全套回歸結果與保留負件

`npm test` 已完整跑完：Node 5,281（5,250 pass、30 fail、1 cancelled），Python 356（5 errors），整套 exit 1，**沒有宣稱全綠**。廣域失敗包含缺 EP61/62／content-addressed raw fixture、舊 EP60 issued_at 不合法、本 PR 第一輪工具未登 inventory、一次平行負載下的 stdio timeout。原件與每一失敗標題見 round2-verification.json／私人完整 log；未另外跑整棵起始 head baseline，不能把靜態來源未變當作完整基線通過。

本票漏登 inventory 的三檔，加本輪 replay 工具，都依實際不讀 registry 欄位分類；保留原 gate，13/13 重跑 PASS。stdio isolated 重跑 4/4 PASS，保留原 timeout。其餘缺件及舊資料錯誤維持失敗，沒有搬整集舊資料或削弱檢查。與校對直接相關的 84 Node consumer、66 postrecord Python、4 sync CLI、891 test:ci、3 manifest-only、8 CI guards 均 PASS；全套跑動期間後續窄修另有定向重驗，exact final head 仍以 GitHub CI 為準。

兩個人工 fixes 檔後來已由另一線更新；本輪數字只代表 round2-inputs 的封存版本，兩份原 SRT 讀回 SHA 相同。沒有覆寫校對表。私人 pilot 目錄目前約 6.8 MiB；未新增完整 worktree 或歷史集數複本。
