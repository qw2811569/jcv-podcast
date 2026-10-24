# C11 Pixel R4｜5100同thread工程接受覆核

## 結論：SOURCE_PIXEL_DECODER_ACCEPTED（完整四路source-only窄scope）

**T1閉合，接受此次四個frozen source pins對accepted base的完整四路delta。** 沒有剩餘具名source阻擋；不是只接受單test檔，也不是接受候選整樹。R3原REJECT及其native final／closeout不改簽、不重審。R3已證F1/F2/F3的production修正，因本版production與direct decoder tests逐byte相同，得以沿用；R4補上唯一缺的真路由與完整controller綠證據。

此結論**不是root已採碼、完整C11、native、staging、formal、舊R6／phase6或EP64 budget／nonce重開接受**。root後續只可窄採以下完整四路，保C14/C04及其它accepted source；不能checkout/reset候選整樹。

## Subject與實際核對

- Thread `5100e09c-1137-4974-871a-387a868e7cc5`；唯一Cloud task `task_e_6adc27939e008323847852086791bc97`。
- fresh shared AI_CONTEXT/check：**PASS revision88**，state SHA `4c1e82db387b477de6bab450bf3f1ae0c966bea1ca4a34395653aae75e2489f4`。host `jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`；本次沒有環境操作。
- Root physical `/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024`，HEAD `971691f800e2b5c4cb8dc481cc950674c3032e4b`。
- Candidate physical `/home/chenkuichen/app/jcv-podcast.worktrees/p3-pixel-source-c11-r4-20261024`，HEAD/seed `363fcdf719e5646c1180a43617fef8962c52f94d`。seed中的R3四檔只是**UNACCEPTED起點**。
- Accepted base `e4989b023263120d6d7c4f9f15d6d3a5c683f1a3`。獨立以真Git preimages在記憶體重建`source-only.diff`，exact產生四frozen檔，沒有apply。另證root四preimages在e498／971與現working tree相同：兩舊檔139924B／141297B；兩decoder新path皆不存在。候選整樹不等root，C14不在candidate base，不能採整樹。

| 接受的source path（repo-relative） | bytes | SHA256 |
|---|---:|---|
| `podcast/tools/check-card-source-alignment.mjs` | 144400 | `948aad6999ce054693b480c067de8595ab685d265f45926205a8042136d807b1` |
| `podcast/tools/check-card-source-alignment.test.mjs` | 150858 | `337ce057376e9345b8b011daec15e9528789028b1676fc268ad02fee6a39892b` |
| `podcast/tools/lib/png-rgba-decoder.mjs` | 8073 | `6fdcce7cb7ab1a858fa4bcb9390428eb1132563159abcd55b5f5f8dc528b5eb0` |
| `podcast/tools/lib/png-rgba-decoder.test.mjs` | 9177 | `5d443e859104be2072f0dfb864f1d13506a121f48ae155849c8f2efec198f294` |

三種diff分清：

- **採碼subject** `source-only.diff`：47232B，SHA `1c6cc697c5011ff3b9765d9b9b38590284c23b2b817f2c022ea9653448105352`，對accepted e498完整四路。
- `native-test-only.diff`：6322B，SHA `fa860267ecdd05a4901eaa5ef553d1d8b015a93f66f633c69f5d01c5deece6c9`，只對未接受seed的本輪callback修復；不能當完整交付。
- `native-full.diff`：126744B，SHA `a4129e688657ce0682c8610e873599d8ad8d5379d6c08ef78883ff75c200b20d`，52 paths＝1 test＋51 author原件，不整包採進source。逐hunk在記憶體重建、Git blob prefixes／postimage核對exact；作者3250B原test-only.diff亦獨立重建同一test pin。

## 1. 唯一T1 callback修復與真綠理由

相對R3只改`check-card-source-alignment.test.mjs:1935`起具名ordinary verify callback。獨立以實際R3檔與seed內容比對：prefix SHA `26e0a27d6df4f638f6d54d1ff83a7fd7c83e6394b557ced364a5c0ea49f0f936`、suffix SHA `ab2337404f3a9056c797d849d9871ddc25727a34f029b73bc9368be260be4030`；callback外全bytes相同。其它三source同R3及seed exact。沒有改全域fixture/run、scope helper、同method正例、skip或production。

callback保留prior `supported_static=true`偽旗標，新增knownRGBA hash／2x2／16B斷言。其局部child PATH只前置ffmpeg、ffprobe的exit127 shim，保原PATH及真Python；同env先probe PIL，再直接spawn同fixture copied CLI／ep44／cwd／30s／NODE_OPTIONS。沒有改process.env或全域禁ffmpeg。

**不是只信diagnostic自填字串：** `hasPillow`來自真import結果；有Pillow分支明確match實際CLI輸出的完整`record 用 ffmpeg_rgba_pixels／這台是 rgba_pixels（跨解碼方式只允許 current portable supported-static PNG）`。expected status **1**、spawn error/signal檢查及receipt **byteexact**仍強制成立。故不能靠缺工具、hash不同、metadata錯誤或missing reviewer先拒來湊綠。無PIL分支仍執行實際fallback拒絕、精確match不同family訊息，不skip、不冒稱Pillow coverage。

Controller唯一完整兩suite原件：Node24.13.1，2026-10-24 **03:48:43.010756–03:50:46.233376Z**，**169tests／169pass／0fail／0skip／0cancelled，exit0**。stdout **16376B**、SHA `4005fc6b7dbda6da2831d44059d6e89a40017f0709093f91bd0a4646bc8b311f`，stderr空，四source before/after exact。

