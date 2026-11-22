# K 唯一 native 收件：REJECT_INCOMPLETE，0 source 採用

Task `task_e_6adc3f6b7e20832381ce2f4a5c7281f4`，seed `e80a640a6e94e3c592ba7990eb750eaa7133180d`，acceptedbase84ee。

05:22:10Z真READY僅服務生命週期；05:22:23Z一次full.diff exit0，67106B SHA256 `56e02cabc32a815bb9783dce677e3f1f7b99836823e745d061f6f33668bb78a3`。18nativeblobs/index exacttree `cdf28cec311a797717d8e071458b07e4b48e47d0`；是tree不是commit，ownHEAD/remote仍seed，未commit/pushsource。91protectedbyteexact，2allowedexistingtests沒有變更。作者8原件逐byte封 `native-author-originals/`；其manifest7列 entries全size/SHA相符，不補造缺件。

## 作者明示的交付缺口

原REPORT標INCOMPLETE，不是KDone/source/native/formalaccept：

- 沒有actual official annual/TWSE/TPEx五input正常CLI；只有mini fixture G/B/pin。
- 新reader沒有registry/policy/authorityeffectivechain語意。
- 沒有F01/F02/F03 × every-required-ref兩OS process/PID/start/barrier/inode/nextEffect0證據。
- publication/retrievalprecision、issuerrecordkeys、adoptionreceipt、previousG/B、consumedpin降級及identity/time負例不全。
- 兩shellcases與requiredreadonly4tests未跑。
- 作者實跑Nodev22.22.2，六testfiles raw31PASS/0FAIL（TAP1..27包含subtests，不當31uniquecoverage）；不是Node24focused10，不是原43union。

作者command receipt：start05:20:22.550693Z/end05:20:25.436891Z、reportedelapsed2865ms、wall2866.198ms、TAP2689.938139ms，三者可屬不同計時界線，未觀察到前票1.571ms/TAP304ms的明顯矛盾。無獨立stderr原件列在作者manifest，保其實有focused-test.raw，不補造空stderr或未跑命令。作者required-ref-census自己也標INCOMPLETE，只列待證refs，不是fullfresh實證。

Controller依RELEASE **沒有執行focused10、其他產品tests、Pi、第二次Cloud、VM/CI/部署**。缺交付已足拒收，大regression不能補成完整K。

## 新讀到的靜態契約問題（沒有跑動態RED）

1. `lib/closure-witness.mjs`修改的是原v2validate/append/read/previousgeneration本身：原JSON.stringify及rawbyteSHA改canonicalJson；read對rawSHA不符但canonicalSHA相符放行。原已採v2/S1舊G/bytecontract已變，不是獨立v3branch。31testpass不能授權此改動。
2. Newbindingconstant及API doc用 `calendar-source-binding/v1`，不同原已採 `episode-calendar-source-binding/v1`；binding只schema/profile/viewref/range/boundat，缺原closedepisode/date/purpose/registry/policy/authority/cutoff/previous等契約。
3. reader `view.required_refs ?? []`可空且只readRefhash，未closed驗原annual+雙issuerraw→text/notice/receiptrecordkey/年度scope/source_asof/inventory/availability；REPORT已明認語意未做。
4. descriptor API只接bindingPath/expectedBindingSha256並自行stat填bytes；episodepin的binding_ref.bytes沒有傳入reader核對，仍不能解決原要求完整caller triple。
5. cutoff只是字串 `binding.bound_at > cutoff`，沒有原microsecond/offset/availability/adoption/decision規則；不可拿此API讓V/S猜接為acceptedcore。

以上只是source靜態讀證，沒有產品負例執行／Pi審簽。原K封設計與rootaddendum保持，沒有新設計或續票release。API-CONTRACT.md/api-contract.json也是未採候選，不交給V/S當穩定已接受API。

## 產品差額／pins

五production source如下；四newtests及onefixture也未接受，兩originalmutabletests未改。全18blob bytes/SHA/Gitid見candidate-recovery.json。後續若root另release，只能將此source明示UNACCEPTEDreference，不可整樹採回或稱窄acceptedcore。

- `podcast/tools/lib/calendar-source-binding.mjs` 7447B SHA256 `52ed3ee97dbc9a4487a6411b77c539db90b138db3597eb27a794108bd783a889` Gitblob `363522e8f79cefc558ae4f6c3ce527b168ddc434`。
- `podcast/tools/lib/closure-witness.mjs` 14261B SHA256 `94672d80bafee383f1c318d1763598acd167e80db37ae39fdd77173bed9cd0db` Gitblob `c4ccbf75e80f5522089579fd2d4b5ac1f3cee13c`。
- `podcast/tools/lib/run-child.mjs` 3274B SHA256 `325109f361b96969889942c9eaceac8e0e4545feeb4ac97d8fb752b7b1f3ad34` Gitblob `0ee41cad41b53b9788002ec9ddf7a1c7ac828e92`。
- `podcast/tools/podcast-mainline-preflight-trigger.sh` 2564B SHA256 `31b83e9444da66afc5475c25d75acb6797aa5238ecf0b3df0803f033a66ea70d` Gitblob `92015e128c8e79a0500ecc3b78ecc0cc13f23c9d`。
- `podcast/tools/prepare-research-mainline-calendar.mjs` 25161B SHA256 `0dd07dc3c1132738480db87d9257604df86fb7a8bc6ee8b250b2d385521b9690` Gitblob `ed1bb2b91d8a094d6961660013ad41e07d7ecc02`。

原partialS2 task/full.diff/tree/HEAD/index全exact保留；root84ee/main61be保。K CLI生成的untracked error.log保留不印內容、不採入、不刪。沒有新sourcecommit/ref進位。全部歷史budget/唯一submit不重置，後續等root明確release，controller不本機補產品、不重叫Pi、不用focused綠燈關未完成K。
