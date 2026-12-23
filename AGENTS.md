# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

## This repo

- **`startos/utils.ts`'s host-id, interface-id and `public`-volume constants, the manifest `id`/volumes, the `autoconfig` action and its input keys, and the `monerod` daemon id are a public API.** btcpayserver imports the first three and gates on the daemon as a health check. Renaming one is a cross-repo change — update the dependent in the same PR.
- **Never model `proxy`, `tx-proxy`, `anonymous-inbound` or `pad-transactions` as `monero.conf` keys** — they need values that exist only at start, so `main.ts` passes them as flags.
- **Keep `monero.conf` on its verbatim `FileHelper.raw` writer, never `FileHelper.ini`** — the `ini` writer quotes any value containing `=` or starting with `[`, and monerod keeps the quotes.
- **Keep `nocow` in the `monerod` daemon's `requires`** — `chattr +C` takes only on directories and empty files, so it has to run before the database is opened.
- **Keep `rpc-credentials`' `disabled`/`enabled` union and its `username`/`password` fields** — moneroblock reads them through `moneroConfFile` to authenticate to the restricted RPC.
- **Never bind the unrestricted RPC (`rpc-bind-ip`) off `127.0.0.1`** — other services reach it through `startos/unrestrictedRpc.ts` on 18085, which enforces the login daemon RPC credentials leave off.
