<div align="center">

<a href="#top">
  <img src="docs/banner.svg" alt="Fortnite Pirate Claimer — Rust + WebAssembly" width="100%" />
</a>

<br />

<h3>
  <strong>One-Click 0 V-Bucks Pirate Shop Claimer Powered by Rust &amp; WebAssembly</strong>
</h3>
<p>
  <sub>A lightweight Chrome &amp; Edge Manifest V3 Side Panel extension built in Rust &amp; WebAssembly for claiming free Pirate Shop items on <code>fortnite.com</code>.</sub>
</p>

<p>
  <a href="README.md"><img src="https://img.shields.io/badge/Lang-English-f59e0b?style=for-the-badge" alt="English" /></a>
  <a href="README.zh-CN.md"><img src="https://img.shields.io/badge/语言-简体中文-1e293b?style=for-the-badge" alt="简体中文" /></a>
</p>

<p>
  <a href="https://github.com/LUXINGYU23/fortnite-pirate-token-claimer/actions/workflows/ci.yml"><img src="https://github.com/LUXINGYU23/fortnite-pirate-token-claimer/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/Rust-2024_Edition-ea580c?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/WebAssembly-wasm--bindgen-654ff0?style=flat-square&logo=webassembly&logoColor=white" alt="WebAssembly" />
  <img src="https://img.shields.io/badge/Manifest-V3_Side_Panel-38bdf8?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/Price_Guard-expectedTotalPrice%3D0-22c55e?style=flat-square" alt="0 V-Bucks Guard" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-fbbf24?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="#-highlights">Highlights</a> ·
  <a href="#-architecture--dual-layer-safety-guard">Architecture &amp; Safety</a> ·
  <a href="#-quick-start">Quick Start</a> ·
  <a href="#-build-from-source">Build from Source</a> ·
  <a href="#-faq">FAQ</a>
</p>

</div>

---

## ✨ Highlights

When you unlock Fortnite's ultra-rare **Pirate Shop Access Token**, eligible V-Bucks cosmetics in the Item Shop drop to `0 V-Bucks` for 14 days — yet claiming hundreds of bundles, skins, emotes, and tracks one by one is tedious. **Fortnite Pirate Claimer** automates the entire workflow locally inside your browser with strict, auditable Rust guarantees.

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🦀 Pure Rust Engine → WebAssembly</h3>
      <p>Turbo-Stream (<code>.data</code>) decoding, recursive offer discovery, token verification, bundle-first scheduling, CSRF auto-refresh, and exponential backoff all live in platform-independent Rust (<code>crates/core</code>) with full unit tests.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🛡️ Dual Hardcoded <code>0 V-Bucks</code> Guard</h3>
      <p><code>expectedTotalPrice=0</code> is hardcoded in <strong>both</strong> the Rust protocol layer and the 60-line page bridge. Epic's server also rejects any claim that isn't actually free, and a mid-run balance check immediately circuit-breaks if V-Bucks ever drop.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>📦 Full Shop + Jam Tracks &amp; Bundles-First</h3>
      <p>Scans the main Item Shop, the dedicated <code>/item-shop/jam-tracks</code> catalog, and discovered category sub-pages in parallel. Claims bundles first (highest price first) and skips items already granted by bundles.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🧭 Interactive 3-Stage Theater Modal &amp; Side Panel</h3>
      <p>Click the floating <strong>Claim All Free</strong> pill directly on <code>fortnite.com/item-shop</code> (or the toolbar icon for Side Panel): choose from 12 cosmetic categories with estimated V-Bucks value, watch an 8-column rarity tile wall light up with sparkles and live toasts, and export your claimed receipt with <strong>Save list</strong>.</p>
    </td>
  </tr>
</table>

> [!NOTE]
> Runs strictly locally in your browser using your existing `www.fortnite.com` session with minimal permissions (`sidePanel`, `storage` for the local multi-day loot ledger, and `https://www.fortnite.com/*`), hardcoded `expectedTotalPrice=0`, and no external network requests.

---

## 🏛️ Architecture & Dual-Layer Safety Guard

<div align="center">
  <img src="docs/architecture.svg" alt="Security Architecture and Dual 0 V-Bucks Guard" width="100%" />
</div>

