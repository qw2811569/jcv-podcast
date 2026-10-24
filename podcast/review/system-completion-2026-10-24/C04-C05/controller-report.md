# C04/C05 R2 native 交付

狀態：SEALED_NOT_ACCEPTED。真 Codex Cloud 已 READY；已交原 Pi thread `9d27bfef-e818-4cc8-99b6-2c05c1cd6f55` 的 root 審查入口，controller 未代簽 acceptance。

- Source seal：`109fe585be7a80605f8aa537b350d1049d518ad1`；candidate：`/home/chenkuichen/app/jcv-podcast.worktrees/p3-event-runtime-r2-review-20261024`。
- 真 task：`task_e_6adbff3f8cac832390271f30424c6110`；seed/ref：`123cc5d5688a47ed6dc2a32057af6c9a5d5fcf1a` / `p3/event-runtime-r2-20261024`。
- Native full diff：296800 bytes，SHA256 `c5856a307bad4e39f8f3461b02ee5b11517d859c190e4605e6c820f110387628`；26 paths＝9 實變 source/tests＋17 作者證據。10 檔 after pins 及逐 patch old/new blob exact 見 `review-candidate.json`。`check-cowork-brief.test.mjs` 原 bytes 不變。
- Node 24.13.1／同 lock 既有 Ajv 8.20.0，去重 union 10 檔只執行一次：439 tests / 439 pass / fail、skip、cancel、todo 均 0，exit 0，79.66 s。source/tests/lock 前後同 SHA，installed dependency 前後同 bytes。`controller-focused.json` 有 exact argv/env/cwd/pins；完整 stdout/stderr 是 lossless gzip。初 metadata 僅識 TAP，對 Node24 `ℹ` summary 得 null，後由同一份原始輸出解析更正，未重跑。
- 證據含控制樹及固定候選樹約 2.22 MB，reference 原件 SHA 未變；候選 focused 後 clean。逐檔 SHA 見 `controller-delivery-manifest.json`。

重要界線（root/Pi 必須保留）：

1. 作者 Node22 自測 253/253；bounded driver 最後仍 exit 1、43 PASS / 2 FAIL。B3 舊正常 materials driver 沒用新窄 transport，仍 `RESEARCH_COLLECT_ROOT_MISMATCH`；B5 duplicate raw 已被產品拒絕，但原 harness 直接當 FAIL。原始結果不改寫成 45/45。
2. 新 market 正常 owned test 只到 durable scope；B7 RSS 品質例是 projection＋typed forwarding。真正 market/news materials→research/writing/freeze/context 的完整 Done 仍須原 Pi 判定，不把 helper／分層表達式／fixture setup 錯誤當完成。
3. 作者承認失敗 TMPDIR suite（251/253）被最後綠色 stdout 覆寫，只保 report 敘述；不能聲稱所有失敗 raw 保全。RED driver 也未為全部 B2/B3/B4/B5/B7 留新 assertion RED。這些交付品質缺口已在 `review-package.json` 具名。
4. Controller 只派工、逐byte回收、固定 source 與 focused 驗證；未改產品 source、未開額外模型或 reviewer、未 merge／dispatch CI／部署／操作正式環境。元件 439/439 不代表 spec acceptance 或整體完工。
