// EP62 round 2：只投影已採用口播；三張預告分別驗投信、法說指引與法說後收盤。
// 原件、取得時間與封面來源一併綁定；不更新上游或 deliverables。
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { generateWeeklyTaiwanWatchCalendar, serializeJson } from '../../tools/lib/weekly-taiwan-watch.mjs';
import { cardDateLabel } from '../../tools/lib/episode-artifacts.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url));
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const read = name => fs.readFileSync(path.join(dir, 'raw', name));
const rawHash = name => hash(read(name));
const json = name => JSON.parse(read(name));
const win = { start: '2026-10-12', end: '2026-10-16', timezone: 'Asia/Taipei' };
const base = json('round2-base-sources.json');
const fetched = json('codex-round2-fetch-receipt.json');
const sources = base.filter(s => ['twse-holidays-2026','twse-t187ap05-l-20261009','tpex-t187ap05-o-20261009','firstory-ep61-description','twse-close-20261008','mops-conferences-sii-202610','cna-tsmc-conference-20261009','udn-tsmc-q3-revenue-20261009'].includes(s.source_id));
for (const s of sources) {
  if (s.source_id === 'twse-t187ap05-l-20261009') s.title = '上市每月營收彙總，11508資料：七、八月比較線；不是九月申報狀態';
  if (s.source_id === 'tpex-t187ap05-o-20261009') s.title = '上櫃每月營收彙總，11508資料：台燿七、八月比較線；不是九月申報狀態';
}
function add(id, kind, publisher, title, url, file, at, date = null, authority = null) {
  sources.push({ source_id: id, kind, authority_id: authority, publisher,
    citation_label: publisher === '臺灣證券交易所' ? '證交所' : publisher,
    title, url, published_or_updated_at: date, retrieved_at: at.replace(/\.\d+(?=Z|[+-])/u,''),
    raw_sha256: rawHash(file), retrieval_status: 'fetched', retrieval_note: null });
}
const revenue = {};
for (const [code,name] of [['2383','台光電'],['6274','台燿'],['6213','聯茂'],['3037','欣興'],['8046','南電'],['3189','景碩'],['2330','台積電']]) {
  const months = code === '2330' ? ['07','08','09'] : ['09'];
  for (const month of months) {
    const file = `mops-revenue-${code}-115${month}.html`;
    const raw = read(file).toString('utf8');
    if (!raw.includes(`民國115年${month}月`) || !raw.includes(name)) throw new Error(`${file} 公司／年月不符`);
    const text = raw.replace(/<script[\s\S]*?<\/script>/g,'').replace(/<[^>]+>/g,' ').replaceAll('&nbsp;',' ');
    const value = text.match(/本月\s+([\d,]+)/)?.[1]?.replaceAll(',','');
    if (!/^\d+$/.test(value ?? '') || +value <= 0) throw new Error(`${file} 沒有有效本月營收`);
    revenue[`${code}-${month}`] = +value;
    const rc = fetched.find(r => r.file.endsWith('/'+file));
    if (!rc || rawHash(file) !== rc.sha256) throw new Error(`${file} 原件收據不符`);
    add(`mops-revenue-${code}-2026${month}`, 'official', '公開資訊觀測站',
      `${name} ${code} 民國115年${month}月營收，單位新台幣仟元；本月 ${value}；合併／個別依頁面說明`,
      rc.url, file, rc.retrieved_at, null, 'mops');
  }
}
const q3 = ['07','08','09'].reduce((sum,m)=>sum+revenue[`2330-${m}`],0)/100000;
if (Math.abs(q3 - 14942.43284) > .00001) throw new Error('台積電第三季月份加總不符');
const market = json('round2-market-source-receipts.json');
for (const rc of market) {
  if (rc.role === 'flow_primary' && rc.returned_date === '2026-10-05') continue;
  const file = rc.source_id+'.json';
  const data = json(file);
  if (rawHash(file) !== rc.raw_sha256 || data.date !== rc.returned_date.replaceAll('-','')) throw new Error(`${file} 年份／交易日／原件不符`);
  const endpoint = rc.role === 'flow_primary' ? 'BFI82U' : rc.role === 'index_cross' ? 'FMTQIK' : 'MI_INDEX';
  add(rc.source_id.replaceAll('_','-'),'official','臺灣證券交易所',
    `${cardDateLabel(rc.returned_date)} ${endpoint} ${endpoint === 'BFI82U' ? '上市外資及陸資，不含外資自營商；買賣差額元' : '加權價格指數（非報酬指數）'}`,
    `https://www.twse.com.tw/rwd/zh/${endpoint === 'BFI82U' ? 'fund' : 'afterTrading'}/${endpoint}?response=json&date=${data.date}${endpoint === 'BFI82U' ? '&type=day' : endpoint === 'MI_INDEX' ? '&type=ALLBUT0999' : ''}`,
    file, rc.fetched_at.replace(' ','T')+'+08:00',rc.returned_date,'twse');
}
const flows = ['2026-10-06','2026-10-07','2026-10-08'].map(d => {
  const data = json(`twse_flow_${d}.json`);
  const row = data.data.find(r => r[0] === '外資及陸資(不含外資自營商)');
  if (!row) throw new Error('BFI82U 外資口徑缺失');
  return Number(row[3].replaceAll(',',''));
});
const foreign = Math.abs(flows.reduce((a,b)=>a+b,0))/1e8;
const idx = json('twse_index_cross_2026-10-08.json');
const close = date => Number(idx.data.find(r=>r[0]===`${Number(date.slice(0,4))-1911}/${date.slice(5,7)}/${date.slice(8,10)}`)[4].replaceAll(',',''));
const weeklyReturn = (close('2026-10-08')/close('2026-10-02')-1)*100;
if (Math.abs(foreign - 955.53521465) > .00001) throw new Error('外資三日合計不符');
const conference = read('mops-conferences-sii-202610.html').toString();
if (!/2330<\/td><td>台積電<\/td>[\s\S]*?115\/10\/15[\s\S]*?14:00/.test(conference)) throw new Error('MOPS 台積電法說日期／時間未確認');
add('mops-conferences-html-202610','official','公開資訊觀測站','法說會一覽 HTML 原件：2330 台積電 2026-10-15(Thu) 14:00 線上法說，第3季財報及第4季展望',
  'https://mopsov.twse.com.tw/mops/web/ajax_t100sb02_1','mops-conferences-sii-202610.html','2026-10-09T16:39:38+08:00','2026-10-09','mops');
