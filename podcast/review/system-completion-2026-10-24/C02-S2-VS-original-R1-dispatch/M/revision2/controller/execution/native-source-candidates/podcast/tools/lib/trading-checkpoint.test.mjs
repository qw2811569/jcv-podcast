import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  CHECKPOINT_RULE, checkpointDateLabel, loadCheckpointCalendar, nextCheckpointTradingDay,
  normalizeCheckpointDocument, inspectCheckpointDocument, parseCalendarSourceTransport,
} from './trading-checkpoint.mjs'
import { parseResearchMainlineTradingCalendar } from './research-mainline-strategy.mjs'

const OFFICIAL = fs.readFileSync(path.join(import.meta.dirname, '../fixtures/research-mainline/twse-holiday-schedule-2026.json'))
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

test('C02-S2-M transport is all-or-none and closed before authority lookup', () => {
  assert.equal(parseCalendarSourceTransport(['--episode', 'ep66']), null)
  assert.throws(() => parseCalendarSourceTransport(['--podcast-root', '/tmp']), /完整提供四個欄位/u)
  assert.throws(() => parseCalendarSourceTransport([
    '--podcast-root', '/tmp', '--calendar-source-episode', 'ep66', '--selection-date', '2026-10-23',
    '--calendar-source-json', '{"profile":"x","binding_ref":{},"view_generation":"x","extra":true}',
  ]), /closed K descriptor/u)
  const transport = parseCalendarSourceTransport([
    '--podcast-root', '/tmp', '--calendar-source-episode', 'ep66', '--selection-date', '2026-10-23',
    '--calendar-source-json', '{"profile":"x","binding_ref":{"path":"x","bytes":1,"sha256":"x"},"view_generation":"x"}',
  ])
  assert.deepEqual(Object.keys(transport.descriptor).sort(), ['binding_ref', 'profile', 'view_generation'])
  assert.equal(transport.episode, 'ep66')
  assert.throws(() => parseCalendarSourceTransport([
    '--podcast-root', '/tmp', '--calendar-source-episode', 'ep66', '--selection-date', '2026-10-23',
    '--calendar-source-json', '{"profile":"x","profile":"y","binding_ref":{"path":"x","bytes":1,"sha256":"x"},"view_generation":"x"}',
  ]), error => error.code === 'CONTEXT_INVALID' && error.critical === true && /duplicate key/u.test(error.message))
})
function fixture(t, airDate = '2026-10-23') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'checkpoint-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const write = (relative, value) => {
    const file = path.join(root, relative)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, Buffer.isBuffer(value) || typeof value === 'string' ? value : JSON.stringify(value))
  }
  const context = { podcastDir: root, episodeArg: 'ep66', airDate }
  const relative = `ep66/research-mainline-trading-calendar-${airDate}.json`
  write(relative, OFFICIAL)
  const load = () => loadCheckpointCalendar(context)
  const pin = () => {
    const { ref } = load()
    const brief = { guardrails: { source_policy: [CHECKPOINT_RULE, `checkpoint CALENDAR 原件：${JSON.stringify(ref)}；原件`] }, required_inputs: [{ role: 'checkpoint_trading_calendar', path: ref.path, sha256: ref.sha256 }] }
    write('ep66/cowork/brief.research.json', brief)
    return brief
  }
  return { root, write, relative, context, load, pin,
    audience: text => normalizeCheckpointDocument(Buffer.from(JSON.stringify({ next_public_checkpoint: text })), { ...context, kind: 'audience' }),
    events: (text, checkpoint = '2026-10-26', date = '2026-10-26') => normalizeCheckpointDocument(Buffer.from(JSON.stringify({ schema_version: 'friday-event-forward/v1', events: [{ date, checkpoint, stance: text }] })), { ...context, kind: 'events' }),
  }
}

