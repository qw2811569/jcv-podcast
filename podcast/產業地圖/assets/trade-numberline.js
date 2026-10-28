(() => {
  'use strict'
  const lesson = document.querySelector('#price-risk')
  if (!lesson) return
  const scenarios = {
    plan: { entry: 100, price: 100, marker: '假設進場', title: '條件確認，再談進場', text: '先寫整理區上緣、失效線與理由；收盤確認突破後，下一交易時段用可成交價格重算。這裡假設成交 100 元，只示範算術。實際成交若是 101，計畫風險就變成 7 元，原本的進場判斷要重算。' },
    follow: { entry: 100, price: 112, marker: '假設第一停利', title: '先按計畫停利，餘額沿趨勢管理', text: '本例假設 112 元先停利一半；剩餘部位依後續「已確認」的波段低點提高退出線，只向上收緊。2R 與一半是教學選項，非最佳解；加碼須重算整筆風險，收據改善也不自動加碼。' },
    fail: { entry: 100, price: 94, marker: '觸及退出線', title: '價格風險成立，按原規則退出', text: '本例盤中觸及或低於 94 元，價格風險獨立觸發退出，即使營收仍成長也照原規則處理。跳空到 90 或跌停無成交，實際損失可能超過 6 元／股；94 是觸發價，成交依流動性與券商規則。' },
    chase: { entry: 106, price: 106, marker: '假設追到這裡', title: '價格空間縮小，這筆先等待', text: '若改在 106 元新進場，失效線仍 94、第一停利仍 112：潛在報酬 6 元，計畫風險 12 元，只剩 0.5 倍，未達本例事前設定的 2 倍門檻。數線仍以原計畫 1R＝6 元標示；這筆新單的風險另算，別把停損下移來湊條件。' },
  }
  const buttons = [...lesson.querySelectorAll('[data-trade-scenario]')]
  const select = (id) => {
    const state = scenarios[id]
    if (!state) return
    buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.tradeScenario === id)))
    lesson.dataset.scenario = id
    lesson.querySelector('#tradeRatio').textContent = `${((112 - state.entry) / (state.entry - 94)).toFixed(1)}倍`
    lesson.querySelector('#tradeCalculation').textContent = `(112−${state.entry}) ÷ (${state.entry}−94)`
    lesson.querySelector('#tradeVerdict').textContent = state.title
    lesson.querySelector('#tradeExplanation').textContent = state.text
    const marker = lesson.querySelector('#tradeMarker')
    marker.style.setProperty('--position', `${6 + ((state.price - 94) / 24) * 88}%`)
    marker.dataset.edge = state.price === 94 ? 'left' : ''
    lesson.querySelector('#tradeMarkerLabel').textContent = state.marker
  }
  buttons.forEach((button) => button.addEventListener('click', () => select(button.dataset.tradeScenario)))
  const projector = lesson.querySelector('#tradeProjector')
  let previousScroll = 0
  const setProjector = (enabled) => {
    if (enabled && document.body.classList.contains('classroom-mode')) document.querySelector('#classroomExit').click()
    if (enabled) previousScroll = window.scrollY
    document.body.classList.toggle('trade-projector', enabled)
    projector.setAttribute('aria-pressed', String(enabled))
    projector.textContent = enabled ? '離開放大 · Esc' : '放大講解 ↗'
    projector.focus({ preventScroll: true })
    window.scrollTo({ top: enabled ? 0 : previousScroll, behavior: 'instant' })
  }
  projector.addEventListener('click', () => setProjector(!document.body.classList.contains('trade-projector')))
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && document.body.classList.contains('trade-projector')) setProjector(false)
    if (event.key.toLowerCase() === 'p' && !event.ctrlKey && !event.metaKey && !event.altKey && document.body.classList.contains('trade-projector')) {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
  }, true)
  document.querySelector('#classroomToggle').addEventListener('click', () => {
    if (document.body.classList.contains('trade-projector')) setProjector(false)
  })
  lesson.querySelector('#tradePrint').addEventListener('click', () => window.print())
  select('plan')
})()
