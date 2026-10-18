# EP65 A3/B3 真跨模型工程唯讀審查（Claude）

審查時間：2026-10-18(Sun) 09:47:59 → 10:00:47 +0800；host `jcv-code-dev`，physical cwd 為 pilot；shared-context check PASS r70／`7e608b3b…`。只讀、只在 `review-probes/ep65-ab3/` 寫合成反例；沒有改 production source、部署、碰正式機、Drive、Notion 或 app。

## 結論

- **A3 `ep65-a3-verify.py`：ACCEPT**，範圍限定為「收據完整性的 blocked 狀態驗證器」。沒有 P1。真收據重驗如實 BLOCK；偽造的 diagnostic 到不了任何成功狀態。有 1 個 P2：diagnostic 的內容只靠位元組數綁定，也沒跟失敗 run 綁時間，所以 `native_read_verified=true` 比字面上弱。
- **B3 `ep65-distribution.py`：ACCEPT**，範圍限定為「本機、合成 provider 驗過的分發工具」，不代表 live。沒有 P1。有 1 個 P2：成功收據沒記 provider 身分，假 rclone 也能產出 `UPLOADED_VERIFIED`，外加一個 drive.google.com 網址。
- **ACCEPT 只適用於下表「實審 SHA」。** subject 檔有 4 檔在建檔後（09:47:25）又被改過，開審和結審重算都跟 pin 不符。原 pin 的 bytes 我拿不到，所以**不簽原 pin**。整合前請主責改 pin 成實審 SHA；之後只要再動一個 byte，這份 ACCEPT 就失效。
- **app 入口仍是 PARTIAL。** 只交 ZIP 的話，Claude app 依官方文件沒有可用的讀取路徑，缺口列在下面第 4 節。

## 1. Subject（開審／結審都重算過）

| 檔案 | subject pin | 實審 SHA（快照，開審到結審都沒變） | 狀態 |
|---|---|---|---|
| ep65-a3-verify.py | d7674cfb… | d7674cfb3941ee223aafb15b91c28e5e79152d85cf57847719c07d26ad7af00e | 相同 |
| ep65-a3-verify.test.py | 91a395e2… | 91a395e20453767d273f4ae1219ec9bdae81a2a1f563c98c137f446151eaac59 | 相同 |
| ep65-a3-report.md | 4a125804… | a7c3f75125c1d2817929370dabd84735d8e972f7d4cd0f55ac13b018b215f99c | **漂移**（09:47:35 有改） |
| tools/ep65-distribution.py | 18c09c8b… | ad873c743fcfd10e59ca7b744d9237052cf210e819c031fe996020321b6c10b6 | **漂移**（09:47:32 改了 uploaded:null 語意） |
| tools/ep65-distribution.test.py | 6a0a8967… | 6a0a8967c0629d95b0a2dc7270118aab3456e57e50fdcd4773ca28a482e9cc18 | 相同 |
| ep65-b3-contract.md | fb964eb5… | 0acae961f0dfc040f839d2bcc158c39f9b63be317059e68829cee0a0ea79b742 | **漂移**（09:47:56） |
| ep65-b3-operations.md | b4463336… | 2f92d6e61eaecccde2a37f89a946bd073dc91d5c8e2653c641524f5c3eb49ecf | **漂移**（09:47:56） |
| ep65-r3-app-source-check.md | 6e7fcbb8… | 6e7fcbb873276c87e9044fb4849c8e5066291befe10506460e8045dd986c49ce | 相同 |

pin 住的 test 檔已經斷言 `uploaded is None`。原 pin 的 distribution.py 是改語意前的版本，所以原 pin 那一對組合本來就不是同一版驗收。整合樹 `jcv-podcast.worktrees/ep65-flow` 的兩份 code 跟實審 SHA 相同。相依檔：共用 helper `ep65-package-proof.py` 為 5331f966…（等於 B2 交付版），export template 沿用 pilot 的 `ep65-data-export.py`。快照在 `review-probes/ep65-ab3/snapshot/`。

## 2. 測試（實審版本，本機）

- A3 verify 12/12、A2 export 34/34、operator 12/12，合計 58/58、0 skip，跟 A3 報告一致。log 在 `review-probes/ep65-ab3/a3-*-test.log`。
- B3 distribution 27/27 OK（`b3-distribution-test.log`）。**全部是合成 fake provider**：同一個 python 假 rclone 自己回 `drive` 和 `SYNTHETIC_FILE_ID`，不證明 live。
- 真 A3 收據重驗（`a3-real-drift-reverify.json`）：exit2、WAITING_SOURCE＋BLOCKED_CONTEXT_DRIFT、local r70 對 remote r69、缺 5 個 CORE、blockers 為 SHARED_CONTEXT_DRIFT 與 EP65_NOT_REGISTERED，frozen 與 recording_ready 都是 false。沒有造出 ready 狀態。
- 反例腳本：`review-probes/ep65-ab3/a3_probes.py`、`b3_probes.py`；結果在 `a3-probes-result.json`、`b3-probes-result.json`。