原stdout109–111行具名case為✔，並有`Pillow capability: available (10.2.0)`及`Observed current route: rgba_pixels; prior route: ffmpeg_rgba_pixels`；上述真輸出regex與receipt斷言隨case通過。讀原controller runner確認subprocess正常繼承環境、兩suite完整執行；ffmpeg與原PATH python3/Pillow能力streams exit0，無全域decoder shim。**因此R3「實際same-ffmpeg合法成功卻期待1」的T1已精確修好，不是把期待改0或放寬契約。**

## 2. Production契約、fresh反例與正例並存

未擴成完整PNG平台。R3審查結論的三修正仍綁此次相同pins：F1只由current portable decode成功的runtime Symbol授予新跨method權限，JSON receipt不能偽造，既有unsupported同method legacy保留；F2原size必為canonical正整數字串、不先正規化`02x2`；F3 actual PLTE entries約束tRNS，在unsupported返回之前terminal PNG_INVALID。portable-first、invalid/limit不fallback、64MiB bounded read、16384單邊／128MiB RGBA與filtered各別界限、inflate當次限額／exact length／filter0–4及真RGBA順序等既審內容未改。兩callers、source/history/role/render/font/budget的既有門檻未因test修復更動。

本次重新**只讀核對**R4 controller fresh原件，不重新執行：

| 分帳 | 結果及原件核法 |
|---|---|
| 2 helper分類 | valid unsupported＝exit2／PNG_UNSUPPORTED；malformed PLTE1/tRNS2＝exit1／PNG_INVALID。decode streams/hash核對；helper無receipt，不算consumer。 |
| 11負consumer | F1/F2/F3兩入口六案＋shape/rawlength/unknown/CRC/pixel五控制，全exit1，11組receipt-before/after逐byte exact、streams SHA相符。F1兩入口stderr是supported-static gate；F2 canonical拒；F3 terminal tRNS exceeds PLTE entries，不以probe exit2／review缺件代結構拒。 |
| supported跨method兩正consumer | ordinary／scope皆exit0；外部工具不可用時current portable仍成功，legacy→portable不被一律擋。兩fixture四prior圖共8對真ffmpeg/Pillow raw exact，known alpha0隱藏RGB為`285a8c00c83c14ff1ea046ffdcc81eff`。ordinary receipt exact；scope4→6，prior像素／raw長度、renderer、templates、roles、source（授權deliverables除外）、history append-only自核成立。 |
| 合法unsupported同method兩正consumer | ordinary／scope皆exit0；unsupported cover prior與current皆ffmpeg，沒有為湊F1負案封死合法legacy。各一對真ffmpeg/Pillow opaque raw exact：`285a8cffc83c14ff1ea046ffdcc81eff`。ordinary receipt exact；scope4→6及protected fields/history成立。其它supported prior仍保原rgba method，不冒稱全組都ffmpeg。 |

另核fresh F1兩案的opaque raw與兩外部oracle逐byte相同，確保其拒因是method/applicability而非alpha0 oracle不符。scope正例review markers為**synthetic**，不冒真人模型review。**169、13、4分列，不相加為unique native coverage。**

## 3. 作者原件、程序偏差與工程後果

作者51件／96844B逐hash/size/Git blob核對、均由native diff重建相符。能力原件：Node22.22.2，ffmpeg/ffprobe127，Python存在但PIL import1；僅能簽 **PILLOW_NOT_EXERCISED**。作者的fallback綠不充當controller的真Pillow綠。

時序原樣保：006 prechange target碰巧fallback綠；007新target RED；008 full **169／168／1／0skip exit1**，其錯在regex將拒因放在method之前，原stdout已實際輸出正確filebytes跨family拒；只在同callback修regex後，009 target **1／1／0skip exit0**，010 full **169／169／0skip exit0**。沒有刪負件，也不抹R3真RED。

**作者full跑兩次超過原一次要求，屬明示程序偏差。** 這不能撤回或稱完全遵守；但本次工程後果是多一輪受保全的synthetic測試耗用，沒有新的production/source scope、假oracle或receipt洗白。最終單callback delta經完整比對且正常controller獨立唯一全suite真Pillow綠，故不是此次source接受阻擋；不據此授權未來再超次或重開EP64預算。

## 4. 保全、容量與交付界線

首末自行核四sources、全部R4 **422件／1355831B** hash/size，並核R3 **421原件＋四source**及protected snapshot429 entries（可能重複同path），均unchanged。R3本審原15件按原manifest逐件仍exact；root後補envelope/closeout只保全、不改寫其歷史解釋。既有`prompt.md`／`root-preflight.json`未覆寫。`source-before-after-pins.json`記錄首末四pin、manifest及已驗file-set digest，避免複製422檔或重貼所有raw。

本審只跑read-only Python audit及Git show/ls-tree，**新產品tests＝0、新consumer CLI＝0、模型／子agent／Cloud／CI／VM／網路呼叫＝0**。audit初版三個讀取假設錯誤（empty new-file diff無`--- /dev/null`、callback suffix邊界少一換行、legacy正例僅cover為ffmpeg）已修正；各attempt streams保在本目錄，最終完整byte/hash audit PASS。這些是本審讀檔程式負件，不是產品新案例或產品RED。

未寫root source/progress、candidate、原件或原receipt，未清理／刪除檔案、未整樹複製、未裝套件。最終接受僅綁本報四pins與accepted-base完整四路diff；root窄採、commit與必要的後續驗收由root另處理。若未來rollback，只撤自有四路delta並保留原證據，不reset整樹、不倒退C14/C04、不改他人dirty或已錄／已發布事實。
