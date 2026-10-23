# C14 最後 runtime／CI 閉包核對（準備稿）

**PREPARED_NOT_FINAL_REPIN_OR_CI_ACCEPTANCE**。既有 507 個 runtime pins 都有檔案、無重複，490 個仍相符、17 個 SHA 已漂移；真實 import 還需新增 3 個 helper。C05/C06 已由 root 窄接受；C08 與 U29 後續改動仍須 root 另行接受，這份不封版、不產 CI 綠燈。

核對時間：2026-10-23T16:05:35.018901+08:00。只讀 integration 檔案 bytes；parent 提供 HEAD `4487b6f3`，本票沒有執行 Git 驗證 HEAD。共用環境 r84 PASS；開發 host `jcv-code-dev.asia-east1-b.c.serious-courage-498515-g0.internal`。完整原件指紋、source 前後不變與判讀界線見同名 JSON。

## 既有 manifest 與必要新增

`deploy/vm-runtime-manifest.json`：80,123 bytes，SHA256 `964d7661b321c8135606c6eb90076756461e59030bb6ad497c89437a703c4b69`，507 rows，與 ee1f frozen 工作樹的 manifest bytes 相同。`configuration_sha256` `5c744540685e2411c5e514123be51dcfef9ae645dccdee44b780815c53b4497f` 保留。現有新程式尚未重 pin 是預期準備狀態，不能當作 production verify 通過。

| 現有漂移檔案 | 當前 SHA256 | 接受界線 |
| --- | --- | --- |
| `package.json` | `2777a5ef2ce13009c872f796964f502bacce657de8d90c11babb290ff7c6650e` | ROOT_C14_WIRING_NOT_FINAL |
| `podcast/tools/build-cowork-brief.mjs` | `50f789595582ff244a1c66a94caa6c99dcbfb516e5b99f06c7f9df0513efe082` | C05_C06_ROOT_ACCEPT_NARROW_SOURCE_4007ccae |
| `podcast/tools/check-industry-q4-due.mjs` | `9d897baf0540cb231f6dbc9e2c0290bdd3b9e6e7a498d4717fd52e99cca2c39c` | C05_C06_ROOT_ACCEPT_NARROW_SOURCE_4007ccae |
| `podcast/tools/collect-research-news.mjs` | `877051c2aced3df0b34e18363bd7edb70ec995930a3b5307ea5d481556e6b0e4` | C03_ROOT_DECLARED_ACCEPTED_NARROW |
| `podcast/tools/lib/cowork-style.mjs` | `65a67495e21393cf9fd3cf7b51e7c98ef1c809433075e11df56ce89dac92b43c` | C10_PREVIOUSLY_ACCEPTED_SOURCE_U29_FUTURE_DELTA_NOT_INCLUDED |
| `podcast/tools/lib/friday-runtime-resources.mjs` | `78134357515ba17b68f89c36514ea80a3e46f8a2705b32fee32e974f968656b5` | ROOT_C14_TWO_HELPER_INVENTORY_NOT_FINAL |
| `podcast/tools/lib/market-closure.mjs` | `b04f8e315ecb1928f2023fd356b493f6e665a5ca53946a9d1a3b03a8d128f412` | PREVIOUSLY_ACCEPTED_CALENDAR_SOURCE |
| `podcast/tools/lib/podcast-author-context.mjs` | `29d7e14a8b91cb381dc12f7b9a9a1011d3163ebc5591c99fab15e9468db1eda3` | C03_PREVIOUSLY_ACCEPTED_PIN_ONLY_SOURCE |
| `podcast/tools/lib/post-transcript-voice.mjs` | `b5842cdb55c107a5a0f6bc9fbe5c01ed0c4b484ddf620ce1e0a81ff38d578c53` | C09_PREVIOUSLY_ACCEPTED_NARROW_SOURCE |
| `podcast/tools/lib/public-style-rules.mjs` | `37d6fa2f270aabb07fee24249ce70313a2775085dd4b7a49c75140a6d61ff9e7` | C10_PREVIOUSLY_ACCEPTED_SOURCE_U29_FUTURE_DELTA_NOT_INCLUDED |
| `podcast/tools/lint-deliverable.mjs` | `417311615144023a4c5edb09cf97bf06d68306b7dfe4991a103738a45699f4d9` | C10_PREVIOUSLY_ACCEPTED_SOURCE |
| `podcast/tools/podcast-recording-deadline.mjs` | `41b294b476cd675b5afcdf36e9ac6d782b63080438f100a91c03ea8dc5ccb460` | PREVIOUSLY_ACCEPTED_RECORDING_SOURCE |
| `podcast/tools/prepare-cowork-materials.mjs` | `45349ff10cd31042a25257221fbe91a78b55d8ea533ba669b09b8102e4162b72` | C03_PREVIOUSLY_ACCEPTED_PIN_ONLY_SOURCE |
| `podcast/tools/prepare-research-mainline-calendar.mjs` | `4763638b7e078c9541794cba36d3648ca71bd8e13f8f6fd3f1665cb02d629850` | PREVIOUSLY_ACCEPTED_CALENDAR_SOURCE |
| `podcast/tools/report-podcast-production-cost.mjs` | `006192dd9819b858e37c533ff7997de8c8829a5f4b34fc3a87c717408108e7df` | C07_PREVIOUSLY_ACCEPTED_NARROW_SOURCE |
| `podcast/tools/run-podcast-author-job.mjs` | `fba570ac03668ac4be7d42513790a909110981869893bb40108f95edb0ab697c` | C05_C06_ROOT_ACCEPT_NARROW_SOURCE_4007ccae |
| `podcast/tools/voice-lexicon-candidates.py` | `77290a5dd73fb81c2b0662c7ee5c97187436416564d518ea52b97468a293e709` | C09_PREVIOUSLY_ACCEPTED_NARROW_SOURCE |

