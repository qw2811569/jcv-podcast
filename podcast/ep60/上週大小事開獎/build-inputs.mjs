// EP60「大小事後來呢」承接 EP58《每週台股大小事》預告三件事：連假後外資與載板、美國八月 PCE、
// 美國九月 ISM（附十月二日就業報告）。只用本目錄 raw/ 與 data/raw 封存原料；數字逐一回讀原件核過。
// 9/29、9/30 三大法人金額證交所事後有修訂（當晚 296.36 億、現行官方檔 308.57 億），卡面只用「約三百億」。
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { generateWeeklyTaiwanWatchCalendar, serializeJson } from '../../tools/lib/weekly-taiwan-watch.mjs';
import { cardDateLabel } from '../../tools/lib/episode-artifacts.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const rawHash = name => hash(fs.readFileSync(path.join(dir, 'raw', name)));
const win = { start: '2026-09-29', end: '2026-10-02', timezone: 'Asia/Taipei' };
const boardAt = '2026-10-02T16:02:34+08:00';
const fetchedAt = '2026-10-02T20:45:00+08:00';
const updateAt = JSON.parse(fs.readFileSync(path.join(dir, 'raw', 'update-metadata.json'), 'utf8')).exported_at;
const updatedLabel = cardDateLabel('2026-10-09');
const cacheAt = '2026-10-02T18:52:00+08:00';

