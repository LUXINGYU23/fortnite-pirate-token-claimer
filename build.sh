#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

if [ -f "/Volumes/WorkSSD/.cargo/env" ]; then
  # shellcheck disable=SC1091
  source "/Volumes/WorkSSD/.cargo/env"
fi

echo "==> 1/3 Running Rust core unit tests..."
cargo test --workspace

echo "==> 2/3 Building release WASM (wasm32-unknown-unknown)..."
cargo build -p fortnite-pirate-wasm --release --target wasm32-unknown-unknown

echo "==> 3/3 Generating browser ES module bindings into extension/pkg..."
rm -rf extension/pkg
wasm-bindgen \
  --target web \
  --no-typescript \
  --out-dir extension/pkg \
  target/wasm32-unknown-unknown/release/fortnite_pirate_wasm.wasm

echo "==> Done! Ready-to-load extension directory: $ROOT_DIR/extension"
ls -lh extension/pkg
