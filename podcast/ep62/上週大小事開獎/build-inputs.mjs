// EP62 承接 EP60 三個主事件；本卡原件獨立封存，公開呈現遵守「大小事後來呢」。
// 不回寫錄音稿／上游 verdict。台星科歷史營收確實在簡報，134.27 億為核定預算。
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateWeeklyTaiwanWatchCalendar, serializeJson } from '../../tools/lib/weekly-taiwan-watch.mjs';
import { cardDateLabel } from '../../tools/lib/episode-artifacts.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url));
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const win = {start:'2026-10-05',end:'2026-10-09',timezone:'Asia/Taipei'};
const src = (id, kind, authority, publisher, label, file, title, url, date) => ({
  source_id:id,kind,authority_id:authority,publisher,citation_label:label,title,url,
  published_or_updated_at:date,retrieved_at:fs.statSync(path.join(dir,'raw',file)).mtime.toISOString().replace(/\.\d{3}Z$/,'Z'),
  raw_sha256:hash(fs.readFileSync(path.join(dir,'raw',file))),retrieval_status:'fetched',retrieval_note:null,
});
const sources = [
  src('tsmc-calendar','official','tsmc','Taiwan Semiconductor Manufacturing Company Limited','台積電','tsmc-calendar-web-readback.json','2026-10-15(Thu)台積電3Q26法說；官方web.run readback','https://investor.tsmc.com/english/financial-calendar',null),
  src('ep60-revenue-lines','official','twse','臺灣證券交易所','證交所','twse-t187ap05-L.json','EP60凍結原尺：七八月平均四捨五入170／54／47億；八月彙總表只驗歷史門檻，不代表九月未公布','https://openapi.twse.com.tw/v1/opendata/t187ap05_L','2026-09-17'),
  src('mops-osat-schedule','official','mops','公開資訊觀測站','公開資訊觀測站','mops-conferences-otc-202610.json','台星科2026-10-06(Tue)14:30法說日程','https://mopsov.twse.com.tw/mops/web/ajax_t100sb02_1','2026-10-09'),
  src('twse-holidays','official','twse','臺灣證券交易所','證交所','twse-holiday-schedule-2026.json','2026-10-09(Fri)國慶補假休市','https://www.twse.com.tw/rwd/zh/holidaySchedule/holidaySchedule?response=json',null),
  ...[['3037','欣興'],['8046','南電'],['3189','景碩']].map(([code,name]) => src('mops-revenue-'+code,'official','mops','公開資訊觀測站','公開資訊觀測站',`mops-revenue-${code}-11509.html`,`${name}2026年9月合併營收；原件仟元、轉億元除100000；POST co_id=${code},year=115,month=09`,'https://mopsov.twse.com.tw/mops/web/ajax_t05st10_ifrs',null)),
  src('news-abf-3037','news',null,'MoneyDJ','MoneyDJ','news-abf-unimicron-20261008.html','欣興115年9月營收186.51億、年增64.67%（2026-10-08(Thu)）','https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=1f0b0b99-082d-4ba2-a14e-17776c984ff0','2026-10-08'),
  src('news-abf-8046','news',null,'自由時報','自由時報','news-abf-nanya-20261003.html','南電9月55.86億、年增57.82%（2026-10-03(Sat)）','https://stock.ltn.com.tw/article/phkrjhvswlha','2026-10-03'),
  src('news-abf-3189','news',null,'MoneyDJ','MoneyDJ','news-abf-kinsus-20261006.html','景碩115年9月營收51.81億、年增44.47%（2026-10-06(Tue)）','https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=d605e548-e8a6-4272-8e08-13d351610966','2026-10-06'),
  src('mops-ardentec','official','mops','公開資訊觀測站','公開資訊觀測站','mops-326520261006M001.pptx','台星科原簡報：p10歷史營收、p12累計核定資本支出預算134.27億、p13兩奈米認證與FCBGA量產','https://mopsov.twse.com.tw/nas/STR/326520261006M001.pptx','2026-10-06'),
  src('mops-sigurd','official','mops','公開資訊觀測站','公開資訊觀測站','mops-625720261006M001.pdf','矽格法說原簡報：1–9月173.46億、年增21.2%','https://mopsov.twse.com.tw/nas/STR/625720261006M001.pdf','2026-10-06'),
  src('cna-osat','news',null,'中央社','中央社','cna-20261006-ardentec.html','矽格客戶提前綁定測試產能 台星科看好AI ASIC動能（2026-10-06(Tue)）','https://www.cna.com.tw/news/afe/202610060198.aspx','2026-10-06'),
  src('news-sigurd','news',null,'經濟日報','經濟日報','news-sigurd-revenue-20261005.html','矽格1–9月173.46億、年增21.15%（一位小數21.2%）','https://money.udn.com/money/amp/story/5710/9795941','2026-10-05'),
  src('news-ardentec-price','news',null,'CMoney','CMoney','news-ardentec-price-20261008.html','2026-10-08(Thu)台星科238.5元；日期價格再與櫃買原件對照','https://www.cmoney.tw/notes/note-detail.aspx?nid=1279707','2026-10-08'),
  ...['2026-10-06','2026-10-08'].map(d=>src('tpex-close-'+d,'official','tpex','證券櫃檯買賣中心','櫃買中心',`tpex-close-${d.replaceAll('-','')}-refresh.json`,`${cardDateLabel(d)}上櫃每日收盤：台星科`,'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date='+d.replaceAll('-','/'),d)),
  ...['2026-10-02','2026-10-08'].map(d=>src('twse-close-'+d,'official','twse','臺灣證券交易所','證交所',`twse-close-${d.replaceAll('-','')}-refresh.json`,`${cardDateLabel(d)}上市每日收盤：載板與華新科`,'https://www.twse.com.tw/exchangeReport/MI_INDEX?response=json&date='+d.replaceAll('-','')+'&type=ALLBUT0999',d)),
  src('fed-release','official','federal-reserve','Federal Reserve','聯準會','fed-minutes-release-20261007.html','紀要發布：2026-10-07(Wed)14:00 EDT＝2026-10-08(Thu)02:00台灣；不是美東10月8日','https://www.federalreserve.gov/newsevents/pressreleases/monetary20261007a.htm','2026-10-07'),
  src('fed-minutes','official','federal-reserve','Federal Reserve','聯準會','fed-minutes-20260916.html','2026年9月15–16日會議紀要：後續升息仍在討論','https://www.federalreserve.gov/monetarypolicy/fomcminutes20260916.htm','2026-10-07'),
  src('treasury','official','us-treasury','U.S. Department of the Treasury','美國財政部','treasury-par-yield-2026-refresh.csv','Daily Treasury Par Yield Curve Rates：2026-10-05(Mon)10 Yr 5.31%；2026-10-08(Thu)5.22%','https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/2026/all?type=daily_treasury_yield_curve&field_tdr_date_value=2026&page&_format=csv','2026-10-08'),
  ...['2026-10-06','2026-10-07','2026-10-08'].map(d=>src('twse-foreign-'+d,'official','twse','臺灣證券交易所','證交所',`bfi82u-${d.replaceAll('-','')}-refresh.json`,`${cardDateLabel(d)}上市外資及陸資、不含外資自營商；買賣差額元`,'https://www.twse.com.tw/rwd/zh/fund/BFI82U?response=json&dayDate='+d.replaceAll('-','')+'&type=day',d)),
  src('ap-minutes','news',null,'Associated Press','美聯社','news-fed-ap-web-readback.json','2026-10-07(Wed)紀要新聞；web.run原文readback，HTTP403另存失敗檔','https://apnews.com/article/b7ed20e31e1a6fa5da6d78e5fe35b0c3','2026-10-07'),
  src('ap-yield','news',null,'Associated Press','美聯社','news-treasury-ap-web-readback.json','2026-10-05(Mon)當日新聞確認十年期5.31%；web.run原文readback','https://apnews.com/article/7f89624b604f25f313502c77d4d0b010','2026-10-05'),
  src('news-foreign','news',null,'鉅亨網','鉅亨網','news-foreign-20261008.html','外資連假前提款758億元：2026-10-08(Thu)連三賣','https://anuenews.cnyes.com/news/id/6625823','2026-10-08'),
  src('news-passives','news',null,'時報資訊','時報資訊','news-passives-20261008.html','2026-10-08(Thu)被動元件盤面仍有多檔漲停；元大新聞承載','https://www.yuanta.com.tw/eYuanta/Securities/News/GetAPItem?Type=StockTodayNews&id=202610080121746','2026-10-08'),
];
const event = (id,date,title,fact,names,ids,claim,time=null) => ({
  event_id:id,event_type:'single',market:id.startsWith('us-')?'global':'taiwan',category:id.startsWith('us-')?'policy':'earnings',
  local_date:date,time_precision:time?'exact':'date_only',milestones:time?[{label:title,starts_at:time}]:[],
  title,fact,entity_names:names,uncertainty:null,evidence_groups:[{claim_id:claim,source_ids:ids}],
});
const events = [
  event('us-fomc-minutes-20261008','2026-10-08','聯準會紀要與總量訊號','紀要仍討論後續升息，發布早於台股開盤。',['聯準會'],['fed-release','fed-minutes','treasury','ap-minutes','ap-yield','twse-foreign-2026-10-06','twse-foreign-2026-10-07','twse-foreign-2026-10-08','news-foreign','twse-close-2026-10-02','twse-close-2026-10-08','news-passives','tsmc-calendar'],'fomc-result','2026-10-08T02:00:00+08:00'),
  {...event('tw-revenue-september-20261005','2026-10-05','載板九月營收','欣興、南電、景碩九月營收均已公布。',['欣興','南電','景碩'],['mops-revenue-3037','mops-revenue-8046','mops-revenue-3189','news-abf-3037','news-abf-8046','news-abf-3189','ep60-revenue-lines','tsmc-calendar'],'abf-revenue-result'),local_date_end:'2026-10-09'},
  event('tw-osat-conference-20261006','2026-10-06','矽格、台星科法說','台星科（3265）兩奈米認證、覆晶封裝量產，股價兩天漲20.8%。',['台星科','矽格'],['mops-ardentec','mops-sigurd','cna-osat','news-sigurd','news-ardentec-price','tpex-close-2026-10-06','tpex-close-2026-10-08','mops-osat-schedule','tsmc-calendar'],'osat-result','2026-10-06T14:30:00+08:00'),
];
const feed = {schema_version:'weekly-taiwan-watch-feed/v1',episode:'EP62',series:'每週台股大小事',window:win,
 export:{producer:'calendar-contract/v1',mode:'machine_generated',exported_at:sources.map(s=>s.retrieved_at).sort().at(-1),coverage:'configured'},sources,candidates:events};
