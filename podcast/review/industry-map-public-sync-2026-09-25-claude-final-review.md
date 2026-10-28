# Claude 最終對抗複驗：產業地圖、課後版次、觀察器（2026-09-25(Fri)）

複驗者：Claude Opus 5.5。
方法標記：`live-ssh`（唯讀：`readlink`、`sha256sum`、`ls`）＋ `live-http`（不帶憑證 curl）＋ `static`（讀檔、grep）＋ `local-rebuild`（在攔截寫檔的條件下重跑產生器，輸出只落在我的證據資料夾）＋ Playwright 公開網址實測（390×844 手機、1366×768 桌機）。
受審檔案一律沒動。我自己產生的檔案只放在 `.tmp/industry-map-public-sync-20260925/claude-final-evidence/`（腳本、截圖、重建輸出）。self-media 的 `git status --porcelain` 在兩次重建前後都相同（`STATUS_UNCHANGED`）。

## 0. 結論

**還不能 10/10。B1 縮小了，但還沒閉合；S5 可以重建，但只存在工作樹。另外找到 2 個 brief 沒提的漏點，其中 1 個會讓這次的修正在下次重建時消失。**

這輪確實修好的部分（都獨立驗過）：

- 觀察器頁首改成「全市場觀察器 · 課後更新版」，已經沒有「9月20日課後延伸」和「研究整理於 2026-09-16」。
- `#version-delta` 的 66→76（估值 +4、Q4 +6）和 56→42（Q4 −14），我用 repo 自己的評分引擎重算，逐項相符。
- 觀察器可以從工作樹重建，重建出來的 bytes 跟線上完全相同。
- Podcast hero 已經沒有具名名單，導覽標的是計分價日期。
- after-class 頁首有 `#version-note`，桌機、手機第一屏都看得到。

還沒過的部分：

1. **公開路徑上仍有兩份都自稱「最新／目前」的名單。** course-hub 的 08 號卡寫「**最新優先**是 CCL／聯茂66分、智邦56分」，而同一頁 05 號卡連到的觀察器寫「目前進優先研究席」，裡面沒有智邦。after-class 內文也還有至少 8 處把 66／56 名單叫做「最新評分／最新優先／目前優先」。更糟的是，08 號卡的深連結會跳過頁首的版次說明。
2. **after-class 的修正只改在「產生出來的檔案」上，產生它的原稿沒改。** `課堂主稿.json` 還寫著「此頁不含後續追加研究」，而且沒有 version-note。下次有人跑課程的標準重建，修正就會被蓋回去。
3. **這輪讓課程的 manifest gate 變紅了。** `check-manifest-provenance.mjs` 現在失敗，因為 manifest 還釘著 after-class、觀察器的舊雜湊。

## 1. 受審的 bytes

| 檔案 | SHA-256（前 16 碼） | 本機＝VM＝公開 HTTP |
|---|---|---|
| `podcast/產業地圖/index.html` | `0e3394783cff99a0` | 本機＝VM `industry-map-7323cdd8…/index.html` |
| `podcast/產業地圖/assets/industry-map.js` | `4317896c44df954c` | 本機＝VM |
| `分享教材/after-class.html` | `a9c7c81b77033b46` | 三者相同 |
| `分享教材/market-observer.html` | `6bbb0e6dcf132596` | 三者相同，**也等於我重建的輸出** |
| `分享教材/course-hub.html` | `eb620ad7c67a1109` | 三者相同；**這輪沒動** |
| `分享教材/classroom.html` | `100b2a1b2d068eb5` | 三者相同；這輪沒動 |
| `podcast/產業地圖/verify.mjs` | `e38f3320c8ffb5e7` | 本機（未發布，本來就不發布） |
| `podcast/產業地圖/INDEX.md` | `7b46cd59801127dd` | 本機 |
| `podcast/industry-map-roadmap.md` | `7467aa9c5589e5de` | 本機 |
| `pipeline/build-observer.mjs` | `a65128703c798b49` | 本機 |

VM symlink（唯讀 SSH）：
- `/var/www/invest-class-public/current` → `releases/755f80be725ea94f3de2c9a9beb7e8f4ed80f47bac5500ef57835d6a2699f007`
- `/var/www/podcast-dashboard/industry-map` → `industry-map-7323cdd8d430ae50a8ddb46dd7f72aeebfa4586aa2022edf27463558e7796700`

