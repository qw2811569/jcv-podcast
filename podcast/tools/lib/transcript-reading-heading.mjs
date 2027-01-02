// 保留歷史 heading；閱讀投影不捏造轉錄日期或錄音母帶身分。
// JP-58（本人 2026-11-19）：程式直接 append 的未校對稿，heading 開頭標明「未校對」；
// 舊格式（無「未校對」）一律視為既有版本，不由程式重寫。
export const UNPROOFREAD_LABEL = '未校對'
export const TRANSCRIPT_PARAGRAPH_MAX_CHARS = 1999

export function isCanonicalTranscriptHeading(heading) {
  return /^逐字稿（真集錄音 · \d{4}-\d{2}-\d{2} 轉錄 · 含 \d+ 支短影音標記.*）$/u.test(heading) ||
    /^逐字稿（(?:未校對 · )?(?:正式上架音檔，非錄音母帶|來源音檔身分未確認) · 含 \d+ 支短影音標記 · ASR 初稿未聽校）$/u.test(heading)
}

export function isUnproofreadTranscriptHeading(heading) {
  return isCanonicalTranscriptHeading(heading) && heading.startsWith(`逐字稿（${UNPROOFREAD_LABEL} · `)
}
