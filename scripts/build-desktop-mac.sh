#!/usr/bin/env bash
# One-command macOS builder & installer for Ezer Desktop (builds .app + .dmg and installs /Applications/Ezer.app)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/desktop"
VER="$(node -p "require('./package.json').version")"
echo "Building Ezer Desktop v${VER} for macOS (arm64)..."
npx electron-builder --mac dir dmg
osascript -e 'tell application "Ezer" to quit' 2>/dev/null || true
sleep 1
pkill -f '/Applications/Ezer.app' 2>/dev/null || true
sleep 0.5
rm -rf /Applications/Ezer.app/Contents
ditto dist/mac-arm64/Ezer.app/Contents /Applications/Ezer.app/Contents
open -a /Applications/Ezer.app
echo "Installed Ezer Desktop v${VER} into /Applications/Ezer.app"
ls -lh dist/*.dmg 2>/dev/null || true
