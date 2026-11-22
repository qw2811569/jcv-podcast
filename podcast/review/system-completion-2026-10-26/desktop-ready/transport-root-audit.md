# Desktop-Transport：Root具名唯讀source審查

結論：**SOURCE REJECT；focused原raw的4/4 PASS可保窄證，完整原Done與provider E2E未閉。** 本輪0產品改碼／0測試／0模型／0provider操作，只新增本審查。

Subject：task_e_6adf67eb59608323bfcff3ba23d95aba；seed85973d89603bee849548b72bec5cf52382b6af3b。唯一native diff94733B的13檔已逐件read/hash核candidate.json，bytes/SHA全部exact。完整讀3產品：Python495行/25832B、test165行/10000B、README90行/5101B；另讀commands/construction/final/footer/pins/stdout/stderr全件。

下文`transport.py`、`transport.test.py`、`README`均指`cloud/desktop-transport/native/podcast/tools/podcast-native-transport*`原件，不指main已採用碼。程式SHA37754ad559945dddd098c66a024834df8ad384e65bdec3546671ae6821651819；test SHA9ff0c56f82fa55adc06f33103ab3bc2f42d2bb16a683c1ec6d27b4c7baf8a8fb。

## P1：durable intent未擋crash重送，post-copy錯誤未全進UNKNOWN

`transport.py:299,321–340`。

- admission只檢`.unknown`，沒有核每member已存在的WRITE_INTENT。`:325`的write_once遇exact既有intent回False，caller仍繼續`:327`copyto。
- 靜態可達順序：durable intent→copyto執行中controller被SIGKILL，except沒機會落`.unknown`；下次remote lookup因寫入未完成/尚不可見回None，原intent exact被忽略，第二copyto可起跑。這正是durable intent應處理的unknown，不能由lookup absence推第一次沒寫。
- 同時兩process也沒有per-transfer鎖／exclusive in-flight admission；第二程序遇相同intent仍可copy。原Rclone的immutable flag不等零重送保證，也不能代state machine。
- try/except只包`:327–328`copyto。其後`:334`lookup或`:339`verify_row的cat timeout/hash/metadata錯誤在catch外；已做遠端write但不一定落unknown，remote_write_may_have_occurred亦未保。mapping的`:344`write_once失敗同樣未統一保已發生write資訊。
- 原EP65 port會丟ValueError/OSError等，主CLI`:492`只catch TransportError；這些分支會裸例外退出，不能聲稱所有provider故障都有安全typed UNKNOWN receipt。

最小修正方向：有intent但缺完成readback receipt一律先UNKNOWN／只讀reconcile；同一intent只能一個mutation winner，第二caller不能當exact replay再copy。從durable intent開始到最終mapping讀回統一記可能write與原primary failure，包含post-copy驗證/receipt失敗；SIGKILL由持久intent在下次admission補判unknown。negative保原，不刪intent或把缺unknown當零執行。需真兩程序barrier＋copy期間SIGKILL/late visibility及post-copy讀回失敗正反證；本次未執行。

## P1：receive的第0個output跳過protected-root檢查

`transport.py:178–185,377–407`。

roots_distinct只對`resolved[1:]`做`HERE.parent` protected檢查。send以source為第0根尚合理；receive卻以output_root為第0根（`:385`）。因此`output_root=本程式podcast/epN/cowork/staged`且journal在外時，output整段跳過protected deny，`:394–407`可在其中mkdir/link原件。這突破本票「只寫隔離output、不進staged/canonical」的明示邊界。

reconcile`:424–441`也未沿roots_distinct核journal的protected root。現deny只認相對本程式HERE.parent，跨checkout的真canonical/protected root也沒有完整宣告核對；不能把這個port當只可寫隔離區。

