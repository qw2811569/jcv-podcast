# C14／C08 新 helper 閉包補件

**PREPARED_FROM_UNACCEPTED_C08_NATIVE_SOURCE**。C08 尚未由 root 接受；以下是接受後的最小接線清單，沒有改產品、manifest、package 或啟用 web runtime。

- VM manifest：新增 `podcast/tools/lib/podcast-source-freeze.mjs` 一條，並更新既有 `run-podcast-author-job.mjs` 的接受後 SHA。
- 現行 writer 閉包沒有用到 `podcast-web-session.mjs`，不因 CI 測試 import 它就新增 production pin；它仍保存在完整 Git／來源包與 CI 閉包。
- Friday 的 `ENTRYPOINTS`／`CODE` 都不加這兩支 helper。
- `test:ci` 在 C08 接受後各加入兩份新 tests 一次；目前 79 檔，因此此變動條件式為 81 檔。author 原整檔仍走既有 isolated router。

核對時間 2026-10-23T16:45:53.371707+08:00。真 Claude session `session_01WMUanK3mCk1bCHnEzaNASp`，base `4007ccae9346d9bab18d9ca03f5e3fd75c13f62d`，code commit `b5b1b1baf6765c6a73f10865c57a90d8c7ac937a`、delivery commit `103bfee968ce398723728c4409a04098a7793ca2`。worker 先確認物件已 fetch，本票才只讀 Git blobs／限定 tools 搜尋；沒有 fetch 或輪詢。六檔 bytes／SHA 均與原生 recovery inspection 相符，沒有把 owner 測試結果當作本票已跑過。

## 新增與更新 pins（只在 source 接受後）

| 檔案 | native bytes | SHA256 | 處置 |
| --- | ---: | --- | --- |
| `podcast/tools/lib/podcast-source-freeze.mjs` | 7886 | `bfd573339d94c2094384b3c613d052198b968040fac1eb94192a2a204e939c7e` | 必增 VM pin |
| `podcast/tools/run-podcast-author-job.mjs` | 85115 | `9d20d1cd81c3990604e31f4638d714f2fca400ad4448a1e76c34ed3883c158dc` | 更新既有 VM pin |
| `podcast/tools/lib/podcast-web-session.mjs` | 41917 | `af43a5779c3f143f27c6309912c39478245a32402baff40528fe5f43dd7d54f8` | 現行 runtime 不需新增；完整來源與 CI 仍含它 |

真實 writer 路徑為 `jcv-podcast@.service:8 → run-temporary-vm-lane author (:13、:119–122、:140) → podcast-friday-author-trigger.sh:16 → run-podcast-author-job → podcast-source-freeze`。因此 shared freeze 即使由 web staging 案抽出，也已成為既有 author 的直接 runtime dependency。這只證 source 接線，沒有呼叫 unit、timer 或 author。

shared freeze 的三個 local imports 是 `industry-map-binding.mjs`、`bound-method-snapshots.mjs`、`bound-method-snapshots-read.mjs`；它們已在 VM manifest，native commit bytes 與原 pin 相符，不新增另一套方法凍結入口。web helper 的九條 local imports 除新的 shared freeze 外，其餘八條也是既有 pins，沒有第三個新 helper。

`podcast-web-session.mjs:36` 是 `WEB_NORMAL_ENABLED_BY_DEFAULT=false`；native tools 物件中的 `podcast-web-session` 唯一 inbound imports 出現在兩份新測試／產生的 test driver，tick／inbox／author／handoff 沒有 import。此判斷只適用當前無新正式入口的原生交付；未來若授權某個 installed entry 消費 web helper，才重查該真 runtime closure。額外列 pin 本身不會啟用 runtime，但目前沒有為它擴 manifest 的閉包理由。

## Friday 不追加兩支 helper

沿用前次 `C14-final-runtime-closure-audit.json` 已核的固定 Friday entry closure，不重掃原 17 漂移、507 pins、三 helper 或 Skill filters。當前 `friday-runtime-resources.mjs` SHA `78134357515ba17b68f89c36514ea80a3e46f8a2705b32fee32e974f968656b5` 與前次原件相同。

原生 C08 只改一支既有 production 模組 `run-podcast-author-job.mjs`，另增 shared freeze 與 web helper；三者都不在既有 Friday 固定 code inventory。原閉包中任何既有模組都沒有 C08 delta，因此沒有新增的 Friday inbound edge。既有 `friday-runtime-import-closure.test.mjs` 還會拒絕沒有真 entry import 的額外 mjs inventory，不能直接把兩支塞進 CODE。

通用 `run-temporary-vm-lane` 的 author shell 子路徑，由 VM manifest 負責；Friday signed resources 的 literal ESM 固定清單，沒有因此擴成所有 lane 的 shell 子程式。不得把這兩層混成同一個 closure。這份沒有宣稱任何 final pin count。

## 兩個新 tests 的最小 CI 接線

C08 source 接受後，在既有 `package.json:scripts.test:ci` 尾端各加一次：

```text
podcast/tools/lib/podcast-source-freeze.test.mjs
podcast/tools/lib/podcast-web-session.test.mjs
```

兩檔的 native 指紋：

| 檔案 | bytes | SHA256 |
| --- | ---: | --- |
| `podcast-source-freeze.test.mjs` | 16710 | `781daf353028b43afd52229c4e4f7025a576c4c2a0e03290e8f31fd6b4266fc4` |
| `podcast-web-session.test.mjs` | 62903 | `cb8a83414661119b3bbab98939fec12e6ada67675304ba6b3b72adaa29c1fadc` |

`source-freeze.test.mjs:17` import 另一檔的 `genuineEpisode` fixture；web test :41–44 用自身 file URL 的 `IS_ENTRY` 決定是否註冊 `it`，避免只為取得 fixture 就重跑 web cases。因此兩檔仍需在 test argv 各列一次，不能靠 fixture import 取代 web 測試入口。靜態看到 3 個 freeze `test` 與 14 個 web `it` 定義，不等於本票執行過 17 個 tests。

這些 tests 建立 tmpdir 的合成 podcast／輸出目錄，明示 enabled 的呼叫只發生在測試 fixture。CI selector 不設定 production env、不寫正式設定、不串 Claude 帳號；不加入 `FRIDAY_RUNTIME_ENTRYPOINTS`、不改 author router，也不以 `--test-name-pattern` 或 skip 隱去 cases。後續可沿既有命令驗證：

```text
node --test podcast/tools/lib/podcast-source-freeze.test.mjs podcast/tools/lib/podcast-web-session.test.mjs
```

本票沒有執行此命令。真正接受仍需 C08 原工單互審、root final repin，及同一完整凍結樹的 required CI；這份不代替 source 接受、native web D1／D2／D3、staging 或正式製作驗收。

Graph generation 2026-10-07T03:37:38Z，七 path coverage 為 tools excluded／missing／not_tracked、package metadata_changed；採真 Git blob 與限定本地檔案 fallback，沒有 reindex。C10 `e9666668` 與 Skill 0.4.1 `a5d11be8` 接受狀態由 parent 提供，本票未重做其審查。

僅新增本補件兩份 logical docs 並鏡像 main。Git 僅唯讀、Git mutation／fetch／輪詢／suite／module 執行／model／VM／CI／product writes 均 0，web runtime 保持未啟用。完整 imports、原件 fingerprints、限定搜尋輸出與 recipe 見同名 JSON。
