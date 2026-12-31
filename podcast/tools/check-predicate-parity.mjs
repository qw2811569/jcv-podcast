#!/usr/bin/env node
// check-predicate-parity.mjs — 證明 Python（scan_biaotai.py 真正的 is_ordinary_share）
// 與 JS（lib/ordinary-share.mjs）的普通股判定等價（R32 三方定案）
//
// 三層的失效模式不重疊，缺一層就有一類 drift 沒人擋：
//   規則檔    抓不到「兩邊各自實作漂了」          ← parity 擋
//   parity   抓不到「兩邊同等地錯」              ← canary 擋
//   canary   抓不到「canary 沒涵蓋的新型證券」    ← 這是已知邊界，靠擴充 canary
//
// 2027-01-01 修正：舊版在 JS 裡內嵌一段手刻 Python，從未真的載入 scan_biaotai.py，
// 也因此漏掉了 JS 對 stockId 做 .trim()、Python 的 fullmatch 不做的差異。
// 現在改為以 importlib 實際載入 scan_biaotai.py 的 is_ordinary_share 逐案比對，
// 並固定加入含空白／換行的反例探針。scan_biaotai.py 本體一字不動。
//
// 用法：node tools/check-predicate-parity.mjs
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { isOrdinaryShare, runCanary, rule } from './lib/ordinary-share.mjs'
import { colIndex, loadOfficialCompanyMaster } from './lib/market-fetch.mjs'

const toolsDir = path.dirname(fileURLToPath(import.meta.url))
const defaultPodcastDir = path.resolve(toolsDir, '..')
const defaultScannerPath = path.join(toolsDir, 'scan_biaotai.py')

export const WHITESPACE_COUNTEREXAMPLES = Object.freeze([
  {
    code: ' 2330 ',
    company: { industry_code: '24' },
    expect: false,
    why: '前後空白四碼代號（帶有效 company）— 抓 JS .trim() vs Python fullmatch 不一致',
  },
  {
    code: '2330 ',
    company: { industry_code: '24' },
    expect: false,
    why: '尾端空白四碼代號（帶有效 company）— 抓 JS .trim() vs Python fullmatch 不一致',
  },
  {
    code: '2330\n',
    company: { industry_code: '24' },
    expect: false,
    why: '尾端換行四碼代號（帶有效 company）— 抓正規式 $ 與 fullmatch 不一致',
  },
  {
    code: '2330',
    company: { industry_code: ' 91 ' },
    expect: false,
    why: '產業別含空白的 TDR — 確認兩邊對 industry_code 都會 strip/trim',
  },
])

const PY_LOADER = `
import importlib.util, json, sys
sys.dont_write_bytecode = True
scanner_path = sys.argv[1]
spec = importlib.util.spec_from_file_location('scan_biaotai_parity', scanner_path)
if spec is None or spec.loader is None:
    raise RuntimeError(f'無法載入 scanner: {scanner_path}')
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
fn = getattr(mod, 'is_ordinary_share', None)
if not callable(fn):
    raise RuntimeError(f'{scanner_path} 找不到可呼叫的 is_ordinary_share')
cases = json.loads(sys.stdin.read())
out = [bool(fn(item['code'], item['company'])) for item in cases]
sys.stdout.write(json.dumps(out))
`

/**
 * 實際載入 scan_biaotai.py 的 is_ordinary_share，並與 JS 判定逐筆比對。
 * @param {{cases: Array<{code: string, company: object|null, expect?: boolean, why?: string}>, scannerPath?: string, jsPredicate?: (code: string, company: object|null) => {ok: boolean, reason?: string}}} params
 */
export function evaluateParity({
  cases,
  scannerPath = defaultScannerPath,
  jsPredicate = isOrdinaryShare,
}) {
  const payload = JSON.stringify(cases.map((item) => ({
    code: item.code,
    company: item.company ?? null,
  })))
  const pyVerdicts = JSON.parse(
    execFileSync('python3', ['-B', '-c', PY_LOADER, scannerPath], {
      input: payload,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    }),
  )
  if (!Array.isArray(pyVerdicts) || pyVerdicts.length !== cases.length) {
    throw new Error('Python is_ordinary_share 回傳筆數不符')
  }
  const diffs = []
  const probeFails = []
  let jsOrdinaryCount = 0
  let pyOrdinaryCount = 0
  for (let i = 0; i < cases.length; i += 1) {
    const item = cases[i]
    const jsOk = Boolean(jsPredicate(item.code, item.company ?? undefined).ok)
    const pyOk = Boolean(pyVerdicts[i])
    if (jsOk) jsOrdinaryCount += 1
    if (pyOk) pyOrdinaryCount += 1
    if (jsOk !== pyOk) {
      diffs.push({
        code: item.code,
        js: jsOk,
        py: pyOk,
        industry: item.company?.industry_code,
        why: item.why ?? null,
      })
    }
    if (typeof item.expect === 'boolean') {
      if (jsOk !== item.expect) {
        probeFails.push(`${JSON.stringify(item.code)} JS 判 ${jsOk ? '普通股' : '排除'}，應為 ${item.expect ? '普通股' : '排除'}（${item.why ?? ''}）`)
      }
      if (pyOk !== item.expect) {
        probeFails.push(`${JSON.stringify(item.code)} Python 判 ${pyOk ? '普通股' : '排除'}，應為 ${item.expect ? '普通股' : '排除'}（${item.why ?? ''}）`)
      }
    }
  }
  return {
    ok: diffs.length === 0 && probeFails.length === 0,
    jsOrdinaryCount,
    pyOrdinaryCount,
    diffs,
    probeFails,
  }
}

