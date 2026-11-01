// Runs before any normal card is shown. Embedded card-data is the exported input.
try {
  const rules = globalThis.CardKitRules
  if (!rules) throw Error('封面規則未載入')
  const data = JSON.parse(document.querySelector('#card-data').textContent)
  document.querySelector('#card-kit-pending').remove()
  if (data.series === '下週族群表態') {
    const cover = document.querySelector('[data-role="cover"]')
    const subtitle = cover?.querySelector('.cover-sub')
    const disclaimer = [...(cover?.querySelectorAll('.foot span') ?? [])].find(node => node.textContent.trim() === data.cover?.disclaimer)
    const visible = node => node && getComputedStyle(node).visibility === 'visible'
      && getComputedStyle(node).display !== 'none' && node.getBoundingClientRect().height > 0
    if (!data.ranking?.length || data.cover?.disclaimer !== rules.disclaimer
      || data.cover.subtitle !== rules.subtitle(data.ranking.length)
      || cover?.querySelector('.cover-sub')?.textContent.trim() !== data.cover.subtitle
      || !visible(subtitle) || !visible(disclaimer)) {
      throw Error('誰先表態封面缺免責或「下週 N 檔」')
    }
  }
} catch (error) {
  document.body.replaceChildren()
  document.body.style.cssText = 'visibility:visible;background:#b00020;color:white;padding:64px;font-size:64px'
  document.body.textContent = 'CARD_KIT_ERROR：' + error.message + '；禁止出圖'
}
