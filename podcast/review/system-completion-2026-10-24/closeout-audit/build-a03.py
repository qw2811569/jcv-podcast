from pathlib import Path
import json,hashlib,re,datetime,collections
R=Path('/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-r2-20261024');M=Path('/home/chenkuichen/app/jcv-podcast');O=R/'podcast/review/system-completion-2026-10-24/closeout-audit';A=O/'A03-ep53-to-ep66';A.mkdir(exist_ok=True)
review=M/'podcast/review/ep53-full-replay-20260910/review.md';lex=M/'podcast/voice-lexicon-奎叔.md';rules=M/'podcast/decisions/owner-rulings.jsonl';script=M/'podcast/review/ep66-recording-2026-10-23/ep66/EP66-口播稿.txt';u36=M/'podcast/review/ep66-recording-2026-10-23/ep66-U36-manual-prior-calls-receipt.json';u35=M/'podcast/review/ep66-recording-2026-10-23/ep66-U35-root-content-acceptance.json'
inputs=[review,lex,rules,script,u36,u35]
def pin(p):b=p.read_bytes();return {'path':str(p),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
before=[pin(p) for p in inputs];text=script.read_text();lines=text.splitlines();assert pin(script)['sha256']=='643cd4d51b90a8ba8255be5496b8f4b8fab00a69210915f8a0c13416e3460a14'
oldlines=review.read_text().splitlines();orig={}
for n,line in enumerate(oldlines,1):
 if 626<=n<=710:
  m=re.match(r'\| (\d+) \| (.*?) \| (.*?) \|$',line)
  if m:orig[int(m[1])]={'line':n,'topic':m[2],'decision':m[3]}
orig[31]={'line':692,'topic':'寫稿前回看上一集實錄','decision':'回看成對稿與逐字稿；開場的後續操作更正須沿§13.21與current G#31，不由上一集預測本集。'}
# Current 31 decisions, including conditional, Friday-inapplicable, and superseded items.
rowspec={
1:('稿面採用',[13,15,59,61,69,73],'限制寫成初估/時間/里程碑的正面事實，未用「查不到/我手上沒有資料」反覆自保；這不表示已核其全部財經事實。','聽是否本人仍需把來源旁白刪掉；保日期/目標/未交貨等必要界線。'),
2:('條件採用，不硬加吐槽',[39,79,107],'未每段套格言或硬塞吐槽，收在五檔差異、競爭與下一驗證點；沒有本人當下情緒就不發明笑話。','記實錄自己加的反應，分清哪句原稿/哪句自發；不以吐槽數量作KPI。'),
3:('稿面採用',[27,53,65,107],'同一「八月有消息為何本週才講」先提問、再用事件差別回答，末段換成營益率/客戶交貨兩個判準回扣，非逐字重播。','聽回扣有無被跳過/改寫，是否因重複而拖慢。'),
4:('已被取代',[1,3],'原生活開場規則已由#31/§13.21更正；只固定招呼再進當集，沒有代寫生活經驗。','生活開場有無由本人自發加入只作記錄，不拿來預測下集。'),
5:('條件未強套',[9,31,33,35,37,109],'五檔是前週公開提醒的回顧，不是新增五個本人部位；緯創持股揭露有原句。沒有「判斷與部位相反」真案例就不湊兩三檔戲劇。','將實錄提到的真部位另對本人交易來源；缺新交易不從說法推定。'),
6:('稿面採用',[29,33,35,37,39],'少賺組裝與避開材料分開；台表科沒有特別突出、達發/至上相對抗跌，不把五檔一起寫命中或一起寫錯。小差異短交代，沒有虛構大失誤。','聽本人是否把小錯加重或認錯改成自嘲；此表不結算正式命中率。'),
7:('條件採用',[105],'保留排序可能要修的條件，沒有把「市場在意不只出貨利潤」抹掉。這是方法邊界，不冒稱本人已實際認錯。','核這個反證條件是否原樣保留；不強迫每處另補一步。'),
8:('稿面採用',[5,7,9,11,83,87,89,91,93],'先呈現市場/買盤/相對強弱，再提出組裝利潤驗證；電源排序用三個可核條件，而非從展示直接推買進。','聽數據與判斷順序是否調換；新臨場數字須另對原料。'),
9:('條件未使用',[],'本稿沒有引用八萬筆回測/量比3倍/當沖40%條件；未核當週觸發資料，不能把未出現寫成「本週無觸發」。','僅若錄音臨場提出觸發，再沿真回測原件查；不為填表新增單元。'),
10:('稿面採用',[13,15,69,71,73,99],'美超微只同公司前財測對照；台灣ODM不跨模式套其毛利；台達/光寶比的是不同里程碑，緯創則比自身前季營益率。','聽是否又把展示/元件合格講成跨公司技術排名或比較不同口徑。'),
11:('限縮題目，未完成個股估值反推',[25,47,83],'只有利率折現機制與「估值比較高」定性提法，無PE/目標價/期間獲利假設；沒有歸母淨利反推原件，不能記為完整估值已採用。依G區缺尺時縮題，不補造數字。','若實錄擴談便宜/貴或價格目標，要另外核價格/股數/期間EPS與反推；本表不改已交稿。'),
12:('條件未使用',[13,15],'本稿未做業外異常/淨利與EPS推論；毛利率與商業模式限制不等於業外拆解。','有新增非經常性收益才核資料，不固定塞業外單元。'),
13:('部分採用',[53,63,69,71,73,89],'海外NVIDIA/Wolfspeed訊號已接回台達/光寶與台灣合作廠商；但本稿未逐家列台廠最近一期營收，不能把這條記成全採。第二項營收只是待法說問題。','聽有無新增台廠營收；新數字須核同期原件。下次素材可補，這張對照不重寫EP66。'),
14:('條件未使用',[41,43,45,47],'本稿回收的是上週事件與台積電條件，未引用外資研究報告假設；不能以事件回收冒充券商報告對帳。','若本人補券商觀點，記原報告/假設/日期，不另強開一段。'),
15:('條件未使用',[13],'此處是同一季前後財測，沒有講營收年增率；故不硬補去年/前年同月與兩年平均。','實錄若增加YoY，才核兩個基期與算式；不能把財測變化當YoY。'),
16:('依真事實限縮採用',[93,95,97,99,105,109],'真交易只說上次調整後沒有再買賣；其餘是研究/新資金排序與條件，不編本人下單動作。U26/U36來源不同，不把「之後無新交易」變整週零交易。','新增交易/個人動作需回本人當次說明；不強湊兩三句買賣。'),
17:('週五不適用',[31,51],'EP66是週五，原裁決明示一字定調屬週三，不為湊規則加字。','不把實錄偶發一字判斷當已履行週三常規。'),
18:('稿面採用',[55,57,59,61,69,71,75,77,79,81],'先電壓/電流與轉換瓶頸，再DSX POD工廠預整合，接本週展示/資格驗證、成本與客戶等待；未為字數上限裁掉必要限制。','聽這段實際時長、重複跳過與本人補的例子；沒有音訊就不預填分鐘或改善比例。'),
19:('稿面採用',[],'全文未見🎬或短影片切點標記；稿件與後製分工維持。','後製可依實錄另選，不把稿上標記當本人採用。'),
20:('稿面採用',[3,5,7,9,17,19,33,35,37,59,69],'一般股市數字取好唸位數、日期中文；660千瓦與14天是有語意/來源邊界的技術數值，沒有為整數把門檻改掉。這是稿面形式核對，非重新金融查價。','聽數字是否被改口/口誤，逐個對原料與單位，不用ASR孤字當事實。'),
21:('週五不適用',[1,31,51,109],'週三固定順序不強套週五；本稿仍市場→上週回顧→下週電源主線→資金排序→持倉。','只核週五原流程，不能以缺週三三家公司判本稿漏段。'),
22:('候選維護未另立證',[55,57,61],'DC對DC/DSX POD屬技術說明，不因此宣稱是本人慣用詞或詞庫新候選；未見本張對照所核的候選review收據，不補造每集三詞。','有具體候選且真實錄後，依R045→R049由Claude Code提窄diff、Codex核歸屬；不自動升B區。'),
23:('稿面採用',[],'全文沒有固定聽眾反饋環節；不發明本週粉絲說法。','本人臨場回應另記，不反推稿面預設固定環節。'),
24:('週三候選規則不適用',[],'週五不製造三個一字候選或冒本人採用。','若未來週三才按真兩維度資料與本人選定核。'),
25:('週三條件不適用',[],'「要固定」與「不硬造」的證據門檻屬週三定調；EP66不借此做硬性關卡。','不由週五稿缺一字定調推論不合規。'),
26:('週三條件不強套，實際位置相符',[7,9,11],'雖週五不硬套週三順序，法人方向矛盾實際仍在第一段，沒有為3分鐘上限挪掉。','音訊取得後只記實際時間與本人取捨，不機械裁段。'),
27:('稿面採用',[],'全文沒有MUST-SAY或「這句不能跳過」標記。','本人自己跳段不作拒絕證據，須成對看理由/脈絡。'),
28:('已被取代',[1,3],'舊開場解讀由#31與§13.21更正，不從上集生活開場推本集。','只記實際開場差額，不預測下集。'),
29:('週三門檻不適用',[],'兩個維度的一字定調門檻只週三；本稿不新增定調任務。','未來週三要核當期兩維度原件，不用本稿資料替代。'),
30:('已取消硬上限',[5,7,9,11,13,15,17,19,25],'沒有每3分鐘強切的稿面標記；內容包含完整機制與比較。沒有音訊，不宣稱第一段實際幾分鐘。','錄後量實長；估時與是否需要縮題由本集內容決定，不恢復舊硬門。'),
31:('稿面採用，寫前動作證據未重驗',[1,3],'固定招呼語逐字/語序一致，直接進當集休市/資料截止；沒有代寫生活故事。單靠稿面不能證明寫前真的跑過成對實錄回看，本張不補造該收據。','同份稿對真音訊逐段記開場/跳過/自己加的/數字差異；R049不要求每集必提窄diff或把binding完成另加成新硬門。')}
assert set(rowspec)==set(range(1,32))
current_line={1:153,2:154,8:155,11:156,16:157,20:158,31:159,5:165,6:166,7:167,9:168,12:169,14:170,15:171,13:172,3:173,10:174,21:180,17:181,25:181,29:181,24:182,26:183,18:189,19:190,22:191,23:192,27:193,4:198,28:198,30:199}
def evidence(nums):return [{'path':str(script),'line':n,'text':lines[n-1]} for n in nums]
rows=[]
for i in range(1,32):
 status,nums,why,audio=rowspec[i];o=orig[i];rows.append({'id':f'G{i:02d}','original_source':{'path':str(review),'section':'13.13 C1-C7','line':o['line'],'topic':o['topic'],'decision':o['decision']},'current_canonical_ref':{'path':str(lex),'line':current_line[i]},'EP66_on_page_status':status,'EP66_original_sentences':evidence(nums),'adoption_or_nonadoption_reason':why,'pending_real_recording_comparison':audio,'actual_recording_verified':False,'content_adopted_by_owner_claim':False})
extras=[
('S01','§13.10 對仗格言不疊排、本人原話優先',456,[29,39,79,107],'採用原則，未複製其他集的情緒原話','本集收在具體差異/反證與條件，沒有把EP50「有夠爛」移植成EP66情緒；是否自然須聽實錄。'),
('S02','§13.10 三家比較先風險最大者',458,[67,69,71,73,75,79],'條件改用里程碑對照，不硬排風險名次','本集兩家且在不同里程碑，原題不是三家同層風險排名。兩者風險在75/79保留，不假造技術誰強。'),
('S03','§13.11 跌勢拆層並回收前判斷',489,[5,9,11,29,31,33,35,37,39],'稿面採用','廣度/中位數/組裝對材料分層，再回收前週現金與五檔不同結果；不把現金零檔吞掉五檔責任。'),
('S04','§13.11 流行解釋先承合理半邊，再用時差/商業模式限縮',492,[13,15,25],'稿面採用','先承美超微財測好消息，再核台股收盤/公告先後與品牌對ODM模式不同；利率先講傳導再不作出貨排序依據。此表不重做事實查核。'),
('S05','§13.11 長期道理接當期實例、機制後有可驗下一步',500,[55,57,59,65,69,71,75,79,81,85,87,89,91,93],'以產業交付機制採用，未另塞歷史典故','從現場串行變工廠預整合、工作/風險搬移，接本週展示與下週交期/營收/利潤三問；沒有必要硬加Jevons故事。'),
('S06','§13.12 #21 判準需有例外',557,[73,75,77,79,93,105],'稿面採用','展示完整不等技術最強/獲利；低壓替代、開放競爭與排序反證都留，避免一條死規則。'),
('S07','§13.12 #26 持倉不能從稿推定',566,[9,109],'稿面採用，來源沿本人已答','U26已答10/21後無新交易，109保留上次調整與之後無新動作；不再次問同題、不自造交易。'),
('S08','§13.15 格名與本人一般口語分開',809,[33,35,37],'歷史卡名引用，非本人慣用詞歸屬','稿中「上週講追高別上」是前週四象限格名回顧，不把它升成日常詞庫；未據此判本人真錄音說過。'),
('S09','§13.15/13.21 密度不證改善；開場不可依上集預測',1110,[1,3],'採用邊界','不跑新密度分數當成果；固定招呼語正確，生活開場留本人。EP54舊r=-0.12只是原報告歷史，不重新推成EP66效果。'),
('S10','§13.20 G區動態方法可達性',1074,[],'本張未驗本集formal brief binding','原31條已在canonical G可讀；這份manual稿逐條對照不等當集正式method_inputs已綁全集。不可由本表代簽程式gate或錄前ready。'),
('R043','品味四拍、證據攻中間傳導、AI例子不能當本人詞',41,[13,15,57,59,75,79],'稿面選擇性採用','先完整說好消息/新交付法，再用公告時間/模式/成本責任拆中間鏈；沒有把AI範例抄成本人語料。'),
('R044','四拍允許非必做，沒有證據不硬造反共識',42,[73,79,93,105],'稿面採用效力邊界','直接承認不同里程碑不能比大小、排序可被推翻；不把每段硬湊反轉或兩句漂亮對仗。'),
('R049','具體候選錄後窄diff；不每集硬提、不把binding完成另加門',47,[],'本張遵守維護界線','只交觀察表，不改詞庫/稿/音訊；無實錄不宣稱喜好或拒唸，也不以尚無binding阻本表交件。')]
supp=[]
for id,topic,line,nums,status,why in extras:supp.append({'id':id,'original_advice':topic,'source':{'path':str(rules if id.startswith('R') else review),'line':line},'EP66_original_sentences':evidence(nums),'status':status,'reason':why,'pending_recording':'同份14155B稿與真音訊/逐字稿成對核；未驗不填改善/本人採用。','actual_recording_verified':False})
forbidden={k:text.count(k) for k in ['🎬','MUST-SAY','我不知道','查不到','我手上沒有資料','歡迎回到','僅供參考','這只是我的看法']}
assert all(v==0 for v in forbidden.values())
after=[pin(p) for p in inputs];assert before==after
result={'schema':'p3-A03-ep53-advice-ep66-manuscript-map/v1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'readonly editorial evidence comparison, not rewrite or new preference ruling','episode':'ep66','slot':'fri','script':pin(script),'original_G_ids':31,'rows':rows,'supplementary_advice':supp,'read_only_format_observations':forbidden,'source_attribution':'稿面採用/不採理由是本次reviewer對現有文字的觀察；不冒作者當時意圖、不代本人選定/實錄效果','recording_proof':'NOT_CHECKED_PENDING_TRUE_EP66_AUDIO_AND_PAIRED_TRANSCRIPT','maintenance_boundary':'R036->R045->R049, plus R070/R071 correction; binding can be supporting evidence, not newly mandatory gate; no every-episode mandatory edit','new_owner_rulings':0,'files_changed_outside_own_folder':0,'source_and_script_before_after_pins_equal':True,'inputs_before':before,'inputs_after':after}
(A/'comparison.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
report=['# A03 原EP53建議與EP66原句對照','', '已完成 **31項G區裁決＋13項原建議/效力邊界** 的唯讀對照。這是稿面觀察，不能說已證實錄音改善或本人採用；EP66稿、詞庫、原校準報告、裁示、音訊均未修改。','', '使用最新版EP66人工TXT：14,155B／SHA256 `643cd4d51b90a8ba8255be5496b8f4b8fab00a69210915f8a0c13416e3460a14`，對應U36已補五檔回顧版本。不能拿U35較早13,302B接受收據當目前稿。完整原句、source physical path/line與before/after pins在comparison.json。','', '重要的未滿項：G13已接台廠，但未逐家列最近一期營收；G11只有折現機制/定性高估值，未完成個股歸母淨利反推；G22未另核新詞候選review；G31稿面固定招呼正確，但不由稿面倒推寫前真回看已做。這些照實標範圍，沒有重寫EP66或新加錄前硬門。','', '所有週三專屬條目對本週五稿標不適用；舊開場#4/#28及3分鐘硬上限#30依後續更正處理。R043四拍依R044是允許，不是每段必做；內容維護依R045→R049，有具體候選與實錄才提窄diff，不要求每集必提。','', '## 31項逐條對照','', '| 項 | 原建議（原EP53編號） | EP66原句／行 | 稿面處理與原因 | 真錄後驗 |','|---|---|---|---|---|']
for x in rows:
 e='；'.join('L'+str(y['line'])+'「'+(y['text'][:58]+'…' if len(y['text'])>58 else y['text'])+'」' for y in x['EP66_original_sentences'][:2]) or '全文未出現該條件／標記，不能補造'
 report.append('| '+x['id']+' | '+x['original_source']['topic']+' | '+e.replace('|','／')+' | **'+x['EP66_on_page_status']+'**。'+x['adoption_or_nonadoption_reason']+' | '+x['pending_real_recording_comparison']+' |')
report+=['', '## 原桌面建議與裁示效力補充','', '| 項 | 原建議 | EP66行 | 處理與原因 |','|---|---|---|---|']
for x in supp:report.append('| '+x['id']+' | '+x['original_advice']+' | '+(','.join(str(e['line']) for e in x['EP66_original_sentences']) or '無特定原句，核流程界線')+' | '+x['status']+'：'+x['reason']+' |')
report+=['', '## 下一個最小動作','', '真EP66錄音與可對照逐字稿到齊後，固定這份TXT SHA，逐項記本人保留/跳過/自行補的段落和數字差異，ASR不清楚的地方回原音訊核對。若有具體候選才依原責任提窄diff；不先填「口吻改善」、不把跳過解讀成拒絕、不以詞頻密度證因果、不把binding完成額外加成修改硬門。','', '本次僅讀原件與建立本資料夾；沒有新模型、ASR、網路、Notion操作或音訊播放驗證。before/after六份原件pins完全一致。']
(A/'comparison.md').write_text('\n'.join(report)+'\n')
d=json.loads((O/'matrix.json').read_text())
for w in d['deduplicated_worklist']:
 if w['id']=='A03':w['already_done_here']='31項G裁決＋13補充建議逐原句完成，見A03-ep53-to-ep66/comparison.md/json；稿/詞庫/裁示/校準原件/U35/U36共6份before-after pins相同。';w['minimum_unattended']='稿面對照已完成；等待真EP66錄音/可比逐字稿，固定目前TXT SHA後補保留/跳過/自發/數字差額。無新原件不重跑統計或改稿。'
for b in d['bundles']:
 if b['id']=='C09':b['latest_readable_state']+=' 本輪A03已完成31項G裁決＋13補充建議對現行EP66原句/理由，僅稿面。';b['evidence_paths'].append(str(A/'comparison.json'));b['remaining_done']='真EP66音訊與成對逐字稿的保留/跳過/自發/數字差額；G11/G13/G22/G31分層缺證保持，不新增硬門或先改已交稿。'
d['A03_current_comparison']={'path':str(A/'comparison.json'),'G_rows':31,'supplementary_rows':13,'true_recording_verified':False,'inputs_unchanged':True};(O/'matrix.json').write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
r=(O/'report.md').read_text();r=r.replace('2. **C09內容回饋閉環：** 先讀原EP53 §13.10–13.15/13.20、詞庫G及R043/R044/R045，對保護EP66 TXT建立「原建議→本集原句→採用/不採理由→錄後待驗」。不改稿/詞庫。新音訊尚未到時只交前三欄，不以8 probes/9 synthetic caller或新統計代內容效果。','2. **C09內容回饋閉環：** A03已實作31項G裁決＋13補充建議對現行EP66原句/採用或不採理由，見A03-ep53-to-ep66/comparison.md/json。G11/G13/G22/G31的範圍/缺證分開保留，週三條目對週五不強套；後續真錄音未驗，不以caller測試/密度證效果。不改稿/詞庫。');r+='\nA03補件完成：31項G裁決＋13補充建議原句/理由對照，六原件before-after pins相同。真錄後欄仍未驗，原9/新關閉0不變。\n';(O/'report.md').write_text(r)
print(json.dumps({'G_rows':len(rows),'supplementary_rows':len(supp),'script_bytes':pin(script)['bytes'],'pins_unchanged':before==after,'json_bytes':(A/'comparison.json').stat().st_size,'md_bytes':(A/'comparison.md').stat().st_size},ensure_ascii=False))
