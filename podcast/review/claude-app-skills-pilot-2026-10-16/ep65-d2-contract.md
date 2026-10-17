# D2 控制面修正契約（D實作完成，驗證依report）

只擁有 canonical `podcast/tools/ep65-flow.mjs`、`.test.mjs`、`ep65-flow-integration.test.py`、`ep65-flow-README.md`，及本線報告/收據；保留其他施工者修改，不commit、不copy整合樹。

已讀B2初版契約；最終依A2 transport契約對齊256 sources／16MiB單檔／128MiB sources／4MiB manifest／1MiB metadata index與每chunk JSON。B2須驗全部chunk/final鏈。D只以原manifest SHA呼叫同repo `ep65-package-proof.py --root RUN --expected-sha SHA`，`spawnSync`明設shell:false、timeout、maxBuffer；不自行複製proof邏輯、不執行exporter。helper缺席時明報503 `PACKAGE_PROOF_HELPER_MISSING`；legacy manifest不再作初始化捷徑。成功receipt須留原包SHA及native/template/exporter/proof-helper等exact SHA，scope為operator-pinned receipt integrity，不冒稱遠端簽章或live EP65資料。

sandbox與工具支援樹另設有界digest上限，納入所有既有原件且先stat檢查單檔/總量/檔數/深度，避免讀完才超限。sandbox需容納128MiB package與額外gate支持檔；不影響checker、nonce、修訂次數、binding或formal root gate。

Notion最小修正只改候選頁title成`候選稿B｜EP65 r0 草稿｜…`，正式仍維持原`EP.65`；保留既有真writer搜尋、本人既有頁保護與正式root gate。兩步回歸用同mock workspace先真D候選sync，再直接真syncRecordingNotion驗正式搜尋，不偽造D selected gate PASS。

已接B2 compact CLI stdout，D不讀取payload stdout；60秒timeout／1MiB maxBuffer。init/config、gate與Notion receipt保存原manifest、helper、template、native、transport、source-manifest、exporter exact SHA。load要求既有config的proof pin；不偷偷重設舊flow。template/helper/sidecar變更導致pin漂移，拒絕沿用當版gate。

實際D sandbox512MiB／checker128MiB，兩者單檔16MiB／4096檔／8192entries／depth32。共用proof控制source256檔/128MiB；D不另複製CORE/方法/transport驗證。A2最新版384KiB/data_hex每segment256chars由共用helper驗，D只消費原run與原SHA。

本線測試依賴B2 `ep65-package-proof.test.py:build_run/seal_run`完整synthetic factory；正式程式只依賴helper不依賴test。真EP63 digest opt-in `EP65_FLOW_REAL_EP63_ROOT=/absolute/podcast`；CI未指定時明列skip，不能當真EP63已驗。
