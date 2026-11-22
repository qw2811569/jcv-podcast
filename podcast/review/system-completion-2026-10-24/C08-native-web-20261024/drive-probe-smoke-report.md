# Drive private probe 原件回讀

結論：**本次有界能力 smoke PASS**。兩個回傳檔皆經 connected Google Drive 原生 metadata/list/fetch、signed file_uri capability 的 noecho TTY stdin、HTTPS GET200下載；保留下載原bytes。Controller本次沒有provider寫入，也未改source、正式資料、原probe或既有判定。

| 原件 | 真file ID | bytes | SHA-256 |
|---|---|---:|---|
| 原input與echo-input.txt | input `1lOdU4dj120SG0Xry3wqCiTkWVaXqOJgZ`；echo `1iUO306Nmew-8fGdmuAuPcvxbHPaYdN2c` | 479 | `e7127747aee4e33e2af4f9f28ffccefaeec452eb9902ffda02fc64297faf2b84` |
| readback.json | `1nIAt4OdGYwrjyq9ZpjNQMtfe0h5cWd2X` | 365 | `9c5b7414f1497cb067089b90a9a16aa96163dde11e98f199fd28c7a6ba736aca` |

Echo與原local input、先前native input controller body逐byte相同。readback內probe_id=`dd10175e-4557-43f5-8650-b352fd17391e`、verification_sentence、source_file_id與source_title均exact。共16項核對通過。

Native provider metadata確認三檔同父folder `1z9p5pYnf_iBeao-UhsngptOIPf2tWZw2`；folder父節目根為`11W-G7-8tTdfWqfaYSvixSODR7ZNPICf1`。Input建立01:29:32.094Z；echo建立01:36:52.367Z；readback建立01:36:53.668Z，均2026-10-24 UTC，輸出created/modified相同。Folder ACL讀到owner及writer兩個user entries，未見public/domain；敏感身份已在保存收據遮蔽。

這只證本probe的原文回聲與驗證欄位成功回傳。本人透過root回報「已貼上並執行完成」，Drive metadata與下載bytes是獨立驗回；readback的`read_via=Google Drive download_file_content`屬回傳自述，沒有拿來冒稱已取得Claude native tool trace或獨立核實原對話／同帳號。

**仍缺 D1 同一private帳號及原web對話identity的獨立證據、真episode D2 source-read與D3合法raw3 native transport／context／SHA／budget／exact rebuild驗收；full C08沒有由本smoke通過。** Provider adapter雖收到owners/lastModifier/checksum/version等fields請求，實際normalized回應未給這些欄位；不補造身份或provider checksum。

原件：`drive-echo-input.txt`、`drive-readback.json`。原生讀回與父folder/時間：`drive-probe-native-metadata-redacted.json`。下載方式/HTTP/SHA：`drive-probe-download-receipt.json`。判定和原件pins：`drive-probe-smoke-decision.json`。本次新增原件完整pins：`drive-probe-smoke-artifact-pins.json`。

Signed download_url只存在工具結果的暫存記憶與TTY noecho stdin，未印出、未寫檔、未放shell argv。下載script只保存body與安全狀態；metadata遞迴遮蔽download_url。原回傳未改或增補。使用既有Google Drive skill `/home/chenkuichen/.codex/plugins/cache/openai-curated-remote/google-drive/0.1.22/skills/google-drive/SKILL.md`，沒有新Claude/Pi/Cloud/模型對話或付費API。
