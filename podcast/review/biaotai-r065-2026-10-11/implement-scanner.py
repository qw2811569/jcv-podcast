from pathlib import Path
import json,hashlib
root=Path('.')
q2={'schema_version':1,'policy_version':'q2-ma20-r2-2026-10-11','owner_ruling':'R065','effective_episode':64,'effective_selection_slot_date':'2026-10-16','capacity':2,'ranking':['abs_close_distance_ma20_pct_asc','original_order_asc','stock_id_asc'],'missing_values':'last','turnover_floor':None,'entry_policy_version':'q2-entry-r1-2026-08-14'}
q2path=root/'data/biaotai-seat-policy-q2-r2-2026-10-11.json'
q2path.write_text(json.dumps(q2,ensure_ascii=False,indent=2)+'\n')
p=json.loads((root/'data/biaotai-policy-q34-r6-2026-08-09.json').read_text())
p['policy_version']='q34-r7-2026-10-11'
p['public_seat_selection']={'owner_ruling':'R065','effective_episode':64,'effective_selection_slot_date':'2026-10-16','capacity':2,'q2_policy':{'path':'data/'+q2path.name,'version':q2['policy_version'],'sha256':hashlib.sha256(q2path.read_bytes()).hexdigest()},'q3_priority':'adjusted_return_pct <= 0 and excess_pct_points <= 0','ranking':['abs_close_distance_ma20_pct_asc','original_order_asc','stock_id_asc'],'missing_values':'last','turnover_floor':None,'legacy_comparison':'weak_share_ratio_background_only'}
r7path=root/'data/biaotai-policy-q34-r7-2026-10-11.json'
r7path.write_text(json.dumps(p,ensure_ascii=False,indent=2)+'\n')
src=root/'tools/scan_biaotai.py'
s=src.read_text()
pos=s.index('DEFAULT_SELECTION_POLICY_PATH =')
s=s[:pos]+'''R065_POLICY_VERSION = "q34-r7-2026-10-11"
R065_POLICY_PATH = DEFAULT_POLICY_PATH.with_name("biaotai-policy-q34-r7-2026-10-11.json")
R065_POLICY_SHA256 = "'''+hashlib.sha256(r7path.read_bytes()).hexdigest()+'''"


def policy_path_for_episode(episode: int) -> Path:
    return R065_POLICY_PATH if episode >= 64 else DEFAULT_POLICY_PATH


def validate_seat_policy_adoption(policy: dict[str, Any], episode: int, slot: date) -> None:
    expected = R065_POLICY_VERSION if episode >= 64 else "q34-r6-2026-08-09"
    if policy.get("policy_version") != expected:
        raise DataAbort("R065 policy 與生效集數不一致")
    if episode >= 64 and slot < date(2026, 10, 16):
        raise DataAbort("R065 不得在 2026-10-16(Fri) 前生效")


def ma20_distance_pct(row: dict[str, Any]) -> float:
    price = row.get("price", {})
    close, ma20 = price.get("end_close"), price.get("ma20")
    if any(isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or v <= 0 for v in (close, ma20)):
        return float("inf")
    return abs(close / ma20 - 1) * 100


def rank_public_seats(rows: list[dict[str, Any]], quadrant: int) -> list[dict[str, Any]]:
    def key(item: tuple[int, dict[str, Any]]) -> tuple[Any, ...]:
        index, row = item
        metrics = row.get("metrics", row)
        a, e = metrics.get("adjusted_return_pct"), metrics.get("excess_pct_points")
        preferred = all(not isinstance(v, bool) and isinstance(v, (int, float)) and math.isfinite(v) and v <= 0 for v in (a, e))
        return (0 if quadrant != 3 or preferred else 1, ma20_distance_pct(row), index, str(row["stock_id"]))
    return [row for _, row in sorted(enumerate(rows), key=key)]


'''+s[pos:]
# Canonical R7 pins; qualification thresholds remain byte-for-byte those of R6.
s=s.replace('    return policy, sha256_file(path)\n','''    if policy.get("policy_version") == R065_POLICY_VERSION:
        if sha256_file(path) != R065_POLICY_SHA256:
            raise DataAbort("R065 policy bytes drift")
        q2_ref = policy["public_seat_selection"]["q2_policy"]
        if sha256_file(R065_POLICY_PATH.parent.parent / q2_ref["path"]) != q2_ref["sha256"]:
            raise DataAbort("R065 Q2 seat policy bytes drift")
    return policy, sha256_file(path)
''',1)
s=s.replace('    expected_trading_days: list[str] | None = None,\n) -> tuple[\n    dict[str, list[dict[str, Any]]],','    expected_trading_days: list[str] | None = None,\n    public_policy: dict[str, Any] | None = None,\n) -> tuple[\n    dict[str, list[dict[str, Any]]],',1)
needle='    sector_counts: dict[str, int] = defaultdict(int)\n'
s=s.replace(needle,'''    legacy_q2_candidates = expressed_candidates
    if (public_policy or {}).get("policy_version") == R065_POLICY_VERSION:
        expressed_candidates = rank_public_seats(expressed_candidates, 2)
'''+needle,1)
# New rows include sorting inputs while old outputs keep their shape.
s=s.replace('    if a3_sector_first:\n        sector_evaluations = (','''    if (public_policy or {}).get("policy_version") == R065_POLICY_VERSION:
        audit["legacy_q2_ranked_candidates"] = [ranking_view(row) for row in legacy_q2_candidates]
    if a3_sector_first:
        sector_evaluations = (''',1)
