# EP65 B3 交付

B3 **LOCAL_IMPLEMENTED_REVIEW_REQUIRED**，已交實際可執行的固定Drive配置／prepare／upload CLI；本機27/27 tests GREEN、exit0、0skip。尚無真EP65凍結包／登入Drive／本人目的地與候選DB，沒有真上傳、Notion、app匯入或可錄結論。交件時間 2026-10-18(Sun) 09:48:55 +0800。

- 新程式僅 `podcast/tools/ep65-distribution.py` 與 `.test.py`；沿原B2同repo `verify_frozen_run`，不改proof/importer/D，不重寫manifest。configure存非秘密owner folder URL/ID與既有rclone位置；prepare零網路驗CORE/native/chunks/final/source並產exact deterministic ZIP＋plan；upload唯一路徑是既有rclone `copyto --immutable --checksum`，固定Drive root folder ID，不接任意目的地或正式flag。
- SHA完整性包含原manifest、逐payload、sidecars、helper/template與code/config/plan/ZIP pins；upload先解包重驗，遠端完整下載SHA＋file ID讀回，成功前再重核整包與pins。已存在同檔只讀驗後NOOP；不同大小、同大小不同SHA、重複同名都拒覆寫。copy失敗／斷線且可能已寫時回uploaded:null＋remote_write_may_have_occurred:true，不假稱遠端無檔；無成功receipt。重試完整查驗，零模型呼叫。directory fd flock只序列本機同prepared root，不建／刪業務鎖。
- Notion只輸出D既有 `writer.candidateDatabaseId` patch，DB未定就拒，正式DB禁作候選；不改operator.json、不啟用writer或connector。D3新consumer仍由D整合，本線僅交配置介面。本人缺項已集中`ep65-b3-owner-setup.md`：真固定folder URL、已授權provider所在主機/位置/remote、真Notion候選DB URL與既有writer權限。沒有新OAuth、安裝或token遷移。

## 測試與證據

`ep65-b3-tests.json`＋`.log`：當版27/27、exit0、0skip，16.971秒，兩新程式與原helper/template四SHA於測試前後一致。涵蓋完整package SHA、source/sidecar竄改、非frozen、重封ZIP仍壞source、formal host/參數/DB拒、錯folder/remote/path/symlink/目錄互套、prepare冪等、完整remote SHA、同大小衝突、重複同名、斷線與讀回錯誤不假綠、late plan drift、provider缺席與Notion純patch。

原RED22失敗、初始GREEN22、late-plan RED、完整GREEN27、斷線語意RED及最終GREEN均保留；過程log不是最終source簽字，最終pins以tests.json為準。`ep65-b3-diagnosis.md`列重現→根因→單一假設→RED/GREEN，不採放寬gate。`ep65-b3-protected-readback.json`四原B2檔SHA全部等B2交付receipt。

`ep65-b3-real-waiting-source.json`用真既有A run原manifest SHA，目的地僅合成negative fixture；真prepare回exit2 PACKAGE_NOT_FROZEN、output未建、provider_calls=[]。本輪A3新正式唯讀報告另見`ep65-a3-report.md`：正式r69/dev r70使export BLOCKED_CONTEXT_DRIFT，EP65未登錄且五CORE缺；A3驗證JSON不是frozen manifest，B3不把它當包，不碰共用autosync修復。這項現況引自A3原件，B3沒有另操作正式。

## 操作與驗收界線

完整可照抄CLI：`ep65-b3-operations.md`；app側入口：`app-trial-ep65/Drive操作.md`；對D契約：`ep65-b3-contract.md`。先取得本人三設定，再由A提供真完整run與原SHA，沿configure→prepare→審plan→upload。provider可用性在upload的唯讀probe驗；不存在就明報PROVIDER_UNAVAILABLE，沒有安裝或假成功fallback。

本機可見入口沒有rclone/default登入config或callable Drive connector（`ep65-b3-environment.json`），所以所有成功upload測試均是合成provider。未證明真Drive登入、固定資料夾metadata、手機下載解壓、Claude app直接讀ZIP／Project匯入。Drive根目錄stat不回真ID；固定目的地依本人URL/id pin與root_folder_id參數，不冒稱驗出中文folder名稱。Drive不提供本工具可宣稱的跨主機原子create-only/WORM；需單writer，收據只證明當次完整讀回，之後仍須重驗。

本線沒有修改節目正文／Skill，內容修訂0次；沒有模型派工或P2工程，不適用Pi工程派工需求。未commit/push、未開CI/VM、未部署、未寫正式或Notion/Drive，未碰EP64／token／P4或既有鎖。共享板與progress只flock讀後append。本線完成後停止，交主責做工程複審與將來真provider／真source驗收；不是整條EP65完成。

兩程式、操作文件、診斷、測試收據與失敗原件exact SHA/bytes見`ep65-b3-files.json`；清單排除自身及持續追加的既有brief/launcher log/shared progress，不代封別線檔案。
