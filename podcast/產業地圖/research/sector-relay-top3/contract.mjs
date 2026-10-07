// These are the fixed rules in engine.mjs. Reject incompatible specs instead of
// hashing a changed declaration while still executing old hard-coded rules.
export function assertContract(spec, input) {
  if(!spec || typeof spec!=='object' || Array.isArray(spec)) throw Error('SPEC_REQUIRED')
  const fixed={study_id:'official-industry-relay-baseline-v1',checkpoint_step_sessions:20,signal_sessions:60,
    primary_horizon_sessions:60,diagnostic_horizon_sessions:20,user_target_validated:false}
  for(const [key,value] of Object.entries(fixed)) if(spec[key]!==value) throw Error(`SPEC_ENGINE_MISMATCH ${key}`)
  if(input && (input.dates[0]!==spec.start_date || input.dates.at(-1)!==spec.end_date)) throw Error('SPEC_SOURCE_DATE_MISMATCH')
  if(input && !input.dates.includes(spec.evaluation_start)) throw Error('SPEC_EVALUATION_DATE_MISSING')
}
