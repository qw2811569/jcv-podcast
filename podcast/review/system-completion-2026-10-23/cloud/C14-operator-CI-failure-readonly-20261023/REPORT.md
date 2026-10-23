# Operator native CI：凍結 H 唯讀診斷

Operator失敗不是全數 fixture。**15個 FAIL/ERROR blocks 被真正 production M1 fast-body gate 先擋；另1個是歷史 API step literal與目前workflow不一致。** 這是新增skill step與受保護M1 evidence契約的整合不相容；gate按規則fail closed，沒有觀察到錯誤放行。未走到的trust分支與後續14個native suites不能算通過。

限定來源：`H=f121923dbff2d12d067d3d3b47c8538159008307` 的immutable `git show H:path`，以及原 job `120471105354`／run `39970361264`／attempt1完整native原件。runner151、`jcv-ci-1-p3`，14:51:04–14:53:39 UTC。原 log 87081B、SHA256 `5bb561d9a0265027f94f0a2b2c0491c70adfa8c9ac0b45e47267e0882cd4cd26` 已逐byte核對 root-negative receipt；沒有另複製整份log。

## 實際計數

| Native job step／suite | 原生結果 | log行 |
| --- | --- | --- |
| Pinned source：evidence | 71 tests，OK | 472–474 |
| Pinned source：binding | 5 tests，OK | 485–487 |
| Pinned source：transaction | 3 tests，OK | 496–498 |
| Native trust contracts | **56 tests，failures=10、errors=6，exit1** | 813–816 |

unittest failures包含subtest reports：共11個test methods受影響（6 error methods、5 failure methods），verbose有45個`ok` method lines。不能用56−10−6算成40pass，也不能把synthetic三層suite加到56宣稱unique native end-to-end coverage。45個reported ok不替任何被M1前置擋住的目標分支背書。

全部16個失敗／錯誤區塊如下；完整case/subtest、source frame與預期錯誤在 `diagnosis.json`：

| # | 類型 | method／subtest | log行 | 直接結果 |
| --- | --- | --- | ---: | --- |
| 1 | ERROR | `test_ci_real_fast_api_folded_step_name_exact_and_ordered` | 576 | M1先擋 |
| 2 | ERROR | `test_complete_ci_positive_gh_and_api_logs` | 593 | M1先擋 |
| 3 | ERROR | `test_f4_policy_requires_all_fifteen_native_commands_and_operator_timeout_45` | 610 | M1先擋 |
| 4 | ERROR | `test_g1_observed_api_timestamp_and_bom_dialect_is_supported` | 627 | M1先擋 |
| 5 | ERROR | `test_g1_real_checkout_head_may_be_a_bound_pr_merge` | 644 | M1先擋 |
| 6 | ERROR | `test_timestamped_raw_api_with_real_unittest_blank_lines` | 661 | M1先擋 |
| 7 | FAIL | `test_f4_missing_new_suite_in_log_required_list_or_workflow_refuses` [typed log] | 678 | M1先擋 |
| 8 | FAIL | `test_f4_missing_new_suite_in_log_required_list_or_workflow_refuses` [observer log] | 691 | M1先擋 |
| 9 | FAIL | `test_f4_missing_new_suite_in_log_required_list_or_workflow_refuses` [original-FD lease log] | 704 | M1先擋 |
| 10 | FAIL | `test_f4_missing_new_suite_in_log_required_list_or_workflow_refuses` [python counts] | 717 | M1先擋 |
| 11 | FAIL | `test_g1_plain_api_log_cannot_move_records_into_post_cleanup` | 730 | M1先擋 |
| 12 | FAIL | `test_g1_read_bytes_and_hash_and_api_check_run_mapping_are_exact` (field='bytes') | 743 | M1先擋 |
| 13 | FAIL | `test_g1_read_bytes_and_hash_and_api_check_run_mapping_are_exact` (field='sha256') | 756 | M1先擋 |
| 14 | FAIL | `test_g1_read_bytes_and_hash_and_api_check_run_mapping_are_exact` | 769 | M1先擋 |
| 15 | FAIL | `test_g1_unrelated_merge_or_mismatched_checkout_evidence_refuses` | 782 | M1先擋 |
| 16 | FAIL | `test_real_workflow_fast_steps_equal_real_api_steps` | 795 | API literal多一step |

6個ERROR是原本正例／完整policy驗證先收到 `CI_M1_FAST_DRIFT`。9個FAIL原想驗 `CI_COMMAND_LOG_MISSING`（3）、`CI_PYTHON_METRICS`（1）、`CI_WITNESS_STEP_BINDING`（1）、`CI_CHECKOUT_FULL_TREE_MISMATCH`（2）、`CI_WITNESS_CONTEXT`（1）、`CI_WITNESS_SOURCE`（1），實際都先收到M1拒絕，因此不能將它們的目標安全分支算驗過。最後1個FAIL是workflow names/list equality。