async function runCli() {
  const skippedDirs = []
  const podcastDir = defaultPodcastDir

  const findCaches = (pattern) => {
    const roots = [path.join(podcastDir, '.cache'), path.join(podcastDir, '.tmp')]
    const out = []
    const walk = (d, depth = 0) => {
      if (depth > 3 || !fs.existsSync(d)) return
      let entries
      try {
        entries = fs.readdirSync(d, { withFileTypes: true })
      } catch (e) {
        if (e.code === 'EACCES' || e.code === 'EPERM') {
          skippedDirs.push(`${d}（${e.code}）`)
          return
        }
        throw e
      }
      for (const e of entries) {
        const p = path.join(d, e.name)
        if (e.isDirectory()) walk(p, depth + 1)
        else if (pattern.test(e.name)) out.push(p)
      }
    }
    for (const r of roots) walk(r)
    return out
  }

  const todayTaipei = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Taipei',
    dateStyle: 'short',
  }).format(new Date())
  const miCaches = findCaches(/^mi_\d{8}\.json$/)
    .filter((f) => {
      const match = path.basename(f).match(/^mi_(\d{4})(\d{2})(\d{2})\.json$/)
      if (!match || `${match[1]}-${match[2]}-${match[3]}` > todayTaipei) return false
      try {
        const payload = JSON.parse(fs.readFileSync(f, 'utf8'))
        const quoteTable = (payload.tables ?? []).find(
          (table) => Array.isArray(table.fields) && table.fields.includes('證券代號'),
        )
        return payload.stat === 'OK' && (quoteTable?.data?.length ?? 0) > 0
      } catch {
        return false
      }
    })
    .sort((a, b) => path.basename(b).localeCompare(path.basename(a)))
  const miCache = miCaches[0]
  if (!miCache) {
    console.error('找不到 MI_INDEX cache（mi_YYYYMMDD.json）')
    console.error('  先跑一次 collect-sector-board.mjs 讓當日行情落地')
    process.exit(2)
  }

  const quoteCodes = new Set()
  const mi = JSON.parse(fs.readFileSync(miCache, 'utf8'))
  const q = (mi.tables ?? []).find((t) => Array.isArray(t.fields) && t.fields.includes('證券代號'))
  if (q) {
    const codeIdx = colIndex(q.fields, '證券代號')
    for (const row of q.data ?? []) quoteCodes.add(String(row[codeIdx]).trim())
  }
  const cacheDate = path.basename(miCache).match(/^mi_(\d{4})(\d{2})(\d{2})\.json$/)
  const quoteAsOf = cacheDate ? `${cacheDate[1]}-${cacheDate[2]}-${cacheDate[3]}` : null
  if (!quoteAsOf) {
    console.error(`MI_INDEX cache 檔名不是可驗日期：${miCache}`)
    process.exit(2)
  }
  const masterBundle = await loadOfficialCompanyMaster(quoteAsOf, {
    twseCandidateCodes: quoteCodes,
  })
  const master = masterBundle.master
  const testDomain = new Set([...master.keys(), ...quoteCodes])
  const notInMaster = [...quoteCodes].filter((c) => !master.has(c))

  console.log(`=== 普通股判定 parity（規則 ${rule.rule_id}）===\n`)
  console.log(`行情日 ${quoteAsOf}｜master ${master.size} 檔｜當日行情 ${quoteCodes.size} 檔｜**測試域 ${testDomain.size} 檔**`)
  console.log(`  最近上市 fallback：${masterBundle.fallback_codes.join('、') || '（無）'}`)
  console.log(`  其中 ${notInMaster.length} 檔在行情表但不在 master — 這些才測得到「不在 master」那條規則`)

  const freeCode = (() => {
    for (let n = 1000; n < 10000; n += 1) {
      const c = String(n)
      if (!master.has(c) && !quoteCodes.has(c)) return c
    }
    return null
  })()
  const syntheticProbes = [
    ...(freeCode ? [{ code: freeCode, company: null, why: '四碼但不在任何官方 master（執行時挑的空號）— 測 must_exist_in_official_master 分支', expect: false }] : []),
    { code: '00878', company: null, why: '六碼 ETF — 測 code_pattern 分支', expect: false },
  ]
  if (!freeCode) console.warn('  ⚠ 找不到空號可當探針，must_exist_in_official_master 分支這次沒被測到')
  const natural4DigitGap = [...quoteCodes].filter((c) => /^[1-9]\d{3}$/.test(c) && !master.has(c))
  if (natural4DigitGap.length) {
    console.error(`  ❌ 行情中仍有四碼代號不在 primary master 或最近上市 fallback：${natural4DigitGap.join('、')}`)
  }

  let fail = 0
  if (natural4DigitGap.length) fail += 1

  // ---- 1. canary 先跑（規則本身有沒有過期）----------------------------------
  const canaryFails = runCanary(master)
  console.log(`\ncanary：必排除 ${rule.canary_set.must_exclude.length} 檔｜必納入 ${rule.canary_set.must_include.length} 檔`)
  if (canaryFails.length) {
    console.error('❌ canary 失敗：')
    for (const f of canaryFails) console.error(`   ${f}`)
    console.error('   → 規則檔可能過期（官方改了代碼／證券身分變了）。')
    console.error('     這種 drift parity gate 抓不到，因為兩邊會一致地錯。')
    fail += 1
  } else {
    console.log('   ✅ 全數符合')
  }

  // ---- 2. parity：JS vs 真正的 scan_biaotai.py is_ordinary_share ------------
  const cases = [...testDomain].map((code) => ({
    code,
    company: master.get(code) ?? null,
  }))
  if (!natural4DigitGap.length) {
    console.log(`  真實資料裡「四碼但不在 master」是 0 檔 → 用 ${syntheticProbes.length} 個合成探針補測該分支`)
    cases.push(...syntheticProbes)
  }
  cases.push(...WHITESPACE_COUNTEREXAMPLES)

  let result
  try {
    result = evaluateParity({ cases })
  } catch (e) {
    console.error(`\n❌ Python 端（scan_biaotai.py）跑不起來：${String(e.message).slice(0, 200)}`)
    console.error('   不得因為驗不了就當等價')
    process.exit(1)
  }

  console.log(`\nparity（載入真實 scan_biaotai.py）：JS ${result.jsOrdinaryCount} 檔判為普通股｜Python ${result.pyOrdinaryCount} 檔`)
  if (result.diffs.length) {
    console.error(`❌ 兩邊判定不一致 ${result.diffs.length} 筆：`)
    for (const d of result.diffs.slice(0, 15)) {
      console.error(`   ${JSON.stringify(d.code)}（產業別 ${d.industry || '—'}）JS=${d.js ? '普通股' : '排除'}／Python=${d.py ? '普通股' : '排除'}`)
    }
    if (result.diffs.length > 15) console.error(`   …另 ${result.diffs.length - 15} 筆`)
    console.error('   → 單邊漂移。改了一邊沒改另一邊，或規則解讀不同。')
    fail += 1
  } else {
    console.log('   ✅ 逐案一致，零差異（含空白／換行反例）')
  }

  // ---- 2b. 合成探針與空白反例 -----------------------------------------------
  const probeCount = (natural4DigitGap.length ? 0 : syntheticProbes.length) + WHITESPACE_COUNTEREXAMPLES.length
  console.log(`\n合成探針＋空白反例：${probeCount} 個`)
  if (result.probeFails.length) {
    console.error('❌ 探針失敗：')
    for (const f of result.probeFails) console.error(`   ${f}`)
    fail += 1
  } else {
    console.log('   ✅ 兩邊一致且符合預期')
  }

  // ---- 3. 排除紀錄（宣稱全市場就要說清楚排除了什麼）--------------------------
  const byReason = {}
  for (const c of testDomain) {
    const v = isOrdinaryShare(c, master.get(c))
    if (!v.ok) (byReason[v.reason] ??= []).push(c)
  }
  console.log('\n排除明細：')
  for (const [r, codes] of Object.entries(byReason)) {
    console.log(`   ${r}：${codes.length} 檔${codes.length <= 12 ? `（${codes.join('、')}）` : ''}`)
  }

  if (fail) {
    console.error(`\nFAIL: ${fail} 項`)
    process.exit(1)
  }
  if (skippedDirs.length) {
    console.log(`⚠ 跳過 ${skippedDirs.length} 個讀不到的目錄（不影響判定，但列出來免得靜默漏掃）：`)
    for (const d of skippedDirs) console.log('   ' + d)
  }
  console.log('\nPASS: canary 符合、JS 與真實 scan_biaotai.py 判定逐案一致')
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  await runCli()
}