const citationLabels = { '臺灣證券交易所': '證交所', '證券櫃檯買賣中心': '櫃買中心' };
const source = (source_id, kind, authority_id, publisher, title, url, published_or_updated_at, retrieved_at, extra = {}) => ({
  source_id, kind, authority_id, publisher, citation_label: citationLabels[publisher] ?? publisher, title, url,
  published_or_updated_at, retrieved_at, ...extra,
});
const receipt = (raw_sha256) => ({ raw_sha256, retrieval_status: 'fetched', retrieval_note: null });
const sources = [
  source('twse-bfi82u-20260929-1002', 'official', 'twse', '臺灣證券交易所',
    '三大法人買賣金額：外資 9/29 賣超 625.8 億，9/30 至 10/2 買超 308.6、219.4、26.2 億',
    'https://www.twse.com.tw/rwd/zh/fund/BFI82U?type=day&dayDate=20260929&response=json', '2026-10-02', cacheAt,
    receipt(rawHash('twse-bfi82u-20260929.json'))),
  source('twse-t86-abf-20260929-1002', 'official', 'twse', '臺灣證券交易所',
    '個股三大法人：9/29 至 10/2 外資買超南電 4,093 張、欣興 5,404 張、景碩 4,229 張',
    'https://www.twse.com.tw/rwd/zh/fund/T86?date=20261002&selectType=ALLBUT0999&response=json', '2026-10-02', cacheAt,
    receipt(rawHash('twse-t86-20261002.json'))),
  source('twse-close-20261002', 'official', 'twse', '臺灣證券交易所',
    '收盤行情 9/24→10/2：南電 1240→1460、欣興 1185→1305、富世達 2530→2310、台達電 1910→1885',
    'https://www.twse.com.tw/exchangeReport/MI_INDEX?response=json&date=20261002&type=ALLBUT0999', '2026-10-02', boardAt,
    receipt('c31b468c3d4a8ef404ba8332d5c3a9bf649ae5278269a2db9f1331fd8c8d73f2')),
  source('tpex-close-20261002', 'official', 'tpex', '證券櫃檯買賣中心',
    '每日行情 9/24→10/2：雙鴻 1710→1505',
    'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=115/10/02&response=json', '2026-10-02', boardAt,
    receipt('70dfef8049b855093a61b3e114f7277e25b34bc94ae50579e79f5b28f7c682d6')),
  source('cna-insti-20260930', 'news', null, '中央社', '三大法人買超台股386.57億元（9/30 外資買超296.36億元）',
    'https://www.cna.com.tw/news/afe/202609300173.aspx', '2026-09-30', fetchedAt, receipt(rawHash('cna-insti-20260930.html'))),
  source('treasury-par-yield-2026', 'official', 'us-treasury', 'U.S. Department of the Treasury',
    'Daily Treasury Par Yield Curve Rates 2026：10 年期 9/25 5.17%、9/29 5.26%、9/30 5.29%、10/1 5.24%',
    'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve&field_tdr_date_value=2026',
    '2026-10-01', fetchedAt, { ...receipt(rawHash('treasury-par-yield-2026.csv')), citation_label: '美國財政部' }),
  source('bea-pio-aug-2026', 'official', 'bea', 'U.S. Bureau of Economic Analysis',
    'Personal Income and Outlays, August 2026：PCE 物價月增 0.3%（7 月修正 0.1%）、核心 0.2%（7 月 0.1%）',
    'https://www.bea.gov/news/2026/personal-income-and-outlays-august-2026', '2026-09-30', fetchedAt,
    { ...receipt(rawHash('bea-pio-aug-2026.html')), citation_label: '美國經濟分析局' }),
  source('wichita-pce-aug-2026', 'secondary', null, 'Wichita Liberty', 'August 2026 PCE Inflation Report 轉述 BEA 數字',
    'https://www.wichitaliberty.org/economics/august-2026-pce-inflation-report/', '2026-09-30', fetchedAt,
    receipt(rawHash('wichita-pce-aug-2026.html'))),
  source('cna-insti-20261002', 'news', null, '中央社', '三大法人買超台股95.57億元（10/2）；指數連 2 日收盤新高',
    'https://www.cna.com.tw/news/afe/202610020167.aspx', '2026-10-02', fetchedAt, receipt(rawHash('cna-insti-20261002.html'))),
  source('ism-pmi-sep-2026', 'official', 'ism', 'Institute for Supply Management',
    'September 2026 Manufacturing PMI 54.5：新訂單 55.3（8 月 53.7）、物價 77.9（8 月 71.1）',
    'https://www.ismworld.org/supply-management-news-and-reports/reports/ism-pmi-reports/pmi/september/',
    '2026-10-01', fetchedAt, { ...receipt(rawHash('ism-pmi-sep-2026-ismworld.html')), citation_label: 'ISM' }),
  source('prnewswire-ism-sep-2026', 'secondary', null, 'PR Newswire', 'ISM 官方新聞稿：Manufacturing PMI at 54.5%; September 2026 ISM Manufacturing PMI Report',
    'https://www.prnewswire.com/news-releases/manufacturing-pmi-at-54-5-september-2026-ism-manufacturing-pmi-report-302894520.html',
    '2026-10-01', fetchedAt, receipt(rawHash('ism-pmi-sep-2026.html'))),
  source('fxstreet-ism-sep-2026', 'news', null, 'FXStreet', 'US ISM Manufacturing PMI fell to 54.5 in September',
    'https://www.fxstreet.com/news/us-ism-manufacturing-pmi-fell-to-545-in-september-202610011406', '2026-10-01', fetchedAt,
    receipt(rawHash('fxstreet-ism-sep-2026.html'))),
  // bls.gov 網頁對程式與瀏覽器自動化都回 403；改用白名單內的 BLS 官方 API（api.bls.gov）。
  // CES0000000001 非農就業人數：9 月 159,044 千、8 月 159,015 千、7 月 158,882 千、6 月 158,892 千 → +29k、+133k、−10k。
  source('bls-api-empsit-sep-2026', 'official', 'bls', 'U.S. Bureau of Labor Statistics',
    'BLS API CES0000000001／LNS14000000：9 月非農 +2.9 萬、失業率 4.2%（8 月 4.1%）；7 月 −1.0 萬、8 月 +13.3 萬',
    'https://api.bls.gov/publicAPI/v1/timeseries/data/', '2026-10-02', fetchedAt,
    { ...receipt(rawHash('bls-api-ces-lns-2026.json')), citation_label: '美國勞工統計局' }),
  source('cnbc-jobs-sep-2026', 'news', null, 'CNBC', 'Labor market faltered in September as jobs increased by just 29,000, unemployment rate rose to 4.2%',
    'https://www.cnbc.com/2026/10/02/jobs-report-september-2026.html', '2026-10-02', fetchedAt, receipt(rawHash('cnbc-jobs-sep-2026.html'))),
  source('twse-t187ap05-202608', 'official', 'twse', '臺灣證券交易所',
    '上市公司每月營收（資料年月 11508）：欣興 8 月 177.46 億／7 月 162.54 億、南電 53.53／54.40 億、景碩 48.10／45.49 億',
    'https://openapi.twse.com.tw/v1/opendata/t187ap05_L', '2026-10-02', fetchedAt, receipt(rawHash('twse-t187ap05-L.json'))),
  source('finmind-monthrevenue-abf', 'secondary', null, 'FinMind', '欣興、南電、景碩 2026 年 7、8 月營收（交叉核對證交所彙總表）',
    'https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockMonthRevenue', '2026-10-02', fetchedAt,
    receipt(rawHash('finmind-monthrevenue-abf-2026.json'))),
  source('fed-2pct-target', 'official', 'federal-reserve', 'Federal Reserve',
    'Why does the Federal Reserve aim for inflation of 2 percent over the longer run?（以 PCE 年增率衡量）',
    'https://www.federalreserve.gov/faqs/economy_14400.htm', null, fetchedAt,
    { ...receipt(rawHash('fed-2pct-target-faq.html')), citation_label: '聯準會' }),
  source('fed-fomc-calendar-2026', 'official', 'federal-reserve', 'Federal Reserve',
    '2026 FOMC Meetings：9 月 15–16 日會議；紀錄依慣例會後三週公布（推算美東 10/7、台北 10/8 凌晨）',
    'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm', null, fetchedAt,
    { ...receipt(rawHash('fed-fomc-calendar-2026.html')), citation_label: '聯準會' }),
  source('twse-fmtqik-20261001', 'official', 'twse', '臺灣證券交易所', '10/1 加權指數收 48,353.49 點，漲 413.36 點',
    'https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=20261001&response=json', '2026-10-01', cacheAt,
    receipt(rawHash('twse-fmtqik-20261001.json'))),
];

