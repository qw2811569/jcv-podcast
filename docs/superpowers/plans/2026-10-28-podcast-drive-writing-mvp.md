# Drive寫稿接線：兩天版施工單（待本人確認）

2026-10-28。依本人最新裁示，**程式直接上傳Drive，Claude網頁版只讀寫Drive；Mac同步、本機資料夾與Browser Bridge都不是本次依賴。**

**目前只完成隔離測試與工單改寫，未開始改程式。確認前不動canonical、registry或既有收件程式。**

## 第1步實測結果

[實測報告](../../../podcast/review/system-completion-2026-10-26/desktop-ready/drive-sync-simplification-20261028/step1-report.md)：JSON 134B、Markdown 193B原檔上傳下載逐byte相同；同一Markdown更新為156B後仍相同，未轉Google文件，CRLF、行尾空白、NFC／NFD與emoji保留。**本次範圍3／3 PASS。**

## 兩張改寫工單

| 工單 | 交付 | 時間 |
|---|---|---|
| [DT1：五欄備料直接上傳Drive](../../../podcast/review/system-completion-2026-10-26/desktop-ready/drive-sync-simplification-20261028/DT1-minimal-drive-packet.md) | 當集原件＋五欄packet＋最新method；Skill只路由，Claude一句口令開始寫三稿 | 確認後第1天 |
| [DT3：三稿收回repo、檢查只警告](../../../podcast/review/system-completion-2026-10-26/desktop-ready/drive-sync-simplification-20261028/DT3-warning-only-receive.md) | 原.md直接存候選目錄，收件後計hash與warnings；本人讀稿決定錄不錄 | 確認後第2天 |

兩天指本人確認後48小時內完成一次真整集往返，不再把舊DT0～DT7整套工程排到第一份稿前面。

## 本次先凍結

| 功能／工作 | 本次處理 |
|---|---|
| A/B兩臂、獨立雙研究、本人nonce、手機選稿 | 單線Claude寫稿，不改舊EP65比較流程 |
| revision 0→1、每稿一次修訂 | 本人決定改幾次，保留每次原稿 |
| 開工前package／method／Skill SHA比對及parent subject檢查 | 移到收件後計算／記錄，機械檢查只警告 |
| 自建transport、transport收據、網頁adapter、P2收件服務泛化 | 沿現有Drive原檔上下載，停止擴建 |
| Skill內附方法副本及每次方法改版重打包 | 方法直接放Drive method/，Skill只保路由 |
| 開工逐條讀owner-rulings歷史與引用鏈 | 一頁現行規則；jsonl留歷史，新規則須對應真實事故 |
| 完整P0七檔資源框架與舊Cloud停票施工 | 保原STOP與成本，不因本提案重開或改帳 |
| 自動canonical採用、registry更新、手機、錄後與正式部署整合 | 不排入這兩天；既有功能保留，完成狀態留原帳 |

本人本輪指出本週族群榜與圖卡漏列，並明示錄音入口為Notion。撤回把Notion與圖卡列為兩天外工作的寫法：它們是既有交付，不凍結。DT1須供應全市場族群榜及對帳單；DT3沿既有Podcast程式同步Notion並讀回，Codex另線用既有工具交圖卡。週三兩組：每週對帳單、本週族群榜；週五三組：下週族群表態、每週台股大小事、大小事後來呢。稿、榜單、Notion及各組圖卡分帳，少一項不宣稱整集完成。尚未授權的程式施工與canonical／registry限制保留。

## 完成只看這條路

程式備好行情、全市場榜單、對帳單、研究→Drive inbox／method→Claude網頁版寫三份原.md→Drive outbox→程式存回repo並產警告→既有程式同步Notion供本人錄音；Codex同時接同版稿與資料製圖，交HTML／原圖／縮圖／總覽／ZIP。

唯一進度數字：**資料備好到三份初稿到outbox的分鐘數，目標≤30分鐘。** 機械警告不能擋稿進repo；不存在的稿不算已交。不新增本人逐筆批准、搬檔、貼JSON或填參數。

原DT1／DT3規格保留為歷史對照：[原施工表](../../../podcast/review/system-completion-2026-10-23/desktop/desktop-contract.md)。本頁與兩張新票是待確認提案，沒有修改原Skill／canonical／registry／收件程式，也未宣稱實際三稿接線已完成。