上表 3 個 C05/C06 production 檔已由 root 在 `4007ccae9346d9bab18d9ca03f5e3fd75c13f62d` 窄接受並 commit／push。root 以同一 Pi thread 的只讀 completion recovery 收回完整原 report／六檔一致，沒有新 review／tests；本票再核三個 production SHA 與本次 snapshot 相符。其餘分類依 root 已交付的接受範圍與既有準備 receipt，這輪沒有重開互審。完整舊 SHA／bytes 見 JSON。package 與 Friday inventory 的 root 接線也還不是 final source seal。

| 必增 helper | bytes／SHA256 | 真 caller 與處置 |
| --- | --- | --- |
| `podcast/tools/lib/production-cost-evidence.mjs` | 14193／`f8a490145c75068bb597464bec8658c79c403a9c92310227b5593a1d9c0c85c4` | `podcast/tools/report-podcast-production-cost.mjs`；VM report closure；無 Friday 邊 |
| `podcast/tools/lib/closure-witness.mjs` | 11742／`aec70c85ed89c5c0480b65fa7e22ee026fc35581a078b4a283c22bcefc3e7932` | `podcast/tools/lib/market-closure.mjs`、`podcast/tools/prepare-research-mainline-calendar.mjs`；VM ＋ Friday |
| `podcast/tools/lib/research-news-sources.mjs` | 16361／`8a5ca116595054a8be3d76fc34dfdc3cef729b59fd4b8878e9768d11355a1d2d` | `podcast/tools/build-cowork-brief.mjs`、`podcast/tools/collect-research-news.mjs`；VM ＋ Friday |

Friday 19 個固定 entry 的 local literal import 閉包為 178 個唯一 source paths；固定 code 有 179 項（包含 Python scanner），另 16 項 schema／font。所讀 source 均存在，實際 import 無缺 inventory、沒有額外無關 mjs。installed 4-entry 閉包為 148 paths；兩者缺的 manifest pins 都只是上表 `closure-witness` 與 `research-news-sources`。

