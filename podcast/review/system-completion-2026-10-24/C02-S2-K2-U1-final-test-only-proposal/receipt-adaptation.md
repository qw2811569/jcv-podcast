# Root 已同意的 U1 receipt 包裝適配（metadata only）

來源原件 `podcast/review/system-completion-2026-10-24/C02-S2-K2-U2-F-readiness/shared-receipt-schema.json`：26310B／SHA256 `30f2213f0d17472b9385d4885aab4580cf6d877f278458ea51e2fd452f35f7ed`，已存在 same8f2 seed，原檔不改。

依 Root 本輪明示裁定，本票只適配下列封閉 owner/count 包裝：`properties.owner.enum=["U1"]`、`properties.expected_count.enum=[16]`；原 owner/count conditional 換成本 U1 branch，expected_count=16、cases.maxItems=16。`schema` 仍是原 `k2-uf-shared-case-receipts/v1`。全部 case/error/location/ref/before/after/runtime/clock/invocation/delta 結構及 closed 語意維持原件；原結構容許空值只供未完成記錄，不能冒 PASS。

`cases` 只收原 case-map 的16 IDs。observed_case_count/missing_IDs/status按真執行，FAIL先保存 actual，再讓原assert失敗；不能為湊16造未執行before、timing、cause或PASS。

兩個原 smoke 與舊同步 request+B cutoff 的 `SYNC_TIME`，另交 `legacy-receipts.json`，標 legacy_name／真 source/raw/API receipts，不加入 finiteID census，不把 expected_count 改19。SYNC_TIME 必在原 U1 parent 內，不改 O16-N6 的 B-only LINKAGE_INVALID。三個 legacy 的實際 call/error/before/after 同樣保原義務；不是新增共享 recorder/export/framework。