test('TWSE 原件 2026-10-26(Mon) → 2026-10-27(Tue)，逐列以 Date 核對完整年星期', t => {
  const f = fixture(t)
  const { calendar } = f.load()
  assert.equal(calendar.sha256, sha(OFFICIAL))
  for (const row of JSON.parse(OFFICIAL)) {
    const iso = `${Number(row.Date.slice(0, 3)) + 1911}-${row.Date.slice(3, 5)}-${row.Date.slice(5, 7)}`
    assert.match(checkpointDateLabel(iso), /^2026-\d{2}-\d{2}\((?:Sun|Mon|Tue|Wed|Thu|Fri|Sat)\)$/u)
    assert.equal('日一二三四五六'[new Date(`${iso}T00:00:00Z`).getUTCDay()], row.Weekday)
  }
  assert.equal(nextCheckpointTradingDay(calendar, '2026-10-26'), '2026-10-27')
  assert.equal(nextCheckpointTradingDay(calendar, '2026-10-27'), '2026-10-27')
  assert.throws(() => nextCheckpointTradingDay(calendar, '2027-01-01'), /只涵蓋/u)
  assert.throws(() => nextCheckpointTradingDay({}, '2026-10-26'), /原始 bytes/u)
})

for (const raw of ['[]', '{}', '{invalid', JSON.stringify([{ Name: '未知', Date: '1151026', Weekday: '一', Description: '' }])]) {
  test(`calendar 缺失／invalid failclosed ${raw}`, t => {
    const f = fixture(t)
    f.write(f.relative, raw)
    assert.throws(f.load)
  })
}

test('calendar 缺檔、缺年、symlink failclosed', t => {
  const f = fixture(t)
  fs.unlinkSync(path.join(f.root, f.relative))
  assert.throws(f.load, /缺 TWSE/u)
  f.write(f.relative, OFFICIAL.toString().replaceAll('115', '114'))
  assert.throws(f.load)
  fs.unlinkSync(path.join(f.root, f.relative))
  f.write('calendar.json', OFFICIAL)
  fs.symlinkSync(path.join(f.root, 'calendar.json'), path.join(f.root, f.relative))
  assert.throws(f.load, /symlink/u)
})

test('已 pin 原件 path／SHA 不隨晚到同集檔換綁，來源漂移即 BLOCK', t => {
  const f = fixture(t, '2026-10-21')
  fs.unlinkSync(path.join(f.root, f.relative))
  f.write('episode-registry.json', { episodes: { ep64: { slot_type: 'fri', air_date: '2026-10-16', status: 'published' } } })
  const prior = 'ep64/research-mainline-trading-calendar-2026-10-16.json'
  f.write(prior, OFFICIAL)
  const brief = f.pin()
  assert.equal(f.load().ref.path, prior)
  f.write(f.relative, Buffer.from(`${OFFICIAL}\n`))
  assert.equal(f.load().ref.path, prior)
  f.write(prior, Buffer.from(`${OFFICIAL}\n`))
  assert.throws(f.load, /SHA drift/u)
  f.write(prior, OFFICIAL)
  brief.guardrails.source_policy[1] = brief.guardrails.source_policy[1].replace('https://openapi.twse.com.tw', 'https://example.com')
  f.write('ep66/cowork/brief.research.json', brief)
  assert.throws(f.load, /ref invalid/u)
})

test('pin 缺來源、receipt SHA、年份或重複都拒絕，不退回 discovery', t => {
  const f = fixture(t)
  const brief = f.pin()
  fs.unlinkSync(path.join(f.root, f.relative))
  assert.throws(f.load, /原件缺失/u)
  f.write(f.relative, OFFICIAL)
  const missingInput = structuredClone(brief)
  missingInput.required_inputs = []
  f.write('ep66/cowork/brief.research.json', missingInput)
  assert.throws(f.load, /required_inputs/u)
  const missingPin = structuredClone(brief)
  missingPin.guardrails.source_policy.pop()
  f.write('ep66/cowork/brief.research.json', missingPin)
  assert.throws(f.load, /缺 CALENDAR pin/u)
  const duplicate = structuredClone(brief)
  duplicate.guardrails.source_policy.push(duplicate.guardrails.source_policy[1])
  f.write('ep66/cowork/brief.research.json', duplicate)
  assert.throws(f.load, /不得重複/u)
})