for (const [id,file] of [['cna-market-baseline','cna-20261002-web-extraction.json'],['ccl-news-20261009','ccl-20261009-web-extraction.json'],['cna-tsmc-close','cna-20261008-tsmc-close-web-extraction.json']]) {
  const n = json(file); add(id,'news',id.startsWith('cna') ? '中央社' : 'Yahoo股市',n.title+'（web 解析摘錄，非 HTML 原件）',n.url,file,n.retrieved_at,n.published_at);
}
const cnaRc = fetched.find(r=>r.file?.endsWith('/cna-20261008-market.html'));
add('cna-market-20261008','news','中央社','股匯雙挫 新台幣貶8分週線連2黑；加權49313.44、外資758.52億元連3賣，累計近千億元',
 'https://www.cna.com.tw/news/afe/202610080318.aspx','cna-20261008-market.html',cnaRc.retrieved_at,'2026-10-08');
const marketIds = sources.filter(s=>/^twse-(index|flow)-/.test(s.source_id)).map(s=>s.source_id).concat(['cna-market-baseline','cna-market-20261008']);
const tsmcIds = ['mops-conferences-sii-202610','mops-conferences-html-202610','mops-revenue-2330-202607','mops-revenue-2330-202608','mops-revenue-2330-202609','cna-tsmc-conference-20261009','udn-tsmc-q3-revenue-20261009','twse-close-20261008','cna-tsmc-close'];
const events = [
 {event_id:'tw-ccl-trust-check-20261012',event_type:'linked_cluster',market:'taiwan',category:'official_data',local_date:'2026-10-12',local_date_end:'2026-10-13',time_precision:'date_only',milestones:[],title:'材料三家投信兩日檢查',fact:'台光電、台燿、聯茂九月營收已過線，現在看月增。',entity_names:['台光電','台燿','聯茂'],uncertainty:null,evidence_groups:[{claim_id:'ccl-revenue-and-trust-check',source_ids:['mops-revenue-2383-202609','mops-revenue-6274-202609','mops-revenue-6213-202609','ccl-news-20261009','twse-t187ap05-l-20261009','tpex-t187ap05-o-20261009','firstory-ep61-description','twse-holidays-2026']},{claim_id:'cover-market-context',source_ids:marketIds}]},
 {event_id:'tw-tsmc-conference-20261015',event_type:'single',market:'taiwan',category:'earnings',local_date:'2026-10-15',time_precision:'exact',milestones:[{label:'台積電法說',starts_at:'2026-10-15T14:00:00+08:00'}],title:'台積電第四季指引與封裝展望',fact:'台積電線上法說，公布第三季財報與第四季展望。',entity_names:['台積電'],uncertainty:null,evidence_groups:[{claim_id:'tsmc-guidance-check',source_ids:tsmcIds}]},
 {event_id:'tw-tsmc-close-check-20261016',event_type:'single',market:'taiwan',category:'market_mechanics',local_date:'2026-10-16',time_precision:'date_only',milestones:[],title:'台積電法說後收盤複核',fact:'法說隔天收盤，回看台積電與測試、材料的排序。',entity_names:['台積電'],uncertainty:null,evidence_groups:[{claim_id:'tsmc-post-conference-close',source_ids:tsmcIds.concat(['twse-holidays-2026','cna-market-20261008'])}]},
];
const feed = {schema_version:'weekly-taiwan-watch-feed/v1',episode:'EP62',series:'每週台股大小事',window:win,export:{producer:'calendar-contract/v1',mode:'machine_generated',exported_at:new Date().toISOString().replace(/\.\d+Z/u,'Z'),coverage:'configured'},sources,candidates:events};
const calendar = generateWeeklyTaiwanWatchCalendar(feed,serializeJson(feed));
const slot = (i,fields,details) => {const ev=events[i-1];return {role:'preview-'+i,event_id:ev.event_id,evidence_claim_ids:ev.evidence_groups.map(g=>g.claim_id),section:'preview',box_label:'重點看什麼',date_label:cardDateLabel(ev.local_date)+(ev.local_date_end?' 至 '+cardDateLabel(ev.local_date_end):''),...fields,details:details.map(([label,text,hero])=>({label,text,...(hero?{hero:true}:{})}))};};
const editorial = {schema_version:'weekly-taiwan-watch-editorial/v3',scope_id:'weekly_taiwan_watch',episode:'EP62',window:win,calendar_sha256:hash(serializeJson(calendar)),
 authored_from:'本人2026-10-09最新修卡brief；ep62/cowork/staged/broadcast-script.md friday-outlook及兩個event-forward段；event-forward-register.json。兩件上游拆三個未來檢查點，法說與隔日收盤分頁，沒有新增投資結論。',
 cover:{kicker:'九月營收已公布，改看月增',headline:'每週台股大小事',question:`${cardDateLabel('2026-10-02')}收盤至${cardDateLabel('2026-10-08')}，加權漲${weeklyReturn.toFixed(1)}%。上市外資最後三天賣超約${Math.round(foreign)}億（不含外資自營商）。`,scope:'國慶連假後五個交易日',date_range:cardDateLabel(win.start)+' 至 '+cardDateLabel(win.end),box_label:'本週判讀主軸',footer_left:'台灣事件 × 3',footer_right:'全球事件 × 0｜收盤截至 '+cardDateLabel('2026-10-08')},
 slots:[
 slot(1,{tone:'light',time_label:'兩天各看三家合計',headline:'材料第一，投信還買嗎？',watch:'台光電、台燿、聯茂每天投信合計，連兩天賣超就退第二。'},[['沒連兩賣','材料維持第一。'],['連兩天賣超','材料退到第二那群；這段不追。',true],['第二那群','矽格、欣興、被動元件。']]),
 slot(2,{tone:'light',time_label:'14:00 線上法說',footer_note:'指引採美元同幣別比較',headline:'台積電法說，需求再往上？',watch:'第四季美元營收指引中間值，高於第三季美元實績，且明年先進封裝續擴，測試留候選。'},[['低於第三季','測試、材料往後排。',true],['測試候選','矽格、台星科。'],['營收已公布','第三季合計新台幣1兆4,942億元。']]),
 slot(3,{tone:'dark',time_label:'法說後第一個收盤',footer_note:'價格比較基準為2026-10-08(Thu)',headline:'台積電守住2,550元嗎？',watch:'法說隔天收盤，看台積電守不守住2,550元。'},[['比較價格','2026-10-08(Thu)收盤2,550元。',true],['新錢','先留現金；指引低於第三季，測試、材料往後排。'],['目前順位','材料第一；矽格、欣興、被動元件第二；南電、景碩最後。']]),
 ],review:{status:'pending',reviewers:[],approved_at:null}};
const approvalPath = path.join(dir, 'review-approval.json');
if (fs.existsSync(approvalPath)) editorial.review = JSON.parse(fs.readFileSync(approvalPath, 'utf8'));
for (const [name,data] of [['calendar-feed.json',feed],['calendar.json',calendar],['editorial.json',editorial]]) fs.writeFileSync(path.join(dir,name),serializeJson(data));
console.log(`EP62 inputs generated; cover +${weeklyReturn.toFixed(1)}%, foreign ~${Math.round(foreign)}億; ${cardDateLabel('2026-10-09')} readback; review ${editorial.review.status}.`);
