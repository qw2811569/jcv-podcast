# C11 Pixel R4：只修 T1 單測試的 child-local Pillow 路由

## Owner、依賴與本票邊界

你是真 Codex Cloud source 作者。你不是唯一工作者，不回退其他人。只寫 `podcast/tools/check-card-source-alignment.test.mjs` 中現約1935–1944、名稱為 `ordinary verify：unsupported palette 經 Pillow 不得取得新跨 method 權限` 的**單一 test case hunk**。必要變數、probe、child setup、路由斷言與 cleanup 均只放這個 callback 內。原 callback 外所有 bytes 不變。

Accepted base：`e4989b023263120d6d7c4f9f15d6d3a5c683f1a3`。Seed 另帶原 R3 完整四檔 delta **45468 B／SHA256 7b90a6b656320487d97533ba21fc83a3244bc972f4c1a5b801ebd0558a8fd0be**，這只是明示 **UNACCEPTED R3 startingpoint**，不是接受依賴。原5100 Pi R3 REJECT：只剩 T1 測試未固定所宣稱 Pillow 路由，沒有發現新 production blocker；原169/168/1/0skip與所有負件保留。先全文讀 reference/pi-r3-source-report.md、summary及 conditional work order。

原三檔必 exact：

- checker `948aad6999ce054693b480c067de8595ab685d265f45926205a8042136d807b1`
- decoder `6fdcce7cb7ab1a858fa4bcb9390428eb1132563159abcd55b5f5f8dc528b5eb0`
- decoder direct test `5d443e859104be2072f0dfb864f1d13506a121f48ae155849c8f2efec198f294`

禁止改 production、任何其它 test case、global makeFixture/run/env、scope helper、合法unsupported同method正例、skip條件、roles/renderer/manifest/CI/phase6、EP64 budget或正式資料。不安裝、不呼模型/agent/Pi/Claude、不CI/VM/外部checkout/Notion/製稿。不能用 global禁ffmpeg重跑套綠。不得刪舊證據、改寫reference。

除了單test source hunk，只允許在本票 `podcast/review/system-completion-2026-10-24/C11-Pixel-R4/author/` 新增原件、報告及精確test-only.diff；不改 controller 工單/pins/refs。

## T1 具體契約

原test `fixture.run()`會繼承ffmpeg。當prior=current=ffmpeg且RGBA相同，合法legacy應exit0；把這個真正例期待成1正是R3唯一失敗。不能修改production使它拒。

1. 在本case建立局部shim目錄，只有 `ffmpeg`／`ffprobe` 回127。僅前置於**本case待驗CLI child**的PATH，保原PATH/python3；不改process.env、不造fake Python／decoder／receipt。
2. 沿同fixture copied CLI、episode、cwd、encoding、30s timeout與NODE_OPTIONS `--jitless` 明確spawn，不改global run。原首錄與prior hash/size/raw16真同RGBA，palette改格式而非改pixel；prior任填 `supported_static=true` 負例保留。
3. 原 **expected status1**、receipt **byteexact** 完整保留。Pillow存在時，必assert實際current `rgba_pixels`、prior `ffmpeg_rgba_pixels`及supported-static跨method拒因；不能只assert exit1或接受旁支錯誤。請用同child env真python3/PIL capability probe，並留下能力＋實際route的 `t.diagnostic`（不輸出secret），controller會核到原TAP。
4. Pillow缺失不能skip/install，能力結果明確列缺件，仍跑同CLI並assert真 `file_bytes_fallback` 跨family拒／receipt exact；不能把此分支冒稱已測Pillow。缺件不能當成功解碼；原script/node child error、signal必誠實處理。controller現有Pillow須真走前一分支才達Done。
5. 本test外所有bytes保持；supported兩入口跨method正例、unsupported合法same-method兩正例不得變期待。適用範圍仍source-only，不授fullC11/native/staging/formal。

## Commands／RED-GREEN／原件

先保存node版本與ffmpeg/ffprobe/python3/PIL能力stdout/stderr/exit，不能安裝。原R3真RED已在reference/r3-controller-direct-suite.*，不補造Cloud必紅；本Cloud若缺decoder造成舊test碰巧綠，必誠實記錄。

可先跑這個case一次（保原streams/exit）：

```sh
node --test --test-name-pattern='ordinary verify：unsupported palette 經 Pillow 不得取得新跨 method 權限' podcast/tools/check-card-source-alignment.test.mjs
```

修正後跑同case一次及完整兩suite一次，各次stdout/stderr/exit分開落author/raw，不能重寫原件：

```sh
node --test --test-name-pattern='ordinary verify：unsupported palette 經 Pillow 不得取得新跨 method 權限' podcast/tools/check-card-source-alignment.test.mjs
node --test podcast/tools/lib/png-rgba-decoder.test.mjs podcast/tools/check-card-source-alignment.test.mjs
```

精確完整兩suite為controller Node24唯一輪的後續驗證，不由Cloud Node22代替。每次輸出腳本及環境能力也留原始失敗。若新真RED，保留，不能為變綠擴票或調assert。沒有Pillow的作者分支必清楚標 `PILLOW_NOT_EXERCISED`，controller仍需有Pillow終局。

## Done／回收／拒收／rollback

交付author/report.md＋report.json：列單test hunk、三source pins before/after、callback外exact、每次command/exit/streams pins、實際capability/route、未達分支，並輸出相對seed的完整單test diff（非只有最後一hunk片段）。真Cloud READY後controller只取一次native full diff、逐path/blob exact回收，不接受空diff代交付。

Controller須以正常有ffmpeg/Pillow的Node24.13.1完整兩suite**唯一輪**169/169/0fail/0skip，以及本case真Pillow路由、原13觀測（2helper＋11consumer）與4真CLI正例 fresh，原R3 RED保留。同原5100 Pi由root唯一call，不由你call。最後只有root可授 `SOURCE_PIXEL_DECODER_ACCEPTED`，不是全C11/native/staging/formal。

只允一native Cloud task與一次本票實作，不自派修正票。超path/hunk、其它三pins漂移、expected放寬、global環境改、skip、假Pillow均拒。Rollback只撤本test hunk，保所有負件，不reset整樹／舊R3／root／他人dirty。
