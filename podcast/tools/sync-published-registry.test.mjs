import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const tool = new URL('./sync-published-registry.py', import.meta.url).pathname
// post-close-trigger 用 /usr/bin/python3（本機 3.9）；測同一支直譯器，才測得到 3.9 的 parsedate 行為。
const python = fs.existsSync('/usr/bin/python3') ? '/usr/bin/python3' : 'python3'

function fixture(t, items) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'podcast-rss-sync-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const registry = {
    schema_version: 1,
    active_episode: 'ep56',
    episodes: {
      ep54: { episode: 54, air_date: '2026-09-11', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep53', status: 'in_production', exception: null },
      ep55: { episode: 55, air_date: '2026-09-16', weekday: 'wed', slot_type: 'wed', previous_published_episode: 'ep53', status: 'published', exception: null },
      ep56: { episode: 56, air_date: '2026-09-18', weekday: 'fri', slot_type: 'fri', previous_published_episode: 'ep53', status: 'in_production', exception: null },
    },
  }
  fs.writeFileSync(path.join(dir, 'episode-registry.json'), JSON.stringify(registry, null, 2) + '\n')
  fs.writeFileSync(path.join(dir, 'rss.xml'), `<rss><channel>${items.join('')}</channel></rss>`)
  return { dir, registry, registryFile: path.join(dir, 'episode-registry.json'), rssFile: path.join(dir, 'rss.xml') }
}

function item(number, pubDate = 'Fri, 18 Sep 2026 16:00:00 GMT', enclosure = 'https://cdn.firstory.me/audio.mp3', title = `EP.${number}｜實際已上架`) {
  return `<item><title>${title}</title><guid>guid-${number}</guid><pubDate>${pubDate}</pubDate><enclosure url="${enclosure}" /></item>`
}

function run(fx, action, rssFile = fx.rssFile) {
  return spawnSync(python, [tool, '--podcast-dir', fx.dir, '--rss-file', rssFile, action], { encoding: 'utf8' })
}

test('唯讀 check 與 write：只改 RSS 證實上架那集的 status，其餘 bytes 不動，重跑 NOOP', (t) => {
  const fx = fixture(t, [item(56)])
  const before = fs.readFileSync(fx.registryFile)
  const check = run(fx, '--check')
  assert.equal(check.status, 0, check.stderr)
  assert.equal(JSON.parse(check.stdout).status, 'WOULD_UPDATE')
  assert.deepEqual(fs.readFileSync(fx.registryFile), before)
  const written = run(fx, '--write')
  assert.equal(written.status, 0, written.stderr)
  assert.deepEqual(JSON.parse(written.stdout).marked.map((proof) => proof.episode), ['ep56'])
  // expected 從 fixture 原物件推導，不從工具輸出取：只有 ep56.status 變，格式與 JS 寫出的一致。
  const expected = structuredClone(fx.registry)
  expected.episodes.ep56.status = 'published'
  assert.equal(fs.readFileSync(fx.registryFile, 'utf8'), JSON.stringify(expected, null, 2) + '\n')
  const afterFirst = fs.readFileSync(fx.registryFile)
  const again = run(fx, '--write')
  assert.equal(again.status, 0, again.stderr)
  assert.equal(JSON.parse(again.stdout).status, 'NOOP')
  assert.deepEqual(fs.readFileSync(fx.registryFile), afterFirst)
})

test('台北隔日凌晨上架，UTC 日期仍是 air_date 前一天，不能誤擋', (t) => {
  const fx = fixture(t, [item(56, 'Thu, 17 Sep 2026 16:30:00 GMT')])
  const result = run(fx, '--write')
  assert.equal(result.status, 0, result.stderr)
  assert.equal(JSON.parse(fs.readFileSync(fx.registryFile, 'utf8')).episodes.ep56.status, 'published')
})

