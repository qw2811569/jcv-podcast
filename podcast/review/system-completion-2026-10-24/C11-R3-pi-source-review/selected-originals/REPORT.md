# C11 Pixel R3｜固定候選交原5100 Pi覆核

**狀態：READY_FOR_PI_WITH_CONTROLLER_RED。尚未授 SOURCE_PIXEL_DECODER_ACCEPTED。** 四路source frozen，未本機補production或原test，未重跑完整suite洗綠。root沿原thread5100e09c-1137-4974-871a-387a868e7cc5做唯一實作覆核。

真Cloud task `task_e_6adc1a6a1b208323b109f2f589f8be03`，原native UTC submit是2026-10-24T02:39:34.637420+00:00，READY03:01:25.829112Z。Accepted base=f709ca7c283e6e49c60012bdeb39e01574895d62；seed=eb06c44b291f480267a2f35ac06e6edc47325f9c。seed帶入的是明示UNACCEPTED的R2四路完整delta，原R2 Pi REJECT保留，不當accepted dependency。root後續e4989b來源與本四路互斥，未rebase／重派。

Native full217315B/SHA78c2f574bf3bc390fb8f86a04d7331dc1ba707b7278829d484dcda1fa4f1ae1e，22paths僅四source與18作者原件，每個before/after Gitblob exact。source-seal.json列四pins與native-repair-source-only.diff（對未接受seed）及source-only.diff（對accepted f709完整四路），不混用兩種base。作者原件158808B、全部逐byte保留。sparse checkout含完整podcast/tools與必要root檔、own evidence，未複製553MB舊集圖文，未為省空間改fixture或生產斷言。

Node24完整兩suite單輪原件是controller-direct-suite.json/stdout/stderr，03:02:01.130282–03:03:55.917152Z。**exit1，169 total／168pass／1fail／0skip／0cancel／0todo**，四source before/after exact。stdout SHA09ebefa3025ce56eb8f0107858759358062748da34c19193a937e2e6c414ae99。

唯一failed為check-card-source-alignment.test.mjs約1935–1941的ordinary verify「unsupported palette經Pillow不得取得新跨method權限」。這個test直接fixture.run()，未局部shim ffmpeg/ffprobe；native有ffmpeg時current實際是ffmpeg_rgba_pixels，prior也被標為ffmpeg_rgba_pixels，palette含tRNS可真解同RGBA，所以CLI0，而test期望1。controller觀察指向測試未固定它宣稱的Pillow路由；仍交Pi獨立判定，不能自行當source已接受。**沒有全域關ffmpeg重跑、沒有本機改test或改assert。**

原Pi13觀測的最終對照在controller-13-observations-final.json：2個helper分類＋11個最終consumer，各自原件路徑清楚。valid palette仍PNG_UNSUPPORTED/exit2；PLTE1/tRNS2現在PNG_INVALID/exit1；F1/F2/F3 ordinary與scope六個原錯放行案例現均exit1且receipt byteexact；shape/rawlength/unknown/crc/pixel五controls均exit1且receipt byteexact。scope在結構階段拒絕就記真exit1，不補造review、不拿missing-review2當成功。

四個額外真consumer正例另列controller-four-positive-final.json：

- Supported static legacy ffmpeg→portable ordinary／完整scope兩例：全部外部decoder shim，仍exit0；每例四張prior均先用真ffmpeg與Pillow解出已知16B，含alpha0底下RGB，兩者exact。ordinary原receipt byteexact；scope4→6，prior hash/size/rawlength/rel及source/template/renderer/role/history等保護有核。
- Valid unsupported palette同ffmpeg method ordinary／完整scope兩例：真ffmpeg/Pillow raw16B exact，同method仍exit0，scope只合法append兩張。證明F1修訂沒有一律禁止所有fallback／unsupported。

13觀測、4正例與169suite分帳，不相加當unique或full native coverage。scope的兩provider review markers全部是synthetic fixture輸入，不是真模型內容審查。

controller準備負件原封保在controller-run-receipts.json及原streams。R3作者把BASE_PIXELS第一alpha改0以覆蓋透明RGB，最初沿R2 opaque oracle的兩F1與兩supported正例在正式consumer前停住；沒有產品反例。後來只新增own opaque初始fixture，用原test既有makeFixture/writeScopeCards等helper產合法episode輸入、真CLI首次record，再跑原Pi palette兩F1；已完成的2分類／其它9consumer不重跑。supported正例則用明示alpha0 knownRGBA。legacy driver最初因own保護清單誤改Pi-reference結果檔名而在CLI前ENOENT，後來修own準備並跑缺的兩正例。所有v1 driver/streams/結果/舊helper bytes保留，新增corrected檔與子目錄，不改production/test斷言、不刪負件。這些setup問題與Node24 suite的真RED分開。

作者Node22原件亦分層保留：初始decoder RED17/16/1；凍結起點full RED169/164/5（F1真external缺件）；中途green-full仍exit1/167pass；最後green-final exit0/169pass/0skip。作者無ffmpeg/Pillow/Node24如實記，不拿Node22綠代controller RED。source direct tests現有真64MiB+1 Buffer／sparse-file input limit、16384x2048獨立filtered bound與1MiB→1039B zipbomb（ratio1009.22）的證據；Node24這17個decoder tests全過，不以公布常數或6B長度代替。沒有額外安裝或下載。

待Pi核：production是否完整保留trusted portable supported-static新權限、原字串canonical與實際PLTE entries邊界，及這次紅是否只test路由缺口；不能預設沒有其它缺陷。conditional-test-only-work-order.md只是下一張單test檔工單準備，NOT_DISPATCHED。只有Pi確認及root另派才可動下一輪，不在此候選私補。

本輪0 CI dispatch／部署／正式receipt／EP64重開／renderer或roles改碼。原R2、舊R6 REJECT不改簽。是否SOURCE_PIXEL_DECODER_ACCEPTED由root同版review後決定；fullC11/native/staging/formal一律未簽。
