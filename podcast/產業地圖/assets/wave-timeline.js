(() => {
  'use strict'

  // Teaching inputs are independent of market data, reading month and portfolio state.
  const caseEl = document.querySelector('#relayCase')
  const updateLesson = () => {
    if (!caseEl) return
    const checked = (key) => caseEl.querySelector(`[data-relay-input="${key}"]`)?.checked === true
    const candidateReady = checked('evidence') && checked('entry') && checked('advantage')
    let decision = 'keep'
    let title = '續抱原主線，候補留在觀察'
    let body = '甲材的原條件維持，乙板尚未通過三關，就沿原計畫追蹤。即使跨了幾個月，也可以維持這個決定。'
    if (checked('price') || checked('thesis')) {
      decision = 'exit'
      title = '先退出原主線，資金暫留現金'
      body = checked('price') ? '甲材已觸發事前價格退出規則，依計畫處理原部位；產業故事仍好也不延後執行。' : '甲材的核心獲利理由已被實質推翻，依計畫處理原部位；價格尚未破線也可退出。'
      body += candidateReady ? '乙板雖已通過本題三關，仍須另立新交易計畫，不能拿候補優勢抵銷原主線的退出。' : '乙板仍需獨立通過三關，空出的資金先保留選擇。'
    } else if (checked('reduce')) {
      decision = 'reduce'
      title = '先降低曝險，再評估剩餘部位'
      body = '甲材尚未觸發退出，但已到事前約定的減碼／停利條件。先按計畫縮小部位或分批實現，再重算保留部位的風險；乙板的優勢不會跳過這一步。'
    } else if (candidateReady) {
      decision = 'relay'
      title = '候補通過比較，可另立接棒計畫'
      body = '乙板的新證據、價量位置與換手後優勢都通過本題檢查，才進一步寫下減舊／增新的比例與時點。甲材仍有效時也能比較機會成本；接棒可以部分調整，成交與部位要另外記錄。'
    }
    caseEl.dataset.decision = decision
    const result = document.querySelector('#relayResult')
    result.dataset.decision = decision
    result.innerHTML = `<span>本題結果</span><b>${title}</b><p>${body}</p>`
    const liveTitle = document.querySelector('#relayLiveTitle')
    if (liveTitle) liveTitle.textContent = title
    document.querySelector('#relayIncumbentState').textContent = decision === 'exit' ? '先處理退出' : decision === 'reduce' ? '先減碼／停利' : decision === 'relay' ? '重新配置前先寫計畫' : '沿原計畫追蹤'
    document.querySelector('#relayCandidateState').textContent = candidateReady ? '三關通過 · 另立計畫' : '先研究，尚待條件'
    document.querySelector('#relayCashState').textContent = decision === 'exit' ? '退出後的暫留位置' : '保留這條退路'
    const activeRole = decision === 'exit' ? 'cash' : decision === 'relay' ? 'candidate' : 'incumbent'
    caseEl.querySelectorAll('[data-relay-role]').forEach((el) => el.classList.toggle('is-current', el.dataset.relayRole === activeRole))
    caseEl.querySelectorAll('[data-gate]').forEach((el) => el.classList.toggle('is-triggered', el.dataset.gate === (decision === 'exit' ? 'exit' : decision === 'reduce' ? 'reduce' : 'compare')))
  }
  if (caseEl) {
    caseEl.onchange = updateLesson
    document.querySelector('#relayReset').onclick = () => {
      caseEl.querySelectorAll('input[data-relay-input]').forEach((el) => { el.checked = false })
      updateLesson()
    }
    updateLesson()
  }
  // Existing deep links can open the new reference drawers, including legacy #price-risk.
  const revealHash = () => {
    let id
    try { id = decodeURIComponent(location.hash.slice(1)) } catch { return }
    const target = id && document.getElementById(id)
    if (!target) return
    for (let parent = target.parentElement; parent; parent = parent.parentElement) if (parent.tagName === 'DETAILS') parent.open = true
  }
  window.addEventListener('hashchange', revealHash)
  revealHash()
  const payload = window.__INDUSTRY_MAP_DATA__
  const calendar = payload?.overview?.receipt_calendar
  const table = document.querySelector('#waveTimeline')
  if (!table || !calendar) return
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const dateLabel = (iso) => {
    const d = new Date(`${iso}T00:00:00Z`)
    return `${iso}(${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]})`
  }
  const monthKeys = ['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']
  const months = monthKeys.map((key) => calendar.months.find((m) => m.month === key) || { month: key, entries: [] })
  const gate = calendar.activation_gate
  const history = payload.overview.research_status
  const gateEl = document.querySelector('#waveActivation')
  const historyEl = document.querySelector('#waveHistory')
  if (gateEl) gateEl.innerHTML = gate ? `<p><b>${escape(gate.label)}</b></p><p>${escape(gate.rule)}</p><p>${escape(gate.unavailable_policy)}</p><p>${escape(gate.method_note)}</p><p>本圖未執行個股訊號計算；下方各行另標適用範圍。三家比較池的兩家表態只是小樣本觀察，廣度效用尚待驗證。</p>` : '<p>研究門檻資料待恢復；維持觀察，不判定啟動。</p>'
  if (historyEl) historyEl.innerHTML = history ? `<p><b>描述性研究；這張時間軸的策略優勢仍待驗證。</b>研究以當期全市場台股檢查月營收與相對動能，觀察 5／20／60 個交易日；沒有驗證六產業的輪動順序或完整進出規則。</p><p>${escape(history.public_conclusion)}</p><ul>${(history.counter_evidence || []).map((x) => `<li>${escape(x)}</li>`).join('')}</ul><p>觀察日指次月 10 日後第一個共同交易日收盤，以上是分組日期統計，並非交易勝率；未計成本，也沒有逐公司真實公告時刻。每週保留原論點、公開時間及後續結果，逐次重驗。</p><a href="#historyAudit">看下方完整歷史研究與限制 ↓</a>` : '<p>歷史研究資料待恢復；本時間軸仍屬條件計畫，不能視為已驗證策略。</p>'
  // Teaching interpretation of the canonical calendar, not computed live trade signals.
  const plans = [
    {
      id: 'ai-server', name: 'AI 伺服器', role: '整機／整櫃交付',
      nodes: ['平台需求回看', 'OCP 規格追訂單', '第三季 利潤與現金', '年末交付追蹤', 'CES 新規格', '新需求再驗證'],
      hints: ['九月先建比較表', '十月追量產可行性', '十一月核對獲利', '追交付，不猜作帳', '分清新品與出貨', '一月收入／展前問題'],
      why: '九月先把平台需求拆成台廠能交付的產品；十月追規格與訂單，十一月季報較齊時集中比較整櫃生意的利潤與現金。各公司提早揭露的資料隨到隨讀。價格若在驗收前先表態，研究要在前面準備；獲利尚未跟上就控制試單規模。',
      peers: '鴻海 2317、廣達 2382、緯穎 6669：比較客戶組合、整櫃整合與驗收能力、營運資金效率。客供料與產品組合會改變營收基數，不能只用營收成長排龍頭。',
      enter: '看具體客戶／交付進度，並排除只靠客供料或低毛利品項放大的收入；同層價量與風險規則通過，才考慮試單。展會亮相只增加觀察題目。',
      hold: '交付兌現，毛利或營業利益與營運現金逐步對上，價格結構維持，就沿原波段追蹤。加碼還要新交付證據與整筆風險空間。',
      exit: '若已確認核心客戶取消／重大遞延，或交付放大卻持續惡化毛利與現金而推翻原假設，就重估並按原規則減碼或退出；價格退出線獨立執行。',
    },
    {
      id: 'advanced-packaging', name: '先進封裝', role: '有效產出／封測',
      nodes: ['追有效產能', '擴產能否變產出', '良率／折舊驗證', '瓶頸有沒有移轉', '年度需求重估', '產品證據續追'],
      hints: ['總營收只作旁證', '法說日待公告', '需求強也要看成本', '缺貨溢價是否收斂', '避免先算滿產', '月營收未拆封裝'],
      why: '封裝的波段理由是需求相對有效供給的落差。九至十月先追客戶需求、良率與產出，之後用季度揭露驗證折舊與利潤；十二月至隔年一月重看新增供給是否讓瓶頸移到載板或測試。',
      peers: '台積電 2330 看 CoWoS／SoIC 平台與有效產出；日月光投控 3711 與 Amkor AMKR 看 專業封測廠的技術、客戶認證和獲利。三者分層，不能當同一產品前三名。',
      enter: '有產品級需求、產能利用或客戶認證證據，且新增有效產出能形成經濟效益，再配合個股價量與退出線。台積電總月營收增加，單獨不足以確認封裝買點。',
      hold: '需求承接新增產出，良率改善抵銷折舊壓力，核心產品的經濟效益延續，就續追；瓶頸移轉時，重新比較受益層級。',
      exit: '若有效供給追上需求、訂單下修，或良率／折舊惡化已推翻原獲利假設，降低原缺貨論點權重並執行事前風控；價格失守可以先退出。',
    },
    {
      id: 'hbm', name: 'HBM 記憶體', role: '海外原廠／台股映射',
      nodes: ['Micron 財報前瞻', '讀原廠量價毛利', '客戶資格續追', '量產經濟效益', '韓廠年度窗口', '原廠證據延續'],
      hints: ['台灣十月才開法說', '韓廠 第三季 日期待定', '沿用前次，不重複算', '無共同新財報節點', '精確日期待公告', '不用台灣春節營收尺'],
      why: '九月底到十月是原廠財報密集觀察窗：先寫市場對量、價、產品組合的期待，公布後拆解實際差異。一月再驗年度供需與新產品量產；中間月份持續追資格與產品收入，沿用同一個論點。',
      peers: 'SK hynix 000660.KS、Micron MU、Samsung Electronics 005930.KS：比較客戶認證、量產良率、產品組合與毛利。台灣封測／材料是間接供應鏈，必須逐家公司證明訂單連結。',
      enter: '原廠產品級量產、客戶資格或毛利改善支持供需論點，才往具體公司找可交易機會。海外原廠另用當地基準與籌碼規則；台股須驗證直接受益，不能套原廠的漲價幅度。',
      hold: '客戶資格、可售產出與毛利持續兌現，價格仍支持原波段就續追；十一、十二月缺共同財報點時，不重複把同一個資格新聞當新增訂單。',
      exit: '重要客戶認證失敗、供給明顯寬鬆，或產品價格／良率變化推翻毛利假設，可使核心理由失效。台股若訂單映射被否證，也要撤回；價格風控另行執行。',
    },
    {
      id: 'pcb-ccl', name: 'PCB／CCL', role: '材料 → 板子；載板分層',
      nodes: ['收入追高階占比', '規格追認證', '第三季 毛利驗轉嫁', '交付／庫存追蹤', '全年收入基準', '春節工作天校正'],
      hints: ['九月先看八月收入', '訂單不能用規格代替', '漲價有沒有留住利潤', '核對訂單品質', '收入不是全年獲利', '一二月合併等三月'],
      why: '九、十月先找規格升級與量產認證，十一月季報檢查高階占比和成本轉嫁，十二月至一月追交付與庫存。這把「高規格很熱」接到獲利驗證；若價格先走，先用小部位檢查假設。',
      peers: 'CCL 同層看台光電 2383、台燿 6274、聯茂 6213 的高階材料、客戶認證與毛利。PCB、ABF 載板另分層；ABF 是承接晶片的高階載板；其產品占比、產能利用率與訂單要獨立核對。',
      enter: '客戶認證開始對上實際收入，且高階占比或漲價轉嫁具體支持獲利，再用同層價量確認。原料漲價可能侵蝕加工廠利潤，先辨別誰能留住價差。',
      hold: '高階占比、稼動率與毛利改善，庫存及應收沒有反向累積，就延續追蹤；ABF 要獨立確認載板的訂單與有效產能。',
      exit: '若認證延後、原料成本無法轉嫁，或庫存／產能上升使缺貨論點失效，先停止用舊故事加碼並重估部位；價格觸發原退出線就執行。',
    },
    {
      id: 'heavy-electrical', name: '重電／電網', role: '長訂單 → 驗收 → 收款',
      nodes: ['訂單追交付', '交付能否入帳', '第三季 毛利與收現', '年末驗收進度', '訂單消化重估', '專案／工作天拆開'],
      hints: ['先看可交付訂單', '營收只回答入帳', '毛利／應收一起看', '不預設年底必出貨', '追新增與取消訂單', '一二月合併等三月'],
      why: '重電走電網資本支出與長交期，能跨季延續。九至十月追既有訂單交付，十一月檢查利潤與收現，年底再核對驗收是否遞延；一月重看新增訂單接得上消化速度，持有不必隨月份換族群。',
      peers: '華城 1519 看變壓器、外銷與交期；中興電 1513 看 GIS／電網工程及驗收；士電 1503 看配電設備與產品組合。產品不同，按同品項比較投標資格、產能、毛利與收款。士電同口徑 在手訂單 可讀性較弱，先比已披露重電分部與外銷組合，未揭露的欄位保持待驗。',
      enter: '具體得標或在手訂單對得上可交付能力與有利產品組合，再驗證個股價量；預算額和未執行標案先留在觀察。跨產品公司不能硬湊同層多數表態。',
      hold: '訂單依約交付、合理毛利和營運現金跟上，且新增需求延續，就追同一波。每季核對應收、預收與收款里程碑，避免只看營收。',
      exit: '專案取消、重大驗收遞延、成本侵蝕訂單利潤或回款品質惡化，若實質推翻原假設即可退出；單月工作天差異先校正，價格退出線照原規則。',
    },
    {
      id: 'two-nanometer', name: '2 奈米製程', role: '製程／設備／廠務分層',
      nodes: ['節點證據盤點', '量產／良率追蹤', '獲利影響追蹤', '供應商訂單重驗', '新年度投資窗口', '量產收入再核對'],
      hints: ['總營收無法拆 N2', '等官方產品級揭露', '法說日期另確認', '設備與廠務時鐘不同', '資本支出 不是供應商收入', '月營收仍非節點證據'],
      why: '九至十月先釐清良率與客戶量產，後面檢查爬坡成本與毛利；隔年一月的年度資本支出展望，是重新估設備與廠務機會的窗口。設備下單、驗收、耗材使用、晶圓銷售先後不同，不能整串用同一個進場月。',
      peers: '平台層：看台積電 2330、Samsung 005930.KS、Intel INTC 的製程與量產能力；<br>台股供應層：設備、廠務與耗材另驗訂單，本頁尚無已證實的 N2 專屬受益候選。合格供應商身分只代表資格，特定 N2 訂單仍須獨立證據，不能直接排「N2 龍頭」。',
      enter: '平台出現節點收入、量產或良率證據；供應商則要特定訂單與驗收／耗材需求連結。公司總營收及總 資本支出 只能作背景，具體公司再驗價量與風險。',
      hold: '節點需求、可售產出與經濟效益逐步兌現；供應商的訂單進度與認列也沿原計畫前進，才延續原波段。',
      exit: '客戶遞延、良率爬坡或折舊成本實質推翻原獲利假設，或供應商節點映射遭否證，可獨立撤回論點；價格失守不等待下一場法說。',
    },
  ]
  document.querySelector('#waveTimelineStatus').textContent = `研究資料截至 ${dateLabel(calendar.as_of)}；教材整理 ${dateLabel('2026-09-08')}。下列查閱研究窗口；切換月份不會改變上方演練的角色、條件或結果。`
  table.innerHTML = `<thead><tr><th scope="col">產業／觀察主軸</th>${months.map((m, i) => `<th scope="col">${escape(m.month)}<small>點節點看條件</small></th>`).join('')}</tr></thead><tbody>${plans.map((p) => `<tr data-wave-chain="${p.id}"><th scope="row">${p.name}<small>${p.role}</small></th>${months.map((m, i) => {
    const entry = m.entries.find((e) => e.chain_id === p.id)
    if (!entry || !p.nodes[i] || !p.hints[i]) return '<td class="wave-empty">待補本月節點；維持觀察</td>'
    return `<td><button class="wave-node" type="button" data-chain="${p.id}" data-month="${m.month}" data-certainty="${entry.certainty}" data-proxy="${entry.consistent_with_chain_wave === false}" data-continuation="${Boolean(entry.no_receipt_reason)}" aria-pressed="false" aria-controls="waveDetail" aria-label="${m.month} ${p.name}：${p.nodes[i]}，展開進退條件"><b>${p.nodes[i]}</b><small>${p.hints[i]}</small></button></td>`
  }).join('')}</tr>`).join('')}</tbody>`
  const select = (chain, month) => {
    const plan = plans.find((p) => p.id === chain)
    const current = months.find((m) => m.month === month)
    if (!plan || !current) return
    const entry = current.entries.find((e) => e.chain_id === chain)
    if (!entry) return
    const i = months.indexOf(current)
    const scope = ['ai-server', 'pcb-ccl'].includes(chain) ? '本行只在台股同層子組合套用上方價量門檻；目前尚未計算。' : '本行是跨市場或跨角色集合，不直接套用整行同層發動門檻；先拆可比子組合，以下為研究條件。'
    document.querySelectorAll('.wave-node, .wave-agenda-point').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.chain === chain && b.dataset.month === month)))
    const next = months[i + 1]
    const date = entry.due_on ? `${dateLabel(entry.due_on)}（主辦方／公司所在地日期）` : entry.due_rule || '本月延續追蹤；沒有另排共同精確日期'
    const note = chain === 'hbm' && month === '2026-09' ? '時區提醒：Micron 法說是美國 2026-09-30(Wed) 14:30 Mountain，即台灣 2026-10-01(Thu) 04:30。九月底先準備問題，公開後才讀結果；法說時刻與財報稿發布時刻分開確認。' :
      chain === 'ai-server' && month === '2026-09' ? '本月 Broadcom 節點已在台灣 2026-09-03(Thu) 清晨發生；這裡只列回看任務，未聲稱已更新該次結果。它只能驗平台需求，台灣 ODM 仍要自己的交付與財務證據。' :
      month === '2027-02' && chain !== 'hbm' ? '二月最多先看一月營收，農曆工作天與專案認列要分開；一月＋二月合併營收需等三月。二月保留重驗窗口，不能提前宣稱合併成長已確認。' :
      (chain === 'advanced-packaging' || chain === 'two-nanometer') ? '圖上的台積電月營收是公司總量旁證；封裝與 N2 的產品級證據仍要等官方另外披露。月曆不預填尚未公告的法說日期。' :
      entry.no_receipt_reason || '事件／財報公布前寫期待，公布後才判斷差異；重要資訊若在盤後公開，等下一可交易時段處理。'
    const sourceIds = entry.source_ids || []
    const sources = sourceIds.map((id) => (calendar.sources || []).find((s) => s.id === id))
    const sourceLinks = sources.filter(Boolean).map((s) => `<li><a href="${escape(s.url)}" target="_blank" rel="noopener noreferrer">${escape(s.organization)}｜${escape(s.title)}</a></li>`).join('')
    const sourceNotice = sources.some((s) => !s) ? '<p>部分來源連結待修復；本節點暫不作新增進場依據。</p>' : !sourceIds.length ? entry.no_receipt_reason ? `<p>本月延續前次追蹤，未另排共同檢查點。${escape(entry.no_receipt_reason)}</p>` : '<p>本節點來源待補；維持觀察。</p>' : ''
    const nextCheck = next ? `${next.month} 的下一節點；每週三另檢查價格、籌碼和反證` : chain === 'hbm' ? '2027 年三月繼續按原廠公告追客戶資格、產品收入與毛利，不使用台灣合併營收日曆' : '2027 年三月公布的一至二月營收與公司級新證據'
    const detail = document.querySelector('#waveDetail')
    detail.dataset.chain = chain
    detail.dataset.month = month
    detail.innerHTML = `<header><h3>${escape(month)} · ${plan.name}<br>${plan.nodes[i]}</h3><span class="wave-detail-tag">閱讀中的研究窗口<br>${escape(gate?.label || '研究門檻待恢復')}</span></header><p class="wave-detail-lead">${plan.why}</p><div class="wave-peers"><b>關鍵公司／競爭力怎麼比較</b>${plan.peers}</div><p class="wave-condition-scope">${scope}<br>第一格解釋本月窗口；後三格為本鏈全期共用規則，換月份不代表重新確認。</p><div class="wave-decision-grid"><section><h4><span>01</span>為何在這時候核對</h4><p>${escape(entry.why_this_month)}</p></section><section><h4><span>02</span>考慮進場前要確認什麼</h4><p>${plan.enter}</p></section><section><h4><span>03</span>什麼證據支持延續</h4><p>${plan.hold}</p></section><section><h4><span>04</span>什麼變化要減碼／退出</h4><p>${plan.exit}</p></section></div><p class="wave-event-note">${escape(note)}</p><details><summary>驗證時點、下一次回看與原始來源</summary><p><b>${escape(entry.title)}</b><br>${escape(date)}${entry.consistent_with_chain_wave === false ? '<br>旁證節點：來源事件的公告日，不等於產品論點已驗證。' : ''}</p><p>${escape(entry.receipt || entry.no_receipt_reason)}</p><p>下次固定回看：${escape(nextCheck)}。價格風險隨時處理，不等固定回看日。</p>${sourceNotice}${sourceLinks ? `<ul>${sourceLinks}</ul>` : ''}</details>`
  }
  const horizon = document.querySelector('#waveHorizon')
  const agenda = document.querySelector('#waveMonthAgenda')
  const picker = document.querySelector('#waveResearchChain')
  if (picker) {
    picker.innerHTML = plans.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')
    picker.value = 'pcb-ccl'
  }
  const renderMonth = (key, preferredChain) => {
    const m = months.find((item) => item.month === key)
    if (!m || !agenda) return
    const chain = preferredChain || picker?.value || 'pcb-ccl'
    const plan = plans.find((p) => p.id === chain)
    if (!plan) return
    if (picker) picker.value = chain
    horizon?.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.waveMonth === key)))
    const i = monthKeys.indexOf(key)
    agenda.innerHTML = `<header><b>${escape(key)} · ${escape(plan.name)}：${escape(plan.nodes[i])}</b><span>本次閱讀焦點 · ${escape(plan.hints[i])}</span></header><p>本月只更新這條鏈的證據。進場或退出條件提早發生，就提早處理；條件延續，也可以把同一個計畫帶到下個月。</p>`
    if (m.entries.some((e) => e.chain_id === chain)) select(chain, key)
    else {
      const detail = document.querySelector('#waveDetail')
      detail.dataset.chain = chain
      detail.dataset.month = key
      detail.innerHTML = '<p>本月檢查點待補；保留前次研究紀錄，新的進場依據另行確認。</p>'
      table.querySelectorAll('.wave-node').forEach((b) => b.setAttribute('aria-pressed', 'false'))
    }
  }
  if (horizon) {
    horizon.innerHTML = months.map((m) => `<button type="button" data-wave-month="${m.month}" aria-pressed="false" aria-controls="waveMonthAgenda waveDetail"><small>${m.month.slice(0, 4)}</small><b>${Number(m.month.slice(5))}月</b><i aria-hidden="true"></i></button>`).join('')
    horizon.onclick = (event) => {
      const b = event.target.closest('button[data-wave-month]')
      if (b) renderMonth(b.dataset.waveMonth)
    }
    horizon.onkeydown = (event) => {
      const buttons = [...horizon.querySelectorAll('button')]
      const index = buttons.indexOf(event.target)
      const nextIndex = event.key === 'ArrowRight' ? (index + 1) % buttons.length : event.key === 'ArrowLeft' ? (index - 1 + buttons.length) % buttons.length : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : null
      if (index >= 0 && nextIndex !== null) { event.preventDefault(); buttons[nextIndex].focus(); renderMonth(buttons[nextIndex].dataset.waveMonth) }
    }
  }
  if (picker) picker.onchange = () => renderMonth(horizon?.querySelector('[aria-pressed="true"]')?.dataset.waveMonth || '2026-09', picker.value)
  table.onclick = (event) => {
    const node = event.target.closest('.wave-node')
    if (node) {
      renderMonth(node.dataset.month, node.dataset.chain)
      document.querySelector('#waveResearchLibrary').open = true
      document.querySelector('#waveDetail').scrollIntoView({ block: 'start', behavior: 'instant' })
    }
  }
  renderMonth('2026-09', 'pcb-ccl')
})()
