import sys
sys.dont_write_bytecode = True
import base64, hashlib, importlib.util, json, tempfile, unittest, zlib
from pathlib import Path
spec = importlib.util.spec_from_file_location('discover_drive', Path(__file__).with_name('discover-drive-deliveries.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
# F3: exact EP67 three originals, receipt 20261028T130300Z; synthetic metadata below.
FIXTURE = {'broadcast-script.md': {'id': '1c_0znqb_QA3Wt3kfZLzChQv_bmy8ulzd', 'sha256': '28cf7dfcd45df9344402661c59b9bb1789171d18157fc0e9560287c14de3e190', 'b64z': 'eJytW2tvW9eV/e5fcQeFgSlSUiT1ooLpFJkknQmmSdwmnQ4QFFNVZmMhsuSR5DwG+UDqxZdISjIlWSL1fph6y5IsUSRF/ZeU9/XJf2HW3vvcy0vZk2aAAq1D33vuOfvsx9pr73P8M+3DB13dmp7bMuaOzNLt61pCjy7ZsTJ+a8OB17XkvXv/9A8+n2adx42FJSOxb8XPtVAg1OULBnyhboxvVKYxzMhfmoXtv0bHgoG2UDs/zuOxvfnS3iw1arN6eeyv0Ri97KKX5She6pNJvb5nnkStraIeizujxhr1KaMyo59mzMkX1m7aWIgbxYPXtelGOaPfvsIAzef753v39O0X+vGlvnODV8bRhnWbhRBW7MZeO7JyxcZ12oqd0avErPH8RN/J6rk8vr13r1FOmbvHRrqoFwp4r2cWG5VVa/NAHzu3D57by1ljZYb2ejZnx7J4Ze8e2rGiuTxh7y1aR0l8Ys5f6tt71tV0ozKlTx5Zlxf69jLmFiXo9Wl98lDPlc2lmh3PWKUUPrH29+3okh5NG5cJI3aCrUCoRiWtn+ziraxrpybN47y+VjFWbmnrpYQ5f6AXS0a2xILriVMsiGlEfFb8NKS2SlEjV8ArqJVWWLjWZ2ZpzeOUkZjRc6dm/FbPnVjjN0Y2ScOcPTXKaXzSqG5p732kGUuXZjKObeoLxzTvwrF+NGO8imFVUZGerUIMfXIPa6hVeSU9WYARzEJZz2VIOa9mjNWiK6J3U8b8hVnfxpLWqytoj1Zh4aC0RvnILFwY2R07u4BXeqyItezoltgFz0mMhWMSj4Whhfgr2nNl16idweFgCDI4W8Eem4CGzduqXZ1l7RlJ7HSnUU3BdPAJPbevz+d4+5eww+vasp6JGUW45pH26fsPNHiXURyHB8CcJKg420JK1Iyd6NcXkEZ7//3faOIweiZuXizTWIhambdeneKHkd2wzmv4CO5kFOE8a/fuwYJ2YQofk7OkN435sn60aB4v0vDnJYjHXsnCVOhHozxuLa25GnVDzXVkbN0baORQrpNAPa1hRpPXV71BoNw2cWrm6nA3MYs1tgEV2QtpyN40ZnSJJtzeY43+7GekJdJ19KW+/vLePXecnlo3DlPGdBx7w+yYFMtYM4cIFj0zbldX9XjFXj8iY53kvaIgjrAZ7Fm/rmMYiZJd04unVjlnHO2Q++VOYFaZGUqGBzMwpLBtuA10CrnNnRKmhUuQt2yTRYyDcevsSn2VS6jIzaTcyIV7nM83KhV3g3o9AXMZEzkjuuJVtb69ACjEhmRNFnnPOt9iJNjD5hrlpLlUx6z6xAQ5qauS3L4z7ID2NzGhX+3quXOK0/MtfesZuWI5jZgzy8f6aQ4CKFBJzTduYYuMFZ0W2bAVWQ4LYTnRliynXx0TSm4vE7q06HUPNkHYAVtJKzB6YkZAhTfEH5GAAGm14PYLrEM7mHxhzkwBv8jQK5vWboxEQ8AX026004LzZVE9Ag/qkfCmSK4vYjxwEMtCfMQ/2cMjnYzXk6+MhVPgIOGsBzJIAYlZsuuLLes4ig/Fu0ng8ZxEpQCKHR0Xf7Jq43iFTdnxWX0yAWc3nq0bxahRvaXJD57r49cQFcq2qimaX4DBE0yUMlIpRANmMLJz5uEhJ6xpQXB7fUqv5ARICMfz1+JA2R3CU+i3mBaQNJbG7IVncGN2IIbm5ydW7MSoLABaSHn1rF50hnlgHUZwojeJCFSDRdPxCqVHJDQgZ2yrGcPlSWOJQ/d4XE/PY6OEfjw/JaOxV8bxgp7YM7MU/43aqR6tibJVvEA98zljYo1DbLcp7dkGIls/2nIhyYyvUUQTKkXxV/wANunJDK1SZjlJW0l8or51RhJWV3cwEh7UqDB+sQrJJhsA82PJ1frpSyN9666LzSLtOnkbsGnkZgipAJ57e0Y8jbCFa9KelD3SeiZhJDNQm+CYHcvbBSSuGMHgySUphj+Bz7nKa+qbSIu4V1Jfv3AfioeBkTi4Z5zkCPROM3r5HGkJYeSBVBejBdO9lpXnJO71irGft7Y2EFJAKugfMQThSGjOp4RyiVl3ToQmkjfZK/3S2DnCrkhdlPWmJPFJoBCUHI+TdmamzPxL8oFXE9bWisK1jRRgyJxfMq9OEHBkl321YWNzRX1yNgfeQHbkMZSraKM5WgsxBwoCXfBy9+4hvF3BySWPc0bmynwxK5HvigagpW1NZZTnZhZhEYUOtweUGXg+iq7JPUgE1DXrFFokYIldz5nZvDgx9zKADGvpBb6FmYBjQuIwZ/PteUVeCfzLW9mKCxDYEGWb6zQSPEPiKpaGGGqS9efADvJN5hHG0om5yXmZkVOol9eGyNEkOUYebcFz7clDx1WITLg0gtiC8IQ79EBfzAJCEgRY5qtd8yhvbCQww51R7NKUAM3iGhbyvoUXkrOIB22/sMdLeoK0LTkdUUUOny+RB+3mjPUaJmeaU74USCETLpwKHRQ+o1jP9jIhdGaDZjneNBKX1n4GNNge28Jge7EoWWQyYR0WJIUJJQLCV6N2hdbhTecOvLBOc5+SewJn5TnFYLZqVhaAItbVmlG6tibGkBY51VL0kYCgkCtkbljTujrBX/XqOrIUYV6B+Km4mR5bJhvVKkYxoy+BOxPegCHjNyehqsor+PwIYDJlHiWFuBkzSLKL1mWqcZOVh/gNmGzyv3IZBYbgj/ZxGDN/3KPJRijnHRYkQ5AX8eccFKQzCr7aK/lT9OdqnSZfTdvTE8QoTg6YX2aAHEiorFoKzsMNDyeVPVjVsiRS8AniAbWcmbxu1AsCdsblmT5F2Zvct5gkS4F0TR5pn2uSA+3omnl5BiWSk5VSwHDraha5GhtGXNHMoh0YHTQJuq7lFP7wYOwZI4kLnFK0SwrVr88BuJAQREs/XjYKF5RiWBGu8STOGQXi8txG6nk55qrYHr8x13bs2DMFaLsx4L/gSzMD8yfEz5hUS52DkGDxxhAJrDhJ2xgObRvPyBaSuzjFnSIdQFUUwm5OU4QqSikLJFQIVbYKoi/DXObGIJ1xnwsuMrd13iL/4y3TAdLKSpymvb7QT+PW7SyKEhaMsglynUwCnyeBQRSPtmi7WI4/BF5JIhOBmSBPtYCb1HcgnB48tK7OXWQW6ijUw5oWTS8LODskUN64hJc+Kp5SdVcsQeNAOJKUCTJl5dkU8qd8wnHQo5EjUPGSxR6RfI08mFPOBSuEp1fPkA2ORuJNxl36pUgeGN75vJjamJtp3OQkcRnnm/KtxAu5/25MwI3sz4BGn7QCGE14tmlmqgRgpznXKaBjj1Oo+j++r1+BeTA7Lp+Tj/BzEZwUj2JY+gIneXEKfWaarLS9LLweI8n+4NrKBagFAHjD7jEtmQtOscGZcPwa8opoUu2QSPwVgh6ak1c0lfOK9IR8NX5NdnaQw57eFMYrMtCTeI72qkoaxcQ8e5U57OgyQoy2iDyxVHaqWLuOrHekVytGNe/SPaZvSSo/l2ryHROBKCdBxUEU2cyXtFAw2KUxmU5bCxMungOQBQCgRPi5NbVuJuOKd4h7gLyhnD5EgXgAsBMxISDNx22jcEAjGlU6xrRCM93UBkcyaxVOX0vcPCoY8aSdS6i6Yuy8yVW5B4IE4W5B6Iy7F0EXUFFEt+R9dzZ4PDyT1mXIEevSn7MpQemxLXOsIikPbiguSXOczZGWyaYEx1YiJa8oISPV1yqc1deoyi2sS5Z11UZYqRpSrLndGHSM1NSoponsgOQlr43jlOiD1Fxdp1yEyuU6j78ae2vG9D75amxZ5pE5m2+Lh1bloHG9RgC2cyMSGos7eO6OEQoGOenD/KZ5tWxtHrizNW7y4CAckVErcShhIrAuhqI8sXlA9Rd3nlyfU752VTLXzoV5YHJqUMEdssuOhRWcCJeXCc21I6O4Zm0VmR5yNO3cUPl7fMlODB3Y68j9p1b8HLkJgrvARPk1Q34m5RpqPNQZuSJV8esXHPbj1sY0cdSTvAiq+M5uDFmFFAF1L5wah3Wi5MWMqu6LGfE00Dbgo7W3a+7dqsR7NmduVpAJCR5jyxS6nC0VKvJy+tWZefmsxWbZOdgM81DU8PwiGxlASsDYsqhbT1y6b8WZuPlED+WJG0cSKY6CFJTeVpGCuP1Q4UZJkzO6c8gEAjWum7NMsk9Ke8/2lQvPTMAIREmJsWWAjvTdYhFODc0LS3SyGFm3NZ1I1UK5xK0fRTUAbkK1eA4O4jqFa0rJNMRhnNxGhExyNpWCNIa7uFOohc3zqvavD35PNIq0AB9lJsYtQ5oGkUDKB6TwIm4OcNFckgS1cjkAIJH+LEaoBaQ+2oKb6i/SQGfrrMQpeE38R9rGlC2WxkCyKFqcBiyVJGMp1S0mefYl/bndXyOLBHwmjAVZ3ttQcjqjSenXCmqhvAM6SWdUerQtkMVgRYWY0/hlnQcD4q+c7WNScYl5EEeUp28PHLUrlUpQym4VSaXvANWiUvwQixEVze4wI4u5mqGcXsnDNaBt4UgtyChmB3TzePoQFmFHVOZllFQsGg7ocRDs2l54RsOCSBieHblMurQFSKIODRhIfMwtzSkAPI1tBVWeJ+D25M6MUKoAYmaCXXB3n5/EsnJowBRrAVUhUfVKRbHU+i6UCmeg8YBy5OSVl9bOrfBWd7MwN9UXHKJQs4iKJyRPLIf/ybpmfVs6N26HAIPdJpqXMboOo7wCiMy1uXU5SZEBFJLmQXFNr08iENxOmVBAAXdzkyvNszl3F9gvATefZjTrI5SB51twMOnJqLKAFajXo4AKeDtVSeM37iGAMBUPpnhn5Q5IhjgyUBmhWcmpfmAxrVoODlK5dEia7+b8EvvIKfPfLWszLQDk4XoErxeL5F6xZYZX+iG1qEpoVyf0Ctvm9Cs5ltJA7Uz6bFQzsG0EHV2N01QcrhQPjEuUQq7WKD2gWHXStXRvVBmcmEHWlaoYm5MVxenpw3KG0KS+6ACpWylQ5Rud9b50pTBOCtLwU8UCH3YhtamyCN8iHwG4ohTT1LJOTHHHvaAKCk81AWCUksEdj2GyM+rYuP0QwDYygPS0ilEwFUo9DpwTvkXH4TmqA7P9gj7x8CvtbTSP+mo3WSpeE+TY+KGaXkRsM05YU004TWvqdcdydWpFGOUyvO9Ow4A6DdwUI64wfkPtyOpz0hxy0WmWSpvaCnUNCaUKLgvg5johEziYPX9lXkxQsIJqVJ+DESDl2NkF4TBS4lIyAZC7nNDby8MSAAD4MLfYvBpC3JuFlHRppWB2kY/OQx2xvU4jbAZbr12pYg+wCPR0/IAonnjG7hixBxcXvIbh011748TcriiQ5b2C3xEYMQZZu2kRkIDpJG/HM5w1tqhIZ3B0aW+za+TAtNvusadPVMuDy39ZBZwBqNdsYwn4Ol1o2RFtl1MSLZSbsafm2OGOyDmWs6rllJUzOVUpyYlnvm5e7XEqV1WANK5QUaphrBWBaNVCmKEOD3nD+LVQTDArUg8Dr1Xbp62c8CHBOJPXxT0iZitrDkNSU3LbxTyaEiZopOb1yR3RtR2flTRI/UgufAXcONRT3q6zpC4JWal45FsBALe967ZrMYN9UTVeXYnPG5UZ9ok3uuAMj+Z63ty71GcywiCkvKX6rIbUdKsan9k5CSveHJeJLLZbjkttSUdCtSuX29LhIfNGSjX1KQCuStcOJVHnx2+Dd9U55qqEkuRCTXyFD1E8AAP1UwshQd7p5ZUO7OGtZEJ4M2aDk9F4EJeVTW9ngnstlPooYJ3sJzGVv9YT2wQ9UFXroYaUx3fONYziuJTmP54LaEFHRpqHnYWIhUCzwPpURmQHRbM2FPshowHlb3JOHxklZH3VBT0KvDptULinWF9cCNHltbWLBarvhXDdXCWm5oglHSMFodnkHTmIeKK8mBmXms45MKHIkLY0zclJUXI0MQJO0LTb2DJdbiCf3Cc4iGUBy9CpubPqHq1Mx/RoEurn/7oMTZGosys+pHRzufdkRTXwuA8DXkOnHXzyQAfD6xdyMKv4wzwkXCHPcS8TOIxCRYFDEah5zNdRjBRxUtUmSqYFGJoblw4ELMcnN5K7VDuBj1W8+7COUyIGJpFDLeJEsSzl0k3E8rK5H4PA5KsHz0Vs4stLE9btLLG81Lq5Se0uYJ+xn6ejdCqBYtJW0jNVFA1SHVMhBKya26YqoVqBOpnDlho3lDmbp/oLaSyEAMGELlIT6S4f4ls7GlWQSbIRJTMLJ6IrKb1gigKnZ1QE6xfqXGBjWh0w/O2jD/dmhDwXl5LfqrPE8Eto4tQI0utzmyxkGOaOpFbnGPbOGaw3ZN1DS75O0jzVFD8QL3e7y+Z1zaSbD2fOmMKboU+J8Q2EoKmaYOTMNr8k4kmyaL2qZO6sCI+Gm1MdAENAlhhXGAiieEXIu1yO8d5r8tSFeeRpntvn86m7W9KQIyriuVj12rlPJZepEHitbxPylm+Afa+ZpVvaLN9X0r5XQ/GDu0Vr+GGmo8ZkWvv+3vdYt+X/+Fqug2gdXb8I9HT5+XrYO50d/rDGdoHpC3KbArvFoI7XNWTCaa2TBhbk6obW3t3jD+G7HxJzIX9Hj/oSC/cP/nnoW+1PdI3NNzL0dLgvMuLrHRn6i48uqQUDoW7/44d/0h73Dn8VGfU96e37CpN8/ofPPtQ+/ui/Pvrkgw//E6t9/uDDb7VH/V8+GsD/R2Xe5h03/OXJ8NDX/SP9Q4O9A9Db170D/Q97R/FXzSgtab9+76PfYFIpr4RJke7qizCh1tc7ODTY30ff8c2xUlqv5ZBtrN0pY72ssXbUDQy+w3K+hboM5FILB/wdGjeFC3Ihg6BPXoXau/wBegfJ9JlphiLZ07/8+qNw6Pdv2YAM4+UIcaIv1T0W5/rKm3dXmhdB5PbI5JH7CvNB3V1ao7IN9iu3Bj8ZYn18+MCPF/Z6DJ83LdPlexgZ6P86Mhx56BvpG+5/Muof/Xb0T61yBrte36yGQppIWJiS2Y2FuH5EJbNR3CcCcbJrLxfkuqIozzmCl8NYuYlkTx5aibgc5MpfXUf5JhL5auA7SDE0HOnrHX4I0eUR3KDv6eOnA7Dr1xFtBHa7o8aApg7vb1ZFq/JX8n02KnWD4hURirOKRrcdQwBA6sRQZwtbABpq7/3hM00KaOIEV4CWutZ1n6bT2gNB2FsuDZqll/bKqoQcZ6EVb0sIy37xyad/GIx8M/LHf3w0Ovpk5N22tm+++cY/OPQNPfT3DT1uox9tXeFwZ1dH8OfevZCWpeska1k3Sev2lC5/7s/ZB3neOfZBG6DLoVwPcq+Jhf98uLd/sP/pY/inNHYWjume4Mysk00L3mt97oU+LfiLUDggb1UJIiEjKui+T1Mh58GEyVdISFrnLzrCnbRRY7FChfbJtEjk2XDv4Ohwf98jf9+j/kFY7nHEs3EHAHoC+CPo6wgFgoFWNXRrwfZ3JT64CdzsmMHZdtOqyV9YRYnK+uAqYzFn1rddybUOf6jnvsvyNOBTjz8Mc0Ls9z8eGox894bMMFLfY3rjH/2mbXBoNDLCfyJGRnv7B/y9I0++/dVg/8NfBkPhdijsrsSBdzuC5HQsAd2ve7Z81+m6tTt3Iwk1Ou9zo/NSC/V0+zsFSoP+YNd98fM7Sg7//5QchpKDgY63KTlM6mW3EjEd42sUECrxaqFgp789JHiXoLO1TeykK+zvuS/5AbN1tvUQKAbCChXxqAOPOnv80Ieg0hefR/oefQKxePW2nuYe/gLJB/si/lEM4PCA6nkM9hrobIs87vOF2sPtnDQCPT4Z3t874BuOPBkaHm37OSz8hQjxNyft5EnbWybt/LFJO37CpB08aXfLpB1vndSj+0CnhgqK0nTzjJuawE64k5/bhSUgkfbxpw8+c+xDfszG0bqC/lCX0rdUL+pFZ9gfUukpQYSKzNXp73R8ybWDzPaT7TD6tM/XFeru+HE7uLOLSD959v7RyH9j+uCPmLlVeS1587chzWGAy00n7ugO+bs1yZdKdcGOdn8gqJ4prQXJv5W+6BCvPkU3PJwzfqU1fWKfzl9WZ5pB0tzb016Qj+/+J0KhR/vqHR7t7xsAdvSEgj09naGO9gArp2WSFt3/nzMEu7vbaYbOEM/QBIK7+v2bSBAIhzqBBB2h0F0kCHT7Qj1InYGwL9TpIoI4ojBmR8me4tij5/Z2xoIEFcdwtg5/p0a1VbNtmWwaINTj7w61Du6WAcoaoZA/ELrvMe+bP4go8dG/9vUIS9W0lUeqd9q7Pdj/Tih8v7nIO528RKNcNY+m5IKpnliUy96UyY8X8faHaJ7CM1vivzZRnKPMe+tAYWJPhz8obrSM4kvrCPrDjvONX4MxO05W8J5Qab9FqPL5AliR90yqUd61NqYZ/E9nYYLWJPUkMvRkIOLE0a+e/LIrGOxpwfZgh8sjhPfSwY3HsLIjvlBASSXYrskVAkjfelOAuuErt1R3J+LagwcaFQJBTljuzQAtrNE1KMgK/eoziRZxnz4cbDriyOjQ8Hdt3e3t7W094WAo0NEjgXG1o89PoR4kXyNpwndy8mjEDQ1PaguGu4k/wKHbA6HW1Ib9fK8BPz3ZLRjU7lw0wFI/RJ/xZgrc4OZj87sdbUrQ7YEADZJDcfdEHGWbnIhjD1gYtDM1jzctKMtEs7mbt8FfKAR0/HNk+MuB3pERX9/A0OgjX1/fgG/kEXCv98uI78lwZGTk6XDE1z84Ghkc6f9LPwqpJ4j2iO9R/1f4PTj0deQxZmh7g0neuSTBilCXGKrr8AQS9zcf/DsVWj5eX6Ou4rP1O5cGqNJpvXxgrh3xoTb9s4A3Dvjxhjyaj/mhSo2V4x4Me2kmce/fIjA8B4VKmf8Gc6m7SgU6MpTDTmcqddip/sVTmOVQpwHw3DuHAG77n5H8jq+FfpqvhdjXOrrhaz09b6FR0gGnIOajCmoxrax6r6Kw6hX+YNNEPDTvObg6BH/vI885uNOhL/Cu7eWS9runf+4f1H4/MDrcq9RDe7KTk41KSROCE2zrbO5I6o3B77zZoP9hGzItskr7nZzCDhluC3X+HdJKpy8YRJ4WYyLHOLklmbGik15cInysT+OhaFDVwd7DAwmtNw4O3mbMvwNwNI0pZxksEHXLnIudy+FA4D8+eN+9yUmXoPxdn+M/7z/41GMNEsejycdvM0NXO8lCZvig/8t+Vi/1LWxGflekZlL25iEU752a03DMSTfQ2FxpVC9JNO7QWvv077qkJ9CpUQu0lkMYGquXNmBsP6+999nvgPsz9G+cSrfaF6GOdxEOwMQvQmGUMn/ERK3dBPPVjH5a9/p+kO+AgffiIc1GvVvqOhB/1SdL5kmcrpJc7VixG2MdOeLe/wJxMx6z'}, 'title-and-description.md': {'id': '1LEbsiX9hCz7lnw5SRgwG96hGmgIqYWkz', 'sha256': '00047dc84bb06f4ea2bdf5cf2d6b425ebb14e911f781bea801159f8bb958a251', 'b64z': 'eJxlVNtu4lYUfecrThXNU4oHzF2q+hLNW6Wmn1Cpo2qkKpXSfIC5BXM1SQgMYEIgCTgQCA0JMbYn/Evjc/ETv9B9bHKp+oLwPmevtdfae58t9Gk3GkNEazq9EpNz9Fai7SlRFLaarS0ZS00nqVNthfYDayvv821tIVLRWH3gZfh8n3aFaGz9TcXlhm2cPUtJrMxobsX6Y5yaM01i1og8JEn+ZG2VdnZ+Qrico/ctLM+wccruHnF9ahuH5O54bXVddJzijC/ofvSCz3NprktqC7oysVQGJpbq4fQSl01bl9jDI3ssAQfpVEm96bFQtUtbGfYwAzpS6bG5BVy4UeFcb8ikPqODKVHLTiqDVY1dD+j1CpCwvIAg1tM4KxPrDqgg+PPOLnKSFfxUYqMZ3IZ6kFtaK+OU+i8i3rvo8+FqCSrEUhFP+0RecI/ciNNQnesGm+Q5WfYaLpD6ElePaFvHShkQPQfh1Clk6bSGuwbprN7rfZZSPt9z2rSXHaLK7+3hThxX7W8KnqYBiXy9BZmeNxwvxSNMLrCBQs4tXjagcG1YX+CcYT8d8qT6DJhs8wJYIRXyqPIEmnG5x39PRp6GTTatmNSoc7tUjVoGL8A1jagSuEVPm9zb0YzLUi5Yv7hJI/IRKSWJmucH7gyBLnp+b+t52nxyZVw6kkT6HdtcQNG2KTmGW7GPqDee0TRlgHm2YbCh5JhnWD60jTGk2nqZDItErpLCKZvnsGmwyYxDup9sXGS5EetBoy9J/dHWByS/Iic1p685rRG31vOZNi2iTJ3uhCmqvSziQhuGhtY0cnoB3WSDOhvC9PLlwZdDiGBjyMY5n++H7/x+9MeXvQP/l9/3/tz/7P/r4Nf9A+T3/8hHhC9XduikNVgrR6qCPnKq40kD5p90r/jkQ4nQLSKPWG6OxIAY9QcDfjEGibYBk57nvW5frq12MPBRDLnhGgfr/w0KbOsI6ykYNX4Y5Yc6DFKeXag4mePa/AgXzslNAYWj3wcSUcFF2I6EhTgCC+EqAJNxGlYUhWIJQYTTf+RjUQgn3s5tvQAk0GYACa8tBTqHImLIg+fEMeRdwZd1bvj8gi2y9D6D4gEhjHAmA/VBL+xVD2g2R2IoKgS8M7dIZYazeadtogR6HXEkBiNCSOS3oCywJvIxwTED8Q0ohMIQiiSEcNC7xcv1XiYUDQpi1Iu2WfKWlVIoEhfE8BupS4VnZfSL6P5bznEnt7Zab8Vsh2IfXt86tC3G+dcGbDsifnANN+nkkGkynTaA30PmgLdtLF/Tyn8BQyEh8Q5RTAgx8R2mKAoB/u1a4m6JVySk4kl18+Yt73Ef4mFho7kF2wf9EEIbV5ycgsJBIf7OXdMgZo23Kgjtb4nBYBTZ5pWtF1k9A6vMF7/ehMlGu7uI9zkYcaWZBSCjNzcojshN71XdpjLeedAJfQoFgnzO3WeMNK68NniD4bYxERMim1TwGMyQwaoW1YrYUuj41n7qkEYf3gaYInK2gJcK4jDCfIVh97UVUUdO09Xyv2X7vPebu2r/AmKZD9I='}, 'candidate-review.md': {'id': '156riSlYyf72BSoxqfi77LIGHWwOsGz7a', 'sha256': '8cd288d973f95c035548acb05216a71f5e495cf6e698c991d39173ca996608b0', 'b64z': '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'}}
RAW = {n: zlib.decompress(base64.b64decode(v['b64z'])) for n,v in FIXTURE.items()}
FOLDER = 'application/vnd.google-apps.folder'
class FakeDrive:
    """Read-only external seam, deliberately paged at one item per page."""
    def __init__(self):
        self.meta = {}; self.blobs = {}; self.children = {}; self.reads = []; self.fail = set()
        self.add('ep-folder','ep67',m.OUTBOX_ID,FOLDER)
    def add(self, ident, title, parent, mime, raw=None):
        self.meta[ident] = dict(id=ident,title=title,parent_ids=[parent],mime_type=mime)
        self.children.setdefault(parent,[]).append(ident)
        if raw is not None: self.blobs[ident]=raw
    def revision(self, r, manifest=True, missing=()):
        folder='rev-'+str(r); self.add(folder,'r'+str(r),'ep-folder',FOLDER)
        ids={}
        for name,v in FIXTURE.items():
            ident=v['id']+'_'+str(r); ids[name]=ident
            if name not in missing: self.add(ident,name,folder,'text/markdown',RAW[name])
        if manifest:
            self.add('manifest-'+str(r),'delivery.json',folder,'application/json',json.dumps(dict(episode='ep67',r=r,files=ids,data_as_of='2026-10-28')).encode())
        return ids
    def metadata(self, ident): return dict(self.meta[ident])
    def raw(self, meta):
        ident=meta['id']; self.reads.append(ident)
        if ident in self.fail: raise OSError('injected external download interruption')
        return self.blobs[ident]
    def listing(self, ident, page_token=None):
        start=int(page_token or 0); ids=self.children.get(ident,[]); end=start+1
        return {'files':[dict(self.meta[i]) for i in ids[start:end]],'next_page_token':str(end) if end<len(ids) else None,'complete':end>=len(ids)}
class DiscoverTest(unittest.TestCase):
    def card_fixture(self, drive, revision=0):
        drive.add('cards', 'cards', 'ep-folder', FOLDER)
        drive.add('cards-r'+str(revision), 'r'+str(revision), 'cards', FOLDER)
        for ident, name, mime, raw in [('card-readme', 'README.md', 'text/markdown', b'Synthetic card inputs; no PNG required'),
                                      ('card-data', 'card-data.json', 'application/json', b'{"episode":"EP67"}')]:
            drive.add(ident, name, 'cards-r'+str(revision), mime, raw)

    def test_cards_independent_round_and_original_hash_receipts(self):
        d=FakeDrive(); d.revision(3); self.card_fixture(d, 12)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); result=m.discover('ep67',root/'out',root/'state',d)
            self.assertEqual(result['selected_revision'],3)
            card=result['cards']['revisions'][0]
            self.assertEqual(card['revision'],12); self.assertTrue(card['complete'])
            receipt=json.loads(Path(card['receipt']).read_bytes())
            self.assertEqual({row['name'] for row in receipt['listing']}, {'README.md', 'card-data.json'})
            self.assertEqual((receipt['episode'],receipt['revision']),('ep67',12))
            self.assertIs(receipt['json_valid'],True)
            self.assertEqual(Path(card['receipt']),root/'out/ep67/cards/r12/receipt.json')
            for row in receipt['files']:
                self.assertEqual(Path(row['path']).read_bytes(), d.blobs[row['driveId']])
                self.assertEqual(row['sha256'],hashlib.sha256(d.blobs[row['driveId']]).hexdigest())
            self.assertEqual({r['name'] for r in receipt['files']},{'README.md','card-data.json'})
            self.assertEqual(m.discover('ep67',root/'out',root/'state',d)['ready_receipts'],[])

    def test_cards_missing_wrong_parent_duplicate_native_and_failed_read_do_not_block_three_drafts(self):
        for fault in ('missing', 'wrong-parent', 'duplicate', 'native', 'failed-read', 'incomplete-list'):
            with self.subTest(fault=fault), tempfile.TemporaryDirectory() as tmp:
                d=FakeDrive(); d.revision(3); self.card_fixture(d)
                if fault=='missing': d.children['cards-r0'].remove('card-data')
                if fault=='wrong-parent': d.meta['card-data']['parent_ids']=['foreign']
                if fault=='duplicate': d.add('duplicate','card-data.json','cards-r0','application/json',b'{}')
                if fault=='native': d.meta['card-data']['mime_type']='application/vnd.google-apps.document'
                if fault=='failed-read': d.fail.add('card-data')
                if fault=='incomplete-list':
                    original=d.listing
                    def listing(ident,page_token=None):
                        value=original(ident,page_token)
                        if ident=='cards': value['incomplete']=True
                        return value
                    d.listing=listing
                root=Path(tmp); result=m.discover('ep67',root/'out',root/'state',d)
                self.assertEqual(result['selected_revision'],3); self.assertTrue(result['ready_receipts'])
                if fault=='incomplete-list':
                    self.assertEqual(result['cards']['revisions'],[])
                    self.assertIn('INCOMPLETE_LISTING',result['cards']['warnings'][0])
                else: self.assertIs(result['cards']['revisions'][0]['complete'],False)
                self.assertFalse(any('CARD_' in warning for warning in result['warnings']))

    def test_changed_card_bytes_and_ids_never_replace_originals_even_after_retry(self):
        for change in ('bytes', 'id'):
            with self.subTest(change=change), tempfile.TemporaryDirectory() as tmp:
                d=FakeDrive(); d.revision(3); self.card_fixture(d)
                root=Path(tmp); result=m.discover('ep67',root/'out',root/'state',d)
                card_path=Path(result['cards']['revisions'][0]['receipt'])
                original=(card_path.parent/'card-data.json').read_bytes()
                if change=='bytes':
                    d.blobs['card-data']=b'{"changed":true}'
                    d.meta['card-data']['modified_time']='2026-11-02T00:00:00Z'
                else:
                    d.children['cards-r0'].remove('card-data')
                    d.add('new-id','card-data.json','cards-r0','application/json',original)
                for _ in range(2):
                    result=m.discover('ep67',root/'out',root/'state',d)
                    self.assertFalse(result['cards']['revisions'][0]['complete'])
                    self.assertEqual((card_path.parent/'card-data.json').read_bytes(),original)
                    self.assertEqual(result['selected_revision'],3)
                if change=='bytes': self.assertTrue(list(card_path.parent.glob('card-data-conflict-*.json')))

    def test_three_draft_state_survives_card_io_interruption_without_reemitting(self):
        d=FakeDrive(); d.revision(3); self.card_fixture(d)
        original=d.listing
        def interrupted(ident,page_token=None):
            if ident=='cards-r0': raise KeyboardInterrupt('synthetic card I/O kill')
            return original(ident,page_token)
        d.listing=interrupted
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            with self.assertRaises(KeyboardInterrupt):m.discover('ep67',root/'out',root/'state',d)
            saved=json.loads((root/'state/ep67.json').read_bytes())
            self.assertEqual(saved['selected_revision'],3)
            self.assertEqual(len(saved['emitted_signatures']),1)
            self.assertTrue(saved['ready_receipts'])
            d.listing=original
            replay=m.discover('ep67',root/'out',root/'state',d)
            self.assertEqual(replay['ready_receipts'],[])
            self.assertEqual(replay['selected_revision'],3)
            self.assertTrue(replay['cards']['revisions'][0]['complete'])

    def test_card_replay_uses_local_sha_and_same_metadata_without_raw_downloads(self):
        d=FakeDrive(); self.card_fixture(d)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            first=m.discover_cards('ep67','ep-folder',root,d)
            d.reads.clear()
            second=m.discover_cards('ep67','ep-folder',root,d)
            self.assertEqual(d.reads,[])
            self.assertTrue(second['revisions'][0]['complete'])
            self.assertEqual(first['revisions'][0]['receipt'],second['revisions'][0]['receipt'])

    def test_prior_card_receipt_never_recreates_missing_original(self):
        d=FakeDrive(); self.card_fixture(d)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); first=m.discover_cards('ep67','ep-folder',root,d)
            original=Path(first['revisions'][0]['receipt']).parent/'card-data.json'
            raw=original.read_bytes(); original.unlink()
            for _ in range(2):
                result=m.discover_cards('ep67','ep-folder',root,d)
                self.assertFalse(original.exists())
                self.assertIs(result['revisions'][0]['complete'],False)
                self.assertIn('CARD_IMMUTABLE_ORIGINAL_CHANGED_OR_MISSING',' '.join(result['revisions'][0]['warnings']))
                conflicts=list(original.parent.glob('card-data-conflict-*.json'))
                self.assertEqual(len(conflicts),1); self.assertEqual(conflicts[0].read_bytes(),raw)

    def test_invalid_card_json_retains_original_but_is_not_complete(self):
        d=FakeDrive(); self.card_fixture(d); d.blobs['card-data']=b'not JSON'
        with tempfile.TemporaryDirectory() as tmp:
            result=m.discover_cards('ep67','ep-folder',Path(tmp),d)
            row=result['revisions'][0]; receipt=json.loads(Path(row['receipt']).read_bytes())
            self.assertIs(row['complete'],False); self.assertIs(receipt['json_valid'],False)
            self.assertIn('CARD_DATA_JSON_INVALID',receipt['warnings'])
            self.assertEqual((Path(row['receipt']).parent/'card-data.json').read_bytes(),b'not JSON')
            d.reads.clear();m.discover_cards('ep67','ep-folder',Path(tmp),d);self.assertEqual(d.reads,[])

    def test_nonfinite_json_constants_are_not_valid_json(self):
        d=FakeDrive(); self.card_fixture(d); d.blobs['card-data']=b'{"value": NaN}'
        with tempfile.TemporaryDirectory() as tmp:
            result=m.discover_cards('ep67','ep-folder',Path(tmp),d)
            receipt=json.loads(Path(result['revisions'][0]['receipt']).read_bytes())
            self.assertIs(receipt['json_valid'],False); self.assertIs(receipt['complete'],False)

    def test_card_folder_errors_preserve_card_reason_strings(self):
        d=FakeDrive(); d.revision(3); self.card_fixture(d)
        d.meta['cards']['parent_ids']=['foreign']
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);result=m.discover('ep67',root/'out',root/'state',d)
            self.assertEqual(result['selected_revision'],3)
            self.assertIn('CARD_FOLDER_AMBIGUOUS_OR_WRONG_PARENT',result['cards']['warnings'][0])

    def test_partial_card_read_resumes_without_requiring_png(self):
        d=FakeDrive(); self.card_fixture(d); d.fail.add('card-data')
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); first=m.discover('ep67',root/'out',root/'state',d)
            self.assertFalse(first['cards']['revisions'][0]['complete'])
            d.fail.clear()
            second=m.discover('ep67',root/'out',root/'state',d)
            self.assertTrue(second['cards']['revisions'][0]['complete'])
            self.assertIsNone(second['selected_revision'])

    def test_card_output_symlink_is_rejected_without_following_it_or_blocking_drafts(self):
        d=FakeDrive(); d.revision(3); self.card_fixture(d)
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); card_root=root/'out/ep67/cards/r0'; card_root.mkdir(parents=True)
            foreign=root/'foreign.json'; foreign.write_bytes(b'protected')
            (card_root/'card-data.json').symlink_to(foreign)
            result=m.discover('ep67',root/'out',root/'state',d)
            self.assertEqual(result['selected_revision'],3)
            self.assertFalse(result['cards']['revisions'][0]['complete'])
            self.assertEqual(foreign.read_bytes(),b'protected')

    def test_card_data_and_readme_without_png_do_not_fail_complete_draft_receiving(self):
        d=FakeDrive(); d.revision(3)
        d.add('cards','cards','ep-folder',FOLDER)
        d.add('cards-r0','r0','cards',FOLDER)
        d.add('card-data','card-data.json','cards-r0','application/json',b'{"episode":"EP67","cards":[]}')
        d.add('cards-readme','README.md','cards-r0','text/markdown',b'PNG delivered in app conversation')
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); result=m.discover('ep67',root/'out',root/'state',d)
            self.assertEqual(result['selected_revision'],3)
            self.assertTrue(result['revisions'][0]['complete'])
            self.assertFalse(any('PNG' in warning or 'cards' in warning for warning in result['warnings']))
            self.assertEqual(result['notionWrites'],0)

    def test_paged_fixed_outbox_receives_real_originals_by_ids(self):
        d=FakeDrive(); d.revision(0)
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); result=m.discover('ep67',root/'out',root/'state',d)
            self.assertEqual(result['selected_revision'],0)
            self.assertEqual(result['latest_seen_revision'],0)
            receipt=json.loads(Path(result['ready_receipts'][0]).read_text())
            self.assertTrue(receipt['complete']); self.assertEqual(receipt['revision'],0)
            self.assertEqual(receipt['data_as_of'],'2026-10-28')
            for row in receipt['files']:
                self.assertEqual(Path(row['path']).read_bytes(),RAW[row['name']])
                self.assertEqual(row['sha256'],FIXTURE[row['name']]['sha256'])
            self.assertEqual(result['notionWrites'],0)
    def test_newest_complete_is_selected_with_newer_partial_reported(self):
        d=FakeDrive(); d.revision(2); ids=d.revision(10)
        d.fail.add(ids['candidate-review.md'])
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); result=m.discover('ep67',root/'out',root/'state',d)
            self.assertEqual(result['selected_revision'],2)
            self.assertEqual(result['latest_complete_revision'],2)
            self.assertEqual(result['latest_seen_revision'],10)
            self.assertFalse(result['selected_is_latest_seen'])
            newer=next(r for r in result['revisions'] if r['revision']==10)
            self.assertFalse(newer['complete'])
            self.assertEqual(newer['missing'],['candidate-review.md'])
            self.assertIn('NEWER_INCOMPLETE',result['selection_reason'])
            partial=json.loads(Path(newer['receipt']).read_text())
            self.assertEqual(len(partial['files']),2)
            self.assertEqual({Path(row['path']).read_bytes() for row in partial['files']},
                             {RAW['broadcast-script.md'],RAW['title-and-description.md']})
    def test_restart_resumes_only_missing_original_and_replay_emits_nothing(self):
        d=FakeDrive(); ids=d.revision(0); d.fail.add(ids['candidate-review.md'])
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); first=m.discover('ep67',root/'out',root/'state',d)
            self.assertEqual(first['ready_receipts'],[])
            first_path=first['revisions'][0]['receipt']
            d.fail.clear(); d.reads.clear()
            second=m.discover('ep67',root/'out',root/'state',d)
            self.assertEqual(second['ready_receipts'],[first_path])
            self.assertNotIn(ids['broadcast-script.md'],d.reads)
            self.assertNotIn(ids['title-and-description.md'],d.reads)
            self.assertIn(ids['candidate-review.md'],d.reads)
            third=m.discover('ep67',root/'out',root/'state',d)
            self.assertEqual(third['ready_receipts'],[])
            self.assertEqual(third['selected_revision'],0)
            self.assertEqual(third['revisions'][0]['receipt'],first_path)
    def test_invalid_or_uncommitted_declaration_blocks_drafts_and_selection(self):
        cases=['no-manifest','wrong-episode','wrong-revision','wrong-parent','missing-id','duplicate-manifest','duplicate-revision','extra-field','native-doc','duplicate-episode']
        for fault in cases:
            with self.subTest(fault=fault), tempfile.TemporaryDirectory() as temp:
                d=FakeDrive(); ids=d.revision(0,manifest=fault!='no-manifest')
                if fault=='wrong-parent': d.meta[ids['broadcast-script.md']]['parent_ids']=['foreign-r']
                if fault=='native-doc': d.meta[ids['broadcast-script.md']]['mime_type']='application/vnd.google-apps.document'
                if fault in ('wrong-episode','wrong-revision','missing-id','extra-field'):
                    declaration=json.loads(d.blobs['manifest-0'])
                    if fault=='wrong-episode': declaration['episode']='ep68'
                    if fault=='wrong-revision': declaration['r']=1
                    if fault=='missing-id': del declaration['files']['candidate-review.md']
                    if fault=='extra-field': declaration['PASS']=True
                    d.blobs['manifest-0']=json.dumps(declaration).encode()
                if fault=='duplicate-manifest': d.add('other-manifest','delivery.json','rev-0','application/json',d.blobs['manifest-0'])
                if fault=='duplicate-revision': d.add('other-r','r0','ep-folder',FOLDER)
                if fault=='duplicate-episode': d.add('other-ep','ep67',m.OUTBOX_ID,FOLDER)
                root=Path(temp); result=m.discover('ep67',root/'out',root/'state',d)
                self.assertIsNone(result['selected_revision'])
                self.assertEqual(result['ready_receipts'],[])
                self.assertTrue(result['warnings'])
                if fault not in ('duplicate-episode','duplicate-revision'):
                    received=json.loads(Path(result['revisions'][0]['receipt']).read_text())
                    self.assertFalse(received['complete'])
                    if fault in ('wrong-parent','native-doc'):
                        self.assertGreaterEqual(len(received['files']),2)
                    else:
                        self.assertEqual(received['files'],[])
                        self.assertFalse(set(ids.values()) & set(d.reads))
                    if fault!='no-manifest':
                        self.assertEqual((Path(result['revisions'][0]['receipt']).parent/'delivery.json').read_bytes(),d.blobs['manifest-0'])
    def test_invalid_declaration_never_downloads_or_saves_draft_bytes(self):
        for fault in ('episode', 'revision', 'missing-role', 'extra-field', 'files-list', 'bad-json', 'duplicate-id'):
            with self.subTest(fault=fault), tempfile.TemporaryDirectory() as temp:
                d = FakeDrive(); ids = d.revision(0)
                declaration = json.loads(d.blobs['manifest-0'])
                if fault == 'episode': declaration['episode'] = 'ep68'
                if fault == 'revision': declaration['r'] = 1
                if fault == 'missing-role': del declaration['files']['candidate-review.md']
                if fault == 'extra-field': declaration['extra'] = True
                if fault == 'files-list': declaration['files'] = list(ids.values())
                if fault == 'duplicate-id': declaration['files']['candidate-review.md'] = ids['broadcast-script.md']
                d.blobs['manifest-0'] = b'{' if fault == 'bad-json' else json.dumps(declaration).encode()
                root = Path(temp); result = m.discover('ep67', root/'out', root/'state', d)
                self.assertIsNone(result['selected_revision'])
                self.assertFalse(set(ids.values()) & set(d.reads), d.reads)
                receipt = json.loads(Path(result['revisions'][0]['receipt']).read_bytes())
                self.assertEqual(receipt['files'], [])
                self.assertFalse(receipt['declaration_valid'])
                self.assertFalse(any((root/'out/ep67/r0'/name).exists() for name in m.receiver.NAMES))

    def test_saturated_terminal_page_blocks_even_with_complete_true(self):
        for limit in (2, 100):
            for complete in (None, True):
                class FullDrive:
                    page_limit = limit
                    def listing(self, ident, page_token=None):
                        page = {'files': [{}] * limit, 'next_page_token': None}
                        if complete is not None: page['complete'] = complete
                        return page
                with self.subTest(limit=limit, complete=complete), self.assertRaisesRegex(ValueError, 'LIST_LIMIT_REACHED'):
                    m.all_items(FullDrive(), 'folder')

    def test_terminal_page_rejects_present_invalid_complete(self):
        for complete in (None, False, 1, 'true'):
            class UnknownDrive:
                def listing(self, ident, page_token=None):
                    page = {'files': [], 'next_page_token': None}
                    page['complete'] = complete
                    return page
            with self.subTest(complete=complete), self.assertRaisesRegex(ValueError, 'INCOMPLETE_LISTING'):
                m.all_items(UnknownDrive(), 'folder')

    def test_revision_listing_provenance_belongs_to_all_items_call(self):
        class ChangingDrive(FakeDrive):
            calls = 0
            def listing(self, ident, page_token=None):
                rows = [dict(self.meta[i]) for i in self.children.get(ident, [])]
                if ident == 'rev-0':
                    self.calls += 1
                    return {'files': rows} if self.calls == 1 else {'files': rows, 'complete': True}
                return {'files': rows}
        drive = ChangingDrive(); drive.revision(0)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); result = m.discover('ep67', root/'out', root/'state', drive)
            receipt = json.loads(Path(result['ready_receipts'][0]).read_text())
            self.assertTrue(receipt['complete'])
            self.assertEqual(drive.calls, 2)
            self.assertEqual(receipt['revision_listing']['completeness'], 'below_top_k_no_flags')

    def test_99_unflagged_rows_missing_declared_id_cannot_be_selected(self):
        class IncompleteDrive(FakeDrive):
            def listing(self, ident, page_token=None):
                rows = [dict(self.meta[i]) for i in self.children.get(ident, [])]
                if ident == 'rev-0':
                    rows = [row for row in rows if row['id'] != missing_id]
                    rows += [{'id': 'other-'+str(i), 'title': 'other.md'} for i in range(99-len(rows))]
                    assert len(rows) == 99
                return {'files': rows}
        drive = IncompleteDrive(); ids = drive.revision(0); missing_id = ids['broadcast-script.md']
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp); result = m.discover('ep67', root/'out', root/'state', drive)
            self.assertIsNone(result['selected_revision'])
            receipt = json.loads((root/'out/ep67/r0/receipt.json').read_text())
            self.assertEqual(len(receipt['files']), 3)  # Metadata/raw succeed; listing itself still blocks selection.
            self.assertEqual(len(receipt['revision_listing']['files']), 99)
            self.assertFalse(receipt['complete'])
            self.assertIn('DECLARED_IDS_MISSING_FROM_LISTING', receipt['warnings'])

    def test_files_only_terminal_page_and_shared_flags(self):
        class Drive:
            page = {'files': [{'id': 'one'}]}
            def listing(self, ident, page_token=None): return self.page
        drive = Drive()
        self.assertEqual(m.all_items(drive, 'folder'), {'files': [{'id': 'one'}], 'completeness': 'below_top_k_no_flags'})
        for flag in m.receiver.native.FLAGS:
            if flag == 'next_page_token': continue  # Generic pagination is still supported.
            drive.page = {'files': [], flag: True}
            with self.subTest(flag=flag), self.assertRaisesRegex(ValueError, 'INCOMPLETE_LISTING'):
                m.all_items(drive, 'folder')
        drive.page = {'files': [None]}
        with self.assertRaisesRegex(ValueError, 'INVALID_LIST_PAGE'):
            m.all_items(drive, 'folder')

    # Characterization of safeguards already present, not new RED claims.
    def test_process_interruption_keeps_saved_files_and_continues(self):
        class InterruptedDrive(FakeDrive):
            interrupted=False
            def raw(self,meta):
                if meta['title']=='candidate-review.md' and not self.interrupted:
                    self.interrupted=True
                    raise KeyboardInterrupt('injected process interruption')
                return super().raw(meta)
        d=InterruptedDrive(); ids=d.revision(0)
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            with self.assertRaises(KeyboardInterrupt): m.discover('ep67',root/'out',root/'state',d)
            saved=root/'out/ep67/r0/receipt.json'
            self.assertEqual(len(json.loads(saved.read_text())['files']),2)
            d.reads.clear()
            result=m.discover('ep67',root/'out',root/'state',d)
            self.assertEqual(result['ready_receipts'],[str(saved)])
            self.assertNotIn(ids['broadcast-script.md'],d.reads)
            self.assertNotIn(ids['title-and-description.md'],d.reads)

    def test_changed_sealed_manifest_keeps_original_and_conflict(self):
        d=FakeDrive(); d.revision(0)
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); m.discover('ep67',root/'out',root/'state',d)
            original=d.blobs['manifest-0']; value=json.loads(original); value['data_as_of']='2026-10-29'
            changed=json.dumps(value).encode(); d.blobs['manifest-0']=changed
            result=m.discover('ep67',root/'out',root/'state',d)
            self.assertIsNone(result['selected_revision'])
            self.assertEqual((root/'out/ep67/r0/delivery.json').read_bytes(),original)
            conflicts=list((root/'out/ep67/r0').glob('delivery-conflict-*.json'))
            self.assertEqual(len(conflicts),1); self.assertEqual(conflicts[0].read_bytes(),changed)

    def test_listing_stops_after_bounded_unique_pages(self):
        class EndlessDrive:
            count = 0
            def listing(self, ident, page_token=None):
                self.count += 1
                if self.count > 100: raise AssertionError('unbounded page 101 was requested')
                return {'files': [], 'next_page_token': str(self.count)}
        drive = EndlessDrive()
        with self.assertRaisesRegex(ValueError, 'LIST_PAGE_LIMIT_REACHED'):
            m.all_items(drive, 'folder')
        self.assertEqual(drive.count, 100)

    def test_partial_page_with_continuation_is_not_treated_as_valid_page(self):
        class PartialDrive:
            def listing(self, ident, page_token=None):
                if page_token: return {'files': [], 'next_page_token': None}
                return {'files': [], 'next_page_token': 'next', 'incomplete': True}
        with self.assertRaisesRegex(ValueError, 'INCOMPLETE_LISTING'):
            m.all_items(PartialDrive(), 'folder')

    def test_invalid_or_repeated_cursor_never_terminates_as_complete(self):
        for cursor in (0, '', False, 'repeated'):
            class CursorDrive:
                def listing(self, ident, page_token=None):
                    return {'files': [], 'next_page_token': cursor}
            with self.subTest(cursor=cursor), self.assertRaisesRegex(ValueError, 'INVALID_OR_REPEATED_PAGE_TOKEN'):
                m.all_items(CursorDrive(), 'folder')

    def test_partial_pagination_and_unsafe_roots_stop_without_selection(self):
        class PartialDrive(FakeDrive):
            def listing(self,ident,page_token=None): return {'files':[],'has_more':True}
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            with self.assertRaisesRegex(ValueError,'INCOMPLETE_LISTING'):
                m.discover('ep67',root/'out',root/'state',PartialDrive())
            (root/'alias').symlink_to(root/'out')
            with self.assertRaises(ValueError): m.discover('ep67',root/'alias',root/'state',FakeDrive())
            with self.assertRaises(ValueError): m.discover('../ep67',root/'out',root/'state',FakeDrive())
if __name__=='__main__': unittest.main()
