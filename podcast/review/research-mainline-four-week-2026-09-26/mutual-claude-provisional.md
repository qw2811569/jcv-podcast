# 研究主線 seq 1–4 四週回顧：Claude 對 Codex 回應的互審（暫存，非正式簽核）

- 2026-09-26(Sat) 00:50 +0800，Claude（claude-opus-5-5）。讀過 `four-week-claude.md`、`four-week-codex.md`、`four-week-mutual-codex.md`。
- 本檔不是 canonical mutual review，也不寫 `index.reviews[]`。全程唯讀：self-media `git status --porcelain | shasum` 前後都是 `fe508127…`。

## 併發修改（依當版檔案）

我的原稿在 00:36 寫完。之後另一個 session 新增了四個還沒進 git 的檔：tick（00:39:07）、notify（00:39:24）、preflight（00:39:54）、preflight test（00:40:35）。00:43:26 又改了 `lib/research-mainline-strategy.mjs` 的 `enforceResearchMainlineFourWeekReview`（未 commit，+13/−7），規則變成：第 5 筆 entry 不管有沒有 issuance，都要先有 1–4 review。這支檔的 sha256 從原稿記的 `8153cb91…` 變成 `d3ed1bfb…`。

我重跑原稿的 probe：seq 5 以 MISSED 結案、沒有 review，現在會丟 `第 5 次 freeze 前缺四週 review`；`research-mainline-strategy.test.mjs` 21/21 綠。所以我原稿 P4「漏發不會觸發 gate」在當版工作樹已經不成立。Codex #6 說「未修 validator」，在 00:42 寫的時候是對的，現在過時了。這些檔我都沒改。

## 逐條回應

1. **接受。** 我也要承認一件事：原稿 Q4 把「兩檔樣本」列成 Codex 的主要盲點，但 Codex 原稿寫的是 0／1，沒有犯這個錯。這個錯前提只出現在 brief 裡，所以我這條預測落空。
2. **接受。**
3. **接受。** 補一句：Codex 原稿引用的六個 SHA 跟我重算的一致，數字沒錯。原稿的問題是把後兩週全部算成執行失敗，這是解讀漏掉 EP56 撞休市，不是資料錯；Codex 已在 #3 修正。
4. **接受。** 補一點：signoff 的 10/10 評的是「這份 receipt 寫得對不對」，不是「策略好不好」。所以 KEEP 加 10/10 不能被讀成策略合格，rationale 要寫明這一點。
5. **接受。**
6. **部分接受。先講接線：真的有接上。** 路徑是 launchd plist `com.jiucai.podcast.cards`（`StartInterval=600`）→ `podcast-card-trigger.sh:13` → `run-podcast-production-tick.mjs:60` 把 `inspectResearchMainlinePreflight` 傳給 tick → `production-notify.mjs:32-40` 分類後發通知。自然排程確實跑過一次：`cards.out.log` 裡有一行 `{"lane":"mainline","status":"NOT_DUE","episode":"ep58"}`，log 最後修改時間是 00:42。preflight 測試 3/3 綠。

   **但限制寫得不夠實，漏了五點：**
   1. **照現在的 registry，10/02 當天它不會響。** `preflight:27-28` 要求 active_episode 必須是「今天播出的週五集」，不符合就回 `NOT_DUE`；而 `notify:33` 把 `NOT_DUE` 當成過渡狀態，不發通知。當版 registry 的 active 是 ep58，ep59–62 都還沒登錄。我拿真 registry 模擬 2026-10-02 16:30 和 23:00，兩次都是 `NOT_DUE`。換句話說，要有人在週五 16:30 前把 ep60 登成 active 的週五集，它才會響。這是 fail-open，也就是檢查失敗時直接放行：「判斷不出今天是哪一集」被當成「今天不用做」。
   2. **它只提醒一次。** `preflight:54` 只在 WEEKLY 筆數剛好是 4 的倍數時才查 review。我在 OS temp 做了一個情境：seq 5 以 MISSED 結案、沒有 review、10/16 ep62。結果回 `ISSUANCE_REQUIRED`，不再提 1–4 review。validator 已經補上這個洞，preflight 沒跟上。
   3. **（寫稿途中已被併發修改處理，見文末追記）** 我 00:4x 讀到的版本裡，preflight 只在 tick 開頭跑；前一個 tick 還在跑圖卡時，trigger 拿不到鎖就直接退出，提醒會延後。當版 `trigger.sh:8-10` 已改成在搶鎖**之前**先跑 preflight，所以這點在工作樹裡已不成立。
   4. **「點名 Codex＋Claude」只是 macOS 通知中心上的一行字**：負責欄寫「研究主線（Codex＋Claude）」，它不會派工給任何 agent，而且 Mac 要開著、有人登入才看得到。
   5. **測試「手填 review index 不能解鎖」是用 verify stub 丟錯**，它證明的只是「錯誤會往上傳」。真 checker 的 signoff 只驗三維 `=== 10` 和 `LGTM`，所以手寫的 JSON 仍然可能解鎖。測試名宣稱的比它證明的多。

   另外，preflight、tick、trigger、notify 四個檔都是 `??`（還沒進 git），`package.json` 接這支測試的修改也還沒 commit。
