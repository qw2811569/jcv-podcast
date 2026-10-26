# Desktop Apps raw transport（待Root/Pi封scope，未派工）

Owner僅新三檔 `podcast/tools/podcast-apps-transport{.py,.test.py,.README.md}`；proof限`desktop-ready/cloud-results/desktop-apps-raw/`。你不是唯一作者，不覆他人、不另開模型/Cloud/子作者。accepted84=`84ee22d780edcc1f1f0a15dc93d5d7c6d4645458`乾淨seed；Root另封docs/tree，不從舊候選起工。

必讀`desktop-apps-raw-input-bundle.md`及SHA inventory。舊三source reference/adoption0，ERROR/diff_too_large、final RED、dev UNKNOWN/Pi三P1保原。Dev已真preload→raw upload→b64讀回273B exact，ID `1ImGNdXYTq8dzosnDYpujuCQepL4qTESm`；僅canary。舊probe裸ID fetch/空preview斷言不照搬，UNKNOWN不改。

stdlib、官方Codex0.161.0 app-server＋Files HTTP，0模型。B/mailbox/caller由Root另票；不碰製稿/Notion/正式寫/排程/A/registry/authority/外checkout；不採rclone/generic，不安裝、登入、改config或搬auth。

## 契約

API沿`inspect_transport(config,manifest_bytes,source_root=None)`、`send_files(config,manifest_bytes,source_root,receipt_root)`、`receive_files(config,mapping_bytes,output_root,receipt_root)`、`reconcile_send(config,manifest_bytes,receipt_root)`。inspect純讀0provider/0write；CLI `inspect|send|receive|reconcile`及原SHA flags見bundle。無任意argv、checker/clock override或live-success旗標。

每層closed JSON：拒unknown/duplicate/wrongtype/nonfinite；bool非int，正safe bytes、64小寫hex SHA、非空字串。canonical UTF8=`json.dumps(ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False)`；raw輸入pin另帳，pretty/key重排同語義合法。

config/v2九個closed欄位見bundle。physical ABS、原官方binary/version、本端原effective codex_home，不改HOME/CODEX_HOME。base固定`https://chatgpt.com/backend-api`，exchange固定`1z9p5pYnf_iBeao-UhsngptOIPf2tWZw2`；Root預建可信roots，空deny不授寫。

config_id=完整canonical SHA，含credential路徑不含秘密內容/hash；journal固定身份，實質變更`TRANSPORT_CONFIG_MIGRATION_REQUIRED`，不換namespace洗UNKNOWN。核原store/profile/base/proxy；本端原file auth僅RAM供HTTP，缺依賴typed停，不印/存/搬或新OAuth/login。完成NOOP重核本機mapping/receipt/bytes，不讀auth/啟SDK/HTTP。

manifest v1語義不變：恰`{schema:'podcast-native-transport-manifest/v1',kind,context,files}`；kind=request/grant/packet/raw3/research-return；context恰`{packet_id,writer_ref}`可null，非null writer_ref依shared contract六欄closed object；metadata不授writer權。files exact原序，每項恰`{path,bytes,sha256}`；POSIX相對安全path，拒alias/NFC/casefold/重複實體。manifest_id=原UTF8 bytes SHA，不重序列化。

本體亦必傳：wire index0為原manifest，1..N為原ordered files；每件raw不切片、不Docs轉碼。member≤32MiB、總原bytes≤256MiB、1..256 files、manifest≤256KiB、mapping≤4MiB；先完整預算，超界零mutation拒，不截檔。RPC完整b64需至少46MiB frame上限，總記憶體有界逐件處理；非沿舊2MiB diagnostic上限卡合法32MiB。

mapping/v2 exact shape見bundle；保原`manifest_json`、refs、manifest_remote、ordered files、真IDs、`raw-bytes/v1`及verified_at。全件identity/bytes/SHA/原序/name推導閉合；拒混件/重ID/shortcut/跨exchange。sender config_ref核shape/digest；receiver核同exchange/protocol，另pin本端config，不搬sender登入/隔離路徑。

## 每件真正常流程

先驗全部source/config/根/容量。受核dirfd＋NOFOLLOW開regular fd，同fd完整read/hash/fstat，建own O_EXCL/fsync/唯讀snapshot；後續HTTP只讀該snapshot完整bytes，絕不重開producer path。真兩process換source inode/ancestor仍只傳snapshot或mutation0。

