# C14 最後凍結程序（準備稿）

狀態：**PREPARATION_ONLY_NOT_FINAL_FREEZE_OR_CI_ACCEPTANCE**。擷取時間 2026-10-23T15:33:27.902936+08:00。以 integration `/home/chenkuichen/app/jcv-podcast.worktrees/p3-system-completion-20261023` 的檔案 bytes 為準；main 刻意保留舊／dirty 狀態，只用於指定的歷史小型 receipt。這輪不讀 Git HEAD、不跑 Git／測試／CI／API／job，不產包或新 pins。fresh shared context revision 84 check PASS。

既有全 Git exporter 與 streaming readback 都有保留。最後可沿用其 CLI 與驗證格式，先確定唯一 accepted source、四個 CI job 的實際 checkout，再做一次完整 archive＋readback。舊 runtime 507 pins、舊 archive 的 PASS 或零星綠燈都不能代表本輪新樹。

## 已驗的既有入口

| 入口 | 本次讀到的精確行／用途 |
| --- | --- |
| `podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/export-frozen-source.py` | 12–26：讀一個 freeze JSON、核 head/tree、枚舉全 tracked tree；26–51：逐 blob 讀取並核 Git blob SHA1＋SHA256；58–79：tree rows、一次 git archive、seal。 |
| `podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/readback-frozen-source.py` | 12–21：freeze／tree rows／seal 同 head/tree；24–62：對整份 archive 做 SHA、streaming member 比對及穩定性 witness，沒有解壓；64–72：exclusive 新 readback。 |
| `scripts/ci/p3-checkout-witness.py` | 99–122：真 repo/job/run/attempt/check/source／checkout／parents 身分；122–144：實際 checkout 的每一 tracked blob＋完整 seal；148–152：原始輸出格式。 |
| `podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/pin-final-accepted-source.py` | 9–39、44–79：歷史 C1 專用 pin mutation recipe；硬編舊樹、六 source SHA、既定互審、507 rows、四個允許變更，並核 SOURCE28／36-file bundle。不可當本輪泛用 repinner 執行。 |

以下是從現存 `sys.argv[1]` 可核的 CLI 語法；並非宣稱保留了原 toolcall 逐字命令，也**不是現在可執行的 final input**：

```text
python3 podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/export-frozen-source.py <new-final-freeze-filename.json>
python3 podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/readback-frozen-source.py <new-final-freeze-filename.json>
```

歷史 ee1f 對應 `sixth-source-freeze.json`。不要重跑那個既有檔名：exporter 的 `mkdir(exist_ok=False)` 與 readback 的 `open('x')` 刻意拒絕覆用現有 output。新 freeze 檔放在 exporter 的 `Path(__file__).resolve().parent`。

Exporter 的 Git reader WT 硬編為 `/home/chenkuichen/app/jcv-podcast.worktrees/p3-b3-r2-completion-20261022`（13–19 行附近）；它用 **freeze 指定 SHA**，不是該 WT 的 implicit HEAD，所以舊路徑不等於必然匯錯樹。本票不碰 Git，未核該 WT 現在能否以正確 repo identity 解析本輪 final SHA。Root 在一次 export 前須確認這項 binding；若需改，調整這個既有 helper，勿虛構新 flags／builder。archive 另固定放 main `.tmp/p3-native-staging-<head12>/source.tar.gz`，private 目錄 0700、archive 0600。

## 一次完整封版的資料界線

全 Git closure 使用 `ls-tree -r -z --full-tree <frozen-head>` ＋ `cat-file --batch`，每列固定 path、Git mode、type、blob ID、bytes、SHA256；seal 固定 head/tree、blobs count、uncompressed bytes、rowsSha256、archive bytes/SHA。所有 tracked blobs 都在範圍，runtime manifest 只是其中的子集合；dirty／untracked bytes 不會自動進指定 Git commit。

現存界線：最多 20,000 blobs、單 blob 64 MiB、總 raw 1 GiB；archive 180 秒 timeout。只接受 `100644/100755/120000`，不略過無法核對項。Readback 對每個非 directory member 核無缺／無重複／無額外項，核 regular／symlink、Git executable bit、blob ID、bytes、SHA256，最後核 archive witness 穩定。mode 是 Git type＋executable bit，**不是完整 Unix permission 相等**。

`SOURCE.json` 的 28 檔來源、36 檔 native bundle、Permit 與原有語意維持。Root 須先依 accepted source 與明確 caller/import closure 收齊必要 runtime／static／code-closure pins；不能因測試綠就加不相關檔，不能現在把未接受的 C03／C05／C08 candidate pin 進去。既有 507 rows 與歷史 C1 限四行的 helper 不能自動涵蓋本輪 accepted source；前一份 `cloud/C14-accepted-runtime-closure-audit.md` 仍只是準備 receipt，待最後 exact 全表核。

## 四個 required jobs 的原始證據

