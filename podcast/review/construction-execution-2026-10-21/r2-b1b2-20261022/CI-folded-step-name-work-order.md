# 單一有界修正：真 GitHub CI folded step name parser

Root已把CI5完整四job raw/API/checkout/tree/G1及原生拒收保存並push至 evidence-only branch `p3/ci5-native-trust-negative-20261022` commit `ceb097398069b4ec77ced0d488ced8448f0d5f09`（parent frozen3a2）；請實際fetch讀原件。它不是產品candidate。PR29 source仍固定3a2，四job全部terminal/success，沒有stage/native/formal接受。

## 真實最小反例

`native_trust.py` a8ab76059ee7192b85d708d0e00b6ba70c31a2587eecdc8f9187474964e74b4d `_workflow_jobs` :747-783 對 unnamed `run: >-` 只取第一個physical line。固定M1 fast原workflow的body SHA仍 a4f3bc885688cf55c1fd851cd833aabb84a57de6c1845bae1ebb6b9abc06de99，完全未改。

Source預期 `Run python3 -m unittest`，但真 job119848942179 API name是：
`Run python3 -m unittest test_backtest_biaotai_q34 test_biaotai_issued_shares_mutation test_biaotai_official_fetcher_transport test_biaotai_flow_cache test_biaotai_policy_ledger test_fetch_us_market test_pre_spike_chip_study test_public_release_context test_q2_provenance_parity test_scan_biaotai_quadrants test_scan_biaotai_returns`

原 `_verify_ci` Root真root-owned36copy＋原件在:988拒 `CI_JOB_STEP_SOURCE_MISMATCH`。只有此folded title不符，後面的P3 CI admission guards與Actual checkout在API都存在；診斷cursor失敗後到end的連帶項不得錯寫成那兩step也缺。

原件：`podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/CI-fifth-round-terminal/root-terminal.json`；失敗stdout/stderr在同base `CI-fifth-native-consumer/`；fast whole raw在 `CI-fifth-3a2a6d1/119848942179/20261022T144216.097375Z/`。其他三job也在terminal JSON列真路徑。所有4job/G1各7704rows/841223243B、source3a2/tree d7cf/merge1c265 exact；兩run39785912039／39785911968成功。

## 只准這個scope

你負責 `scripts/friday-operator/native_trust.py` 的closed workflow dialect folded-value解讀與 `test_native_trust.py` 的新回歸case。只改此二檔；不改workflow任何bytes（尤其M1 body與M1_FAST_SHA256常數）、SOURCE28、Native其餘5檔、Capture／Permit／baseline／FD／activation決定、19requiredcommands、45/loaded50、servicef604含0077。暫不repin；Root審後做exact manifests/runtime pins。

Root明示窄修訂原工單：先前19份tests byteexact維持；test_native_trust現有51案／方法body／全部assertions也維持，僅新增必要folded regression methods（不能改既有期望來冒真正API）。既有兩個F4格式方法仍保留，不能退回oneLine/fakecomment/BASH_ENV。這是修真解析錯誤，不是放寬step matching。

- 按既有固定dialect正確解讀目前那個等indent、非空、plain `>-` block，折行為一個space，保留原內容／內部spaces，不做任意split/join whitespace正規化。
- 最後**仍exact step-name相等且原順序**；不得startswith/substring/alias/去參數、截短實際API、改rawjobRef、略過step或取消原核對。未知／複雜折行syntax若無法精確支持，就拒絕；不引入通用YAMLframework或外部dependency，不擴新語言。
- 新測試以固定原M1 folded片段＋真API完整title literal為positive，證明old RED/new GREEN；名稱被截成舊firstline、刪/改其中命令token、順序缺漏、誤吞下一step／不支援縮排等必要負例必拒。不要只用同一parser生成fixture expected再自證。
- 只跑新targeted＋原NativeTrust完整短suite一次，不跑72或整套長測試。可用原CI5真JSON在純parser／CI verifier重放，需明標source delta proof，不能把舊3a2四綠燈冒新source同樹CI。Root會真正重pin/freeze新版本完整CI。
- 交付README窄報告、exact2files diff、真短測試raw/exit/版本/Source6beforeafter（預期只trust變）、原M1完整body與workflow/hash不變、19其他testhash不變。全source/證據交付以真commit/push回收，不能只宣稱寫好。

只一包施工、一輪Root/Pi與獨立Claude審、最多一次定點修正；交付就停，不開其他工作。你不是獨佔repo，保留他人檔案，不revert別人。不操作VM/CI/metadata、不改外部checkout、不為了綠燈造中間schema或新wrapper。

參考原規範：https://yaml.org/spec/1.2.2/#813-folded-style 。這是fold語意依據；真GitHub名稱已在上列原生API原件，不需要猜產品行為。
