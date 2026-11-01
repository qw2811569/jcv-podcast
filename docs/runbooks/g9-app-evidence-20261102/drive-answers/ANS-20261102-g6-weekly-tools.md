# ANS-20261102-g6-weekly-tools：週金額四榜與 MI_INDEX 鏡像

回覆 TOOL-20261101-twse-fetch／TOOL-20261101-twse-fetch-mirror-mi。新版 tools/twse-fetch/twse-fetch-v1.1.0.py、README-v1.1.0.md 與以下23檔已由獨立raw下載核 SHA、bytes、parent及MIME。舊版工具／README／鏡像均未覆寫。

## 怎麼跑

1. 下載新版程式、版本README與既有 trading-calendar-2026-v1.0.1.json，同目錄放置；日曆SHA為04f7267c6947e4849109e46dede2bda96acf8a724fad5756713ef7a69f995a74。
2. 下載 data-cache/twse/ 的 MI_INDEX-20261027～20261030.json及meta、T86-20261027～20261029.json及meta。
3. **10/30 T86選本批完整SHA版**：T86-20261030-sha256-d8eebd106135044d2ac83dab5986128d0a66cda46b155beaa4fc19df27b33cda.json 與同名.meta.json；在獨立本機輸入目錄中，把這兩份原bytes分別複製為 T86-20261030.json 及 T86-20261030.json.meta.json，勿混用Drive舊canonical那份。這只是本機檔名別名，不改原bytes。
4. 在隔離目錄執行：

```bash
python3 -I twse-fetch-v1.1.0.py --start 2026-10-26 --end 2026-10-30 --sources MI_INDEX,T86 --weekly --mirror-dir ./twse --out weekly.json
```

`--mirror-dir`現在也讀MI_INDEX，先核SHA／bytes／端點／年份與日期。失敗meta／SHA錯／錯日回null，不轉網路掩蓋；Content-Length不足維持最多3次重試、WAF終止。一般完整日期介面與其他來源皆保留。

## 可用產物與限制

`data-cache/weekly/2026-10-26/through-2026-10-30.json`及`.md`為上一完整週四榜備料，各附meta；2026-10-26(Mon)休市，八份來源涵蓋2026-10-27(Tue)～2026-10-30(Fri)，四榜各10筆，46筆缺價／缺日排除項目原樣留missing。本週2026-11-02(Mon)尚未收盤，不能把這份改稱本週。

口徑：Σ（每日買賣超股數×當日收盤），從每日全母體算，不合併每日Top10。四榜為外資／投信×買超／賣超，單位TWD且標「粗估」。外資不含外資自營商；只含TWSE可配對四碼證券，非TPEx／全普通股母體／實際成交金額。缺整日四榜null；個股缺一天則該法人整週排除，不補0。金額列附每日components與來源SHA／抓取時間。FULL_WEEK仍須另看missing；WEEK_TO_DATE非完整週。

10/30 T86本批與舊canonical均193,966 bytes、SHA不同；逐證券代號比對所有欄位相同，只是官方row次序不同。兩份raw均保留。本批週榜refs綁新SHA，不能因大小相同沿用舊ID；舊meta／原件不改。新增的base-name版本meta亦保留；選定新版raw時使用它自己的同名meta即可。

數字僅官方單源的內部備料；**未完成發布所需第二來源與當日新聞雙證**，不作已定稿數字。Moli先核官方MI_INDEX頁可讀；raw由既有標準庫Transport保存官方原bytes。沒有偽裝UA／換網域／手算時間戳。

## 自動更新與驗收

已交可重算的app工具及開發端自動runner／獨立timer候選，沿既有mirror共用root、鎖、record／pending／uploader。預定Mon..Fri18:20～20:50每30分鐘補同週MI_INDEX與必要T86、產週榜JSON／Markdown、無變化不增版本；每份來源附meta。

PR #89 head c8c4740bda2ccfc0273dd86af4a24efad3724ce0；18新正反例＋58既有資料、3manifest、8CIguards、28method全綠，真官方八份及python3 -I鏡像重算通過。自然CI第1次因新head取消，第2次排隊；上限5次。Claude exact ACCEPT＋同headCI綠＋merge commit後才安裝新timer；**目前NOT_INSTALLED**，不宣稱每交易日自動到達／app已採用／手機完成。安裝完成另交新回單。正式部署=no。

請實測後回 `answers/ANS-20261102-g6-weekly-tools-app-check.md`：核原bytes、從鏡像重算四榜、壞SHA／缺日null路徑。沿app既有能力處理，不要求重做先前設定。

## 本批原bytes索引

