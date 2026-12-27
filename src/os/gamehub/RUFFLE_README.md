# Ruffle Integration Notes (GlassiumOS GameHub)

- **Pinned Version**: `@ruffle-rs/ruffle@0.8.0`
- **CDN Base**: `https://cdn.jsdelivr.net/npm/@ruffle-rs/ruffle@0.8.0/`
- **License**: `MIT OR Apache-2.0` (`LICENSE_MIT`, `LICENSE_APACHE` distributed with the upstream `@ruffle-rs/ruffle` package).
- **Security Boundary**:
  - Loaded strictly inside an opaque `<iframe sandbox="allow-scripts allow-pointer-lock">` (`srcDoc`).
  - `allow-same-origin` is NEVER granted.
  - `allowScriptAccess: false` prevents SWF `ExternalInterface` from executing host JavaScript.
  - `window.RufflePlayer.config.publicPath` points directly to the pinned jsDelivr CDN, never the GlassiumOS origin.
  - All parent/iframe commands use a per-session crypto nonce validated alongside `event.source`.
- **Update Procedure**:
  1. Check the latest release at `https://registry.npmjs.org/@ruffle-rs/ruffle/latest`.
  2. Verify `ruffle.js` and `*.wasm` return `HTTP 200` with `Access-Control-Allow-Origin: *` for `Origin: null`.
  3. Update `RUFFLE_VERSION` in `src/os/gamehub/rufflePlayerConfig.ts`.
  4. Test classic Flash titles (e.g., `Bloons TD`, `Portal: The Flash Version`, `Learn to Fly`) inside the isolated player and verify zero `allow-same-origin` regressions.
