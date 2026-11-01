# 開發機每週 IG 唯讀巡檢（R11）

沿用 `public-release-context.py` 的 Moli fetch、貼文身分、carousel 與六小時證據包 verifier；不另做圖檔下載器、不呼叫模型、不寫發布狀態。`ig-patrol.py` 消費 `drive-cycle.py` → `wait-drive-session.py` 留在 `drive-feed/runs/<date-slot>/<UTC-run>/NN-snapshot.json` 的既有正式唯讀原件；只在開發機讀快取，巡檢不連正式機。既有 `read-drive-formal-inputs.mjs` 在傳送既有 reader 時附加 `lib/drive-session/ig-patrol-reader.py`，由原唯讀收集一併帶回全體 canonical published_versions、history、publication-confirmations 的原始bytes與SHA。綁定原件放snapshot專用的 `ig_publication_bindings.files`，不加入原來的 `files`，因此不改原Drive packet要上傳的資料集合。helper不安裝到正式機、不改G2的formal-reader.py；可讀來源不完整、超額或symlink時綁定complete=false；每檔read錯誤留gap，不使原feed失敗。單檔512KiB、整個序列化add-on1MiB、額外收集3秒，core snapshot.files不變，原read wrapper仍195秒。實際開發原件的dry run量測保留在工單r3-payload-measurement.json，不冒稱本輪正式資料已讀回。巡檢直接呼叫 #76 的 `assertUniquePublicationShortcode` 原函式（`ig-patrol-shortcode.mjs`），缺綁定原件不得建包；同URL匹配兩個pending EP時為 `AMBIGUOUS`。所有confirmation/history由 #76 原函式按case-sensitive原始bytes掃候選shortcode，含合法JSON及任意confirmation檔名；別集或無法歸屬的命中即BINDINGS_INCOMPLETE，fetch_ig_evidence不會執行；同集命中不BLOCK。confirmation按所在集目錄、history按可定位JSON列歸屬；讀取錯誤／子目錄與無法解析原件留逐檔gap。producer同步收所有confirmation項目，consumer驗同一批bytes，不因副檔名漏檔。既有章verify也在讀history鏈前核相同raw-hit門，原canonical history完整性檢查仍保留。最多八天、不得未來，驗每筆來源 bytes/SHA；快取缺失／過期或最新一份壞掉明確 BLOCK，不降級舊快取，不能拿舊 checkout registry 當現在正式狀態。registry 中沒有回收的 Friday snapshot 逐集列 `SNAPSHOT_NOT_COLLECTED`，不宣稱全歷史涵蓋。

原 `.tmp/codex66/automation-proposal.md` 未寫確切每週時點。本票預設每週一 **08:30 Asia/Taipei**（涵蓋週末貼卡）。`Persistent=true` 於開發機恢復後補跑漏掉的巡檢，仍以真正執行時刻抓新資料。不接十分鐘 production tick，不修改正式 timer。installer強制Linger=yes；安裝時讀回 `loginctl show-user chenkuichen --property=Linger`；既有 Linger=yes 才能在未登入時保有 user manager，不在本票暗改 linger 政策。

每次現抓 @jiucaivoice profile，搭配一次三引擎 Moli 公開搜尋（Brave／DuckDuckGo／Yahoo），最多核12個實際找到的 URL。搜尋種子200仍須可解析的結果連結或已知無結果標記；同意頁／挑戰頁屬不完整，redirect連結最多三層percent-decode後再取URL。每篇須核 owner、og:url、shortcode、taken_at，日期須晚於該集 selection_week_end 台北23:59:59；caption 的唯一 EP 或完整 code＋name 只是候選線索。任一 profile／搜尋種子／候選抓取不是已驗200，就整次 `DISCOVERY_INCOMPLETE`，不建任何包；不能從剩餘結果冒稱唯一。零候選、多候選、截斷、429／登入牆／殼頁均保留負件；`NOT_FOUND_LIMITED` 不等於未發布。可能漏掉 caption 不含集號／名單的圖文，需 controller 從已保存公開線索繼續人工核圖，不猜 shortcode。

唯一候選重新現抓完整包，放 `.tmp/ig-patrol/ep<N>/<run>/ig-evidence/`：固定 `page.html`、`slide-N.jpg`、`fetch-receipt.json`。外層放凍結名單原件、來源pin與 `claude-read.pending.json`；Claude roster／slides／作者保持空值，不能餵給正式 verifier 當完成的讀圖。第一次狀態是 `AWAITING_CODEX_VISUAL_READ`，協調行 `PATROL_CHECKED` 供既有 controller 接手。timer 不會自己簽讀圖或寫 `EVIDENCE_READY`。