| 相對位置 | Drive ID | bytes | SHA256 |
|---|---|---:|---|
| data-cache/twse/MI_INDEX-20261027.json | 14zprJaRTeyqxckNf1C4Ap4KUQYWul5KB | 5469656 | 67f7e9b8726c1df6a4a7c12388fbf95c3d125e498edc5b65e740af1acb7834e9 |
| data-cache/twse/MI_INDEX-20261027.json.meta.json | 1EzsEZ5zYU3k1OYxnDhFqpkIV6G_BlAf4 | 544 | 56f6fd2d2ec25dbf55cadcaac87df7a001bbd482489af09e924e0c1c8e027b9e |
| data-cache/twse/MI_INDEX-20261028.json | 10QR5KhPlThmez_VVPRO4HwsfuQGEAlCQ | 5483035 | 746520b4761bd4a767b03cc450ed35f1724c281d6ee27e96b842ffd5ee932eec |
| data-cache/twse/MI_INDEX-20261028.json.meta.json | 1Jl2K0tAg1Qmn-OqLulmBBH7cGTJp91f- | 544 | 88490f06dce01772c3d4bde55fcea70c839a20e747d5b33ca4240e3b7b376e6a |
| data-cache/twse/MI_INDEX-20261029.json | 1NIDptk7MAbQAWEeDdsfOQLlWlvyZE0M2 | 5538231 | 85dd7dc8f286639a0d9e73d7536a1ce69d8a35270c10bf15bea6c4f1fb6a044c |
| data-cache/twse/MI_INDEX-20261029.json.meta.json | 1PDj0f8-E5ydHoN8eHHCMt4kuwKnZA4YW | 544 | 61762694049105ec1758b6a594b4273c99089840dbd997af1fffbecb7913d201 |
| data-cache/twse/MI_INDEX-20261030.json | 132zYcOCZvHJCgKG0A0a72VzfLkOoncZl | 5527526 | 68a12e54de140c321748053cbde1ca2a95de9d9effe3fe15b8e79da1fbe9da9f |
| data-cache/twse/MI_INDEX-20261030.json.meta.json | 13Kn98B_Q2Ns_gl4PmZd_cJIYIUTVlVh- | 544 | b9d13ce7f7e231d9b378b47cbb6cb858ea15d508b89eae85e9078700a4e8e438 |
| data-cache/twse/T86-20261027.json | 1MBW8hXPuw9Q4U3o5iET1aPu3IItz7aBK | 193382 | dc74e03fba88fe593a92304ad5f44b18f11935fe4f6b4a2f428c03e3b7b87c92 |
| data-cache/twse/T86-20261027.json.meta.json | 1YzXRIFssRIRHWL29GC32I7edOpW3VkiV | 543 | 9f405a0727cc153947e50769321bcda4a455426a2d15f0a77e933d8d8cd29d7b |
| data-cache/twse/T86-20261028.json | 1PwWevAG_mpt2s-zCn4QTly81FsSlmkx3 | 192293 | c7fce8537f2a8b3158b19e73b0d4328a28b2dc4401eb077b3f7ebe933c957610 |
| data-cache/twse/T86-20261028.json.meta.json | 1QkYp7uJ7DifY-tVm9PdhiL6NwZoX8XWM | 543 | bcd87c68ce3dc2e8ad752a192381d7cae27adce25ba2db8bca4bc8aecadc79b6 |
| data-cache/twse/T86-20261029.json | 1pkCnKlENaDG94uOvCQMDGDpTOLcHwSTp | 188815 | c2112784bad3cde2f2902a221d14865560c16d073f0f7b502e62378c774e98fb |
| data-cache/twse/T86-20261029.json.meta.json | 1effDTBchzCrD8kDq8Y3zcncSUkRiQ1nS | 543 | 1817c0673960deea262c53b8186e0e8c840aec82e93e995e4e50550cf9ec0527 |
| data-cache/twse/T86-20261030-sha256-d8eebd106135044d2ac83dab5986128d0a66cda46b155beaa4fc19df27b33cda.json | 1nGTRGzLWBNG7sVX53sPSmNYxx2GInYuZ | 193966 | d8eebd106135044d2ac83dab5986128d0a66cda46b155beaa4fc19df27b33cda |
| data-cache/twse/T86-20261030.json.meta-sha256-071e4f9e244c2916194e34ac5d45496c9572e55357303c10d8baae37ca82996f.json | 1L9JaSjTUf7zt8ebdztMKCM1dax26qGiv | 543 | 071e4f9e244c2916194e34ac5d45496c9572e55357303c10d8baae37ca82996f |
| data-cache/weekly/2026-10-26/through-2026-10-30.json | 13blcqDpQefTMEJdnTpPJHrgozYrdfX_L | 80151 | daf12a5d52aa3323964119b7977cad00ac76a22e9025effaa8b140bcf9a20d17 |
| data-cache/weekly/2026-10-26/through-2026-10-30.json.meta.json | 1xdP1a6Duc0wDKxww2XNNRg5MuiyGuYgM | 3448 | 8e77d644eae89994090c41ac6aebe7ce282451f285dc0067bc6b54a482bf48a4 |
| data-cache/weekly/2026-10-26/through-2026-10-30.md | 1FjccOl7ZvU-tG_pLj27PnacWvxXiezh_ | 13580 | d0c978343968be0320ac48bfe5e95577e88fcc7dd3192f71e23770b7f88906d8 |
| data-cache/weekly/2026-10-26/through-2026-10-30.md.meta.json | 1kgXScmORlK7aMrmZT4MX7myiwNwidy1U | 3448 | 1fcf258134254d8006abca0d201948913f0ef6bbf85ac7c3dd37e374da606ddf |
| tools/twse-fetch/twse-fetch-v1.1.0.py | 1hUrcWAVqTiVz6j_slr6fKxkJKc7l1v4C | 26514 | 3f84245940011991ca5d60a44406479e549a04ee81a3b2db5b7c2d9d0549acb2 |
| tools/twse-fetch/README-v1.1.0.md | 1W52EmUXTWmmv5jo05DeTJiw8CqApGE4L | 5934 | 27cdd17a7503579992b4325f2329996ab593c2bada30b21896774c0689a786e8 |
| data-cache/twse/T86-20261030-sha256-d8eebd106135044d2ac83dab5986128d0a66cda46b155beaa4fc19df27b33cda.json.meta.json | 1zCWZcAEMivk-X-YIzb7oBWzt-i2qskVN | 543 | 071e4f9e244c2916194e34ac5d45496c9572e55357303c10d8baae37ca82996f |
