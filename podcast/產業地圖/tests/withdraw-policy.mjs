import assert from 'node:assert/strict'

// Reviewed copy contract, not a general Chinese-language semantic classifier.
// Changing this safety policy requires explicit review and fixture updates.
export const approvedWithdrawPolicy = '若下一張收據未達升級條件，先降低證據權重並重驗研究；價格風險依事前退出線獨立觸發，核心論點實質失效也可獨立退出，兩者均不必等待另一項轉壞。'

export function assertWithdrawPolicy(value, label = 'withdraw_if') {
  assert.equal(value, approvedWithdrawPolicy, `${label}: keep the reviewed independent-exit policy; conditional additions require review`)
}

export const approvedExitSurfaceCopy = Object.freeze({
  '#relayExitPolicy': '價格觸發事前退出線，即可獨立退出；核心論點實質失效，也可獨立退出。單次營收較慢或新資料尚未公布，先重驗證據。',
  '.wave-action-rail article:nth-child(4) p': '收據未達標先重驗研究；價格風險或核心論點失效可獨立觸發退出。',
})

export function assertExitSurfaceCopy(value, selector) {
  assert.ok(Object.hasOwn(approvedExitSurfaceCopy, selector), 'unknown independent-exit surface')
  assert.equal(value, approvedExitSurfaceCopy[selector], `${selector}: keep the reviewed independent-exit policy on the rendered surface`)
}
