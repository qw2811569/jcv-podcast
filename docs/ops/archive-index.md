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
| `podcast/review/imap-alert-sender-2026-10-13` | ARCHIVED_VERIFIED；tracked_files_keep | `podcast__review__imap-alert-sender-2026-10-13.inventory.json.zst`<br>`podcast__review__imap-alert-sender-2026-10-13.tar.zst.part0000` |
| `podcast/review/production-interface-preview-2026-10-09` | RETIRED | `podcast__review__production-interface-preview-2026-10-09.inventory.json.zst`<br>`podcast__review__production-interface-preview-2026-10-09.tar.zst.part0000` |
| `podcast/review/ep62-r068-no-explanations-2026-10-12` | ARCHIVED_VERIFIED；tracked_files_keep | `podcast__review__ep62-r068-no-explanations-2026-10-12.inventory.json.zst`<br>`podcast__review__ep62-r068-no-explanations-2026-10-12.tar.zst.part0000` |
| `podcast/review/ep62-r067-copy-cleanup-2026-10-11` | ARCHIVED_VERIFIED；tracked_files_keep | `podcast__review__ep62-r067-copy-cleanup-2026-10-11.inventory.json.zst`<br>`podcast__review__ep62-r067-copy-cleanup-2026-10-11.tar.zst.part0000` |
| `podcast/review/imap-ep63-wiring-2026-10-13` | ARCHIVED_VERIFIED；tracked_files_keep | `podcast__review__imap-ep63-wiring-2026-10-13.inventory.json.zst`<br>`podcast__review__imap-ep63-wiring-2026-10-13.tar.zst.part0000` |
| `podcast/review/production-reliability-2026-10-09` | RETIRED | `podcast__review__production-reliability-2026-10-09.inventory.json.zst`<br>`podcast__review__production-reliability-2026-10-09.tar.zst.part0000` |
| `podcast/review/construction-plan-2026-10-20` | RETIRED | `podcast__review__construction-plan-2026-10-20.inventory.json.zst`<br>`podcast__review__construction-plan-2026-10-20.tar.zst.part0000` |
| `podcast/review/disk-cleanup-2026-10-18` | RETIRED | `podcast__review__disk-cleanup-2026-10-18.inventory.json.zst`<br>`podcast__review__disk-cleanup-2026-10-18.tar.zst.part0000` |
| `podcast/review/shared-market-data-proposal-2026-10-16` | PARTIAL_ARCHIVE_VERIFIED_RETAINED；排除命中 1 檔，原件保留；secret_or_opaque_hits_retained | `podcast__review__shared-market-data-proposal-2026-10-16.inventory.json.zst`<br>`podcast__review__shared-market-data-proposal-2026-10-16.tar.zst.part0000` |
| `podcast/review/engineering-copies-20261013` | RETIRED | `podcast__review__engineering-copies-20261013.inventory.json.zst`<br>`podcast__review__engineering-copies-20261013.tar.zst.part0000` |
| `podcast/ep64` | ARCHIVED_VERIFIED；data_episode_keep | `podcast__ep64.inventory.json.zst`<br>`podcast__ep64.tar.zst.part0000` |
| `podcast/ep61` | ARCHIVED_VERIFIED；data_episode_keep | `podcast__ep61.inventory.json.zst`<br>`podcast__ep61.tar.zst.part0000` |
| `podcast/ep65` | ARCHIVED_VERIFIED；data_episode_keep | `podcast__ep65.inventory.json.zst`<br>`podcast__ep65.tar.zst.part0000` |
| `podcast/review/ep64-dev-cards-2026-10-18` | PARTIAL_ARCHIVE_VERIFIED_RETAINED；排除命中 2 檔，原件保留；secret_or_opaque_hits_retained | `podcast__review__ep64-dev-cards-2026-10-18.inventory.json.zst`<br>`podcast__review__ep64-dev-cards-2026-10-18.tar.zst.part0000` |
| `podcast/review/system-completion-2026-10-23` | PARTIAL_ARCHIVE_VERIFIED_RETAINED；排除命中 6 檔，原件保留；secret_or_opaque_hits_retained | `podcast__review__system-completion-2026-10-23.inventory.json.zst`<br>`podcast__review__system-completion-2026-10-23.tar.zst.part0000` |
| `podcast/ep63` | ARCHIVED_VERIFIED；data_episode_keep | `podcast__ep63.inventory.json.zst`<br>`podcast__ep63.tar.zst.part0000` |
| `podcast/review/ep67-recording-2026-10-28` | EXCLUDED；mtime_at_or_after_cutoff |  |
| `podcast/review/ep64-65-transcript-proofread-2026-10-23` | RETIRED | `podcast__review__ep64-65-transcript-proofread-2026-10-23.inventory.json.zst`<br>`podcast__review__ep64-65-transcript-proofread-2026-10-23.tar.zst.part0000` |
| `podcast/review/construction-readiness-2026-10-10` | RETIRED | `podcast__review__construction-readiness-2026-10-10.inventory.json.zst`<br>`podcast__review__construction-readiness-2026-10-10.tar.zst.part0000` |
| `podcast/review/ep65-66-transcripts-notion-2026-10-23` | RETIRED | `podcast__review__ep65-66-transcripts-notion-2026-10-23.inventory.json.zst`<br>`podcast__review__ep65-66-transcripts-notion-2026-10-23.tar.zst.part0000` |
| `podcast/review/ep66-recording-2026-10-23` | PARTIAL_ARCHIVE_VERIFIED_RETAINED；排除命中 3 檔，原件保留；secret_or_opaque_hits_retained | `podcast__review__ep66-recording-2026-10-23.inventory.json.zst`<br>`podcast__review__ep66-recording-2026-10-23.tar.zst.part0000` |
| `podcast/review/ep62-r066-reselection-2026-10-11` | ARCHIVED_VERIFIED；tracked_files_keep | `podcast__review__ep62-r066-reselection-2026-10-11.inventory.json.zst`<br>`podcast__review__ep62-r066-reselection-2026-10-11.tar.zst.part0000` |
| `podcast/ep62` | ARCHIVED_VERIFIED；data_episode_keep | `podcast__ep62.inventory.json.zst`<br>`podcast__ep62.tar.zst.part0000` |
| `podcast/review/ep65-recording-2026-10-21` | RETIRED | `podcast__review__ep65-recording-2026-10-21.inventory.json.zst`<br>`podcast__review__ep65-recording-2026-10-21.tar.zst.part0000` |
| `podcast/review/ep66-card-delivery-2026-10-25` | PARTIAL_ARCHIVE_VERIFIED_RETAINED；排除命中 5 檔，原件保留；secret_or_opaque_hits_retained | `podcast__review__ep66-card-delivery-2026-10-25.inventory.json.zst`<br>`podcast__review__ep66-card-delivery-2026-10-25.tar.zst.part0000` |
| `podcast/review/construction-execution-2026-10-10` | RETIRED | `podcast__review__construction-execution-2026-10-10.inventory.json.zst`<br>`podcast__review__construction-execution-2026-10-10.tar.zst.part0000` |
| `podcast/review/construction-execution-2026-10-21` | PARTIAL_ARCHIVE_VERIFIED_RETAINED；排除命中 7 檔，原件保留；secret_or_opaque_hits_retained | `podcast__review__construction-execution-2026-10-21.inventory.json.zst`<br>`podcast__review__construction-execution-2026-10-21.tar.zst.part0000` |
| `podcast/data` | EXCLUDED_LATE_MTIME_SNAPSHOT_WITHDRAWN；排除命中 7 檔，原件保留；data_episode_keep, secret_or_opaque_hits_retained, files_changed_after_initial_preflight_at_2026-10-29_03:25; own Release snapshot withdrawn; source untouched |  |
| `podcast/review/system-completion-2026-10-26` | EXCLUDED；owner_active_exclusion |  |
| `podcast/review/claude-app-skills-pilot-2026-10-16` | PARTIAL_ARCHIVE_VERIFIED_RETAINED；排除命中 73 檔，原件保留；secret_or_opaque_hits_retained | `podcast__review__claude-app-skills-pilot-2026-10-16.inventory.json.zst`<br>`podcast__review__claude-app-skills-pilot-2026-10-16.tar.zst.part0000` |
| `podcast/review/formal-cutover-2026-10-15` | PARTIAL_ARCHIVE_VERIFIED_RETAINED；排除命中 1777 檔，原件保留；tracked_files_keep, directory_mtime_was_not_file_mtime; latest regular file 2026-10-22(Thu), secret_or_opaque_hits_retained | `podcast__review__formal-cutover-2026-10-15.inventory.json.zst`<br>`podcast__review__formal-cutover-2026-10-15.tar.zst.part0000` |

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
- podcast/data 在初盤後於 2026-10-29(Thu) 03:25 出現檔案更新，本次 snapshot assets 已撤下，改列排除且不 ignore；podcast/ep* 原件不刪。含 tracked 檔或現用 symlink 依賴的目錄只封存；秘密命中與 opaque 壓縮檔保留；只封存類的 ignore 提案涵蓋部分封存，並不表示排除檔已備份或可刪。
- 主工作樹 HEAD／branch 與 tracked 檔不由本票更改；index 原始 SHA 在多人施工期間變動，mode/object 仍 exact、cached diff 空。.gitignore 僅在 cleanup 分支提出，未 merge，主樹 status 是實際退休後數字。
- 原驗回 404／decoder memory、mtime 政策修正、秘密來源補掃與暫存名稱碰撞紀錄保留於本機 receipt；恢復只處理控制器，不重置 source／review 額度。
- 正式、staging、Notion 未操作；沒有執行 worktree prune、ref 刪除或 Git GC 命令。首次 commit 出現 Git 背景 auto-packing 提示，實際 GC/prune 影響無法補證，故不宣稱完整通過無 GC 限制；這份封存不代工程或節目發布驗收。

本機完整回執：`.tmp/cleanup-20261029/codex1/receipt.json`；盤點：同目錄 `preflight.json`。

首次 commit `4dc6d781` 未停用 Git 自動維護而出現 auto-packing 提示；讀回時無 active gc/repack/prune 程序及 gc.pid，原 `61be6aef` 與 cleanup commit 仍存在。未有事前 objects/prune inventory，所以實際影響為 UNKNOWN，保留負件。後續 Git 命令使用 `-c gc.auto=0 -c maintenance.auto=false`，未改共用 Git 設定。原件與 refs 的保全不因此擴張成全 repo 無副作用證明。