test('標題格式不符（EP56 少點）不猜，保持 in_production', (t) => {
  const fx = fixture(t, [item(56, undefined, undefined, 'EP56｜格式不同')])
  const before = fs.readFileSync(fx.registryFile)
  const result = run(fx, '--write')
  assert.equal(result.status, 0, result.stderr)
  assert.equal(JSON.parse(result.stdout).status, 'NOOP')
  assert.deepEqual(fs.readFileSync(fx.registryFile), before)
})

test('內容衝突 exit 2：重複、無 guid、非 URL 音檔、早於播出日、壞日期、未來日期，registry 原樣保留', (t) => {
  const cases = [
    [item(56), item(56)],
    [item(56).replace('<guid>guid-56</guid>', '')],
    [item(56, undefined, 'https:')],
    [item(56, 'Wed, 16 Sep 2026 10:00:00 GMT')],
    [item(56, 'not a date')],
    [item(56, 'Fri, 18 Sep 2099 16:00:00 GMT')],
  ]
  for (const entries of cases) {
    const fx = fixture(t, entries)
    const before = fs.readFileSync(fx.registryFile)
    const result = run(fx, '--write')
    assert.equal(result.status, 2, `${entries.join('')}\n${result.stdout}${result.stderr}`)
    assert.match(result.stderr, /^PUBLISHED_REGISTRY_SYNC_BLOCKED /)
    assert.deepEqual(fs.readFileSync(fx.registryFile), before)
  }
})

test('RSS 讀不到或不是 XML exit 3（UNAVAILABLE），registry 原樣保留', (t) => {
  const fx = fixture(t, [item(56)])
  const before = fs.readFileSync(fx.registryFile)
  const missing = run(fx, '--write', path.join(fx.dir, 'absent.xml'))
  assert.equal(missing.status, 3, missing.stderr)
  assert.match(missing.stderr, /^PUBLISHED_REGISTRY_SYNC_UNAVAILABLE /)
  fs.writeFileSync(fx.rssFile, '<html>502 Bad Gateway')
  const broken = run(fx, '--write')
  assert.equal(broken.status, 3, broken.stderr)
  fs.writeFileSync(fx.rssFile, '<rss><channel></channel></rss>')
  const empty = run(fx, '--write')
  assert.equal(empty.status, 3, empty.stderr)
  assert.deepEqual(fs.readFileSync(fx.registryFile), before)
})

