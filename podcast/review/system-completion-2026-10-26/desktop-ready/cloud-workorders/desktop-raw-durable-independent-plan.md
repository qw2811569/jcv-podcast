# Raw durable：先獨立測試，再串行產品

**待 Root／原 Pi 裁定，NOT_DISPATCHED／0source／0suite／0模型／0網路。** 本件僅交下一兩張工單的規格；作者不能依本文自行起跑。具體38個案例、source行號、觸發、Root expected及證據契約以同目 [desktop-raw-durable-cases.json](desktop-raw-durable-cases.json) 為準。你不是唯一工作者，只寫具名owner檔，不改他人、舊tests、controller、workflow、VM或外部checkout。

## Before與舊帳永久保留

Cloud IO候選 tree=`2b812276b8ad916945f14744af9cc4e39fdf77d9`：

- `podcast/tools/podcast-apps-transport.py`，34395B／mode100644，SHA `ac185e097ede898d9c656282612b343d587726e46c3a6ec48fbfd73b07bb8f2b`。
- `podcast/tools/podcast-apps-transport.README.md`，4331B／mode100644，SHA `18e160d26236ca458ea70113e0e9107a2a8fad5a7b701342316f740e3e7641c6`。

來源仍**未採用**。`cloud/desktop-raw-io-continuation/root-audit/`有full57 pins／caseproof／30 public commands原件；archive-source-case-readback保 continuation dev1 RED、dev2與final14 PASS。舊environment dev1＋continuation dev2＝**原3dev＋final1**，unused1退休不再派；不是本輪產品額度。14綠只證IO checkpoint，不證本件durability／RPC／32MiB／NOOP／reconcile／receive／CLI或正式。

## 一條真正正常流程

固定原四API，不加public caller override，不造provider平台：

```text
OS caller A：inspect_transport(config, manifest_bytes, source_root)
 → send_files(config, manifest_bytes, source_root, receipt_root)
 → durable mapping原bytes
OS caller B：receive_files(config, mapping_bytes, output_root, receipt_root)
OS caller A/C：reconcile_send(config, manifest_bytes, receipt_root)
```

同一manifest/context、同一已授synthetic Codex context及journal；A/B是**兩個真OS process，不是兩台host／兩平台**。A實際HTTP create→PUT whole bytes→finalize→Apps SDK stdio upload；SDK透過provided GET取得相同bytes，存remote store；B從SDK metadata/fetch讀回全件後寫自己allowed output。SUT四API都真跑，reference不能代跑正常鏈。`INPUTS_VALID→FILES_VERIFIED→FILES_RECEIVED→RECONCILED`，皆保 `identity_attested=false`／正確proof_level，不能因此取得writer/grant。

既有兩個facts seam僅 `_effective_context_home`、`_http_connection`。fixture可將這兩個facts接到synthetic home／localhost HTTP；不patch public validators、send/receive/reconcile、mutex、journal、safe-error結果或fake stdin counters。AppServer private primitive故障案例可單獨呼真正`rpc`，不拿它代四API正常鏈。所有網路只在test子程序的loopback；0real provider/model／真憑證。

## Root／Pi先裁六個精確契約

1. **safe error。** `TransportError.public:24–32`不得再接受任意provider message；HTTP create:224／finalize:249原body.decode[:4096]不可進public、stdio、unknown journal:418–421。提案保原closed ERROR欄位，另明列可選closed `provider_error={channel,operation,category,numeric_code,retryable}`；channel／operation／category由Root enum映射，不照抄任意message/data/content／URL／account。JSON-RPC:299與tool:307不能一律抹成APP_TOOL_ERROR；提案`APP_PROVIDER_ERROR`搭typed safe category，或Pi封另一個具名等價碼。JSON-RPC numeric code／HTTP status可保合理整數，不信任raw文字。remote mutation UNKNOWN不得因provider說retryable就自動重送；官方finalize `status=retry`的原有界續行另保。
2. **RPC deadline與context。** `send:278–280`真stdin write/flush須與read/parse/notify同受本次deadline，不能在:283開始計時前卡住。private短deadline只用於故障測試，正常配置上限不降成tiny。AppServer:257只forward**父程序原已存在的CODEX_HOME精確值**，不可從caller config改值／搬auth／換context。原proxy/base/version/ephemeral/fileParams門與cleanup保。
3. **NOOP驗哪一組bytes。** 提案：首次所有snapshot完成前須驗source；snapshot一旦durable且與manifest/receipt同identity，後續send判定釘住snapshot＋mapping＋完整durable verified receipts，不用mutable source冒immutable snapshot。保原completed NOOP零auth／AppServer／HTTP；這是local完成原件的NOOP，不冒fresh remote驗證，fresh metadata/fetch由reconcile另驗。:403–406現只驗source不是正確充分集合；snapshot缺失/改動不能靠正確source宣稱NOOP。若Pi選不同政策，Root先修metadata凍版，不能讓產品作者自行猜。
4. **receive partial。** receive須用同journal／manifest identity的真互斥與durable before-effects intent；全remote驗過才install，成功前file／parent dir／receipt durability閉合。提案本checkpoint遇partial install且沒有complete receipt回UNKNOWN/HOLD，保bytes、不自動重裝；只有complete receipt＋exact output才NOOP。沒有新增`reconcile_receive`公共API或私自復原入口。
5. **reconcile。** :456–458僅驗local mapping不夠。只有可關聯manifest/member的有效durable remote receipts／known IDs，經真metadata＋fetch逐bytes/SHA讀回，才能RECONCILED。可依完整receipt恢復未commit的local mapping；不得search、猜ID、create/PUT/upload或拿未發生結果填收據。缺IDs／遠端UNKNOWN／drift保持UNKNOWN，零重播。
6. **CLI與cross-host界線。** CLI正常測試必跑原argparse/dispatch及`__main__` error/exit，原source bytes不改。建議test-owned CLI worker用`runpy.run_path(...,run_name='__main__')`，在首次進SDK `cli` frame前由受審one-shot trace只綁上述兩facts seam，隨即移除trace；實際kernel argv與effective CLI argv分欄保存，不能把wrapper argv冒原SDK executable。此bootstrap須Pi先審，不可私加HTTP env/URL/public override。跨host mapping.config_ref及trusted sender authority仍是**另具名mailbox scope**；本輪不鬆綁、不重寫cfgRef冒receive。若真跨host正常caller必須此時解，Root另封不可由caller自選、在receiver本機anchored的trusted sender binding/schema及完整測試，再由Pi裁；沒有已封binding就不加該功能或聲稱跨host已接通。

