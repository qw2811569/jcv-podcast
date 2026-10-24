# C11 Pixel R3 frozen source：5100唯一實作覆核

## 結論：REJECT（test blocker，非新 production 缺陷）

**本四pins尚不授 `SOURCE_PIXEL_DECODER_ACCEPTED`。** 已讀完整必要diff、decoder與direct tests、兩callers及fixture路由；R2 F1–F3修正成立，在此次範圍內未找到需再修production的新阻擋缺陷。但controller唯一完整Node24兩suite仍 **169 total／168PASS／1FAIL／0skip，exit1**，不能以13觀測、4正例或Cloud最後綠取代。

唯一具名blocker **T1**：`podcast/tools/check-card-source-alignment.test.mjs:1935–1944`，ordinary verify「unsupported palette 經 Pillow 不得取得新跨 method 權限」沒有固定Pillow路由，實際在本機走合法same-method ffmpeg，錯期待拒絕。可由root另裁單test檔窄票；本審查沒有改test、派票或跑任何產品CLI/test。

## 身分、base與保全

- 已完整讀shared AI_CONTEXT並check PASS：revision88，state SHA `4c1e82db387b477de6bab450bf3f1ae0c966bea1ca4a34395653aae75e2489f4`。host `jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。
- Root physical `/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024`，HEAD `e4989b023263120d6d7c4f9f15d6d3a5c683f1a3`。Candidate physical `/home/chenkuichen/app/jcv-podcast.worktrees/p3-pixel-source-c11-r3-20261024`，HEAD/seed `eb06c44b291f480267a2f35ac06e6edc47325f9c`。唯一task `task_e_6adc1a6a1b208323b109f2f589f8be03`。
- 真accepted base是`f709ca7c283e6e49c60012bdeb39e01574895d62`；seed帶入R2只屬明示UNACCEPTED起點，不當accepted依賴。四個**accepted preimages**在f709、e498與root working tree一致：checker139924B/SHA `7bc2edfaa41b942e9d1ec883cad7b0b4ef695e129a61af8de6530daaa43f5283`；test141297B/SHA `1098021c159b3294a7ac6a683a20035fbea61444631be1775b94d01ce9ba134b`；兩decoder paths在三者皆不存在。故本票可窄移四路，但candidate整樹**不等於root**，不能回退C04或採整樹。
- 四candidate size/SHA256/computed Git blob identity全部等seal。`source-only.diff`在記憶體對真Git f709 preimages重建exact四檔，沒有git apply/index寫入。三種diff分開：native-full217315B/SHA `78c2f574bf3bc390fb8f86a04d7331dc1ba707b7278829d484dcda1fa4f1ae1e`；accepted完整四路45468B/SHA `7b90a6b656320487d97533ba21fc83a3244bc972f4c1a5b801ebd0558a8fd0be`；相對未接受seed的repair47736B/SHA `7728baa78a65eb46e7e15a65babd3710ca1979e38da8a1e7e76bfdb402b4f2f0`。
- `REPORT.md` SHA `ff885757b1401604580a3d97ae58a18c2060ae8bf5fc0aadad1300dc74423442`與manifest SHA `3f925eda1793d43ac1e25b2b52c69fdfdca06f6c77323318a92e4c045b13f609`相符。421件／1680803B逐件hash/size核對，沒有複製整包或fixture trees。不清理、不刪資料；candidate與R2 references全保，prompt未覆寫。他人dirty/new files不還原。

## 原契約 → 實作 → 真觀測

| 契約 | 本版實作與判斷 | 原件核對結果 |
|---|---|---|
| F1：新跨method只允許可證supported static PNG，receipt flag不得授權 | checker約593定local `Symbol`；只在**current portable decode真成功後**附加，外部fallback不附。比較要求已知labels，且method不同時current必有此Symbol。JSON不能造這個Symbol，scope object spread保留它，沒有中途JSON roundtrip才比較；ordinary同樣用真current物件。 | 原F1 ordinary/scope都exit1，stderr確實是supported-static比較gate，不是像素不同或missing reviewer。supported legacy→portable兩例exit0；非僅把跨method全部封掉。 |
| F1：unsupported同method legacy仍可合法 | method相同仍驗canonical size／hash／raw_length，不要求portable Symbol；這是原契約，不冒充全格式／整段動畫驗證。 | 合法palette同ffmpeg ordinary/scope均exit0，普通receipt exact、scope4→6。不能把這個正例反過來要求拒絕。 |
| F2：原字串canonical正整數WxH | `typeof value === 'string'`及`^([1-9]\\d*)x([1-9]\\d*)$`，再驗安全整數、單邊與RGBA乘積。原`02x2`不再先正規化洗過。 | F2兩consumer exit1且receipt exact；suite包含missing/nonstring/zero/leading-zero/shape/raw-length等負例。 |
| F3：實際PLTE entries限制tRNS，malformed terminal | helper記`plteEntries=length/3`；palette tRNS超出即`PNG_INVALID`，位於unsupported返回之前。 | PLTE1/tRNS2 helper現exit1／PNG_INVALID；ordinary/scope皆terminal exit1、receipt exact。direct另保short/equal tRNS仍unsupported的合法邊界。 |
| 真RGBA8，不hash容器或premultiply | RGB8補alpha255，RGBA保原channel，包括alpha0底下RGB；row-major列順序；Sub/Up/Average/Paeth用channels作bpp、首列/左界0、mod256。無gamma/ICC轉換。 | 固定filtered byte fixtures不是production self-oracle；3x2真非方形多列與透明/半透明測試存在。controller八對supported prior raw各16B真ffmpeg/Pillow exact，內容`285a8c00c83c14ff1ea046ffdcc81eff`，SHA `5b36ab9b01397ece79a32095ceaf20405b4528aedc95a74c4679986017a1e1b8`。 |
| bounded read／配置／inflate | fstat後限64MiB才配置，讀短/成長拒；單邊16384、RGBA128MiB、filtered獨立128MiB；safeProduct先界定。inflate當次maxOutputLength，exact scanline與compressed consumption，拒短長、checksum、尾stream/filter5。 | Node24 decoder17案全部過；本版真測64MiB+1 Buffer及sparse-file，16384×2048的RGBA恰128MiB而filtered134219776B先拒；1MiB壓成1039B的bomb在inflate限住，不以6B長度或公布常數冒測。 |
| PNG envelope／invalid vs unsupported | 完整CRC（含ancillary）、chunk type/reserved bit/長度、首且唯一IHDR、合法色深/interlace、PLTE/tRNS order、連續IDAT、末IEND/無尾資料。已知invalid或limit不可catch成fallback，僅unsupported沿legacy ffmpeg→Pillow→明示filebytes。 | F3及CRC控制證terminal；原13所有負consumer receipt exact。unsupported仍只作既定envelope/必要規則檢查，不宣稱完整palette/Adam7/APNG payload驗證器，不擴票建立該平台。 |
| hash/size/raw_length與method邊界 | unknown即使同label亦拒；current hash實際解碼重算、64hex格式、current raw_length必等尺寸；legacy prior缺raw_length才由合法size推預期。尺寸不同先拒，即使偽同hash。filebytes只同label encoded比較，不跨pixels。 | shape/rawlength/unknown/crc/pixel五控制均exit1且receipt exact。BASE首alpha0與CHANGED首RGB40→41保留，真測隱藏RGB改變。mixed filebytes的ordinary/scope總結現明示只證encoded bytes，非pixels。 |
| source/history/role/renderer/font/nonce/budget不鬆綁 | 完整accepted-base diff只動import/decoder路由/共同comparison、兩caller與降級文案及tests；scope refresh具名例外不擴張，原source/template/render/font/role/history等程式不被舊R6整檔覆蓋。 | 自行核兩scope正例prior像素身份、renderer、templates、roles、source除授權deliverables外exact、history只append；負scope在結構stage exit1不造review。suite既有scope/history/font/reviewer及來源測試仍在。未因此宣稱另做全部budget/native gates。 |

### 兩舊assert的contract migration仍保留

原約1832「真PIL同pixel跨method必拒」已改為known legacy→portable正例，及unsupported不得新增權限的負例；原約1841「supported無external必退filebytes」改portable正例，以有效palette另保filebytes跨family拒。不是刪掉邊界湊綠。BASE_PIXELS首alpha255→0是加強透明RGB契約；同步CHANGED仍只改RGB一channel，重壓縮與metadata同pixels原例仍保。作者無external時的fallback分支不能冒稱已跑Pillow，這正是T1需修的路由可觀測性。

## T1｜唯一尚阻擋的test／環境契約差額

### 原契約與真RED

該case聲稱測 `prior ffmpeg_rgba_pixels → current Pillow rgba_pixels` 的unsupported跨method拒絕，但約1941直接 `fixture.run()`，而makeFixture的run原封繼承PATH，沒有像scope counterpart的`legacyPriorThenPortable`局部shim ffmpeg/ffprobe。

`controller-direct-suite.stdout`原行181–210顯示：test1935起，1941 assert失敗，**current卡圖1張（ffmpeg_rgba_pixels）**、CLI PASS/0，expected1。prior被test明設ffmpeg、palette有四色PLTE與對應tRNS，與alpha0 known raw一樣；同method真hash/size一致是本次明文必保的legacy成功，不是F1漏擋。test塞的`receipt.supported_static=true`不被production Symbol採信；這個flag不是此處成功原因。

Cloud原環境沒有ffmpeg、Pillow，current實際filebytes，負assert碰巧通過；不能以Cloud169綠證Pillow路由。controller已做的F1真Pillow反例則明確顯示當method真不同時會拒。**因此可以將後續production改動範圍縮為零；但不得把整版RED改簽接受。**

### 最小可修範圍：只此test hunk

唯一path `podcast/tools/check-card-source-alignment.test.mjs`，只改1935–1944這個test的child setup／呼叫／route assertions，必要變數與cleanup留在同hunk；不改makeFixture全域run、scope helper、其它三檔或有效unsupported同method正例。

1. 本case自行建立局部shim dir，只有ffmpeg與ffprobe返回127。僅把該dir前置到**此consumer child** PATH，保留原PATH中python3，不全域改process.env或禁工具、不改production。
2. 用同fixture的copied CLI與episode參數明確spawn，原timeout/stdout/stderr與NODE_OPTIONS照既有fixture。原supported首錄與prior knownRGBA/hash/size/raw16仍須真實相同，palette只是不同格式；保prior `supported_static`偽旗標負例，不靠pixel不等而拒。
3. **原expected exit1及receipt byteexact必保。** 在有Pillow環境，明驗錯誤行current=`rgba_pixels`、prior=`ffmpeg_rgba_pixels`及supported-static拒因，不能只看總exit1（或接受CRC/source/history旁支拒）。可在同child env用python3/PIL capability probe，或核既有CLI route訊息；不造假decoder。
4. 無ffmpeg主機依然使用相同局部shim，語義不變；缺Pillow主機不得skip/install。顯式報缺件，仍執行並assert truthful `file_bytes_fallback`跨family拒及receipt exact，**只計fallback負件、不宣稱Pillow coverage完成**。controller既有Pillow必完成前一分支，才能交後續Done。
5. 保scope真Pillow counterpart與supported跨method兩正例、有效unsupported同method ordinary/scope正例，不可改期待0、不一律禁unsupported、不全域關ffmpeg重跑本版套綠。

條件式work-order方向可採，但需把「實際route及能力缺口分支」寫成可核斷言；本審查未dispatch。新票若真的只有此test delta，其餘checker/decoder/direct-test三pins應byteexact。root回收真task/full diff/test pin後，controller再在正常有ffmpeg主機對新pins跑完整兩suite一次並核局部Pillow oracle，保本版RED；再同thread核test delta，不借本版結論當未來接受。

## 原件與計數分帳

本次**0個新產品test／0個新CLI consumer**，未重跑169、13或4。只執行read-only Python hash/size/patch重建及receipt/raw byte audit，無必要再複製隔離工程耗空間。

| 層次 | 原結果（本次只讀） | 本次核法／限制 |
|---|---|---|
| controller完整Node24.13.1 | 03:02:01–03:03:55Z；169／168／1／0skip；exit1 | stdout SHA `09ebefa3025ce56eb8f0107858759358062748da34c19193a937e2e6c414ae99`、source before/after exact，唯一T1；不重跑。 |
| 原13觀測 | 2helper：valid unsupported exit2、malformed tRNS exit1；11consumer：原六錯放行現exit1，五控制仍exit1，全部receipt exact | 逐案streams hash、11對receipt bytes自核；scope結構拒exit1，不將probe/missing review2算成功。不是13個suite tests。 |
| 四補充正consumer | supported legacy→portable兩exit0、unsupported同ffmpeg兩exit0 | 自核8對alpha0 raw與2對opaque raw；兩ordinary receipt exact，兩scope4→6及protected fields exact。是四consumer，不加進169做unique。 |
| author原attempts | red-decoder17／16／1 exit1；red-full169／164／5 exit1；green-full169／167／2 exit1；green-final169／169／0 exit0；全0skip | Node22.22.2；tool-versions實錄ffmpeg缺、Pillow ModuleNotFoundError。158808B原件留存，不以最後0遮中間1，不借作者環境當controller。 |
| controller setup負件 | 三次準備exit1：alpha0／opaque oracle差額及路徑名ENOENT；correction各exit0 | 讀driver與原streams：只補尚未執行的F1／positive，未改frozen source、不重跑已完成9consumer。這些不是production RED，也不消除T1真RED。 |

本審查own audit補核raw時，最初glob只抓`*.ffmpeg.rgba`漏了legacy的`ffmpeg.rgba`，造成**純讀檔audit**的pair-count assert；原own streams保為`audit-pair-name-assumption.*`。修正查找規則後仍要求supported8對／legacy2對逐byte exact，audit exit0，沒有改任何fixture/source/421原件，也沒有產品重跑。

## 尚待、rollback與界線

仍待root裁示test-only票、真Cloud回收／新pin、controller正常環境全suite綠與真Pillow路由原件、同thread delta覆核及root最終窄採。此處未發新task；即使production未發現新缺陷，四路交付仍有真test RED，**只簽REJECT**。

若需rollback，只撤未接受的本票四path delta或未來單test delta，保task/diff/pins/所有負件；不reset整樹、不倒退C04/S1、不改他人dirty，不刪old receipts、不重record洗綠、不重開budget/nonce。未做部署無本次正式回退。

fullC11、native、staging、formal、舊R6、EP64已錄/發布及budget一律不簽；本次無模型/子agent/Cloud/Claude、外網/安裝/CI/VM/正式/Notion/canonical或原receipt寫入。末尾四pins與421原件fresh核對見`source-before-after-pins.json`及`evidence-manifest.json`。