| Workflow／job | 既有入口 | timeout／checkout witness 行 |
| --- | --- | --- |
| `podcast-ci / fast` | 原 workflow 全部步驟：`test:ci`、isolated runtime、browser、Skill Python、原 EP65/phone/Python contracts、CI guards | 45 分；108–112 |
| `podcast-ci / friday-cards` | `npm run -s test:friday-cards` ＋原先安裝／budget steps | 45 分；138–142 |
| `podcast-ci / bug45` | `npm run -s test:bug45` ＋原先安裝／budget steps | 45 分；168–172 |
| `friday-operator-ci / friday-operator` | inline native runner budget/identity、`run-checks.py` 與 185–224 行所有 native contracts | 45 分；225–229 |

四 job 都是 `actions/checkout@v4`，`fetch-depth: 1`、`persist-credentials: false`，沒有 `ref` override。witness env 是 `P3_CHECK_RUN_ID=${{ job.check_run_id }}` 與 `P3_SOURCE_HEAD=${{ github.event.pull_request.head.sha || github.sha }}`。PR 預設 checkout 可是 GitHub merge commit M；來源 PR head 為 H。Witness 只允許 `M == H`，或 M 恰有兩個 parents 且其中之一是 H（helper 111–122 行）。此關係不代表 M 與 H 的完整樹已相等，也不驗 branch protection。

每一份原始 job 證據需有 `p3-ci-checkout/v1`、全部 `P3_TREE_ROW`、`p3-ci-tree-seal/v1`；核 repository、job、run ID、attempt、check-run ID、source H、實際 checkout M／parents／tree U、count、bytes、rowsSha256，以及原生 success 結論與完整 raw logs 的 bytes/SHA。四 job 必須能對到同一 source H、同一實際 M/U 與完整 rows。`podcast-ci` 三 job 與另一個 workflow 的 operator **run ID 本來可不同**，各自保留，不把它們硬寫為同一 run，也不拼其他 SHA／tree 的舊綠燈。witness 在每 job 最後；前段失敗沒有輸出時，留下缺口，不能用別 job 補。

保留每個選定 job 原有的 runner budget／identity 原件；operator workflow 83 行明確 assert loaded `RuntimeMaxUSec == 50 * 60 * 1000000`，後段還核實際無權限 runner、cgroup、root-owned unit/drop-in、credential-drop 與 checked-out unit hash。維持 **job 45／loaded service 50 分**，不改時限。

兩 workflow 的 push branches 只含 `main` 與 `migration/podcast-standalone-20261007`；單純 push `p3/system-completion-20261023` 不是現有 push trigger。PR path filters 或現有 `workflow_dispatch` 的適用性由 root 在 final source 決定；本票未驗 controller dispatch／download CLI，不猜 `gh` 或 API 命令。

## 最後執行順序

1. 先讓本輪 source 接受／排除定案；C03／C05／C08 未接受者不進 pins。保留 source28／bundle36／Permit 與 45/50 界線。
2. 以確切 accepted bytes 完成必要 source/static/runtime/code-closure pins 與 receipt，才做最終 source commit；此階段不使用歷史窄 C1 repinner 整包重 pin。
3. 凍結唯一完整 40 字 H／tree T、branch/base、source/tests/workflow/manifest/closure 指紋；新 freeze receipt 在 H 形成之後產生，不再把 receipt 加回 H 卻沿用舊 H。
4. 同版跑一次完整四 required jobs，保留兩 workflow 各自 run/attempt/check metadata、原始 logs、runner 證據、實際 M/U 與所有 rows/seals。不得拼舊版通過數。
5. **先解決 archive 的唯一目標 A/V，再動大包**：若 A=H，必須以 tree／完整 rows 證明和 CI 的 M/U 相同，才能說此 artifact 已被測；M≠H 但 tree/rows 相同可以清楚分別記身分。若樹不同，保留差異，由 root 明確決定並接受唯一目標，不能把 H 的 archive 改標成測過的 merge bytes。
6. 在新 final freeze／Git-reader binding／新 output 名稱已確認後，沿既有 exporter 做 **一次全 Git export/archive**，接一次 streaming readback；不要為每個尚未接受小改動反覆建包。
7. Root 最後核 source/static/runtime/code-closure、全 Git count/mode/blob/hash、archive/readback、四份 native CI 的 exact 全表。source export PASS、CI PASS、native/system、正式 recording/release 分開判定，不重開 legacy 承諾。

只有 accepted bytes 定案後才能產正確新 pins；pins 固定進 final source commit 之後，才能產 final H/T、全 Git rows/count／seal／archive／readback。四 job 原始 CI 身分只能等真 job 產生。這輪不先填 final SHA、總檔數、manifest 新 rows 或 CI ACCEPT。

## 歷史包保留