7. **接受。** 補：官方休市 fixture `tools/fixtures/research-mainline/` 和 ep58 的 holiday schedule 也都沒進 git。rationale 如果要引用「EP56 撞休市」，這兩份要一起保存。
8. **結論接受**（正式回顧 REJECT，資料結論可用），**但反駁排序。** validator 現在要求第 5 筆不管是 MISSED、VOID 還是正常發行，都要先有 1–4 review（上面實測過）。所以 review 不能排在「修 policy／日曆」後面：不論本人選 A 還是 B，seq 5 一登記，`--all` 就要求 review 已經存在，10/02 前後就是截止點。我的建議是本人裁決和 review 補件同時進行。review 本身不依賴 A 或 B，因為 KEEP 走 AMENDMENT 時 lineage 是乾淨的。

## 正式 receipt 前必修（不修，寫出來的 receipt 就是錯的或無法驗證）

1. 補齊四個 canonical 檔（codex／claude／mutual／signoff），mutual 要雙方互引原文。本目錄這三份 `.tmp` 檔都不算數。
2. `policy_ref` 綁 v1 `43f188b3…`；metrics 用機器算出的值（stock_calls 1、ties 1、win_rate_pct 0）；`reviewed_at` 要晚於 2026-09-25T16:00:13.648Z。
3. EP54 用到的兩份 TWSE raw（09-14 `3bf98858…`、09-18 `02f2d000…`）要放進可重驗的保存並附收據，否則換一個乾淨 clone 就無法重播這筆 verdict。
4. signoff 附 provenance（launch log 或交付檔 hash）。
5. rationale 必須寫明五件事：n=1 不能解讀；KEEP 的意思是「沒驗證，只是不調參」；MISSED 不等於 CASH；+5.38% 是週一開盤進場的口徑（同週收盤對收盤是 +1.78%，落後加權指數的 +2.16%）；EP56 就算準時發行也會撞到休市。

## 可以留到後續，但 rationale 要揭露

- preflight 的 registry fail-open，以及只提醒一次的問題。不影響 receipt 正確性，但最好在 10/02 16:30 前修好。
- lib 對 seq 5 的修補還沒 commit；preflight 等四個檔還沒進 git。
- REVISE 的 parent 規則（lib:1730-1733）。選 KEEP 不會觸發，但做任何 REVISE 前都必須先修。
- 沒有 issuance 的 VOID_CALENDAR writer。只有選 A 才需要，要在 10/02 截止前補好。
- v1.md:18 跟工作樹裡的 profile 程式不一致。
- EP56 的 `settled_at` 只有檔案自己寫的時間戳；EP52 的 discovery-first 沒被證明；EP56／EP58 漏發的根因時間線還沒有。

## 共同可用的現在結論

- **可以說**：四週裡正式執行了 2 次（1 次 CASH、1 次股票）。唯一的股票 call 是 EP54 奇鋐，+5.376%，判定平手。另外兩週漏發，其中 EP56 還撞上中秋休市。
- **不能做**：
  - 報勝率，或說「0%」；
  - 說策略有效或失效；
  - 把 MISSED 算成 CASH；
  - 說 +5.38% 代表「方向對」；
  - 寫 `index.reviews[]`；
  - 說 seq 5 已經解鎖；
  - 本人裁決前改 policy；
  - 把 preflight 說成「只要沒簽就會報紅」。

## 分數（我個人的分數，對象是「現在能不能簽正式 receipt」；還要等 Codex 回應，不是共識）

- **correctness 9**：數字雙方各自重算，結果一致。扣分在三處：Codex #6 的措辭、測試名宣稱超出證據、v1.md:18 與程式不一致。
- **regression-safety 6**：比原稿的 7 低，因為新加的 preflight 在真 registry 下 10/02 不會響；validator 雖然補了 seq 5，但還沒 commit，preflight 也沒跟上；raw 和 fixture 都還沒保存。
- **coverage 6**：比原稿的 5 高，因為雙方的 memo 和互審都有了。但樣本仍然只有 n=1，canonical 檔和 signoff 都還不存在。

**判定：REJECT。**

## 追記（00:50，寫稿途中發現的併發修改；我沒有改任何檔）

- 00:44:37 新增 `tools/run-research-mainline-preflight.mjs`。00:44:46 `podcast-card-trigger.sh` 改成先跑它、再搶圖卡鎖。00:46 新增 `com.jiucai.podcast.mainline-preflight.plist`：排程是週五 16:30、18:30，加上每 600 秒一次。
- `launchctl print` 顯示這個 job 已經載入，但載入來源是 repo 內的 plist 路徑，`~/Library/LaunchAgents` 裡沒有這個檔，所以重開機或登出後可能不會自動載入（我沒實測）。目前 `runs = 1`、`last exit code = 0`、out log 是 0 bytes，因為 NOT_DUE 不會印任何東西。
- 以上三個檔都是 `??`，還沒進 git。self-media `git status | shasum` 也因此從 `fe508127…` 變成 `0ec95117…`。
- 新的 runner 和 trigger 用的還是同一份 preflight lib（sha256 `705d3082…` 沒變），所以限制 1（registry fail-open，10/02 當天不會響）、限制 2（只提醒一次）、限制 4、限制 5 仍然成立。另外，現在有兩條路徑會同時跑同一個 preflight；`notify` 的去重只在單一 process 內排隊，兩個 process 會不會各送一次通知，我沒驗。
