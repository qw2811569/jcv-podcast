# EP60 正／負驗證計畫

本輪已實跑：原件 SHA／週行缺漏／scan skipped 標記／失敗 receipt 綁相同 scan SHA（非成功 upsert 證據）／72 raw 路徑不可讀。`audit.py` 用固定 Git base 讀 bytes，未市場抓取，未寫產品；source-audit.json 是本輪輸出。

負件命令：`git apply --check podcast/review/ep60-history-continuity-2026-10-31/ep60-history-restore.patch` 應 exit128/no valid patches，因刻意 withheld，不能把它稱為格式通過或可套用修復。原 `node --test podcast/tools/lib/biaotai-scanner-history.test.mjs` 本票未執行：該 test 只驗 EP62 readonly，且舊 suite 有負件；不代 EP60 匯入成功。

資料齊後才可執行的驗收（目前 NOT_EXECUTED，無正式恢復成功）：

| 行為 | 正例 | 負例／期望 |
|---|---|---|
| raw provenance | 原 scanner＋argv＋history input＋72 raw/policy/calendar refs exact，離線 replay 產原 row SHA | 任一 source bytes/SHA/version/date 漂移，exit非0、0寫入 |
| 唯一 identity | 原 EP60／原 2026-09-28(Mon)–2026-10-02(Fri) 只加入一次 | 同episode異週界、同週界異episode、多重row拒收 |
| 不變量 | called_in／其他週 objects／所有公開 roster／原 issue time exact | 任一變動拒收，不能以新選股結果換原週行 |
| replay | 第一次候選 diff 只新增一筆原 row；第二次 noop | 同identity異bytes拒收 |
| CAS | 目標正式 history bytes 與 owner提供SHA exact後才受控安裝 | 讀查後任何 target drift拒收，禁止覆蓋 |
| 真實時間 | recovery receipt 記現在，原 generated_at 保留且證據綁定 | 晚到原料／確認時間倒填拒收 |

未來預定命令（具名檔尚未實作，NOT_EXECUTED）：`node --test podcast/tools/restore-ep60-history.test.mjs`；測試須真暫存檔＋原 bytes，僅 mock clock，不 mock自有 importer。不能以 missing module 當 RED。實作正常 importer 之前先交 owner packet 和 exact proposed patch；禁止重抓行情、重選母體或改 scan/calls。

現有 `source-audit.json` 列出的 release SHA 僅供比較，不是正式 install CAS。正式目標只有 owner receipt summary，缺 bytes 即 HELD。與 EP62 readonly test 或固定 backtest 綠燈分開驗收。
