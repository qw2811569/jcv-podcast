# EP65 author A 與受控採用接線

本機開發交件；真資料仍以A3正式唯讀收據為準。10/20 T−1 postclose只預備preclose，完整research/writing frozen包須待10/21正常author研究後；不造未來行情。

## T−1 明確 pre-arm（部署與本人參考編號齊後，由正式operator執行）

```
node podcast/tools/ep65-flow.mjs prearm --root /absolute/podcast --writer-hostname EXACT_HOST --owner-reference REAL_OWNER_REFERENCE
node podcast/tools/ep65-flow.mjs prearm-status --root /absolute/podcast
```

這只寫`data/ep65-flow/prearm.json`意圖，沒有package/config/候選/選稿或author啟動。既有`runDeliveryJob`讀到EP65意圖會在錄完保護之後、取得writer guard/模型/採用/Notion之前回WAITING_EP65_COMPARISON。`--check`純讀；無意圖及其他EP原流程不變。已有音檔binding或錄完marker優先，不回改既有事實。意圖沒有手機寫入/刪除入口；不同owner-reference不能默默覆蓋。

## 正常author完成後

主責沿A3既有operator取得原run並完整proof；合法初始化D後，delivery的下一次原tick只capture A，採用維持等待。`capture-author --revision 0`只讀正常author最新收據、current staged及兩份同包brief；相同原件冪等，不重叫author，不清lock。正常第二窗NOOP_SELF_REVIEWED_DRAFT與SELF_REVIEWED_DRAFT均須真staged檢查、同包brief與exact output；source_sha256+output為穩定version，latest原bytes每次封author-receipts，updated_at/next_action改動不改原A manifest/subject。若flow未init，保留SELF_REVIEWED原件並等待，不在兩個subprocess間人工搶時序。

B仍由既有app intake→D register匯入同包三原件，不讓模型假A/代選。每臂r0→r1一次全文/標題修訂；本人focus是額外decision/context subject，不改凍結排名。所有改動重建subject並令舊gate/選稿失效。

## 受控consumer設定

init operator config可含：

```
{"gateRoots":{"A":"ROOT/data/ep65-flow/sandboxes/A","B":"ROOT/data/ep65-flow/sandboxes/B"},"writer":null,"consumer":null}
```

真review原件仍須進隔離workspace，準備命令不造PASS：

```
node podcast/tools/ep65-flow.mjs prepare-workspace --root ROOT --arm A
node podcast/tools/ep65-flow.mjs prepare-workspace --root ROOT --arm B
node podcast/tools/ep65-flow.mjs gate --root ROOT --arm A
node podcast/tools/ep65-flow.mjs gate --root ROOT --arm B
```

style＋完整checkRecordingReady是同一套原gate，含雙審/voice/market資料。缺真來源/互審時BLOCKED，不能由外部提交PASS。

部署後的明配consumer為`{enabled:true,hostname:EXACT_HOST,autoAdopt:true,maintenanceReference:REAL_REFERENCE}`。兩稿同版真gate過後，手機原兩鍵選稿：提案含adoptionPlanSha（當下完整preSHA/inventory），本人確認後在同一flow lock＋production lock＋Cowork guard下用真adoptDelivery寫選定canonical/相應stage與雙審原件；root完整錄音gate紅就還原備份，不開Notion。缺設定回NOT_ADOPTED，不冒採用。回退不覆蓋後續本人修改。

亦可由原operator讀計畫並採用，不能改計畫後沿用舊SHA：

```
node podcast/tools/ep65-flow.mjs adoption-plan --root ROOT
node podcast/tools/ep65-flow.mjs adopt-selection --root ROOT --plan PLAN.json --plan-sha EXACT_SHA --maintenance-reference REAL_REFERENCE
node podcast/tools/ep65-flow.mjs rollback-adoption --root ROOT --receipt-directory data/ep65-flow/adoptions/UUID --receipt-sha EXACT_RECEIPT_SHA --maintenance-reference REAL_REFERENCE
```

正式Notion仍由現有syncRecordingNotion執行。候選DB使用B3純設定patch，與正式DB分開；採用成功不是Notion完成，須既有writer授權/完整讀回。本輪未執行上述正式操作。