## 真正 production gate／caller

- `scripts/friday-operator/native_trust.py:51` 固定 `M1_FAST_SHA256=a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99`。
- `:753–758` 從workflow的固定縮排job body擷取，`:994–996` 以 `body.rstrip()+"\n"` 計SHA，必須等於固定M1；否則拒絕 `CI_M1_FAST_DRIFT`。
- 這不是test專用程式：`native_adapter.py:746–755 host_session` 在apply及restore都呼叫 `trust.verify_release`；`native_trust.py:1272,1326` 的正式release verifier真呼叫 `_verify_ci`，且先於reviews／Permit建構。當其他前置條件都合法、workflow仍為H時，此必要M1條件依然false。
- `test_native_trust.py:328–343` 的private reader只替SYNTHETIC來源讀取；`:336–337` 真讀repo兩份workflow，`:361–414` 產private CI evidence後調同一個真 `_verify_ci`。所以本次15個blocks不只是錯誤訊息expectation過期；目前workflow對production固定gate確有不相容。

依上述source範圍做**純byte/SHA靜態計算，沒有執行parser module、validator或tests**：H fast normalized body4245B，SHA `e8dc926d0b74690c12590e14215ce473fafc816b05a4609264d884cf2609dcfb`。在記憶體中僅排除H `.github/workflows/podcast-ci.yml:95–96` 這兩行skill step，SHA恰好回原M1 `a4f3bc88…`。故這兩行足以完整解釋digest差異；未對任何workflow寫檔，也未把counterfactual當成已接受修法。

## 歷史 API literal與目前workflow

`test_native_trust.py:1333–1347` 明記 `REAL_FAST_API_STEPS` 是歷史job119848942179／CI5的實際API title/steps literal，不由被測parser生成。其`:1344` 的Browser regressions後接Historical phone sandbox；H workflow `:95–96` 中間新增Claude writer skill contracts。`:1375–1379` 比對當前workflow與這份歷史literal，因此多一step而失敗。

不能直接把歷史API literal改成未觀察過的新原件，也不能把assert改寬去吞額外step。這個FAIL與M1 body drift指向同一新增placement，但仍須分開保留「production拒絕」和「歷史step expectation不匹配」兩種原件事實。

## 未啟動的最窄相容性工單

**PROPOSED_ONLY／NOT_DISPATCHED，0 I3。** Owner：P3 required-CI workflow maintainer。候選唯一owned path：`.github/workflows/podcast-ci.yml`。

只評估同一個C09 `python3 podcast/tools/build-desktop-writer-skill.test.py` 檢查的placement，使既有M1 fast body維持原byte契約，檢查仍在一個既有、非fast的required job真執行且失敗會阻擋。尚未選定或接受任何placement，也沒有產生patch。

任何候選動作前，必須核對候選job**完整steps／commands契約**、四required membership、固定M1 digest、45分鐘job／50分鐘loaded runner界線；不能只看一個step可插入就當相容。Skill check不得移到skipped／optional／條件繞過step或assert之外，也不得刪除／弱化或放任失敗。H中的friday-cards有既有Node/Python與安裝步驟（`:137–159`），只是可供後續檢視的source pointer，這裡沒有把它定為可用placement。

以下全readonly：`native_trust.py`、`test_native_trust.py`、`SOURCE.json`與native bundle、歷史API原件與全部assertions、frozen H branch/source。不得直接重算native trust pin、放寬允許step、刪安全測試或只改錯誤預期換綠燈。

Done所需證據：candidate fast normalized SHA仍為原M1；完整required job/command契約保持；原56個trust methods及先前15個被遮蔽positive/negative分支真執行且原錯誤碼要求不變；skill check有native required-job執行／失敗阻擋證據。任何後續採用或同樹required CI都必須另有已接受immutable candidate，不能混用H失敗結果與另一版本；本提案不啟動新整合輪或重投。

## 驗收限制／原件

Job step8–21的14個native suites、step22完整checkout/tree witness全因step7失敗而skipped。初始checkout `job.log:170–171` 證H，但沒有完整source tree witness成功，也沒有M2/native session/staging/formal接受。

`diagnosis.json` 含16個FAIL/ERROR對應、計數、必要hash條件、6個凍結source pins／行號、原件SHA與未啟動工單。只新增此report ownership目錄；source／workflow／assertion／native trust／原件修改、tests、Pi／Cloud、network、Git mutation、CI取消／重投均0。這次沒有查其他jobs。
