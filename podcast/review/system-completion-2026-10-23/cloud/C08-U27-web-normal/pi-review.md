# C08-U27-WEB-NORMAL-1：獨立 Pi review

## 結論：REJECT

這是原授權 staging 施工的唯一一次獨立審查，不是 I3。**存在三個以真 exports 重現的語意違約，及一個週五 producer／來源驗收阻點。** 不以 owner 已揭露限制代替合約通過。只交 root 一次同點 R1 的最小範圍；本次沒有修 source/test、放寬 requirement、派工或啟用平台。

## 來源與完整性

- Physical cwd：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023`；host：`jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。shared context check：PASS，revision84。
- Root HEAD：`a5d11be8a10076a549f5e312b196e825bb7bc35d`。只以本票六檔 pins 判定候選，不把 C10／Skill0.4.1／C14 WIP 當污染，也未還原它們。
- accepted base：`4007ccae9346d9bab18d9ca03f5e3fd75c13f62d`；native head：`103bfee968ce398723728c4409a04098a7793ca2`；branch：`claude/c08-web-normal-staging-6r1bfh`；session：`session_01WMUanK3mCk1bCHnEzaNASp`。
- 已讀 work order、optional、actual manifest、root source/context verification/recovery、Pi handoff md/json、owner result md/json、兩份原 stdout，以及既有 desktop route／authority-and-staging md/json。舊 optional 的 `root_to_fill` 實際仍 null；採 actual manifest 的 exact base／更正與 recovery 原件為準，不因歷史字樣削弱七項要求。
- `integrity-before.json` 對回收 **6 source＋13 owner evidence 全部19項 bytes/SHA 相符**。完整 `native-full.diff`：413639 bytes，SHA256 `f6e4a8b4ac7177dd48366f511eb03bd9ba8eaa1cc5786f0cb69454ceac910ae7`。
- 前後保護盤點9948個現有 tracked／可見 untracked 檔及票內舊原件，**changed=[]**；快照 `/tmp/c08-pi-before.json`，SHA256 `4f999b49745b872fa55357c8bb77d59a9e8566103dfe845b99be18adc8644f4e`。不宣稱掃遍外部 checkout／ignored runtime。G2 自身 fixture 原始 source tree 前後 hash 亦相同。
- 無適用此 worktree 的 graph。既有 2026-10-07 graph 對六路徑皆 excluded/missing/not_tracked；已改讀 exact source，不拿 graph 缺節點證明不存在。

### 六檔 pins（均吻合，審查未變）

| 路徑（`podcast/tools/` 下） | bytes | SHA256 |
|---|---:|---|
| `lib/podcast-source-freeze.mjs` | 7886 | `bfd573339d94c2094384b3c613d052198b968040fac1eb94192a2a204e939c7e` |
| `lib/podcast-source-freeze.test.mjs` | 16710 | `781daf353028b43afd52229c4e4f7025a576c4c2a0e03290e8f31fd6b4266fc4` |
| `lib/podcast-web-session.mjs` | 41917 | `af43a5779c3f143f27c6309912c39478245a32402baff40528fe5f43dd7d54f8` |
| `lib/podcast-web-session.test.mjs` | 62903 | `cb8a83414661119b3bbab98939fec12e6ada67675304ba6b3b72adaa29c1fadc` |
| `run-podcast-author-job.mjs` | 85115 | `9d20d1cd81c3990604e31f4638d714f2fca400ad4448a1e76c34ed3883c158dc` |
| `run-podcast-author-job.test.mjs` | 144391 | `2bad44f47cfc12591bd628cd55cbc9527b922c2645c0440b3e9de548101f586f` |

## 實際測試，不拼成全 CI

