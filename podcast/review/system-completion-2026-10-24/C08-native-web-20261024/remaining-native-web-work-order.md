# C08 native web：下一次真集數往返最小工單

交付：一份真normal集數的producer packet，在本人既有同一Claude web製稿對話讀入，回傳完整source-read收據及合法raw3，再由既有staging consumer／lineage唯讀驗回。只到可review候選；canonical、recording-ready、發布、Notion與正式writer均不在此票。

本檔是供root先看內容／pins的工單，**尚未上傳或執行後列packet／authority／ingest動作**。本次唯一已執行的是唯讀真來源inspect；沒有開Claude/Pi/Cloud、新對話、provider寫入或author job。

## 現在的真前置與可做界線

`current-normal-source-inspect.json`：accepted R2 helper，Node24.13.1＋既有Ajv dependency loader，真main `/home/chenkuichen/app/jcv-podcast/podcast`，不覆寫now或registry。auto=ep64／2026-10-16／fri，`SKIPPED`（非本日active待製作集）；authority=`WAITING_WEB_NORMAL_AUTHORITY_BINDING`。command exit0/stderr空；這是合法停止，不是packet已具備。

EP66目前實稿在main `podcast/review/ep66-recording-2026-10-23/ep66/`，而且本輪已有真錄音，C09正做ASR。它不是目前normal producer的active episode／brief／freeze／required-input receipts，不能把該raw3改名、補registry、改時間或手造freeze來通SOURCE_READY。EP65另有原comparison專路，helper明拒它作normal重建。**下一個尚未已錄、同日且合法normal真集數，須由既有owner/producer交付SOURCE_READY來源；本票不替它啟author或改canonical。** 來源未具就保留此明確WAITING，其他能力smoke已完成不重問三步。

## 既有入口與職責

- `podcast/tools/run-podcast-author-job.mjs`：真author producer才在原guard內呼叫共用`freezeResearchSources`；本票不執行author。`lib/podcast-source-freeze.mjs`的inspect只驗既有freeze，不補凍結。
- `build-cowork-brief.mjs`／`run-cowork-handoff.mjs`：既有research→research checker→writing prepare→writing checker；週三research一件，週五research三件及原事件pair promote。producer owner先完成，transport不替它補research／promote。
- `lib/podcast-web-session.mjs`：`inspectWebNormalSource`唯讀；`exportWebNormalPacket`明示enabled且固定authority已綁後，才寫repo外的隔離副本；`readWebNormalPacket`重驗packet id及每件bytes/SHA；`stageWebNormalRaw3`接raw3；`readNormalLineage`重驗context/raw/receipt/derived；`planCanonicalCutover`只是WAITING規劃。
- `provisionWebNormalAuthority`是獨立controller才可呼叫的既有受控入口。A由真repo/podcast實路徑固定推得，不收authorityRoot override；寫anchor→binding兩件，不覆蓋、reset、另開counter。不能把caller換outputRoot當新額度。
- Drive只走現有connected Google Drive `list_folder`／`get_file_metadata`／`fetch(download_raw_file=true,include_base64=false)`。需要upload時沿root前次probe成功的runtime file_uri物化＋`upload_file`入口，目的地為既有private exchange下本packet子目錄；不另建平台／共享權限或猜file ID。此次工具upload文字描述和file_uri schema有差異，沿已真成功的probe request shape，不能自行將原始pathname／URL／base64當替代。

## root讀過proposal後的最小順序

1. Producer交實際subject及既有brief/freeze/research/method receipts，唯讀inspect須`SOURCE_READY`；仍SKIPPED／recorded／guard／transaction／研究缺件時停止，不調now，不actor:code/replay。
2. Root確認runtime authority及其approved_by/approved_at真授權來源。缺binding時才由controller受控provision；unknown/partial/conflict一律保留現場停止，不刪檔重建。本輪不自執行此寫入。
3. 預建絕對真目錄的`C08_PACKET_OUT`，必須在所有Git checkout／podcast／受保護root之外，無symlink/alias。Exporter輸出一份manifest＋`files/`完整原件。所需最小集合由程式`packetFiles(core)`決定：research brief、writing brief、source-freeze、method manifest及全部bound method inputs、research-stage（週三1／週五3），以及writing brief的每個required_input；按path去重，不能人工裁掉大檔以湊最小。
4. Root先讀manifest／source content／檔數／大小／SHA pins；review後才上傳。每件都保留原UTF8或binary bytes，controller逐件下載核對；Drive新ID→packet path映射另建transport manifest，不能改producer manifest內source identity。這避免假定web能讀ZIP；此能力probe只驗過TXT/JSON，未證ZIP解壓。
5. 同原web對話讀輸入（不開新對話、不再問三步）。先完成D2 read-receipt，再由同主筆產三原件；controller以native metadata／全部download bytes與episode packet綁定驗回，不能用只抄manifest的SHA宣稱已讀全文。
6. D3 native原raw3保全後才由既有helper完成自審完整性、merge/envelope、固定authority r0 reservation/context/receipt。只寫隔離output與固定runtime authority；不是canonical/inbox消費。Root在真正stage前再核一次source與來源pins，research／brief合法更新後的既有winner續接沿原historical context，不換原raw3，仍驗explicit SHA。
7. 讀lineage與同raw3/exact-parent重送，要求NOOP且不重買；看reservation/context/brief blobs／raw3／derived及append-only journal的原件。真修訂需要時才用唯一r1、parent=原r0 digest；不為示範重設額度、另packet/output重買或做r2。原local H1/crash／三攻擊接受範圍保留，不借它當native transport。

