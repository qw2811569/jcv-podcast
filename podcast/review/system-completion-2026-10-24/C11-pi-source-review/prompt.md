# C11 Pixel R2 同原設計 thread 的一次 source 實作覆核

續 thread 5100e09c-1137-4974-871a-387a868e7cc5。你 02:02:42.493Z 的 ADOPT_WITH_MODIFICATIONS 是設計，不是 source 接受；現在請獨立審一次真 Cloud 回收的四個 frozen paths。本人已授權繼續施工；這次只審，不修碼、不另派模型、不開 Claude、不部署、不寫 canonical/receipt/registry/交易。你不是單獨在 codebase，保其他人的 dirty/新檔。

先讀 /home/chenkuichen/.config/jcv-development/AI_CONTEXT.md 並執行 shared-context.py check。controller 最近 rev87 PASS、SHA9c027d8d04f7b01f4acc9df13573b73b7831e655f4b5446b0b11c44bc70da737。確認 physical cwd/repo/host。graph 既知 tools excluded，可精確 source read/rg fallback，不 reindex。

accepted root（只當比較及報告位置）：/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024，現在 HEAD f709ca7c283e6e49c60012bdeb39e01574895d62，較622f僅多S1三個互斥 helper/test。candidate physical root：/home/chenkuichen/app/jcv-podcast.worktrees/p3-pixel-source-c11-r2-20261024。source base622f12fde5efd17ece9382f143ab07502617f9fb，seed41b9951d26668706e9b124997341e8663856310d，唯一真 Cloud task task_e_6adc12db25748323b128be2dc6438956。native-full.diff132582B/SHA ca1fdd426101cb5cf3e85bb62f8ad277c5ee9ba58e321f05d8f70f4ff360cc8d，source-only.diff48912B/SHA16cac851b6f3489f0381d93fd8958eea1b130c27233a30143625d2efbf934f60。

candidate 下原件入口 podcast/review/system-completion-2026-10-24/C11-Pixel-R2/：source-seal.json、controller-native-verification.json、review-package.md/json、work-order.md、author/report.md/json、author/raw/、source-only.diff/native-full.diff；controller-direct-suite.json/stdout/stderr、controller-cli-oracles.json、controller-cli-postcondition-audit.json、兩個 controller-cli-*-no-external 目錄及 controller-cli-oracle.mjs。root 設計權威是 accepted root 的 C11-pi-design-review/report.md/json、root-design-decision.json；原 source-applicability 七案仍在，舊 R6 decoder 只 reference，整 R6 REJECT 不變。

四 source pins（controller 剛再次獨立 hash/size/Git blob exact）:
- podcast/tools/check-card-source-alignment.mjs 143210B SHA eb825de2d56b9390a53579e9280f73918544e53821eed4269ca7bc89845ca364，blob a33a5b5fc6494bf393cc202bf341312969c8ea78。
- podcast/tools/check-card-source-alignment.test.mjs 143983B SHA b4801235a9d99b34cb1a3f5bdb8fa3f8bdb20a569120107fad5cebfd9fbaa799，blob91a0806b571d7ee87ba2479913b436a389efd163。
- podcast/tools/lib/png-rgba-decoder.mjs 7945B SHA b8219cce6c23ee39a17974dab7bc8abd15d891c5c9ff4c5e001524afe694d643，blob0b11af8dc23d9219856afe31a7f2458309d6ae32。
- podcast/tools/lib/png-rgba-decoder.test.mjs 6945B SHA948e0517d709100537dfd956ab5b86ede71d8565b14ad96e5985866672fb543e，blob3dc896e1517e66d96b8025e49e2048abf5648294。

作者 Node22 真153/153/0skip，Node24及外部oracle缺件如實保，不能借為controller。controller Node24.13.1 真兩direct完整153/153/0skip、exit0（02:21:05–02:23:27），source before/after exact；不要再完整重跑。controller 兩真 CLI ordinary/scope都exit0，prior四卡各 ffmpeg/Pillow 真raw16B逐byte等已知hash0d1017f1f16e24a50527eddbb58a5ecf9119e425cc125e20b8fccfaafd05c3fa；ordinary receipt exact；scope原probe exit2→兩synthetic reviews→真CLI4→6。第一次postcondition harness錯把新允許method migration仍要求字串不變，原紅已保，另對同次已落盤產物16項audit PASS，沒重跑CLI/改碼。synthetic review不是你/Claude真審。author/raw/four-path.diff是原工作diff，漏當時未tracked的新增helper；權威native-full/source-only包含四檔，勿改原件。

請審完整必要設計契約，不以153綠代替。特別核三個 fresh 靜態注意處是否真產品缺陷，需具名最小動態反例與 receipt before/after（可在新報告子目錄建 isolated diagnostic；不能動production source或重用正式收據）：
1. decodedComparison 約653–678 是否只看已知labels就新允許跨family，而沒有證明 current/prior 為本票 supported static PNG；合法unsupported/動畫是否也可只靠label吃到新權限。設計明文只放寬可證 static supported PNG；legacy同方法保，不要求動畫decoder。
2. canonicalPixelSize 是否把02x2正規為2x2，違要求原字串 canonical正整數WxH；兩caller都要合法同尺寸，unknown/missing/invalid不能被truthy略過。核 raw_length、實際重算hash與 dimensions 不同但raw相同等。
3. palette tRNS 長度是否只比較2**depth、沒有驗實際PLTE entries；unsupported也須先掃必要合法性/CRC/order/IEND，已知 malformed不能 fallback。

另核 portable-first、RGB8/RGBA8正確row-major unpremultipliedraw（alpha0 RGB保留）、filters0–4、input64MiB/單邊16384/RGBA128MiB/filteredsize有界、bounded exact inflate且完整消耗stream、CRC/envelope/IDAT/IEND、invalid/limit terminal（有外部工具也不能洗過）、validunsupported fallback及filebytes語義、未知方法一律拒；兩舊assert的明示contractmigration及替代正負例、scope/history/source/renderer/font/role/budget保護。不要擴成新完整PNG平台或另案phase6。

只在 accepted root /podcast/review/system-completion-2026-10-24/C11-pi-source-review/ 新增 report.md、summary.json、必要diagnostic原碼/stdout/stderr/receipt/pins/evidence-manifest.json。prompt已存在勿覆寫。摘要列 verdict SOURCE_PIXEL_DECODER_ACCEPTED 或 REJECT、sourcepins、實跑新案逐項結果/exit/count、不加總原153與重疊案例成unique；若 reject 把每個具名反例連到原契約與窄修四paths，不弱化assert、不本機補修。結束 fresh核四source未變。native/staging/formal/fullC11一律不簽。
