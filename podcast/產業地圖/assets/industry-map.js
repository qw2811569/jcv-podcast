(() => {
  'use strict'

  const payload = window.__INDUSTRY_MAP_DATA__
  const panel = document.querySelector('#chainPanel')

  if (!payload?.overview || !Array.isArray(payload?.chains)) {
    panel.innerHTML = '<div class="loading-state">資料 bundle 不存在。請執行 <code>node build-data.mjs</code> 後重試。</div>'
    return
  }

  const { overview } = payload
  const chains = [...payload.chains].sort((a, b) => a.series_order - b.series_order)
  const chainById = new Map(chains.map((chain) => [chain.id, chain]))
  const mapOrder = chains.map((chain) => chain.id)
  const edgeKindLabel = {
    physical: '實物流／交付',
    purchase: '直接採購／付款',
    specification: '規格回推',
    demand: '終端需求',
  }
  const receiptStages = [
    { id: 'qualification', short: '資格', label: '資格／樣品' },
    { id: 'orders-capacity', short: '訂單', label: '訂單／產能' },
    { id: 'shipments-revenue', short: '落地', label: '營運落地' },
    { id: 'profit-cash', short: '獲利', label: '獲利／現金' },
    { id: 'reversal-watch', short: '反轉', label: '反轉觀察' },
  ]
  const receiptBasisLabels = {
    qualification: '產品資格／樣品，尚未跨到訂單或出貨',
    'orders-capacity': '訂單、客戶協議或可交付產能',
    'product-shipment': '產品級實際量產／出貨，題材營收未必拆分',
    'topic-revenue': '題材或節點營收可直接辨認',
    'company-revenue': '公司級營收；題材貢獻未單獨拆分',
    'topic-profit-cash': '題材級獲利與現金可直接辨認',
    'company-profit-cash': '公司級獲利與現金；題材貢獻未單獨拆分',
  }
  let activeChainId = null

  const $ = (selector, root = document) => root.querySelector(selector)
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)]
  const escapeHTML = (value) => String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')

  const breadthIcon = (name) => {
    const drawings = {
      grid: '<path d="M10 67h80M22 67V51h15v16M63 67V45h15v22M42 67V33h16v34M50 10l-8 18h16L50 46"/><path d="M14 25h20M66 25h20"/>',
      chemical: '<path d="M36 10h28M43 10v24L20 75a9 9 0 0 0 8 13h44a9 9 0 0 0 8-13L57 34V10"/><path d="M31 67h38M36 57h28"/><circle cx="70" cy="27" r="5"/><circle cx="79" cy="16" r="3"/>',
      drone: '<path d="M40 44h20l8 9H32l8-9Z"/><path d="M32 48 18 34M68 48l14-14M25 31h14M61 31h14"/><circle cx="18" cy="31" r="10"/><circle cx="82" cy="31" r="10"/><path d="M44 53l-5 15h22l-5-15M50 68v16"/>',
      robot: '<path d="M22 83h56M36 83V69h28v14M50 69V54"/><circle cx="50" cy="47" r="8"/><path d="M45 41 31 28M31 28l12-12M31 28 18 42M18 42l10 10"/><circle cx="43" cy="16" r="6"/><circle cx="28" cy="52" r="6"/>',
      ship: '<path d="M10 67h80L78 82H27L10 67Z"/><path d="M28 67V45h44v22M36 45V30h28v15M18 55h10M72 55h10"/><path d="M18 88c7-5 14 5 21 0s14 5 21 0 14 5 21 0"/>',
      bio: '<path d="M31 18c-12 0-20 9-20 20 0 5 2 10 6 14l31 31c8 8 21 8 29 0s8-21 0-29L46 23c-4-3-9-5-15-5Z"/><path d="m29 64 28-28"/><circle cx="70" cy="20" r="10"/><path d="M70 14v12M64 20h12"/>',
    }
    return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">${drawings[name] ?? drawings.grid}</svg>`
  }

  const weekday = (iso) => {
    const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    const date = new Date(`${iso}T00:00:00Z`)
    return Number.isNaN(date.getTime()) ? iso : `${iso}(${names[date.getUTCDay()]})`
  }

  const currentEdges = (id) => overview.global_edges.filter((edge) => edge.from === id || edge.to === id)

  function valuationSensitivity(company, number) {
    const pe = company.metrics?.PE
    if (company.status !== 'ready' || pe?.status !== 'ready' || ![company.price,pe?.current,pe?.p25,pe?.median,pe?.p75].every(value=>Number.isFinite(value)&&value>0)) return '<p class="valuation-pending" data-sensitivity-pending>這家公司缺少可用的正本益比或同口徑資料，獲利試算暫停。先查損平、可持續獲利與股本，其他尺也要各自判讀。</p>'
    const reference = company.price / pe.current
    const rows = [['25 分位',pe.p25],['50 分位',pe.median],['75 分位',pe.p75]].map(([label,multiple]) => ({label,multiple,earnings:company.price/multiple,gap:pe.current/multiple-1}))
    const middle = rows[1]
    const sampleBoundary = pe.excluded > 0 ? `本尺僅比較有效正本益比樣本，另剔除 ${pe.excluded} 筆零、負值或缺項，未涵蓋完整盈虧週期。` : ''
    const direction = sampleBoundary + (middle.multiple === pe.current ? '假設倍數與目前相同，所需參考獲利也相同；這仍無法判定目前價格合理。' : middle.multiple > pe.current ? '這個假設需要市場給更高倍數；較低的所需獲利，不能當成股價保護。' : '這個假設採用較低倍數；公司能否交出所需獲利，還要另查營運與股本。')
    return `<section class="valuation-sensitivity" data-sensitivity-ticker="${escapeHTML(company.ticker)}"><span class="block-label">第二步 ／ 把倍數換成需要的成績</span><h5>同一個價格，<br>需要賺多少？</h5><p>固定收盤 ${number(company.price)} 元。如果改用自家歷史中位本益比 ${number(middle.multiple)} 倍：</p><div class="valuation-earnings-pair"><div><span>目前反推參考獲利</span><b data-reference-earnings>${number(reference)}<small> 元／股</small></b></div><span class="valuation-arrow" aria-hidden="true">→</span><div><span>同價所需參考獲利</span><b data-required-earnings>${number(middle.earnings)}<small> 元／股</small></b></div></div><p class="valuation-assumption"><b>條件式敏感度，非市場共識。</b>中位倍數只是歷史參考；假設的意思是「如果改成這個倍數」，沒有預設它會發生。${direction}</p><details class="valuation-method"><summary>換成另外兩個歷史倍數看看</summary><div class="valuation-scenarios">${rows.map(r=>`<article><span>${r.label} · ${number(r.multiple)} 倍</span><b>${number(r.earnings)} 元／股</b><small>相對目前參考獲利的總差距 ${r.gap>=0?'+':''}${number(r.gap*100)}%</small></article>`).join('')}</div><p>總差距沒有指定達成期間，不能當下一年成長率。負值需要倍數上調，沒有提供安全邊際。三格都是同一組資料換單位理解，沒有多出一份預測證據。</p></details><p class="valuation-sample">參考獲利＝收盤價 ÷ 官方本益比，為近四季每股參考稅後純益的近似反推；官方參考股數口徑與財報每股盈餘可能不同，差異不只四捨五入。試算只支撐同一價格，資本利得為零，尚未計股息、費用與持有期間要求的報酬。</p><div class="valuation-example"><b>獲利 +20%，股價為何可能 −16%？</b><p>虛構教學情境：同口徑每股獲利變成 1.2 倍，本益比變成 0.7 倍，價格就是 <strong>1.2 × 0.7 ＝ 0.84 倍</strong>。公司多賺，市場卻願意付得更少。以上未計股息與成本。</p></div></section>`
  }

  function renderValuationDesk() {
    const lesson = overview.valuation_lesson
    const select = $('#valuationCompany')
    if (!lesson || !select) return
    const metrics = [
      {id:'PE',name:'本益比',short:'P/E',question:'公司每賺 1 元，市場付多少？要看獲利能否延續，一次性收益與景氣高峰會影響判斷。'},
      {id:'PS',name:'股價營收比',short:'P/S',question:'公司每做 1 元生意，市場付多少？營收大還要留得住利潤，毛利與淨利率一起看。'},
      {id:'PB',name:'股價淨值比',short:'P/B',question:'股東帳上每有 1 元淨資產，市場付多少？再問這些資產能創造多少獲利。'},
    ]
    const number = value => typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2}) : '—'
    select.innerHTML = lesson.companies.map(c => `<option value="${escapeHTML(c.ticker)}">${escapeHTML(c.name)} ${escapeHTML(c.ticker)}${c.status==='overseas'?' · 海外另查':''}</option>`).join('')
    select.value = '2383'
    $('#valuationMethodContent').innerHTML = lesson.method.map(p=>`<p>${escapeHTML(p)}</p>`).join('') + `<p>${lesson.sources.map(s=>`<a href="${escapeHTML(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(s.label)}</a>`).join(' ／ ')}</p>`
    function update() {
      const c = lesson.companies.find(row => row.ticker === select.value)
      if (!c) return
      const roles = c.chains.map(id=>chainById.get(id)?.short_title ?? lesson.extensions?.find(e=>e.id===id)?.title ?? '延伸研究').join(' ／ ')
      const pending = c.status !== 'ready'
      const lines = pending ? `<p class="valuation-pending" data-valuation-pending="${escapeHTML(c.status)}">${escapeHTML(c.pending_reason)}</p>` : metrics.map(m=>{
        const v=c.metrics[m.id]
        if (!v || v.status !== 'ready' || ![c.price,v.current,v.p25,v.median,v.p75,v.n].every(value=>Number.isFinite(value)&&value>0) || !Number.isFinite(v.percentile) || v.percentile<0 || v.percentile>100) return `<section class="valuation-ruler" data-valuation-metric="${m.id}"><header><h5>${m.name}<small>${m.short}</small></h5><b class="valuation-multiple">—</b></header><p>${escapeHTML(v?.pending_reason ?? '這把尺的資料尚待對帳，暫不畫估值位置。')}</p></section>`
        const rank = v.percentile
        const position = rank<=25?'歷史低段':rank>=75?'歷史高段':'歷史中段'
        return `<section class="valuation-ruler" data-valuation-metric="${m.id}" data-percentile="${rank}"><header><h5>${m.name}<small>${m.short}</small></h5><b class="valuation-multiple">${number(v.current)}<small> 倍</small></b></header><p>${m.question}</p><p><b>${position} · 第 ${rank} 百分位</b>，只與這家公司自己的歷史相比。</p><div class="valuation-track" role="img" aria-label="${escapeHTML(c.name)}${m.name}目前位於自身歷史第${rank}百分位；非買賣訊號"><i class="valuation-band" aria-hidden="true"></i>${[0,25,50,75,100].map(n=>`<i class="valuation-tick" style="left:${n}%" aria-hidden="true"></i>`).join('')}<i class="valuation-marker" style="left:${rank}%" aria-hidden="true"></i><div class="valuation-track-labels" aria-hidden="true"><span>歷史較低</span><span>中位</span><span>歷史較高</span></div></div><div class="valuation-value-grid"><span>25 分位<b>${number(v.p25)}</b></span><span>50 分位<b>${number(v.median)}</b></span><span>75 分位<b>${number(v.p75)}</b></span></div><p class="valuation-sample">${escapeHTML(v.sample_note)}</p></section>`
      }).join('')
      const member=c.research ?? chains.flatMap(chain=>chain.competition.members).find(m=>m.ticker===c.ticker)
      $('#valuationReadout').innerHTML = `<div class="valuation-company"><h4>${escapeHTML(c.name)} <small>${escapeHTML(c.ticker)}</small></h4><p>${escapeHTML(roles)}</p></div><p class="valuation-caption">比較截點 ${weekday(lesson.as_of)}${pending?'':` · 收盤 ${number(c.price)} 元（新台幣）`}。三把尺各自比較，保留分歧、不算總分。</p>${lines}${valuationSensitivity(c,number)}<div class="valuation-question"><h5>第三步：哪份資料，能回答這個價格？</h5><p>${escapeHTML(member?.next_receipt ?? '先補同口徑產品與財報資料，再訂可驗證的期限。')}</p><p><b>重新檢討的條件：</b>${escapeHTML(member?.invalidation ?? '原交易計畫的價格與核心理由分別判斷。')}</p><p>研究問題截點 ${weekday(c.research?.as_of ?? overview.as_of)}。逐股未來獲利與具名市場共識尚未齊備，因此這裡保留「能否做到」的未知，不把敏感度當成共識答案。</p><p><b>操作接回原計畫：</b>價格或核心理由失效，先處理退出；原訂減碼條件成立，先降曝險；其餘才比較候補。<a href="#price-risk">打開進退場流程 ↗</a></p></div>`
    }
    select.addEventListener('change', update)
    document.addEventListener('click', event => {
      const link = event.target.closest('[data-valuation-company]')
      if (!link) return
      select.value = link.dataset.valuationCompany
      update()
    })
    update()
  }

  function renderExtensionResearch() {
    const lesson = overview.valuation_lesson
    if (!lesson?.extensions) return
    for (const extension of lesson.extensions) {
      const target = document.querySelector(`[data-extension-research="${extension.id}"]`)
      if (!target) continue
      target.innerHTML = `<p class="coverage-selection">${escapeHTML(extension.selection)}</p>` + extension.tickers.map(ticker => {
        const c = lesson.companies.find(row=>row.ticker===ticker)
        const r = c?.research
        if (!r) return ''
        return `<details class="coverage-company"><summary><span>${escapeHTML(c.name)} <small>${ticker}</small></span><b>${escapeHTML(r.role.split('：').slice(1).join('：'))}</b></summary><div class="coverage-company-body"><p><b>產品事實：</b>${escapeHTML(r.fact)}</p><p><b>怎麼比長處：</b>${escapeHTML(r.strength)}</p><p><b>尚待查清：</b>${escapeHTML(r.limit)}</p><p><b>下一份成績單：</b>${escapeHTML(r.next_receipt)}</p><p><b>何時重估理由：</b>${escapeHTML(r.invalidation)}</p>${r.history_note?`<p class="coverage-footnote">${escapeHTML(r.history_note)}</p>`:''}<p>${r.sources.map(s=>`<a href="${escapeHTML(s.url)}" target="_blank" rel="noopener noreferrer">${escapeHTML(s.label)} ↗</a>`).join(' ／ ')}</p><a class="coverage-valuation-link" href="#valuation" data-valuation-company="${ticker}">看 ${escapeHTML(c.name)} 的三把尺 ↗</a></div></details>`
      }).join('')
    }
  }

  function renderBreadth() {
    const breadth = overview.market_breadth
    if (!breadth) return
    const sourcesById = new Map(breadth.sources.map((source) => [source.id, source]))
    $('#breadthScope').textContent = breadth.scope
    $('#breadthMarketSignal').textContent = breadth.market_signal
    $('#breadthGates').innerHTML = breadth.filter_steps.map((step, index) => `
      <article>
        <span>${String(index + 1).padStart(2, '0')}</span>
        <b>${escapeHTML(step.label)}</b>
        <small>${escapeHTML(step.question)}</small>
      </article>`).join('')

    $('#budgetRivers').innerHTML = breadth.rivers.map((river, index) => {
      const source = river.source_ids.map((id) => sourcesById.get(id)).find(Boolean)
      const sourceDate = source?.published_on ? weekday(source.published_on) : `查閱 ${weekday(source?.accessed_on ?? breadth.as_of)}`
      return `
        <article class="river-card">
          <i class="river-index" aria-hidden="true">${String(index + 1).padStart(2, '0')}</i>
          <header>
            <span class="river-icon">${breadthIcon(river.icon)}</span>
            <div><small>${escapeHTML(river.dependency)} · ${escapeHTML(river.stage)}</small><h3>${escapeHTML(river.label)}</h3></div>
          </header>
          <div class="river-route">
            <span>誰下單</span><p>${escapeHTML(river.payer)}</p>
            <i aria-hidden="true">↓</i>
            <span>需求怎麼增加</span><p>${escapeHTML(river.trigger)}</p>
            <i aria-hidden="true">↓</i>
            <span>核對什麼資料</span><p>${escapeHTML(river.receipt)}</p>
          </div>
          <p class="river-risk"><b>不能跳過：</b>${escapeHTML(river.risk)}</p>
          ${source ? `<a href="${escapeHTML(source.url)}" target="_blank" rel="noreferrer noopener">${escapeHTML(source.organization)} · ${sourceDate}<span aria-hidden="true">↗</span></a>` : ''}
        </article>`
    }).join('')
  }

  function renderEcosystem() {
    const root = $('#ecosystemNodes')
    root.innerHTML = mapOrder.map((id, index) => {
      const chain = chainById.get(id)
      return `
        <button class="ecosystem-button" type="button" data-map-node data-chain-id="${escapeHTML(chain.id)}"
          data-topology="${escapeHTML(chain.id)}"
          aria-pressed="false" style="--node-accent:${escapeHTML(chain.theme.accent)}">
          <span>${String(index + 1).padStart(2, '0')} / ${escapeHTML(chain.theme.code)}</span>
          <b>${escapeHTML(chain.short_title)}</b>
          <small>${escapeHTML(chain.overview.heat_label)}</small>
        </button>`
    }).join('')

    $$('.ecosystem-button', root).forEach((button) => {
      button.addEventListener('click', () => setActiveChain(button.dataset.chainId, { updateUrl: true }))
    })

    $('#globalConnections').innerHTML = overview.global_edges.map((edge) => `
      <article class="global-edge edge-${escapeHTML(edge.edge_kind)}">
        <span>${escapeHTML(edgeKindLabel[edge.edge_kind] ?? edge.edge_kind)}</span>
        <b>${escapeHTML(chainById.get(edge.from)?.short_title ?? edge.from)}</b>
        <i aria-hidden="true">→</i>
        <b>${escapeHTML(chainById.get(edge.to)?.short_title ?? edge.to)}</b>
        <small>${escapeHTML(edge.label)}</small>
      </article>`).join('')
  }

  function renderTabs() {
    const root = $('#chainTabs')
    root.innerHTML = chains.map((chain) => `
      <button class="chain-tab" id="tab-${escapeHTML(chain.id)}" role="tab" type="button"
        aria-selected="false" aria-controls="chainPanel" tabindex="-1" data-chain-id="${escapeHTML(chain.id)}"
        style="--tab-accent:${escapeHTML(chain.theme.accent)}">
        ${String(chain.series_order).padStart(2, '0')} · ${escapeHTML(chain.short_title)}
      </button>`).join('')

    const tabs = $$('.chain-tab', root)
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => setActiveChain(tab.dataset.chainId, { updateUrl: true }))
      tab.addEventListener('keydown', (event) => {
        const index = tabs.indexOf(tab)
        let next = null
        if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length]
        if (event.key === 'ArrowLeft') next = tabs[(index - 1 + tabs.length) % tabs.length]
        if (event.key === 'Home') next = tabs[0]
        if (event.key === 'End') next = tabs.at(-1)
        if (!next) return
        event.preventDefault()
        setActiveChain(next.dataset.chainId, { updateUrl: true })
        next.focus()
      })
    })
  }

  function claimCard(claim, sourcesById) {
    const kindLabel = claim.kind === 'fact' ? '已查事實' : '研究推論'
    const citedSources = claim.source_ids.map((id) => sourcesById.get(id)).filter(Boolean)
    const dateBasis = claim.kind === 'inference'
      ? '推論截至'
      : citedSources.some((source) => source.published_on === claim.as_of) ? '來源發布' : '查閱截至'
    return `
      <article class="claim-card ${claim.kind === 'inference' ? 'inference' : ''}">
        <div class="claim-meta"><b>${kindLabel}</b><span>${dateBasis} ${weekday(claim.as_of)}</span></div>
        <p>${escapeHTML(claim.text)}</p>
      </article>`
  }

  function flowNode(node, index) {
    return `
      <article class="flow-node" data-map-node>
        <span>第 ${String(index + 1).padStart(2, '0')} 站</span>
        <h5>${escapeHTML(node.label)}</h5>
        <p>${escapeHTML(node.plain)}</p>
        <p class="paid-by"><b>誰付錢</b>${escapeHTML(node.paid_by)}</p>
        <small>要看的指標</small>
        <ul>${node.kpis.map((kpi) => `<li>${escapeHTML(kpi)}</li>`).join('')}</ul>
      </article>`
  }

  function flowEdge(edge, nodesById) {
    return `
      <article class="flow-edge edge-${escapeHTML(edge.edge_kind)}">
        <span>${escapeHTML(edgeKindLabel[edge.edge_kind] ?? edge.edge_kind)}</span>
        <div>
          <b>${escapeHTML(nodesById.get(edge.from)?.label ?? edge.from)}</b>
          <i aria-hidden="true">→</i>
          <b>${escapeHTML(nodesById.get(edge.to)?.label ?? edge.to)}</b>
        </div>
        <p>${escapeHTML(edge.label)}</p>
      </article>`
  }

  function clockCard(item, index) {
    return `
      <article class="clock-card">
        <strong>${String(index + 1).padStart(2, '0')}</strong>
        <span>${escapeHTML(item.stage)}</span>
        <b>${escapeHTML(item.signal)}</b>
        <p>${escapeHTML(item.watch)}</p>
      </article>`
  }

  function glossaryCard(item) {
    return `
      <article class="glossary-card">
        <h5>${escapeHTML(item.term)}</h5>
        <p>${escapeHTML(item.plain)}</p>
        <small><b>別混淆：</b>${escapeHTML(item.dont_confuse)}</small>
      </article>`
  }

  function exampleCard(example) {
    const pending = example.evidence_state === 'mapping-pending'
    const stateLabel = pending ? '待驗映射' : '角色已驗'
    return `
      <article class="example-card ${pending ? 'pending' : ''}">
        <header><h5>${escapeHTML(example.name)}</h5>${example.ticker ? `<code>${escapeHTML(example.ticker)}</code>` : ''}</header>
        <p>${escapeHTML(example.role)}</p>
        <small>${escapeHTML(example.caveat)}</small>
        <span class="evidence-state">${stateLabel}</span>
      </article>`
  }

  function sourceLink(source) {
    const published = source.published_on ? weekday(source.published_on) : '文件未標發布日'
    return `
      <a class="source-link" href="${escapeHTML(source.url)}" target="_blank" rel="noreferrer noopener">
        <span><b>${escapeHTML(source.organization)}｜${escapeHTML(source.title)}</b><br>發布：${published} · 查閱：${weekday(source.accessed_on)} · ${escapeHTML(source.tier)}</span>
        <i aria-hidden="true">↗</i>
      </a>`
  }

  function competitionCard(member, sourcesById, displayOrder, rankingMetric, chain) {
    const activeIndex = receiptStages.findIndex((stage) => stage.id === member.receipt_stage)
    const stage = receiptStages[activeIndex]
    const basisLabel = receiptBasisLabels[member.receipt_basis]
    const citedSources = member.source_ids.map((id) => sourcesById.get(id)).filter(Boolean)
    const seat = displayOrder === 'rank' ? String(member.order).padStart(2, '0') : String.fromCharCode(64 + member.order)
    const orderNote = displayOrder === 'rank' ? '選定集合的同口徑順位' : 'A–C 是研究席位，不是名次'
    const metricLine = displayOrder === 'rank'
      ? `<p class="competition-metric"><span>${escapeHTML(rankingMetric.label)}</span><b>${escapeHTML(rankingMetric.unit)} ${Number(member.ranking_value).toLocaleString('en-US')}</b></p>`
      : ''
    const nodesById = new Map(chain.flow.nodes.map((node) => [node.id, node]))
    const nodeLabels = member.node_ids.map((id) => nodesById.get(id)?.label ?? id).join(' → ')
    const checkpointLabel = member.next_checkpoint_month
      ? `${member.next_checkpoint_month} · ${member.next_checkpoint_label}`
      : member.next_checkpoint_label
    return `
      <article class="competition-card" data-receipt-stage="${escapeHTML(member.receipt_stage)}" data-next-checkpoint-month="${escapeHTML(member.next_checkpoint_month ?? 'undated')}">
        <header>
          <span><i>${seat}</i>${escapeHTML(member.position)}</span>
          <code>${escapeHTML(member.ticker)}</code>
        </header>
        <h5>${escapeHTML(member.name)}</h5>
        <p class="competition-role">${escapeHTML(member.role)}</p>
        ${metricLine}
        <p class="competition-order-note">${orderNote}</p>
        <div class="receipt-rail" aria-label="目前收據位置：${escapeHTML(stage.label)}">
          ${receiptStages.map((item, index) => `<span class="${index === activeIndex ? 'is-current' : ''} ${index < activeIndex ? 'is-passed' : ''}"><i></i><b>${escapeHTML(item.short)}</b></span>`).join('')}
        </div>
        <dl>
          <div><dt>競爭力</dt><dd>${escapeHTML(member.competitive_edge)}</dd></div>
          <div><dt>資料說的是什麼</dt><dd>${escapeHTML(member.receipt_subject)}</dd></div>
          <div><dt>已確認到哪一步</dt><dd>${escapeHTML(basisLabel)}</dd></div>
          <div><dt>所在產業節點</dt><dd>${escapeHTML(nodeLabels)}</dd></div>
          <div><dt>下一個驗證窗口</dt><dd><b>${escapeHTML(checkpointLabel)}</b>${member.next_checkpoint_month ? '對應月格是收據重驗窗口，不是買點。' : '沒有官方日期，不硬套七格月曆。'}</dd></div>
          <div><dt>為何排在此窗口</dt><dd>${escapeHTML(member.why_this_window)}</dd></div>
          <div><dt>為何列入觀察</dt><dd><b>${escapeHTML(stage.label)} · ${escapeHTML(basisLabel)}</b>${escapeHTML(member.why_this_stage)}</dd></div>
          <div><dt>接下來核對什麼</dt><dd>${escapeHTML(member.next_receipt)}</dd></div>
          <div><dt>什麼情況改判斷</dt><dd>${escapeHTML(member.invalidation)}</dd></div>
        </dl>
        <footer>${citedSources.map((source) => `<a href="${escapeHTML(source.url)}" target="_blank" rel="noreferrer noopener">${escapeHTML(source.organization)} · ${source.published_on ? weekday(source.published_on) : `查閱 ${weekday(source.accessed_on)}`}<i aria-hidden="true">↗</i></a>`).join('')}</footer>
      </article>`
  }

  function competitionBoard(chain, sourcesById) {
    const comparisonLabel = chain.competition.display_order === 'rank'
      ? '同口徑排序'
      : chain.competition.mode === 'peer-set' ? '同類產品比較' : '不同供應角色'
    return `
      <section class="competition-block" aria-labelledby="competition-${escapeHTML(chain.id)}">
        <header class="competition-heading">
          <div>
            <span class="block-label">比較公司 ／ 長處、證據與風險</span>
            <h4 id="competition-${escapeHTML(chain.id)}">${escapeHTML(chain.competition.title)}</h4>
          </div>
          <span>${comparisonLabel}</span>
        </header>
        <div class="comparison-boundary">
          <p><b>比較邊界</b>${escapeHTML(chain.competition.comparison_scope)}</p>
          <p><b>閱讀規則</b>${escapeHTML(chain.competition.ranking_rule)}</p>
          ${chain.competition.ranking_metric?.note ? `<p class="comparison-source-note"><b>數字口徑</b><span>${escapeHTML(chain.competition.ranking_metric.note)}</span></p>` : ''}
        </div>
        <div class="competition-grid">${chain.competition.members.map((member) => competitionCard(member, sourcesById, chain.competition.display_order, chain.competition.ranking_metric, chain)).join('')}</div>
      </section>`
  }

  function objectExplainer(chain, nodesById) {
    const visual = chain.visual
    if (!visual) return ''
    const detailId = `objectDetail-${chain.id}`
    return `
      <section class="object-explainer" aria-labelledby="objectTitle-${escapeHTML(chain.id)}">
        <header class="object-heading">
          <div><span class="block-label">看懂產品 ／ 實物拆解</span><h4 id="objectTitle-${escapeHTML(chain.id)}">${escapeHTML(visual.title)}</h4></div>
          <span>${({ cutaway: '剖面圖', 'exploded-stack': '分層拆解', 'route-map': '路徑圖', 'process-line': '製程圖' })[visual.kind] ?? '產品圖解'}</span>
        </header>
        <div class="object-reading-key" aria-label="實物拆解閱讀規則">
          <span class="key-number-rule"><i class="object-key-number" aria-hidden="true">01</i><b>編號</b>可點部位／關卡，不是流程順序</span>
          <span><i class="path-key-line is-solid" aria-hidden="true"></i><b>實線</b>主要實物流</span>
          <span><i class="path-key-line is-dashed" aria-hidden="true"></i><b>虛線</b>可選／支援／規格路徑</span>
          <small class="key-note">依圖說與說明清單判讀。</small>
        </div>
        <div class="object-layout">
          <figure class="object-figure">
            <div class="object-stage">
              <img src="${escapeHTML(visual.render_asset)}" data-geometry-asset="${escapeHTML(visual.asset)}"
                alt="${escapeHTML(visual.alt)}" width="800" height="800" decoding="async">
              <div class="object-hotspots" aria-label="實物拆解圖層定位">
                ${visual.layers.map((layer, index) => `
                  <button type="button" data-object-layer="${escapeHTML(layer.id)}" aria-controls="${escapeHTML(detailId)}"
                    aria-label="查看第 ${index + 1} 層：${escapeHTML(layer.label)}"
                    style="--hotspot-x:${layer.hotspot.x}%;--hotspot-y:${layer.hotspot.y}%">${index + 1}</button>`).join('')}
              </div>
            </div>
            <figcaption>${escapeHTML(visual.caption)}</figcaption>
          </figure>
          <div class="object-copy">
            <div class="object-layer-list" role="tablist" aria-label="選擇實物層">
              ${visual.layers.map((layer, index) => `
                <button type="button" role="tab" data-object-layer="${escapeHTML(layer.id)}" aria-selected="false"
                  aria-controls="${escapeHTML(detailId)}" tabindex="${index === 0 ? '0' : '-1'}">
                  <span>${String(index + 1).padStart(2, '0')}</span><b>${escapeHTML(layer.label)}</b><small>${escapeHTML(layer.microcopy)}</small>
                </button>`).join('')}
            </div>
            <aside class="object-detail" id="${escapeHTML(detailId)}" role="tabpanel" tabindex="0"></aside>
          </div>
        </div>
      </section>`
  }

  function setupObjectExplainer(chain, nodesById) {
    if (!chain.visual) return
    const root = $('.object-explainer', panel)
    const controls = $$('[data-object-layer]', root)
    const tabs = $$('.object-layer-list [data-object-layer]', root)
    const detail = $('.object-detail', root)
    const layerById = new Map(chain.visual.layers.map((layer) => [layer.id, layer]))
    const select = (id) => {
      const layer = layerById.get(id)
      if (!layer) return
      controls.forEach((control) => {
        const selected = control.dataset.objectLayer === id
        control.classList.toggle('is-active', selected)
        if (control.getAttribute('role') === 'tab') {
          control.setAttribute('aria-selected', String(selected))
          control.tabIndex = selected ? 0 : -1
        }
      })
      const nodes = layer.node_ids.map((nodeId) => nodesById.get(nodeId)).filter(Boolean)
      const payers = [...new Set(nodes.map((node) => node.paid_by))]
      const kpis = [...new Set(nodes.flatMap((node) => node.kpis))]
      detail.setAttribute('aria-label', `${layer.label} 的付款者與驗證指標`)
      detail.innerHTML = `
        <span>ACTIVE LAYER / ${escapeHTML(layer.label)}</span>
        <p>${escapeHTML(layer.microcopy)}</p>
        <div><b>誰付錢</b><p>${escapeHTML(payers.join('／'))}</p></div>
        <div><b>下一張收據</b><p>${kpis.map((item) => `<em>${escapeHTML(item)}</em>`).join('')}</p></div>`
    }
    controls.forEach((control) => control.addEventListener('click', () => select(control.dataset.objectLayer)))
    tabs.forEach((tab) => {
      tab.addEventListener('keydown', (event) => {
        const index = tabs.indexOf(tab)
        let next = null
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length]
        if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = tabs[(index - 1 + tabs.length) % tabs.length]
        if (event.key === 'Home') next = tabs[0]
        if (event.key === 'End') next = tabs.at(-1)
        if (!next) return
        event.preventDefault()
        select(next.dataset.objectLayer)
        next.focus()
      })
    })
    select(chain.visual.layers[0].id)
  }

  function renderPanel(chain) {
    const nodesById = new Map(chain.flow.nodes.map((node) => [node.id, node]))
    const sourcesById = new Map(chain.sources.map((source) => [source.id, source]))
    const teaching = chain.teaching
    document.documentElement.style.setProperty('--chain-accent', chain.theme.accent)
    panel.setAttribute('aria-labelledby', `tab-${chain.id}`)
    panel.innerHTML = `
      <header class="panel-head">
        <div class="panel-code">${escapeHTML(chain.theme.code)}</div>
        <div>
          <span class="block-label">產業 ${String(chain.series_order).padStart(2, '0')} ／ 延伸研究素材</span>
          <h3>${escapeHTML(chain.title)}</h3>
          <p class="panel-kicker">${escapeHTML(chain.kicker)}</p>
          <div class="status-row">
            <span class="heat">${escapeHTML(chain.overview.heat_label)}</span>
            <span>截至 ${weekday(chain.as_of)}</span>
            <span>${({ reviewed: '教材已審', provisional: '初步研究', stale: '待重驗' })[chain.status] ?? '待重驗'}</span>
            <span>非股價排行</span>
          </div>
        </div>
      </header>

      <section class="lesson-brief" aria-label="三十秒先懂這門生意">
        <div class="lesson-opening"><span class="block-label">30 秒先懂 ／ 這門生意在做什麼</span><p>${escapeHTML(chain.overview.plain)}</p><small><b>股價會在意什麼？</b>${escapeHTML(chain.overview.why_it_matters)}</small></div>
        <aside class="lesson-analogy"><span>從生活想起</span><p>${escapeHTML(teaching.analogy.image)}</p><small>${escapeHTML(teaching.analogy.limit)}</small></aside>
      </section>
      <nav class="lesson-nav" aria-label="本堂講解路線"><a href="#objectTitle-${escapeHTML(chain.id)}">01 看懂產品</a><a href="#economics-${escapeHTML(chain.id)}">02 算懂生意</a><a href="#competition-${escapeHTML(chain.id)}">03 比較公司</a><a href="#exercise-${escapeHTML(chain.id)}">04 換你判斷</a></nav>

      ${objectExplainer(chain, nodesById)}

      <section class="learning-block">
        <div>
          <span class="block-label">這堂課學完，你能做到</span>
          <h4>自己畫一張產業圖</h4>
        </div>
        <ol>${teaching.learning_objectives.map((item) => `<li>${escapeHTML(item)}</li>`).join('')}</ol>
      </section>

      <section class="flow-block" aria-labelledby="flow-${escapeHTML(chain.id)}">
        <span class="block-label">交易關係 ／ 誰付錢、誰交貨</span>
        <h4 id="flow-${escapeHTML(chain.id)}">一筆訂單，經過哪些公司？</h4>
        <div class="flow-track">${chain.flow.nodes.map(flowNode).join('')}</div>
        <div class="flow-legend" aria-label="關係類型圖例">
          ${Object.entries(edgeKindLabel).map(([kind, label]) => `<span class="edge-${kind}">${escapeHTML(label)}</span>`).join('')}
        </div>
        <div class="edge-ledger">${chain.flow.edges.map((edge) => flowEdge(edge, nodesById)).join('')}</div>
      </section>

      <section class="teaching-block" id="economics-${escapeHTML(chain.id)}">
        <div class="teaching-heading">
          <div><span class="block-label">算懂生意 ／ 公司怎麼多賺錢</span><h4>誰下單、賣什麼、利潤留多少</h4></div>
          <span class="teaching-badge">教學框架／非公司指引</span>
        </div>
        <div class="economics-grid">
          <article><span>誰直接付錢</span><p>${escapeHTML(teaching.economics.buyer)}</p></article>
          <article><span>需求從哪裡來</span><p>${escapeHTML(teaching.economics.end_demand)}</p></article>
          <article><span>按什麼單位收費</span><p>${escapeHTML(teaching.economics.value_unit)}</p></article>
          <article><span>哪個環節最難補上</span><p>${escapeHTML(teaching.economics.scarce_asset)}</p></article>
          <article><span>能不能把價格賣好</span><p>${escapeHTML(teaching.economics.pricing_power_test)}</p></article>
          <article><span>營收怎麼變成獲利</span><p>${escapeHTML(teaching.economics.margin_bridge)}</p></article>
          <article><span>錢先墊在哪裡</span><p>${escapeHTML(teaching.economics.working_capital)}</p></article>
        </div>
      </section>

      <section class="clock-block">
        <span class="block-label">從接單到收款</span>
        <h4>現在做到哪一步，下一步要查什麼？</h4>
        <div class="clock-track">${teaching.recognition_clock.map(clockCard).join('')}</div>
      </section>

      <span class="block-label">資料與判斷 ／ 每項都有資料日期</span>
      <div class="claim-grid">${chain.current_claims.map((claim) => claimCard(claim, sourcesById)).join('')}</div>

      ${competitionBoard(chain, sourcesById)}

      <section class="glossary-exercise-grid">
        <div class="glossary-block">
          <span class="block-label">常見名詞 ／ 中文先讀</span>
          <h4>看新聞時，分得清這些名詞</h4>
          <div class="glossary-grid">${teaching.glossary.map(glossaryCard).join('')}</div>
        </div>
        <article class="exercise-card" id="exercise-${escapeHTML(chain.id)}">
          <span>換你判斷 ／ ${chain.id === 'two-nanometer' ? '年報判讀練習，依下列來源核對' : '以下為教學假設'}</span>
          <h4>${escapeHTML(teaching.class_exercise.scenario)}</h4>
          <p class="exercise-question">${escapeHTML(teaching.class_exercise.question)}</p>
          <ul>${teaching.class_exercise.clues.map((clue) => `<li>${escapeHTML(clue)}</li>`).join('')}</ul>
          <button class="reveal-answer" type="button" aria-expanded="false" aria-controls="exerciseAnswer">揭曉答案</button>
          <div class="exercise-answer" id="exerciseAnswer" hidden>
            <b>${escapeHTML(teaching.class_exercise.answer)}</b>
            <p>${escapeHTML(teaching.class_exercise.why)}</p>
          </div>
        </article>
      </section>

      <div class="analysis-grid">
        <section class="wave-board">
          <h4>候選波段要盯什麼</h4>
          <div class="wave-row"><b>追蹤哪門生意</b><p>${escapeHTML(chain.wave.subject)}</p></div>
          <div class="wave-row"><b>需求變化</b><p>${escapeHTML(chain.wave.trigger)}</p></div>
          <div class="wave-row"><b>卡在哪裡</b><p>${escapeHTML(chain.wave.bottleneck)}</p></div>
          <div class="wave-row"><b>下一份驗證資料</b><p>${escapeHTML(chain.wave.next_receipt)}</p></div>
          <div class="wave-row"><b>股價已反映多少</b><p>${escapeHTML(chain.wave.priced_in_question)}</p></div>
          <div class="wave-row"><b>何時改判斷</b><p>${escapeHTML(chain.wave.invalidation)}</p></div>
        </section>
        <aside class="episode-angle">
          <span>課後延伸 ／ Podcast</span>
          <h4>${escapeHTML(chain.episode_angle.question)}</h4>
          <p><b>同層比較：</b>${escapeHTML(chain.episode_angle.comparison)}</p>
          <p><b>不能越線：</b>${escapeHTML(chain.episode_angle.boundary)}</p>
        </aside>
      </div>

      <section class="examples-block">
        <span class="block-label">公司角色對照</span>
        <h4>把公司放回正確的位置</h4>
        <div class="example-grid">${chain.examples.map(exampleCard).join('')}</div>
      </section>

      <section class="misconceptions-block">
        <span class="block-label">容易混淆的地方</span>
        <h4>最容易講錯的地方</h4>
        <ol class="misconception-list">${chain.misconceptions.map((item) => `<li>${escapeHTML(item)}</li>`).join('')}</ol>
      </section>

      <section class="sources-block">
        <span class="block-label">原始文件 ／ 展開查證</span>
        <h4>這一頁的證據入口</h4>
        <div class="source-list">${chain.sources.map(sourceLink).join('')}</div>
      </section>`

    setupObjectExplainer(chain, nodesById)

    const reveal = $('.reveal-answer', panel)
    const answer = $('#exerciseAnswer', panel)
    reveal?.addEventListener('click', () => {
      const expanded = reveal.getAttribute('aria-expanded') === 'true'
      reveal.setAttribute('aria-expanded', String(!expanded))
      reveal.textContent = expanded ? '揭曉答案' : '收起答案'
      answer.hidden = expanded
    })
  }

  function updateEcosystemNote(chain) {
    const edges = currentEdges(chain.id)
    const labels = edges.map((edge) => {
      const otherId = edge.from === chain.id ? edge.to : edge.from
      const direction = edge.from === chain.id ? '輸出到' : '接收自'
      return `${direction} ${chainById.get(otherId)?.short_title ?? otherId}：${edge.label}`
    })
    $('#ecosystemNote').textContent = labels.length ? labels.join(' ｜ ') : `${chain.short_title} 尚無跨鏈連線`
  }

  function setActiveChain(id, { updateUrl = false } = {}) {
    const chain = chainById.get(id)
    if (!chain) return
    activeChainId = id
    renderPanel(chain)
    updateEcosystemNote(chain)
    const classroomTitle = $('#classroomTitle')
    if (classroomTitle) classroomTitle.textContent = `${String(chain.series_order).padStart(2, '0')}｜${chain.title}`

    $$('.chain-tab').forEach((tab) => {
      const selected = tab.dataset.chainId === id
      tab.setAttribute('aria-selected', String(selected))
      tab.tabIndex = selected ? 0 : -1
    })
    $$('.ecosystem-button').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.chainId === id))
    })

    if (updateUrl && window.history?.replaceState) {
      const url = new URL(window.location.href)
      url.searchParams.set('chain', id)
      window.history.replaceState({}, '', url)
    }
  }

  function renderDrivers() {
    const fundamentalRoot = $('#fundamentalDriverButtons')
    const priceRoot = $('#priceLayerButtons')
    const readout = $('#driverReadout')
    const groups = [
      { root: fundamentalRoot, layer: '基本面引擎', drivers: overview.price_framework.fundamental_drivers },
      { root: priceRoot, layer: '股價反應', drivers: overview.price_framework.price_layer },
    ]
    $('#receiptBridge').textContent = overview.price_framework.receipt_bridge

    groups.forEach(({ root, layer, drivers }) => {
      root.innerHTML = drivers.map((driver, index) => `
        <button class="driver-button" type="button" id="driver-${escapeHTML(driver.id)}"
          aria-pressed="false" aria-controls="driverReadout" tabindex="${index === 0 ? '0' : '-1'}"
          data-driver-id="${escapeHTML(driver.id)}" data-driver-layer="${escapeHTML(layer)}">${escapeHTML(driver.label)}</button>`).join('')
    })

    const drivers = [...overview.price_framework.fundamental_drivers, ...overview.price_framework.price_layer]
    const buttons = $$('.driver-button')
    const select = (button) => {
      const driver = drivers.find((item) => item.id === button.dataset.driverId)
      buttons.forEach((item) => {
        const selected = item === button
        item.setAttribute('aria-pressed', String(selected))
      })
      readout.setAttribute('aria-labelledby', button.id)
      readout.innerHTML = `<span>${escapeHTML(button.dataset.driverLayer)} · ${escapeHTML(driver.label)} ／ 要核對的資料</span><p>${escapeHTML(driver.question)}</p>`
    }

    groups.forEach(({ root }) => {
      const groupButtons = $$('.driver-button', root)
      groupButtons.forEach((button) => {
        button.addEventListener('click', () => select(button))
        button.addEventListener('keydown', (event) => {
          const index = groupButtons.indexOf(button)
          let next = null
          if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = groupButtons[(index + 1) % groupButtons.length]
          if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = groupButtons[(index - 1 + groupButtons.length) % groupButtons.length]
          if (event.key === 'Home') next = groupButtons[0]
          if (event.key === 'End') next = groupButtons.at(-1)
          if (!next) return
          event.preventDefault()
          select(next)
          next.focus()
        })
      })
    })
    select(buttons[0])
  }

  function renderLadder() {
    $('#validationLadder').innerHTML = overview.validation_ladder.map((item) => `
      <article class="ladder-card">
        <strong>${String(item.stage).padStart(2, '0')}</strong>
        <h3>${escapeHTML(item.label)}</h3>
        <p>${escapeHTML(item.receipt)}</p>
        <small>${escapeHTML(item.risk)}</small>
      </article>`).join('')
  }

  function renderReceiptCalendar() {
    const calendar = overview.receipt_calendar
    if (!calendar) return
    $('#calendarScopeNote').textContent = calendar.scope
    const sourcesById = new Map((calendar.sources ?? []).map((source) => [source.id, source]))
    const roleLabels = {
      'partially-settled': '部分結清',
      'live-checkpoint': '現在檢查',
      'future-window': '未來窗口',
      settled: '已結清',
    }
    const certaintyLabels = {
      'confirmed-event': '官方已公告',
      'rule-window': '法規／週期窗',
      undetermined: '日期待公告',
    }
    const cadenceLabels = {
      monthly: '月',
      quarterly: '季',
      'project-milestone': '專案里程碑',
      'annual-backlog': '年度／在手訂單',
      'annual-event': '年度事件',
    }
    const activation = calendar.activation_gate
    const activationStatusLabels = { 'not-evaluated': '未計算', active: '已發動', inactive: '未發動' }
    $('#activationContract').innerHTML = `
      <span>價量篩選 ／ ${escapeHTML(activation.label)}</span>
      <div class="activation-contract-body">
        <div class="activation-contract-rule">
          <b>${escapeHTML(activationStatusLabels[activation.status] ?? activation.status)}</b>
          <p>${escapeHTML(activation.rule)}</p>
        </div>
        <dl class="activation-contract-notes">
          <div><dt>資料缺口規則</dt><dd>${escapeHTML(activation.unavailable_policy)}</dd></div>
          <div><dt>歷史驗證邊界</dt><dd>${escapeHTML(activation.method_note)}</dd></div>
        </dl>
      </div>`

    const tabs = $('#receiptMonthTabs')
    const panel = $('#receiptCalendarPanel')
    const renderMonth = (month) => {
      const selectedTab = tabs.querySelector(`[data-receipt-month="${month.month}"]`)
      $$('.month-tab', tabs).forEach((tab) => {
        const selected = tab === selectedTab
        tab.setAttribute('aria-selected', String(selected))
        tab.tabIndex = selected ? 0 : -1
      })
      panel.setAttribute('aria-labelledby', selectedTab?.id ?? '')
      panel.innerHTML = `
        <header class="calendar-month-head">
          <div>
            <span>${escapeHTML(month.month)} / ${escapeHTML(roleLabels[month.role] ?? month.role)}</span>
            <h3>${escapeHTML(month.label)}</h3>
          </div>
          <dl>
            <div><dt>市場在交易</dt><dd>${escapeHTML(month.market_is_pricing)}</dd></div>
            <div><dt>為何是現在</dt><dd>${escapeHTML(month.why_now)}</dd></div>
          </dl>
        </header>
        <div class="calendar-entry-grid">
          ${month.entries.map((entry) => {
            const chain = chainById.get(entry.chain_id)
            const cited = entry.source_ids.map((id) => sourcesById.get(id)).filter(Boolean)
            if (entry.no_receipt_reason) return `
              <article class="calendar-entry is-empty" data-chain-id="${escapeHTML(entry.chain_id)}" data-calendar-month="${escapeHTML(month.month)}">
                <header><span>${escapeHTML(chain?.short_title ?? entry.chain_id)}</span><b>${escapeHTML(cadenceLabels[entry.cadence] ?? entry.cadence)}</b></header>
                <h4>本月未排入代表性共同收據</h4>
                <p>${escapeHTML(entry.no_receipt_reason)}</p>
                <dl class="entry-timing-link">
                  <div><dt>這條鏈在交易什麼</dt><dd>${escapeHTML(chain?.wave?.trigger ?? chain?.wave?.subject ?? '')}</dd></div>
                  <div><dt>為何本月留白</dt><dd>${escapeHTML(entry.why_this_month)}</dd></div>
                </dl>
              </article>`
            const due = entry.due_on ? weekday(entry.due_on) : entry.due_rule
            const ladder = overview.validation_ladder.find((item) => item.stage === entry.ladder_stage)
            const isProxy = !entry.consistent_with_chain_wave
            const dueLabel = entry.ladder_stage === 0 ? '題材觀察日' : isProxy ? '代理截點' : '收據截止'
            const isMonthlyRevenueHistoryScope = entry.cadence === 'monthly'
            return `
              <article class="calendar-entry ${isProxy ? 'is-proxy' : 'is-chain-receipt'}" data-chain-id="${escapeHTML(entry.chain_id)}" data-calendar-month="${escapeHTML(month.month)}" data-ladder-stage="${escapeHTML(entry.ladder_stage)}" data-receipt-role="${isProxy ? 'proxy' : 'chain'}">
                <header>
                  <span>${escapeHTML(chain?.short_title ?? entry.chain_id)}</span>
                  <b>${escapeHTML(cadenceLabels[entry.cadence] ?? entry.cadence)}</b>
                </header>
                <div class="entry-stage"><i>${String(entry.ladder_stage).padStart(2, '0')}</i><em>${escapeHTML(ladder?.label ?? '待驗')}</em><span class="calendar-certainty">${escapeHTML(certaintyLabels[entry.certainty] ?? entry.certainty)}</span><span class="receipt-role">${isProxy ? '代理觀察點' : '鏈級收據'}</span></div>
                <h4>${escapeHTML(entry.title)}</h4>
                <p class="entry-due"><b>${escapeHTML(dueLabel)}</b>${escapeHTML(due)}</p>
                <dl class="entry-timing-link">
                  <div><dt>這條鏈在交易什麼</dt><dd>${escapeHTML(chain?.wave?.trigger ?? chain?.wave?.subject ?? '')}</dd></div>
                  <div><dt>為何排在這個月</dt><dd>${escapeHTML(entry.why_this_month)}</dd></div>
                </dl>
                <p class="history-coverage ${isMonthlyRevenueHistoryScope ? 'is-covered' : 'is-outside'}"><b>歷史壓測</b>${isMonthlyRevenueHistoryScope
                  ? '本格的「台股公司層月營收 checkpoint」符合本次研究口徑；只支持描述性重驗，不支持進場。'
                  : '本格屬展會、季報、產品節點或跨市場事件，未納入本次月營收歷史壓測。'}</p>
                <p class="entry-receipt"><b>鏈別驗證角度 / ${escapeHTML(chain?.short_title ?? entry.chain_id)}</b>${escapeHTML(entry.receipt)}</p>
                ${isProxy ? `<aside class="proxy-boundary"><b>為何不能當成該鏈買點</b><p>${escapeHTML(entry.divergence_reason)}</p><small>真正等的鏈級收據：${escapeHTML(chain?.wave?.next_receipt ?? '待公司 IR 公告')}</small></aside>` : ''}
                <dl>
                  <div><dt>收據到了，研究升哪一層</dt><dd>${escapeHTML(entry.upgrade_if)}</dd></div>
                  <div><dt>這條鏈哪裡失效</dt><dd>${escapeHTML(chain?.wave?.invalidation ?? entry.withdraw_if)}</dd></div>
                  <div><dt>共通降級規則</dt><dd>${escapeHTML(entry.withdraw_if)}</dd></div>
                </dl>
                ${cited.length ? `<footer>${cited.map((source) => `<a href="${escapeHTML(source.url)}" target="_blank" rel="noreferrer noopener">${escapeHTML(source.organization)} ↗</a>`).join('')}</footer>` : ''}
              </article>`
          }).join('')}
        </div>`
    }

    tabs.innerHTML = calendar.months.map((month, index) => `
      <button class="month-tab" id="receipt-tab-${escapeHTML(month.month)}" type="button" role="tab"
        aria-selected="false" aria-controls="receiptCalendarPanel" tabindex="${index === 0 ? '0' : '-1'}"
        data-receipt-month="${escapeHTML(month.month)}">
        <small>${escapeHTML(month.month.slice(0, 4))}</small>
        <strong>${escapeHTML(month.month.slice(5))}</strong>
        <span>${escapeHTML(month.label)}</span>
      </button>`).join('')

    const select = (button, { focus = false } = {}) => {
      const month = calendar.months.find((item) => item.month === button.dataset.receiptMonth)
      if (!month) return
      renderMonth(month)
      if (focus) button.focus()
    }
    const buttons = $$('.month-tab', tabs)
    buttons.forEach((button, index) => {
      button.addEventListener('click', () => select(button))
      button.addEventListener('keydown', (event) => {
        let next = null
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = buttons[(index + 1) % buttons.length]
        if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = buttons[(index - 1 + buttons.length) % buttons.length]
        if (event.key === 'Home') next = buttons[0]
        if (event.key === 'End') next = buttons.at(-1)
        if (!next) return
        event.preventDefault()
        select(next, { focus: true })
      })
    })
    select(buttons.find((button) => button.dataset.receiptMonth === calendar.as_of.slice(0, 7)) ?? buttons[0])

    const audit = overview.research_status ?? calendar.research_status
    if (!audit) return
    const statusLabels = { blocked: '未通過', rejected: '未通過', pending: '待重跑', passed: '已通過', 'descriptive-only': '可描述／不可當策略' }
    const metric = (value) => `${Number(value) >= 0 ? '+' : ''}${Number(value).toFixed(4)}pp`
    $('#historyAuditBody').innerHTML = `
      <div class="audit-verdict">
        <span>${escapeHTML(statusLabels[audit.status] ?? audit.status)}</span>
        <p>${escapeHTML(audit.public_conclusion)}</p>
      </div>
      <div class="audit-method">
        <span>全市場研究第二版 ／ ${escapeHTML(weekday(audit.study.as_of))}</span>
        <p><b>${escapeHTML(audit.study.universe)}</b>${escapeHTML(audit.study.method)}</p>
        <small>比較基準：${escapeHTML(audit.study.benchmark)} · ${escapeHTML(audit.study.method_status)}</small>
        <div class="audit-sample-window"><b>歷史樣本期 ≠ 前瞻月曆</b><span>${escapeHTML(audit.study.sample_window)}</span></div>
        <div class="audit-effect-scope"><b>效果樣本切分</b><span>保留 2025 年起的樣本作後段驗證；下方全期可用樣本另列，兩個分母分開看。</span></div>
      </div>
      <div class="audit-horizons" aria-label="歷史樣本三個觀察期限">
        ${audit.horizons.map((horizon) => `
          <article>
            <header>
              <div class="audit-horizon-title"><b>${horizon.sessions} 個交易日</b><span class="audit-holdout-label">2025 年起驗證樣本</span></div>
              <span class="audit-holdout-sample">效果分母：${Number(horizon.holdout_n_obs).toLocaleString('en-US')} 筆正動能股票－月份觀測</span>
              <span class="audit-paired-checkpoints">可配對觀察日：1M ${horizon.one_month.paired_dates}／3M ${horizon.three_month.paired_dates}</span>
            </header>
            <dl>
              <div><dt>單月營收年增率分組差</dt><dd><b>${metric(horizon.one_month.paired_difference_pp)}</b><span>差為正 ${horizon.one_month.positive_date_rate_pct}% · ${horizon.one_month.paired_dates} 個可配對觀察日</span></dd></div>
              <div><dt>近三月營收年增率分組差</dt><dd><b>${metric(horizon.three_month.paired_difference_pp)}</b><span>差為正 ${horizon.three_month.positive_date_rate_pct}% · ${horizon.three_month.paired_dates} 個可配對觀察日</span></dd></div>
            </dl>
            <div class="audit-full-sample">
              <b>全期可用樣本（與上方效果分母分開）</b>
              <span>${horizon.n_dates} 個觀察日 · ${Number(horizon.n_obs).toLocaleString('en-US')} 筆股票－月份觀測 · ${Number(horizon.unique_stocks).toLocaleString('en-US')} 檔股票</span>
            </div>
          </article>`).join('')}
      </div>
      <div class="audit-counter">
        <b>為什麼數字是正的，還是不能當買點？</b>
        ${audit.counter_evidence.map((item, index) => `<article><span>${String(index + 1).padStart(2, '0')}</span><p>${escapeHTML(item)}</p></article>`).join('')}
      </div>
      <div class="audit-next">
        <b>研究界線</b>
        <ol>${audit.limits.map((item) => `<li>${escapeHTML(item)}</li>`).join('')}</ol>
        <div class="audit-source-links">
          ${audit.data_sources.map((source) => `<a href="${escapeHTML(source.url)}" target="_blank" rel="noreferrer noopener">${escapeHTML(source.dataset)} ↗</a>`).join('')}
          <a href="${escapeHTML(audit.study.artifact_href)}">方法、規格與完整結果 →</a>
        </div>
        <small>Spec ${escapeHTML(audit.study.spec_sha256.slice(0, 12))}… · ${escapeHTML(Array.isArray(audit.reviewed_by) ? audit.reviewed_by.join(' × ') : audit.reviewed_by)} · ${weekday(audit.reviewed_on)}</small>
      </div>`
  }

  function renderSeries() {
    $('#seriesRoadmap').innerHTML = chains.map((chain) => `
      <article class="series-row" style="--row-accent:${escapeHTML(chain.theme.accent)}">
        <span class="order">${String(chain.series_order).padStart(2, '0')}</span>
        <b>${escapeHTML(chain.short_title)}</b>
        <p>${escapeHTML(chain.episode_angle.question)}</p>
        <button type="button" data-series-chain="${escapeHTML(chain.id)}">打開這條鏈</button>
      </article>`).join('')
    $$('[data-series-chain]').forEach((button) => {
      button.addEventListener('click', () => {
        setActiveChain(button.dataset.seriesChain, { updateUrl: true })
        $('#map').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      })
    })

    const candidate = chains[0]
    $('#episodeCandidateTitle').textContent = candidate.title
    $('#episodeCandidateQuestion').textContent = candidate.episode_angle.question
    $('.episode-51-callout').style.borderLeftColor = candidate.theme.accent
    $('.episode-51-callout > span').style.textDecorationColor = candidate.theme.accent
  }

  function setupTheme() {
    const button = $('#themeToggle')
    const meta = $('meta[name="theme-color"]')
    const update = () => {
      const light = document.documentElement.dataset.theme === 'light'
      button.setAttribute('aria-pressed', String(light))
      $('.theme-label', button).textContent = light ? '切換控制台模式' : '切換暖紙模式'
      $('.theme-label', button).dataset.shortLabel = light ? '控制台' : '暖紙'
      button.setAttribute('aria-label', light ? '切換控制台模式' : '切換暖紙模式')
      meta?.setAttribute('content', light ? '#D2B39D' : '#17161C')
    }
    button.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'
      document.documentElement.dataset.theme = next
      try { localStorage.setItem('jiucai-industry-map-theme-v2', next) } catch {}
      update()
    })
    update()
  }

  function setupClassroom() {
    const toggle = $('#classroomToggle')
    const bar = $('#classroomBar')
    const setMode = (enabled) => {
      document.body.classList.toggle('classroom-mode', enabled)
      toggle.setAttribute('aria-pressed', String(enabled))
      toggle.setAttribute('aria-label', enabled ? '關閉圖庫投影' : '開啟圖庫投影')
      bar.setAttribute('aria-hidden', String(!enabled))
      if (enabled) {
        $('#map').scrollIntoView({ behavior: 'auto' })
        panel.focus({ preventScroll: true })
      }
    }
    const step = (delta) => {
      const index = chains.findIndex((chain) => chain.id === activeChainId)
      const next = chains[(index + delta + chains.length) % chains.length]
      setActiveChain(next.id, { updateUrl: true })
      panel.scrollTo({ top: 0, behavior: 'auto' })
    }
    toggle.addEventListener('click', () => setMode(!document.body.classList.contains('classroom-mode')))
    $('#classroomExit').addEventListener('click', () => setMode(false))
    $('#classroomPrev').addEventListener('click', () => step(-1))
    $('#classroomNext').addEventListener('click', () => step(1))
    addEventListener('keydown', (event) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')
      if (!typing && !event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'p') {
        event.preventDefault()
        setMode(!document.body.classList.contains('classroom-mode'))
      }
      if (event.key === 'Escape' && document.body.classList.contains('classroom-mode')) setMode(false)
    })
  }

  function setupProgress() {
    const bar = $('#readingProgress')
    const update = () => {
      const limit = document.documentElement.scrollHeight - window.innerHeight
      const ratio = limit <= 0 ? 0 : Math.min(1, window.scrollY / limit)
      bar.style.width = `${ratio * 100}%`
    }
    addEventListener('scroll', update, { passive: true })
    addEventListener('resize', update)
    update()
  }

  function init() {
    $$('[data-demand-answer]').forEach((button) => {
      button.addEventListener('click', () => {
        $$('[data-demand-answer]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)))
        const answer = $('#lecturePollAnswer')
        answer.textContent = `${button.dataset.demandAnswer === '100' ? '答對了。' : '先選定計算口徑。'}最終採購是 100 億；16＋6＋5＋7＝34 億已含在其中。研究個別供應商時可以各看營收，估最終需求時同一筆錢只計一次。以上全部是教學假設。`
        answer.hidden = false
      })
    })
    $('#heroAsOf').textContent = `六鏈教材截至 ${weekday(overview.as_of)}`
    $('#footerAsOf').textContent = weekday(overview.as_of)
    $('#scopeText').textContent = overview.scope
    $('#priceFormula').textContent = overview.price_framework.formula
    renderBreadth()
    renderEcosystem()
    renderTabs()
    renderDrivers()
  renderValuationDesk()
  renderExtensionResearch()
    renderLadder()
    renderReceiptCalendar()
    renderSeries()
    setupTheme()
    setupClassroom()
    setupProgress()

    const requested = new URL(window.location.href).searchParams.get('chain')
    setActiveChain(chainById.has(requested) ? requested : chains[0].id)
  }

  init()
})()
