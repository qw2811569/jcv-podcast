# C08-U27-WEB-NORMAL-1｜Claude 雲端 dispatch preflight

**結論：工單規格足夠，尚不可派送。** 這是原票的派送準備，沒有新工單／review／fix／integration；本次未派送、改產品、跑測試或動 Git。

## 必須帶入派送前綴的狀態更正

- **正確 C05 implementation：`task_e_6adafedba91483239d1262b665d5c493`**（root 依 initial recovery receipt 更正）。原工單／optional JSON 的 `task_e_6adafedba91483238fee1602b665d5c493` 是 typo，**不能沿用為派工引用**；本票只加說明，不覆寫原文件。
- `task_e_6adafe217d48832390b22f1dd2e6d8d0` 是舊空 dispatch，也不是 source base。
- C05/C06 R1：Pi thread `ffc1e903-d327-45d2-b82a-cfa01d4f074d`，root 的 cell1977 **仍在 recheck、尚未接受**。不得預填 ACCEPT／CLI 回收／source pins；必須等接受後才碰 freeze抽取／author import，保留 accepted `ensurePublicContext`。
- C03 raw R1：root 已報 **ACCEPT_NARROW，commit `4487b6f3` 已 push**。這是上游狀態參考，短 SHA 不是 C08 的 full base；不重套 C03 seed／R1 patch。

以上為本輪 root 提供的狀態，未另呼叫 Pi／Cloud／Git。原文件的歷史狀態仍保留，但派工須用此更正前綴及屆時 accepted receipts。

## 已具備與缺項

| 項目 | Preflight 結果 |
|---|---|
| 3prod＋3tests、off-default、真 prepare/research/brief/checker、raw3/selfreview、0→1/NOOP/exact-parent/crash-race、D1–D3 WAITING | 原工單已列清楚，不擴 scope。 |
| Claude 雲端可讀上下文 | 工單與 optional JSON 在兩樹相同；四份 desktop 原 audit／authority md/json 只在 integration 存在，**main 缺檔、Cloud 可讀未證**。不能只給相對路徑就當附件已送。 |
| source base／pins | 仍缺 C05/C06 R1接受後的同版 **完整40hex**，以及 accepted SHA/bytes。歷史 audit pins不能充當新source pins。 |
| code seed | **不需要、不得套任何舊 code seed。** 本票從新 accepted base新增兩helper／兩test及抽原author；C08拒收v2、EP65、C03 patch都不可當seed。 |
| 真來源 fixture | 優先沿 accepted base 已有真 prepare/brief/checker tests，在隔離 root 重建；若必要原件不在 base，root才附既有受控唯讀原件＋SHA/bytes，不能補造active/freeze/採用事實。 |

## 原 ownership 必須原樣帶入

Production僅：

- `podcast/tools/lib/podcast-web-session.mjs`（計畫新檔）
- `podcast/tools/lib/podcast-source-freeze.mjs`（計畫新檔）
- `podcast/tools/run-podcast-author-job.mjs`（僅相同semantics抽helper，C05 publiccontext保留）

直接 tests僅：

- `podcast/tools/lib/podcast-web-session.test.mjs`（計畫新檔）
- `podcast/tools/lib/podcast-source-freeze.test.mjs`（計畫新檔）
- `podcast/tools/run-podcast-author-job.test.mjs`

新四檔的「在新base確認不存在」也要核；若已有別人實作不能覆寫。既有author/test與14個唯讀producer/checker/guard的精確pin清單在同名JSON，**accepted state／SHA／bytes全留null**，待root從新fullbase核，不取本機dirty現值冒填。

## Claude 雲端派送包需求

1. root以已驗的既有Claude雲端入口，帶repo/target/ref與完整40hex、正確upstream IDs、C05/C06 R1真CLI/Pi接受與C03窄接受證據；實際dispatch helper與session/task ID屆時記真值，不假造API，不拿本機launcher當Cloud。
2. 以原 `cloud/C08-U27-web-normal-work-order.md` 為唯一正文，先附本preflight狀態更正；原optional JSON與四desktop資料共六個context檔的exactbytes/SHA清單已列同名JSON。約136841 bytes，不需大snapshot。四desktop檔須由root透過既有受控附件／inline／可讀repo方式帶齊並readback；本票沒有複製附件、upload或擴ownership。
3. accepted source以新base為唯一權威；不用舊audit source bytes、rejecteddiff或其他票seed補base。source pin manifest必綁同full40hex，列各檔SHA/bytes／新檔absence，並核C05 publiccontext保全與C03 accepted code未被回退。
4. fixtures只在指定隔離root，沿真prepare/research/brief/freeze/checker；readonly來源若缺，具名SOURCE_GAP/WAITING，不把`okBrief`、手寫通過或active未綁資料當seed。禁止network／模型／credential／active／formal寫入。Cloud缺本機sharedcontext頁時如實missing，不補造本機check PASS或做環境操作。
5. 回收仍用既有真Cloud CLI/native收據：實際session/task、argv/exit、完整完成status、對同base的full diff、owned tests stdout/stderr/exit與source pins，再走原獨立Pi／最多一次同點fix。不得為這張preflight另派review或第二工單。

## Exact待填欄位與停止點

同名JSON的 `root_to_fill` 留空：`accepted_full_base_commit`、accepted source-pin manifest、C05/C06 R1CLI/Pi接受原件、C03 accepted receipt/full commit、repo/ref/Claude dispatch helper、context delivery/readback、fixture來源方式及assigned owner。它們是待填欄位，不是未完成事情的假完成收據。

root在**外部派送文字／受控附件**填實際full40hex，不為追文件自身commit而反覆改tracked placeholder。只有C05/C06 R1接受、新base/pins已核、Claude可讀context已核，才可派原票；目前 `dispatch_ready=false`。D1–D3尚未native不阻原授權staging工程，但必保持各自WAITING，不能因此改role/actor code/tick或新建provider/Drive/HTTP平台。

Done仍僅可review staging工程，不是live接通／帳號installed／recording-ready／formal。Main role文檔、原EP65與v2 REJECT不動；candidate/canonical同lineage及共同0→1上限，不啟第二counter。不動產品source、原工單／optional／audit；本次只新增preflight md/json並鏡像main。
