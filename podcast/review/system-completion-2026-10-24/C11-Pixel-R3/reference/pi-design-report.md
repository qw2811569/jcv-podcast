# C11 當版 source pixel decoder：窄設計覆核

## 結論：ADOPT_WITH_MODIFICATIONS

四個 paths 足夠；採 **portable-first**，不是照搬 R6。以下修訂是交作者的必要契約，非本次實作或 source ACCEPT。未執行 suite、probe、模型派工、外網、安裝、CI、VM、正式操作或 canonical 寫入；只新增本目錄三份報告，既有 prompt/invocation 保留。

Accepted root：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024`；physical cwd 已切入並核對，HEAD `622f12fde5efd17ece9382f143ab07502617f9fb`。初始 harness cwd 是另一 P3 checkout，不作 source 權威。host 為 `jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。shared-context check PASS，revision86，state SHA `f862d58d249724f874a3a7b4113150b1b8c08c6b22819b34a330372a266592aa`。使用精確 source/rg，不 reindex。

## 原件核對與判斷依據

- Current checker SHA `7bc2edfaa41b942e9d1ec883cad7b0b4ef695e129a61af8de6530daaa43f5283`、test SHA `1098021c159b3294a7ac6a683a20035fbea61444631be1775b94d01ce9ba134b`，獨立讀檔逐 byte 等 Git622f blob；兩個新 helper paths 尚不存在。
- 封件 `../C11-source-applicability-20261024/` 的 artifact-pins 列出54件，逐件 hash/size 全相符；七對 receipt before/after byte exact。讀 probe 原碼、command/results 與各案 stdout/stderr，沒有重跑。七案是歷史 synthetic 真 CLI，不是本次或正式驗收。
- 保存的 ffmpeg/Pillow raw 各16B，逐 byte 同為 `285a8cffc83c14ff1ea046ffdcc81eff`；SHA `0d1017f1f16e24a50527eddbb58a5ecf9119e425cc125e20b8fccfaafd05c3fa`，等 prior cover hash，尺寸2x2。只能證此 static RGBA8 fixture，不外推所有格式。
- Current `decodedHash` 約591–624為 ffmpeg→Pillow→filebytes，scope caller約1591 strict method equality；ordinary caller約2486亦如此。後者目前只比 method/hash，**沒有獨立 size drift 分支**；scope size 檢查也只在兩端 size truthy 時執行。新契約要求兩端合法相同 dimensions，必在這兩處窄修，不能只換 method predicate。
- R6 helper SHA `8940c5af66c60948653056915c3f3516a489b1e30e3029a48d039d31e857c046`只作 reference。其 IHDR 不支援時會提早 throw，尚未掃後段 CRC/IEND；ffmpeg 在 portable 之前，可能先吞掉 PNG integrity 問題；其不同合法尺寸的 family predicate 只驗各自格式，依賴 callers另比尺寸。因此不能直接採用或宣稱安全完整。這是當版設計理由，不是重判舊案。
- 原 `engineering-r6-final-outcome.json`仍 Codex REJECT、CARDS_BLOCKED、deployAllowed/runAllowed/formal=false，理由是另案 phase6 aggregate/reviewer round R6及runAllowed gate。422 closure／372同49變1missing是 root 已報告的映射，本次沒有重做統計；不拿缺檔或舊 Claude ACCEPT 代替本次實作驗收。

## 最小四檔 scope

1. `podcast/tools/lib/png-rgba-decoder.mjs`：小型純 Node helper，僅用既有 Node builtin zlib/crypto；明確 supported／unsupported／invalid-or-limit 結果或錯誤碼。沒有通用 decoder framework。
2. `podcast/tools/lib/png-rgba-decoder.test.mjs`：獨立 raw oracle 的 direct tests，fixture 直接內嵌或在測試內產生，不新增第五個 fixture/source path。
3. `podcast/tools/check-card-source-alignment.mjs`：當版 import、decodedHash 路由、兩 comparison callers及其必要錯誤訊息/尺寸判定。沿 `fridayArtifactFileForPath` 讀同一 resolved 成品；不改 current 作者/helper/pins 其餘內容。
4. `podcast/tools/check-card-source-alignment.test.mjs`：窄修原 helper/兩條舊契約、增加兩真 CLI consumer 覆蓋。既有 makeFixture 會複製 tools，且遞迴複製 static relative imports；不需另外改 launcher/closure 平台。

不得整檔替換 checker；不得動 renderer、card policy、交易、發布、API、one-off phase6、roles、manifest、CI selectors、production receipt。末尾合版/pins由 root另處理。

## 解碼順序與失敗分類

**先做 bounded input 與 PNG 分類，再決定路由。**

