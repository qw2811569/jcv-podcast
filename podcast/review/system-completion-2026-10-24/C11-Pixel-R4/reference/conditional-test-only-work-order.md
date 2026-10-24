# 條件式下一票：僅修普通 F1 測試的真 Pillow 路由（NOT_DISPATCHED）

本張只作準備，**未授權submit，未建新WT，未寫patch**。待root沿原Pi5100e09c-1137-4974-871a-387a868e7cc5覆核本R3完整原件，確認只是test未固定其宣稱路由且沒有其它source缺陷，root才決定是否派一次真Cloud。不能用本工單先宣告production source接受。

若成立，唯一source ownership：podcast/tools/check-card-source-alignment.test.mjs。本次R3 decoder/helper directtest/checker三檔四pins中的其它三檔一律byteexact，不改任何production、manifest、renderer、roles、CI、phase6、資料或原收據。你不是唯一worker，不回退他人。

真問題原件：controller-direct-suite.json/stdout，Node24.13.1 exit1、169/168/1、0skip，唯一普通verify unsupported palette經Pillow test約1935–1942。它呼叫fixture.run()時沒有局部shim ffmpeg/ffprobe；native有ffmpeg時current與prior都為ffmpeg_rgba_pixels，合法same-method且pixel exact，本應保留的legacy路徑被test錯期待exit1。Cloud無ffmpeg/Pillow碰巧退filebytes而拒，169綠不證真Pillow路由。

最小改動：只在這一測試的child env固定ffmpeg/ffprobe不可用，保python3可用並明示它宣稱的實際route；不得全域禁ffmpeg，不得把production改成拒所有unsupported。F1的prior/current須真同RGBA/hash/尺寸（當版BASE_PIXELS alpha0與palette tRNS一致），不藉像素變化而拒。缺Pillow環境明示缺件，不能skip或裝依賴、偽造Pillow receipt，仍保有fallback拒的誠實分支；controller既有真Pillow要核實這條method跨family拒，不能只看exit1。

保原assert拒絕與receipt byteexact、原method family界線，保scope counterpart與validunsupported same-method正例。不得刪測試、放寬成exit0、改assert期待讓缺陷消失。

原R3 Node24紅、作者red/full中間紅/最後綠、controller setup負件與13+4原件全保。修後真Cloud READY/full.diff/pins回收，controller Node24完整兩suite一次（不是關ffmpeg重跑舊碼），另局部真CLI route oracle；是否需重跑其它source觀測由root依實際delta決定。最後同原Pi同版test/source pins審，再由root決定SOURCE_PIXEL_DECODER_ACCEPTED，非fullC11/native/formal。

Rollback僅撤本test delta，保所有原件，不reset source/他人dirty、不洗receipt或重開budget。