最小修正方向：source/read roots與output/receipt/write roots分開傳入同一明確驗證器，所有write root各自先deny受保護實體root，不靠參數index略過。任何mkdir/link前先核全ancestor與實際parent，不能先mkdir才`:395`發現symlink。需要直接public receive到staged/canonical的零寫負例與合法隔離正常例，不能只測output conflict。

## P1：驗好的source仍以mutable pathname交給copyto

`transport.py:96–114,188–198,313–328`。

digest_regular從fd讀完後只回hash/size；source_rows再對path做兩次stat才存dev/ino。最後`:317`hash完又`:318`stat，再寫fsync intent後，`:327`將原pathname交外部rclone重新開檔；沒有同一fd/驗過的immutable snapshot綁定。原producer或另一程序在最後hash與rclone開檔間改同inode內容／換ancestor，可把未經本manifest核准的bytes傳到遠端。後置verify_row能阻止錯mapping，不能撤回已外傳bytes；且該失敗又落在前述UNKNOWN缺口。

safe_existing的ancestor檢查與os.open分離；O_NOFOLLOW只保最後段，不綁整條ancestor。read_regular/digest_regular開fd後亦未再次核fstat是regular及與原已驗identity相等。README的「same source inode/full bytes immediately before copy」只證先後兩次檢查，未完成工單要求的驗證/使用同一snapshot。

最小修正方向：將同一verified fd的完整原bytes/fstat identity綁到Root自有、外部producer不會改寫的傳輸snapshot，rclone只讀該snapshot；或用可驗fd交接。不得「再多stat一次」後仍開原pathname。保存原source/snapshot/remote readback關係，真OS barrier在最後檢查後改原source時下一copy效果須受控，不能只靠上傳後報hash錯誤。

## P2：與A的合法closed writer_ref不相容

`transport.py:143–147`只接受context.packet_id／writer_ref為string或null；A的writer_ref是closed object `{schema,owner_id,request_id,request_sha256,authority_binding_id,subject_id}`。合法A回值放進本票context會被CONTEXT_SCHEMA_INVALID；test`:80–81`只用`writer-1`字串，沒有接真API形狀。

最小修正方向：照封定A/phase契約保exact closed object，或Root先裁定context完全opaque/null而真ref僅在傳輸原件內；不可作者自行把A object序列化成字串，然後宣稱原closed-ref互通已驗。Drive context仍不授權writer。

## P2：mapping與重送驗證不足、reconcile非冪等

`transport.py:350–369,389–419,424–445`。

- mapping refs只驗頂層key集合，未驗nested bytes/hash/public結構；member不檢MAX_ARCHIVE/總量、path重複/Unicode alias、file_id規則，也不按manifest_id/index/hash推導remote_name。receive可以接本工單明禁的畸形mapping；row.bytes可遠超768MiB，導致cat limit按任意輸入放大。
- send existing mapping只比header mref/cref，未逐row和已驗manifest files比對；不能僅憑mapping內自己聲稱同manifest_id就叫immutable manifest→paths關係已閉。
- receive有既有download receipt時`:413–415`直接回FILES_RECEIVED_NOOP，沒有將這次mapping_ref/member集合與原receipt比對；不同mapping可能先產生新寫入，再被稱原NOOP。
- reconcile每次用新verified_at重建mapping，`:441`write_once會在第二次同unknown只讀重查時與前次mapping時間衝突；原unknown仍存在，不能用刪負件解決。send則一直先在`:299`拒unknown，完全不辨已核reconcile結果。安全方向可保，但「已核回之exact重送」狀態與receipt要先明定。

最小修正方向：完整closed mapping/ref/member驗證、原manifest/原mapping expected identity逐項核對，既有download receipt須驗same mapping才NOOP。reconcile保舊negative，exact重查沿用原成功mapping/receipt或append獨立observation，不用new timestamp撞write-once、不自行重送。

## P2：public config path正常輸入與typed解析還有缺口

