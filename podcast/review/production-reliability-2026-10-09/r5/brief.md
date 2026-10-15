# 第五輪同版複審：builder job input與續接細節

只讀design-only；禁止改檔／部署／製作／讀憑證／刷新index／再派模型。stdout600–1000繁體中文字，仍可提出重大異議，不因輪次多強迫ACCEPT。

完整讀subject `spec-input.md`，實算SHA須等於5b86189aeeb4abe5f46a3b6209c7a2f9cfbbf2f8caed31ce7a739f9da835b8cb；互讀`../r4/claude-review.md`、`../r4/codex-review.md`。上輪Claude ACCEPT但Codex REVISE/BLOCKERS=1，未共同簽收。前輪Pi接受仍不外推新版。

修訂：
- 接受Codex P1-CODEX-R4-01與Claude P2-1：§12.1新增builder job input，提案--job-manifest，核准job root的audio/SRT/public source metadata，驗ep/path/hash/bytes/廣告界線，無root fallback，legacy ep-dir驗證保留。缺metadata零產稿、REPAIR_REQUIRED。sources identity保留job，root轉接只改output path。
- 另封存effective修正表／episode control bytes與原path→snapshot SHA，builder用綁定snapshot，工具／model immutable manifest；舊版不因合法改全局fixes而誤判，但原音檔/SRT/產物仍驗原job完整性。
- 接受Claude P2-2：selection CLI前journal存exact path/SHA/bytes/reason/selected_by/null review_evidence/build/subject/lineage，orphan續接不重叫模型、不重寫reason。
- 接受Claude P2-3：新job消費者每次驗sidecar/selection/root transcript receipt hash與coverage，不能依legacy readAuthority漏驗provenance放過；歷史v1不追補，global fixes更新不誤判舊版。§9新增11–12負例。

請核對新增builder輸入與root receipt、legacy／newjob guard不衝突，回應對方最強反證。所有功能仍未實作／未部署；那是後續工單驗收，不是設計缺口。未清楚的input/consumer/recovery可以退稿，不把未知來源／登入說已成功。

本輪MCP必做index_status、search_graph或trace_path、check_index_coverage再定點source；project podcast-runtime-review、generation2026-10-07T14:05:35Z，native沒有可cli如實說。scope build-transcript.mjs (audio41–45、source314–355、receipt461–487)、lib/transcript-authority.mjs (coverage58–88、verify157–177、orphan247–263)、select-prior-transcript.mjs；作者／delivery若讀為changed須current source。fast188排除不作全repo否定。

输出SUBJECT_SHA256／VERDICT=ACCEPT或REVISE／BLOCKERS=數；逐項closure，残餘P2若有明列（會改字要重簽），MCP實際工具／generation。REVISE給最小可直接修文；只代表自己的設計判定，不代他方、不稱完美或可部署。