// 本人2026-10-09明確授權未發布卡補後續，保留原事件窗。窗外來源另落 followup-evidence.json，
// 不拿新公布值當原週結算依據；source-map 和更新查核另逐項驗原件。
const originalSources = [...sources];
const updateReceipts = JSON.parse(fs.readFileSync(path.join(dir, 'raw', 'update-source-receipts.json'), 'utf8'));
const updateSource = (id, kind, authority, publisher, title, name, published, urlOverride) => {
  const row = updateReceipts.find(r => r.path === 'raw/' + name);
  if (!row || !row.sha256 || row.http_status && row.http_status !== 200) throw new Error('缺有效來源收據：' + name);
  return source(id, kind, authority, publisher, title, urlOverride ?? row.url, published,
    new Date(row.retrieved_at).toISOString().replace(/\.\d{3}Z$/, 'Z'), receipt(rawHash(name)));
};
const updates = [
  ...[['3037','欣興','2026-10-08'], ['8046','南電','2026-10-03'], ['3189','景碩','2026-10-06']].map(([code,name,date]) =>
    updateSource('mops-revenue-'+code+'-202609', 'official', 'mops', '公開資訊觀測站',
      name+'民國115年09月合併營業收入，新台幣仟元', 'mops-revenue-'+code+'-11509-refresh.html', date)),
  ...[['3037','欣興','news-abf-unimicron-20261008.html','2026-10-08'],
      ['8046','南電','news-abf-nanya-20261003.html','2026-10-03'],
      ['3189','景碩','news-abf-kinsus-20261006.html','2026-10-06']].map(([code,name,file,date]) =>
    updateSource('news-revenue-'+code+'-202609', 'news', null, code === '8046' ? '自由時報（財富自由）' : 'MoneyDJ', name+'九月營收公布當日新聞',file,date)),
  ...['2026-10-05','2026-10-06','2026-10-07','2026-10-08'].map(date =>
    updateSource('twse-bfi82u-'+date.replaceAll('-','')+'-update', 'official', 'twse', '臺灣證券交易所',
      cardDateLabel(date)+'上市外陸資買賣超（不含外資自營商），金額非張數', 'twse_flow_'+date+'.json',date)),
  updateSource('twse-index-20261005-update','official','twse','臺灣證券交易所','2026-10-05(Mon)加權價格指數漲1236.30點','twse_index_2026-10-05.json','2026-10-05'),
  updateSource('tvbs-market-20261005','news',null,'TVBS','2026-10-05(Mon)台股漲1236點、外資買超約719億','news-taiwan-20261005.html','2026-10-05'),
  updateSource('fed-minutes-20260916-update','official','federal-reserve','Federal Reserve','九月會議紀錄：美東2026-10-07(Wed)公布，台北2026-10-08(Thu)凌晨','fed-minutes-20260916-refresh.html','2026-10-07'),
  updateSource('ap-fed-minutes-20261007','news',null,'Associated Press','多數官員認為年內再升息可能適當；這是九月會議討論','news-fed-ap-web-readback.json','2026-10-07'),
  updateSource('treasury-yield-20261005-update','official','us-treasury','U.S. Department of the Treasury','2026-10-02(Fri)至2026-10-08(Thu)十年期財政部日資料，最新5.22%','treasury-par-yield-2026-refresh.csv','2026-10-08'),
];
sources.push(...updates);
const webReadbackSource = (id,kind,authority,publisher,title,url,name,published) =>
  source(id,kind,authority,publisher,title,url,published,updateAt,receipt(rawHash(name)));
