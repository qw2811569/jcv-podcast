# Pi初審封件閱讀地圖（尚未送Pi）

每票一次原初審尚未用，R1未用。Pi只讀內文，0工具/文件I-O/shell/tests/agent。每包A原義務→B18anchors與本票finding→C真raw/footer/未做證據→D全部native source/test hunks→E完整guard/caller→F有限結論。D有全部變更，不是README自述包；E避免重複已全文出現的guard。

| 票 | bytes | SHA256 | source/test delta paths | raw行範圍 |
|---|---:|---|---:|---|
| V | 97957 | 04ef04c0d71a68b184803358285cb178fb5e8ee99d8c816c9dd38bd536f9fcde | 5 | [(118, 155)] |
| S-A | 84906 | 270717001df62ba919ecc8545e17e12f41fafff648eef67087c5fc90dcb84f0f | 4 | [(370, 456)] |
| S-B | 83679 | 1e88fad4e7ed581086665d17fc918049b851f6334923a45724d544d17e39e4fa | 4 | [(1, 70), (502, 518)] |
| S-C | 88720 | c767aba920119695616c06c7e670fcc6a70f1d5618ff3f6b0b4be65193d3ac51 | 3 | [(1, 55), (399, 496), (2999, 3017)] |

C務必讀Node普通main/for-await與Bash heredoc實碼和兩新writer FAIL；原raw無Python SyntaxError，不替17 other assertions歸因。43rows/90groups/92/fullK2/CI/native/formal不由這四review代過；K2未接受不是免交normal理由。
