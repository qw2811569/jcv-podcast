#!/usr/bin/env python3
"""Evidence-only EP66 ASR addendum. Does not run ASR/comparator or edit inputs."""
from pathlib import Path
import datetime,hashlib,json,re,collections
O=Path(__file__).resolve().parent
R=O.parents[4]
A=O.parent
BASE=R/'podcast/review/system-completion-2026-10-24/closeout-audit/A03-ep53-to-ep66/comparison.json'
def sha(b):return hashlib.sha256(b).hexdigest()
def pin(p):
 b=p.read_bytes();return {'path':str(p),'bytes':len(b),'sha256':sha(b)}
baseline=json.loads(BASE.read_text());original=baseline['rows']+baseline['supplementary_advice']
assert len(original)==44
protected=[Path(x['path']) for x in baseline['inputs_before']]+[BASE,BASE.with_suffix('.md'),A/'ep66.mp3',A/'asr-invocation.json',A/'download-receipt.json',A/'asr-draft/ep66.srt',A/'asr-draft/ep66.逐字稿.txt',A/'asr-draft/ep66.txt',O/'invocation.json',O/'existing-tool.stdout.json',O/'existing-tool.stderr',O/'timed-anchors.json',R/'podcast/cowork-workflow.md',R/'podcast/editorial-method.md']
before=[pin(p) for p in protected]
for expected in baseline['inputs_before']:
 assert pin(Path(expected['path']))==expected,('original six-pin drift',expected['path'])
expected_new={'ep66.mp3':(58377878,'1d3c11c4430ca21c7e673d1f8996e1fba74adf6e94de023f6b7585ad440cb99c'),'asr-draft/ep66.srt':(36621,'b19685c1f9355cb93c298a9661088385a64578092a0b2e70f1c28e27a89f1247'),'asr-draft/ep66.逐字稿.txt':(21575,'f4ba12d05b3a12e57396dd9dd2a0d524f101f8aed8464db98b988730601dd014')}
for rel,(size,digest) in expected_new.items():
 p=pin(A/rel);assert (p['bytes'],p['sha256'])==(size,digest)
def sec(s):
 h,m,t=s.replace(',','.').split(':');return int(h)*3600+int(m)*60+float(t)
segments=[]
for block in re.split(r'\n\s*\n',(A/'asr-draft/ep66.srt').read_text().strip()):
 lines=block.splitlines();start,end=lines[1].split(' --> ');segments.append({'segment':int(lines[0]),'timecode':lines[1],'start_seconds':sec(start),'end_seconds':sec(end),'quote':'\n'.join(lines[2:])})
assert [s['segment'] for s in segments]==list(range(1,434))
assert all(0<=s['start_seconds']<=s['end_seconds']<=1459.416 for s in segments)
assert all(a['start_seconds']<=b['start_seconds'] for a,b in zip(segments,segments[1:]))
byid={s['segment']:s for s in segments}
def refs(*ranges):
 ids=[]
 for value in ranges:
  if isinstance(value,int):ids.append(value)
  else:ids.extend(range(value[0],value[1]+1))
 return [byid[i].copy() for i in sorted(set(ids))]
