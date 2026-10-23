# C10/U29 唯一 R1 同點複驗：ACCEPT_NARROW

僅接受本票七檔目前 exact pins 的窄範圍修正；不是新 review、I3、全系統、正式、已錄製或 Skill installed 驗收。後續修正預算 **0**。

## G1：同一組原件重驗一次

- 原 `pi-review/cases.json` 28 個 id／完整句子／expected 未變，並與原 `g1-table.json` 逐欄核對。原 probe byte-exact 複製，真實 import 當前 helper、script／metadata consumer。
- **28/28 符合預期；112 筆真 CLI**（podcast/card/report，caption 沿 card 入口）完成。原 5 RED 全閉合，原 23 符合項無退化。
- `ep66-retain`：「先對上禮拜。新錢這邊，上禮拜的方向是先保留現金。」現已攔；`ep66-ranking`：「那下禮拜，如果只有一筆新的錢，我的排序是這樣。」仍攔。
- `red-envelope-quantity`、`red-envelope-quantity-de` 的換鈔包紅包，以及 `gift-which` 的買禮盒，均不再誤報新規則。
- `consumer-which`「新錢拿來買哪個便當？」新規則不報；CLI 仍因既有 `[舊比喻] 便當` exit1，這不是新規則誤報，也不聲稱整份 CLI 放行。
- 原 R069 正反例、fixture line2／error／檔名、HTML span split、註解與 lint-ignore 遮罩及未成對 fail-closed 均保留。明細 `pi-r1-review/g1-table.json`；每次 argv/stdout/stderr/exit 齊備。
- **目前兩份 owned suites 僅一次執行：81 tests、81 pass、0 fail、0 skipped、0 cancelled、exit0**。原始 `g1-owned-tests.*` 保留，沒有修或重跑。

收據解析註記：driver 僅認 TAP `# tests`，本機 Node24 實際輸出 `ℹ tests`，故 `pi-r1-review/result.json` 曾因 counts 空值而暫判 REJECT；這是解析缺口，不是測試 RED。該檔與 driver 原樣保留；只從同一份已存 stdout 解析出上述 81/81，補入 `owned-tests-readback.json` 與最終 `pi-r1-review.json`，沒有再次執行或更改 expected。

## G2：完整性一次核對

七檔前後 bytes/SHA 均等於本次指定 pins。R069 `findMoneyCostCalque`、`publicStyleText`、`hasForbiddenDash` 對初版 native bytes 全同；另外四份 nonfix source 全同初版。原 rulings 前綴 58,598 bytes／SHA `6fa389932d1f580c59d16cb07f09cc81f407c500844652c113de85402b4461c8` 保留，R072 單行追加、U29 exact quote 及整份 rulings 未變；voice 亦未再改動。原六 evidence、初版 Pi manifest／報告與本票所有既有原件前後 hash 全同。詳 `before.json`、`g2-integrity.json`。

## 證據層次與剩餘風險

1. **Source**：本次只讀七份 exact candidate，未以票外 C14／EP66 正常工作判污染；未操作 Git，當前 HEAD 僅沿用 owner 提供的 `92401742b1d5d83d8e74c8238ddb2988935ffa56`，不冒稱本次驗 HEAD。
2. **Native**：R1 task `task_e_6adb185c92348323aff3b3045213433c`、exact base `20847e42c38bbfa453592764afdbdecfc3f411f5`；diff 215,496 bytes／SHA `a10e1676d0c6ce86476042ae5f1b055a943f7445182a72fc4492c3bf5c907c22` 已獨立核 hash；source 回收 mapping 沿 root 原件，未重新套 diff。
3. **Cloud 歷史**：R1 原 suite **80 pass／1 fail、exit1** 及 probe 初次 import FAIL 保留；owner 改 assertion 後未重跑的歷史不改寫。初版 81/81 也仍只是當時 Cloud 原件。
4. **本次獨立**：真 helper／consumer／112 CLI 與目前兩套測試結果如上，和 Cloud readback 分開。沒有 core mock、網路、安裝、模型、VM、FinMind、全 CI 或 product 寫入；suite 暫存 I/O 指向新 `pi-r1-review/suite-tmp/`。
5. 初版六 native evidence 曾寫 root `implementation/` 的 layout 違約仍成立；只承認 root 授權 byte-exact relocation 至 recovery-evidence，不改稱完全合規。

matcher 仍是有界字串啟發式（同句、附近金融詞與特定日常用途排除），不保證任意語意變體、長距離、跨行或複合語境；自然度仍需整稿互審。本次不擴測、不再修、不改 EP66／歷史裁示／方法快照／Skill。

thread：使用者指定 `68f88c43-2582-4641-9531-f960715c7998`；工具未提供可獨立讀取的 threadId，未猜測。