## 工單 T：獨立test owner

### Scope與輸入

只新增三檔：

- `podcast/tools/podcast-apps-transport.durable.test.py`：獨立38 cases及完整舊14 regression的唯一入口／aggregate index。
- `podcast/tools/testlib/podcast-apps-durable-fixture.py`：loopback HTTP／SDK peer／remote store、被動OS與fd觀察、deterministic大檔、test-private raw出口。
- `podcast/tools/testlib/podcast-apps-durable-worker.py`：每API／CLI獨立OS child與READY/barrier；只兩facts seam，保public實碼。

本件38-case metadata、2b812 before兩產品、原14三test/helper、43份原expected/golden source、原Root capture與source pins全部唯讀。fixtures可重用原golden／reference作**framework control**，不重寫原14 expected，不拿candidate validator當expected。原Root inputbundle／case-matrix／catalog全部實際讀取檔納seed／CI同樹，不能假有本機review目錄／舊Git refs／installed P1。

新38＝2個framework golden＋36個產品／primitive案例，每case有可定位實碼觸發，非只列拒絕。完整清單見JSON；涵蓋：四API32MiB正常鏈／真CLI、CODEX_HOME、5種安全錯誤、4種實體RPC故障/壓力、容量上界、durable effect順序、4組O_EXCL碰撞、3個crash點、3種NOOP、3種reconcile、5種receive、兩種ancestor race、CLI拒收、真lifetime。

**OS觀察不能代產品reap。** 先被動記SDK child的PID/start_ticks/NUL argv、returncode及/proc/state/FD事實；observer不得先`poll()/waitpid()`清Z再宣稱產品cleanup。R/S正常變化不是identity漂移。產品處理完後保存residual／unknown與stdio閉合；harness才可收自己剩餘程序並明列kill/wait，foreign child不殺不reap。不得固定child數／fsync數；每個實際started child有provenance、完整退出或殘留原件。path race允許合法dirfd實作，核的是不讀送foreign bytes／不寫foreign或protected inode及check→effect實際關聯，不要求改回特定pathname寫法。

### Capture及命令

Root使用已受審v2.1 metadata capture，engine=`python-script`，唯一完整test argv：

```bash
python3 -I -B podcast/tools/podcast-apps-transport.durable.test.py
```

該入口先跑原封不動的：

```bash
python3 -I -B podcast/tools/podcast-apps-transport.contract.test.py
```

再跑完整新38，無filter／compile／import probe／第二suite或quick smoke。仍保兩段各自完整unittest自然footer，不將caller總數與subsuite數相加冒unique。Root的單一`PODCAST_APPS_TRANSPORT_PROOF_ROOT`下分`io14/`與`durable-v1/`，子程序各接自己既存absolute root；舊14原index完全保，aggregate `index.json`只機械加evidence path prefix，schema=`podcast-conformance-case-index/v1`，固定52 required IDs／4 golden IDs見JSON。不讓兩suite競寫同index，也不增加controller未知env。

每輪相同完整52案例；基線可如實EXPECTED_RED/NOT_REACHED但goldens全PASS、0HARNESS。正常退出且產品RED＝CAPTURE_COMPLETE_PROOF_REJECT，不冒execution unknown；timeout／未reap／stdio不全＝EXECUTION_UNKNOWN，禁止再launch。任何RED都先收全stdout/stderr／case/index／footer，不first-RED kill。

**建議上限，須Root封後才有效：** T為1 harness-dev＋1 baseline-final＋原Pi1；baseline始終exact2b812，不能偷偷帶產品修復。封final後停寫停跑。Done＝框架goldens真PASS、full IO14仍PASS、before新case真逐項診斷（可RED但非HARNESS）、完整archive可還原、原Pi對tests/expected/limits/caller API接受。框架假positive、reference代SUT、缺actual OS/pipe/raw或任何frozen變動即退件；不能改產品救框架。

