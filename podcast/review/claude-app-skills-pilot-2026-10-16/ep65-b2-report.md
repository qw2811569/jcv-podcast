# EP65 B2 交付

2026-10-18(Sun) 02:11:12 +0800。結果：B2離線修正完成，43 tests GREEN；交主責／D2整合與跨模型複審。真EP65仍WAITING_SOURCE，沒有app真回稿或可錄結論。

- 共用`verify_frozen_run(root, expected_sha)`／CLI已驗CORE六檔、native/index/chunks/final、A當版template僅兩pin替換、逐source bytes/SHA與來源連動；legacy custom schema不再繞native。helper不execute exporter／不連網。
- 最終容量與A2/D2一致：256files、16MiB單檔、128MiB source、4MiB manifest、1MiB index/chunk、384KiB raw chunk、data_hex每segment256chars／piece最多3072segments、最多512chunks。有界讀取及終讀漂移拒絕。
- Skill已改真A schema與週三三段，升0.3.0-ep65；收件用既有recording-draft-segments＋episode-types真validator。明列11reference method map，只比較實際重疊snapshot與reference payload SHA；新增合法method不因不在名單被擋，重疊不同即拒。
- ZIP新pin `25a991e1b2f0d5be23309aa28f50071c11065a95d3cc9f32fcd7cb3129d9cecd`。13members逐檔等於source；11refs manifest驗證PASS。PR9原節3,379bytes／SHA `7db05e1578e2f18bfd848045701683f6afc62ccf2573f16896598a5022bccd3b` exact且只一份，其他references bytes未改。

## 紅綠與證據

1. `ep65-b2-proof-red.log`：新增proof入口未存在時真RED；`ep65-b2-chunk256-red.log`：A最後wire改短hex segment後，舊segment數上限真拋CHUNK_PAYLOAD_INVALID，修正後綠。施工期間真template drift失敗log保留，不用失敗版報綠。
2. `ep65-b2-proof-green-delivery.log`：16 tests OK，含缺sidecars／CORE、非JSON core、全重簽仍錯source linkage／零假template、native/manifest/chunks/final漂移、legacy拒絕，以及143files、>73MB、5MiB .json、>128KiB manifest完整合成run。另用真A collect_run／transport_response／wire_json經fake invoke組包再交helper，證明wire相容；不是live。
3. `ep65-b2-intake-green-delivery.log`：27 tests OK；慣用heading可收、舊Skill空heading／fence／錯序拒絕、不同method集合可收及重疊漂移拒、原文保全／一次修訂／併發重送等回歸。
4. `ep65-b2-cli-smoke.json`：真交付ZIP＋11同版methods＋1合法未重疊method，proof／prepare／receive三真CLI exit0，三原件exact，RECEIVED_UNREVIEWED／recording_ready=false；完整native鏈為synthetic，非app或live證明。
5. `ep65-b2-skill-readback.json`／`ep65-b2-skill-exact-readback.json`：ZIP pin／CRC／13members／11refs及PR9 exact readback。`ep65-b2-real-ep63-segments.json`：真EP63 staged稿唯讀10554bytes，真validator errors=[]，前後SHA相同；僅結構歷史樣本。
6. `ep65-b2-real-waiting-source.stderr`：既有A真缺件run本機verify-package exit2 PACKAGE_NOT_FROZEN；未造未來來源。

## D2接入與檔案

用法／限額／sidecar keys／test factory與validator相依已交`ep65-b2-contract.md`；CLI stdout compact不帶manifest，適用D maxBuffer1MiB。Python回原manifest object，原bytes SHA不normalize。D正在用同helper跑接線，本線未改D ownership檔。

| 檔案 | SHA256 |
|---|---|
| `podcast/tools/ep65-app-intake.py` | `5327149d02582bcf42ecc072122ecb203b3d4d2e41249de8f85b8da9b4d5725c` |
| `podcast/tools/ep65-app-intake.test.py` | `2576237df11a459874abb7793e964593f177d2477ba94cb9351fd196652403cc` |
| `podcast/tools/ep65-package-proof.py` | `5331f966edeea9ab8e0d8a50495c0280dc88c328bdafa1ae033a45ac5f3f9944` |
| `podcast/tools/ep65-package-proof.test.py` | `6c62faddb081e608ba0018d6c8541756aaa8854277c400beaf8e419abf74198d` |

額外交件為`app-trial-ep65/`內ZIP、Skill source/references/source-manifest與先讀我；保留原11references內容，改SKILL及map/version。canonical本地缺既有segment模組，所以本線測試明設既有ep65-flow/podcast為唯讀validator-root；產品預設同repo缺檔會拒，沒有自動讀外部tree。完整共同gate／跨模型ACCEPT／CI由主責接續。

本線未commit、未copy整合樹、未改canonical規範／EP64原件，未操作正式／Drive／Notion／部署。環境開工shared68 PASS、host與metadata核對為P3開發jcv-code-dev；未把fixture／來源宣告當live內容驗收。
