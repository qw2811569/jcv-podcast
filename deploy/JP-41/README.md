# JP-41：drive-feed 只修大寫副檔名（部署卡草稿）

施工 base：`ha/qop28-a-drive-api` @ `d63b963e`（正式機 drive-feed 現行版），不是 release，也不是 JP-39 分支。本卡是草稿：安裝要本人同意，週三、週五 15:00–19:30 不安裝、不讀正式根。安裝方式照 [drive-feed-install.md](../drive-feed-install.md) 的 mac-mini 段，本卡只寫這次的差異。這張沒過就不裝；12/17 只裝容量那張（JP-40）時，本卡整張略過。

## 為什麼

原件副檔名是大寫（例如 MOPS 的 `.PDF`、`.PPTX`）時，reader 會當成 `SOURCE_PATH_ESCAPE` 整輪停掉；就算沒停，MIME 也會對不上（`.PNG` 被當 `text/plain` 送進 inbox）。

## 改檔摘要

**憑證、通知、容量：都沒碰。** 不改 `send-ops-alert.mjs`、不改任何上限。

| 檔案 | 改了什麼 |
|---|---|
| `podcast/tools/lib/drive-session/formal-reader.py` | `extension()` 小寫後再比對：`add_raw` 的 Mac 副檔名白名單、`read_source_batch`、brief 引用、前集實錄收據的 `.json`、補充原件、圖卡路徑規則。補充原件 pattern（`event-*.json`、`calendar*.md` 等）原本的 glob 一字不改；大寫副檔名變體只從該層目錄的不跟隨連結描述符列出（`list_directory`），檔名用同一個 pattern 比對、層級不變，只放寬副檔名大小寫。同名大小寫變體：小寫原件是權威，沒有小寫才接受**唯一**變體，兩個以上不取、記 `:extension_case_ambiguous`。圖卡的每週對帳單 data 改由已驗證的目錄描述符列目錄（`list_directory`，和 `open_original` 同一條不跟隨連結的 walk），不依路徑 `os.listdir`。brief 的 `.ppt/.pptx`（任何大小寫）照原本的檢查全部跑完（控制字元、巢狀隱藏路徑、原件與父目錄 symlink），再用同一條不跟隨連結的描述符 walk 確認是一般檔案（`verify_unopened_original`），通過後才列進 snapshot 的 `not_transported`，不開檔、不傳；brief 點名的簡報一律當必要件，缺件、symlink、非一般檔直接停，不會變成「可選缺件」。brief 精確引用大寫變體時同樣過小寫權威（`SOURCE_EXTENSION_CASE_AMBIGUOUS`）。週五 `sector-board` 排除與 route／raw-scan 的 SHA 釘選辨認改看小寫副檔名，`.JSON` 繞不過。固定名稱權威檔（`deliverables.json`、`weekly-scorecard-delivery.json` 等）小寫不在時找唯一的大小寫變體，兩個以上列 gap。`open_original` 只把原本的目錄 walk 抽成 `_open_mac_directory`，守門內容不變。 |
| `podcast/tools/lib/drive-session/card-materials.mjs` | 新增共用的 `extensionOf`、`notTransportedOriginal`、`caseAuthority`。圖卡 HTML／圖片／JSON／CSV 判斷、deliverables 宣告的圖檔、系列目錄原件、每週對帳單 data、MIME 都用小寫副檔名；大小寫變體同上規則（小寫權威、唯一變體、多個列 gap）。圖卡 JSON 引用到簡報時不收，記 `reference_notes` 的 `NOT_TRANSPORTED`。固定名稱權威檔小寫不在時讀唯一的大小寫變體。權威檔照舊嚴格 `json()`。 |
| `podcast/tools/prepare-drive-session.mjs` | 從 card-materials 取同一條規則：`routedOutsidePacket` 納入簡報（`drive-batch-plan.mjs` import 同一個函式，所以收據列 `NOT_TRANSPORTED`，不會 MISSING）；產生 upload manifest 時同一條規則也擋（snapshot 裡就算帶了簡報 bytes 也不排入）；`keptOutOfInbox`、MIME、前集 `.MD/.TXT` 過濾、對帳單 data 檢查都比小寫副檔名。readiness／manifest 多一個 `not_transported` 清單，START-HERE 多一段「未傳原件（簡報，C-P4-01）」；**不**加進 gaps，所以 READY 不會因為有簡報變 READY_PARTIAL。brief 的簡報只有在 reader 的 `not_transported` 清單裡（也就是檢查過）才列不傳，否則是核心缺件、NOT_READY。snapshot 同一原件帶兩個大小寫變體直接拒（`RAW_SOURCE_EXTENSION_CASE_AMBIGUOUS`）。週五 `sector-board` 不分副檔名大小寫都走封包外。 |
| `podcast/tools/drive-cycle.py` | `card_material_rows` 的副檔名小寫後才查 MIME 表；表本身不變（簡報不在表內，照舊拒）。 |
| `deploy/vm-runtime-manifest.json` | 上面兩個列在 VM manifest 的檔案（formal-reader.py、card-materials.mjs）的新 SHA。 |
| 測試 | `formal-reader.test.py` 加 `UpperCaseExtensionTest`（真的 Mac 分支跑在測試卷上），`card-materials.test.mjs`、`drive-session.test.mjs` 各加 JP-41 測試。沒有新增測試檔，CI 設定不用改。 |

