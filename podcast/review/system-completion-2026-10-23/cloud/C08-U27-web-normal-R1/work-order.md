# C08-U27-WEB-NORMAL-1-R1｜唯一同點修正

**範圍：原Pi REJECT的B1–B4，僅一輪R1；不是U33稿後追因、不是I3。** 本輪只交可review staging候選，原來的七項要求不變，D1–D3及canonical切換仍各自WAITING。

## Owner、基底與原件

- Owner：真Claude Cloud；本機worker只派工與回收metadata/diff，不本機推論、不stage/commit/push或套R1。root獨占integration Git及採用。Cloud只可提交自己native branch上的兩個owned檔及有限R1 evidence供root回收，不merge或寫integration。你不是唯一工作者，不還原他人dirty。
- 唯一native候選base：`103bfee968ce398723728c4409a04098a7793ca2`，實際origin branch `claude/c08-web-normal-staging-6r1bfh`；它是被拒候選，不稱accepted。原accepted full base `4007ccae9346d9bab18d9ca03f5e3fd75c13f62d`。原Pi thread由root原生envelope指定 `1c9c0a84-2952-4d86-b36f-7f26fe2c2200`；原報告JSON的null不改寫。
- Owned僅 `podcast/tools/lib/podcast-web-session.mjs`＋同名 `.test.mjs`。source-freeze/helper test、author job/test四檔逐byte保全；C05兩public-context區域、原SOURCE/guard/已錄/raw3/nonce/cap不變。
- 原票1MiB目錄不改不刪。R1唯一新證據root為 `podcast/review/system-completion-2026-10-23/cloud/C08-U27-web-normal-R1/`，controller含dispatch/diff/streams總量≤512KiB；Cloud自己新增證據≤128KiB以預留full native delta。不得複製大raw、整樹archive/snapshot或用刪負例騰容量。
- 詳細原報告md/json、原G2 probe及最早七項工單都以exact全文inline送Cloud，SHA/bytes在manifest。所有初票19原件/REJECT/streams保留；舊失敗不改成綠。

## 七項要求逐項落實

1. **Off-default／隔離原樣**：tick/inbox/author/handoff不啟web helper；只寫明示隔離packet/output與已核固定隔離authority，來源root唯讀，不寫active/source-freeze/canonical，不開provider/Drive/HTTP平台、網路、模型或live inbox。相對/symlink/alias/source/repo/foreign root維持拒絕。
2. **真producer/consumer／B4**：週三1件／週五research-pack＋兩事件3件。SOURCE_READY/packet/reservation之前唯讀復用原Friday pair語意/promotion/binding合同；staged/canonical/required-input/writing brief必須同一對exact bytes。缺件WAITING/SOURCE_GAP，不能數三檔或只見writing brief就視為執行prepare。補受控完整Friday fixture，走真selection producer、真writing prepare CLI與真checker；不注入stubVerifier/checker/runner、不手寫adopted/通過收據、不抄舊invalid事件fixture當正例。缺真source就具名保留缺口，不能用stub綠燈補驗收。
3. **Packet/raw3/自審與完成後完整性／B3**：同一唯讀驗證器用於retry/r1前置/readback/plan；strict subject/schema/identity/cap、reservation及raw3 metadata、receipt綁exact reservation bytes、envelope/merged實際bytes對receipt hashes全部一致。已完成缺檔／漂移要拒絕並保留現場，不重新hash壞receipt作有效、不重生舊derived。合法partial recovery與完成後foreign mutation清楚分開。原四問/anchor/lessons/time/findings由真主筆交，程式只做完整性，不代簽。
4. **單一normal lineage與exact parent／B1+B2**：subject綁已核固定且隔離的唯一authority/binding；stage/read/plan全部在同authority CAS，outputRoot只放副本不作budget namespace。不能只把caller任意root改名authorityRoot，不能要caller列全roots才安全；未具固定binding須在任何寫入/packet/reservation前WAITING。合法binding的r0→一次exact-parent r1；同bytes也先驗parent：r0/null、r1/原r0 digest才NOOP。錯/null/stale parent拒絕，ID/session/packet/source/content/outputRoot都不能重買。
5. **canonical不可第二counter／B1+B3**：候選future切換沿同authority/reservation/receipt/shared0→1 cap；不啟canonical consumer，不替缺binding自動建active/canonical。plan漏列root也必須從固定authority看見共同cap，不以事後多roots計算當preventive enforcement。
6. **原保護／分流不回歸**：EP65原comparison及已錄/transaction/guard/role/nonce/22:00規則不動；actor/code/replay捷徑不能繞過。normal不強迫AB，非EP65 comparison仍GAP，voice_revision等既有缺口不擴scope。
7. **真回收與WAITING**：D1私人identity/ACL、D2真web同包讀取、D3raw3 transport及canonical各自WAITING，不以fixture/Artifact/GitHub/CLI/nativeauthority的合成fixture當帳號證據。真task/session/branch/full delta、owned test全文/exit、實際Node版本、source pins交root，再由原Pi做同點複驗。再RED就原樣封REJECT及具體依賴，沒有第二R1或I3。