HTTP（不帶憑證）：四個 `materials/*.html` 都回 `200 text/html`；`/podcast-cron/industry-map/` 回 `401`。

## 2. 逐項判定

| # | 項目 | 判定 | 證據 |
|---|---|---|---|
| Q1 | 公開路徑還能推出兩份都叫「最新」、互相矛盾的名單嗎？ | **FAIL（還能）** | §3.1 |
| Q2a | 分數變動的歸因跟當前計分結果相符嗎？ | **PASS** | §3.2：四檔、20 方向全部重算 |
| Q2b | 有沒有來源不支撐的敘事？ | **小問題 ×2（不擋）** | §3.2 |
| Q3 | 路線圖還把 9/16 備課的 ASIC 說成 9/20 實講嗎？ | **PARTIAL（沒有明說，但仍會誤導，不擋）** | §3.3 |
| Q4a | S5 能從現有檔案重建嗎？ | **PASS（只限工作樹）** | §3.4：byte 相同 |
| Q4b | 版控狀態 | **FAIL（交付風險）** | §3.4：整條來源鏈都不在 HEAD |
| Q5 | 手機、桌機第一屏與入口可讀、可點嗎？ | **PASS，但有 1 條既有死角** | §3.5 |
| Q6 | brief 沒提的漏點 | **找到 2 個會擋的** | §4 |
| 舊 B1 | 三個相鄰公開頁名單不一致 | **縮小，但還沒閉合** | §3.1 |
| 舊 S5 | 分數出處沒進版控 | **指標已修正；版控仍未解決** | §3.4 |
| 舊 S4 尾巴 | roadmap `:84` 仍寫課堂主線有 ASIC | **還在** | §3.3 |

## 3. 逐題細節

### 3.1 Q1／B1：兩份「最新」名單還在

**(a) 入口頁 course-hub 自己就互相矛盾。** `分享教材/course-hub.html:34`，這是 live 版本，sha `eb620ad7…`：

> `<a href="after-class.html#all-sector-decisions">` … 08 · 全市場產業地圖／20 個方向與評分／「**最新優先**是 CCL／聯茂66分、智邦56分、緯創與光聖並列54分；華邦57分因缺Q4事件不進優先。」

同一頁的 05 號卡「全市場觀察器」連到 `market-observer.html`，那一頁第一屏寫「課後更新版」，`#selection-verdict` 寫「目前進優先研究席：聯茂 76／緯創 54／光聖 54」，智邦是「42分・缺Q4事件」。學員在入口頁就會看到兩份都自稱最新／目前的名單。course-hub 由 `build-course-hub.mjs:81` 產生，而這輪的發布 boundary（`course-release-vm.sh` 的 `changed=={'materials/market-observer.html','materials/after-class.html'}`）刻意把 course-hub 排除在外。

**(b) 08 號卡的深連結會跳過 version-note。** Playwright 實測：點 08 號卡後，網址停在 `after-class.html#all-sector-decisions`，`#version-note` 的位置在 top −27677px（手機）／−19631px（桌機），也就是在畫面上方二、三萬像素，學員看不到。落地後看到的是台燿 PS 試算器（見 §4.3）。所以 brief 說的「course-hub→after-class→observer 會看到明確版次」只在點 03 號卡時成立。03 號卡我也實測過，version-note 在第一屏：手機 top 317、桌機 top 294。

**(c) after-class 內文仍把 9/16 名單叫做「最新／目前」**，至少 8 處。這個檔很長，行又很寬，所以行號比較粗：
- `after-class.html:1063`：「台上先講聯茂／智邦／緯創／光聖的**最新評分**」「**最新評分**把四因子、估值與Q4催化一起算，優先是聯茂、智邦」「②**最新優先**名單……現在是 CCL／聯茂 66 分、智邦 56 分」「**最新優先**名單則用20方向評分排出：CCL／聯茂66分、高速交換器／智邦56分」「**最新優先**順序是 聯茂、智邦」「**目前優先**是CCL／聯茂66分、智邦56分」
- `after-class.html:1113`（課堂問答）：「**最新優先**名單怎麼看？」→「**目前優先**是 CCL／聯茂66分、智邦56分」
- `after-class.html:1302`：「20方向**最新評分**的優先是CCL／聯茂66分、智邦56分」