test('--proof 用 /usr/bin/python3 3.9 唯讀驗已 published 的同集，不受 registry status 篩選', (t) => {
  const fx = fixture(t, [item(56)])
  const published = structuredClone(fx.registry)
  published.episodes.ep56.status = 'published'
  fs.writeFileSync(fx.registryFile, JSON.stringify(published, null, 2) + '\n')
  const before = fs.readFileSync(fx.registryFile)
  const result = spawnSync(python, [tool, '--podcast-dir', fx.dir, '--rss-file', fx.rssFile, '--proof', 'ep56'], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  const proof = JSON.parse(result.stdout)
  assert.equal(proof.status, 'PROVEN')
  assert.equal(proof.proof.episode, 'ep56')
  assert.equal(proof.proof.pub_date_taipei, '2026-09-19(Sat) 00:00')
  assert.deepEqual(fs.readFileSync(fx.registryFile), before)
})

test('hostile：RSS pubDate 在一小時後，--proof 不得把排程時間當成已上架時間', (t) => {
  const future = new Date()
  future.setUTCHours(future.getUTCHours() + 1)
  const fx = fixture(t, [item(56, future.toUTCString())])
  const before = fs.readFileSync(fx.registryFile)
  const result = spawnSync(python, [tool, '--podcast-dir', fx.dir, '--rss-file', fx.rssFile, '--proof', 'ep56'], { encoding: 'utf8' })
  assert.equal(result.status, 2, `未來 pubDate 被證為已上架：${result.stdout}\n${result.stderr}`)
  assert.deepEqual(fs.readFileSync(fx.registryFile), before)
})

test('reconcile 保留容許晚一天語義，但同一未來 item 不能通過 --proof', (t) => {
  const future = new Date()
  future.setUTCHours(future.getUTCHours() + 1)
  const fx = fixture(t, [item(56, future.toUTCString())])
  const written = run(fx, '--write')
  assert.equal(written.status, 0, written.stderr)
  assert.equal(JSON.parse(written.stdout).status, 'UPDATED')
  assert.equal(JSON.parse(fs.readFileSync(fx.registryFile, 'utf8')).episodes.ep56.status, 'published')
  const beforeProof = fs.readFileSync(fx.registryFile)
  const proof = spawnSync(python, [tool, '--podcast-dir', fx.dir, '--rss-file', fx.rssFile, '--proof', 'ep56'], { encoding: 'utf8' })
  assert.equal(proof.status, 2, `未來 item 竟被證為已上架：${proof.stdout}\n${proof.stderr}`)
  assert.match(proof.stderr, /還沒到，不能證明已上架/u)
  assert.deepEqual(fs.readFileSync(fx.registryFile), beforeProof)
})

// ---- 2026-12-23：17:00 RSS 主機連不上，一小時前才證實過的上架又變成「沒有證據」 ----
// 不碰網路：在同一支直譯器裡換掉 urlopen，其餘照 main() 原路走。feed＝檔案路徑、'down'、'hang'、'html'、'empty-rss'、'incomplete'、'timeout' 或 'http:<code>'；模擬寫檔中斷另用環境變數 SYNC_TEST_CRASH=before-replace|after-replace。
const LIVE_DRIVER = `
import http.client, importlib.util, io, os, sys, time, urllib.error, urllib.request
tool, feed, limit, *argv = sys.argv[1:]
spec = importlib.util.spec_from_file_location('sync_published_registry', tool)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
def urlopen(request, timeout):
    if feed == 'hang':  # socket.create_connection 逐一試每個位址，中途的 OSError 都會被吃掉
        for _ in range(4):
            try:
                time.sleep(timeout)
            except OSError:
                pass
    if feed in ('down', 'hang'):
        raise urllib.error.URLError('synthetic outage')
    if feed == 'timeout':
        raise TimeoutError('synthetic timeout')
    if feed == 'incomplete':
        class BrokenBody:
            def __enter__(self): return self
            def __exit__(self, *args): return False
            def read(self): raise http.client.IncompleteRead(b'<rss><channel>', 1024)
        return BrokenBody()
    if feed.startswith('http:'):
        code = int(feed.split(':', 1)[1])
        raise urllib.error.HTTPError(request.full_url, code, f'Status {code}', {}, io.BytesIO(b'error'))
    if feed == 'html':
        return io.BytesIO(b'<html>502 Bad Gateway</html>')
    if feed == 'empty-rss':
        return io.BytesIO(b'<rss><channel></channel></rss>')
    return io.BytesIO(open(feed, 'rb').read())
urllib.request.urlopen = urlopen
if limit != '-':
    mod.PROOF_FETCH_SECONDS = int(limit)
crash_mode = os.environ.get('SYNC_TEST_CRASH')
if crash_mode in ('before-replace', 'after-replace'):
    real_replace = os.replace
    def crash_replace(src, dst):
        if crash_mode == 'before-replace':
            os._exit(137)
        real_replace(src, dst)
        os._exit(137)
    os.replace = crash_replace
raise SystemExit(mod.main(argv))
`

function runLive(fx, feed, action, limit = '-', env = {}) {
  return spawnSync(python, ['-B', '-c', LIVE_DRIVER, tool, feed, limit, '--podcast-dir', fx.dir, ...action], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
  })
}

const lastGoodDir = (fx) => path.join(fx.dir, 'data/rss-last-good')
const lastGoodFile = (fx) => path.join(lastGoodDir(fx), 'last-good.json')
const readLastGood = (fx) => JSON.parse(fs.readFileSync(lastGoodFile(fx), 'utf8'))
const writeLastGood = (fx, data) => fs.writeFileSync(lastGoodFile(fx), JSON.stringify(data, null, 2) + '\n')
const EP55 = item(55, 'Wed, 16 Sep 2026 16:00:00 GMT')

