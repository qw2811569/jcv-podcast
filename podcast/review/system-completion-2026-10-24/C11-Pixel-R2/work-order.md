# C11 Pixel R2｜portable-first raw RGBA8 source窄修

Owner：真Codex Cloud本次唯一實作task。你不是唯一工作者，不回退他人；只改本票四source/test及本票author證據，不碰root/main、其他worktree、renderer/manifest/CI/phase6/正式data。Base=622f12fde5efd17ece9382f143ab07502617f9fb；branch p3/pixel-source-c11-r2-20261024。本seed僅增加工單/reference/controller，production source未由controller改寫。

必先讀reference-pins.json逐件核bytes/SHA、reference/pi-design-report.md及json、root-design-decision.json。Pi原thread5100e09c-1137-4974-871a-387a868e7cc5，native final2026-10-24T02:02:42.493Z ADOPT_WITH_MODIFICATIONS，root採全部必要修正。此為設計接受，非實作/source ACCEPT。不得另開Pi/Claude/Cloud或其他agent，僅本task實作。

## Source allowlist（恰四檔）
- podcast/tools/lib/png-rgba-decoder.mjs（new）
- podcast/tools/lib/png-rgba-decoder.test.mjs（new）
- podcast/tools/check-card-source-alignment.mjs（只當版最小delta，不整檔換舊checker）
- podcast/tools/check-card-source-alignment.test.mjs（保原斷言與逐項契約差額）

可新增作者證據僅podcast/review/system-completion-2026-10-24/C11-Pixel-R2/author/，≤192KiB；不要改work-order/prompt/reference/controller/其他evidence。禁止manifest、package/workflow、renderer、cards/receipt/canonical、one-off phase6函式、role、發布/Notion/正式及EP64重開。舊R6兩小helper reference僅供查算法缺點，其整票REJECT不變，不能把舊checker或phase6移入runtime。

## 實作必守（Pi全文為準）
1. Portable-first。小型Node builtin crypto/zlib純helper；supported static noninterlaced RGB8無tRNS及RGBA8，輸出真正row-major unpremultiplied RGBA8（alpha0的RGB仍保留）；不gamma/ICC/premultiply/resize。method沿rgba_pixels，無新receipt schema。
2. 先做bounded read/input及PNG分類。invalid或resource limit必terminal，不能外部decoder洗過或退filebytes。合法unsupported才沿既有ffmpeg→Pillow→明示filebytes。以.png路徑/signature分辨damaged PNG與合法其他格式；unsupported遇到IHDR不可早退，必先掃chunk envelope/所有CRC/order/PLTE+tRNS必要合法性/IDAT連續/IEND/尾資料；錯色深組合、interlace2等是invalid。動畫/未知critical不能假裝whole-animation pixel proof。
3. 固定測input64MiB、單邊16384、RGBA128MiB或更窄明定值；配置前安全乘法、filtered scanline cap；inflate maxOutputLength當次bound，exact長度及compressed consumption，拒尾stream/壞checksum/短長scanline/zipbomb。filters0–4及Paeth/左界/首列正確；ancillary CRC也驗、不解壓metadata。
4. scope與ordinary verify兩caller都明定comparability：known ffmpeg_rgba_pixels/rgba_pixels family、合法相同bounded canonical WxH、實際相同SHA256/raw長度。新跨method許可僅本票可驗static supported PNG語義；unsupported/動畫不得只靠label混過。unknown即使同label亦拒；filebytes只保同label legacy encoded比較並明說降級，不跨pixels。尺寸不等即使偽同hash也拒。來源/renderer/font/role/history/missing/new/review/nonce/budget等原gate不動，scope具名refresh例外不擴張。
5. 原test約1832與1841及rejectAfterDecoderChange的method期待是顯式contract migration，不刪斷言湊綠。portable-first改prior method，須獨立oracle證成known legacy ffmpeg/PIL prior（synthetic receipt必要時commit Git baseline），兩caller正例實走。valid supported PNG無external為portable正例；另以真正有效unsupported格式保filebytes跨family負例（不可用壞CRC假冒unsupported），保unknown、像素/透明RGB/尺寸/missing非法size/偽同hash負例。

## RED→GREEN與Done原件
先保存current反例／新增tests RED，再寫source；不能本機wrapper/source stub取代真CLI。新decoder directtest用固定knownRGBA/已知filtered scanline oracle，不照抄production逆濾波互證。覆蓋RGB/RGBA/alpha/非方形/多列/filters0–4/splitIDAT/重壓縮；CRC/order/length/IHDR/PLTE/tRNS/deflate/filter5/尾stream/limits/有效unsupported後加壞CRC/IEND等負例。

必跑Node>=24兩direct tests全文：
`node --test podcast/tools/lib/png-rgba-decoder.test.mjs podcast/tools/check-card-source-alignment.test.mjs`

再有獨立真ffmpeg/Pillow→knownRGBA原件及兩真CLI（ordinary與完整scope approve/review入口）正負：legacy prior→portable，有external/全部shims，原pixels/hash/dimensions/receipt保護；invalid有/無external皆terminal。不能把missing-review exit2當pixel gate成功。保所有stdout/stderr/exit/node版本/count/skip，不install全依賴、不重抓資料、不用付費API／模型、Cloud內若缺ffmpeg/Pillow要明示，不能skip/改assert；實作可照樣交root在既有Node24機補獨立驗回。

作者交author/report.md+report.json（包含四pins、實作差額、逐條原assert→新assert、原失敗/未達分支）、原commands/streams/exit；勿copy大snapshot或code coverage。對應futureDoneOnly=SOURCE_PIXEL_DECODER_ACCEPTED，但你此task只交candidate，必待controller兩directsuite/必要CLI oracle及原Pi同四pins一次獨立實作覆核，root才可source採用。不是fullC11/native/formal，不動另一phase6票。

新真RED保原件，不刪/skip、不擴四paths，具名說未達；無第二實作task或私補source。Rollback只撤本票四path delta並保task/diff/pins/負件，不reset整樹/洗receipt/刪鎖/重開budget。review後任何source變碼須重核，不能借設計接受簽實作。