頁首的 version-note 寫「這份講義保留 9/20 上課版本」，這句本身是對的。但內文一路寫「最新」，而且兩個字就緊接在「課後更新版」連結的前面（`:1063`：「目前優先是CCL／聯茂66分、智邦56分……全市場觀察器：……這是課後更新版」）。同一段裡「目前」和「課後更新版」指的是兩份不同名單。

**為什麼可以改、該改**：Codex 這輪已經改了 after-class（version-note、兩處連結文字、頁尾一段），所以「R88 凍結不能動」的前提已經不成立。把這 8 處的「最新／目前」改成「本場（9/16 計分）」，跟這輪已經做的改動同一層級。

**判定：B1 縮小但沒閉合。** 觀察器那一側（頁首、差異段）和 Podcast 那一側都已經過了；剩下的是 course-hub 08 號卡、after-class 內文的字眼，以及 08 號深連結跳過說明。

### 3.2 Q2：分數歸因

**PASS：數字全部對得上。** `claude-final-evidence/score-diff.mjs` 用 repo 自己的 `score-engine.mjs` 加上 `buildReviewedScores()`，並套用跟 `build-observer.mjs:44-52` 相同的 policy 鏈，重算課堂輸入（`direction-score-inputs.json`，`price_date 2026-09-16(Wed)`）和觀察器輸入（`2026-09-18(Fri)`）：

```
6213 聯茂 #1 66 -> #1 76  valuation:8->12 catalyst:14->20
2345 智邦 #3 56 -> #9 42  gaps[]->[缺Q4事件] catalyst:14->0
3231 緯創 #4 54 -> #4 54
6442 光聖 #4 54 -> #4 54
classroom priority 聯茂66,智邦56,緯創54,光聖54 | observer priority 聯茂76,緯創54,光聖54
```

- 課堂那一側的 20 列總分，逐列等於 after-class `#all-sector-decisions` 表格上印的數字（聯茂 20/0/14/10/8/14，智邦 20/0/0/10/12/14 等）。
- R91 `score-adoption-delta.json` 記的是 **聯茂 70→76**、智邦 56→42。66→70 那一段是 9/18 估值的 +4，發生在 R90；70→76 才是 R91 Q4 的 +6。兩段合起來正好是 +4／+6，而且 R91 `STATUS.md` 寫「僅催化輸入改動，四因子與估值不動」，兩邊一致。
- 智邦的說明「原來源支持第三季放量，沒有具名的第四季新增事件」跟 `r91-q4-audit/evidence-rows-draft.json` 裡 2345 的 `event_description`「來源明列Q3放量；Q4延續是模型假設，未找到具名Q4新增事件」相符。聯茂說的「獲利傳導」對應 `catalyst_tier: linked_research_bridge`，也就是 profitLink 為 true、+6 分，相符。

**小問題（不擋）**：
1. **觀察器差異段的前提句只說了一部分。** `build-observer.mjs:72` 寫「本觀察器按 9/18 收盤估值，並重新審核第四季事件」。實際上還有**四因子補件**：南亞 10→66（轉 0→20、缺 0→8、漲 0→14），排名從 #16 跳到 #2。另外奇鋐 42→44、凱基金 10→24、昇達科 10→24、世芯 34→30、漢唐 14→10 也都有變動。名單本身只因為智邦而改變，所以說法沒錯；但學員對照兩頁表格時，會看到南亞差了 56 分卻沒有任何說明。建議在前提句補一句「另有南亞四因子研究補件，因估值空間不足 10% 未入席」。
2. **after-class version-note 把分數差異全歸給 Q4。** 原文是「同樣採 9/18 估值價，但第四季事件經重新審核……兩頁的分數與名單因此不同」。可是 after-class 的名單是用 9/16 價計分的，聯茂那 +4 分來自估值、不是 Q4。**名單差異**全來自 Q4，這部分成立；**分數差異**不是。建議改成「兩頁的名單差異來自第四季事件改判；分數另有 9/16→9/18 估值級距變動」。

### 3.3 Q3：路線圖的 ASIC