sources.push(
  webReadbackSource('bls-cpi-20261014-schedule','official','bls','U.S. Bureau of Labor Statistics','九月CPI預定2026-10-14(Wed)美東08:30公布；截至更新日未公布','https://www.bls.gov/schedule/2026/10_sched.htm','update-web-readback.json',null),
  webReadbackSource('market-news-cross-update','news',null,'自由時報／市場資料交叉','外資轉賣、十年期高檔及三條線收盤第二來源；逐項來源見source-map','https://ec.ltn.com.tw/amp/article/breakingnews/5598802','update-market-news-readback.json','2026-10-07'),
  ...['2026-10-02','2026-10-05','2026-10-06','2026-10-07','2026-10-08'].map(date =>
    updateSource('tpex-close-'+date.replaceAll('-','')+'-update','official','tpex','證券櫃檯買賣中心','雙鴻 '+cardDateLabel(date)+' 收盤行情','tpex-close-'+date+'.json',date)),
);
sources.push(webReadbackSource('news-yield-20261008-update','news',null,'Investopedia／Yahoo Finance','2026-10-08(Thu)十年期市場晚盤回落至約5.23%，與財政部日資料5.22%只核方向','https://finance.yahoo.com/markets/stocks/articles/markets-news-oct-8-2026-105400965.html','update-yield-news-readback.json','2026-10-08'));
const verified = JSON.parse(fs.readFileSync(path.join(dir,'raw','update-verified-facts.json'),'utf8'));
for (const date of ['2026-10-02','2026-10-05','2026-10-06','2026-10-07','2026-10-08']) {
  const row = verified.prices.find(r => r.date === date && r.code === '3037');
  sources.push(updateSource('twse-close-'+date.replaceAll('-','')+'-update','official','twse','臺灣證券交易所','載板與台達電 '+cardDateLabel(date)+' 收盤行情',path.basename(row.raw_path),date));
}
for (const code of ['3037','8046','3189','2308','3324']) {
  const row = JSON.parse(fs.readFileSync(path.join(dir,'raw','update-price-cross-receipts.json'),'utf8')).find(r=>r.path.includes(code));
  sources.push(source('finmind-price-'+code+'-update','secondary',null,'FinMind','2026-10-02(Fri) 至 2026-10-08(Thu) 逐日收盤交叉核對',row.url,'2026-10-08',new Date(row.retrieved_at).toISOString().replace(/\.\d{3}Z$/,'Z'),receipt(rawHash(path.basename(row.path)))));
}

