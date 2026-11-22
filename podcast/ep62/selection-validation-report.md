# 選股驗證：EP62

已完成結果截至 2026-10-08(Thu)。結論：**新濾網不升為正式選股規則**。

原四象限、原始預測與成績保持原樣。以下是歷史探索性比較，未宣稱勝率提升。

| Q3/Q4 警告實驗 | 原始可比筆數 | 保留警告 | 移除正確警告 | 避免錯誤警告 | 淨效用差 | 覆蓋率 |
|---|---:|---:|---:|---:|---:|---:|
| A 原規則 | 24 | 24 | 0 | 0 | 0 | 100.0% |
| B 先前個股漲跌確認 | 24 | 13 | 4 | 4 | 0 | 54.2% |
| C 再加原市場相對強弱 | 24 | 11 | 5 | 5 | 0 | 45.8% |

效用：原警告命中 +1、失準 −1、平手與主動暫緩 0；分母保留全部原可比 calls。另列沉默成本 0.25／0.5 敏感度。這是警告品質的假說衡量，並非投資損益。

## 實際研究決策

- 原有法人流向／分歧標籤仍可描述籌碼；要推導下週方向，須有價格承接、事件及同業證據。
- B、C 均保留反例與代價，不因保留組勝率好看就採用。下週仍保留四象限，不補假買進或放空訊號。
- Q2 單獨復盤已發動股票的延續／反轉，沒有修改其原契約；Q1 沿用獨立研究主線。

## 哪些地方值得帶回下週研究

| 象限與原始判定尺 | 原筆數 | 契約可比 | 命中 | 失準 | 平手 |
|---|---:|---:|---:|---:|---:|
| Q2/quadrants-v2.q2-high-hold@1 | 3 | 0 | 0 | 0 | 0 |
| Q2/quadrants-v2.q2-no-chase@2 | 11 | 11 | 4 | 7 | 0 |
| Q3/quadrants-v2.q3-flow-out@1 | 12 | 12 | 5 | 4 | 3 |
| Q4/quadrants-v2.q4-divergence-avoid@1 | 6 | 6 | 2 | 3 | 1 |
| Q4/quadrants-v2.q4-divergence-avoid@2 | 4 | 4 | 3 | 1 | 0 |
| Q4/quadrants-v2.q4-divergence-avoid@3 | 2 | 2 | 0 | 2 | 0 |

不同 profile 不合併成單一策略勝率。Q2 的問題是「已發動」如何區分延續與轉弱；Q3 的問題是雙賣後價格是否真的失去承接；Q4 的問題是法人分歧是否只是換手。每次研究須提出下一週的具名事件、價格與同業反證，不能只重述籌碼標籤。

| 歷史全母體訊號／前週價格 | stock-week | 次週漲逾10% | 次週下跌 | 次週平均／中位報酬 |
|---|---:|---:|---:|---:|
| divergence/prior_flat_or_down | 610 | 114 | 225 | 2.61%／2.15% |
| divergence/prior_up | 711 | 67 | 409 | 0.01%／-0.92% |
| dual_buy/prior_flat_or_down | 184 | 36 | 57 | 3.56%／2.31% |
| dual_buy/prior_up | 354 | 34 | 188 | 0.24%／-0.47% |
| dual_sell/prior_flat_or_down | 276 | 43 | 91 | 2.75%／1.65% |
| dual_sell/prior_up | 180 | 24 | 101 | 0.51%／-0.90% |

這張表涵蓋前週就合格的母體，依同一股票的下一完整收盤週觀察；不是事後挑飆股。它只提供研究反例與問題，不代表買進組合，也沒有證明法人行為造成價格變化。

## 六週及後續資料覆蓋

