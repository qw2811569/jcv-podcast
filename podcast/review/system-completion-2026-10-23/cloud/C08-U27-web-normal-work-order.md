# C08-U27-WEB-NORMAL-1｜預設關閉的 web normal staging

狀態：**工單準備完成，未派送；Done 只到可 review staging 工程。** U24 三方合作要求合併 U27「claude網頁版」已授權前向工程，不重問本人；現行 canonical writer、guard、role 與 formal 不變。本票不是 native web 接通、帳號 installed 或 recording-ready。

## 上游真狀態與 dispatch gate

- C05 真 implementation 為 `task_e_6adafedba91483238fee1602b665d5c493`，**Pi REJECT**；C05/C06 R1 尚待接受。
- 原 audit 的 `task_e_6adafe217d48832390b22f1dd2e6d8d0` 是**空 dispatch**，不是 accepted implementation/base。原 audit 歷史不覆寫。
- root 接受 C05/C06 R1、整合後填 `optional-preparation.json` 的 `accepted_full_base`、accepted source pins／回收／Pi receipts。**未填不得把本票當已核 base 派完整三檔施工。** 新 helper 的獨立設計可先準備，但不得同時寫活躍 owner 的 author job。
- 必須等新 full base，才序列抽 source-freeze 與改 author import；保留 C05 `ensurePublicContext` 全部 accepted 改動。不得用舊 HEAD、空 dispatch、未審 diff 拼 base，不開第三個 integration 樹。

## Owner 與上限

root 指派一位 P3 producer/inbox owner。你不是唯一工作者；不 revert／覆寫他人，不共寫 author 檔，不改 main role 文件、P1/P2、credentials、provider、Drive/HTTP 平台、排程、package/workflow 或 formal。

| 精確 ownership | 工作 |
|---|---|
| 新 `podcast/tools/lib/podcast-web-session.mjs` | 共用 staging packet／展開來源、raw3、自審、normal durable 0→1 lineage；沿既有 validator／merge／envelope，不建另一個 inbox。 |
| 新 `podcast/tools/lib/podcast-source-freeze.mjs` | 等 accepted full base 後抽原 freeze 閉包並沿 `freezeBoundMethods`；純相同 semantics，不新增主筆權限或新的 proof。 |
| `podcast/tools/run-podcast-author-job.mjs` | 只改用共用 freeze helper；原 role、launcher、source-freeze receipt、guard／transaction、額度及 publiccontext 語意不變。 |
| 新 `podcast/tools/lib/podcast-web-session.test.mjs` | 真來源、原 consumer、自審／raw3／budget／crash-race fixture。 |
| 新 `podcast/tools/lib/podcast-source-freeze.test.mjs` | 純抽取前後同語意、真 brief／method／source pins、拒絕 drift。 |
| `podcast/tools/run-podcast-author-job.test.mjs` | 既有 author caller 行為與 accepted C05 publiccontext 保全。 |

上限 **3 production＋3 direct test 檔**。報告、有限 probe 來源／argv／全文收據只放 `podcast/review/system-completion-2026-10-23/cloud/C08-U27-web-normal/`，該目錄總量 **≤1MiB**。不複製巨大 source snapshot／完整私有資料包；超限或缺必要 source 原件就具名交 root，不換平台或刪負例騰空間。

## 必做接線

1. **Off by default**：既有 tick 不 import／呼叫 helper，沒有自動掃件／live inbox drop／local model／provider call／active staged/canonical/source-freeze 寫入。只寫明示隔離 output root，拒相對／symlink／alias 到 source、active、其他 repo 或 formal。可唯讀已有效的 source-freeze；缺件回 `WAITING_SOURCE_FREEZE`，不得先凍結 active 原料。
2. **真 producer/consumer**：沿原 prepare→research artifact→brief→freeze/method snapshots→checker。週三 research 一件、週五 research-pack＋兩事件 JSON 三件，經原 research contract／writing prepare 後才產 writing packet。不能手造「已採用」事實、用 `okBrief` 取代真 checker，或以三份寫稿原件代替研究。fixtures 明示 local，不冒充 native；缺完整原件就 `WAITING_RESEARCH`／具體 SOURCE_GAP。
3. **Packet 與 raw3**：真 required-input bytes、brief、freeze、method manifest 的 SHA/bytes 完整 readback，輸出可讀原件與 manifest。raw3 為 `broadcast-script.md`、`title-and-description.md`、`candidate-review.md`；exact UTF8 bytes immutable。程式代算 SHA／填完整性欄／合併唯一合法 self-review fence；四問 answer/anchor、lessons、reviewed_at、blocking findings 與 prose 由實際主筆交，不代簽。
4. **一條 normal budget lineage**：穩定 key 綁 episode／normal-author 工作，不能用 session/request/package/contentSHA 當新額度。r0→一次 exact-parent r1；同 revision/parent/bytes 重試（含換 request ID）NOOP，同一 logical intent 不二次計數；r2、錯 parent／舊 CAS 拒絕。不同 content 也不能靠新 ID 重設。並行只有一個 reservation 可贏；partial/crash 保留 reservation／原件／journal，精確恢復，不刪鎖、不靠重建 status reset。
5. **切換不可第二 counter**：candidate、canonical 預留沿同一 frozen subject/lineage/budget receipt 與共同 0→1 上限。staging 不是另送一份 canonical 新額度。將來受控切換須驗同 receipt／reservation，不能 copy raw 後初始化另一個 counter；若欠 canonical binding 證據就具名 WAITING，不宣稱可採用。本票不啟用 canonical consumer。
6. **維持安全分流**：只交既有 schema 的可 review envelope/plan 與候選收據，不冒稱 ACCEPTED/ADOPTED/READY。當前 inbox role／guard 仍可擋住；不得用 `actor:'code'`／replay 繞過。Normal 不強制 A/B；原 EP65 comparison／兩臂 gates／nonce 本人採用／額度與 v2 REJECT 不動；非 EP65 comparison 回 `GAP_COMPARISON_UNSUPPORTED`，不冒用 EP65。
7. **Native 未具先 WAITING**：D1 private identity/ACL→`WAITING_PRIVATE_DRIVE_IDENTITY`；D2 web 同版來源讀取→`WAITING_WEB_SOURCE_READ`；D3 真 raw3 transport／full readback→`WAITING_RAW3_TRANSPORT`。不假定 GitHub sync 回寫、不以 Artifact demo 或 CLI fixture 證明 native；不讓主持人長期搬檔／抄 SHA。不得為填缺口新建 provider/Drive/HTTP 平台。

