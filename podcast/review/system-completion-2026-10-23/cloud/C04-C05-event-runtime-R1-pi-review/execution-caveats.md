# 執行與證據界線

- suite 只跑一次；driver 初次 raw 為 `drivers.*`，B7 的兩次合法 fixture setup 失敗保存在該 raw 與 `fixture-retry.*`，最終 setup 為 `fixture-retry2.*`。第一次只同步 preclose SHA 與既有 postclose 的 `conference_delta.mainline_relevance.source` receipt；第二次只補 documents fixture 的 `retrieved_at`、`retro_collected`。未改候選、測試、依賴或產品 assertion。`--fixture-retry` 僅選該一例，不重跑其他 PASS/FAIL。
- `B3-normal-materials-market-branch` 確實呼叫 true materials，但原 market collector 的 physical-root guard 在 own fixture root 拒絕：`RESEARCH_COLLECT_ROOT_MISMATCH`。這是正常分支未驗完整的 boundary，不算 R1 回歸，不裝成功。後續 `market.*` 使用 true offline market builder、exact materials date expression、true projector 做同點分層證明；未 hook collector 或改 import/path guard。
- `market.*` exit 0 只代表蒐證完成；其中 `pass:false` 與缺 target 資料時的三日期差異是紅燈，不以 exit 0 掩蓋。
- 永久 evidence 僅寫本 output directory。前段 suite/native fixture constructors 及 own primary drivers 使用 OS `/tmp` 的逐例 exclusive temporary roots，未預先設定 output/tmp；這不符合若要求所有暫存也必須在 output/tmp 的嚴格位置限制。自己的 driver `finally`／原 fixture `t.after` 負責清理，沒有操作非本次的 tmp；raw 中可見的 own paths 清理觀察見 `temporary-path-observation.json`，不冒稱有完整 OS temp inventory。後續 coverage driver 已限定本 output/tmp。不得為改寫這段歷史而重跑 suite。
- 初次 metadata parser 用未錨定的 `diff --git` split，誤將 artifact 中的嵌入 diff 當頂層 block，read-only parse 失敗。改用行首錨定，只重讀 metadata，未重跑 suite 或產品 cases；最後 native inventory 是 45 paths，old/new blobs 全核對。
- 原 first-review helper 僅沿用 reviewer 的 fixture/driver prefix，改指 R1 source；不是採用被拒的 C06 source/helper。實際 source 均直接讀本 R1 candidate，不用過期 Graph absence。