## 3. 發現（依嚴重度排序）

### P1：無

A3 三個分支都到不了 `frozen_package_verified=true`，只有共用 helper 全鏈通過才行。B3 的唯一遠端寫入前後都會全鏈重驗；成功前要做完整下載 SHA；斷線時回 `uploaded:null`。Notion 只輸出 patch。我找不到能讓 A3 或 B3 宣稱「已凍結／已上傳／可錄」的真反例。

### P2-A3-1：diagnostic 內容只靠 outputBytes 綁定，也沒跟失敗 run 綁時間

- **根因**：既有 operator 的 transport 收據只記 `outputBytes` 和 `sourceSha256`，沒記輸出的 SHA。正常分支另有 collect 當下寫的 `source-manifest.json native_sha256`，diagnostic 分支沒有對等的東西。verifier 也沒比對 transport 的 `at`／`name` 跟 `observed_at`，以及失敗 run 的 transport `at`。
- **最小反例**（A3-1）：把合成 diagnostic 的 `observed_at` 改成 2026-01-04、remote revision 改成 11，再用空白補回原長度。verifier 照收，回 `native_read_verified:true`、WAITING_SOURCE、exit2。A3-2：改成全部 CORE 都在、EP65 已登錄，回 EXPORT_BLOCKED／exit2。所以**到不了成功**，「偽造 diagnostic 不能說成功」這條成立。
- **producer-consumer 影響**：D3 和主責讀到的 `observed_at`、`remote_profile`、`missing` 可能來自過期或被改過的診斷，例如修 autosync 時看錯 revision。狀態仍是 BLOCK，所以不會放行；但 `native_read_verified` 這個名字比實際強。
- **建議**：diagnostic 收集時另寫一份 SHA sidecar，比照 source-manifest；並要求 `|transport.at − observed_at|` 在小範圍內，且 diagnostic 的 at 不早於失敗 run 的 at。不必放寬任何 gate。

### P2-B3-1：成功收據沒有 provider 身分，假 provider 產出的收據跟 live 分不出來

- **根因**：`listremotes --long` 的 type 檢查、file ID、下載內容，全部來自 config 指定的同一個可執行檔，它對自己作證。收據只有 config_sha（間接含 binary 路徑），沒有 binary SHA、`rclone version` 或 remote type。
- **最小反例**（B3-1）：測試用的假 rclone 回 `UPLOADED_VERIFIED`，`file_url=https://drive.google.com/file/d/SYNTHETIC_FILE_ID/view`。收據 16 個欄位裡沒有任何 provider 身分欄位。
- **影響**：這正是「27 綠不是 live」最容易被誤引用的地方，有人拿合成收據就能說已上傳。
- **建議**：收據加上 binary 的 SHA256、`rclone version` 第一行、remote type 與 config 路徑；`file_id` 有 SYNTHETIC 字樣時直接拒絕。這仍然不是遠端簽章，但能讓審查者一眼分辨。

### P3（不擋，建議順手修）

