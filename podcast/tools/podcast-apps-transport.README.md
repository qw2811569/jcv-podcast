# Podcast Apps raw transport

`podcast-apps-transport.py` is a standard-library-only, fail-closed transport
for moving the original manifest and its ordered raw files through the fixed
Codex Apps Drive exchange. It is a transport primitive, not an adoption,
authoring, publication, or identity-attestation mechanism.

## Trust and privacy boundary

* Production uses the effective local Codex home, requires the exact
  `codex-cli 0.161.0` executable, and reads its regular `auth.json` and
  `config.toml` only when a provider mutation is necessary. ChatGPT access and
  account values come from the `tokens` object; root-level token lookalikes are
  rejected. Active profiles, non-file credential stores, alternate base URLs,
  and inherited proxy/base overrides are fail-closed.
* `inspect` and completed `send`/`receive` NOOP paths do not read auth, start an
  app server, or issue HTTP requests. Tests replace only the private
  `_effective_context_home` fact and HTTP connection factory and use a clearly
  marked `LOCAL_SYNTHETIC` home.
* Access tokens, account IDs, signed URLs, response bodies containing them, and
  hashes of secret bodies are never persisted. Journals retain safe IDs,
  public error text, raw payload hashes, and safe projections only.
* A sender's `config_ref.public` is data at the receiver. Receiver write access
  is decided exclusively by the receiver's own configuration.

## Wire contract

The manifest is `podcast-native-transport-manifest/v1`; the mapping is
`podcast-apps-transport-mapping/v2`. Every mapping includes index 0 for the
exact manifest bytes followed by one remote per manifest member. Raw metadata
MIME is closed to `application/json` for the manifest canary and
`application/octet-stream` for members. Upload always requests
`application/octet-stream`; Docs, shortcuts, exports, slices, and envelopes are
not accepted. The mapping records the MIME returned by Drive rather than the
requested MIME. Startup validates the actual `codex_apps` tool descriptors,
including each required input and upload `openai/fileParams`.

Files HTTP performs create, byte PUT, and finalize. Finalize recognizes only
the official `retry` and `success` states and carries the create request for a
PDF C2PA reservation. The app server then uploads
the resulting provided-file reference, verifies metadata, and fetches the
metadata URL with `download_raw_file` and `include_base64`. Strict base64 bytes,
length, and SHA-256 are authoritative; preview content is ignored.

The newline JSON-RPC frame cap is 536,870,912 bytes. The sealed 32 MiB bound is
493,180,248 bytes: two base64 copies, two worst-case escaped previews, and 1
MiB of other fields, leaving 43,690,664 bytes. This cap is not an RSS limit:
the frame bytearray, JSON copy, decoded Unicode strings, parsed base64/preview,
snapshot, and raw bytes can temporarily require several GiB. Processing is
strictly one remote at a time.

## Crash semantics

The journal identity is the manifest ID, not `config_id`. Each mutation has an
exclusive, fsynced intent and safe outcome. Any incomplete intent is
`TRANSPORT_OUTCOME_UNKNOWN`; a later `send` performs zero create/PUT/finalize/
upload calls. Finalize performs at most eight known-pending attempts in the
same process. `reconcile` never searches by name and cannot create or upload.
Completed mappings preserve their first `verified_at` and NOOP revalidates the
mapping and local bytes.

## CLI

All input paths must be physical absolute paths. Input bytes are opened once,
hashed, parsed, and passed to the operation.

```text
podcast-apps-transport.py inspect   --config C --config-sha256 H --receipt-root J --manifest M --manifest-sha256 H [--source-root S]
podcast-apps-transport.py send      --config C --config-sha256 H --receipt-root J --manifest M --manifest-sha256 H --source-root S
podcast-apps-transport.py receive   --config C --config-sha256 H --receipt-root J --mapping P --mapping-sha256 H --output-root O
podcast-apps-transport.py reconcile --config C --config-sha256 H --receipt-root J --manifest M --manifest-sha256 H
```

Successful proof levels are `LOCAL_TRANSPORT` or
`CONFIGURED_APPS_READBACK_ONLY`, always with `identity_attested=false`.
They do not prove a live Drive large packet, a second physical host, a Desktop
caller, podcast production, or formal adoption.