const events = [
  {
    event_id: 'taiwan-reopen-20260929', event_type: 'single', market: 'taiwan', category: 'market_mechanics',
    local_date: '2026-09-29', local_date_end: '2026-09-30', time_precision: 'date_only', milestones: [],
    title: '連假後外資與載板',
    fact: '外資九月二十九日賣超六百多億，九月三十日起連三天買回；南電（8046）、欣興、景碩這週外資都買超。',
    entity_names: ['南電', '欣興', '景碩'], uncertainty: null,
    evidence_groups: [{ claim_id: 'taiwan-reopen-result', source_ids: ['twse-bfi82u-20260929-1002', 'twse-t86-abf-20260929-1002', 'twse-close-20261002', 'tpex-close-20261002', 'cna-insti-20260930', 'twse-t187ap05-202608', 'finmind-monthrevenue-abf'] }],
  },
  {
    event_id: 'us-pce-august-20260930', event_type: 'single', market: 'global', category: 'policy',
    local_date: '2026-09-30', time_precision: 'date_only', milestones: [],
    title: '美國八月 PCE 物價',
    fact: '八月 PCE 物價月增0.3%，七月修正後0.1%；核心月增0.2%，七月0.1%。十年期公債殖利率九月三十日收5.29%。',
    entity_names: ['PCE'], uncertainty: null,
    evidence_groups: [{ claim_id: 'us-pce-august-result', source_ids: ['bea-pio-aug-2026', 'wichita-pce-aug-2026', 'fed-2pct-target', 'treasury-par-yield-2026', 'twse-fmtqik-20261001', 'cna-insti-20261002'] }],
  },
  {
    event_id: 'us-ism-september-20261001', event_type: 'linked_cluster', market: 'global', category: 'policy',
    local_date: '2026-10-01', local_date_end: '2026-10-02', time_precision: 'date_only', milestones: [],
    title: '美國九月 ISM 與就業報告',
    fact: '九月 ISM 新訂單55.3、物價77.9，都高於八月；十月二日九月非農只增2.9萬人，失業率4.2%。',
    entity_names: ['ISM', '非農'], uncertainty: null,
    evidence_groups: [
      { claim_id: 'us-ism-september-result', source_ids: ['ism-pmi-sep-2026', 'prnewswire-ism-sep-2026', 'fxstreet-ism-sep-2026'] },
      { claim_id: 'us-jobs-september-result', source_ids: ['bls-api-empsit-sep-2026', 'cnbc-jobs-sep-2026', 'fed-fomc-calendar-2026'] },
    ],
  },
];
const feed = {
  schema_version: 'weekly-taiwan-watch-feed/v1', episode: 'EP60', series: '每週台股大小事', window: win,
  export: { producer: 'calendar-contract/v1', mode: 'retrospective_correction', exported_at: updateAt, coverage: 'configured' },
  sources: originalSources, candidates: events,
};
const feedRaw = serializeJson(feed);
const calendar = generateWeeklyTaiwanWatchCalendar(feed, feedRaw);
const calRaw = serializeJson(calendar);
const slot = (i, event_id, headline, watch, details, tone = 'light') => {
  const ev = events.find(e => e.event_id === event_id);
  const dateLabel = ev.local_date_end && ev.local_date_end !== ev.local_date
    ? cardDateLabel(ev.local_date) + ' 至 ' + cardDateLabel(ev.local_date_end)
    : cardDateLabel(ev.local_date);
  return {
    role: 'review-' + i, event_id, evidence_claim_ids: ev.evidence_groups.map(group => group.claim_id),
    section: 'review', box_label: '消息之後', date_label: dateLabel,
    tone, headline, watch, footer_note: i === 1 ? '後續股價：' + cardDateLabel('2026-10-02') + ' 至 ' + cardDateLabel('2026-10-08') : '更新至 ' + updatedLabel, details: details.map(([label, text]) => ({ label, text })),
  };
};
const editorial = {
  schema_version: 'weekly-taiwan-watch-editorial/v3', scope_id: 'weekly_event_review', episode: 'EP60', window: win,
  calendar_sha256: hash(calRaw),
  authored_from: 'EP58 預告與 EP60 原已錄判讀保留；2026-10-09 未發布卡後續更新，採 MOPS 重抓、TWSE／TPEx 年份日期驗證原件、FinMind 逐日交叉及公布當日新聞。來源 SHA 與截點見本卡 raw/ 與 source-map.md。',
  cover: {
    kicker: '載板營收與台股外資',
    headline: '南電營收過線，上市外資連賣',
    headline_subject: { event_id: 'taiwan-reopen-20260929', stock_name: '南電', stock_code: '8046', evidence_claim_ids: ['taiwan-reopen-result'] },
    question: '欣興、南電、景碩九月營收都守住；上市外資卻由大買轉連賣。三條線的股價，後來怎麼走？',
    scope: '更新至 ' + updatedLabel,
    date_range: cardDateLabel(win.start) + ' 至 ' + cardDateLabel(win.end),
    box_label: '這週的取捨', footer_left: '台灣事件 × 1',
    footer_right: '全球事件 × 2｜行情截至 ' + cardDateLabel('2026-10-08'),
  },
  slots: [
    slot(1, 'taiwan-reopen-20260929', '營收三家都過線，欣興卻跌回來',
      '欣興、南電、景碩九月營收都守住原檢查線；欣興後續股價卻退回十月二日收盤之下。',
      [['原週結果', '載板續漲；液冷雙鴻跌12.0%、電源台達電跌1.3%，三條線各走各的。'],
       ['九月營收', '欣興186.51億／南電55.86億／景碩51.81億，全部過線。'],
       ['後續收盤（元）', ['3037','8046','3189','3324','2308'].map(code=> { const rows=verified.prices.filter(p=>p.code===code); return rows[0].name+rows.find(p=>p.date==='2026-10-02').close_ntd+'→'+rows.find(p=>p.date==='2026-10-08').close_ntd; }).join('／')+'。'],
       ['目前判斷', '營收過線，股價沒有一起續漲；先看第三季獲利。']]),
    slot(2, 'us-pce-august-20260930', '八月物價又加速，月增0.3%',
      '八月整體與核心物價都比七月快；高利率壓力仍在。',
      [['原週年增', '整體3.4%、核心3.0%，仍高於聯準會2%目標。'],
       ['原週台股反應', '十年期收5.29%；隔天加權仍漲413點創新高。'],
       ['目前判斷', '高利率壓力仍在；三條產業線各看營收與獲利。'],
       ['下一個檢查點', cardDateLabel('2026-10-14') + ' 九月CPI，公布後看物價是否再加速。']]),
    slot(3, 'us-ism-september-20261001', '台股先漲千點，外資接著連賣',
      '十月五日台股先大漲，外資隨後連賣三天；三條產業線仍各看營收與獲利。',
      [['原週消息', 'ISM訂單與賣價變熱，非農只增2.9萬人；物價熱、就業冷。'],
       ['台股後續', '十月五日漲1236點、上市外資買719億；接著連賣三天。'],
       ['會議紀錄', '聯準會九月紀錄：多數官員認為年內再升息可能適當。'],
       ['目前判斷', '十年期十月八日5.22%；新錢審慎，先看九月CPI。']], 'dark'),
  ],
  review: { status: 'pending', reviewers: [], approved_at: null },
};
const followup = { schema_version: 'ep60-unpublished-followup/v1', original_window: win, as_of: '2026-10-09', market_as_of: '2026-10-08', authorized_by: '本人2026-10-09任務brief：只補後續、不改原事件窗及已錄事實', original_source_count: originalSources.length, sources: sources.slice(originalSources.length), verified_facts_path: 'raw/update-verified-facts.json', verified_facts_sha256: rawHash('update-verified-facts.json'), source_map: 'source-map.md', interpretation_boundary: '來源日期保留；新增證據只支持明標截點的後續，不改原週machine fact或評分' };
const followupIds = followup.sources.map(row => row.source_id);
followup.card_bindings = [
  { role:'cover', headline:editorial.cover.headline, source_ids:followupIds.filter(id => /^(mops-|news-revenue-|twse-bfi82u-|tvbs-|market-news-)/u.test(id)) },
  ...editorial.slots.map((item,index) => ({
    role:item.role, headline:item.headline,
    source_ids:followupIds.filter(id => index === 0
      ? /^(mops-|news-revenue-|twse-close-|tpex-close-|finmind-price-)/u.test(id)
      : index === 1
        ? /^(fed-|ap-fed-|bls-cpi-|treasury-|news-yield-)/u.test(id)
        : /^(fed-|ap-fed-|twse-bfi82u-|twse-index-|tvbs-|market-news-|treasury-|bls-cpi-|news-yield-)/u.test(id)),
    public_source_labels:index === 0
      ? ['官方：MOPS／證交所／櫃買中心','交叉：中央社／MoneyDJ／自由時報／FinMind']
      : index === 1
        ? ['官方：BEA／Fed／BLS／財政部／證交所','交叉：Wichita Liberty／中央社／AP']
        : ['官方：ISM／BLS／Fed／財政部／證交所','交叉：PR Newswire／FXStreet／CNBC／AP／TVBS'],
  })),
];
for (const row of followup.sources) {
  if (!fs.readdirSync(path.join(dir,'raw')).some(name => fs.statSync(path.join(dir,'raw',name)).isFile() && rawHash(name) === row.raw_sha256)) throw new Error('更新原件SHA無匹配：'+row.source_id);
}
for (const [name, data] of [['calendar-feed.json', feed], ['calendar.json', calendar], ['editorial.json', editorial], ['followup-evidence.json', followup]]) {
  fs.writeFileSync(path.join(dir, name), serializeJson(data));
}
console.log('EP60 weekly_event_review inputs generated; review pending.');
