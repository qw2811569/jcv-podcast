// Pure object construction extracted verbatim from freeze-published-calls.
// Inputs are observations, not authority: callers must retain the existing
// DOM/browser/font/selection checks. This function does not certify them.
export function buildFridayPublishedSnapshot({ epArg, issuedAt, cardSource, cardHtmlSha, policyArg, publicIssuanceContext, hybridSelectionContext, evalWindow, priorVersions, assets, calls, disclosure, finalizationGap, THESIS_LED_POLICY }) {
  return {
    episode: epArg.toUpperCase(),
    issued_at: issuedAt,
    card_source: cardSource,
    card_html_sha256: cardHtmlSha,
    forecast_role_policy: policyArg,
    scoring_basis: publicIssuanceContext
      ? '計分只算 public finalization 明列的正式預判；卡上的比較尺與脈絡只幫助判斷，不算推薦、也不進命中率。'
      : policyArg === 'legacy-card03-card04'
        ? '這是 legacy 口徑：卡③與卡④點名的股票都算公開預測。'
        : '計分只算卡④點名的正式預測；證據頁只補理由，卡③只回顧已發生的籌碼，都不會多算一檔。',
    benchmark: hybridSelectionContext
      ? `profile-specific：①研究主線採${hybridSelectionContext.policy?.policy_version === 'research-mainline-shadow-v3'
        ? '首個交易日開盤→最後交易日收盤'
        : hybridSelectionContext.policy?.policy_version === 'research-mainline-shadow-v2'
          ? '首個交易日開盤→週五收盤'
          : '週一開盤→週五收盤'}絕對總報酬；②③④依各自 contract profile`
      : '個股除權息還原總報酬，扣同窗 TAIEX 發行量加權股價報酬指數（TWSE MI_INDEX type=IND）',
    window: evalWindow,
    reveal_episode: null,
    published_at: null,
    published_urls: [],
    // append-only 版本鏈：首次公開後每次更正 append 一筆，母體＝所有已公開版本的聯集
    // （Codex R16 D5：last-publish-wins 允許看到行情後刪輸家，已廢止）
    published_versions: priorVersions,
    assets,
    calls,
    disclosure,
    ...(finalizationGap ? { finalization_gap: { acceptance_path: finalizationGap.acceptance_path,
      acceptance_sha256: finalizationGap.acceptance_sha256, note: finalizationGap.note } } : {}),
    ...(publicIssuanceContext ? {
      public_issuance: {
        issuance_sha256: publicIssuanceContext.issuance_sha256,
        finalization_sha256: publicIssuanceContext.finalization_sha256,
        policy: {
          cli: THESIS_LED_POLICY,
          id: publicIssuanceContext.issuance.policy.id,
          version: publicIssuanceContext.issuance.policy.version,
          lane: publicIssuanceContext.issuance.policy.lane,
        },
        exact_call_ids: [...publicIssuanceContext.finalization.exact_call_ids],
        exact_comparison_stock_ids: [...publicIssuanceContext.finalization.exact_comparison_stock_ids],
        exact_projection: structuredClone(publicIssuanceContext.finalization.exact_projection_order),
      },
    } : {}),
  }
}

export const publishedSnapshotBytes = value => `${JSON.stringify(value, null, 2)}\n`