needle='    q4_disclosure = resolve_q4_disclosure(policy)\n'
s=s.replace(needle,'''    legacy_eligible_rankings = {bucket: list(rows) for bucket, rows in eligible_rankings.items()}
    if policy.get("policy_version") == R065_POLICY_VERSION:
        evidence_by_id = {str(row["stock_id"]): row for row in evidence}
        for bucket, quadrant in (("flow_out", 3), ("divergence", 4)):
            ranked = rank_public_seats([evidence_by_id[str(row["stock_id"])] for row in eligible_rankings[bucket]], quadrant)
            projection_by_id = {str(row["stock_id"]): row for row in eligible_rankings[bucket]}
            eligible_rankings[bucket] = [projection_by_id[str(row["stock_id"])] for row in ranked]
'''+needle,1)
s=s.replace('    return selected, overflow, audit\n\n\ndef canonical_payload_sha256','''    if policy.get("policy_version") == R065_POLICY_VERSION:
        audit["legacy_eligible_rankings"] = legacy_eligible_rankings
    return selected, overflow, audit


def canonical_payload_sha256''',1)
s=s.replace('    sector_context_sha256: str | None = None,\n) -> dict[str, Any]:\n    payload:', '    sector_context_sha256: str | None = None,\n    q234_policy_sha256: str | None = None,\n) -> dict[str, Any]:\n    payload:',1)
s=s.replace('    return payload\n\n\nQ2_PROOF_REF_ROLES', '''    if q234_policy_sha256 is not None:
        if not re.fullmatch(r"[0-9a-f]{64}", q234_policy_sha256):
            raise DataAbort("R065 selection snapshot 缺 policy hash")
        payload["q234_policy_sha256"] = q234_policy_sha256
    return payload


Q2_PROOF_REF_ROLES''',1)
s=s.replace('        default=DEFAULT_POLICY_PATH,','        default=None,',1)
s=s.replace('    policy_path = args.policy.resolve()','    policy_path = (args.policy or policy_path_for_episode(args.episode)).resolve()',1)
s=s.replace('    policy, policy_sha256 = load_policy(policy_path)\n    selection_policy_path', '    policy, policy_sha256 = load_policy(policy_path)\n    validate_seat_policy_adoption(policy, args.episode, args.week_end)\n    q234_policy_sha256 = policy_sha256 if policy["policy_version"] == R065_POLICY_VERSION else None\n    selection_policy_path',1)
s=s.replace('        evidence,\n        selection_policy=selection_policy,\n        expected_trading_days=[date_label(day) for day in trading_days],','        evidence,\n        selection_policy=selection_policy,\n        public_policy=policy,\n        expected_trading_days=[date_label(day) for day in trading_days],',1)
# Include ranking policy in both creation and receipt verification snapshot.
s=s.replace('    selection_policy_version: str = A2_SELECTION_POLICY_VERSION,','    selection_policy_version: str = A2_SELECTION_POLICY_VERSION,\n    q234_policy_sha256: str | None = None,',1)
s=s.replace('            selection_policy_version=str(selection_policy["policy_version"]),','            selection_policy_version=str(selection_policy["policy_version"]),\n                q234_policy_sha256=q234_policy_sha256,',1)
# restrict snapshot additions to exact two call sites
s=s.replace('            provisional_rankings={\n', '            provisional_rankings={\n',1)
start=s.index('def materialize_selected_prefix_receipt(');end=s.index('\ndef ',start+5)
chunk=s[start:end]
chunk=chunk.replace('            sector_context_sha256=sector_context_sha256,','            sector_context_sha256=sector_context_sha256,\n            q234_policy_sha256=q234_policy_sha256,',1)
s=s[:start]+chunk+s[end:]
start=s.index('    selection_snapshot_components = selection_snapshot_payload(',s.index('def main()'))
end=s.index('    selection_snapshot_sha256',start)
chunk=s[start:end].replace('        sector_context_sha256=sector_context_sha256,','        sector_context_sha256=sector_context_sha256,\n        q234_policy_sha256=q234_policy_sha256,')
s=s[:start]+chunk+s[end:]
# Carry background full legacy rankings as immutable first-pass source data.
needle='    materialized_preflight: dict[str, Any] | None = None\n'
s=s.replace(needle,'''    legacy_seat_rankings = None
    if q234_policy_sha256 is not None:
        legacy_seat_rankings = {
            "q2": [str(row["stock_id"]) for row in quadrant_12_audit["legacy_q2_ranked_candidates"]],
            "q3": [str(row["stock_id"]) for row in quadrant_34_audit["legacy_eligible_rankings"]["flow_out"]],
            "q4": [str(row["stock_id"]) for row in quadrant_34_audit["legacy_eligible_rankings"]["divergence"]],
        }
'''+needle,1)
needle='    if sector_context is not None:\n        result.update({'
s=s.replace(needle,'''    if q234_policy_sha256 is not None:
        result["selection_snapshot_components"] = selection_snapshot_components
        result["legacy_seat_rankings"] = legacy_seat_rankings
        if materialized_preflight is not None:
            result["legacy_seat_comparison"] = materialized_preflight.get("legacy_seat_comparison")
    if sector_context is not None:
        result.update({''',1)
src.write_text(s)
print('R7 sha',hashlib.sha256(r7path.read_bytes()).hexdigest())
