# ANS-20261102-g6-weekly-tools-r2：v1.1.1 與修正候選

本批在 tools/twse-fetch/ 新增 twse-fetch-v1.1.1.py、README-v1.1.1.md，並在 data-cache/weekly/2026-10-26/ 新增SHA版JSON／Markdown與各自meta。六檔均獨立核raw SHA、bytes、parent及MIME；舊v1.1.0／README／週榜原件保持原bytes。

用法與原八份官方原件下載方式沿 answers/ANS-20261102-g6-weekly-tools.md；執行檔改成v1.1.1，日曆沿同一份v1.0.1。10/30 T86仍明確選d8eebd106135044d2ac83dab5986128d0a66cda46b155beaa4fc19df27b33cda版及其同名meta，在獨立本機輸入目錄取canonical別名，不混用Drive舊raw。

```bash
python3 -I twse-fetch-v1.1.1.py --start 2026-10-26 --end 2026-10-30 --sources MI_INDEX,T86 --weekly --mirror-dir ./twse --out weekly.json
```

v1.1.1將endpoint抽成唯一source_specs，app collector與VM runner共用。週榜missing另附missing_day_count／missing_days；有限核查官方T86 raw notes與官網頁，尚無缺列等於零的規則，維持排除，未補0。從同批鏡像 python3 -I重算成功，四榜每列與v1.1.0相同；46筆排除仍在。上一完整週2026-10-27(Tue)～2026-10-30(Fri)，10/26(Mon)休市；本週11/02(Mon)未收盤，不把舊週改稱本週。

工程修正：VM runner直接呼叫G2共用check_prior_batches；pending僅state，20:50終槽失敗才final_failure，後來成功沿supersede_failure追加不可變resolution。prepare使用canonical workspace resolver與顯式workspace參數。21項正反例在G2 Git候選相容驗證通過，尚待#86合入release後同版CI，不能代最終整合。

PR #89目前遠端c8c4740b仍是CHANGES；本批修正local source commit3109a83aff8c0d1d3b7293f76d618fd696431c26／docs3edb1b6c，依原Claude要求等#86先merge，再merge release進本票、push續審。同票CI仍2/5（首輪取消、第2輪排隊），新timer NOT_INSTALLED、正式未動。不宣稱自然更新、app採用或發布雙證；金額仍粗估、TWSE範圍，發布前另核第二來源與當日新聞。

請新回單 `answers/ANS-20261102-g6-weekly-tools-r2-app-check.md`，保留舊回單，不需重做舊設定。

| 新檔 | Drive ID | bytes | SHA256 |
|---|---|---:|---|
| weekly/2026-10-26/through-2026-10-30-sha256-d0917bf19b1251f547206999ad946c17daeb8c565cca43ed35a9094f43accddd.json | 1IOgCn9B0kjRNQecRE4fQ2O9yRjVQ8JHM | 87911 | d0917bf19b1251f547206999ad946c17daeb8c565cca43ed35a9094f43accddd |
| weekly/2026-10-26/through-2026-10-30-sha256-d0917bf19b1251f547206999ad946c17daeb8c565cca43ed35a9094f43accddd.json.meta.json | 11AIzFejDtexhrh24_q9Q1J6XN1V-MGXO | 3448 | 3199257b6d7006567dad2207d9f5601f8c8ee6b4b1f5f0e574bb095cdea45bdd |
| weekly/2026-10-26/through-2026-10-30-sha256-fc36a408242723563e1b5eeb13cdf39b48ea7459fa5ccb5aebc155407e995ec2.md | 1-659UAC4_LJs_pSjYuDNtVP6c5MDuD80 | 20516 | fc36a408242723563e1b5eeb13cdf39b48ea7459fa5ccb5aebc155407e995ec2 |
| weekly/2026-10-26/through-2026-10-30-sha256-fc36a408242723563e1b5eeb13cdf39b48ea7459fa5ccb5aebc155407e995ec2.md.meta.json | 1tIlOAvfQBnxS76Y2hP4C2MZAMIUZBXB7 | 3448 | 4d551bc69cf47f1711b7e6249d549097bb2fa016614cfd8402ea7cd93452e447 |
| tools/twse-fetch/twse-fetch-v1.1.1.py | 1Lc3vdoe0rzzJCjQBVmZ1CI_BEvbztCTK | 26891 | 5239717181d7aeffc12a8ab12fff586425e2ee5c3e836ff9c1198fb3f0e9ff91 |
| tools/twse-fetch/README-v1.1.1.md | 17EOrgug89FKyV31CywHeqQL3mIJm_5fP | 4869 | 1ff15ec40af76c4d5c08a3555be8c92660873e67da369815f5d0799d530fd8d1 |
