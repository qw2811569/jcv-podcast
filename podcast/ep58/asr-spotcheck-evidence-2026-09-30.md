# EP58 11:40 原音檔局部重轉證據

這是 ASR 輸出存證，不是人耳聽校。原音檔 `ep58/ep58.mp3` SHA256 `dc5f1b2eb34b5c1377da221b932d700f557ca9b8dce8eac9d9aaf1057a18c19e`。截取 11:33–11:53（16 kHz、mono WAV），沒有用播前稿覆寫音訊。兩次重轉設定不同，結果必須一併看，不能只引有利的一版。

| 路徑／設定 | 11:33–11:53 的原始輸出 |
| --- | --- |
| Podcast wrapper `tools/transcribe.py <clip.wav> small`：faster-whisper small／CPU int8／beam 5／`vad_filter=True`／`tools/kuishu-prompt.txt` | `五個百分點,營收也解釋不了,就是大家去看營收,齊宏甚至比去年多的七成六,建設只多了四成三,長得多,這些營收長得多的,還長得比較少。` |
| Claude 獨立以 `WhisperModel("small", device="cpu", compute_type="int8").transcribe(..., language="zh", beam_size=5)` 重轉：**無**初始 prompt、**無** VAD | `齊鴻甚至比去年多的7x6那建設只多了4x3`（Claude 回報原文） |
| 全篇 MLX turbo（另一 ASR 實作） | `齊鴻甚至比去年多了7×6`／`那建車只多了4×3` |

結論：**前一版紀錄「局部 small 明確輸出七成六／四成三」是有檔案與設定的實跑結果，但不代表換設定後必然同字。** 無 prompt 的重轉與 MLX 把同音的「成」記成 `×`，沒有辨出「點」或「百分之」；加上 podcast prompt 版直接辨出「成」，足以支持將 full large-v3 的 `7.6%／4.3%` 校成「七成六／四成三」。這只支持詞音與數值轉寫，**不單憑 ASR 證明公司名或市場數據正確，也不是人耳證明**。

複核 `tools/kuishu-prompt.txt`：只有節目與台股常見名詞，**沒有**「七成六」「四成三」或這組比率；prompt 並非把答案直接餵給模型。
