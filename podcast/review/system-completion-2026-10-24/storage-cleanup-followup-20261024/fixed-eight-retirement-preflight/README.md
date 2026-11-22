# 最後固定八樹：唯讀退場提案（未 archive／delete）

**前七棵可提請 root 授權小型 unique 保存後再 fresh no-force 退場；第八棵 web-resume BLOCK 保留。** 這不是現在可直接 remove 的 clean 清單：前七仍有 untracked/ignored，必先保全再受控移出原 unique leaf，不能用 force 或 git clean。

| 固定候選 | allocated bytes | unique leaf | 須私下保全 payload bytes |
| --- | ---: | ---: | ---: |
| p3-event-runtime-r2-20261024 | 933,359,616 | 1 | 3,754 |
| p3-event-runtime-r4-20261024 | 936,898,560 | 2 | 15,498 |
| p3-c14-ci-r2-20261024 | 933,666,816 | 3 | 31,229 |
| p3-c14-ci-closure-r3-20261024 | 933,896,192 | 2 | 5,380 |
| p3-c14-row-retention-r4-20261024 | 936,521,728 | 2 | 3,453 |
| p3-c14-session-alignment-r5-20261024 | 937,926,656 | 2 | 3,453 |
| p3-calendar-fresh-s1-20261024 | 934,465,536 | 4 | 28,146 |

前七共 **6,546,735,104 B、90,057 inodes**；82,278 tracked leaves 的實際工作bytes/mode逐檔等於HEAD Git blob ID，另核共用Git全部9,826個required blob可讀且size吻合。不是只信mtime/status。每樹Git HEAD/branch/commonGit與exact restore argv在`<tree>.json`；七份`*-verification.json`保aggregate/census/異常smalllist，不存全leaf dump。branch不刪，舊REJECT/seed的source與raw可用原HEAD＋path重建，不冒當版accepted source。

16 unique leaves總共僅90,913 B：這七樹共有7個error.log、5個ignored pyc與4條node_modules生成link；regular共90,729 B、link文字184 B。每一個精確path/type/bytes/SHA/inode/mode/uid/gid/time均已列在各tree JSON與`archive-plan.json`，無body內容。最大單樹31,229 B。沒有config/credential檔，仍按private等級保護log原件。node_modules四link都指canonical main；只保存自身文字/metadata，不複製／更動target。

## Root 待授權的具體流程

1. 只批准`archive-plan.json`的七棵與exact16 leaf；第八棵排除。先fresh HEAD/branch/unique set、SHA/inode/time、活PID與alias；任一差異停件。
2. 使用同host/P3 `rootR2/.tmp/storage-unique-preserved-20261024/<tree>/`；private parent/subdir0700，regular raw/link-text/manifest0600，exclusive create＋不follow symlink；保留原inode/mode/time於private manifest。23個預定private payload/manifest paths已真`git check-ignore`全命中`.gitignore:21:/.tmp/`，不stage/upload、不跨端搬憑證。
3. regular原bytes複製到private raw後fsync/readback SHA與length；link只把原target文字保存為private regular payload。各樹實際保存總bytes必≤1MB。original仍不動直到整樹保存完整且逐項驗證。
4. 再核original inode/SHA/time與無新leaf，只對**已完整保全的exact leaf** unlink原檔或link本身；無遞迴、無git clean、無force、無source變更。這一步未獲本輪執行授權，現在沒有做。
5. fresh tracked/untracked/ignored全0、PID/alias無活依賴，才由root用所列`git worktree remove <path>`（無`--force`）；保branch/exactcommit/common objects。再核root accepted pins與canonical node_modules target未變。若中途gate失敗，保WT/private copy，按逐項restore argv僅復原不存在或相同bytes的原路徑，不覆蓋他人新工作。

`archive-plan.json`含每leaf保全路徑、expected inode/SHA/time、regular copy/link restore argv、worktree exactHEAD復原argv及root no-force argv；所有mutation僅提案，尚未執行。私有保存不把symlink當目錄follow，亦不反向複製大target。

## 真依賴／root保存讀回

privileged只讀/proc快照381 PID，無permission gap、無target cwd/fd/maps/argv/env或live argv input匹配；只記pid/字段/分類/env鍵，不存raw值。174個kernel/非適用exe/environ及短暫消失欄位按原OSError記為vanished，不假稱它們都是可讀user程序。alias掃1270條，對exact八prefix/physical target無inbound；runtime/launcher/config含fixture code掃83,395檔，無hardcoded匹配、0error/0oversize。其他checkout僅作本八棵依賴檢索，不作新增退休候選。

root current C04 scope10 pins／C14十二pins／S1三pins全exact；C14已保存191份author/review original再逐SHA全過。C04 Pi86 manifest、S1 Pi16 written原件的既有fresh封包locator及hash在`root-locators.json`。部分舊REJECT/seed review文件不在root同path或progress已有新版，**不聲稱它們都已root exact copy**；實際working bytes與Git blob/物件可讀全驗，保原branch/HEAD/path即能重建。歷史review文字只是locator，不冒live consumer。

## 第八棵 BLOCK

`p3-web-resume-r2-20261024`有tracked變更`podcast/tools/run-podcast-author-job.mjs`與`.test.mjs`，另107個untracked/ignored，含四個新增source/test、C08 raw與source-only.diff；regular共1,594,339 B，超本批每樹1MB cap。即使部分已root exact copy，也不取消本批明示tracked變動BLOCK。完整metadata在該tree JSON及`blocked-web-readback.json`，沒有archive/移出/改source/清raw。原H/E/root/main/K2/K3/未錄EP66均未作退休操作。
