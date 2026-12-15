#!/usr/bin/env bash
set -euo pipefail

pkg=pkgs/by-name/eq/equibop

got_hash() {
    { nix-build . -A "$1" --no-out-link 2>&1 || true; } | tee /dev/stderr | sed -nE 's/^ +got: +(sha256-.+)$/\1/p' | tail -n 1
}

electron=$(curl -fsSL "https://raw.githubusercontent.com/Equicord/Equibop/v$VERSION/package.json" | jq -r .devDependencies.electron | sed -E 's/^[^0-9]*([0-9]+).*/\1/')

sed -i -E "s/^  version = \".*\";/  version = \"$VERSION\";/; s/^    hash = .*/    hash = lib.fakeHash;/; s/electron_[0-9]+/electron_$electron/g" "$pkg/package.nix"
src_hash=$(got_hash equibop.src)
[[ -n "$src_hash" ]] || { echo "Could not compute the source hash"; exit 1; }
sed -i "s|lib.fakeHash;|\"$src_hash\";|" "$pkg/package.nix"

sed -i -E "s/^(      $SYSTEM = ).*/\1lib.fakeHash;/" "$pkg/node-modules.nix"
modules_hash=$(got_hash equibop.node-modules)
[[ -n "$modules_hash" ]] || { echo "Could not compute the node_modules hash for $SYSTEM"; exit 1; }
sed -i "s|lib.fakeHash;|\"$modules_hash\";|" "$pkg/node-modules.nix"

echo "hash=$modules_hash" >> "$GITHUB_OUTPUT"