`closure-witness` 的一條真路徑：`biaotai-legacy-comparison → selection-validation → market-closure → closure-witness`；`research-news-sources` 則由 `check-cowork-brief → build-cowork-brief` 與 collector 進入。Friday inventory 對 ee1f 原件只新增後二 helper，沒有混入成本工具或 `production-ops-rss.py`。

掃描全部已 pin JS 時，regex 曾把 `replay-author-prepare.mjs:157` 的 generated continuation 字串當作同目錄 import，得到兩個 `tools/tools` 假路徑。實讀 :156–159 可見字串寫到隔離 root 的 `continue.mjs`，兩個 imports 對應既有已 pin 的 `tools/run-podcast-author-job.mjs`、`tools/run-cowork-handoff.mjs`；不新增假路徑。這是靜態判讀，未執行 replay／module／native resolver；computed import 與 subprocess 的最終證明仍交既有 validators。

## CI 接線已保留

`test:ci` 從 ee1f 的 68 檔增加至 79 檔；新增下列 11 檔，沒有刪除、缺檔或重複。package 其餘欄位／scripts 與 frozen bytes 解析結果相同。

- `podcast/tools/collect-research-news.test.mjs`
- `podcast/tools/post-transcript-voice.test.mjs`
- `podcast/tools/post-transcript-voice.consumer.test.mjs`
- `podcast/tools/voice-lexicon-candidates.test.mjs`
- `podcast/tools/voice-tools.test.mjs`
- `podcast/tools/cowork-style.test.mjs`
- `podcast/tools/lint-deliverable.test.mjs`
- `podcast/tools/lib/research-news-sources.test.mjs`
- `podcast/tools/prepare-cowork-materials.test.mjs`
- `podcast/tools/lib/closure-witness.test.mjs`
- `podcast/tools/prepare-research-mainline-calendar.test.mjs`

`podcast-ci.yml` 的變更恰是兩個事件各新增 Skill wildcard 與 11 個權威來源路徑，以及 fast 的 `python3 podcast/tools/build-desktop-writer-skill.test.py` step。Skill 0.4.0 的 8 canonical、1 rulings、2 provenance 全部同時命中 push 與 pull_request；沒有漏項。去掉這批預期接線後，workflow 與 ee1f 原件逐 byte 相同。

原 runner labels／permissions(contents:read)／concurrency／checkout／Node／Python／原測試與最後 witness 都保留。`friday-operator-ci.yml`、runner readback、checkout witness、runner service、isolated router／router test／workspace-roots 與 frozen 原件相同。job 45 分、service source 50 分未變；沒有本輪 loaded service 或 runner live readback。

author 路由沿用已完成的 C14-author-test-routing-proposal，沒有重寫：fast 直接執行 isolated runtime；整份 author suite 在 withWorkspace 3 檔組，另 63 檔組，無 name skip。router 與 proposal 原件相同，七檔 launcher snapshot 的原 manifest／bytes／SHA 仍符；它只證固定 fixture，不能稱目前 P1 live launcher 已驗。Cloud 原 330／329／1 fail、`PODCAST_WORKSPACE_ROOT_UNSET` 的輸出保留，這份靜態路由核對不改判。

## Final repin recipe