| 原件／本次組別 | 實際結果 | 邊界 |
|---|---|---|
| Owner 原 planned raw command | 140 tests，139 pass，1 fail，exit1 | `PODCAST_WORKSPACE_ROOT_UNSET` 的既有 launcher fixture；原件不改判。Base 只有 owner 摘要，未冒稱完整 base TAP。 |
| Owner isolated routing | author123＋helper17 全通過，exit0 | 原 stdout/stderr/exit 保留。 |
| **本次 G1，唯一執行** | **author123/123，helpers17/17，exit0** | Node v24.13.1，實際 ℹ spec 計數；cancel/skip/todo均0。使用原票內 driver，真 `test-isolated-runtime.mjs` exports；author withWorkspace，helpers withoutWorkspace，無 filter/skip。 |
| **本次 G2，唯一執行** | **8組，5 pass、3 fail，exit1** | 失敗就是 B1–B3 的合約反例；未修改 probe 重跑。完整 stdout 62049 bytes／stderr／exit 留存。 |

G2 只復用 owner `genuineEpisode` 的 LOCAL SYNTHETIC 上游 fixture 與合成主筆 raw3；**沒有傳入 briefChecker/stagedChecker/inspect mock 或 stubVerifier**。週三走真 build/write brief、freeze、method、handoff、內容／自審 checker。這是獨立設計的操作與斷言，不是獨立取得的 native 原料。

- G2-1/2/3：跨 roots、錯 parent retry、foreign derived/receipt/subject，分別保留三份失敗。
- G2-4：缺 answer、packet bytes drift、raw3 drift 拒絕；正常稿成功。packet70 originals；另讀 fixture 比對，research brief49項 required inputs 全在 packet，writing50項。
- G2-5：guard BUSY、錄完狀態、dangling inbox/author transaction 阻擋；comparison GAP、D1/2/3 WAITING不變，output空。
- G2-6：**真 Node child 在 reservation 後 SIGKILL**（status=null、signal=SIGKILL，兩個 streams空），新內容先拒絕，原 raw 精確續接且只一份 reservation。手動截斷 reservation 為 `{` 後 fail closed、原 bytes保留；此截斷不是斷電恢復證明。
- G2-7：兩個真 Node processes 在 before-reserve barrier 同時競收，同 root 一成一敗、一份 r0。
- G2-8：直接呼叫真 Friday event validator 得8個 schema/date/status/source_register/events 錯誤；真 selection producer 因 fixture 缺 policy source 具名 SOURCE_GAP。**沒有拿缺件 fixture 當 native，也沒有把這一組標成完整 Friday 正例。**

所有 G2 fixture 留 `/tmp/c08-pi-G2-JqxGuI/`；週三原料 `/tmp/cowork-brief-wed-r4sjfV/docs/self-media/podcast`；週五原料 `/tmp/cowork-brief-fri-CZ592H/docs/self-media/podcast`。關鍵 reservation/receipt/journal readback 已嵌入 stdout，不在票內複製大包。

另一次唯讀 metadata 稽核 `pi-review/static-audit.py` 因讀錯 manifest key `source_manifest`（實際是 `source_pin_manifest`）exit1；全文 stderr/argv/來源保留，**未改寫、未重跑，也不引用其未輸出的檢查作為通過證據**。這不是第三組測試，沒有呼叫 producer／checker；不混入 G1/G2 計數。

## 阻斷 findings 與唯一 R1 範圍

以下行號均為本候選 `podcast/tools/lib/podcast-web-session.mjs`，不是要求修改其他票。

### B1｜高：outputRoot 是實際 budget namespace，換 root 可買第二份 r0

**位置：383–388、491–508、624–638。** `normalSubject` 字串雖穩定，reservation 的唯一性只在 caller 的 stagingRoot 下成立。stage 完全不核已綁的共同 authority；plan 也只看 caller 提供的 roots。

**原反例：`G2.stdout:2`，G2-1失敗。** A root 先合法 r0→r1 額滿，B root 以同 subject／相同 packet content identity、不同 raw內容與新ID仍成功 `CANDIDATE_STAGED_FOR_REVIEW` revision0。兩 root readback 都有各自 reservation。事後列兩 roots 才 `REJECTED_SECOND_COUNTER`；只列 B 又 `WAITING_CANONICAL_LINEAGE_BINDING` 且仍剩一次。不是 preventive shared cap。這也獨立確認 owner test1108的原缺陷，且更強：A 已耗盡仍可重開。

