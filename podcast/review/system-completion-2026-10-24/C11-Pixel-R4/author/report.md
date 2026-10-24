# C11-Pixel-R4 Cloud source author report

## Result and scope

- **READY for controller review, test-only.** The only source delta is the callback named `ordinary verify：unsupported palette 經 Pillow 不得取得新跨 method 權限` in `podcast/tools/check-card-source-alignment.test.mjs`.
- The callback now creates child-local `ffmpeg`/`ffprobe` exit-127 shims, retains the real inherited `python3`, probes real PIL availability in the same child environment, directly spawns the copied CLI with the fixture's episode/cwd/encoding/30-second timeout/`NODE_OPTIONS`, and asserts the observed method pair and its precise rejection reason.
- The prior receipt remains a known, truthful 2x2/16-byte RGBA oracle; its deliberately untrusted `supported_static=true` field remains present. Expected CLI status 1 and receipt byte identity remain strict.
- This host has no Pillow, so the exercised branch is `ffmpeg_rgba_pixels` → `file_bytes_fallback`. The test explicitly diagnosed that route and did not claim Pillow coverage: **PILLOW_NOT_EXERCISED**. The available-Pillow branch asserts `ffmpeg_rgba_pixels` → `rgba_pixels` and the supported-static cross-method rejection reason, but still requires controller execution on the stated Pillow-capable environment.
- No production, fixture helper, global environment, skip condition, scope helper, same-method positive, or other test callback changed. The complete source delta is retained in `test-only.diff` (3250 bytes; SHA-256 `9bcbaa813b1036b21cd90b4ed3e65475725910ffc7ad2b569a20a6b0b5b93e96`).

## Source integrity

| Path | Before bytes / SHA-256 | After bytes / SHA-256 |
|---|---|---|
| `podcast/tools/check-card-source-alignment.mjs` | 144400 / `948aad6999ce054693b480c067de8595ab685d265f45926205a8042136d807b1` | exact |
| `podcast/tools/check-card-source-alignment.test.mjs` | 149110 / `ae9fd0447d4d4b80642380fb772d6634320c316968e34e5d073e5b7e612f23a1` | 150858 / `337ce057376e9345b8b011daec15e9528789028b1676fc268ad02fee6a39892b` |
| `podcast/tools/lib/png-rgba-decoder.mjs` | 8073 / `6fdcce7cb7ab1a858fa4bcb9390428eb1132563159abcd55b5f5f8dc528b5eb0` | exact |
| `podcast/tools/lib/png-rgba-decoder.test.mjs` | 9177 / `5d443e859104be2072f0dfb864f1d13506a121f48ae155849c8f2efec198f294` | exact |

The byte audit found exactly one named callback and proved both the complete prefix before it and complete suffix after it byte-identical to `HEAD` (`raw/011-integrity.*`, exit 0). Thus all bytes outside this callback, including every other callback, are exact.

## Capability evidence

Every invocation has separate immutable `.command`, `.stdout`, `.stderr`, and `.exit` files under `raw/`.

| Evidence | Exit | Observation |
|---|---:|---|
| `001-node-version` | 0 | Node version retained verbatim in stdout. |
| `002-ffmpeg-version` | 127 | `ffmpeg` absent on the author host. |
| `003-ffprobe-version` | 127 | `ffprobe` absent on the author host. |
| `004-python3-version` | 0 | Real system `python3` exists. |
| `005-python3-pil` | 1 | Real import failed with `ModuleNotFoundError`; no fake Python/PIL and no install was used. |

## Test chronology (all raw failures retained)

1. `006-prechange-target-test`: original callback, exit 0. This was the already-described coincidental no-Pillow fallback green, not Pillow coverage.
2. `007-postchange-target-test`: exit 1. The production route was correct and visible, but my first route regex placed the reason before the method pair rather than matching the emitted line order. This author assertion failure is retained, not hidden.
3. `008-postchange-full-two-suite`: exit 1, 169 total / 168 pass / 1 fail / 0 skip for that same assertion error. It is likewise retained.
4. I narrowed only that callback's route regex to the actual emitted line order.
5. `009-corrected-target-test`: exit 0, 1/1 pass, 0 skip. TAP diagnostics record `Pillow capability: unavailable (exit 1)` and `Observed current route: file_bytes_fallback; prior route: ffmpeg_rgba_pixels`.
6. `010-corrected-full-two-suite`: exit 0, 169/169 pass, 0 fail, 0 skip on author Node 22.22.2.
7. `011-integrity`: exit 0, one callback plus exact prefix/suffix and the required three unchanged source pins.

No model, agent, CI, VM, external checkout, package installation, Notion operation, production CLI workload, or global fixture/environment modification was used. This report does not grant `SOURCE_PIXEL_DECODER_ACCEPTED`, native, staging, formal, or full-C11 acceptance.

