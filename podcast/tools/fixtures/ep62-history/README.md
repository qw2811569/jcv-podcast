# EP62 historical replay fixture

Offline test input only. The inventory preserves exact pre-R066 bytes from the
retained originals listed in `source-pins.json`; source paths are documentary. Registered history is the
retained real R066/R067/R068 chain, not newly generated reviewer signatures.
Tests never consult the external source checkout, network, Git history, or live
episode directories. Synthetic protocol data created by the existing tests stays
in their private temporary directories.

The 121 pre-R066 paths include EP62 scan/selection/forecast, the R064 retained copy chain,
its protected history, experiment authority and the pre-R065 provenance module
from commit `874fa11784214e2ec4779f7eac9a8825da0105fd`. The main compressed byte stream stores 97 unique sequences for the base and
198 read-traced registered-copy paths; exact matches reuse the existing immutable
EP64 historical test fixture. A separate lazy archive holds 36 additional early
cohort inputs required by the warning-report regression, including full scans.
The two gzip streams total 9,568,309 bytes, preserve exact originals, and use
length-framed binary concatenation to avoid redundant base64 capture overhead. No raw-response
cache tree, full episode tree or deployment manifest is added.

The loader anchors the manifest SHA in code, verifies package and every file's
SHA/length, and rejects symlinks or corruption before materializing a private
root. The scanner-history test rewrites only the baseline module's import to the
current hybrid helper, as before; the packaged original remains exact.

Explicit offline recapture (operator only):

```sh
node podcast/tools/fixtures/ep62-history/capture.mjs /absolute/read-only/podcast
```

A recapture changes the inventory and requires review of the loader's manifest
anchor and original scan/baseline pins. It is never a test setup fallback.
Fixture replay is local test evidence, not native, staging or production proof.
