# EP65 A 線資料包入口

目前 `WAITING_SOURCE / frozen:false`。正式原件缺席，沒有可交 Claude app 的 EP65 frozen 包。`ep65-data/inventory-20261018/episode-registry.json` 只是原始狀態證據，不能拿來試寫成當集資料。

到 2026-10-21(Wed)，既有正式流程已合法登錄並產出 EP65 research/writing brief、source-freeze、方法快照與研究包後，由主責在開發 P3 執行：

```bash
PYTHONDONTWRITEBYTECODE=1 python3 podcast/review/claude-app-skills-pilot-2026-10-16/ep65-data-operator.py
```

operator 先讀並check目前共用profile、核本機metadata，將本次revision/SHA封入唯讀source；沿既有正式切換 `remote-bridge-exec.mjs` 驗既有endpoint，正式先核metadata/repo/check exact pins再讀限定檔案。不同步profile、不開機、不部署、不產資料、不叫模型。profile若在途中變動會停止，本次raw收據保留；重讀目前AI_CONTEXT/check後再跑。

每次另建 `ep65-data/run-<UTC>-<nonce>/`；`native.json`、`native-transport.json`、`export-source.py`、`source-manifest.json` 保留原件及傳輸證據。失敗先看transport外部exit，不把operator程序exit0當遠端成功。

只有 `manifest.json` 同時為 `frozen:true`、`status:FROZEN_EXACT_EXPORT`，且兩份現有canonical brief checker實跑exit0，才有 `sources/`。它保留required及明示consumable:true的optional逐檔原bytes；方法檔沿既有snapshot。逐檔SHA/bytes、原source_path、原件可辨來源日期與取得時間及本次obtained_at都在manifest；原件未記時間則留空，不把mtime/本次取包時間冒充來源日期。匯出後再逐檔重讀比對，拒絕混版。

這只證明凍結與傳輸完整，沒有另替市場數字雙證或內容簽核。full frozen真正式成功路徑尚未到日驗收；現在只有本機合成測試及正式缺件拒絕路徑的native驗證。

Drive：本session沒有既有Drive callable連線；OWNER-DECISIONS要求本人首次接上私人固定資料夾。沒有上傳，也沒有拿本機manifest宣稱Drive可讀。接通後仍須沿既有連線核對固定資料夾與上傳讀回bytes；本工具不搬憑證、不實作另一個Drive通道。