test('RSS 連不上時，--proof 用本工具上次抓到且驗過的單檔 last-good.json，並標明 last_good 與抓取時間', (t) => {
  const fx = fixture(t, [EP55])
  const synced = runLive(fx, fx.rssFile, ['--write'])
  assert.equal(synced.status, 0, synced.stderr)
  assert.equal(JSON.parse(synced.stdout).status, 'NOOP')
  assert.deepEqual(fs.readdirSync(lastGoodDir(fx)).sort(), ['last-good.json'], '單一存檔且不留暫存檔')
  const record = readLastGood(fx)
  assert.deepEqual(Object.keys(record).sort(), ['fetched_at', 'rss_base64', 'sha256', 'source_url'])
  assert.deepEqual(Buffer.from(record.rss_base64, 'base64'), fs.readFileSync(fx.rssFile), '存的是原始 bytes base64')
  assert.equal(record.sha256, createHash('sha256').update(fs.readFileSync(fx.rssFile)).digest('hex'))

  const live = runLive(fx, fx.rssFile, ['--proof', 'ep55'])
  assert.equal(live.status, 0, live.stderr)
  const fresh = JSON.parse(live.stdout)
  assert.equal(fresh.rss_source, 'live')
  assert.equal(Object.hasOwn(fresh, 'rss_fetched_at'), false)

  const stored = readLastGood(fx)
  const down = runLive(fx, 'down', ['--proof', 'ep55'])
  assert.equal(down.status, 0, down.stderr)
  const { rss_source: from, rss_fetched_at: fetchedAt, ...rest } = JSON.parse(down.stdout)
  assert.equal(from, 'last_good')
  assert.equal(fetchedAt, stored.fetched_at)
  assert.match(fetchedAt, /[+-]\d{2}:\d{2}$/u)
  assert.deepEqual({ ...rest, rss_source: 'live' }, fresh, '同一份 RSS，證明內容必須相同')
})

test('hostile：沒存過、沒有該集、被改過、base64 壞掉、不是 XML、出處不符、時間在未來或缺時區、抓取當時還沒上架，--proof 一律 exit 3', (t) => {
  const edit = (fx, change) => writeLastGood(fx, { ...readLastGood(fx), ...change })
  const inAnHour = new Date(Date.now() + 3_600_000)
  const cases = [
    ['第一次跑、沒存過', [EP55], (fx) => fs.rmSync(path.join(fx.dir, 'data'), { recursive: true })],
    ['沒有該集', [item(54, 'Fri, 11 Sep 2026 16:00:00 GMT')], () => {}],
    ['bytes 被改過', [EP55], (fx) => {
      const rec = readLastGood(fx)
      const tampered = Buffer.concat([Buffer.from(rec.rss_base64, 'base64'), Buffer.from(' ')])
      edit(fx, { rss_base64: tampered.toString('base64') })
    }],
    ['base64 不合法', [EP55], (fx) => edit(fx, { rss_base64: 'not-valid-base64!!!' })],
    ['SHA 相符但不是 XML', [EP55], (fx) => edit(fx, {
      rss_base64: Buffer.from('<rss>').toString('base64'),
      sha256: createHash('sha256').update('<rss>').digest('hex'),
    })],
    ['存檔壞掉', [EP55], (fx) => fs.writeFileSync(lastGoodFile(fx), '[]')],
    ['出處不是 RSS_URL', [EP55], (fx) => edit(fx, { source_url: 'https://example.com/rss' })],
    ['抓取時間在未來', [EP55], (fx) => edit(fx, { fetched_at: inAnHour.toISOString().replace('Z', '+00:00') })],
    ['抓取時間缺時區', [EP55], (fx) => edit(fx, { fetched_at: '2026-10-01T00:00:00' })],
    ['抓取當時還沒上架', [EP55], (fx) => edit(fx, { fetched_at: '2026-09-16T15:59:00+00:00' })],
  ]
  for (const [label, items, damage] of cases) {
    const fx = fixture(t, items)
    assert.equal(runLive(fx, fx.rssFile, ['--check']).status, 0, label)
    damage(fx)
    const result = runLive(fx, 'down', ['--proof', 'ep55'])
    assert.equal(result.status, 3, `${label}\n${result.stdout}${result.stderr}`)
    assert.equal(result.stdout, '', label)
    assert.match(result.stderr, /^PUBLISHED_REGISTRY_SYNC_UNAVAILABLE 讀不到 Firstory RSS/u, label)
  }
})

