// EP56 weekly_taiwan_watch inputs. Sources reused from ep56/event-forward-register.json
// (already vetted by check-friday-events.mjs); no live refetch here.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { generateWeeklyTaiwanWatchCalendar, serializeJson } from '../../tools/lib/weekly-taiwan-watch.mjs';
import { cardDateLabel } from '../../tools/lib/episode-artifacts.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const win = { start: '2026-09-21', end: '2026-09-25', timezone: 'Asia/Taipei' };
const RETRIEVED_AT = '2026-09-18T17:50:00+08:00';

const sources = [
  {
    source_id: 'mops-yageo-hk-20260921', kind: 'official', authority_id: 'mops',
    publisher: '公開資訊觀測站', citation_label: '公開資訊觀測站（國巨）',
    title: 'MOPS 法人說明會一覽表：國巨 115/09/21 14:00 香港港島香格里拉酒店受邀參加 Bank of America 2026 Asia Pacific Conference',
    url: 'https://mopsov.twse.com.tw/mops/web/ajax_t100sb02_1',
    published_or_updated_at: null, retrieved_at: RETRIEVED_AT,
  },
  {
    source_id: 'moneydj-yageo-hk-20260921', kind: 'news', authority_id: null,
    publisher: 'MoneyDJ理財網', citation_label: 'MoneyDJ（國巨）',
    title: 'MoneyDJ｜國巨* 本公司受邀參加由 Bank of America 舉辦之 2026 Asia Pacific Conference',
    url: 'https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=1fa1c7c2-e1c8-4bca-8e6c-4a9436ba9afc',
    published_or_updated_at: '2026-09-16', retrieved_at: RETRIEVED_AT,
  },
  {
    source_id: 'mops-avc-hk-20260922', kind: 'official', authority_id: 'mops',
    publisher: '公開資訊觀測站', citation_label: '公開資訊觀測站（奇鋐）',
    title: 'MOPS 法人說明會一覽表：奇鋐 115/09/22 至 115/09/24 08:00 香港，受邀參加 BofA Securities 2026 Asia Pacific Conference 與 CLSA 33rd Investors Forum 2026',
    url: 'https://mopsov.twse.com.tw/mops/web/ajax_t100sb02_1',
    published_or_updated_at: null, retrieved_at: RETRIEVED_AT,
  },
  {
    source_id: 'moneydj-avc-hk-20260922', kind: 'news', authority_id: null,
    publisher: 'MoneyDJ理財網', citation_label: 'MoneyDJ（奇鋐）',
    title: 'MoneyDJ｜奇鋐 9/22~24 參加 BofA Securities 舉辦之海外法說會',
    url: 'https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=df18fcf9-78cc-4ea6-b671-12466c839d62',
    published_or_updated_at: '2026-09-01', retrieved_at: RETRIEVED_AT,
  },
  {
    source_id: 'mops-auras-hk-20260923', kind: 'official', authority_id: 'mops',
    publisher: '公開資訊觀測站', citation_label: '公開資訊觀測站（雙鴻）',
    title: 'MOPS 法人說明會一覽表：雙鴻 115/09/23 09:00 Island Shangri-La Hong Kong 受邀參加 2026 BofA Asia Pacific Conference',
    url: 'https://mopsov.twse.com.tw/mops/web/ajax_t100sb02_1',
    published_or_updated_at: null, retrieved_at: RETRIEVED_AT,
  },
  {
    source_id: 'moneydj-auras-hk-20260923', kind: 'news', authority_id: null,
    publisher: 'MoneyDJ理財網', citation_label: 'MoneyDJ（雙鴻）',
    title: 'MoneyDJ｜雙鴻 本公司受邀參加 2026 BofA Asia Pacific Conference',
    url: 'https://www.moneydj.com/kmdj/news/newsviewer.aspx?a=53c4942c-7df6-47e6-b7b2-320b7ca728e1',
    published_or_updated_at: '2026-09-15', retrieved_at: RETRIEVED_AT,
  },
];

