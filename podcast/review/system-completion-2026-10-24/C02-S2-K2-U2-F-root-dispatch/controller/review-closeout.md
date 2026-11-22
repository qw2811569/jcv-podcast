# U2/F 真 native 收件與有限結案

U2：`REJECT_RED_AND_INCOMPLETE_ORIGINAL_CONTRACT`。F：39 個原 ID 真 TAP PASS，但 `REJECT_INCOMPLETE_ORIGINAL_CONTRACT`。兩票均未接受；U1 仍 INCOMPLETE，92 unique 範圍與各原 budget 不重置。此處只讀作者 source/raw/receipt，沒有 controller suite、probe、修碼或重跑。

兩票由同一 frozen seed `e18c6d7a6d9860aaa44c66adee1364d325fa56fe`、ENV `6ad1968ccfd48191988f35f28ba7b8a8` 各 attempts=1 真送出：

- U2 `task_e_6adc9deaf12883239fb39149319c5b2e`。唯一 full.diff 1,551,886B，SHA `fd1b07ec1948b15ce025718b1754d4ef27f8d5a55d64b979e528a3960d02203a`；16 native files＝unit＋15 author evidence。
- F `task_e_6adc9dea2dec832380cce775527f56e1`。唯一 full.diff 773,148B，SHA `b457cf7fcfb77e0caf7734c59eb4b65951e864d3de6c4660ed4f602616af0d56`；54 native files＝fence＋53 author evidence。

兩票 READY 後各回收一次，U2→F 依 native blob 依序恢復；70 檔 physical/index/native blob 一致，68 作者 evidence 原件另保存在 `native-author-originals/`。HEAD 未前移，combined index tree `94a8cac4534139acbfadb577b2f1b73ee57117a0` 不是 commit。Root HEAD 保持 `84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`。

U2 的 Node v22.22.2 單份 selected raw：37 IDs＝33 PASS、4 FAIL，footer 38 tests／33 pass／5 fail 包含失敗 parent，0 skip。四個失敗是 API-triples 把 normalized annual_view 比 raw annual JSON，以及 AUX-receipt-census／AUX-audit-record／AUX-raw-text 分別先撞 SCHEMA_INVALID／LINKAGE_INVALID／RECEIPT_INVALID。它們沒有證明原先要求的 RECEIPT_INVALID／EXTRACTION_INVALID／SOURCE_ADMISSION_INVALID guard，不能倒稱產品失敗。作者保真 RED_STOP_NO_RETRY。

U2 尚有原義務缺口：P/Q 十案漏 sameintent；deepfreeze 只遍歷 read handle；refresh(null) 未驗 full-B default range。33 success receipts 使用另一 top schema，缺完整 source/raw mapping、baseline／mutation refs、逐入口真 before、actual args 與 canonical zero 比對；四個失敗案沒有 emit 逐案 receipt。

F 的 Node v22.22.2 selected raw：39 IDs 全 PASS，footer 41／41／0 包含兩 parent，0 skip。個別 case 檔真留 runtime、pins、許多 actual errors／callback；REF 四入口、PIN optional/required、TIME 微秒、EFFECT sentinel identity、原 R5 exact cause assertions 均有實質進展。然而 aggregate 39 組 invocations 全空、baseline/input/artifact refs 空，20 案 source line=1；它的 seed/tree 欄位仍是前代 74749/a4，不能取代實際 e18c 派送版本。

F 另漏 PART-delete-PIN 的 sameintent write:true、TYPED-root 的其餘四入口；BUSY 案先注入 drift 才做首次 BUSY，與原步序不同。local recorder 的 before 在 injection 前；部分 body 另有真正 post-injection assertion，但未以所需逐入口 receipt 交出。R5 原 assertion 保留，但兩案未採 actual error，EIO 案採 sentinel 而非 wrapped LOCK_INVALID error/cause。

兩票各 19 個 source/view/input 的前後 bytes/SHA 與交付一致，nlink=1 且 source/view inode 不同；各 47 件歷史 U1 SHA/inode 前後相同且對上 frozen seed。U2 manifest 沒有 explicit regular 欄位，manifest 也不是 controller 對 Cloud ancestors 的獨立 lstat。233 seed paths 按兩 owned test overlay 核對、94 protected blobs、原 unit 前 12820B 全保。原 untracked `error.log` inode 與 31959B 舊 SHA prefix 保留，另觀測 appended 5462B；不推測追加來源、不回滾或 stage。

全部逐 ID raw 行號、11 項 source line SHA anchors、版本與 pins 在 `delivery-proof-gate.json`；原件不改。後續僅可按具名 Root release 封為未接受候選 input；本收件不授權二修、helper／fixture 改動、Pi 或第二次 selected/full5。