# Reviewer-selected semantic matches after reading all 433 ASR text segments and the full manuscript.
# Ranges select original SRT blocks; no quotes or timecodes are paraphrased into evidence fields.
data=[
('G01','ASR_CORE_ALIGNED_CANDIDATE',[(155,159),(269,278),(337,341)],'品牌代工與公告先後、十四天兩限制、三個里程碑在ASR均有對應。18:24的「還看不到」接前景判斷，不能只按詞形一律判自保。','未聽音、未重驗財經原料；限制保留不等每一處自保旁白已消失。'),
('G02','ASR_EXTRA_CANDIDATE',[(190,192),225,270],'稿外反應候選包含樂觀一點、對展示的評語及不能只聽好沒聽壞；沒有用吐槽數量評分。','只能說相對這版原稿新增，不能排除另一份提綱；不能直接升為本人慣用詞或要求下集照用。'),
('G03','ASR_PARTIAL_OR_REWORDED_CANDIDATE',[180,(223,229),(400,418)],'八月已有消息為何現在講的提問有回收，後段接交期、營收與獲利三問。原稿結尾完整資金排序與反證回扣未配到。','不能把未配到當成拒唸；跨段回扣是否冗長仍需聽核節奏。'),
('G04','SUPERSEDED_RULE_WITH_OPENER_CANDIDATE',[(1,5)],'舊生活開場規則已被取代；ASR在固定招呼後有一早看資訊、想深入討論的稿外開場候選。','頭兩招呼及第二段近30秒短句有分段疑點，未確認真重複；不從本集預測下集生活故事。'),
('G05','ASR_EXTRA_CANDIDATE',[(133,144),(193,208)],'ASR多出母子都買、兩個持有對象與賣款配置仍思考的敘述；五檔公開提醒回顧與私人持倉分開。','只是ASR中的持倉／意向說法，不能推出已加碼緯創、已買回奇鋐或新增交易；真交易仍需本人來源。'),
('G06','ASR_PARTIAL_OR_REWORDED_CANDIDATE',[(184,192),(194,208)],'材料六家跌幅及五檔不同結果有對應；台表科沒有表現很好、另兩組結果有分開。原稿「現金少賺組裝一趴」未配到。','ASR公司名多處失真；不拿這份候選結算正式命中率，也不斷言未配到句被刪掉。'),
('G07','NOT_MATCHED_PENDING_LISTEN',[(400,418)],'只配到三個升級問題與條件式研究名單轉換，尚未配到原稿電源相對組裝漲幅推翻排序的反證條件。','這個未配到不證明本人拒絕承認方法漏洞；需聽原稿105行對應尾段。'),
('G08','ASR_PARTIAL_OR_REWORDED_CANDIDATE',[(8,11),(131,132),(400,418)],'市場跌幅／買盤先於組裝抗跌判斷，三個法說問題先於條件式重壓候選。原稿廣度與中位數對照未配到。','不能把23:16一句截成無條件推薦；ASR數據仍待原音及原料核，非金融事實再驗。'),
('G09','CONDITION_NOT_USED_IN_ASR',[],'全文未配到八萬筆回測、量比三倍與當沖四成的具名條件。','只能記本ASR未配到，不宣稱當週沒有觸發，也不新增固定回測單元。'),
('G10','ASR_CORE_ALIGNED_CANDIDATE',[(146,159),(337,343),(407,412)],'美超微前後財測、品牌與ODM區別、兩家不同里程碑及新產品毛利拆分均有對應。','沒有因此取得緯創季營益率同口徑比較實證；不能把問題當成已公布財務答案。'),
('G11','PROCESS_OR_MAINTENANCE_NOT_PROVEN',[(215,221)],'有估值較高的硬體股定性語句及台積電價位回顧；未配到價格要求的歸母淨利／股數／期間EPS反推。','維持原未完成估值反推範圍；ASR不補出估值底稿，價格文字亦待聽核。'),
('G12','CONDITION_NOT_USED_IN_ASR',[(146,156)],'對應的是營收財測與毛利、商業模式，未配到業外異常與經常性EPS拆解。','不是業外無異常的證明；沒有新增EPS推論就不硬塞此單元。'),
('G13','ASR_PARTIAL_OR_REWORDED_CANDIDATE',[(283,290),(325,340),(407,408)],'海外技術訊號已接台灣平台與公司，營收占比／何季開始仍是待問問題。','未配到逐家最近一期營收，不能把台廠有點名升為本條完整完成。'),
('G14','CONDITION_NOT_USED_IN_ASR',[(210,218)],'鴻海凱基會議與八月簡報、台積電原條件有回收；不是外資研究報告假設對帳。','未取得具名券商報告原件；不把投資人會議誤寫為券商目標價驗證。'),
('G15','CONDITION_NOT_USED_IN_ASR',[(147,150)],'ASR比較同一季原財測與新預告，沒有配到營收年增率雙基期。','本次未比較去年／前年同月或兩年平均，不稱基期查核完成。'),
('G16','ASR_PARTIAL_OR_REWORDED_CANDIDATE',[(133,144),(400,418),431],'ASR將賣款配置說成仍在思考，條件式重壓在三問後，結尾無操作只明說禮拜四。原稿完整現金→組裝→電源→材料排序未配到。','不能推成已下單或整週零交易；也不能將23:16抽離三條件前文。'),
('G17','NOT_APPLICABLE_FRIDAY',[],'一字定調是週三條件；本集週五不因沒有一字而判漏項。','ASR對照不改集型與原裁決效力。'),
('G18','ASR_CORE_ALIGNED_CANDIDATE',[(230,240),(250,281),(337,361)],'800V電壓電流與降壓、工廠預整合、十四天限制及整合成本責任形成完整機制候選。','科普較長不等違反已取消的硬字數／秒數；技術用詞多處ASR失真待聽核。'),
('G19','SCRIPT_ONLY_NOT_AUDIO_OBSERVABLE',[],'短影片切點標記屬稿面／後製分工；原稿無標記狀態沿原snapshot，不從音訊反證。','ASR不能證明畫面或後製標記；本addendum不產短影音／改稿。'),
('G20','ASR_PARTIAL_OR_REWORDED_CANDIDATE',[(8,11),(55,56),(268,278),316],'ASR有2.7、4.64、十四天、660千瓦等候選；第一個ETF代號00406A及其他行情數字要聽核。','in_script=0／unmatched=[]只反映舊工具Arabic抽取盲點；不是數字全對或本人唸錯證據。'),
('G21','NOT_APPLICABLE_FRIDAY',[(6,7),193,209,230,431],'ASR可見市場、前週回收、科普與結尾持倉位置；週三固定順序不套本週五。','不把週三三家公司／估值單元缺漏當本集流程紅燈。'),
('G22','PROCESS_OR_MAINTENANCE_NOT_PROVEN',[225,270,376],'有稿外語氣候選，但DSX／DC對DC等技術字及ASR失真字不能直接進本人詞庫。','未見獨立詞庫維護／核可收據；只交下集可讀觀察，不自動寫詞庫、立error禁詞或新裁示。'),
('G23','CONDITION_NOT_USED_IN_ASR',[181],'ASR有看其他節目的說法，未配到固定聽眾反饋欄目。','不能由其他節目一句推成聽眾來信或新增固定環節；全文未配到不是未來禁用裁決。'),
('G24','NOT_APPLICABLE_FRIDAY',[],'週三三個一字候選不適用週五。','不新增候選、不冒本人選定。'),
('G25','NOT_APPLICABLE_FRIDAY',[],'週三一字定調的固定與證據門檻不套本集。','不以ASR反推新必過門檻。'),
('G26','ASR_PARTIAL_OR_REWORDED_CANDIDATE',[(18,21),(34,50)],'法人相反方向在第一段仍有對應，但ASR加入禮拜一至四逐日敘述，和稿面集中矛盾的取捨不同。','只列下集可再縮整的編輯候選；沒有恢復三分鐘硬上限，所有行情細節待聽核。'),
('G27','SCRIPT_ONLY_NOT_AUDIO_OBSERVABLE',[],'原稿沒有MUST-SAY或不能跳過標記的稿面事實保留。','不能用ASR證明稿面標記，也不因內容未配到就推定違反必唸規則。'),
('G28','SUPERSEDED_RULE_WITH_OPENER_CANDIDATE',[(1,5)],'舊OPENER解讀已被取代；本次只記稿外開場候選與分段疑點。','不以一集開場建立下集固定生活故事或新OPENER門。'),
('G29','NOT_APPLICABLE_FRIDAY',[],'兩維度一字定調證據門檻只在週三適用。','不以本週五ASR替週三補簽數據。'),
('G30','ASR_PARTIAL_OR_REWORDED_CANDIDATE',[6,180,193,230,426],'母帶1459.416秒，ASR大盤入口01:27.560；直到10:53.420才提出電源問題，11:36.020進五檔。這是候選章節位置，不是三分鐘違規。','章節時間由ASR切段估定位，沒有人工聽校；24:19.416母帶與24:15.600末SRT不可混成同一長度。'),
('G31','PROCESS_OR_MAINTENANCE_NOT_PROVEN',[(1,5),(426,430)],'本次可補固定招呼／稿外開場與內容取捨的錄後候選；不能證明EP66寫稿前真回看上一集。','寫前動作仍缺獨證；本addendum不倒填原actual_recording_verified:false，不要求每集必提diff。'),
('S01','ASR_EXTRA_CANDIDATE',[(136,142),192,225,270],'本集有語氣較強與短反應的稿外候選，沒有借別集的情緒句當EP66原話。','未聽音前不宣稱這些都是本人慣用說法或表現改善；不能自動升詞庫B區。'),
('S02','ASR_CORE_ALIGNED_CANDIDATE',[(325,343),(351,361)],'兩家公司以元件／展示／客戶交貨不同關卡比較，成本責任有保留。','沒有三家同層風險排序，因此不硬套先講最危險者。'),
('S03','ASR_PARTIAL_OR_REWORDED_CANDIDATE',[(8,11),(184,208)],'大中小盤跌幅與前週現金／材料、五檔不同結果有候選；原稿廣度中位數及少賺組裝一趴未配到。','不能以避跌四趴一句抹除機會成本；未配到只待聽核，不改歷史公開主張。'),
('S04','ASR_CORE_ALIGNED_CANDIDATE',[(150,162)],'先承財測利多，再講品牌／代工與公告時間；ASR另有量價先嗅到的推測。','後者只是推測候選，不是證成因果的新證據；全部數據未重做外部查核。'),
('S05','ASR_CORE_ALIGNED_CANDIDATE',[(250,281),(390,418)],'現場串行改工廠預整合、客戶少等與下週交期／營收／獲利三問有完整對應。','不強加歷史典故；目標與真交貨仍要區分。'),
('S06','ASR_PARTIAL_OR_REWORDED_CANDIDATE',[(337,343),(370,382)],'不同里程碑、成熟方案與開放競爭都有候選；原稿尾端相對漲幅推翻排序尚未配到。','成熟方案ASR未明講低壓，不能補字；20:55.580的「長崎磁谷」ASR字樣與後段條件需一併聽核。'),
('S07','ASR_PARTIAL_OR_REWORDED_CANDIDATE',[(133,144),431],'持倉／資金打算的稿外說法仍帶思考中；結尾明指禮拜四無操作。','不把禮拜四無操作改成10/21後或整週零交易；不從語氣建交易收據。'),
('S08','ASR_CORE_ALIGNED_CANDIDATE',[(194,208)],'前週追高別上、流出要避、看戲別當佈局的歷史格名回收可配到，仍附個股結果。','ASR公司名和格名字樣未聽校；不把格名升為本人一般口語。'),
('S09','ASR_EXTRA_CANDIDATE',[(1,5),(426,430)],'可記這次有稿外開場及內容取捨候選，不跑新密度指標當改善。','疑似重複招呼／長空段待聽，不從本集外推出下集開場或跨集成效。'),
('S10','PROCESS_OR_MAINTENANCE_NOT_PROVEN',[],'本addendum只加ASR映射，未驗本集formal brief的31條binding可達性。','錄音／ASR存在不是method_inputs已綁完或正常caller已交付證據。'),
('R043','ASR_CORE_ALIGNED_CANDIDATE',[(150,162),(250,281),(351,361)],'好消息先承完整，再用模式／先後順序與整合成本拆傳導中段，有實質對應。','AI範例仍非本人詞；不能以這些候選判新本人裁示或每集四拍達標。'),
('R044','ASR_PARTIAL_OR_REWORDED_CANDIDATE',[(337,343),(370,382),(400,418)],'里程碑不能直接比技術強弱、客戶有其他選擇及升級條件仍在；尾端排序反例尚未配到。','四拍允許而非必做，沒有硬造反共識；不將條件式重壓抽成無條件建議。'),
('R049','PROCESS_OR_MAINTENANCE_NOT_PROVEN',[],'本次只交具體錄後候選，不改詞庫／裁示／工具／原稿／canonical或binding。','沒有每集必提窄diff，也不把binding完成當新增前置門；後續維護沿原歸屬。'),
]
assert [x[0] for x in data]==[x['id'] for x in original]
rows=[]
for old,(id,status,ranges,note,boundary) in zip(original,data):
 rows.append({'id':id,'topic':old.get('original_advice',old.get('original_source',{}).get('topic')),'original_snapshot_ref':{'path':str(BASE),'sha256':sha(BASE.read_bytes()),'row_id':id},'original_on_page_status':old.get('EP66_on_page_status',old.get('status')),'original_adoption_reason':old.get('adoption_or_nonadoption_reason',old.get('reason')),'script_evidence':old.get('EP66_original_sentences',[]),'snapshot_actual_recording_verified':old['actual_recording_verified'],'asr_candidate_status':status,'asr_evidence':refs(*ranges),'observation':note,'unverified_boundary':boundary,'audio_listening_verified':False,'owner_preference_or_trade_confirmed':False})
