import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFridayPublishedSnapshot, publishedSnapshotBytes } from './friday-published-snapshot.mjs'

test('pure snapshot extraction preserves every legacy field, order and bytes in every branch', () => {
  // Pin the actual pre-extraction CLI expression, not a second expected builder.
  const original = "const snapshot = {\n  episode: epArg.toUpperCase(),\n  issued_at: issuedAt,\n  card_source: path.relative(podcastDir, path.join(cardDir, htmlFile)),\n  card_html_sha256: cardHtmlSha,\n  forecast_role_policy: policyArg,\n  scoring_basis: publicIssuanceContext\n    ? '計分只算 public finalization 明列的正式預判；卡上的比較尺與脈絡只幫助判斷，不算推薦、也不進命中率。'\n    : policyArg === 'legacy-card03-card04'\n      ? '這是 legacy 口徑：卡③與卡④點名的股票都算公開預測。'\n      : '計分只算卡④點名的正式預測；證據頁只補理由，卡③只回顧已發生的籌碼，都不會多算一檔。',\n  benchmark: hybridSelectionContext\n    ? `profile-specific：①研究主線採${hybridSelectionContext.policy?.policy_version === 'research-mainline-shadow-v3'\n      ? '首個交易日開盤→最後交易日收盤'\n      : hybridSelectionContext.policy?.policy_version === 'research-mainline-shadow-v2'\n        ? '首個交易日開盤→週五收盤'\n        : '週一開盤→週五收盤'}絕對總報酬；②③④依各自 contract profile`\n    : '個股除權息還原總報酬，扣同窗 TAIEX 發行量加權股價報酬指數（TWSE MI_INDEX type=IND）',\n  window: evalWindow,\n  reveal_episode: null,\n  published_at: null,\n  published_urls: [],\n  // append-only 版本鏈：首次公開後每次更正 append 一筆，母體＝所有已公開版本的聯集\n  // （Codex R16 D5：last-publish-wins 允許看到行情後刪輸家，已廢止）\n  published_versions: priorVersions,\n  assets,\n  calls,\n  disclosure,\n  ...(finalizationGap ? { finalization_gap: { acceptance_path: finalizationGap.acceptance_path,\n    acceptance_sha256: finalizationGap.acceptance_sha256, note: finalizationGap.note } } : {}),\n  ...(publicIssuanceContext ? {\n    public_issuance: {\n      issuance_sha256: publicIssuanceContext.issuance_sha256,\n      finalization_sha256: publicIssuanceContext.finalization_sha256,\n      policy: {\n        cli: THESIS_LED_POLICY,\n        id: publicIssuanceContext.issuance.policy.id,\n        version: publicIssuanceContext.issuance.policy.version,\n        lane: publicIssuanceContext.issuance.policy.lane,\n      },\n      exact_call_ids: [...publicIssuanceContext.finalization.exact_call_ids],\n      exact_comparison_stock_ids: [...publicIssuanceContext.finalization.exact_comparison_stock_ids],\n      exact_projection: structuredClone(publicIssuanceContext.finalization.exact_projection_order),\n    },\n  } : {}),\n}\n"
  const names = ['epArg','issuedAt','cardSource','cardHtmlSha','policyArg','publicIssuanceContext',
    'hybridSelectionContext','evalWindow','priorVersions','assets','calls','disclosure','finalizationGap','THESIS_LED_POLICY']
  const legacy = new Function(...names, original.replace('path.relative(podcastDir, path.join(cardDir, htmlFile))', 'cardSource') + '\nreturn snapshot')
  for (const version of [null, 'research-mainline-shadow-v1','research-mainline-shadow-v2','research-mainline-shadow-v3']) {
    for (const policy of ['quadrants-v2','legacy-card03-card04']) for (const publicMode of [false,true]) {
      const input = { epArg:'ep998',issuedAt:'2026-10-23',cardSource:'ep998/cards/card.html',cardHtmlSha:'a'.repeat(64),
        policyArg:policy,publicIssuanceContext: publicMode ? {issuance_sha256:'i',finalization_sha256:'f',
          issuance:{policy:{id:'id',version:1,lane:'public'}},finalization:{exact_call_ids:['EP998-9999'],
            exact_comparison_stock_ids:['9998'],exact_projection_order:[{code:'9999',qualifier:'full'}]}}:null,
        hybridSelectionContext:version ? {policy:{policy_version:version}}:null,
        evalWindow:{start:'2026-10-26',end:'2026-10-30',source:'original'},priorVersions:[{old:1}],
        assets:[{file:'a.png',sha256:'b',bytes:12}],calls:[{call_id:'EP998-9999',signal:'watch',status:'OBSERVE',qualifiers:['all']}],
        disclosure:[{code:'9998',scored:false}],finalizationGap:{acceptance_path:'x',acceptance_sha256:'y',note:'gap'},
        THESIS_LED_POLICY:'thesis-led-public-issuance-v1' }
      const expected = `${JSON.stringify(legacy(...names.map(n=>input[n])),null,2)}\n`
      assert.equal(publishedSnapshotBytes(buildFridayPublishedSnapshot(input)), expected)
    }
  }
})
