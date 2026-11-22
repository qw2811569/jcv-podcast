# Root source capture 使用頁

固定controller：`node-source-capture.py`，10,700B，SHA256 `5d21e60b614e0396d514d2f1fde98f4ca8182f1154d2de976a5cc3d8a7e02dc8`。只收metadata，不改產品、不自動修碼／重跑。Root先讀／封manifest及script，從實際repo root執行。每unit最多4dev／1final；這是工具上限，不增加工單更窄額度。

manifest只允下列四個必填欄位及可選engine；預設`node-test`，另一值`python-script`：

```json
{
  "unit": "podcast/review/system-completion-2026-10-26/desktop-ready/cloud-results/example",
  "source_paths": ["podcast/tools/example.mjs", "podcast/tools/example.test.mjs"],
  "dev_tests": ["podcast/tools/example.test.mjs"],
  "final_tests": ["podcast/tools/example.test.mjs"],
  "engine": "node-test"
}
```

全path須clean relative、regular，拒symlink祖先／末件；tests必屬source_paths，Root列齊需釘產品／相依原件。node-test固定`node --test --test-concurrency=1 <完整清單>`；python-script兩份tests清單各恰1個`.test.py`，固定`sys.executable -I -B <該檔>`。不接受argv／shell／任意command。engine／清單／unit均由Root封manifest，首次unit保原bytes後不允換manifest洗額度。

```bash
python3 -I -B podcast/review/system-completion-2026-10-26/desktop-ready/node-source-capture.py \
  --manifest path/to/root-sealed-manifest.json \
  --manifest-sha256 ROOT封定的64字元SHA256 \
  --stage dev
```

final只換`--stage final`。測試deadline預設900s，`--timeout-seconds`只能縮短至正數、不得大於900；另有最多6s own-group cleanup與metadata封裝。O_EXCL intent在source/test/node load之前落盤，missing-load／suite exit非零均吃次數。final先封source pins，前後bytes/SHA/mode差異非零；有final intent就拒dev／再final。前票UNKNOWN／INCOMPLETE或unit mutex忙則不launch，不回收鎖／按PID年齡重試。

保unit/raw/dev-N或final的完整stdout/stderr、actual argv／PID／UTC／exit、before/after產品pins、實際source snapshots、manifest與receipt。fixture的兩個env `PODCAST_NATIVE_PROOF_ROOT`、`PODCAST_APPS_TRANSPORT_PROOF_ROOT`都指向該stage/cases，作者須teardown前把真原件存這裡。Root在seed可精確exclude `<unit>/raw/`；controller不碰.git/info/exclude、不廣排。

不讀FAIL字樣、不首RED kill；等引擎自然退出，保完整footer。deadline／signal才TERM/KILL自己start_new_session的launch PGID，direct wait有界；永遠不宣稱escaped descendant清場。保存實際executable SHA，無額外version/test命令。before/after是指定來源的觀察，非惡意同UID沙盒／全import closure／native產品驗收。

每stage archive為gzip→base64、regular-only安全path/mode/bytes/SHA inventory，完整解壓逐件核回；封裝不算測試輪。小stdout summary指向archive，完整資料保本機；封裝錯誤／不安全proof明記INCOMPLETE、不重跑。receipt描述suite，outcome另含archive結果，以outcome與process exit判整體。

離線驗證：[offline-receipt.json](node-source-capture-offline/workspaces/run-1793039720510372945/offline-receipt.json)，20次真controller CLI／synthetic fake-node及Python fixture，0真Node／產品／模型／網路。覆蓋完整RED7 binary footer、雙engine/env、4+1 cap、missing-load計次、final drift、timeout/foreign、並行互斥、UNKNOWN／closed／symlink拒與完整archive讀回。首入口a.m錯誤與修正負件保於`node-source-capture-offline/attempt1-red.md`；驗證不代新source或CI成功。