test('Wednesday 最近同年度 Friday 缺件不可跳回更舊或跨年', t => {
  const f = fixture(t, '2026-10-21')
  fs.unlinkSync(path.join(f.root, f.relative))
  f.write('episode-registry.json', { episodes: {
    ep60: { slot_type: 'fri', air_date: '2025-12-26' }, ep62: { slot_type: 'fri', air_date: '2026-10-09' }, ep64: { slot_type: 'fri', air_date: '2026-10-16' },
  } })
  f.write('ep62/research-mainline-trading-calendar-2026-10-09.json', OFFICIAL)
  assert.throws(f.load, /缺 TWSE/u)
})

for (const text of ['PMI於2026-10-26(Mon)公布', '2026-10-26(Mon) 選舉舉行', '2026-10-24(Sat) 公告', '2026-10-26(Mon) 休市補假']) {
  test(`純公告日保留原日 ${text}`, t => {
    const f = fixture(t)
    const result = f.audience(text)
    assert.equal(result.document.next_public_checkpoint, text)
    assert.ok(result.bytes.equals(Buffer.from(JSON.stringify({ next_public_checkpoint: text }))))
  })
}

test('event.date 保留公布日，checkpoint 明確另寫開市日，canonical 重算 provenance', t => {
  const f = fixture(t)
  const result = f.events('2026-10-26(Mon) PMI公布；2026-10-27(Tue) 收盤觀察台股股價。', '2026-10-27')
  assert.equal(result.document.events[0].date, '2026-10-26')
  assert.equal(result.document.events[0].checkpoint, '2026-10-27')
  assert.deepEqual(inspectCheckpointDocument(result.document, f.context), [])
  result.document.events[0].checkpoint = '2026-10-26'
  assert.match(inspectCheckpointDocument(result.document, f.context).join(), /provenance drift/u)
})

for (const text of [
  '2026-10-26(週一) 收盤觀察股價', '2026-10-26 (Mon) 收盤觀察股價', '2026-10-26(Monday) 收盤觀察股價',
  '週一收盤觀察股價', '26日收盤觀察股價', '10-26收盤觀察股價', '２０２６－１０－２６收盤觀察股價',
  '2026-10-23(Fri) 公布；兩週後收盤觀察股價', '2026-10-23(Fri) 公布；隔週一觀察股價',
  '2026-10-23(Fri) 公布；過兩天觀察股價', '2026-10-23(Fri) 公布；週末後觀察股價',
  '2026-10-23(Fri) 公布；10.26觀察股價', '2026-10-23(Fri) 公布；10月底觀察股價',
  '2027-01-01(Fri) 台股收盤觀察', '2026-02-30(Mon) 公布', '2026-10-26(Tue) 公布',
  '2026-10-26(Mon) 美股收盤觀察股價',
  'PMI於2026-10-26(Mon)公布，收盤觀察台股股價',
]) {
  test(`非標準、混寫、相對或未知年 failclosed ${text}`, t => assert.throws(() => fixture(t).audience(text)))
}

for (const text of [
  '2026-11-10(Tue) 前公布的十月營收',
  '2026-10-27(Tue) 台股收盤比較九月營收與七、八月平均及十一月拉貨',
  '2026-10-27(Tue) 台股收盤觀察20日均線、庫存週轉周期與10-20%成長區間',
  '2026-10-27(Tue) 台股觀察法說後外資買賣超是否轉正',
]) {
  test(`期間及指標不誤當缺年份日期 ${text}`, t => assert.equal(fixture(t).audience(text).document.next_public_checkpoint, text))
}

test('事件 checkpoint 沒有對應日期動作不從另一公布日推斷', t => {
  const f = fixture(t)
  assert.throws(() => f.events('2026-10-23(Fri) 公布', '2026-10-26'), /必須明寫 checkpoint/u)
  assert.throws(() => f.events('2026-10-26(Mon) 公布；收盤觀察股價'), /分句/u)
})

test('legacy brief 不帶 policy 原始 bytes 保留，不追改已消費歷史', t => {
  const f = fixture(t)
  f.write('ep66/cowork/brief.research.json', { guardrails: { source_policy: [] } })
  const bytes = Buffer.from('{"next_public_checkpoint":"下週一"}')
  fs.unlinkSync(path.join(f.root, f.relative))
  const legacy = normalizeCheckpointDocument(bytes, { ...f.context, kind: 'audience' })
  assert.ok(legacy.bytes.equals(bytes))
  assert.equal(legacy.provenance, null)
})


