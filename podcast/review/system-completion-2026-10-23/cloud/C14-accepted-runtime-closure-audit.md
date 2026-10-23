# C14：已接受 source 的 CI／manifest 閉包準備

**PREPARED，尚非最終接受。** 固定 integration HEAD `d9a784449ae51f71e45a359c24f414ba15557076` 的507條manifest有8條舊SHA，全部屬已接受改動；另須加入C07直接import的 `production-cost-evidence.mjs`。已接受變更的Friday靜態import集合沒有新漏項。root既有七個Node直測與Skill Python CI step保持原狀；未改任何source、package、workflow或pin。

讀取樹：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023`。收尾：2026-10-23T14:08:52+08:00。本輪僅兩個有界source範圍（accepted runtime／CI selectors），程式／測試／full CI／模型／網路呼叫均0；未reindex，未stage／commit／push。Graph generation仍是2026-10-07T14:05:35Z且不是此integration樹，coverage顯示缺乏當前來源；以下採固定HEAD blobs與實讀source，不以舊圖作不存在或完整性結論。

## 最小精確修改清單

1. final source凍結後，`deploy/vm-runtime-manifest.json`按下表更新8條已存在SHA，新增C07 helper一條。accepted-only基準因此為508條，這不是包含待審變動的最終數目；`configuration_sha256`不因這批程式改動自行重寫。
2. 保留root已在 `package.json:test:ci` 加的七個直接Node測試。C07已在test:ci／runtime；deadline已在isolated `FIXED_EXTRA_TESTS`，不重複新增。
3. 保留root已加的 `Claude Desktop writer skill contracts` Python step。若要Skill或reference單獨改動也觸發該contract，精確在workflow的 `on.push.paths` 與 `on.pull_request.paths` 各加 `podcast/skills/desktop-writer/**`；當前bundle含tools／package變動已可觸發CI，不把它說成目前無法啟動。
4. accepted-only不改 `friday-runtime-resources.mjs` 的資源項目。C03／C02b的新helpers只列conditional，接受且凍結後才沿其真imports納Friday清單與VM pins，並重pin清單本身；不現在採用WT SHA。
5. Skill仍以已commit0.3來源列本表。U27選Claude網頁為主要入口，待既有Skill／contract適配0.4的final hash；這不是新平台，也不以Mac folder授權作本輪主要門檻。

## 8條更新與1條新增（SHA256）

| 檔案 | 舊manifest SHA | 固定HEAD已接受SHA |
|---|---|---|
| [podcast/tools/collect-research-news.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/collect-research-news.mjs) | `3853e3e050d0248c71b85f47fa1a003b3fe0ef381bbd2a82524972f55f2b4508` | `968a36a66c25bb5eb8a1f25ed24d676f4a512b98740d18123aafcb92955f3636` |
| [podcast/tools/lib/cowork-style.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/cowork-style.mjs) | `ab72719764d3f3e5803b1743d67ba2659452049c6098d6ae47c8272c001dc1e7` | `65a67495e21393cf9fd3cf7b51e7c98ef1c809433075e11df56ce89dac92b43c` |
| [podcast/tools/lib/post-transcript-voice.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/post-transcript-voice.mjs) | `aa77ebbd0b3feb3316c0ead31f6c290deb5cc1cc94845676919600fa7953d738` | `b5842cdb55c107a5a0f6bc9fbe5c01ed0c4b484ddf620ce1e0a81ff38d578c53` |
| [podcast/tools/lib/public-style-rules.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/public-style-rules.mjs) | `d5e486454e75c356df55243f5dff834a2da249747249b5b632f592bf06817f18` | `37d6fa2f270aabb07fee24249ce70313a2775085dd4b7a49c75140a6d61ff9e7` |
| [podcast/tools/lint-deliverable.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lint-deliverable.mjs) | `e786915bc821babe0bd4fd1c3e4e2f156785e826aff2b0077dbc5dedba754fd3` | `417311615144023a4c5edb09cf97bf06d68306b7dfe4991a103738a45699f4d9` |
| [podcast/tools/podcast-recording-deadline.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/podcast-recording-deadline.mjs) | `c1ead1259cdf101996e1c70e03a710db8d7251d651eb9755836db9db33a8de08` | `41b294b476cd675b5afcdf36e9ac6d782b63080438f100a91c03ea8dc5ccb460` |
| [podcast/tools/report-podcast-production-cost.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/report-podcast-production-cost.mjs) | `572f9e330b646a6aa6bcdaf33f6a6492e0e7a59785c96caac450fc0c086dcc72` | `006192dd9819b858e37c533ff7997de8c8829a5f4b34fc3a87c717408108e7df` |
| [podcast/tools/voice-lexicon-candidates.py](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/voice-lexicon-candidates.py) | `04185f2617acd757bdd09c9b2db9a84e2d73db4a5a1fb5248e0ad789ff198971` | `77290a5dd73fb81c2b0662c7ee5c97187436416564d518ea52b97468a293e709` |
| [podcast/tools/lib/production-cost-evidence.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/production-cost-evidence.mjs) | **缺項** | `f8a490145c75068bb597464bec8658c79c403a9c92310227b5593a1d9c0c85c4` |

C07邊是 [podcast/tools/report-podcast-production-cost.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/report-podcast-production-cost.mjs:7) 的靜態import；report本身已列VM manifest，因此helper屬真正執行閉包。這個邊不代表它也是Friday signed resource：本版Friday固定集合沒有到這條cost路徑，不把所有VM工具併入Friday。

## 已接受檔案新舊來源（不是測試綠燈推導）

| 裁定／檔案 | 前一commit SHA256 | 接受commit SHA256 | HEAD SHA256／runtime處置 |
|---|---|---|
| R069 · [podcast/decisions/owner-rulings.jsonl](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/decisions/owner-rulings.jsonl) | `b49e1dc8051dce726163849800f449dd0267c4c355f4214a1b63517956b4a70e` | `c63b5b27f5ca9cfccf4c0e145d4523f4e5b59b8e9808099a6f9063b23324d685` | `6fa389932d1f580c59d16cb07f09cc81f407c500844652c113de85402b4461c8`；NO_NEW_RUNTIME_PIN_FOR_METHOD_OR_DESKTOP_BUILD_INPUT |
| R069 · [podcast/tools/cowork-style.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/cowork-style.test.mjs) | `98bf4706f0f18d02542934abe20ad974e40b1fc61e1ceece46147ee1510f4e1f` | `564883c6a2b97ab296eeba8d41e1560f47ecee83359fd4856465aff35bfb2f0f` | `564883c6a2b97ab296eeba8d41e1560f47ecee83359fd4856465aff35bfb2f0f`；NO_TEST_PIN |
| R069 · [podcast/tools/lib/cowork-style.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/cowork-style.mjs) | `ab72719764d3f3e5803b1743d67ba2659452049c6098d6ae47c8272c001dc1e7` | `65a67495e21393cf9fd3cf7b51e7c98ef1c809433075e11df56ce89dac92b43c` | `65a67495e21393cf9fd3cf7b51e7c98ef1c809433075e11df56ce89dac92b43c`；UPDATE_EXISTING_PIN |
| R069 · [podcast/tools/lib/public-style-rules.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/public-style-rules.mjs) | `d5e486454e75c356df55243f5dff834a2da249747249b5b632f592bf06817f18` | `37d6fa2f270aabb07fee24249ce70313a2775085dd4b7a49c75140a6d61ff9e7` | `37d6fa2f270aabb07fee24249ce70313a2775085dd4b7a49c75140a6d61ff9e7`；UPDATE_EXISTING_PIN |
| R069 · [podcast/tools/lint-deliverable.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lint-deliverable.mjs) | `e786915bc821babe0bd4fd1c3e4e2f156785e826aff2b0077dbc5dedba754fd3` | `417311615144023a4c5edb09cf97bf06d68306b7dfe4991a103738a45699f4d9` | `417311615144023a4c5edb09cf97bf06d68306b7dfe4991a103738a45699f4d9`；UPDATE_EXISTING_PIN |
| R069 · [podcast/tools/lint-deliverable.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lint-deliverable.test.mjs) | `66240e1e62b8e48cb5b03980116d53255d08d68105a8c5b736c1612c7c68d53c` | `c7a8ff4754e0ef1850653564e229e93c02122934a183d9227c6a9abaa6361e15` | `c7a8ff4754e0ef1850653564e229e93c02122934a183d9227c6a9abaa6361e15`；NO_TEST_PIN |
| R069 · [podcast/voice-profile-奎叔.md](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/voice-profile-奎叔.md) | `712d15fb02da02dc3d0955034b62aa1c02875d78450b126bc34f120adb68b687` | `907a360a06f78e849a50b4de036667577591cd53771fd3bf7a5165170ab7a660` | `907a360a06f78e849a50b4de036667577591cd53771fd3bf7a5165170ab7a660`；NO_NEW_RUNTIME_PIN_FOR_METHOD_OR_DESKTOP_BUILD_INPUT |
| O1_O2 · [podcast/tools/collect-research-news.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/collect-research-news.mjs) | `3853e3e050d0248c71b85f47fa1a003b3fe0ef381bbd2a82524972f55f2b4508` | `968a36a66c25bb5eb8a1f25ed24d676f4a512b98740d18123aafcb92955f3636` | `968a36a66c25bb5eb8a1f25ed24d676f4a512b98740d18123aafcb92955f3636`；UPDATE_EXISTING_PIN |
| O1_O2 · [podcast/tools/collect-research-news.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/collect-research-news.test.mjs) | `a98464956096dc06b7fd183fface0125081eeac59ee1c8899a0b0c1ccd5c4070` | `a267e91f7336afcba38f8d51df9ec2e1504fb7381e0a9ed4688179f8cac88cfd` | `a267e91f7336afcba38f8d51df9ec2e1504fb7381e0a9ed4688179f8cac88cfd`；NO_TEST_PIN |
| O1_O2 · [podcast/tools/podcast-recording-deadline.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/podcast-recording-deadline.mjs) | `c1ead1259cdf101996e1c70e03a710db8d7251d651eb9755836db9db33a8de08` | `41b294b476cd675b5afcdf36e9ac6d782b63080438f100a91c03ea8dc5ccb460` | `41b294b476cd675b5afcdf36e9ac6d782b63080438f100a91c03ea8dc5ccb460`；UPDATE_EXISTING_PIN |
| O1_O2 · [podcast/tools/podcast-recording-deadline.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/podcast-recording-deadline.test.mjs) | `fa7fad7d930b9d0a3e3cec2898b58d2f8ea77dc754019f7044f86e61f8629e93` | `bd9f02f5247d4d277aee647341542d75c181700307c19eeeb775a4bbfb074faa` | `bd9f02f5247d4d277aee647341542d75c181700307c19eeeb775a4bbfb074faa`；NO_TEST_PIN |
| C09 · [podcast/tools/lib/post-transcript-voice.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/post-transcript-voice.mjs) | `aa77ebbd0b3feb3316c0ead31f6c290deb5cc1cc94845676919600fa7953d738` | `b5842cdb55c107a5a0f6bc9fbe5c01ed0c4b484ddf620ce1e0a81ff38d578c53` | `b5842cdb55c107a5a0f6bc9fbe5c01ed0c4b484ddf620ce1e0a81ff38d578c53`；UPDATE_EXISTING_PIN |
| C09 · [podcast/tools/post-transcript-voice.consumer.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/post-transcript-voice.consumer.test.mjs) | 不存在 | `854e4b02011da392b18c0a27a4f32ccc9d713177f14860a325d0755a716f0668` | `854e4b02011da392b18c0a27a4f32ccc9d713177f14860a325d0755a716f0668`；NO_TEST_PIN |
| C09 · [podcast/tools/voice-lexicon-candidates.py](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/voice-lexicon-candidates.py) | `04185f2617acd757bdd09c9b2db9a84e2d73db4a5a1fb5248e0ad789ff198971` | `77290a5dd73fb81c2b0662c7ee5c97187436416564d518ea52b97468a293e709` | `77290a5dd73fb81c2b0662c7ee5c97187436416564d518ea52b97468a293e709`；UPDATE_EXISTING_PIN |
| C09 · [podcast/tools/voice-lexicon-candidates.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/voice-lexicon-candidates.test.mjs) | `46f6286ca32d3528df65cdb62ce99d761c4611fb31aad572bd40bace44ab31b4` | `ce80f0274ba1ff61bdc8c1e9bff8db2f16cf2c96bd8b75df02e31ab6ffdb933c` | `ce80f0274ba1ff61bdc8c1e9bff8db2f16cf2c96bd8b75df02e31ab6ffdb933c`；NO_TEST_PIN |
| C07 · [podcast/tools/lib/production-cost-evidence.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/production-cost-evidence.mjs) | 不存在 | `f8a490145c75068bb597464bec8658c79c403a9c92310227b5593a1d9c0c85c4` | `f8a490145c75068bb597464bec8658c79c403a9c92310227b5593a1d9c0c85c4`；ADD_REACHABLE_JS_DEPENDENCY_PIN |
| C07 · [podcast/tools/report-podcast-production-cost.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/report-podcast-production-cost.mjs) | `572f9e330b646a6aa6bcdaf33f6a6492e0e7a59785c96caac450fc0c086dcc72` | `006192dd9819b858e37c533ff7997de8c8829a5f4b34fc3a87c717408108e7df` | `006192dd9819b858e37c533ff7997de8c8829a5f4b34fc3a87c717408108e7df`；UPDATE_EXISTING_PIN |
| C07 · [podcast/tools/report-podcast-production-cost.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/report-podcast-production-cost.test.mjs) | `4598eaf531952faf6d824dcc61ddbbd7a919d28c53cdf8eb388151811a9e2e28` | `05af3a91be236d32b49f5c778dd779fa772750085358eb9b519ca3bd3e548575` | `05af3a91be236d32b49f5c778dd779fa772750085358eb9b519ca3bd3e548575`；NO_TEST_PIN |
| SKILL · [podcast/skills/desktop-writer/SKILL.md](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/skills/desktop-writer/SKILL.md) | 不存在 | `6be7a3bdd0b1ad7b01a09da8257a092dd57374fd3a69a06b7645c46afe92ec1d` | `6be7a3bdd0b1ad7b01a09da8257a092dd57374fd3a69a06b7645c46afe92ec1d`；NO_NEW_RUNTIME_PIN_FOR_METHOD_OR_DESKTOP_BUILD_INPUT |
| SKILL · [podcast/skills/desktop-writer/references/delivery-contract.md](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/skills/desktop-writer/references/delivery-contract.md) | 不存在 | `61075af98c240010ec8a17f4de3e0faa4ebd2b990619e8d650e1e79e6198396b` | `61075af98c240010ec8a17f4de3e0faa4ebd2b990619e8d650e1e79e6198396b`；NO_NEW_RUNTIME_PIN_FOR_METHOD_OR_DESKTOP_BUILD_INPUT |
| SKILL · [podcast/skills/desktop-writer/references/source-manifest.json](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/skills/desktop-writer/references/source-manifest.json) | 不存在 | `ccdc420d1bc9cc15392faaf279eb8bcc1d43a794132322418e8e3ceef9c03801` | `ccdc420d1bc9cc15392faaf279eb8bcc1d43a794132322418e8e3ceef9c03801`；NO_NEW_RUNTIME_PIN_FOR_METHOD_OR_DESKTOP_BUILD_INPUT |
| SKILL · [podcast/tools/build-desktop-writer-skill.py](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/build-desktop-writer-skill.py) | 不存在 | `29cfc4f65a414a48e06fa2fc267f98337a8887710abf2616e6409000ae2e3ba5` | `29cfc4f65a414a48e06fa2fc267f98337a8887710abf2616e6409000ae2e3ba5`；NO_NEW_RUNTIME_PIN_FOR_METHOD_OR_DESKTOP_BUILD_INPUT |
| SKILL · [podcast/tools/build-desktop-writer-skill.test.py](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/build-desktop-writer-skill.test.py) | 不存在 | `c1cc67e0880c197f029ee229998c36ec96a00fedd63bb9a6dc24fcd1c35175c1` | `c1cc67e0880c197f029ee229998c36ec96a00fedd63bb9a6dc24fcd1c35175c1`；NO_TEST_PIN |

每筆同時保存接受commit完整ID、HEAD Git blob SHA1與WT SHA256於JSON。`owner-rulings.jsonl`在R069接受後又有記錄前進，接受commit SHA與HEAD SHA不同；這是來源差異，不能把整份裁示檔當本批VM程式加入pins。voice-profile、裁示、Skill／reference與builder不是因為測試可跑就新增formal runtime資源。

## 真實入口與閉包界線

- Friday：`FRIDAY_RUNTIME_CODE`177項，schema10項、font6項；entrypoint19項是其中既有入口。固定source做相對靜態import遞迴，缺漏宣告為0。accepted的collector、cowork-style、public-style-rules已有宣告；這不等於已驗所有動態lane或正式runtime。
- C09：[podcast/tools/build-transcript.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/build-transcript.mjs:24) import post-transcript-voice；後者以python3呼叫voice-lexicon-candidates.py。兩個更動檔已在manifest但SHA舊；其METHODS使用的voice-lexicon-attribution.py與script-vs-delivery.py pins已exact，不新增其他Python檔。
- O1：[podcast/tools/run-temporary-vm-lane.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/run-temporary-vm-lane.mjs:23) 以recording-deadline lane連到deadline工具；manifest更新其已存在pin。此動態lane邊與Friday靜態資源集合分開，不藉一般dispatcher把所有lane加入Friday清單。
- Ops Python：production-ops-rss.py為9583 bytes／SHA `3defb001e9ff91f31efed600921926a8c2ad07f9609f2a62eed15cfb5217bd4c`，AST沒有import語句，本版manifest也未列。root已確認這輪沒有新ops Python入口，維持既有native固定caller／manifest，不因leaf檔存在擴pin。本輪新增runtime閉包是C07 JS helper，未取外部native入口或猜其新閉包。
- Skill builder只讀打包來源，沒有被目前runtime callers import；交CI Python contract處理，不新增VM或Friday pin。

## 每個測試入口（未執行）

isolated source實名為 `FIXED_EXTRA_TESTS`，由runtime明列62檔與extras 5檔去重成66檔；沒有glob或自動發現。`test:node`的廣泛glob雖能包含下列Node測試，workflow fast實際走test:ci與isolated，因此不能用「一般test會跑」冒充required CI覆蓋。

| 測試 | HEAD入口 | root尚未提交的入口 |
|---|---|---|
| [podcast/tools/build-desktop-writer-skill.test.py](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/build-desktop-writer-skill.test.py) | required入口未列 | workflow Python step |
| [podcast/tools/collect-research-news.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/collect-research-news.test.mjs) | test:node（glob） | test:ci直接列入 |
| [podcast/tools/cowork-style.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/cowork-style.test.mjs) | test:node（glob） | test:ci直接列入 |
| [podcast/tools/lint-deliverable.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lint-deliverable.test.mjs) | test:node（glob） | test:ci直接列入 |
| [podcast/tools/podcast-recording-deadline.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/podcast-recording-deadline.test.mjs) | test:node（glob）、isolated FIXED_EXTRA_TESTS | 無新增 |
| [podcast/tools/post-transcript-voice.consumer.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/post-transcript-voice.consumer.test.mjs) | test:node（glob） | test:ci直接列入 |
| [podcast/tools/post-transcript-voice.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/post-transcript-voice.test.mjs) | test:node（glob） | test:ci直接列入 |
| [podcast/tools/report-podcast-production-cost.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/report-podcast-production-cost.test.mjs) | test:podcast-runtime、test:ci、test:node（glob）、isolated runtime core | 無新增 |
| [podcast/tools/voice-lexicon-candidates.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/voice-lexicon-candidates.test.mjs) | test:node（glob） | test:ci直接列入 |
| [podcast/tools/voice-tools.test.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/voice-tools.test.mjs) | test:node（glob） | test:ci直接列入 |

CI wiring快照：package HEAD `f0d25b9267699f583172cdc96c8c06f0431b8931c4022acb2bdefe2ce174164a`，WT `554f4a4b4aaf8068afb358667d16b9e4f5c00fb5e780857f5a348c6ee6835103`；workflow HEAD `84715d8820138209b8cd72fb9ae2ee20f9fe2e0eab845b44b9a6760338e44465`，WT `7e3de1b54c81096e9530efaee8af24a940f98d2e59eccb2aacf1662d2f47b3d4`。這些是本輪來源讀回，沒有CI綠燈或測試通過宣稱。

## Conditional與拒絕碼隔離

C03-R1／C02b-R1目前workingtree的helper imports為：

- [podcast/tools/collect-research-news.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/collect-research-news.mjs:13)：`import { collectSupplementalSources } from './lib/research-news-sources.mjs'`
- [podcast/tools/lib/market-closure.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/market-closure.mjs:1)：`import { isVerifiedClosureBundle } from './closure-witness.mjs'`
- [podcast/tools/prepare-research-mainline-calendar.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/prepare-research-mainline-calendar.mjs:11)：`import { appendClosureBundle } from './lib/closure-witness.mjs'`

| 待接受helper | WT SHA256（非final pin） |
|---|---|
| [podcast/tools/lib/research-news-sources.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/research-news-sources.mjs) | `7d459f989af4628be1c1f62ad9934583ad8476bf79a6b60909e2e93ee5a2b913` |
| [podcast/tools/lib/closure-witness.mjs](/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023/podcast/tools/lib/closure-witness.mjs) | `94f31ab2aeeb5ddd39711fe24e48e5899291789dff376fe92c4a563030de2bc9` |

兩者現在不在固定HEAD、manifest或Friday清單。若同版被接受，這兩個imports會改變Friday source閉包，需一起納新module與新caller SHA；對應新增測試再進required CI。其他WT變動逐檔HEAD／WT SHA均在JSON，沒有以可變WT覆寫已接受source。

C08-R1已拒：八個code／test路徑逐一核對，原三檔與固定HEAD bytes相符、五個新增路徑在HEAD與WT皆不存在；拒絕SHA沒有進manifest。舊recovery的APPLIED_NOT_ACCEPTED只保留歷史，不當最新接受狀態。原ep65-flow／ep65-package-proof既有base pins仍exact，不能改成拒絕候選SHA，也不能把拒絕新增helper補入；EP66比較flow仍disabled。

## 封閉下一步

root決定C03／C02b與Skill0.4後凍結同一份source，再走原有repin／完整required CI；提供final source SHA及完整manifest表，才做最終逐表核對。這份只交可派工的閉包差額，沒有對持續變動workingtree簽接受，沒有正式部署／錄音／發布判定。