test('--write 與 --check 仍然要當下的 RSS：連不上就 exit 3，不拿上次的 RSS 改 registry', (t) => {
  const fx = fixture(t, [item(56)])
  assert.equal(runLive(fx, fx.rssFile, ['--proof', 'ep56']).status, 0)
  const before = fs.readFileSync(fx.registryFile)
  for (const action of ['--write', '--check']) {
    const result = runLive(fx, 'down', [action])
    assert.equal(result.status, 3, `${action}\n${result.stdout}${result.stderr}`)
  }
  assert.deepEqual(fs.readFileSync(fx.registryFile), before)
})

test('當下的 RSS 讀得到但沒有該集：exit 2，不退回上次的 RSS', (t) => {
  const fx = fixture(t, [EP55])
  assert.equal(runLive(fx, fx.rssFile, ['--check']).status, 0)
  fs.writeFileSync(fx.rssFile, `<rss><channel>${item(54, 'Fri, 11 Sep 2026 16:00:00 GMT')}</channel></rss>`)
  const result = runLive(fx, fx.rssFile, ['--proof', 'ep55'])
  assert.equal(result.status, 2, result.stdout)
  assert.match(result.stderr, /ep55 RSS 有 0 個 EP\.55｜ item/u)
})

test('只存自己抓到且有效的 RSS：--rss-file 與壞掉的回應都不存；存不了也不影響本輪', (t) => {
  const fx = fixture(t, [EP55])
  const offline = spawnSync(python, [tool, '--podcast-dir', fx.dir, '--rss-file', fx.rssFile, '--proof', 'ep55'], { encoding: 'utf8' })
  assert.equal(offline.status, 0, offline.stderr)
  assert.equal(JSON.parse(offline.stdout).rss_source, 'file')
  assert.equal(fs.existsSync(path.join(fx.dir, 'data')), false)

  assert.equal(runLive(fx, fx.rssFile, ['--check']).status, 0)
  const kept = fs.readFileSync(lastGoodFile(fx))
  const broken = path.join(fx.dir, 'broken.xml')
  fs.writeFileSync(broken, '<html>502 Bad Gateway')
  assert.equal(runLive(fx, broken, ['--check']).status, 3)
  assert.deepEqual(fs.readFileSync(lastGoodFile(fx)), kept)
  const fallback = runLive(fx, broken, ['--proof', 'ep55'])
  assert.equal(fallback.status, 0, fallback.stderr)
  assert.equal(JSON.parse(fallback.stdout).rss_source, 'last_good')

  fs.rmSync(path.join(fx.dir, 'data'), { recursive: true })
  fs.writeFileSync(path.join(fx.dir, 'data'), '這裡是檔案，建不了資料夾')
  const unsaved = runLive(fx, fx.rssFile, ['--proof', 'ep55'])
  assert.equal(unsaved.status, 0, unsaved.stderr)
  assert.equal(JSON.parse(unsaved.stdout).rss_source, 'live')
  assert.match(unsaved.stderr, /^PUBLISHED_REGISTRY_LAST_GOOD_WARN /u)
})