for (const relative of ['下個月', '隔月', '明年', '月底', '月初', '兩個禮拜後', '明晚']) {
  test(`bug45 RED3：同句相對時間也必須拒絕 ${relative}`, t => {
    const f = fixture(t)
    assert.throws(() => f.audience(`2026-10-27(Tue) 收盤觀察台股股價，${relative}再觀察股價`), /checkpoint/u)
  })
}

for (const text of [
  '2026-10-27(Tue) 台股收盤觀察EPS1.5元與毛利率10.2%',
  '2026-10-27(Tue) 台股收盤觀察成交額10.26億元與本益比12.5倍',
]) {
  test(`bug45 RED4：小數金額與百分比不能當省年日期 ${text}`, t => {
    assert.equal(fixture(t).audience(text).document.next_public_checkpoint, text)
  })
}


for (const market of ['恒生指數', 'NASDAQ', '新加坡海峽指數', '']) {
  for (const date of ['2026-10-26', '2026-10-27']) {
    test(`pre-review：未有台股市場契約不得放行或提供 TWSE 候選 ${market || '市場不明'} ${checkpointDateLabel(date)}`, t => {
      const f = fixture(t)
      const text = `${checkpointDateLabel(date)} ${market}收盤觀察`
      for (const run of [() => f.audience(text), () => f.events(text, date)]) {
        assert.throws(run, error => {
          assert.equal(error.checkpoint_normalization, undefined, '非台股不能取得 TWSE 順延提案')
          assert.match(error.message, /台股|TWSE/u)
          return true
        })
      }
    })
  }
}

for (const schema of ['friday-event-forward/v1', 'friday-event-review/v3']) {
  for (const text of ['台股半個月後收盤觀察', '台股隔週收盤驗證', '台股收盤觀察']) {
    test(`pre-review：每句自帶完整日期，不借獨立 checkpoint ${schema} ${text}`, t => {
      const f = fixture(t)
      const key = schema === 'friday-event-review/v3' ? 'updated_view' : 'stance'
      const run = action => normalizeCheckpointDocument(Buffer.from(JSON.stringify({ schema_version: schema,
        events: [{ date: '2026-10-26', checkpoint: '2026-10-27', [key]: action }],
      })), { ...f.context, kind: 'events' })
      assert.throws(() => run(text), /完整日期|日期缺年份/u)
      assert.equal(run('2026-10-27(Tue) 台股收盤觀察').document.events[0].checkpoint, '2026-10-27')
      assert.throws(() => run('2026-10-28(Wed) 台股收盤觀察'), /必須明寫 checkpoint/u)
    })
  }
}

for (const relative of ['次一個交易日', '下一個交易日', '半個月後', '隔週']) {
  test(`pre-review：完整日期同句明確相對動作仍 BLOCK ${relative}`, t => {
    const f = fixture(t)
    const text = `2026-10-27(Tue) 台股收盤後，${relative}再驗證`
    assert.throws(() => f.audience(text), /checkpoint/u)
    assert.throws(() => f.events(text, '2026-10-27'), /checkpoint/u)
  })
}

for (const market of ['台股', 'TWSE']) {
  test(`pre-review：明確 ${market} 休市回候選、開市保留 exact bytes`, t => {
    const f = fixture(t)
    assert.throws(() => f.audience(`2026-10-26(Mon) ${market}收盤觀察`), error => {
      assert.equal(error.checkpoint_normalization.candidates[0].if_trading_observation, '2026-10-27')
      return true
    })
    const text = `2026-10-27(Tue) ${market}收盤觀察20日均線及法說後外資買賣超`
    assert.equal(f.audience(text).document.next_public_checkpoint, text)
  })
}

for (const text of ['2026-10-24(Sat) 美國PMI公布', '2026-10-25(Sun) Fed演說', '2026-10-26(Mon) NASDAQ公告']) {
  test(`pre-review：純 calendar 含外國來源與週末仍保留原日 ${text}`, t => {
    const f = fixture(t)
    assert.equal(f.audience(text).document.next_public_checkpoint, text)
    const date = text.slice(0, 10)
    const result = f.events(text, date, date)
    assert.equal(result.document.events[0].date, date)
    assert.equal(result.document.events[0].checkpoint, date)
  })
}

