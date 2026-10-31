# Drive 候選稿與閱讀版錄音綁定

partial 只接受比目前最大完整輪更高的輪次；沒有完整輪時不限。較新的 DELIVERED state 只有明示 `complete: false` 才視為 partial，缺欄位一律擋舊輪重送及 handoff。新完整輪到達後，舊閱讀 binding 仍保存已錄事實，但舊候選 handoff 回 `STALE_CANDIDATE`，不再宣稱目前版本已綁定。

由原 owner 保存當次閱讀的原 bytes 到 `epN/reading/rR/broadcast-script.md`、`title-and-description.md`，並保存 `reading/rR/reading-receipt.json`。沿用 `podcast-reading-receipt/v1`：episode、revision、provenance=`OWNER_READING_DECLARATION`、read_by、read_at（含時區），artifacts.script/title 各含 episode-relative rel、sha256、bytes。不能由後到 canonical 反推本人閱讀或錄音事實。

初次綁定必須由 operator 明確提供同輪收件 state 的絕對路徑：

```sh
node podcast/tools/bind-recording.mjs epN --audio audio.mp3 \
  --reading-receipt reading/rR/reading-receipt.json \
  --candidate-state /ABS/candidates/epN/rR/delivery-state.json
```

寫入前核 episode／revision／DELIVERED、候選目錄及收件 sources 的 script/title SHA256 與 bytes。缺 state 或不同版拒絕建立 binding。此處是收件版本與閱讀保存稿的機械比對，不能代證本人聽過音檔、canonical 採用或 recording-ready。

已存在 `recording-binding.json` 時，再下 `--audio` **只 verify、不重綁**，也不更新 sign-off；不同音檔／閱讀收據會拒絕。依 CLAUDE.md「不改已錄事實」，本版不提供重綁路徑。舊 binding 不強制補 reading 欄位；缺 signed_off_by 只警告。錄後文字修正／卡片轉譯沿既有 append-only receipt 流程。

```sh
node podcast/tools/bind-recording.mjs epN --verify
node podcast/tools/check-drive-candidate-handoff.mjs \
  --state /ABS/candidates/epN/rR/delivery-state.json --podcast-dir /ABS/podcast --verify-reading
```

`RECORDED_READING_BOUND` 只證當前候選與保存閱讀稿／音檔一致，canonical_recording_ready 仍為 NOT_RUN；預設 handoff CLI 不以此結果通過 canonical 門。較新 partial 不取代完整輪；較新完整輪（含 legacy 缺 complete）使舊輪 STALE。

Notion evidence 只接受 operator 呼叫 `diagnoseDriveCandidate({ ..., notionEvidence })` 的顯式參數；Drive receipt 的 notion_version_evidence 不參與診斷，不用它指定路徑讀主機檔案。無證據為 UNKNOWN；只有 app 聲明且 hash 相符時，check 為 DECLARED_UNVERIFIED。本人 readback 的本地收據 bytes／SHA 核對成功才為 OWNER_READBACK_RECORDED／PASS，native_verified 仍固定 false，不代獨立 Notion 平台查驗。
