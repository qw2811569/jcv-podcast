# C11 Pixel R2：一次 frozen source 實作覆核

## 結論：REJECT

**不授予 `SOURCE_PIXEL_DECODER_ACCEPTED`。三個 fresh 注意處都是真產品契約缺陷，已各用 ordinary 與完整 scope CLI 重現，不是 controller 舊 harness 的 method 字串誤判。** 不修碼、不另派模型、不部署、不改任何原 source/evidence/canonical/正式 receipt。scope review markers 全是隔離 fixture 的 synthetic 測試輸入，不是真 Codex/Claude/Pi 內容審核。

### 權威與完整性

- Shared context已完整讀取並 check PASS：revision87，SHA `9c027d8d04f7b01f4acc9df13573b73b7831e655f4b5446b0b11c44bc70da737`。host `jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。
- Accepted physical root `/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024`，HEAD `f709ca7c283e6e49c60012bdeb39e01574895d62`。相對622f，production tools僅另有三個S1 helper/test，另有其review證據；沒有拿它們覆蓋本票candidate。
- Candidate physical root `/home/chenkuichen/app/jcv-podcast.worktrees/p3-pixel-source-c11-r2-20261024`，HEAD/seed `41b9951d26668706e9b124997341e8663856310d`，source base `622f12fde5efd17ece9382f143ab07502617f9fb`。真Cloud task `task_e_6adc12db25748323b128be2dc6438956`。
- 四 frozen paths size/SHA256/computed Git blob ID全部等seal。當地Git object store沒有candidate after blob object可供cat-file讀取，因此沒有冒稱以HEAD讀到這四檔；改獨立計算Git blob identity，並**在記憶體將source-only.diff套到真Git622f原件，逐byte重建exact四檔**，全部相符。未git apply、未寫object、未改index。
- native-full.diff：132582B，SHA `ca1fdd426101cb5cf3e85bb62f8ad277c5ee9ba58e321f05d8f70f4ff360cc8d`；source-only.diff：48912B，SHA `16cac851b6f3489f0381d93fd8958eea1b130c27233a30143625d2efbf934f60`。完整source diff與兩個新helper全文已讀，checker只改本票必要區域，沒有整檔移植R6。
- 174個原source/reference/證據/prompt檔於新案前後及audit後hash/size相同。原candidate兩個tracked dirty、新helper未tracked狀態均不清理。既有prompt未覆寫；只在本目錄產生診斷與報告。

四pins詳見 `summary.json`、`review-audit.json`。本次不用graph、不reindex、不外網/安裝/CI/VM/Notion。

## F1｜P1：unsupported也獲得新跨method許可

**位置：** checker `decodedHash` 約592–643、`decodedComparison` 約653–667、兩callers約1632及2528。fallback沒有攜帶/限制supported-static適用性，comparison僅以已知label、hash、size、raw_length授跨method許可。

**最小動態反例：** 合法2x2 indexed PNG(type3/depth8)，四項PLTE、無tRNS、合法CRC/order/IDAT/IEND。portable真分類`PNG_UNSUPPORTED`（`F1-valid-unsupported-classification` exit2）。獨立 `/usr/bin/ffmpeg`、`/usr/bin/python3` Pillow各真解16B，逐byte等固定knownRGBA `285a8cffc83c14ff1ea046ffdcc81eff`，SHA `0d1017f1f16e24a50527eddbb58a5ecf9119e425cc125e20b8fccfaafd05c3fa`。prior cover用此獨立oracle建立synthetic ffmpeg label，commit於fixture Git；current停用ffmpeg/ffprobe，真Pillow回`rgba_pixels`。

- `F1-ordinary/`：verify **exit0**、receipt byte exact；本應因不是本票supported profile拒絕新跨method權限。
- `F1-scope/`：probe exit2→兩synthetic reviews→scope **exit0**，4→6；cover method真的由ffmpeg改為rgba，hash/size/raw16未變。

這不是「pixel其實變了」；是root採用設計明文限制的**新增權限適用範圍**被放大。合法palette已足夠證成，不必為證問題建立完整動畫decoder；動畫路由靜態也未受此限制，但本次沒有另宣稱已動態驗動畫。

**連到原契約：** 設計「解碼順序與失敗分類」第五點及work-order第4點：新跨method只限可驗supported static PNG；unsupported/動畫不能只靠label混過。

**窄修要求：** 在現有decoder路由/比較中保留可信的supported-static證明，至少current實際portable成功才能獲新跨method許可；不能把任填receipt flag當prior origin證明，無法證明的維持incomparable。同方法legacy保留，不要求新schema/平台/動畫解碼、不禁止所有有效unsupported fallback。兩caller加入本反例必拒，同時保原supported ffmpeg/Pillow→portable成功。

## F2｜P2：非canonical尺寸被洗成合法

**位置：** checker `canonicalPixelSize` 約645–653：`/^(\d+)x(\d+)$/`接受leading zero，轉Number後再組canonical字串；comparison因此沒有要求**原size字串**canonical。

**最小動態反例：** supported RGBA8成品完全不改，prior cover唯一改`size: "02x2"`，hash及raw_length16仍真實正確；synthetic prior先commit Git，排除working receipt與HEAD漂移造成的旁支拒絕。

- `F2-ordinary/`：verify **exit0**、receipt byte exact。
- `F2-scope/`：probe2→synthetic reviews→scope **exit0**、4→6，輸出將cover size從`02x2`變成`2x2`。

**連到原契約：** 設計「兩caller比較契約」要求canonical正整數WxH，非法不能略過；work-order第4點同義。這是receipt驗證缺口，不是RGBA算法壞掉。

**窄修要求：** 要求原值為string且兩軸無leading zero（如`[1-9]\d*`），或原字串exact等重建canonical；保持單邊/乘積bound。不得只在scope修；兩caller都必拒`02x2`等非canonical並保receipt。另維持missing/zero/invalid尺寸、same raw不同shape負例。

## F3｜P1：已知malformed tRNS被洗成unsupported/filebytes

**位置：** helper約90–97：只存seenPlte布林，tRNS palette長度只比`2**depth`，未比實際PLTE entries；約114先throw unsupported，故此已知malformed進legacy路由。

**最小動態反例：** 97B PNG，2x2/type3/depth8，**PLTE一項，tRNS兩項**，所有chunk CRC/order、完整IEND及索引0的scanlines均正常；2≤256卻2>1。不是CRC壞、缺IEND、不能解的假unsupported fixture。

- `F3-malformed-trns-classification/`：direct helper **exit2 / PNG_UNSUPPORTED**，應是terminal PNG_INVALID。
- `F3-ordinary/`：三external全部shim不可用，獨立encoded hash建立synthetic同filebytes prior，verify **exit0**、receipt byte exact。
- `F3-scope/`：相同byte-only prior→probe2→synthetic reviews→scope **exit0**、4→6；invalid被當legacy encoded相等而接受。

prior是隔離byte-only baseline，並非聲稱此壞圖有合法pixel receipt。**即使prior是filebytes，current已知malformed仍必在comparison之前終止**，所以不是filebytes同方法原契約本身有錯。混合receipt的第一卡仍為rgba，現有總結也沒揭露cover退化：ordinary聲稱「像素三者一致」、scope聲稱prior像素未變；不要拿這些文案當像素證明。

**連到原契約：** 設計/工單明訂unsupported仍先驗PLTE/tRNS必要合法性；invalid不可fallback。不要求完整palette/動畫decoder。

**窄修要求：** 在現有envelope parser記實際PLTE entries，palette tRNS不得超出；CRC/order等原gate不變。direct helper及兩caller加合法short/equal tRNS正界、超entries負例，並證有/無external皆terminal、receipt exact。修正混合filebytes的降級說明可留同一checker窄hunk，不可把byte-only結果稱pixels已驗。

## 本次新案與既有回歸：分開列帳

本次一次driver，Node24.13.1，driver exit0；0個原註冊test、未重跑153。**13個具名新診斷觀察：2 direct helper分類 + 11最終consumer CLI**，不是13個PASS tests，也不與原153或兩controller CLI加總成unique。

| 本次case | 最終exit | receipt/postcondition | 判讀 |
|---|---:|---|---|
| F1-valid-unsupported-classification | 2 | 純helper無receipt | 正確unsupported對照 |
| F3-malformed-trns-classification | 2 | 純helper無receipt | 錯分unsupported，F3成立 |
| F1-ordinary / F1-scope | 0 / 0 | exact / scope4→6 | F1成立 |
| F2-ordinary / F2-scope | 0 / 0 | exact / scope4→6 | F2成立 |
| F3-ordinary / F3-scope | 0 / 0 | exact / scope4→6 | F3成立 |
| shape-control | 1 | exact | 偽同hash、prior1x4對current2x2：正確尺寸拒 |
| rawlength-control | 1 | exact | prior15B對current16B：正確拒 |
| unknown-control | 1 | exact | mystery_pixels：正確拒 |
| crc-control | 1 | exact | 真external環境，壞IEND CRC terminal：正確拒 |
| pixel-control | 1 | exact | channel40→41、有效PNG：正確pixel拒 |

三個scope各另有一次subject probe(exit2)及兩synthetic review，沒有把probe exit2當成功或重試直到綠。各案另有一次fixture初始--record（setup，不列成額外測試）；F1兩案共四次獨立外部oracle解碼，亦不膨脹unique數。`diagnostic-results.json`、各case result/stdout/stderr/receipt-before/after及 `review-audit.json`完整列明。audit驗scope history只append、renderer exact、prior roles保留、sources除授權deliverables外exact。

附帶執行透明性：driver完成後，第一次terminal摘要列印器對`error:null`切片曾出TypeError；不是driver或產品結果，也沒有重跑driver/CLI。之後只讀逐案原件核對，`diagnostic.exit`仍為0。

隔離方式：沿原candidate diagnostic helper；獨立證明它只由current test改test registration為no-op、固定import.meta.dirname及export既有helpers。`TMPDIR`限定本報告`isolated-runtime/`，CLI執行的是**四檔逐hash exact**複本。清理僅fixture自建runtime；原case PNG、raw oracle、receipts及streams已另存，沒有碰原始/正式收據。driver是反例觀測器，exit0意為反例/控制符合預期，不是產品ACCEPT。

### 其它必要契約核對

- portable-first、`.png`/signature分類、bounded read64MiB、單邊16384、RGBA128MiB及filtered128MiB、配置前乘法檢查存在；builtin-only無新依賴。inflate當次maxOutputLength、exact scanline length及compressed consumption檢查存在，不是解完才檢查。
- supported RGB8補alpha255，RGBA row-major複製且保alpha0 RGB；filters0–4及Paeth選擇/首列/左界實作未見新算法錯誤。fixed filtered byte direct fixtures不是production self-oracle；名稱叫non-square的RGBA測試實際仍2x2，不能把名稱當覆蓋證據。
- envelope/CRC、IHDR/color-depth/interlace、IDAT連續、IEND/尾bytes、filter5、短長/尾compressed stream有檢查；supported invalid錯誤除PNG_UNSUPPORTED外會重throw，CRC新control亦證有external不能洗過。F3是明確例外缺陷，不把大部分檢查存在當全通。
- 比較有hash格式及實際current重算、raw長度與dimensions、unknown拒絕、filebytes不跨pixels。legacy prior無raw_length時由合法size推預期值，current仍必有真raw_length；不是用prior自報hash替代current解碼。shape/rawlength/pixel控制均拒。canonical仍有F2。
- source-only完整diff顯示scope/history/source/renderer/font/roles及其它gate未被重寫，scope具名refresh例外沒有擴張；budget/nonce/phase6不在此diff。不因此聲稱已另跑全部budget/native gates。
- 兩舊assert有明示contract migration：原1832的跨method拒改supported正例，原1841的supported無external改portable正例並另加有效palette→filebytes負例；沒有刪其它test來湊綠。作者未做真external oracle/Node24如實保留，controller已補Node24兩direct完整153/153/0skip及八對prior圖ffmpeg/Pillow raw；本次獨立核既有stdout SHA/count與raw，不重跑。原controller method字串harness紅與16項audit都保留，與F1–F3不同。
- **尚缺契約覆蓋**：本次三個fresh反例顯然不在153內；原新增direct suite亦只公布input/filter cap常數，未真測input/filtered界限及高壓縮zipbomb，長6B對expected5B不等於zipbomb原件；scope透明RGB/unknown/非法size等完整負矩陣未因controller兩happy CLI自動補齊。後續應在原四paths補具體回歸與原件，不能用現有153綠代替。

### 原件差異更正（不影響產品判定）

本次實讀sealed `author/raw/four-path.diff`（34137B/SHA `1307eaad75843225e36034de650e29d4625fd8bed71fde082e56915c2655c8cc`）**確有四個headers及兩新增helper內容**，與本次提示「漏新增helper」不一致；`review-package.md`亦寫四header。保留所有原件不改，權威仍用native-full/source-only且已獨立重建四pins，不用此文書差異判產品REJECT。

## 最小後續與接受界線

後續修訂仍限原四paths：helper修PLTE entries/tRNS；checker修supported-static跨method適用性、原字串canonical及必要降級文案；兩tests加入這三個具名反例與原contract矩陣。不本機補修、不弱化assert、不把unsupported一律禁掉來假關閉F1、不要求新完整PNG平台、不搬R6 checker或另案phase6。

修後重pin/full diff，由controller保留原153及本次反例紅原件，驗相應source回歸與兩consumer正負；有碼變更必同版重新覆核，不能沿用本次拒絕版pins或原設計結論當接受。未授權本審查者另派task/模型，後續由root裁示。

Rollback若需要只撤本票四path delta，保task/diff/pins/原件，不reset整樹、不回退S1或他人dirty、新檔；不刪old receipts/history、不重record洗綠、不重開nonce/budget。未部署所以沒有本次正式回退。

**本次只簽 `REJECT`；SOURCE_PIXEL_DECODER_ACCEPTED、fullC11、native/staging/formal、EP64重開、已錄/已發、Notion一律不簽。舊R6 REJECT不變。**