**最小 fix：** 只在本 helper 與其 direct test，讓 subject 綁**受核固定、隔離的唯一 lineage authority／binding**，所有 stage/readback/plan 在同 authority CAS；outputRoot 不能自選 counter。未具該 binding 必須先 WAITING、零 reservation；不得寫 active source/canonical 來補綁、不建平台，也不能要求 caller 枚舉所有 roots 才安全。canonical consumer仍不啟用。

**R1必要正反測：** 同 subject A耗盡後，B／改request/session／改packet或source版本／改content均不能新r0；packet可另存但不得另買budget。合法既有binding的r0、exact retry、一次r1仍可續；跨root兩process race僅一個authority reservation。plan漏列root不可隱藏或重算共同cap；無binding在任何寫入前WAITING。

### B2｜高：同 bytes retry 跳過 exact parent/CAS

**位置：496–509。** `sameIndex` 只比 raw3 digest；命中即用既有 revision，略過所有 parent檢查。

**原反例：`G2.stdout:3`，G2-2失敗。** 新 r1 的錯parent確實拒絕；合法r1完成後，原r1 raw3配`parentDigest='0'.repeat(64)`卻回 `NOOP_SAME_INTENT`。合約要求同 revision/**parent**/bytes才能NOOP，錯parent／舊CAS不能以重送繞過。沒有因此增加counter，但仍是明文CAS違約。

**最小 fix：** known-intent branch亦核reservation的exact parent（r0必須null，r1必須原r0 digest），先拒錯／stale parent，再談NOOP／crash resume。

**R1必要測：** 正確r0/null與r1/exact-parent換ID重送NOOP；r0/non-null、r1/null、錯hash、舊parent即使bytes完全相同也拒絕，原budget/raw/journal不可被改造成成功。合法r1僅一次、r2仍拒絕。

### B3｜高：完成後不驗 derived／receipt／subject 完整性，foreign mutation仍回成功NOOP

**位置：414–425、553–570、599–638。** existing subject只驗id/key；existing receipt只比raw digest/revision；derived完全不讀。readNormalLineage／plan也不驗receipt綁reservation與derived的hash，而是對讀到的receipt重新hash。

**原反例：`G2.stdout:4`，G2-3失敗。** 三個獨立root分別：(a) envelope script改成`FOREIGN MUTATION`；(b) receipt.reservation_sha256改成全0；(c) subject.cap.max_revision改99。真stage retry三者全回 `NOOP_SAME_INTENT`，舊成功receipt照回傳。tampered bytes雖保留（正確），卻沒有fail closed（錯誤）。(c)不會把程式常數cap改99，這裡不誇大為已獲99輪；(a)/(b)已足以破壞可review／共同lineage證據鏈。

**最小 fix：** 同一唯讀 validator用於stage retry/r1前置/readback/plan：exact identity/schema/cap、reservation及raw3 metadata、receipt→exact reservation bytes、envelope/merged實際bytes→receipt hash均需一致；已完成缺檔／漂移須拒絕且保留現場，不重寫舊原件、不把現有壞receipt重新hash當有效。

**R1必要測：** 三個原反例，加missing derived／merged bytes drift／receipt parent/packet/subject/cap drift；NOOP、r1前置、plan均拒絕；未改版正常NOOP/plan仍成功或named WAITING。合法partial recovery須與完整後foreign mutation分清，不憑receipt存在就放行。

### B4｜高，source／驗收阻點：Friday只數三檔並核bytes，沒有驗原research→promotion contract

**位置：197–211、233–245；對照原 `run-cowork-handoff.mjs:214–223`、`promote-friday-events.mjs:199–231`。** handoff inspect的staged research checker只驗research-pack headings；web helper只readback兩事件bytes，最後只比research-pack與writing input，不驗兩事件內容及staged pair與已綁canonical pair是否為同一對。原writing prepare會做promote的真pair validation，但**「有writing brief」不是已執行該步的可驗證收據**；直接build/write brief亦可產出它。

