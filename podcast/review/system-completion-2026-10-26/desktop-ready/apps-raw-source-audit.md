# Apps raw覆核：REJECT／adoption0

task=`task_e_6adfa32b2c7083238e89d5c3ae33d1bd`，tree=`46917dca55889733fea82f640b00318207417844`。**產品協定與持久化未成，並非補測即可接受。** 原final 5PASS／exit0是synthetic窄事實；真SDK正常鏈／SOURCE／完整LOCAL_TRANSPORT未證。

P=`cloud/desktop-apps-raw/native/podcast/tools/podcast-apps-transport.py`，T為同處`.test.py`，G=`codex-apps-readback/raw-preload-canary/`。完整SHA及13項交叉核對見unit `audit-recovery/protocol-source-crosscheck.json`。本次0產品/test/provider/GET/model/Git refs/Cloud執行。

## 原件與用量

native.diff唯一161,510B，candidate17件全核SHA。四archive嚴核base64 76欄LF、gzip SHA、tar unique regular path、bytes/SHA/mode，O_EXCL還原到unit `audit-recovery/restored/`，未執行source；全pin見`recovery-receipt.json`。

| stage | 原回件 | archive |
|---|---|---|
| dev1 | exit1，T SyntaxError，無suite footer | 7件／caseproof0 |
| dev2 | 5tests／1error／exit1；OUTPUT_PARENT_MISSING及unclosed pipes warnings | 7件／caseproof0 |
| dev3 | 5tests／OK／exit0 | 7件／caseproof0 |
| final | 5tests／OK／exit0、完整stderr655B，三產品pins unchanged | 7件／caseproof0 |

controller有argv/PID/UTC/streams/直接child reaped；注入proof root但T未用，T63–72建tmp store後刪除。archive僅三source＋manifest＋receipt＋streams，無HTTP/store/raw/barrier/OSfault/SDK cleanup原件，不倒補或抹PASS。

本票dev3/4；final1/1已用且封版，unused dev1**不授封後改碼或重跑**。舊Apps dev UNKNOWN／final RED與更早cap照原。

## 第一優先：收斂一條真schema正常鏈

| 交接 | 候選與fake實際接法 | 已驗原件／必要行為 |
|---|---|---|
| 原登入→HTTP auth | P188–195讀root access_token/account_id；T65也造root欄位 | G/raw-preload-probe.py379–382真入口為tokens.access_token/account_id並核auth_mode；現行真入口會AUTH_INVALID |
| 原設定／SDK namespace | P192查store等假欄位，忽略cli_auth_credentials_store/base/proxy的真語義；P247丟既有CODEX_HOME | G loader361–382已有真store/profile/base/proxy核法；HTTP與SDK須同原effective context，不搬auth、不改HOME |
| create→finalize→provided ref | P225–239只續pending/processing、忽略pdf flag；缺status仍有URL就接受。T25–27也省status | 官方files.rs353–429是retry/success；真pdf flag須原create body。G/live03真回success；禁止missing/unknown status靠URL假過 |
| inventory→tools | P258只在canonical(inv)字串找三名字，固定server；T45造servers/tools字串array | G probe211–232實讀data→name=codex_apps→tools descriptor/inputSchema/_meta openai/fileParams；須核真required keys、真ephemeral |
| metadata→fetch | P313傳file_id，T51也讀file_id，雙方錯接剛好PASS | installed drive-tool-schema-summary明確required fileId；fetch須用真metadata.url，完整raw b64/size為權威 |
| folder／MIME→mapping | 無exchange folder metadata前核；P339用role指定MIME，T51也依index0猜JSON | 原folder04與recovery metadata證：先核folder；每件用真MIME∈{octet-stream,json}，不按role/副檔名猜，拒Docs/shortcut |

P對真golden無法跑完；正常鏈須nested auth／原設定→descriptor/folder→create/PUT→retry/success/PDF→provided-file→fileId metadata→raw→index0＋ordered mapping→receive逐bytes/SHA。Fake依**獨立golden**拒錯參數，不能與產品共同發明schema。

## 持久化與安全實碼缺口

