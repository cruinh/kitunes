#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "==> Generating buildInfo.json..."
REPO_ROOT="$SCRIPT_DIR/../.."
VERSION="$(date -u '+%Y%m%d%H%M')CT"
COMMIT="$(git -C "$REPO_ROOT" rev-parse --short HEAD)"
echo "{\"version\":\"$VERSION\",\"commit\":\"$COMMIT\"}" > "$REPO_ROOT/buildInfo.json"
echo "    version=$VERSION commit=$COMMIT"

# Detect platform: Darwin = macOS, Linux with microsoft kernel = WSL2, else native Linux
OS="$(uname -s)"
KERNEL="$(uname -r)"
if [ "$OS" = "Darwin" ]; then
  PLATFORM="mac"
elif echo "$KERNEL" | grep -qi microsoft; then
  PLATFORM="wsl"
else
  PLATFORM="linux"
fi
echo "==> Platform: $PLATFORM"

echo "==> Building Expo web app..."
cd "$SCRIPT_DIR/../kitunes-client"
npm run build

echo "==> Running Electron build..."
cd "$SCRIPT_DIR"
OUT="$SCRIPT_DIR/out"

case "$PLATFORM" in
  mac)
    ARCH="$(uname -m)"
    [ "$ARCH" = "arm64" ] && ARCH_FLAG="--arm64" || ARCH_FLAG="--x64"
    CSC_IDENTITY_AUTO_DISCOVERY=false PYTHON_PATH=/usr/bin/python3 npx electron-builder --mac $ARCH_FLAG

    echo "==> Renaming output..."
    ORIGINAL="$(ls "$OUT"/Kitunes*.dmg 2>/dev/null | head -1)"
    if [ -n "$ORIGINAL" ]; then
      mv "$ORIGINAL" "$OUT/Kitunes-${VERSION}-${COMMIT}.dmg"
      echo "    $(basename "$OUT/Kitunes-${VERSION}-${COMMIT}.dmg")"
    else
      echo "    Warning: no .dmg found in out/ to rename"
    fi
    ;;

  wsl)
    powershell.exe -ExecutionPolicy Bypass -File "$(wslpath -w "$SCRIPT_DIR/build.ps1")"

    echo "==> Renaming output..."
    ORIGINAL="$(ls "$OUT"/Kitunes*.exe 2>/dev/null | head -1)"
    if [ -n "$ORIGINAL" ]; then
      mv "$ORIGINAL" "$OUT/Kitunes-${VERSION}-${COMMIT}.exe"
      echo "    $(basename "$OUT/Kitunes-${VERSION}-${COMMIT}.exe")"
    else
      echo "    Warning: no .exe found in out/ to rename"
    fi
    ;;

  linux)
    npx electron-builder --linux

    echo "==> Renaming output..."
    ORIGINAL="$(ls "$OUT"/Kitunes*.AppImage 2>/dev/null | head -1)"
    if [ -n "$ORIGINAL" ]; then
      mv "$ORIGINAL" "$OUT/Kitunes-${VERSION}-${COMMIT}.AppImage"
      echo "    $(basename "$OUT/Kitunes-${VERSION}-${COMMIT}.AppImage")"
    else
      echo "    Warning: no .AppImage found in out/ to rename"
    fi
    ;;
esac

echo "==> Done."