Codex 必須真的用 `view_image` 讀取每張**這次現抓**的圖，按 `ig-independent-visual-read/v1` 寫 `codex-read.json`，含 `visual_read_by: codex:<實際模型>`、episode／episode_label／shortcode、實際看見的完整 roster code＋name＋quadrant，以及所有圖片依序 index／bytes／SHA。另須像既有 ep66-claude-read 的 `slide_roles` 逐張寫用途文字，並有 `slide_observations` 陣列，每張包含 index、printed_episode_label（實際無印集號填null）、printed_rows（逐列code/name/quadrant，未印象限填null）。每個roster列須能回指至少一張印出的同code/name/quadrant。只有整體roster、缺逐張觀察會拒絕；正確讀圖與凍結名單相等當然可通過。不得從凍結名單複製答案代讀圖。名單不符就保留負件。完成後：

```bash
python3 <pin>/podcast/tools/ig-patrol.py --complete-codex-read <package> --output-root /home/chenkuichen/app/jcv-podcast/.tmp/ig-patrol --coordination-file /home/chenkuichen/app/test/.tmp/session-coordination.md
```

命令重核新鮮度／同批SHA／名單，通過才寫 `handoff.json` 和 `codex:p3-g4-ig-patrol EVIDENCE_READY ep=…`。Claude 獨立補讀同批圖，再依 [owner IG runbook](podcast-owner-ig-publication.md) 準備 content receipt；**正式蓋章仍需 O02 本人另案授權**。超過六小時須重抓並重綁雙讀，不能修改 fetched_at 延命。`EVIDENCE_READY` 只代表 Codex 證據可交 Claude，與正式驗收分帳。

## exact ACCEPT 後安裝與讀回

只安裝開發機；先核 metadata、shared-context check，以及協調檔本票啟動後的 `claude: g4-ig-patrol ACCEPT <exact head>`，合進 release 用 merge commit。沿 `install-drive-feed.py` 的 Git物件→唯讀pin→SHA gate 慣例；獨立 installer 只封Python巡檢／既有抓取器、JS原始binding authority及其builtin-only依賴、與本票兩個unit，不搬整份工作樹。現存unit／drop-in先保存原bytes／enabled／active，遇既有不明 patrol service 停下，不覆寫。

```bash
python3 deploy/install-ig-patrol.py --repository <repo> --release-sha <merge SHA> --releases-root /home/chenkuichen/.local/share/jcv-podcast/ig-patrol/releases --unit-output <fresh>/units --evidence-root /home/chenkuichen/app/jcv-podcast/.tmp/ig-patrol --coordination-file /home/chenkuichen/app/test/.tmp/session-coordination.md
systemd-analyze --user verify <fresh>/units/jcv-podcast-ig-patrol.service <fresh>/units/jcv-podcast-ig-patrol.timer
install -m 644 <fresh>/units/jcv-podcast-ig-patrol.service <fresh>/units/jcv-podcast-ig-patrol.timer /home/chenkuichen/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now jcv-podcast-ig-patrol.timer
systemctl --user show jcv-podcast-ig-patrol.timer --property=ActiveState,UnitFileState,NextElapseUSecRealtime
systemctl --user cat jcv-podcast-ig-patrol.service
```

事先建好 evidence 目錄；協調檔須存在。service 以 clean env、shared check、Git來源SHA及 live development metadata 擋錯主機；檔案系統唯讀，只開放 evidence root 與協調檔寫入，Moli只用公開頁，不讀登入state。`XDG_RUNTIME_DIR=/run/user/1001 DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/1001/bus` 是本開發機原生user bus，只有目前shell缺bus變數才顯式指定。timer active 不證自然執行或已有候選。

回退：`systemctl --user disable --now jcv-podcast-ig-patrol.timer`；如service還在抓取，先等本次15分鐘上限，必要時停本票service，保留所有原件。還原安裝前unit與enabled／active（原不存在才移除新unit），daemon-reload；保留pin、證據包、負件與協調紀錄。正式機／Drive／Notion／EP64舊schema不在本票範圍。既有feed必須在本票合併後沿 `deploy/drive-feed-install.md` 重釘含新helper的release來源，保留state/lock/runs，核無in-flight；否則舊feed快取缺binding metadata只會BLOCK，不能宣稱已接通。read-drive-formal-inputs 與新helper只在feed pin，不新增正式manifest項目、不部署正式機。BLOCKED失敗也在既有協調檔flock後追加receipt。

本票R3依Claude覆審修正正式stamp共用函式與既有章verify的壞JSON raw-shortcode處理，故 **prod_deploy_needed=yes**，正式程式部署由Claude統一處理；R11不部署或蓋章。開發機合併／安裝完成後，實跑一次已安裝的user service並讀journal／receipt；沒有feed快取時仍會先用Moli保存一份profile負件，再以原來源錯誤BLOCK，不建候選包。這可驗ProtectHome下的真Moli，但不代正常來源或貼文完成。