**PARTIAL，不擋。** 路線圖沒有直接寫「9/20 實講 ASIC」，但還是會讓人誤讀：
- `industry-map-roadmap.md:48` 節標題是「9月20日課程轉入節目的講解素材」。
- `:80` 的 blockquote 寫「下方散熱、ASIC、CCL 表格保留的是 **9/16 課堂**教學取材」。可是 9/16 沒有上課，那天是備課和整理研究，所以「課堂」兩個字不對。
- `:84` 寫「**課堂三條教學主線**改為**散熱、ASIC、CCL**」，前後都沒有補一句「9/20 實講改為散熱、記憶體、CCL」。after-class `:1302` 的原文是「散熱、記憶體、CCL是三個好懂的物理切入點」。
- `INDEX.md:5` 已經寫對了（「9/16 備課取材曾用『散熱、ASIC、CCL』，9/20 實講為『散熱、記憶體、CCL』」）。路線圖是 Cowork 供稿的入口，卻沒有同樣的區分。

修法：`:80` 的「9/16 課堂教學取材」改成「9/16 備課取材（9/20 實講改為散熱、記憶體、CCL）」；`:84` 的「課堂三條教學主線」改成「9/16 備課時的三條教學主線」。

另外，`:134` 的「[20個方向與評分](…after-class.html#all-sector-decisions)」會把 Podcast 同事帶到 9/16 名單，而且跟 course-hub 08 號卡一樣會落錯位置（§4.3）。同一份文件的 `:80` 卻說觀察器才是「最新這一版」，兩處指向不同版本。

### 3.4 Q4／S5：重建與版控

**可重建：PASS，而且 byte 相同。** 我在攔截寫檔的條件下重跑 `pipeline/build-observer.mjs`：preload `claude-final-evidence/redirect-write.mjs`，只把 `market-observer.html` 的寫入導到證據資料夾，其他寫到 repo 的動作一律擋掉。產生器自己印出的 `REDIRECT …market-observer.html` 證明它真的跑到寫檔那一步。結果：

```
6bbb0e6dcf1325961f2703cdda1e4df97e10a01d74d133cf957faf1695f6ca8d  rebuilt-market-observer.html
6bbb0e6dcf1325961f2703cdda1e4df97e10a01d74d133cf957faf1695f6ca8d  live-market-observer.html
6bbb0e6dcf1325961f2703cdda1e4df97e10a01d74d133cf957faf1695f6ca8d  （本機工作樹）
```

`INDEX.md:7` 的三個指標（課堂輸入、R91 delta、build-observer）都指得到真實檔案，也說清楚了「R18 矩陣的 9/16 價格不能重建 9/18 分數」。上一輪 S5 的第①、③點已修好：`INDEX.md` 和 roadmap 都不再手抄 76／54／54。

**版控：FAIL（交付風險，跟公開頁正確性分開算）。** self-media 在分支 `feat/ep50-editorial-workflow`，HEAD `180ee90`（今天 12:56），跟 origin 同步：

| 來源鏈上的檔案 | 狀態 | 在 HEAD？ |
|---|---|---|
| `pipeline/build-observer.mjs` | `??` | 否 |
| `pipeline/score-engine.mjs`、`score-view.mjs` | `AM` | 否 |
| `pipeline/direction-score-inputs.json` | `A`（只 staged） | 否 |
| `r91-q4-audit/`（build-reviewed-scores、evidence-rows-draft、evidence-policy、score-adoption-delta） | `??` | 否 |
| `r90-observer/`（observer-score-inputs、adoption.json） | `??` | 否 |
| `r96`、`r113`、`r119` policy 模組、`derived/stocks.json` | `??` | 否 |
| `market-observer.html`、`after-class.html` | `MM` | 舊版在 HEAD |

整個 self-media 工作樹有 819 個 untracked、415 個 staged-only 檔案。**會發生什麼事**：公開頁上的分數現在可以重建，但**只能在這一台 Mac 的工作樹裡重建**。VM 上只有算好的 HTML，沒有輸入。只要有人對這個工作樹跑一次 `git clean`、`stash -u`，或換一台機器 clone，66→76 就無從重現。這台 Mac 的磁碟已經用到 94%，只剩 12 GiB。這不影響學員今天看到的內容是否正確，但會影響之後的查證和重建。

建議：用一支獨立的 commit，把 `pipeline/` 加上 r90／r91／r96／r103／r113／r115／r119 的輸入與 policy 模組、`derived/` 送進 self-media。跟 Podcast 頁面的改動分開（鐵律 2）。

### 3.5 Q5：第一屏與入口

Playwright 打公開網址，截圖都用眼睛看過：

| 頁面 | 手機 390×844 | 桌機 1366×768 |
|---|---|---|
| course-hub | 無水平溢出；卡片可點 | 無溢出；可點 |
| after-class（從 03 號卡進入） | `#version-note` top 317、在第一屏；內文連結可點（box 102×20） | top 294、在第一屏 |
| 觀察器（從 version-note 連結進入） | 頁首加上 `#version-delta` 在第一屏（top 500）；無溢出 | `#version-delta` top 486、在第一屏 |
| Podcast `index.html`（本機 http 服務，因為線上要登入） | 導覽依設計在 820px 以下隱藏；hero 說明、日期 chip、主按鈕都在第一屏（主按鈕 top 683） | 導覽單行 33px，四個連結都在第一屏；hero 說明底部在 769px（剛好壓在折線上）；日期 chip、主按鈕在折線以下，這是既有問題 |

四個頁面都沒有 page error。**死角**：course-hub 08 號卡的深連結落點錯誤，見 §4.3。

## 4. brief 沒提的漏點（Q6）

### 4.1 【會擋】after-class 的修正只改在產出物，原稿沒改；下次重建就會被蓋回去

- run-all-checks 的第一步是 `run-all-checks.mjs:29` 的 `build-course-materials.mjs --require-figures`，用途是「rebuild every artefact from 課堂主稿.json」。after-class 是產出物。
- 原稿 `課堂主稿.json:368`、`:1230` 還寫著「全市場觀察表：9/15（二）全市場初篩凍結，候選股價格刷新到9/16（三）收盤。**此頁不含後續追加研究**與營運模型」。整份原稿沒有 `version-note`，`build-course-materials.mjs` 裡也沒有，mtime 停在 09-21。`grep -rl version-note` 只命中 `分享教材/after-class.html` 一個檔。
- `build-course-hub.mjs:81` 也還是「最新優先是…智邦56分」。
- 會發生的事：下一個人照 runbook 跑課程重建，after-class 會退回 R88 的文字，這輪的 version-note 和兩處連結修正就不見了。`verify.mjs:287-288` 會在 Podcast 那一側變紅，這條 tripwire 有效，但前提是那個人剛好也跑了 `check:industry-map`。**同一份內容現在有兩個權威來源，而且互相矛盾**（專案 CLAUDE.md 工作樹整潔節：「同主題只能有一個權威版本」）。
- 我在攔截寫檔的條件下試跑 `build-course-materials.mjs --out <證據資料夾>`，想比對重建結果。它在寫出 after-class 之前就停在 `Error: 2327 9/18 raw hash mismatch`（`sync-r82-yageo-zerone.mjs:193`）。我沒有追到原因，也不能排除是我的攔截造成的：有一筆寫到 `research-model-manifest.json` 的動作被我攔下，而那筆內容跟磁碟上的不同。所以「原稿重建會退回舊文字」這件事，我的證據是**靜態的**（原稿內容），不是重建實測。

### 4.2 【會擋】這輪讓課程的 manifest gate 變紅

`node lecture/新手投資講座/check-manifest-provenance.mjs` 是 run-all 的步驟（`run-all-checks.mjs:73`），我實跑的結果是 `rc=1`：

```
A/after_class: canonical_sha256.after_class 宣告 0a2a9c0db548b190…，`分享教材/after-class.html` 實際是 a9c7c81b77033b46…
A/market_observer: canonical_sha256.market_observer 宣告 6f1d9478f37b3e8d…，`分享教材/market-observer.html` 實際是 6bbb0e6dcf132596…
```

這兩條 A 是**這輪造成的**：改動前的兩個 hash 正好就是 manifest 宣告的 `0a2a9c0…` 和 `6f1d9478…`。同一次執行的 B、C 兩條是既有矛盾，不算這輪的，但這輪發布後又多了一處過期：`public_release_id` 還是 `a3f8caa9…`，VM 現在已經在 `755f80be…`。

另外，`分享教材/source-manifest.json` 的 `files.after-class.html` 也還是 `0a2a9c0…`。這份不會公開，VM 上 `materials/source-manifest.json` 不存在，我驗過。

會發生的事：下一輪課程驗收一開始就會紅，而且紅的原因跟那一輪要做的事無關。收據鏈上「VM 現在是哪一版」也對不上。

### 4.3 【既有，不擋】course-hub 08 號卡的深連結落在錯的段落

`after-class.html#all-sector-decisions` 是一個 `<details>`，reveal script 會把它展開，這部分正常，`open=true`。但畫面停在台燿 PS 試算器，目標段落在畫面下方 2,514px（手機）／4,960px（桌機），等 8 秒也不會修正。截圖 `card08-landing-mobile390.png` 可以看到。

A/B 對照：R88 舊版（git staged 的 `0a2a9c0…`）也落在同樣的位置（2710／5808px），所以**不是這輪造成的**。但它讓 §3.1(b) 的問題更嚴重：學員點「20 個方向與評分」之後，既看不到版次說明，也看不到評分表。

## 5. gate 的鑑別力

- `verify.mjs:280-288` 的 `validateCourseMaterials()`：有在頂層被呼叫（`:2572`），不是只宣告沒接上。它確實守住了 observer 的差異段和 after-class 的 version-note。
- **缺口 1**：完全沒有讀 `course-hub.html`（`grep course-hub verify*.mjs` 是 0 筆）。
- **缺口 2**：`:288` 只禁止一個片語「此頁不含後續追加研究」，屬於列舉式。同一類問題的其他寫法（「最新評分／最新優先／目前優先」配上 66／56）照樣全綠。
- **缺口 3**：`:285-286` 是把數字寫死（`66…76…估值 +4 分 · Q4 催化 +6 分`），不是從評分引擎推導。之後輸入一變，要手動改 gate。這比沒有 gate 好，但 brief 說的「由評分引擎產生」只對 HTML 成立，對 gate 不成立。
- **缺口 4**：`build-observer.mjs:69` 的對帳檢查**恆真**，永遠不會觸發。因為 `score-engine.mjs:41-78` 的 `total` 本來就等於 breakdown 各項加總，我實測課堂輸入 20/20 列都成立。所以如果之後某一檔的四因子變了，卡片仍然只顯示「估值 x · Q4 y」，兩個數字加起來不等於總分差，程式也不會報錯。建議改成斷言 `after.total - before.total === valuationDelta + catalystDelta`，不成立就 throw，或者直接把四因子的差異也印出來。
- 課堂版說明文字 `build-observer.mjs:56-61` 是手寫字串，只有智邦有 guard（`:62`）；聯茂那句沒有任何檢查。
- `verify.mjs:2352` 的 hero 結構型檢查（禁止 4 位數代號和「N 分」）：上一輪的 (d) 已經修好，PASS。

## 6. 三維度分數

- **Correctness 9.0**：公開頁上的每個數字都正確，歸因也經過重算證實。扣分在 course-hub 08 號卡和 after-class 內文把 9/16 名單稱為「最新／目前」，跟觀察器的「目前」互相矛盾（§3.1），另有兩處小的敘事不完整（§3.2）。
- **Regression safety 7.5**：after-class 的修正不在原稿裡，下次重建會被蓋回去（§4.1）；課程 manifest gate 被這輪改紅（§4.2）；對帳檢查恆真（§5）；分數來源鏈只存在工作樹（§3.4）。
- **Coverage 8.0**：新 gate 守住了 observer 和 after-class 頁首；但沒有守 course-hub、after-class 內文的「最新」、深連結落點、差異段的完整性，gate 數字也是寫死的。

**達到 10/10 的條件**（照順序）：

1. 改**原稿**，不要改產出物：
   - `課堂主稿.json:368`、`:1230` 的連結文字；
   - 把 version-note 寫進主稿或 builder；
   - 主稿裡的「最新評分／最新優先／目前優先」改成「本場（9/16 計分）」；
   - `build-course-hub.mjs:81` 的 08 號卡改成「9/20 課堂版（9/16 收盤計分）……；課後更新版見 05 全市場觀察器」。
   重建後斷言 after-class 跟重建結果 byte 相同，再把 course-hub 和 after-class 一起發布。
2. `validateCourseMaterials()` 加讀 `course-hub.html`，並改成結構型檢查：除了觀察器以外，任何頁面的「最新｜目前」前後 N 字內都不能出現 `智邦\s*56|聯茂\s*66`。
3. 更新 `current-materials-manifest.json` 的 `canonical_sha256` 和 `public_release_id`，讓 `check-manifest-provenance.mjs` 的 A 類恢復綠燈。
4. `build-observer.mjs:69` 改成真正會觸發的斷言，前提句補上四因子補件。
5. roadmap `:80`、`:84`、`:134` 照 §3.3 修正。
6. S5：用獨立的 commit 把來源鏈送進 self-media。
7. 08 號卡深連結落點另開 ticket 處理（既有問題，不擋本輪）。

## 7. 沒驗的

- 登入後的 `/podcast-cron/industry-map/` 畫面：沒有憑證，只用本機 http 服務看了同一份 bytes（`0e339478…`）。
- `npm --prefix docs/self-media run check:industry-map` 和 `check-direction-scores.mjs`：我**沒有跑**，因為前者會跑 `check:prep-sync` 並寫檔，後者會覆寫 `.tmp/course-r68-score/consumers-final.json`。它們的核心結論我用 §3.2 的重算和 §3.4 的重建獨立複現了。Codex 說它們 PASS，我沒有直接觀察到。
- 課程標準重建（`build-course-materials.mjs`）沒有跑完（§4.1）。
- 1366px 以外的中間寬度（900／1024）這輪沒有重量。

---

## done / changed files / risks / next best step / 我反駁 Codex 的地方

**done**：
- 唯讀 SSH 核對兩個 release 的 symlink 和 hash。
- 不帶憑證的 HTTP 讀了 6 個網址。
- 用 repo 的評分引擎重算 20 方向（課堂版 vs 觀察器）。
- 在攔截寫檔的條件下重建觀察器，byte 相同。
- 用 Playwright 在公開網址點過手機、桌機的三條路徑，截圖都用眼睛看過。
- 對 R88 舊版做深連結落點的 A/B 對照。
- 實跑 `check-manifest-provenance.mjs`（rc=1）和 `check-content-seams.mjs`（rc=0），兩支都是唯讀。

**changed files**：none（受審檔案都沒動）。只在 `.tmp/industry-map-public-sync-20260925/` 底下新增了本檔和 `claude-final-evidence/`。

**risks**：
1. after-class 的修正下次重建會被原稿蓋回去（§4.1）。
2. 課程 manifest gate 已經紅了（§4.2）。
3. 分數來源鏈只存在一台磁碟使用率 94% 的 Mac 工作樹裡（§3.4）。
4. course-hub 08 號卡仍然對學員說「最新優先…智邦56分」（§3.1）。

**next best step**：先做 §6 的第 1 步（改原稿、重建、比對 byte、連 course-hub 一起發布），再做第 2、3 步（gate 讀 course-hub，並恢復 manifest 綠燈），之後回來複驗。S5 的 commit 可以跟這幾步並行，但要分成獨立的 commit。

**我反駁 Codex 的地方**：
1. **「B1 已閉合」不成立。** 入口頁 `course-hub.html:34` 還寫「最新優先是…智邦56分」，after-class 內文還有至少 8 處「最新／目前優先」。而且 course-hub 自己的「20 個方向與評分」卡片會跳過 version-note。brief 說「學員由 course-hub→after-class→observer 會看到明確版次」，這只在點 03 號卡時成立。
2. **「observer 由評分引擎產生，不是手抄」只對了一半。** HTML 上的數字是引擎算的，我驗證過；但 `verify.mjs:285-286` 的 gate 是把數字寫死，說明文字是手寫的，而且 `build-observer.mjs:69` 的對帳檢查恆真、永遠不會擋。
3. **after-class 的修改是 hand-patch，打在產出物上。** 原稿 `課堂主稿.json` 還是舊文字。brief 和前兩輪都沒有提到 after-class 是產出物；這不是只補一句說明就能解決的問題，現在同一份內容有兩個互相矛盾的權威來源。
4. **這輪發布後沒有更新課程 manifest**，`check-manifest-provenance.mjs` 因此新增 2 條失敗。brief 列的驗證清單裡沒有跑課程這一側的 gate。
5. **S5**：Codex 如實說明了「沒有宣稱整個工作樹已 commit」，這點我接受。但「來源指標已改正」不等於「可交付」：來源鏈上沒有任何一個檔案在 HEAD。我把「可重建」判 PASS、「版控」判 FAIL，兩件事分開評分，不讓前者掩蓋後者。
