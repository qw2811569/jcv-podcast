# C13 五份 source archive 精確回收收據

結果：`PASS_EXACT_FIVE_RECLAIMED_PRIVATE_DRAFT_CUSTODY_PRESERVED`。刪除 5 份，精確原檔 bytes 1,407,329,988；未把磁碟 free-space 差額當成果。

執行：`python3 /tmp/p3-c13-reclaim-exact-five-20261023.py`；exit 0；UTC 2026-10-23T05:47:51.629335+00:00 至 2026-10-23T05:48:03.875728+00:00。

原 seal SHA256 `146374091e4f3927fe6d79ad2a04b25663b6fa655d79bae31f1be65621bb2b88`；root 核可 SHA256 `2088b4006431803c976ba215a6d83b705de9395c969a0956a6777fdb4d98581b`。原 seal／核可／manifest／既有存證／C07 三檔保全，另寫此收據。

每份皆先核 lstat、dev、inode、nlink、mode、uid/gid、mtime/ctime、size，所有五份先完成全 SHA，再於各檔 unlink 前重算全 SHA、再驗 fstat/lstat 與 parent fd。逐層 O_DIRECTORY|O_NOFOLLOW、file O_NOFOLLOW|O_NOATIME；只有 dirfd 下 exact basename source.tar.gz 的 unlink；任何 drift 停止後續。未用 glob/rmtree，未刪目錄。

| 原目錄 | 精確 bytes | SHA256 | GitHub asset ID |
| --- | ---: | --- | ---: |
| `p3-native-staging-e35de7d` | 272915984 | `501831239e1b6077648c4fc762a76b5e9dedf89800bb76d68069201ded034961` | 668080303 |
| `p3-native-staging-a20f9a95e7e1` | 275915907 | `e7f58c5e7f09728ca8daf35ee458ca8b11266dcd3abcd16cfce5b01fa7c4275b` | 668084147 |
| `p3-native-staging-19d9da861015` | 281387655 | `29eec034c7ff6192e1a29e38a211c991fe8c0636546254d75a65c4c0c0a9a778` | 668089301 |
| `p3-native-staging-6dbfd958b15e` | 286077986 | `c76e12442f107eda741123449f4a6417e92669ce740edc42bb762aa84741485b` | 668095068 |
| `p3-native-staging-3a2a6d1c639b` | 291032456 | `451f6a8c2a02e479250692c142c2de8bf7adbb163c306240f041b54d68cf1b2e` | 668096883 |

前後磁碟 available bytes（並行工作可能影響差額）：

- `/`：35,186,991,104 → 36,572,651,520。
- `/mnt/data`：17,817,481,216 → 17,817,481,216。

最新 ee1f967 原件仍在：`/home/chenkuichen/app/jcv-podcast/.tmp/p3-native-staging-ee1f967dab3a/source.tar.gz`；全 SHA 與 identity 前後相同：True。五個原目錄、其他 evidence／receipt 保留；沒有 Git、模型、正式或排程操作。

恢復沿原 private draft release `421481666`，manifest asset `668099425`，不得依 requested tag 猜 URL。按上表 exact asset ID 執行 `gh api repos/qw2811569/jcv-podcast/releases/assets/<asset_id> -H "Accept: application/octet-stream"` 將完整 binary 存至新建 0700 scratch；先核本表完整 SHA256 與 bytes，再按 `storage-cold-custody-manifest.json` 的 restore_method 核 pinned Git rows／tar paths、type、mode、symlink 與逐項 content hash，才可解至新空目錄。不可直接覆蓋 live checkout/runtime；native/staging/formal 原 gates 仍有效。

GitHub repo private／draft 與完整下載驗 hash 的原證據見 `storage-cold-custody-seal.json`、`storage-cold-custody-result.json`；root 另獨立核可見 `storage-root-custody-review.json`。本輪不改寫那些歷史原件。

JSON 收據 SHA256：`ba3b7e9f47262271023c5d4819de6b7f9812598e1b3db543106008cf057f6b01`。一時性執行腳本 SHA256：`04f8da4bea99ae725f0047b4aa0d0bdf39a4385559567335ec13f7255cf71332`。