test('RSS 主機每個位址都不回應時，--proof 在時限內改用上次的 RSS，不會拖到呼叫端逾時', (t) => {
  const fx = fixture(t, [EP55])
  assert.equal(runLive(fx, fx.rssFile, ['--check']).status, 0)
  const started = Date.now()
  const result = runLive(fx, 'hang', ['--proof', 'ep55'], '1')
  assert.equal(result.status, 0, result.stderr)
  assert.equal(JSON.parse(result.stdout).rss_source, 'last_good')
  assert.ok(Date.now() - started < 10_000, `用了 ${Date.now() - started} ms`)
})

// ---- JP-81：區分 4xx 與暫時失敗、單檔原子替換、--last-good-only ----

test('JP-81：HTTP 404／410／401／403 與空 RSS 清單有存檔也不可退回，exit 3 且訊息清楚', (t) => {
  const fx = fixture(t, [EP55])
  assert.equal(runLive(fx, fx.rssFile, ['--check']).status, 0)
  for (const code of [404, 410, 401, 403]) {
    const result = runLive(fx, `http:${code}`, ['--proof', 'ep55'])
    assert.equal(result.status, 3, `HTTP ${code}: ${result.stdout}${result.stderr}`)
    assert.equal(result.stdout, '', `HTTP ${code}`)
    assert.match(result.stderr, new RegExp(`PUBLISHED_REGISTRY_SYNC_UNAVAILABLE .*HTTP ${code}`, 'u'), `HTTP ${code}`)
    assert.doesNotMatch(result.stderr, /上次抓到的 RSS/u, `HTTP ${code} 不得讀存檔`)
  }
  const empty = runLive(fx, 'empty-rss', ['--proof', 'ep55'])
  assert.equal(empty.status, 3, `empty-rss: ${empty.stdout}${empty.stderr}`)
  assert.equal(empty.stdout, '', 'empty-rss')
  assert.match(empty.stderr, /PUBLISHED_REGISTRY_SYNC_UNAVAILABLE .*沒有 channel\/item/u)
  assert.doesNotMatch(empty.stderr, /上次抓到的 RSS/u, 'empty-rss 不得讀存檔')
})

test('JP-81：HTTP 408／425／429／500／503、連線失敗、逾時、讀到一半斷、回傳 HTML，有存檔就用存檔', (t) => {
  const fx = fixture(t, [EP55])
  assert.equal(runLive(fx, fx.rssFile, ['--check']).status, 0)
  for (const feed of ['http:408', 'http:425', 'http:429', 'http:500', 'http:503', 'down', 'timeout', 'incomplete', 'html']) {
    const result = runLive(fx, feed, ['--proof', 'ep55'])
    assert.equal(result.status, 0, `${feed}: ${result.stdout}${result.stderr}`)
    const parsed = JSON.parse(result.stdout)
    assert.equal(parsed.status, 'PROVEN', feed)
    assert.equal(parsed.rss_source, 'last_good', feed)
  }
})