### Claiming Lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant UI as Side Panel UI (JS)
    participant WASM as Rust Core (WASM)
    participant Bridge as content.js (Whitelist)
    participant Epic as www.fortnite.com

    UI->>WASM: inspect_shop() / run_claim(config)
    WASM->>Bridge: GET item-shop.data + csrf-token.data + get-profile.data
    Bridge->>Epic: Same-origin fetch (credentials: include)
    Epic-->>WASM: Turbo-Stream payloads (offers, CSRF, start V-Bucks)
    WASM->>WASM: Verify loggedIn & Pirate Token active (>50% Mtx items = 0)
    WASM->>WASM: Plan Phase 1 (Bundles desc) & Phase 2 (Singles)
    loop Phase 1 — Bundles First
        WASM->>Bridge: POST purchase.data (expectedTotalPrice=0)
        Bridge->>Bridge: Independently assert keys & expectedTotalPrice === "0"
        Bridge->>Epic: Same-origin POST
        Epic-->>WASM: Claimed / AlreadyOwned / Retry / CSRF Refresh
    end
    WASM->>Epic: Mid-run Check: Reload shop & V-Bucks balance
    alt Balance Dropped
        WASM-->>UI: SAFETY CIRCUIT BREAKER — Abort Immediately
    else Balance Intact
        WASM->>WASM: Skip singles already granted by bundles
        loop Phase 2 — Remaining Free Singles
            WASM->>Epic: POST purchase.data (expectedTotalPrice=0)
        end
        WASM->>Epic: Final V-Bucks Verification
        WASM-->>UI: Summary Report & Celebration
    end
```

### 30-Second Security Audit Checklist

| Audit Target | File | What to Verify |
| :--- | :--- | :--- |
| **Whitelist & Double Guard** | [`extension/content.js`](extension/content.js) | Allows only read-only shop/jam-tracks/category/csrf/profile `GET` paths and 1 `POST` path (`/item-shop/purchase.data`). Rejects any extra form field and blocks any `expectedTotalPrice !== "0"`. |
| **Form Builder** | [`crates/core/src/protocol.rs`](crates/core/src/protocol.rs) | `build_free_purchase_form()` hardcodes `expectedTotalPrice=0` with minimal required fields. |
| **V-Bucks Circuit Breaker** | [`crates/core/src/engine.rs`](crates/core/src/engine.rs) | Records initial balance, re-checks mid-run after bundles, aborts immediately if `mid_bal < start_bal`. |
| **Permissions** | [`extension/manifest.json`](extension/manifest.json) | Only `sidePanel`, local `storage` (multi-day loot ledger), and `https://www.fortnite.com/*` host permission. |

<details>
<summary><b>View the whitelisted endpoints on <code>www.fortnite.com</code></b></summary>

1. `GET /item-shop.data?_routes=routes%2Fitem-shop._index` — Reads main Item Shop catalog & ownership status
2. `GET /item-shop/jam-tracks.data?_routes=routes%2Fitem-shop.jam-tracks._index` — Reads the full Jam Tracks catalog (all 100+ tracks)
3. `GET /item-shop/<category>.data` — Read-only fetch for single-segment category pages discovered on `fortnite.com/item-shop`
4. `GET /item-shop/resources/csrf-token.data?_routes=routes%2Fitem-shop.resources.csrf-token` — Obtains session CSRF token
5. `GET /item-shop/resources/get-profile.data?_routes=routes%2Fitem-shop.resources.get-profile` — Reads V-Bucks wallet balance for safety verification
6. `POST /item-shop/purchase.data` — Claims an item with `csrfToken`, `offerId`, and hardcoded `expectedTotalPrice=0`

</details>

---

## 🚀 Quick Start