## 正反測與命令

全在隔離 fixtures、無 network／模型／credential；不得觸 active／formal。

正測：

- 用完整真 prepare/research/brief/checker/freeze 路徑驗 packet 原件與 self-review/raw3，原 source SHA/bytes readback。新 frozen/accepted 事實只可來自真 producer receipt；fixture 區別 native。
- 同 intent/raw3 重送與新 request ID 均 NOOP；合法 r1 exact parent 只一次；budget/原件/journal 逐筆 readback。
- crash 注入在 reservation/raw3/receipt 邊界，race 兩 consumer 只有一個成功；保留原 reservation 恢復，不重買額度。candidate→切換規劃用同 lineage/common cap；缺 canonical binding 明確 WAITING。
- 原 author 抽取前後 receipt/source-freeze／guard/額度語意等價，accepted C05 publiccontext 保留；現有 role/tick/inbox 未啟用。隔離 output 外的受保護檔案前後 hash 不變。

負測：

- 缺／舊／改 byte 的 brief/freeze/method/source、raw3 缺件／自審不完整／anchor或hash不符、跨集/date/slot/root、output alias/symlink，全 fail closed，不補造原件或 owner／native 證明。
- 新 ID/session/packet/contentSHA 重開 r0、r2、錯 parent/stale CAS、競收／半寫／foreign mutation，均不 reset／覆寫他人 lineage、不清 reservation。
- recording-completed（即使無audio binding）、recording-binding、author/inbox transaction dangling/unreadable、guard BUSY，保留既有保護，不能因 staging mode 繞過。
- D1–D3 缺、假 actor/code/replay、只有 Artifact/GitHub read sync、非 EP65 comparison，均只回對應 WAITING/GAP，不變 canonical success、不擴 EP65 或啟 v2。

計畫執行（本次準備未跑）：

```sh
node --test podcast/tools/lib/podcast-web-session.test.mjs podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/run-podcast-author-job.test.mjs
```

不得 full CI/npm install、呼叫本機模型或改既有測試使 guard/source 紅例變綠；不同 base 的綠燈不可拼成同版通過。

## CLI 回收、獨立 Pi、Done／回退

- root 以已驗的既有 Cloud CLI/launcher 派送；本文件不另造 CLI 子命令。本次**不派送**。回收真 task ID、原 argv/exit、完整完成 status、完整 diff/source hash、owned test 全文／exit 與 accepted full-base pins；空 dispatch／網站顯示／空 diff 不等於實作完成。
- 將 exact 回收 candidate/diff＋本工單送**獨立 Pi review**，查 same source／off-default／3＋3 ownership／額度 lineage／保護／C05 publiccontext 保全。Pi REJECT 保留原件；**最多一次同點修正**後回收同樣 CLI 原件再審。再 RED 或新阻點就封 REJECT＋下一依賴，不另開第三 integration、不拓範圍。
- Done 僅「accepted full base 上的可 review staging 工程＋真 CLI 原件＋獨立 Pi 結果」，D1–D3/native 缺件仍具名 WAITING；不得寫 live 接通／installed／recording-ready／formal。切換另依 same-source/native 驗收與 root 受控整合，不在此默改 role 文檔。
- 回退不啟用 helper；如需撤碼，只對本票 accepted diff 的 helper/import 精確撤回，保留 C05 publiccontext／其他 owner 編輯，不能 whole-file restore 到舊 base。保留 raw3／freeze／budget/reservation／負例／CLI/Pi 收據，不刪鎖、不重寫已錄史。

依據：已封 desktop 原 audit 與 authority-and-staging md/json。新 full base／accepted pins **待 root 填**；歷史 task 狀態只以本輪 root 更正為準，不回寫舊 audit。
