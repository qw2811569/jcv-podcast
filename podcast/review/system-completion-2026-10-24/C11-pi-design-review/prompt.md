請做一張已授權Podcast剩餘工程的窄設計覆核，不做實作。這是新C11當版適用性設計，不是舊R6的重新審判，也不是正式EP64重開。本人原任務持續到完成，可真Cloud平行、Claude只沿一個既有session；本次不得另叫任何模型/子agent。你只做唯讀工程設計與原件核對。

Accepted current root：
/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024
HEAD622f12fde5efd17ece9382f143ab07502617f9fb。
請先讀sharedcontext AI_CONTEXT並check、physical root；codebase graph已覆核tools excluded，可精確source/rg fallback不reindex。

封件：
podcast/review/system-completion-2026-10-24/C11-source-applicability-20261024/
report.md、next-ticket.json、results.json、source-pins-before/after.json、artifact-pins.json及真probe原件。
Current checker與test已被controller核與Git622f exact。七個真CLI synthetic cases（不是正式）證實：
- scope extend與ordinary verify兩入口：prior ffmpeg_rgba_pixels、current PIL rgba_pixels，獨立ffmpeg/Pillow解同2x2PNG得到16B RGBA逐byte exact、同hash/size，卻因method label不同拒；
- 無ffmpeg/python兩入口現在退filebytes而拒原RGBAreceipt；
- 一channel像素變、尺寸變仍拒；同像素重壓縮ordinary verify放。
七案每case一次；receipt前後exact、copiedCLI exact current、原sources不改。
Root另讀舊R6 subject映射422 production closure：372同49變1missing，缺的是lib/png-rgba-decoder.mjs。舊candidate /home/chenkuichen/app/jcv-podcast.worktrees/ep64-cards-r7-window-r6/ 有104行portabledecoder與checker兩comparison callers相容，但整R6因別的one-off phase6部署gate已真Codex REJECT。舊decoder8940c5af只reference未接受；不能移整檔checker蓋掉current作者/helper/pins，更不能把舊frame/REJECT轉ACCEPT。只讀必要舊reference。

具體proposal：一次真Cloud實作四paths：
podcast/tools/lib/png-rgba-decoder.mjs（新）
podcast/tools/lib/png-rgba-decoder.test.mjs（新）
podcast/tools/check-card-source-alignment.mjs（當版窄hunks，兩comparison callers）
podcast/tools/check-card-source-alignment.test.mjs（當版窄hunks）
保真正PNG→RGBA8 row-major unpremultiplied像素算法、boundedinput/dimensions/output/deflate、CRC/chunk/order/scanline filters/limits、不安裝外部decoder也可解當前renderer RGB/RGBA8 staticPNG。不新平台/依賴、不改renderer/cardpolicy/交易/發布/API。兩已證same rawRGBA8 family可相容，仍需實際相同hash與合法相同dimensions。unknown method不得算相容；filebytes不得當pixels；differentpixel/dimension/prior sha/source/receipt/role/nonce/budget等原gate保。
請你判順序/範圍：portable-first或external-first及invalid vs supported/unsupported失敗處理；不要直接採舊decoder或默認其安全完整。不同格式/動畫/palette/16bit等未支援如何沿legacy明確降級而不冒像素、malformed PNG怎樣拒絕；是否四paths足夠，避免用抽象guard/過度安全擴出新工程。

舊assert差額必有證明示：
current alignmenttest約1832『PIL同pixel跨method必拒』需改成knownfamily相同RGBA正例，屬contract修正，不是刪assert湊綠；
約1841『validPNG無external必退fallback拒』portable加入後不再合適，必改成真正unsupported有效格式的fallback/unknown負例保留邊界，而非移除負例。
其它原tests/斷言必保，真invalid/mismatchedpixel/尺寸/CRC/zipbomb等負例不能只mirrorimplementation。至少新direct helper＋兩真CLI consumer正例/負例，以獨立knownRGBA/ffmpeg/Pillow oracle（fixture工具有ffmpeg/PIL；不以production返回值self-oracle）證明。
新source窄Done只 SOURCE_PIXEL_DECODER_ACCEPTED：raw task ID/full diff/exact4pins/controller meaningful regressions＋一次獨立Pi source覆核；不是全C11/native/formal/已錄EP64重開，不改one-off phase6/roles/manifest/CIselectors由root末尾合版。

你唯一可寫output：
/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024/podcast/review/system-completion-2026-10-24/C11-pi-design-review
請讀前後必要source/ref pin保全，寫report.md、report.json、evidence-manifest.json，給ADOPT_AS_PROPOSED／ADOPT_WITH_MODIFICATIONS／REJECT_DESIGN及具體最小scope/Done/正負驗收/rollback（不刪oldreceipts、不重開budget），指出仍待而非假fullAccept。不執行suite、不修source、不叫Cloud/其它模型、不外網/安裝/CI/VM/正式/Notion/寫canonical。最後回覆原生設計結論。