1. durable CREATE_INTENT後POST `<base>/files` `{file_name:remote_name,file_size:bytes,use_case:'codex'}`；原auth僅RAM，header exact見bundle，0redirect/retry。
2. 真create回`file_id/upload_url`先存safe outcome；PUT1完整snapshot至原server URL，BlockBlob/UUID/Content-Length，不轉送auth。
3. same file_id POST `/files/<id>/uploaded`，`{}`或真pdf flag所需原create body；逐次intent≤8，僅完整2xx已知retry隔250ms續，8retry=PENDING/Drive0；其他立即UNKNOWN停。無status GET/隱藏retry。
4. own `codex app-server --stdio`，initialize→initialized→ephemeral thread/start→真分頁inventory→tool/call；0turn/start。核tool/fileParams及exchange folder metadata。unique UPLOAD_INTENT後唯一`google_drive.upload_file({file_uri:{download_url,file_id},parent_folder_id:exchange,file_name:remote_name,mime_type:'application/octet-stream'})`；provided URLs僅RAM。
5. metadata核真ID/title/size/MIME/未trash且parent_ids只原exchange；取真`url` RAM，fetch `{url,download_raw_file:true,include_base64:true}`，不用裸ID，不做export。完整`structuredContent.b64_string` strict decode、長度等file_size_bytes、逐byte/SHA等snapshot；`content`只preview，可空，不當raw判斷。safe完整有界body先落再判。

每wire件create1/PUT1/finalize≤8/upload1；folder核一次/開SDK，file metadata與fetch各1/件（reconcile另只讀）。SDK原session404 reinitialize/replay與既有OAuth refresh如實揭露，outer1不冒physical1；作者不得另加重送。

## 原三P1必真修

固定persistent inode `fcntl.flock` mutex＋write-once intent/outcome、file/parent fsync；兩OS process同transfer僅winner能mutation。每步intent至最終mapping讀回有任一不完整一律UNKNOWN-first；SIGKILL/遺失回件/後續metadata/hash/journal失敗保primary、已知ID及remote_write_may_have_occurred，不靠absence補傳/刪鎖/清案。

第二次send見partial/create/upload等intent即零HTTP mutation/零upload，不以同intent存在放行。reconcile只metadata/fetch已知ID；所有wire件都完整才只讀補封mapping，未知ID/blank/partial仍UNKNOWN，不能補create/PUT/finalize/upload。已有完成mapping沿原verified_at；send/receive精確NOOP重核全mapping、local snapshots/outputs，零SDK/HTTP。

journal/snapshot/output/receipt/proof/temp每個write root全位置先核，無index0豁免、不先mkdir；禁止本及跨checkout canonical/staged/inbox/authority/已錄已發/credential根及symlink/overlap。受核dirfd操作、防parent置換；output O_EXCL/conflict不覆。信任Root inventory，不聲稱抵抗任意同UID惡意actor。

## 證據、額度與停點

真子程序fake app-server＋真HTTP fixture共同持久store；storepath嵌fake程式或argv pin，不靠被有限env漏掉的FAKE_APPS_STORE。HTTP僅test driver連線factory導向本機fixture，禁patch preload/hash/journal/provider成功結果；真POST/PUT bytes由server/store保存，fetch從同store讀回，不回傳預期常數。

完整mandatory矩陣在bundle：多檔含binary/UTF8/尾換行及1,752,560B、14,813,560B→send→mapping→receive逐byte→雙NOOP且SDK0；source swap；兩OS barrier flock busy；各mutation後partial retry upload0；錯型/根/協定/cleanup全套。兩OS指兩獨立OS程序，不冒跨平台。

本新具名scope4dev（compile/probe/filtered/full driver每輪均記）＋freeze後final1完整無filter/skip＋Root Pi1；舊dev UNKNOWN/final RED不重置。封三產品/import closure SHA後唯一final：

```bash
PODCAST_APPS_TRANSPORT_PROOF_ROOT="$PWD/podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-apps-raw/proof" PYTHONDONTWRITEBYTECODE=1 python3 podcast/tools/podcast-apps-transport.test.py
```

final RED即停、不改碼重跑。交原命令/版本/PID/UTC/exit/streams、store/bytes/intent/mapping/cleanup；僅own新proof lossless gzip＋原bytes/SHA索引，解壓可驗，不git add大binary。三產品完整native diff/小proof，make_pr文字非GitHub URL。Done只SOURCE/LOCAL_TRANSPORT；真Drive大packet/雙端/桌面/正式另限次。回退不採三檔，原dirty/locks/負件/caps保原。