1. **Download the prebuilt extension** from **[Releases (Latest)](https://github.com/LUXINGYU23/fortnite-pirate-token-claimer/releases/latest)** and unzip it — *or* build locally via `./build.sh` to generate [`extension/`](extension/).
2. Open **`chrome://extensions`** in Chrome (or **`edge://extensions`** in Microsoft Edge).
3. Toggle **Developer mode** ON in the top-right corner.
4. Click **Load unpacked** and select the [`extension/`](extension/) directory.
5. Visit and sign in to **[fortnite.com/item-shop](https://www.fortnite.com/item-shop)** using your account with an active Pirate Shop Access Token.
6. Click the floating **Claim All Free** button on `fortnite.com/item-shop` (for the wide centered Theater Modal) or the **Pirate Claimer** toolbar icon (for Side Panel):
   - Toggle which categories to claim (Bundles, Outfits, Emotes, Jam Tracks, Kicks, Car Cosmetics, etc.) and see the estimated V-Bucks value;
   - Adjust **Concurrency** / **Request Delay** or run **Dry Run** via the top-right `⚙` settings button;
   - Click **Claim N items** and watch the tile wall light up (press `Esc` or **Stop** at any time).
7. When finished, click **PDF Report** (or the top `📊` icon anytime) to open the **14-Day Loot Ledger & Visual Cover-Art PDF Studio** (supports daily & category charts, one-click **Sync Owned** backfill, Dark/Light PDF export, JSON backup/restore, and CSV export), then click **Done** to reload the shop!

---

## 🛠️ Build from Source

### Prerequisites

- **Rust** (`stable` toolchain) + `wasm32-unknown-unknown` target
- **`wasm-bindgen-cli`** matching `crates/wasm/Cargo.toml` (`0.2.130`)

```bash
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130
```

### One-Command Test & Build

```bash
./build.sh
```

`build.sh` automatically:
1. Runs `cargo test --workspace` (all pure-Rust unit tests covering Turbo-Stream decoding, cycle safety, bundle-first sorting, zero-price enforcement, Dry Run, and V-Bucks circuit breaking);
2. Compiles `fortnite-pirate-wasm` in optimized `--release` mode for `wasm32-unknown-unknown`;
3. Generates ES module bindings into `extension/pkg/`.

### Project Structure

```text
fortnite-pirate-claimer/
├── Cargo.toml                 # Cargo workspace (size-optimized WASM release profile)
├── build.sh                   # Reproducible test + release WASM build script
├── LICENSE                    # MIT License
├── README.md                  # English documentation
├── README.zh-CN.md            # 简体中文文档
├── docs/
│   ├── banner.svg             # Custom hero artwork
│   ├── architecture.svg       # Dual-guard architecture diagram
│   └── logo.svg               # Original pirate-compass × Rust gear emblem
├── crates/
│   ├── core/                  # Pure Rust core (0 browser deps, 100% unit-testable)
│   │   └── src/
│   │       ├── turbo_stream.rs  # Remix / React Router v7 .data stream decoder
│   │       ├── shop.rs          # Offer tree collector, token detector, bundle sorter
│   │       ├── protocol.rs      # Endpoints, hardcoded 0-price form, response parser
│   │       └── engine.rs        # Async scheduler, retries, CSRF refresh, V-Bucks guard
│   └── wasm/                  # Thin wasm-bindgen bridge for browser side panel
└── extension/                 # Ready-to-load Chrome / Edge MV3 unpacked extension
    ├── manifest.json          # Minimal permissions (sidePanel + fortnite.com)
    ├── background.js          # Opens persistent Side Panel on toolbar click
    ├── content.js             # ~60-line strictly whitelisted same-origin fetch bridge
    ├── panel.html / .css / .js# Bilingual (中文/EN) Corsair Forge UI
    ├── icons/                 # 4× SSAA anti-aliased icons (16/32/48/128)
    └── pkg/                   # Compiled WASM binary + JS bindings
```

---

## ❓ FAQ

<details>
<summary><b>Why a Rust/WASM browser extension instead of a standalone CLI?</b></summary>

`https://www.fortnite.com/item-shop.data` sits behind Cloudflare protection, which blocks direct non-browser HTTP clients (`HTTP 403`). Running our pure Rust core compiled to WebAssembly inside a browser Side Panel lets you reuse your legitimate, signed-in browser session without exporting cookies, pasting tokens, or touching the game client.

</details>

<details>
<summary><b>Can this accidentally spend my V-Bucks?</b></summary>

Three independent safeguards prevent spending V-Bucks:
1. Rust `core` hardcodes `expectedTotalPrice=0` on every purchase payload.
2. `content.js` independently inspects the form parameters and refuses to send any request unless `expectedTotalPrice === "0"`.
3. Epic's backend itself rejects any `purchase.data` call whose `expectedTotalPrice` does not match the server-side price, and our engine checks your V-Bucks wallet balance before, mid-run, and after — aborting immediately if the balance ever decreases.

</details>

<details>
<summary><b>Does this touch the Fortnite game client or Easy Anti-Cheat (EAC)?</b></summary>

No. It runs strictly as a standard browser extension on `www.fortnite.com` and never inspects, hooks, or interacts with your local Fortnite game files or processes. That said, automated web interactions are unofficial and not endorsed by Epic Games — use conservative concurrency/delay settings and use at your own discretion.

</details>

---

## 📄 Disclaimer & License

- This project is released under the **[MIT License](LICENSE)**.
- Not affiliated with, endorsed by, or sponsored by Epic Games, Inc. Fortnite and V-Bucks are trademarks of Epic Games, Inc.
- Use responsibly and audit the source code before loading any browser extension on your account.