`transport.py:202–210,313–316`：Python API若config傳pretty JSON檔path，第一次config_bytes是原pretty bytes；write前load_inputs改傳已parse dict，new_config_bytes變canonical bytes。即使檔沒變也會INPUT_DRIFT。現test全傳dict，未涵蓋公開支援的config path正常入口。CLI先parse成dict則config_ref記canonical而非原pin檔bytes，文件要說準。

`main:461–474`雖allow_abbrev=false，普通argparse store仍接受重複flag且後值覆前，未實作工單要求duplicate CLI拒絕。`validate_manifest:141`對unhashable kind先做set membership可裸TypeError，typed nested shape未全閉。這些是具體可達input反例，本輪未執行。

## 原EP65重用與可保留的窄證

- `transport.py:224–234`確實import原EP65 module並用其Rclone class，沒執行EP65 CLI/configure/upload/proof。Root seed與accepted84的EP65原檔均24655B、SHA9e4ed9a97ff4882d18e6aa837917827ad1e032cedd0c2b081a8f6e072541a364，相同；作者pins也相同。可窄認既有public port重用／原EP65未改，不代新caller已安全。
- 原class的shell=False、固定folder旗標、limited env/output、超時finally kill/wait及不洩provider stderr方向可保。新source並未新增authority、queue、schedule或canonical API；但receive protected-root漏洞仍阻source接受。
- 現有stdout/stderr/footer相互一致：4 tests／0fail／0error／12.223s／exit0，明列LOCAL_TRANSPORT。可保「這份作者focused原raw實際4/4」以及test01真subprocess的3檔bytes roundtrip／completed resend copy counter=3、test02一檔copy後斷線的catch-based UNKNOWN與一次reconcile不增counter。它們不覆蓋crash-before-unknown、並發intent、source/ancestor競態、protected output、mapping完整性等本審阻點，不是只有拒絕測試。
- README/final明說provider network未測、identity未attest，可保該分層；不得將synthetic executable、provider ID字串或program evidence_boundary升Drive/auth/native/human完成。

## 4/4與原Done：PID/argv/UTC原件被刪仍不足

test`:65,102–104`確實建立processes.jsonl並assert PID/argv/UTC存在，但`:83`tearDown清整個TemporaryDirectory；final.md也承認per-process原件故意消失。這只保「測試當時assert過」，無法供Root/Pi獨立核每個provider subprocess之真PID/argv/時序。也沒有保逐process結束碼/finish/cleanup原件；test沒有timeout＋child/drained專例，不能由README「ensures cleanup」代證。

交件有全套focused stdout/stderr/footer及三產品/EP65 before/after SHA，應原樣保留。commands僅寫命令清單、construction只有host/seed，沒有本次test runner PID/UTC開始及各run實際argv receipts；前三dev RED只說在平台transcript，未作本diff原件交付。不能把手填before/after區塊反推pre-run建立時序。

因此**focused raw窄證成立，但原Done要求的run ledger、逐process/cleanup、dev負件及executed version鏈仍INCOMPLETE**。不能重新捏PID/UTC補舊證；先由Root核原Cloud公開transcript能否回收既有真原件。需要新測試/修正必經Root具體裁定，不自增本票4dev/1final/Pi預算。

## Root可採結論

`source_decision=REJECT`；`author_focused_raw=4_PASS_LOCAL_TRANSPORT_ONLY`；`normal_full_proof=INCOMPLETE`；`provider_network/native/formal=NOT_PROVEN`；`product_adoption=0`。

下一張具體修正先封三個P1的單一正常/unknown/隔離root流程，併上A合法ref互通與必要receipt留存；不要只多寫拒絕測試。原candidate/raw/4PASS/UNKNOWN與明定額度全部保原；Root依三方裁定處理，不由本審查自授補修或重跑。

Graph依父已核Tier Verify，generation2026-10-07，兩新py excluded/missing；故本輪直接完整native source/read/rg與Git blob/hash metadata，未重index、未執行產品或測試。
