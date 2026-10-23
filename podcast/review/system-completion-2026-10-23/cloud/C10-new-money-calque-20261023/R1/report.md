# C10 new-money calque · R1 結果

**狀態：SOURCE_CANDIDATE_NOT_ACCEPTED。** 這是同一點 R1 候選，不是接受或第二次獨立 review；root 尚須回同一 Pi thread `68f88c43-2582-4641-9531-f960715c7998` 複驗。

## 起工與範圍

- HEAD 精確為 `20847e42c38bbfa453592764afdbdecfc3f411f5`；preseed 七檔全符 before pins。
- `seed-code-only.patch` 先 `git apply --check`、再且僅一次 `git apply`，兩者 exit 0；postseed 七檔全符 initial-after pins。
- R1 後相對 postseed 只有 matcher 與兩份 owned tests 三檔變動；其餘四檔維持 initial-after bytes。R069 helper SHA256 仍為 `7740350fff7f765786e1b31207f46052e4c0881e05355b8720543d1636d1bca1`。
- Matcher 以同一有界句段的配置詞判定，排除換鈔、紅包、禮盒、便當等明確日常用途；沒有整行遮罩或整行豁免。

## 5 RED 與 28-context 回歸

五案 `ep66-retain`、`red-envelope-quantity`、`red-envelope-quantity-de`、`gift-which`、`consumer-which` 均符合原 expected。固定原 28 contexts 的 helper、script、metadata 與 112 次真 CLI（podcast/card/caption 沿 card/report）全部符合 expected；`consumer-which` 明確驗證沒有 `[新錢直譯]`，即使既有 `[舊比喻] 便當` 令 CLI exit 1。完整 argv/stdout/stderr/exit 在 `r1-context-results.json`。

## Owned suites

唯一一次 argv：`node --test podcast/tools/cowork-style.test.mjs podcast/tools/lint-deliverable.test.mjs`。實際 81 tests：80 pass、1 fail、exit 1。失敗原因是新增 `consumer-which` 初始測試錯把整體 CLI exit 0 當預期；輸出其實正確沒有新錢規則，僅有既有便當規則。測試已改成逐規則斷言，但遵守 G1 只跑一次，沒有重跑或假填 PASS；原失敗 stdout/stderr/exit 完整保留。

## 保全、證據與剩餘 gap

原 Cloud/Pi/recovery 證據未改。新增 R1 證據共 130649 bytes（上限 1 MiB；本數值生成時包含本報告與 result 的前一穩定迭代，最終精確值亦寫入 result）。另完整保留 probe 第一次因證據腳本相對 import 路徑錯誤而 exit 1 的收據；修正證據腳本後 28/28 通過。

剩餘 gap：owned suite 的唯一一次正式執行仍是 80/81，因此本輪只能交付 `SOURCE_CANDIDATE_NOT_ACCEPTED`；root 必須用同一 Pi thread 做唯一同點複驗，不自行宣告接受。
