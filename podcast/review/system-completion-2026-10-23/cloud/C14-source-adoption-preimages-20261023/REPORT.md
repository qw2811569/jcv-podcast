# C14 source adoption preimages／CAS inventory

READONLY_PREPARATION_NOT_ACCEPTED_NOT_ADOPTED。三票仍依 review-package 的 source_accepted=false 記錄；本票不判 Pi、不採 source。完整 path/exists/bytes/SHA、限檔 dirty 與 hunk 前像都在 inventory.json。

comparison integration HEAD：99f0b1a37e2b730ca0bb947cff1255577bd3a227；main HEAD：61be6aef29358dc57aba4f2d418f32c22cb59350。Git 只讀指定 32 paths 的 status 與該 HEAD blobs，無整樹 diff。

| 候選 | 核對 source/test pins | 相符 | accepted |
|---|---:|---:|---|
| C06 | 16 | 16 | False |
| C08 | 6 | 6 | False |
| C04 | 10 | 10 | False |

分類保持：原 C08 六檔（author/test、shared-freeze/test、web-session/test）皆是未接受 WIP scope；C14 三檔（package.json、podcast-ci.yml、friday-runtime-resources.mjs）另列。已接受 C05/C06 原六檔以既有 root-source-acceptance.json 為 authority，不能從 candidate readonly 身分升級接受。每檔 current 與 authority／integration HEAD 關係均獨立保存。

EP66 review TXT 兩樹均 14155B／643cd4d51b90a8ba8255be5496b8f4b8fab00a69210915f8a0c13416e3460a14；canonical podcast/ep66/EP66-口播稿.txt 兩樹皆不存在。兩樹實值及預期不存在都必須 CAS 保護，不能隨 source 採用覆寫。

共同 builder/checker/context hunk（座標相對上述 integration HEAD，context 使用三行窗口；exact 與 context 分開）：

- podcast/tools/build-cowork-brief.mjs：C06 8 changes／C04 5 changes；exact 3、context-pair 4。C06 41 / C04 41 <module/imports> [exact]；C06 2058 / C04 2058 buildCoworkBrief [exact]；C06 2065 / C04 2065 buildCoworkBrief [exact]；C06 2180 / C04 2176 buildCoworkBrief [context]
- podcast/tools/check-cowork-brief.mjs：C06 1 changes／C04 1 changes；exact 1、context-pair 1。C06 252 / C04 252 checkCoworkBrief [exact]
- podcast/tools/lib/podcast-author-context.mjs：C06 3 changes／C04 3 changes；exact 2、context-pair 2。C06 4 / C04 4 <module/imports> [exact]；C06 248 / C04 248 authorContext [exact]

阻塞／採用條件：三份 package 不是 source 接受；C06 新票只 owned helper/test，共同 consumers 是其 inherited readonly base，需 root 明示採用範圍。C04/C06 的 shared whole-file SHA 不同，不可互蓋；精確舊行段 SHA、replacement SHA、候選行座標與候選 source pins 已列 machine JSON。先核每個共同前像，再保留兩邊已接受行為作 hunk 組合，組合後 source 是新 bytes，不能沿用任一候選整檔 hash。C08 原六檔、C14 三檔 WIP 應各自保全。

本快照期間發現並行變更：[]。之後任何檔案 exists/type/mode/bytes/SHA 不同，都使該 CAS 前像失效；須重讀受影響檔案，不回退他人。expected absent 也必須比對不存在。

既有 C14-closure-preflight、C14-controller-readonly-preflight、C14-C08-closure-addendum 與 first-Pi integration-wip-check 已作指針引用；沒有重驗 runtime/import closure、selector 或 manifest census。無 tests／網路／Pi／Cloud／source/index/ref mutation。

關鍵 main/integration 差異：main 的原接受六檔全部不符該 authority（0/6），雖然它們對 main 自己 HEAD 為 clean；integration 有 4/6 相符，另兩份 author/test 是 C08 WIP。main author 為 85,357B／20356d2b…、test 137,774B／7ed30f62…，也不同於 integration 的 85,115B／9d20d1cd…、144,391B／2bad44f4…。不能把 main clean 當本輪接受基線，亦不能把 main 的不同 bytes 標成相同 C08 WIP。分類是 path scope，實值以每樹 preimage 為準；main 缺 friday-runtime-resources 也保留為缺檔 CAS。

合併語意需同時保留：builder 的 priorDebtRef 與 eventRuntimeScopeReceipt 兩路；checker 的 prior-debt ref 與 event receipt/null 綁定；authorContext 的 prior_review_index 與 event_runtime_scope。module imports、builder 參數/前處理、checker rebuild options、context 欄位有共同插入 anchor，不能以其中一整檔替換另一份。
