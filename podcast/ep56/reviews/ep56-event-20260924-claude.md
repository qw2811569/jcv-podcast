RENDERER_REBASELINE_REVIEW: v1
REVIEWER: Claude
REVIEW_SUBJECT_SHA256: 0e45f2476f31d4fffb6ba06e1833e71b511fba2e3f9457edf5c968e49abcd006
DECISION: PASS

# EP56 事件卡回溯修正與 renderer rebaseline — Claude

## 本輪實際覆核（2026-09-24）

1. **subject 值**：以顯式 `PATH=/opt/homebrew/bin:$PATH` 執行（`command -v ffmpeg`／`ffprobe` 皆為 `/opt/homebrew/bin/*`，ffmpeg 8.1.1），`check-card-source-alignment.mjs ep56 --record --renderer-rebaseline ...` 在本檔不存在時印出 `RENDERER_REBASELINE_SUBJECT_SHA256=0e45f2476f31d4fffb6ba06e1833e71b511fba2e3f9457edf5c968e49abcd006` 後以 ENOENT 中止，receipt 未改。
2. **兩份 cards 陣列逐項比對**：`.tmp/ep56-subject/9a848918.json`（我方，Pillow）與 `42e925dc.json`（Codex，ffmpeg）各 12 筆；`diff` 只有 12 行 `method` 不同（`rgba_pixels` vs `ffmpeg_rgba_pixels`），`hash`、`size`（皆 1080x1080）、`rel` 逐筆相同，非 method 差異 0。
3. **獨立重算現行磁碟上的 12 張 PNG**：同一支腳本對每張同時跑 ffmpeg `-pix_fmt rgba` 原始位元組 sha256 與 `/usr/bin/python3`（3.9.6，Pillow 11.3.0）`convert('RGBA').tobytes()` sha256，兩種解碼器都等於 `42e925dc.json` 的 hash 與尺寸，12/12 相符。所以兩份 subject 差異純屬解碼方法標籤，不是像素或資料變更；gate 不混用解碼器的設計維持不動，本簽核綁的是 ffmpeg 版 subject `0e45…d006`。
4. **目視**：本輪再看 1080 原圖「上週大小事開獎」02／03／04 與「每週台股大小事」01，無裁切、無孤字。回收卡內文自洽：02 奇鋐 +1.78%、雙鴻 +8.82% 差 7.04 個百分點；9/24 +5.49%、+25.74% 差 20.25 個百分點；03 台積電 9/24 收 2475 元；下一檢查點 9/29、9/25 與 9/28 休市，與 Codex 審核文字一致。
5. **沿用上一輪**：官方收盤價（TWSE 奇鋐 3555、台積電 2475，TPEx 雙鴻 1710）的逐數回算與 02／03／04 的 240 縮圖檢查沿用我上一輪的來源／像素審核，本輪沒有重新向官方來源查價。因為像素 hash 與上一輪審的是同一組，那次審核仍然適用。

## 不在本簽核範圍

- **「每週台股大小事」四張是 9/21–9/25 事件窗的預告卡（資料截至 2026-09-18），不能在 9/24 發布。** 本 PASS 只把這四張的現有檔案版本綁進 provenance，不代表它們適合今天公開；今天要發的是「上週大小事開獎」（大小事後來呢）回收卡。
- 「下週族群風向」四張像素與其既有簽核不變，本輪只因 renderer shared hash 變動而一併重立基準。
- 未改動來源、圖卡或 receipt。