// bug45 R2：R1 真漏放轉成 persistent regression。
const r2Relative = ["下個交易日", "隔一個交易日", "補假後首個交易日", "該週最後一個TWSE交易日", "等三天", "第三天", "72小時後", "三個工作天後", "次週", "一週內", "連假後", "周末後", "隔三天"]
const r2Cross = ["台股與NASDAQ收盤比較", "台股與恒生指數收盤對照", "台股及SENSEX收盤比較", "台股和未知指數收盤比較", "台股/未命名市場收盤對照", "台股、DAX收盤比較", "台股對陌生市場收盤比較", "未知指數相對台股收盤強弱"]

for (const relative of r2Relative) {
  test(`R2 相對時間單位／序數不借句首日 ${relative}`, t => {
    const f = fixture(t)
    const text = `2026-10-23(Fri) 台股收盤後，${relative}再驗證外資是否回補`
    assert.throws(() => f.audience(text))
    assert.throws(() => f.events(text, '2026-10-23'))
  })
}
for (const action of r2Cross) for (const date of ['2026-10-26', '2026-10-27']) {
  test(`R2 混合市場無 TWSE 提案 ${date} ${action}`, t => {
    const f = fixture(t)
    const text = `${checkpointDateLabel(date)} ${action}`
    for (const run of [() => f.audience(text), () => f.events(text, date)]) assert.throws(run, e => {
      assert.equal(e.checkpoint_normalization, undefined)
      return true
    })
  })
}
for (const separator of ['，', ',', '；', ';', '。', '！', '？', '\n', '：']) {
  test(`R2 另動作不得借同句首日 ${JSON.stringify(separator)}`, t => {
    assert.throws(() => fixture(t).audience(`2026-10-27(Tue) 台股收盤${separator}再驗證台股外資`))
  })
}
test('R2 calendar 舊年/未來年只驗有效日期與星期，交易未知年仍拒絕', t => {
  const f = fixture(t)
  for (const text of ['2025-12-29(Mon) 美國PMI公布', '2027-01-01(Fri) NASDAQ公告']) {
    assert.equal(f.audience(text).document.next_public_checkpoint, text)
  }
  for (const text of ['2025-12-29(Tue) PMI公布', '2025-02-30(Sun) 公布', '2025-12-29(Mon) 台股收盤觀察', '2027-01-01(Fri) 台股收盤觀察']) assert.throws(() => f.audience(text))
})

for (const action of ['台股收盤後半個月內再驗證', '台股收盤後三十六時再驗證', '台股比較陌生標的收盤', '台股收盤、再驗證台股外資', '台股收盤／再驗證台股外資']) {
  test(`R2 維度與動作契約非短語清單 ${action}`, t => {
    const f = fixture(t), text = `2026-10-27(Tue) ${action}`
    assert.throws(() => f.audience(text))
    assert.throws(() => f.events(text, '2026-10-27'))
  })
}
for (const text of [
  '2026-10-27(Tue) 台股收盤比較EPS1.5元與毛利率10.2%',
  '2026-10-27(Tue) 台股收盤比較20日均線與本益比12.5倍',
  '2026-10-24(Sat) 日本PMI公布',
  '2026-10-27(Tue) 台股收盤觀察；2026-10-28(Wed) 台股收盤再驗證',
]) test(`R2 財務量測與明確分句保留 exact bytes ${text}`, t => {
  assert.equal(fixture(t).audience(text).document.next_public_checkpoint, text)
})
test('R2 混合分句整體無 TWSE 候選，拆成純台股可重交', t => {
  const f = fixture(t)
  assert.throws(() => f.audience('2026-10-26(Mon) 台股收盤觀察；2026-10-27(Tue) 陌生市場收盤比較'), e => {
    assert.equal(e.checkpoint_normalization, undefined)
    return true
  })
  assert.equal(f.audience('2026-10-27(Tue) 台股收盤觀察').document.next_public_checkpoint, '2026-10-27(Tue) 台股收盤觀察')
})

