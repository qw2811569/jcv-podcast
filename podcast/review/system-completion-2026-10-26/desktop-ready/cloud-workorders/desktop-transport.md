# Desktop-Transport：generic原件傳輸port草案

狀態：Root覆核scope後才決定是否派第三Codex Cloud；未派模型／改產品／provider或遠端write。本票只搬有manifest的原bytes並讀回，不重寫source、queue、canonical或排程。

## 可獨立施工的層與真依賴

accepted84=`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`的`podcast/tools/ep65-distribution.py:282–380`確有public `Rclone` port：explicit binary/config、bounded subprocess、copyto/lsjson/cat、full bytes/SHA及uncertain write語義。新generic可獨立於A/B實作，Root依A/B實際真ref整合；不可把EP65 config/schema/封包改號沿用。

Root真formal有限盤點僅證常見3 binary路徑、2 config路徑未找到，原`.podcast-local.json`無exchange欄；不是全機無provider證明。source/local transport可先交，真Drive E2E需該端既有或另核真的rclone/config/remote/private folder與auth。本作者不安裝、不自行登入、不搬Mac/app token，也不要求本人重做已完成三步／Drive16。credential新依賴由Root處理，本票不能假填。

## Owner／scope

你是唯一具名Codex Cloud作者，不是唯一作業者；不覆他人變更、不另開模型／Cloud／子作者。write恰新增：

- `podcast/tools/podcast-native-transport.py`
- `podcast/tools/podcast-native-transport.test.py`
- `podcast/tools/podcast-native-transport.README.md`

既有EP65 source/test全部唯讀。A helper／web/inbox/delivery／policy／registry／manifest/workflow/lockfile及external checkout全唯讀。證據只寫 `podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-transport/`，僅commands/pins/完整streams/receipts/final，不複製產品整樹。不provider網路／遠端write／paid模型／Notion／通知，不建新queue/服務/排程/authority，不複製歷史完整工作樹。

優先以`importlib`沿已pin EP65 module重用`Rclone` class與其bounded call/probe/lookup/verify_remote；不執行其CLI、configure/upload/EP65 proof，不把EP65 host/output限制偷偷改掉。若class某method綁EP65資料，generic自己組參數調既有public `call`，仍在新檔，不抽改原EP65。新碼公開說清此唯讀source/import依賴，完整executed closure納pins。避免複製整套舊程式。

## 精確配置與transport manifest

`config` closed：`{schema:'podcast-native-transport-config/v1',rclone_binary,rclone_config,remote,folder_id,journal_root}`。binary/config必caller原值physical ABS、regular/no symlink，binary executable；credential config只作provider傳入，內容不印／不存／不搬。journal_root為Root預建的固定physical ABS安全目錄；API/CLI receipt_root必exact等於它，不接受以換輸出目錄重置UNKNOWN。配置由Root管理、封定SHA；更換remote/folder/journal配置須另有Root migration／舊負件處理，不是此port的自動恢復能力。remote沿`[A-Za-z][A-Za-z0-9_-]{0,63}`；folder_id沿既有Drive ID形式，不猜ID、不改ACL。原private folder就是provider root，不自建公開sharing。

`manifest` closed：`{schema:'podcast-native-transport-manifest/v1',kind,context,files}`。kind限request/grant/packet/raw3。context closed `{packet_id,writer_ref}`，request階段皆可null，packet_id/ref若存在必保原A/API真回值的exact結構與bytes關係；本port只作資料傳輸，不據context授權。files非空且有序，每件closed `{path,bytes,sha256}`；path為UTF8相對POSIX、無空段/./../反斜線/NUL/CRLF，唯一且不可case/Unicode alias重指同實體；bytes為正safe integer、sha64小寫hex。逐層JSON duplicate/unknown/nested wrongtype拒絕，非有限數拒。

`manifest_id=SHA256(原manifest bytes)`，不讓caller指定重買ID。每件remote object固定`p3-<manifest_id>-<四位index>-<sha256><原安全副檔名>`，scope為配置private folder；path→object name→真ID逐件immutable mapping，不讓caller任指定遠端路徑。Root應交原native packet manifest本身及其列出的全檔；generic不得刪大檔／只拷hash或改原packet identity。

local mapping closed `{schema:'podcast-native-transport-mapping/v1',manifest_id,manifest_ref,config_ref,files,verified_at}`；files每件恰 `{path,bytes,sha256,remote_name,file_id}`。file_id須真lookup取得，mapping自身write-once並讀回SHA。config_ref只含非秘密配置本身的bytes/SHA，不含rclone credential檔內容/hash。相同manifest/config只能同mapping；metadata/ID變動拒絕，不覆舊mapping。

## Public API與CLI（新設計，README必與實碼一致）

Python exports：

- `inspect_transport(config, manifest_bytes, source_root=None)`：純本機驗closed配置、manifest與source bytes。無provider呼叫、零write；回`INPUTS_VALID`或typed拒絕。不得用它宣稱provider存在或已登入。
- `send_files(config, manifest_bytes, source_root, receipt_root)`：只由Root真配置執行。逐檔`lookup→不存在才copyto --immutable --checksum一次→lookup→cat整份SHA/bytes→再lookup exact ID/metadata`；原本已存在只讀驗回，不能覆。所有member成功才write-once mapping；部分成功/未知不發布完整成功mapping。回`FILES_VERIFIED`或`FILES_VERIFIED_NOOP`、mapping_ref、evidence_boundary。
- `receive_files(config, mapping_bytes, output_root, receipt_root)`：按immutable mapping逐一lookup同ID/path及metadata，cat讀全bytes/SHA，O_EXCL temp→驗後rename到隔離output；現有exact檔NOOP，衝突拒且不覆。所有member成功後才寫完整download receipt。不直接copy到staged/canonical。
- `reconcile_send(config, manifest_bytes, receipt_root)`：只讀provider核原UNKNOWN／partial對應remote objects，不copyto、不重送、不刪遠端；exact全件可產新「從負件讀回」receipt，原unknown保留。缺件仍`TRANSPORT_WRITE_UNKNOWN`，不可由absence推零write而自動補傳。

