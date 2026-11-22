// 已發卡的定案缺口：只有本人逐一授權、bytes 寫死在這裡的那張卡，才能以 card-data 名單代替無法
// 重建的 Q2–Q4 定案檔。不是通用免驗入口：別集、別張卡、改過的 HTML／card-data／PNG 一律不收。
// 2026-10-09 本人授權 EP60（「允許：用 EP60 已發卡的名單補登記 EP60 正式選股（跳過定案檔檢查）…」）；
// 10/02 公司基本資料已不可取，定案檔無法重建。Codex 審查 b5d3550 後收窄成這份逐卡清單。
export const RECORDED_FINALIZATION_GAPS = Object.freeze({
  ep60: Object.freeze({
    card_source: 'ep60/下週誰先表態-補發/EP60-下週族群風向.html',
    card_html_sha256: '8331434e9e1b61dbfade1477e2933f1fe0ccc18027e7d7f6521f08f0c7a6dc04',
    card_data_sha256: '9bc82e7958fbaf1141946d651a40bdffe4e8b0e0376ead40dd9371fd4cfae14a',
    png_sha256: Object.freeze({
      'EP60-下週族群風向-01-封面.png': '54b6bc74a7bae1eaa7a7e084bffae90d36da7b2c4cb2d087a5be0ca5d2348f93',
      'EP60-下週族群風向-02-上週開獎.png': '4c9348eccc32c1ded8aed7d356cbcbe6cec55ea767410835fc99c6f51a1484f6',
      'EP60-下週族群風向-03-籌碼矩陣.png': '6e666748c0ac920e4a6d4fbcd8beb2caeafbbddcfb1c7e7ee723beebea479c12',
      'EP60-下週族群風向-04-排行.png': 'fefe9554a93339375bc19c1bb051d5746e2c167aba50f739ecabf5181e5f7ef6',
    }),
  }),
})

const sameMap = (a, b) => JSON.stringify(Object.entries(a ?? {}).sort()) === JSON.stringify(Object.entries(b ?? {}).sort())

// Returns null when this exact approved card may skip the finalization file, otherwise the reason.
export function finalizationGapIssue({ epArg, cardData, cardDataSha256, cardHtmlSha256, cardSource, pngSha256, acceptance }) {
  const approved = RECORDED_FINALIZATION_GAPS[epArg]
  if (!approved) return `${epArg} 沒有本人授權的定案缺口`
  if (cardData?.episode !== epArg.toUpperCase() || acceptance?.episode !== epArg.toUpperCase()) return '集號與授權不符'
  if (cardSource !== approved.card_source || acceptance?.card_source !== approved.card_source) return '卡片路徑不是授權的那張'
  if (cardHtmlSha256 !== approved.card_html_sha256) return '卡片 HTML 不是授權的原 bytes'
  if (cardDataSha256 !== approved.card_data_sha256 || acceptance?.card_data_sha256 !== approved.card_data_sha256) return 'card-data 不是授權的原 bytes'
  if (!sameMap(pngSha256, approved.png_sha256) || !sameMap(acceptance?.published_png_sha256, approved.png_sha256)) return '卡圖 PNG 不是授權發出的那四張'
  const q234 = cardData.hybrid_selection_authority?.q2_q4
  if (q234?.finalization_ref !== null || typeof q234?.finalization_note !== 'string' || !q234.finalization_note.trim()) return '卡面沒有自己標明定案缺口'
  if (acceptance.schema_version !== 'finalization-gap-acceptance/v1' || typeof acceptance.owner_words !== 'string' || !acceptance.owner_words.trim()) return '接受紀錄缺本人原話'
  return null
}
