# 個股／族群完整研究：Claude App skills

兩個給 Claude App（claude.ai）用的 skill，產出韭菜之聲「個股完整研究」與「族群完整研究」報告：

- `jcv-stock-report`：單一公司或兩檔對照
- `jcv-sector-report`：產業、族群、類股、供應鏈（2–5 檔平權）

## 來源

- 研究方法：`jcv-self-media` 的 `research/PLAYBOOK.md` v1.10，改寫成 `common/references/research-method.md`
- 報告形狀：同 repo 的 `stock-reports/report-workflow-system.md`，改寫成 `common/references/report-rules.md`
- 版型：2026-07-20 日月光 3711、2026-08-10 高功率電感族群兩份成品的 CSS 合併成 `common/assets/report.css`
- `common/scripts/validate_ledger.py` 直接複製自 `research/scripts/research/validate_ledger.py`（只改檔頭用法說明）

## 結構

```
common/            兩個 skill 共用
  assets/          report.css、skeleton.html、fonts/（思源黑體／宋體子集＋Gloock，OFL）、img/（封面、logo）
  references/      研究方法、報告規則、設計系統、資料來源、文風範本
  scripts/         env_check、tw_data、dcf、charts、render、qa_report、validate_ledger
stock/SKILL.md     個股版入口
sector/SKILL.md    族群版入口
build_zips.py      組成 dist/jcv-stock-report.zip、dist/jcv-sector-report.zip
```

字型子集：Big5 常用字＋全部上市、上櫃、興櫃公司基本資料用到的字＋符號，共 6,911 字（`common/assets/fonts/charset.txt`）。要擴字時，用 fontTools `pyftsubset --text-file=charset.txt --flavor=woff2` 對 Google Fonts 的 Noto Sans TC／Noto Serif TC variable font 重新切。

## 更新流程

1. 改 `common/` 或 `*/SKILL.md`
2. `python3 build_zips.py`
3. 把兩個 zip 放到 Drive，附 sha256
4. 本人在 claude.ai → Customize → Skills 刪掉舊版、上傳新 zip（App 需開啟 Code execution and file creation；要直接抓台股資料需開網路存取）

`dist/` 不進版控。