for (const text of ['2026-10-27(Tue) 台股收盤對帳', '2026-10-27(Tue) TWSE收盤對帳']) {
  test(`integration 對帳是單一市場動作 ${text}`, t => {
    const f = fixture(t)
    assert.equal(f.audience(text).document.next_public_checkpoint, text)
    assert.equal(f.events(text, '2026-10-27').document.events[0].stance, text)
  })
}
for (const text of ['2026-10-26(Mon) 台股與NASDAQ收盤對帳', '2026-10-27(Tue) 台股與陌生指數收盤對帳']) {
  test(`integration 對帳不能掩蓋未知比較對象 ${text}`, t => {
    const f = fixture(t)
    assert.throws(() => f.audience(text), error => {
      assert.equal(error.checkpoint_normalization, undefined)
      return true
    })
  })
}

// R3：R2 原件反例與有限台股契約正例，先 RED 再修。
const r3Rejected = [
  "2026-10-26(Mon) 台股收盤是否追隨那斯達克",
  "2026-10-27(Tue) 台股收盤是否追隨那斯達克",
  "2026-10-26(Mon) 台股收盤看恒生是否同步",
  "2026-10-27(Tue) 台股收盤看恒生是否同步",
  "2026-10-26(Mon) 觀察台股是否隨費半反彈",
  "2026-10-27(Tue) 觀察台股是否隨費半反彈",
  "2026-10-26(Mon) 台股收盤是否受費半拖累",
  "2026-10-27(Tue) 台股收盤是否受費半拖累",
  "2026-10-26(Mon) 觀察台股收盤後恒生期貨走勢",
  "2026-10-27(Tue) 觀察台股收盤後恒生期貨走勢",
  "2026-10-26(Mon) 台股收盤後觀察日經是否同步回檔",
  "2026-10-27(Tue) 台股收盤後觀察日經是否同步回檔",
  "2026-10-26(Mon) 驗證台股收盤是否連動韓股",
  "2026-10-27(Tue) 驗證台股收盤是否連動韓股",
  "2026-10-26(Mon) 台股收盤察看新星交易所波動",
  "2026-10-27(Tue) 台股收盤察看新星交易所波動",
  "2026-10-26(Mon) 台股收盤映照銀河行情",
  "2026-10-27(Tue) 台股收盤映照銀河行情",
  "2026-10-26(Mon) 台股收盤受陌生股市帶動",
  "2026-10-27(Tue) 台股收盤受陌生股市帶動",
  "2026-10-26(Mon) 台股收盤神秘中文對象脫鉤",
  "2026-10-27(Tue) 台股收盤神秘中文對象脫鉤",
  "2026-10-23(Fri) 台股收盤後明早再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，明早再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後今晨再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，今晨再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後明夜再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，明夜再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後年底再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，年底再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後季底再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，季底再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後光復節後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，光復節後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後節前再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，節前再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後節後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，節後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後T+2再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，T+2再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後T＋2再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，T＋2再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後隔夜再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，隔夜再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後下一季再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，下一季再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後下回再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，下回再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後稍後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，稍後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後待結算日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，待結算日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後下個交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，下個交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後隔一個交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，隔一個交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後補假後首個交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，補假後首個交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後該週最後一個TWSE交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，該週最後一個TWSE交易日再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後等三天再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，等三天再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後第三天再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，第三天再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後72小時後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，72小時後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後三個工作天後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，三個工作天後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後次週再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，次週再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後一週內再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，一週內再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後連假後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，連假後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後周末後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，周末後再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後隔三天再驗證外資是否回補",
  "2026-10-23(Fri) 台股收盤後，隔三天再驗證外資是否回補"
]
const r3Accepted = [
  "2026-10-27(Tue) 台股收盤驗證加權指數能否站上20日均線",
  "2026-10-27(Tue) 台股收盤驗證台積電能否站上月線",
  "2026-10-27(Tue) 台股收盤驗證台積電是否跌破5日線",
  "2026-10-27(Tue) 台股收盤觀察欣興與南電外資買賣超",
  "2026-10-27(Tue) 台股收盤的下一期對帳單",
  "2026-10-27(Tue) 台股收盤觀察第三季財報",
  "2026-10-27(Tue) 台股收盤觀察第1季財報",
  "2026-10-27(Tue) 台股收盤觀察Q3財報",
  "2026-10-27(Tue) 台股收盤比較EPS1.5元與毛利率10.2%",
  "2026-10-27(Tue) 台股收盤觀察台積電外資買賣超",
  "2026-10-27(Tue) 台股收盤驗證加權指數是否站穩月線",
  "2026-10-27(Tue) 台股收盤觀察台積電第三季財報後股價反應",
  "2026-10-27(Tue) 台股收盤觀察外資對台積電買賣超",
  "2026-10-27(Tue) 台股收盤比較CCL族群與大盤",
  "2026-10-27(Tue) 台股收盤觀察20日均線及法說後外資買賣超",
  "2026-10-27(Tue) 台股盤前盤後觀察外資買賣超",
  "2026-10-27(Tue) 台股開盤前觀察台積電",
  "2026-10-27(Tue) 台股收盤後觀察台積電季線與年線",
  "2026-10-27(Tue) 台股收盤觀察CCL族群外資是否續買",
  "2026-10-27(Tue) 台股收盤觀察AI族群外資是否續買",
  "2026-10-27(Tue) 台股收盤觀察PCB族群外資是否續買",
  "2026-10-27(Tue) 台股收盤觀察ABF族群外資是否續買",
  "2026-10-27(Tue) 台股收盤觀察CoWoS族群外資是否續買",
  "2026-10-27(Tue) 台股收盤比較第1季EPS1.5元與Q3毛利率10.2%",
  "2026-10-27(Tue) 台股收盤觀察法說會後外資買賣超",
  "2026-10-27(Tue) 台股收盤觀察財報後外資買賣超"
]
for (const text of r3Rejected) test(`R3 拒絕且無TWSE候選 ${text}`, async t => {
  const f = fixture(t)
  for (const run of [() => f.audience(text), () => f.events(text, text.slice(0, 10))]) assert.throws(run, error => {
    assert.equal(error.checkpoint_normalization, undefined)
    return true
  })
})
for (const text of r3Accepted) test(`R3 合法保留exact bytes ${text}`, async t => {
  const f = fixture(t)
  assert.equal(f.audience(text).document.next_public_checkpoint, text)
  assert.equal(f.events(text, '2026-10-27').document.events[0].stance, text)
})

