# 選股驗證：EP60

已完成結果截至 2026-10-02(Fri)。結論：**新濾網不升為正式選股規則**。

原四象限、原始預測與成績保持原樣。以下是歷史探索性比較，未宣稱勝率提升。

| Q3/Q4 警告實驗 | 原始可比筆數 | 保留警告 | 移除正確警告 | 避免錯誤警告 | 淨效用差 | 覆蓋率 |
|---|---:|---:|---:|---:|---:|---:|
| A 原規則 | 12 | 12 | 0 | 0 | 0 | 100.0% |
| B 先前個股漲跌確認 | 12 | 6 | 0 | 6 | 6 | 50.0% |
| C 再加原市場相對強弱 | 12 | 6 | 0 | 6 | 6 | 50.0% |

效用：原警告命中 +1、失準 −1、平手與主動暫緩 0；分母保留全部原可比 calls。另列沉默成本 0.25／0.5 敏感度。這是警告品質的假說衡量，並非投資損益。

## 實際研究決策

- 原有法人流向／分歧標籤仍可描述籌碼；要推導下週方向，須有價格承接、事件及同業證據。
- B、C 均保留反例與代價，不因保留組勝率好看就採用。下週仍保留四象限，不補假買進或放空訊號。
- Q2 單獨復盤已發動股票的延續／反轉，沒有修改其原契約；Q1 沿用獨立研究主線。

## 哪些地方值得帶回下週研究

| 象限與原始判定尺 | 原筆數 | 契約可比 | 命中 | 失準 | 平手 |
|---|---:|---:|---:|---:|---:|
| Q3/q3@1 | 6 | 6 | 6 | 0 | 0 |
| Q4/q4@1 | 6 | 6 | 0 | 6 | 0 |

不同 profile 不合併成單一策略勝率。Q2 的問題是「已發動」如何區分延續與轉弱；Q3 的問題是雙賣後價格是否真的失去承接；Q4 的問題是法人分歧是否只是換手。每次研究須提出下一週的具名事件、價格與同業反證，不能只重述籌碼標籤。

| 歷史全母體訊號／前週價格 | stock-week | 次週漲逾10% | 次週下跌 | 次週平均／中位報酬 |
|---|---:|---:|---:|---:|
| divergence/prior_up | 6 | 0 | 0 | 1.00%／1.00% |
| dual_sell/prior_flat_or_down | 6 | 0 | 6 | -1.00%／-1.00% |

這張表涵蓋前週就合格的母體，依同一股票的下一完整收盤週觀察；不是事後挑飆股。它只提供研究反例與問題，不代表買進組合，也沒有證明法人行為造成價格變化。

## 六週及後續資料覆蓋

| 來源→結果 | 結果週末 | 規則 | 事前合格 | 結果齊全 | 缺漏 | 發布時間證據 |
|---|---|---|---:|---:|---:|---|
| ep40→ep42 | 2026-07-31(Fri) | fixture-rule-v1 | 2 | 2 | 0 | PUBLICATION_UNVERIFIED |
| ep42→ep44 | 2026-08-07(Fri) | fixture-rule-v1 | 2 | 2 | 0 | PUBLICATION_UNVERIFIED |
| ep44→ep46 | 2026-08-14(Fri) | fixture-rule-v1 | 2 | 2 | 0 | PUBLICATION_UNVERIFIED |
| ep46→ep48 | 2026-08-21(Fri) | fixture-rule-v1 | 2 | 2 | 0 | PUBLICATION_UNVERIFIED |
| ep48→ep50 | 2026-08-28(Fri) | fixture-rule-v1 | 2 | 2 | 0 | PUBLICATION_UNVERIFIED |
| ep50→ep52 | 2026-09-04(Fri) | fixture-rule-v1 | 2 | 2 | 0 | PUBLICATION_UNVERIFIED |
| ep52→ep54 | 2026-09-11(Fri) | fixture-rule-v1 | — | — | — | PUBLICATION_UNVERIFIED |
| ep54→ep56 | 2026-09-18(Fri) | fixture-rule-v1 | — | — | — | PUBLICATION_UNVERIFIED |
| ep56→ep58 | 2026-09-24(Thu) | fixture-rule-v1 | — | — | — | PUBLICATION_UNVERIFIED |
| ep58→ep60 | 2026-10-02(Fri) | fixture-rule-v1 | — | — | — | PUBLICATION_UNVERIFIED |

全母體診斷固定六週，共 12 個結果齊全 stock-week，2 檔不重複股票；不能把股票筆數當獨立週樣本。原 calls 另持續逐週結算。

## 原始契約異常與缺漏


## 真正事前追蹤

- ep52 PILOT：PILOT_NOT_CAPTURED；尚無凍結窗口；尚無已驗差異。
- ep54 WEEKLY：MISSING_ISSUANCE；尚無凍結窗口；尚無已驗差異。
- ep56 WEEKLY：MISSING_ISSUANCE；尚無凍結窗口；尚無已驗差異。
- ep58 WEEKLY：MISSING_ISSUANCE；尚無凍結窗口；尚無已驗差異。
- ep60 WEEKLY：MISSING_ISSUANCE；尚無凍結窗口；尚無已驗差異。

EP52 是管線 pilot；EP54 起正式逐週記錄。過窗漏發明列 MISSED，空手與漏發分開。滿足 20 個正式週、8 個差異週等條件才可送審，仍須分象限／profile 的前瞻證據及雙模型、主持人裁決。此刻不宣稱完成未來績效驗證。

逐筆來源 SHA、各象限、原 profile、版本、每週效用、敏感度與全母體動能分組見同名 JSON。

重播使用存檔的原始 verdict／baseline_verdict；不等於重新認證全部歷史裁決。舊契約的授權缺口須另列稽核，不能回填成當時已有授權。

[方法參考：Bailey 等人的回測過度擬合研究](https://www.davidhbailey.com/dhbpapers/overfitting.pdf)。只固定 B/C 兩個候選，不反覆調參數挑贏家。