Owner test639／824用stubVerifier、兩事件僅`{episode:...}`而仍產候選，是原缺陷的受限重現，不能算完整真producer正例。本次G2-8以真validator獨立確認同一類fixture8項語意錯誤；真selection producer缺policy原件而未成功。**未宣稱取得default checker的完整Friday positive或全鏈反例**；阻點是source未核此contract，加上必要真Friday驗收確實缺席，不是「缺native帳號」。

**最小 fix：** 本helper在SOURCE_READY／packet/reservation前唯讀復用原Friday pair語意與promotion/binding驗證：research三件必須真過原contract，兩事件staged/canonical/required-input互相exact綁定；不補寫／不升格active來源，缺件WAITING／SOURCE_GAP。直接test補受控完整Friday原件與真selection producer／真writing prepare／真checker正例；不得stub驗證器、手寫adopted收據或只存在三個檔案就算成功。

**R1必要測：** 真有效週五3件通過；缺任一／invalid schema/date/roster/source register／兩件分別合法但不同版／staged與canonical或writing binding不一致均在packet/reservation前拒絕；週三1件不回歸。full prepare fixture若缺原件須列具體gap，不能把stub fixture綠燈交作替代，也不要求native平台實裝。

## 其餘七條核對與能力缺口（非REJECT藉口）

- **Off-default／隔離：通過本次有限source/fixture審查。** 真入口`enabled===true`；tick/inbox/author/handoff不import web helper。拒相對、symlink、repo/來源重疊，未投live inbox／啟模型／網路。只寫自身/tmp與本票新review。
- **Packet／raw3／自審：** 真bytes/SHA展開、完整research inputs與唯一fence、四問/anchor/lessons/time/findings要求及raw3不可變有G1/G2證據；不是證明真Claude web作者身份。B3的完成後derived/receipt檢查另列不混淆。
- **Pure extraction／C05：有限接受此子項。** 直接讀accepted base→candidate的author diff，變更僅freeze import/閉包替換；原safeFile解析位置、record時機、錯誤類別注入、receipt key/order、IMAP refs、rollback、atomic寫法對應保留。G1含freeze fresh/reentry/drift/rollback等價測、原author caller；C05兩region SHA測試通過：`87a126069e860791091881d18c398c4647a4ee90825df9c9a245124f1d957783`、`6eec1ab99f4bdf562a015d1def588e46855da6e991804b98639df22520e2487f`。IMAP仍只有source等價，無獨立IMAP runtime fixture；不提升owner mutation-check敘述為本次實跑。
- **Crash/race：** G1原exception/raw/receipt邊界＋G2真SIGKILL一邊界與真process race有效；不等於寫檔中每個byte／directory fsync／斷電全durability證明。截斷reservation保留且blocked，沒有宣稱自動復原截斷JSON。
- **EP65／已錄／guard／transaction：** G1分流及G2保護保留；本次未碰實際EP65或已錄稿，未復活v2，也不以actor/replay繞原guard。
- **D1** `WAITING_PRIVATE_DRIVE_IDENTITY`；**D2** `WAITING_WEB_SOURCE_READ`；**D3** `WAITING_RAW3_TRANSPORT`。缺帳號／ACL／web讀來源／真transport證據不是本票必須另建平台的理由。
- **Canonical** `WAITING_CANONICAL_LINEAGE_BINDING`；本票不要求實裝或啟用canonical consumer。REJECT B1針對目前candidate可重買counter，不是因為缺canonical consumer。將來cutover必須核同一受控authority／reservation／receipt與cap。

## 交 root 的下一步

只可另派**一次同點R1**：`podcast/tools/lib/podcast-web-session.mjs`＋同名direct test，處理B1–B4並保留上述正反例。無須改source-freeze／author／C05、role/tick/inbox、requirements、平台或其他票。保持D1–D3／canonical binding具名WAITING；未具staging authority binding先零寫入WAITING。回收exact pins/diff與所有失敗原件，不因原測試140綠燈而省略反證。這不是額外integration輪或放寬工單。

原件與全部本次streams見 `pi-review/`；結構化結果、argv、證據hash與容量見 `pi-review.json`。本次未作Git mutation、install、全CI、network、FinMind、model、VM／active／formal操作；不猜actualthreadId，由root保存native envelope。