- **A3-3**：正常 WAITING 分支沒把 `missing` 釘到 CORE。`['../../../etc/passwd']` 或字串 `"x"` 都能拿到 exit0／WAITING_SOURCE。真 exporter 不會產出這種值，所以屬於縱深防禦：檢查 `missing` 是 list、是 CORE 子集、順序跟 CORE 一致。
- **A3-4**：失敗原因用子字串比對。`ValueError: SHARED_CONTEXT_DRIFT_SOMETHING_ELSE` 也會被當成 drift。建議改成比對最後一行完全相等。
- **A3**：frozen 分支載入 helper 時沒對預期 SHA（5331f966…）做 pin，只在 evidence 裡記錄。consumer 需要自己比對。
- **B3-3**：canonical 輸出保護只看「正在執行的那份程式」所在的樹。從整合樹執行同 SHA 程式時，`/home/chenkuichen/app/jcv-podcast/podcast/data/…` 和 `jcv-podcast-formal/podcast/ep65/…` 都會被放行。寫入是 create-only、不覆寫，所以要操作失誤才會出事。建議把 canonical repo 路徑和 formal worktree 都列進禁止清單。
- **B3-2**：本人從瀏覽器複製的常見網址形狀會被擋：帶 `?usp=sharing` 回 FOLDER_ID_INVALID，`/drive/u/0/folders/` 回 FOLDER_URL_INVALID。這是安全方向的失敗，但操作清單要寫明「去掉 query／u/0」，否則 10/20 當天會卡。
- **B3-4**：從共用頁列的中文入口 `/home/chenkuichen/app/韭菜之聲/…` 執行 prepare 會回 SYMLINK_FORBIDDEN，因為 tool 自 pin 用的是沒 resolve 的 `__file__`。安全方向；文件要寫只能用 physical path。
- **B3 可操作性**：provider 的 stderr 一律不輸出（為了防 token 外洩，這個方向對），但真登入失敗時只會看到 `PROVIDER_COMMAND_FAILED`，完全沒線索。建議另存一份 0600、去除秘密的本機診斷檔。
- **B3 沒 live 驗過的相依**：`--drive-env-auth`、`--drive-skip-shortcuts`、`lsjson --stat` 等旗標需要夠新的 rclone，工具沒有 `rclone version` 下限檢查。根目錄 stat 本來就證明不了 folder 存在或有權限：錯但可存取的 folder 抓不出來，中文 folder 名也沒在遠端驗過，只能靠本人給的 URL pin。「無權限／根目錄錯置都 exit2」也還沒在真 Drive 驗過。
- **B3 冪等邊界**（已核，屬設計限制）：同一個 prepared 目錄有 flock，但兩個不同 prepared 目錄的 deterministic ZIP 會同名。並行上傳可能在 Drive 產生同名檔，之後兩邊都會被 REMOTE_DUPLICATE 擋下，需維持單 writer（文件已寫）。收據在而遠端被刪時，重傳會因 file_id 不同而永久 EXISTING_RECEIPT_CONFLICT，要換新的 prepared 目錄才能恢復。跨主機的 zlib 版本差異可能讓 bundle SHA 不同。
- **B3 惡意輸入**（已核，通過）：config 的重複 key、NaN、未知欄位、正式 DB、remote 名稱都會被擋；argv 沒有 shell 注入，folder_id 以帶 `-` 開頭也只會被當成值；ZIP 的成員名、目錄、symlink、大小、zip bomb、重封包都會被 proof 重放擋下；`.prepare-*` 殘留會回 PREPARED_UNDECLARED_FILE（文件已寫）。D 端讀 `config.writer.candidateDatabaseId`、拒正式 DB（比對時忽略 dash，但大小寫有差；B3 已強制小寫，所以兩邊合起來仍會擋），跟 B3 的 patch 形狀一致。

## 4. app 實際缺口（不假定已接通）

官方文件 2026-10-18(Sun) 讀取，依原文：

- **Drive connector**：「Read Sheets, Slides, PDFs, images, and MS Office files」「Search and retrieve Google Docs」，而且只擷取文字。**ZIP、.md、.json 都沒列在內。** 所以 B3 上傳的 `package.zip`，app 沒有已證實的直接讀取路徑。
- **手動解壓後上傳到聊天**：每個聊天上限 20 個檔案，支援類型列了 PDF／DOCX／CSV／TXT／HTML／JSON 等，**沒列 ZIP、.md、.py、.bin**。真包的 sources 可能到 256 檔（A2 容量測是 143 檔／80,740,352 bytes），遠超過 20。method snapshot 是 `<sha>.bin`，研究包是 `.md`。
- **Project 檔案**：數量不限，但每檔 30MB，而且總內容要塞得進 context window；80MB 等級的原料塞不進去。
- **ZIP 本身混了證明附件**：合成包 18 個成員裡只有 7 個是 sources，其餘是 chunk、final、transport 的 `.json`／`.py`。真包的 chunk 收據約 200 組，對 app 讀者是雜訊。ZIP 也不含 `local-check.json`，下載後不能用 A3 verifier 重驗，只能用 B helper。
- **身分綁定會斷**：app 沒辦法重算 SHA。本人把個別檔案拖進 app 之後，「這份稿是根據哪一個凍結 manifest」只能靠人記，B2 intake 需要的 manifest hash 連動要另外補。

缺的是一個「app 可讀的資料入口」。例如：從同一份已驗證的包，產出少量 app 支援格式的閱讀版（Docs 或 PDF／TXT，檔數在 20 以內，帶 manifest SHA 頁首），再加上真 app 實讀收據。在這之前，B3 只能算「儲存傳輸」完成，不能算「寫稿入口接通」。

## 5. Limitations

- 沒有 live rclone、Drive、Notion、app、正式機。B3 的成功路徑全是合成 provider。ownerFolder 和候選 DB 未提供，`gws`／`rclone`／`drive` 在本機都不存在，所以沒驗登入、權限、folder 身分、真上傳下載速度與 600s timeout 的餘裕。
- A3 frozen 分支只用合成全鏈驗過。真 EP65 尚未登錄、5 個 CORE 全缺、正式 r69 對開發 r70，所以沒有真凍結包、真 chunk 傳輸時長和可用性的證據。
- 驗證模型只是收據完整性：不是遠端簽章，也防不了同 UID 的人偽造，跟契約一致。上面的反例都是「同 UID 可寫本地收據」的前提。
- 本審只看上表 8 檔和必要相依（package-proof helper、export template、operator、native-read template、D 的 candidateDatabaseId consumer 兩行），沒審 C／D 線施工中的檔案、P2，也沒跑全 repo CI。
- 開審時磁碟剩 21G（92%）。probe 目錄 140K，沒有產生大檔。