CLI以argparse allow_abbrev=false：`inspect|send|receive|reconcile`，共用`--config <physical JSON> --config-sha256 <SHA> --receipt-root <physical ABS>`；inspect/send/reconcile另`--manifest <physical JSON> --manifest-sha256 <SHA>`；send/inspect用`--source-root`，receive用`--mapping <physical JSON> --mapping-sha256 <SHA> --output-root`。flag缺值/重複/unknown拒；沒有`--live-verified`或任意shell args。inspect可不寫receipt，給receipt-root也不授write。author只實作此介面，不執行真provider。

source/output/receipt root彼此不得重疊、symlink/alias或落canonical/protected root；source只讀，output/receipt必Root預建隔離目錄。同一manifest/config的journal沿Root指定固定receipt_root保全；不以換receipt_root、transfer_id或session躲unknown重送。這是transport evidence journal，不是第二個writer authority。

## Bounded I/O與unknown

沿原flags：`--ask-password=false --retries 1 --low-level-retries 1 --contimeout 15s --timeout 60s`，固定private folder、skip shortcuts、無env-auth，shell=False、有限環境。每個provider subprocess有monotonic上限、stdout/stderr byte上限、finally terminate/kill+wait/close；逐檔cat用manifest已驗bytes+1作界限，不能只信metadata。依原MAX_MEMBERS/MAX_ARCHIVE保有界，不裁原件；超容量具名WAITING_CAPACITY，不能靜默截斷。

每次write前把config/public source bytes／binary identity與原manifest重核；抓取與使用同一已驗snapshot，防驗後重開不同檔。源檔及ancestor互換、FIFO/symlink/非regular、binary/config path漂移都拒。rclone stderr不回傳或寫完整log，僅安全code/size，不能洩露provider輸出token或signed URL。

copyto呼叫前先留durable `WRITE_INTENT`；任何disconnect/timeout/異常即`remote_write_may_have_occurred:true`、原raw安全receipt與partial mapping保留。下一send遇UNKNOWN不得再次copyto；只有reconcile只讀核回。不用`--immutable`自稱網路失敗零write、不吞primary error、cleanup錯誤另記。已verified成員不因後件失敗而刪除或覆原件。

## A/B交接邊界

本port不解釋Drive request為授權、不產grant、不啟writer。Root先以A request→PREPARING→prepare/freeze/packet→GRANTED/STARTED真API決定何時可製稿，再傳原檔；app Drive往返不證server human identity。下載raw3只交隔離原bytes／mapping／receipt，B真stage/readNormalLineage驗same writer/packet/context及r0/r1，再決定原consumer；transport不能copy raw3進舊inbox或canonical。future mode觀察時間／播出日期保原，不能因傳輸成功當normal final/Notion/通知已成。

## 正負測試與證據層

先有真public local roundtrip：配置一個明標synthetic的外部可執行provider fixture（不是注入成功bool），用真subprocess/files/sha，至少manifest＋UTF8/binary三檔send→immutable ID mapping→receive逐byte相等→exact重送零copyto；partial/unknown後reconcile零copyto。stub counter、實際PID/argv/UTC/bytes/SHA/cleanup完整。這只簽LOCAL_TRANSPORT，不能標Drive E2E。

反例至少：每層duplicate/wrongtype/key重排、remote同名多ID／shortcut／metadata ID漂移、cat bytes/hash不符、源驗後替換、ancestor交換、relative/alias/overlap/FIFO、config/binary漂移、provider stderr含秘密不落盤、copy後斷線、timeout子程序清場、partial member／mapping寫入失敗、unknown重呼send與換output不多copyto、exact既有檔NOOP和conflict不覆。合法全件必成功，不能只交拒絕測試。

輸出永清楚分UNIT／LOCAL_TRANSPORT／PROVIDER_NETWORK。程式預設`CONFIGURED_EXECUTABLE_READBACK_ONLY`、provider.identity_attested=false；不能靠caller flag升真網路。Root另取得實際binary/native來源、該端auth與真Drive IDs/full bytes readback才可記PROVIDER_NETWORK窄證；同帳號/human/完整native製稿仍各驗。原EP65現有結果不借作本票測試。

## 預算／命令／Done

Root本輪新預算最多4個dev驗證exec；每個真測試命令計次，不能以迴圈/driver藏額外輪。封版後一次focused完整：

```bash
PYTHONDONTWRITEBYTECODE=1 python3 podcast/tools/podcast-native-transport.test.py
```

final原序、無filter/skip，第一RED停；封後0修改重跑、0自動新Cloud。保全部dev負件、argv/PID/UTC、完整stdout/stderr/footer/exit、executed source/import closure前後SHA、provider fixture子程序cleanup。Root回收完整diff/native後原Pi1次；作者不自開Pi/Claude。失敗交具體新方案給Root三方，不換票歸零舊cap。

Done=三新檔＋完整diff與API/README、真public local正常往返/NOOP/unknown專件、完整來源與run receipts；誠實標source/local接受，credential未具就provider E2E待驗。拒收：新queue/authority、原EP65被改、跨scope、只有fake bool／拒絕測試、unknown自重送、漏whole bytes/SHA/ID mapping、遠端write/安裝或憑證搬移、缺raw/closure/cleanup。rollback只不採本候選；原EP65、鎖、authority/cap、未提交資料及所有unknown/partial原件保留，不刪遠端。
