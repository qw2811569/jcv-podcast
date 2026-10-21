# Native protocol references checked 2026-10-22

Official [org.freedesktop.systemd1 API](https://www.freedesktop.org/software/systemd/man/257/org.freedesktop.systemd1.html): GetUnit resolves only already-loaded units; LoadUnit can load from disk. Keep observer GetUnit-only. This agrees with prior private native lifecycle receipts, which show one RefUnit loading/holding and a single own UnrefUnit retiring an unlinked private unit.

Official [sd-bus header](https://github.com/systemd/systemd/blob/main/src/systemd/sd-bus.h) declares sd_bus_get_unique_name and sd_bus_get_fd for original connection custody. Exact deployment host libsystemd behavior is still gated by real private probes; upstream docs are not native acceptance.