- Supported：static、noninterlaced、compression/filter method0、合法 RGB8(type2，無 tRNS)或 RGBA8(type6)。輸出真正 row-major、unpremultiplied RGBA8；RGB補alpha255，RGBA原樣保留，包括alpha0的RGB。不做 gamma/ICC 色彩轉換、縮放、premultiply或只 hash encoded IDAT。portable成功即返回 `rgba_pixels`，不因主機有 ffmpeg而另選算法。
- Invalid/limit：終止該 CLI，非零且不寫 receipt；**不能 catch 成 unsupported，也不能再試 ffmpeg/Pillow/filebytes**。包括壞signature的 PNG/truncated PNG、非法 IHDR 組合/方法、CRC、chunk/order、IEND、zlib/scanline/filter錯誤及超限。以 `.png` 路徑及 signature辨別 damaged PNG，不能一律把 signature不符當「有效其他格式」。實際合法非PNG格式依 legacy路徑，不建立新格式辨識平台。
- Unsupported：合法但未實作的 color/depth/interlace、palette/gray/16bit、RGB tRNS、animation或未知 critical feature；沿現有 ffmpeg→Pillow→file_bytes_fallback。不能把所有非8bit或interlace非0都當 unsupported：例如不存在的色型/位深組合、interlace2是 invalid。
- PNG遇 unsupported標記仍須先完成 bounded chunk envelope、所有CRC、IHDR/PLTE/tRNS的必要合法性/order、IDAT連續、IEND/尾資料等檢查，不能像舊 helper一看到 IHDR就返回。unsupported是「此 helper不解」，**不是全格式有效性證書**；不要求這票實作 palette/Adam7/APNG解碼或完整驗證器。已檢出的 malformed永不fallback；不支援 payload由legacy decoder負責，其失敗只能明示 bytes降級，不可報 portable pixel驗證成功。
- 動畫不能把 portable忽略的第一幀冒充整段 pixels。保留 legacy方法/降級事實，不新授跨method動畫等價；未證明單張 RGBA8語義的 unsupported輸出不得因名字在allowlist就放寬跨family。跨method新許可限本票可驗的 static supported PNG；legacy同方法行為不藉此擴張。外部全部不可用時 unsupported以 `file_bytes_fallback`清楚警告，不叫「像素已驗」。

這個順序比 external-first少主機差異，也避免 ffmpeg寬容解析先洗過 CRC。外部存在與不存在兩環境都必須驗 invalid拒絕；不要求外部工具必裝。

### 必要的 bounded 算法，不擴成安全平台

作者須固定並測邊界值；可沿用但須重新證明的上限是 input64MiB、單邊16384、RGBA128MiB。讀入前/過程即限制 input；在配置前驗正整數、安全乘法及width×height×4；另限制 filtered scanline長度（不能只有RGBA cap），IDAT總長受input cap約束。inflate用 maxOutputLength限制**當次配置**，不能解完再檢查；必須 exact `(width*channels+1)*height`，拒短/多scanline、壞zlib/checksum、額外compressed stream/trailing bytes。配置量有界，不需引入新dependency、worker sandbox或抽象guard。

chunk解析須驗型別字元/reserved bit、長度/CRC、唯一首IHDR、合法可選PLTE與tRNS位置/長度、連續IDAT、唯一末IEND/無尾垃圾。支援 filters0–4（Sub/Up/Average/Paeth正確用bytes-per-pixel、上一列及左上；首列/首pixel為0，mod256）。unknown ancillary僅忽略內容，不忽略其CRC；不解壓metadata。supported PNG的任何 malformed都終止，不因加一個 unsupported chunk而繞過已知錯誤。

## 兩 caller 的比較契約

- 唯一 rawRGBA8 family label：`ffmpeg_rgba_pixels`、`rgba_pixels`；portable沿用後者，不造第三種receipt schema。未知 method即使兩端字串一樣也不得相容。
- family比較必須兩端 hash為合法SHA256、size為canonical正整數 `WxH`且在界限內、**dimensions相同及實際重算hash相同**。missing/invalid size不能因truthy條件略過；raw長度必等width×height×4。不同size單獨報錯，即使hash被手填相同亦拒。
- `file_bytes_fallback`只能與同label做原encoded bytes比較；保留legacy同bytes語義並清楚降級，不與RGBA互通，亦不把它輸出成像素成功。不要用任意 `left.method===right.method`兜底unknown。
- 兩caller都維持 missing/new/changed卡、prior sha、source/template、renderer/font、role、receipt history、review evidence/nonce與budget gates。scope refresh原本受審的具名例外不藉本票擴張；普通scope成功仍需完整雙review/subject流程，missing-review exit2不是成功。