- **UNKNOWN／config pin／恢復未閉合。** P173以manifest_id作namespace是正確窄進展，P387也會擋既有intent；但沒有持久config語義pin，換配置不報MIGRATION_REQUIRED。P220/224/228/238/338/340忽略O_EXCL回False或未核既有outcome，不能以write-once自證本次winner。P431–439的reconcile只退回既有本機mapping，沒有讀已知Drive ID的metadata/fetch恢復；remote全已落但mapping缺失永遠UNKNOWN，完整正常恢復行為不存在。
- **snapshot不是受核immutable交接。** P147–155建0600可寫檔，P179–184存snapshot pathname；P392重開snapshot後未再核manifest預期bytes/SHA便外傳。若snapshot/ancestor置換，可先送不同bytes才事後hash拒。P381–386 NOOP核的是producer原source，未核原snapshot/index0本體；snapshot丟失或漂移仍可聲稱完成。
- **protected roots／dirfd仍有縫。** receive P407只check output、不check journal，P428可向未受核journal寫receipt；send/receive亦未閉角色overlap。P161–172驗dirfd後關閉並回pathname，P423–426重開target.parent，ancestor置換窗口仍在；journal lock也重開完整pathname。P447–454先核config原SHA再把cp交load_config重開，驗證／使用可分離。這些是source修復，不是加幾個拒絕assert。
- **cleanup不能保primary。** AppServer P250–263在Popen後初始化失敗沒有constructor cleanup；send中的app賦值未成功，finally不會close。P305 kill後wait無timeout；P404 close若再拋，可能蓋primary並跳過lock close。P176 BUSY路徑開fd後未close，lock未fstat regular。selectors drain是正向改進，但send/flush未受deadline、server request被忽略，不能聲稱全協定／pipes有界已成。
- **safe projection沒有實作到位。** P216/240把HTTP body前4096字元直接作message，P398–400可能落unknown.json與CLI，無token/URL遮除，存在秘密外洩路徑；不能先原body入message再說永不存。反向P285/293只留APP_TOOL_ERROR，公開錯誤正文丟掉。P322只計size小物件的safe_projection_ref且未保原件，不代完整安全投影／raw payload採證。
- **closed nested型別不足。** P352 mime_type=[]可裸TypeError，index/bytes布林可等1；P362 sender public僅keyset，path/list值沒純shape驗證。P320缺file_size_bytes卻自設len(raw)，P325 bool可轉int；P411 receipt未closed驗output/config。request_id、UTC、CLI duplicate/一般OS例外亦未閉，詳交叉metadata；均靜讀，未另probe。

## 正例存在的範圍與不能代證的項目

T85–91確有真HTTP子程序PUT→同持久store→fake Apps upload/fetch→多subdir/binary/UTF8與1,752,560B、14,813,560B往返，保這個synthetic窄正例。它只驗互相錯接的schema，沒有CLI正例／真auth negatives／source swap／兩OS single-winner barrier／各mutation後crash/PENDING/reconcile／protected全位置／error body/cleanup。cross-host只有換journal/snapshot，另有純mapping sender-path形狀case，沒有兩端不同home/binary真完整鏈。T104–105只是兩個常數assert，未測overflow或32MiB雙b64／escaped preview／RSS。

## 最小可施工corrective邊界（尚未授新票）

維持三產品/public API，不採現候選或跨B/製稿/正式。未授corrective可分兩個**順序停點**：

1. **先成IO golden正常鏈。** Root封nested auth/config、真descriptor/fileParams、fileId、retry→success/PDF/error及metadata/raw安全形狀；只換synthetic秘密slot。private IO＋嚴格fake＋single driver真HTTP/store/raw往返，兩MIME皆可、缺status拒；不patch parser/校驗結果，不硬回expected bytes，0真provider/model。
2. **再閉durable wrapper。** namespace/config pin、全程dirfd/immutable snapshot、逐step winner/UNKNOWN、已知ID reconcile、manifest0/mapping/snapshot NOOP、write roots及constructor/primary/安全投影整合；真正常多檔＋兩OS/swap/partial/cleanup，teardown前保case proof，capture壓縮回收。不能只補測或改assert。

Root先封**完整owned code/test/JSON fixture/import closure**，dev_tests=final_tests同一完整入口／case集合；新JSON測項不得到final才首次被跑。last dev與final使用相同closure/pins，freeze後不加test/fixture/product，完整suite到footer/exit；timeout=INCOMPLETE，final RED停。新scope/cap、原Pi與Root接受另具名裁定；本audit不增加舊額度、不授任何重測/新task。