test('JP-81：單檔原子替換在 os.replace 前後被殺掉（os._exit(137)）時舊／新存檔完整可用，下次成功只清過期暫存檔、保留新暫存檔與其他檔', (t) => {
  const fx = fixture(t, [EP55])
  assert.equal(runLive(fx, fx.rssFile, ['--check']).status, 0)
  const firstBytes = fs.readFileSync(lastGoodFile(fx))
  const unrelated = path.join(lastGoodDir(fx), 'keep.txt')
  fs.writeFileSync(unrelated, 'keep')

  const updatedXml = path.join(fx.dir, 'rss-v2.xml')
  fs.writeFileSync(updatedXml, `<rss><channel>${EP55}${item(54, 'Fri, 11 Sep 2026 16:00:00 GMT')}</channel></rss>`)

  // 模擬 os.replace 之前被 SIGKILL 等級直接中斷：真實殘留 .last-good.json-*.tmp，舊存檔不變
  const beforeCrash = runLive(fx, updatedXml, ['--proof', 'ep55'], '-', { SYNC_TEST_CRASH: 'before-replace' })
  assert.equal(beforeCrash.status, 137)
  const leftAfterBefore = fs.readdirSync(lastGoodDir(fx)).filter((n) => n.startsWith('.last-good.json-') && n.endsWith('.tmp'))
  assert.equal(leftAfterBefore.length, 1, 'os._exit(137) 應真的留下未清掉的暫存檔')
  assert.deepEqual(fs.readFileSync(lastGoodFile(fx)), firstBytes, 'os.replace 前中斷必須保留舊存檔')
  const downAfterBeforeCrash = runLive(fx, 'down', ['--proof', 'ep55'])
  assert.equal(downAfterBeforeCrash.status, 0, downAfterBeforeCrash.stderr)
  assert.equal(JSON.parse(downAfterBeforeCrash.stdout).rss_source, 'last_good')

  // 模擬 os.replace 之後被殺掉：新存檔已就位且可用
  const afterCrash = runLive(fx, updatedXml, ['--proof', 'ep55'], '-', { SYNC_TEST_CRASH: 'after-replace' })
  assert.equal(afterCrash.status, 137)
  assert.deepEqual(Buffer.from(readLastGood(fx).rss_base64, 'base64'), fs.readFileSync(updatedXml), 'os.replace 後中斷新存檔已完整替換')
  const downAfterAfterCrash = runLive(fx, 'down', ['--proof', 'ep54'])
  assert.equal(downAfterAfterCrash.status, 0, downAfterAfterCrash.stderr)
  assert.equal(JSON.parse(downAfterAfterCrash.stdout).rss_source, 'last_good')

  // 剛寫好的暫存檔（未滿 1 小時）視為可能仍在寫入中，不誤刪；改成 2 小時前的過期暫存檔則會被清掉
  const twoHoursAgo = (Date.now() - 2 * 3600_000) / 1000
  const freshTmp = path.join(lastGoodDir(fx), '.last-good.json-fresh.tmp')
  fs.writeFileSync(freshTmp, 'in-progress')
  const staleTmp = path.join(lastGoodDir(fx), leftAfterBefore[0])
  fs.utimesSync(staleTmp, twoHoursAgo, twoHoursAgo)

  const recovered = runLive(fx, updatedXml, ['--check'])
  assert.equal(recovered.status, 0, recovered.stderr)
  assert.deepEqual(fs.readdirSync(lastGoodDir(fx)).sort(), ['.last-good.json-fresh.tmp', 'keep.txt', 'last-good.json'])
  assert.equal(fs.readFileSync(unrelated, 'utf8'), 'keep')
})

test('JP-81：--last-good-only 不連線直接讀存檔；缺檔／被改／缺集數 exit 3；與 --check／--write／--rss-file 併用拒跑', (t) => {
  const fx = fixture(t, [EP55])
  assert.equal(runLive(fx, fx.rssFile, ['--check']).status, 0)
  // 即使 urlopen 是 HTTP 404，--last-good-only 也完全不該呼叫它
  const direct = runLive(fx, 'http:404', ['--proof', 'ep55', '--last-good-only'])
  assert.equal(direct.status, 0, direct.stderr)
  assert.equal(JSON.parse(direct.stdout).rss_source, 'last_good')

  const missingEp = runLive(fx, 'http:404', ['--proof', 'ep54', '--last-good-only'])
  assert.equal(missingEp.status, 3, missingEp.stdout)
  assert.equal(missingEp.stdout, '')

  for (const bad of [['--check', '--last-good-only'], ['--write', '--last-good-only'], ['--proof', 'ep55', '--rss-file', fx.rssFile, '--last-good-only']]) {
    const res = spawnSync(python, [tool, '--podcast-dir', fx.dir, ...bad], { encoding: 'utf8' })
    assert.equal(res.status, 2, bad.join(' '))
  }
})
