# C11 current source applicability：RGBA decoder／method family

結論：**current622f仍有真適用性缺口**。在同一真CLI synthetic fixture，相同PNG由ffmpeg與Pillow實解的RGBA逐byte完全相同、同hash、同2x2尺寸，但scope-extension與一般verify兩個caller目前都只因method字串不同而拒絕。沒有ffmpeg/Pillow時current退到file_bytes_fallback並拒跨方法；current缺portable decoder不是只從舊ledger推論。本輪沒改source／production斷言，也沒採用舊R6。

## Exact authority

- Current HEAD `622f12fde5efd17ece9382f143ab07502617f9fb`。checker原件大小見source-pins；SHA `7bc2edfaa41b942e9d1ec883cad7b0b4ef695e129a61af8de6530daaa43f5283`；test SHA `1098021c159b3294a7ac6a683a20035fbea61444631be1775b94d01ce9ba134b`。兩檔額外逐byte比Git622f原blob相同，before/after相同。
- 唯讀舊reference：`/home/chenkuichen/app/jcv-podcast.worktrees/ep64-cards-r7-window-r6/podcast/tools/lib/png-rgba-decoder.mjs`，SHA `8940c5af66c60948653056915c3f3516a489b1e30e3029a48d039d31e857c046`；同樹checker／directtest也已pin。沒有copy/adopt到current，沒有執行其整套gate。
- 原R6 `engineering-r6-final-outcome.json`仍CARDS_BLOCKED／Codex REJECT、runAllowed:false、formal:false，blockingReason為phase6 aggregate/reviewer round R6及runAllowed漏驗。它的portable decoder/comparablePixels可作設計reference，不能當accepted依賴。root已提供422closure中372同49變1missing的映射；本診斷沒有重做那份全closure統計。

## 真CLI診斷（每case一次）

Node24.13.1；/usr/bin ffmpeg/ffprobe；Pillow10.2.0。`probe-command.json` exit0／stderr空。以下數字是本次7個diagnostic cases，**不當7個native/formal驗收或完整source suite**。

| Case | 真CLI exit | 今日行為／原件 |
|---|---:|---|
| scope：ffmpeg→PIL、PNG不變 | 1 | ffmpeg_rgba_pixels／rgba_pixels標籤不同即拒；真RGBA一致 |
| scope：無ffmpeg/ffprobe/python3 | 1 | current落file_bytes_fallback；跨方法拒絕 |
| ordinary verify：ffmpeg→PIL | 1 | 同樣僅標籤不同，報無法比較 |
| ordinary verify：無兩類external decoder | 1 | current退filebytes；跨方法拒絕 |
| scope：單channel變40→41 | 1 | 正確拒「像素已改變」 |
| scope：2x2→3x2 | 1 | 正確拒「尺寸已改變」 |
| ordinary verify：相同pixels重新壓縮＋metadata | 0 | 正確接受；encoded PNG hash不同，舊receipt未重寫 |

每案都由原`makeScopeExtensionFixture`先真跑`--record`建立synthetic prior，之後真CLI只呼叫本case一次。兩個scope decoder案直接用原`rejectAfterDecoderChange`，沒有重寫原斷言。其餘只組裝原fixture helpers／呼叫原CLI；不是拿內部pixel helper結果代CLI成功。所有CLI執行的copied checker SHA都等current原件。

第一案另以絕對路徑真ffmpeg及真Python Pillow獨立解同一PNG：兩份raw row-major RGBA各16 bytes，逐byte相等，SHA `0d1017f1f16e24a50527eddbb58a5ecf9119e425cc125e20b8fccfaafd05c3fa`，同prior receipt `hash`及`size=2x2`。兩個16B原件已存案內。這只證此fixture的已知RGBA8語義，不宣稱所有格式或所有EP64圖已驗。

七案receipt before/after全部byte exact。每案保存PNG、原prior/current receipt、stdout/stderr與result；沒有藉重做--record覆寫壞receipt來湊綠。source目前scope檢查method在1591；一般verify在2486附近亦strict method equality，是需要一起修的兩caller。

## 診斷module透明界線

`current-test-helpers.diagnostic.mjs`由原test逐byte文字衍生，唯一變換：test registration改no-op、import.meta.dirname固定current原tools路徑、export既有指定helpers。沒有修改原檔／production／原tests assertions，原註冊suite執行0；helper的original CLI setup與synthetic visual/process gate fixtures照舊。由helper產生的temporary tools closure在個案完成按原t.after刪；保留本案raw evidence。沒有模型、Cloud、CI、正式資料或EP64重開。

## 後續窄票：四個paths確有必要

1. 新 `podcast/tools/lib/png-rgba-decoder.mjs`：可界定格式與配置上限的portable解碼，輸出同一unpremultiplied row-major RGBA8/hash/width×height；預期支援RGB/RGBA8非interlaced，支援範圍交Pi定案。Integrity錯誤不能被catch洗成filebytes；unsupported與invalid必分開。舊R6僅reference，不能整檔直接採用或夾帶其他source。
2. 新同名 `.test.mjs`：獨立手製PNG／原色oracle驗RGB/RGBA、filters0–4、透明度、壓縮/metadata、CRC/order/truncation/limits/unsupported；不能用decoder自己算expected。外部dependency不存在也能真跑。
3. `check-card-source-alignment.mjs`：decodedHash納入portable route；scope與ordinary verify兩caller採明定的RGBA family comparability，並繼續逐一驗hash及尺寸。只能讓已證同raw-RGBA8定義的`ffmpeg_rgba_pixels`與`rgba_pixels`互比，**不是任意不同method都相容**。未知method仍拒；filebytes不能與RGBA互通、不能稱像素已驗。既有同filebytes legacy語義如保留，須明示只證encoded bytes；不在此票放寬它。
4. `check-card-source-alignment.test.mjs`：以原真CLI fixture同時驗兩caller，明確記下舊assert差額並保留原負件／receipt保護。

這是**contract修正**：原test1832明訂「PIL真解碼也不能跨方法宣稱未變」，新契約才可在同RGBA/hash/size正例接受。不能只把該舊reject assertion刪掉：要換成兩caller的可比正例與像素／尺寸／unknown／filebytes負例。Valid supported PNG在無external decoder時，新portable會成正例；舊1841用valid PNG期待filebytes的負例將不再測同一件事，須改用真正未支援且有效的格式形狀，才能繼續證filebytes跨family拒絕，不用壞PNG假充unsupported。

本次沒跑unknown method、corrupt PNG、全部filters等完整新decoder矩陣；它們是窄票必交驗收，不借7案作已通過。真正scope成功例仍須沿原fixture的完整scope reviewer/evidence入口，不能把原missing-review exit2寬成成功。原pixels/hash/dimensions/source/renderer/font/receipt gates均須維持，不能重baseline整批receipt。

原phase6 one-off gate仍是另一件未完成事；**不可自動搬入runtime、改release attestation或把舊R6整票翻成接受**。四paths票應由root先Pi設計、再真Cloud實作，沿原獨立審查；本worker沒有派送或替作者本機改碼。