## 正反測與可執行命令

全部明示LOCAL SYNTHETIC隔離fixtures，無network/模型/credentials/P1P2/VM/正式寫入。可以在fixture建立受控authority/binding原件，但不能把合成binding稱native或用缺binding讓全部反例停在WAITING冒修好。B1–B3反證必須帶**有效同一binding**，走到真reservation/NOOP/readback/plan才檢查。

|點|必過正例|必拒反例|
|---|---|---|
|B1|有效固定binding：r0、exact retry、一次r1；跨root兩真process僅一個authority reservation|A耗滿後B/newID/session/packet/source/content不能新r0；換任意authority/output root或plan漏root不隱藏budget；無binding先WAITING且0寫入|
|B2|r0/null及r1/exact-parent換requestID同bytes為NOOP|same bytes配r0/non-null、r1/null/錯hash/舊CAS拒絕，不改舊budget/raw/journal成成功；r2拒絕|
|B3|未改完成原件的NOOP/readback/plan；真child SIGKILL reservation後exact resume、同authority競收|原3例envelope script/receipt reservation SHA/subject cap；另缺derived、merged drift、receipt parent/packet/subject/cap drift，在retry/r1前置/readback/plan均fail closed且保全原bytes；不可將完整receipt當partial補寫|
|B4|真selection producer→真writing prepare CLI→真checker的有效Friday3件；Wednesday1件保全|缺任一、schema/date/roster/source_register錯、兩件各合法但不同版、staged/canonical/writing binding不同，均packet/reservation前拒絕|

已核原CLI語法（`<...>`由owner放入真fixture）：

```sh
node podcast/tools/run-cowork-handoff.mjs --episode <fixture-episode> --phase writing --mode prepare --podcast-dir <physical-fixture-podcast-root>
node --test podcast/tools/lib/podcast-web-session.test.mjs
node podcast/review/system-completion-2026-10-23/cloud/C08-U27-web-normal/run-author-isolated.mjs podcast/tools/lib/podcast-web-session.test.mjs podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/run-podcast-author-job.test.mjs
```

第一行須由direct test用真child CLI執行並留argv/stdout/stderr/exit，不能用build/write brief函式或假runner取代；CLI的selection/promotion/research contract來源缺件就具體SOURCE_GAP，不加參數繞過。Pi原Friday fixture真正缺 `data/strategy-evaluation/warning-confirmation-shadow-policy-v1.json`，且原兩事件有8個schema/date/status/source_register/events錯誤；不能原樣當正例。讀原source找原producer精確API/CLI，不猜名稱。

原planned raw command有既有workspace failure，不改舊FAIL。上列isolated driver沿原pinned launcher fixture分組：author withWorkspace、helpers withoutWorkspace，無filter/skip；只跑三owned-related檔，不是fullCI。source-freeze/test與author/test四readonly檔即使執行也不能修改。禁止npm install、fullCI、重抓行情/FinMind、外部原件／採用事實補造；實際缺env/原件照實記。

## Done／拒收／回退

Done只到兩檔samepoint R1可review候選＋全部原件＋exact native diff/pins，原Pi同點複驗ACCEPT後才可由root採用。來源fixture/genuineFriday缺口不得拿B1–B3修好遮過；有剩餘RED就完整報告而非宣稱全票完成。

拒收：scope>2檔、readonly4或初票原件漂移、任意新authority namespace、用missing binding包住所有測試、fakechecker／手寫adopted、Friday只數檔、wrong-parent NOOP、foreign complete原件被重寫、刪負例超budget、啟平台/canonical/IG或另開review/fix/I3。

回退：本機worker不套R1；root尚未採用前保留初候選與R1差異供審，不啟helper。若未來root需撤回，只逆本R1兩檔exact diff，不whole-file restore到4007、不影響C05或readonly4；reservation/raw/derived/receipt/journal/REJECT與失敗streams保留，不刪鎖或reset額度。