| 來源→結果 | 結果週末 | 規則 | 事前合格 | 結果齊全 | 缺漏 | 發布時間證據 |
|---|---|---|---:|---:|---:|---|
| ep40→ep42 | 2026-07-31(Fri) | v2-2026-07-21 | 621 | 618 | 3 | RECORDED_BEFORE_WINDOW_NOT_EXTERNALLY_REVERIFIED |
| ep42→ep44 | 2026-08-07(Fri) | v2-2026-07-29 | 661 | 661 | 0 | RECORDED_BEFORE_WINDOW_NOT_EXTERNALLY_REVERIFIED |
| ep44→ep46 | 2026-08-14(Fri) | v4-round6-2026-08-09 | 614 | 613 | 1 | PUBLISHED_AFTER_WINDOW_OPEN |
| ep46→ep48 | 2026-08-21(Fri) | v5.1-a2-provisional-r1-2026-08-15 | 650 | 649 | 1 | PUBLICATION_UNVERIFIED |
| ep48→ep50 | 2026-08-28(Fri) | v5.2-a3-sector-first-r1-2026-08-23 | 600 | 597 | 3 | PUBLICATION_UNVERIFIED |
| ep50→ep52 | 2026-09-04(Fri) | v5.2-a3-sector-first-r1-2026-08-23 | 596 | 596 | 0 | PUBLICATION_UNVERIFIED |
| ep52→ep54 | 2026-09-11(Fri) | v5.2-a3-sector-first-r1-2026-08-23 | — | — | — | PUBLICATION_UNVERIFIED |
| ep54→ep56 | 2026-09-18(Fri) | v5.2-a3-sector-first-r1-2026-08-23 | — | — | — | PUBLICATION_UNVERIFIED |
| ep56→ep58 | 2026-09-24(Thu) | v5.2-a3-sector-first-r1-2026-08-23 | — | — | — | PUBLICATION_UNVERIFIED |
| ep58→ep60 | 2026-10-02(Fri) | v5.2-a3-sector-first-r1-2026-08-23 | — | — | — | PUBLICATION_UNVERIFIED |
| ep60→ep62 | 2026-10-08(Thu) | v5.2-a3-sector-first-r1-2026-08-23 | — | — | — | PUBLICATION_UNVERIFIED |

全母體診斷固定六週，共 3734 個結果齊全 stock-week，810 檔不重複股票；不能把股票筆數當獨立週樣本。原 calls 另持續逐週結算。

## 原始契約異常與缺漏

- EP40-3231：ISSUANCE_PROFILE_MISMATCH；原 quadrants-v2.q2-high-hold@1，結果 quadrants-v2.q2-no-chase@2。保留紀錄、排除可比摘要，原公開成績不回改。
- EP40-6669：ISSUANCE_PROFILE_MISMATCH；原 quadrants-v2.q2-high-hold@1，結果 quadrants-v2.q2-no-chase@2。保留紀錄、排除可比摘要，原公開成績不回改。
- EP40-2317：ISSUANCE_PROFILE_MISMATCH；原 quadrants-v2.q2-high-hold@1，結果 quadrants-v2.q2-no-chase@2。保留紀錄、排除可比摘要，原公開成績不回改。
- ep40 9105：MISSING_OUTCOME_ROW。
- ep40 3587：MISSING_OUTCOME_ROW。
- ep40 5904：MISSING_OUTCOME_ROW。
- ep44 6176：MISSING_OUTCOME_ROW。
- ep46 2867：MISSING_OUTCOME_ROW。
- ep48 1563：MISSING_OUTCOME_ROW。
- ep48 6949：MISSING_OUTCOME_ROW。
- ep48 5371：MISSING_OUTCOME_ROW。

## 真正事前追蹤

- ep52 PILOT：SETTLED；2026-09-07(Mon) 至 2026-09-11(Fri)；尚無已驗差異。
- ep54 WEEKLY：SETTLED；2026-09-14(Mon) 至 2026-09-18(Fri)；兩臂有差異。
- ep56 WEEKLY：SETTLED；2026-09-21(Mon) 至 2026-09-24(Thu)；兩臂有差異。
- ep58 WEEKLY：SETTLED；2026-09-29(Tue) 至 2026-10-02(Fri)；兩臂有差異。
- ep60 WEEKLY：MISSED_ISSUANCE；2026-10-05(Mon) 至 2026-10-08(Thu)；兩臂有差異。
- ep62 WEEKLY：MISSING_ISSUANCE；尚無凍結窗口；尚無已驗差異。

EP52 是管線 pilot；EP54 起正式逐週記錄。過窗漏發明列 MISSED，空手與漏發分開。滿足 20 個正式週、8 個差異週等條件才可送審，仍須分象限／profile 的前瞻證據及雙模型、主持人裁決。此刻不宣稱完成未來績效驗證。

逐筆來源 SHA、各象限、原 profile、版本、每週效用、敏感度與全母體動能分組見同名 JSON。

重播使用存檔的原始 verdict／baseline_verdict；不等於重新認證全部歷史裁決。舊契約的授權缺口須另列稽核，不能回填成當時已有授權。

[方法參考：Bailey 等人的回測過度擬合研究](https://www.davidhbailey.com/dhbpapers/overfitting.pdf)。只固定 B/C 兩個候選，不反覆調參數挑贏家。
