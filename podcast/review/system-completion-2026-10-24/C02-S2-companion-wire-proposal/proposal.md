# Companion wire 單一提案

`PROPOSED_NOT_SOURCE_NOT_DISPATCHED`

六欄補contract為closed7；未實作。

| 既有欄位／義務 | 本提案 |
|---|---|
| artifact_ref、binding_ref | 都是完整 closed {path,bytes,sha256} |
| episode、date、purpose、generations | E=epN；date=B.selection_date；purpose=B.purpose；generations closed {view_generation:handle.view_generation} |
| issuance-v4 calendar_source三欄 | profile、binding_ref、view_generation 保原；不以companion替代 |
| legacy closed payload | 原bytes/schema不塞新欄 |
| paired／finalfresh | 以下固定suffix、raw pins與promotion責任 |
| CLI context E | 沿既定 --calendar-source-episode；scheduled原選集及P1 launcher保原 |

格式佔位例（非可派值）：
```json
{
  "contract": "calendar-source-companion/v1",
  "artifact_ref": {"path":"epN/payload.draft.json","bytes":123,"sha256":"<64hex>"},
  "binding_ref": {"path":"<B-relative-path>","bytes":456,"sha256":"<64hex>"},
  "episode":"epN",
  "date":"<B.selection_date>",
  "purpose":"<B.purpose>",
  "generations":{"view_generation":"<handle.view_generation>"}
}
```

root＝physical repo/podcast；sidecar＝ actualPayloadPath+'.calendar-source.json'；artifact_ref.path是該實際payload相對root的path，bytes/hash核原始bytes；binding_ref核B原始bytes。B驗既有已知profile，不新增owner簽章、lease或第二brand。companion只運輸/配對，不授權；每process仍取得真K私有handle、samefullsourcefresh及purpose gate。

draft用draft實際path。promote先在leaf外固定draft+sidecar兩份raw pins，checker核同pair，等待留leaf外。最後fresh leaf重讀原exactpair、B及全source refs才同步rename。final sidecar僅artifact_ref.path改canonical；payload bytes/hash與其餘來源欄不變。各固定witness target、scan JSON/MD各有自己sidecar，不共用latest/run/alert一份。

新branch／bound target遇partial pair、缺companion、錯payload path/ref、B/G/E/date/purpose均fail closed，不降legacy。crash partial沿既有transaction/own locks恢復；來源invalid後不得rollback canonical洗回，不另建框架。

| 有限驗證例（未執行） | 預期 |
|---|---|
| 正常pair | exact payload/B triples及E/date/purpose/G核過才供consumer |
| draft→final | exact checked pair＋lastfresh；僅artifact_ref.path變更 |
| missing／foreign payload／sidecar drift | 拒絕；下一protected effect 0 |
| 錯B/G/E/date/purpose | 拒絕；不得補值或legacy fallback |
| crash partial | 不接受半對；只走原transaction/own-lock恢復 |
| readonly checker成功／失敗 | zero-write；不發布、不promotion |

出處：`../C02-S2-work-order/forward-contract-design-v2.md:29`；`../C02-S2-root-dispatch/controller/continuation-boundary.md:65–69,75–76,102`；`../C02-S2-pi-design-v2/report.md:125`；CLI沿`../C02-S2-S-cli-transport-proposal/root-choice-clarification.md`。

所讀義務未見衝突；contract/suffix待root/原05a封口。僅文件；0source/tests/refs/派工，不改K2／金融／43rows。