## 舊 assert 差額（必交對照，不刪斷言湊綠）

| Current位置 | 原契約 | 新契約與替代證明 |
|---|---|---|
| test約1832及 rejectAfterDecoderChange | PIL真RGBA同pixel跨method必拒 | 改成known family同hash+size正例，兩caller皆證成功；不能只拿掉assert。portable-first會使原fixture prior不再是ffmpeg，因此該helper的ffmpeg prior斷言及註解也需窄修。以獨立ffmpeg/Pillow真oracle製作synthetic prior（必要時commit於fixture Git基線），不是冒production record；檢查實際hash/size與raw後才給legacy label。支持PNG current應真的走portable，不能把它仍稱PIL路由。 |
| test約1841 | valid PNG無external必filebytes且拒 | supported PNG無external改正例；另用獨立可解、真正有效的unsupported格式（例如palette PNG）保留fallback跨family負例，原RGBA prior不改，尺寸/pixels同亦不可把filebytes當pixels。另保unknown負例；不能用CRC壞PNG充unsupported。 |

其它原tests/斷言保留。若只因portable-first改變fixture的method期待，逐項列出原assert→新assert/測試名稱及理由，不重baseline整批test或receipt、不降低必跑/skip條件。

## 待 controller 執行的正負驗收（本次全部未跑）

**Direct helper**：手寫/固定known raw bytes，不從production decoder取expected；RGB/RGBA、alpha0/半透明、非方形/多列、filters0–4含Paeth tie及首列/左界、split IDAT、重壓縮/metadata同像素。fixture產生器不是照抄production逆濾波來互證；至少固定幾份已知filtered scanline。獨立ffmpeg/Pillow對同supported PNG逐byte等expected、hash/size/length一致。

**Direct負例**：CRC（含ancillary）、長度/truncation、IHDR重複/非首/非法色深組合、PLTE/tRNS違規、IDAT不連續、IEND缺失/尾垃圾、filter5、zlib損壞/短長scanline/尾stream、零或超dimension、input/output/filter-buffer邊界及zipbomb。用有效CRC包住錯誤payload讓負例確實打到指定gate；zipbomb使用小壓縮、大宣告外輸出，不能只造CRC錯誤。有效palette/16bit/interlace/APNG分類unsupported；unsupported後再加壞CRC/IEND仍不得逃過envelope檢查。

**兩真CLI各自正例**：known ffmpeg prior及known Pillow prior→portable current；有external/全shim不可用、samepixels重壓縮皆過；ordinary verify保原receipt byte exact；scope走完整受審新增scope入口，成功只允許預期append，prior卡/source不變。記actual route與raw oracle，不能用只改receipt method、不核raw的假fixture當證明。

**兩真CLI各自負例**：一channel改變、透明RGB改變、dimensions改變（含相同raw串不同合法shape）、unknown method（含相同unknown）、missing/非法size、偽相同hash、RGBA↔filebytes、有效unsupported且無external；supported PNG的CRC/deflate bomb在有external/無external皆拒且receipt exact。錯誤訊息要證實正確gate，不把missing reviewer或無效fixture exit當像素拒絕成功。

**Meaningful regressions**：controller跑新helper與完整current alignment suite（零偷偷刪assert/skip），再沿既有受影響的scope receipt/history、research/Friday lifecycle、source/render/font保護入口做必要回歸；保存原命令、版本、exit/stdout/stderr及counts/skip，與四pins同版。不是只跑新happy path，也不強迫這票新建CI或全native suite。

## 窄 Done、仍待及 rollback

唯一可交的source Done為 **SOURCE_PIXEL_DECODER_ACCEPTED**，須同時有：一次既有launcher真Cloud raw task ID/原件；以622f當版為base的完整diff且exact四paths；四檔SHA256/size及source HEAD；上述controller meaningful regressions/raw oracle/兩CLI正負原件；舊assert差額表；**一次獨立Pi對實作同四pins的source覆核**，覆核後不改碼，變碼即重核delta。這份是設計覆核，不能抵未來實作覆核，也不是跨模型雙簽。

仍待作者實作、controller真驗、獨立source覆核與root合版。全C11、phase6、native、formal、可錄/已錄EP64重開、發布/Notion一律未接受；舊R6 REJECT不變。不在本次派Cloud或另開Claude/session。

Rollback只撤回這四paths的本票diff（先留task/diff/pins及失敗原件），恢復current兩檔、移除本票新增helper，非整樹reset、不蓋掉並行作者改動。已產synthetic新method收據可能在舊碼環境再拒，這是可接受安全回退，不用重record洗綠；任何既有old receipts/history/nonce/交易/已錄已發事實都不刪、不改、不重開budget。正式部署回退另案，不在source票執行。
