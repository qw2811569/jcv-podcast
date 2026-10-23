# C10 · U29「新錢」英文直譯文案窄票

狀態：PREPARED，尚未派送。這不是整體系統驗收，也不是第三次 integration。

## Owner、base 與授權

- 唯一 native Codex Cloud 執行者；controller/root 為本地唯一 Git stager/committer/pusher。你不是唯一工作者，不還原、覆寫或清理別人的修改。
- 只在提供的既有 Cloud environment `6ad1968ccfd48191988f35f28ba7b8a8`、branch `p3/system-completion-20261023` 開工；先核 `git rev-parse HEAD` 必須完全等於 `4487b6f3322eea55220fef8165021943e3468c04`。不符則 WAITING_EXACT_BASE，不自行換 base。
- 本人 2026-10-23 直接指示 U29，完整原話：

> 剛剛這個repo無預警斷線，繼續原本的作業外，我剛剛有在你別的對話說我討厭英文直譯過來的文案 像是新錢 ep66的稿子優化一下

本票只處理規範與程式，EP66 改稿由另一真 Claude Cloud 票負責。沒有讀過使用者所稱「別的對話」，不得假裝讀過或補造其內容。

## Exact ownership（只准這 7 檔 source/test 及本資料夾指定 evidence）

1. `podcast/voice-profile-奎叔.md`：僅 §8.5 追加本次台灣自然用語要求。
2. `podcast/decisions/owner-rulings.jsonl`：確認沒有 R072 後 append 一行 R072；前綴 bytes 全部保留。若 R072 已存在就具名 conflict，不重號、刪行、改舊裁示或自行挑別號。
3. `podcast/tools/lib/public-style-rules.mjs`：新增共用的明確金融語境「新錢／一筆新的錢」機械檢查。
4. `podcast/tools/lib/cowork-style.mjs`：script、metadata 接共用檢查。
5. `podcast/tools/lint-deliverable.mjs`：podcast/card/report 公開文案接同一 helper。caption 由既有公開交付 linter 入口檢查，不另造 profile 或平台。
6. `podcast/tools/cowork-style.test.mjs`。
7. `podcast/tools/lint-deliverable.test.mjs`。

先按 preparation.json 的 7 before pins 驗當前 regular file bytes/SHA 與 Git base blobs。任何不符停止，不 reset、不強套。只追加新 evidence 到本資料夾 `implementation/`，總 evidence ≤1MiB（含 stdout、stderr、exit、argv、report、JSON；不加入依賴、巨大 transcript 或重複全 repo diff）。不要新增別處 evidence/source 檔。

## 行為與文字標準

使用者討厭把英文概念直譯成不自然中文；本次點名「新錢」。所有新公開口播、標題敘述、圖卡、caption、短影音及公開報告優先用台灣自然講法。金融語境按意思說「可投入的資金」「還沒投入的資金」「另外準備投入的資金」等，實際句子由主筆依語境重寫，程式只定位、不自動替換。**不可機械改成「法人新流入」「新增買盤」「新鈔」而補造資金來源或因果。** 語意變體由整稿互審；本票不把 linter PASS 當自然度驗收。

只為高信心金融用法加新 helper／error rule；保留日常「新錢包」「過年換新錢」「新錢幣」正常含義，也不把所有「新／錢」或一般新增資金一概禁用。不僅搜尋裸新錢：使用者實際點名型態也包含「一筆新的錢」。helper 的金融上下文必有明確理由與有界判定，不跨無關句子泛化。HTML 換色 inline tag 不得把金融片語拆開躲過；沿既有 publicStyleText 遮罩維持原行號、內部註解及成對 lint-ignore 不誤判。

- R072 schema 沿 owner-ruling/1：date2026-10-23、owner_words_verbatim true、owner_words 必須逐字等於完整 U29，source/evidence 只說本對話本人直接指示、不假裝看過其他對話；scope 公開文案與後續受控修訂，status current、recorded_by codex。operationalized 區分已授權規範變更與程式只檢查高信心型態。
- **完整保留 R069 的 money-cost regex 及目前行為**，不把公債殖利率上升自動改成央行升息。既有 findMoneyCostCalque 的 bytes/語意不得改動；新增另一共用 helper 與相應 rule。
- 現行維護責任依 R045／R049；R036 是被取代的歷史。R070/R071 是 Codex 引用更正，不是本人新裁示。不回寫任何舊行。
- 不修改 voice-lexicon／pre-write review、任何來源資料、已錄／已發布集、當集已凍結方法快照，不重綁 SHA，不自動換字。EP65 保護、方法凍結與既有 R069 範圍不變。

## 正反測與一次驗證

先實作必要有意義的測試，再用唯一一次 owned test command 記實際 argv/stdout/stderr/exit：

```sh
node --test podcast/tools/cowork-style.test.mjs podcast/tools/lint-deliverable.test.mjs
```

至少覆蓋以下金融 positive（兩個 cowork profile；交付 podcast/card/report，caption 可用 card/report 入口 fixture）：

- 「手上有一筆新錢，現在要買哪一檔股票？」
- 「如果你有一筆新的錢，要投入股票還是先留現金？」
- 「新錢先別急著進場。」
- 同行 HTML：`<h2>有一筆新<span class="o">錢</span>，要買哪檔股票？</h2>`，以及「一筆新的<span>錢</span>，先留現金」。
- 檔名／行號／error rule 真正指出金融直譯，不靠其他 linter 錯誤讓測試紅。

至少覆蓋 true-negative：

- 「過年換新錢發紅包。」「我買了新錢包。」「這是新錢幣的圖案。」
- 「買了新錢包，再看股票。」「過年換新錢，剩下的拿去投資股票。」保留日常物件含義，不能單憑同句出現股票誤報。
- 「有可投入的資金，先比較股票與現金。」「目前還沒投入的資金先留著。」
- HTML comment、完整 lint-ignore 內含金融直譯要忽略；同一行 mask 之外的金融直譯仍須被攔。邊界不成對仍沿既有 fail-closed。
- 現有 R069 正負例全部保留：錢變貴／資金變貴／HTML split 仍被攔，具體公債殖利率、借款利息、融資成本與股票變貴仍放行。

只跑上述 owned suites（不 full CI、不安裝、不跑 VM／FinMind／真行情／模型／外部網路，不變更 workspace、package、workflow）。若真測有失敗，保留完整原失敗收據；本票可在同次實作內修自己錯誤，完成後如需重跑須明說原因與保留每次原件，不假填 exit0。

## Done、reject 與 rollback

Done=7 owned source/test 變更完整回收、有限 evidence 內可核 before/after pins、R072 append-only／原話完整、指定正反測與原 R069 regression 通過。這僅 APPLIED_NOT_ACCEPTED；controller 另走 1 次 Pi 獨立反證，最多 1 次同點修正。不能自行宣稱整個 C10／系統／EP66 recording-ready 或正式部署完成，不能新增 integration3。

Reject=base／before pin 不符、越界、日常 false-positive、自動替換語意、舊原件改動、缺真 stdout/exit、證據超限或偽造 native 結果。Rollback=controller 僅退回本票 7 檔的被核 before bytes（須核無他人漂移），原 RED／Cloud 原件全部保留；worker 不在本地做 Git rollback。

最後在 implementation/report.md、result.json 寫具體 matcher 規則／高信心邊界、每測 argv/exit/ counts、7 after pins、原 ruling prefix SHA、未測 gap。不要寫泛泛計畫，請真正完成以上窄票。