for (const kind of ['audience', 'events']) test(`R3 closure 全document先證明市場才給TWSE候選 ${kind}`, t => {
  const f = fixture(t)
  const closed = '2026-10-26(Mon) 台股收盤觀察'
  const foreign = '2026-10-27(Tue) 台股收盤追隨陌生交易所'
  const doc = kind === 'audience' ? { next_public_checkpoint: closed, carousel_scopes: [{ next_public_checkpoint: foreign }] }
    : { schema_version: 'friday-event-forward/v1', events: [{ date: '2026-10-26', checkpoint: '2026-10-26', stance: closed }, { date: '2026-10-27', checkpoint: '2026-10-27', stance: foreign }] }
  assert.throws(() => normalizeCheckpointDocument(Buffer.from(JSON.stringify(doc)), { ...f.context, kind }), error => {
    assert.equal(error.checkpoint_normalization, undefined)
    return true
  })
})
test('R3 closure 全document交易年份也須先驗，未知年不可借前筆取得候選', t => {
  const f = fixture(t)
  const doc = { next_public_checkpoint: '2026-10-26(Mon) 台股收盤觀察', carousel_scopes: [{ next_public_checkpoint: '2027-01-01(Fri) 台股收盤觀察' }] }
  assert.throws(() => normalizeCheckpointDocument(Buffer.from(JSON.stringify(doc)), { ...f.context, kind: 'audience' }), error => {
    assert.equal(error.checkpoint_normalization, undefined)
    assert.match(error.message, /只涵蓋 2026/u)
    return true
  })
})