1. C05/C06 now has root ACCEPT_NARROW_SOURCE at4007ccae9346d9bab18d9ca03f5e3fd75c13f62d, with exact three production hashes unchanged. Do not mutate final pins until root accepts/excludes future C08 source-freeze/web-session work and U29 style code. This report does not accept those unrecovered deltas.
2. Start from exact legacy manifest 80123 bytes/SHA256 964d7661b321c8135606c6eb90076756461e59030bb6ad497c89437a703c4b69; preserve schema, all507 rows and configuration_sha256. No blanket rehash of unknown source, deletions, configuration borrow from main, or changes to SOURCE28/native36/Permit.
3. For each named existing drift row, match exact bytes against root accepted-source authority before replacing its SHA. The three C05/C06 rows are now root ACCEPT_NARROW_SOURCE at4007ccae, without a new review/test round; their file bytes match this audit. Recompute after any subsequently accepted source delta.
4. Add only the three true directly imported helpers listed in helper_additions. production-cost-evidence is VM/report closure only; closure-witness and research-news-sources are VM plus Friday closure and already in Friday inventory. Do not add production-ops-rss.py or duplicate helpers.
5. Current snapshot would be507+3=510 rows only if no further accepted code requires new imports;510 is a conditional arithmetic check, not final count. C08 helpers are not present and remain UNKNOWN/PENDING. Trace actual future producer/consumer imports first, then update VM and Friday inventory only if reachable, and re-pin changed inventory itself.
6. Validate safe relative regular no-symlink files, unique exact paths, lowercase64hex SHA256 and full raw-byte equality for every manifest row; compare changed/addition set against this explicit accepted recipe; preserve existing config hash and existing native/source contracts.
7. Run existing closure/resource validation and required whole-tree CI once after accepted code/pins freeze. Preserve original owner330/329/1 failed direct-suite output; it is not replaced by source routing analysis.
8. Form final40char H/treeT only after accepted source/manifest/workflow is fixed. Four required native jobs must witness same H, actual checkout M/U, full rows/seals and success. Archive once for the uniquely bound tested tree and streaming-readback it, following final-freeze-procedure. Do not append receipts to H and reuse an obsolete H seal.

目前 507＋3＝510 只是一個條件式數目；C08 helper 尚不存在、U29 code 未回收，不能先把 510 寫成 final count。不得執行硬編 C1／507／四行 mutation 的舊 `pin-final-accepted-source.py` 充當泛用 repinner。

## 後續 validator 命令（本票均未執行）

先由 root 依上述 exact paths／accepted SHA 更新 manifest，再使用既有入口；不新增重複測試或改環境來使原失敗消失。

```text
node --test podcast/tools/lib/friday-runtime-import-closure.test.mjs podcast/tools/lib/friday-runtime-resources.test.mjs
npm run -s test:ci
npm run test:podcast-runtime:isolated
npm run test:browser
python3 podcast/tools/build-desktop-writer-skill.test.py
npm run -s test:friday-cards
npm run -s test:bug45
```

這些命令不取代 workflow 其他原有 steps。operator 必須保留原生 loaded50／身分／cgroup／credential/source checks，再跑 `python3 -I -B scripts/friday-operator/run-checks.py` 與 workflow :185–224 全部 native contracts；只跑 run-checks 不算完整 operator。四 job 最後均以既有 `python3 -I -B scripts/ci/p3-checkout-witness.py` 記錄 actual checkout；同 frozen H、實際 M/U 與完整 rows/seals 才能接受，不能拼舊綠燈。

整合樹沒有 `.podcast-local.json`，本票完全未跑 `node podcast/tools/run-temporary-vm-lane.mjs --mode production-vm --verify-only <lane>`。後續若在正確授權的 native writer／staging 安裝驗證，必須用該主機自己的 config／manifest pins；不得借 main config、覆寫 hostname 或把本次 manifest hash scan 當 formal。

最後 archive／streaming readback 的工具、H/T/M/U 關係與一次封版順序沿 `C14-final-freeze-procedure.md/json`。該準備稿的 C03／C05「尚未接受」為當時狀態；本票依 parent 新交付視 C03 四檔、C05/C06 六檔已窄接受，沒有改寫舊原件。

Graph project `jcv-podcast-temp-review` generation 2026-10-07T03:37:38Z；list_projects／10-path coverage 已查，tools excluded／missing／not_tracked、workflow／manifest 非當版、package metadata_changed，因此採 bounded source fallback，不 reindex、不以舊圖宣稱完整。

本票僅新增兩份 logical docs 並鏡像 main；Git／tests／CI／VM／production verify／網路派工／source 或 pins mutation／archive 操作均 0。未宣稱四 CI、staging、手機或正式製作通過。
