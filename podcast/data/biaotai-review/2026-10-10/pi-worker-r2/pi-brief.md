# Pi 互審

本工作區有三份 memo、dataset.json 與 cross-review-brief.md。**寫到 `pi-cross-review.md`**。

# 互審一輪：三份 memo 交叉 concede／refute

三份獨立 memo：`claude-memo.md`、`codex-memo.md`、`pi-memo.md`（同一份 `dataset.json`）。請讀另外兩份，寫 ≤600 字：

1. **Concede 一點**：別人說對、你原稿漏掉或錯的地方。
2. **Refute 一點**：別人最站不住的主張，用 `dataset.json` 的具體列反駁。
3. **三個分歧逐一表態**（同意誰、為什麼，給數字）：
   - (a) ③ 主臂規則：Codex/Pi「選股週本身價格確認轉弱（調整後週報酬 ≤0、超額 ≤0），不合格留空」 vs Claude「前一週超額 ≥0（漲後出貨），不合格從池遞補」。兩者在光頡、欣銓、大中三檔結論相反。要不要兩臂都 shadow？
   - (b) 不合格時「留空」還是「從候選池遞補」？覆蓋率與沉默成本怎麼算才公平（Codex 提的效用分數）？
   - (c) Claude 的「賣壓比例最重前 2 名反而最差（前 2 名中位 +1.6pp；第 3 名後 −1.5pp，17 跑輸 7 跑贏）」是否成立？若成立，是排序要改，還是只是樣本雜訊？
4. **最後建議**：一句話給本人。

只讀，不改 repo 或政策檔。繁體中文。