const feedRaw = serializeJson(feed);
const calendar = generateWeeklyTaiwanWatchCalendar(feed,feedRaw);
const calRaw = serializeJson(calendar);
const slot = (i,event_id,headline,watch,details,tone='light') => {
 const e=events.find(e=>e.event_id===event_id);
 return {role:'review-'+i,event_id,evidence_claim_ids:e.evidence_groups.map(g=>g.claim_id),section:'review',box_label:'消息之後',
 date_label:cardDateLabel(e.local_date)+(e.local_date_end?' 至 '+cardDateLabel(e.local_date_end):''),tone,headline,watch,
 details:details.map(([label,text])=>({label,text}))};
};
// Current approvals live in review-approval.json only after independent current-artifact reviews.
const approvalPath=path.join(dir,'review-approval.json');
const review=fs.existsSync(approvalPath)?JSON.parse(fs.readFileSync(approvalPath,'utf8')):{status:'pending',reviewers:[],approved_at:null};
const editorial={schema_version:'weekly-taiwan-watch-editorial/v3',scope_id:'weekly_event_review',episode:'EP62',window:win,
 calendar_sha256:hash(calRaw),authored_from:'EP60三個主事件與EP62錄音版三個weekly-preview marker；本卡MOPS個別申報、原法說簡報、Fed、Treasury、TWSE原件獨立核對。台星科歷史營收與核定capex預算更正留source-map，不回寫口播。',
 cover:{kicker:'利率警戒、載板營收、測試法說',headline:'台星科兩天漲兩成，\n還值得追嗎？',
 headline_subject:{event_id:'tw-osat-conference-20261006',stock_name:'台星科',stock_code:'3265',evidence_claim_ids:['osat-result']},
 question:'認證、量產讓股價先跑；載板三家營收也守線。下一筆錢，還得分開看。',scope:'收盤截至 '+cardDateLabel('2026-10-08')+'，十月九日休市',
 date_range:cardDateLabel(win.start)+' 至 '+cardDateLabel(win.end),box_label:'這週的取捨',footer_left:'台灣事件 × 2',footer_right:'全球事件 × 1｜收盤截至 '+cardDateLabel('2026-10-08')},
 slots:[
 slot(1,'us-fomc-minutes-20261008','利率過線，兩條線卻不同路','十年期5.31%＋外資連三賣，載板停住，被動元件續強。',[
  ['訊號時間','2026-10-05(Mon)十年期5.31%；上市外資2026-10-06(Tue)起連賣三天。'],
  ['盤面反應','2026-10-02(Fri)至2026-10-08(Thu)：欣興跌2.7%，華新科漲16.2%。'],
  ['目前判斷','總量只決定新錢放多少；2026-10-15(Thu)台積電法說再看各產業需求。']]),
 slot(2,'tw-revenue-september-20261005','欣興187億，載板三家守線','實績187、56、52億，守線170、54、47億，三家都過。',[
  ['九月實績','欣興186.51億、南電55.86億、景碩51.81億；守線為各自七、八月平均。'],
  ['目前判斷','三家留在候選；營收守線，追不追還要看獲利能否跟上。'],
  ['下一個檢查','2026-10-15(Thu)台積電法說，再驗先進封裝需求。']]),
 slot(3,'tw-osat-conference-20261006','台星科238.5元，還追嗎？','197.5→238.5元；資本支出核定預算134.27億。',[
  ['矽格','1–9月營收173.46億，年增21.2%；營收已交到九月。'],
  ['目前判斷','台星科升回候選、不追高；等營收貢獻進一步驗證。'],
  ['下一個檢查','2026-10-15(Thu)台積電法說；再看台星科十月營收。']], 'dark'),
 ],review};
for (const [name,data] of [['calendar-feed.json',feed],['calendar.json',calendar],['editorial.json',editorial]])fs.writeFileSync(path.join(dir,name),serializeJson(data));
console.log('EP62 weekly_event_review inputs generated; '+review.status);