# Additional candidates surfaced by the full-text read, not only the pre-existing anchor list.
findings=[
 {'id':'F01','kind':'新增開場候選','refs':refs((1,6)),'note':'固定稿沒有一早看資訊的三句；ASR開場含稿外取捨。第二招呼佔近30秒，不能據此確定重複招呼。'},
 {'id':'F02','kind':'新增市場篇幅候選','refs':refs((18,21),(34,50)),'note':'逐日外資／投信讀盤比原稿長。下集可考慮集中一個矛盾，保留有決策用途的細節；不是每三分鐘硬切。'},
 {'id':'F03','kind':'持倉與想法界線','refs':refs((133,144),431),'note':'持有／母子都買與賣款投向仍在思考，不等新增成交；結尾僅明指禮拜四無操作。'},
 {'id':'F04','kind':'論證限制有對應','refs':refs((152,162),(265,281),(337,343),(351,361),(378,382)),'note':'品牌代工、公告先後、十四天前置與目標、三里程碑、庫存良率售後及競爭限制沒有被機械未匹配統計抹掉。'},
 {'id':'F05','kind':'語氣增強待聽核','refs':refs((241,242),(373,389),(400,418)),'note':'ASR有「永續永續」、前景看好與重壓等較強語氣候選；20:55.580的「長崎磁谷」字樣本身可疑，不正規化成本人說長期持股。23:16.880必附22:13.540起三問與23:10.980三條件全對前文，不能剪成無條件推薦，也不能反過來用後文替前段所有強語氣背書。'},
 {'id':'F06','kind':'原稿尾部未配到','refs':refs((398,431)),'note':'完整現金→組裝→電源→材料排序、緯創連兩日賣超且落後加權3pp退級、電源相對漲幅推翻排序及最後兩件事回扣未配到，只列待聽核。'},
 {'id':'F07','kind':'數字／專名辨識待核','refs':refs((19,23),(55,56),218,285,316,433),'note':'00406A、746億、跌了9330億、20號2385與電力輸出等ASR字樣須聽核；臺大電／偽創／文貌／魁叔不判為本人用詞或誤唸。'},
]
obs={'schema':'ep66-a03-recording-asr-candidate-addendum/v1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'ASR_DRAFT_TEXT_AND_TIMECODE_ONLY','episode':66,'slot':'friday','baseline_snapshot_unmodified':True,'baseline_recording_verified_not_backfilled':True,'source_tier':'raw offline large-v3 ASR draft; no manual listening','asr_source':pin(A/'asr-draft/ep66.srt'),'transcript_source':pin(A/'asr-draft/ep66.逐字稿.txt'),'audio_source':pin(A/'ep66.mp3'),'full_asr_read_segments':433,'rows':rows,'full_text_findings':findings,'tool_output_used_without_rerun':{'invocation':str(O/'invocation.json'),'candidate_counts':{'skipped':30,'added':88,'reword':40},'number_warning':'Arabic-only in_script=0, unmatched=[] is not numeric correctness proof','known_false_match':'加權跌兩趴多 vs ASR 2.7 is semantic candidate despite four-gram mismatch','opening_warning':'heuristic first400 Han characters mixes opening and market; use timed segments3-5 for opener candidate'},'maintenance_boundary':'Only new report/observations/verification/builder in own directory. No lexicon/ruling/script/tool/canonical edits; no new owner preference; no binding prerequisite or every-episode mandatory diff.'}
(O/'observations.json').write_text(json.dumps(obs,ensure_ascii=False,indent=2)+'\n')
# Exact evidence verification: quotes and times originate in SRT, script citations in original manuscript.
quote_checks=[];script_checks=[]
script_lines=Path(baseline['script']['path']).read_text().splitlines() if isinstance(baseline.get('script'),dict) and 'path' in baseline['script'] else Path(baseline['inputs_before'][3]['path']).read_text().splitlines()
for row in rows:
 for q in row['asr_evidence']:quote_checks.append(q==byid[q['segment']])
 for q in row['script_evidence']:script_checks.append(Path(q['path']).read_text().splitlines()[q['line']-1]==q['text'])
for f in findings:
 for q in f['refs']:quote_checks.append(q==byid[q['segment']])
assert all(quote_checks) and all(script_checks)
# Plain-language report, followed by the same44id table. Quotes are escaped but not corrected.
report='''# EP66 錄後 ASR 對照 addendum（候選）

這次已把原31項G建議與13項補充，共44個id，逐一對到完整433段ASR。能補的是「錄後文字與時間碼候選」，不是人工聽校，也不是本人喜好或交易認定。原A03表的 `actual_recording_verified:false` 全部保留，原稿、詞庫、裁示、音訊與canonical都沒有改。

本次最有用的差異是：固定招呼後出現一早看資訊的稿外開場；大盤段加入較長的逐日盤勢；持倉多了母子都買與賣款配置仍在思考的說法；電源段的品牌代工、公告時差、十四天兩限制、三個里程碑及庫存良率售後責任仍有ASR對應。原稿尾端完整排序、緯創連兩日賣超且落後加權3pp的退級條件、電源反例與最後回扣暫未配到，只列待聽核，不能稱本人拒唸。

較強的投資語氣要保上下文。20:42.020–21:38.680的ASR有長期方向的評語；20:55.580–20:57.620原字是「好像放在長崎磁谷會很安心。」，字樣本身疑似辨識錯，不改寫成本人說長期持股。23:16.880–23:18.660的重壓長期持股，前面是交期、營收、獲利三問與23:10.980–23:12.520的「如果他一一都可以對上。」。兩段都只作待聽候選；不能截23:16.880一句成無條件推薦，也不能把08:39.940的想法當成交紀錄。24:01.520的說法只指禮拜四沒有操作，不擴成整週無交易。

下集可先讀三個具體候選：把逐日市場敘述收回一個有決策用途的矛盾；強投資語氣保留可查核條件；寫作取捨時把完整排序與改判條件留得更容易回收。這只是編輯建議，不改已錄EP66，不自動入詞庫或另立本人偏好，也沒有每集必提diff或binding完成後才能修的新門。

G11估值反推、G13逐家近期營收、G22詞庫維護、G31寫前真回看仍沒有完成獨證。週三一字定調與固定順序不套這集週五。ASR提問不是答案，維護流程也不能由錄音存在倒推完成。

既有工具已跑一次，30 skipped／88 added／40 reword都是找句子的候選。它以Arabic數字抽取，`in_script=0`與`unmatched=[]`不能證數字全對；4gram未配到「加權跌兩趴多」與「2.7」不證沒唸；opening前400漢字混入大盤，不能當精確個人開場。這次沒有重跑或改工具。

優先待聽位置（精確起訖列於observations.json）：00:04.080–00:07.400及00:34.080–01:04.060兩招呼／長短句分段；04:27.140–04:35.380第一ETF代號；08:29.700–09:04.000持有與思考中；12:54.700–12:58.540日期／價格；16:33.200–16:38.580輸入／輸出；20:42.020–21:38.680長期語氣；22:13.540–23:20.980三條件與重壓；23:22.500–24:06.900原稿尾段／持倉。臺大電、偽創、文貌、魁叔等都原樣視作ASR字，不判本人詞或誤唸。

母帶24:19.416，末SRT24:15.600，首SRT00:04.080；433段時間起點單調且都在音訊內。差距與初段空檔仍待聽核，不能用文字推斷真正停頓。全部引用原句與時間碼已逐段精確核對；詳見verification.json。

| id | 原建議／稿面狀態 | ASR候選觀察 | SRT原句錨點 | 未核界線 |
|---|---|---|---|---|
'''
def escape(s):return str(s).replace('|','\\|').replace('\n','<br>')
primary={'G02':192,'G03':223,'G04':3,'G05':136,'G06':198,'G07':415,'G08':8,'G10':338,'G11':221,'G12':156,'G13':407,'G14':213,'G15':149,'G16':142,'G18':236,'G20':316,'G21':209,'G22':225,'G23':181,'G26':43,'G28':3,'G30':6,'G31':3,'S01':136,'S02':338,'S03':198,'S04':155,'S05':281,'S06':371,'S07':431,'S08':203,'S09':3,'R043':157,'R044':341}
for row in rows:
 ev=row['asr_evidence'];chosen=[next((x for x in ev if x['segment']==primary.get(row['id'])),ev[0])] if ev else []
 quote='<br>'.join(f"#{x['segment']} {x['timecode']}「{escape(x['quote'])}」" for x in chosen) or '無直接對應／不適用（不造引句）'
 ranges='、'.join(f"#{a['segment']}" for a in ev)
 report+='|'+ '|'.join(map(escape,[row['id'],row['topic']+'；'+row['original_on_page_status'],row['observation'],quote,row['unverified_boundary']]))+'|\n'
report+='\n每id的完整SRT原句、start/end秒數、timecode及原稿原句列於observations.json；表內只挑第一個原句錨點，不以單句取代完整上下文。所有候選均未人工聽校，未作詞庫／裁示／canonical寫入。\n'
(O/'report.md').write_text(report)
report_table_refs=re.findall(r'#(\d+) (\d{2}:\d{2}:\d{2},\d{3} --> \d{2}:\d{2}:\d{2},\d{3})「([^」]*)」',report)
assert all(byid[int(i)]['timecode']==tc and byid[int(i)]['quote']==quote for i,tc,quote in report_table_refs)
assert len(report_table_refs)==sum(bool(row['asr_evidence']) for row in rows)
assert (A/'asr-draft/ep66.逐字稿.txt').read_text().splitlines()==[x['quote'] for x in segments]
after=[pin(p) for p in protected];assert before==after
verification={'schema':'ep66-asr-addendum-verification/v1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'PASS_EVIDENCE_INTEGRITY_ONLY','shared_context':{'revision':87,'status':'PASS','sha256':'9c027d8d04f7b01f4acc9df13573b73b7831e655f4b5446b0b11c44bc70da737'},'row_count':44,'ids_unique':len({x['id'] for x in rows})==44,'ids_exact_original_order':[x['id'] for x in rows]==[x['id'] for x in original],'all_original_snapshot_actual_recording_verified_false':all(x['snapshot_actual_recording_verified'] is False for x in rows),'asr_segment_count':433,'asr_full_text_read':True,'audio_duration_seconds_existing_receipt':1459.416,'srt_first_start':segments[0]['start_seconds'],'srt_last_end':segments[-1]['end_seconds'],'all_srt_within_audio':True,'starts_monotonic':True,'referenced_srt_quotes_and_timecodes_checked':len(quote_checks),'reference_count_includes_repeats':True,'all_exact':all(quote_checks),'script_quotes_checked':len(script_checks),'all_script_quotes_exact':all(script_checks),'report_table_quote_timecode_checks':len(report_table_refs),'report_table_all_exact':True,'all_433_transcript_lines_equal_srt_quotes':True,'source_six_pins_match_original_snapshot':True,'asr_audio_expected_pins_match':True,'all_protected_inputs_before_after_equal':before==after,'inputs_before':before,'inputs_after':after,'output_pins':[pin(O/'report.md'),pin(O/'observations.json'),pin(Path(__file__).resolve())],'status_counts':dict(collections.Counter(x['asr_candidate_status'] for x in rows)),'commands_not_run':['ASR','script-vs-delivery comparator','model install','author','canonical binding or transcript selection','Notion or other external write'],'audio_listening_performed':False,'new_owner_rulings':0,'lexicon_edits':0,'canonical_writes':0,'scope_of_pass':'Only hash/quote/timecode/id integrity; no manual audio correctness, financial fact verification, owner preference/trade confirmation, binding or workflow acceptance.'}
(O/'verification.json').write_text(json.dumps(verification,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:verification[k] for k in ['status','row_count','asr_segment_count','referenced_srt_quotes_and_timecodes_checked','all_exact','script_quotes_checked','all_script_quotes_exact','all_protected_inputs_before_after_equal','status_counts']},ensure_ascii=False,indent=2))
