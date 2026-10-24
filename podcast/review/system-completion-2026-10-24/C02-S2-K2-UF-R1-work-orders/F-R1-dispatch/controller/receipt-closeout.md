# F 原唯一 R1 收件

**39 個原 finiteID 真 TAP PASS；採證契約仍 INCOMPLETE，停止，未 apply。** 作者 README 與 execution 同樣明示不完整，沒有以 footer 代 Done。

- task：`task_e_6adcc5a0fda483239feef1b3c3ab058c`；唯一 full `1,836,737B`，SHA `750180a819ab60e2f13d72fc53a819e0a2305d46ef6ed9b5e6ed084e950212f8`。
- native 64 paths：fence 1＋本票 evidence 63；全部 native blob exact。候選 22072B，SHA `bad3ff875f0a5a8ce037b8d0ae56944ae8bd06cbc89e096a6a796eccabcea99d`，Git blob `be62ffc9aa5d314d3c040495e374a9e200f0a5c5`。
- 真執行 Node v22.22.2、direct selected、exit0；raw footer 41/41、0fail/skip（39 案＋2 parents）。stdout 5854B／SHA `6d569ab1738a41117b88f4ba74b223228ec2092da259b09c6af468cc102fc567`，stderr 空檔照交。完整 argv、起訖與原件見 execution.json；未執行 controller suite/probe。

本次確有進展：PART-delete-PIN 三入口各保存真 post-unlink before/after，PIN 仍 missing且 bank 相等；TYPED-root 健康 WRITTEN/private handle 後五入口均 ROOT_INVALID、callback0、各 bank 相等；BUSY 先健康 lock→BUSY，之後 drift／owner unlock／refresh＋leaf→REF_DRIFT，三次 bank 相等。REF 十案各四入口、PIN 四案各兩模式、EFFECT 三 identity/callback1 保留。

R5 真 predicate 均 PASS。metadata 回執保存 wrapped LOCK_INVALID、cause EIO且 identity=true；owned missing 保存 BOUND_ARTIFACT_MISSING/cause ENOENT。parent predicate 的 EEXIST 有 source＋TAP 窄證，但其直接 Error JSON 只存 name/code/critical，遺失 message/cause，亦缺 callback_count。三個 R5 finally 仍硬填 PASS；本輪實際通過不等於已完成所要求的失敗採證處理。

尚缺原義務：39 aggregate 全缺 closed schema invocations 等必要欄，純 metadata 結構核有 440 errors；recorder/runRecorded 未改，許多 before 仍在 mutation 前並跨 entry 共用，未分 injection/API/cleanup delta、真 args/ns/clock。TIME 五 bodies 未改，未補 actual asof 與非目標合法前置。正常 baseline/request/七 artifacts/inputs 只留 pins，沒有 native raw 資料物件。這些不能倒填為完整新 run proof；作者已誠實標 partial aggregate。

交付保護通：19 檔四份 source/view manifests 相符、regular/nlink1、source/view inode不同，source前後＝executed＝交付；self-excluding manifest62件全 exact。U1 歷史47件前後 SHA/inode exact；539 frozen Git blobs/SHA、physical only VS87 overlays均 fresh 核過。K2 HEAD 8f2、index d586、Root84、main61be 保持，unit/helper/fixture/F 本機仍原 seed產品。

`native-inventory.json` 列全64路徑／native blob／原件副本；`receipt-schema-and-variants.json` 保存機械結構負件；`receipt-readback.json` 列真變體、版本 pins 與全部缺口；`native-author-originals/` 保存作者63原件，`native-fence-candidate.txt` 僅 review artifact。

原唯一 F 修輪已用；交 Root 原窄審／裁定，無自動修正或再跑。U1/U2/F、92、K2/S2、full5、CI、native/formal 均未因此接受。