const events = [
  {
    event_id: 'yageo-hk-conference', event_type: 'single', market: 'taiwan', category: 'corporate_action',
    local_date: '2026-09-21', time_precision: 'exact',
    milestones: [{ label: '美銀亞太投資論壇', starts_at: '2026-09-21T14:00:00+08:00' }],
    title: '國巨香港法說登場', fact: '國巨（2327）' + cardDateLabel('2026-09-21') + ' 14:00於香港受邀參加美銀2026亞太投資論壇。',
    entity_names: ['國巨'], uncertainty: null,
    evidence_groups: [{ claim_id: 'yageo-hk-conference-date', source_ids: ['mops-yageo-hk-20260921', 'moneydj-yageo-hk-20260921'] }],
  },
  {
    event_id: 'avc-hk-conference', event_type: 'single', market: 'taiwan', category: 'corporate_action',
    local_date: '2026-09-22', local_date_end: '2026-09-24', time_precision: 'exact',
    milestones: [{ label: '香港法說起始', starts_at: '2026-09-22T08:00:00+08:00' }],
    title: '奇鋐香港連場法說', fact: '奇鋐（3017）' + cardDateLabel('2026-09-22') + ' 起在香港連續參加美銀與里昂兩場亞太投資論壇。',
    entity_names: ['奇鋐'], uncertainty: null,
    evidence_groups: [{ claim_id: 'avc-hk-conference-date', source_ids: ['mops-avc-hk-20260922', 'moneydj-avc-hk-20260922'] }],
  },
  {
    event_id: 'auras-hk-conference', event_type: 'single', market: 'taiwan', category: 'corporate_action',
    local_date: '2026-09-23', time_precision: 'exact',
    milestones: [{ label: '美銀亞太投資論壇', starts_at: '2026-09-23T09:00:00+08:00' }],
    title: '雙鴻香港法說登場', fact: '雙鴻（3324）' + cardDateLabel('2026-09-23') + ' 09:00於香港受邀參加2026美銀亞太投資論壇。',
    entity_names: ['雙鴻'], uncertainty: null,
    evidence_groups: [{ claim_id: 'auras-hk-conference-date', source_ids: ['mops-auras-hk-20260923', 'moneydj-auras-hk-20260923'] }],
  },
];

const feed = {
  schema_version: 'weekly-taiwan-watch-feed/v1', episode: 'EP56', series: '每週台股大小事',
  window: win,
  export: { producer: 'calendar-contract/v1', mode: 'machine_generated', exported_at: RETRIEVED_AT, coverage: 'configured' },
  sources, candidates: events,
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
    role: 'preview-' + i, event_id, evidence_claim_ids: [ev.evidence_groups[0].claim_id],
    section: 'preview', box_label: '重點看什麼', date_label: dateLabel,
    tone, headline, watch, details: details.map(([label, text]) => ({ label, text })),
  };
};

const editorial = {
  schema_version: 'weekly-taiwan-watch-editorial/v3', scope_id: 'weekly_taiwan_watch', episode: 'EP56', window: win,
  calendar_sha256: hash(calRaw),
  authored_from: 'EP56事件裁決；沿用event-forward-register.json已驗證來源，週五收盤後封存，不改已錄腳本。',
  cover: {
    kicker: '國巨、奇鋐、雙鴻', headline: '每週台股大小事',
    question: '被動元件與散熱模組三家公司本週接連在香港對法人說明，第三季展望能不能延續上季的成長理由？',
    scope: '三場海外法說接力登場',
    date_range: cardDateLabel(win.start) + ' 至 ' + cardDateLabel(win.end),
    box_label: '本週法說重點', footer_left: '台灣事件 × 3',
    footer_right: '全球事件 × 0｜資料截至 ' + cardDateLabel('2026-09-18'),
  },
  slots: [
    slot(1, 'yageo-hk-conference', '國巨第三季，要聽報價還是 AI？',
      '第二季毛利改善的理由是報價調整與AI產品組合，這場要聽第三季這兩項是否延續。',
      [['上季理由', '毛利改善來自報價調整與AI產品組合擴大。'], ['觀察重點', '積層陶瓷電容一成九、運算與企業系統約兩成七；第三季能再提高嗎？'], ['下修條件', '公司若講第三季報價回落或運算與企業系統占比下滑即降級。']]),
    slot(2, 'avc-hk-conference', '奇鋐連兩場，毛利率是關鍵字',
      '這兩場論壇要追的是伺服器產品組合能否延續，決定第三季毛利率方向。',
      [['對照基準', '第二季毛利率三成二五七，本場看是否延續。'], ['撤回條件', '毛利率下探三成以下，或伺服器占比明確下修即撤回。'], ['沉默處理', '公司未新增展望時，維持原判斷不降級。']]),
    slot(3, 'auras-hk-conference', '雙鴻同場競爭，用來對照奇鋐',
      '雙鴻與奇鋐同屬散熱模組，本週股價表現已經分岔，這場法說用來檢驗分岔是否有公司特有的理由。',
      [['本週分岔', '雙鴻與奇鋐本週漲幅出現六個百分點以上落差。'], ['整層假設', '若差距收斂，代表這波是整層一起被買。'], ['個股假設', '若雙鴻轉弱、奇鋐守住，才多一分公司特有理由。']], 'dark'),
  ],
  review: { status: 'pending', reviewers: [], approved_at: null },
};

for (const [name, data] of [['calendar-feed.json', feed], ['calendar.json', calendar], ['editorial.json', editorial]]) {
  fs.writeFileSync(path.join(dir, name), serializeJson(data));
}
console.log('EP56 weekly_taiwan_watch inputs generated; review pending.');