不變：B 類守門一處都沒放寬（防重複上傳、UNKNOWN 不重送、SHA 讀回、日期／路徑／symlink 檢查、圖卡權威檔嚴格 `json()`）；容量上限、通知路徑不變；inbox 檔名照舊保留原副檔名大小寫。

## 驗證（本機，head 見 PR）

- 單元測試：`.PDF`、`.PPTX`、`.ppt`、`.Png`、`.HTML`、`.JSON`、`.MD`、`.CSV` 混在真實檔名；JP-39 三輪踩過的六個坑各有負件（簡報路徑檢查照跑、symlink 指外的 `.PPTX` 拒件、upload manifest 實際輸出也擋、目錄只從描述符列、`.json`＋`.JSON` 取小寫且壞的小寫照樣嚴格報錯、兩個變體並存不取、前集 `.MD/.TXT` 照過濾、pattern 名稱限制不放寬）；Codex 第 1 輪的 5 blocker／1 major 各有負件（未驗證的簡報不算不傳、缺件／斷 symlink／FIFO 簡報停、補充原件的 symlink 目錄不列、週五 `.JSON` sector-board 與錯 SHA 的 `.JSON` route、精確引用繞權威、固定名稱權威檔的 `.JSON` 變體）。同一組測試跑在 base `d63b963e` 上會失敗（reader 12 測試全紅、圖卡 4/5、封包 7/7）。
- `.json`／`.JSON` 並存的測試需要大小寫敏感的檔案系統（正式 SSD 卷就是 Case-sensitive APFS）；TMPDIR 在大小寫不敏感的卷時該測試明確 skip，不會假過。
- dry run（只讀複本放 worktree `.tmp/dryrun`，正式根只讀、用 APFS clone 複製）：EP79 brief 不改寫，registry 取 12/9 run snapshot 裡 brief 釘住的那份。
  - A（EP79 原樣）：base 與 JP-41 的 snapshot 191 檔、upload 177 列、圖卡 31 檔、gaps 全部相同。
  - B（brief 不改，集目錄混入大寫副檔名）：JP-41 多收 `.PDF`／`.JSON`／`.MD` 三檔、MIME 正確；既有小寫 `…-data.csv` 在時，新加的 `.CSV` 變體不取（小寫權威）；其他完全相同。
  - C（brief 多引用一個 `.PDF`、一個 `.PPTX`）：base 整輪 `SOURCE_PATH_ESCAPE`；JP-41 收 `.PDF`（application/pdf），`.PPTX` 列 `not_transported`、不進 upload manifest。

## 安裝步驟（草稿，本人同意後才做）

1. 確認 PR 同 head CI 綠、Codex 審查 0 blocker／0 major，記下最終 head SHA（以下稱 `JP41_SHA`）。
2. 時間檢查：不是週三、週五 15:00–19:30。
3. 若同一次也要裝 JP-40（容量），兩張都是從 `d63b963e` 分出來的：先由主控決定合併順序，在合併後的 head 重跑同 head CI，再以那個 SHA 安裝；不要分兩次各裝一個分支。
4. 在乾淨的來源工作樹照 drive-feed-install.md 跑乾跑，`--release-sha JP41_SHA`、`--unit-output` 指到隔離目錄；比對新 plist 與現行 plist，只應有 release 路徑／pin 與 SUMS 的差異。
5. 備份現行 plist 與現行 release 目錄的 pin（`d63b963e…`），不要刪舊 release。
6. 由 HA 依 drive-feed-install.md 實裝新 release 與 plist（取得目錄身分 pin），再跑 wrapper `--probe-config`、`--probe-launch`，兩個都要 `OK`／`VERIFIED_ONLY`。
7. 下一個週三或週五 15:35 照常跑；跑完看 run 目錄的 readiness.json：有簡報時 `not_transported` 會列出，START-HERE 有「未傳原件」一段；收據的那幾列是 `NOT_TRANSPORTED`。

## 退回步驟（草稿）

1. 時間檢查同上。
2. 把 plist 換回步驟 5 備份的 `d63b963e` 版本（release 路徑與 pin 一起回到舊值），`launchctl` 重新載入同一個 label。
3. 跑 `--probe-launch` 確認回到 `d63b963e` release。
4. state、runs、ledger 不動、不刪。退回後大寫副檔名的原件會回到舊行為（brief 引用就整輪停），要等這張重裝。
