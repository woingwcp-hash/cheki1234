#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"

PROPERTIES_FILE="$ROOT_DIR/keystore.properties"
if [[ ! -f "$PROPERTIES_FILE" && ( -z "${CHEKIPOCKET_KEYSTORE_PATH:-}" || -z "${CHEKIPOCKET_KEYSTORE_PASS:-}" || -z "${CHEKIPOCKET_KEY_ALIAS:-}" ) ]]; then
  echo "Error: Release signing credentials not found." >&2
  echo "Either run 'bash scripts/gen-upload-keystore.sh' to create keystore.properties," >&2
  echo "or set CHEKIPOCKET_KEYSTORE_PATH, CHEKIPOCKET_KEYSTORE_PASS, CHEKIPOCKET_KEY_ALIAS, and CHEKIPOCKET_KEY_PASS." >&2
  exit 1
fi

cd "$ROOT_DIR"
npm run cap:sync
./android/gradlew -p android bundleRelease

AAB_PATH="$ROOT_DIR/android/app/build/outputs/bundle/release/app-release.aab"
if [[ ! -f "$AAB_PATH" ]]; then
  echo "Error: Expected AAB not found at $AAB_PATH" >&2
  exit 1
fi

if command -v jarsigner >/dev/null 2>&1; then
  jarsigner -verify "$AAB_PATH" | head -n 5
fi
if command -v keytool >/dev/null 2>&1; then
  keytool -printcert -jarfile "$AAB_PATH" | grep -E "Signer|Owner:|Signature algorithm|SHA256:" || true
fi

ls -lh "$AAB_PATH"
echo "Signed release bundle ready: $AAB_PATH"