| source head | tree | blobs | raw bytes | archive bytes／SHA256 |
| --- | --- | ---: | ---: | --- |
| `19d9da8610152a845991db1d6875d6239f261cb4` | `387bc90c27a5a81f92f28c570de33af8bbca8c07` | 7106 | 802900723 | 281387655 / `29eec034c7ff6192e1a29e38a211c991fe8c0636546254d75a65c4c0c0a9a778` |
| `6dbfd958b15e9caa116cb55dcdbc94f8466c13f2` | `d335096b9ef9245b5066b49448a28c6843c3de61` | 7413 | 821238692 | 286077986 / `c76e12442f107eda741123449f4a6417e92669ce740edc42bb762aa84741485b` |
| `ee1f967dab3a0c369d6616fac52178a30d437eaf` | `0240d39c147d5af62b3932a96d60eb41e0b1a966` | 7721 | 841294266 | 291047718 / `b4c0e3cc8081e74c1b96a94a8fc0572ee22e3d4de1fc12e13bba7a4ccf01ca0a` |

以上由小型 freeze/seal/readback 對帳，未開 tar 或 tree-rows 內容。ee1f readback 只證該歷史 source archive 的 type/mode/blob/bytes/SHA exact，並非本輪 CI 或 native installation。所有舊 exports 保留；root 已說明 C13 archive5 remote 保存，本票不再打遠端驗證，也不刪最新 ee1f 291,047,718-byte archive。

## 待 final 時消除的具名缺口

- `FINAL_GIT_READER_BINDING_UNVERIFIED`：既有 exporter 的舊 WT／repo identity／本輪 SHA object 可解析性未核，本票禁 Git，不猜可用。
- `FINAL_FREEZE_INPUT_NOT_YET_CREATED`：新 accepted source/pins 尚未完成凍結，故新 freeze filename／H/T／全 Git count 等保留待產。
- `CI_TRIGGER_AND_RAW_RETRIEVAL_CLI_NOT_AUDITED`：既有 workflow event／in-job commands 有原件；controller 啟動／原始證據下載 CLI 不在本票已核來源範圍，不聲稱已驗。

Graph generation 2026-10-07 已舊；coverage initial 6 paths 為 missing/not_tracked，使用指定 source fallback，沒有 reindex、沒有 graph 完整性結論。兩組查核到此封閉。

## 本次小型原件指紋

| root／path | bytes | SHA256 |
| --- | ---: | --- |
| `integration/scripts/ci/p3-checkout-witness.py` | 6852 | `49b67a310ef321b6981af346f36cce7864c2017a4ffde7634d2cf75cfa18c09c` |
| `integration/.github/workflows/podcast-ci.yml` | 7638 | `3514ab84f67259a04809372633763f5ea68944eeb0cade68b59d2abc0d5a97f4` |
| `integration/.github/workflows/friday-operator-ci.yml` | 13218 | `311807dcbbf0ad55daa74a284cea81da1d6ce466ca105f501177057706098c94` |
| `integration/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/export-frozen-source.py` | 3488 | `65a94899ad367d40b391f8e1dcc859e80b8c9f2416808bf5fa983b4f31dafe50` |
| `integration/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/readback-frozen-source.py` | 3595 | `a09ac15e7d2df8e526c8d03a7fdcf7c072b2e7eb8d3b890d7abe4cdfb92a62f8` |
| `integration/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/pin-final-accepted-source.py` | 5281 | `89de0ee8a4f609e0d4aca375bc149605e713a8da13a8fcc0d08cecfa126f369f` |
| `main/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/sixth-source-freeze.json` | 7193 | `aa8124c5a47f56db5461a1218088fbfab23102e53e38da07b20423efabe21881` |
| `main/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/source-export-19d9da861015/seal.json` | 661 | `90c3b6b4f3ad8ee150e969b2982a6a7da603c91920dc37dee60e412ff28b0c3a` |
| `main/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/source-export-19d9da861015/readback.json` | 604 | `dc32c57bc4074f36e7c88aae6a52018c1e1e986ba41214a316a4e357fbb0530a` |
| `main/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/source-export-6dbfd958b15e/seal.json` | 661 | `97a00a7451b3120ad2110264ebb359f22913614218e3c3349e6b56532d474c2e` |
| `main/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/source-export-6dbfd958b15e/readback.json` | 603 | `8978855ac21aff2fa105956ef82b5e0b46a672fd67102a431f41a884bae292cf` |
| `main/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/source-export-ee1f967dab3a/seal.json` | 661 | `98b034ac7e9d84a4bf570321080450e82333a97fcf87525440507beeeed2e63d` |
| `main/podcast/review/construction-execution-2026-10-21/r2-b1b2-20261022/source-export-ee1f967dab3a/readback.json` | 605 | `41e3be4ba57472cc2136aa2f0a56a173b0c527073e24202c8289c02cd21e7c85` |

本票只寫這兩個 logical docs 並鏡像主／整合；未修改 source/package/workflow/pins，未開大 archive／全 Git blobs，未觸 VM／CI／API／job，未執行 Git 或 tests。
