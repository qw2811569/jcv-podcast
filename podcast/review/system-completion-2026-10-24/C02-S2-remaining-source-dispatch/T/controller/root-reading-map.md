# T native 初票 Root 閱讀地圖

T task_e_6adce5b9aaf08323a321e1c96c68c243；READY＋唯一full已收，0apply／0重跑。

- root-review-production-hunks.diff：三owned production完整native hunks。
- root-review-test-hunks.diff：record-missed test完整native hunk；另兩tests無delta，exact seed pins在unchanged-tests-seed-pins.json。
- native-source-candidates/podcast/tools/：三production及一test的逐native blob驗證候選全文。
- native-full.diff與native-full.stdout：相同46359B原native stdout；native-full.json是唯一CLI argv/PID/UTC/ns/exit。
- native-inventory.json：4 blobs全exact，沒有新增author evidence。完整diff未交execution/TAP/normal/雙OS原件，不能由此斷言未跑，也不能採PASS；same-task public final另由native-detail-readback收，屬自述。
- post-full-preservation.json：Root84／K2HEAD8f2／main61be及2index、sealed prompt全保。

未改tests：

- podcast/tools/settle-research-mainline.test.mjs | 21510B | de3483c3e89c38230682c120f517d5f5f9b83475bd8e09c79cefbb96449d5515 | Git 0d5debd5cca200cd617a40b5a78659ac69b2e014
- podcast/tools/compute-verdicts.test.mjs | 47312B | 470666d65f9987c270bcddcaa8903643063c70e1d7a8a2bec8a58c1ccfb98579 | Git 575af0cb6321151e3c641c08324c4763361a3eb7
