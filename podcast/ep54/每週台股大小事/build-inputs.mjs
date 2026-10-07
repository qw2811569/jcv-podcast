import fs from 'node:fs';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {generateWeeklyTaiwanWatchCalendar, serializeJson} from '../../tools/lib/weekly-taiwan-watch.mjs';
import {cardDateLabel} from '../../tools/lib/episode-artifacts.mjs';
const dir=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(dir,'../..');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
const mops=read('ep54/editorial-intake-sources/postclose/mops-conferences-sii-202609.json');
const now=new Date().toISOString().replace(/\.\d{3}Z$/,'Z');
const win={start:'2026-09-14',end:'2026-09-18',timezone:'Asia/Taipei'};
const sources=[
 {source_id:'mops-conferences',kind:'official',authority_id:'mops',publisher:'公開資訊觀測站',citation_label:'公開資訊觀測站',title:'2026年9月上市公司法人說明會公告；EP54盤後封存',url:mops.endpoint,published_or_updated_at:null,retrieved_at:mops.fetched_at,raw_sha256:mops.raw_sha256},
 {source_id:'moneylink-conferences',kind:'secondary',authority_id:null,publisher:'富聯網',citation_label:'富聯網',title:'法說會時間表：台積電9/14 08:00、奇鋐9/16 15:40',url:'https://www.moneylink.com.tw/TWStock/TWStockMarket.aspx?mainOptionType=2&optionType=6',published_or_updated_at:null,retrieved_at:'2026-09-11T13:33:00Z',retrieval_note:'Codex 2026-09-11網頁讀回；日期表交叉確認，非新的營運展望。'},
 {source_id:'fed-september-calendar',kind:'official',authority_id:'federal-reserve',publisher:'美國聯準會',citation_label:'聯準會',title:'Calendar: September 2026，15至16日FOMC，16日14:00決議、14:30記者會（美東）',url:'https://www.federalreserve.gov/newsevents/2026-september.htm',published_or_updated_at:'2025-06-24',retrieved_at:'2026-09-11T13:33:00Z'},
 {source_id:'kiplinger-fed-calendar',kind:'news',authority_id:null,publisher:'Kiplinger',citation_label:'Kiplinger',title:'When Is the Next Fed Meeting? 2026年9月15至16日會議',url:'https://www.kiplinger.com/investing/when-is-the-next-fed-meeting',published_or_updated_at:null,retrieved_at:'2026-09-11T13:33:00Z'}
];
fs.mkdirSync(path.join(dir,'sources'),{recursive:true});
sources.find(s=>s.source_id==='fed-september-calendar').publisher='Federal Reserve';
await Promise.all(sources.map(async source=>{
 const bytes=source.source_id==='mops-conferences'
  ? fs.readFileSync(path.join(root,'ep54/editorial-intake-sources/postclose/mops-conferences-sii-202609.html'))
  : await (async()=>{const r=await fetch(source.url,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error(source.source_id+' HTTP '+r.status);return Buffer.from(await r.arrayBuffer());})();
 fs.writeFileSync(path.join(dir,'sources',source.source_id+'.source.txt'),bytes);
 source.raw_sha256=hash(bytes);source.retrieval_status='fetched';source.retrieval_note=null;
 if(source.source_id!=='mops-conferences')source.retrieved_at=new Date().toISOString().replace(/\.\d{3}Z$/,'Z');
}));
const company=(code,id,title,fact)=>{
 const e=mops.events.find(x=>x.stock_id===code&&x.start_date>=win.start&&x.start_date<=win.end);
 if(!e)throw Error('缺原始法說:'+code);
 return {event_id:id,event_type:'single',market:'taiwan',category:'earnings',local_date:e.start_date,time_precision:'exact',milestones:[{label:e.name+'投資論壇',starts_at:e.start_date+'T'+e.time+':00+08:00'}],title,fact,entity_names:[e.name],uncertainty:null,evidence_groups:[{claim_id:id+'-date',source_ids:['mops-conferences','moneylink-conferences']}]};
};
const events=[
 company('2330','tsmc-ubs-20260914','台積電參加瑞銀投資論壇','台積電於'+cardDateLabel('2026-09-14')+' 08:00參加瑞銀投資論壇，公告說明會中重述7月16日法說已公開資訊。'),
 company('3017','avc-q3-guidance-20260916','奇鋐參加永豐金產業論壇','奇鋐於'+cardDateLabel('2026-09-16')+' 15:40參加永豐金第三季產業投資論壇，說明第二季結果與未來展望。'),
 {event_id:'fomc-september-decision',event_type:'single',market:'global',category:'policy',local_date:'2026-09-17',time_precision:'exact',milestones:[{label:'利率決議',starts_at:'2026-09-17T02:00:00+08:00'},{label:'會後記者會',starts_at:'2026-09-17T02:30:00+08:00'}],title:'聯準會九月利率決策',fact:'美東9月15至16日開會；台灣時間'+cardDateLabel('2026-09-17')+' 02:00公布利率決議，02:30舉行記者會。',entity_names:['美國聯準會'],uncertainty:null,evidence_groups:[{claim_id:'fomc-september-dates',source_ids:['fed-september-calendar','kiplinger-fed-calendar']}]}
];
events[2].title='美國聯準會九月利率決策';
const feed={schema_version:'weekly-taiwan-watch-feed/v1',episode:'EP54',series:'每週台股大小事',window:win,export:{producer:'calendar-contract/v1',mode:'machine_generated',exported_at:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),coverage:'configured'},sources,candidates:events};
const feedRaw=serializeJson(feed); const calendar=generateWeeklyTaiwanWatchCalendar(feed,feedRaw); const calRaw=serializeJson(calendar);
const slot=(i,headline,watch,details)=>({role:'preview-'+i,event_id:events[i-1].event_id,evidence_claim_ids:[events[i-1].evidence_groups[0].claim_id],section:'preview',box_label:'重點看什麼',date_label:cardDateLabel(events[i-1].local_date),tone:i===3?'dark':'light',headline,watch,details:details.map(([label,text])=>({label,text}))});
const editorial={schema_version:'weekly-taiwan-watch-editorial/v3',scope_id:'weekly_taiwan_watch',episode:'EP54',window:win,calendar_sha256:hash(calRaw),authored_from:'EP54原事件裁決與奇鋐前瞻；封存MOPS；9/11追加Fed官方、Kiplinger與富聯日期核對。週一發文預備稿，不改已錄腳本。',cover:{kicker:'台積電、奇鋐、聯準會',headline:'每週台股大小事',question:'台積電八月營收超過原先觀察條件，禾伸堂增速仍差一步。本週接著看企業展望與利率，誰的成長能留下？',scope:'先回看營收結果，再追本週三個事件',date_range:cardDateLabel(win.start)+' 至 '+cardDateLabel(win.end),box_label:'營運與股價的距離',footer_left:'台灣事件 × 2',footer_right:'全球事件 × 1｜資料截至 '+cardDateLabel('2026-09-11')},slots:[
 slot(1,'台積電營收強，供應商賺多少？','八月營收超過上期觀察条件，先進製程需求有收入支持。設備、材料能分到多少，接著看各家的訂單。'.replace('条件','條件'),[['上期回看','八月營收5,148.06億元，高於原先4,798億元的觀察條件。'],['本場內容','公司公告以已公開財務資訊為主；關注需求與產能說明。'],['延伸判斷','供應商自己的訂單與獲利跟上，才提高關注順位。']]),
 slot(2,'奇鋐成長，能延續到第三季？','這場論壇要追的是伺服器產品組合與獲利展望。若成長理由延續，才更能解釋目前股價的期待。',[['成長依據','伺服器產品組合改善是否延續，是這次觀察的核心。'],['改判條件','若明確下修伺服器占比，或第三季毛利率展望低於30%，撤回原判斷。'],['會後追蹤','公司未新增展望就維持待確認；週五回看內容與股價反應。']]),
 slot(3,'利率壓力，會蓋過獲利成長？','即使公司多賺錢，利率上升仍可能壓低市場願意給的評價。決議後，看長債殖利率與台灣電子股的反應。',[['壓力增加','政策若偏緊、長債殖利率上升，高估值電子的壓力較大。'],['壓力緩和','若利率預期與殖利率回落，再看電子股買盤有沒有回來。'],['台股驗證','週四開盤到週五收盤，觀察企業利多能否帶動股價。']])
],review:{status:'pending',reviewers:[],approved_at:null}};
editorial.slots[0].time_label='08:00｜瑞銀投資論壇'; editorial.slots[1].time_label='15:40｜永豐金產業論壇'; editorial.slots[2].time_label='台灣時間 02:00 決議｜02:30 記者會';
editorial.slots[1].details[2].text='若沒有新增展望，延續原有觀察；週五回看內容與股價反應。';
editorial.slots[0].footer_note='台積電公告：以七月已公開資訊為主';
editorial.slots[1].footer_note='奇鋐展望與股價反應，週五接續追蹤';
for(const [name,data] of [['calendar-feed.json',feed],['calendar.json',calendar],['editorial.json',editorial]])fs.writeFileSync(path.join(dir,name),serializeJson(data));
console.log('EP54 weekly_taiwan_watch inputs generated; review pending.');