## 可review命令（後列尚未執行）

以下在accepted R2 physical root執行。依root實際subject設定`C08_PODCAST_DIR`／`C08_EPISODE`等；沒有合法subject時不能填測試集來跑。`C08_PACKET_OUT`是root核過的repo外隔離真目錄，不是本review子目錄。

```bash
C08_NODE=/home/chenkuichen/.local/share/node-v24.13.1-linux-x64/bin/node
C08_DEPS=./podcast/review/system-completion-2026-10-23/cloud/C05-C06-R1-pi-review/dependencies.initial.mjs
"$C08_NODE" --import "$C08_DEPS" ./podcast/review/system-completion-2026-10-24/C08-native-web-20261024/inspect-real-normal-source.mjs "$PWD" "$C08_PODCAST_DIR"
"$C08_NODE" --import "$C08_DEPS" podcast/tools/check-cowork-brief.mjs --podcast-dir "$C08_PODCAST_DIR" --episode "$C08_EPISODE" --phase writing --check
"$C08_NODE" --import "$C08_DEPS" podcast/tools/check-cowork-staged.mjs --podcast-dir "$C08_PODCAST_DIR" --episode "$C08_EPISODE" --phase research --check
```

若SOURCE_READY＋AUTHORITY_BOUND均已具，export／readback用原API（eval沒有stdin的`argv[1]='-'`問題；可同樣放在真檔driver，禁止替換checker）：

```bash
export C08_PODCAST_DIR C08_PACKET_OUT
"$C08_NODE" --import "$C08_DEPS" --input-type=module --eval '
const m=await import("./podcast/tools/lib/podcast-web-session.mjs");
const r=m.exportWebNormalPacket({enabled:true,podcastDir:process.env.C08_PODCAST_DIR,outputRoot:process.env.C08_PACKET_OUT});
console.log(JSON.stringify(r,null,2)); if(r.status!=="PACKET_STAGED")process.exitCode=2;
'
```

Export結果真`episode/packet_id`填入環境，逐件readback：

```bash
export C08_EPISODE C08_PACKET_ID
"$C08_NODE" --import "$C08_DEPS" --input-type=module --eval '
const m=await import("./podcast/tools/lib/podcast-web-session.mjs");
console.log(JSON.stringify(m.readWebNormalPacket({stagingRoot:process.env.C08_PACKET_OUT,episode:process.env.C08_EPISODE,packetId:process.env.C08_PACKET_ID}),null,2));
'
```

Root已拿到並獨立驗回三原件後，`C08_RAW3_DIR`指向本次native下載的immutable raw3目錄。新r0 parent為null；既有r0 exact重送仍null，r1才明列原r0 digest；不能用這段隨意追加：

```bash
export C08_RAW3_DIR C08_REQUEST_ID
"$C08_NODE" --import "$C08_DEPS" --input-type=module --eval '
const fs=await import("node:fs"); const path=await import("node:path"); const m=await import("./podcast/tools/lib/podcast-web-session.mjs");
const raw3=Object.fromEntries(m.RAW3_FILES.map(n=>[n,fs.readFileSync(path.join(process.env.C08_RAW3_DIR,n))]));
const r=m.stageWebNormalRaw3({enabled:true,podcastDir:process.env.C08_PODCAST_DIR,outputRoot:process.env.C08_PACKET_OUT,packetId:process.env.C08_PACKET_ID,requestId:process.env.C08_REQUEST_ID,parentDigest:null,raw3});
console.log(JSON.stringify(r,null,2)); if(!["CANDIDATE_STAGED_FOR_REVIEW","NOOP_SAME_INTENT"].includes(r.status))process.exitCode=2;
'
```

