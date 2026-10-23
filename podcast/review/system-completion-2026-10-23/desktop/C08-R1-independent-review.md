# C08-R1 獨立審查

**REJECT。** 真 Cloud task `task_e_6adaef7472c083238370490e98734992` 的候選與 recovery 所列 12 檔逐 bytes／SHA 相符；完整 diff SHA `115523f107214faebf300a43fd34b73f17c5f102fb3b7e7734586855583d43ce`。本輪只做兩組本機隔離反測，未改候選 source、未修正、未還原、未操作 Git。原 C08 RED、C13 回收收據與 C07 三檔均有前後 SHA 保全。

真 CLI 的 argv、exit、完整 stdout／stderr、fixture request 與來源前後 SHA 在 [JSON](C08-R1-independent-review.json)；[探針原件](C08-R1-independent-probes.py) 與 `/tmp/p3-c08-r1-independent-afq63il_` 保留。共 38 次本機 CLI invocation，包含建立／查詢／控制組；不宣稱 38 個獨立測項。探針 exit 0，代表成功收集反例，並非候選驗收通過。

## 組 1：legacy 唯讀與 dangling marker

| 真路徑 | 結果與判定 |
| --- | --- |
| 同一 v1 凍結包、EP65 recording marker 存在、registry 尚未進位 | base 與 R1 均 `status` exit 0，零 tree 改動。 |
| 原包不變，live registry 合法改為 EP65 published／active EP66 | base `status` exit 0；R1 exit 2／`FLOW_EPISODE_CONTRACT_DRIFT`。兩版查詢均零寫入。**原 F1 未修復。** |
| `cowork/recording-completed.json` dangling → CLI register | exit 2／`RECORDED_OR_AUTHOR_BUSY`；候選與修訂歷史未變，marker 保留；新增 `.writer/` 與 protocol、owner、done 三檔。 |
| `recording-binding.json` dangling →真 `handleRequest(receive_app_candidate)` | 同樣拒絕且保護 business state，但新增 `.writer/` 與三檔。 |
| `cowork/.session-lock` dangling →真 `handleRequest(run_checks)` | 同樣拒絕且保護 business state，但新增 `.writer/` 與三檔。三種 marker 的 readonly status 均可讀且零改動。 |