## 工單 P：框架接受後才發產品owner

只寫原SDK與README兩檔，before仍具名2b812＋已接受T三檔／metadata／full closure，不繼承任何未接受旁支。原四API signatures／兩facts seams／capacity常數／0LLM／exchange／身份聲明保留。必閉前述六項及JSON所有實例，O_EXCL False／I/O例外／cleanup不覆蓋primary；對unknown與foreign record不可清鎖、重建request、改ID買新窗口。

先取得test owner封版停止回執，產品作者不能改任何frozen test／golden／expected/controller。若測試框架本身錯，停交Root／獨立test owner，不在產品票內patch救綠。本checkpoint未授writer/grant/consumer／mailbox新接線或任何provider account操作。

**建議新scope上限，須Root/Pi採納後封：** 4dev＋1final＋原Pi1；每輪完整相同52／`require_all_cases_pass=true`／4 golden PASS，0skip/NOT_REACHED/EXPECTED_RED/HARNESS。封產品exact bytes後唯一final，之後停寫停跑。原IO票3dev/final1永久保留，unused1不轉移，本件不是把舊票洗成新綠。Done＝全部52產品模式PASS、full source與前後pins/caseproof/raw/usage ledger/cleanup、原Pi full SDK Source接受；仍非Desktop／CI／native／formal。實際命令額度由Root封manifest，不由作者口頭加輪。

## 大檔、容量與原件出口先封，再launch

`D-NORMAL-32M`用**實際33554432B whole member**。payload明標為確定性高壓縮synthetic pattern；source、immutable snapshot、HTTP PUT、provided GET、remote store、Apps fetch、B output都保存完整原bytes，base64 scalar為44739244B，JSON-RPC envelope/newline實長另實測。至少兩個caller真OS process及各SDK process的實際PID／ticks／argv／RPC streams／RSS-HWM採證。這只證本次32MiB正常鏈與實測RSS，**不證低熵等於低memory、總256MiB、512MiB任意frame或所有payload最壞峰值**；不降MAX常數或只印size冒整包。

先由Root封closure／raw預算及檔案出口：

- 不把32MiB random/原raw直接stage進nativeDiff。完整source/generator與可逆 **gzip/tar/base64 wholearchive＋regular-only inventory**出件；根據確定性payload實際高壓縮，仍包含每一原raw，不以generator-only、tail、摘要、hardcoded counts代替。
- 提案whole outbound ≤16000000B；每stage完整gzip ≤2000000B／base64 ≤2800000B，產品最多5stage預留其餘source/JSON。uncompressed raw預算1600000000B/stage；T起跑free至少4300000000B、P至少9100000000B，每stage前free≥2700000000B；這些是**Root/Pi待封工作預算**，不是現況已量到或本人hardcap。保持舊raw不刪，依真frame數/閉包算空間；數字不合先修metadata出口，不啟測後刪證據。
- 每case teardown**之前**寫完完整input/output/frame/HTTP/OS/FD/stdio/journal/cleanup原件及nonempty inventory；index evidence只用contained relative regular paths，逐件bytes/SHA／mode可驗。全stdout/stderr到footer，full archive先durable再對外summary；Root offline嚴base64／gzip/tar path/type/count/hash還原。
- errors只用明標synthetic token/account/signedURL哨兵；正確產品public／stdio／journal不能留它們或各自hash。fixture原始惡意response/SDK frame可留在明標synthetic test-input proof；不把fixture producer raw誤判產品外洩，也不裁掉baseline真洩漏負件。fail訊息只報具名分類，避免assert repr再把哨兵拷一次。絕不讀真auth值或以其hash當測試資料。
- 若容量/pack超限而尚未launch，metadata拒件不吃suite；若launch後已完成但proof超限，保存原raw並PROOF_REJECT，不能截短、kill第一RED、重跑或重送Cloud。來源執行UNKNOWN停，不以回收傳輸變更重買測試額度。Root可按原transport recovery回收同session原件，不加模型。

## 同樹CI與交接

Root封T／P的全部literal＋computed＋spawn closure：SDK／stdlib runtime／test child／SDK wire fixtures、原43檔expected sources、Root case metadata／newfixed expectedsets及full regression，保各個source locator與bytes/SHA。只看Python import不算HTTP peer／CLI child／RPC原件可執行閉包。

Source接受後，交CI integration owner將本件**實際新suite名**與52-case固定consumer契約接原required fast；pure IO14不能再次取代durable。新CI proof receiver須供自己private proofroots、驗產品allPASS／完整expected/evidence/raw archive，在原workflows/M1/七pins不變下收全log。原H1/LOCAL/Cloud每層分帳，不提前消耗H2。

最後交付：Root/Pi六項裁定、T accepted exact refs、P source exact refs、每票真command ledger/caps、case/index/full archives、source/runtime closure與CI接件表。保留舊IO的14綠及所有RED；source是否接受由Root／原Pi裁，不由本規劃或model READY代簽。