API新候選與partial續完皆回`CANDIDATE_STAGED_FOR_REVIEW`，以`resumed`布林區分；完成後同intent回`NOOP_SAME_INTENT`。`CANDIDATE_STAGED`／`RESUMED_COMPLETE`是journal event，不能列入API status白名單。這是本準備文件的更正，未執行stage或修改helper。

Lineage與plan的identity必須取同manifest core（不是手填其他date/slot），沿原API唯讀：

```bash
"$C08_NODE" --import "$C08_DEPS" --input-type=module --eval '
const m=await import("./podcast/tools/lib/podcast-web-session.mjs");
const p=m.readWebNormalPacket({stagingRoot:process.env.C08_PACKET_OUT,episode:process.env.C08_EPISODE,packetId:process.env.C08_PACKET_ID});
const a={podcastDir:process.env.C08_PODCAST_DIR,episode:p.core.episode,airDate:p.core.air_date,slotType:p.core.slot_type};
console.log(JSON.stringify({lineage:m.readNormalLineage(a),plan:m.planCanonicalCutover({...a,stagingRoots:[process.env.C08_PACKET_OUT]})},null,2));
'
```

本次唯讀inspect實驗首次用Node stdin `-`碰到原import guard對`-`做realpath失敗；失敗空stdout與harness錯誤另存attempt1，不當產品RED。真實driver pathname後exit0。後續命令均用真檔或eval，不引入guard override。

## 同原對話的最小prompt內容（subject／Drive IDs由真packet填，不填假例）

「沿這個原製稿對話與既有私人Drive交換folder，先讀本packet的manifest及transport mapping，逐一用原生Drive工具讀完manifest列的原件。回傳source-read-receipt.json：真packet_id、episode/air_date/slot、每個真file_id/packet_path、實讀bytes與自行計算SHA-256、簡短原文定位；無法讀或驗算的逐件說缺，不照抄manifest充作實讀。保留能證同版讀取的原工具回應。這是一次真集數staging往返，不採用或覆寫canonical。

依writing brief的output_contract撰寫恰三個非空UTF8無BOM檔：broadcast-script.md、title-and-description.md、candidate-review.md；不可把舊稿改名或以一個Artifact連結代交三原件。candidate-review要有主筆真正的稿錄回看／採用理由／缺件散文及唯一cowork-self-review JSON fence。reviewed_at為實際ISO UTC；answers恰promise/sequence/listener/delivery四短答，每個anchor必須逐字出現在本稿；lessons.applied及next_check、blocking_findings由你真填，不代簽。sources/schema/episode可省略由既有consumer完整性補齊；若你填sources，必須是本版真SHA，錯誤不覆蓋。寫到此packet指定私人輸出子目錄，另給output-map.json的原生IDs／packet_id，不改input、sharing、發布或已錄事實。缺件就明說，不聲稱錄音完成／正式ready。」

## 驗收與仍待界線

- D2：必須是實際合法episode packet的全部source，不是probe；Drive檔ID/parent/created/modified與全bytes/SHA驗回，加同原對話的真native工具讀取原件。只含相同hash的自述receipt最多是作者回報；若工具trace無法獨立取回，照實分層為本人同原對話attestation，不冒machine identity證明。
- D3：恰raw3全bytes下載、同packet identity、固定authority／context／brief及原consumer驗過；reservation/cap/readback及真正NOOP原件齊。不能拿GitHub sync、Artifact或local helper fixture替代transport。
- D1：本人三步完成及「已貼上並執行完成」是owner同原對話attestation；本次native metadata沒回owner/lastModifier，不發明同帳號驗證。兩user ACL和Drive往返不獨立識別Claude登入者。
- 現`classifyNativeEvidence`刻意沒有D1–D3 verifier；傳任意claim仍WAITING，`planCanonicalCutover`也總等canonical lineage binding。**原件可能足以供root接受一次D2/D3窄證，但不能靠塞boolean或改分類器就升成fullC08/canonical。** 若產品要機器native gate消費這些收據，需另有受審schema/identity verifier與原consumer整合票，不在本工單私補source。

Done：原件、source/transport/output map、raw3、所有exit/streams、before/after source pins、固定lineage/NOOP readback與窄判定齊；失敗原樣保留。Rollback：不啟canonical，保留所有packet/reservation/contexts/raw3/journal與負件；不刪鎖、改registry、reset budget、重開對話或重新買normal。
