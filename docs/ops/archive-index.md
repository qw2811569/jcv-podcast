# P3 主工作樹證據封存索引

封存日：2026-10-29(Thu)。來源 HEAD `61be6aef29358dc57aba4f2d418f32c22cb59350`。

Private prerelease：[p3-archive-main-untracked-20261029](https://github.com/qw2811569/jcv-podcast/releases/tag/p3-archive-main-untracked-20261029)。每個已封存目錄都有一份 inventory 與一組有序壓縮段；REST asset size／digest 已與本機 SHA256 核對。

逐檔 inventory 保留 path、size、mode、SHA256、mtime 與 symlink target；tar 不跟隨 symlink、按路徑排序、固定 uid/gid/mtime。上傳秘密掃描包含既有 regex 與本機已知秘密值。秘密或未展開複查的壓縮檔排除 payload 上傳；有命中的目錄保留本機，不視為完整備份。

## 目錄與 assets

| 來源目錄 | 狀態 | Release assets |
| --- | --- | --- |
| `podcast/review/valuation-v1-ep64-2026-10-16` | RETIRED | `podcast__review__valuation-v1-ep64-2026-10-16.inventory.json.zst`<br>`podcast__review__valuation-v1-ep64-2026-10-16.tar.zst.part0000` |
| `podcast/review/workflow-optimization-2026-10-23` | RETIRED | `podcast__review__workflow-optimization-2026-10-23.inventory.json.zst`<br>`podcast__review__workflow-optimization-2026-10-23.tar.zst.part0000` |
| `podcast/review/drive-writing` | EXCLUDED；mtime_at_or_after_cutoff |  |
| `cloud/EP66-U32-GTC-pi-research` | RETIRED | `cloud__EP66-U32-GTC-pi-research.inventory.json.zst`<br>`cloud__EP66-U32-GTC-pi-research.tar.zst.part0000` |
| `podcast/review/construction-cloud-2026-10-22` | RETIRED | `podcast__review__construction-cloud-2026-10-22.inventory.json.zst`<br>`podcast__review__construction-cloud-2026-10-22.tar.zst.part0000` |
| `podcast/review/construction-worklist-2026-10-10` | RETIRED | `podcast__review__construction-worklist-2026-10-10.inventory.json.zst`<br>`podcast__review__construction-worklist-2026-10-10.tar.zst.part0000` |
| `podcast/review/ep64-event-copy-2026-10-23` | RETIRED | `podcast__review__ep64-event-copy-2026-10-23.inventory.json.zst`<br>`podcast__review__ep64-event-copy-2026-10-23.tar.zst.part0000` |
| `podcast/review/product-walkthrough-2026-10-23` | RETIRED | `podcast__review__product-walkthrough-2026-10-23.inventory.json.zst`<br>`podcast__review__product-walkthrough-2026-10-23.tar.zst.part0000` |
| `podcast/review/imap-alert-sender-2026-10-13` | RETIRED_UNTRACKED_SUBSET；退休 1 個 untracked 檔；保留 8 檔（詳下列名單） | `podcast__review__imap-alert-sender-2026-10-13.inventory.json.zst`<br>`podcast__review__imap-alert-sender-2026-10-13.tar.zst.part0000` |
| `podcast/review/production-interface-preview-2026-10-09` | RETIRED | `podcast__review__production-interface-preview-2026-10-09.inventory.json.zst`<br>`podcast__review__production-interface-preview-2026-10-09.tar.zst.part0000` |
| `podcast/review/ep62-r068-no-explanations-2026-10-12` | RETIRED_UNTRACKED_SUBSET；退休 1 個 untracked 檔；保留 45 檔（詳下列名單） | `podcast__review__ep62-r068-no-explanations-2026-10-12.inventory.json.zst`<br>`podcast__review__ep62-r068-no-explanations-2026-10-12.tar.zst.part0000` |
| `podcast/review/ep62-r067-copy-cleanup-2026-10-11` | RETIRED_UNTRACKED_SUBSET；退休 1 個 untracked 檔；保留 39 檔（詳下列名單） | `podcast__review__ep62-r067-copy-cleanup-2026-10-11.inventory.json.zst`<br>`podcast__review__ep62-r067-copy-cleanup-2026-10-11.tar.zst.part0000` |
| `podcast/review/imap-ep63-wiring-2026-10-13` | RETIRED_UNTRACKED_SUBSET；退休 4 個 untracked 檔；保留 58 檔（詳下列名單） | `podcast__review__imap-ep63-wiring-2026-10-13.inventory.json.zst`<br>`podcast__review__imap-ep63-wiring-2026-10-13.tar.zst.part0000` |
| `podcast/review/production-reliability-2026-10-09` | RETIRED | `podcast__review__production-reliability-2026-10-09.inventory.json.zst`<br>`podcast__review__production-reliability-2026-10-09.tar.zst.part0000` |
| `podcast/review/construction-plan-2026-10-20` | RETIRED | `podcast__review__construction-plan-2026-10-20.inventory.json.zst`<br>`podcast__review__construction-plan-2026-10-20.tar.zst.part0000` |
| `podcast/review/disk-cleanup-2026-10-18` | RETIRED | `podcast__review__disk-cleanup-2026-10-18.inventory.json.zst`<br>`podcast__review__disk-cleanup-2026-10-18.tar.zst.part0000` |
| `podcast/review/shared-market-data-proposal-2026-10-16` | RETIRED_UPLOADED_UNTRACKED_SUBSET；本輪退休 706 個 untracked；保留 0 檔，tracked 0 檔；秘密命中 1 檔在本機隔離區；詳 Codex-1d | `podcast__review__shared-market-data-proposal-2026-10-16.inventory.json.zst`<br>`podcast__review__shared-market-data-proposal-2026-10-16.tar.zst.part0000` |
| `podcast/review/engineering-copies-20261013` | RETIRED | `podcast__review__engineering-copies-20261013.inventory.json.zst`<br>`podcast__review__engineering-copies-20261013.tar.zst.part0000` |
| `podcast/ep64` | ARCHIVED_VERIFIED；data_episode_keep | `podcast__ep64.inventory.json.zst`<br>`podcast__ep64.tar.zst.part0000` |
| `podcast/ep61` | ARCHIVED_VERIFIED；data_episode_keep | `podcast__ep61.inventory.json.zst`<br>`podcast__ep61.tar.zst.part0000` |
| `podcast/ep65` | ARCHIVED_VERIFIED；data_episode_keep | `podcast__ep65.inventory.json.zst`<br>`podcast__ep65.tar.zst.part0000` |
| `podcast/review/ep64-dev-cards-2026-10-18` | RETIRED_UPLOADED_UNTRACKED_SUBSET；本輪退休 238 個 untracked；保留 2 檔，tracked 0 檔；秘密命中 0 檔在本機隔離區；詳 Codex-1d | `podcast__review__ep64-dev-cards-2026-10-18.inventory.json.zst`<br>`podcast__review__ep64-dev-cards-2026-10-18.tar.zst.part0000` |
| `podcast/review/system-completion-2026-10-23` | RETIRED_UPLOADED_UNTRACKED_SUBSET；本輪退休 2745 個 untracked；保留 5 檔，tracked 0 檔；秘密命中 1 檔在本機隔離區；詳 Codex-1d | `podcast__review__system-completion-2026-10-23.inventory.json.zst`<br>`podcast__review__system-completion-2026-10-23.tar.zst.part0000` |
| `podcast/ep63` | ARCHIVED_VERIFIED；data_episode_keep | `podcast__ep63.inventory.json.zst`<br>`podcast__ep63.tar.zst.part0000` |
| `podcast/review/ep67-recording-2026-10-28` | EXCLUDED；mtime_at_or_after_cutoff |  |
| `podcast/review/ep64-65-transcript-proofread-2026-10-23` | RETIRED | `podcast__review__ep64-65-transcript-proofread-2026-10-23.inventory.json.zst`<br>`podcast__review__ep64-65-transcript-proofread-2026-10-23.tar.zst.part0000` |
| `podcast/review/construction-readiness-2026-10-10` | RETIRED | `podcast__review__construction-readiness-2026-10-10.inventory.json.zst`<br>`podcast__review__construction-readiness-2026-10-10.tar.zst.part0000` |
| `podcast/review/ep65-66-transcripts-notion-2026-10-23` | RETIRED | `podcast__review__ep65-66-transcripts-notion-2026-10-23.inventory.json.zst`<br>`podcast__review__ep65-66-transcripts-notion-2026-10-23.tar.zst.part0000` |
| `podcast/review/ep66-recording-2026-10-23` | RETIRED_UPLOADED_UNTRACKED_SUBSET；本輪退休 287 個 untracked；保留 3 檔，tracked 0 檔；秘密命中 0 檔在本機隔離區；詳 Codex-1d | `podcast__review__ep66-recording-2026-10-23.inventory.json.zst`<br>`podcast__review__ep66-recording-2026-10-23.tar.zst.part0000` |
| `podcast/review/ep62-r066-reselection-2026-10-11` | RETIRED_UNTRACKED_SUBSET；退休 195 個 untracked 檔；保留 108 檔（詳下列名單） | `podcast__review__ep62-r066-reselection-2026-10-11.inventory.json.zst`<br>`podcast__review__ep62-r066-reselection-2026-10-11.tar.zst.part0000` |
| `podcast/ep62` | ARCHIVED_VERIFIED；data_episode_keep | `podcast__ep62.inventory.json.zst`<br>`podcast__ep62.tar.zst.part0000` |
| `podcast/review/ep65-recording-2026-10-21` | RETIRED | `podcast__review__ep65-recording-2026-10-21.inventory.json.zst`<br>`podcast__review__ep65-recording-2026-10-21.tar.zst.part0000` |
| `podcast/review/ep66-card-delivery-2026-10-25` | RETIRED_UPLOADED_UNTRACKED_SUBSET；本輪退休 1504 個 untracked；保留 5 檔，tracked 0 檔；秘密命中 0 檔在本機隔離區；詳 Codex-1d | `podcast__review__ep66-card-delivery-2026-10-25.inventory.json.zst`<br>`podcast__review__ep66-card-delivery-2026-10-25.tar.zst.part0000` |
| `podcast/review/construction-execution-2026-10-10` | RETIRED | `podcast__review__construction-execution-2026-10-10.inventory.json.zst`<br>`podcast__review__construction-execution-2026-10-10.tar.zst.part0000` |
| `podcast/review/construction-execution-2026-10-21` | RETIRED_UPLOADED_UNTRACKED_SUBSET；本輪退休 4304 個 untracked；保留 6 檔，tracked 0 檔；秘密命中 1 檔在本機隔離區；詳 Codex-1d | `podcast__review__construction-execution-2026-10-21.inventory.json.zst`<br>`podcast__review__construction-execution-2026-10-21.tar.zst.part0000` |
| `podcast/data` | ARCHIVED_VERIFIED_SECRET_HITS_EXCLUDED；Codex-1c重新封存untracked；本機保留 | `codex1c__podcast__data.inventory.json.zst`<br>`codex1c__podcast__data.tar.zst.part0000` |
| `podcast/review/system-completion-2026-10-26` | EXCLUDED；owner_active_exclusion |  |
| `podcast/review/claude-app-skills-pilot-2026-10-16` | RETIRED_UPLOADED_UNTRACKED_SUBSET；本輪退休 12946 個 untracked；保留 18 檔，tracked 0 檔；秘密命中 55 檔在本機隔離區；詳 Codex-1d | `podcast__review__claude-app-skills-pilot-2026-10-16.inventory.json.zst`<br>`podcast__review__claude-app-skills-pilot-2026-10-16.tar.zst.part0000` |
| `podcast/review/formal-cutover-2026-10-15` | RETIRED_UPLOADED_UNTRACKED_SUBSET；本輪退休 131022 個 untracked；保留 1714 檔，tracked 1 檔；秘密命中 64 檔在本機隔離區；詳 Codex-1d | `podcast__review__formal-cutover-2026-10-15.inventory.json.zst`<br>`podcast__review__formal-cutover-2026-10-15.tar.zst.part0000` |

## 還原

將 `slug` 換成上表來源目錄把 `/` 改成 `__` 的名稱。只還原到新的空目錄；不要覆蓋工作樹。每個目錄的段數以上表為準，依 part0000、part0001 順序合併。

```bash
tag=p3-archive-main-untracked-20261029
repo=qw2811569/jcv-podcast
slug=podcast__review__valuation-v1-ep64-2026-10-16
assets_dir=$(mktemp -d)
restore_dir=$(mktemp -d)
gh release download "$tag" --repo "$repo" --dir "$assets_dir" \
  --pattern "$slug.tar.zst.part*" --pattern "$slug.inventory.json.zst" \
  --pattern "SHA256SUMS*"
(cd "$assets_dir" && cat SHA256SUMS* | sha256sum -c --ignore-missing)
cat "$assets_dir/$slug.tar.zst.part"* | zstd -d --long=31 | \
  tar -xpf - --no-same-owner -C "$restore_dir"
zstd -d --long=31 -c "$assets_dir/$slug.inventory.json.zst" > "$assets_dir/inventory.json"
python3 - "$assets_dir/inventory.json" "$restore_dir" <<'PYVERIFY'
import hashlib,json,os,stat,sys
from pathlib import Path
inv=json.loads(Path(sys.argv[1]).read_text());root=Path(sys.argv[2])
expected=set()
for row in inv["entries"]:
    if not row["upload"]: continue
    p=root/row["path"];s=p.lstat()
    assert stat.S_IMODE(s.st_mode)==row["mode"], row["path"]
    if row["kind"]=="regular":
        assert stat.S_ISREG(s.st_mode) and s.st_size==row["size"],row["path"]
        h=hashlib.sha256()
        with p.open("rb") as f:
            for b in iter(lambda:f.read(1048576),b""):h.update(b)
        assert h.hexdigest()==row["sha256"],row["path"]
    elif row["kind"]=="symlink":
        assert stat.S_ISLNK(s.st_mode) and os.readlink(p)==row["target"],row["path"]
    else: assert stat.S_ISDIR(s.st_mode),row["path"]
    if row["kind"]!="directory": expected.add(row["path"])
actual=set()
for d,ds,fs in os.walk(root,followlinks=False):
    for name in ds+fs:
        p=Path(d)/name
        if p.is_symlink() or not p.is_dir():actual.add(str(p.relative_to(root)))
assert actual==expected,"restored membership mismatch"
for row in sorted(inv["entries"],key=lambda r:len(r["path"]),reverse=True):
    if row["upload"]: os.utime(root/row["path"],ns=(row["mtime_ns"],row["mtime_ns"]),follow_symlinks=False)
print("PASS_UPLOADED_SUBSET",inv["root"],len(expected),"excluded_originals_not_archived",sum(not r["upload"] for r in inv["entries"]))
PYVERIFY
```

實際還原演練：`podcast/review/valuation-v1-ep64-2026-10-16`，PASS；完整下載所有段、解入新空目錄，逐檔核 SHA256／mode／清單。

## 保留與驗收界線

- `formal-cutover-2026-10-15` 的最新實際檔案為 2026-10-22(Thu)，原目錄 mtime 誤判已更正；含 1 個 tracked 檔，所以保留原件並提出只封存類 ignore。
- `system-completion-2026-10-26`、`drive-writing`、`ep67-recording-2026-10-28` 與 desktop-writer 保留。
- Codex-1歷史（本輪重新封存見下節）：podcast/data 在初盤後於 2026-10-29(Thu) 03:25 出現檔案更新，本次 snapshot assets 已撤下，改列排除且不 ignore；podcast/ep* 原件不刪。含 tracked 檔或現用 symlink 依賴的目錄只封存；秘密命中與 opaque 壓縮檔保留；只封存類的 ignore 提案涵蓋部分封存，並不表示排除檔已備份或可刪。
- 主工作樹 HEAD／branch 與 tracked 檔不由本票更改；index 原始 SHA 在多人施工期間變動，mode/object 仍 exact、cached diff 空。.gitignore 僅在 cleanup 分支提出，未 merge，主樹 status 是實際退休後數字。
- 原驗回 404／decoder memory、mtime 政策修正、秘密來源補掃與暫存名稱碰撞紀錄保留於本機 receipt；恢復只處理控制器，不重置 source／review 額度。
- 正式、staging、Notion 未操作；沒有執行 worktree prune、ref 刪除或 Git GC 命令。首次 commit 出現 Git 背景 auto-packing 提示，實際 GC/prune 影響無法補證，故不宣稱完整通過無 GC 限制；這份封存不代工程或節目發布驗收。

本機完整回執：`.tmp/cleanup-20261029/codex1/receipt.json`；盤點：同目錄 `preflight.json`。

首次 commit `4dc6d781` 未停用 Git 自動維護而出現 auto-packing 提示；讀回時無 active gc/repack/prune 程序及 gc.pid，原 `61be6aef` 與 cleanup commit 仍存在。未有事前 objects/prune inventory，所以實際影響為 UNKNOWN，保留負件。後續 Git 命令使用 `-c gc.auto=0 -c maintenance.auto=false`，未改共用 Git 設定。原件與 refs 的保全不因此擴張成全 repo 無副作用證明。

## Codex-1b 逐檔退休（2026-10-29 Thu）

沿用 Codex-1 inventory、Release 原件與秘密 gate；待刪清單以 `git ls-files` 排除 tracked，不使用 ignore 規則判斷。刪前核 size、mtime、SHA256、inode、mode 與程序 cwd／fd／maps；STOP-RETIRE 存在即保留。原封存包未重建，tracked 檔與未上傳的排除檔均保留。本輪主工作樹 `.gitignore`、HEAD 與 index 未由本票寫入。

### `podcast/review/ep62-r067-copy-cleanup-2026-10-11`

狀態 `RETIRED_UNTRACKED_SUBSET`；刪除 1 檔，保留 39 檔。

保留的 tracked 檔：

- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/candidate-final.json`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/candidate-generic-qa.json`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/candidate.json`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/check-final.json`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/claude-apply.json`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/codex-brief.md`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/codex-last-message.md`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/codex-review-final-original.md`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/codex-review-original.md`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/copy-template-final.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/copy-template-green.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/delivery.md`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/dependency-green.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/disclaimer-red.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/environment-receipt.json`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/handoff.md`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/integration-attempt.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/invariants-before.json`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/invariants-readback.json`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/named-template-red.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/negative-fixture-final.exit`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/negative-fixture-final.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/publication-red.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/python-final.exit`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/python-final.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/render-regression-final.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/runtime-attempt-1.exit`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/runtime-attempt-1.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/runtime-files-for-pin.json`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/runtime-final.exit`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/runtime-final.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/runtime-pre-named-template.exit`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/runtime-pre-named-template.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/tdd-red.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/template-attempt.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/template-red.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/visual-copy-red.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/writer-green.log`
- `podcast/review/ep62-r067-copy-cleanup-2026-10-11/writer-red.log`

保留原因計數：{"tracked": 39}。

### `podcast/review/ep62-r068-no-explanations-2026-10-12`

狀態 `RETIRED_UNTRACKED_SUBSET`；刪除 1 檔，保留 45 檔。

保留的 tracked 檔：

- `podcast/review/ep62-r068-no-explanations-2026-10-12/candidate-final.json`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/candidate-generic-qa-final.json`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/candidate-generic-qa.json`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/candidate.json`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/chain-final.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/chain-green.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/chain-single.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/check-final-status.json`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/check-final.exit`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/check-final.json`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/claude-apply.json`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/claude-review-brief.md`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/clock-red.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/codex-brief.md`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/codex-last-message.md`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/codex-review-original.md`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/copy-template-final.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/copy-template-green.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/copy-template-render-final.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/delivery.md`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/disclosure-green.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/environment-receipt.json`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/full-regression-fixes.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/handoff.md`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/invariants-before.json`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/invariants-readback.json`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/negative-final.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/python-final.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/python-verified.exit`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/python-verified.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/runtime-all-green.exit`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/runtime-all-green.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/runtime-attempt.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/runtime-files-for-pin.json`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/runtime-final.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/runtime-verified.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/tdd-attempt.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/tdd-green-attempt.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/tdd-red.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/template-attempt.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/template-final-words-red.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/template-gate-red.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/template-green.log`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/verification-receipt.json`
- `podcast/review/ep62-r068-no-explanations-2026-10-12/visual-readback.json`

保留原因計數：{"tracked": 45}。

### `podcast/review/imap-alert-sender-2026-10-13`

狀態 `RETIRED_UNTRACKED_SUBSET`；刪除 1 檔，保留 8 檔。

保留的 tracked 檔：

- `podcast/review/imap-alert-sender-2026-10-13/codex-brief.md`
- `podcast/review/imap-alert-sender-2026-10-13/codex-last-message.md`
- `podcast/review/imap-alert-sender-2026-10-13/config-check.json`
- `podcast/review/imap-alert-sender-2026-10-13/delivery.md`
- `podcast/review/imap-alert-sender-2026-10-13/green-tests.log`
- `podcast/review/imap-alert-sender-2026-10-13/red-broker-test.log`
- `podcast/review/imap-alert-sender-2026-10-13/red-test.log`
- `podcast/review/imap-alert-sender-2026-10-13/runtime-pins.json`

保留原因計數：{"tracked": 8}。

### `podcast/review/imap-ep63-wiring-2026-10-13`

狀態 `RETIRED_UNTRACKED_SUBSET`；刪除 4 檔，保留 58 檔。

保留的 tracked 檔：

- `podcast/review/imap-ep63-wiring-2026-10-13/baseline-dirty-hashes.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/baseline-status.bin`
- `podcast/review/imap-ep63-wiring-2026-10-13/codex-brief-r2.md`
- `podcast/review/imap-ep63-wiring-2026-10-13/codex-brief.md`
- `podcast/review/imap-ep63-wiring-2026-10-13/codex-last-message-r2.md`
- `podcast/review/imap-ep63-wiring-2026-10-13/codex-last-message.md`
- `podcast/review/imap-ep63-wiring-2026-10-13/consumer-binding.tap`
- `podcast/review/imap-ep63-wiring-2026-10-13/delivery.md`
- `podcast/review/imap-ep63-wiring-2026-10-13/dirty-preservation.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/green-binding.tap`
- `podcast/review/imap-ep63-wiring-2026-10-13/green-handoff.tap`
- `podcast/review/imap-ep63-wiring-2026-10-13/host-metadata.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/imported-files.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/live-early-release.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/live-prefetch.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/live-prefetch.stderr`
- `podcast/review/imap-ep63-wiring-2026-10-13/live-reader-metadata.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/live-reader-summary.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/p4-answers-20261013.md`
- `podcast/review/imap-ep63-wiring-2026-10-13/portable-consumer-tests.tap`
- `podcast/review/imap-ep63-wiring-2026-10-13/portable-r066-test.tap`
- `podcast/review/imap-ep63-wiring-2026-10-13/python-tests.exit`
- `podcast/review/imap-ep63-wiring-2026-10-13/python-tests.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-baseline.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-callsites.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-change-manifest.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-host-readback.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-negative.exit`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-negative.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-public-field-readback.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-python.exit`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-python.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-reader-gate.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-recording.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-runtime-source-pins.sha256`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-runtime.exit`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-runtime.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-shared-context-check.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-source-pins.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-targeted-final.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-targeted.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/r2-verification-receipt.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/reader-gate-tests.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/red-binding.tap`
- `podcast/review/imap-ep63-wiring-2026-10-13/red-handoff.tap`
- `podcast/review/imap-ep63-wiring-2026-10-13/runtime-attempt2.exit`
- `podcast/review/imap-ep63-wiring-2026-10-13/runtime-attempt2.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/runtime-files-for-pin.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/runtime-final.exit`
- `podcast/review/imap-ep63-wiring-2026-10-13/runtime-final.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/runtime-source-pins.sha256`
- `podcast/review/imap-ep63-wiring-2026-10-13/runtime-tests.exit`
- `podcast/review/imap-ep63-wiring-2026-10-13/runtime-tests.log`
- `podcast/review/imap-ep63-wiring-2026-10-13/shared-context-check.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/verification-receipt.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/wiring-change-manifest.json`
- `podcast/review/imap-ep63-wiring-2026-10-13/wiring-tests.tap`
- `podcast/review/imap-ep63-wiring-2026-10-13/wiring.patch`

保留原因計數：{"tracked": 58}。

### `podcast/review/formal-cutover-2026-10-15`

狀態 `RETAINED_RECEIPT_STATUS_GATE`；刪除 0 檔，保留 132800 檔。

原 receipt 狀態為 `PARTIAL_ARCHIVE_VERIFIED_RETAINED`；本票僅授權 `ARCHIVED_VERIFIED` 目錄，未取得額外授權前保留全部。

保留的 tracked 檔：

- `podcast/review/formal-cutover-2026-10-15/bugfix-operator-decision.md`

### `podcast/review/ep62-r066-reselection-2026-10-11`

狀態 `RETIRED_UNTRACKED_SUBSET`；刪除 195 檔，保留 108 檔。

保留的 tracked 檔：

- `podcast/review/ep62-r066-reselection-2026-10-11/actual-preflight-block.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/claude-freeze.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/claude-promotion.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/claude-review-checklist.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/codex-brief-r2.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/codex-brief-r3.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/codex-brief-r4.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/codex-brief.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/codex-last-message-r2.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/codex-last-message-r3.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/codex-last-message-r4.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/codex-last-message.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/codex-review.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/consumer-read-map.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/delivery-readback.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/delivery.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/green-consumer-closure.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/green-fixture-compatibility.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/log-labels.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/originals-readback.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/originals/manifest.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/originals/q2-preservation-addendum.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/prepare-current-source.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/prepare-reviewable.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/python-final.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/python-tests.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r2-candidate-integrity.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r2-fixes-green.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r2-freeze-check.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r2-history-rows.csv`
- `podcast/review/ep62-r066-reselection-2026-10-11/r2-originals-readback.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r2-prepare.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r2-python-final.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r2-runtime-final.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r2-source-audit.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r2-targeted-green.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r2-tdd-red.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-consumers-green.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-consumers-red.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-environment-readback.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-first-green.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-fixture-compatibility.exit`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-fixture-compatibility.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-formal-checker-green.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-formal-checker-red.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-negative-fixtures.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-originals-readback.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-promotion-check.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-python-final.exit`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-python-final.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-r064-regression.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-runtime-accepted.exit`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-runtime-accepted.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-runtime-final.exit`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-runtime-final.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-runtime-verified.exit`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-runtime-verified.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-targeted-final.exit`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-targeted-final.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-targeted-green.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r3-tdd-red.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-annotation-idempotence.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-background-not-due.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-environment-readback.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-handoff.md`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-invariants-before.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-invariants-readback.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-live-annotation-readback.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-python-final.exit`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-python-final.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-python.exit`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-python.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-reader-regression-attempt.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-reader-regression-final.exit`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-reader-regression-final.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-readers-green-attempt.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-runtime-attempt.exit`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-runtime-attempt.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-runtime-files-for-pin.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-runtime-final.exit`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-runtime-final.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-shadow-report-readback.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-targeted-attempt.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-targeted-attempt2.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-targeted-final.exit`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-targeted-final.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-tdd-red.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/r4-warning-readback.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/runtime-files-for-pin.json`
- `podcast/review/ep62-r066-reselection-2026-10-11/runtime-final.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/runtime-initial.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/targeted-compatibility.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-green-forecast-publication-final.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-green-forecast-publication.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-green-preflight.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-green-producer.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-green-publication-history.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-green-r7-exception.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-green-real-consumers.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-green-resolver-api.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-red-forecast-consumer.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-red-freeze-integration.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-red-producer.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-red-publication-history.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-red-r7-exception.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-red-real-consumers.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-red-resolver.log`
- `podcast/review/ep62-r066-reselection-2026-10-11/tdd-red.log`

保留原因計數：{"tracked": 108}。

## Root 本機冷封檔補送

本機三個 tar.gz 與原 inventory／receipt 路徑保持原樣；以下為秘密 gate 與 GitHub Release digest 驗回結果。所有 assets 均以原 bytes 上傳，metadata asset 名用路徑前綴避免同名覆蓋。原本 `SHA256SUMS` 不改，新增項目列於 `SHA256SUMS.codex1b`。

| 本機原檔 | 狀態 | Asset | SHA256 |
| --- | --- | --- | --- |
| `.tmp/cold-archives/ep66-core4-retired-candidate-corrected-20261025.tar.gz` | UPLOADED_VERIFIED | `ep66-core4-retired-candidate-corrected-20261025.tar.gz` | `081e2a74689cc1f31d704ce4af5c7c5e1a38d60adba6c808829c0deec8608245` |
| `podcast/review/system-completion-2026-10-26/storage-cleanup/snapshot-inventory.json` | UPLOADED_VERIFIED | `storage-cleanup__snapshot-inventory.json` | `c09550184bbd4994f455840385222de5e2421e76e6bc32b9b93566353ec465c2` |
| `podcast/review/system-completion-2026-10-26/storage-cleanup/snapshot-retirement-receipt.json` | UPLOADED_VERIFIED | `storage-cleanup__snapshot-retirement-receipt.json` | `75d8b254b108fedb74da711ec321cac055aac2da3c6643e7fff2b2d32b054194` |
| `podcast/review/system-completion-2026-10-26/storage-cleanup/replay-snapshots/snapshot-inventory.json` | UPLOADED_VERIFIED | `replay-snapshots__snapshot-inventory.json` | `4817fb40fecfa66cf6e943ca2d624e17ffedb8d458f83d2dcf76c2c2f1706468` |
| `podcast/review/system-completion-2026-10-26/storage-cleanup/replay-snapshots/snapshot-retirement-receipt.json` | UPLOADED_VERIFIED | `replay-snapshots__snapshot-retirement-receipt.json` | `f97e37bd470333851bf581323cdd9524991a16fa9573c0f605dba419e5a9334a` |
| `.tmp/cleanup-20261029/codex1b/SHA256SUMS.codex1b` | UPLOADED_VERIFIED | `SHA256SUMS.codex1b` | `5ef185d50360a5f0dfac4d4ef1bf52b6d929f64253c346d2df2a78692c65a201` |
| `.tmp/cold-archives/retired-r42-r43-source-snapshots-20261026.tar.gz` | STOPPED_SECRET_GATE；未視為已備份 | 未上傳或未完成，詳本機 receipt | `740e62e1616b38489727096ea889855a9eb4146185492e36175803de19310d80` |
| `.tmp/cold-archives/retired-card-r7-closed-replays-20261026.tar.gz` | STOPPED_SECRET_GATE；未視為已備份 | 未上傳或未完成，詳本機 receipt | `bfc3945144ebd0c43f7aa2a83a90ee5dedc964cda1278b453b31a0a96d87ced4` |

本輪詳細原件：主工作樹 `.tmp/cleanup-20261029/codex1b/receipt.json`、逐目錄 `*.deleted.jsonl`。

## Codex-1c：podcast/data 重新封存與秘密檔隔離（2026-10-29 Thu）

封存前再次確認最近30分鐘無寫入、無程序開啟；只封存不在主工作樹 `git ls-files` 的 9021 個檔案，排除 67 個 tracked 檔。原秘密 gate 命中 7 檔未上傳；其餘以原決定性 tar／zstd／分段上傳流程完成，所有 asset size／digest 讀回一致。本機 data 原件不刪。舊版撤回事實仍保留，本輪新名稱以前綴 `codex1c__` 區分。

| Asset | Size (bytes) | SHA256 |
| --- | ---: | --- |
| `codex1c__podcast__data.inventory.json.zst` | 308785 | `5b4c997645d53265053c99fca933d28df9c4da55c907292ae4b244a4498a7b60` |
| `codex1c__podcast__data.tar.zst.part0000` | 599655613 | `dc563c16926f6aae4ffe4f1c9c8384e8cce382e3a18b0135d9f1176454323bae` |
| `SHA256SUMS.codex1c` | 214 | `19e76fc04a88c88355c05e788c7df6d84d027243829a5fbd34e2b21037cc2fee` |

新 inventory 只列本輪 untracked 及其必要父目錄；`upload:false` 的秘密 gate 命中檔不在 tar 內。`SHA256SUMS.codex1c` 補列本輪 asset，原有 checksum assets 不覆寫。此節取代舊表中 podcast/data 撤回版本的恢復位置。

還原到全新的空目錄（保留原 inventory 的 mode／symlink，勿覆蓋工作樹）：

```bash
mkdir -p /tmp/p3-data-restore-new
gh release download p3-archive-main-untracked-20261029 --repo qw2811569/jcv-podcast --dir /tmp/p3-data-restore-new --pattern 'codex1c__podcast__data.inventory.json.zst' --pattern 'codex1c__podcast__data.tar.zst.part0000' --pattern 'SHA256SUMS.codex1c'
cd /tmp/p3-data-restore-new
sha256sum -c SHA256SUMS.codex1c
zstd -d --long=31 -c codex1c__podcast__data.inventory.json.zst > inventory.json
cat codex1c__podcast__data.tar.zst.part* | zstd -d --long=31 | tar --no-same-owner --same-permissions -xf -
```

秘密檔另在本機私有 quarantine，候選 129 檔，結果 `{"QUARANTINED": 129}`；每個已搬檔核同inode、size／SHA256與mtime保留，檔600／目錄700，不刪除。Codex-1b另有21筆封包內命中，因 `.tmp/cold-archives/`／Root範圍禁動而維持原封包，不解包搬動。quarantine／manifest未上傳。

原件：主工作樹 `.tmp/cleanup-20261029/codex1c/receipt.json`、`summary.md`；本機 `.tmp/secret-quarantine-20261029/manifest.json`。主工作樹 HEAD／index／tracked 原件不由本票修改，PR 未合併。

## Codex-1d：部分封存目錄的已備份 untracked 退休（2026-10-29 Thu）

本節接續 Codex-1／1b／1c，依本人本票明確授權，退休原 `PARTIAL_ARCHIVE_VERIFIED_RETAINED` 目錄內已上傳並驗回的 untracked 子集。Codex-1b 的原限制與 STOPPED 紀錄保留為歷史，不再代表本節後的目錄現況。

8 份 inventory 均由 GitHub Release 重新下載、核 SHA256 並與本機原 inventory 完整相同；所有 tar 段 size／digest 重新讀回一致。tar 成員與 inventory 的完整對應沿用已有真下載稽核，缺稽核的 5 包本輪串流下載，逐成員核 size／SHA256／mode／symlink target，不解到工作樹。每檔刪前再核 inventory 的 size／mtime／SHA256／inode／mode，分批刷新程序 cwd／fd／maps 與 `git ls-files`；不跟隨 symlink，STOP-RETIRE 存在即停止。

tracked、未上傳壓縮包、inventory 外或不符的檔案保留。Codex-1c 的隔離 manifest 與本輪 8 目錄合計 122 個秘密命中原件逐一驗 size／mtime／SHA256／inode，原路徑已搬空；隔離區保持原樣，不上傳、不刪除。podcast/data 與 system-completion-2026-10-26、既有工作副本和冷封包不在本輪刪除範圍。

| 目錄 | 本輪刪除 | 本機保留 | tracked | 隔離秘密檔 |
| --- | ---: | ---: | ---: | ---: |
| `podcast/review/shared-market-data-proposal-2026-10-16` | 706 | 0 | 0 | 1 |
| `podcast/review/ep64-dev-cards-2026-10-18` | 238 | 2 | 0 | 0 |
| `podcast/review/system-completion-2026-10-23` | 2745 | 5 | 0 | 1 |
| `podcast/review/ep66-recording-2026-10-23` | 287 | 3 | 0 | 0 |
| `podcast/review/ep66-card-delivery-2026-10-25` | 1504 | 5 | 0 | 0 |
| `podcast/review/construction-execution-2026-10-21` | 4304 | 6 | 0 | 1 |
| `podcast/review/claude-app-skills-pilot-2026-10-16` | 12946 | 18 | 0 | 55 |
| `podcast/review/formal-cutover-2026-10-15` | 131022 | 1714 | 1 | 64 |

### `podcast/review/shared-market-data-proposal-2026-10-16`

本目錄無 tracked 檔。

Release inventory：`podcast__review__shared-market-data-proposal-2026-10-16.inventory.json.zst`；tar：`podcast__review__shared-market-data-proposal-2026-10-16.tar.zst.part0000`。還原沿本頁原指令至全新空目錄，不覆寫工作樹。

### `podcast/review/ep64-dev-cards-2026-10-18`

本目錄無 tracked 檔。

本機保留原因：{"not_uploaded": 2}。逐檔清單見本票 receipt。

Release inventory：`podcast__review__ep64-dev-cards-2026-10-18.inventory.json.zst`；tar：`podcast__review__ep64-dev-cards-2026-10-18.tar.zst.part0000`。還原沿本頁原指令至全新空目錄，不覆寫工作樹。

### `podcast/review/system-completion-2026-10-23`

本目錄無 tracked 檔。

本機保留原因：{"not_uploaded": 5}。逐檔清單見本票 receipt。

Release inventory：`podcast__review__system-completion-2026-10-23.inventory.json.zst`；tar：`podcast__review__system-completion-2026-10-23.tar.zst.part0000`。還原沿本頁原指令至全新空目錄，不覆寫工作樹。

### `podcast/review/ep66-recording-2026-10-23`

本目錄無 tracked 檔。

本機保留原因：{"not_uploaded": 3}。逐檔清單見本票 receipt。

Release inventory：`podcast__review__ep66-recording-2026-10-23.inventory.json.zst`；tar：`podcast__review__ep66-recording-2026-10-23.tar.zst.part0000`。還原沿本頁原指令至全新空目錄，不覆寫工作樹。

### `podcast/review/ep66-card-delivery-2026-10-25`

本目錄無 tracked 檔。

本機保留原因：{"not_uploaded": 5}。逐檔清單見本票 receipt。

Release inventory：`podcast__review__ep66-card-delivery-2026-10-25.inventory.json.zst`；tar：`podcast__review__ep66-card-delivery-2026-10-25.tar.zst.part0000`。還原沿本頁原指令至全新空目錄，不覆寫工作樹。

### `podcast/review/construction-execution-2026-10-21`

本目錄無 tracked 檔。

本機保留原因：{"not_uploaded": 6}。逐檔清單見本票 receipt。

Release inventory：`podcast__review__construction-execution-2026-10-21.inventory.json.zst`；tar：`podcast__review__construction-execution-2026-10-21.tar.zst.part0000`。還原沿本頁原指令至全新空目錄，不覆寫工作樹。

初次因 root 擁有的歷史檔案權限停止；負件留於本票 initial-retirement-receipt.json。後續只對同一 inventory 已核相符的檔案逐檔提權 unlink，未 chmod／chown，原額度與來源不重置。

### `podcast/review/claude-app-skills-pilot-2026-10-16`

本目錄無 tracked 檔。

本機保留原因：{"not_uploaded": 18}。逐檔清單見本票 receipt。

Release inventory：`podcast__review__claude-app-skills-pilot-2026-10-16.inventory.json.zst`；tar：`podcast__review__claude-app-skills-pilot-2026-10-16.tar.zst.part0000`。還原沿本頁原指令至全新空目錄，不覆寫工作樹。

### `podcast/review/formal-cutover-2026-10-15`

保留的 tracked 原件：

- `podcast/review/formal-cutover-2026-10-15/bugfix-operator-decision.md`

本機保留原因：{"not_uploaded": 1713, "tracked": 1}。逐檔清單見本票 receipt。

Release inventory：`podcast__review__formal-cutover-2026-10-15.inventory.json.zst`；tar：`podcast__review__formal-cutover-2026-10-15.tar.zst.part0000`。還原沿本頁原指令至全新空目錄，不覆寫工作樹。

巢狀 `.git` 為獨立目錄型 repo，已核無主 repo worktree 登記；現存成員全在 inventory 且均上傳、原 bytes 相符後退休，秘密命中原件先已隔離。

本輪詳細收據：主工作樹 `.tmp/cleanup-20261029/codex1d/receipt.json`、逐目錄 `*.deleted.jsonl`、`summary.md`。主工作樹 HEAD／index／tracked 檔未由本票修改；PR #37 僅更新本文件、未 merge。

## 秘密隔離區上傳與本機刪除（2026-10-29 Thu）

本人 2026-10-29 選「上傳到既有 Release」：先上傳、讀回核 digest，再刪本機副本。選之前已告知內容：93 檔含現用秘密值、GitHub／Anthropic token 10 檔、私鑰 6 檔、AWS key 4 檔；repo 雖私有，凡有 repo 存取權者都能取得。本節取代 Codex-1c／1d「quarantine／manifest 未上傳、不刪除」的現況描述，原文保留為歷史。

| asset | bytes | SHA256 |
| --- | ---: | --- |
| `secret-quarantine-20261029.tar.zst` | 553205672 | `a7ba04878823ed69dd1a61ac7ce7336b542a093e678cb8481a7d0a6fb5643e31` |
| `secret-quarantine-20261029.SHA256SUMS` | 101 | `c3d582834437cdeafb3fe61a2cff81fa635407efb8fc2b8f3153419b4658d0db` |

內容是整個 `.tmp/secret-quarantine-20261029/`（129 個隔離檔＋`manifest.json`），tar `--sort=name --format=pax` 保留原 mode／mtime，zstd -10。讀回：Release 下載 bytes 與本機封包相同；解開後 129 檔 size／SHA256 與 manifest 全符、成員集合 130 檔一致、manifest bytes 相同。之後刪除本機隔離區及暫存封包、解開副本。Codex-1b 封包內 21 筆命中（`.tmp/cold-archives/`）不在本次範圍。

需要時才還原：在獨立子程序裡解到 `mktemp` 新建的空目錄，任一步失敗就停，不解進主工作樹、不覆寫既有檔；原路徑對照見 manifest 的 `original_path`：

```bash
(
  set -euo pipefail
  restore_dir="$(mktemp -d /tmp/p3-secret-restore.XXXXXXXX)"
  gh release download p3-archive-main-untracked-20261029 --repo qw2811569/jcv-podcast --dir "$restore_dir" --pattern 'secret-quarantine-20261029.*'
  cd "$restore_dir"
  sha256sum -c secret-quarantine-20261029.SHA256SUMS
  zstd -dc secret-quarantine-20261029.tar.zst | tar --no-same-owner --keep-old-files -C "$restore_dir" -xf -
  echo "restored to $restore_dir"
)
```


## Phase 2：主工作樹剩餘 untracked 封存與退休（2026-10-30 Fri）

依 Phase 1 盤點的 38 組 ARCHIVE_THEN_RETIRE 與 4 組 NEEDS_OWNER（local-conformance／local-products／local-validation／cloud）執行；這 4 組由主責 Claude（P3 jcv-podcast-f9）依本人 2026-10-29 裁示（舊證據夾到秘密的冷封副本可上傳私有 Release、讀回核 SHA 後刪本機）適用，本人本輪未另行表示；5 組 KEEP 不納入。含秘密的歷史冷封內容沿本人 2026-10-29 裁示上傳本頁既有 private prerelease，不進 Git 歷史。秘密內容不在文件或 log 展開。

本輪 42 組共用一份逐檔 inventory 與一組決定性 tar／zstd 分段。inventory 保留 path／size／mode／mtime_ns／dev／inode／SHA256／symlink target；tar 依 path 排序，uid/gid/mtime 正規化為 0，regular 成員各自保存 bytes，不跟隨 symlink。名稱前綴 `phase2_20261030__`，未覆寫既有 asset。

| Asset | bytes | SHA256 |
| --- | ---: | --- |
| `phase2_20261030__main_untracked.inventory.json.zst` | 3466412 | `6341fac33fdb54aee39fc71f04fa650209f96b0875f9cb1d4b5df5129a0e475a` |
| `phase2_20261030__main_untracked.tar.zst.part0000` | 354433985 | `81cc5cc875bc6fa753129dd93aa3965d213a78cba7503bc2bce81399e565d233` |
| `SHA256SUMS.phase2_20261030` | 232 | `09aa0b6ca3b55041af9a302827c9fb7350b36d9381846561afd9e57f9691c682` |

所有 asset REST size／digest 與本機 SHA256 相同；本輪另從 Release 真下載 inventory、checksum 與全部 tar 段，逐成員核 size／SHA256／mode／symlink target 和完整集合，98575 成員全部相符。刪前以 Phase 1 size／mtime_ns／SHA256／dev／inode／mode 重核，逐批查程序 cwd／fd／maps，保留漂移、新增、tracked 與現用引用；以 O_NOFOLLOW 逐層開啟父目錄並按 dirfd unlink，不遞迴刪除。

退休 98575 檔、logical 2411391924 B、檔案配置量合計 2675933184 B；後者不是 filesystem 可用量變化的單因歸屬。空目錄留在原處。主工作樹 HEAD／index／tracked 原 bytes 與 mode 保持相同；不 restore／fast-forward／merge 主工作樹，也不碰正式機、staging、Notion、Telegram 或 EP68 timer。

需要時只還原到全新空目錄；各 part 按名稱排序串接，checksum 必須全過。mtime 在 tar 內已正規化，原 mtime_ns 以 inventory 為準。以下獨立子程序有 pipefail 及 keep-old-files，任一步失敗即停：

```bash
(
  set -euo pipefail
  assets_dir="$(mktemp -d /tmp/p3-phase2-assets.XXXXXXXX)"
  restore_dir="$(mktemp -d /tmp/p3-phase2-restore.XXXXXXXX)"
  gh release download p3-archive-main-untracked-20261029 --repo qw2811569/jcv-podcast --dir "$assets_dir" --pattern 'phase2_20261030__main_untracked.*' --pattern 'SHA256SUMS.phase2_20261030'
  cd "$assets_dir"
  printf '%s  %s\n' '09aa0b6ca3b55041af9a302827c9fb7350b36d9381846561afd9e57f9691c682' 'SHA256SUMS.phase2_20261030' | sha256sum -c -
  sha256sum -c SHA256SUMS.phase2_20261030
  zstd -d --long=31 -c phase2_20261030__main_untracked.inventory.json.zst > "$assets_dir/inventory.json"
  cat phase2_20261030__main_untracked.tar.zst.part* | zstd -d --long=31 -c | tar --no-same-owner --same-permissions --keep-old-files -C "$restore_dir" -xf -
  echo "restored to $restore_dir"
)
```

逐檔刪除清單及刪前 metadata：主工作樹 `.tmp/cleanup-20261030/phase2/deleted.jsonl`；保留／新增清單與逐組對照：同目錄 `receipt.json`；fresh full tar 讀回：`phase2_20261030__main_untracked.tar-readback.json`；總報告 `.tmp/cleanup-20261030/phase2-report.md`。遠端 inventory 可從上表獨立取得，還原不依賴本機收據。此節只記封存／退休，不代工程或內容驗收。
