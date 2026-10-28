# EP51／EP52 Notion 錄後交付讀回

驗收時間：2026-09-07(Mon) 18:04 Asia/Taipei。使用 Codex `notion` MCP 直接讀寫原頁，非本機快取、非 Claude 代傳。

## 查到的缺口

- EP51 原頁已有 1089 句 ASR（1090 個 top-level blocks），但頁名只有「EP.51｜」，短影音起訖 marker 為 0。既有本機兩支已經完成，漏了實際 Notion 標記。
- EP52 原頁 51 個 blocks，內容是錄前口播稿；實錄逐字稿與短影音候選尚未同步。兩集缺口不同，不能統稱沒轉錄或 Notion 斷線。

## 已完成的窄幅更新

### [EP51｜逐字稿與短影音](https://www.notion.so/3cf41c315276807bbb88eca0d5e78089)

- 1089 句全文讀回與 current timing 對齊；其中 15 筆依 existing shorts.json 的 caption_overrides 顯示已校字幕並保留「原話」註記。
- 「財報只是收據」正式 MP3 15:11.070–16:40.070（89 秒），72 cues。
- 「同叫伺服器廠，交貨差很大」17:55.070–19:05.070（70 秒），56 cues。
- 兩對 marker 的起點緊接首句、終點緊接末句，live block adjacency 全部通過。
- 頁首加清楚的交付標題與摘要、23 個 blocks 的短影音標題／貼文折疊區。全文尚未全篇聽校的限制明列一次。
- 最後 top-level block count：1098。本機 check-shorts、render-shorts --check、check-shorts-copy、bind-recording --verify、export-short-assets --check 由獨立 Codex sub-agent 實跑全部通過。既有 Claude 2026-09-02 postfix review 為字幕及選段語意依據。

### [EP52｜逐字稿與短影音](https://www.notion.so/3d141c315276807692cfc0bcfb3b3455)

- 1124 句已寫入並逐句 live readback 與 current transcript-timing.json 完全相符。
- 前置廣告與約 01:05 起主持人正文分段；所有時間碼對本機保存的正式上架 MP3，沒有推算或假造母帶 offset。
- 候選一「博通需求強，誰能先賺到」cues 727–778，14:52.500–15:56.500（64 秒）。
- 候選二「同做 MLCC，獲利路徑差很大」cues 895–972，18:14.500–19:43.500（89 秒）。
- **兩段只是待聽校候選，非 shorts.json 定案、非可發布字幕。** 專有名詞與財務數字仍有 ASR 誤辨，不能由錄前稿猜改。沒有製造 recording-binding／audio-edit-receipt 或把公開檔偽稱母帶。
- 兩對「待聽校候選」marker adjacency 已驗；原錄前稿 50 個正文 blocks 保留、文字及順序不變，移到新增逐字稿下方並明標錄前稿。原首標窄改為「EP52 錄後交付」。
- 最後 top-level block count：1187。不是整集 final handoff；沒有宣称影片、字幕終稿或全文聽校已完成。

## 讀回證據

```json
{
  "ep51": {
    "blocks": 1098,
    "cues": 1089,
    "transcript_exact": true,
    "marker_pairs": [
      {
        "n": 1,
        "start_block": "3d441c31-5276-8128-a6bc-f5705f287aa7",
        "end_block": "3d441c31-5276-81d4-b84e-c44b271a623b",
        "start_adjacent": true,
        "end_adjacent": true,
        "cues": 72
      },
      {
        "n": 2,
        "start_block": "3d441c31-5276-8146-a0a3-fb642e7b5e43",
        "end_block": "3d441c31-5276-81f1-b957-c7bf8feab559",
        "start_adjacent": true,
        "end_adjacent": true,
        "cues": 56
      }
    ],
    "copy_blocks": 23
  },
  "ep52": {
    "blocks": 1187,
    "cues": 1124,
    "transcript_exact": true,
    "marker_pairs": [
      {
        "n": 1,
        "start_block": "3d441c31-5276-8181-a1f5-fdc08d66ca2e",
        "end_block": "3d441c31-5276-8142-b41e-c264900db1e3",
        "start_adjacent": true,
        "end_adjacent": true,
        "cues": 52
      },
      {
        "n": 2,
        "start_block": "3d441c31-5276-8165-a59b-e4e1f9c633db",
        "end_block": "3d441c31-5276-8192-a42e-cd30309d3065",
        "start_adjacent": true,
        "end_adjacent": true,
        "cues": 78
      }
    ],
    "prior_draft_blocks_preserved": 50
  }
}
```

本輪只補 Notion 可見交付，不更動正式 draft、交易、published calls、音檔或排程。沒有以機械候選、renderer PASS 或 MCP 寫入成功替代內容定案。

補充：本輪另派 Claude CLI 做文字複核，執行逾七分鐘仍未返回 review 檔，已停止該次唯讀任務；未採用或宣稱任何新的 Claude 審核結論。EP51 沿用的是已核實的既有審核；EP52 仍明列待聽校、待定案。
