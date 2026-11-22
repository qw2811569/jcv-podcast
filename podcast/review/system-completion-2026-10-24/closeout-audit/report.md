> 稽核更正：v1將cc910舊負件誤當目前source缺陷，已撤回。後續source窄接受、CI6與待native/staging分層見current-authority-correction.json；v1原件保留於superseded-audit-v1。

# 原16包／73項唯讀關帳稽核

結論：**原9項歷史窄驗證保留，新增關閉0項；全系統仍未完工。** 本次只新增本目錄稽核原件，沒有改source、原ledger、原proof matrix、EP66、H/E或他人資料。

原16包的真命名是 **C00–C15**，不是C01–C16；原35筆原話與73ID未重新編號。machine-readable完整逐項資料在 `matrix.json`：每ID有既有原件清單/physical location索引、原主責、原status、具體Done、C包映射、native gate、最小無人下一步與外部依賴。映射是本次稽核的領域對照，不改原primary work order。

環境：physical R2 worktree、jcv-code-dev；shared-context revision86/check PASS。本次只執行既有check-plan與productionCost唯讀export，沒有VM/CI dispatch/Cloud/Pi/Claude/付費API/Notion寫入/外部訊息。原始argv/stdout/stderr/exit見 `readonly-checks.json`。

## 優先可繼續且不重複目前C04/C08/C14的工作

1. **C07成本/耗時：** 本次真R2 export讀main EP66 receipts，exit0，但author/delivery/cards/mainline均未完整；total_cost_usd、pipeline_wall_duration_ms、waiting_duration_ms皆null。已交manual EP66不在這些job receipts中，不能叫零模型/零成本。下一步僅從已有真receipt整理同條件before/after start/finish/overlap，無量測欄即unknown，不重叫模型/重抓料。
2. **C09內容回饋閉環：** A03已實作31項G裁決＋13補充建議對現行EP66原句/採用或不採理由，見A03-ep53-to-ep66/comparison.md/json。G11/G13/G22/G31的範圍/缺證分開保留，週三條目對週五不強套；後續真錄音未驗，不以caller測試/密度證效果。不改稿/詞庫。
3. **證據可攜性：** 1553個去重legacy `sources` 在R2 checkout只有3個實檔，P3 main有1553/1553。它們不是遺失，physical location已在matrix逐path登錄；這只是存在/size metadata，不冒稱全文已審。H2封件應只選實際必要原件加manifest/遠端讀回，不能只把舊相對path搬進JSON就叫可重現。
4. **C05/公開母體：** 原W08/adoption與EP64九refs exact bytes/原401仍各自待驗。較早C05 acceptance中的producer_not_connected已被後來C06 extra producer接線窄接受補足，不能抄成今天仍未接；formal市場/公開卡面/原尺/窗口及實錄仍未閉合。
5. **C11/圖卡與native B3：** 後續native source已窄接受、CI6四job真成功，實際R2 Native6與CI6 ee1相同；剩真staging install/原native gates。cards原四子缺口有局部修法，不確稱未實作，先refresh當版source接受與R2適用性。

## 已有窄證要沿用，避免再做同件事

- C01 updater物理binary/2.1.309/up-to-date exit0及native canary已有原件；不再重裝或開Claude。
- C03 root本輪新證：兩個DEFAULT RSS各HTTP200/20items，共40；native2fetch、raw/manifest exact、cache0追加。已核root-decision列9份artifact bytes/SHA exact。本audit 0fetch；不再重抓相同兩feed。這不代文章全文、FinMind或formal。
- C13現有6h清理timer自然執行與五archive遠端全下載hash後精確回收1,407,329,988B已有root原件；舊storage-cleanup-audit.md較早的0刪除描述已被較新root reclamation receipt補齊，不應又判清理未做或新建daemon。
- 原9已驗ID為1/8/15/21/39/40/44/46/47，只保各原scope。matrix逐項保verification receipt hash與原production_validation；不重跑全部歷史原件或把新source綠燈擴成native。
- C02全consumer fresh generation/fencing仍有剩餘，但其專題由c04 worker稽核，本表只保root接受入口，不重複深入。

## 必須保持分層的真依賴

