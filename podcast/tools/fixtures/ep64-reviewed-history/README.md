# EP64 reviewed historical test fixture

This self-contained fixture contains exactly 33 immutable native source files (826,736 bytes): 26 published/verdict inputs and 7 EP60 registration authority files. It excludes episode runtime trees, locks, receipts of acceptance, and deployment state.

`manifest.json` records native readback provenance and raw file SHA-256. The copier validates each requested source against the business-owned `ep64-reviewed-historical-pins.json`; missing, changed or symlinked fixture bytes fail. It never reads the paths in provenance as source locations.

Both consumer suites use this directory only. Synthetic owner/attention/ACCEPT protocol test data are created in temporary directories and explicitly labeled by the tests; these exact native files remain unchanged.
