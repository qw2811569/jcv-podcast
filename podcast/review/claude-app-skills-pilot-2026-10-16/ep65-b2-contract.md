# B2 最終共用 proof／importer 契約

B2只擁有`podcast/tools/ep65-app-intake.py/.test.py`、新增`ep65-package-proof.py/.test.py`、app-trial-ep65 Skill ZIP/source/先讀我、本contract/report及驗證收據。未改D檔、未commit／copy整合樹、未修改canonical規範或正式／Drive／Notion。

## B／D共用入口

```bash
python3 /absolute/podcast/tools/ep65-package-proof.py --root RUN_DIR --expected-sha ORIGINAL_MANIFEST_SHA
```

stdout一份compact JSON；exit0成功、exit2拒絕且安全錯碼。CLI不帶manifest或payload，符合D的1MiB maxBuffer；成功包含`manifest_sha256/native_sha256/template_sha256/exporter_sha256/transport_sha256/source_manifest_sha256/helper_sha256/index_sha256/chunk_count/source_count/source_bytes`。Python `verify_frozen_run(root, expected_sha)`另回`manifest`原object與`method_inputs`；B從同檔import，不複製proof。原manifest bytes SHA不normalize，不execute exporter、不連網。

驗證同run的`native.json/native-transport.json/source-manifest.json/export-source.py`與全部`chunks/`／`final-*`。template固定由helper所在同repo `podcast/review/claude-app-skills-pilot-2026-10-16/ep65-data-export.py`讀取，只允許`STATE_SHA`／`EXPECTED_REVISION`兩處替換。所有native/source/transport/proof SHA、bytes、exit0、closedObserved、identity/shared/repo/currenttemplate須一致。native去掉files[].data後與manifest原doc完全一致，額外欄位僅native_transport/exporter_sha256/delivery_boundary；sources全檔清單與manifest完全相符。

已對齊A2最終`ep65-bounded-chunks/v1`：native是無data的index；deterministic 384KiB raw chunks，piece `data_hex` lowercase陣列，每segment<=256chars、每piece<=3072segments。index SHA依A2 canonical metadata（僅移除data/obtained_at）；每request exact等於`EP65_EXPORT_REQUEST=<Python repr>\n`＋pin後exporter，不execute該request。chunks/final entry固定`request_path,request_sha256,native_path,native_sha256,native_bytes,transport_path,transport_sha256`，路徑固定`chunks/0000-request.py/.json/-transport.json`及`final-request.py/final.json/final-transport.json`。逐piece驗來源切片與hash；final須exact SOURCE_RECHECKED。同run可留operator logs，logs不當proof。

CORE六檔必須齊全：registry、research/writing brief、source-freeze、method manifest、staged/research-pack.md。五JSON嚴格parse、拒重複key/nonfinite；研究包非空UTF8。驗registry active／EP65週三日期狀態，兩brief phase/date/wed、freeze/method brief SHA、snapshot bytes/SHA/source_path，所有required與consumable optional／freeze refs逐來源連動；writing須真綁staged research pack。缺sidecars、缺CORE、零假template或legacy custom schema一律拒。scope是operator SHA receipt鏈完整性，不冒稱遠端密碼學簽章或EP65內容ACCEPT。

共同限額：256sources／單檔16MiB／sources總128MiB／manifest4MiB／native index與每chunk JSON各1MiB／request、transport、proof各1MiB／最多512chunks；先stat及累加上限再讀，來源tree另限深度與entry數。最後重讀source／proof／chunk／template防混版；chunk只保留hash/bytes作終讀pin。

## Skill／收件

Skill `0.3.0-ep65` ZIP SHA：`25a991e1b2f0d5be23309aa28f50071c11065a95d3cc9f32fcd7cb3129d9cecd`。真schema為`ep65-frozen-export/v1`／FROZEN_EXACT_EXPORT／frozen true／air_date `2026-10-21(Wed)`。13members／11references逐檔readback；PR9同集論點重複3,379bytes exact SHA `7db05e1578e2f18bfd848045701683f6afc62ccf2573f16896598a5022bccd3b`保留一次。

source-manifest `reference_method_map[{source_path,reference_path}]`與11reference的source_repo_path一致、不得重複。收件程式只對package method snapshots與該map實際重疊部分比較reference實際bytes/SHA；其他合法method集合可不同，不猜白名單。重疊不同即`SKILL_METHOD_DRIFT`，由主責處理版本，app不得挑寬鬆版。

收件用既有`tools/lib/recording-draft-segments.mjs`＋`tools/episode-types.json`週三真validator，接受`# EP.65｜`及同層`## 第一段｜大盤週報`、`## 第二段｜追蹤清單`、`## 第三段｜持倉動作`。空標題、fence/comment假heading、錯序不能靠regex過關。`prepare/receive`可明設`--validator-root /absolute/podcast-root`；預設本工具所在repo，缺模組即SCRIPT_VALIDATOR_UNAVAILABLE，不自動跨checkout。本canonical缺既有segment模組，本線測試明指既有ep65-flow/podcast唯讀root；主責整合需保留該既有validator及parser/selector相依。B只驗結構與完整性，D仍跑完整共同gate。

fixture factory：`ep65-package-proof.test.py:build_run(root, methods=None, extra=None)`／`seal_run`，完整合成index/chunks/final鏈。factory會清掉傳入synthetic root/sources，絕不可傳實際run。先cache來源bytes後slice；全標SYNTHETIC，不當live。D可import供正向fixture，不保留legacy捷徑。