- cc910b80的REJECT/nextManagerMutationStopped=false只屬歷史負件。main後續B1/B2/R3/C1 source已窄接受，原同注入點已變為停止下一mutation；R2 Native6＋SOURCE/NATIVE manifests共8檔逐byte等CI6 ee1，四job與未改native CI consumer真通。仍未簽實際native/staging：最新native-install-handoff列真owner repo/config/六protected/lock/P2缺件及原Root TTY/F5/apply/fresh restore/close gates。不得重派已修reader，也不得把CI6借給新H2整樹。
- P1/P2原E0回執是舊snapshot，P2 head/CI merge有22paths差異，需原owner新same-source/installed鏈。不得把舊#72/73的reauth問題抄成今天的gate；當前shared86的CI admission hold由root/環境owner處理，auth/hold/runner/VM互不代稱。
- 本人U28帳號能力/私人Drive用途仍未核實；V5設定網站與ZIP/native publish不代真帳號讀寫，主持人選稿/錄音/發布/手機已讀不能代做。
- 自然17:30/18:15/21/22 timer及目的地通知要原installed來源與自然receipt；已過日期也不能回填，人工tick與sender exit0不能代。
- staging須先有同artifact/source CI/P2鏈，測後stop+TERMINATED；formal還須fresh idle/容量/backup/pins/十lane/rollback合法權威。不得因source完成先部署試錯。

## 去重可執行清單

| 項 | 最小工作 | 對應 | 真外部依賴 |
|---|---|---|---|
| A01 | 將matrix的1553個既有原件physical location納入H2 evidence index；只選實際驗收所需原件打包與讀回hash，不複製整個review tree。 | C00,C13 | 無 |
| A02 | 沿本次cost read-only結果，從已有真job/collector receipts取start/finish/overlap/attempt缺洞，做同條件before/after表；缺值明示unknown，不為量測叫模型/重抓。 | C07 | 原收據若從未記錄，需未來合法同條件製作新測量；本人等待時間及native app usage不可代填。 |
| A03 | 稿面對照已完成；等待真EP66錄音/可比逐字稿，固定目前TXT SHA後補保留/跳過/自發/數字差額。無新原件不重跑統計或改稿。 | C09,C15 | 真EP66音訊與可比逐字稿；recording binding可作核對證據，但依R049不新增完成binding才可提窄diff的硬門。 |
| A04 | 接root已完成兩default RSS新窄證，做實際來源角色/dataset/日期/預算/gaps對照；MOPS/官方補讀/FinMind使用範圍各自列。 | C03 | 新付費/FinMind/外網抓取不屬本audit；root另限定實際call budget。 |
| A05 | 列EP64九refs exact原bytes缺留/原遠端401與native W08依賴，保C06後來extra已接producer的分層差額；不將較早producer_not_connected抄成今日仍未接。 | C05,C06 | 原owner取得合法original/adoption及公開卡面/統計窗口，不新造裁示。 |
| A06 | 從原Friday production-verification及current receipts列自然時窗/目的地/去重key/terminal可達性清單，先核既有當日紀錄是否已足；原日期已過也不能補造。 | C12,C14 | root完成H2/native/staging/formal安裝；自然日期與目的地收據、本人手機已讀不可冒。 |
| A07 | 先refresh原cards owner當版source接受/manifest與R2實檔映射；原R6已有decoder/補簽/finally局部修法，歷史phase6是當時阻點。沒有fresh原件就列待refresh，不確稱四項尚未實作，不自動重派。 | C11,C14 | root對本次新授權指定原owner窄scope/環境窗口；本人錄音/合法新scope，不能自行重開已錄EP64。 |
| A08 | 按最新native-install-handoff整理真staging owner repo/config/六protected/lock/批准SHA與P2同源交付。後續B1/B2/R3/C1 source已窄接受，R2 Native6與CI6 ee1全同，不重派reader/primitive補碼。 | C14 | P3主責實際staging交付/環境窗口、P2 owner same-source native；新H2四required CI另由root執行，不把CI6借給新H2整樹。 |
| A09 | 把原E0 P1 issue/ACK及P2 22path same-source差額整理一次交付清單；沒有新原件就不重複催訊或讀舊run。 | C01,C08,C12,C13,C14 | 外部P1/P2 owners，必要本人reauth只在當前真憑證錯誤出現時；不能抄舊72/73 reauth問題當今日gate。 |
| A10 | 先整理真frozen/Skill全集方法/私人exchange/provider身份/三原件manifest清單；現有V5設定網站與ZIP沿用。 | C08,C11,C14 | U28尚未核實的本人帳號與private Drive用途；本人選稿/錄音/發布。 |
| A11 | 沿現有清理timer與精確冷存回收權威記新H2容量/可回退資料；default workflow自然trigger只讀root原run，不另dispatch。 | C13 | root H2/合default/CI原生收據；新刪除範圍不得由此audit擴授權。 |