F1 定位：[ep65-flow.mjs:155](../../../tools/ep65-flow.mjs#L155) 把新 `currentContract`（只覆寫 `readOnly`）和初始 config 整體比較；contract 回傳的 `registrySha` 仍是目前 live registry 的 SHA。因此 pure helper 雖放行合法進位，真 flow 仍在 load 擋掉。base 是 exact `e1de7dc2...`（也與前次 base `f4592733...` 相同）的 flow，SHA `df24e6081ab7c96b20212c13f702d4dd4ec4161d962ae2e4221ef78e779a2afe`；不是拿重封 registry pin 的 mock 當歷史包。

F2 的 lstat 修正已擋住原本可收候選的 business 漏口，但本票要求「marker 存在時 mutating path 零寫入」仍不成立。`locked()` 在 `protectedEpisode()` 之前進 `withEp65WriterLock`；[ep65-writer-lock.mjs:59](../../../tools/ep65-writer-lock.mjs#L59)、`:98`、`:104` 分別寫 protocol／owner／done。本輪不把這些鎖回執說成錄稿被改，也不宣稱此 audit 順序是 R1 新增；精確的未達項是整個 mutating entry 仍會產生檔案。

## 組 2：真 exporter → v2 proof → flow，及同包自述的信任關係

正向控制用小型原件 fixture，分別跑**實際 `comparison-data-export.py`** 的 Wed EP67（2026-10-28）與 Fri EP68（2026-10-30）。保留 stdout exact bytes，按原 rows 建 sources／chunk／final，再由公開 `ep65-package-proof.py` dispatch 到 v2，最後跑真 flow init／status。兩個 slot 均 exit 0，episode/date/slot 正確；exporter source tree 零變動。這裡 transport receipt 是明標 `SYNTHETIC_TEST_ONLY_NOT_LIVE` 的本機 fixture；不是遠端原生 readback。

粗改 source／chunk／final／transport 而不重封，分別以 `SOURCE_BYTES_DRIFT`、`CHUNK_SHA_CHAIN_DRIFT`、`FINAL_RECHECK_INVALID`、`NATIVE_SHA_CHAIN_DRIFT` exit 2。EP67 包搭 EP68-only live registry，init 回 `EPISODE_CONTRACT_NOT_REGISTERED`，零寫入。兩個新 slot 的 generic App request 均明確 503／`EPISODE_CONSUMERS_NOT_ROUTED`、零 tree 變動，與作者承認的未接通範圍一致。

**反例：v2 對初次接收的包只驗了可自行重封的關係，沒有驗 template→exporter 或 native.files→來源的關係。** 在同組 Wed fixture 做一次完整重封：

- `export-source.py` 換成任意 `print("FORGED EXPORTER...")`，從未執行；trusted template 本身保持原 SHA。
- `native.files=[]`，包內卻有 7 個 sources；source identity 換未授權 owner／project／host，repo physical root 改 `/not/the/authorized/root`，shared revision 改 99999／全零 state SHA。
- 原 research brief 仍綁 source SHA `6252c41b...`、54 bytes；實際來源已換成 SHA `21cefb80...`、64 bytes。只重算外層 manifest rows、chunk、final、native、transport 與 proof 的 SHA。

公開 proof **exit 0／`VERIFIED_NATIVE_V2_RECEIPT_CHAIN`**，真 flow init／status 也 **exit 0**。假包 manifest SHA `df250aa9a93ecfd77b48bb8ad6d01f6365f587965c098d86c88ba005c12bd555`。相同任意 exporter 在 v1 fixture 完整重封後，公開 parser **exit 2／`SOURCE_TEMPLATE_DRIFT`**。

定位：[comparison-package-proof-v2.py:47](../../../tools/comparison-package-proof-v2.py#L47) 只各自比 template 與 exporter 的 SHA，沒有比 exporter 是否等於可信 template／明確衍生結果；`:50` 只比 native 的 identity 欄位，沒有連 native.files 與 manifest/source rows；`:54` 後只比外層來源 SHA，未重驗 brief required_inputs、source-freeze／method 綁定。exporter 的 [第 40 行](../../../tools/comparison-data-export.py#L40) 直接採 request 提供的 shared／identity／repo；parser 又只驗形狀與包內相等。因此輸出中的 `authenticated transport receipt integrity` 不能單靠本鏈成立。

這不是要求遠端密碼學簽章：v1 本來也只是 operator receipt chain，但至少驗 template 衍生與 core/source 綁定。本反例針對 v2 降低了既有可信程式與來源關係的檢查。**限制**：反例是新包／新 flow，呼叫端使用該包 manifest SHA；沒有繞過已初始化 config 的固定 package SHA。未重封的 tamper 仍拒絕，不能把兩者混寫。

## 裁定界線

可保留的觀測只有：lstat 能保護 business state、兩個 slot 的真 exporter／parser／readonly 可執行、粗改 pin 與跨集 root registry 拒絕、未接通 App route 如實 503。F1 仍 RED，F2 零寫入未達，v2 新包來源信任未達，故整包 **REJECT**。

作者 `C08-R1-result.md/json` 已明說 PARTIAL／SAFE RED，author A、真 App B、review／雙臂 gate、nonce／adoption、writer 等仍 EP65-specific 或未證。本輪不把這些 gap 升格為功能交付，也未重跑其宣稱的整套測試數。沒有第三組、沒有正式／Desktop／手機／遠端 transport 驗收；不審或改動另案 0.3 Skill。root 可按自己整合流程處理 rejected candidate，本 reviewer 不自行 restore。

codebase-memory generation `2026-10-07T03:37:38Z` 的 tools scope 為 excluded／missing／not_tracked，已按 skill 做精確 source read／rg fallback；不以 graph 缺節點當不存在的證明。共用環境 check PASS，revision 84、state SHA `a4c0e1ae6ab4498a5daa5a0eec080f766848939e27a0e9bfef0495cccec675d0`。

JSON SHA256：`7840d4788739da5bbff3e17afaedf4ed52347810144537b18bfd37d0a3719749`。probe SHA256：`7077b9ebf710c78dba6cafdfc9b8f52910d932fcfc2935b5ed254eca086e9056`。