// bug5-r2: announcement words cannot bypass the whole-clause market contract.
const calendarBypass = [
  '美國PMI公布帶動台股反彈', '那斯達克成分股財報公布台股是否追隨',
  '恒生指數成分調整生效台股是否同步', '費半成分股財報公布台股是否受拖累',
  '日本央行利率決議公布台股是否同步回檔', '韓國出口數據公布台股是否連動',
  '美國PMI公布同日台股收紅', '台積電財報公布帶動台股收紅',
  '台積電公告27日線上法說會', '台積電公告下月線上法說會',
  '美國PMI公布帶動電子股反彈', '台積電公告下一季EPS',
  '台股收盤驗證台積電再一季EPS',
]
for (const action of calendarBypass) for (const date of ['2026-10-26', '2026-10-27']) {
  test(`bug5-r2 calendar bypass BLOCK/no candidate ${checkpointDateLabel(date)} ${action}`, t => {
    const f = fixture(t), text = `${checkpointDateLabel(date)} ${action}`
    for (const run of [() => f.audience(text), () => f.events(text, date)]) assert.throws(run, error => {
      assert.equal(error.checkpoint_normalization, undefined)
      return true
    })
  })
}
for (const action of ['美國PMI公布', 'NASDAQ公告', '休市補假', '台股休市', '台積電法說會舉行', '台積電財報公布', '台積電公告法說會']) {
  test(`bug5-r2 pure calendar exact bytes ${action}`, t => {
    const f = fixture(t), text = `2026-10-26(Mon) ${action}`
    assert.equal(f.audience(text).document.next_public_checkpoint, text)
    assert.equal(f.events(text).document.events[0].stance, text)
  })
}
for (const [closed, next] of [
  ['2026-10-26', '2026-10-27'], ['2026-01-31', '2026-02-02'],
  ['2026-02-27', '2026-03-02'], ['2026-02-12', '2026-02-23'],
  ['2026-04-03', '2026-04-07'],
]) test(`bug5-r2 closed candidate ${checkpointDateLabel(closed)} -> ${checkpointDateLabel(next)}`, t => {
  const f = fixture(t), text = `${checkpointDateLabel(closed)} 台股收盤觀察外資買賣超`
  const bytes = Buffer.from(JSON.stringify({ next_public_checkpoint: text }))
  assert.throws(() => normalizeCheckpointDocument(bytes, { ...f.context, kind: 'audience' }), error => {
    assert.equal(error.checkpoint_normalization.candidates[0].if_trading_observation, next)
    assert.equal(error.checkpoint_normalization.candidates[0].if_calendar_event, closed)
    assert.equal(error.checkpoint_normalization.original_base64, bytes.toString('base64'))
    assert.equal(error.checkpoint_normalization.requires_confirmation, true)
    return true
  })
  assert.equal(f.audience(`${checkpointDateLabel(next)} 台股收盤觀察外資買賣超`).provenance.changes.length, 0)
})
for (const missing of ['missing', 'invalid', 'drift']) test(`bug5-r2 no usable calendar ${missing} fails closed before either intent`, t => {
  const f = fixture(t)
  f.pin()
  if (missing === 'missing') fs.unlinkSync(path.join(f.root, f.relative))
  else f.write(f.relative, missing === 'invalid' ? '{}' : Buffer.from(`${OFFICIAL}\n`))
  for (const action of ['台股收盤觀察', '美國PMI公布']) assert.throws(() => f.audience(`2026-10-27(Tue) ${action}`), error => {
    assert.equal(error.checkpoint_normalization, undefined)
    return true
  })
})

for (const text of ['2026-10-07(Wed) 月營收公布', '2026-10-26(Mon) 台積電月營收公布']) {
  test(`bug5-r2 pure revenue announcement retains original ${text}`, t => {
    const f = fixture(t)
    assert.equal(f.audience(text).document.next_public_checkpoint, text)
    assert.equal(f.events(text, text.slice(0, 10)).document.events[0].stance, text)
  })
}
test('bug5-r2 revenue announcement cannot carry an undated subsequent action', t => {
  assert.throws(() => fixture(t).audience('2026-10-07(Wed) 月營收公布後對帳'))
})

for (const action of ['台積電10月營收公布', '台積電公布10月營收', '十月營收公布', '台積電公告十月營收']) {
  test(`bug5-r2 monthly period is an event subject ${action}`, t => {
    const text = `2026-11-10(Tue) ${action}`, f = fixture(t)
    assert.equal(f.audience(text).document.next_public_checkpoint, text)
    assert.equal(f.events(text, '2026-11-10').document.events[0].stance, text)
  })
}