完整exact命令、cwd、source與side-effect界線見matrix command_catalog。

## 逐73 ID對照摘要

| ID | 原狀態 | C包 | native gate | 所需Done |
|---|---|---|---|---|
| 1 | 已驗證 | C02,C03,C14 | PRESERVE | 只保留正式installed fetcher同SHA事故回放13案的原窄證；source漂移才重核，不代#7排程。 |
| 2 | 已部署待驗證 | C08,C12,C14 | SAME_TREE,FORMAL,PRIVATE_APP | 真未錄集以本人授權的當版state/transaction與2h expiry走resume-authority，核launcher/checker/self-review/關交易、原額度不重買。 |
| 3 | 已部署待驗證 | C08,C14 | SAME_TREE,FORMAL,BINDING_ASR_NOTION | 真草稿且未錄未發布頁，既有sync更新後完整Notion全文/順序/IDs/title/receipt讀回；重跑0遠端寫入。 |
| 4 | 待部署 | C11,C12,C14 | SAME_TREE,FORMAL,NATURAL | installed source下author交易不再阻研究卡與全卡合法續接，原鎖/guard/已錄保護不退化。 |
| 5 | 待部署 | C02,C14 | SAME_TREE,FORMAL,NATURAL | 休市checkpoint/公告句真負例不能混入交易反應；雙市場資料日與公告權威一致。 |
| 6 | 待部署 | C12,C14 | SAME_TREE,FORMAL,NATURAL | 真lane故障經自然timer到Telegram目的地收據，timeout分類/有界恢復；sender exit0不代送達。 |
| 7 | 待部署 | C02,C12,C14 | SAME_TREE,FORMAL,NATURAL | 真官方齊料窗口與自然重試/退避/截止收據；不可用#1 fetcher局部重試關整項。 |
| 8 | 已驗證 | C14 | PRESERVE | 只保留Python3.10 terminal-Z舊工具修復窄證；重用新baseline需獨立參數/時窗驗證。 |
| 9 | 已部署待驗證 | C06,C09,C14 | SAME_TREE,FORMAL,PRIVATE_APP | 真未錄當版全稿/錄前出口抓重播行號、合法短回扣放行，兩真內容reviewer核詞形外重播。 |
| 10 | 已部署待驗證 | C11,C14 | SAME_TREE,BINDING_ASR_NOTION,FORMAL | 原FROZEN entry中Firstory存證分類不再冒新卡，末版24SHA/33歷史與五gate完整readback。 |
| 11 | 已部署待驗證 | C05,C11,C14 | SAME_TREE,BINDING_ASR_NOTION,FORMAL | 宣告藏卡/VOICE舊manifest/forecast原四BLOCK逐點閉合，同signed scope/full consumer與正式最後收據。 |
| 12 | 待部署 | C08,C11,C14 | SAME_TREE,BINDING_ASR_NOTION,FORMAL | 合法新錄後scope同subject雙審/anchor/method快照，append adaptation→verify→ASR/Notion閉合。 |
| 13 | 施工中 | C08,C09,C14 | SAME_TREE,BINDING_ASR_NOTION,FORMAL | 保原五處聽校、asr_draft與原音訊；合法binding後升格及同頁全文讀回，不把ASR缺字當拒唸。 |
| 14 | 施工中 | C10,C11,C14 | SAME_TREE,BINDING_ASR_NOTION,FORMAL | 真卡1080/240實開核CASH/負號/字型/價格窗與正式計分，非只linter通過。 |
| 15 | 已驗證 | C13,C14 | PRESERVE | 只保留原default自然push/runner路由與cleanup證據；不代#19預警/#20capacity。 |
| 16 | 已部署待驗證 | C05,C11,C14 | SAME_TREE,BINDING_ASR_NOTION,FORMAL | 正式scoring沿原公開母體/原尺/窗口/total-return重算，移除被否決時序門且不造正式率。 |
| 17 | 施工中 | C11,C12,C14 | SAME_TREE,FORMAL,NATURAL | 真週五三scope完整自然21/22 lane、當版release/通知目的地/容量，conditional future producer可達且零重買。 |
| 18 | 施工中 | C08,C11,C14 | SAME_TREE,P2_NATIVE,STAGING_UI | 真HTTP→fixed D CLI→全文revision/diff/卡artifact→本人採用/rollback→Notion同頁讀回及實機。 |
| 19 | 未開始 | C01,C12,C13,C14 | SAME_TREE,NATURAL | P1原owner交預警分類/自然timer/故障恢復與wake完整job；沒可靠到期資料則明示事後偵測。 |
| 20 | 未開始 | C01,C12,C14 | SAME_TREE,NATURAL | P1既有launcher交P3註冊/持久attempt/deadline/副作用readback，真capacity尾段反例與有界resume原生小任務。 |
| 21 | 已驗證 | C13,C14 | PRESERVE | 只保留舊兩端revision71/materialized receipt閉合；新shared86 PASS不重簽舊內容或live狀態。 |
| 22 | 待部署 | C08,C14 | SAME_TREE,FORMAL | 真context-drift失敗後一次diagnostic綁同run/SHA/時間；不能用正常WAITING代失敗案例。 |
| 23 | 待部署 | C08,C14 | SAME_TREE,FORMAL,PRIVATE_APP | 正式host-local provider/binary/version/remote身分與真raw上傳讀回，fake/live明確分類。 |
| 24 | 待部署 | C08,C14 | SAME_TREE,FORMAL | installed producer拒跨worktree/canonical/不安全output且零寫入；不能只由host gate擋住代所有path。 |
| 25 | 施工中 | C08,C14 | SAME_TREE,FORMAL,PRIVATE_APP | 真當日frozen包完整byte-span/SHA投影→真app實讀/三原件回收manifest，同snapshot方法全集。 |
| 26 | 待部署 | C13,C14 | SAME_TREE | review-only真變更在已合default workflow自然trigger required job，同版checkout/cleanup；PR綠不代default。 |
| 27 | 待部署 | C08,C14 | SAME_TREE,FORMAL,BINDING_ASR_NOTION | 真本人採用保存current receipt，既有Notion consumer可續接且同版readback。 |
| 28 | 待部署 | C08,C14 | SAME_TREE,FORMAL,BINDING_ASR_NOTION | 真rollback撤採用權威，舊confirm被拒且0遠端副作用；同bytes亦須拒。 |
| 29 | 待部署 | C08,C12,C14 | SAME_TREE,FORMAL | 真active EP65 node writer被production lock辨識，stop/recovery保持久鎖與原件。 |
| 30 | 待審 | C08,C14 | SAME_TREE,FORMAL,PRIVATE_APP | 真雙候選producer→互審→本人採用的正常caller；保原prearm/預算，不補造已錄EP65 A/B。 |
| 31 | 已部署待驗證 | C11,C14 | SAME_TREE,BINDING_ASR_NOTION,FORMAL | 合法PROMOTED退休preimage後原reviewed-repair/FROZEN安全續接，保原件/額度。 |
| 32 | 待部署 | C08,C11,C14 | SAME_TREE,P2_NATIVE,STAGING_UI | 真手機未存稿零render/focus POST；存/棄後可續接且不自行弄stale buffer。 |
| 33 | 待部署 | C08,C14 | SAME_TREE,P2_NATIVE,STAGING_UI | 真proxy/auth下雙斜線/反斜線URL不能繞login/CSP且拒絕不產生mutation。 |
| 34 | 待部署 | C08,C11,C14 | SAME_TREE,P2_NATIVE,STAGING_UI | 真手機NOT_RENDERED只顯placeholder不請求壞圖/422原圖頁；合法artifact可讀。 |
| 35 | 待部署 | C08,C14 | SAME_TREE,FORMAL | installed CLI/HTTP指定投影寫入/記帳崩潰窗口可重送，不永久409且原件/預算不變；unknown legacy另#43。 |
| 36 | 待部署 | C08,C14 | SAME_TREE,FORMAL | accepted→BUSY→review附加→下tick拒pure-gate；合法BUSY只重checker、零新模型，核managed完整SHA。 |
| 37 | 待部署 | C08,C14 | SAME_TREE,FORMAL,PRIVATE_APP | 真Skill0.4.2/method-map正式包經intake放行；舊版/method差異拒絕，不用上傳ZIP代帳號安裝。 |
| 38 | 待部署 | C08,C14 | SAME_TREE,FORMAL,PRIVATE_APP | method_inputs全集same snapshot，少任一/錯hash拒，合法完整方法放行；不是只比交集。 |
| 39 | 已驗證 | C14 | PRESERVE | 只保留既有R2 exact-final/absence guard正式證；unknown/submitted/fresh-writer範圍不擴簽。 |
| 40 | 已驗證 | C14 | PRESERVE | 只保留oldHead hold→target deploy→原entry失敗返回→精確還timer真窄證。 |
| 41 | 待部署 | C08,C14 | SAME_TREE,FORMAL | disk候選已落/state未存時合法r0/r1恢復，exact replay可讀、owner漂移拒，不覆寫。 |
| 42 | 待部署 | C08,C14 | SAME_TREE,FORMAL | context換版後exact r0重登受控NOOP且delivery可續，原context身分/原件不洗白。 |
| 43 | 待審 | C08,C14 | SAME_TREE,FORMAL | 真kernel writer/known-intent/tmp崩潰續接；unknown legacy/protocol-partial/statecommit gap仍需具名證，不以有限修法關全項。 |
| 44 | 已驗證 | C11,C14 | PRESERVE | 只保留同signed封包跨主機24PNG exact及返回後保全；不代#50/attestation/formal。 |
| 45 | 待部署 | C08,C14 | SAME_TREE,FORMAL | installed reader合法4–16MiB PDF與reading完整pin通，真正超限拒且無partial採用。 |
| 46 | 已驗證 | C14 | PRESERVE | 只保留當版run-only來源綁定拒舊gates正式窄證；新source須重綁同版review。 |
| 47 | 已驗證 | C14 | PRESERVE | 只保留新plan/descriptor受審O_EXCL追加且73payload不變窄證；不能重用該追加入口。 |
| 48 | 待部署 | C08,C14 | SAME_TREE,FORMAL,PRIVATE_APP | 正式rclone真binary身份/128MiB有界重驗通，Drive/auth/provider用途原件另驗。 |
| 49 | 待部署 | C08,C11,C14 | SAME_TREE,FORMAL,P2_NATIVE,STAGING_UI | 真手機preview拒錯producer SHA/legacy，合法manifest對應PNG能實讀；週三多頁閉環另#18。 |
| 50 | 施工中 | C11,C14 | SAME_TREE,BINDING_ASR_NOTION,FORMAL | 同封包可攜pixel decoder及舊RGBA收據相容，同FROZEN entry五gate/formal、原nonce/預算保全。 |
| 51 | 待部署 | C08,C14 | SAME_TREE,FORMAL,PRIVATE_APP | 真未錄集過早r1在capture前拒且零副作用；真r0/合法r1/exactNOOP正常、原件不變。 |
| 52 | 待部署 | C11,C14 | SAME_TREE,FORMAL | 真凍結包→renderer只用已宣告correction exact，ambient/錯bytes/SHA/來源漂移拒，不刪sandbox躲gate。 |
| 53 | 待部署 | C01,C11,C14 | SAME_TREE,FORMAL,NATURAL | installed來源與真同版launcher pair綁provider→reviewer→durable proof→promotion，互換署名拒。 |
| 54 | 待部署 | C11,C12,C14 | SAME_TREE,FORMAL,NATURAL | 真既有三scope完成後普通check/自然tick/隔日欠卡走current路由且0新calls，不退legacy。 |
| 55 | 待部署 | C08,C14 | SAME_TREE,FORMAL | installed CLI/HTTP合法近1MiB request receipt成功，真正600KiB限制拒，後續合法操作不poison writer。 |
| 56 | 施工中 | C11,C14 | SAME_TREE,BINDING_ASR_NOTION,FORMAL | 原FROZEN cap內合法補簽release入口，原失敗attestation保全、無新namespace/重設額度。 |
| 57 | 待部署 | C13,C14 | SAME_TREE,P2_NATIVE | P2 default自然push的空HOME guardian/cleanup真成功且same-source；不把fixture裝成正式writer。 |
| 58 | 待部署 | C08,C12,C14 | SAME_TREE,P2_NATIVE,STAGING_UI | P2 installed ExecStart wrapper/systemd cgroup/supervisor15s/登入proxy下，真active managed-run stop後P3 mutation停止、鎖保全。 |
| 59 | 施工中 | C14 | SAME_TREE,BINDING_ASR_NOTION,FORMAL | FROZEN finally恢復timer前fresh writer/dirty/runtime精確核，外來活動必HELD不誤還。 |
| 60 | 待部署 | C08,C14 | SAME_TREE,FORMAL | installed helper私有跨4097成員事故回播與合法CLI/adapter續接，舊inode/state/request/budget保全，unknown/orphan/tamper多pending拒。 |
| 61 | 施工中 | C14 | SAME_TREE,BINDING_ASR_NOTION,FORMAL | phase6入口驗aggregate與雙review的當輪/subject/runAllowed，任一漂移拒且零install。 |
| 62 | 待部署 | C07,C11,C14 | SAME_TREE,FORMAL,NATURAL | installed futureFriday legacy成功呼叫用量結算可續，不落永久UNSETTLED，真自然lane另證。 |
| 63 | 待部署 | C11,C14 | SAME_TREE,FORMAL,NATURAL | installed companion凍結接受合法取料失敗receipt、不要求不存在raw，真source receipt完整保全。 |
| 64 | 待部署 | C13,C14 | SAME_TREE | default同版完整CI真跑compute-verdicts全部案例；此項test-only，正式不跑一般npm test。 |
| 65 | 待審 | C14 | SAME_TREE,NATIVE_B3,FORMAL | native部署/rollback對ignored碰撞先拒，保原件/inode/index與祖先；完整transaction不是helper綠。 |
| 66 | 待審 | C14 | SAME_TREE,NATIVE_B3,FORMAL | 實際Git runner清理GIT環境綁physical root，攻擊不能寫旁repo；真caller/native差分。 |
| 67 | 待部署 | C08,C12,C14 | SAME_TREE,FORMAL,PRIVATE_APP | 真installed同context accepted→BUSY→後續tick零模型採用，原候選/費用/receipt保全並接真未錄集。 |
| 68 | 施工中 | C14 | SAME_TREE,NATIVE_B3,FORMAL | 同root checked lease須驗真flock/marker owner/FD/inode，cleanup race/FIFO限制留；真native權威與完整release。 |
| 69 | 施工中 | C14 | SAME_TREE,NATIVE_B3,FORMAL | 實際read-only Git入口不能執行repo-local clean filter，native credential/config邊界與零side-effect原件。 |
| 70 | 施工中 | C14 | SAME_TREE,NATIVE_B3,FORMAL | planned-index後出現foreign staged內容必HELD且不抹；完整phase/journal/rollback與file metadata保全。 |
| 71 | 施工中 | C14 | SAME_TREE,NATIVE_B3,FORMAL | rollback refresh不新增entries，刪檔/foreign unstaged不擅stage；真lease/fullCapture/root-owner完整caller。 |
| 72 | 待審 | C11,C12,C14 | SAME_TREE,FORMAL,NATURAL | 合法future producer能自然到MISSED terminal，scope→通知保主線漏發語義，synthetic seam不代可達性。 |
| 73 | 待審 | C11,C12,C14 | SAME_TREE,FORMAL,NATURAL | 真ops入口讀當集current receipt，完成通知/圖卡/手機一致；ready:false/UNKNOWN不能當權威完成。 |

所有new_closed仍false；原9歷史窄證不變。65/66/68–71的source窄接受/CI6與待native/staging分層，67維持app獨立範圍。C11相關列source_status_refresh標需refresh，不等於確定未修。

v1舊report/matrix/authority pins保留於superseded-audit-v1，最新選定權威/pins見selected-authority-pins.json與current-authority-correction.json。

A03補件完成：31項G裁決＋13補充建議原句/理由對照，六原件before-after pins相同。真錄後欄仍未驗，原9/新關閉0不變。
