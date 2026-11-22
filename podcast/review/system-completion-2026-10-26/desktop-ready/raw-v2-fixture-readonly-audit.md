# Raw v2 fixture 窄唯讀審查

shared95 PASS。0產品／test／provider／SDK執行、0source修改。本輪僅讀617行fixture及dev1原件；driver/reference僅核介面及observer使用，不代Root全審，亦不作SOURCE接受。

`S=local-conformance/desktop-raw-contract-tests-v2/source`；fixture=`S/podcast/tools/testlib/podcast-apps-raw-contract-fixture.py`，33364B／SHA256 **f32ae841124396cc016a7918d6bd0b7faa0556e54508dc5a8fc505803eb1d26a**，與dev1 executed-sources完全相同。proof實址是`S/podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/desktop-raw-contract-tests-v2/raw/dev-1/cases`。

## 只交兩個具體修正點

**P1-A：tool arguments僅驗keys，漏宣告型別。**fixture316–318只核required／unknown；例如frozen `google_drive.get_file_metadata.inputSchema.properties.fields.type=string`，但`fields=[]`在既有合法fileId下仍會讀store、回正常metadata。`file_name`等nullable scalar的anyOf也未檢。這是靜態可達反例，未實跑，不把合法file_uri例外泛化到其他參數。最小修法是依已封三工具descriptor驗其已有scalar／nullable型別；保319–327那個具名`openai/fileParams` provided-object例外，不重寫原string schema或新增provider平台。

**P1-B：reap證據不可綁死Popen.wait API。**fixture419–439只包`proc.wait`，未觀察合法`proc.poll()`內部waitpid/WNOHANG。driver418的must-have returned wait會錯拒「已知returncode＋同PID identity已消失＋三pipe已閉、但僅poll完成reap」的合法實作。Root已將此點交作者：保wait紀錄；收件以真reap狀態為準，不要求某個固定API／次數，不因減掉該API限制而放過仍alive／open的child。

**重要核定：現snapshot沒有替產品reap。**fixture446–452只讀`Popen.returncode`、pipe.closed及`proc_fact`；94–101的`proc_fact`只讀`/proc/PID/stat`，無poll／waitpid。443–444只還原Popen。Context591先落before-supervisor snapshot，593才進cleanup，真正supervisor wait始於466。請保持此被動順序，**不可為補觀察在snapshot新增poll**，否則會清掉Z再冒稱產品已reap。

## 四個具名案例的實際原件

兩golden各34 evidence refs，兩constructor各33／31，合132份：本輪逐件核regular及bytes/SHA。四case-result SHA依序為 `02e06c3a…`、`31b98b08…`、`c5789f14…`、`8d509807…`；原index保完整SHA。

| case | HTTP PID／startticks | control SDK PID／startticks | SUT SDK／before-supervisor |
|---|---|---|---|
|golden.wire273.json-metadata|323633／126525345|323639／126525372|golden只跑獨立reference control，非SUT通過|
|golden.wire273.octet-metadata|323655／126525451|323661／126525478|同上|
|io.constructor.initialize_failure_cleanup|control327906／126528392；SUT327910／126528483|327908／126528414|327916／126528506，alive／returncode null／waits空／三pipe全開|
|io.constructor.inventory_failure_cleanup|control327919／126528576；SUT327927／126528667|327921／126528599|327929／126528690，alive／returncode null／waits空／三pipe全開|

control SDK的真Popen argv都是`[case內codex-fixture, app-server, --stdio]`，原件同存完整argv／UTC。四個control SDK均有returned wait、exit0、PID已消失、三pipe已閉；各version child亦有真PID/start與wait/pipe原件，不把實際觀察的子程序數變成必要固定計數。

兩個constructor control真正抵達initialize／inventory故障，分別保typed `RPC_PUBLIC_ERROR`／`INVENTORY_TOOL`；SUT錯誤與其未reap原件在`constructor-before-supervisor.json`。其後fixture才收回SUT child，HTTP server各以SIGTERM/-15退出，`cleanup.json`保primary=`product left child unreaped`、secondary空、所有after.present=false。因此兩個**EXPECTED_RED不能抬綠**；改用被動reap判定也不會洗掉這兩個alive/open反例。

## 真byte鏈與證據界線

fixture210–252的HTTP PUT真寫`store/put`，SDK332起由**另一OS process**對loopback HTTP GET讀該已PUT file；其remote/fetch均再從store讀取。兩golden的source、put、download、remote、fetch五份binary與實際RPC fetch b64嚴解，皆 **273B／SHA1401755e988a56fb5c11f03f49af3e9561eecb3fd497af5cb2b2b3dc00dddcff／尾0a**。HTTP trace PID和SDK trace PID各吻合上表；不是reference直接鏡射回傳值。JSON/octet實際metadata分開，empty preview未代raw bytes。

ephemeral=true有guard；descriptor是真tools dict，fileId與file_uri/fileParams特例具名，caller `_meta`拒；PUT拒auth轉送、核BlockBlob/UUID/length。這些正面核對不免除P1-A。counts()580–584來自實際jsonl事件，不是假固定常數；本輪不另改Root正審的driver計數條件。

projection用synthetic home/auth、fixture.invalid及loopback，event的safe投影與完整payload分帳。`stop_process`485–487最多讀1MiB且UTF8 replacement，只是cleanup診斷，不稱完整SDK binary stdio；273 raw鏈本身完整。fake SDK257起不檢non-version argv入口，所以LOCAL proof不證真Codex CLI option合法；`--stdio`是否支援依原官方／native原件確認，本輪沒有執行或推定非法，亦不擴新測項。

上述範圍內未見四case缺PID/start/argv/wait/pipe/cleanup或273byte原件。原14-case index仍是2PASS／7EXPECTED_RED／5NOT_REACHED，不由fixture正例推升產品可用或native完成。Graph此新path not_tracked，依完整具名source／raw fallback；未重index。
